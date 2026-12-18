// Public invitation codes are random. They never identify the account or
// disclose who used them. Only the server can attach a verified referral.
export const required=7;
const pendingLifetime=7*86400000;
const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateCode(){
  return Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>alphabet[b&31]).join("");
}

// Treat tagged addresses and the common Gmail aliases as one mailbox.
// Never change the actual signup email, contact address or login identity.
function mailbox(email){
  let [local,domain]=String(email||"").trim().toLowerCase().split("@");
  if(!domain || !local)return "";
  local=local.split("+")[0];
  if(domain==="googlemail.com")domain="gmail.com";
  if(domain==="gmail.com")local=local.replaceAll(".","");
  return local?local+"@"+domain:"";
}
async function mailboxKey(email){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("referral-mailbox-v1:"+mailbox(email)));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}

export async function progress(env,key){
  const row=await env.DB.prepare(
    "SELECT code,earned_at,(SELECT COUNT(*) FROM referral_signups WHERE referrer_key=r.account_key AND verified_at IS NOT NULL) AS verified "+
    "FROM referral_codes r WHERE account_key=?").bind(key).first();
  if(!row)return null;
  const rewarded=row.earned_at!=null;
  return {code:row.code,required,verified:rewarded?required:row.verified,rewarded,earnedAt:row.earned_at};
}

export async function getOrCreate(env,key,userId){
  // Lazy issuance also covers members who joined before the program.
  let info=await progress(env,key);
  for(let attempt=0;!info && attempt<3;attempt++){
    await env.DB.prepare("INSERT OR IGNORE INTO referral_codes(account_key,user_id,code) "+
      "SELECT ?,user_id,? FROM accounts WHERE user_id=? AND NOT EXISTS "+
      "(SELECT 1 FROM account_lifecycle WHERE user_id=? AND erasing IS NOT NULL)")
      .bind(key,generateCode(),userId,userId).run();
    info=await progress(env,key);
  }
  if(!info)throw Error("Unable to issue invitation code");
  return info;
}

export async function validCode(env,code){
  if(!/^[A-Z0-9]{10}$/.test(code))return false;
  // Public validation must never reveal whether a guessed email owns the code.
  return Boolean(await env.DB.prepare(
    "SELECT 1 FROM referral_codes r "+
    "WHERE r.code=? AND NOT EXISTS (SELECT 1 FROM account_lifecycle l WHERE l.user_id=r.user_id AND l.erasing IS NOT NULL)")
    .bind(code).first());
}

export async function recordSignup(env,{key,email,code,userId}){
  // Ignore self-referrals privately, including plus tags and Gmail aliases.
  const owner=await env.DB.prepare(
    "SELECT c.email FROM referral_codes r LEFT JOIN account_contacts c ON c.user_id=r.user_id WHERE r.code=?")
    .bind(code).first();
  if(!owner || !mailbox(email) || mailbox(owner.email)===mailbox(email))return;
  // The provider, not a request field or editable metadata, supplies the ID.
  // Never replace the first invitation on resend or repeat signup.
  await env.DB.prepare(
    "INSERT OR IGNORE INTO referral_signups(account_key,referrer_key,mailbox_key,created_at) "+
    "SELECT ?,account_key,?,? FROM referral_codes WHERE code=? AND account_key<>? AND earned_at IS NULL "+
    "AND NOT EXISTS (SELECT 1 FROM accounts WHERE user_id=?)")
    .bind(key,await mailboxKey(email),Date.now(),code,key,userId).run();
}

// Run BEFORE creating the verified account in the same D1 batch. The update,
// count and grant serialize together even when friends confirm concurrently.
// A replay, a password reset or a later login cannot award a second month.
export async function verificationWrites(env,{key,email,userId}){
  if(!mailbox(email))return [];
  const pending=await env.DB.prepare("SELECT referrer_key FROM referral_signups WHERE account_key=? AND verified_at IS NULL").bind(key).first();
  if(!pending)return [];
  const now=Date.now(),owner=pending.referrer_key;
  return [
    env.DB.prepare("UPDATE OR IGNORE referral_signups SET verified_at=? "+
      "WHERE account_key=? AND referrer_key=? AND verified_at IS NULL AND created_at>? AND mailbox_key=? "+
      "AND NOT EXISTS (SELECT 1 FROM accounts WHERE user_id=?) "+
      "AND EXISTS (SELECT 1 FROM referral_codes r WHERE r.account_key=? AND r.earned_at IS NULL "+
      "AND NOT EXISTS (SELECT 1 FROM account_lifecycle l WHERE l.user_id=r.user_id AND l.erasing IS NOT NULL))")
      .bind(now,key,owner,now-pendingLifetime,await mailboxKey(email),userId,owner),
    env.DB.prepare("UPDATE referral_codes SET earned_at=? WHERE account_key=? AND earned_at IS NULL "+
      "AND (SELECT COUNT(*) FROM referral_signups WHERE referrer_key=? AND verified_at IS NOT NULL)>=?")
      .bind(now,owner,owner,required),
    env.DB.prepare("DELETE FROM referral_signups WHERE account_key=? AND verified_at IS NULL").bind(key)
  ];
}

export function prunePending(env){
  return env.DB.prepare("DELETE FROM referral_signups WHERE verified_at IS NULL AND created_at<=?")
    .bind(Date.now()-pendingLifetime).run();
}
