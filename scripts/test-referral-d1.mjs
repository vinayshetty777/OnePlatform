// Run from the project root after node build.mjs, with Wrangler's Miniflare on NODE_PATH.
// Only local workerd and disposable D1. All outbound requests end in the fake provider.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {createRequire} from "node:module";
import {DatabaseSync} from "node:sqlite";
import {accessEnd} from "../prepaid.mjs";

const {Miniflare,Response,convertV4MiniflareOptions=options=>options}=createRequire(import.meta.url)("miniflare");
const {compatibility_date,compatibility_flags}=JSON.parse(readFileSync("wrangler.production.jsonc","utf8").replace(/^\s*\/\/.*$/gm,""));
const origin="https://app.example.invalid",provider="https://auth.example.invalid";
const people=new Map(),proofs=new Map(),unexpected=[];
async function fakeAuth(request){
  const {origin,pathname,search}=new URL(request.url);
  if(origin===provider && request.method==="POST"){
    const body=await request.json();
    if(pathname==="/auth/v1/signup" && body.email.endsWith("@example.invalid")){
      const user={id:randomUUID(),email:body.email,identities:[{provider:"email"}],user_metadata:body.data};
      people.set(user.email,user);
      proofs.set(user.id,user);
      return Response.json(user);
    }
    if(pathname==="/auth/v1/verify" && body.type==="signup" && proofs.has(body.token_hash)){
      const user=proofs.get(body.token_hash);
      proofs.delete(user.id);
      user.email_confirmed_at=new Date().toISOString();
      return Response.json({user});
    }
    if(pathname==="/auth/v1/token" && search==="?grant_type=password" && people.get(body.email)?.email_confirmed_at)
      return Response.json({user:people.get(body.email)});
  }
  unexpected.push(pathname);
  return Response.json({error:"Blocked external request"},{status:403});
}

const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:"referral-fixture",
  modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(file=>file.endsWith(".mjs"))]
    .map(file=>({type:"ESModule",path:"dist/server/"+file.replaceAll("\\","/")})),
  compatibilityDate:compatibility_date,compatibilityFlags:compatibility_flags,d1Databases:["DB"],
  bindings:{SUPABASE_URL:provider,SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fake",STRIPE_MODE:"test"},
  outboundService:fakeAuth
}]}));

async function migrate(db){
  // Let SQLite split trigger definitions correctly. Run every migration on D1 itself.
  const parser=new DatabaseSync(":memory:");
  try{
    for(const file of readdirSync("drizzle").filter(name=>name.endsWith(".sql")).sort()){
      let sql=readFileSync("drizzle/"+file,"utf8");
      const statements=[];
      while(sql.trim()){
        const query=parser.prepare(sql).sourceSQL;
        if(!query)break;
        parser.exec(query);
        sql=sql.slice(query.length);
        if(!/^\s*(?:PRAGMA|BEGIN|COMMIT)/i.test(query))statements.push(db.prepare(query));
      }
      if(statements.length)try{await db.batch(statements);}
      catch(cause){throw new Error("Local D1 failed to apply "+file,{cause});}
    }
  }finally{parser.close();}
}

async function submit(path,fields,status=200){
  // Fetch a fresh form in a separate session even for email confirmation.
  const page=await mf.dispatchFetch(origin+path);
  assert.equal(page.status,200,path);
  const cookie=page.headers.get("set-cookie").split(";")[0];
  await page.text();
  const result=await mf.dispatchFetch(origin+path,{method:"POST",redirect:"manual",headers:{origin,cookie},
    body:new URLSearchParams({auth_form:cookie.split("=")[1],...fields})});
  await result.text();
  assert.equal(result.status,status,path);
  return result.headers;
}
const password="Synthetic-1234";
async function register(name,ref=""){
  const email=name+"@example.invalid";
  await submit("/register",{email,password,ref,display_name:"Test account",country:"germany",signup_channel:ref?"referral":"search"});
  return people.get(email);
}
const confirm=user=>submit("/confirm-email",{token_hash:user.id});
async function login(user){
  const headers=await submit("/login",{email:user.email,password},303);
  return headers.get("set-cookie").split(";")[0];
}
async function get(path,cookie){
  const response=await mf.dispatchFetch(origin+path,{headers:{cookie}});
  assert.equal(response.status,200,path);
  return response.json();
}

try{
  const db=await mf.getD1Database("DB");
  await migrate(db);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM accounts").first("n"),0);
  const host=await register("host");
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM signup_channels").first("n"),0);
  await confirm(host);
  assert.equal(await db.prepare("SELECT channel FROM signup_channels").first("channel"),"search");
  const cookie=await login(host);
  const progress=()=>get("/api/referrals",cookie);
  const {code,link}=await progress();
  assert.match(code,/^[A-Z0-9]{10}$/);
  assert.equal(link,origin+"/register?ref="+code);
  await confirm(await register("host+alias",code));
  for(let n=1;n<=7;n++){
    const friend=await register("friend"+n,code);
    assert.equal((await progress()).verified,n-1);
    assert.equal((await get("/api/plan",cookie)).plan,"free");
    await confirm(friend);
    const result=await progress();
    assert.equal(result.verified,n);
    assert.equal(result.rewarded,n===7);
    if(n===7){
      assert.equal((await get("/api/plan",cookie)).plan,"pro");
      assert.equal(result.accessUntil,accessEnd([{months:1,paid:result.earnedAt}]));
      assert.equal((await get("/api/plan",await login(friend))).plan,"free");
      await confirm(await register("friend8",code));
      assert.deepEqual(await progress(),result);
    }
  }
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM prepaid_orders").first("n"),0);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM signup_channels").first("n"),10);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM signup_channels WHERE channel='search'").first("n"),1);
  assert.deepEqual(unexpected,[]);
  console.log("Local workerd + D1 passed. Seven verified referrals awarded one Pro month. Self-alias, repeat login and eighth signup gave no extra credit. No payment orders.");
}finally{await mf.dispose();}
