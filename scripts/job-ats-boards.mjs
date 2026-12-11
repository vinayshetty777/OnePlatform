// Local-only employer feed inventory and reviewed seed import.
import {readFileSync} from "node:fs";
import {localAccounts} from "../local-accounts.mjs";
import {worldCountries,deepMarkets} from "../job-geo.mjs";

const {DB}=localAccounts();
const readOnly=process.argv.length===2;
if(!readOnly){
  const [, , option, file]=process.argv;
  if(option!=="--import" || !file)throw Error("Usage: node scripts/job-ats-boards.mjs [--import reviewed-boards.json]");
  const boards=JSON.parse(readFileSync(file,"utf8"));
  const supported=new Set(["greenhouse","lever","ashby","workable","smartrecruiters","personio","workday","recruitee","teamtailor","bamboohr","join"]);
  if(!Array.isArray(boards) || boards.some(row=>!row || !supported.has(row.ats) ||
      !/^[a-z0-9][a-z0-9_-]{0,80}$/i.test(row.tenant || "") ||
      !Object.hasOwn(worldCountries,row.market) && !Object.hasOwn(deepMarkets,row.market) ||
      row.label!==undefined && (typeof row.label!=="string" || row.label.length>120)))
    throw Error("Every reviewed board must include a supported ATS, tenant and ISO-2 market");
  DB.batch(boards.map(({ats,tenant,market,label})=>DB.prepare(
    "INSERT INTO job_ats_boards(ats,tenant,market,label,status,observed_at) VALUES(?,?,?,?,'approved',unixepoch()) "+
    "ON CONFLICT(ats,tenant,market) DO UPDATE SET status='approved',label=excluded.label,observed_at=excluded.observed_at,refreshed_at=0,jobs_json=NULL"
  ).bind(ats,tenant,market,label || null)));
}
const {results}=await DB.prepare("SELECT market,status,count(*) AS boards FROM job_ats_boards GROUP BY market,status ORDER BY market,status").bind().all();
console.table(results);
