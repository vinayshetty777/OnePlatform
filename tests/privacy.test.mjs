import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import worker from "../dist/server/index.js";

const digest=s=>createHash("sha256").update(s).digest("hex");
function setup(country="germany"){
  const db=new DatabaseSync(":memory:");
  for(const file of readdirSync(new URL("../drizzle/",import.meta.url)).filter(s=>s.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL("../drizzle/"+file,import.meta.url),"utf8"));
  const user="email:00000000-0000-4000-8000-000000000001",key=digest(user),token="d".repeat(64);
  db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?, 'Alex',?)").run(user,country);
  db.prepare("INSERT INTO email_sessions VALUES(?,?,unixepoch()+3600)").run(digest(token),user);
  db.prepare("INSERT INTO account_contacts(user_id,email) VALUES(?,?)").run(user,"alex@example.com");
  const env={DB:{prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)}),first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})}),
    batch(writes){db.exec("BEGIN");try{for(const w of writes)w.run();db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}}},
    SUPABASE_URL:"https://identity.example",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",SUPABASE_ADMIN_KEY:"sb_secret_fixture"};
  const request=(path,method="GET",body,auth=true)=>worker.fetch(new Request("https://example.com"+path,{method,headers:{cookie:auth?"__Host-role-desk-session="+token:"",origin:"https://example.com","Content-Type":"application/json","X-Data-Role-Desk":"session"},body:JSON.stringify(body)}),env);
  return {db,key,request,env,user,token};
}
test("both privacy notices work signed out and registration links to them",async()=>{
  const {request}=setup();
  for(const [path,heading] of [["/privacy","Datenschutzerklärung"],["/privacy?lang=en","Privacy notice"],["/register","/privacy"]]){
    const r=await request(path,"GET",undefined,false);assert.equal(r.status,200);assert.ok((await r.text()).includes(heading));
  }
  assert.equal((await request("/api/profile/export","GET",undefined,false)).status,401);
});

test("regional privacy routes and rights remain accessible for a new international free account",async()=>{
  const {request}=setup("gh");
  const update=await request("/api/profile/details","PUT",{profile:{prefs:{countries:["GH","FR"]},auth:{gh:"citizen",fr:"permit"}}});
  assert.equal(update.status,200);
  const exported=await (await request("/api/profile/export","GET")).json();
  assert.deepEqual(exported.profile.prefs.countries,["gh","fr"]);
  assert.equal(exported.profile.auth.gh,"citizen");
  assert.equal((await request("/api/profile/export","GET",undefined,false)).status,401);
  for(const lang of ["en","de"]){
    const notice=await (await request("/privacy?lang="+lang,"GET",undefined,false)).text();
    assert.match(notice,/id="regional-rights"/);
    for(const text of ["/support?topic=privacy","edpb.europa.eu","ico.org.uk","meity.gov.in","priv.gc.ca","globalprivacyassembly.com"])assert.ok(notice.includes(text));
  }
});
test("voluntary answers require the explicit notice and withdrawal clears the saved answers",async()=>{
  const {request}=setup();
  const save=async eeo=>assert.equal((await request("/api/profile/details","PUT",{profile:{eeo}})).status,200);
  const read=async()=>await (await request("/api/profile/export")).json();
  await save({share:true,ethnicity:"private"});assert.equal((await read()).profile.eeo.ethnicity,"");
  await save({share:true,notice:"voluntary-2026-12",ethnicity:"private"});assert.equal((await read()).voluntaryConsent.length,1);
  await save({share:false,ethnicity:"private"});const data=await read();assert.equal(data.profile.eeo.ethnicity,"");assert.ok(data.voluntaryConsent[0].withdrawn_at);
});
test("hosted repeat registration offers recovery and a verified reset closes existing app sessions",async t=>{
  const {env,db,user}=setup(),origin="https://example.com",cookieJar=new Map();
  const email="alex@example.com",code="provider-recovery-code-123",newPassword="Replacement password";
  let duplicate="error",challenge,updated=false;
  t.mock.method(globalThis,"fetch",async(target,opts)=>{
    const url=new URL(target),body=JSON.parse(opts.body);
    if(url.pathname.endsWith("/signup"))return duplicate==="error"
      ? Response.json({code:"user_already_exists"},{status:422})
      : Response.json(duplicate==="empty"?{identities:[]}:{});
    if(url.pathname.endsWith("/recover")){
      assert.equal(url.searchParams.get("redirect_to"),origin+"/reset-password");
      assert.equal(body.email,email);challenge=body.code_challenge;return Response.json({});
    }
    if(url.pathname.endsWith("/token")){
      assert.equal(url.searchParams.get("grant_type"),"pkce");assert.equal(body.auth_code,code);
      assert.equal(createHash("sha256").update(body.code_verifier).digest("base64url"),challenge);
      return Response.json({access_token:"verified-recovery-grant",user:{id:user.slice(6)}});
    }
    assert.equal(url.pathname,"/auth/v1/user");assert.equal(opts.method,"PUT");
    assert.equal(opts.headers.Authorization,"Bearer verified-recovery-grant");assert.equal(body.password,newPassword);
    updated=true;return Response.json({id:user.slice(6)});
  });
  async function visit(path,fields){
    const headers={origin,cookie:[...cookieJar].map(([k,v])=>k+"="+v).join("; ")};
    const body=fields && new URLSearchParams({...fields,auth_form:cookieJar.get("__Host-role-desk-form")});
    const res=await worker.fetch(new Request(origin+path,{method:fields?"POST":"GET",headers,body}),env);
    for(const value of res.headers.getSetCookie()){
      const [k,v]=value.split(";")[0].split("=");cookieJar.set(k,v);
    }
    return res;
  }
  await visit("/register");
  for(duplicate of ["error","empty","opaque"]){
    const res=await visit("/register",{email:email.toUpperCase(),password:"Registration attempt",display_name:"Example",country:"india"});
    assert.equal(res.status,409);assert.match(await res.text(),/account with this email already exists/);
  }
  assert.equal((await visit("/forgot-password",{email})).status,200);
  assert.equal((await visit("/reset-password?code="+code)).status,302);
  assert.equal((await visit("/reset-password")).status,200);
  assert.equal((await visit("/reset-password",{password:"short"})).status,400);
  assert.equal(updated,false);
  assert.match(await (await visit("/reset-password",{password:newPassword})).text(),/Your password has been reset/);
  assert.equal(updated,true);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM email_sessions WHERE user_id=?").get(user).n,0);
});

test("signup email previews cannot redeem a link before the recipient submits the confirmation form",async()=>{
  const {env}=setup();
  const origin="https://example.com",url=origin+"/confirm-email",proof="example-proof-".repeat(3);
  const calls=[];
  env.localAuth={request:async(path,body)=>{
    calls.push({path,body});
    return {ok:calls.length===1,status:calls.length===1?200:403};
  }};
  const page=await worker.fetch(new Request(url),env);
  assert.equal(page.status,200);
  assert.equal(page.headers.get("Cache-Control"),"no-store");
  assert.equal(page.headers.get("Referrer-Policy"),"no-referrer");
  const html=await page.text(),cookie=page.headers.get("Set-Cookie").split(";")[0];
  const token=html.match(/name="auth_form" value="([a-f0-9]{64})"/)[1];
  const submit=(site,csrf)=>worker.fetch(new Request(url,{method:"POST",
    headers:{origin:site,cookie,"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({auth_form:csrf,token_hash:proof})}),env);
  assert.equal((await submit("https://elsewhere.example",token)).status,403);
  assert.equal((await submit(origin,"invalid")).status,403);
  assert.equal(calls.length,0);
  const confirmed=await submit(origin,token);
  assert.equal(confirmed.status,200);
  assert.match(await confirmed.text(),/Email confirmed/);
  assert.equal(confirmed.headers.get("Set-Cookie"),null);
  assert.deepEqual(calls,[{path:"verify",body:{type:"signup",token_hash:proof}}]);
  assert.equal((await submit(origin,token)).status,410);
});

test("export isolates users and erasure revokes identity and sessions",async t=>{
  const {db,key,request,env,token}=setup();
  for(const k of [key,"other"]){
    db.prepare("INSERT INTO resume_projects VALUES(?,?,?,?)").run(k,"sample","{}",1);
    db.prepare("INSERT INTO application_documents VALUES(?,?,?,?,?)").run(k,"sample","prep",JSON.stringify({note:k===key?"practice":"private other account"}),1);
  }
  const exportResponse=await request("/api/profile/export");assert.equal(exportResponse.status,200);
  const copy=await exportResponse.text();assert.ok(copy.includes("practice"));assert.ok(!copy.includes("private other account"));assert.ok(!copy.includes(digest(token)));
  const erase=()=>request("/api/profile/delete","POST",{confirm:"DELETE"});
  delete env.SUPABASE_ADMIN_KEY;assert.equal((await erase()).status,503);
  env.SUPABASE_ADMIN_KEY="sb_secret_fixture";
  t.mock.method(globalThis,"fetch",async(url,options)=>{assert.match(url,/^https:\/\/identity\.example\/auth\/v1\/admin\/users\//);assert.equal(options.method,"DELETE");return Response.json({});});
  assert.equal((await erase()).status,200);assert.equal((await request("/api/profile/export")).status,401);
  assert.deepEqual(db.prepare("SELECT account_key FROM application_documents").all().map(r=>r.account_key),["other"]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_activity WHERE account_key=?").get(key).n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_mail WHERE account_key=?").get(key).n,0);
  assert.equal(db.prepare("SELECT event FROM privacy_mail WHERE account_key IS NULL").get().event,"deleted");
});

test("signup waits for confirmation, then sends one welcome and a notice for each subsequent successful sign-in",async t=>{
  const {env,db}=setup(),origin="https://example.com",mails=[];
  env.RESEND_API_KEY="fixture";
  const identity={id:"bbbbbbbb-bbbb-4444-8888-bbbbbbbbbbbb",email:"verified@example.org",user_metadata:{country:"india",display_name:"Test account"}};
  let confirmed=false;
  env.localAuth={request:async(path,body)=>{
    if(path.startsWith("signup?"))return {ok:true,status:200,data:{user:identity}};
    if(!confirmed || body.password!=="correct-password-12")return {ok:false,status:401};
    return {ok:true,status:200,data:{user:{...identity,email_confirmed_at:"2026-01-01"}}};
  }};
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.equal(url,"https://api.resend.com/emails");
    mails.push(JSON.parse(opts.body));return Response.json({id:"simulated"});
  });
  async function submit(mode,password="correct-password-12"){
    const form=await worker.fetch(new Request(origin+"/"+mode),env);
    const cookie=form.headers.get("set-cookie").split(";")[0];
    return worker.fetch(new Request(origin+"/"+mode,{method:"POST",headers:{origin,cookie},
      body:new URLSearchParams({email:identity.email,password,display_name:"Test account",country:"india",auth_form:cookie.split("=")[1]})}),env);
  }
  assert.match(await (await submit("register")).text(),/Check your email/);
  assert.equal((await submit("login")).status,401);
  assert.equal(mails.length,0);
  confirmed=true;
  assert.equal((await submit("login")).status,303);
  assert.equal((await submit("login","wrong-password")).status,401);
  assert.equal((await submit("login")).status,303);
  assert.deepEqual(mails.map(m=>m.subject),["Welcome to One Platform","New sign-in to One Platform"]);
  for(const mail of mails){
    assert.equal(mail.from,"One Platform <notifications@mail.oneplatformcareers.com>");
    assert.equal(mail.reply_to,"support@oneplatformcareers.com");
    assert.deepEqual(mail.to,[identity.email]);
    assert.ok(mail.html && mail.text);
  }
  assert.ok(mails[1].text.includes("UTC"));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_mail WHERE state='accepted'").get().n,2);
});

test("support confirms a verified account request once and accepts guest requests without emailing the submitted address",async t=>{
  const {env,request}=setup(),mails=[];
  Object.assign(env,{RESEND_API_KEY:"fixture",SUPPORT_INBOX:"staff@example.com"});
  t.mock.method(globalThis,"fetch",async(_,opts)=>{
    mails.push({body:JSON.parse(opts.body),id:opts.headers["Idempotency-Key"]});return Response.json({id:"simulated"});
  });
  const input={id:crypto.randomUUID(),email:"alex@example.com",topic:"Account access",message:"Question with <b>markup</b>."};
  const first=await (await request("/api/support","POST",input)).json();
  assert.ok(first.sent && first.reference);
  assert.deepEqual(mails[0].body.to,["staff@example.com"]);assert.equal(mails[0].body.reply_to,input.email);
  assert.match(mails[0].body.html,/&lt;b&gt;markup/);
  assert.deepEqual(mails[1].body.to,[input.email]);assert.match(mails[1].body.text,new RegExp(first.reference));
  assert.ok(!mails[1].body.text.includes("markup"));
  await request("/api/support","POST",input);
  assert.equal(mails[2].id,mails[0].id);
  assert.equal(mails.length,3);
  await request("/api/support","POST",{...input,email:"guest@example.com"},false);
  assert.deepEqual(mails.map(m=>m.body.to[0]),["staff@example.com",input.email,"staff@example.com","staff@example.com"]);
});

test("summary uses the account recipient, excludes document content and deduplicates requests",async t=>{
  const {request,db,env,key}=setup();
  Object.assign(env,{RESEND_API_KEY:"fixture",PRIVACY_FROM_EMAIL:"privacy@example.com"});
  db.prepare("INSERT INTO studio_documents VALUES(?,?,?,?)").run(key,"resume",'{"secret":"private resume text"}',1);
  let accepted=0;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"https://api.resend.com/emails");
    const mail=JSON.parse(options.body);assert.deepEqual(mail.to,["alex@example.com"]);
    assert.match(mail.subject,/DSGVO/);assert.match(mail.text,/Dokumente: 1/);assert.ok(!mail.text.includes("private resume text"));
    accepted++;return Response.json({id:"simulated"});
  });
  for(let n=0;n<2;n++){
    const response=await request("/api/profile/privacy-summary","POST",{email:"elsewhere@example.com"});
    assert.equal((await response.json()).state,"accepted");
  }
  assert.equal(accepted,1);
  assert.equal(db.prepare("SELECT recipient FROM privacy_mail").get().recipient,null);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_activity WHERE event='privacy summary requested'").get().n,1);
});
test("failed privacy email retries with the same id and expired personal data is purged",async t=>{
  const {request,db,env,key}=setup();
  Object.assign(env,{RESEND_API_KEY:"fixture",PRIVACY_FROM_EMAIL:"privacy@example.com"});
  const ids=[];t.mock.method(globalThis,"fetch",async(url,opts)=>{
    ids.push(opts.headers["Idempotency-Key"]);return new Response(null,{status:ids.length===1?503:200});
  });
  assert.equal((await (await request("/api/profile/privacy-summary","POST",{})).json()).state,"queued");
  db.exec("UPDATE privacy_mail SET next_attempt=0");
  await worker.scheduled({},env);
  assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);assert.equal(db.prepare("SELECT state FROM privacy_mail").get().state,"accepted");
  db.prepare("INSERT INTO privacy_activity(account_key,event,occurred) VALUES(?,'old',0)").run(key);
  db.exec("UPDATE privacy_mail SET created=0");
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_mail").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_activity WHERE event='old'").get().n,0);
});
