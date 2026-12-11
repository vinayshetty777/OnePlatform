import test from "node:test";
import assert from "node:assert/strict";
import * as PDFLib from "pdf-lib";
import {getDocument} from "pdfjs-dist/legacy/build/pdf.mjs";
import {unzipSync,strFromU8} from "fflate";
import {buildResume,cleanCoverTitle,coverDocx,emptyCover,jobKeywords,renderCoverHtml,renderResumeHtml,resumeDocx,translateDoc} from "../studio-core.mjs";
import {generateCoverDraft} from "../cover-contract.mjs";
import {detectLanguage,styleGuidance,languageRule,dateRange,keywordSegments,stopWordsFor} from "../global-language.mjs";
import {searchablePdf} from "../unicode-pdf.mjs";

const samples=[
  ["en","Prepared weekly reports and checked the results before sharing them with the finance team.","(m/f/d)"],
  ["de","Berichte für das Team erstellt und die Ergebnisse vor der Weitergabe sorgfältig geprüft.","(w/m/d)"],
  ["fr","Préparer les rapports hebdomadaires et vérifier les résultats avant de les transmettre à l’équipe.","(h/f)"],
  ["es","Preparar los informes semanales y revisar los resultados antes de compartirlos con el equipo.","(H/M)"],
  ["pt-BR","Preparar relatórios semanais e conferir os resultados antes de compartilhar os dados com a equipe.","(m/v/x)"],
  ["hi","वित्त विभाग के लिए साप्ताहिक रिपोर्ट तैयार की और परिणामों की समीक्षा की।","(gn)"],
  ["ar","إعداد التقارير الأسبوعية ومراجعة النتائج قبل مشاركتها مع أعضاء فريق الشؤون المالية.","(f/m/d)"],
  ["he","הכנת דוחות שבועיים ובדיקת התוצאות לפני העברת המידע לחברי הצוות.","(k/m)"],
  ["ja","チーム向けの週次報告書の作成と、共有前の結果の確認を担当しました。","（m／w／div）"],
  ["zh","为财务团队编制每周报告，并在共享之前认真核对结果和相关数据。","(gn)"],
  ["ko","재무 팀의 주간 보고서를 작성하고 공유하기 전에 결과와 관련 데이터를 검토했습니다.","(w/m/d)"],
  ["ru","Подготовка еженедельных отчётов и проверка результатов перед передачей данных финансовой команде.","(gn)"],
  ["th","จัดทำรายงานประจำสัปดาห์และตรวจสอบผลลัพธ์ก่อนส่งข้อมูลให้ทีมการเงิน","(gn)"],
];
for(const [language,line,tag] of samples)test("global document workflow "+language,async()=>{
  const base=new Intl.Locale(language).language;
  assert.equal(detectLanguage(line),base);
  const [summary,experience,,skills]=languageRule(language).headings;
  const cv=["Alex Morgan",summary,line,experience,"Data Analyst 2022 – 2024","• "+line,skills,"PostgreSQL"].join("\n");
  const ad=Array(3).fill(line).join(" ")+" PostgreSQL PostgreSQL Nimbus Nimbus";
  const {doc}=buildResume({cvText:cv,jobText:ad,company:"Nimbus",preserveAll:true,country:"us"});
  assert.equal(doc.settings.paper,"letter");
  assert.equal(new Intl.Locale(doc.sourceLanguage).language,base);
  await translateDoc(doc,language,()=>assert.fail("redundant translation"));
  assert.equal(doc.language,language);
  const markup=renderResumeHtml(doc);
  assert.match(markup,new RegExp('lang="'+language+'"'));
  if(["he","ar"].includes(base))assert.match(markup,/dir="rtl"/);
  const xml=strFromU8(unzipSync(new Uint8Array(resumeDocx(doc)))["word/document.xml"]);
  assert.ok(xml.includes("Alex Morgan"));
  if(["he","ar"].includes(base))assert.match(xml,/w:bidi/);
  const keywords=jobKeywords(ad,doc,cv).map(row=>row.term);
  assert.ok(keywords.includes("postgresql"),keywords.join(", "));
  assert.ok(!keywords.some(term=>term.includes("nimbus")));
  assert.ok(stopWordsFor(language).size);
  assert.equal(cleanCoverTitle("Data Analyst "+tag),"Data Analyst");
  assert.match(styleGuidance(language),/Preserve each original verb form/);
  const cover=emptyCover();cover.language=language;cover.subject="Data Analyst "+tag;cover.paragraphs=[line];
  assert.ok(!renderCoverHtml(cover).includes(tag));
  const result=await generateCoverDraft({profile:cv,job:ad,language},{resume:doc,role:"Data Analyst",company:"Nimbus",skills:[],reference:{words:140,blocks:2}});
  assert.equal(result.validated,false);
  assert.ok(["retry","starter"].includes(result.source));
});

test("Unicode PDF text layer round-trips thirteen languages and Greek",async()=>{
  const texts=[...samples.map(sample=>sample[1]),"Ανάλυση δεδομένων"];
  const original=await PDFLib.PDFDocument.create();original.addPage();
  const data=await searchablePdf(PDFLib,await original.save(),[texts.map((text,index)=>({text,x:20,y:720-35*index,size:10}))]);
  const task=getDocument({data});
  try {
    const pdf=await task.promise;
    const extracted=(await (await pdf.getPage(1)).getTextContent()).items.map(item=>item.str).join(" ");
    for(const text of texts)assert.ok(extracted.includes(text.normalize("NFC")),text+" missing from "+extracted);
  } finally {await task.destroy();}
});
test("date ranges and word breaks use localized forms",()=>{
  assert.deepEqual("janv. 2022 – actuel".match(dateRange)?.slice(1),["janv. 2022","actuel"]);
  assert.deepEqual("2022年4月〜現在".match(dateRange)?.slice(1),["2022年4月","現在"]);
  for(const [text,lang] of [["日本語の文章","ja"],["财务数据分析","zh"],["จัดทำรายงานการเงิน","th"]])assert.ok(keywordSegments(text,lang).length>1);
});

test("English dates stay English on screen and in Word for a German account",()=>{
  const cv="Alex Morgan\nSummary\nPrepared weekly reports and checked the results before sharing them with the finance team.\nExperience\nData Analyst März 2022 – Juli 2024\n• Prepared weekly reports.";
  const {doc}=buildResume({cvText:cv,jobText:"Prepare weekly reports for the finance team and check the results.",preserveAll:true,country:"germany"});
  for(const output of [renderResumeHtml(doc),strFromU8(unzipSync(new Uint8Array(resumeDocx(doc)))["word/document.xml"])]){
    assert.match(output,/Mar 2022/);assert.match(output,/Jul 2024/);assert.doesNotMatch(output,/März|Juli/);
  }
  assert.equal(doc.settings.pages,1);
});

test("Arabic Word letters carry language, RTL runs and an LTR phone",()=>{
  const cover=emptyCover();cover.language="ar";cover.sender.name="أمل محمد";cover.sender.phone="+49 123 456 789";
  cover.paragraphs=["تحليل نتائج التقارير الأسبوعية، ومراجعتها."];
  const files=unzipSync(new Uint8Array(coverDocx(cover)));
  const xml=strFromU8(files["word/document.xml"]),styles=strFromU8(files["word/styles.xml"]);
  assert.match(styles,/w:lang w:val="ar"/);assert.match(styles,/Noto Naskh Arabic/);
  assert.match(xml,/<w:rtl\/>/);assert.match(xml,/<w:rtl w:val="0"\/><\/w:rPr><w:t[^>]*>\+49 123 456 789/);
  assert.match(xml,/الأسبوعية،/);
});
test("short labels do not pick an unrelated language",()=>{
  for(const sample of ["Senior Data Analyst","SQL, Python and Excel","Customer systems"])assert.equal(detectLanguage(sample),"");
});

test("posting noise and segmented skills are handled in their own language",()=>{
  const hi="हमारी कंपनी को साप्ताहिक रिपोर्ट और वित्तीय विश्लेषण तैयार करने का अनुभव चाहिए। उम्मीदवार को डेटा और परियोजना प्रबंधन का ज्ञान आवश्यक है।";
  assert.ok(jobKeywords(hi).some(row=>row.term==="विश्लेषण"));
  const ar="المهام\nتحليل البيانات المالية ومراجعة التقارير وإعداد لوحات المتابعة في الرياض باستخدام SQL وPython. العمل مع فريق التحليل المالي في بنك النور.";
  const terms=jobKeywords(ar,{sections:[],postingCompany:"بنك النور",postingLocation:"الرياض"}).map(row=>row.term);
  assert.ok(terms.includes("python"));assert.ok(!terms.some(term=>/المهام|بنك|النور|الرياض|وpython/u.test(term)));
  const es="En este puesto harás informes y vas a diseñar y desarrollar procesos con PostgreSQL. Revisarás los datos del sistema para el equipo.";
  assert.ok(!jobKeywords(es).some(row=>/harás|diseñar|desarrollar|revisarás/u.test(row.term)));
});
