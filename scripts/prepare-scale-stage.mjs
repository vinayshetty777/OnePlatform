// Generates isolated synthetic data only. Has no network access.
import {mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync} from "node:fs";
import {createHash,randomBytes} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
const [name,id]=process.argv.slice(2);
if(!process.argv.includes("--confirmed-isolated-quota"))
  throw Error("The full seed alone writes over 270,000 rows. Verify independent account quotas and at least 400,000 spare writes before generating the remote fixture.");
if(!/^op-staging-\d{4}-[a-f0-9]{4}$/.test(name)||!/^[a-f0-9-]{36}$/.test(id))throw Error("Supply a disposable database name and ID");
for(const file of ["wrangler.production.jsonc","wrangler.testing.jsonc"])if(readFileSync(file,"utf8").includes(id))throw Error("Reserved database");
const hash=v=>createHash("sha256").update(v).digest("hex");
const dir=".wrangler/"+name;
mkdirSync(dir,{recursive:true});
const keyFile=join(tmpdir(),name+".token");
if(!existsSync(keyFile))writeFileSync(keyFile,randomBytes(32).toString("hex"),{mode:0o600,flag:"wx"});
const secret=readFileSync(keyFile,"utf8");
const config={name,main:"../../scripts/scale-stage-worker.mjs",compatibility_date:"2026-06-01",compatibility_flags:["fetch_redirect_error"],
  workers_dev:true,preview_urls:false,keep_vars:false,vars:{TEST_HASH:hash(secret),END_AT:String(Date.now()+3600000)},
  d1_databases:[{binding:"DB",database_name:name,database_id:id,jurisdiction:"eu"}],
  queues:{producers:[{queue:name,binding:"DRAFT_QUEUE"}],consumers:[{queue:name,max_batch_size:5,max_batch_timeout:1,max_concurrency:4,max_retries:2}]}};
writeFileSync(dir+"/wrangler.json",JSON.stringify(config));
const db=new DatabaseSync(":memory:");
for(const file of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync("drizzle/"+file,"utf8"));
let sql=db.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type='index'").all().map(row=>row.sql+";").join("\n")+"\n";
for(let start=0;start<15000;start+=100){
  const values=Array.from({length:100},(_,j)=>{
    const i=start+j,u="stage-"+i;
    return {u,key:hash(u),session:hash(hash(secret+"-"+i))};
  });
  const from=" FROM json_each('"+JSON.stringify(values)+"');\n";
  sql+="INSERT INTO accounts(user_id,display_name,country) SELECT value->>'u',value->>'u','germany'"+from+
    "INSERT INTO email_sessions SELECT value->>'session',value->>'u',unixepoch()+7200"+from+
    "INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) SELECT value->>'u',value->>'key','DE',1,1799,'EUR',unixepoch()*1000,unixepoch()*1000"+from+
    "INSERT INTO resume_projects SELECT value->>'key','Resume',json_object('cv',value->>'u'),unixepoch()*1000"+from;
}
const restored=new DatabaseSync(":memory:");
restored.exec(sql);
if(restored.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||restored.prepare("SELECT count(*) n FROM accounts").get().n!==15000)throw Error("Fixture validation failed");
writeFileSync(dir+"/seed.sql",sql);
console.log("15,000 synthetic accounts verified");
