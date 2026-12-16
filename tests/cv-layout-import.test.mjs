import test from "node:test";
import assert from "node:assert/strict";
import {parseCv,importLines,buildResume,renderResumeHtml,resumeDocxXml} from "../studio-core.mjs";
import {sectionUnits} from "../section-agent.mjs";

globalThis.location={search:""};
const word=(str,x,y,width=100,height=10)=>({str,transform:[height,0,0,height,x,y],width,height,fontName:"body"});

test("reconstruct tracked names from actual word breaks, never another font or an ambiguous run",async()=>{
  const {restorePdfSpacing}=await import("../studio-ui.mjs");
  const OPS={beginText:1,setFont:2,showText:3,moveText:4,endText:5};
  const ops={fnArray:[],argsArray:[]};
  const put=(name,args)=>{ops.fnArray.push(OPS[name]);ops.argsArray.push(args);};
  function show(text,font="body"){
    put("beginText");put("setFont",[font,12]);
    for(const unicode of text){put("showText",[[{unicode}]]);put("moveText",[7,0]);}
    put("endText");
  }
  show("HILL FIELD LABS");show("HILLFIELD LABS","title");show("ONE TWO");show("ON E TWO");
  const items=[word("H I L L F I E L D L A B S",10,70),word("O N E T W O",10,50),word("C | R | SQL",10,30)];
  assert.deepEqual(restorePdfSpacing(items,ops,OPS).map(i=>i.str),["HILL FIELD LABS",items[1].str,"C | R | SQL"]);
});

test("opposite contact column, dated heading and indented duty labels keep their hierarchy",async()=>{
  const {pdfPageText}=await import("../studio-ui.mjs");
  const text=pdfPageText([
    word("Profile",346,800,37),word("Robin Keller",26,786,220,28),
    word("Email:",340,785,28),word("robin@example.invalid",372,785,105),
    word("Employment History –",44,736,148),word("Mar 2019 - Dec 2022",426,735),
    word("LIGHT HOUSE:",44,717,77),word("SYSTEMS ANALYST",126,717,112),
    word("Service delivery",44,696),word("Prepared service reports with",62,681,260),
    word("the engineering group.",62,667),word("Internal training",44,649),
    word("Organized seminars for new staff.",62,633,235),
    word("Technical Skills",44,601),word("Systems: Unix, Linux",63,585),
    word("Languages: Ruby, Go",63,570),word("Frameworks: Rails",63,555)
  ].reverse(),[0,0,610,842],new Set(),[{subtype:"Link",url:"https://github.com/example",rect:[346,798,382,811]}]);
  const lines=importLines(text);
  const plan={name:{line:lines.indexOf("Service delivery:"),text:"Service delivery"},
    blocks:[{type:"summary",heading:false,line:lines.indexOf("LIGHT HOUSE: SYSTEMS ANALYST")},
      {type:"custom",heading:true,line:lines.indexOf("Internal training:")}]};
  for(const mapped of [null,plan]){
    const doc=parseCv(text,mapped);
    assert.equal(doc.personal.name,"Robin Keller");
    assert.equal(doc.personal.email,"robin@example.invalid");
    assert.equal(doc.personal.links,"https://github.com/example");
    assert.deepEqual(doc.sections.map(s=>s.type),["experience","skills"]);
    const [work,skills]=doc.sections;
    const job=work.items[0];
    assert.deepEqual([job.company,job.title,job.start,job.end],["LIGHT HOUSE","SYSTEMS ANALYST","Mar 2019","Dec 2022"]);
    const units=sectionUnits("experience",work.items,"en");
    assert.deepEqual(units.map(u=>u.source),["Prepared service reports with the engineering group.","Organized seminars for new staff."]);
    assert.match(units[1].context,/Internal training/);
    assert.match(skills.text,/Languages: Ruby, Go/);
    assert.match(skills.text,/Frameworks: Rails/);
    assert.match(renderResumeHtml(doc),/<strong>Service delivery:<\/strong>/);
  }
});

test("mapped projects and role dates cannot swallow a neighboring entry",()=>{
  const text=["Kai Wood","kai@example.invalid","WORK HISTORY",
    "Analyst, North | 2023 - 2025","• Wrote daily reports for library staff.",
    "Developer, South | 2020 - 2022","• Built a public archive for the research team.",
    "PROJECTS","Library Portal","An archive of library resources.","Tech used: Java, HTML",
    "Borrowing Desk","A service for library loans.","Tools used: Python, SQL",
    "Academic Qualifications","City College","Bachelor of Science","2016 - 2020"].join("\n");
  const plan={blocks:[{line:11,type:"custom",heading:true}],entries:[{type:"experience",fields:[
    {key:"title",first:3,last:3,quote:""},{key:"bullets",first:4,last:6,quote:""}
  ]}]};
  const parsed=parseCv(text,plan);
  const {doc}=buildResume({cvText:text,reviewedCv:parsed,preserveAll:true,jobText:"Developer\nBuild lending software."});
  const [work,projects,education]=doc.sections;
  assert.deepEqual(work.items.map(i=>i.title),["Analyst","Developer"]);
  assert.deepEqual(projects.items.map(i=>[i.name,i.link]),[["Library Portal","Java, HTML"],["Borrowing Desk","Python, SQL"]]);
  assert.equal(education.items[0].school,"City College");
  for(const content of [renderResumeHtml(doc),resumeDocxXml(doc)]){
    const value=content.toLowerCase();
    assert.ok(value.includes("library portal") && value.indexOf("library portal")<value.indexOf("java"));
    assert.ok(value.indexOf("java")<value.indexOf("borrowing desk"));
  }
});

test("inline headings, unusual job titles and role labels retain their owners",()=>{
  const cv=parseCv(["Jordan Lane   jordan@example.invalid","Professional Journey:",
    "Marketing Coordinator","Example Ltd, Oslo | Mar 2018 - Jun 2021","",
    "Key Contributions:","• Organized exhibitions.","Technical Skills: Data analysis, Writing",
    "Languages: Norwegian C2, English B2"].join("\n"));
  assert.equal(cv.personal.name,"Jordan Lane");
  assert.deepEqual(cv.sections.map(s=>s.type),["experience","skills","languages"]);
  assert.equal(cv.sections[0].items[0].company,"Example Ltd");
  assert.match(cv.sections[0].items[0].bullets,/Key Contributions:\nOrganized exhibitions/);
});

test("letter-spaced translated and compound headings also keep attached dates",()=>{
  for(const heading of ["Employment History","Professional Background","Work Experience","Berufserfahrung","Expérience professionnelle"]){
    const value=heading.toUpperCase().split("").join(" ");
    const doc=parseCv(["Kim Example","kim@example.invalid",value+" -   2020 - 2022",
      "North Labs: Quality Engineer","• Ran data checks.","Skills: Reporting"].join("\n"));
    assert.deepEqual(doc.sections.map(s=>s.type),["experience","skills"],heading);
    const [item]=doc.sections[0].items;
    assert.deepEqual([item.title,item.company,item.start,item.end],["Quality Engineer","North Labs","2020","2022"],heading);
  }
});
