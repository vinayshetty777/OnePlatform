// Run from the repository root. Read only local configuration and approval references.
// No credentials, legal documents, customer records or external requests.
import {readFileSync,existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const required = [
  "cloudflare", "supabase", "openai", "resend", "stripe", "support-mail", "job-feeds",
  "eea", "uk", "us-states", "india", "australia", "other-served-regions",
  "transfer-register", "provider-erasure-and-restore", "staging-data-location",
  "staging-inbox", "staging-soak", "model-rate-and-spend"
];
const template=()=>Object.fromEntries(required.map(key=>[key,{ref:"",reviewed:"",expires:""}]));
const read=file=>readFileSync(file,"utf8");
const config=name=>JSON.parse(read("wrangler."+name+".jsonc").replace(/^\s*\/\/.*$/gm,""));
function day(value){
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const time=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
export function checkReadiness(prod,stage,records={},today=new Date().toISOString().slice(0,10)){
  const gaps=[];
  const bindings=prod.d1_databases||[], customer=bindings.find(b=>b.binding==="DB"), finance=bindings.find(b=>b.binding==="FINANCE_DB");
  if(!customer?.database_id||!finance?.database_id||customer.database_id===finance.database_id||
     customer.jurisdiction!=="eu"||finance.jurisdiction!=="eu")gaps.push("production D1 separation and EU jurisdiction");
  if(!stage.d1_databases?.find(b=>b.binding==="DB"&&b.database_id)||
      stage.d1_databases.some(b=>bindings.some(p=>b.database_id===p.database_id)))gaps.push("isolated staging bindings");
  if(stage.d1_databases?.find(b=>b.binding==="DB")?.jurisdiction!=="eu")gaps.push("staging D1 EU jurisdiction");
  if(stage.vars?.STRIPE_MODE!=="test")gaps.push("staging payment mode");
  const queues=new Set();
  for(const [name,cfg] of [["production",prod],["staging",stage]]){
    // The pinned Worker runtime otherwise rejects redirect: "error" before any network I/O.
    if(!cfg.compatibility_flags?.includes("fetch_redirect_error"))gaps.push(name+" outbound redirect protection");
    if(!["*/15 * * * *","* * * * *"].every(spec=>cfg.triggers?.crons?.includes(spec)))gaps.push(name+" scheduled maintenance");
    const queue=cfg.queues?.producers?.find(p=>p.binding==="DRAFT_QUEUE")?.queue;
    if(!queue || !cfg.queues?.consumers?.some(c=>c.queue===queue))gaps.push(name+" draft queue binding");
    if(queue && queues.has(queue))gaps.push("isolated staging draft queue");
    if(queue)queues.add(queue);
    const caps=["DAILY_CALL_LIMIT","USER_DAILY_CALL_LIMIT","DAILY_LIMIT_FAST","DAILY_LIMIT_STANDARD","DAILY_LIMIT_PREMIUM"]
      .map(key=>Number(cfg.vars?.["AI_"+key]));
    if(caps.some(n=>!Number.isSafeInteger(n)||n<0)||caps[0]<90000||caps[1]<9||
       caps.slice(2).some(n=>n<30000))gaps.push(name+" nine-call simulation capacity");
  }
  for(const key of required){
    const row=records?.[key];
    if(!/^[A-Za-z0-9][A-Za-z0-9._/-]{2,99}$/.test(row?.ref||"")||
       !day(row?.reviewed)||!day(row?.expires)||row.reviewed>today||row.expires<=today)gaps.push(key);
  }
  return gaps;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv.includes("--template"))console.log(JSON.stringify(template(),null,2));
  else{
    const path=".wrangler/release-evidence.json";
    const prod=config("production"),stage=config("testing");
    const gaps=checkReadiness(prod,stage,existsSync(path)?JSON.parse(read(path)):{});
    console.log("Staging DB jurisdiction in config",stage.d1_databases?.find(b=>b.binding==="DB")?.jurisdiction||"unrestricted");
    if(prod.vars?.JSEARCH_MONTHLY_CALLS==="unlimited")console.warn("Review unlimited JSearch usage separately.");
    console.log("Open configuration checks or evidence references",gaps.length);
    for(const key of gaps)console.log("-",key);
    console.log("Manual verification is required for the referenced decisions and the live environment.");
    if(gaps.length)process.exitCode=1;
  }
}
