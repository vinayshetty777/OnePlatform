// Millisecond timestamps for Stripe documents; retention deadlines are Unix seconds.
export function retentionEnd(when, years=8){
  return Date.UTC(new Date(when).getUTCFullYear()+years+1,0,1)/1000;
}

export async function archiveOrder(env,row){
  if(row.payment_mode!=="live" || (!row.paid && !row.refunded))return;
  const db=env.FINANCE_DB;
  if(!db)throw Error("Billing archive unavailable");
  const when=row.paid || row.refunded;
  await db.prepare(`INSERT INTO billing_evidence(order_id,session_id,intent,market,months,days,currency,gross,paid_at,invoice_expected,retain_until)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET intent=COALESCE(billing_evidence.intent,excluded.intent),
    session_id=COALESCE(billing_evidence.session_id,excluded.session_id)`)
    .bind(row.id,row.provider_id,row.stripe_intent,row.market,row.months,row.days??0,row.currency,row.charged_amount ?? row.amount,when,row.invoice_expected||0,retentionEnd(when)).run();
}

const invoiceHosts=["pay.stripe.com","invoice.stripe.com","files.stripe.com","invoice.stripecdn.com"];
function allowedInvoiceUrl(url,redirect=false){
  return url.protocol==="https:" && !url.port && !url.username && !url.password &&
    (invoiceHosts.includes(url.hostname) || (redirect && url.hostname==="stripe-upload-api.s3.us-west-1.amazonaws.com"));
}
async function invoiceFile(source){
  let url=new URL(source);
  for(let i=0;i<4;i++){
    if(!allowedInvoiceUrl(url,i>0))throw Error("Invalid invoice origin");
    const result=await fetch(url.href,{redirect:"manual",signal:AbortSignal.timeout(10000)});
    if([301,302,303,307,308].includes(result.status)){url=new URL(result.headers.get("Location"),url);continue;}
    if(!result.ok || Number(result.headers.get("Content-Length"))>1900000)throw Error("Invoice download unavailable");
    const data=new Uint8Array(await result.arrayBuffer());
    if(data.length>1900000 || new TextDecoder().decode(data.slice(0,5))!=="%PDF-")throw Error("Invalid invoice document");
    return data;
  }
  throw Error("Too many invoice redirects");
}

// Save the verified event before acknowledging it. Stripe may deliver it before Checkout completes.
export async function queueInvoice(env,invoice){
  const id=invoice?.metadata?.oneplatform_order_id;
  if(!id || !invoice.livemode || invoice.status!=="paid")return;
  const currency=invoice.currency?.toUpperCase();
  const order=await env.DB.prepare("SELECT COALESCE(charged_amount,amount) AS gross,charged_amount,paid,market,currency FROM prepaid_orders WHERE id=? AND payment_mode='live' AND payment_provider='stripe'").bind(id).first();
  const archive=await env.FINANCE_DB.prepare("SELECT gross,currency,invoice_id FROM billing_evidence WHERE order_id=?").bind(id).first();
  const purchase=archive||order;
  const tax=Array.isArray(invoice.total_taxes)?invoice.total_taxes.reduce((s,t)=>s+t.amount,0):null;
  // US prices exclude sales tax. An invoice arriving before Checkout may be
  // queued, but archiveInvoices still requires a matching settled gross amount.
  const earlyUS=!archive && order?.market==="US" && !order.paid && order.charged_amount==null
    && Number.isSafeInteger(tax) && tax>0 && invoice.total_excluding_tax===order.gross
    && invoice.total===order.gross+tax && invoice.amount_paid===invoice.total;
  // A signed discounted invoice may arrive before checkout.session.completed.
  // Queue only the matching total. Neither pass access nor PDF storage happens
  // until Checkout independently confirms the final amount.
  const discounts=invoice.total_discount_amounts;
  const earlyPromo=!archive && order?.currency==="EUR" && !order.paid && order.charged_amount==null
    && invoice.subtotal===order.gross && invoice.amount_paid===invoice.total && invoice.total>=0
    && Array.isArray(discounts) && discounts.length>0 && discounts.every(d=>Number.isSafeInteger(d?.amount) && d.amount>0)
    && invoice.total===order.gross-discounts.reduce((sum,d)=>sum+d.amount,0);
  if(archive?.invoice_id && archive.invoice_id!==invoice.id)throw Error("Invoice awaits verification");
  if(!purchase || (!earlyUS && !earlyPromo && invoice.amount_paid!==purchase.gross) || currency!==purchase.currency || !invoice.id || !invoice.invoice_pdf || !allowedInvoiceUrl(new URL(invoice.invoice_pdf)))throw Error("Invoice awaits verification");
  if(order)await env.DB.prepare("UPDATE prepaid_orders SET invoice_url=? WHERE id=? AND payment_mode='live' AND payment_provider='stripe'").bind(invoice.invoice_pdf,id).run();
  if(archive?.invoice_id===invoice.id)return;
  await env.FINANCE_DB.prepare(`INSERT INTO invoice_archive_jobs(order_id,invoice_id,number,pdf_url,gross,currency,issued,tax)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET pdf_url=excluded.pdf_url WHERE invoice_id=excluded.invoice_id`)
    .bind(id,invoice.id,invoice.number??null,invoice.invoice_pdf,invoice.amount_paid,currency,invoice.created,tax).run();
}

export async function archiveInvoices(env,onFailure){
  const db=env.FINANCE_DB;
  const jobs=await db.prepare(`SELECT j.* FROM invoice_archive_jobs j JOIN billing_evidence b ON b.order_id=j.order_id
    WHERE j.retry_after<=unixepoch() AND b.gross=j.gross AND b.currency=j.currency ORDER BY j.retry_after LIMIT 4`).bind().all();
  for(const job of jobs.results){
    const claimed=await db.prepare("UPDATE invoice_archive_jobs SET retry_after=unixepoch()+600 WHERE order_id=? AND retry_after=? RETURNING order_id").bind(job.order_id,job.retry_after).first();
    if(!claimed)continue;
    try{
      const data=await invoiceFile(job.pdf_url);
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),b=>b.toString(16).padStart(2,"0")).join("");
      await db.batch([db.prepare(`UPDATE billing_evidence SET invoice_id=?,invoice_number=?,invoice_pdf=?,invoice_sha256=?,tax=?,
        retain_until=MAX(retain_until,?) WHERE order_id=? AND invoice_pdf IS NULL AND gross=? AND currency=?`)
        .bind(job.invoice_id,job.number,data.buffer,hash,job.tax,retentionEnd(job.issued*1000),job.order_id,job.gross,job.currency),
        db.prepare("DELETE FROM invoice_archive_jobs WHERE order_id=? AND EXISTS(SELECT 1 FROM billing_evidence WHERE order_id=? AND invoice_id=? AND invoice_pdf IS NOT NULL)").bind(job.order_id,job.order_id,job.invoice_id)]);
    }catch{await onFailure();}
  }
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
