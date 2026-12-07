import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const derive = promisify(scrypt);

export function localAccounts() {
  const dir = join(process.env.LOCALAPPDATA || homedir(),"DataRoleDesk","preview");
  mkdirSync(dir,{recursive:true});
  const db = new DatabaseSync(join(dir,"accounts.sqlite"));
  for (const [file,table] of [["0000_accounts","accounts"],["0002_email_sessions","email_sessions"],["0003_studio_documents","studio_documents"],["0004_account_contacts","account_contacts"],["0005_resume_projects","resume_projects"],["0006_application_sends","application_sends"],["0007_auto_apply_settings","auto_apply_settings"],["0008_resume_versions","resume_versions"],["0009_copilot_tokens","copilot_tokens"],["0010_job_profiles","job_profiles"],["0011_prepaid_orders","prepaid_orders"]]) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) {
      db.exec(readFileSync(new URL("./drizzle/"+file+".sql",import.meta.url),"utf8"));
    }
  }
  if (!db.prepare("SELECT 1 FROM pragma_table_info('ats_free_checks') WHERE name='platforms'").get())
    db.exec(readFileSync(new URL("./drizzle/0012_ats_platform_scores.sql",import.meta.url),"utf8"));
  db.exec("CREATE TABLE IF NOT EXISTS local_credentials(email TEXT PRIMARY KEY,id TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,digest BLOB NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS local_auth_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)");
  db.exec("INSERT INTO account_contacts(user_id,email) SELECT a.user_id,c.email FROM accounts a JOIN local_credentials c ON a.user_id='email:'||c.id WHERE true ON CONFLICT(user_id) DO UPDATE SET email=excluded.email WHERE account_contacts.email<>excluded.email");
  db.exec("CREATE TABLE IF NOT EXISTS local_pro_grant (slot INTEGER PRIMARY KEY CHECK(slot=1), user_id TEXT UNIQUE NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE)");
  const granted = db.prepare("SELECT 1 FROM local_pro_grant WHERE user_id=?");
  const reserve = db.prepare(`INSERT INTO local_auth_attempts VALUES (?,1,unixepoch()+900)
    ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts < ? RETURNING attempts`);
  return {
    DB:{
      prepare(sql) {
        const statement = db.prepare(sql);
        return {bind:(...args)=>({first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>statement.run(...args)})};
      },
      batch(writes) {
        db.exec("BEGIN");
        try { for (const write of writes) write.run(); db.exec("COMMIT"); }
        catch (error) { db.exec("ROLLBACK"); throw error; }
      },
    },
    localAuth:{
      hasProAccess:userId=>Boolean(granted.get(userId)),
      async request(path,body) {
        const email = body.email.trim().toLowerCase();
        const signup = path.startsWith("signup?");
        const bucket = (signup ? "signup:" : "login:") + email;
        db.prepare("DELETE FROM local_auth_attempts WHERE expires <= unixepoch()").run();
        if (!reserve.get(signup ? "all-signups" : "all-logins",signup ? 40 : 200) || !reserve.get(bucket,8)) {
          return {ok:false,status:429};
        }
        if (signup) {
          const salt = randomBytes(16).toString("hex");
          const digest = await derive(body.password,salt,64);
          const inserted = db.prepare("INSERT INTO local_credentials VALUES(?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING")
            .run(email,randomUUID(),salt,digest,body.data.display_name,body.data.country);
          if (!inserted.changes) return {ok:false,status:409,data:{}};
        }
        const row = db.prepare("SELECT * FROM local_credentials WHERE email=?").get(email);
        const digest = await derive(body.password,row?.salt || "missing-local-account",64);
        if (!row || !timingSafeEqual(row.digest,digest)) return {ok:false,status:401};
        db.prepare("DELETE FROM local_auth_attempts WHERE bucket=?").run(bucket);
        return {ok:true,status:200,data:{access_token:true,user:{id:row.id,email:row.email,email_confirmed_at:true,
          user_metadata:{display_name:row.name,country:row.country}}}};
      },
    },
  };
}
