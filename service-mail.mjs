import {alertOperator} from "./service-ops.mjs";
export const senderAddress = "notifications@mail.oneplatformcareers.com";
export const supportAddress = "support@oneplatformcareers.com";
export const signupVerificationMinutes = 30;
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

export function serviceMessage({subject, paragraphs, language="en", action}) {
  const supportLine = language==="de" ? "Sie haben eine Frage? Schreiben Sie an" : "Questions? Write to";
  const body = paragraphs.filter(Boolean);
  const text = [...body, action && action.label+"\n"+action.url, supportLine+" "+supportAddress+"."].filter(Boolean).join("\n\n");
  const html = `<!doctype html><html lang="${language==="de"?"de":"en"}"><body style="margin:0;background:#f4f6f5;color:#182d29;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-top:4px solid #176650"><tr><td style="padding:28px">
<p style="font-size:16px;font-weight:bold;color:#176650;margin:0 0 24px">One Platform</p>
<h1 style="font-size:23px;line-height:1.3;margin:0 0 18px">${escape(subject)}</h1>
${body.map(p=>'<p style="font-size:16px;line-height:1.55;margin:0 0 16px">'+escape(p).replace(/\r?\n/g,"<br>")+"</p>").join("")}
${action?'<p style="margin:24px 0"><a style="color:#fff;background:#176650;padding:12px 18px;display:inline-block;text-decoration:none" href="'+escape(action.url)+'">'+escape(action.label)+'</a></p>':""}
<p style="border-top:1px solid #dfe7e3;padding-top:16px;font-size:14px;color:#425650">${supportLine} <a style="color:#176650" href="mailto:${supportAddress}">${supportAddress}</a>.</p>
</td></tr></table></td></tr></table></body></html>`;
  return {subject,text,html};
}

export function deliveryMode(env){
  if(env.LOCAL_CV_PREVIEW && env.PREVIEW_MAIL_SINK)return "preview";
  return env.RESEND_API_KEY ? "live" : "unconfigured";
}

export async function sendServiceMail(env,{to,replyTo=supportAddress,id,message}){
  const mode=deliveryMode(env);
  if(mode!=="live"){
    if(mode==="unconfigured" && env.OPS_MONITORING==="1" && !id?.startsWith("service-alert-"))await alertOperator(env,"email_unconfigured");
    return mode;
  }
  try{
    const response=await fetch("https://api.resend.com/emails",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(6000),
      headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":id},
      body:JSON.stringify({from:"One Platform <"+senderAddress+">",to:[to],reply_to:replyTo,...message})
    });
    if(response.ok)return "accepted";
  }catch{ /* Queue a provider failure without recording the recipient. */ }
  if(!id?.startsWith("service-alert-"))await alertOperator(env,"email_submission_failed");
  return "pending";
}
