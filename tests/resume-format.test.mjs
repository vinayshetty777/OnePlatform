import assert from "node:assert/strict";
import {test} from "node:test";
import {emptyResume, migrateResume, newSection, renderResumeHtml, resumeDocxXml, centredBlocks,
  plainResumeForDownload, RESUME_TEMPLATES, buildResume, parseCv, retargetResume, competencyRows, importLines} from "../studio-core.mjs";

test("wrapped skill categories stay intact through import, ranking, retargeting and export",()=>{
  const lines=[
    "Cloud: Azure (Data Factory, ADLS Gen2), AWS,",
    "Docker, CI/CD, Git, Jenkins",
    "Languages, ML & AI: Python (production-grade, tested), SQL, Pandas, NumPy, Bash; Machine",
    "Learning (XGBoost, SHAP); Agentic AI (LangGraph, LangChain)",
    "Engineering: Data Quality &",
    "Validation Routines, Data Governance",
    "Dashboards",
    "Automation",
  ];
  const cvText=["Alex Example","alex@example.org","Core Competencies",...lines].join("\n");
  const first=importLines(cvText).indexOf(lines[0]);
  const expected=[lines.slice(0,2).join(" "),lines.slice(2,4).join(" "),lines[4]+" "+lines.slice(5).join(", ")];
  const skills=doc=>doc.sections.find(s=>s.type==="skills");
  const plan={entries:[{type:"skills",fields:[{first,last:first+lines.length-1,key:"text",quote:""}]}]};
  for(const reviewedCv of [parseCv(cvText),parseCv(cvText,plan)]){
    assert.deepEqual(skills(reviewedCv).text.split("\n"),expected);
    const {doc}=buildResume({cvText,reviewedCv,jobText:"Data Engineer\nDevelop dashboards and automation with SQL."});
    const next=retargetResume(doc,"Platform Engineer\nUse Docker, CI/CD and Jenkins.");
    for(const version of [doc,next]){
      assert.deepEqual(skills(version).text.split("\n").sort(),[...expected].sort());
      for(const {id} of RESUME_TEMPLATES){
        version.template=id;
        const html=renderResumeHtml(version);
        assert.equal((html.match(/<p><strong>/g)||[]).length,3,id);
        for(const row of expected){
          const escaped=row.replaceAll("&","&amp;");
          assert.ok(html.replace(/<\/?strong>/g,"").includes("<p>"+escaped+"</p>"),id+" "+row);
          assert.ok(resumeDocxXml(version).includes(escaped),id+" Word "+row);
          assert.ok(plainResumeForDownload(version).includes(row),id+" text "+row);
        }
      }
    }
  }
  const saved=draft();
  saved.sourceCv=cvText;
  saved.sections[0].text=[lines[4],lines[0],lines[2],lines[5],lines[7],lines[3],lines[6],lines[1]].join("\n");
  assert.deepEqual(skills(migrateResume(saved)).text.split("\n"),expected);
});

test("category separators follow the editor setting without splitting parentheses or category names",()=>{
  const text="Platforms: Azure (Functions, Storage), AWS,\nDocker\nGit\nLanguages, ML: Python | R";
  assert.deepEqual(competencyRows(text,"comma"),["Platforms: Azure (Functions, Storage), AWS, Docker, Git","Languages, ML: Python, R"]);
  assert.deepEqual(competencyRows(text,"bars"),["Platforms: Azure (Functions, Storage) | AWS | Docker | Git","Languages, ML: Python | R"]);
  assert.deepEqual(competencyRows("Skills:\nGit\nJenkins","comma"),["Skills: Git, Jenkins"]);
});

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
