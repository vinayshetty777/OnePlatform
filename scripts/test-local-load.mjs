// Run after node build.mjs. Uses loopback HTTP, a temporary SQLite database,
// synthetic sessions and in-process job feeds. Reads no credentials.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {Agent,createServer,request} from "node:http";
import {DatabaseSync} from "node:sqlite";
import worker from "../dist/server/index.js";
import {emptyResume} from "../studio-core.mjs";

// Example: node scripts/test-local-load.mjs --sessions=5000,10000 --concurrency=48
// Sessions are distinct synthetic identities across waves. Concurrency controls
// the number of journeys in flight, not the number of active network sockets.
const args=process.argv.slice(2);
const mixed=args.includes("--mixed");
if(args.some(a=>a!=="--mixed"&&!/^--(?:sessions|concurrency)=/.test(a)))throw Error("Use --sessions=5000,10000 --concurrency=48 [--mixed]");
// Mixed mode keeps the search and write mix in 1/10 journeys. Remaining
// journeys read their account, then load a project or the activity tracker.
const fullJourney=i=>!mixed||[0,11,22,33].includes(i%40);
const print=console.log;
console.log=(...args)=>{if(!String(args[0]).startsWith('{"event":"job_search_sources"'))print(...args);};
const waves=(args.find(a=>a.startsWith("--sessions="))?.slice(11)??"100,500,1000").split(",").map(Number);
const concurrency=Number(args.find(a=>a.startsWith("--concurrency="))?.slice(14)??48);
const activeSessions=waves.reduce((sum,n)=>sum+n,0);
assert.ok(waves.every(n=>Number.isSafeInteger(n)&&n>0)&&activeSessions<=15000,"Use 1 to 15000 total sessions");
assert.ok(Number.isInteger(concurrency)&&concurrency>=1&&concurrency<=128,"Use 1 to 128 concurrent journeys");

const db=new DatabaseSync("");
const migrations=new URL("../drizzle/",import.meta.url);
for(const file of readdirSync(migrations).filter(f=>f.endsWith(".sql")).sort())
  db.exec(readFileSync(new URL(file,migrations),"utf8"));
const sha=s=>createHash("sha256").update(s).digest("hex");
const uid=i=>"load-account-"+i, token=i=>sha("local-session-"+i);
const now=Date.now();
const description=("Reporting Analyst\nCompany: Example\n"+("Review monthly financial reports, reconcile ledger totals with SQL and explain discrepancies to the finance team.\n").repeat(12)).trimEnd();
const posting={title:"Reporting Analyst",company:"Example",location:"Berlin",url:"https://example.org/careers/analyst",description,source:"Greenhouse"};
const marker=i=>"Private synthetic résumé for "+uid(i);
const createAccount=db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,?,'germany')");
const createSession=db.prepare("INSERT INTO email_sessions VALUES(?,?,?)");
const grant=db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,'DE',1,2299,'EUR',?,?)");
const project=db.prepare("INSERT INTO resume_projects VALUES(?,?,?,?)");
const listing=db.prepare("INSERT INTO application_documents VALUES(?,?,'listing',?,?)");
db.exec("BEGIN");
for(let i=0;i<15000;i++){
  const account=uid(i),key=sha(account);
  createAccount.run(account,account);
  if(i<activeSessions){
    createSession.run(sha(token(i)),account,Math.floor(now/1000)+3600);
    grant.run(account,key,now,now);
  }
  const resume=emptyResume();resume.personal.name=marker(i);
  const body=JSON.stringify({document:resume,cv:marker(i),job:description});
  const history=i<activeSessions && i%20===0?100:1;
  for(let n=0;n<history;n++){
    const name="Previous role "+n;
    project.run(key,name,body,now);
    listing.run(key,name,JSON.stringify({...posting,identity:String(n),url:"https://example.org/history/"+n}),now);
  }
}
db.exec("COMMIT");

const loopbackFetch=globalThis.fetch;
globalThis.fetch=async input=>{
  const url=new URL(input);
  if(url.hostname==="boards-api.greenhouse.io")return Response.json({jobs:[{title:posting.title,company_name:posting.company,
    location:{name:"Berlin, Germany"},absolute_url:posting.url,first_published:new Date(now).toISOString(),content:description}]});
  if(url.hostname==="api.lever.co")return Response.json([]);
  return Response.json({jobs:[],results:[],content:[]});
};
let trackerBytes=[];
const env={REMOTIVE_ENABLED:"0",ARBEITNOW_ENABLED:"0",BUNDESAGENTUR_ENABLED:"0",DB:{
  prepare(sql){
    const stmt=db.prepare(sql);
    return {bind:(...args)=>({
      first:()=>stmt.get(...args),run:()=>stmt.run(...args),all:()=>{
        const results=stmt.all(...args);
        if(sql.includes("AS resumeReady"))trackerBytes.push(Buffer.byteLength(JSON.stringify(results)));
        return {results};
      },
    })};
  },
  batch(writes){
    db.exec("BEGIN");try{for(const write of writes)write.run();db.exec("COMMIT");}catch(error){db.exec("ROLLBACK");throw error;}
  },
}};
let origin;
const server=createServer(async(req,res)=>{
  try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const response=await worker.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,
      body:chunks.length?Buffer.concat(chunks):undefined}),env);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500).end();}
});
await new Promise((ok,fail)=>server.once("error",fail).listen({port:0,host:"127.0.0.1",backlog:2048},ok));
origin="http://127.0.0.1:"+server.address().port;
// Keep the load generator's TCP footprint stable as virtual users increase.
// Queueing for a socket is included in each request's latency.
const transport=new Agent({keepAlive:true,maxSockets:concurrency,maxFreeSockets:concurrency});
function localRequest(path,method,headers,body){
  return new Promise((resolve,reject)=>{
    const req=request(origin+path,{method,headers,agent:transport,signal:AbortSignal.timeout(60000)},res=>{
      const chunks=[];
      res.on("data",chunk=>chunks.push(chunk));
      res.on("error",reject);
      res.on("end",()=>{
        try{resolve({status:res.statusCode,result:JSON.parse(Buffer.concat(chunks).toString())});}
        catch(error){reject(error);}
      });
    });
    req.on("error",reject);
    req.end(body===undefined?undefined:JSON.stringify(body));
  });
}

function percentile(samples,p){
  return samples.length?Number([...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*p)-1].toFixed(1)):null;
}
async function wave(sessions,offset){
  const samples=[],errors=new Map(),types=new Map();let failures=0;
  trackerBytes=[];
  async function call(i,action,path,body,method=body?"POST":"GET"){
    const start=performance.now();
    try{
      const {status,result}=await localRequest(path,method,{origin,cookie:"__Host-role-desk-session="+token(i),
        "Content-Type":"application/json","X-Workspace-Account":sha(uid(i))},body);
      if(status>=400)throw Error(action+" HTTP "+status+" "+(result.error||""));
      return result;
    }finally{
      const ms=performance.now()-start;samples.push(ms);
      if(!types.has(action))types.set(action,[]);
      types.get(action).push(ms);
    }
  }
  async function journey(i){
    const account=await call(i,"account","/api/account");assert.equal(account.storageKey,sha(uid(i)));
    if(!fullJourney(i)){
      if(i%2===0)assert.equal((await call(i,"open","/api/resume-projects?name=Previous+role+0")).cv,marker(i));
      else assert.ok((await call(i,"tracker","/api/application?view=activity&summary=1")).applications.some(j=>j.url==="https://example.org/history/0"));
      return;
    }
    const result=await call(i,"search","/api/jobs?country=germany&role=reporting+analyst&location=Berlin&days=7");
    assert.ok(result.jobs.some(j=>j.url===posting.url),"search lost the matching fixture");
    const previous=await call(i,"open","/api/resume-projects?name=Previous+role+0");assert.equal(previous.cv,marker(i));
    if(i%2===0){
      const {project:name}=await call(i,"start","/api/application",posting);
      const params=new URLSearchParams({name}),api="/api/resume-projects?"+params;
      const draft=await call(i,"open",api);
      assert.equal(draft.posting.description,description);
      draft.document.personal.name=marker(i);draft.document.builtFor=description;draft.cv=marker(i);
      await call(i,"save résumé",api,draft,"PUT");
      if(i%4===0){
        const letter=await call(i,"draft letter","/api/draft",{kind:"cover_letter",language:"en",lengthMode:"half",
          profile:marker(i)+"\nReporting Analyst\nI used SQL to reconcile finance reports and investigated discrepancies with the finance team.",job:description,
          role:posting.title,company:posting.company});
        // This fixture deliberately provides no model credentials. Verify the
        // safe retry state, then exercise the user-authored letter workflow.
        assert.equal(letter.source,"retry");assert.equal(letter.validated,false);
        assert.equal(letter.language,"en");assert.ok(!letter.cover_letter);
        const coverApi="/api/application?"+new URLSearchParams({project:name,kind:"cover"});
        const document={sender:{name:marker(i)},paragraphs:["I am applying for the Reporting Analyst position at Example.","I used SQL to reconcile finance reports and investigated discrepancies with the finance team."],sourceJob:description};
        await call(i,"save letter",coverApi,{document},"PUT");
        assert.equal((await call(i,"reopen letter",coverApi)).document.sender.name,marker(i));
        const receipt=await call(i,"submit","/api/application",{...posting,recordSubmitted:true});
        const retried=await call(i,"retry submit","/api/application",{...posting,recordSubmitted:true});
        assert.equal(retried.submitted,receipt.submitted);
      }
      assert.equal((await call(i,"open",api)).document.personal.name,marker(i));
    }
    const {applications}=await call(i,"tracker","/api/application?view=activity&summary=1");
    const matching=applications.filter(j=>j.url===posting.url);
    assert.equal(matching.length,i%2===0?1:0);
    if(matching.length){
      assert.equal(matching[0].resumeReady,true);assert.equal(matching[0].letterReady,i%4===0);
      assert.equal(Boolean(matching[0].submitted),i%4===0);assert.equal(matching[0].description,undefined);
    }
  }
  const start=performance.now();
  let next=0;
  async function runNext(){
    while(next<sessions){
      const index=next++;
      try{await journey(offset+index);}
      catch(e){
        failures++;
        const msg=[e.message,e.cause?.code].filter(Boolean).join(" ").slice(0,200);
        const key=errors.size>=10&&!errors.has(msg)?"Other errors":msg;
        errors.set(key,1+(errors.get(key)||0));
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(concurrency,sessions)},runNext));
  const seconds=(performance.now()-start)/1000;
  console.log(JSON.stringify({sessions,mixed,actions:Object.fromEntries([...types].map(([key,v])=>[key,v.length])),concurrency:Math.min(concurrency,sessions),requests:samples.length,failures,seconds:+seconds.toFixed(2),rps:+(samples.length/seconds).toFixed(1),
    p50:percentile(samples,.5),p95:percentile(samples,.95),p99:percentile(samples,.99),maxTrackerDbBytes:Math.max(0,...trackerBytes),
    actionP95:Object.fromEntries([...types].map(([key,v])=>[key,percentile(v,.95)])),errors:Object.fromEntries(errors)}));
  if(failures)process.exitCode=1;
}
try{
  let offset=0;
  for(const sessions of waves){await wave(sessions,offset);offset+=sessions;}
}finally{
  transport.destroy();server.closeAllConnections();await new Promise(ok=>server.close(ok));
  console.log=print;globalThis.fetch=loopbackFetch;db.close();
}
