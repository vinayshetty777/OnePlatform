export const markets = {
  IN:{currency:"INR", rates:{1:39900,4:34900,8:31900,12:29900}},
  DE:{currency:"EUR", rates:{1:1999,4:1799,6:1499,12:1299}}
};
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
export async function paidThrough(db,key){
  const rows=await db.prepare("SELECT months,paid FROM prepaid_orders WHERE account_key=? AND paid IS NOT NULL ORDER BY paid,id").bind(key).all();
  return accessEnd(rows.results);
}
export function enabled(env,market){
  return market==="IN" ? !!(env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") && env.RAZORPAY_KEY_SECRET)
    : !!env.STRIPE_SECRET_KEY?.startsWith("sk_test_");
}
async function provider(env,market,path,body,id){
  const india=market==="IN";
  const headers={Authorization:india?"Basic "+btoa(env.RAZORPAY_KEY_ID+":"+env.RAZORPAY_KEY_SECRET):"Bearer "+env.STRIPE_SECRET_KEY};
  if(body)headers["Content-Type"]=india?"application/json":"application/x-www-form-urlencoded";
  if(id && !india)headers["Idempotency-Key"]=id;
  const r=await fetch((india?"https://api.razorpay.com/v1/":"https://api.stripe.com/v1/")+path,
    {method:body?"POST":"GET",headers,body:body?(india?JSON.stringify(body):new URLSearchParams(body)):undefined,redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error("Payment service unavailable ("+r.status+")");
  return r.json();
}
export async function checkout(env,key,o,id,origin){
  const db=env.DB;
  await db.prepare("INSERT OR IGNORE INTO prepaid_orders(id,account_key,market,months,amount,currency,created) VALUES(?,?,?,?,?,?,?)")
    .bind(id,key,o.market,o.months,o.amount,o.currency,Date.now()).run();
  const row=await db.prepare("SELECT * FROM prepaid_orders WHERE id=? AND account_key=?").bind(id,key).first();
  if(!row || row.market!==o.market || row.months!==o.months)throw Error("Invalid checkout attempt");
  const back=origin+"/plans?order="+id;
  if(row.paid)return back;
  if(row.checkout_url)return row.checkout_url;
  const name="One Platform Pro - "+o.months+" month"+(o.months===1?"":"s");
  let session;
  if(o.market==="IN"){
    // Recover a link created before a network interruption using its unique reference.
    const found=await provider(env,"IN","payment_links?reference_id="+id);
    session=found.payment_links?.find(link=>link.reference_id===id);
    session??=await provider(env,"IN","payment_links",{amount:o.amount,currency:o.currency,accept_partial:false,
      reference_id:id,description:name,callback_url:back,callback_method:"get",
      options:{checkout:{method:{upi:true,card:true,netbanking:true,emi:false,paylater:false}}}});
  }else{
    session=await provider(env,"DE","checkout/sessions",{mode:"payment",client_reference_id:id,
      "payment_method_types[0]":"card","line_items[0][price_data][currency]":"eur",
      "line_items[0][price_data][unit_amount]":String(o.amount),"line_items[0][price_data][product_data][name]":name,
      "line_items[0][quantity]":"1",success_url:back,cancel_url:origin+"/plans"},id);
  }
  const link=session.url || session.short_url;
  if(!link || !session.id)throw Error("Missing checkout link");
  await db.prepare("UPDATE prepaid_orders SET provider_id=?,checkout_url=? WHERE id=?").bind(session.id,link,id).run();
  return link;
}
export async function confirmOrder(env,row){
  if(row.paid || !row.provider_id)return Boolean(row.paid);
  const india=row.market==="IN";
  const p=await provider(env,row.market,(india?"payment_links/":"checkout/sessions/")+encodeURIComponent(row.provider_id));
  const ok=india ? p.status==="paid" && p.reference_id===row.id && p.amount_paid===row.amount :
    p.mode==="payment" && p.payment_status==="paid" && p.client_reference_id===row.id && p.amount_total===row.amount;
  if(!ok || p.currency?.toUpperCase()!==row.currency)return false;
  await env.DB.prepare("UPDATE prepaid_orders SET paid=? WHERE id=? AND paid IS NULL").bind(Date.now(),row.id).run();
  return true;
}
export async function webhook(req,env,india){
  const secret=india?env.RAZORPAY_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET;
  if(!secret)return new Response("Unconfigured",{status:503});
  const body=await req.text();
  const header=req.headers.get(india?"x-razorpay-signature":"stripe-signature") || "";
  const timestamp=header.match(/(?:^|,)t=(\d+)/)?.[1];
  if(!india && (!timestamp || Math.abs(Date.now()/1000-Number(timestamp))>300))return new Response("Invalid timestamp",{status:400});
  const signatures=india?[header]:header.split(",").filter(v=>v.startsWith("v1=")).map(v=>v.slice(3));
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  let valid=false;
  for(const sig of signatures)if(/^[a-f0-9]{64}$/i.test(sig) && await crypto.subtle.verify("HMAC",key,
    Uint8Array.from(sig.match(/../g),v=>parseInt(v,16)),enc.encode(india?body:timestamp+"."+body)))valid=true;
  if(!valid)return new Response("Invalid signature",{status:400});
  const event=JSON.parse(body);
  const obj=india?event.payload?.payment_link?.entity:event.data?.object;
  if((india?event.event==="payment_link.paid":event.type==="checkout.session.completed") && obj){
    const ref=india?obj.reference_id:obj.client_reference_id;
    if(ref){
      const row=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE id=? AND market=?").bind(ref,india?"IN":"DE").first();
      if(row && (!row.provider_id || !await confirmOrder(env,row)))return new Response("Payment pending",{status:503});
    }
  }
  return new Response("OK");
}
