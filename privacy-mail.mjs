import {alertOperator} from "./service-ops.mjs";
import {deliveryMode,sendServiceMail,serviceMessage} from "./service-mail.mjs";
const subjects={
  welcome:["Willkommen bei One Platform","Welcome to One Platform"],
  signin:["Neue Anmeldung bei One Platform","New sign-in to One Platform"],
  support:["Ihre Nachricht ist bei uns eingegangen","We received your support request"],
  summary:["Ihre DSGVO-Datenübersicht","Your GDPR data summary"],
  exported:["Ihre Kontodaten wurden exportiert","Your account data was exported"],
  deleted:["Ihre Kontolöschung wurde durchgeführt","Your account was deleted"],
  granted:["Einwilligung gespeichert","Consent recorded"],
  withdrawn:["Einwilligung widerrufen","Consent withdrawn"]
};
const descriptions={
  welcome:["Ihr Konto ist bereit. Melden Sie sich an, um Ihren Lebenslauf für eine Stelle zu prüfen. In Ihrem Profil können Sie Ihre Kontodaten einsehen oder eine Kopie herunterladen.","Your account is ready. Sign in to check how your résumé matches a job posting. You can review your account details or download a copy of your data in Profile."],
  signin:["Sie haben sich bei One Platform angemeldet. Wenn Sie das waren, ist nichts weiter zu tun. Falls Sie diese Anmeldung nicht erkennen, kontaktieren Sie bitte unseren Support.","Your One Platform account was used to sign in. If this was you, you’re all set. If you don’t recognize this sign-in, contact our support team."],
  support:["Ihre Anfrage ist bei unserem Support eingegangen. Wir melden uns per E-Mail. Bitte geben Sie bei Rückfragen die unten genannte Referenz an.","Our support team has received your request. We’ll follow up by email. If you contact us again about this question, include the reference below."],
  summary:["Sie haben eine Übersicht Ihrer gespeicherten Daten angefordert. Ihre vollständige JSON-Kopie erhalten Sie nach Anmeldung im Profil.","You requested a summary of your saved data. Sign in and open Profile for your full JSON copy."],
  exported:["Über Ihr angemeldetes Konto wurde eine Kopie Ihrer Daten angefordert. Falls Sie das nicht waren, kontaktieren Sie uns.","A copy of your data was requested from your signed-in account. If this was unexpected, contact us."],
  deleted:["Ihr Konto und die zugehörigen aktiven Anwendungsdaten wurden gelöscht. Eigene Downloads und Kopien auf anderen Geräten können weiterhin vorhanden sein.","Your account and its active application records were deleted. Downloads and copies on other devices may still exist."],
  granted:["Sie haben ausdrücklich zugestimmt, freiwillige Profilantworten zu speichern. Sie können dies im Profil jederzeit widerrufen.","You expressly agreed to store voluntary profile answers. You can withdraw this in Profile at any time."],
  withdrawn:["Ihre Einwilligung wurde widerrufen. Die freiwilligen Antworten wurden aus dem aktiven Profil entfernt.","You withdrew consent. Voluntary answers were removed from your active profile."]
};
export function enqueue(env,{id,key,event,email,country,details=""},condition="1",args=[]){
  return env.DB.prepare("INSERT OR IGNORE INTO privacy_mail(id,account_key,event,recipient,language,details) SELECT ?,?,?,?,?,? WHERE ?<>'' AND "+condition)
    .bind(id,key,event,email || "",country==="germany"?"de":"en",details,email || "",...args);
}
export function activity(env,key,event){
  return env.DB.prepare("INSERT INTO privacy_activity(account_key,event) VALUES(?,?)").bind(key,event);
}
export async function deliver(env,id){
  if(deliveryMode(env)==="unconfigured")return;
  const row=await env.DB.prepare("UPDATE privacy_mail SET next_attempt=unixepoch()+300 WHERE id=? AND state='queued' AND next_attempt<=unixepoch() AND created>unixepoch()-86400 RETURNING *").bind(id).first();
  if(!row)return;
  const i=row.language==="de"?0:1;
  const subject=subjects[row.event][i];
  const rights=i===0?"Nach der DSGVO können Sie unter anderem Auskunft, Berichtigung, Löschung, Einschränkung und Datenübertragbarkeit verlangen. Unter den gesetzlichen Voraussetzungen können Sie widersprechen und sich bei einer Aufsichtsbehörde beschweren.":"Under the GDPR you can request access, correction, erasure, restriction and portability. Where applicable you can object to processing and complain to a supervisory authority.";
  const paragraphs=[descriptions[row.event][i],row.details];
  if(row.event==="signin"){
    const time=new Intl.DateTimeFormat(i===0?"de-DE":"en-GB",{dateStyle:"long",timeStyle:"short",timeZone:"UTC"}).format(row.created*1000);
    paragraphs.push((i===0?"Zeitpunkt der Anmeldung: ":"Sign-in time: ")+time+" UTC");
  }else if(row.event!=="support")paragraphs.push(rights);
  const state=await sendServiceMail(env,{to:row.recipient,id:"privacy-"+id,message:serviceMessage({subject,paragraphs,language:row.language})});
  if(state==="accepted" || state==="preview")
    await env.DB.prepare("UPDATE privacy_mail SET state=?,recipient=NULL,details='' WHERE id=?").bind(state,id).run();
}
export async function maintenance(env){
  // Erase expired data before retrying deliveries, including during a provider outage.
  await env.DB.batch([
    env.DB.prepare("UPDATE privacy_mail SET state='expired',recipient=NULL,details='' WHERE state='queued' AND created<=unixepoch()-86400").bind(),
    env.DB.prepare("DELETE FROM privacy_mail WHERE created<=unixepoch()-604800").bind(),
    env.DB.prepare("DELETE FROM privacy_activity WHERE occurred<=unixepoch()-7776000").bind()
  ]);
  if(deliveryMode(env)==="unconfigured")return;
  await drainMail(env);
}
export async function drainMail(env){
  if(deliveryMode(env)==="unconfigured")return;
  const rows=await env.DB.prepare("SELECT id FROM privacy_mail WHERE state='queued' AND next_attempt<=unixepoch() AND created>unixepoch()-86400 ORDER BY next_attempt,created LIMIT 25").bind().all();
  if(rows.results.length>24)await alertOperator(env,"privacy_mail_backlog");
  let failed=false;
  // Keep the existing atomic claim and stable provider idempotency key.
  for(let i=0;i<Math.min(24,rows.results.length);i+=3){
    if(i && deliveryMode(env)==="live")await new Promise(resolve=>setTimeout(resolve,1000));
    const sent=await Promise.allSettled(rows.results.slice(i,i+3).map(row=>deliver(env,row.id)));
    if(sent.some(outcome=>outcome.status==="rejected"))failed=true;
  }
  if(failed)await alertOperator(env,"privacy_mail_retry_failed");
}
