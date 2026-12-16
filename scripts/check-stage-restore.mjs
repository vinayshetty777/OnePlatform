import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const name=process.argv[2];
assert.match(name,/^op-staging-\d{4}-[a-f0-9]{4}$/);
export const restored=new DatabaseSync(":memory:");
restored.exec(readFileSync(".wrangler/"+name+"/recovery.sql","utf8"));
assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
assert.equal(restored.prepare("PRAGMA foreign_key_check").get(),undefined);
for(const table of ["accounts","resume_projects","email_sessions","prepaid_orders"])
  assert.equal(restored.prepare("SELECT count(*) n FROM "+table).get().n,15000,table);
const project=restored.prepare("SELECT json_extract(p.body,'$.cv') AS cv FROM resume_projects p JOIN prepaid_orders o ON p.account_key=o.account_key WHERE p.account_key=? AND o.id=?");
for(let i=0;i<15000;i++){
  const user="stage-"+i;
  assert.equal(project.get(createHash("sha256").update(user).digest("hex"),user)?.cv,user);
}
console.log("Restored synthetic D1 export. Integrity, references, 15000 accounts and project owners verified.");
