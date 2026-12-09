import {deliveryMode,sendServiceMail,serviceMessage} from "./service-mail.mjs";

import {alertOperator} from "./service-ops.mjs";
import {countryNames} from "./countries.mjs";

const euroRates={1:1799,3:1499,6:1299};
export const markets = {
  IN:{country:"india",name:"India",currency:"INR", rates:{1:39900,4:34900,8:31900,12:29900}},
  DE:{country:"germany",name:"Germany",currency:"EUR",rates:euroRates},
  INTL:{name:"International",currency:"EUR",rates:euroRates}
};
export function marketForCountry(country){
  if (!Object.hasOwn(countryNames,country) || ["cu","ir","kp","sy"].includes(country))return null;
  if(country==="india")return "IN";
  return country==="germany"?"DE":"INTL";
}
export function offersForMarket(code){
  if(!Object.hasOwn(markets,code))return [];
  return Object.keys(markets[code].rates).map(term=>offer(code,Number(term)));
}
export function offer(country,months){
  const m=Object.hasOwn(markets,country) && markets[country];
  if(!m || !Number.isInteger(months) || !Object.hasOwn(m.rates,months)) return null;
  return {market:country,months,currency:m.currency,amount:m.rates[months]*months};
}
export function accessEnd(rows){
  let end=0;
  for(const row of rows){
    const d=new Date(Math.max(end,row.paid)),day=d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+row.months+1); d.setUTCDate(0);
    d.setUTCDate(Math.min(day,d.getUTCDate())); end=d.getTime();
  }
  return end;
}
export const paymentMode=env=>env.STRIPE_MODE || "test";
export async function paidThrough(env,key){
  const rows=await env.DB.prepare("SELECT months,paid FROM prepaid_orders WHERE account_key=? AND payment_mode=? AND refunded IS NULL AND paid IS NOT NULL ORDER BY paid,id").bind(key,paymentMode(env)).all();
  return accessEnd(rows.results);
}
export function enabled(env,market,origin,processor="stripe"){
  if(!Object.hasOwn(markets,market))return false;
  const mode=paymentMode(env);
  if(processor==="razorpay")return market==="IN" && mode==="test" &&
    !!(env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") && env.RAZORPAY_KEY_SECRET);
  if(processor!=="stripe")return false;
  if(mode==="live"){
    return !env.LOCAL_CV_PREVIEW && !env.localAuth &&
      typeof origin==="string" && origin.startsWith("https://") && origin===env.STRIPE_LIVE_ORIGIN &&
      /^(?:sk|rk)_live_.+/.test(env.STRIPE_SECRET_KEY || "") && /^whsec_.+/.test(env.STRIPE_WEBHOOK_SECRET || "");
  }
  return mode==="test" && /^(?:sk|rk)_test_.+/.test(env.STRIPE_SECRET_KEY || "");
}
async function provider(env,processor,path,body,id){
  const razorpay=processor==="razorpay";
  const headers={Authorization:razorpay?"Basic "+btoa(env.RAZORPAY_KEY_ID+":"+env.RAZORPAY_KEY_SECRET):"Bearer "+env.STRIPE_SECRET_KEY};
  if(!razorpay)headers["Stripe-Version"]="2026-11-18.endive";
  if(body)headers["Content-Type"]=razorpay?"application/json":"application/x-www-form-urlencoded";
  if(id && !razorpay)headers["Idempotency-Key"]=id;
  const r=await fetch((razorpay?"https://api.razorpay.com/v1/":"https://api.stripe.com/v1/")+path,
    {method:body?"POST":"GET",headers,body:body?(razorpay?JSON.stringify(body):new URLSearchParams(body)):undefined,redirect:"manual",signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error("Payment service unavailable ("+r.status+")");
  return r.json();
}
export async function checkout(env,key,o,id,origin,email){
  const db=env.DB;
  if(!enabled(env,o.market,origin))throw Error("Checkout is unavailable");
  await db.prepare("INSERT OR IGNORE INTO prepaid_orders(id,account_key,market,months,amount,currency,created,payment_mode) VALUES(?,?,?,?,?,?,?,?)")
    .bind(id,key,o.market,o.months,o.amount,o.currency,Date.now(),paymentMode(env)).run();
  const row=await db.prepare("SELECT * FROM prepaid_orders WHERE id=? AND account_key=?").bind(id,key).first();
  if(!row || row.market!==o.market || row.months!==o.months || row.amount!==o.amount || row.currency!==o.currency || row.payment_mode!==paymentMode(env))throw Error("Invalid checkout attempt");
  if(!enabled(env,row.market,origin,row.payment_provider))throw Error("Checkout is unavailable");
  if(email)await rememberRecipient(db,id,email);
  const back=origin+"/plans?order="+id;
  if(row.paid)return back;
  if(row.checkout_url)return row.checkout_url;
  const name="One Platform Pro - "+o.months+" month"+(o.months===1?"":"s");
  let session;
  if(row.payment_provider==="razorpay"){
    // Recover a link created before a network interruption using its unique reference.
    const found=await provider(env,"razorpay","payment_links?reference_id="+id);
    session=found.payment_links?.find(link=>link.reference_id===id);
    session??=await provider(env,"razorpay","payment_links",{amount:o.amount,currency:o.currency,accept_partial:false,
      reference_id:id,description:name,callback_url:back,callback_method:"get",
      options:{checkout:{method:{upi:true,card:true,netbanking:true,emi:false,paylater:false}}}});
  }else{
    const recipient=await db.prepare("SELECT email FROM payment_confirmations WHERE order_id=?").bind(id).first();
    session=await provider(env,"stripe","checkout/sessions",{mode:"payment",client_reference_id:id,"metadata[oneplatform_order_id]":id,integration_identifier:"oneplatform_prepaid_kqvbmzpx",
      ...(recipient?.email?{customer_email:recipient.email}:{}),
      ...(o.market==="INTL" || env.STRIPE_AUTOMATIC_TAX==="1"?{billing_address_collection:"required"}:{}),
      ...(env.STRIPE_AUTOMATIC_TAX==="1"?{"automatic_tax[enabled]":"true","line_items[0][price_data][tax_behavior]":"inclusive","line_items[0][price_data][product_data][tax_code]":env.STRIPE_PRODUCT_TAX_CODE||"txcd_10103000"}:{}),
      "payment_intent_data[metadata][oneplatform_order_id]":id,"adaptive_pricing[enabled]":"false",
      "managed_payments[enabled]":"false","allowed_payment_method_types[0]":"card","line_items[0][price_data][currency]":o.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]":String(o.amount),"line_items[0][price_data][product_data][name]":name,
      "line_items[0][quantity]":"1",success_url:back,cancel_url:origin+"/plans?cancelled=1"},id);
    if(session.livemode!==(row.payment_mode==="live"))throw Error("Unexpected Stripe account mode");
  }
  const link=session.url || session.short_url;
  if(!link || !session.id)throw Error("Missing checkout link");
  await db.prepare("UPDATE prepaid_orders SET provider_id=?,checkout_url=? WHERE id=?").bind(session.id,link,id).run();
  return link;
}
export async function rememberRecipient(db,id,email){
  if(email)await db.prepare("INSERT OR IGNORE INTO payment_confirmations(order_id,email) VALUES(?,?)").bind(id,email).run();
}

export async function confirmation(env,row){
  if(row.payment_mode!==paymentMode(env) || !await env.DB.prepare("SELECT 1 FROM prepaid_orders WHERE id=? AND paid IS NOT NULL AND refunded IS NULL").bind(row.id).first())return "unconfigured";
  const receipt=await env.DB.prepare("SELECT email,state FROM payment_confirmations WHERE order_id=?").bind(row.id).first();
  if(!receipt)return "unconfigured";
  if(receipt.state==="sent" || (receipt.state==="preview" && deliveryMode(env)!=="live"))return receipt.state;
  const german=row.market==="DE";
  const price=new Intl.NumberFormat(german?"de-DE":row.market==="IN"?"en-IN":"en-IE",{style:"currency",currency:row.currency}).format(row.amount/100);
  const term=row.months+(german?(row.months===1?" Monat":" Monate"):(row.months===1?" month":" months"));
  const sandbox=row.payment_mode==="test";
  const until=await paidThrough(env,row.account_key);
  const expiry=new Intl.DateTimeFormat(german?"de-DE":"en-GB",{dateStyle:"long",timeZone:"UTC"}).format(until);
  const message=serviceMessage({language:german?"de":"en",subject:german?"Ihr One Platform Pro-Zugang ist aktiv":"Your One Platform Pro pass is active",
    paragraphs:german?["Ihr Pro-Zugang ist freigeschaltet. Sie können jetzt Ihren Lebenslauf an eine Stelle anpassen und das passende Anschreiben erstellen.",
      "Laufzeit: "+term+". Einmaliger Gesamtbetrag: "+price+". Ihr Zugang verlängert sich nicht automatisch.",
      "Zugang bis "+expiry+" (UTC).",sandbox?"Testzahlung bestätigt. Es wurde kein Geld abgebucht.":"","Bestellreferenz: "+row.id,"Widerruf: "+(env.STRIPE_LIVE_ORIGIN || "https://app.oneplatformcareers.com")+"/withdraw?lang=de. Sie können einen EU-Verbrauchervertrag binnen 14 Tagen ab Vertragsschluss durch eindeutige Erklärung an uns widerrufen."]:
      ["Your Pro workspace is ready. Open Enhance CV to tailor your résumé to a posting, or start a cover letter for that role.",
      "Pass length: "+term+". One-time total: "+price+". Your pass does not renew automatically.",
      "Access through "+expiry+" (UTC).",sandbox?"This was a test payment. No money was charged.":"","Order reference: "+row.id,"EU consumers can withdraw within 14 days of concluding the contract by sending a clear statement to support or using "+(env.STRIPE_LIVE_ORIGIN || "https://app.oneplatformcareers.com")+"/withdraw?lang=en"]});
  const delivery=await sendServiceMail(env,{to:receipt.email,id:"pro-confirmation-"+row.id,message});
  if(delivery!=="preview" && delivery!=="accepted")return delivery;
  const state=delivery==="accepted"?"sent":"preview";
  await env.DB.prepare("UPDATE payment_confirmations SET state=? WHERE order_id=? AND state<>'sent'").bind(state,row.id).run();
  return state;
}

export async function confirmOrder(env,row){
  if(row.payment_mode!==paymentMode(env) || row.refunded)return false;
  if(row.paid || !row.provider_id)return Boolean(row.paid);
  const razorpay=row.payment_provider==="razorpay";
  const p=await provider(env,row.payment_provider,(razorpay?"payment_links/":"checkout/sessions/")+encodeURIComponent(row.provider_id));
  const ok=razorpay ? p.id===row.provider_id && p.status==="paid" && p.reference_id===row.id && p.amount_paid===row.amount :
    p.id===row.provider_id && p.livemode===(row.payment_mode==="live") && p.mode==="payment" && p.payment_status==="paid" && p.client_reference_id===row.id && p.amount_total===row.amount;
  if(!ok || p.currency?.toUpperCase()!==row.currency || (p.automatic_tax?.enabled && p.automatic_tax.status!=="complete")){
    if(p.payment_status==="paid")await alertOperator(env,"paid_order_verification_failed");
    return false;
  }
  await env.DB.prepare("UPDATE prepaid_orders SET paid=?,stripe_intent=? WHERE id=? AND paid IS NULL AND refunded IS NULL").bind(Date.now(),razorpay?null:p.payment_intent || null,row.id).run();
  return Boolean(await env.DB.prepare("SELECT 1 AS active FROM prepaid_orders WHERE id=? AND paid IS NOT NULL AND refunded IS NULL").bind(row.id).first());
}
export async function webhook(req,env,razorpay){
  const secret=razorpay?env.RAZORPAY_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET;
  const mode=paymentMode(env);
  if(!secret || (mode==="live" && (razorpay || !enabled(env,"DE",new URL(req.url).origin))))return new Response("Unconfigured",{status:503});
  const body=await req.text();
  const header=req.headers.get(razorpay?"x-razorpay-signature":"stripe-signature") || "";
  const timestamp=header.match(/(?:^|,)t=(\d+)/)?.[1];
  if(!razorpay && (!timestamp || Math.abs(Date.now()/1000-Number(timestamp))>300))return new Response("Invalid timestamp",{status:400});
  const signatures=razorpay?[header]:header.split(",").filter(v=>v.startsWith("v1=")).map(v=>v.slice(3));
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  let valid=false;
  for(const sig of signatures)if(/^[a-f0-9]{64}$/i.test(sig) && await crypto.subtle.verify("HMAC",key,
    Uint8Array.from(sig.match(/../g),v=>parseInt(v,16)),enc.encode(razorpay?body:timestamp+"."+body)))valid=true;
  if(!valid)return new Response("Invalid signature",{status:400});
  let event;
  try{event=JSON.parse(body);}catch{return new Response("Invalid event",{status:400});}
  if(!event || (!razorpay && event.livemode!==(mode==="live")))return new Response("Invalid event mode",{status:400});
  const obj=razorpay?event.payload?.payment_link?.entity:event.data?.object;
  if(!razorpay && event.type==="charge.refunded" && obj?.refunded===true && obj.amount_refunded===obj.amount && typeof obj.payment_intent==="string"){
    const row=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE payment_provider='stripe' AND payment_mode=? AND (stripe_intent=? OR id=?) LIMIT 1")
      .bind(mode,obj.payment_intent,obj.metadata?.oneplatform_order_id || "").first();
    if(row && !row.refunded && obj.currency?.toUpperCase()===row.currency && obj.amount===row.amount){
      // Refund delivery can precede the successful Checkout event. Verify the intent through its session.
      if(!row.provider_id)return new Response("Session pending",{status:503});
      const intent=row.stripe_intent || (await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.provider_id))).payment_intent;
      if(!intent)return new Response("Intent pending",{status:503});
      if(intent===obj.payment_intent)await env.DB.prepare("UPDATE prepaid_orders SET refunded=?,stripe_intent=? WHERE id=? AND refunded IS NULL")
        .bind(Date.now(),intent,row.id).run();
    }
  }
  if((razorpay?event.event==="payment_link.paid":["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)) && obj){
    const ref=razorpay?obj.reference_id:obj.client_reference_id;
    if(ref && (razorpay || obj.payment_status==="paid")){
      const row=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND payment_provider=? AND payment_mode=?").bind(ref,razorpay?"razorpay":"stripe",mode).first();
      if(!row || (row.provider_id && obj.id!==row.provider_id)){
        if(obj.metadata?.oneplatform_order_id || (ref && row))await alertOperator(env,"paid_order_unmatched");
      }
      if(row && !row.refunded && (!row.provider_id || obj.id===row.provider_id)){
        if(!row.provider_id || !await confirmOrder(env,row))return new Response("Payment pending",{status:503});
        if(await confirmation(env,row)==="pending")return new Response("Email pending",{status:503});
      }
    }
  }
  return new Response("OK");
}

// Recover paid sessions after a lost webhook or browser redirect. Bound provider calls per cron.
export async function reconcilePayments(env){
  if(!enabled(env,"DE",env.STRIPE_LIVE_ORIGIN))return;
  const now=Date.now();
  const rows=await env.DB.prepare(`SELECT * FROM prepaid_orders WHERE payment_mode=? AND payment_provider='stripe'
    AND provider_id IS NOT NULL AND paid IS NULL AND refunded IS NULL AND next_check<=?
    AND created BETWEEN ? AND ? ORDER BY next_check,created LIMIT 8`)
    .bind(paymentMode(env),now,now-7*86400000,now-15*60000).all();
  const receipts=await env.DB.prepare(`SELECT o.* FROM prepaid_orders o JOIN payment_confirmations c ON o.id=c.order_id
    WHERE o.payment_mode=? AND o.paid IS NOT NULL AND o.refunded IS NULL AND c.state='pending' AND o.paid>?
    AND o.next_check<=? ORDER BY o.next_check,o.paid LIMIT 8`).bind(paymentMode(env),now-7*86400000,now).all();
  for(const row of receipts.results){
    const claim=await env.DB.prepare("UPDATE prepaid_orders SET next_check=? WHERE id=? AND next_check=? RETURNING id").bind(now+900000,row.id,row.next_check).first();
    if(claim)await confirmation(env,row);
  }
  for(const row of rows.results){
    const claimed=await env.DB.prepare("UPDATE prepaid_orders SET next_check=? WHERE id=? AND next_check=? AND paid IS NULL RETURNING id")
      .bind(now+3600000,row.id,row.next_check).first();
    if(!claimed)continue;
    try{
      if(await confirmOrder(env,row)){
        await alertOperator(env,"paid_access_recovered");
        await confirmation(env,row);
      }
    }catch{await alertOperator(env,"payment_reconciliation_failed");}
  }
}
