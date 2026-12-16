import {test} from "node:test";
import assert from "node:assert/strict";
import {strFromU8,unzipSync} from "fflate";
import {
  RESUME_TEMPLATES, COVER_TEMPLATES, emptyResume, emptyCover, migrateResume, migrateCover,
  renderResumeHtml, renderCoverHtml, resumeDocx, coverDocx, resumeText
} from "../studio-core.mjs";

const originals=["centred","left","split","folio","ledger","studio","axis","classic","modern","sidebar","minimal","executive","compact"];
const letters=["folio","ledger","studio","axis","classic","modern","minimal","executive"];
const ids=list=>list.map(t=>t.id);
const pairs=RESUME_TEMPLATES.filter(t=>t.ats);
test("The existing catalogues and defaults precede 15 unique matching pairs",()=>{
  assert.deepEqual(ids(RESUME_TEMPLATES),[...originals,...ids(pairs)]);
  assert.deepEqual(ids(COVER_TEMPLATES),[...letters,...ids(pairs)]);
  assert.equal(pairs.length,15);
  for(const templates of [RESUME_TEMPLATES,COVER_TEMPLATES]){
    assert.equal(new Set(ids(templates)).size,templates.length);
    assert.deepEqual(ids(templates.filter(t=>t.portrait)),letters.slice(0,4));
  }
  assert.equal(emptyResume().template,"centred");
  assert.equal(emptyCover().template,"classic");
  for(const template of originals)assert.doesNotMatch(renderResumeHtml({...emptyResume(),template}),/ats-pair/);
  for(const template of letters)assert.doesNotMatch(renderCoverHtml({...emptyCover(),template}),/ats-pair/);
});

function checkText(xml,parts){
  let start=0;
  for(const part of parts){
    const idx=xml.indexOf(part,start);
    assert.ok(idx>=0,"Missing or out of sequence: "+part);
    start=idx+part.length;
  }
}
function unpack(bytes){
  const files=unzipSync(new Uint8Array(bytes));
  const xml=strFromU8(files["word/document.xml"]);
  assert.doesNotMatch(xml,/<w:(tbl|txbxContent|drawing|headerReference)\b/);
  assert.match(xml,/<w:pgSz w:w="12240"/);
  return xml;
}
test("Each paired design preserves the original fields, reading order, RTL, font choice and Word headings",()=>{
  const header={name:"Robin King",headline:"Data Analyst",email:"robin@example.com",location:"Berlin"};
  const doc=emptyResume();
  doc.settings.paper="letter";
  doc.settings.font="Verdana";
  Object.assign(doc.personal,header);
  doc.summary="Analyst specialising in reporting.";
  doc.sections[0].items=[{title:"Analyst",company:"Northwind",bullets:"Built weekly forecasts."}];
  doc.sections[1].items=[{degree:"MSc Statistics",school:"City College"}];
  doc.sections[2].text="SQL, Python";
  const resume=migrateResume(doc), letter=migrateCover({...emptyCover(),sender:header,settings:{paper:"letter"},
    recipient:{name:"Maya Lee",company:"Eastwood"},job:{role:"Product Analyst"},paragraphs:["First paragraph.","Second paragraph."]});
  const first=[header.name,header.headline,header.email];
  const layouts=new Set(), letterLayouts=new Set();
  for(const {id} of pairs){
    const cv=migrateResume({...resume,template:id}), cover=migrateCover({...letter,template:id});
    assert.equal(cv.template,id);
    assert.equal(cover.template,id);
    assert.equal(resumeText(cv),resumeText(resume));
    for(const [html,bytes,terms,isCV] of [
      [renderResumeHtml(cv),resumeDocx(cv),[...first,cv.summary,"Northwind","Built weekly forecasts.","Education","SQL"],true],
      [renderCoverHtml(cover),coverDocx(cover),[...first,"Maya Lee","Eastwood","Application for Product Analyst",...cover.paragraphs,cover.closing,header.name],false]
    ]){
      assert.ok(html.includes("tpl-"+id+" ats-pair"));
      assert.doesNotMatch(html,/<aside|<table|class="cols"/);
      checkText(html,terms);
      const xml=unpack(bytes);
      assert.match(xml,/w:pStyle w:val="Heading1"/);
      checkText(xml,terms);
      if(isCV)assert.match(xml,/w:ascii="Verdana"/);
      (isCV?layouts:letterLayouts).add(xml);
    }
    assert.match(renderResumeHtml({...cv,language:"ar"}),/dir="rtl"/);
    assert.match(unpack(coverDocx({...cover,language:"ar"})),/<w:bidi\/>/);
  }
  assert.equal(layouts.size,15);
  assert.equal(letterLayouts.size,15);
});
