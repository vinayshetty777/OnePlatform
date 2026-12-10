import assert from "node:assert/strict";
import {test} from "node:test";
import {emptyResume, migrateResume, newSection, renderResumeHtml, resumeDocxXml, centredBlocks,
  plainResumeForDownload, RESUME_TEMPLATES} from "../studio-core.mjs";

function draft() {
  const doc = emptyResume();
  doc.personal = {...doc.personal, name:"• Anne-Marie", headline:"▪ QA Engineer", email:"test@example.org", location:"Berlin"};
  doc.summary = "• Tests SQL tools.\n- Reviews C++ integrations.";
  doc.sections = [{...newSection("skills"), title:"Skills", text:"SQL (DDL, DML), C++ | .NET\nTools: Git, CI/CD"}];
  return doc;
}

test("legacy default heading migrates and an edited heading and the original source survive", () => {
  const original=draft(), migrated=migrateResume(original);
  assert.equal(migrated.sections[0].title,"Core Competencies");
  original.sections[0].title="Engineering toolkit";
  assert.equal(migrateResume(original).sections[0].title,"Engineering toolkit");
  original.settings.font="Arial;background:url(example.invalid)";
  assert.equal(migrateResume(original).settings.font,"");
  assert.doesNotMatch(renderResumeHtml(original),/background:url/);
  assert.equal(original.personal.name,"• Anne-Marie");
});

test("all templates keep the masthead and summary unbulleted in each competency format", () => {
  const doc=draft();
  doc.settings.font="Georgia";
  for (const {id} of RESUME_TEMPLATES) for (const format of ["bullets","comma","bars","lines"]) {
    doc.template=id;
    doc.settings.competencyFormat=format;
    const html=renderResumeHtml(doc), plain=html.replace(/<[^>]+>/g,"");
    assert.match(html,/font-family:'Georgia',serif/);
    assert.match(html,/<h1>Anne-Marie<\/h1>/);
    assert.doesNotMatch(html,/<header[^>]*>[\s\S]*?[•▪]/);
    assert.match(plain,/Tests SQL tools\. Reviews C\+\+ integrations\./);
    assert.doesNotMatch(html,/<h2>Summary<\/h2><ul/);
    assert.match(html,/<h2>Core Competencies<\/h2>/);
    const xml=resumeDocxXml(doc);
    assert.doesNotMatch(xml,/• Anne|▪ QA|• Tests/);
    assert.match(xml,/Tests SQL tools\. Reviews C\+\+ integrations\./);
    const rows=["SQL (DDL, DML)","C++",".NET","Tools: Git, CI/CD"];
    const blocks=centredBlocks(doc).blocks;
    const skillBlocks=blocks.slice(blocks.findIndex(b=>b.runs[0]?.text==="CORE COMPETENCIES")+1);
    const text=plainResumeForDownload(doc);
    const line=rows.join(format==="bars"?" | ":", ");
    assert.ok(plain.includes(line) && xml.includes(line) && text.includes(line));
    assert.deepEqual(skillBlocks.map(b=>b.runs[0].text),[line]);
    assert.doesNotMatch(html,/<li>/);
    assert.doesNotMatch(xml,/<w:numPr>/);
    if(format==="lines" || format==="bullets")assert.equal(migrateResume(doc).settings.competencyFormat,"comma");
  }
});
