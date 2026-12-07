const SESSION_COOKIE = "__Host-role-desk-session";
const FORM_COOKIE = "__Host-role-desk-form";
const SESSION_SECONDS = 8 * 60 * 60;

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

async function currentUser(req,env) {
  const token = readCookie(req,SESSION_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token) || !env.DB) return {id:null,email:null};
  const hash = await tokenDigest(token);
  const record = await env.DB.prepare(
    "SELECT user_id FROM email_sessions WHERE token_hash = ? AND expires_at > unixepoch()"
  ).bind(hash).first();
  return {id:record?.user_id || null,email:null,sessionHash:hash};
}

function emailPage(req, env, mode, next, message = "", status = 200, fields = new URLSearchParams()) {
  const register = mode === "register";
  const title = register ? "Register" : "Log in";
  const ready = Boolean(emailAuthProvider(env));
  const token = ready ? (/^[a-f0-9]{64}$/.test(readCookie(req,FORM_COOKIE)) ? readCookie(req,FORM_COOKIE) : randomToken()) : "";
  const disabled = ready ? "" : " disabled";
  const nonce = randomToken();
  const query = next ? "?" + new URLSearchParams({next}) : "";
  const settings = register ? `
    <label for="display-name">Display name</label>
    <input id="display-name" name="display_name" value="${escapeHtml((fields.get("display_name") || "").slice(0,80))}" autocomplete="nickname" minlength="2" maxlength="80" required>
    <label for="country">Preferred country</label><select id="country" name="country">${Object.entries(countryNames)
      .map(([id,label]) => `<option value="${id}"${fields.get("country")===id?" selected":""}>${label}</option>`).join("")}</select>` : "";
  const page = welcome(`<h2>${title}</h2>
    ${ready ? "" : '<p class="detail">Preview only. Email authentication is not connected.</p>'}
    ${message ? '<p class="error" role="alert">'+escapeHtml(message)+'</p>' : ''}
    <form method="post" action="/${mode}">
      <fieldset${disabled} style="margin:0;padding:0;border:0">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <input type="hidden" name="auth_form" value="${token}">
      <label for="email">Email</label><input id="email" name="email" type="email" value="${escapeHtml((fields.get("email") || "").slice(0,254))}" autocomplete="username" maxlength="254" required>
      <label for="password">Password</label>
      <div class="password-row"><input id="password" name="password" type="password" autocomplete="${register ? "new-password" : "current-password"}" ${register ? 'minlength="12" aria-describedby="password-hint"' : ""} maxlength="72" required>
      <button type="button" id="reveal-password" aria-controls="password" hidden>Show password</button></div>
      ${register ? '<p id="password-hint" class="hint" aria-live="polite">Use at least 12 characters.</p>' : ""}
      ${settings}
      <div class="actions"><button class="primary" type="submit">${title}</button></div>
      </fieldset>
    </form>
    <script nonce="${nonce}">
    (() => {
      const password=document.getElementById("password"),toggle=document.getElementById("reveal-password"),form=password.form;
      const hint=document.getElementById("password-hint"),submit=form.querySelector("[type=submit]");
      const initial=submit.textContent;
      toggle.hidden=false;
      toggle.onclick=()=>{password.type=password.type==="password"?"text":"password";toggle.textContent=password.type==="password"?"Show password":"Hide password";};
      function feedback(){
        const tooLong=new TextEncoder().encode(password.value).length>72;
        password.setCustomValidity(tooLong?"Use a password of up to 72 UTF-8 bytes.":"");
        if(hint)hint.textContent=tooLong?password.validationMessage:password.value.length>=12?"Minimum length reached.":password.value.length?"Add "+(12-password.value.length)+" more characters.":"Use at least 12 characters.";
      }
      password.addEventListener("input",feedback);
      form.addEventListener("submit",event=>{
        feedback();if(!form.reportValidity()){event.preventDefault();return;}
        submit.disabled=true;submit.textContent=hint?"Creating account…":"Signing in…";form.setAttribute("aria-busy","true");
      });
      window.addEventListener("pageshow",()=>{submit.disabled=false;submit.textContent=initial;form.removeAttribute("aria-busy");password.type="password";toggle.textContent="Show password";feedback();});
    })();
    </script>
    <div class="switch">${register ? "Already have an account?" : "New to One Platform?"} <a href="/${register ? "login" : "register"}${escapeHtml(query)}">${register ? "Log in" : "Create an account"}</a></div>`,status);
  page.headers.set("Content-Security-Policy","default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  page.headers.set("Referrer-Policy","same-origin");
  return ready ? attachCookie(page,sessionCookie(FORM_COOKIE,token,1800)) : page;
}

function checkEmailPage(next) {
  const login = "/login" + (next ? "?" + new URLSearchParams({next}) : "");
  return welcome(`<h2>Check your email</h2><p class="detail">Use the confirmation link to verify your email, then log in.</p>
    <a class="primary" href="${escapeHtml(login)}">Log in</a>`);
}

async function emailAuthRequest(provider, path, body) {
  if (provider.request) return provider.request(path,body);
  try {
    const response = await fetch(provider.origin + "/auth/v1/" + path,{
      method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),
      headers:{apikey:provider.key,"Content-Type":"application/json",Accept:"application/json"},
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

async function startEmailSession(env,providerUser,current) {
  // Only provider-confirmed identities can enter the job-search app.
  if (!providerUser?.email_confirmed_at || !/^[0-9a-f-]{36}$/i.test(providerUser.id || "")) return null;
  const userId = "email:" + providerUser.id;
  const metadata = providerUser.user_metadata || {};
  const country = Object.hasOwn(countryNames,metadata.country) ? metadata.country : "germany";
  const name = typeof metadata.display_name === "string" ? metadata.display_name.trim().slice(0,80) : "";
  const token = randomToken();
  const hash = await tokenDigest(token);
  const writes = [
    env.DB.prepare("INSERT INTO accounts (user_id,display_name,country) VALUES (?,?,?) ON CONFLICT(user_id) DO NOTHING")
      .bind(userId,name || "Job seeker",country),
    env.DB.prepare("INSERT INTO email_sessions (token_hash,user_id,expires_at) VALUES (?,?,unixepoch()+?)")
      .bind(hash,userId,SESSION_SECONDS),
  ];
  if (providerUser.email) writes.push(env.DB.prepare("INSERT INTO account_contacts(user_id,email) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email").bind(userId,providerUser.email));
  if (current.sessionHash) writes.push(env.DB.prepare("DELETE FROM email_sessions WHERE token_hash = ?").bind(current.sessionHash));
  await env.DB.batch(writes);
  return {token,account:await profileFor(env,{id:userId})};
}

async function emailAuthForm(req,env,url,user,mode) {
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
  const email = (fields.get("email") || "").trim();
  const password = fields.get("password") || "";
  const bytes = new TextEncoder().encode(password).length;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || bytes > 72 || !bytes) {
    return emailPage(req,env,mode,next,"Enter a valid email address and password.",400,fields);
  }
  if (mode === "register") {
    const name = (fields.get("display_name") || "").trim();
    const country = fields.get("country");
    if (name.length < 2 || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name) ||
        !Object.hasOwn(countryNames,country) || password.length < 12) {
      return emailPage(req,env,mode,next,"Enter a display name, a country, and a password of at least 12 characters.",400,fields);
    }
    const redirect = new URL("/login",url);
    if (next) redirect.searchParams.set("next",next);
    // Verify the email first, then require a normal password sign-in.
    const challenge = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(randomToken()));
    const codeChallenge = btoa(String.fromCharCode(...new Uint8Array(challenge))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
    const result = await emailAuthRequest(provider,"signup?" + new URLSearchParams({redirect_to:redirect.href}),{
      email,password,data:{display_name:name,country},code_challenge:codeChallenge,code_challenge_method:"s256",
    });
    if (result.status === 429) return emailPage(req,env,mode,next,"Too many requests. Try again shortly.",429,fields);
    if (result.status >= 500) return emailPage(req,env,mode,next,"Registration is temporarily unavailable.",503,fields);
    if (!result.ok && result.data?.code !== "user_already_exists" && result.data?.code !== "email_exists") {
      return emailPage(req,env,mode,next,"We couldn’t register with those details. Check your email and password.",400,fields);
    }
    const session = result.ok && result.data?.access_token && await startEmailSession(env,result.data.user,user);
    // Back to where the user was going (for example Auto-apply after installing Copilot), checked by safeSearchPath.
    if (session) return attachCookie(navigation(url,next || "/home","",303),sessionCookie(SESSION_COOKIE,session.token,SESSION_SECONDS));
    return checkEmailPage(next);
  }
  const result = await emailAuthRequest(provider,"token?grant_type=password",{email,password});
  if (result.status === 429) return emailPage(req,env,mode,next,"Too many attempts. Try again shortly.",429,fields);
  if (result.status >= 500) return emailPage(req,env,mode,next,"Login is temporarily unavailable.",503,fields);
  const session = result.ok && await startEmailSession(env,result.data?.user,user);
  if (!session) return emailPage(req,env,mode,next,"Login failed. Check your email, password, and email confirmation.",401,fields);
  return attachCookie(navigation(url,next || "/home","",303),
    sessionCookie(SESSION_COOKIE,session.token,SESSION_SECONDS));
}

async function signOutEmailSession(req,env,url,user) {
  if (user.id) {
    if (req.headers.get("X-Data-Role-Desk") !== "session") return json({error:"Use the sign-out control."},403);
    await env.DB.prepare("DELETE FROM email_sessions WHERE token_hash = ?").bind(user.sessionHash).run();
  }
  return attachCookie(json({ok:true}),sessionCookie(SESSION_COOKIE,"",0));
}
