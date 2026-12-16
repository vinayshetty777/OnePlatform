import assert from "node:assert/strict";
import {test} from "node:test";
import {groupedEntries} from "../cv-entry-groups.mjs";

test("education dates can float above, below or beside the corresponding school",()=>{
  const north="St. Anne University", south="East Bay College";
  const degree="Masters in Social Science", earlier="Bachelors of Arts";
  const recent="Aug 2023–Present", past="Sep 2018 - Jun 2021";
  for(const rows of [
    [north,recent,degree,"Bruges, Belgium",past,south,earlier,"Bath, UK"],
    [north,degree,recent,"Bruges, Belgium",south,past,earlier,"Bath, UK"],
    [north+"    "+recent,degree,"Bruges, Belgium",south,earlier+"  "+past,"Bath, UK"],
    [degree+"    Bruges, Belgium",north+"    "+recent,earlier+"    Bath, UK",south+"    "+past],
    [recent,north,degree,"Bruges, Belgium",past,south,earlier,"Bath, UK"]
  ]){
    const result=groupedEntries("education",rows);
    assert.deepEqual(result?.items,[
      {school:north,degree,location:"Bruges, Belgium",start:"Aug 2023",end:"Present",details:""},
      {school:south,degree:earlier,location:"Bath, UK",start:"Sep 2018",end:"Jun 2021",details:""}
    ]);
  }
  assert.equal(groupedEntries("education",[north,"Physics",south,"Mathematics"]),null);
  assert.equal(groupedEntries("education",[north,degree,recent,past]),null);
});

test("detailed records preserve degree, institution, location and academic details",()=>{
  const result=groupedEntries("education",[
    "Technical Institute","B.Sc. Design","Basel, Switzerland","• First class honours",
    "Université des Arts","Master en sciences   août 2021 - juin 2023","Lyon, France","• Research grant"
  ]);
  assert.equal(result.items.length,2);
  assert.equal(result.items[0].details,"First class honours");
  assert.equal(result.items[1].school,"Université des Arts");
  assert.equal(result.items[1].start,"août 2021");
  assert.equal(result.items[1].details,"Research grant");
});

test("a trailing stack closes its own project and does not become the next title",()=>{
  const rows=[
    {line:"Book Search",links:["https://example.org/books"]},
    {line:"A catalog for readers"}, {line:"to find libraries."},
    {line:"Tech used: Rust,SQL"},
    {line:"Climate Viewer",gapBefore:true}, {line:"An archive of"}, {line:"local climate reports."},
    {line:"• Validated"}, {line:"survey results."}, {line:"Technologies used: R | GIS"}
  ];
  const {items}=groupedEntries("projects",rows);
  assert.deepEqual(items.map(item=>[item.name,item.description,item.link,item.bullets]),[
    ["Book Search","A catalog for readers to find libraries.","https://example.org/books | Rust, SQL",""],
    ["Climate Viewer","An archive of local climate reports.","R | GIS","Validated survey results."]
  ]);
  // Title-first and stack-first mixed formats belong to the existing generic parser.
  assert.equal(groupedEntries("projects",["Title","Tech stack: Go","• Built a service."]),null);
  assert.equal(groupedEntries("projects",["Title","Use case.","Tech stack: SQL","Open record"]),null);
});

test("two or more credential columns wrap vertically rather than becoming issuers",()=>{
  const {items}=groupedEntries("certifications",[
    "Sustainable building   Business writing   International law",
    "and construction   for the web   for beginners"
  ]);
  assert.deepEqual(items.map(i=>i.name),["Sustainable building and construction","Business writing for the web","International law for beginners"]);
  assert.ok(items.every(item=>!item.issuer&&!item.date));
  assert.equal(groupedEntries("certifications",["Audit credential   Institute of Finance","Writing   Media School"]),null);
  assert.equal(groupedEntries("certifications",["Audit credential   2021","Writing   2023"]),null);
});
