// Emit SQL for a NEW disposable QA database only. No account data or credentials.
// Execute the first file against the same empty database as the following waves.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {reserveCall} from "../service-ops.mjs";
const dir=resolve(".wrangler","scale-fixture");
mkdirSync(dir,{recursive:true});
const policy=JSON.parse(readFileSync(new URL("../wrangler.production.jsonc",import.meta.url),"utf8").replace(/^\s*\/\/.*$/gm,"")).vars;
const migration=file=>readFileSync(new URL("../drizzle/"+file,import.meta.url),"utf8");
const out=(name,sql)=>writeFileSync(resolve(dir,name+".sql"),sql);
out("init",migration("0023_service_operations.sql").split("CREATE TABLE withdrawal_requests")[0]+migration("0032_cv_job_search.sql").split("CREATE INDEX IF NOT EXISTS cv_job_search_pages_expiry ON cv_job_search_pages(expires);")[0]+"CREATE INDEX IF NOT EXISTS cv_job_search_pages_expiry ON cv_job_search_pages(expires);\n");
for(const count of [5000,10000]){
  // One synthetic cached page per account, 10% expired, and eight provider calls already booked.
  const sequence="WITH RECURSIVE n(i) AS (SELECT "+(count-4999)+" UNION ALL SELECT i+1 FROM n WHERE i<"+count+") ";
  out("seed"+count,sequence+"INSERT INTO cv_job_search_pages SELECT 'token-'||i,'synthetic-'||i,unixepoch()+CASE WHEN i%10=0 THEN -1 ELSE 900 END,json_object('page',i,'stub',hex(zeroblob(512))) FROM n;\n"+
    sequence+"INSERT INTO service_usage SELECT date('now'),'ai:synthetic-'||i,8 FROM n;\n"+
    "INSERT INTO service_usage VALUES(date('now'),'ai',40000),(date('now'),'ai:tier:FAST',15000),(date('now'),'ai:tier:STANDARD',15000),(date('now'),'ai:tier:PREMIUM',10000) ON CONFLICT(day,service) DO UPDATE SET calls=calls+excluded.calls;\n");
  // These ceilings are for synthetic reservations only. No provider is connected.
  const queries=[];
  const DB={prepare(sql){return {bind(...args){return {all(){
    let i=0;
    const statement=sql.replace(/\?/g,()=>{const v=args[i++];if(Number.isSafeInteger(v))return String(v);
      if(!/^ai(?::tier:(?:FAST|STANDARD|PREMIUM)|:synthetic-\d+)?$/.test(v))throw Error("Non-test identifier");
      return "'"+v+"'";
    });
    queries.push(statement+";");
    return {results:[{service:"ai",calls:1}]};
  }}}}}};
  for(let i=0;i<60;i++)await reserveCall({...policy,DB,aiAccount:"synthetic-"+(count-i)},"ai",["FAST","STANDARD","PREMIUM"][i%3]);
  out("reserve"+count,queries.join("\n"));
  out("expire"+count,"DELETE FROM cv_job_search_pages WHERE expires<=unixepoch();");
  out("check"+count,"SELECT (SELECT count(*) FROM cv_job_search_pages) AS kept,(SELECT count(*) FROM service_usage WHERE service LIKE 'ai:synthetic-%' AND calls=9) AS sampled,(SELECT calls FROM service_usage WHERE service='ai') AS reserved,(SELECT sum(calls) FROM service_usage WHERE service LIKE 'ai:tier:%') AS tier_sum, (SELECT count(*) FROM cv_job_search_pages WHERE account_key!='synthetic-'||json_extract(body,'$.page')) AS mismatched;");
}
