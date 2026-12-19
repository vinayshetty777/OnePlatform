const SESSION_COOKIE = "__Host-role-desk-session";
const FORM_COOKIE = "__Host-role-desk-form";
const SIGNUP_COOKIE = "__Host-role-desk-signup";
// Only remember the requested public tool during hosted verification. Never
// persist campaign data, a pasted job, a template or a user-provided URL.
// An optional random key for an encrypted, browser-only ATS result. It
// never contains résumé text, job text or a score. Bind it to this signup.
const SIGNUP_ATS="__Host-role-desk-ats-return";
async function withSignupAts(response,fields,email,next){
  const secret=fields.get("ats_return");
  if(next!=="/ats-checker" || !/^[a-f0-9]{64}$/.test(secret||""))return response;
  const bound=await tokenDigest(secret+":"+email);
  return attachCookie(response,sessionCookie(SIGNUP_ATS,secret+"."+bound,3600));
}
async function signupAtsKey(req,env,user){
  const cookie=readCookie(req,SIGNUP_ATS);
  if(!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(cookie))return "";
  const [secret,bound]=cookie.split(".");
  const email=(await accountEmail(env,user)).trim().toLowerCase();
  return email && await tokenDigest(secret+":"+email)===bound?secret:"";
}
const SIGNUP_TOOL = "__Host-role-desk-signup-tool";
const signupTools = new Set(["/ats-checker","/jobs","/enhance-cv","/resume-builder","/cover-letter","/jobs/prep","/profile#referrals"]);
const RESET_VERIFIER_COOKIE = "__Host-role-desk-reset-verifier";
const RESET_CODE_COOKIE = "__Host-role-desk-reset-code";
const RESET_DESTINATION = "__Host-role-desk-reset-destination";
const SESSION_SECONDS = 8 * 60 * 60;
const EMAIL_PASSWORD_MIN_LENGTH = 11;

function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,"0")).join("");
}

async function tokenDigest(value) {
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),byte => byte.toString(16).padStart(2,"0")).join("");
}

function readCookie(request, name) {
  for (const piece of (request.headers.get("Cookie") || "").split(";")) {
    const cookie = piece.trim();
    if (cookie.startsWith(name+"=")) return cookie.slice(name.length+1);
  }
  return "";
}

function sessionCookie(name, token, lifetime) {
  return `${name}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${lifetime}`;
}

function attachCookie(response, cookie) {
  response.headers.append("Set-Cookie",cookie);
  return response;
}

// Only signal a newly inserted account, never a form submission or returning login.
function markVerifiedSignup(req,env,response,insert){
  if(env.GA4_ID && (insert?.meta?.changes ?? insert?.changes)===1 &&
    readCookie(req,"__Secure-op_metrics")==="yes" && new URL(req.url).origin==="https://app.oneplatformcareers.com")
    attachCookie(response,"__Host-op_new_signup=1; Path=/; Secure; SameSite=Lax; Max-Age=120");
  return response;
}

function emailAuthProvider(env) {
  if (env.localAuth) return env.localAuth;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!env.SUPABASE_URL || !key?.startsWith("sb_publishable_")) return null;
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return {origin:url.origin,key};
  } catch {
    return null;
  }
}

// Mail scanners can follow GET links before the recipient. Only an explicit
// confirmation POST may redeem the one-time token held in the URL fragment.
async function confirmSignup(req,env,url,ctx) {
  const provider=emailAuthProvider(env);
  if(!provider)return welcome('<h2>Email confirmation is unavailable</h2><p>Please try again shortly.</p>',503);
  if(req.method==="GET"){
    const existing=readCookie(req,FORM_COOKIE);
    const csrf=/^[a-f0-9]{64}$/.test(existing)?existing:randomToken(),nonce=randomToken();
    const page=welcome(`<h2>Confirm your email</h2><p id="detail">Confirm your email address to finish registering with One Platform.</p>
      <form method="post" action="/confirm-email"><input type="hidden" name="auth_form" value="${csrf}"><input type="hidden" id="proof" name="token_hash">
      <button class="primary" id="confirm" disabled>Confirm my email</button></form><p><a href="/resend-confirmation">Request a fresh confirmation email</a> · <a href="/login">Already confirmed? Log in</a></p>
      <script nonce="${nonce}">const proof=location.hash.slice(1);history.replaceState(null,"",location.pathname);
      if(/^[A-Za-z0-9_-]{20,180}$/.test(proof)){document.getElementById("proof").value=proof;document.getElementById("confirm").disabled=false;}
      else document.getElementById("detail").textContent="Open the confirmation link in your latest One Platform email.";</script>`);
    page.headers.set("Cache-Control","no-store");
    // Native form navigation with no-referrer sends Origin: null in Chromium.
    // The proof stays in a fragment and the page makes no cross-site requests.
    page.headers.set("Referrer-Policy","same-origin");
    page.headers.set("Content-Security-Policy","default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    return attachCookie(page,sessionCookie(FORM_COOKIE,csrf,signupVerificationMinutes*60));
  }
  if(req.method!=="POST")return json({error:"Method unavailable."},405);
  if(req.headers.get("Origin")!==url.origin || !req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return json({error:"Use the confirmation form."},403);
  const raw=await req.text();
  if(raw.length>1024)return json({error:"Invalid confirmation."},400);
  const form=new URLSearchParams(raw),csrf=readCookie(req,FORM_COOKIE),proof=form.get("token_hash")||"";
  if(!/^[a-f0-9]{64}$/.test(csrf) || csrf!==form.get("auth_form"))return json({error:"Reopen the email link and try again."},403);
  if(!/^[A-Za-z0-9_-]{20,180}$/.test(proof))return welcome('<h2>Invalid confirmation link</h2><p>Open your latest One Platform email.</p>',400);
  const verified=await emailAuthRequest(provider,"verify",{type:"signup",token_hash:proof});
  if(!verified.ok && verified.status>=500)return welcome('<h2>Confirmation is temporarily unavailable</h2><p>Open your email link again in a moment.</p>',503);
  if(!verified.ok)return welcome('<h2>This confirmation link has expired or was already used</h2><p><a href="/login">Log in if you already confirmed</a> or <a href="/resend-confirmation">request a fresh confirmation email</a>.</p>',410);
  const identity=verified.data?.user;
  if(!identity?.email_confirmed_at || !/^[0-9a-f-]{36}$/i.test(identity.id) || !identity.email)
    return welcome('<h2>Email confirmation could not be verified</h2><p><a href="/login">Try logging in</a> or <a href="/resend-confirmation">request a fresh confirmation email</a>.</p>',503);
  const id="email:"+identity.id,key=await accountKey({id}),welcomeId="welcome-"+key;
  if(env.FINANCE_DB && await env.FINANCE_DB.prepare("SELECT 1 FROM erased_identities WHERE account_key=?").bind(key).first())
    return welcome('<h2>This account is unavailable</h2><p><a href="/support">Contact support</a> for help.</p>',410);
  const meta=identity.user_metadata||{},country=Object.hasOwn(countryNames,meta.country)?meta.country:"germany";
  const creation=await env.DB.batch([
    PrivacyMail.enqueue(env,{id:welcomeId,key,event:"welcome",email:identity.email,country},"NOT EXISTS(SELECT 1 FROM accounts WHERE user_id=?)",[id]),
    ...await Referrals.verificationWrites(env,{key,email:identity.email,userId:id}),
    env.DB.prepare("INSERT OR IGNORE INTO accounts(user_id,display_name,country) VALUES(?,?,?)").bind(id,String(meta.display_name||"Job seeker").slice(0,80),country),
    env.DB.prepare("INSERT OR IGNORE INTO account_contacts(user_id,email) VALUES(?,?)").bind(id,identity.email)]);
  await recordSignup(env,id,key,meta,creation?.at(-2));
  const delivery=PrivacyMail.deliver(env,welcomeId).catch(()=>console.error("Welcome email remains queued for delivery"));
  if(ctx?.waitUntil)ctx.waitUntil(delivery);
  else await delivery;
  const tool=readCookie(req,SIGNUP_TOOL);
  const destination=signupTools.has(tool)?"/login?"+new URLSearchParams({next:tool}):"/login";
  const confirmed=welcome('<h2>Email confirmed</h2><p>Your One Platform account is ready. Sign in with the password you chose.</p><a class="primary" href="'+escapeHtml(destination)+'">Log in</a>'+
    '<p class="detail">Find your own referral code in Profile → Refer friends.</p>'+
    (!signupTools.has(tool)?'<p><a href="/login?next=%2Fats-checker">Log in to check my CV</a></p>':''));
  markVerifiedSignup(req,env,confirmed,creation?.at(-2));
  return tool?attachCookie(confirmed,sessionCookie(SIGNUP_TOOL,"",0)):confirmed;
}

async function currentUser(req,env) {
  const token = readCookie(req,SESSION_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token) || !env.DB) return {id:null,email:null};
  const hash = await tokenDigest(token);
  const record = await retryD1Read(()=>env.DB.prepare(
    "SELECT s.user_id,l.erasing,a.display_name,a.country FROM email_sessions s JOIN accounts a ON a.user_id=s.user_id LEFT JOIN account_lifecycle l ON l.user_id=s.user_id WHERE s.token_hash = ? AND s.expires_at > unixepoch()"
  ).bind(hash).first());
  if(record && !record.erasing && env.FINANCE_DB && await env.FINANCE_DB.prepare("SELECT 1 FROM erased_identities WHERE account_key=?").bind(await accountKey({id:record.user_id})).first()){
    await env.DB.prepare("UPDATE account_lifecycle SET erasing=unixepoch(),next_review=0 WHERE user_id=?").bind(record.user_id).run();
    record.erasing=1;
  }
  return {id:record?.user_id || null,email:null,sessionHash:hash,erasing:Boolean(record?.erasing),
    profile:record && {display_name:record.display_name,country:record.country}};
}

function emailPage(req, env, mode, next, message = "", status = 200, fields = new URLSearchParams()) {
  const register = mode === "register";
  const title = register ? "Register" : "Log in";
  const ready = Boolean(emailAuthProvider(env));
  const token = ready ? (/^[a-f0-9]{64}$/.test(readCookie(req,FORM_COOKIE)) ? readCookie(req,FORM_COOKIE) : randomToken()) : "";
  const disabled = ready ? "" : " disabled";
  const nonce = randomToken();
  const query = next ? "?" + new URLSearchParams({next}) : "";
  const tags=signupQuery(new URL(req.url));
  const switchQuery=query+(tags?(query?"&":"?")+tags:"");
  const selectedCountry=fields.get("country") || previewCountry(req) || "";
  const referral=register ? (req.method==="GET" ? new URL(req.url).searchParams : fields).get("ref")?.trim() || "" : "";
  const referralValue=/^[a-z0-9]{1,24}$/i.test(referral) ? referral.toUpperCase() : "";
  const settings = register ? `
    <label for="display-name">Display name</label>
    <input id="display-name" name="display_name" value="${escapeHtml((fields.get("display_name") || "").slice(0,80))}" autocomplete="nickname" minlength="2" maxlength="80" required>
    <label for="country">Country for job search and pricing</label><select id="country" name="country" required><option value="" disabled${selectedCountry?"":" selected"}>Select your country or territory</option>${Object.entries(countryNames).filter(([id])=>Prepaid.launchCountry(id,env.LAUNCH_COUNTRIES))
      .map(([id,label]) => `<option value="${id}"${selectedCountry===id?" selected":""}>${escapeHtml(label)}</option>`).join("")}</select>
    <p class="detail">This sets your billing country for future purchases. You can search for jobs in other countries.</p>
    <label for="referral-code">Referral code (optional)</label>
    <input id="referral-code" name="ref" value="${referralValue}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24"
      pattern="[A-Za-z0-9]{10}" title="Enter the 10 letters or digits from your invitation, or leave this blank." aria-describedby="referral-hint">
    <p id="referral-hint" class="hint">${referral && referralValue.length!==10 ? "Check the 10-character code in your invitation or leave this blank." : "Use a friend’s code to help them earn a free month of Pro when you verify your email."}</p>` : "";
  const page = welcome(`<h2>${title}</h2>
    ${register ? '<p class="detail">After registering, verify your email within '+signupVerificationMinutes+' minutes to open your workspace.</p>' : ""}
    ${ready ? "" : '<p class="detail">Preview only. Email authentication is not connected.</p>'}
    ${message ? '<p class="error" role="alert">'+escapeHtml(message)+'</p>' : ''}
    <form method="post" action="/${mode}">
      <fieldset${disabled} style="margin:0;padding:0;border:0">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <input type="hidden" name="auth_form" value="${token}">
      <label for="email">Email</label><input id="email" name="email" type="email" value="${escapeHtml((fields.get("email") || "").slice(0,254))}" autocomplete="username" maxlength="254" required>
      <label for="password">Password</label>
      <div class="password-row"><input id="password" name="password" type="password" autocomplete="${register ? "new-password" : "current-password"}" minlength="${EMAIL_PASSWORD_MIN_LENGTH}" aria-describedby="password-hint" maxlength="72" required>
      <button type="button" id="reveal-password" aria-controls="password" hidden>Show password</button></div>
      <p id="password-hint" class="hint" aria-live="polite">${register?"Use at least "+EMAIL_PASSWORD_MIN_LENGTH+" characters.":"Enter your account password."}</p>
      ${settings}
      ${register?sourceField(req,fields):""}
      <div class="actions"><button class="primary" type="submit">${title}</button></div>
      </fieldset>
    </form>
    <script nonce="${nonce}">
    (() => {
      const password=document.getElementById("password"),toggle=document.getElementById("reveal-password"),form=password.form;
      const hint=document.getElementById("password-hint"),submit=form.querySelector("[type=submit]");
      const initial=submit.textContent;
      const referral=document.getElementById("referral-code");
      if(referral){
        referral.addEventListener("input",()=>{
          const value=referral.value.trim();
          if(/^[a-z0-9]{10}$/i.test(value))referral.value=value.toUpperCase();
          else if(!value)referral.value="";
        });
      }
      toggle.hidden=false;
      toggle.onclick=()=>{password.type=password.type==="password"?"text":"password";toggle.textContent=password.type==="password"?"Show password":"Hide password";};
      function feedback(){
        const tooLong=new TextEncoder().encode(password.value).length>72;
        const missing=password.minLength-Array.from(password.value).length;
        const minimum="Use at least "+password.minLength+" characters.";
        password.setCustomValidity(tooLong?"Use a password of up to 72 UTF-8 bytes.":password.value && missing>0?minimum:"");
        if(!${register}){hint.textContent=tooLong?password.validationMessage:"Enter your account password.";return;}
        hint.textContent=tooLong?password.validationMessage:!password.value?minimum:missing<=0?"Minimum length reached.":"Add "+missing+" more character"+(missing===1?"":"s")+".";
      }
      password.addEventListener("input",feedback);
      form.addEventListener("submit",event=>{
        feedback();if(!form.reportValidity()){event.preventDefault();return;}
        if(${register && next==="/ats-checker"})try{
          const secret=sessionStorage.getItem("ats:register");
          if(secret && localStorage.getItem("ats:transfer:"+secret.slice(0,16))){
            const field=document.createElement("input");
            field.type="hidden";field.name="ats_return";field.value=secret;form.append(field);
          }
        }catch{}
        submit.disabled=true;submit.textContent=${register ? '"Creating account…"' : '"Signing in…"'};form.setAttribute("aria-busy","true");
      });
      window.addEventListener("pageshow",()=>{submit.disabled=false;submit.textContent=initial;form.removeAttribute("aria-busy");password.type="password";toggle.textContent="Show password";feedback();});
    })();
    </script>
    ${register ? "" : '<p><a href="/forgot-password'+escapeHtml(query)+'">Forgot your password?</a></p>'}
    <p><a href="/support">Contact support</a> · <a href="/privacy" lang="de">Datenschutz</a> · <a href="/privacy?lang=en">Privacy notice</a></p>
    <div class="switch">${register ? "Already have an account?" : "New to One Platform?"} <a href="/${register ? "login" : "register"}${escapeHtml(switchQuery)}">${register ? "Log in" : "Create an account"}</a></div>`,status);
  page.headers.set("Content-Security-Policy","default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  page.headers.set("Referrer-Policy","same-origin");
  return ready ? attachCookie(page,sessionCookie(FORM_COOKIE,token,1800)) : page;
}

function checkEmailPage(next,fields) {
  const login = "/login" + (next ? "?" + new URLSearchParams({next}) : "");
  const resumeCheck=next==="/ats-checker" && /^[a-f0-9]{64}$/.test(fields?.get("ats_return")||"");
  return welcome(`<h2>Check your email</h2><p class="detail">Use the confirmation link within ${signupVerificationMinutes} minutes, then log in. If it doesn’t arrive or the link expires, <a href="/resend-confirmation">request a fresh confirmation email</a>.</p>
    ${resumeCheck?"<p>After confirming your email, return to this browser and log in. Your ATS result stays here for one hour from the time of your check.</p>":""}
    <a class="primary" href="${escapeHtml(login)}">Log in</a>`);
}

function recoveryForm(req,title,detail,action,inputs,button,{status=200,message="",next=""}={}){
  const cookie=readCookie(req,FORM_COOKIE);
  const csrf=/^[a-f0-9]{64}$/.test(cookie)?cookie:randomToken();
  const login=next?"/login?"+new URLSearchParams({next}):"/login";
  const page=welcome(`<h2>${title}</h2><p class="detail">${detail}</p>
    ${message?'<p class="error" role="alert">'+escapeHtml(message)+'</p>':""}
    <form method="post" action="${action}"><input type="hidden" name="auth_form" value="${csrf}">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      ${inputs}<div class="actions"><button type="submit" class="primary">${button}</button></div>
    </form><p><a href="${escapeHtml(login)}">Log in</a></p>`,status);
  page.headers.set("Referrer-Policy","same-origin");
  return attachCookie(page,sessionCookie(FORM_COOKIE,csrf,1800));
}

function passwordRequestPage(req,email="",existing=false,next="",message="",status=existing?409:200){
  return recoveryForm(req,existing?"An account with this email already exists.":"Reset your password",
    existing?'Log in, reset your password, or <a href="/resend-confirmation">request a fresh confirmation email</a> if you haven’t verified your address.':"Enter your account email to request a password reset link.",
    "/forgot-password",`<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" maxlength="254" value="${escapeHtml(email)}" required>`,
    "Email me a password reset link",{status,message,next});
}

async function resendConfirmation(req,env,url){
  const form=(message="",status=200)=>recoveryForm(req,"Request a confirmation email","Enter the address you registered with.",
    "/resend-confirmation",'<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" maxlength="254" required>',
    "Send confirmation email",{message,status});
  const provider=emailAuthProvider(env);
  if(!provider)return form("Email delivery is temporarily unavailable. Please try again later.",503);
  if(provider.resendRegistration)return navigation(url,"/verify-email");
  if(req.method==="GET")return form();
  if(req.method!=="POST" || req.headers.get("Origin")!==url.origin || !req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return form("Open this form again to continue.",403);
  const raw=await req.text(),fields=new URLSearchParams(raw),csrf=readCookie(req,FORM_COOKIE),email=(fields.get("email")||"").trim().toLowerCase();
  if(raw.length>1024 || !/^[a-f0-9]{64}$/.test(csrf) || csrf!==fields.get("auth_form"))return form("Refresh this page and try again.",403);
  if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return form("Enter a valid email address.",400);
  const bucket=await tokenDigest(email);
  const allowed=await env.DB.prepare("INSERT INTO confirmation_resends(bucket,sent) SELECT ?,unixepoch() WHERE (SELECT COUNT(*) FROM confirmation_resends WHERE sent>unixepoch()-3600)<120 ON CONFLICT(bucket) DO UPDATE SET sent=excluded.sent WHERE confirmation_resends.sent<unixepoch()-120 RETURNING sent").bind(bucket).first();
  if(allowed){
    const redirect=new URL("/login",url);
    const result=await emailAuthRequest(provider,"resend?"+new URLSearchParams({redirect_to:redirect.href}),{
      type:"signup",email,code_challenge:await pkceChallenge(randomToken()),code_challenge_method:"s256"
    });
    if(result.status===429 || result.status>=500){
      await env.DB.prepare("DELETE FROM confirmation_resends WHERE bucket=? AND sent=?").bind(bucket,allowed.sent).run();
      if(result.status===429)return form("Too many email requests. Please try again in a few minutes.",429);
      return form("Email delivery is temporarily unavailable. Please try again in a few minutes.",503);
    }
  }
  return welcome('<h2>Check your inbox</h2><p>If this address has a pending registration, use the most recent One Platform confirmation email within 30 minutes.</p><p><a href="/login">Log in</a></p>');
}

function newPasswordPage(req,message="",status=200){
  return recoveryForm(req,"Choose a new password",`Use at least ${EMAIL_PASSWORD_MIN_LENGTH} characters. You’ll use this password the next time you log in.`,
    "/reset-password",`<label for="new-password">New password</label><input id="new-password" name="password" type="password" autocomplete="new-password" minlength="${EMAIL_PASSWORD_MIN_LENGTH}" maxlength="72" required>`,
    "Save new password",{status,message});
}

// Carry a tool or plan choice through same-browser recovery. Never include a
// project, job query, account identifier or order number in the reset email.
function recoveryDestination(value,origin){
  const safe=safeSearchPath(value,origin);
  if(!safe)return "";
  const target=new URL(safe,origin);
  for(const key of [...target.searchParams.keys()]){
    if(!["market","months","days","template","extend"].includes(key) ||
       !/^[a-zA-Z0-9_-]{1,24}$/.test(target.searchParams.get(key)))target.searchParams.delete(key);
    else target.searchParams.set(key,target.searchParams.get(key));
  }
  return target.pathname+target.search;
}

async function passwordRecovery(req,env,url){
  const provider=emailAuthProvider(env);
  if(!provider)return welcome('<h2>Password reset is unavailable</h2><p>Please try again later or <a href="/support">contact support</a>.</p>',503);
  const requestLink=url.pathname==="/forgot-password";
  const verifier=readCookie(req,RESET_VERIFIER_COOKIE);
  const validCode=value=>typeof value==="string" && /^[A-Za-z0-9_-]{16,160}$/.test(value);
  const expired=()=>passwordRequestPage(req,"",false,"","This reset link is invalid or has expired. Request a new one and open the latest email.",410);
  if(req.method==="GET"){
    if(requestLink)return passwordRequestPage(req,"",false,recoveryDestination(url.searchParams.get("next"),url.origin));
    if(url.searchParams.has("code")){
      const code=url.searchParams.get("code");
      if(!validCode(code) || (!provider.finishPasswordReset && !/^[a-f0-9]{64}$/.test(verifier)))return expired();
      return attachCookie(navigation(url,"/reset-password"),sessionCookie(RESET_CODE_COOKIE,code,1800));
    }
    return validCode(readCookie(req,RESET_CODE_COOKIE))?newPasswordPage(req):expired();
  }
  if(req.method!=="POST")return json({error:"Method unavailable."},405);
  if(req.headers.get("Origin")!==url.origin || !req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return json({error:"Use the password reset form on this site."},403);
  if(Number(req.headers.get("Content-Length"))>4000)return json({error:"Form too long."},413);
  const body=await req.text();
  if(body.length>4000)return json({error:"Form too long."},413);
  const fields=new URLSearchParams(body),csrf=readCookie(req,FORM_COOKIE);
  if(!/^[a-f0-9]{64}$/.test(csrf) || fields.get("auth_form")!==csrf)return json({error:"Reload the form and try again."},403);
  if(requestLink){
    const email=(fields.get("email")||"").trim().toLowerCase();
    const next=recoveryDestination(fields.get("next"),url.origin);
    if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return passwordRequestPage(req,"",false,next,"Enter a valid email address.",400);
    const login=next?"/login?"+new URLSearchParams({next}):"/login";
    const sent=welcome('<h2>Check your email</h2><p class="detail">If this email has an account, you’ll receive a password reset link. Open the latest link in this browser.</p><p><a href="'+escapeHtml(login)+'">Back to login</a></p>');
    let status;
    if(provider.beginPasswordReset){
      status=await provider.beginPasswordReset(email,(token,country,id)=>{
        const de=country==="germany";
        const link=new URL("/reset-password",url);link.searchParams.set("code",token);
        return sendServiceMail(env,{to:email,id:"password-reset-"+id,message:serviceMessage({language:de?"de":"en",
          subject:de?"One Platform-Passwort zurücksetzen":"Reset your One Platform password",
          paragraphs:[de?`Der Link ist ${signupVerificationMinutes} Minuten gültig. Falls Sie ihn nicht angefordert haben, können Sie diese E-Mail ignorieren.`:`This link expires in ${signupVerificationMinutes} minutes. If you did not request it, you can ignore this email.`],
          action:{label:de?"Neues Passwort wählen":"Choose a new password",url:link.href}})});
      });
    }else{
      const secret=randomToken();
      const result=await emailAuthRequest(provider,"recover?"+new URLSearchParams({redirect_to:new URL("/reset-password",url).href}),{
        email,code_challenge:await pkceChallenge(secret),code_challenge_method:"s256"});
      status=result.status;
      if(result.ok)attachCookie(sent,sessionCookie(RESET_VERIFIER_COOKIE,secret,1800));
    }
    if(status===429)return passwordRequestPage(req,email,false,next,"Too many requests. Try again shortly.",429);
    if(status<200 || status>=300)return passwordRequestPage(req,email,false,next,"We couldn’t send the reset email. Please try again.",503);
    return attachCookie(sent,sessionCookie(RESET_DESTINATION,new URLSearchParams({next}).toString(),next?1800:0));
  }
  const code=readCookie(req,RESET_CODE_COOKIE),password=fields.get("password")||"";
  if(!validCode(code))return expired();
  if(Array.from(password).length<EMAIL_PASSWORD_MIN_LENGTH || new TextEncoder().encode(password).length>72)return newPasswordPage(req,`Use at least ${EMAIL_PASSWORD_MIN_LENGTH} characters and at most 72 UTF-8 bytes.`,400);
  if(provider.finishPasswordReset){
    if(!await provider.finishPasswordReset(code,password))return expired();
  }else{
    if(!/^[a-f0-9]{64}$/.test(verifier))return expired();
    const grant=await emailAuthRequest(provider,"token?grant_type=pkce",{auth_code:code,code_verifier:verifier});
    if(!grant.ok || !grant.data?.access_token || !/^[a-f0-9-]{36}$/i.test(grant.data.user?.id||""))return expired();
    const updated=await emailAuthRequest(provider,"user",{password},"PUT",grant.data.access_token);
    if(!updated.ok)return passwordRequestPage(req,"",false,"","Your password could not be changed. Request a new link and choose a different password.",updated.status>=500?503:400);
    await env.DB.prepare("DELETE FROM email_sessions WHERE user_id=?").bind("email:"+grant.data.user.id).run();
  }
  const next=recoveryDestination(new URLSearchParams(readCookie(req,RESET_DESTINATION)).get("next"),url.origin);
  const login=next?"/login?"+new URLSearchParams({next}):"/login";
  const success=welcome('<h2>Your password has been reset</h2><p><a class="primary" href="'+escapeHtml(login)+'">Log in with your new password</a></p>');
  attachCookie(success,sessionCookie(RESET_DESTINATION,"",0));
  return attachCookie(success,sessionCookie(RESET_CODE_COOKIE,"",0));
}

async function pkceChallenge(verifier){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}

function signupCodePage(req,next,message="",status=200,resent=false){
  const cookie=readCookie(req,FORM_COOKIE);
  const csrf=/^[a-f0-9]{64}$/.test(cookie)?cookie:randomToken();
  const again="/register"+(next?"?"+new URLSearchParams({next}):"");
  const page=welcome(`<h2>Verify your email</h2>
    <p class="detail">Enter the 8-digit code from One Platform within ${signupVerificationMinutes} minutes of registration.</p>
    ${message?`<p class="${resent?"detail":"error"}" role="${resent?"status":"alert"}">${escapeHtml(message)}</p>`:""}
    ${status===410?"":`<form method="post" action="/verify-email">
      <input type="hidden" name="auth_form" value="${csrf}"><input type="hidden" name="next" value="${escapeHtml(next)}">
      <label for="code">Verification code</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required>
      <div class="actions"><button class="primary" type="submit">Verify email</button></div></form>
      <form method="post" action="/verify-email">
        <input type="hidden" name="auth_form" value="${csrf}"><input type="hidden" name="next" value="${escapeHtml(next)}">
        <button type="submit" name="intent" value="resend">Send a fresh code</button></form>`}
    <p><a href="${escapeHtml(again)}">Register again for a new code</a> · <a href="${escapeHtml(again.replace("/register","/login"))}">Log in</a></p>`,status);
  page.headers.set("Referrer-Policy","same-origin");
  return attachCookie(page,sessionCookie(FORM_COOKIE,csrf,signupVerificationMinutes*60));
}

function sendSignupCode(env,email,country,code,id){
  const german=country==="germany";
  return sendServiceMail(env,{to:email,id:"signup-code-"+id,
    message:serviceMessage({subject:german?"E-Mail-Adresse für One Platform bestätigen":"Verify your One Platform email",language:german?"de":"en",
      paragraphs:german?[`Ihr Bestätigungscode: ${code}`,`Geben Sie diesen Code innerhalb von ${signupVerificationMinutes} Minuten im Registrierungsformular ein.`]:
        [`Your verification code is ${code}.`,`Enter it on the registration page within ${signupVerificationMinutes} minutes.`]})});
}

async function verifyLocalRegistration(req,env,url,user,ctx){
  const ticket=readCookie(req,SIGNUP_COOKIE);
  const expired=next=>signupCodePage(req,next,"This registration has expired or was already verified. Register again for a new code, or log in.",410);
  const next=safeSearchPath(url.searchParams.get("next"),url.origin);
  if(!/^[a-f0-9]{64}$/.test(ticket))return expired(next);
  if(req.method==="GET")return signupCodePage(req,next);
  if(req.method!=="POST")return json({error:"Method unavailable."},405);
  if(req.headers.get("Origin")!==url.origin || !req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return json({error:"Use the verification form."},403);
  if(Number(req.headers.get("Content-Length"))>2000)return json({error:"Form too long."},413);
  const raw=await req.text();
  if(raw.length>2000)return json({error:"Form too long."},413);
  const fields=new URLSearchParams(raw),csrf=readCookie(req,FORM_COOKIE),destination=safeSearchPath(fields.get("next"),url.origin);
  if(!/^[a-f0-9]{64}$/.test(csrf)||fields.get("auth_form")!==csrf)return signupCodePage(req,destination,"Refresh the form and try again.",403);
  if(fields.get("intent")==="resend"){
    const state=await env.localAuth.resendRegistration(ticket,(email,country,code,id)=>sendSignupCode(env,email,country,code,id));
    if(state===410)return expired(destination);
    if(state===429)return signupCodePage(req,destination,"Please wait two minutes before requesting another code.",429);
    if(state!==200)return signupCodePage(req,destination,"We couldn’t send a fresh code. Try again or use the code you already received.",503);
    return attachCookie(signupCodePage(req,destination,"A fresh code is on its way. Use the latest email.",200,true),
      sessionCookie(SIGNUP_COOKIE,ticket,signupVerificationMinutes*60));
  }
  const code=(fields.get("code")||"").trim();
  if(!/^[0-9]{8}$/.test(code))return signupCodePage(req,destination,"Enter the 8-digit code from your email.",400);
  const result=env.localAuth.confirmRegistration(ticket,code);
  if(result.status===410)return expired(destination);
  if(result.status!==200)return signupCodePage(req,destination,"That code didn’t match. Check your most recent registration email.",400);
  const session=await startEmailSession(env,result.user,user,ctx);
  const response=attachCookie(navigation(url,destination||"/home","",303),sessionCookie(SESSION_COOKIE,session.token,SESSION_SECONDS));
  return markVerifiedSignup(req,env,response,session.accountInsert);
}

async function emailAuthRequest(provider, path, body, method="POST", accessToken) {
  if (provider.request) return provider.request(path,body);
  try {
    const response = await fetch(provider.origin + "/auth/v1/" + path,{
      method,redirect:"manual",signal:AbortSignal.timeout(12000),
      headers:{apikey:provider.key,"Content-Type":"application/json",Accept:"application/json",...(accessToken?{Authorization:"Bearer "+accessToken}:{})},
      body:JSON.stringify(body),
    });
    if (!response.headers.get("Content-Type")?.includes("application/json") ||
        (response.status >= 300 && response.status < 400)) {
      console.error("Email provider returned an unexpected response",response.status);
      return {ok:false,status:503};
    }
    return {ok:response.ok,status:response.status,data:await response.json()};
  } catch (error) {
    console.error("Email provider request failed",error.name);
    return {ok:false,status:503};
  }
}

async function startEmailSession(env,providerUser,current,ctx) {
  // Only provider-confirmed identities can enter the job-search app.
  if (!providerUser?.email_confirmed_at || !/^[0-9a-f-]{36}$/i.test(providerUser.id || "")) return null;
  const userId = "email:" + providerUser.id;
  const metadata = providerUser.user_metadata || {};
  const country = Object.hasOwn(countryNames,metadata.country) ? metadata.country : "germany";
  const name = typeof metadata.display_name === "string" ? metadata.display_name.trim().slice(0,80) : "";
  const token = randomToken();
  const hash = await tokenDigest(token);
  const key=await accountKey({id:userId});
  if((await env.DB.prepare("SELECT erasing FROM account_lifecycle WHERE user_id=?").bind(userId).first())?.erasing ||
     (env.FINANCE_DB && await env.FINANCE_DB.prepare("SELECT 1 FROM erased_identities WHERE account_key=?").bind(key).first()))return null;
  const welcomeId="welcome-"+key;
  const signinId="signin-"+crypto.randomUUID();
  const writes = [
    PrivacyMail.enqueue(env,{id:welcomeId,key,event:"welcome",email:providerUser.email,country},"NOT EXISTS(SELECT 1 FROM accounts WHERE user_id=?)",[userId]),
    PrivacyMail.enqueue(env,{id:signinId,key,event:"signin",email:providerUser.email,country},"EXISTS(SELECT 1 FROM accounts WHERE user_id=?)",[userId]),
    PrivacyMail.activity(env,key,"signed in"),
    env.DB.prepare("DELETE FROM email_sessions WHERE expires_at<=unixepoch()").bind(),
    ...await Referrals.verificationWrites(env,{key,email:providerUser.email,userId}),
    env.DB.prepare("INSERT INTO accounts (user_id,display_name,country) VALUES (?,?,?) ON CONFLICT(user_id) DO NOTHING")
      .bind(userId,name || "Job seeker",country),
    env.DB.prepare("INSERT INTO email_sessions (token_hash,user_id,expires_at) VALUES (?,?,unixepoch()+?)")
      .bind(hash,userId,SESSION_SECONDS),
  ];
  const accountInsert=writes.length-2;
  if (providerUser.email) writes.push(env.DB.prepare("INSERT INTO account_contacts(user_id,email) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email").bind(userId,providerUser.email));
  if (current.sessionHash) writes.push(env.DB.prepare("DELETE FROM email_sessions WHERE token_hash = ?").bind(current.sessionHash));
  const creation=await env.DB.batch(writes);
  await recordSignup(env,userId,key,metadata,creation?.[accountInsert]);
  const delivery=Promise.all([PrivacyMail.deliver(env,welcomeId),PrivacyMail.deliver(env,signinId)])
    .catch(()=>console.error("Account email remains queued for delivery"));
  if(ctx?.waitUntil)ctx.waitUntil(delivery);
  else await delivery;
  return {token,account:await profileFor(env,{id:userId}),accountInsert:creation?.[accountInsert]};
}

async function emailAuthForm(req,env,url,user,mode,ctx) {
  if (req.headers.get("Origin") !== url.origin) return json({error:"Please submit the form from this site."},403);
  const provider = emailAuthProvider(env);
  if (!provider) return emailPage(req,env,mode,"","Email authentication is unavailable.",503);
  if (!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) {
    return json({error:"Invalid login form."},415);
  }
  if (Number(req.headers.get("Content-Length") || 0) > 4000) return json({error:"Form is too long."},413);
  const raw = await req.text();
  if (raw.length > 4000) return json({error:"Form is too long."},413);
  const fields = new URLSearchParams(raw);
  const next = safeSearchPath(fields.get("next"),url.origin);
  const token = readCookie(req,FORM_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token) || fields.get("auth_form") !== token) {
    return emailPage(req,env,mode,next,"Refresh the form and try again.",403);
  }
  const email = (fields.get("email") || "").trim().toLowerCase();
  const password = fields.get("password") || "";
  const bytes = new TextEncoder().encode(password).length;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || bytes > 72 || !bytes) {
    return emailPage(req,env,mode,next,"Enter a valid email address and password.",400,fields);
  }
  if (Array.from(password).length < EMAIL_PASSWORD_MIN_LENGTH) {
    return emailPage(req,env,mode,next,`Use at least ${EMAIL_PASSWORD_MIN_LENGTH} characters for your password.`,400,fields);
  }
  if (mode === "register") {
    const name = (fields.get("display_name") || "").trim();
    const country = fields.get("country");
    if (name.length < 2 || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name) ||
        !Prepaid.launchCountry(country,env.LAUNCH_COUNTRIES)) {
      return emailPage(req,env,mode,next,"Enter a display name and choose a listed country.",400,fields);
    }
    const referral=(fields.get("ref")||"").trim();
    if(referral && (!/^[a-z0-9]{10}$/i.test(referral) || !await Referrals.validCode(env,referral.toUpperCase()))){
      return emailPage(req,env,mode,next,"That referral code can’t be used. Check the code or leave it blank to register.",422,fields);
    }
    // Only the provider's signup response can bind an invitation to an identity.
    // Verification can happen in another browser. Never read a code from user metadata.
    async function recordInvitation(id){
      if(!referral || !/^[0-9a-f-]{36}$/i.test(id || ""))return;
      const userId="email:"+id,key=await accountKey({id:userId});
      await Referrals.recordSignup(env,{key,email,code:referral.toUpperCase(),userId});
    }
    const channel=sourceName(fields.get("signup_channel"));
    if(provider.beginRegistration){
      const result=await provider.beginRegistration(email,password,name,country,(code,id)=>sendSignupCode(env,email,country,code,id),channel);
      if(result.status===429)return emailPage(req,env,mode,next,"Too many requests. Try again shortly.",429,fields);
      if(result.status===409)return passwordRequestPage(req,email,true,next);
      if(result.status!==200)return emailPage(req,env,mode,next,"We couldn’t send your verification email. Please try again.",503,fields);
      await recordInvitation(result.id);
      return withSignupAts(attachCookie(navigation(url,"/verify-email",next,303),sessionCookie(SIGNUP_COOKIE,result.ticket,signupVerificationMinutes*60)),fields,email,next);
    }
    const redirect = new URL("/login",url);
    if (next) redirect.searchParams.set("next",next);
    // Verify the email first, then require a normal password sign-in.
    const codeChallenge = await pkceChallenge(randomToken());
    const result = await emailAuthRequest(provider,"signup?" + new URLSearchParams({redirect_to:redirect.href}),{
      email,password,data:{display_name:name,country,signup_channel:channel},code_challenge:codeChallenge,code_challenge_method:"s256",
    });
    if (result.status === 429) return emailPage(req,env,mode,next,"Too many requests. Try again shortly.",429,fields);
    if (result.status >= 500) return emailPage(req,env,mode,next,"Registration is temporarily unavailable.",503,fields);
    const identity=result.data?.user ?? result.data;
    if(["user_already_exists","email_exists"].includes(result.data?.code) ||
      (result.ok && Array.isArray(identity?.identities) && identity.identities.length===0))return passwordRequestPage(req,email,true,next);
    if (!result.ok) {
      return emailPage(req,env,mode,next,"We couldn’t register with those details. Check your email and password.",400,fields);
    }
    if(!Array.isArray(identity?.identities) && await env.DB.prepare("SELECT 1 FROM account_contacts WHERE user_id LIKE 'email:%' AND email=? COLLATE NOCASE LIMIT 1").bind(email).first())return passwordRequestPage(req,email,true,next);
    if(!identity?.email_confirmed_at && identity?.email?.trim().toLowerCase()===email)await recordInvitation(identity.id);
    const sent=await withSignupAts(checkEmailPage(next,fields),fields,email,next);
    if(signupTools.has(next))return attachCookie(sent,sessionCookie(SIGNUP_TOOL,next,signupVerificationMinutes*60));
    if(readCookie(req,SIGNUP_TOOL))return attachCookie(sent,sessionCookie(SIGNUP_TOOL,"",0));
    return sent;
  }
  const result = await emailAuthRequest(provider,"token?grant_type=password",{email,password});
  if (result.status === 429) return emailPage(req,env,mode,next,"Too many attempts. Try again shortly.",429,fields);
  if (result.status >= 500) return emailPage(req,env,mode,next,"Login is temporarily unavailable.",503,fields);
  const session = result.ok && await startEmailSession(env,result.data?.user,user,ctx);
  if (!session) return emailPage(req,env,mode,next,"Login failed. Check your email, password, and email confirmation.",401,fields);
  const resumeSignup=!next && await signupAtsKey(req,env,{email});
  const response=attachCookie(navigation(url,next || (resumeSignup?"/ats-checker":"/home"),"",303),
    sessionCookie(SESSION_COOKIE,session.token,SESSION_SECONDS));
  return markVerifiedSignup(req,env,response,session.accountInsert);
}

async function signOutEmailSession(req,env,url,user) {
  if (user.id) {
    if (req.headers.get("X-Data-Role-Desk") !== "session") return json({error:"Use the sign-out control."},403);
    await env.DB.batch([env.DB.prepare("DELETE FROM email_sessions WHERE token_hash = ?").bind(user.sessionHash),PrivacyMail.activity(env,await accountKey(user),"signed out")]);
  }
  return attachCookie(json({ok:true}),sessionCookie(SESSION_COOKIE,"",0));
}
