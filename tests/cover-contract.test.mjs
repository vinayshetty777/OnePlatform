import assert from "node:assert/strict";
import {test} from "node:test";
import {coverDeadlineMs,coverDraftDeadlineMs,coverReviewDeadlineMs,coverDraftTokenLimit,generateCoverDraft} from "../cover-contract.mjs";
import {coverReference} from "../studio-core.mjs";

const profile="Préparation de rapports financiers destinés aux équipes métier.",
  job="Le poste requiert la préparation de rapports financiers pour les équipes métier.";
const input={language:"fr",profile,job};
const fixture={resume:{personal:{name:"Alex Example"},sections:[]},role:"Analyste",company:"Exemple",skills:[],
  reference:{words:141,blocks:2}};
const passed=schema=>Object.fromEntries(schema.required.map(key=>[key,key==="paragraphs"?[]:true]));

test("manual cover letters use the original draft and verification flow with a selected layout",async()=>{
  const stages=[];
  const result=await generateCoverDraft({...input,format:"modern",lengthMode:"full",fitPage:true},
    {...fixture,reference:coverReference("full"),complete:async(name,schema,instruction,data)=>{
      stages.push(name);
      if(name==="cover_review")return passed(schema);
      assert.equal(data.template,"modern");
      assert.equal(data.templatePlan,undefined);
      assert.equal(data.paragraphTarget,4);
      assert.equal(data.profile,profile);
      assert.equal(data.job,job);
      return {language:"fr",paragraphs:[
        {text:"Je prépare des rapports financiers pour les équipes métier.",resumeQuote:"R1",jobQuote:"J1"},
        {text:"Je souhaite faciliter la lecture de ces rapports.",resumeQuote:"",jobQuote:""},
        {text:"Je pourrais adapter leur présentation à vos besoins.",resumeQuote:"",jobQuote:""},
        {text:"Je serais ravie de discuter de vos priorités.",resumeQuote:"",jobQuote:""}]};
    }});
  assert.deepEqual(stages,["cover_draft","cover_review"]);
  assert.equal(result.validated,true);
  assert.equal(result.cover_letter.split("\n\n").length,4);
});

test("cover letter draft and its one retry leave a separate verification window",async()=>{
  const calls=[];
  let time=100;
  const draft=await generateCoverDraft(input,{...fixture,now:()=>time,complete:async(name,schema,_instructions,_data,budget,options)=>{
    calls.push({name,budget,...options});
    if(calls.length===1){time+=7000;throw new DOMException("Draft timeout","TimeoutError");}
    if(name==="cover_draft"){
      time=15000;
      return {language:"fr",paragraphs:[{
      text:"Je prépare des rapports financiers pour les équipes métier et souhaite contribuer à vos travaux.",resumeQuote:profile,jobQuote:job}]};
    }
    return passed(schema);
  }});
  assert.equal(coverDeadlineMs,23500);
  assert.equal(coverDraftDeadlineMs,15000);
  assert.equal(coverReviewDeadlineMs,8500);
  assert.equal(draft.source,"model");
  assert.deepEqual(calls.map(call=>call.name),["cover_draft","cover_draft","cover_review"]);
  assert.ok(calls.every(call=>call.attemptLimit===1 && call.deadline<=23600));
  assert.equal(calls[0].deadline,calls[1].deadline);
  assert.equal(calls[2].deadline-time,8500);
  assert.equal(calls[1].preferFallback,true);
  assert.equal(calls[0].budget,coverDraftTokenLimit(141,2,"fr"));
  assert.equal(calls[0].budget,Math.ceil((141*1.75+2*16+24)*1.2));
});

test("a whole-letter voice rejection gets revised prose and a fresh verification, separate from the greeting",async()=>{
  const stages=[];
  const text="Je prépare des rapports financiers pour les équipes métier.";
  const revision="Je souhaite mettre mon expérience des rapports financiers au service de vos équipes métier.";
  const draft=await generateCoverDraft({...input,fitPage:true,country:"fr"},{...fixture,complete:async(name,schema,_instructions,data)=>{
    stages.push(name);
    if(name==="cover_draft"){
      if(stages.length>1)assert.deepEqual(data.repair.previousBody,[text]);
      return {language:"fr",paragraphs:[{text:data.repair?revision:text,resumeQuote:profile,jobQuote:job}]};
    }
    assert.equal(data.greeting,undefined);
    assert.equal(data.closing,undefined);
    assert.deepEqual(data.paragraphs[0].sentences,[stages.length===2?text:revision]);
    return {...passed(schema),naturalCandidateVoice:stages.length===4};
  }});
  assert.deepEqual(stages,["cover_draft","cover_review","cover_draft","cover_review"]);
  assert.equal(draft.cover_letter,revision);
  assert.equal(draft.validated,true);
  assert.ok(draft.greeting && draft.closing);
});

test("cover draft never receives a fresh deadline after timing out",async()=>{
  let time=0,calls=0;
  const draft=await generateCoverDraft(input,{...fixture,now:()=>time,complete:async(_name,_schema,_instruction,_data,_budget,{deadline})=>{
    calls++;
    time=deadline;
    throw new DOMException("Draft timeout","TimeoutError");
  }});
  assert.equal(calls,1);
  assert.equal(draft.source,"retry");
  assert.deepEqual(draft.failedChecks,["draft_timeout"]);
  assert.equal(draft.cover_letter,undefined);
});

test("an automatic draft retries with the fallback inside its fifteen-second window",async()=>{
  let time=0;
  const stages=[],failures=[];
  const draft=await generateCoverDraft({...input,automatic:true},{...fixture,now:()=>time,reportFailure:row=>failures.push(row),
    complete:async(name,schema,_instruction,_data,_budget,options)=>{
      stages.push({name,...options});
      if(stages.length===1){time=options.deadline;throw new DOMException("Timeout","TimeoutError");}
      if(name==="cover_draft"){
        assert.deepEqual(schema.properties.paragraphs.items.properties.resumeQuote.enum,["","R1"]);
        time=options.deadline;
        return {language:"fr",paragraphs:[{text:"Je prépare des rapports financiers pour les équipes métier.",resumeQuote:"R1",jobQuote:"J1"}]};
      }
      return passed(schema);
    }});
  assert.equal(draft.validated,true);
  assert.deepEqual(stages.map(stage=>stage.deadline),[10000,15000,23500]);
  assert.equal(stages[1].preferFallback,true);
  assert.deepEqual(failures,[{stage:"draft",attempt:1,check:"draft_timeout"}]);
});

test("an early provider rejection tries the configured alternative and logs its status",async()=>{
  const stages=[],failures=[];
  let time=0;
  const draft=await generateCoverDraft({...input,automatic:true},{...fixture,now:()=>time,reportFailure:row=>failures.push(row),
    complete:async(name,schema,_instruction,_data,_budget,options)=>{
      stages.push({name,...options});
      if(stages.length===1){time=217;throw Object.assign(Error("Provider rejected this request"),{status:400});}
      if(name==="cover_draft")return {language:"fr",paragraphs:[{
        text:"Je prépare des rapports financiers pour les équipes métier.",resumeQuote:"R1",jobQuote:"J1"}]};
      return passed(schema);
    }});
  assert.equal(draft.validated,true);
  assert.equal(stages[1].preferFallback,true);
  assert.deepEqual(failures,[{stage:"draft",attempt:1,check:"draft_http_400"}]);
});

test("cover review keeps the cited sentence and drops only the sentence with an uncited number",async()=>{
  const failures=[];
  let drafts=0;
  const draft=await generateCoverDraft(input,{...fixture,reportFailure:row=>failures.push(row),
    complete:async(name,schema,_instruction,data)=>{
      if(name==="cover_review"){
        assert.deepEqual(data.paragraphs.map(row=>row.paragraph),[1]);
        assert.deepEqual(data.paragraphs[0].sentences,["Je prépare des rapports financiers pour les équipes métier."]);
        return passed(schema);
      }
      ++drafts;
      assert.match(_instruction,/vouvoyant/);
      return {language:"fr",paragraphs:[{text:"Je prépare des rapports financiers pour les équipes métier. J’envoie 25 synthèses par jour.",
        resumeQuote:profile,jobQuote:job}]};
    }});
  assert.equal(draft.validated,true);
  assert.equal(drafts,1);
  assert.deepEqual(failures,[{stage:"draft",attempt:1,paragraph:1,sentence:2,check:"uncited_number"}]);
});

test("a failed paragraph blocks publication even if the whole letter passed",async()=>{
  const failures=[];
  const draft=await generateCoverDraft(input,{...fixture,reportFailure:row=>failures.push(row),
    complete:async(name,schema)=>name==="cover_draft"?{language:"fr",paragraphs:[{
      text:"Je prépare des rapports financiers pour les équipes métier.",resumeQuote:profile,jobQuote:job}]}:
      {...passed(schema),paragraphs:[{paragraph:1,failedChecks:["candidateClaimsSupported"],sentences:[{sentence:1,failedChecks:["candidateClaimsSupported"]}]}]}});
  assert.equal(draft.validated,false);
  assert.ok(failures.some(row=>row.stage==="verification" && row.paragraph===1 && row.check==="candidateClaimsSupported"));
});

test("the cover retry reverifies the surviving sentences and only exposes affirmatively verified paragraphs",async()=>{
  const keep="Je prépare des rapports financiers pour les équipes métier.";
  const remove="J’ai dirigé une équipe internationale.";
  const other="Je serais ravie de discuter de vos besoins.";
  let reviews=0;
  const draft=await generateCoverDraft(input,{...fixture,complete:async(name,schema,_instruction,data)=>{
    if(name==="cover_draft")return {language:"fr",paragraphs:[
      {text:keep+" "+remove,resumeQuote:profile,jobQuote:job},{text:other,resumeQuote:"",jobQuote:""}]};
    if(++reviews===1)return {...passed(schema),candidateClaimsSupported:false,paragraphs:[
      {paragraph:1,failedChecks:["candidateClaimsSupported"],sentences:[{sentence:2,failedChecks:["candidateClaimsSupported"]}]},
      {paragraph:2,failedChecks:[],sentences:[]}]};
    assert.deepEqual(data.paragraphs.map(row=>row.sentences),[[keep],[other]]);
    return {...passed(schema),naturalCandidateVoice:false,paragraphs:[
      {paragraph:1,failedChecks:[],sentences:[]},
      {paragraph:2,failedChecks:["naturalCandidateVoice"],sentences:[{sentence:1,failedChecks:["naturalCandidateVoice"]}]}]};
  }});
  assert.equal(draft.source,"retry");
  assert.equal(draft.validated,false);
  assert.equal(draft.cover_letter,undefined);
  assert.deepEqual(draft.verifiedParagraphs,[keep]);
});

test("cover verification drops a previous application target and keeps past work evidence",async()=>{
  const prior="Siemens Graduate Program Germany, Digital Industries Automation - Services";
  const evidence="Built SQL pipelines for reporting while working at Siemens.";
  const job="Data Engineer\nCompany: EY Consulting GmbH\nBuild SQL pipelines for digital health.";
  const failures=[];
  const draft=await generateCoverDraft({profile:evidence,job,language:"en"},{
    ...fixture,role:"Data Engineer",company:"EY Consulting GmbH",excludedTargets:[prior,"Siemens","EY Consulting GmbH"],
    reportFailure:details=>failures.push(details),
    complete:async(name,schema,_instructions,data)=>{
      if(name==="cover_draft")return {language:"en",paragraphs:[
        {text:"I am applying at Siemens for the Graduate Program.",resumeQuote:"",jobQuote:""},
        {text:"I am applying for the Data Engineer role at EY Consulting GmbH after working at Siemens.",resumeQuote:evidence,jobQuote:"Build SQL pipelines for digital health."}
      ]};
      assert.equal(data.targetCompany,"EY Consulting GmbH");
      assert.deepEqual(data.paragraphs.map(p=>p.paragraph),[2]);
      return passed(schema);
    }
  });
  assert.equal(draft.validated,true);
  assert.match(draft.cover_letter,/after working at Siemens/);
  assert.doesNotMatch(draft.cover_letter,/applying at Siemens/);
  assert.ok(failures.some(f=>f.check==="previous_application_target" && f.paragraph===1));
});

test("a measured page revision budgets the actual requested word count across its paragraphs",async()=>{
  for(const [blocks,words] of [[2,141],[3,290],[4,401]]){
    let delivered;
    await generateCoverDraft({...input,fitPage:true,targetWords:words,resize:{direction:"expand",previousBody:profile}},
      {...fixture,reference:{words:440,blocks},complete:async(name,schema,instruction,data)=>{
        if(name!=="cover_draft")return passed(schema);
        delivered=data;
        return {language:"fr",paragraphs:[{text:"Je prépare des rapports financiers destinés aux équipes métier.",resumeQuote:profile,jobQuote:job}]};
      }});
    assert.equal(delivered.paragraphWords.length,blocks);
    assert.equal(delivered.paragraphWords.reduce((sum,n)=>sum+n,0),words);
    assert.ok(delivered.paragraphWords.every(n=>n>0));
    assert.equal(delivered.layoutRevision.direction,"expand");
  }
});

test("a manual long letter can recover from a timed-out first draft and still verify the second",async()=>{
  let time=0;
  const attempts=[];
  const result=await generateCoverDraft({...input,fitPage:true},{...fixture,reference:{words:440,blocks:4},now:()=>time,
    complete:async(name,schema,_instructions,_data,_budget,options)=>{
      attempts.push([name,options.deadline-time]);
      if(attempts.length===1){time=15000;throw new DOMException("Late","TimeoutError");}
      if(name==="cover_draft"){
        time=27000;
        return {language:"fr",paragraphs:[{text:"Je prépare des rapports financiers destinés aux équipes métier.",resumeQuote:profile,jobQuote:job}]};
      }
      return passed(schema);
    }});
  assert.equal(result.validated,true);
  assert.deepEqual(attempts,[["cover_draft",15000],["cover_draft",12000],["cover_review",8500]]);
});

test("verified cover and page-fitting options use the same punctuation without changing source evidence",async()=>{
  const source="I reconciled ledger totals with SQL — and reviewed discrepancies with the finance team.";
  const vacancy="Maintain financial reports and review discrepancies with the finance team.";
  const letter=await generateCoverDraft({profile:source,job:vacancy,language:"en",fitPage:true},
    {...fixture,role:"Reporting Analyst",complete:async(name,schema)=>{
      if(name==="cover_draft")return {language:"en",paragraphs:[
        {text:"I am applying for the Reporting Analyst position at Exemple.",resumeQuote:"",jobQuote:vacancy},
        {text:source,resumeQuote:source,jobQuote:vacancy}]};
      return passed(schema);
    }});
  assert.equal(letter.validated,true);
  assert.ok(letter.lengthOptions.some(line=>line.includes("ledger totals with SQL")));
  assert.doesNotMatch([letter.cover_letter,...letter.lengthOptions].join(" "),/—/);
});
