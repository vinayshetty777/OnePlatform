import assert from "node:assert/strict";
import {test} from "node:test";
import {completeDraft} from "../ai-drafting.mjs";
import {createModelRunner,ModelQueueBusy,ModelUnavailable} from "../ai-models.mjs";

const env={MODEL_API_MODEL:"test-model",AI_CONCURRENCY_STANDARD:"1",AI_QUEUE_LIMIT_STANDARD:"2"};
const task="summary";
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const mockGate=()=>{
  let done;
  const wait=new Promise(resolve=>{done=()=>resolve({value:"ok"});});
  return {request:()=>wait,done};
};

test("a full queue fails quickly without retries or consuming a second tier",async()=>{
  const runner=createModelRunner(),gate=mockGate(),calls=[];
  const ctx={env:{...env,AI_FALLBACK_STANDARD:"fallback"}};
  const run=id=>runner.run(task,ctx,{request:async route=>{
    calls.push([id,route.model]);
    return id?{value:id}:gate.request();
  }});
  const pending=[run(0),run(1),run(2)];
  const rejected=Array.from({length:500},(_,id)=>assert.rejects(run(id+3),error=>
    error instanceof ModelQueueBusy && error instanceof ModelUnavailable &&
    error.code==="AI_QUEUE_BUSY" && error.reason==="full" && error.status===503 && error.retryAfter==="2"));
  await Promise.all(rejected);
  assert.deepEqual(calls,[[0,"test-model"]]);
  assert.equal(await runner.run("section_plan",ctx,{request:async()=>({value:"fast"})}),"fast");
  gate.done();
  assert.deepEqual(await Promise.all(pending),["ok",1,2]);
  assert.deepEqual(calls,[[0,"test-model"],[1,"test-model"],[2,"test-model"]]);
  assert.equal(runner.circuitOpen("test-model"),false);
  assert.equal(await run(999),999);
});

test("cancelled tickets free up space for the next arrival without a provider call",async()=>{
  const runner=createModelRunner(),gate=mockGate(),controller=new AbortController();
  const ctx={env:{...env,AI_QUEUE_LIMIT_STANDARD:"1"}};
  const first=runner.run(task,ctx,{request:gate.request});
  const cancelled=runner.run(task,ctx,{signal:controller.signal,request:()=>assert.fail("cancelled request ran")});
  controller.abort();
  const next=runner.run(task,ctx,{request:async()=>({value:"next"})});
  await assert.rejects(cancelled,{name:"AbortError"});
  gate.done();
  assert.deepEqual(await Promise.all([first,next]),["ok","next"]);
});

test("expired waiters skip paid requests without causing an outage for later requests",async()=>{
  const runner=createModelRunner(),gate=mockGate();
  const ctx={env:{...env,AI_QUEUE_LIMIT_STANDARD:"6",AI_QUEUE_WAIT_MS:"20",AI_FALLBACK_STANDARD:"fallback"}};
  const first=runner.run(task,ctx,{request:gate.request});
  await Promise.all(Array.from({length:6},()=>assert.rejects(
    runner.run(task,ctx,{request:()=>assert.fail("timed-out request ran")}),
    error=>error.code==="AI_QUEUE_BUSY" && error.reason==="expired")));
  assert.equal(runner.circuitOpen("test-model"),false);
  gate.done();
  assert.equal(await first,"ok");
  assert.equal(await runner.run(task,ctx,{request:async route=>({value:route.model})}),"test-model");
});

test("deadline is checked after grant and queue time is charged to the remaining window",async()=>{
  let now=0;
  const runner=createModelRunner({now:()=>now}),gate=mockGate();
  const ctx={env};
  const first=runner.run(task,ctx,{request:gate.request});
  const expired=runner.run(task,ctx,{deadline:500,request:()=>assert.fail("expired request ran")});
  const next=runner.run(task,ctx,{deadline:3000,request:async(route,timeout)=>({value:[route.queueMs,timeout]})});
  now=510;gate.done();
  await assert.rejects(expired,error=>error.code==="AI_QUEUE_BUSY" && error.reason==="expired");
  assert.deepEqual(await Promise.all([first,next]),["ok",[510,2490]]);
});

test("a previous good draft is retained if its quality escalation would overload the next tier",async()=>{
  const runner=createModelRunner(),gate=mockGate();
  const ctx={env:{...env,AI_QUEUE_LIMIT_STANDARD:"0"}};
  const active=runner.run(task,ctx,{request:gate.request});
  const outcome=await runner.run("section_plan",ctx,{request:async route=>{
    assert.equal(route.tier,"FAST");return {issue:"quality",value:{edits:[]}};
  }});
  assert.deepEqual(outcome,{edits:[]});
  gate.done();await active;
});

test("queued requests re-check the breaker before contacting a failed provider",async()=>{
  const runner=createModelRunner(),ctx={env:{...env,AI_QUEUE_LIMIT_STANDARD:"16",AI_FALLBACK_STANDARD:"backup"}};
  let failures=0,backup=0;
  const request=async route=>{
    if(route.model==="test-model"){failures++;throw new ModelUnavailable("busy");}
    backup++;return {value:"ok"};
  };
  const results=await Promise.all(Array.from({length:12},()=>runner.run(task,ctx,{request})));
  assert.equal(failures,5);
  assert.equal(backup,12);
  assert.equal(results.every(value=>value==="ok"),true);
});

test("completeDraft reserves daily counters once per dispatched attempt, never for saturated queues",async t=>{
  const gate=mockGate();
  let paid=0,reserved=0;
  const db={prepare:()=>({bind:()=>({all:async()=>{reserved++;return {results:[{service:"ai",calls:reserved}]};}})})};
  t.mock.method(globalThis,"fetch",async()=>{
    paid++;await gate.request();
    return Response.json({choices:[{message:{content:'{"ok":true}'}}]});
  });
  const settings={...env,MODEL_API_MODEL:"mock-capacity",DRAFT_PROVIDER:"api",MODEL_API_KEY:"fixture",
    MODEL_API_BASE_URL:"https://test.invalid",AI_DAILY_CALL_LIMIT:"300",DB:db};
  const run=(monitor=false)=>completeDraft({...settings,OPS_MONITORING:monitor?"1":"0"},{task,
    messages:[{role:"user",content:"private input"}],schema:{type:"object",properties:{ok:{type:"boolean"}}}});
  const warnings=[];
  t.mock.method(console,"warn",line=>warnings.push(JSON.parse(line)));
  const pending=[run(),run(),run()];
  await assert.rejects(run(true),{code:"AI_QUEUE_BUSY"});
  await assert.rejects(run(true),{code:"AI_QUEUE_BUSY"});
  assert.deepEqual(warnings,[{event:"ai_queue_busy",tier:"STANDARD",reason:"full",suppressedSinceLastWarning:0}]);
  await flush();
  assert.deepEqual([reserved,paid],[1,1]);
  gate.done();
  assert.deepEqual(await Promise.all(pending),[{ok:true},{ok:true},{ok:true}]);
  assert.deepEqual([reserved,paid],[3,3]);
});
