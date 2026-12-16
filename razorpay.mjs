import {recordAdjustment} from "./billing-archive.mjs";

// Keep reconciliation available even after new India purchases switch back to Stripe.
export function configured(env,origin){
  const mode=env.STRIPE_MODE || "test";
  if(!env.RAZORPAY_WEBHOOK_SECRET || !env.RAZORPAY_KEY_SECRET)return false;
  if(mode==="test")return /^rzp_test_\w+$/.test(env.RAZORPAY_KEY_ID);
  return mode==="live" && !env.LOCAL_CV_PREVIEW && !env.localAuth && !!env.FINANCE_DB &&
    origin?.startsWith("https://") && origin===env.STRIPE_LIVE_ORIGIN &&
    /^rzp_live_\w+$/.test(env.RAZORPAY_KEY_ID) && /^acc_[a-zA-Z0-9]+$/.test(env.RAZORPAY_ACCOUNT_ID);
}
export function selected(env,market,origin){
  return market==="IN" && env.INDIA_PAYMENT_PROVIDER==="razorpay" &&
    (env.STRIPE_MODE!=="live" || env.RAZORPAY_LIVE_APPROVED==="1") && configured(env,origin);
}
async function request(env,path,body){
  if(!configured(env,env.STRIPE_LIVE_ORIGIN))throw Error("Razorpay credentials unavailable");
  const headers={Authorization:"Basic "+btoa(env.RAZORPAY_KEY_ID+":"+env.RAZORPAY_KEY_SECRET)};
  if(body)headers["Content-Type"]="application/json";
  const result=await fetch("https://api.razorpay.com/v1/"+path,{
    method:body?"POST":"GET",headers,redirect:"manual",signal:AbortSignal.timeout(10000),
    body:body?JSON.stringify(body):undefined
  });
  if(!result.ok)throw Error("Payment service unavailable ("+result.status+")");
  return result.json();
}
function verifyLink(row,link){
  if(row.market!=="IN" || row.currency!=="INR" || link?.reference_id!==row.id ||
     !/^plink_[a-zA-Z0-9]+$/.test(link.id) || (row.provider_id && row.provider_id!==link.id) ||
     link.currency!==row.currency || link.amount!==row.amount || link.accept_partial===true)
    throw Error("Unexpected payment link");
  return link;
}
async function byReference(env,row){
  const data=await request(env,"payment_links?reference_id="+encodeURIComponent(row.id));
  const links=data.payment_links?.filter(link=>link.reference_id===row.id);
  if(!links || links.length>1)throw Error("Cannot verify checkout reference");
  return links.length?verifyLink(row,links[0]):null;
}
export async function createLink(env,row,back,name){
  // Unique reference recovers a checkout if the create response was lost.
  const link=await byReference(env,row) ?? verifyLink(row,await request(env,"payment_links",{
    amount:row.amount,currency:"INR",accept_partial:false,reference_id:row.id,description:name,
    expire_by:Math.floor(Date.now()/1000)+86400,callback_url:back,callback_method:"get",
    notify:{sms:false,email:false},reminder_enable:false
  }));
  if(link.status==="paid")return {id:link.id,url:back};
  if(link.status!=="created" || !/^https:\/\/rzp\.io\/[a-zA-Z0-9/_-]+$/.test(link.short_url))throw Error("Invalid checkout destination");
  return {id:link.id,url:link.short_url};
}
export async function lookup(env,row,cancel=false){
  if(!row.provider_id){
    const found=await byReference(env,row);
    if(!found)return null;
    await env.DB.prepare("UPDATE prepaid_orders SET provider_id=? WHERE id=? AND payment_provider='razorpay' AND provider_id IS NULL").bind(found.id,row.id).run();
    row.provider_id=found.id;
  }
  const path="payment_links/"+encodeURIComponent(row.provider_id);
  const link=verifyLink(row,await request(env,path));
  if(cancel && link.status==="created")return verifyLink(row,await request(env,path+"/cancel",{}));
  return link;
}
async function payment(env,id,amount){
  if(!/^pay_[a-zA-Z0-9]+$/.test(id))throw Error("Missing payment reference");
  const p=await request(env,"payments/"+id);
  if(p.id!==id || p.amount!==amount || p.currency!=="INR" || p.captured!==true ||
     !["captured","refunded"].includes(p.status) || !Number.isSafeInteger(p.amount_refunded) ||
     p.amount_refunded<0 || p.amount_refunded>amount || (p.status==="refunded" && p.amount_refunded!==amount))
    throw Error("Cannot verify captured payment");
  return p;
}
export async function captured(env,row,link){
  const ids=link.payments?.filter(p=>["captured","refunded"].includes(p.status));
  if(ids?.length!==1 || link.amount_paid!==row.amount)throw Error("Missing full payment");
  return payment(env,ids[0].payment_id,row.amount);
}

const disputeStates={
  created:"needs_response",action_required:"needs_response",under_review:"under_review",
  won:"won",lost:"lost",closed:"under_review"
};
export async function adjustment(env,event,mode){
  const refund=event.event==="refund.processed";
  const dispute=/^payment\.dispute\.(created|action_required|under_review|won|lost|closed)$/.exec(event.event);
  if(!refund && !dispute)return null;
  const item=event.payload?.[refund?"refund":"dispute"]?.entity;
  const id=item?.payment_id;
  if(!/^pay_[a-zA-Z0-9]+$/.test(id) || !item?.id || item.currency!=="INR" ||
     !Number.isSafeInteger(item.amount) || item.amount<=0 || !Number.isSafeInteger(event.created_at) ||
     (refund && item.status!=="processed"))return new Response("Invalid adjustment",{status:400});
  const order=await env.DB.prepare("SELECT * FROM prepaid_orders WHERE payment_provider='razorpay' AND payment_mode=? AND stripe_intent=?").bind(mode,id).first();
  const archive=!order && mode==="live" && await env.FINANCE_DB.prepare("SELECT gross FROM billing_evidence WHERE intent=? AND currency='INR'").bind(id).first();
  const amount=order?.charged_amount ?? archive?.gross;
  // A refund or dispute may arrive before the paid event. Ask for redelivery.
  if(!amount || item.amount>amount)return new Response("Payment reconciliation pending",{status:503});
  if(refund){
    const p=await payment(env,id,amount);
    if(p.amount_refunded<item.amount)return new Response("Refund pending",{status:503});
    if(order && p.amount_refunded===amount){
      await env.DB.prepare("UPDATE prepaid_orders SET refunded=COALESCE(refunded,?) WHERE id=?").bind(Date.now(),order.id).run();
    }
  }else if(order){
    const state=disputeStates[dispute[1]];
    await env.DB.prepare("UPDATE prepaid_orders SET dispute_status=? WHERE id=? AND COALESCE(dispute_status,'') NOT IN ('won','lost')").bind(state,order.id).run();
  }
  // Deduplicate using signed fields, including across provider redeliveries.
  await recordAdjustment(env,{livemode:mode==="live",id:"rzp:"+item.id+":"+event.event,
    type:event.event,created:event.created_at,data:{object:{amount:item.amount,currency:"INR",status:item.status}}},id,order);
  return new Response("OK");
}
