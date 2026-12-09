import {parseCv, postingTerms} from "./studio-core.mjs";
import {generatedText} from "./generated-text.mjs";

const action = /^(built|led|developed|implemented|designed|reduced|increased|created|improved|managed|analyzed|analysed|validated|tested|coordinated|delivered|automated|resolved|reconciled|identified|introduced|migrated|launched|negotiated|trained|supported|reviewed|partnered|collaborated|worked|maintained|found|fixed|engineered|modelled|modeled|orchestrated|ingested|discovered|noticed|traced|investigated|debugged|owned|negotiated|presented|aligned|paired|proposed|documented|verified|checked|audited|streamlined|processed|handled|prepared)\b/i;
const noise = /@|https?:\/\/|cookie policy|equal opportunity|privacy policy|apply now|competitive salary|we offer|our benefits/i;
const generic = new Set("role team teams experience skills work working company position candidate responsibilities ability years strong excellent required would project projects".split(" "));
function terms(text) {
  return new Set(postingTerms(text).filter(t=>!generic.has(t)).map(t=>t.length>4?t.replace(/s$/,""):t));
}
function overlap(a,b) {return [...a].filter(t=>b.has(t)).length;}
function passages(text) {
  return String(text || "").split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map(s=>s.replace(/^[\s•–*-]+/,"").trim())
    .filter(s=>s.length>=18 && s.length<=650 && !noise.test(s));
}
export function sources(resume,job){
  const facts=[],seen=new Set();
  function add(text,context,background=""){
    for(const line of passages(text)){
      if(seen.has(line))continue;
      seen.add(line);facts.push({line,context,background,terms:terms(line),contextTerms:terms(context)});
    }
  }
  if(resume){
    const doc=parseCv(resume);
    for(const section of doc.sections){
      if(!["experience","projects","education"].includes(section.type))continue;
      for(const item of section.items || []){
        const context=[item.name || item.title || item.degree,item.company || item.school].filter(Boolean).join(" · ");
        const background=section.type==="projects" ? passages(item.description)[0] || "" : "";
        add(item.description,context);add(item.bullets,context,background);add(item.details,context,background);
      }
    }
    for(const line of passages(resume))if(action.test(line) || /^I (?:built|worked|led|developed|used|designed|created)\b/i.test(line))add(line,"");
  }
  return {facts,requirements:passages(job).map(line=>({line,terms:terms(line)}))};
}
const stories={
 Collaboration:/disagree|conflict|trade.off|negotiat|pushback|align(?:ed|ment).*priorit/i,
 Reflection:/mistake|failed|failure|incorrect|overstat|underestimat|went wrong|root cause|learned|learnt/i
};
const starTopics={
  Evidence:["What outcome were you responsible for?","What did you personally do to deliver it?"],
  Ownership:["What decision or deliverable was yours?","Which step did you take first, and why?"],
  Collaboration:["What decision did the people involved need to reach?","How did you gather their views and move the decision forward?"],
  Reflection:["What were you trying to achieve before the problem appeared?","What did you change after you spotted the problem?"]
};
export function starAnswer(question,fact){
  const topic=starTopics[question[0]];
  if(!Array.isArray(topic)) return null;
  if(!fact)return [];
  const evidence={};
  const line=fact.line;
  const background=fact.background || "";
  // Only accept model excerpts inside this accomplishment. Its project description
  // can supply background, but another bullet cannot supply its outcome.
  for(const [label,quote] of Object.entries(question[5] || {})){
    if(typeof quote!=="string" || quote.trim().split(/\s+/).length<3)continue;
    if(line.includes(quote) || (label==="Situation" && background.includes(quote))) evidence[label]=quote;
  }
  if(!evidence.Situation && background && background!==line)evidence.Situation=background;
  const problem=line.match(/^(?:I )?(?:found|identified|discovered|noticed) (.+?)[:,;]\s*(.+)$/i);
  const event=problem?problem[2]:line;
  if(problem && !evidence.Situation)evidence.Situation=problem[1];
  const parts=event.split(/(?:;\s*|,\s*|\s+(?:and|which)\s+)(?=(?:reduced|increased|improved|corrected|prevented|saved|cut|reconciled|eliminated|restored)\b)/i);
  if(!evidence.Action)evidence.Action=parts[0];
  if(!evidence.Result && parts.length>1)evidence.Result=event.slice(event.indexOf(parts[1]));
  const objective=line.match(/\b(?:in order to|to) ((?:flag|detect|ensure|reduce|prevent|deliver|enable|improve|identify|measure|verify)\b[^.;]*)/i);
  if(!evidence.Task && objective)evidence.Task=objective[1];
  return ["Situation","Task","Action","Result"].filter(label=>evidence[label]).map(label=>({label,text:evidence[label]}));
}
const practical={
 SQL:"I would first write down what one row represents in each table. I’d count repeated keys on both sides, compare totals before and after the join, and inspect one inflated order. Once the join matches the intended grain, I’d add a reconciliation test.",
 "Experiment design":"I’d check the original success metric and whether the test ran long enough to measure revenue. Then I’d trace the steps between the click and the purchase. I’d make the rollout decision on the primary outcome and guardrails.",
 Implementation:"I’d isolate the malformed record and preserve the original input. I’d retry only recoverable failures, key writes so a retry cannot duplicate work, and test a partial run followed by a replay.",
 Planning:"I’d separate changes in volume, timing and unit price, then check the largest variance against the underlying transactions. I’d show which assumptions still hold and give a range for the revised forecast.",
 "Service recovery":"I’d first check the impact and urgency of each case. I’d give both customers a clear owner and update time, escalate the case with the greatest immediate risk, and record what the next person needs to know.",
 "Project delivery":"I’d verify which milestones depend on the delayed work. I’d bring the owner two options with their scope and timing consequences, agree a decision, then update the teams whose plans change."
};
export function answerFor(question,source,role){
  const [round,prompt,cue]=question;
  const topic=terms(round+" "+prompt+" "+cue);
  const requirement=round==="Role fit" ? source.requirements.find(r=>r.line===cue) || source.requirements[0] :
    source.requirements.map(r=>({...r,score:overlap(r.terms,topic)})).sort((a,b)=>b.score-a.score)[0];
  const reqTerms=requirement?.terms || new Set();
  const technical=round==="Role exercise" || Object.hasOwn(practical,round);
  const topicTerms=terms(Object.hasOwn(practical,round)?round+" "+prompt:prompt);
  const ranked=source.facts.map(f=>{
    const focus=overlap(f.terms,topicTerms),match=overlap(f.terms,reqTerms);
    const score=focus*4+match*3+overlap(f.contextTerms,reqTerms)+Number(action.test(f.line))+Number(round==="Evidence" && /\d/.test(f.line));
    return {...f,score,focus,match};
  }).filter(f=>stories[round]?stories[round].test(f.line):technical?f.focus>0:round==="Role fit" && requirement?f.match>0:true)
    .sort((a,b)=>b.score-a.score);
  let fact=round==="Your questions"?null:ranked[0];
  if(Object.hasOwn(starTopics,round)){
    const modelAction=question[5]?.Action;
    const candidates=ranked.filter(f=>action.test(f.line.replace(/^I /i,"")) &&
      f.line.split(/\s+/).length>=4);
    const anchored=typeof modelAction==="string" && modelAction.trim().split(/\s+/).length>=3 &&
      candidates.find(f=>f.line.includes(modelAction));
    fact=anchored || candidates.find(f=>question[5] ? f.focus : f.focus || f.match || !source.requirements.length);
  }
  let spoken="",tip="";
  const shared=fact && requirement ? postingTerms(requirement.line).filter(t=>fact.terms.has([...terms(t)][0])).slice(0,2) : [];
  const example = fact && (action.test(fact.line) ? "I "+fact.line.charAt(0).toLowerCase()+fact.line.slice(1).replace(/[.!?]$/,"")+"." :
    /^I\b/i.test(fact.line) ? fact.line.replace(/[.!?]$/,"")+"." : "One example from my résumé is “"+fact.line+"”." );
  if(round==="Your questions"){
    spoken=requirement?'The posting mentions “'+requirement.line+'”. What would good progress on that responsibility look like after my first three months?':"What would you want me to have learned or delivered in my first three months?";
    tip="Listen for a concrete outcome. Ask who would evaluate it and what support is available.";
  }else if(technical){
    spoken=practical[round] || "My first step would be to "+cue.charAt(0).toLowerCase()+cue.slice(1);
    if(example) spoken+=" A related example from my background: "+example;
    tip="Walk through the first check aloud and say which finding would change your next step.";
  }else if(fact){
    spoken=example;
    if(round==="Introduction" && role!=="Your interview") spoken="For the "+role+" role, I’d start with a concrete example. "+spoken;
    if((round==="Role fit" || round==="Introduction") && shared.length) spoken+=" That experience connects to the posting’s emphasis on "+shared.join(" and ")+".";
    tip=({Introduction:"Use this as your opening example. Finish with why you want to do this work in the new role.",
      Collaboration:"Explain what each person wanted, what you proposed and how the decision was made.",
      Reflection:"Explain what you believed at the time, the signal you missed and what you changed.",
      Evidence:/\d/.test(fact.line)?"Explain how the figure was measured and which part of the result you personally influenced.":"Add the outcome you observed and how you checked it.",
      "Role fit":"Explain which part of this experience transfers to the quoted responsibility and what would be different here."})[round] || cue;
  }else{
    tip=stories[round]?"Add a real incident to your experience notes, including your decision and what happened. Then rebuild the guide.":"Add a concrete example to your résumé or experience notes, including your action and its outcome. Then rebuild the guide.";
  }
  return {spoken:generatedText(spoken),tip:generatedText(tip),fact,requirement:requirement?.line || "",role};
}
