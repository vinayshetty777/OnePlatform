import {alertOperator,throttledAlert,UsageLimitError} from "./service-ops.mjs";
import {tokenCost} from "./ai-models.mjs";

// For SELECTs only. Back off during short D1 saturation bursts without
// replaying any payment, queue submission, spend reservation or model call.
export async function retryD1Read(read,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  for(let n=0;;n++){
    try{return await read();}
    catch(error){
      if(n>=3 || !/D1_ERROR: D1 DB is overloaded/i.test(error?.message))throw error;
      console.warn(JSON.stringify({event:"d1_read_backoff",attempt:n+1}));
      await wait(Math.round((250+Math.random()*350)*2**n));
    }
  }
}

// The preview and both release configs use these first-100-user limits.
export const pilotLimits={
  AI_SPEND_DAY_USD:"5",AI_SPEND_MONTH_USD:"100",
  THEIRSTACK_MONTHLY_JOBS:"10000",THEIRSTACK_MONTHLY_CALLS:"1500",THEIRSTACK_DAILY_CALLS:"100",
  JSEARCH_MONTHLY_CALLS:"5000",JSEARCH_DAILY_CALLS:"500",PAID_USER_DAILY_CALLS:"40",
  FANTASTIC_JOBS_MONTHLY_JOBS:"500",FANTASTIC_JOBS_MONTHLY_CALLS:"100",FANTASTIC_JOBS_DAILY_CALLS:"20"
};
export async function thresholdAlert(env,metric,amount,limit,period){
  if(!limit||amount*100<limit*70)return;
  const level=[100,95,85,70].find(n=>amount*100>=limit*n);
  // One alert per crossed high-water mark, even after refunds or parallel requests.
  const key=metric+":"+period;
  const updated=await env.DB.prepare("INSERT INTO spend_windows(period,micros,warned) VALUES(?,0,?) ON CONFLICT(period) DO UPDATE SET warned=excluded.warned WHERE warned<excluded.warned RETURNING warned")
    .bind(key,level).first();
  if(updated)await alertOperator(env,metric+"_"+level+"_percent");
}

export async function reserveSpend(env,model,body){
  const budgets=[["day",env.AI_SPEND_DAY_USD],["month",env.AI_SPEND_MONTH_USD]].filter(([,v])=>v!==undefined && v!=="");
  if(!budgets.length)return;
  const cap=body.max_completion_tokens ?? body.max_tokens ?? body.options?.num_predict;
  const estimate=tokenCost(env,model,{inputTokens:new TextEncoder().encode(JSON.stringify(body)).length+512,outputTokens:cap});
  const amount=Math.ceil(estimate*1e6);
  if(!env.DB || estimate==null || !Number.isSafeInteger(amount) || amount<=0 ||
      budgets.some(([,v])=>!Number.isSafeInteger(Math.floor(Number(v)*1e6))||Number(v)<0)){
    await throttledAlert(env,"ai_price_unconfigured");
    throw new UsageLimitError("ai");
  }
  const limits=budgets.map(([,v])=>Math.floor(Number(v)*1e6));
  const values=budgets.map(([scope])=>scope==="day"?"(date('now'),?)":"(strftime('%Y-%m','now'),?)").join(",");
  const {results}=await env.DB.prepare("WITH caps(p,cap) AS (VALUES "+values+") "+
    "INSERT INTO spend_windows(period,micros) SELECT p,? FROM caps WHERE NOT EXISTS "+
    "(SELECT 1 FROM caps LEFT JOIN spend_windows ON period=p WHERE COALESCE(micros,0)+?>cap) "+
    "ON CONFLICT(period) DO UPDATE SET micros=micros+excluded.micros RETURNING period,micros")
    .bind(...limits,amount,amount).all();
  if(!results.length){
    await throttledAlert(env,"ai_spend_blocked");
    throw new UsageLimitError("ai");
  }
  // Ambiguous timeouts remain fully reserved. Actual usage settles once per attempt.
  return async actual=>{
    const used=actual==null||!Number.isFinite(actual)||actual<0?amount:Math.ceil(actual*1e6);
    for(const row of results){
      const scope=row.period.length===7?"month":"day";
      const cap=limits[budgets.findIndex(([s])=>s===scope)];
      const total=used===amount?row:(await env.DB.prepare("UPDATE spend_windows SET micros=micros+? WHERE period=? RETURNING micros")
        .bind(used-amount,row.period).first());
      if(total)await thresholdAlert(env,"ai_spend_"+scope,total.micros,cap,row.period);
    }
    if(used>amount)await throttledAlert(env,"ai_spend_estimate_exceeded");
  };
}

const response=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const pending=id=>response({queued:true,id},202);
const missing=()=>response({error:"Draft expired or unavailable."},404);
const busy=()=>response({code:"AI_QUEUE_BUSY",error:"AI is busy. Please retry shortly."},503);
export async function submitDraft(env,owner,raw,userId){
  const id=crypto.randomUUID();
  // Check again in the INSERT. A deletion can start after authentication.
  const active=userId===undefined?"":"AND EXISTS(SELECT 1 FROM account_lifecycle WHERE user_id=? AND erasing IS NULL) ";
  const inserted=await env.DB.prepare("INSERT INTO draft_jobs(id,owner,payload,expires) SELECT ?,?,?,unixepoch()+300 "+
    "WHERE (SELECT count(*) FROM draft_jobs WHERE owner=? AND expires>unixepoch() AND status IS NULL)<12 "+
    active+"AND (SELECT count(*) FROM draft_jobs WHERE status IS NULL AND expires>unixepoch())<500 RETURNING id")
    .bind(id,owner,raw,owner,...(active?[userId]:[])).first();
  if(!inserted && active && !await env.DB.prepare("SELECT 1 FROM account_lifecycle WHERE user_id=? AND erasing IS NULL").bind(userId).first())
    return response({error:"Account unavailable."},423);
  if(!inserted){await throttledAlert(env,"draft_queue_full");return busy();}
  try{
    await env.DRAFT_QUEUE.send({id});
  }catch{
    await env.DB.prepare("DELETE FROM draft_jobs WHERE id=? AND lease=0").bind(id).run();
    await throttledAlert(env,"draft_enqueue_failed");
    return busy();
  }
  return pending(id);
}

export async function readDraft(env,owner,id,action){
  if(!/^[a-f0-9-]{36}$/.test(id))return missing();
  if(action==="cancel"){
    await env.DB.prepare("DELETE FROM draft_jobs WHERE id=? AND owner=?").bind(id,owner).run();
    return response({cancelled:true});
  }
  const item=await retryD1Read(()=>env.DB.prepare("SELECT status,result FROM draft_jobs WHERE id=? AND owner=? AND expires>unixepoch()").bind(id,owner).first());
  if(!item)return missing();
  if(!item.status)return pending(id);
  return new Response(item.result,{status:item.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
}

export async function runDraft(env,id,generate){
  const item=await env.DB.prepare("UPDATE draft_jobs SET lease=unixepoch()+120,attempts=attempts+1 WHERE id=? AND status IS NULL "+
    "AND expires>unixepoch() AND lease<=unixepoch() AND attempts<2 RETURNING owner,payload,created,attempts").bind(id).first();
  if(!item)return;
  let reply;
  try{
    const req=new Request(env.LOCAL_CV_PREVIEW?"http://127.0.0.1:8766/api/draft":"https://queue.invalid/api/draft",
      {method:"POST",signal:AbortSignal.timeout(105000)});
    reply=await generate(JSON.parse(item.payload),req,{...env,aiAccount:item.owner});
  }catch(e){
    if(e.code==="AI_QUEUE_BUSY" && item.attempts<2 && env.DRAFT_QUEUE){
      await env.DB.prepare("UPDATE draft_jobs SET lease=0 WHERE id=? AND attempts=? AND status IS NULL").bind(id,item.attempts).run();
      await env.DRAFT_QUEUE.send({id},{delaySeconds:3});
      return;
    }
    reply=e.name==="UsageLimitError"?response({error:"AI allowance reached.",code:"AI_DAILY_LIMIT"},429):busy();
  }
  await env.DB.prepare("UPDATE draft_jobs SET payload=NULL,status=?,result=?,expires=unixepoch()+120 WHERE id=? AND attempts=? AND status IS NULL")
    .bind(reply.status,await reply.text(),id,item.attempts).run();
  console.log(JSON.stringify({event:"draft_queue_finished",elapsedMs:Date.now()-item.created*1000,status:reply.status,attempt:item.attempts}));
  if(reply.status>=500)await throttledAlert(env,"draft_worker_failure");
}

export async function maintainCapacity(env){
  const db=env.DB;
  const overdue=await db.prepare("SELECT count(*) AS n FROM draft_jobs WHERE status IS NULL AND created<unixepoch()-60").bind().first();
  if(overdue.n)await throttledAlert(env,"draft_backlog");
  await db.batch([db.prepare("DELETE FROM draft_jobs WHERE expires<=unixepoch()").bind(),
    db.prepare("DELETE FROM spend_windows WHERE substr(period,instr(period,':')+1,7)<strftime('%Y-%m','now','-2 months')").bind()]);
  if(env.DRAFT_QUEUE){
    const stale=await db.prepare("SELECT id FROM draft_jobs WHERE status IS NULL AND attempts<2 AND expires>unixepoch() AND created<unixepoch()-45 AND lease<=unixepoch() LIMIT 50").bind().all();
    if(stale.results.length)await env.DRAFT_QUEUE.sendBatch(stale.results.map(({id})=>({body:{id}})));
  }
}
