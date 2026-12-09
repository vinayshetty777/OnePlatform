import {pathToFileURL} from "node:url";
import {senderAddress,serviceMessage,signupVerificationMinutes} from "../service-mail.mjs";

// Supabase supplies ConfirmationURL and Token when it renders the email.
// The Worker never sees the verification secret or sends a second verification link.
const actions = {
  confirmation: [
    ["Confirm your One Platform email",`Confirm your email address within ${signupVerificationMinutes} minutes to finish registering. Then sign in with the password you chose.`,"Confirm email"],
    ["Bestätigen Sie Ihre E-Mail-Adresse für One Platform",`Bestätigen Sie Ihre E-Mail-Adresse innerhalb von ${signupVerificationMinutes} Minuten, um die Registrierung abzuschließen. Melden Sie sich anschließend mit Ihrem Passwort an.`,"E-Mail-Adresse bestätigen"]
  ],
  recovery: [
    ["Reset your One Platform password","Use the link below to choose a new password. If you did not request a reset, you can leave your password as it is.","Choose a new password"],
    ["Setzen Sie Ihr One Platform-Passwort zurück","Über den Link können Sie ein neues Passwort festlegen. Falls Sie dies nicht angefordert haben, können Sie Ihr bisheriges Passwort behalten.","Neues Passwort festlegen"]
  ],
  magic_link: [
    ["Your One Platform sign-in link","Use this personal link to sign in. If you did not request it, you can ignore this message.","Sign in"],
    ["Ihr Anmeldelink für One Platform","Über diesen persönlichen Link können Sie sich anmelden. Falls Sie ihn nicht angefordert haben, können Sie diese Nachricht ignorieren.","Anmelden"]
  ],
  email_change: [
    ["Confirm your One Platform email change","Use this link to confirm the requested email change. If you did not request it, contact support.","Confirm email change"],
    ["Bestätigen Sie die Änderung Ihrer E-Mail-Adresse","Bestätigen Sie die angeforderte Änderung über den Link. Falls Sie die Änderung nicht veranlasst haben, wenden Sie sich bitte an den Support.","Änderung bestätigen"]
  ],
  invite: [
    ["Your invitation to One Platform","You’ve been invited to join One Platform. Use this link to accept your invitation.","Accept invitation"],
    ["Ihre Einladung zu One Platform","Sie wurden zu One Platform eingeladen. Über den Link können Sie die Einladung annehmen.","Einladung annehmen"]
  ],
  reauthentication: [
    ["Your One Platform verification code","Enter this code to confirm your identity: {{ .Token }}. Keep it private."],
    ["Ihr Bestätigungscode für One Platform","Geben Sie diesen Code ein, um Ihre Identität zu bestätigen: {{ .Token }}. Geben Sie ihn nicht weiter."]
  ]
};

const localized=(en,de)=>'{{ if eq .Data.country "germany" }}'+de+"{{ else }}"+en+"{{ end }}";
export function authMailSettings(){
  const settings={mailer_autoconfirm:false,mailer_otp_exp:signupVerificationMinutes*60,smtp_admin_email:senderAddress,smtp_sender_name:"One Platform",smtp_host:"smtp.resend.com",smtp_port:"465",smtp_user:"resend"};
  for(const [type,translations] of Object.entries(actions)){
    const [en,de]=translations.map(([subject,paragraph,label],i)=>serviceMessage({subject,paragraphs:[paragraph],
      language:i?"de":"en",action:label?{url:type==="confirmation"?"{{ .SiteURL }}/confirm-email#{{ .TokenHash }}":"{{ .ConfirmationURL }}",label}:undefined}));
    settings["mailer_subjects_"+type]=localized(en.subject,de.subject);
    settings["mailer_templates_"+type+"_content"]=localized(en.html,de.html);
  }
  return settings;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{process.loadEnvFile(new URL("../.env.local",import.meta.url));}catch(e){if(e.code!=="ENOENT")throw e;}
  const settings=authMailSettings();
  if(!process.argv.includes("--apply")){
    console.log("Prepared "+Object.keys(actions).length+" authentication templates for "+senderAddress+". No hosted settings changed.");
  }else{
    const {SUPABASE_PROJECT_REF:ref,SUPABASE_ACCESS_TOKEN:token,RESEND_API_KEY:password}=process.env;
    if(!/^[a-z0-9]{20}$/.test(ref||"") || !token || !password)throw Error("Set SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN and RESEND_API_KEY in the local environment.");
    const url="https://api.supabase.com/v1/projects/"+ref+"/config/auth";
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
    const response=await fetch(url,{method:"PATCH",headers,redirect:"error",signal:AbortSignal.timeout(20000),body:JSON.stringify({...settings,smtp_pass:password})});
    if(!response.ok)throw Error("Supabase rejected the email configuration (HTTP "+response.status+").");
    const check=await fetch(url,{headers,redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!check.ok)throw Error("Supabase accepted the settings, but verification returned HTTP "+check.status+".");
    const saved=await check.json();
    if(Object.entries(settings).some(([k,v])=>String(saved[k])!==String(v)))throw Error("Email settings read back from Supabase differ from the requested configuration.");
    console.log("Verified hosted sender and authentication templates for "+ref+".");
  }
}
