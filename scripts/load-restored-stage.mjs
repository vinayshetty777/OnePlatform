// Run the same staging routes over an isolated, restored SQLite database.
// Emulate ID-only delivery and a duplicate delivery for every queued message.
import {restored as db} from "./check-stage-restore.mjs";
import app from "./scale-stage-worker.mjs";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const name=process.argv[2];
const secret=readFileSync(join(tmpdir(),name+".token"),"utf8");
// Mirror staging's maximum four consumers of five messages. Include duplicate
// delivery inside each batch to check that it cannot trigger a second draft.
const waiting=[];
let active=0,peak=0;
function pump(){
  while(active<4 && waiting.length){
    const messages=waiting.splice(0,5).flatMap(m=>[m,m]);
    active++;peak=Math.max(active,peak);
    app.queue({messages},env).finally(()=>{active--;pump();});
  }
}
const env={TEST_HASH:createHash("sha256").update(secret).digest("hex"),END_AT:Date.now()+3600000,DB:{
  prepare(sql){
    const s=db.prepare(sql);
    return {bind:(...args)=>({first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>s.run(...args)})};
  },
  batch(ops){return ops.map(o=>o.run());}
},DRAFT_QUEUE:{async send(body){
  const msg={body,ack(){},retry(){throw Error("Queue consumer error");}};
  waiting.push(msg);
  setImmediate(pump);
}}};
db.exec("UPDATE email_sessions SET expires_at=unixepoch()+3600; DELETE FROM draft_jobs; DELETE FROM ai_model_attempts;");
const output=console.log;
console.log=(...args)=>{if(!String(args[0]).startsWith('{"event":'))output(...args);};
const target="https://"+name+".local.workers.dev/";
process.argv[2]=target;
globalThis.fetch=async (url,options)=>{
  if(String(url)!==target)throw Error("Network disabled");
  return app.fetch(new Request(url,options),env,{});
};
await import("./load-scale-stage.mjs");
const count=db.prepare("SELECT count(*) n FROM ai_model_attempts").get().n;
console.log({simulatedModelCalls:count,peakConsumers:peak});
if(count!==(process.argv.includes("--smoke")?1:1500))process.exitCode=1;
db.close();
