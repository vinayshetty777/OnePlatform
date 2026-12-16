import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {UsageLimitError} from "../service-ops.mjs";
import {test} from "node:test";
import {atsReviewDeadlines,conformsToSchema,createModelRunner,ModelUnavailable,retryAfterMs,routeModel,tokenCost} from "../ai-models.mjs";
import {completeDraft} from "../ai-drafting.mjs";
import {jobSourceDb} from "./job-source-fixture.mjs";

const env={MODEL_API_MODEL:"default",AI_MODEL_FAST:"fast",AI_MODEL_STANDARD:"standard",AI_MODEL_PREMIUM:"premium"};
const ctx={env};
const resolved=(task,context=ctx)=>[routeModel(task,context)?.tier,routeModel(task,context)?.model];

test("draft requests conceal contacts on the primary and retry while preserving original lines and evidence",async()=>{
  const calls=[];
  const contact="example+qa@example.org | +49 151 23456789 | (512) 555-0147 | https://www.linkedin.com/in/example-qa";
  const source={lines:[{line:0,text:contact},{line:1,text:"2021 - 2024 · Saved 12% across 500 tests."}],quote:contact};
  const messages=[{role:"system",content:"Map lines."},{role:"user",content:JSON.stringify(source)}];
  const settings={DRAFT_PROVIDER:"openai",MODEL_API_MODEL:"gpt-6-luna",MODEL_API_KEY:"fixture",
    modelTransport:async(_url,{body})=>{
      const payload=JSON.parse(body);
      const input=JSON.parse(payload.messages[1].content);
      calls.push(input);
      assert.equal(payload.store,false);
      assert.doesNotMatch(body,/example-qa|@example|23456789|555-0147/);
      assert.equal(input.quote,input.lines[0].text);
      assert.deepEqual(input.lines[1],source.lines[1]);
      if(calls.length===1)return Response.json({error:{param:"response_format"}},{status:400});
      return Response.json({choices:[{message:{content:JSON.stringify({text:input.quote})}}]});
    }};
  const data=await completeDraft(settings,{task:"section_edits",messages,quality:v=>v.text===contact,
    schema:{type:"object",properties:{text:{type:"string"}},required:["text"]}});
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(data.text,contact);
  assert.equal(messages[1].content,JSON.stringify(source));
});

test("classifies supported tasks and honours explicit and legacy review overrides",()=>{
  const tiers={
    FAST:["resume_edit_evidence","language_detection","target_language_check","posting_title","posting_company","posting_keywords","posting_extraction","gender_tag_cleanup","metadata_cleanup","cover_review","section_plan"],
    STANDARD:["resume_import","translate","cover_block","summary","summary_first_person","suggest_rewrites","bullets","section_alternative","ats_review"],
    PREMIUM:["cover_letter","cover_draft","interview","interview_prep","resume","legacy","experience","projects"],
  };
  for(const [tier,tasks] of Object.entries(tiers))
    for(const task of tasks)assert.deepEqual(resolved(task),[tier,tier.toLowerCase()],task);
  assert.deepEqual(resolved("section_edits",{...ctx,type:"experience",units:[{source:"One"}]}),["STANDARD","standard"]);
  assert.deepEqual(resolved("section_edits",{...ctx,type:"experience",units:[{},{}]}),["PREMIUM","premium"]);
  assert.deepEqual(resolved("section_edits",{env:{...env,AI_TIER_SECTION_EDITS:"STANDARD"},type:"experience",units:[{},{}]}),["STANDARD","standard"]);
  assert.deepEqual(resolved("unmapped"),["STANDARD","default"]);
  const autoCover=routeModel("cover_letter",{env:{...env,AI_FALLBACK_PREMIUM:"quick-backup"},automaticCover:true});
  assert.deepEqual([autoCover.tier,autoCover.model,autoCover.timeoutMs,autoCover.fallbacks],["STANDARD","standard",15000,["quick-backup"]]);
  assert.equal(routeModel("cover_draft",{env:{MODEL_API_MODEL:"writer"}}).timeoutMs,15000);
  assert.deepEqual(resolved("cover_letter",{env:{MODEL_API_MODEL:"default",AI_MODEL_COVER_LETTER:" "}}),["PREMIUM","default"]);
  const overrides={...env,AI_REVIEW_MODEL:"legacy-fast",AI_MODEL_RESUME_EDIT_EVIDENCE:"audit",AI_MODEL_COVER_LETTER:"writer"};
  assert.equal(routeModel("cover_draft",{env:overrides}).model,"writer");
  assert.equal(routeModel("resume_edit_evidence",{env:overrides}).model,"audit");
  delete overrides.AI_MODEL_RESUME_EDIT_EVIDENCE;
  assert.equal(routeModel("resume_edit_evidence",{env:overrides}).model,"legacy-fast");
});

test("only evidence review inherits AI_REVIEW_MODEL when FAST is unset",()=>{
  const settings={MODEL_API_MODEL:"previous",AI_REVIEW_MODEL:"legacy-review",AI_MODEL_STANDARD:"middle"};
  const tasks=["posting_keywords","posting_title","posting_company","posting_extraction","cover_review"];
  for(const task of tasks){
    assert.deepEqual(resolved(task,{env:settings}),["FAST","previous"]);
    assert.deepEqual(resolved(task,{env:{...settings,AI_MODEL_FAST:"configured-fast"}}),["FAST","configured-fast"]);
  }
  assert.deepEqual(resolved("ats_review",{env:settings}),["STANDARD","middle"]);
  for(const task of ["posting_extraction"]){
    const long=routeModel(task,{env:settings,postingLength:8001});
    assert.deepEqual([long.tier,long.model],["STANDARD","previous"]);
    const previous=routeModel(task,{env:settings});
    assert.equal(routeModel(task,{env:settings,previous,reason:"schema_validation"}).model,"previous");
    const longWithFast=routeModel(task,{env:{...settings,AI_MODEL_FAST:"configured-fast"},postingLength:8001});
    assert.equal(longWithFast.model,"middle");
  }
  assert.deepEqual(resolved("resume_edit_evidence",{env:settings}),["FAST","legacy-review"]);
  assert.deepEqual(resolved("resume_edit_evidence",{env:{...settings,AI_MODEL_FAST:"configured-fast",
    AI_MODEL_RESUME_EDIT_EVIDENCE:"task-specific"}}),["FAST","task-specific"]);
});

test("exceptional inputs, other languages and manual retries escalate at most once",()=>{
  for(const [context,reason] of [[{cvLength:12001},"long_cv"],[{postingLength:8001},"long_posting"],
    [{units:Array.from({length:11},()=>({source:"One"}))},"large_section"],
    [{units:[{source:"x".repeat(901)}]},"long_unit"],[{language:"ja"},"non_core_language"],[{retry:true},"manual_retry"]]){
    const route=routeModel("section_plan",{...ctx,...context});
    assert.deepEqual([route.tier,route.reason,route.escalated],["STANDARD",reason,true]);
    assert.equal(routeModel("section_plan",{...ctx,previous:route,reason:"schema_validation"}),null);
  }
  assert.equal(routeModel("section_plan",{...ctx,language:"pt-BR"}).tier,"FAST");
});

test("an ATS draft taking ten seconds leaves room for the FAST evidence review under one deadline",async()=>{
  let now=1;
  const runner=createModelRunner({now:()=>now});
  const context={...ctx,units:Array.from({length:8},()=>({source:"An evidence line"})),atsOptimization:true};
  const deadlines=atsReviewDeadlines(context,now);
  const draft=await runner.run("ats_review",context,{deadline:deadlines.draft,request:async(route,timeout)=>{
    assert.equal(route.tier,"STANDARD");
    assert.equal(timeout,15000);
    now+=10000;
    return {value:{edits:[{id:0,text:"Evidence line"}]}};
  }});
  const large={...context,units:[...context.units,context.units[0]]};
  assert.equal(routeModel("ats_review",large).timeoutMs,25000);
  const reviewed=await runner.run("resume_edit_evidence",large,{deadline:deadlines.review,request:async(route,timeout)=>{
    assert.equal(route.tier,"FAST");
    assert.equal(timeout,8000);
    now+=7500;
    return {value:draft};
  }});
  assert.deepEqual(reviewed,{edits:[{id:0,text:"Evidence line"}]});
  assert.ok(now<deadlines.review);
});

test("a bad payload escalates once, and a reviewed rejection gets one higher-tier check",async()=>{
  const runner=createModelRunner(),attempts=[],escalations=[];
  const schema={type:"object",properties:{text:{type:"string"}},required:["text"],additionalProperties:false};
  const outcome=await runner.run("ats_review",ctx,{onEscalate:route=>escalations.push(route.reason),request:async route=>{
    attempts.push(route.model);
    return conformsToSchema({text:3},schema)?{value:"unexpected"}:{issue:"schema_validation"};
  }});
  assert.equal(outcome,null);
  assert.deepEqual(attempts,["standard","premium"]);
  assert.deepEqual(escalations,["schema_validation"]);
  const accepted=await runner.run("resume_edit_evidence",ctx,{request:async route=>
    route.tier==="FAST"?{issue:"quality",value:{edits:[]}}:{value:{edits:[1]}}});
  assert.deepEqual(accepted,{edits:[1]});
});

test("short section quality retry has the remaining draft window and still runs evidence review",async()=>{
  let now=0;
  const calls=[],checks=[];
  const value=await createModelRunner({now:()=>now}).run("section_edits",{env:{...env,AI_FALLBACK_PREMIUM:"backup"}},{
    deadline:17000,
    request:async(route,timeout)=>{
      calls.push([route.tier,timeout]);
      const duration=route.tier==="STANDARD"?3000:5200;
      if(timeout<duration)throw new DOMException("timeout","TimeoutError");
      now+=duration;
      return {value:route.model};
    },
    assess:async (draft,route)=>{
      checks.push(draft);
      now+=5000;
      return route.tier==="STANDARD"?{issue:"quality",value:[]}:{value:["verified"]};
    }
  });
  assert.deepEqual(calls,[["STANDARD",15000],["PREMIUM",9000]]);
  assert.deepEqual(checks,["standard","premium"]);
  assert.deepEqual(value,["verified"]);
  assert.ok(now<=25000);
});

test("late quality retry timeout keeps the previous verified result without starting extra calls",async()=>{
  let now=0;
  const calls=[];
  const value=await createModelRunner({now:()=>now}).run("section_edits",{env:{...env,AI_FALLBACK_PREMIUM:"backup"}},{
    deadline:17000,
    request:async route=>{
      calls.push(route.model);
      if(route.tier==="STANDARD"){now=9000;return {issue:"quality",value:{edits:[]}};}
      throw new DOMException("timeout","TimeoutError");
    }
  });
  assert.deepEqual(calls,["standard","premium"]);
  assert.deepEqual(value,{edits:[]});
});

test("short quality retries still use the backup on an immediate provider outage",async()=>{
  let now=0;
  const calls=[];
  const value=await createModelRunner({now:()=>now}).run("section_edits",{env:{...env,AI_FALLBACK_PREMIUM:"backup"}},{
    deadline:17000,
    request:async route=>{
      calls.push(route.model);
      if(route.tier==="STANDARD"){now=9000;return {issue:"quality",value:{edits:[]}};}
      if(route.model==="premium")throw new ModelUnavailable("outage",503);
      return {value:"backup draft"};
    }
  });
  assert.deepEqual(calls,["standard","premium","backup"]);
  assert.equal(value,"backup draft");
});

test("timeouts retry on the same tier before falling back",async()=>{
  const attempts=[],escalations=[];
  const runner=createModelRunner();
  const result=await runner.run("section_plan",{env:{...env,AI_FALLBACK_FAST:"backup"}},{
    onEscalate:route=>escalations.push(route),request:async route=>{
      attempts.push([route.tier,route.model,route.fallbackUsed]);
      if(route.model==="fast")throw new DOMException("timeout","TimeoutError");
      return {value:"restored"};
    }
  });
  assert.equal(result,"restored");
  assert.deepEqual(attempts,[["FAST","fast",false],["FAST","fast",false],["FAST","backup",true]]);
  assert.deepEqual(escalations,[]);
});

test("429 backoff and 503 fallbacks honour Retry-After",async()=>{
  const waits=[],models=[];
  const runner=createModelRunner({now:()=>0,random:()=>.5,sleep:async delay=>{waits.push(delay);}});
  const result=await runner.run("cover_letter",{env:{...env,AI_FALLBACK_PREMIUM:"anthropic:alternate,backup"}},{request:async route=>{
    models.push(route.model);
    if(route.model==="premium")throw new ModelUnavailable("busy",429,"2");
    if(route.model==="anthropic:alternate")throw new ModelUnavailable("offline",503,"3");
    return {value:"letter"};
  }});
  assert.deepEqual(models,["premium","premium","anthropic:alternate","backup"]);
  assert.deepEqual(waits,[2000,2000,3000]);
  assert.equal(result,"letter");
  assert.equal(retryAfterMs("Thu, 01 Jan 1970 00:00:02 GMT",1000),1000);
});

test("a Retry-After beyond the request budget skips retrying the throttled model",async()=>{
  const calls=[];
  const runner=createModelRunner({now:()=>0,sleep:()=>assert.fail("the primary must not be retried")});
  const value=await runner.run("section_plan",{env:{...env,AI_FALLBACK_FAST:"backup"}},{deadline:8000,request:async route=>{
    calls.push(route.model);
    if(route.model==="fast")throw new ModelUnavailable("busy",429,"30");
    return {value:"fallback"};
  }});
  assert.equal(value,"fallback");
  assert.deepEqual(calls,["fast","backup"]);
});

test("five failures in a minute open the circuit for two minutes",async()=>{
  let time=0,primary=0;
  const runner=createModelRunner({now:()=>time});
  const run=()=>runner.run("cover_letter",{env:{...env,AI_FALLBACK_PREMIUM:"backup"}},{request:async route=>{
    if(route.model==="premium"){primary++;throw new ModelUnavailable("offline",503);}
    return {value:true};
  }});
  for(let i=0;i<5;i++){await run();time+=1000;}
  await run();
  assert.equal(primary,5);
  assert.equal(runner.circuitOpen("premium"),true);
  time=124001;
  await run();
  assert.equal(primary,6);
  assert.equal(runner.circuitOpen("premium"),false);
});

test("tier concurrency queues a third request until a slot frees",async()=>{
  const runner=createModelRunner(),release=[];
  const run=()=>runner.run("section_plan",{env:{...env,AI_CONCURRENCY_FAST:"2"}},{request:()=>new Promise(resolve=>release.push(resolve))});
  const pending=[run(),run(),run()];
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(release.length,2);
  release[0]({value:0});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(release.length,3);
  release[1]({value:1});release[2]({value:2});
  assert.deepEqual(await Promise.all(pending),[0,1,2]);
});

test("disabled tiers promote requests or leave them to their local fallback",async()=>{
  const settings={...env,AI_TIER_FAST_ENABLED:"0",AI_TIER_STANDARD_ENABLED:"0"};
  assert.deepEqual(resolved("ats_review",{env:settings}),["PREMIUM","premium"]);
  await assert.rejects(createModelRunner().run("cover_letter",{env:{...settings,AI_TIER_PREMIUM_ENABLED:"0"}},
    {request:()=>assert.fail("blocked provider")}),ModelUnavailable);
});

test("model pricing uses per-million token rates including cached input",()=>{
  const pricing={AI_PRICE_MODEL_A_IN:"1",AI_PRICE_MODEL_A_OUT:"5",AI_PRICE_MODEL_A_CACHED:".1"};
  assert.equal(tokenCost(pricing,"model-a",{inputTokens:1000,outputTokens:100,cachedInputTokens:500}),.00105);
  assert.equal(tokenCost({},"unknown",{inputTokens:100,outputTokens:10}),null);
});

test("the configured Anthropic fallback uses a forced structured tool and its own credentials",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,request)=>{
    const body=JSON.parse(request.body);
    calls.push(body.model);
    if(url.endsWith("/chat/completions"))return new Response(null,{status:503,headers:{"Retry-After":"0"}});
    assert.equal(url,"https://api.anthropic.com/v1/messages");
    assert.equal(request.headers["x-api-key"],"synthetic-claude-credential");
    assert.equal(body.tool_choice.name,"cover_letter");
    assert.equal(body.max_tokens,2200);
    return Response.json({content:[{type:"tool_use",input:{text:"Structured response"}}]});
  });
  const settings={DRAFT_PROVIDER:"openai",MODEL_API_MODEL:"anthropic-test-primary",MODEL_API_KEY:"synthetic-api-credential",
    AI_FALLBACK_PREMIUM:"anthropic",ANTHROPIC_MODEL:"synthetic-claude",ANTHROPIC_API_KEY:"synthetic-claude-credential"};
  const result=await completeDraft(settings,{task:"cover_letter",
    messages:[{role:"system",content:"Draft a letter."},{role:"user",content:"Sample CV."}],
    schema:{type:"object",properties:{text:{type:"string"}},required:["text"]}});
  assert.deepEqual(result,{text:"Structured response"});
  assert.deepEqual(calls,["anthropic-test-primary","synthetic-claude"]);
});

const production=JSON.parse(readFileSync(new URL("../wrangler.production.jsonc",import.meta.url),"utf8").replace(/^\s*\/\/.*$/gm,"")).vars;

test("production sends ordinary sections and automatic letters to Luna",()=>{
  const units=Array.from({length:12},()=>({source:"Standard experience bullet."}));
  for(const task of ["section","section_edits"]){
    for(const type of ["experience","projects"]){
      assert.deepEqual(resolved(task,{env:production,type,units:units.slice(0,6)}),["STANDARD","gpt-6-luna"]);
      assert.deepEqual(resolved(task,{env:production,type,units}),["PREMIUM","gpt-6.1-terra"]);
    }
  }
  for(const task of ["section_plan","posting_keywords","posting_company","posting_title","posting_extraction",
    "language_detection","metadata_cleanup","cover_review","target_language_check","gender_tag_cleanup"]){
    const route=routeModel(task,{env:production});
    assert.deepEqual([route.tier,route.model,route.fallbacks],["FAST","gpt-6-luna",["gpt-5.4-nano"]]);
  }
  assert.deepEqual(resolved("resume_edit_evidence",{env:production}),["FAST","gpt-5.4-nano"]);
  for(const task of ["resume_import","translate","ats_review","bullets","summary","cover_block"])
    assert.deepEqual(resolved(task,{env:production}),["STANDARD","gpt-6-luna"]);
  assert.deepEqual(resolved("cover_letter",{env:production,automaticCover:true}),["STANDARD","gpt-6-luna"]);
  assert.deepEqual(resolved("cover_letter",{env:production}),["PREMIUM","gpt-6.1-terra"]);
  assert.deepEqual(resolved("interview",{env:production}),["PREMIUM","gpt-6.1-terra"]);
  assert.equal(routeModel("section",{env:{...production,AI_ESCALATE_UNITS:"4"},units:units.slice(0,6)}).reason,"large_section");
  assert.equal(routeModel("section",{env:{...production,AI_ESCALATE_UNIT_CHARS:"50"},units:[{source:"x".repeat(51)}]}).reason,"long_unit");
});

test("section quality gets one Terra try and a capped Premium tier keeps the Standard result",async()=>{
  for(const capped of [false,true]){
    const calls=[];
    const result=await createModelRunner().run("section_edits",{env:production},{
      request:async route=>{
        calls.push(route.model);
        if(route.tier==="PREMIUM" && capped)throw new UsageLimitError("ai","PREMIUM");
        return {value:route.tier,issue:"quality"};
      }
    });
    assert.deepEqual(calls,["gpt-6-luna","gpt-6.1-terra"]);
    assert.equal(result,capped?"STANDARD":"PREMIUM");
  }
});

test("a section started on Premium can use Standard when only the Premium quota is full",async()=>{
  const calls=[];
  const value=await createModelRunner().run("section",{env:production,units:Array.from({length:12},()=>({}))},{
    request:async route=>{
      calls.push(route.tier);
      if(route.tier==="PREMIUM")throw new UsageLimitError("ai","PREMIUM");
      return {value:"standard result"};
    },
  });
  assert.equal(value,"standard result");
  assert.deepEqual(calls,["PREMIUM","STANDARD"]);
});

test("Luna uses its tier token cap, JSON compatibility mode only when required, and mini on a 503",async t=>{
  const {DB,sqlite}=jobSourceDb(t);
  sqlite.exec("CREATE TABLE service_usage(day TEXT,service TEXT,calls INTEGER,PRIMARY KEY(day,service))");
  const settings={...production,DB,DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",OPS_MONITORING:"0"};
  const calls=[];
  const schema={type:"object",properties:{text:{type:"string"}},required:["text"]};
  let offline=false,malformed=false;
  t.mock.method(globalThis,"fetch",async(_url,{body})=>{
    const payload=JSON.parse(body);
    calls.push(payload);
    if(payload.model==="gpt-6-luna"){
      assert.equal(payload.reasoning_effort,"none");
      assert.equal(payload.max_completion_tokens,1200);
      if(offline)return new Response(null,{status:503});
      if(payload.response_format.type==="json_schema")
        return Response.json({error:{param:"response_format",message:"json_schema unsupported"}},{status:400});
      if(malformed)return Response.json({choices:[{message:{content:'{"text":123}'}}]});
    }
    return Response.json({choices:[{message:{content:'{"text":"ok"}'}}]});
  });
  const draft=()=>completeDraft(settings,{task:"section_edits",messages:[{role:"system",content:"Write."},{role:"user",content:"CV"}],schema,budget:1700});
  assert.deepEqual(await draft(),{text:"ok"});
  assert.deepEqual(calls.splice(0).map(call=>call.response_format.type),["json_schema","json_object"]);
  malformed=true;
  assert.deepEqual(await draft(),{text:"ok"});
  assert.deepEqual(calls.splice(0).map(call=>call.model),["gpt-6-luna","gpt-6-luna","gpt-6.1-terra"]);
  offline=true;
  assert.deepEqual(await draft(),{text:"ok"});
  assert.deepEqual(calls.map(call=>call.model),["gpt-6-luna","gpt-5.4-mini"]);
  assert.equal(sqlite.prepare("SELECT sum(calls) n FROM service_usage WHERE service='ai'").get().n,7);
  assert.ok(sqlite.prepare("SELECT min(micros) cost FROM spend_windows").get().cost>0);
});
