import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {maintenance} from "../privacy-mail.mjs";
import {legalPage} from "../legal-pages.mjs";

const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
function fixture(t){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  // Load the real privacy tables without triggers on unrelated project tables.
  db.exec(source("drizzle/0016_privacy_activity.sql").split("CREATE TRIGGER")[0]);
  const DB={
    prepare:q=>({bind:(...args)=>({
      first:()=>db.prepare(q).get(...args),
      all:()=>({results:db.prepare(q).all(...args)}),
      run:()=>db.prepare(q).run(...args)
    })}),
    batch:ops=>ops.map(op=>op.run())
  };
  const enqueue=(id,{event="signin",age=0,due=0}={})=>db.prepare(
    "INSERT INTO privacy_mail(id,event,language,recipient,details,created,next_attempt) VALUES(?,?,'en','synthetic@example.test','private',unixepoch()-?,?)"
  ).run(id,event,age,due);
  return {db,enqueue,env:{DB,LOCAL_CV_PREVIEW:true,PREVIEW_MAIL_SINK:true},row:id=>db.prepare("SELECT * FROM privacy_mail WHERE id=?").get(id)};
}

test("both sets of terms restrict job data reuse and disclose the conditional US processing route",()=>{
  for(const de of [true,false]){
    const terms=legalPage("/terms",{},de);
    assert.match(terms,de?/weiterverkaufen.*Datensatz, Feed oder API.*konkurrierendes Produkt/:/resell.*dataset, feed or API.*competing job data product/);
    const notice=source(de?"privacy-de.html":"privacy-en.html");
    assert.doesNotMatch(notice,/Cloudflare Email Routing/);
    assert.match(notice,/Google Workspace/);
    assert.match(notice,de?/Supportanfragen 90 Tage/:/support conversations for removal 90 days/);
    assert.match(notice,de?/sechs Monate.*JSearch.*ein Jahr/:/six months.*JSearch.*one year/);
    assert.match(notice,/https:\/\/www\.openwebninja\.com\/dpa/);
    assert.match(notice,/TheirStack.*theirstack\.com\/en\/docs\/legal\/subprocessors.*US.*theirstack\.com\/en\/docs\/legal\/dpa/);
  }
});

test("the public privacy notices distinguish queue expiry, partial masking and the receipt retry period",()=>{
  const en=source("privacy-en.html"),de=source("privacy-de.html");
  assert.match(en,/five-minute expiry/);
  assert.match(en,/partial protection/);
  assert.match(en,/seven-day retry window/);
  assert.match(de,/Ablaufzeit von fünf Minuten/);
  assert.match(de,/Schutz ist unvollständig/);
  assert.match(de,/siebentägigen Wiederholungsfrist/);
});

test("mail expiration and activity retention still run without mail credentials",async t=>{
  const {db,env,enqueue,row}=fixture(t);
  enqueue("recent",{age:86000});
  enqueue("expired",{age:86400});
  enqueue("old",{age:604800});
  db.exec("INSERT INTO privacy_activity(account_key,event,occurred) VALUES ('a','old',unixepoch()-7776000),('a','current',unixepoch()-7700000)");
  await maintenance({DB:env.DB});
  assert.equal(row("recent").state,"queued");
  assert.equal(row("expired").state,"expired");
  assert.equal(row("expired").recipient,null);
  assert.equal(row("expired").details,"");
  assert.equal(row("old"),undefined);
  assert.deepEqual(db.prepare("SELECT event FROM privacy_activity").all().map(r=>r.event),["current"]);
});

test("one malformed mail cannot block expiration or delivery of the next message and alerts contain no personal data",async t=>{
  const {env,enqueue,row}=fixture(t);
  const logs=t.mock.method(console,"warn",()=>{});
  enqueue("expired",{age:86400});
  enqueue("bad",{age:200,event:"unrecognized"});
  enqueue("good");
  await maintenance(env);
  assert.equal(row("expired").recipient,null);
  assert.equal(row("bad").state,"queued");
  assert.ok(row("bad").next_attempt>0);
  assert.equal(row("good").state,"preview");
  assert.equal(row("good").recipient,null);
  assert.equal(logs.mock.calls.length,1);
  assert.deepEqual(JSON.parse(logs.mock.calls[0].arguments[0]),{service:"one-platform",event:"privacy_mail_retry_failed"});
});

test("a full batch of retries does not starve newer due mail",async t=>{
  const {env,enqueue,row}=fixture(t);
  for(let i=0;i<8;i++)enqueue("old"+i,{age:900,due:100});
  enqueue("new",{age:800,due:50});
  await maintenance(env);
  assert.equal(row("new").state,"preview");
  await maintenance(env);
  for(let i=0;i<8;i++)assert.equal(row("old"+i).state,"preview");
});

test("both privacy notices route signed-in choices and signed-out requests and explain automatic search",()=>{
  for(const [lang,automatic,controls] of [["en","disable automatic searches","clear these suggestions"],["de","automatische Suche ausschalten","Vorschläge löschen"]]){
    const html=source("privacy-"+lang+".html");
    for(const text of [automatic,controls,'href="/profile#settings"','href="/support?topic=privacy"','href="#regional-rights"','id="regional-rights"',"Careerjet","IP","mailto:support@oneplatformcareers.com","ico.org.uk","oag.ca.gov","meity.gov.in","oaic.gov.au","edpb.europa.eu"]){
      assert.ok(html.includes(text),lang+" is missing "+text);
    }
  }
});
