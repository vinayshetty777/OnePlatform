// All counters are shared across Worker instances. No prompts, addresses or IPs are stored.
export async function alertOperator(env,event) {
  console.warn(JSON.stringify({service:"one-platform",event}));
  if(env.OPS_MONITORING!=="1" || !env.DB)return;
  try{
    await env.DB.prepare(`INSERT INTO service_alerts(hour,event) VALUES(unixepoch()/3600,?)
      ON CONFLICT(hour,event) DO UPDATE SET occurrences=occurrences+1`).bind(event).run();
  }catch{console.error("Could not queue service alert");}
}

export async function reserveCall(env,service) {
  const raw=service==="ai"?env.AI_DAILY_CALL_LIMIT:env.JOB_API_DAILY_CALL_LIMIT;
  if(raw===undefined)return;
  const limit=Number(raw);
  if(!env.DB || !Number.isSafeInteger(limit) || limit<0)throw Error("Invalid service limit configuration");
  let count;
  if(service==="ai" && env.aiAccount && env.AI_USER_DAILY_CALL_LIMIT){
    const allowance=Number(env.AI_USER_DAILY_CALL_LIMIT);
    if(!Number.isSafeInteger(allowance) || allowance<1)throw Error("Invalid account allowance");
    // Reserve both slots in one SQLite statement so an exhausted pool cannot consume the other allowance.
    const rows=await env.DB.prepare(`WITH budgets(name,cap) AS (VALUES ('ai',?),(?,?))
      INSERT INTO service_usage(day,service,calls)
      SELECT date('now'),name,1 FROM budgets WHERE NOT EXISTS (
        SELECT 1 FROM budgets b LEFT JOIN service_usage u ON u.day=date('now') AND u.service=b.name
        WHERE COALESCE(u.calls,0)>=b.cap)
      ON CONFLICT(day,service) DO UPDATE SET calls=calls+1 RETURNING service,calls`)
      .bind(limit,"ai:"+env.aiAccount,allowance).all();
    count=rows.results.find(row=>row.service==="ai");
  }else{
    count=await env.DB.prepare(`INSERT INTO service_usage(day,service,calls)
      SELECT date('now'),?,1 WHERE ?>0
      ON CONFLICT(day,service) DO UPDATE SET calls=calls+1 WHERE calls<?
      RETURNING calls`).bind(service,limit,limit).first();
  }
  if(!count){
    if(limit===0)console.warn("Provider disabled by daily limit",service);
    throw new UsageLimitError(service);
  }
  if(count.calls===Math.ceil(limit*.8) || count.calls===limit)
    await alertOperator(env,service+(count.calls===limit?"_daily_limit":"_daily_80_percent"));
}

export class UsageLimitError extends Error {
  constructor(service){super("Daily "+service+" provider limit reached");this.name="UsageLimitError";}
}

export async function flushAlerts(env,send) {
  if(env.OPS_MONITORING!=="1" || !env.DB)return;
  const {results}=await env.DB.prepare("SELECT * FROM service_alerts WHERE sent=0 ORDER BY hour,event LIMIT 12").bind().all();
  for(const row of results){
    const status=await send(row);
    if(status==="accepted" || status==="preview")
      await env.DB.prepare("UPDATE service_alerts SET sent=1 WHERE hour=? AND event=?").bind(row.hour,row.event).run();
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM service_usage WHERE day<date('now','-7 days')").bind(),
    env.DB.prepare("DELETE FROM service_alerts WHERE hour<unixepoch()/3600-168").bind()
  ]);
}

// Resend signs the exact body with Svix. Verify the timestamp and signature before inspecting any event.
export async function mailEvent(req,env){
  if(!env.RESEND_WEBHOOK_SECRET)return new Response("Unconfigured",{status:503});
  const id=req.headers.get("svix-id"),ts=req.headers.get("svix-timestamp");
  const sig=req.headers.get("svix-signature")||"";
  if(!id || !/^\d+$/.test(ts||"") || Math.abs(Date.now()/1000-Number(ts))>300)return new Response("Invalid timestamp",{status:400});
  const body=await req.text();
  if(body.length>100000)return new Response("Event too large",{status:413});
  const bytes=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("raw",bytes(env.RESEND_WEBHOOK_SECRET.replace(/^whsec_/,"")),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const payload=new TextEncoder().encode([id,ts,body].join("."));
  let valid=false;
  for(const entry of sig.split(" ")){
    if(!/^v1,[A-Za-z0-9+/]{43}=$/.test(entry))continue;
    if(await crypto.subtle.verify("HMAC",key,bytes(entry.slice(3)),payload)){valid=true;break;}
  }
  if(!valid)return new Response("Invalid signature",{status:400});
  let event;
  try{event=JSON.parse(body);}catch{return new Response("Invalid JSON",{status:400});}
  if(["email.bounced","email.failed","email.suppressed","email.delivery_delayed"].includes(event?.type))
    await alertOperator(env,event.type.replace(".","_"));
  return new Response("OK");
}
