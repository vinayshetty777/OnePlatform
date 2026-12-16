import {francAll} from "franc";
import {iso6393} from "iso-639-3";
import stopwords from "stopwords-iso" with {type:"json"};
import en from "./language-rules/en.mjs";
import de from "./language-rules/de.mjs";
import fr from "./language-rules/fr.mjs";
import es from "./language-rules/es.mjs";
import pt from "./language-rules/pt.mjs";
import hi from "./language-rules/hi.mjs";
import ar from "./language-rules/ar.mjs";
import he from "./language-rules/he.mjs";
import ja from "./language-rules/ja.mjs";
import zh from "./language-rules/zh.mjs";
import ko from "./language-rules/ko.mjs";
import ru from "./language-rules/ru.mjs";
import th from "./language-rules/th.mjs";

import it from "./language-rules/it.mjs";
import nl from "./language-rules/nl.mjs";
import pl from "./language-rules/pl.mjs";
import sv from "./language-rules/sv.mjs";
import da from "./language-rules/da.mjs";
import cs from "./language-rules/cs.mjs";

const rules={en,de,fr,es,pt,hi,ar,he,ja,zh,ko,ru,th,it,nl,pl,sv,da,cs};
const codes=new Map(iso6393.map(row=>[row.iso6393,row.iso6391 || row.iso6393]));
const stopwordSets=new Map();
export function baseLanguage(tag){
  try{return new Intl.Locale(tag).language;}catch{return "";}
}
export function detectLanguage(text){
  const sample=String(text || "").replace(/https?:\/\/\S+|\S+@\S+/g," ").replace(/[^\p{L}\p{M}\s]/gu," ").slice(0,2400).trim();
  if(sample.length<45 && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(sample))return "";
  if(/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sample))return "ja";
  if(/\p{Script=Hangul}/u.test(sample))return "ko";
  const european=["eng","deu","fra","spa","ita","nld","pol","por","swe","dan","ces","slk","slv","hrv","ron","hun","fin","est","lav","lit","cat","glg","isl","gle","eus","nob","nno","ell","mlt","tur","sqi","bos","srp"];
  const latin=/\p{Script=Latin}/u.test(sample) && !/[^\p{Script=Latin}\p{M}\s]/u.test(sample);
  const ranked=francAll(sample,{minLength:45,...(latin?{only:european}:{})});
  const [[code,score],runner=[]]=ranked;
  if(latin && sample.length<100 && score-(runner[1] || 0)<.025)return "";
  if(code==="und")return /\p{Script=Han}/u.test(sample)?"zh":"";
  const tag=codes.get(code) || "";
  if(["sv","da","nb","nn","no"].includes(tag)){
    const terms=sample.toLowerCase().split(/\s+/);
    const candidates=["sv","da","no"];
    const scores=candidates.map(locale=>[locale,terms.filter(word=>stopWordsFor(locale).has(word) &&
      candidates.filter(other=>other!==locale).every(other=>!stopWordsFor(other).has(word))).length]).sort((a,b)=>b[1]-a[1]);
    if(scores[0][1]>=2 && scores[0][1]>scores[1][1])return scores[0][0]==="no"?"nb":scores[0][0];
  }
  return ({cmn:"zh",arb:"ar",pes:"fa",ekk:"et"})[tag] || tag;
}
// Use a duration-led résumé fragment without changing the amount of experience.
export function normalizeExperienceSummary(text,tag){
  const language=baseLanguage(tag);
  if(language && language!=="en")return text;
  return String(text).replace(/(^|[.!?]\s+)(?:i(?: have|['’]ve)|has|have|having)\s+(?:(?:overall|a total of)\s+)?((?:(?:over|more than|nearly|almost|about|approximately|at least)\s+)?(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+years?)\s+of\s+((?:[\p{L}-]+\s+){0,3}experience)\b/giu,
    (_match,prefix,duration,experience)=>{
      const clean=duration.toLowerCase();
      return prefix+clean[0].toUpperCase()+clean.slice(1)+" of "+experience;
    });
}
export function removeSummaryPronoun(text,tag){
  text=normalizeExperienceSummary(text,tag);
  // Leave finite first-person clauses intact for the evidence-checked rewrite.
  const pattern=({de:"^ich bin\\s+(?=(?:ein(?:e)?\\s+)?\\p{Lu})",fr:"^je suis\\s+(?=un(?:e)?\\s)",
    nl:"^ik ben\\s+(?=een\\s)",en:"^i am\\s+(?=an?\\s)"})[baseLanguage(tag)] ?? languageRule(tag)?.firstPerson;
  if(!pattern)return text;
  return String(text).replace(new RegExp(pattern,"iu"),"").replace(/^\p{Ll}/u,c=>c.toLocaleUpperCase(tag||undefined));
}
export function languageRule(tag){return rules[baseLanguage(tag)];}
export function letterSubject(language,role,localized=""){
  const title=String(role || "").replace(/\s+/gu," ").trim();
  const lang=baseLanguage(language || "en");
  const label=rules[lang]?.frame?.subject;
  if(!title)return label || "";
  if(lang==="en")return "Application for "+title;
  if(lang==="de")return "Bewerbung als "+title;
  if(label)return label+(lang==="fr"?" : ":": ")+title;
  return localized.includes(title)?localized:title;
}
export function styleGuidance(tag,{semanticEdit=false}={}){
  return (languageRule(tag)?.style || "Identify the conventional résumé style for the source language and apply it where compatible with the original.")+
    (semanticEdit?" Preserve the action, time reference and level of responsibility. Same-strength synonyms and grammatical recasts are allowed.":
      " Preserve each original verb form and the writer’s level of responsibility.")+" Never introduce first-person present."+
    (["en-US","en-GB","en-AU","en-IE","en-NZ"].includes(tag)?" Use "+tag+" spelling consistently.":"");
}
export function keywordNoise(word,tag){
  if(baseLanguage(tag)==="en" && /^(?:prepare|qualified)$/iu.test(word))return true;
  switch(baseLanguage(tag)){
    case "es":return /^(?:harán|diseñar|desarrollar|implementar|colaborar|[\p{L}]+(?:arás|erás|irás))$/iu.test(word);
    case "de":return /^(?:wünschenswert|systemen|mitarbeitende[nr]?|bewerber(?:innen)?|kandidat(?:in|innen|en)?)$/iu.test(word);
    case "fr":return /^(?:réaliser|effectuer|développer|travailler|candidat(?:e|es|s)?|missions?)$/iu.test(word);
    case "it":return /^(?:sviluppare|realizzare|lavorare|candidat[oaie]|mansioni)$/iu.test(word);
    case "nl":return /^(?:amsterdam|hybride|ga|ontwikkelt|beheert|ontwikkelen|uitvoeren|werken|kandidaat|kandidaten|werkzaamheden|modelleert|analyseert|adviseert)$/iu.test(word);
    case "pl":return /^(?:rozwijać|realizować|pracować|kandydat(?:ka|ki|ów|ami)?|obowiązki)$/iu.test(word);
    case "pt":return /^(?:desenvolver|realizar|trabalhar|candidat[oa]s?|responsabilidades)$/iu.test(word);
    case "ar":return /^(?:المهام|المسؤوليات|المتطلبات|الوظيفة)$/u.test(word);
    case "ja":return /^(?:業務内容|仕事内容|応募資格|募集要項|業務|内容)$/u.test(word);
    default:return false;
  }
}
export function stopWordsFor(tag){
  const key=baseLanguage(tag);
  if(!stopwordSets.has(key))stopwordSets.set(key,new Set(stopwords[key] || []));
  return stopwordSets.get(key);
}
export function keywordSegments(text, tag){
  if(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(text))return [text];
  return Array.from(new Intl.Segmenter(tag || undefined,{granularity:"word"}).segment(text)).filter(s=>s.isWordLike).map(s=>s.segment);
}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const collate=s=>s.normalize("NFKC").toLowerCase().trim();
const months=new Map();
const headings=new Map();
const types=["summary","experience","education","skills","projects","languages","certifications","achievements"];
export const localizedSection=(type,tag)=>languageRule(tag)?.headings[types.indexOf(type)];
for(const [language,rule] of Object.entries(rules)){
  rule.headings.forEach((value,i)=>headings.set(collate(value),types[i]));
  for(const style of ["short","long"])for(let i=0;i<12;i++)
    {
      const name=new Intl.DateTimeFormat(language,{month:style,timeZone:"UTC",calendar:"gregory"}).format(Date.UTC(2020,i,1));
      const key=collate(name.replace(/\.$/,""));
      months.set(key,months.has(key) && months.get(key)!==i+1 ? 0 : i+1);
    }
}
export const localizedHeading=text=>headings.get(collate(text));
const present=[...new Set(Object.values(rules).flatMap(rule=>rule.current).concat(["in corso","obecnie","heden","günümüz","till date","aujourd'hui","idag","pågående"]))].sort((a,b)=>b.length-a.length).map(escape).join("|");
export const currentRole=value=>new RegExp("^(?:"+present+")$","iu").test(String(value||"").trim());
const year="(?:19|20)\\d{2}";
const monthNames=[...months.keys()].filter(m=>/^[\p{L}\p{M}]+$/u.test(m)).sort((a,b)=>b.length-a.length).map(escape).join("|");
const date="(?:(?:(?:"+monthNames+")\\.?\\s+|(?:0?[1-9]|1[0-2])[./]\\s*)"+year+"|"+year+"(?:年(?:\\d{1,2}月)?|[./-](?:0?[1-9]|1[0-2])(?!\\d))?)";
export const dateRange=new RegExp("("+date+")\\s*(?:[–—~〜～-]|to|bis|au|hasta|até)\\s*("+date+"|"+present+")","iu");
export const singleDate=new RegExp("^"+date+"$","iu");
export function cvDateParts(value){
  const text=String(value || "").trim();
  if(!text || currentRole(text))return {};
  const named=text.match(/^([\p{L}\p{M}]+)\.?\s+((?:19|20)\d{2})$/u);
  const iso=text.match(/^((?:19|20)\d{2})(?:年|[./-])(0?[1-9]|1[0-2])月?$/u);
  const numeric=text.match(/^(0?[1-9]|1[0-2])[./]((?:19|20)\d{2})$/u);
  const year=Number(named?.[2] || iso?.[1] || numeric?.[2]);
  const month=Number((named && months.get(collate(named[1]))) || iso?.[2] || numeric?.[1]);
  return {year:year || Number(text.match(/(?:19|20)\d{2}/)?.[0]),month};
}
export function formatCvDate(value,locale){
  const {year,month}=cvDateParts(value);
  if(!locale || !year || !month)return value;
  const format=languageRule(locale)?.dateFormat || {month:"short",year:"numeric"};
  if(locale==="en-US" || locale==="en-GB")return new Intl.DateTimeFormat("en-US",{month:"short",year:"numeric",timeZone:"UTC"}).format(Date.UTC(year,month-1,1));
  return new Intl.DateTimeFormat(locale,{...format,timeZone:"UTC",calendar:"gregory"}).format(Date.UTC(year,month-1,1));
}
const marketProfiles={
  us:{locale:"en-US",paper:"letter",noun:"résumé",summary:"Professional Summary",onePageUnder:120,privateFields:"us",letter:{greeting:"Dear Hiring Manager,",closing:"Sincerely,"}},
  gb:{locale:"en-GB",noun:"CV",summary:"Personal statement",privateFields:"uk",letter:{greeting:"Dear Sir or Madam,",closing:"Yours faithfully,"}},
  ie:{locale:"en-IE",noun:"CV",summary:"Personal statement",privateFields:"uk"},
  au:{locale:"en-AU",noun:"résumé",referees:true,workRights:true,letter:{greeting:"Dear Hiring Manager,",closing:"Kind regards,"}},
  nz:{locale:"en-NZ",noun:"résumé",referees:true,workRights:true,letter:{greeting:"Dear Hiring Manager,",closing:"Kind regards,"}},
  germany:{locale:"de-DE",noun:"Lebenslauf",photoDefault:true,signature:true},
  at:{locale:"de-AT",noun:"Lebenslauf",photoDefault:true,signature:true},
  ch:{locale:"de-CH",noun:"Lebenslauf",photoDefault:true,signature:true},
  fr:{locale:"fr-FR",noun:"CV",onePageUnder:36},es:{locale:"es-ES",noun:"CV",onePageUnder:36},it:{locale:"it-IT",noun:"CV",onePageUnder:36,consent:true},
  nl:{locale:"nl-NL",noun:"CV"},pl:{locale:"pl-PL",noun:"CV",consent:true},pt:{locale:"pt-PT",noun:"CV"},
  se:{locale:"sv-SE",noun:"CV"},dk:{locale:"da-DK",noun:"CV"},no:{locale:"nb-NO",noun:"CV"},fi:{locale:"fi-FI",noun:"CV"},
  ca:{locale:"en-CA",paper:"letter",noun:"résumé"}
};
export function marketDocumentDefaults(country){
  return {paper:"a4",photoDefault:false,noun:"CV",...(marketProfiles[country==="uk"?"gb":country] || {})};
}
const spellingPairs=[["analyze","analyse"],["organize","organise"],["optimize","optimise"],["prioritize","prioritise"],["standardize","standardise"],["visualize","visualise"],["color","colour"],["labor","labour"],["behavior","behaviour"],["center","centre"]];
export function regionalEnglish(text,locale){
  if(!["en-US","en-GB","en-AU","en-IE","en-NZ"].includes(locale))return text;
  const us=locale==="en-US";
  return String(text).replace(/\b[A-Za-z]+\b/g,word=>{
    const lower=word.toLowerCase();
    for(const [american,other] of spellingPairs){
      const from=us?other:american,to=us?american:other;
      if(lower===from || (/[sz]e$/.test(from) && [from+"d",from+"s",from.slice(0,-1)+"ing"].includes(lower)) || lower===from+"s"){
        const stem=lower.endsWith("ing")?to.slice(0,-1):to;
        const result=stem+lower.slice(lower.endsWith("ing")?from.length-1:from.length);
        return word===word.toUpperCase()?result.toUpperCase():word[0]===word[0].toUpperCase()?result[0].toUpperCase()+result.slice(1):result;
      }
    }
    return word;
  });
}
