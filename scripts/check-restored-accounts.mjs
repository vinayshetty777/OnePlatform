// Use after restoring the workspace DB, before redirecting production traffic to it.
// The finance DB must be the independent, current archive. Only matched accounts are queued.
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const cli=process.env.WRANGLER_CLI;
if(!cli)throw Error("Set WRANGLER_CLI to the installed wrangler.js file.");
function query(db,sql){
  const raw=execFileSync(process.execPath,[cli,"d1","execute",db,"--remote","--config","wrangler.production.jsonc","--json","--command",sql],{cwd:root,encoding:"utf8",maxBuffer:8000000});
  const results=JSON.parse(raw);
  if(!results[0]?.success)throw Error("Database query did not succeed");
  return results[0].results;
}
const markers=new Set(query("FINANCE_DB","SELECT account_key FROM erased_identities").map(r=>r.account_key));
let after=0, matched=0;
const apply=process.argv.includes("--apply");
while(markers.size){
  const rows=query("DB","SELECT rowid AS cursor,user_id FROM accounts WHERE rowid>"+after+" ORDER BY rowid LIMIT 500");
  if(!rows.length)break;
  for(const row of rows){
    after=Number(row.cursor);
    if(!markers.has(createHash("sha256").update(row.user_id).digest("hex")))continue;
    matched++;
    if(apply){
      if(!/^email:[a-f0-9-]{36}$/i.test(row.user_id))throw Error("Unexpected production identity format. Review the restore manually.");
      query("DB","UPDATE account_lifecycle SET erasing=unixepoch(),next_review=0 WHERE user_id='"+row.user_id+"'");
    }
  }
}
console.log(matched+" restored accounts "+(apply?"queued for erasure":"match independent erasure markers"));
if(matched && !apply)process.exitCode=2;
