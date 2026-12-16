// Local workerd via Miniflare. No network services, customer databases or real credentials.
// Run after node build.mjs with Wrangler's miniflare package on NODE_PATH.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
const {Miniflare,convertV4MiniflareOptions=options=>options}=createRequire(import.meta.url)("miniflare");
const config=JSON.parse(readFileSync("wrangler.production.jsonc","utf8").replace(/^\s*\/\/.*$/gm,""));
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'fixture',modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(file=>file.endsWith(".mjs"))]
    .map(file=>({type:"ESModule",path:"dist/server/"+file.replaceAll("\\","/")})),compatibilityDate:config.compatibility_date,
  compatibilityFlags:config.compatibility_flags,d1Databases:["DB"],bindings:{STRIPE_MODE:"test"},
  outboundService:()=>{throw Error("No external provider calls during load tests");}}]}));
const sha=s=>createHash("sha256").update(s).digest("hex");
const uid=i=>"workerd-fixture-"+i, token=i=>sha("token-"+uid(i));
const waves=process.argv.includes("--smoke")?[12]:[5000,10000];
try{
  const db=await mf.getD1Database("DB");
  const sqlite=new DatabaseSync(":memory:");
  for(const name of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort()){
    let sql=readFileSync("drizzle/"+name,"utf8");
    const statements=[];
    while(sql.trim()){
      const q=sqlite.prepare(sql).sourceSQL;
      if(!q)break;
      sqlite.exec(q);
      sql=sql.slice(q.length);
      if(!/^\s*(?:PRAGMA|BEGIN|COMMIT)/i.test(q))statements.push(db.prepare(q));
    }
    if(statements.length)await db.batch(statements);
  }
  sqlite.close();
  const total=waves.reduce((a,b)=>a+b,0);
  for(let offset=0;offset<total;offset+=100){
    const fixture=JSON.stringify(Array.from({length:Math.min(100,total-offset)},(_,j)=>{
      const i=offset+j;
      return {id:uid(i),hash:sha(token(i)),account:sha(uid(i))};
    }));
    const sql=[
      "INSERT INTO accounts(user_id,display_name,country) SELECT value->>'id',value->>'id','germany' FROM json_each(?)",
      "INSERT INTO email_sessions SELECT value->>'hash',value->>'id',unixepoch()+3600 FROM json_each(?)",
      "INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) SELECT value->>'id',value->>'account','DE',1,1799,'EUR',unixepoch()*1000,unixepoch()*1000 FROM json_each(?)",
      "INSERT INTO resume_projects SELECT value->>'account','Resume',json_object('cv',value->>'id'),unixepoch()*1000 FROM json_each(?)"
    ];
    await db.batch(sql.map(q=>db.prepare(q).bind(fixture)));
  }
  let offset=0;
  for(const count of waves){
    let next=0,failed=0;
    const time=[];
    const requests=Math.min(32,count);
    async function read(i,path){
      const start=performance.now();
      const r=await mf.dispatchFetch("http://127.0.0.1"+path,{headers:{cookie:"__Host-role-desk-session="+token(i),"X-Workspace-Account":sha(uid(i))}});
      const data=await r.json();
      time.push(performance.now()-start);
      assert.equal(r.status,200,path+" "+r.status+" "+(data.error||""));
      return data;
    }
    const start=performance.now();
    await Promise.all(Array.from({length:requests},async()=>{
      while(next<count){
        const i=offset+next++;
        try{
          const account=await read(i,"/api/account");
          assert.equal(account.storageKey,sha(uid(i)));
          const project=await read(i,"/api/resume-projects?name=Resume");
          assert.equal(project.cv,uid(i));
        }catch(e){
          if(!failed)console.error("Synthetic journey failed",e.message);
          if(++failed>=10)throw e;
        }
      }
    }));
    time.sort((a,b)=>a-b);
    console.log(JSON.stringify({runtime:"local workerd",accounts:count,inFlight:requests,requests:time.length,failed,
      seconds:Math.round((performance.now()-start)/1000),p95Ms:Math.round(time[Math.ceil(time.length*.95)-1])}));
    assert.equal(failed,0);
    offset+=count;
  }
}finally{await mf.dispose();}
