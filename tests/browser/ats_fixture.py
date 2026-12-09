"""Run the built Worker with disposable local data. Live OpenAI drafting is opt-in."""
from contextlib import contextmanager, closing
from hashlib import sha256
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import tempfile
import time
from common import PROJECT


@contextmanager
def worker(*, live_openai=False, mail_sink=False, capture_mail=False, hosted_confirmation=False, india_upi=False):
    server = """
        import {createServer} from 'node:http';
        import {localAccounts} from './local-accounts.mjs';
        import worker from './dist/server/index.js';
        const env = localAccounts();
        if (process.argv.includes("india-upi")) Object.assign(env,{STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_INDIA_UPI_CONFIGURATION:"pmc_IndiaFixture"});
        if (process.argv.includes("hosted-confirmation")) {
          let confirmed=false;
          env.localAuth={request:async(path,body)=>{
            if(path==="verify" && body.type==="signup" && body.token_hash==="browser-confirmation-fixture" && !confirmed){
              confirmed=true;return {ok:true,status:200,data:{}};
            }
            if(path==="resend")return {ok:true,status:200,data:{}};
            return {ok:false,status:403,data:{}};
          }};
        }
        if (process.argv.includes("capture-mail")) {
          const {writeFileSync}=await import("node:fs");
          const {join}=await import("node:path");
          Object.assign(env,{RESEND_API_KEY:"fixture",SUPPORT_INBOX:"support@example.invalid"});
          globalThis.fetch=async (target,options)=>{
            if(target!=="https://api.resend.com/emails")throw Error("Unexpected request");
            const message=JSON.parse(options.body);
            if(!message.to.every(address=>address.endsWith("@example.invalid")))throw Error("Unexpected recipient");
            if(options.headers["Idempotency-Key"].startsWith("signup-code-"))
              writeFileSync(join(process.env.LOCALAPPDATA,"signup-email.txt"),message.text);
            if(options.headers["Idempotency-Key"].startsWith("password-reset-"))
              writeFileSync(join(process.env.LOCALAPPDATA,"reset-email.txt"),message.text);
            return Response.json({id:"simulated"});
          };
        }
        if (process.argv.includes("mail-sink")) Object.assign(env,{LOCAL_CV_PREVIEW:true,PREVIEW_MAIL_SINK:true});
        if (process.argv.includes("live-openai")) {
          try { process.loadEnvFile(".env.local"); } catch (error) { if (error.code !== "ENOENT") throw error; }
          env.DRAFT_PROVIDER = "openai";
          env.MODEL_API_MODEL = process.env.MODEL_API_MODEL || "gpt-6.1-terra";
          env.MODEL_API_KEY = process.env.MODEL_API_KEY || process.env.OPENAI_API_KEY;
          if (!env.MODEL_API_KEY) throw Error("The local OpenAI drafting credential is unavailable.");
        }
        const server = createServer(async (req, res) => {
          try {
            const url = new URL(req.url, 'http://' + req.headers.host);
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const response = await worker.fetch(new Request(url, {method:req.method,
              headers:req.headers, body:chunks.length ? Buffer.concat(chunks) : undefined}), env);
            res.writeHead(response.status, Object.fromEntries(response.headers));
            res.end(Buffer.from(await response.arrayBuffer()));
          } catch (e) { console.error(e); res.writeHead(500).end(); }
        });
        server.listen(0, '127.0.0.1', () => console.log(server.address().port));
    """
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.Popen(["node", "--input-type=module", "-e", server, *(["hosted-confirmation"] if hosted_confirmation else []), *(["live-openai"] if live_openai else []), *(["mail-sink"] if mail_sink else []), *(["capture-mail"] if capture_mail else []), *(["india-upi"] if india_upi else [])], cwd=PROJECT,
                                env={**os.environ, "LOCALAPPDATA": tmp}, stdout=subprocess.PIPE, text=True)
        try:
            url = "http://127.0.0.1:" + str(int(proc.stdout.readline()))
            db = Path(tmp, "DataRoleDesk", "preview", "accounts.sqlite")
            yield url, db
        finally:
            proc.terminate()
            proc.wait(timeout=10)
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
