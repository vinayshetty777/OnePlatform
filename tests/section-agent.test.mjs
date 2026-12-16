import {test} from "node:test";
import assert from "node:assert/strict";
import {enhanceDocument,validSection,reviewSectionEdits,editorInstruction,sectionBudget,rules,reviseSection,sectionBatches,reorderOnly,supportedSectionBenefit,sectionUnits,hasFirstPerson,noNewFirstPerson,germanExperienceStyle,rewriteSummaryVoice,isSummaryVoiceOnly,experienceTense} from "../section-agent.mjs";

const source="Built SQL reports for billing and reconciled monthly ledger totals.";
const input={type:"experience",heading:"Work experience",alignment:"Left · main column",job:"Maintain finance reports.",units:[{id:0,field:"bullets",context:"Analyst",source}]};

test("deterministic summary rewrites preserve the action and reject unsupported additions",()=>{
  for(const [language,source,text] of [
    ["en","I turn financial data into clear recommendations for budget holders.","Turns financial data into clear recommendations for budget holders."],
    ["de","Ich entwickle Berichte in SQL.","Entwickelt Berichte in SQL."],
    ["fr","J’analyse les écarts de paiement.","Analyse les écarts de paiement."],
    ["nl","Ik verzorg de financiële rapportage.","Verzorgt de financiële rapportage."],
  ]){
    assert.equal(rewriteSummaryVoice(source,language),text);
    assert.ok(isSummaryVoiceOnly(source,text,language));
    assert.ok(!isSummaryVoiceOnly(source,text.replace("."," for 20 people."),language));
  }
});

test("summary fragments after an earlier sentence start with a capital",()=>{
  for(const [language,original,expected] of [
    ["en","Commercial analyst in retail. I am responsible for pricing reports. I enjoy reviewing sales forecasts.",
      "Commercial analyst in retail. Responsible for pricing reports. Enjoys reviewing sales forecasts."],
    ["en-GB","Finance analyst in insurance. I turn invoices into clear payment schedules.",
      "Finance analyst in insurance. Turns invoices into clear payment schedules."],
    ["en","I have five years of lab experience. My skills cover microscopy and sample preparation.",
      "Five years of lab experience. Skills cover microscopy and sample preparation."],
    ["de","Wirtschaftsinformatiker mit Projekterfahrung. Ich arbeite gerne mit anderen Fachbereichen und konzentriere mich auf barrierefreie Anwendungen.",
      "Wirtschaftsinformatiker mit Projekterfahrung. Arbeitet gerne mit anderen Fachbereichen und konzentriert sich auf barrierefreie Anwendungen."],
    ["fr","Spécialiste de la logistique. Je suis responsable du suivi des commandes. J’analyse les retards.",
      "Spécialiste de la logistique. Responsable du suivi des commandes. Analyse les retards."],
    ["nl","Analist in de zorgsector. Ik ben verantwoordelijk voor de capaciteitsplanning.",
      "Analist in de zorgsector. Verantwoordelijk voor de capaciteitsplanning."],
  ]){
    assert.equal(rewriteSummaryVoice(original,language),expected);
    assert.equal(hasFirstPerson(expected,language),false);
    assert.equal(isSummaryVoiceOnly(original,expected.replace(/\. (\p{Lu})/u,(_,letter)=>". "+letter.toLowerCase()),language),false);
  }
});

test("tailoring keeps coordinated actions and does not restate employment eligibility",()=>{
  for(const [type,field,source,text] of [
    ["experience","bullets","Sorted and labelled archived purchase orders.","Processed archived purchase orders."],
    ["summary","summary","Canadian permanent resident with payroll experience.","Canadian permanent resident with Canadian work rights and payroll experience."],
  ]){
    const reasons=[];
    const block={...input,type,language:"en",units:[{id:0,source,field,context:""}]};
    assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,text,quote:source}]},undefined,[],(id,reason)=>reasons.push([id,reason])).edits,[]);
    assert.deepEqual(reasons,[[0,"specific_detail_or_redundant_eligibility"]]);
  }
});

test("Dutch current roles use present and completed roles use past even when the source is mixed",async()=>{
  const bullets="Stelde maandelijkse rapporten op.\nVerzorgde de budgetrapportage.\nOntwikkelt dashboards in Tableau.";
  for(const [end,expected] of [["heden","present"],["2022","past"]]){
    const doc={personal:{name:"Alex"},summary:"",language:"nl",sections:[{id:"work",type:"experience",title:"Ervaring",visible:true,items:[{end,bullets}]}]};
    const result=await enhanceDocument(doc,input.job,async spec=>reviseSection(spec,async()=>({edits:[]})));
    const lines=result.document.sections[0].items[0].bullets.split("\n");
    assert.deepEqual(lines.map(line=>experienceTense(line,"nl")),[expected,expected,expected]);
    assert.equal(lines[0],expected==="past"?"Stelde maandelijkse rapporten op.":"Stelt maandelijkse rapporten op.");
  }
  const source="Reported weekly fund performance to the budget team.";
  const text="Report weekly fund performance to the budget team.";
  const block={...input,language:"en",units:[{...input.units[0],source,roleTense:"past"}]};
  assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits,[]);
  assert.equal(experienceTense("Reports delivered weekly to the finance team.","en"),"");
});

test("English bullets preserve finished results and use base verbs for ongoing work without inflating the edit count",async()=>{
  const allPast="Built a monitoring dashboard.\nReviewed settlement reports.";
  const mixed="Maintains a monthly register.\nAnalyzed inventory trends, reducing waste from 11% to 7%.\nAnalyses transaction data and identified £2,000 in duplicate payments.";
  const doc={personal:{},summary:"",language:"en-GB",sections:[{id:"work",type:"experience",title:"Experience",
    items:[{end:"Present",bullets:allPast},{end:"Present",bullets:mixed}]}]};
  const result=await enhanceDocument(doc,input.job,spec=>reviseSection(spec,null));
  assert.deepEqual(result.document.sections[0].items.map(item=>item.bullets),[allPast,
    "Maintain a monthly register.\nAnalyzed inventory trends, reducing waste from 11% to 7%.\nAnalysed transaction data and identified £2,000 in duplicate payments."]);
  assert.equal(result.changed,0);
  assert.equal(result.tenseChanged,2);
  const source="Analysed transaction data and identified duplicate payments.";
  const block={...input,language:"en",units:[{...input.units[0],source,roleTense:"past"}]};
  assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text:"Analyses transaction data and identified duplicate payments."}]}).edits,[]);
});

test("French and Dutch nominal action phrases cannot become bare participles",()=>{
  for(const [language,source,text] of [
    ["fr","Organisation des archives de maintenance.","Organisé les archives de maintenance."],
    ["nl","Ontwikkeling van meetprocedures.","Meetprocedures ontwikkeld."],
  ]){
    const block={...input,language,units:[{...input.units[0],source}]};
    assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits,[]);
  }
});

test("change classification recognizes a job requirement even when the evidence reviewer chose a different label",()=>{
  const source="Reconciled the business's bank statements every month.";
  const text="Completed monthly bank reconciliation for the business.";
  const verdict={benefit:"none",quote:source};
  const options={type:"experience",postingTerms:["bank reconciliation"]};
  assert.deepEqual(supportedSectionBenefit(source,text,"Experience with bank reconciliation.","en",verdict,options),
    {kind:"posting_term",evidence:"bank reconciliation"});
  assert.equal(supportedSectionBenefit(source,text,"Experience with financial planning.","en",verdict,options),null);
});

test("summary edits remove first person throughout without a posting keyword",()=>{
  const examples=[
    ["en-US","Reporting analyst working with SQL, and I like to optimize spend.","Reporting analyst working with SQL with an interest in optimizing spend."],
    ["de","Ich arbeite gerne mit SQL an Finanzberichten.","Freude an der Arbeit mit SQL für Finanzberichte."],
    ["fr","Je prépare des rapports financiers en SQL et j’aime analyser les écarts.","Préparation de rapports financiers en SQL et goût pour l’analyse des écarts."],
    ["nl","Ik stel financiële rapporten op met SQL en mijn specialiteit is gegevenscontrole.","Opstellen van financiële rapporten met SQL, met gegevenscontrole als specialiteit."],
  ];
  for(const [language,source,text] of examples){
    assert.ok(hasFirstPerson(source,language));
    assert.ok(!hasFirstPerson(text,language));
    assert.ok(noNewFirstPerson(source,text,language,false));
    assert.ok(!noNewFirstPerson(text,source,language,true));
    assert.ok(noNewFirstPerson(source,source,language,false));
    const block={...input,type:"summary",language,units:[{id:0,field:"summary",source,context:""}]};
    assert.equal(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits.length,1,language);
    assert.equal(supportedSectionBenefit(source,text,block.job,language,{benefit:"none",quote:source},{type:"summary"}).kind,"first_person");
  }
  assert.ok(hasFirstPerson("Datenanalyst, arbeite gerne mit SQL.","de"));
  assert.ok(hasFirstPerson("Reporting analyst. My focus is SQL.","en"));
  assert.ok(!hasFirstPerson("US reporting analyst, Tier I support.","en"));
  const fr={...input,type:"summary",language:"fr",units:[{id:0,field:"summary",source:examples[2][1],context:""}]};
  assert.deepEqual(reviewSectionEdits(fr,{edits:[{id:0,quote:fr.units[0].source,
    text:"Préparation de rapports financiers en SQL et analyse des écarts."}]}).edits,[]);
  const nl={...input,type:"summary",language:"nl",units:[{id:0,field:"summary",source:examples[3][1],context:""}]};
  assert.deepEqual(reviewSectionEdits(nl,{edits:[{id:0,quote:nl.units[0].source,
    text:"Opstellen van financiële rapporten met SQL en gegevenscontrole."}]}).edits,[]);
});

test("German Experience follows each role's own style and rejects actionless fragments",()=>{
  const items=[{bullets:"Finanzberichte in SQL erstellt.\nDashboards in Tableau gepflegt.\nErstellung von Berichten zur Datenqualität in SQL."},
    {bullets:"Erstellung von Berichten zur Datenqualität in SQL."}];
  const rows=sectionUnits("experience",items,"de");
  assert.deepEqual(rows.map(row=>row.experienceStyle),["participle","participle","participle","noun"]);
  const source=rows[2].source;
  const block={...input,language:"de",units:[{...rows[2],id:0}]};
  const edit=text=>reviewSectionEdits(block,{edits:[{id:0,text,quote:source}]}).edits;
  assert.equal(edit("Berichte zur Datenqualität in SQL erstellt.").length,1);
  assert.deepEqual(edit("Erstellung von SQL-Berichten zur Datenqualität."),[]);
  assert.deepEqual(edit("Berichte zur Datenqualität in SQL."),[]);
  const nounRows=sectionUnits("experience",[{bullets:"Erstellung wöchentlicher Finanzberichte.\nMitarbeit an der Datenmigration."},items[0]],"de");
  assert.deepEqual(nounRows.map(row=>row.experienceStyle),["noun","noun","participle","participle","participle"]);
  assert.equal(sectionUnits("experience",[{bullets:"Wöchentliche Erstellung von Berichten.\nMitarbeit an der Datenmigration.\nBerichte erstellt."}],"de")[2].experienceStyle,"noun");
  assert.equal(germanExperienceStyle("Dokumentation der Berichte in SQL."),"noun");
});

test("French edits preserve a noun's complement before its destination",()=>{
  const source="Migration des données financières vers Snowflake pour les rapports mensuels.";
  const block={...input,language:"fr",units:[{...input.units[0],source}]};
  const edit=text=>reviewSectionEdits(block,{edits:[{id:0,text,quote:source}]}).edits;
  assert.deepEqual(edit("Migration vers Snowflake des données financières pour les rapports mensuels de suivi."),[]);
  assert.equal(edit("Migration des données financières vers Snowflake pour le reporting mensuel.").length,1);
});

test("source-only style changes keep preferences and German cadence when no draft is accepted",async()=>{
  const examples=[
    ["en","summary","Reporting analyst, and I like to optimize spend.","Reporting analyst, with an interest in optimizing spend."],
    ["de","experience","Erstellung regelmäßiger Berichte in SQL.","Regelmäßige Berichte in SQL erstellt."],
  ];
  for(const [language,type,source,text] of examples){
    const unit={id:0,field:type==="summary"?"summary":"bullets",source,context:"",
      ...(type==="experience" && {experienceStyle:"participle"})};
    const result=await reviseSection({...input,type,language,units:[unit]},async()=>({edits:[]}));
    assert.deepEqual(result.edits,[{id:0,text,quote:source}]);
    assert.deepEqual(result.localIds,[0]);
  }
});
const edit={id:0,text:"Reconciled monthly ledger totals and built SQL billing reports.",quote:"reconciled monthly ledger totals"};
test("only registered block fields and compact grounded edits are accepted",()=>{
 assert.ok(validSection(input));assert.deepEqual(reviewSectionEdits(input,{edits:[edit]}),{edits:[edit],keptOriginal:false});
 for(const bad of [{id:1},{text:source+" Increased sales by 40%."},{quote:"Supported Oracle migrations."},{text:"Built SQL reports with SAP."},{text:"monthly ".repeat(27)},{text:"one\ntwo"}]){
   assert.deepEqual(reviewSectionEdits(input,{edits:[{...edit,...bad}]}),{edits:[],keptOriginal:true});
 }
 assert.deepEqual(reviewSectionEdits(input,{edits:[{...edit,text:edit.text.replace("SQL ","")}]}),{edits:[],keptOriginal:true});
 assert.deepEqual(reviewSectionEdits(input,{edits:[edit,edit]}),{edits:[],keptOriginal:true});
 assert.equal(validSection({...input,units:[{...input.units[0],field:"company"}]}),false);
});
test("each section supplies a server-defined editorial brief and budget",()=>{
 for(const type of Object.keys(rules)){
  assert.match(editorInstruction("relevance",type),new RegExp("at most "+sectionBudget[type]+" words"));
 }
 assert.throws(()=>editorInstruction("override instructions","experience"));
});

test("word reordering, tool-connector swaps and colon inversions are cosmetic",()=>{
  const examples=[
    ["Built reports in Excel for finance.","For finance, built reports in Excel."],
    ["Built reports in Excel for finance.","Built reports using Excel for finance."],
    ["Documented the process used to review reporting discrepancies.","Documented the process for reviewing reporting discrepancies."],
    ["Documented the process used to review reporting discrepancies.","Documented the procedure for reviewing reporting discrepancies."],
    ["Dashboards für die Besprechungen mit Tableau entwickelt.","Tableau-Dashboards für die Besprechungen entwickelt."],
    ["Wekelijkse rapporten opgesteld met SQL.","Wekelijkse SQL-rapporten opgesteld."],
    ["Unterstützung des Teams bei Code-Reviews.","Code-Reviews: Unterstützung des Teams."],
    ["Mitarbeit bei der Migration nach Azure.","Migration nach Azure: aktive Mitarbeit im Team."],
    ["Participation aux revues de code.","Revues de code : participation de l’équipe."],
  ];
  for(const [source,text] of examples){
    const block={...input,units:[{...input.units[0],source}]};
    assert.ok(reorderOnly(source,text),text);
    assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits,[]);
  }
});

test("a verified grammar fix can retain the same words",()=>{
  const source="Berichte gepflegt, weil Excel war verfügbar.";
  const text="Berichte gepflegt, weil Excel verfügbar war.";
  const block={...input,language:"de",units:[{...input.units[0],source}]};
  const proposed={edits:[{id:0,quote:source,text}]};
  assert.deepEqual(reviewSectionEdits(block,proposed).edits,[]);
  assert.deepEqual(reviewSectionEdits(block,proposed,undefined,[{id:0,kind:"grammar",evidence:"weil Excel war verfügbar"}]).edits,proposed.edits);
  assert.equal(supportedSectionBenefit("Built reports in Excel for finance.","Built reports using Excel for finance.",
    "Finance reporting","en",{benefit:"grammar",evidence:"in Excel"}),null);
});

test("a useful edit preserves established terminology and can add a supported posting term",()=>{
  const source="Prepared monthly management accounts and checked whether totals were correct.";
  const block={...input,language:"en-GB",job:"Maintain monthly management accounts and validate totals.",
    units:[{...input.units[0],source}]};
  const text="Prepared monthly management accounts and validated totals.";
  const verdict={benefit:"posting_term",evidence:"validated totals"};
  assert.ok(supportedSectionBenefit(source,text,"Validated totals for finance.","en-GB",verdict));
  assert.equal(supportedSectionBenefit(source,text,block.job,"en-GB",verdict),null);
  assert.equal(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits.length,1);
  assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,
    text:"Prepared management accounts each month and validated totals."}]}).edits,[]);
});

test("a rewrite cannot turn participation or collaboration into an individual claim",()=>{
  for(const [source,text] of [
    ["Worked with Operations to prioritise billing fixes.","Prioritised billing fixes with Operations."],
    ["Collaborated with Operations to resolve billing errors.","Resolved billing errors with Operations."],
    ["Unterstützte das Team bei der Migration der Daten.","Migrierte die Daten für das Team."],
    ["A participé à la validation des rapports financiers.","A validé les rapports financiers de l’équipe."],
  ]){
    const block={...input,units:[{...input.units[0],source}]};
    assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits,[]);
  }
});

test("chronology does not establish a new purpose or result",()=>{
  const source="Compared monthly invoice extracts in SQL before sending the results to the team.";
  const text="Compared monthly invoice extracts in SQL to validate data before sending results.";
  const block={...input,units:[{...input.units[0],source}]};
  assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits,[]);
});

test("shortening a documented result admits clear wording without dropping its numbers",()=>{
  const source="Built 4 weekly SQL reports for the finance team on a recurring basis.";
  const text="Built 4 weekly SQL reports for the finance team.";
  const evidence="Built 4 weekly SQL reports";
  assert.ok(supportedSectionBenefit(source,text,input.job,"en",{benefit:"clearer_outcome",evidence}));
  const block={...input,language:"en-AU",units:[{...input.units[0],source}]};
  assert.equal(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits.length,1);
  assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text:text.replace("4 ","")}]}).edits,[]);
});

test("an unchanged outcome does not justify a cosmetic synonym elsewhere in the bullet",()=>{
  const source="Compared monthly invoice extracts in SQL before sending the results to the team.";
  const text="Compared monthly invoice extracts in SQL before sharing the results with the team.";
  assert.equal(supportedSectionBenefit(source,text,input.job,"en",{benefit:"clearer_outcome",evidence:"Compared monthly invoice extracts"}),null);
});

test("same-strength actions pass while reviewing validation and weakening a direct verb fail",()=>{
  for(const [source,text,accepted] of [
    ["Helped with monthly reconciliations for 4 teams.","Supported monthly reconciliations for 4 teams.",true],
    ["Tested data quality in SQL before sharing reports.","Ran data validation checks in SQL before sharing reports.",true],
    ["Tested data quality in SQL before sharing reports.","Tested data validation in SQL before sharing reports.",false],
    ["Worked with Operations to prioritise billing fixes.","Led the prioritisation of billing fixes with Operations.",false],
    ["Analysed billing discrepancies for 4 teams.","Performed billing discrepancy analysis for 4 teams.",false],
  ]){
    const block={...input,language:"en-AU",units:[{...input.units[0],source,context:"Completed role: past tense throughout"}]};
    assert.equal(Boolean(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits.length),accepted,text);
  }
});

test("documenting a register is different from maintaining its entries",()=>{
  const source="Tenue du registre des corrections de paiements pour l’équipe financière pendant la clôture.";
  const block={...input,language:"fr",units:[{...input.units[0],source}]};
  const text="Documentation du registre des corrections de paiements pour l’équipe financière pendant la clôture.";
  assert.deepEqual(reviewSectionEdits(block,{edits:[{id:0,quote:source,text}]}).edits,[]);
});

test("French summaries can retain a genuine preference in natural résumé prose",async()=>{
  const source="Je suis responsable des tableaux de bord et j’aime travailler avec les équipes métier.";
  const text="Responsable des tableaux de bord, appréciant le travail avec les équipes métier.";
  const block={...input,type:"summary",language:"fr",units:[{id:0,field:"summary",source,context:""}]};
  assert.deepEqual((await reviseSection(block,async()=>({edits:[]}))).edits,[{id:0,quote:source,text}]);
  const english="I enjoy preparing financial reports.";
  assert.deepEqual(reviewSectionEdits({...block,language:"en-GB",units:[{...block.units[0],source:english}]},
    {edits:[{id:0,quote:english,text:"Enjoyment of preparing financial reports."}]}).edits,[]);
});

test("posting-backed validation wording preserves the original check and German cadence",async()=>{
  const source="Die Datenqualität mit SQL vor der Weitergabe der wöchentlichen Berichte geprüft.";
  const block={...input,language:"de",job:"Erfahrung in der Datenvalidierung mit SQL",units:[{...input.units[0],source,experienceStyle:"participle"}]};
  const result=await reviseSection(block,async()=>({edits:[]}));
  assert.deepEqual(result.edits,[{id:0,quote:source,text:"Datenvalidierung mit SQL vor der Weitergabe der wöchentlichen Berichte durchgeführt."}]);
  assert.equal(result.benefits[0].kind,"posting_term");
});

test("QA role edits align tense, fix evidenced spelling and remove a repeated action label",async()=>{
  const first={end:"Present",bullets:"Perform release testing.\nUnderstand Bugzila reports and triage defects.\nAttending weekly BguTracking meetings.\nReported issues in Producation."};
  const previous={end:"Feb 2023",bullets:"Test Execution: Execute automated test scripts in the CI/CD pipeline using Junkins.\nReport defects using Bugzila.\nMaintained existing notes."};
  const doc={personal:{name:"Riley Example"},summary:"",language:"en-US",sections:[
    {id:"work",type:"experience",title:"Experience",visible:true,items:[first,previous]},
    {id:"skills",type:"skills",title:"Skills",visible:true,text:"Junkins, Bugzila"}
  ]};
  const result=await enhanceDocument(doc,"",async spec=>reviseSection(spec,null));
  assert.deepEqual(result.document.sections[0].items.map(item=>item.bullets),[
    "Perform release testing.\nUnderstand Bugzilla reports and triage defects.\nAttend weekly Bug tracking meetings.\nReport issues in production.",
    "Executed automated test scripts in the CI/CD pipeline using Jenkins.\nReported defects using Bugzilla.\nMaintained existing notes."
  ]);
  assert.equal(result.document.sections[1].text,"Jenkins, Bugzilla");
  const source="Reported findings through Qualtrcis.";
  const text="Reported findings through Qualtrics.";
  const block={...input,language:"en-US",units:[{...input.units[0],source}]};
  const exercise={edits:[{id:0,quote:source,text}]};
  assert.deepEqual(reviewSectionEdits(block,exercise).edits,[]);
  assert.equal(reviewSectionEdits({...block,spellingTerms:["Qualtrics"]},exercise).edits.length,1);
});
test("factual lists cannot acquire a certification or change a language level",()=>{
 const language={...input,type:"languages",units:[{id:0,field:"level",context:"German",source:"B1 intermediate"}]};
 assert.deepEqual(reviewSectionEdits(language,{edits:[{id:0,text:"B2 fluent",quote:"B1 intermediate"}]}),{edits:[],keptOriginal:true});
 assert.deepEqual(reviewSectionEdits(language,{edits:[]}),{edits:[],keptOriginal:false});
});

test("a whole-document build skips reference, language and education entries without tailorable prose",async()=>{
  const original={personal:{name:"Alex Morgan"},summary:"",sections:[
    {type:"languages",title:"Languages",items:[{language:"English",level:"C2"}]},
    {type:"education",title:"Education",items:[{degree:"MSc",school:"Example College"}]},
    {type:"custom",title:"Referees",text:"Available on request."},
  ]};
  const result=await enhanceDocument(original,input.job,()=>assert.fail("no drafting call is warranted"));
  assert.equal(result.checked,0);
  assert.deepEqual(result.document.sections,original.sections);
});

test("whole-document generation keeps untouched blocks and commits only validated line edits",async()=>{
 const original={personal:{name:"Alex Morgan",email:"alex@example.test",links:"https://example.test/work"},summary:source,
   sections:[{type:"projects",title:"Projects",items:Array.from({length:14},(_,i)=>({name:"Project "+i,role:"Engineer",bullets:source}))},
   {type:"education",title:"Education",items:[{degree:"MSc",school:"Example College",details:"Studied statistics."}]},
   {type:"custom",title:"Community",text:"Volunteered with students."}]};
 const before=structuredClone(original),received=[];
 const send=async input=>{
   received.push(structuredClone(input));
   return {edits:input.type==="projects"?[{...edit}]:[]};
 };
 const {document,changed,checked}=await enhanceDocument(original,input.job,send);
 assert.ok(received.every(block=>block.documentContext.includes("Community")));
 assert.equal(checked,17);assert.equal(changed,5);
 assert.deepEqual(original,before);assert.deepEqual(document.personal,before.personal);
 assert.equal(document.sections[0].items.length,14);
 assert.equal(document.sections[0].items[12].bullets,edit.text);
 assert.equal(document.sections[0].items[13].bullets,source);
 assert.deepEqual(document.sections.slice(1),before.sections.slice(1));
 assert.equal(received.flatMap(x=>x.units).filter(x=>x.context.includes("Project 13")).length,1);
 const partial=await enhanceDocument(original,input.job,async block=>{
   if(block.type==="custom")throw Error("provider unavailable");
   return send(block);
 });
 assert.equal(partial.failedSections.length,1);
 assert.equal(partial.document.sections[0].items[12].bullets,edit.text);
 assert.deepEqual(original,before);
});

test("an unsupported or ambiguous line cannot discard verified edits from other lines",()=>{
  const units=Array.from({length:3},(_,id)=>({...input.units[0],id}));
  const block={...input,units}, valid={...edit,id:2};
  for(const candidate of [null,{id:5,text:"unsafe",quote:"unsafe"},{...edit,text:"Used SAP to grow sales by 40%."}]){
    assert.deepEqual(reviewSectionEdits(block,{edits:[edit,edit,candidate,valid]}),{edits:[valid],keptOriginal:true});
  }
  assert.deepEqual(reviewSectionEdits(block,{edits:[edit,valid]},edit.text.split(/\s+/).length),{edits:[edit],keptOriginal:true});
  assert.deepEqual(reviewSectionEdits(block,null),{edits:[],keptOriginal:true});
});

test("technical terms survive moving to or from the end of a sentence",()=>{
  const src="Created monthly billing reports using SQL. Wrote reconciliation checks in C++.";
  const unit={...input.units[0],source:src};
  const proposed={id:0,quote:"monthly billing reports",text:"Created monthly billing reports using SQL and wrote reconciliation checks in C++."};
  assert.deepEqual(reviewSectionEdits({...input,units:[unit]},{edits:[proposed]}).edits,[proposed]);
  assert.deepEqual(reviewSectionEdits({...input,units:[unit]},{edits:[{...proposed,text:proposed.text.replace("C++","C")}]}).edits,[]);
});

test("unchanged model output still yields grounded alternatives for common experience bullets",async()=>{
  const examples=[
    ["Helped to define the SQL report.","Helped define the SQL report."],
    ["Used Python to automate weekly reports.","Automated weekly reports using Python."],
    ["Used Power BI to build monthly dashboards.","Built monthly dashboards using Power BI."]
  ];
  for(const [source,expected] of examples){
    const block={...input,job:"",units:[{...input.units[0],source}]};
    const result=await reviseSection(block,async()=>({edits:[{id:0,quote:source,text:source}]}));
    assert.equal(result.edits[0]?.text,expected);assert.deepEqual(result.localIds,[0]);
    assert.equal(reviewSectionEdits(block,{edits:result.edits}).edits.length,1);
  }
  const conditional="Used Python to test reports before releasing them.";
  assert.equal((await reviseSection({...input,units:[{...input.units[0],source:conditional}]},null)).edits.length,0);
});

test("copy edits stay within each block and disclose their source during a provider outage",async()=>{
  const examples={
    headline:["Senior   Data Engineer","Senior Data Engineer"],summary:["Build reports in order to inform decisions.","Build reports to inform decisions."],
    experience:["I helped to test SQL reports on a weekly basis.","Helped test SQL reports weekly."],
    projects:["Berichte unter Verwendung von SQL erstellt.","Berichte mit SQL erstellt."],education:["Studied   statistical inference.","Studied statistical inference."],
    skills:["Python   SQL","Python SQL"],languages:["B1   intermediate","B1 intermediate"],
    certifications:["AWS   Certified Developer","AWS Certified Developer"],achievements:["I tested SQL reports.","Tested SQL reports."],
    custom:["I worked on the newsletter.","Worked on the newsletter."]};
  for(const [type,[source,expected]] of Object.entries(examples)){
    const unit={id:0,field:Object.keys(rules[type])[0],context:"",source};
    const result=await reviseSection({...input,job:"",type,units:[unit]},null);
    assert.equal(result.edits[0]?.text,expected,type);assert.deepEqual(result.localIds,[0]);assert.ok(result.unavailable);
  }
});

test("long experience bullets retain facts, factual lists protect symbols, unsafe rewrites stay rejected",async()=>{
  const long="I tested SQL reports for 12 teams in order to reconcile the monthly ledger before closing, and worked with the finance team to review each discrepancy against the source before release.";
  const single=(type,source)=>({...input,type,units:[{id:0,field:Object.keys(rules[type])[0],context:"",source}]});
  const result=await reviseSection({...single("experience",long),job:""},async()=>({edits:[]}));
  assert.ok(result.edits[0].text.split(" ").length>26);
  assert.equal(result.edits[0].text,long.slice(2).replace(/^tested/,"Tested").replace("in order to","to"));
  for(const [type,source,bad] of [["skills","C++ and C#","C and C#"],["experience","Assisted with testing Python reports.","Led testing Python reports."],
    ["experience","Built 12 weekly finance reports.","Built 12 weekly finance reports in Kubernetes."],["custom","Processed €50 without assistance.","Processed $50 with assistance."]]){
    const {edits,outcome}=await reviseSection(single(type,source),async()=>({edits:[{id:0,quote:source,text:bad}]}));
    assert.equal(edits.length,0);assert.equal(outcome,"unverified");
  }
  const exact=await reviseSection(single("languages","B1"),async()=>({edits:[]}));
  assert.equal(exact.outcome,"formatted");
  const ja="毎週SQLで売上データを集計しました。";
  const translatedOrder={id:0,quote:ja,text:"SQLで売上データを毎週集計しました。"};
  assert.deepEqual(reviewSectionEdits(single("experience",ja),{edits:[translatedOrder]}).edits,[]);
  const rows=Array.from({length:87},(_,id)=>({id,context:"",source:id===44?"a".repeat(15000):"test"}));
  const batches=[...sectionBatches(rows)];assert.deepEqual(batches.flat(),rows);assert.ok(batches.every(b=>b.length<=12));
});

test("English first-person experience, identity and skills read naturally",async()=>{
  const {rewriteSummaryVoice}=await import("../section-agent.mjs");
  assert.equal(rewriteSummaryVoice("I have overall Four years of experience in software QA.","en"),"Four years of experience in software QA.");
  assert.equal(rewriteSummaryVoice("Has overall Four years of diverse experience in software testing.","en"),"Four years of diverse experience in software testing.");
  assert.equal(rewriteSummaryVoice("I have over Four years of experience in testing.","en"),"Over four years of experience in testing.");
  assert.equal(rewriteSummaryVoice("I am a QA engineer. I am experienced in release testing.","en"),"A QA engineer. Experienced in release testing.");
  assert.equal(rewriteSummaryVoice("My skills include Jenkins and Bugzilla.","en"),"Skills include Jenkins and Bugzilla.");
});
test("completed roles align sentence openers and adverbs without counting tense-only edits",async()=>{
  const {enhanceDocument,bulletTenses,reviseSection}=await import("../section-agent.mjs");
  const {parseCv}=await import("../studio-core.mjs");
  const doc=parseCv(["Alex Example","QA Engineer","alex@example.org","Experience","QA Engineer",
    "Example Ltd, Bangalore | Jan 2021 - Feb 2023","• Designing tests. Regularly update scenarios. Evaluate coverage.",
    "• Releasing builds. Conducting checks. Deploying patches. Translating requirements.",
    "• Maintained jobs Using Jenkins in Benglore."].join("\n"));
  doc.language="en";
  const result=await enhanceDocument(doc,"QA Engineer",async spec=>reviseSection(spec,async()=>({edits:[]})));
  const experience=result.document.sections.find(section=>section.type==="experience").items[0].bullets;
  assert.match(experience,/Designed tests\. Regularly updated scenarios\. Evaluated coverage\./);
  assert.match(experience,/Released builds\. Conducted checks\. Deployed patches\. Translated requirements\./);
  assert.match(experience,/Maintained jobs using Jenkins in Bangalore\./);
  assert.equal(result.tenseChanged,2);
  assert.equal(result.changed,1);
  assert.ok(experience.split("\n").every(bullet=>bulletTenses(bullet,"en").every(tense=>tense==="past")));
});

test("manual wording can clean a title but cannot promote, demote or change a specialty",async()=>{
  for(const [source,text,accepted] of [
    ["working as a junior software engineer","Junior Software Engineer",true],
    ["data engineer","Data Engineer",true],
    ["Junior Software Engineer","Software Engineer",false],
    ["Software Engineer","Senior Software Engineer",false],
    ["Software Engineer","Software Architect",false]
  ]){
    const block={...input,job:"",type:"headline",purpose:"wording",units:[{id:0,field:"headline",source,context:""}]};
    const result=await reviseSection(block,async()=>({edits:[{id:0,text,quote:source}]}));
    assert.equal(result.edits.length,Number(accepted),source+" → "+text);
    assert.deepEqual(result.localIds,[]);
    assert.equal(validSection({...block,fast:true}),false);
  }
});

test("manual wording refuses ungrounded edits and never presents local cleanup as AI",async()=>{
  const source="I helped to test SQL reports for 4 teams.";
  const block={...input,job:"",purpose:"wording",units:[{...input.units[0],source}]};
  for(const text of ["Led SQL testing for 4 teams.","Helped test SQL reports for 40 teams.","Helped test SQL reports for 4 teams with Docker."]){
    const result=await reviseSection(block,async()=>({edits:[{id:0,text,quote:source}]}));
    assert.deepEqual(result.edits,[]);
  }
  for(const provider of [null,async()=>{throw Error("offline");}]){
    const result=await reviseSection(block,provider);
    assert.equal(result.outcome,"unavailable");
    assert.deepEqual(result.edits,[]);
  }
});

test("a separately verified short paraphrase survives low word overlap only in manual wording",async()=>{
  const source="Involved in QA.",text="Participated in QA.";
  const block={...input,language:"en",type:"experience",job:"",purpose:"wording",focus:"clarity",units:[{...input.units[0],source}]};
  const edits=[{id:0,quote:source,text}],proof=[{id:0,kind:"clarity",evidence:source,meaningVerified:true}];
  assert.deepEqual(reviewSectionEdits(block,{edits}).edits,[]);
  assert.deepEqual(reviewSectionEdits({...block,purpose:undefined},{edits},undefined,proof).edits,[]);
  assert.deepEqual(reviewSectionEdits(block,{edits},undefined,proof).edits,edits);
  for(const unsafe of ["Participated in QA for 5 years.","Led QA.","Participated in QA using Docker.",'{"id":0,"text":"Participated in QA."}']){
    assert.deepEqual(reviewSectionEdits(block,{edits:[{...edits[0],text:unsafe}]},undefined,proof).edits,[]);
  }
});

test("wording retries empty drafts and keeps verified work if another line cannot be repaired",async()=>{
  const source="I was responsible for preparing the reports in SQL.";
  const block={...input,job:"",language:"en",purpose:"wording",focus:"clarity",units:[{...input.units[0],source}]};
  const edits=[{id:0,text:"Prepared reports in SQL.",quote:source}];
  const calls=[];
  const repaired=await reviseSection(block,async(repair,ids)=>{
    calls.push([repair,ids]);
    return {edits:repair?edits:[]};
  });
  assert.deepEqual(calls,[[false,[]],[true,[]]]);
  assert.deepEqual(repaired.edits,edits);
  const partial=await reviseSection({...block,units:[...block.units,{...input.units[0],id:1}]},async repair=>{
    if(repair)throw Error("offline");
    return {edits};
  });
  assert.deepEqual(partial.edits,edits);
  assert.equal(partial.unavailable,true);
});

test("matching blocks a new method imported from a posting even if an AI reviewer missed it",()=>{
  const source="Identified faults and reported them to the operations team.";
  const job="Find defects through automated inspection and report issues.";
  const block={...input,language:"en",job,purpose:"wording",focus:"relevance",units:[{...input.units[0],source}]};
  const benefits=[{id:0,kind:"relevance",evidence:source,meaningVerified:true}];
  const rejected=[];
  const attempt=text=>reviewSectionEdits(block,{edits:[{id:0,text,quote:source}]},undefined,benefits,(_,why)=>rejected.push(why));
  assert.deepEqual(attempt("Identified defects through automated inspection and reported them to the operations team.").edits,[]);
  assert.deepEqual(rejected,["noNewSpecifics"]);
  assert.equal(attempt("Identified defects and reported them to the operations team.").edits.length,1);
});
