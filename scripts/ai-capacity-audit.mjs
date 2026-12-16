// Local regression harness. No network, billable requests, accounts or real D1.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {setTimeout as delay} from "node:timers/promises";
import {completeDraft} from "../ai-drafting.mjs";
import {AI_TIERS,ModelQueueBusy} from "../ai-models.mjs";
import {UsageLimitError} from "../service-ops.mjs";

// Copy only numeric policy fields from the repository. Never read credentials.
const settings=JSON.parse(readFileSync(new URL("../wrangler.production.jsonc",import.meta.url),"utf8")
  .replace(/^\s*\/\/.*$/gm,"")).vars;
const limits=Object.fromEntries(Object.entries(settings)
  .filter(([name])=>/^AI_(DAILY_CALL_LIMIT|DAILY_LIMIT_(FAST|STANDARD|PREMIUM)|USER_DAILY_CALL_LIMIT|CONCURRENCY_(FAST|STANDARD|PREMIUM)|QUEUE_WAIT_MS|QUEUE_LIMIT_(FAST|STANDARD|PREMIUM))$/.test(name)));
const tasks=["resume_edit_evidence","summary","interview"];
const messages=[{role:"system",content:"Return the test case number."}];
const schema={type:"object",properties:{id:{type:"integer"}},required:["id"],additionalProperties:false};
const tierSettings=Object.fromEntries(AI_TIERS.map(tier=>["AI_MODEL_"+tier,tier]));
const cap=tier=>Number(limits["AI_CONCURRENCY_"+tier] || 8);
const newCounts=()=>Object.fromEntries(AI_TIERS.map(tier=>[tier,0]));
const active=newCounts();
let peak,paid;
const endpoint="https://synthetic.invalid/v1";
const realFetch=globalThis.fetch;
globalThis.fetch=async (url,{body})=>{
  assert.equal(url,endpoint+"/chat/completions");
  const {model,messages}=JSON.parse(body);
  const id=Number(messages.at(-1).content);
  assert.ok(AI_TIERS.includes(model));
  paid++;
  peak[model]=Math.max(peak[model],++active[model]);
  try{
    await delay(2); // Artificial latency for concurrency, not a provider estimate.
    return Response.json({choices:[{message:{content:JSON.stringify({id})}}]});
  }finally{active[model]--;}
};

function database(){
  const local=new DatabaseSync(":memory:");
  local.exec("CREATE TABLE service_usage (day TEXT NOT NULL, service TEXT NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY(day,service))");
  const queries=new Map();
  const DB={prepare(sql){
    if(!queries.has(sql))queries.set(sql,local.prepare(sql));
    const stmt=queries.get(sql);
    return {bind(...args){return {all:async()=>({results:stmt.all(...args)}),first:async()=>stmt.get(...args)};}};
  }};
  return {DB,local};
}

async function scenario(identities,mode){
  const perUser=mode==="builds"?9:1;
  const count=identities*perUser;
  const {DB,local}=database();
  const env={DB,DRAFT_PROVIDER:"api",MODEL_API_KEY:"fixture",MODEL_API_BASE_URL:endpoint,
    MODEL_API_MODEL:"STANDARD",...tierSettings,...limits};
  // Separate local queue behavior from the checked-in daily policy.
  if(mode==="burst" || mode==="paced")for(const key of ["AI_DAILY_CALL_LIMIT",...AI_TIERS.map(t=>"AI_DAILY_LIMIT_"+t)])
    env[key]=String(count*2);
  peak=newCounts();paid=0;
  let completed=0,busy=0,dailyLimit=0,unexpected=0;
  const times=[];
  async function submit(id){
    const began=performance.now();
    try{
      const answer=await completeDraft({...env,aiAccount:"fixture-"+Math.floor(id/perUser)},{
        task:tasks[id%tasks.length],messages:[...messages,{role:"user",content:String(id)}],schema});
      assert.equal(answer.id,id,"responses must stay attached to the right caller");
      completed++;times.push(performance.now()-began);
    }catch(error){
      if(error instanceof ModelQueueBusy)busy++;
      else if(error instanceof UsageLimitError)dailyLimit++;
      else {unexpected++;if(unexpected===1)console.error(error.name,error.message);}
    }
  }
  try{
    const started=performance.now();
    // The paced run keeps two waves in flight.
    // Isolate daily ceilings at a smaller width even after one tier starts declining.
    const width=mode==="burst"?count:Math.min(...AI_TIERS.map(cap))*(mode==="paced"?tasks.length*2:1);
    let next=0;
    await Promise.all(Array.from({length:width},async()=>{while(next<count)await submit(next++);}));
    const elapsedMs=Math.round(performance.now()-started);
    const reservations=local.prepare("SELECT calls FROM service_usage WHERE service='ai'").get()?.calls || 0;
    assert.equal(unexpected,0);
    assert.equal(completed+busy+dailyLimit,count);
    assert.equal(reservations,completed);
    assert.equal(paid,completed);
    assert.deepEqual(active,newCounts());
    for(const tier of AI_TIERS)assert.ok(peak[tier]<=cap(tier));
    if(mode==="paced")assert.equal(completed,count);
    if(mode==="builds"){
      assert.equal(completed,count);
      assert.equal(local.prepare("SELECT count(*) n FROM service_usage WHERE service LIKE 'ai:fixture-%' AND calls=?").get(perUser).n,identities);
      for(const tier of AI_TIERS)assert.equal(local.prepare("SELECT calls FROM service_usage WHERE service=?").get("ai:tier:"+tier).calls,count/3);
    }
    if(mode==="configured"){
      const available=AI_TIERS.reduce((total,tier,i)=>total+Math.min(Math.ceil((count-i)/tasks.length),
        Number(limits["AI_DAILY_LIMIT_"+tier] || Infinity)),0);
      assert.equal(completed,Math.min(available,Number(limits.AI_DAILY_CALL_LIMIT)));
      assert.equal(busy,0);
    }
    if(mode==="burst"){
      assert.ok(busy>0);
      assert.ok(completed<=AI_TIERS.reduce((sum,tier)=>sum+cap(tier)+Number(limits["AI_QUEUE_LIMIT_"+tier] ?? 4*cap(tier)),0));
    }
    const p95MockMs=Math.round(times.sort((a,b)=>a-b)[Math.ceil(times.length*.95)-1] || 0);
    console.log(JSON.stringify({mode,identities,perUser,count,width,completed,busy,dailyLimit,unexpected,peak,mockCalls:paid,reservations,elapsedMs,p95MockMs}));
    if(mode==="burst"){
      const prior=completed;
      await submit(count);
      assert.equal(completed,prior+1,"the next request after draining was rejected");
    }
  }finally{local.close();}
}

try{
  console.log("Local simulation: one model runner, mock 2 ms provider, in-memory SQLite, one request per identity, nine in builds mode.");
  for(const count of [5000,10000]){
    for(const mode of ["paced","burst","configured","builds"])await scenario(count,mode);
  }
}finally{globalThis.fetch=realFetch;}
