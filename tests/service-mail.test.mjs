import test from "node:test";
import assert from "node:assert/strict";
import {authMailSettings} from "../scripts/configure-auth-mail.mjs";
import {senderAddress,sendServiceMail,serviceMessage} from "../service-mail.mjs";

test("Supabase account templates use the same sender and preserve verification links and codes",()=>{
  const settings=authMailSettings();
  assert.equal(settings.mailer_autoconfirm,false);
  assert.equal(settings.mailer_otp_exp,1800);
  assert.match(settings.mailer_templates_confirmation_content,/30 minutes/);
  assert.equal(settings.smtp_admin_email,senderAddress);
  assert.equal(settings.smtp_host,"smtp.resend.com");
  assert.equal(settings.smtp_sender_name,"One Platform");
  for(const kind of ["confirmation","email_change","recovery","invite","magic_link","reauthentication"]){
    const body=settings["mailer_templates_"+kind+"_content"];
    assert.ok(body.includes('lang="en"') && body.includes('lang="de"'));
    assert.ok(body.includes("mailto:support@oneplatformcareers.com"));
    assert.ok(body.includes(kind==="reauthentication"?"{{ .Token }}":kind==="confirmation"?'href="{{ .SiteURL }}/confirm-email#{{ .TokenHash }}"':'href="{{ .ConfirmationURL }}"'));
    assert.ok(settings["mailer_subjects_"+kind]);
  }
});

test("local mail sink stays offline with credentials present",async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>{calls++;return Response.json({});});
  const status=await sendServiceMail({LOCAL_CV_PREVIEW:true,PREVIEW_MAIL_SINK:true,RESEND_API_KEY:"fixture"},
    {to:"example@example.org",id:"preview",message:serviceMessage({subject:"Test",paragraphs:["Local only."]})});
  assert.equal(status,"preview");
  assert.equal(calls,0);
});
