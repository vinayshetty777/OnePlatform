import { mkdir, readFile, writeFile } from "node:fs/promises";
import {fileURLToPath} from "node:url";
import { createHash } from "node:crypto";
import {POSTING_LIMIT} from "./posting-context.mjs";

import {languageChoices} from "./document-language.mjs";
const languageOptions=languageChoices().map(([code,name])=>`<option value="${code}">${name.replaceAll("&","&amp;").replaceAll("<","&lt;")}</option>`).join("") + '<option value="other">Other language code…</option>';
const root = new URL("./", import.meta.url);
const geography = await readFile(new URL("job-geo.mjs",root),"utf8");
const contract = await readFile(new URL("interview-contract.mjs",root),"utf8");
const workerSource = (await readFile(new URL("worker.mjs", root), "utf8"))
  .replace('import {detectLanguage,styleGuidance} from "./global-language.mjs";',"")
  .replace('import * as InterviewContract from "./interview-contract.mjs";', () => "const InterviewContract = (() => {" + contract.replace(/^export /gm,"") + ";return {questionList, validGuide};})();")
  .replace(/^import .* from "\.\/job-geo\.mjs";/m, () => geography.replace(/^export \{.*\};$/m,""));
// The shared résumé code also runs in the Worker (for the daily auto-apply run), wrapped so its names stay private.
const {build:bundle}=await import("esbuild");
const {outputFiles:[globalLanguages]}=await bundle({entryPoints:[fileURLToPath(new URL("global-language.mjs",root))],bundle:true,format:"esm",minify:true,write:false});

const coreSource = (await readFile(new URL("studio-core.mjs", root), "utf8"))
  .replace(/^import .* from "\.\/global-language\.mjs";/m,"")
  .replace(/^import .* from "\.\/generated-text\.mjs";/m,"")
  .replace(/^import .* from "\.\/document-language\.mjs";/m,"")
  .replace(/^export (?=(?:async )?function |const |let |class )/gm, "");
const coreExports = ["SECTION_TYPES","RESUME_TEMPLATES","coverReference","jobStrengths","postingCompany","postingTitle","translateDoc","emptyResume","atsReport", "parseCv", "withinPostingWindow", "searchRole", "titleMatches", "germanTitle", "migrateResume", "resumeText", "resumeDocx", "expandTitles", "pickJobs", "optimizeForJob", "coverLetterFor", "cleanAiLetter"];
// Stop the build if the Worker calls a shared function that is not in the list above (it would fail at run time).
coreExports.push("searchProfileFromCv","cvSearchTitle","jobMatch","jobMatchLevel","sameJobKey","cleanCvText");
coreExports.push("cleanCoverTitle","buildResume","cvContactLocation","previousApplicationTargets","emptyCover","coverBlocks","postingAddress","jobKeywords","withinJobSearchWindow");
const notBundled = [...new Set([...workerSource.matchAll(/StudioCore\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]))].filter(name => !coreExports.includes(name));
if (notBundled.length) throw new Error("worker.mjs uses StudioCore functions missing from coreExports in build.mjs: " + notBundled.join(", "));
const source = ['import {detectLanguage,baseLanguage,stopWordsFor,keywordSegments,keywordNoise,localizedHeading,dateRange,singleDate,currentRole,marketDocumentDefaults,formatCvDate,cvDateParts,localizedSection,languageRule,normalizeExperienceSummary,removeSummaryPronoun,regionalEnglish,styleGuidance} from "./global-language.mjs";',"const StudioCore = (() => {", coreSource, "return {" + coreExports.join(", ") + "};", "})();", workerSource].join(String.fromCharCode(10));
const auth = await readFile(new URL("email-auth.mjs", root), "utf8");
const brandMark = await readFile(new URL("brand-mark.svg", root), "utf8");
const {cvUpload}=await import("./cv-upload.mjs");
const menu = (await readFile(new URL("platform-menu.html", root), "utf8")).replace("__BRAND_MARK__", brandMark);
const cityField = await readFile(new URL("city-picker.html",root),"utf8");
async function toolPage(file) {
  let html = await readFile(new URL(file, root), "utf8");
  if(html.includes("__CV_UPLOAD_") || file==="tool-overview.html"){
    html=html.replace(/__CV_UPLOAD_([\w-]+)__/g,(_,id)=>cvUpload(id,{required:file==="ats-free.html",remove:file==="ats-checker.html"}))
      .replace("</head>",'<link rel="stylesheet" href="/cv-assets/cv-upload.css"></head>');
  }
  if(html.includes("__CITY_PICKER__"))html=html.replace("__CITY_PICKER__",()=>cityField)
    .replace("</head>",'<link rel="stylesheet" href="/cv-assets/city-picker.css"></head>');
  return decorate(html.replace("__DOCUMENT_LANGUAGES__",()=>languageOptions).replaceAll("__POSTING_LIMIT__",String(POSTING_LIMIT)).replace("__PLATFORM_MENU__", () => menu),file);
}
// Monochrome theme and motion layer on every page (see mono.mjs, theme.css, motion.mjs).
const {monoHtml,monoCss}=await import("./mono.mjs");
const SHOWCASE=new Set(["landing.html","home.html","plans.html","tool-overview.html","support.html","privacy-de.html","privacy-en.html","copilot-privacy.html"]);
function decorate(html,file){
  const showcase=SHOWCASE.has(file);
  const motion=["gsap.js","split-text.js",...(showcase?["scroll-trigger.js","flip.js","lenis.js"]:[]),"motion.js"].map(name=>'<script defer src="/cv-assets/'+name+'"></script>').join("");
  return monoHtml(html)
    .replace(/<html\b([^>]*)>/i,(_,attrs)=>"<html"+attrs+(showcase?' data-motion="showcase"':"")+">")
    // Auth pages (welcome.html) run under a nonce-only policy, so they skip the inline boot line.
    .replace(/<head\b([^>]*)>/i,(m)=>file==="welcome.html"?m:m+'<script>var c=document.documentElement.classList;c.add("op-js","op-motion");try{localStorage.getItem("op-motion")==="off"&&c.add("op-still")}catch(e){}</script>')
    .replace(/<\/head>/i,()=>'<link rel="stylesheet" href="/cv-assets/theme.css"><link rel="stylesheet" href="/cv-assets/ds.css"></head>')
    .replace(/<\/body>(?![\s\S]*<\/body>)/i,()=>motion+"</body>");
}
const page = await toolPage("index.html");
const profile = await toolPage("profile.html");
const freeAts=await toolPage("ats-free.html"), plans=await toolPage("plans.html");
const toolOverview=await toolPage("tool-overview.html");
const home = await toolPage("home.html");
const landing = decorate((await readFile(new URL("landing.html", root), "utf8")).replace("__BRAND_MARK__", brandMark),"landing.html");
const welcome = decorate(await readFile(new URL("welcome.html", root), "utf8"),"welcome.html");
const cv = await toolPage("cv.html");
const resumeBuilderPage = await toolPage("resume-builder.html");
const coverLetterPage = await toolPage("cover-letter.html");
const interviewPrepPage = await toolPage("interview-prep.html");
const atsCheckerPage = await toolPage("ats-checker.html");
const copilotPrivacyPage = decorate(await readFile(new URL("copilot-privacy.html", root), "utf8"),"copilot-privacy.html");
const cvPresets = JSON.parse((await readFile(new URL("cv-presets.json", root), "utf8")).replace(/^﻿/, ""));
const cvAssets = Object.fromEntries(await Promise.all(Object.entries({
  "document-language.mjs":"document-language.mjs",
  "cv.css": "cv.css",
  "cv.js": "cv.mjs",
  "studio.css": "studio.css",
  "cv-upload.css":"cv-upload.css",
  "cv-upload-ui.mjs":"cv-upload-ui.mjs",
  "tool-overview.css":"tool-overview.css",
  "theme.css":"theme.css",
  "ds.css":"ds.css",
  "auth-scene.js":"auth-scene.mjs",
  "reel-hero.css":"reel-hero.css",
  "reel-hero.js":"reel-hero.mjs",
  "reel-pose.js":"reel-pose.mjs",
  "reel-samples.js":"reel-samples.mjs",
  "pricing-access.js":"pricing-access.mjs",
  "pricing-card.mjs":"pricing-card.mjs",
  "cv-review.js": "cv-review.mjs",
  "cv-pages.js": "cv-pages.mjs",
  "document-download.mjs":"document-download.mjs",
  "preview-build.js":"preview-build.mjs",

  "pdf-lib.js":"node_modules/pdf-lib/dist/pdf-lib.min.js",
  "jspdf.js":"node_modules/jspdf/dist/jspdf.umd.min.js",
  "html2canvas.js":"node_modules/html2canvas/dist/html2canvas.min.js",
  "paged.js": "node_modules/pagedjs/dist/paged.min.js",
  "posting-history.js":"posting-history.mjs",
  "posting-context.mjs":"posting-context.mjs",
  "studio-ui.js": "studio-ui.mjs",
  "studio-core.js": "studio-core.mjs",
  "generated-text.mjs": "generated-text.mjs",
  "resume-builder.js": "resume-builder.mjs",
  "certificate-images.mjs":"certificate-images.mjs",
  "cover-letter.js": "cover-letter.mjs",
  "job-geo.js": "job-geo.mjs",
  "countries.mjs": "countries.mjs",
  "city-picker.js": "city-picker.mjs",
  "city-picker.css": "city-picker.css",
  "prep-library.js":"prep-library.mjs",
  "prep-studio.js":"prep-studio.mjs",
  "interview-studio.css":"interview-studio.css",
  "interview-prep.js": "interview-prep.mjs",
  "interview-answers.mjs": "interview-answers.mjs",
  "interview-contract.mjs": "interview-contract.mjs",
  "section-agent.js":"section-agent.mjs",
  "ats-handoff.js":"ats-handoff.mjs",
  "ats-upload.js":"ats-upload.mjs",
  "ats-free.js":"ats-free.mjs",
  "ats-checker.js": "ats-checker.mjs",
  "ats-rules.js": "ats-rules.mjs",
  "resume-pdf.js": "resume-pdf.mjs",
  "pdf.js": "node_modules/pdfjs-dist/build/pdf.min.mjs",
  "pdf-worker.js": "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "zip.js": "node_modules/fflate/esm/browser.js",
  "theme.css":"theme.css",
  "motion.js":"motion.mjs",
  "gsap.js":"node_modules/gsap/dist/gsap.min.js",
  "split-text.js":"node_modules/gsap/dist/SplitText.min.js",
  "scroll-trigger.js":"node_modules/gsap/dist/ScrollTrigger.min.js",
  "flip.js":"node_modules/gsap/dist/Flip.min.js",
  "lenis.js":"node_modules/lenis/dist/lenis.min.js",
}).map(async ([name, path]) => [name, await readFile(new URL(path, root), "utf8")])));
const cityDirectory=JSON.parse(await readFile(new URL("data/job-cities.json",root),"utf8"));
for(const [country,regions] of Object.entries(cityDirectory)){
  cvAssets["cities-"+country+".json"]=JSON.stringify({
    attribution:"City and region names adapted from GeoNames (https://www.geonames.org/).",
    license:"https://creativecommons.org/licenses/by/4.0/",regions
  });
}
cvAssets["city-picker.js"]=cvAssets["city-picker.js"].replace('from "./job-geo.mjs"', 'from "./job-geo.js"');
cvAssets["interview-answers.mjs"] = cvAssets["interview-answers.mjs"].replace('from "./studio-core.mjs"', 'from "./studio-core.js"');
cvAssets["studio-ui.js"] = cvAssets["studio-ui.js"].replace('from "./studio-core.mjs"', 'from "./studio-core.js"');
cvAssets["cv.js"] = "const CV_PRESETS = " + JSON.stringify(cvPresets) + ";\n" + cvAssets["cv.js"];
cvAssets["global-language.mjs"]=globalLanguages.text;
for(const name of ["studio.css","cv.css","cv-upload.css","tool-overview.css","city-picker.css","interview-studio.css"])cvAssets[name]=monoCss(cvAssets[name]);
const {outputFiles:[unicodePdf]}=await bundle({entryPoints:["unicode-pdf.mjs"],absWorkingDir:fileURLToPath(root),bundle:true,format:"esm",minify:true,write:false});
cvAssets["unicode-pdf.mjs"]=unicodePdf.text;
// Site-wide motion layer (GSAP + Lenis), bundled into one file.
const {outputFiles:[motion]}=await bundle({entryPoints:["motion.mjs"],absWorkingDir:fileURLToPath(root),bundle:true,format:"esm",minify:true,write:false,target:"es2020"});
cvAssets["motion.js"]=motion.text;
await mkdir(new URL("dist/server/",root),{recursive:true});
await writeFile(new URL("dist/server/global-language.mjs",root),globalLanguages.text);
const assetTags = Object.fromEntries(Object.entries(cvAssets).map(([name,content]) =>
  [name, '"' + createHash("sha256").update(content).digest("hex") + '"']));
await mkdir(new URL("dist/server/", root), { recursive: true });
const previewImages = {};
for (const [path, file, type] of [
  ["/media/one-platform-next-move.jpg", "one-platform-next-move.jpg", "image/jpeg"],
  ["/favicon.ico", "favicon.ico", "image/x-icon"],
  ["/media/one-platform-icon-64.png", "one-platform-icon-64.png", "image/png"],
]) {
  const bytes = await readFile(new URL("public/" + file, root));
  previewImages[path] = {type, size:bytes.length, data:bytes.toString("base64"),
    etag:'"' + createHash("sha256").update(bytes).digest("hex") + '"'};
}
await writeFile(new URL("dist/server/preview-images.mjs",root),"export const previewImages = " + JSON.stringify(previewImages) + ";\n");
await writeFile(new URL("dist/server/link-preview.mjs",root),await readFile(new URL("link-preview.mjs",root)));
await writeFile(new URL("dist/server/countries.mjs",root),cvAssets["countries.mjs"]);
await writeFile(new URL("dist/server/posting-context.mjs",root),cvAssets["posting-context.mjs"]);
await writeFile(new URL("dist/server/generated-text.mjs",root),cvAssets["generated-text.mjs"]);
await writeFile(new URL("dist/server/regional-search.mjs",root),await readFile(new URL("regional-search.mjs",root)));
await writeFile(new URL("dist/server/job-sources.mjs",root),await readFile(new URL("job-sources.mjs",root)));
await writeFile(new URL("dist/server/job-source-connectors.mjs",root),await readFile(new URL("job-source-connectors.mjs",root)));
await writeFile(new URL("dist/server/job-ats-registry.mjs",root),await readFile(new URL("job-ats-registry.mjs",root)));
await writeFile(new URL("dist/server/ats-rules.mjs",root),await readFile(new URL("ats-rules.mjs",root)));
await writeFile(new URL("dist/server/section-agent.mjs",root),await readFile(new URL("section-agent.mjs",root)));
await writeFile(new URL("dist/server/certificate-images.mjs",root),cvAssets["certificate-images.mjs"]);
await writeFile(new URL("dist/server/cover-contract.mjs",root),await readFile(new URL("cover-contract.mjs",root)));
await writeFile(new URL("dist/server/privacy-mail.mjs",root),await readFile(new URL("privacy-mail.mjs",root)));
await writeFile(new URL("dist/server/service-mail.mjs",root),await readFile(new URL("service-mail.mjs",root)));
for(const module of ["service-ops.mjs","legal-pages.mjs","document-language.mjs","billing-archive.mjs","ai-models.mjs","ai-drafting.mjs","cv-job-search.mjs"])await writeFile(new URL("dist/server/"+module,root),await readFile(new URL(module,root)));
await writeFile(new URL("dist/server/prepaid.mjs",root),await readFile(new URL("prepaid.mjs",root)));
await writeFile(new URL("dist/server/cv-upload.mjs",root),await readFile(new URL("cv-upload.mjs",root)));
await writeFile(new URL("dist/server/tool-overview.mjs",root),await readFile(new URL("tool-overview.mjs",root)));
await writeFile(new URL("dist/server/pricing-card.mjs",root),cvAssets["pricing-card.mjs"]);
await writeFile(new URL("dist/server/index.js",root),[
  'import application from "./application.mjs";',
  'import {withLinkPreviews} from "./link-preview.mjs";',
  'export * from "./application.mjs";',
  'export default withLinkPreviews(application);',
].join("\n"));
await writeFile(new URL("dist/server/application.mjs", root),
  source + "\nconst SUPPORT_PAGE="+JSON.stringify(await toolPage("support.html"))+";\nconst PRIVACY_DE="+JSON.stringify(decorate(await readFile(new URL("privacy-de.html",root),"utf8"),"privacy-de.html"))+";const PRIVACY_EN="+JSON.stringify(decorate(await readFile(new URL("privacy-en.html",root),"utf8"),"privacy-en.html"))+";\nconst FREE_ATS_PAGE="+JSON.stringify(freeAts)+";const PLANS_PAGE="+JSON.stringify(plans)+";\n" + auth + "\nconst PAGE = " + JSON.stringify(page) + ";\nconst HOME_PAGE = " + JSON.stringify(home) + ";\nconst PROFILE_PAGE = " + JSON.stringify(profile) + ";\nconst LANDING_PAGE = " + JSON.stringify(landing) + ";\nconst WELCOME = " + JSON.stringify(welcome) +
  ";\nconst TOOL_OVERVIEW_PAGE = " + JSON.stringify(toolOverview) + ";\nconst CV_PAGE = " + JSON.stringify(cv) + ";\nconst RESUME_BUILDER_PAGE = " + JSON.stringify(resumeBuilderPage) +
  ";\nconst COVER_LETTER_PAGE = " + JSON.stringify(coverLetterPage) + ";\nconst INTERVIEW_PREP_PAGE = " + JSON.stringify(interviewPrepPage) + ";\nconst ATS_CHECKER_PAGE = " + JSON.stringify(atsCheckerPage) +
  ";\nconst COPILOT_PRIVACY_PAGE = " + JSON.stringify(copilotPrivacyPage) +
  ";\nconst CV_ASSETS = " + JSON.stringify(cvAssets) + ";\nconst CV_ASSET_TAGS = " + JSON.stringify(assetTags) + ";\nconst CV_PRESETS = " + JSON.stringify(cvPresets) + ";\n");
