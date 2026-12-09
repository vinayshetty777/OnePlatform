// Millisecond timestamps for Stripe documents; retention deadlines are Unix seconds.
export function retentionEnd(when, years=8){
  return Date.UTC(new Date(when).getUTCFullYear()+years+1,0,1)/1000;
}

export async function archiveOrder(env,row){
  if(row.payment_mode!=="live" || (!row.paid && !row.refunded))return;
  const db=env.FINANCE_DB;
  if(!db)throw Error("Billing archive unavailable");
  const when=row.paid || row.refunded;
  await db.prepare(`INSERT INTO billing_evidence(order_id,session_id,intent,market,months,currency,gross,paid_at,invoice_expected,retain_until)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET intent=COALESCE(billing_evidence.intent,excluded.intent),
    session_id=COALESCE(billing_evidence.session_id,excluded.session_id)`)
    .bind(row.id,row.provider_id,row.stripe_intent,row.market,row.months,row.currency,row.amount,when,row.invoice_expected||0,retentionEnd(when)).run();
}

async function invoiceFile(source){
  let url=new URL(source);
  for(let i=0;i<4;i++){
    const hosts=["pay.stripe.com","invoice.stripe.com","files.stripe.com","invoice.stripecdn.com"];
    if(url.protocol!=="https:" || url.port || url.username || url.password || !hosts.includes(url.hostname))throw Error("Invalid invoice origin");
    const result=await fetch(url.href,{redirect:"manual",signal:AbortSignal.timeout(10000)});
    if([301,302,303,307,308].includes(result.status)){url=new URL(result.headers.get("Location"),url);continue;}
    if(!result.ok || Number(result.headers.get("Content-Length"))>1900000)throw Error("Invoice download unavailable");
    const data=new Uint8Array(await result.arrayBuffer());
    if(data.length>1900000 || new TextDecoder().decode(data.slice(0,5))!=="%PDF-")throw Error("Invalid invoice document");
    return data;
  }
  throw Error("Too many invoice redirects");
}

export async function saveInvoice(env,invoice){
  const id=invoice?.metadata?.oneplatform_order_id;
  if(!id || !invoice.livemode || invoice.status!=="paid")return;
  const row=await env.FINANCE_DB.prepare("SELECT * FROM billing_evidence WHERE order_id=?").bind(id).first();
  if(!row)throw Error("Invoice awaits payment reconciliation");
  if(row.invoice_pdf)return;
  if(!invoice.invoice_pdf || invoice.amount_paid!==row.gross || invoice.currency?.toUpperCase()!==row.currency)throw Error("Invoice awaits verification");
  const data=await invoiceFile(invoice.invoice_pdf);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),b=>b.toString(16).padStart(2,"0")).join("");
  const tax=Array.isArray(invoice.total_taxes)?invoice.total_taxes.reduce((s,t)=>s+t.amount,0):null;
  await env.FINANCE_DB.prepare(`UPDATE billing_evidence SET invoice_id=?,invoice_number=?,invoice_pdf=?,invoice_sha256=?,tax=?,
    retain_until=MAX(retain_until,?) WHERE order_id=? AND invoice_pdf IS NULL`)
    .bind(invoice.id,invoice.number,data.buffer,hash,tax,retentionEnd(invoice.created*1000),id).run();
}

export async function recordAdjustment(env,event,intent,order){
  const db=env.FINANCE_DB;
  if(!db || !event.livemode || !event.id || !intent)return;
  if(order)await archiveOrder(env,order);
  const evidence=await db.prepare("SELECT currency FROM billing_evidence WHERE intent=?").bind(intent).first();
  if(!evidence)return;
  const obj=event.data.object,when=event.created*1000;
  if(!Number.isFinite(when)||obj.currency?.toUpperCase()!==evidence.currency)return;
  const end=retentionEnd(when);
  await db.batch([db.prepare(`INSERT OR IGNORE INTO billing_adjustments(event_id,intent,kind,amount,currency,occurred,status,retain_until)
    VALUES(?,?,?,?,?,?,?,?)`).bind(event.id,intent,event.type,obj.amount_refunded??obj.amount??null,evidence.currency,event.created,obj.status||null,end),
    db.prepare("UPDATE billing_evidence SET retain_until=MAX(retain_until,?) WHERE intent=?").bind(end,intent)]);
}

export async function cleanArchive(db){
  await db.batch([db.prepare(`DELETE FROM billing_adjustments WHERE retain_until<=unixepoch() AND
    NOT EXISTS(SELECT 1 FROM billing_evidence b WHERE b.intent=billing_adjustments.intent AND (b.hold=1 OR b.retain_until>unixepoch()))`).bind(),
    db.prepare("DELETE FROM billing_evidence WHERE retain_until<=unixepoch() AND hold=0 AND (invoice_expected=0 OR invoice_pdf IS NOT NULL)").bind(),
    db.prepare("DELETE FROM withdrawal_evidence WHERE hold=0 AND retain_until<=unixepoch()").bind(),
    db.prepare("DELETE FROM erased_identities WHERE erased<unixepoch()-45*86400").bind()]);
}
