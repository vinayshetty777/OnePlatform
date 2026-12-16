import {sendServiceMail,serviceMessage,supportAddress} from "./service-mail.mjs";
import {alertOperator} from "./service-ops.mjs";

const escape=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const addressLink='<a href="mailto:support@oneplatformcareers.com">support@oneplatformcareers.com</a>';
export function seller(env){
  return [env.PRIVACY_CONTROLLER_NAME||"Vinay Chayapathi",env.PRIVACY_CONTROLLER_ADDRESS||"Holzmarktstraße 75, 10179 Berlin, Germany"];
}
const style="body{margin:0;background:#f8f8f8;color:#2e2e2e;font:1rem/1.65 system-ui}main{max-width:45rem;margin:auto;padding:2rem clamp(1rem,5vw,3rem) 4rem}nav,footer{display:flex;gap:1rem;flex-wrap:wrap}a{color:#4b4b4b}h1{font:500 clamp(2rem,6vw,3.8rem)/1.1 system-ui,sans-serif;letter-spacing:-.04em}h2{font-size:1.15rem;margin-top:1.8rem}label{display:block;margin:1em 0}input{display:block;width:100%;max-width:32rem;box-sizing:border-box;padding:.65rem;font:inherit}button{background:#414141;color:white;border:0;border-radius:2rem;padding:.7rem 1rem;font:inherit}footer{margin-top:2rem;border-top:1px solid #c9c9c9;padding-top:1rem}";
export function legalPage(path,env,de,token="",feedback=""){
  const t=(en,german)=>de?german:en;
  const lang=de?"de":"en", query="?lang="+lang;
  const [name,address]=seller(env).map(escape);
  let title,body;
  if(path==="/impressum"){
    title=t("Seller information","Impressum");
    const identifiers=[["SELLER_REGISTER",t("Commercial register","Registereintrag")],["SELLER_VAT_ID",t("VAT identification number","Umsatzsteuer-Identifikationsnummer")]];
    body='<h2>One Platform</h2><p>'+name+'<br>'+address+'</p><p>'+addressLink+'</p>'+identifiers.filter(([key])=>env[key]).map(([key,label])=>'<p>'+label+' · '+escape(env[key])+'</p>').join("");
  }else if(path==="/terms"){
    title=t("Prepaid Pro terms","Bedingungen für den Pro-Zugang");
    body='<p>'+t("You buy a fixed term of One Platform Pro from ","Sie kaufen einen zeitlich befristeten Pro-Zugang bei ")+name+', '+address+'.</p><h2>'+t("Price and access","Preis und Zugang")+'</h2><p>'+t("The plan shows the full amount and currency before payment, including any applicable tax. The monthly equivalent helps you compare terms. You pay once for the full term. Pro includes job search, résumé tools, cover letters and interview preparation.","Vor der Zahlung sehen Sie Gesamtpreis einschließlich gegebenenfalls anfallender Steuern und Währung. Der monatliche Vergleichspreis dient der Orientierung. Sie zahlen einmal für die gesamte Laufzeit. Pro umfasst Jobsuche, Lebenslaufwerkzeuge, Anschreiben und Interviewvorbereitung.")+'</p><p>'+t("Access starts when payment is confirmed. An additional pass extends any time left. Your confirmation shows the expiry date. The pass expires automatically.","Der Zugang beginnt mit der Zahlungsbestätigung. Ein weiterer Pass verlängert eine laufende Laufzeit. Das Ablaufdatum steht in Ihrer Bestätigung. Der Zugang endet automatisch.")+'</p><h2>'+t("Withdrawal and refunds","Widerruf und Erstattung")+'</h2><p>'+t("If you are an EU consumer, you can withdraw from this service contract within 14 days of concluding it without giving a reason. Send a clear statement online, by email or by post to the seller above. Sending it before the deadline is sufficient. Include your name and identify the purchase.","Als Verbraucher in der EU können Sie diesen Dienstleistungsvertrag binnen 14 Tagen ab Vertragsschluss ohne Angabe von Gründen widerrufen. Senden Sie uns online, per E-Mail oder per Post an die oben genannte Anschrift eine eindeutige Erklärung. Die rechtzeitige Absendung genügt. Geben Sie Ihren Namen an und bezeichnen Sie den Kauf.")+'</p><p>'+t("For a valid withdrawal we reimburse payments within 14 days of receiving your declaration, using the original means of payment unless agreed otherwise, without a refund fee. Your mandatory rights, including rights for defective services and stronger local protections, continue to apply. For billing errors or refund requests, contact support with your order reference.","Bei wirksamem Widerruf erstatten wir Zahlungen binnen 14 Tagen nach Eingang Ihrer Erklärung über das ursprüngliche Zahlungsmittel, sofern nichts anderes vereinbart wurde, ohne Erstattungsgebühr. Ihre gesetzlichen Rechte, insbesondere bei Mängeln und weitergehenden örtlichen Schutzvorschriften, gelten fort. Bei Abrechnungsfehlern oder Erstattungsanfragen nennen Sie dem Support bitte Ihre Bestellreferenz.")+'</p><p><a href="/withdraw'+query+'">'+t("Withdraw from a contract","Vertrag widerrufen")+'</a> · '+addressLink+'</p><h2>'+t("Sample withdrawal statement","Muster-Widerrufserklärung")+'</h2><p>'+t("To the seller above: I withdraw from my contract for One Platform Pro. Date ordered, order reference, name, address, date. Sign if sent on paper.","An den oben genannten Anbieter: Hiermit widerrufe ich meinen Vertrag über One Platform Pro. Bestelldatum, Bestellreferenz, Name, Anschrift, Datum. Bei Mitteilung auf Papier bitte unterschreiben.")+'</p>';
    body+='<h2 id="job-data">'+t("Using job listings","Nutzung von Stellenanzeigen")+'</h2><p>'+t(
      "Use listings only for your own job search and applications. You must not resell, sublicense or redistribute job data, supply it as a dataset, feed or API, reconstruct a substantial part of a provider’s database, train models on the data or use it to build a competing job data product. These restrictions continue to apply to saved listings after your pass ends. You may send your own application documents to employers.",
      "Sie dürfen Stellenanzeigen nur für Ihre eigene Stellensuche und Ihre Bewerbungen nutzen. Sie dürfen Stellendaten weder weiterverkaufen noch unterlizenzieren, weiterverbreiten oder als Datensatz, Feed oder API bereitstellen. Sie dürfen damit keine wesentlichen Teile einer Anbieterdatenbank nachbilden, keine Modelle trainieren und kein konkurrierendes Produkt für Stellendaten entwickeln. Für gespeicherte Anzeigen gelten diese Einschränkungen auch nach Ablauf Ihres Zugangs. Ihre eigenen Bewerbungsunterlagen dürfen Sie an Arbeitgeber senden."
    )+'</p>';
  }else{
    title=t("Withdraw from a contract","Vertrag widerrufen");
    body=feedback?'<p role="status">'+escape(feedback)+'</p>':'<p>'+t("Identify the contract you want to withdraw from. We will email you a copy of your declaration and the time we received it.","Bitte bezeichnen Sie den Vertrag, den Sie widerrufen möchten. Wir bestätigen Ihnen den Inhalt und den Zeitpunkt des Eingangs per E-Mail.")+'</p><form method="post"><input type="hidden" name="token" value="'+escape(token)+'"><label>'+t("Your name","Ihr Name")+'<input required name="customer" autocomplete="name" maxlength="120"></label><label>'+t("Order reference or description of the contract","Bestellreferenz oder Bezeichnung des Vertrags")+'<input required name="contract" maxlength="180"></label><label>'+t("Confirmation email","E-Mail für die Bestätigung")+'<input required type="email" name="email" autocomplete="email" maxlength="254"></label><button>'+t("Confirm withdrawal","Widerruf bestätigen")+'</button></form>';
  }
  return '<!doctype html><html lang="'+lang+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' · One Platform</title><style>'+style+'</style><main><nav><a href="/">One Platform</a><a href="'+path+'?lang=de" lang="de">Deutsch</a><a href="'+path+'?lang=en" lang="en">English</a></nav><h1>'+title+'</h1>'+body+'<footer><a href="/impressum'+query+'">Impressum</a><a href="/terms'+query+'">'+t("Terms","Bedingungen")+'</a><a href="/withdraw'+query+'">'+t("Withdraw from a contract","Vertrag widerrufen")+'</a><a href="/privacy'+query+'">'+t("Privacy","Datenschutz")+'</a></footer></main></html>';
}

export async function deliverWithdrawal(env,row){
  const confirm=row.lang==="de";
  const received=new Date(row.received*1000).toISOString();
  const details=[row.customer,row.contract,row.email,(confirm?"Eingang":"Received")+" (UTC) "+received,"Reference "+row.id];
  for(const field of ["forwarded","acknowledged"]){
    if(row[field])continue;
    const to=field==="forwarded"?supportAddress:row.email;
    const subject=confirm?"Eingang Ihres Widerrufs":"Withdrawal declaration received";
    const state=await sendServiceMail(env,{to,id:"withdraw-"+field+"-"+row.id,message:serviceMessage({subject,language:row.lang,paragraphs:details})});
    if(["preview","accepted"].includes(state))await env.DB.prepare("UPDATE withdrawal_requests SET "+field+"=1 WHERE id=?").bind(row.id).run();
    else await alertOperator(env,"withdrawal_email_pending");
  }
}
