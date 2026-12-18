import * as Razorpay from "./razorpay.mjs";
import {deliveryMode,sendServiceMail,serviceMessage} from "./service-mail.mjs";

import {alertOperator} from "./service-ops.mjs";
import {archiveOrder,queueInvoice,archiveInvoices,recordAdjustment,cleanArchive} from "./billing-archive.mjs";
import {formatMarketMoney,passTerm} from "./pricing-card.mjs";
import {countryNames} from "./countries.mjs";

const euroPricing={currency:"EUR",weekly:399,rates:{1:1999,3:1699,6:1499}};
export const markets = {
  IN:{country:"india",name:"India",currency:"INR",weekly:16900,rates:{1:45900,3:37900,6:34900}},
  DE:{country:"germany",name:"Germany",...euroPricing},
  US:{country:"us",name:"United States",currency:"USD",rates:{1:1999}},
  GB:{country:"gb",name:"United Kingdom",currency:"GBP",rates:{1:1699}},
  AU:{country:"au",name:"Australia",currency:"AUD",rates:{1:2999}},
  INTL:{name:"International",...euroPricing}
};
// Paid access and legacy orders are reconciled independently of new market eligibility.
export function launchCountry(country,scope){
  return Object.hasOwn(countryNames,country) && (scope===undefined ||
    (typeof scope==="string" && scope.split(/[,\s]+/).includes(country)));
}
export function marketForCountry(country,scope){
  if(!launchCountry(country,scope))return null;
  if (!Object.hasOwn(countryNames,country) || ["cu","ir","kp","sy"].includes(country))return null;
  if(country==="india")return "IN";
  return ({germany:"DE",us:"US",gb:"GB",au:"AU"})[country] || "INTL";
}
// Midnight in Berlin on 27 December is 23:00 UTC on 26 December.
const christmasStart=Date.parse("2026-12-16T00:00:00+01:00");
const christmasEnd=Date.parse("2026-12-27T00:00:00+01:00");
const christmasRates={1:1499,3:1199,6:999};
const decemberRates={1:2499,3:2199,6:1900};
export function euroSchedule(env,now=Date.now()){
  if(env.EUR_CHRISTMAS_2026!=="1" || now<christmasStart)return null;
  if(now>=christmasEnd)return {rates:decemberRates};
  return {rates:christmasRates,reference:decemberRates};
}
export function offersForMarket(code,schedule){
  if(!Object.hasOwn(markets,code))return [];
  const plans=Object.keys(markets[code].rates).map(term=>offer(code,Number(term),0,schedule));
  if(markets[code].weekly)plans.unshift(offer(code,0,7));
  return plans;
}
export function offer(country,months,days=0,schedule){
  const m=Object.hasOwn(markets,country) && markets[country];
  if(days!==0)return days===7 && months===0 && m.weekly
    ? {market:country,months,days,currency:m.currency,amount:m.weekly} : null;
  if(!m || !Number.isInteger(months) || !Object.hasOwn(m.rates,months)) return null;
  const euro=m.currency==="EUR" && schedule;
  const amount=(euro ? euro.rates : m.rates)[months]*months;
  return {market:country,months,currency:m.currency,amount,
    ...(euro?.reference && {christmas:true,standardAmount:euro.reference[months]*months})};
}
export function accessEnd(rows){
  let end=0;
  for(const row of rows){
    const d=new Date(Math.max(end,row.paid)),day=d.getUTCDate();
    if(row.days===7 && row.months===0){
      d.setUTCDate(day+7);
      end=d.getTime();
      continue;
    }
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
  // Replay the free calendar month in chronological order with real passes.
  // Refunds remove only the paid event. No synthetic order or invoice is created.
  const rows=await env.DB.prepare(`SELECT months,days,paid FROM (
    SELECT months,days,paid,id FROM prepaid_orders
      WHERE account_key=? AND payment_mode=? AND refunded IS NULL AND paid IS NOT NULL
      AND COALESCE(dispute_status,'won') NOT IN ('needs_response','under_review','lost')
    UNION ALL SELECT 1,0,earned_at,'~referral' FROM referral_codes WHERE account_key=? AND earned_at IS NOT NULL
  ) ORDER BY paid,id`).bind(key,paymentMode(env),key).all();
  return accessEnd(rows.results);
}
export const pauseNotice="New purchases and pass extensions are temporarily paused in India. Existing passes remain valid until they expire. Free tools are still available.";
export function pauseMessageFor(market){
  if(market==="IN")return pauseNotice;
  return "New purchases and pass extensions are temporarily paused for this billing country. Existing passes and free tools remain available.";
}
// Keep the signup list independent of new purchases. Resolve shared INTL
// pricing only after checking the actual account country.
export function purchaseMarket(country,env){
  const market=marketForCountry(country,env.LAUNCH_COUNTRIES);
  if(market==="INTL" && !launchCountry(country,env.PAID_COUNTRIES))return null;
  return market;
}
export function paymentsPaused(env,market){
  const country=markets[market]?.country;
  return (market==="IN" && env.INDIA_PAYMENTS_PAUSED==="1") ||
    (!!country && !launchCountry(country,env.PAID_COUNTRIES));
}
export function indiaCheckout(env,market,origin){
  if(paymentsPaused(env,market))return null;
  if(!Razorpay.selected(env,market,origin))return null;
  return {cardFallback:enabled(env,market,origin,"stripe")};
}
export function enabled(env,market,origin,processor){
  // Explicit processors are also used to reconcile orders issued before a pause.
  if(processor===undefined && paymentsPaused(env,market))return false;
  if(!Object.hasOwn(markets,market))return false;
  const mode=paymentMode(env);
  if(processor===undefined && Razorpay.selected(env,market,origin))return true;
  if(processor==="razorpay")return market==="IN" && Razorpay.configured(env,origin);
  if(processor!==undefined && processor!=="stripe")return false;
  if(mode==="live"){
    return !env.LOCAL_CV_PREVIEW && !env.localAuth &&
      typeof origin==="string" && origin.startsWith("https://") && origin===env.STRIPE_LIVE_ORIGIN &&
      /^(?:sk|rk)_live_.+/.test(env.STRIPE_SECRET_KEY || "") && /^whsec_.+/.test(env.STRIPE_WEBHOOK_SECRET || "");
  }
  return mode==="test" && /^(?:sk|rk)_test_.+/.test(env.STRIPE_SECRET_KEY || "");
}
async function provider(env,processor,path,body,id,timeout=15000){
  if(processor!=="stripe")throw Error("Invalid payment processor");
  const headers={Authorization:"Bearer "+env.STRIPE_SECRET_KEY,"Stripe-Version":"2026-11-18.endive"};
  if(body)headers["Content-Type"]="application/x-www-form-urlencoded";
  if(id)headers["Idempotency-Key"]=id;
  const r=await fetch("https://api.stripe.com/v1/"+path,
    {method:body?"POST":"GET",headers,body:body?new URLSearchParams(body):undefined,redirect:"manual",signal:AbortSignal.timeout(timeout)});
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
  if(paymentsPaused(env,market))return false;
  const id=indiaUpiConfiguration(env,market);
  return !!id && (await indiaPaymentOptions(env,id)).upi;
}
export class PaymentChoiceError extends Error {}
function verifyPaymentChoice(session,method){
  if(method && !(Array.isArray(session.payment_method_types) && session.payment_method_types.includes(method))){
    throw new PaymentChoiceError("That payment option is unavailable. Refresh plans or choose another method.");
  }
}
export async function checkout(env,key,o,id,origin,email,userId,method,template,billingCountry){
  const db=env.DB;
  if(env.PAID_COUNTRIES!==undefined && purchaseMarket(billingCountry,env)!==o.market)
    throw Error("Checkout is unavailable for this billing country");
  if(!enabled(env,o.market,origin))throw Error("Checkout is unavailable");
  const india=indiaCheckout(env,o.market,origin);
  const processor=india && method!=="card"?"razorpay":"stripe";
  const indiaConfig=india?null:indiaUpiConfiguration(env,o.market);
  if(method!==undefined && (india ? !(method==="razorpay" || (method==="card" && india.cardFallback))
      : !indiaConfig || !["card","upi"].includes(method)))
    throw new PaymentChoiceError("Choose a payment option offered for this plan.");
  const indiaOptions=indiaConfig && await indiaPaymentOptions(env,indiaConfig);
  if(method==="upi" && !indiaOptions.upi)
    throw new PaymentChoiceError("UPI is currently unavailable. Pay by card or try again later.");
  const candidateConfig=env["STRIPE_PAYMENT_CONFIGURATION_"+o.market];
  const regionalConfig=typeof candidateConfig==="string" && /^pmc_[A-Za-z0-9]+$/.test(candidateConfig)?candidateConfig:null;
  const invoice=processor==="stripe" && env.STRIPE_INVOICE_PDFS==="1" && paymentMode(env)==="live";
  if(invoice && !env.FINANCE_DB)throw Error("Billing archive unavailable");
  // Erasure removes the workspace order. Never let a client reuse its reference
  // to rediscover an archived paid link and start another pass.
  if(processor==="razorpay" && paymentMode(env)==="live" &&
     await env.FINANCE_DB.prepare("SELECT 1 FROM billing_evidence WHERE order_id=?").bind(id).first())
    throw new PaymentChoiceError("This checkout has ended. Refresh plans to check your pass.");
  await db.prepare(`INSERT OR IGNORE INTO prepaid_orders(id,account_key,market,months,days,amount,currency,created,payment_mode,invoice_expected,payment_provider)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ? IS NULL OR EXISTS(SELECT 1 FROM account_lifecycle WHERE user_id=? AND erasing IS NULL)`)
    .bind(id,key,o.market,o.months,o.days??0,o.amount,o.currency,Date.now(),paymentMode(env),Number(invoice),processor,userId??null,userId??null).run();
  const row=await db.prepare("SELECT * FROM prepaid_orders WHERE id=? AND account_key=?").bind(id,key).first();
  if(!row || row.market!==o.market || row.months!==o.months || row.days!==(o.days??0) || row.currency!==o.currency || row.payment_mode!==paymentMode(env))throw Error("Invalid checkout attempt");
  if(row.amount!==o.amount)throw new PaymentChoiceError("The price changed. Refresh plans to review the new total.");
  if(row.payment_provider!==processor)throw new PaymentChoiceError("This checkout belongs to another payment option. Refresh plans to check your pass.");
  if(!enabled(env,row.market,origin,row.payment_provider))throw Error("Checkout is unavailable");
  if(row.refunded || row.settled_unpaid)throw new PaymentChoiceError("This checkout has ended. Refresh plans to start another checkout.");
  if(email && !row.paid)await rememberRecipient(db,id,email);
  const design=template?"&template="+encodeURIComponent(template):"";
  const back=origin+"/plans?order="+id+design;
  if(row.paid)return back;
  if(row.checkout_url && processor==="stripe"){
    if(method){
      // A repeated attempt must never take someone to a different payment method.
      const existing=await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.provider_id));
      if(existing.livemode!==(row.payment_mode==="live") || existing.client_reference_id!==id || existing.status!=="open")
        throw new PaymentChoiceError("This checkout has ended. Refresh plans to check your pass.");
      verifyPaymentChoice(existing,method);
    }
    return row.checkout_url;
  }
  const name="One Platform Pro - "+passTerm(o);
  let session;
  if(row.payment_provider==="razorpay"){
    session=await Razorpay.createLink(env,row,back,name);
  }else{
    const recipient=await db.prepare("SELECT email FROM payment_confirmations WHERE order_id=?").bind(id).first();
    const methodConfig=indiaConfig ? (indiaOptions.card ? indiaConfig : null) : regionalConfig;
    session=await provider(env,"stripe","checkout/sessions",{mode:"payment",client_reference_id:id,"metadata[oneplatform_order_id]":id,integration_identifier:"oneplatform_prepaid_kqvbmzpx",
      ...(row.currency==="EUR"?{allow_promotion_codes:"true"}:{}),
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
      "line_items[0][quantity]":"1",success_url:back,cancel_url:origin+"/plans?cancelled=1"+design},id);
    if(session.livemode!==(row.payment_mode==="live"))throw Error("Unexpected Stripe account mode");
    verifyPaymentChoice(session,method);
  }
  const link=session.url;
  if(!link || !session.id)throw Error("Missing checkout link");
  await db.prepare("UPDATE prepaid_orders SET provider_id=?,checkout_url=? WHERE id=? AND paid IS NULL AND refunded IS NULL AND settled_unpaid=0").bind(session.id,link,id).run();
  return link;
}
export async function rememberRecipient(db,id,email){
  if(email)await db.prepare("INSERT OR IGNORE INTO payment_confirmations(order_id,email) VALUES(?,?)").bind(id,email).run();
}

export async function confirmation(env,row){
  if(row.payment_mode!==paymentMode(env) || !await env.DB.prepare("SELECT 1 FROM prepaid_orders WHERE id=? AND paid IS NOT NULL AND refunded IS NULL AND COALESCE(dispute_status,'won') NOT IN ('needs_response','under_review','lost')").bind(row.id).first())return "unconfigured";
  const receipt=await env.DB.prepare("SELECT email,state FROM payment_confirmations WHERE order_id=?").bind(row.id).first();
  if(!receipt || (!receipt.email && receipt.state==="pending"))return "unconfigured";
  if(receipt.state==="sent" || (receipt.state==="preview" && deliveryMode(env)!=="live"))return receipt.state;
  const german=row.market==="DE";
  const money=amount=>row.market==="IN"?new Intl.NumberFormat("en-IN",{style:"currency",currency:row.currency}).format(amount/100):formatMarketMoney(row.market,row.currency,amount);
  const charged=row.charged_amount ?? row.amount;
  const price=money(charged)+(row.currency==="EUR" && charged<row.amount?
    (german?" (Rabatt: ":" (promo discount: ")+money(row.amount-charged)+")":"");
  const receiptTotal=row.market==="US"?"Price "+money(row.amount)+" + sales tax "+money(charged-row.amount)+" = total "+price:"One-time total: "+price;
  const term=passTerm(row,german);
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

function stripeSettled(session){
  return session.payment_status==="paid" ||
    (session.payment_status==="no_payment_required" && session.status==="complete" && session.amount_total===0);
}
function checkoutTotalMatches(row,session){
  // EUR prices include tax. Only Stripe's retrieved session can authorize a discount.
  const discount=session.total_details?.amount_discount ?? 0;
  if(discount!==0){
    return row.currency==="EUR" && session.allow_promotion_codes===true && session.status==="complete" &&
      session.amount_subtotal===row.amount && Number.isSafeInteger(discount) && discount>0 && discount<=row.amount &&
      (session.total_details.amount_shipping ?? 0)===0 && session.amount_total===row.amount-discount;
  }
  if(session.amount_total===row.amount)return true;
  return row.market==="US" && session.automatic_tax?.enabled===true && session.automatic_tax.status==="complete" &&
    session.amount_subtotal===row.amount && Number.isSafeInteger(session.total_details?.amount_tax) &&
    session.total_details.amount_tax>0 && session.amount_total===row.amount+session.total_details.amount_tax;
}
export async function confirmOrder(env,row){
  if(row.payment_mode!==paymentMode(env) || row.refunded)return false;
  const razorpay=row.payment_provider==="razorpay";
  if(row.paid || (razorpay && row.settled_unpaid) || (!row.provider_id && !razorpay)){
    if(row.paid && env.FINANCE_DB)await archiveOrder(env,row);
    return Boolean(row.paid);
  }
  const p=razorpay?await Razorpay.lookup(env,row):await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.provider_id));
  if(!p)return false;
  if(razorpay && ["cancelled","expired"].includes(p.status)){
    await env.DB.prepare("UPDATE prepaid_orders SET settled_unpaid=1 WHERE id=? AND paid IS NULL").bind(row.id).run();
    row.settled_unpaid=1;
    return false;
  }
  const ok=razorpay ? p.status==="paid" && p.amount_paid===row.amount :
    p.id===row.provider_id && p.livemode===(row.payment_mode==="live") && p.mode==="payment" && stripeSettled(p) && p.client_reference_id===row.id && checkoutTotalMatches(row,p);
  if(!ok || p.currency?.toUpperCase()!==row.currency || (p.automatic_tax?.enabled && p.automatic_tax.status!=="complete")){
    if(stripeSettled(p))await alertOperator(env,"paid_order_verification_failed");
    return false;
  }
  // The existing unique intent column holds disjoint Stripe pi_ and Razorpay pay_ IDs.
  const capture=razorpay?await Razorpay.captured(env,row,p):null;
  const stamp=Date.now(), refunded=capture?.amount_refunded===row.amount?stamp:null;
  await env.DB.prepare("UPDATE prepaid_orders SET paid=?,stripe_intent=?,charged_amount=?,refunded=?,settled_unpaid=0 WHERE id=? AND paid IS NULL AND refunded IS NULL")
    .bind(stamp,capture?.id ?? p.payment_intent ?? null,razorpay?row.amount:p.amount_total,refunded,row.id).run();
  const paid=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND paid IS NOT NULL").bind(row.id).first();
  if(paid){
    Object.assign(row,paid);
    if(env.FINANCE_DB)await archiveOrder(env,paid);
  }
  return Boolean(paid && !paid.refunded);
}

// Resolve an outstanding Checkout before its association with the account is erased.
export async function settleForErasure(env,row){
  if(row.paid || row.refunded){await archiveOrder(env,row);return true;}
  if(row.settled_unpaid)return true;
  if(row.payment_provider==="razorpay" && row.payment_mode===paymentMode(env)){
    const link=await Razorpay.lookup(env,row,true);
    if(!link)return row.created<Date.now()-2*86400000;
    if(link.status==="paid")return await confirmOrder(env,row) || !!row.refunded;
    return ["cancelled","expired"].includes(link.status);
  }
  if(!row.provider_id)return row.created<Date.now()-2*86400000;
  if(row.payment_provider!=="stripe" || row.payment_mode!==paymentMode(env))return row.payment_mode==="test" && row.created<Date.now()-30*86400000;
  const path="checkout/sessions/"+encodeURIComponent(row.provider_id);
  let session=await provider(env,"stripe",path);
  if(session.id!==row.provider_id || session.client_reference_id!==row.id || session.livemode!==(row.payment_mode==="live"))return false;
  if(session.status==="open")session=await provider(env,"stripe",path+"/expire",{},"expire-"+row.id);
  if(stripeSettled(session))return confirmOrder(env,row);
  return session.status==="expired" && session.payment_status==="unpaid";
}

export async function maintainBilling(env){
  // Keep the financial record separate from transient checkout URLs and delivery addresses.
  // Preserve the full seven-day retry window and unresolved payments.
  const mode=paymentMode(env);
  await env.DB.prepare(`UPDATE prepaid_orders SET checkout_url=NULL WHERE id IN (
    SELECT id FROM prepaid_orders WHERE payment_mode=? AND checkout_url IS NOT NULL
    AND (paid IS NOT NULL OR refunded IS NOT NULL OR settled_unpaid=1) LIMIT 100)`).bind(mode).run();
  await env.DB.prepare(`UPDATE payment_confirmations SET email='' WHERE order_id IN (
    SELECT c.order_id FROM payment_confirmations c JOIN prepaid_orders o ON o.id=c.order_id
    WHERE o.payment_mode=? AND c.email<>'' AND (o.settled_unpaid=1 OR o.refunded IS NOT NULL
    OR c.state='sent' OR o.paid<=?) LIMIT 100)`).bind(mode,Date.now()-7*86400000).run();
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
  const origin=new URL(req.url).origin;
  if(!secret || (razorpay?!Razorpay.configured(env,origin):mode==="live" && !enabled(env,"DE",origin,"stripe")))return new Response("Unconfigured",{status:503});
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
  if(razorpay){
    if(env.RAZORPAY_ACCOUNT_ID && event.account_id!==env.RAZORPAY_ACCOUNT_ID)return new Response("Invalid account",{status:400});
    const result=await Razorpay.adjustment(env,event,mode);
    if(result)return result;
  }
  const obj=razorpay?event.payload?.payment_link?.entity:event.data?.object;
  if(!razorpay && event.type==="invoice.paid" && env.FINANCE_DB){
    await queueInvoice(env,obj);
    ctx?.waitUntil(archiveInvoices(env,()=>alertOperator(env,"invoice_archive_retry")));
  }
  if(!razorpay && ["checkout.session.expired","checkout.session.async_payment_failed"].includes(event.type) && obj?.client_reference_id && obj.payment_status!=="paid"){
    await env.DB.prepare("UPDATE prepaid_orders SET settled_unpaid=1 WHERE id=? AND provider_id=? AND payment_provider='stripe' AND payment_mode=? AND paid IS NULL").bind(obj.client_reference_id,obj.id,mode).run();
  }
  if(!razorpay && ["charge.dispute.created","charge.dispute.updated","charge.dispute.closed","charge.refunded"].includes(event.type) && typeof obj?.payment_intent==="string"){
    let order=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE payment_provider='stripe' AND stripe_intent=? AND payment_mode=?").bind(obj.payment_intent,mode).first();
    if(!order && obj.metadata?.oneplatform_order_id && obj.refunded!==true){
      const candidate=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND payment_provider='stripe' AND payment_mode=?").bind(obj.metadata.oneplatform_order_id,mode).first();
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
    const verifyTotal=row?.charged_amount==null && (row?.market==="US" || row?.currency==="EUR");
    if(row && !row.refunded && obj.currency?.toUpperCase()===row.currency && (obj.amount===(row.charged_amount ?? row.amount) || verifyTotal)){
      // Refund delivery can precede the successful Checkout event. Verify the intent through its session.
      if(!row.provider_id)return new Response("Session pending",{status:503});
      const session=row.stripe_intent && !verifyTotal?null:await provider(env,"stripe","checkout/sessions/"+encodeURIComponent(row.provider_id));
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
    if(ref && (razorpay || stripeSettled(obj))){
      const row=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND payment_provider=? AND payment_mode=?").bind(ref,razorpay?"razorpay":"stripe",mode).first();
      if(!row && env.FINANCE_DB && await env.FINANCE_DB.prepare("SELECT 1 FROM billing_evidence WHERE order_id=? AND session_id=?").bind(ref,obj.id).first())return new Response("OK");
      if(!row || (row.provider_id && obj.id!==row.provider_id)){
        if(obj.metadata?.oneplatform_order_id || (ref && row))await alertOperator(env,"paid_order_unmatched");
      }
      if(row && !row.refunded && (!row.provider_id || obj.id===row.provider_id)){
        if((!razorpay && !row.provider_id) || (!await confirmOrder(env,row) && !row.refunded))return new Response("Payment pending",{status:503});
        if(await confirmation(env,row)==="pending")return new Response("Email pending",{status:503});
      }
    }
  }
  return new Response("OK");
}

// Recover paid sessions after a lost webhook or browser redirect. Bound provider calls per cron.
export async function reconcilePayments(env){
  if(!enabled(env,"DE",env.STRIPE_LIVE_ORIGIN) && !Razorpay.configured(env,env.STRIPE_LIVE_ORIGIN))return;
  const now=Date.now();
  const rows=await env.DB.prepare(`SELECT * FROM prepaid_orders WHERE payment_mode=? AND (settled_unpaid=0 OR payment_provider='stripe')
    AND (provider_id IS NOT NULL OR payment_provider='razorpay') AND paid IS NULL AND refunded IS NULL AND next_check<=?
    AND created BETWEEN ? AND ? ORDER BY next_check,created LIMIT 17`)
    .bind(paymentMode(env),now,now-7*86400000,now-15*60000).all();
  const receipts=await env.DB.prepare(`SELECT o.* FROM prepaid_orders o JOIN payment_confirmations c ON o.id=c.order_id
    WHERE o.payment_mode=? AND o.paid IS NOT NULL AND o.refunded IS NULL AND c.state='pending' AND c.email<>'' AND o.paid>?
    AND o.next_check<=? ORDER BY o.next_check,o.paid LIMIT 9`).bind(paymentMode(env),now-7*86400000,now).all();
  if(rows.results.length>16 || receipts.results.length>8)await alertOperator(env,"payment_reconciliation_backlog");
  for(const row of receipts.results.slice(0,8)){
    const claim=await env.DB.prepare("UPDATE prepaid_orders SET next_check=? WHERE id=? AND next_check=? RETURNING id").bind(now+900000,row.id,row.next_check).first();
    if(claim)try{await confirmation(env,row);}catch{await alertOperator(env,"payment_receipt_retry_failed");}
  }
  for(const row of rows.results.slice(0,16)){
    const claimed=await env.DB.prepare("UPDATE prepaid_orders SET next_check=? WHERE id=? AND next_check=? AND paid IS NULL RETURNING id")
      .bind(now+3600000,row.id,row.next_check).first();
    if(!claimed)continue;
    try{
      if(!enabled(env,row.market,env.STRIPE_LIVE_ORIGIN,row.payment_provider))continue;
      if(await confirmOrder(env,row)){
        await alertOperator(env,"paid_access_recovered");
        await confirmation(env,row);
      }
    }catch{await alertOperator(env,"payment_reconciliation_failed");}
  }
}
