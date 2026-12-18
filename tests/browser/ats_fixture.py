"""Run the built Worker with disposable local data. Live OpenAI drafting is opt-in."""
from contextlib import contextmanager, closing
from hashlib import sha256
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import tempfile
from threading import Thread
import time
from common import PROJECT


@contextmanager
def worker(*, free_job_sources=False, live_openai=False, mail_sink=False, capture_mail=False, hosted_confirmation=False, india_upi=False, india_paused=False, razorpay=False, christmas=False):
    server = """
        import {createServer} from 'node:http';
        import {localAccounts} from './local-accounts.mjs';
        import worker from './dist/server/index.js';
        const env = localAccounts();
        if(process.argv.includes("christmas")){
          env.EUR_CHRISTMAS_2026="1";
          Date.now=()=>Date.parse("2026-12-16T00:01:00+01:00");
        }
        if(process.argv.includes("india-paused")) env.INDIA_PAYMENTS_PAUSED="1";
        if(process.env.TEST_MOCK_INTERVIEW_CHAT==="1" && !process.argv.includes("live-openai")){
          env.OPENAI_API_KEY="fixture";
          env.modelTransport=async (url,options)=>{
            const body=JSON.parse(options.body),name=body.response_format.json_schema.name;
            if(body.model!=="gpt-6-luna" || body.store!==false)throw Error("Unexpected chat route");
            const result={
              interview_scope:{intent:"practice"},
              interview_answer:{allowed:true,answer:"Example <b>safe</b>",evidence:[]},
              interview_check:{onTopic:true,safe:true,grounded:true}
            }[name];
            return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
          };
        }
        if(process.env.TEST_LOCAL_DRAFT_QUEUE==="1"){
          const {localDraftQueue}=await import("./local-draft-queue.mjs");
          Object.assign(env,{DRAFT_QUEUE:localDraftQueue(batch=>worker.queue(batch,env)),DRAFT_PROVIDER:"api",
            MODEL_API_BASE_URL:"https://stub.invalid",MODEL_API_MODEL:"test",MODEL_API_KEY:"fixture",
            AI_SPEND_DAY_USD:"1",AI_PRICE_TEST_IN:"1",AI_PRICE_TEST_OUT:"1",
            modelTransport:async()=>{
              await new Promise(resolve=>setTimeout(resolve,700));
              return Response.json({usage:{prompt_tokens:120,completion_tokens:10},
                choices:[{message:{content:JSON.stringify({summary:"Reporting analyst with SQL experience."})}}]});
            }});
        }
        if(process.argv.includes("free-job-sources")) Object.assign(env,{JOB_SOURCES_LOCAL_EXPANSION:"1",ATS_BOARDS_PER_SEARCH:"50",GOOGLE_JOBS_PROVIDER:"off",THEIRSTACK_ENABLED:"0"});
        if (process.argv.includes("india-upi")) {
          Object.assign(env,{STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_INDIA_UPI_CONFIGURATION:"pmc_IndiaFixture"});
          const upstream=globalThis.fetch;
          globalThis.fetch=async (url,options)=>{
            if(url==="https://api.stripe.com/v1/payment_method_configurations/pmc_IndiaFixture")
              return Response.json({id:"pmc_IndiaFixture",livemode:false,active:true,card:{available:true},upi:{available:true}});
            if(url==="https://api.stripe.com/v1/checkout/sessions" && options.method==="POST"){
              const get=key=>options.body.get(key);
              const excluded=get("excluded_payment_method_types[0]");
              const method=excluded==="card"?"upi":excluded==="upi"?"card":get("allowed_payment_method_types[0]") || "default";
              const back=new URL(get("cancel_url"));
              if(process.argv.includes("capture-mail")){
                const {writeFileSync}=await import("node:fs");
                const {join}=await import("node:path");
                writeFileSync(join(process.env.LOCALAPPDATA,"checkout-return.txt"),get("success_url"));
              }
              back.searchParams.set("fixture",method);
              return Response.json({id:"cs_"+get("client_reference_id"),url:back.href,livemode:false,payment_method_types:[method]});
            }
            if(String(url).startsWith("https://api.stripe.com/v1/checkout/sessions/cs_") && options.method!=="POST")
              return Response.json({id:String(url).split("/").pop(),mode:"payment",payment_status:"unpaid",status:"open",livemode:false});
            if(String(url).startsWith("https://api.stripe.com/"))throw Error("Unexpected payment request");
            return upstream(url,options);
          };
        }
        if (process.argv.includes("razorpay")) {
          Object.assign(env,{INDIA_PAYMENT_PROVIDER:"razorpay",RAZORPAY_KEY_ID:"rzp_test_fixture",
            RAZORPAY_KEY_SECRET:"fixture",RAZORPAY_WEBHOOK_SECRET:"fixture"});
          const stripe=globalThis.fetch;
          let link, capture;
          globalThis.fetch=async (url,options)=>{
            if(url.startsWith("https://api.stripe.com/"))return stripe(url,options);
            if(!url.startsWith("https://api.razorpay.com/v1/"))throw Error("Unexpected payment request");
            if(url.includes("?reference_id="))return Response.json({payment_links:[]});
            if(url.endsWith("/payment_links")){
              const body=JSON.parse(options.body);
              const suffix=body.reference_id.replaceAll("-","");
              link={...body,id:"plink_"+suffix,status:"created",short_url:"https://rzp.io/i/"+body.reference_id};
              capture="pay_"+suffix;
              return Response.json(link);
            }
            if(url.endsWith("/payment_links/"+link.id))return Response.json({...link,status:"paid",
              amount_paid:link.amount,payments:[{payment_id:capture,status:"captured"}]});
            if(url.endsWith("/payments/"+capture))return Response.json({id:capture,currency:"INR",
              amount:link.amount,status:"captured",captured:true,amount_refunded:0});
            throw Error("Unexpected payment request");
          };
        }
        if (process.argv.includes("hosted-confirmation")) {
          const {writeFileSync}=await import("node:fs");
          const {join}=await import("node:path");
          let confirmed=false,origin,token,resendFailed=false;
          const identity={id:"dcc31b6b-2395-442c-816a-4f132e9bcf35",email:"qa@example.invalid",
            user_metadata:{country:"germany",display_name:"Mail QA"}};
          const delivered=proof=>{
            token=proof;
            writeFileSync(join(process.env.LOCALAPPDATA,"hosted-confirmation.txt"),origin+"/confirm-email#"+proof);
          };
          env.localAuth={request:async(path,body)=>{
            if(path.startsWith("signup?") && body.email===identity.email){
              origin=new URL(new URLSearchParams(path.split("?")[1]).get("redirect_to")).origin;
              delivered("original-browser-confirmation");
              return {ok:true,status:200,data:{user:{...identity,identities:[{id:identity.id}]}}};
            }
            if(path==="verify" && body.type==="signup" && token && body.token_hash===token && !confirmed){
              confirmed=true;return {ok:true,status:200,data:{user:{...identity,email_confirmed_at:"2026-01-01"}}};
            }
            if(path==="resend?"+new URLSearchParams({redirect_to:origin+"/login"}) && body.code_challenge_method==="s256" && body.code_challenge?.length===43 && body.type==="signup" && body.email===identity.email){
              if(!resendFailed){resendFailed=true;return {ok:false,status:503};}
              if(!confirmed)delivered("resent-browser-confirmation");
              return {ok:true,status:200,data:{}};
            }
            if(path==="token?grant_type=password" && confirmed && body.email===identity.email)
              return {ok:true,status:200,data:{user:{...identity,email_confirmed_at:"2026-01-01"}}};
            return {ok:false,status:403,data:{}};
          }};
        }
        if (process.argv.includes("capture-mail")) {
          const {existsSync,unlinkSync,writeFileSync}=await import("node:fs");
          const {join}=await import("node:path");
          Object.assign(env,{RESEND_API_KEY:"fixture",SUPPORT_INBOX:"support@example.invalid"});
          const checkoutStub=globalThis.fetch;
          globalThis.fetch=async (target,options)=>{
            if(process.argv.includes("india-upi") && String(target).startsWith("https://api.stripe.com/"))return checkoutStub(target,options);
            if(target!=="https://api.resend.com/emails")throw Error("Unexpected request");
            const message=JSON.parse(options.body);
            if(!message.to.every(address=>address.endsWith("@example.invalid")))throw Error("Unexpected recipient");
            if(options.headers["Idempotency-Key"].startsWith("signup-code-")){
              const fail=join(process.env.LOCALAPPDATA,"signup-reject-once");
              if(existsSync(fail)){unlinkSync(fail);return Response.json({}, {status:503});}
              writeFileSync(join(process.env.LOCALAPPDATA,"signup-email.txt"),message.text);
            }
            if(options.headers["Idempotency-Key"].startsWith("password-reset-"))
              writeFileSync(join(process.env.LOCALAPPDATA,"reset-email.txt"),message.text);
            return Response.json({id:"simulated"});
          };
        }
        if (process.argv.includes("mail-sink")) Object.assign(env,{LOCAL_CV_PREVIEW:true,PREVIEW_MAIL_SINK:true});
        if (process.argv.includes("live-openai")) {
          try { process.loadEnvFile(".env.local"); } catch (error) { if (error.code !== "ENOENT") throw error; }
          env.DRAFT_PROVIDER = "openai";
          env.AI_EDIT_EVIDENCE = "1";
          env.AI_REVIEW_MODEL = process.env.AI_REVIEW_MODEL || "gpt-5.4-nano";
          env.MODEL_API_MODEL = process.env.MODEL_API_MODEL || "gpt-6.1-terra";
          Object.assign(env,Object.fromEntries(Object.entries(process.env).filter(([name])=>/^AI_(?:MODEL_|FALLBACK_|CONCURRENCY_|DAILY_LIMIT_|TIER_|PRICE_)/.test(name))));
          if(process.env.AI_TEST_MODEL_METRICS==="1" || process.env.AI_TEST_MATCH_PRODUCTION==="1"){
            const {readFileSync}=await import("node:fs");
            const production=JSON.parse(readFileSync("wrangler.production.jsonc","utf8").replace(/^\\s*\\/\\/[^\\r\\n]*/gm,"")).vars;
            const matchProduction=process.env.AI_TEST_MATCH_PRODUCTION==="1";
            for(const [name,value] of Object.entries(production)){
              if(name.startsWith("AI_PRICE_") || (matchProduction && (name.startsWith("AI_") || name==="MODEL_API_MODEL")))
                env[name]=value;
            }
          }
          if(process.env.TEST_LIVE_SECTION_MODEL)env.AI_MODEL_SECTION_EDITS=process.env.TEST_LIVE_SECTION_MODEL;
          if(process.env.TEST_LIVE_SECTION_TIER)env.AI_TIER_SECTION_EDITS=process.env.TEST_LIVE_SECTION_TIER;
          if(process.env.AI_TEST_MODEL_METRICS==="1"){
            env.OPS_MONITORING="1";
            const print=console.log;
            console.log=(message,...rest)=>{if(typeof message!=="string" || !message.startsWith("{"))print(message,...rest);};
          }
          if(process.env.AI_TEST_ALL_PREMIUM==="1"){
            env.AI_TIER_FAST_ENABLED="0";
            env.AI_TIER_STANDARD_ENABLED="0";
          }
          let remaining=Number(process.env.AI_TEST_TOKEN_BUDGET);
          if(Number.isSafeInteger(remaining) && remaining>0){
            const upstream=globalThis.fetch;
            globalThis.fetch=async (url,options)=>{
              if(!String(url).startsWith("https://api.openai.com/"))return upstream(url,options);
              const body=JSON.parse(options.body);
              if(process.env.TEST_LIVE_PREMIUM_429==="1" && body.model===(env.AI_MODEL_PREMIUM || env.MODEL_API_MODEL))
                return new Response(null,{status:429,headers:{"Retry-After":"0"}});
              const allowance=Buffer.byteLength(options.body,"utf8") + 256 + Number(body.max_completion_tokens || body.max_tokens || 0);
              if(allowance>remaining){console.error("The live AI test token budget was exhausted.");throw Error("Live AI test token budget exhausted");}
              remaining-=allowance;
              const response=await upstream(url,options);
              if(response.ok){
                const usage=(await response.clone().json()).usage?.total_tokens;
                if(Number.isSafeInteger(usage))remaining+=allowance-usage;
              }
              return response;
            };
          }
          env.MODEL_API_KEY = process.env.MODEL_API_KEY || process.env.OPENAI_API_KEY;
          if (!env.MODEL_API_KEY && process.env.TEST_LIVE_SHARED_OPENAI==="1") {
            const {configurePreviewOpenAI}=await import("./preview-openai.mjs");
            configurePreviewOpenAI(env,["--cv","--shared-openai"]);
          }
          if (!env.MODEL_API_KEY && !env.OPENAI_API_KEY) throw Error("The local OpenAI drafting credential is unavailable.");
        }
        if(process.env.TEST_ONE_FREE_SEARCH==="1"){
          Object.assign(env,{FREE_JOB_SEARCH:"1",GOOGLE_JOBS_ALWAYS:"1",GOOGLE_JOBS_PROVIDER:"searchapi",SEARCHAPI_API_KEY:"fixture",
            SEARCHAPI_MAX_PAGES:"1",ATS_BOARDS_PER_SEARCH:"2",ARBEITNOW_ENABLED:"0",REMOTIVE_ENABLED:"0",BUNDESAGENTUR_ENABLED:"0"});
          globalThis.fetch=async raw=>{
            const url=new URL(raw);
            if(url.hostname==="www.searchapi.io"){
              const role=/qa engineer/i.test(url.searchParams.get("q"))?"QA Engineer":"Data Engineer";
              return Response.json({jobs:Array.from({length:10},(_,i)=>({title:role,company_name:"Test"+i,location:"London, United Kingdom",
                description:"Build reliable data pipelines with Python, Spark and SQL. Validate data and create reports with Airflow and Kafka.",
                apply_links:[{link:"https://employer.example/"+i}]}))});
            }
            return Response.json(url.hostname==="api.lever.co"?[]:url.hostname==="api.smartrecruiters.com"?{content:[],totalFound:0}:{jobs:[]});
          };
        }
        const server = createServer(async (req, res) => {
          try {
            const url = new URL(req.url, 'http://' + req.headers.host);
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const response = await worker.fetch(new Request(url, {method:req.method,
              headers:req.headers, body:chunks.length ? Buffer.concat(chunks) : undefined}), env);
            const headers=Object.fromEntries(response.headers);
            const cookies=response.headers.getSetCookie();
            if(cookies.length)headers["set-cookie"]=cookies;
            res.writeHead(response.status,headers);
            if(headers["content-type"]?.startsWith("application/x-ndjson")){
              for await(const part of response.body)res.write(part);
              res.end();
            }else res.end(Buffer.from(await response.arrayBuffer()));
          } catch (e) { console.error(e); res.writeHead(500).end(); }
        });
        server.listen(0, '127.0.0.1', () => console.log(server.address().port));
    """
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.Popen(["node", "--input-type=module", "-e", server, *(["free-job-sources"] if free_job_sources else []), *(["hosted-confirmation"] if hosted_confirmation else []), *(["live-openai"] if live_openai else []), *(["mail-sink"] if mail_sink else []), *(["capture-mail"] if capture_mail else []), *(["christmas"] if christmas else []), *(["india-upi"] if india_upi else []), *(["india-paused"] if india_paused else []), *(["razorpay"] if razorpay else [])], cwd=PROJECT,
                                env={**os.environ, "LOCALAPPDATA": tmp}, stdout=subprocess.PIPE, text=True)
        try:
            url = "http://127.0.0.1:" + str(int(proc.stdout.readline()))
            # Keep the Worker pipe flowing during multi-run tests on Windows.
            def drain_worker_logs():
                for _ in proc.stdout:
                    pass
            drain = Thread(target=drain_worker_logs,daemon=True)
            drain.start()
            db = Path(tmp, "DataRoleDesk", "preview", "accounts.sqlite")
            yield url, db
        finally:
            proc.terminate()
            proc.wait(timeout=10)
            if "drain" in locals():
                drain.join(timeout=5)
            proc.stdout.close()


def sign_in(context, url, db, user, country="germany"):
    token = secrets.token_hex(32)
    with closing(sqlite3.connect(db)) as conn, conn:
        if sqlite3.sqlite_version_info < (3, 38, 0):
            conn.create_function("unixepoch", 0, lambda: int(time.time()))
        conn.execute("INSERT OR IGNORE INTO accounts(user_id,display_name,country) VALUES(?,?,?)", (user, user, country))
        conn.execute("INSERT INTO email_sessions VALUES(?,?,?)",
                     (sha256(token.encode()).hexdigest(), user, int(time.time()) + 600))
    context.add_cookies([{"name":"__Host-role-desk-session", "value":token, "url":url.replace("http://", "https://", 1) + "/",
                          "secure":True, "httpOnly":True, "sameSite":"Lax"}])


def subscribe(db, user):
    key = sha256(user.encode()).hexdigest()
    now = int(time.time() * 1000)
    order_id = secrets.token_hex(12)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) "
                     "VALUES(?,?,'DE',1,2299,'EUR',?,?)", (order_id, key, now, now))
    return order_id
GERMAN_ANALYST = (
    "Datenanalyst mit Erfahrung in der Erstellung von Finanzberichten mit SQL und Tableau.",
    "Wöchentliche Berichte für das Finanzteam mit Unterstützung von SQL erstellt.",
    "Dashboards für die monatlichen Besprechungen des Finanzteams mit Tableau entwickelt.",
    "Zahlungsdaten mithilfe von Excel mit den Angaben im monatlichen Hauptbuch abgeglichen.",
    "Den Ablauf zur Prüfung von Abweichungen für die Kolleginnen und Kollegen im Finanzteam dokumentiert.",
    "Die Datenqualität mit SQL vor der Weitergabe der wöchentlichen Berichte geprüft.",
    "Unvollständige Rechnungen vor dem Monatsabschluss mit den Kolleginnen und Kollegen geprüft.",
    "In Excel Anleitungen zur Kontenabstimmung für neue Mitarbeitende erstellt.",
    "Monatliche Rechnungsdateien vor der Weitergabe an das Team in SQL verglichen.",
    "Tableau-Dashboards zur Nachverfolgung offener Zahlungsabweichungen für das Finanzteam gepflegt.",
    "Zahlungskorrekturen für das Finanzteam während des Monatsabschlusses schriftlich festgehalten.",
)
