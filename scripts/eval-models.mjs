import {createHash,randomUUID} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import worker from "../dist/server/index.js";

const root=new URL("../",import.meta.url);
const read=file=>readFileSync(new URL(file,root),"utf8");
const config=JSON.parse(read("wrangler.production.jsonc").replace(/^\s*\/\/.*$/gm,"")).vars;
const fixtures=JSON.parse(read("tests/fixtures/eval/synthetic.json"));
const live=process.argv.includes("--live");
if(!live)throw Error("Run node build.mjs, then use --live to send the 10 synthetic fixtures to OpenAI.");
try{process.loadEnvFile(new URL(".env.local",root));}catch(error){if(error.code!=="ENOENT")throw error;}
const apiKey=process.env.MODEL_API_KEY || process.env.OPENAI_API_KEY;
if(!apiKey)throw Error("Set MODEL_API_KEY or OPENAI_API_KEY in .env.local.");

const db=new DatabaseSync(":memory:");
for(const file of readdirSync(new URL("drizzle/",root)).filter(name=>name.endsWith(".sql")).sort())
  db.exec(read("drizzle/"+file));
const hash=value=>createHash("sha256").update(value).digest("hex");
const token=randomUUID().replaceAll("-","").repeat(2);
const account="model-evaluation";
const now=Date.now();
db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,?,'us')").run(account,"Synthetic evaluator");
db.prepare("INSERT INTO email_sessions VALUES(?,?,unixepoch()+3600)").run(hash(token),account);
db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,'US',1,2499,'USD',?,?)")
  .run(randomUUID(),hash(account),now,now);
const database={prepare:sql=>({bind:(...args)=>({
  first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)}),run:()=>db.prepare(sql).run(...args),
})})};

const records=new Map();
const log=console.log;
console.log=(message,...details)=>{
  if(typeof message==="string" && message.startsWith("{")){
    const record=JSON.parse(message), metrics=records.get(record.buildId);
    if(metrics && record.event==="resume_edit_tokens")metrics.attempts.push(record);
    if(metrics && record.event==="ai_model_escalation")metrics.escalations++;
    return;
  }
  log(message,...details);
};
const models=["gpt-6-luna","gpt-6.1-terra"];
const tasks=["section","ats_review","resume_import"];
const attempts=[];
async function evaluate(model,task,{role,posting,bullets}){
  const buildId=randomUUID();
  const metrics={attempts:[],escalations:0};
  records.set(buildId,metrics);
  const units=bullets.map((source,id)=>({id,source,type:"experience",field:"bullets",heading:"Experience",context:role,roleTense:"past"}));
  const lines=["Robin Example",role,"robin@example.invalid","Experience",role,"Example Company | Jun 2021 – Sep 2025",
    ...bullets.map(text=>"- "+text)];
  const input={section:{fast:true,focus:"relevance",type:"experience",heading:"Experience",alignment:"Single column",units},
    ats_review:{units,target:90,score:60,includeAll:true},resume_import:{lines,template:"centred"}}[task];
  const started=performance.now();
  const result=await worker.fetch(new Request("https://eval.example/api/draft",{method:"POST",
    headers:{cookie:"__Host-role-desk-session="+token,origin:"https://eval.example","content-type":"application/json"},
    body:JSON.stringify({kind:task,job:posting,language:"en",buildId,...input})}),{
      ...config,STRIPE_MODE:"test",DB:database,MODEL_API_BASE_URL:"https://api.openai.com/v1",MODEL_API_KEY:apiKey,
      AI_USER_DAILY_CALL_LIMIT:"",AI_MODEL_FAST:model,AI_MODEL_STANDARD:model,AI_MODEL_PREMIUM:model,
      AI_FALLBACK_FAST:"",AI_FALLBACK_STANDARD:"",AI_FALLBACK_PREMIUM:"",
    });
  const body=await result.json();
  const elapsedMs=performance.now()-started;
  const acceptedIds=new Set(body.edits?.filter(({id})=>!body.localIds?.includes(id)).map(({id})=>id) || []);
  const proposed=new Set(metrics.attempts.filter(({stage})=>["section_edits","ats_review"].includes(stage)).flatMap(({proposedIds})=>proposedIds || []));
  for(const id of acceptedIds)proposed.add(id);
  const mapped=new Set((body.plan?.entries || []).filter(entry=>entry.type==="experience").flatMap(entry=>entry.fields)
    .filter(field=>field.key==="bullets" && field.first>=6 && field.last<lines.length && field.last>=field.first &&
      (!field.quote || lines.slice(field.first,field.last+1).join(" ").includes(field.quote)))
    .flatMap(field=>lines.slice(field.first,field.last+1).map((_,index)=>field.first+index)));
  const invalidFields=(body.plan?.entries || []).flatMap(entry=>entry.fields).filter(field=>field.key==="bullets" &&
    (field.first<6 || field.last>=lines.length || field.last<field.first ||
      (field.quote && !lines.slice(field.first,field.last+1).join(" ").includes(field.quote)))).length;
  const accepted=task==="resume_import"?mapped.size:acceptedIds.size;
  attempts.push({model,task,accepted,rejected:task==="resume_import"?invalidFields:proposed.size-accepted,
    kept:bullets.length-accepted,units:bullets.length,elapsedMs,httpError:!result.ok,
    schema:metrics.attempts.filter(row=>row.status.startsWith("schema")).length,escalations:metrics.escalations,
    cost:metrics.attempts.reduce((sum,row)=>sum+(row.estimatedCostUsd || 0),0),
    priced:metrics.attempts.filter(row=>row.estimatedCostUsd!==null).length});
  log(`[${attempts.length}/${fixtures.length*models.length*tasks.length}] ${model} ${task} / ${role}: HTTP ${result.status}, ${accepted} accepted`);
}
const queue=fixtures.flatMap(fixture=>tasks.flatMap(task=>models.map(model=>({model,task,fixture}))));
await Promise.all(Array.from({length:3},async()=>{
  while(queue.length){
    const {model,task,fixture}=queue.shift();
    await evaluate(model,task,fixture);
  }
}));
const percentile=(rows,p)=>rows.map(row=>row.elapsedMs).sort((a,b)=>a-b)[Math.ceil(rows.length*p)-1];
const table=models.flatMap(model=>tasks.map(task=>{
  const rows=attempts.filter(row=>row.model===model && row.task===task);
  const sum=field=>rows.reduce((total,row)=>total+row[field],0);
  return {model,task,accepted:sum("accepted"),rejected:sum("rejected"),keptOriginalPct:Math.round(100*sum("kept")/sum("units")),
    schemaFailures:sum("schema"),escalations:sum("escalations"),httpErrors:sum("httpError"),
    p50Ms:Math.round(percentile(rows,.5)),p95Ms:Math.round(percentile(rows,.95)),
    estimatedUsd:sum("priced")?sum("cost").toFixed(5):"unavailable"};
}));
console.table(table);
for(const task of tasks){
  const [luna,terra]=table.filter(row=>row.task===task);
  if(!luna.httpErrors && !terra.httpErrors && terra.accepted>0 && luna.accepted>=terra.accepted*.85)log("Luna OK for "+task);
}
