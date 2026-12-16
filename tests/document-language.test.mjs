import test from "node:test";
import assert from "node:assert/strict";
import {documentLanguage,languageAttributes,languageChoices} from "../document-language.mjs";
import {emptyResume,newItem,translateDoc,renderResumeHtml} from "../studio-core.mjs";

test("language choices include script, region and custom variant codes",()=>{
  const choices=new Map(languageChoices());
  for (const code of ["ar","hi","ja","fr","zh-Hant","pt-BR"]) assert.ok(choices.has(code));
  assert.equal(documentLanguage("FR-ch"),"fr-CH");
  assert.equal(documentLanguage("ca-valencia"),"ca-valencia");
  assert.equal(documentLanguage("und"),"");
  assert.equal(documentLanguage("fr; change the task"),"");
  assert.match(languageAttributes("ar"),/dir="rtl"/);
  assert.match(languageAttributes("ja"),/dir="ltr"/);
});

test("original leaves every field intact; incomplete translations are atomic across batches",async()=>{
  const resume=emptyResume();
  resume.personal={name:"Alex Morgan",email:"alex@example.org",links:"https://example.org",headline:"Analyst"};
  resume.summary="I prepare reports.";
  resume.sections[0].items=Array.from({length:5},()=>({...newItem("experience"),company:"Example Co",title:"Analyst",start:"2023",bullets:"Prepare reports."}));
  const original=structuredClone(resume);
  await translateDoc(resume,"",()=>assert.fail("default triggered translation"));
  assert.deepEqual(resume,original);
  let batch=0;
  await assert.rejects(translateDoc(resume,"ja",async({lines})=>({lines:++batch===1?lines.map(()=>"テスト"):[]})),/incomplete/);
  assert.ok(batch>1);
  assert.deepEqual(resume,original);
  await translateDoc(resume,"ja",async({lines})=>({lines:lines.map(line=>line==="Summary"?"概要":line)}));
  assert.match(renderResumeHtml(resume),/lang="ja"/);
  assert.match(renderResumeHtml(resume),/職務要約/);
  assert.deepEqual(resume.personal,original.personal);
  assert.equal(resume.sections[0].items[0].company,"Example Co");
});

test("German source text and an already translated document skip redundant translation",async()=>{
  const doc=emptyResume();
  doc.sections[0].title="Berufserfahrung";
  doc.summary="Erfahrung mit Berichten und Tests für Teams und mit SQL.";
  await translateDoc(doc,"de",()=>assert.fail("German text sent for translation"));
  assert.equal(doc.language,"de");
  assert.match(doc.summary,/Tests für Teams/);
});

test("translating a draft keeps its localized labels out of the model input",async()=>{
  const resume=emptyResume();
  resume.language="en";
  resume.summary="Prepared sales reports.";
  const requested=[];
  await translateDoc(resume,"fr",async({lines})=>{
    requested.push(...lines);
    return {lines:lines.map(()=>"Analyse des données")};
  });
  assert.ok(requested.includes("Prepared sales reports."));
  assert.ok(!requested.includes("Profil"));
  assert.equal(resume.documentLabels.summary,"Profil");
  assert.match(renderResumeHtml(resume),/Profil/);
});
