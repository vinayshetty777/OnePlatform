import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { signupVerificationMinutes } from "./service-mail.mjs";

const derive = promisify(scrypt);
const digestText = text => createHash("sha256").update(text).digest("hex");

export function localAccounts() {
  const dir = join(process.env.LOCALAPPDATA || homedir(),"DataRoleDesk","preview");
  mkdirSync(dir,{recursive:true});
  const db = new DatabaseSync(join(dir,"accounts.sqlite"));
  const inventory=new DatabaseSync(join(dir,"job-inventory.sqlite"));
  inventory.exec(readFileSync(new URL("./inventory-migrations/0001_cache.sql",import.meta.url),"utf8"));
  db.exec("PRAGMA busy_timeout = 1500; PRAGMA journal_mode = WAL;");
  for (const [file,table] of [["0000_accounts","accounts"],["0002_email_sessions","email_sessions"],["0003_studio_documents","studio_documents"],["0004_account_contacts","account_contacts"],["0005_resume_projects","resume_projects"],["0006_application_sends","application_sends"],["0007_auto_apply_settings","auto_apply_settings"],["0008_resume_versions","resume_versions"],["0009_copilot_tokens","copilot_tokens"],["0010_job_profiles","job_profiles"],["0011_prepaid_orders","prepaid_orders"],["0013_application_documents","application_documents"],["0014_payment_confirmations","payment_confirmations"],["0015_privacy_consents","privacy_consents"],["0016_privacy_activity","privacy_activity"],["0017_posting_history","posting_history"],["0026_resume_previews","resume_previews"]]) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) {
      db.exec(readFileSync(new URL("./drizzle/"+file+".sql",import.meta.url),"utf8"));
    }
  }
  if (!db.prepare("SELECT 1 FROM pragma_table_info('ats_free_checks') WHERE name='platforms'").get())
    db.exec(readFileSync(new URL("./drizzle/0012_ats_platform_scores.sql",import.meta.url),"utf8"));
  if (!db.prepare("SELECT 1 FROM pragma_table_info('prepaid_orders') WHERE name='payment_mode'").get())
    db.exec("BEGIN;"+readFileSync(new URL("./drizzle/0020_live_prepaid.sql",import.meta.url),"utf8")+";COMMIT;");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('prepaid_orders') WHERE name='payment_provider'").get())
    db.exec("BEGIN;"+readFileSync(new URL("./drizzle/0021_prepaid_provider.sql",import.meta.url),"utf8")+";COMMIT;");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('accounts') WHERE name='country' AND dflt_value IS NOT NULL").get())
    db.exec("BEGIN;"+readFileSync(new URL("./drizzle/0022_global_account_country.sql",import.meta.url),"utf8")+";COMMIT;");
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='service_usage'").get())
    db.exec("BEGIN;"+readFileSync(new URL("./drizzle/0023_service_operations.sql",import.meta.url),"utf8")+";COMMIT;");
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='account_lifecycle'").get())
    db.exec("BEGIN;"+readFileSync(new URL("./drizzle/0024_account_lifecycle.sql",import.meta.url),"utf8")+";COMMIT;");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('prepaid_orders') WHERE name='invoice_url'").get())
    db.exec(readFileSync(new URL("./drizzle/0025_customer_invoice.sql",import.meta.url),"utf8"));
  if (!db.prepare("SELECT 1 FROM pragma_table_info('prepaid_orders') WHERE name='charged_amount'").get())
    db.exec(readFileSync(new URL("./drizzle/0027_prepaid_charged_amount.sql",import.meta.url),"utf8"));
  if (!db.prepare("SELECT 1 FROM pragma_table_info('prepaid_orders') WHERE name='days'").get())
    db.exec(readFileSync(new URL("./drizzle/0036_weekly_pass.sql",import.meta.url),"utf8"));
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_model_attempts'").get())
    db.exec(readFileSync(new URL("./drizzle/0028_ai_model_attempts.sql",import.meta.url),"utf8"));
  if (!db.prepare("SELECT 1 FROM pragma_table_info('ai_model_attempts') WHERE name='task'").get())
    db.exec(readFileSync(new URL("./drizzle/0031_ai_model_attempt_tasks.sql",import.meta.url),"utf8"));
  if (!db.prepare("SELECT 1 FROM pragma_table_info('ai_model_attempts') WHERE name='recovered_timeout'").get())
    db.exec(readFileSync(new URL("./drizzle/0037_recovered_timeouts.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0029_job_sources.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0030_job_discovery.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0034_job_inventory_daily.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0035_work_queue.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0038_free_job_searches.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0039_referrals.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0040_signup_channels.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0032_cv_job_search.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("./drizzle/0033_privacy_preferences.sql",import.meta.url),"utf8"));
  db.exec("CREATE TABLE IF NOT EXISTS local_credentials(email TEXT PRIMARY KEY,id TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,digest BLOB NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL)");
  db.exec(`CREATE TABLE IF NOT EXISTS local_pending_signups(
    email TEXT PRIMARY KEY, ticket_hash TEXT UNIQUE NOT NULL, code_hash TEXT NOT NULL,
    salt TEXT NOT NULL, digest BLOB NOT NULL, name TEXT NOT NULL, country TEXT NOT NULL,
    expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, signup_id TEXT)`);
  if(!db.prepare("SELECT 1 FROM pragma_table_info('local_pending_signups') WHERE name='signup_id'").get())
    db.exec("ALTER TABLE local_pending_signups ADD COLUMN signup_id TEXT");
  if(!db.prepare("SELECT 1 FROM pragma_table_info('local_pending_signups') WHERE name='signup_channel'").get())
    db.exec("ALTER TABLE local_pending_signups ADD COLUMN signup_channel TEXT");
  db.exec("CREATE TABLE IF NOT EXISTS local_auth_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)");
  db.exec(`CREATE TABLE IF NOT EXISTS local_password_resets(
    credential_id TEXT PRIMARY KEY REFERENCES local_credentials(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL)`);
  db.exec("INSERT INTO account_contacts(user_id,email) SELECT a.user_id,c.email FROM accounts a JOIN local_credentials c ON a.user_id='email:'||c.id WHERE true ON CONFLICT(user_id) DO UPDATE SET email=excluded.email WHERE account_contacts.email<>excluded.email");
  db.exec("CREATE TABLE IF NOT EXISTS local_pro_grant (slot INTEGER PRIMARY KEY CHECK(slot=1), user_id TEXT UNIQUE NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE)");
  const granted = db.prepare("SELECT 1 FROM local_pro_grant WHERE user_id=?");
  const reserve = db.prepare(`INSERT INTO local_auth_attempts VALUES (?,1,unixepoch()+900)
    ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts < ? RETURNING attempts`);
  function allowed(action,email) {
    db.prepare("DELETE FROM local_auth_attempts WHERE expires <= unixepoch()").run();
    return reserve.get("all-"+action+"s",action==="signup"?40:200) && reserve.get(action+":"+email,8);
  }
  const clearExpiredSignups = () => {
    db.prepare("DELETE FROM local_pending_signups WHERE expires<=unixepoch()").run();
    db.prepare("DELETE FROM local_password_resets WHERE expires<=unixepoch()").run();
  };
  clearExpiredSignups();
  return {
    JOB_DB:{prepare(sql){
      const statement=inventory.prepare(sql);
      return {bind:(...args)=>({first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>statement.run(...args)})};
    }},
    DB:{
      prepare(sql) {
        const statement = db.prepare(sql);
        return {bind:(...args)=>({first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>statement.run(...args)})};
      },
      batch(writes) {
        db.exec("BEGIN");
        try { const results=writes.map(write=>write.run()); db.exec("COMMIT"); return results; }
        catch (error) { db.exec("ROLLBACK"); throw error; }
      },
    },
    localAuth:{
      hasProAccess:userId=>Boolean(granted.get(userId)),
      clearExpiredSignups,
      async beginRegistration(email,password,name,country,sendCode,channel="unknown") {
        email=email.trim().toLowerCase();
        if(!allowed("signup",email))return {status:429};
        clearExpiredSignups();
        const ticket=randomBytes(32).toString("hex");
        if(db.prepare("SELECT 1 FROM local_credentials WHERE email=?").get(email))return {status:409};
        const ticketHash=digestText(ticket);
        const code=String(randomInt(100000000)).padStart(8,"0");
        const salt=randomBytes(16).toString("hex");
        const digest=await derive(password,salt,64);
        // As with hosted signup, allocate the identity before confirmation and
        // keep it stable across new tickets. Credentials still require a valid code.
        const inserted=db.prepare(`INSERT INTO local_pending_signups
          (email,ticket_hash,code_hash,salt,digest,name,country,expires,signup_id,signup_channel)
          SELECT ?,?,?,?,?,?,?,unixepoch()+?,?,? WHERE NOT EXISTS(SELECT 1 FROM local_credentials WHERE email=?)
          ON CONFLICT(email) DO UPDATE SET ticket_hash=excluded.ticket_hash,code_hash=excluded.code_hash,
            salt=excluded.salt,digest=excluded.digest,name=excluded.name,country=excluded.country,
            expires=excluded.expires,attempts=0,signup_id=COALESCE(local_pending_signups.signup_id,excluded.signup_id),signup_channel=excluded.signup_channel
          RETURNING signup_id`)
          .get(email,ticketHash,digestText(ticket+code),salt,digest,name,country,signupVerificationMinutes*60,randomUUID(),channel,email);
        if(!inserted)return {status:409};
        const delivery=await sendCode(code,ticketHash);
        if(delivery!=="accepted"){
          db.prepare("DELETE FROM local_pending_signups WHERE ticket_hash=?").run(ticketHash);
          return {status:503};
        }
        return {status:200,ticket,id:inserted.signup_id};
      },
      async resendRegistration(ticket,sendCode) {
        const ticketHash=digestText(ticket);
        const row=db.prepare("SELECT email,country,code_hash FROM local_pending_signups WHERE ticket_hash=? AND expires>unixepoch()").get(ticketHash);
        if(!row)return 410;
        const bucket="resend:"+ticketHash;
        const claim=db.prepare("INSERT INTO confirmation_resends(bucket,sent) VALUES(?,unixepoch()) ON CONFLICT(bucket) DO UPDATE SET sent=excluded.sent WHERE confirmation_resends.sent<=unixepoch()-120 RETURNING sent").get(bucket);
        if(!claim)return 429;
        let code,hash;
        do {
          code=String(randomInt(100000000)).padStart(8,"0");
          hash=digestText(ticket+code);
        }while(hash===row.code_hash);
        if(await sendCode(row.email,row.country,code,randomUUID())!=="accepted"){
          db.prepare("DELETE FROM confirmation_resends WHERE bucket=? AND sent=?").run(bucket,claim.sent);
          return 503;
        }
        const updated=db.prepare("UPDATE local_pending_signups SET code_hash=?,expires=unixepoch()+? WHERE ticket_hash=? AND code_hash=?")
          .run(hash,signupVerificationMinutes*60,ticketHash,row.code_hash);
        return updated.changes?200:410;
      },
      confirmRegistration(ticket,code) {
        const ticketHash=digestText(ticket);
        db.exec("BEGIN IMMEDIATE");
        try {
          clearExpiredSignups();
          const row=db.prepare("SELECT * FROM local_pending_signups WHERE ticket_hash=?").get(ticketHash);
          let result={status:410};
          if(row && timingSafeEqual(Buffer.from(row.code_hash,"hex"),Buffer.from(digestText(ticket+code),"hex"))){
            const id=row.signup_id || randomUUID();
            const saved=db.prepare("INSERT INTO local_credentials(email,id,salt,digest,name,country) VALUES(?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING")
              .run(row.email,id,row.salt,row.digest,row.name,row.country);
            db.prepare("DELETE FROM local_pending_signups WHERE ticket_hash=?").run(ticketHash);
            if(saved.changes)result={status:200,user:{id,email:row.email,email_confirmed_at:true,user_metadata:{display_name:row.name,country:row.country,signup_channel:row.signup_channel}}};
          }else if(row){
            db.prepare("UPDATE local_pending_signups SET attempts=attempts+1 WHERE ticket_hash=?").run(ticketHash);
            if(row.attempts+1>=5)db.prepare("DELETE FROM local_pending_signups WHERE ticket_hash=?").run(ticketHash);
            else result={status:400};
          }
          db.exec("COMMIT");
          return result;
        }catch(error){db.exec("ROLLBACK");throw error;}
      },
      async beginPasswordReset(email,sendLink) {
        if(!allowed("reset",email))return 429;
        const owner=db.prepare("SELECT id,country FROM local_credentials WHERE email=?").get(email);
        if(!owner)return 200;
        const token=randomBytes(32).toString("hex"), hash=digestText(token);
        db.prepare("INSERT OR REPLACE INTO local_password_resets VALUES(?,?,unixepoch()+?)").run(owner.id,hash,signupVerificationMinutes*60);
        if(await sendLink(token,owner.country,hash)==="accepted")return 200;
        db.prepare("DELETE FROM local_password_resets WHERE token_hash=?").run(hash);
        return 503;
      },
      async finishPasswordReset(token,password) {
        const hash=digestText(token);
        if(!db.prepare("SELECT 1 FROM local_password_resets WHERE token_hash=? AND expires>unixepoch()").get(hash))return false;
        const salt=randomBytes(16).toString("hex"), digest=await derive(password,salt,64);
        db.exec("BEGIN IMMEDIATE");
        try {
          const row=db.prepare("DELETE FROM local_password_resets WHERE token_hash=? AND expires>unixepoch() RETURNING credential_id").get(hash);
          if(row){
            db.prepare("UPDATE local_credentials SET salt=?,digest=? WHERE id=?").run(salt,digest,row.credential_id);
            db.prepare("DELETE FROM email_sessions WHERE user_id=?").run("email:"+row.credential_id);
          }
          db.exec("COMMIT");
          return Boolean(row);
        }catch(error){db.exec("ROLLBACK");throw error;}
      },
      async request(path,body) {
        if(path!=="token?grant_type=password")return {ok:false,status:400};
        const email = body.email.trim().toLowerCase();
        if (!allowed("login",email)) {
          return {ok:false,status:429};
        }
        const row = db.prepare("SELECT * FROM local_credentials WHERE email=?").get(email);
        const digest = await derive(body.password,row?.salt || "missing-local-account",64);
        if (!row || !timingSafeEqual(row.digest,digest)) return {ok:false,status:401};
        db.prepare("DELETE FROM local_auth_attempts WHERE bucket=?").run("login:"+email);
        return {ok:true,status:200,data:{access_token:true,user:{id:row.id,email:row.email,email_confirmed_at:true,
          user_metadata:{display_name:row.name,country:row.country}}}};
      },
    },
  };
}
