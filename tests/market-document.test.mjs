import test from "node:test";
import assert from "node:assert/strict";
import {buildResume,emptyCover,parseCv,renderCoverHtml,renderResumeHtml} from "../studio-core.mjs";
import {marketDocumentDefaults,regionalEnglish,languageRule,detectLanguage} from "../global-language.mjs";
import {coverFrame} from "../cover-contract.mjs";
import {marketForCountry,offer} from "../prepaid.mjs";

test("market defaults affect English résumé paper, spelling, dates and private fields",()=>{
  const cv="Alex Morgan\nDate of birth: 1996-06-02\nMarital status: Single\nNationality: Example\nSummary\nOptimize and analyze reports, and organize weekly checks with the finance team.\nExperience\nData Analyst Mar 2022 – 2024\n• Analyzed reports.";
  const job="Data Analyst\nReview weekly finance reports and check data quality for the team.";
  for(const [country,lang,paper,summary] of [["us","en-US","letter","Professional Summary"],["gb","en-GB","a4","Personal statement"],["au","en-AU","a4","Summary"]]){
    const {doc}=buildResume({cvText:cv,jobText:job,country,preserveAll:true});
    const html=renderResumeHtml(doc);
    assert.equal(doc.sourceLanguage,lang);
    assert.equal(doc.settings.paper,paper);
    assert.equal(doc.settings.pages,1);
    assert.equal(doc.settings.minSize,10);
    assert.ok(html.includes(summary));
    if(country==="us"){assert.match(html,/Mar 2022/);assert.doesNotMatch(html,/Marital status|Nationality|1996-06-02/);}
  }
  assert.equal(regionalEnglish("Optimized and analyzed color data","en-GB"),"Optimised and analysed colour data");
  assert.equal(regionalEnglish("Optimised and analysed colour data","en-US"),"Optimized and analyzed color data");
  assert.equal(marketDocumentDefaults("ch").photoDefault,true);
  assert.equal(marketDocumentDefaults("nl").photoDefault,false);
  assert.equal(coverFrame("en-GB","Analyst","gb","Alex Morgan").closing,"Yours sincerely,");
  assert.equal(coverFrame("en-US","Analyst","us").closing,"Sincerely,");
  assert.equal(coverFrame("fr","Analyste","fr").subject,"Candidature : Analyste");
  assert.equal(coverFrame("es","Analista","es").subject,"Candidatura: Analista");
  assert.equal(coverFrame("pt-PT","Analista","pt").closing,"Com os melhores cumprimentos,");
});

test("currency catalog and added European profiles use the intended markets",()=>{
  for(const [country,currency,amount] of [["us","USD",1999],["gb","GBP",1699],["au","AUD",2999]]){
    const result=offer(marketForCountry(country),1);
    assert.equal(result.currency,currency);assert.equal(result.amount,amount);
  }
  for(const code of ["it","nl","pl","sv","da","cs"])assert.equal(languageRule(code).headings.length,8);
  assert.equal(detectLanguage("Senior Data Analyst"),"");
});

test("US phones survive CV parsing and both document templates",()=>{
  for(const phone of ["(512) 555-0147","+1 (512) 555-0147","512-555-0147","512.555.0147"]){
    const doc=parseCv("Alex Morgan\nalex@example.org | "+phone+"\nExperience\nData Analyst\nPrepared monthly reports.");
    assert.equal(doc.personal.phone,phone);
    assert.ok(renderResumeHtml(doc).includes(phone));
    const cover=emptyCover();cover.language="en-US";
    cover.sender={...doc.personal,location:"Austin, TX 78704"};
    cover.date="2026-12-10";
    const html=renderCoverHtml(cover);
    assert.ok(html.includes(phone));assert.doesNotMatch(html,/78704/);
  }
});
