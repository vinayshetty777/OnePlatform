import {deliveryMode,sendServiceMail,serviceMessage} from "./service-mail.mjs";

import {alertOperator} from "./service-ops.mjs";
import {archiveOrder,queueInvoice,archiveInvoices,recordAdjustment,cleanArchive} from "./billing-archive.mjs";
import {formatMarketMoney} from "./pricing-card.mjs";
import {countryNames} from "./countries.mjs";

const euroRates={1:1799,3:1499,6:1299};
export const markets = {
  IN:{country:"india",name:"India",currency:"INR", rates:{1:39900,3:34900,6:31900}},
  DE:{country:"germany",name:"Germany",currency:"EUR",rates:euroRates},
  US:{country:"us",name:"United States",currency:"USD",rates:{1:1999}},
  GB:{country:"gb",name:"United Kingdom",currency:"GBP",rates:{1:1699}},
  AU:{country:"au",name:"Australia",currency:"AUD",rates:{1:2999}},
  INTL:{name:"International",currency:"EUR",rates:euroRates}
};
export function marketForCountry(country){
  if (!Object.hasOwn(countryNames,country) || ["cu","ir","kp","sy"].includes(country))return null;
  if(country==="india")return "IN";
  return ({germany:"DE",us:"US",gb:"GB",au:"AU"})[country] || "INTL";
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
export function indiaUpiConfiguration(env,market){
  const config=env.STRIPE_INDIA_UPI_CONFIGURATION;
  return market==="IN" && typeof config==="string" && /^pmc_[A-Za-z0-9]+$/.test(config)?config:null;
}
export async function paidThrough(env,key){
  const rows=await env.DB.prepare("SELECT months,paid FROM prepaid_orders WHERE account_key=? AND payment_mode=? AND refunded IS NULL AND paid IS NOT NULL AND COALESCE(dispute_status,'won') NOT IN ('needs_response','under_review','lost') ORDER BY paid,id").bind(key,paymentMode(env)).all();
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
async function provider(env,processor,path,body,id,timeout=15000){
  const razorpay=processor==="razorpay";
  const headers={Authorization:razorpay?"Basic "+btoa(env.RAZORPAY_KEY_ID+":"+env.RAZORPAY_KEY_SECRET):"Bearer "+env.STRIPE_SECRET_KEY};
  if(!razorpay)headers["Stripe-Version"]="2026-11-18.endive";
  if(body)headers["Content-Type"]=razorpay?"application/json":"application/x-www-form-urlencoded";
  if(id && !razorpay)headers["Idempotency-Key"]=id;
  const r=await fetch((razorpay?"https://api.razorpay.com/v1/":"https://api.stripe.com/v1/")+path,
    {method:body?"POST":"GET",headers,body:body?(razorpay?JSON.stringify(body):new URLSearchParams(body)):undefined,redirect:"manual",signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Error("Payment service unavailable ("+r.status+")");
  return r.json();
}
// The dashboard preference can be on even when Stripe has not activated UPI.
// Cache only the eligibility result, never a customer's session or credentials.
let indiaEligibility;
async function indiaPaymentOptions(env,id){
  const live=paymentMode(env)==="live";
  if(indiaEligibility?.id===id && indiaEligibility.live===live && indiaEligibility.until>Date.now())return indiaEligibility;
  let card=false,upi=false,ttl=60000;
  try{
    const config=await provider(env,"stripe","payment_method_configurations/"+id,null,null,2500);
    card=config.id===id && config.livemode===live && config.active===true && config.card?.available===true;
    upi=card && config.upi?.available===true;
  }catch{
    // An unreadable configuration must not block the card-only path.
    ttl=10000;
  }
  indiaEligibility={id,live,card,upi,until:Date.now()+ttl};
  return indiaEligibility;
}
export async function indiaUpiAvailable(env,market){
  const id=indiaUpiConfiguration(env,market);
  return !!id && (await indiaPaymentOptions(env,id)).upi;
}
export class PaymentChoiceError extends Error {}
function verifyPaymentChoice(session,method){
  if(method && !(Array.isArray(session.payment_method_types) && session.payment_method_types.includes(method))){
    throw new PaymentChoiceError("That payment option is unavailable. Refresh plans or choose another method.");
  }
}
export async function checkout(env,key,o,id,origin,email,userId,method){
  const db=env.DB;
  if(!enabled(env,o.market,origin))throw Error("Checkout is unavailable");
  const indiaConfig=indiaUpiConfiguration(env,o.market);
  if(method!==undefined && (!indiaConfig || !["card","upi"].includes(method)))
    throw new PaymentChoiceError("Choose a payment option offered for this plan.");
  const indiaOptions=indiaConfig && await indiaPaymentOptions(env,indiaConfig);
  if(method==="upi" && !indiaOptions.upi)
    throw new PaymentChoiceError("UPI is currently unavailable. Pay by card or try again later.");
  const candidateConfig=env["STRIPE_PAYMENT_CONFIGURATION_"+o.market];
  const regionalConfig=typeof candidateConfig==="string" && /^pmc_[A-Za-z0-9]+$/.test(candidateConfig)?candidateConfig:null;
  const invoice=env.STRIPE_INVOICE_PDFS==="1" && paymentMode(env)==="live";
  if(invoice && !env.FINANCE_DB)throw Error("Billing archive unavailable");
  await db.prepare(`INSERT OR IGNORE INTO prepaid_orders(id,account_key,market,months,amount,currency,created,payment_mode,invoice_expected)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ? IS NULL OR EXISTS(SELECT 1 FROM account_lifecycle WHERE user_id=? AND erasing IS NULL)`)
    .bind(id,key,o.market,o.months,o.amount,o.currency,Date.now(),paymentMode(env),Number(invoice),userId??null,userId??null).run();
  const row=await db.prepare("SELECT * FROM prepaid_orders WHERE id=? AND account_key=?").bind(id,key).first();
  if(!row || row.market!==o.market || row.months!==o.months || row.amount!==o.amount || row.currency!==o.currency || row.payment_mode!==paymentMode(env))throw Error("Invalid checkout attempt");
  if(!enabled(env,row.market,origin,row.payment_provider))throw Error("Checkout is unavailable");
  if(email)await rememberRecipient(db,id,email);
  const back=origin+"/plans?order="+id;
  if(row.paid)return back;
  if(method && row.payment_provider!=="stripe")throw new PaymentChoiceError("Choose a new checkout from the plans page.");
  if(row.checkout_url){
    if(method){
      // A repeated attempt must never take someone to a different payment method.
      const existing=await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.provider_id));
      if(existing.livemode!==(row.payment_mode==="live") || existing.client_reference_id!==id || existing.status!=="open")
        throw new PaymentChoiceError("This checkout has ended. Refresh plans to check your pass.");
      verifyPaymentChoice(existing,method);
    }
    return row.checkout_url;
  }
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
    const methodConfig=indiaConfig ? (indiaOptions.card ? indiaConfig : null) : regionalConfig;
    session=await provider(env,"stripe","checkout/sessions",{mode:"payment",client_reference_id:id,"metadata[oneplatform_order_id]":id,integration_identifier:"oneplatform_prepaid_kqvbmzpx",
      ...(methodConfig?{payment_method_configuration:methodConfig}:o.market==="IN"?{"allowed_payment_method_types[0]":"card"}:{}),
      ...(method && methodConfig?{"excluded_payment_method_types[0]":method==="upi"?"card":"upi"}:{}),
      ...(recipient?.email?{customer_email:recipient.email}:{}),
      ...(row.invoice_expected && recipient?.email?{"payment_intent_data[receipt_email]":recipient.email}:{}),
      ...(row.invoice_expected?{"invoice_creation[enabled]":"true","invoice_creation[invoice_data][metadata][oneplatform_order_id]":id}:{}),
      ...(row.invoice_expected && row.market==="DE" && env.DE_KLEINUNTERNEHMER==="1"?{
        "invoice_creation[invoice_data][footer]":"Für in Deutschland nach § 19 UStG steuerfreie Leistungen gilt die Steuerbefreiung für Kleinunternehmer."
      }:{}),
      ...(o.market==="INTL" || env.STRIPE_AUTOMATIC_TAX==="1"?{billing_address_collection:"required"}:{}),
      ...(env.STRIPE_AUTOMATIC_TAX==="1"?{"automatic_tax[enabled]":"true","line_items[0][price_data][tax_behavior]":o.market==="US"?"exclusive":"inclusive","line_items[0][price_data][product_data][tax_code]":env.STRIPE_PRODUCT_TAX_CODE||"txcd_10103000"}:{}),
      "payment_intent_data[metadata][oneplatform_order_id]":id,"adaptive_pricing[enabled]":"false",
      "managed_payments[enabled]":"false","line_items[0][price_data][currency]":o.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]":String(o.amount),"line_items[0][price_data][product_data][name]":name,
      "line_items[0][quantity]":"1",success_url:back,cancel_url:origin+"/plans?cancelled=1"},id);
    if(session.livemode!==(row.payment_mode==="live"))throw Error("Unexpected Stripe account mode");
    verifyPaymentChoice(session,method);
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
  const money=amount=>row.market==="IN"?new Intl.NumberFormat("en-IN",{style:"currency",currency:row.currency}).format(amount/100):formatMarketMoney(row.market,row.currency,amount);
  const charged=row.charged_amount ?? row.amount,price=money(charged);
  const receiptTotal=row.market==="US"?"Price "+money(row.amount)+" + sales tax "+money(charged-row.amount)+" = total "+price:"One-time total: "+price;
  const term=row.months+(german?(row.months===1?" Monat":" Monate"):(row.months===1?" month":" months"));
  const sandbox=row.payment_mode==="test";
  const until=await paidThrough(env,row.account_key);
  const expiry=new Intl.DateTimeFormat(german?"de-DE":row.market==="US"?"en-US":"en-GB",{dateStyle:"long",timeZone:"UTC"}).format(until);
  const message=serviceMessage({language:german?"de":"en",subject:german?"Ihr One Platform Pro-Zugang ist aktiv":"Your One Platform Pro pass is active",
    action:row.invoice_expected?{label:german?"Bestellung und Rechnung ansehen":"View order and invoice",url:(env.STRIPE_LIVE_ORIGIN || "https://app.oneplatformcareers.com")+"/plans?order="+encodeURIComponent(row.id)}:undefined,
    paragraphs:german?["Ihr Pro-Zugang ist freigeschaltet. Sie können jetzt Ihren Lebenslauf an eine Stelle anpassen und das passende Anschreiben erstellen.",
      "Laufzeit: "+term+". Einmaliger Gesamtbetrag: "+price+". Ihr Zugang verlängert sich nicht automatisch.",
      "Zugang bis "+expiry+" (UTC).",sandbox?"Testzahlung bestätigt. Es wurde kein Geld abgebucht.":"","Bestellreferenz: "+row.id,"Als Verbraucher in der EU können Sie den Vertrag binnen 14 Tagen ab Vertragsschluss durch eine eindeutige Erklärung widerrufen. Sie erreichen uns per E-Mail unter support@oneplatformcareers.com."]:
      ["Your Pro workspace is ready. Open Enhance CV to tailor your résumé to a posting, or start a cover letter for that role.",
      "Pass length: "+term+". "+receiptTotal+". Your pass does not renew automatically.",
      "Access through "+expiry+" (UTC).",sandbox?"This was a test payment. No money was charged.":"","Order reference: "+row.id,(row.market==="GB"?"For cancellation or refund questions, see the prepaid terms and contact support@oneplatformcareers.com.":row.market==="AU"?"For refund enquiries, including questions about Australian consumer guarantees, contact support@oneplatformcareers.com.":"For billing or refund questions, contact support@oneplatformcareers.com.")]});
  const delivery=await sendServiceMail(env,{to:receipt.email,id:"pro-confirmation-"+row.id,message});
  if(delivery!=="preview" && delivery!=="accepted")return delivery;
  const state=delivery==="accepted"?"sent":"preview";
  await env.DB.prepare("UPDATE payment_confirmations SET state=?, email=CASE WHEN ?='sent' THEN '' ELSE email END WHERE order_id=? AND state<>'sent'").bind(state,state,row.id).run();
  return state;
}

function checkoutTotalMatches(row,session){
  if(session.amount_total===row.amount)return true;
  return row.market==="US" && session.automatic_tax?.enabled===true && session.automatic_tax.status==="complete" &&
    session.amount_subtotal===row.amount && Number.isSafeInteger(session.total_details?.amount_tax) &&
    session.total_details.amount_tax>0 && session.amount_total===row.amount+session.total_details.amount_tax;
}
export async function confirmOrder(env,row){
  if(row.payment_mode!==paymentMode(env) || row.refunded)return false;
  if(row.paid || !row.provider_id){
    if(row.paid && env.FINANCE_DB)await archiveOrder(env,row);
    return Boolean(row.paid);
  }
  const razorpay=row.payment_provider==="razorpay";
  const p=await provider(env,row.payment_provider,(razorpay?"payment_links/":"checkout/sessions/")+encodeURIComponent(row.provider_id));
  const ok=razorpay ? p.id===row.provider_id && p.status==="paid" && p.reference_id===row.id && p.amount_paid===row.amount :
    p.id===row.provider_id && p.livemode===(row.payment_mode==="live") && p.mode==="payment" && p.payment_status==="paid" && p.client_reference_id===row.id && checkoutTotalMatches(row,p);
  if(!ok || p.currency?.toUpperCase()!==row.currency || (p.automatic_tax?.enabled && p.automatic_tax.status!=="complete")){
    if(p.payment_status==="paid")await alertOperator(env,"paid_order_verification_failed");
    return false;
  }
  await env.DB.prepare("UPDATE prepaid_orders SET paid=?,stripe_intent=?,charged_amount=? WHERE id=? AND paid IS NULL AND refunded IS NULL").bind(Date.now(),razorpay?null:p.payment_intent || null,razorpay?row.amount:p.amount_total,row.id).run();
  const paid=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND paid IS NOT NULL AND refunded IS NULL").bind(row.id).first();
  if(paid){
    Object.assign(row,paid);
    if(env.FINANCE_DB)await archiveOrder(env,paid);
  }
  return Boolean(paid);
}

// Resolve an outstanding Checkout before its association with the account is erased.
export async function settleForErasure(env,row){
  if(row.paid || row.refunded){await archiveOrder(env,row);return true;}
  if(row.settled_unpaid)return true;
  if(!row.provider_id)return row.created<Date.now()-2*86400000;
  if(row.payment_provider!=="stripe" || row.payment_mode!==paymentMode(env))return row.payment_mode==="test" && row.created<Date.now()-30*86400000;
  const path="checkout/sessions/"+encodeURIComponent(row.provider_id);
  let session=await provider(env,"stripe",path);
  if(session.id!==row.provider_id || session.client_reference_id!==row.id || session.livemode!==(row.payment_mode==="live"))return false;
  if(session.status==="open")session=await provider(env,"stripe",path+"/expire",{},"expire-"+row.id);
  if(session.payment_status==="paid")return confirmOrder(env,row);
  return session.status==="expired" && session.payment_status==="unpaid";
}

export async function maintainBilling(env){
  const rows=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE paid IS NULL AND refunded IS NULL AND created<? AND next_check<=? ORDER BY next_check,created LIMIT 8").bind(Date.now()-30*86400000,Date.now()).all();
  for(const row of rows.results){
    await env.DB.prepare("UPDATE prepaid_orders SET next_check=? WHERE id=?").bind(Date.now()+86400000,row.id).run();
    try{
      if(await settleForErasure(env,row))await env.DB.prepare("DELETE FROM prepaid_orders WHERE id=? AND paid IS NULL AND refunded IS NULL").bind(row.id).run();
    }catch{await alertOperator(env,"checkout_cleanup_retry");}
  }
  if(!env.FINANCE_DB)return;
  // After access and the billing support window end, keep just restricted evidence.
  const old=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE payment_mode='live' AND (paid IS NOT NULL OR refunded IS NOT NULL) AND COALESCE(refunded,paid)<? AND next_check<=? ORDER BY next_check LIMIT 8").bind(Date.now()-30*86400000,Date.now()).all();
  for(const row of old.results){
    await env.DB.prepare("UPDATE prepaid_orders SET next_check=? WHERE id=?").bind(Date.now()+86400000,row.id).run();
    if(!row.refunded && await paidThrough(env,row.account_key)>Date.now()-30*86400000)continue;
    if(row.dispute_status && !["won","lost","warning_closed"].includes(row.dispute_status))continue;
    await archiveOrder(env,row);
    await env.DB.prepare("DELETE FROM prepaid_orders WHERE id=?").bind(row.id).run();
  }
  const missing=await env.FINANCE_DB.prepare("SELECT order_id,session_id FROM billing_evidence b WHERE invoice_expected=1 AND invoice_pdf IS NULL AND retry_after<=unixepoch() AND NOT EXISTS(SELECT 1 FROM invoice_archive_jobs j WHERE j.order_id=b.order_id) ORDER BY retry_after LIMIT 4").bind().all();
  for(const row of missing.results){
    await env.FINANCE_DB.prepare("UPDATE billing_evidence SET retry_after=unixepoch()+3600 WHERE order_id=?").bind(row.order_id).run();
    try{
      const session=await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.session_id)+"?expand%5B%5D=invoice");
      if(!session.invoice?.invoice_pdf)throw Error("Waiting for invoice");
      await queueInvoice(env,session.invoice);
    }catch{await alertOperator(env,"invoice_archive_retry");}
  }
  await archiveInvoices(env,()=>alertOperator(env,"invoice_archive_retry"));
  await cleanArchive(env.FINANCE_DB);
}
export async function webhook(req,env,razorpay,ctx){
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
  if(!razorpay && event.type==="invoice.paid" && env.FINANCE_DB){
    await queueInvoice(env,obj);
    ctx?.waitUntil(archiveInvoices(env,()=>alertOperator(env,"invoice_archive_retry")));
  }
  if(!razorpay && ["checkout.session.expired","checkout.session.async_payment_failed"].includes(event.type) && obj?.client_reference_id && obj.payment_status!=="paid"){
    await env.DB.prepare("UPDATE prepaid_orders SET settled_unpaid=1 WHERE id=? AND provider_id=? AND payment_mode=? AND paid IS NULL").bind(obj.client_reference_id,obj.id,mode).run();
  }
  if(!razorpay && ["charge.dispute.created","charge.dispute.updated","charge.dispute.closed","charge.refunded"].includes(event.type) && typeof obj?.payment_intent==="string"){
    let order=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE stripe_intent=? AND payment_mode=?").bind(obj.payment_intent,mode).first();
    if(!order && obj.metadata?.oneplatform_order_id && obj.refunded!==true){
      const candidate=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND payment_mode=?").bind(obj.metadata.oneplatform_order_id,mode).first();
      if(candidate){
        if(!await confirmOrder(env,candidate))return new Response("Payment reconciliation pending",{status:503});
        order=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND stripe_intent=?").bind(candidate.id,obj.payment_intent).first();
      }
    }
    if(event.type.startsWith("charge.dispute.")){
      if(!order && env.FINANCE_DB && !await env.FINANCE_DB.prepare("SELECT 1 FROM billing_evidence WHERE intent=?").bind(obj.payment_intent).first()){
        await alertOperator(env,"unmatched_payment_dispute");return new Response("Payment reconciliation pending",{status:503});
      }
      if(order && obj.amount<=(order.charged_amount ?? order.amount) && obj.currency?.toUpperCase()===order.currency && typeof obj.status==="string"){
        await env.DB.prepare("UPDATE prepaid_orders SET dispute_status=? WHERE id=? AND COALESCE(dispute_status,'') NOT IN ('won','lost')").bind(obj.status,order.id).run();
      }
    }
    await recordAdjustment(env,event,obj.payment_intent,order);
  }
  if(!razorpay && event.type==="charge.refunded" && obj?.refunded===true && obj.amount_refunded===obj.amount && typeof obj.payment_intent==="string"){
    const row=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE payment_provider='stripe' AND payment_mode=? AND (stripe_intent=? OR id=?) LIMIT 1")
      .bind(mode,obj.payment_intent,obj.metadata?.oneplatform_order_id || "").first();
    if(row && !row.refunded && obj.currency?.toUpperCase()===row.currency && (obj.amount===(row.charged_amount ?? row.amount) || (row.market==="US" && !row.charged_amount))){
      // Refund delivery can precede the successful Checkout event. Verify the intent through its session.
      if(!row.provider_id)return new Response("Session pending",{status:503});
      const session=row.stripe_intent && !(row.market==="US" && row.charged_amount==null)?null:await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.provider_id));
      if(session && (session.id!==row.provider_id || session.payment_intent!==obj.payment_intent || session.client_reference_id!==row.id || session.livemode!==(mode==="live") || session.currency?.toUpperCase()!==row.currency || !checkoutTotalMatches(row,session) || session.amount_total!==obj.amount))return new Response("Payment pending",{status:503});
      const intent=row.stripe_intent || session?.payment_intent;
      if(!intent)return new Response("Intent pending",{status:503});
      if(intent===obj.payment_intent){
        const stamp=Date.now();
        await env.DB.prepare("UPDATE prepaid_orders SET refunded=?,stripe_intent=?,charged_amount=COALESCE(charged_amount,?) WHERE id=? AND refunded IS NULL").bind(stamp,intent,obj.amount,row.id).run();
        if(env.FINANCE_DB)await recordAdjustment(env,event,intent,{...row,refunded:stamp,stripe_intent:intent,charged_amount:obj.amount});
      }
    }
  }
  if((razorpay?event.event==="payment_link.paid":["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)) && obj){
    const ref=razorpay?obj.reference_id:obj.client_reference_id;
    if(ref && (razorpay || obj.payment_status==="paid")){
      const row=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND payment_provider=? AND payment_mode=?").bind(ref,razorpay?"razorpay":"stripe",mode).first();
      if(!row && env.FINANCE_DB && await env.FINANCE_DB.prepare("SELECT 1 FROM billing_evidence WHERE order_id=? AND session_id=?").bind(ref,obj.id).first())return new Response("OK");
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
