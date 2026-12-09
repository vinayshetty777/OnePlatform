import test from "node:test";
import assert from "node:assert/strict";
import {parseCv,importLines,resumeText,renderResumeHtml,postingAddress,buildResume} from "../studio-core.mjs";

const source=[
  ": : : Renée Müller","Analyst","renee@example.org","PRACTICAL WORK","Analyst, Example Systems","2022 - 2024",
  "• Built SQL reports and reduced reconciliation time by 25%.","• No experience with Kubernetes.",
  "Community contributions","Translated documentation for a Berlin library.","References","Robin Smith","robin@example.org"
].join("\n");
const lines=importLines(source);
const ref=(quote,part=quote)=>({line:lines.indexOf(quote),text:part});
const achievement=lines.find(line=>line.includes("reconciliation"));
const plan={blocks:[{line:3,type:"experience",heading:true},{line:8,type:"custom",heading:true}],
  name:ref("Renée Müller"),headline:ref("Analyst"),summary:ref(achievement),skills:[ref(achievement,"SQL")],
  additional:[{type:"achievements",evidence:ref(achievement)}]};

test("map source lines to sections and derive only missing, evidenced blocks",()=>{
  const cv=parseCv(source,plan);
  assert.equal(cv.personal.name,"Renée Müller");
  assert.match(cv.sections.find(s=>s.type==="experience").items[0].bullets,/reconciliation/);
  assert.match(cv.summary,/reconciliation/);
  assert.equal(cv.sections.find(s=>s.type==="skills").text,"SQL");
  assert.equal(cv.sections.find(s=>s.type==="achievements").text,achievement.slice(2));
  const extra=cv.sections.find(s=>s.title==="Community contributions");
  assert.match(extra.text,/Berlin library/);
  extra.visible=false;
  const {doc}=buildResume({cvText:source,reviewedCv:cv,jobText:"Operations Lead\nBuild rigorous SQL reports for client teams.",preserveAll:true,pages:1});
  assert.doesNotMatch(resumeText(doc),/Berlin library/);
  assert.doesNotMatch(doc.summary,/Operations Lead/);
});

test("discard fabricated quotes, negative skill evidence and a referee's identity",()=>{
  const cv=parseCv(source,{...plan,name:ref("Robin Smith"),summary:{line:6,text:"Led a global team."},
    skills:[ref("• No experience with Kubernetes.","Kubernetes"),{line:6,text:"Salesforce"}],
    additional:[{type:"certifications",evidence:{line:6,text:"Certified expert"}}]});
  assert.equal(cv.personal.name,"Renée Müller");
  assert.equal(cv.summary,"");
  assert.ok(!cv.sections.some(s=>s.type==="skills" || s.type==="certifications"));
});

test("print strips extraction debris and preserves real names, symbols and source data",()=>{
  const cv=parseCv(source,plan);
  cv.summary="**Built** C++ and C# tools for €25. \uE000\uFFFD";
  const html=renderResumeHtml(cv);
  assert.match(html,/Renée Müller/);
  assert.match(html,/C\+\+ and C# tools for €25/);
  assert.doesNotMatch(html,/\*\*|\uE000|\uFFFD/);
  assert.match(cv.summary,/\*\*Built\*\*/);
});

test("only attributed employer postal addresses populate the cover-letter recipient",()=>{
  assert.equal(postingAddress("Company: Beispiel GmbH\nFirmenanschrift: Marktstraße 18\n10115 Berlin"),"Marktstraße 18, 10115 Berlin");
  assert.equal(postingAddress("Company: Example Ltd\n14 King Street\nLondon SW1A 1AA"),"14 King Street, London SW1A 1AA");
  assert.equal(postingAddress("Company: Example Ltd\nLocation: Berlin\nCandidate address: 12 Sample Road"),"");
  assert.equal(postingAddress("Work remotely from Hamburg.\nSend your address: 14 King Street"),"");
});
