import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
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
  .replace(/^import .* from "\.\/cv-entry-groups\.mjs";/m,"")
  .replace(/^export (?=(?:async )?function |const |let |class )/gm, "");
const coreExports = ["SECTION_TYPES","RESUME_TEMPLATES","coverReference","jobStrengths","postingCompany","postingTitle","translateDoc","emptyResume","atsReport", "parseCv", "withinPostingWindow", "searchRole", "titleMatches", "germanTitle", "migrateResume", "resumeText", "resumeDocx", "expandTitles", "pickJobs", "optimizeForJob", "coverLetterFor", "cleanAiLetter"];
// Stop the build if the Worker calls a shared function that is not in the list above (it would fail at run time).
coreExports.push("COVER_TEMPLATES","coverTitleContext","coverSubjectLine","searchProfileFromCv","cvSearchTitle","jobMatch","jobMatchLevel","sameJobKey","cleanCvText");
coreExports.push("cvListingMatcher","renderResumeHtml","headlineFromPosting","cleanCoverTitle","buildResume","cvContactLocation","previousApplicationTargets","emptyCover","coverBlocks","postingAddress","jobKeywords","withinJobSearchWindow");
const notBundled = [...new Set([...workerSource.matchAll(/StudioCore\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]))].filter(name => !coreExports.includes(name));
if (notBundled.length) throw new Error("worker.mjs uses StudioCore functions missing from coreExports in build.mjs: " + notBundled.join(", "));
const source = ['import {groupedEntries,experienceSubheading,skillColumns} from "./cv-entry-groups.mjs";','import {detectLanguage,baseLanguage,stopWordsFor,keywordSegments,keywordNoise,localizedHeading,dateRange,singleDate,currentRole,marketDocumentDefaults,formatCvDate,cvDateParts,localizedSection,languageRule,letterSubject,normalizeExperienceSummary,removeSummaryPronoun,regionalEnglish,styleGuidance} from "./global-language.mjs";',"const StudioCore = (() => {", coreSource, "return {" + coreExports.join(", ") + "};", "})();", workerSource].join(String.fromCharCode(10));
const auth = await readFile(new URL("email-auth.mjs", root), "utf8");
const brandMark = await readFile(new URL("brand-mark.svg", root), "utf8");
const {cvUpload}=await import("./cv-upload.mjs");
const {workspaceFetch}=await import("./draft-client.mjs");
const menu = (await readFile(new URL("platform-menu.html", root), "utf8")).replace("__BRAND_MARK__", brandMark)
  .replace("/*__WORKSPACE_FETCH__*/ fetch",()=>workspaceFetch.toString());
const cityField = await readFile(new URL("city-picker.html",root),"utf8");
const motionAssets='<link rel="stylesheet" href="/cv-assets/platform-motion.css"><script defer src="/cv-assets/platform-motion.js"></script><script type="module" src="/cv-assets/motion-scenes.js"></script>';
const theme = page => page.replace("</head>",'<link rel="stylesheet" href="/cv-assets/platform-theme.css">'+motionAssets+'</head>');
async function toolPage(file) {
  let html = await readFile(new URL(file, root), "utf8");
  if(html.includes("__CV_UPLOAD_") || file==="tool-overview.html"){
    html=html.replace(/__CV_UPLOAD_([\w-]+)__/g,(_,id)=>cvUpload(id,{required:file==="ats-free.html",remove:file==="ats-checker.html"}))
      .replace("</head>",'<link rel="stylesheet" href="/cv-assets/cv-upload.css"></head>');
  }
  if(html.includes("__CITY_PICKER__"))html=html.replace("__CITY_PICKER__",()=>cityField)
    .replace("</head>",'<link rel="stylesheet" href="/cv-assets/city-picker.css"></head>');
  if(!html.includes("</head>"))throw Error("Missing theme insertion point in "+file);
  return theme(html).replace("__DOCUMENT_LANGUAGES__",()=>languageOptions).replaceAll("__POSTING_LIMIT__",String(POSTING_LIMIT)).replace("__PLATFORM_MENU__", () => menu);
}
const page = await toolPage("index.html");
const profile = await toolPage("profile.html");
const freeAts=await toolPage("ats-free.html"), plans=await toolPage("plans.html");
const toolOverview=await toolPage("tool-overview.html");
const home = await toolPage("home.html");
const landing = (await readFile(new URL("landing.html", root), "utf8")).replaceAll("__BRAND_MARK__", () => brandMark).replace("</head>",motionAssets+"</head>");
// Authentication pages use a strict CSP. Keep their styles inline and use system fonts.
const accountStyles = (await readFile(new URL("platform-theme.css",root),"utf8")).replace(/^@font-face.*$/gm,"");
const welcome = (await readFile(new URL("welcome.html", root), "utf8"))
  .replace("__BRAND_MARK__",()=>brandMark)
  .replace("</head>",()=>"<style>"+accountStyles+"</style></head>");
const cv = await toolPage("cv.html");
const resumeBuilderPage = await toolPage("resume-builder.html");
const coverLetterPage = await toolPage("cover-letter.html");
const interviewPrepPage = await toolPage("interview-prep.html");
const atsCheckerPage = await toolPage("ats-checker.html");
const copilotPrivacyPage = await readFile(new URL("copilot-privacy.html", root), "utf8");
const cvPresets = JSON.parse((await readFile(new URL("cv-presets.json", root), "utf8")).replace(/^﻿/, ""));
const cvAssets = Object.fromEntries(await Promise.all(Object.entries({
  "draft-client.mjs":"draft-client.mjs",
  "document-language.mjs":"document-language.mjs",
  "cv.css": "cv.css",
  "cv.js": "cv.mjs",
  "studio.css": "studio.css",
  "cv-upload.css":"cv-upload.css",
  "cv-upload-ui.mjs":"cv-upload-ui.mjs",
  "tool-overview.css":"tool-overview.css",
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
  "cv-entry-groups.mjs": "cv-entry-groups.mjs",
  "generated-text.mjs": "generated-text.mjs",
  "resume-builder.js": "resume-builder.mjs",
  "resume-guide.js": "resume-guide.mjs",
  "resume-guide.css": "resume-guide.css",
  "certificate-images.mjs":"certificate-images.mjs",
  "cover-letter.js": "cover-letter.mjs",
  "job-geo.js": "job-geo.mjs",
  "job-ranking.js": "job-ranking.mjs",
  "job-search.css": "job-search.css",
  "countries.mjs": "countries.mjs",
  "city-picker.js": "city-picker.mjs",
  "city-picker.css": "city-picker.css",
  "prep-library.js":"prep-library.mjs",
  "prep-studio.js":"prep-studio.mjs",
  "interview-studio.css":"interview-studio.css",
  "interview-prep.js": "interview-prep.mjs",
  "prep-chat.js":"prep-chat.mjs",
  "prep-chat-source.js":"prep-chat-source.mjs",
  "interview-answers.mjs": "interview-answers.mjs",
  "interview-contract.mjs": "interview-contract.mjs",
  "section-agent.js":"section-agent.mjs",
  "ats-handoff.js":"ats-handoff.mjs",
  "ats-upload.js":"ats-upload.mjs",
  "ats-free.js":"ats-free.mjs",
  "audience.js":"audience.mjs",
  "ats-guest.js":"ats-guest.mjs",
  "ats-checker.js": "ats-checker.mjs",
  "ats-rules.js": "ats-rules.mjs",
  "resume-pdf.js": "resume-pdf.mjs",
  "pdf.js": "node_modules/pdfjs-dist/build/pdf.min.mjs",
  "pdf-worker.js": "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "zip.js": "node_modules/fflate/esm/browser.js",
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
const {outputFiles:[unicodePdf]}=await bundle({entryPoints:["unicode-pdf.mjs"],absWorkingDir:fileURLToPath(root),bundle:true,format:"esm",minify:true,write:false});
cvAssets["unicode-pdf.mjs"]=unicodePdf.text;
await mkdir(new URL("dist/server/",root),{recursive:true});
await writeFile(new URL("dist/server/global-language.mjs",root),globalLanguages.text);
cvAssets["platform-theme.css"]=await readFile(new URL("platform-theme.css",root),"utf8");
cvAssets["platform-motion.js"]=await readFile(new URL("platform-motion.mjs",root),"utf8");
cvAssets["platform-motion.css"]=await readFile(new URL("platform-motion.css",root),"utf8");
cvAssets["platform-motion.css"]+="\n"+await readFile(new URL("tool-surfaces.css",root),"utf8");
cvAssets["motion-scenes.js"]=await readFile(new URL("motion-scenes.mjs",root),"utf8");
const {outputFiles:[reels]} = await bundle({
  entryPoints:["reel-wall.jsx"], absWorkingDir:fileURLToPath(root), bundle:true,
  format:"esm", minify:true, write:false, define:{"process.env.NODE_ENV":'"production"'}
});
cvAssets["reel-wall.js"]=reels.text;
cvAssets["reel-wall.css"]=await readFile(new URL("reel-wall.css",root),"utf8");
cvAssets["landing.css"]=await readFile(new URL("landing.css",root),"utf8");
cvAssets["landing.js"]=await readFile(new URL("landing.mjs",root),"utf8");
cvAssets["inter.woff2"]=await readFile(new URL(import.meta.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")),"base64");
cvAssets["instrument.woff2"]=await readFile(new URL(import.meta.resolve("@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2")),"base64");
for(const file of await readdir(new URL("public/reels/",root))){
  if(/^\d+\.(jpg|mp4)$/.test(file)) cvAssets["reel-"+file]=await readFile(new URL("public/reels/"+file,root),"base64");
}
const assetTags = Object.fromEntries(Object.entries(cvAssets).map(([name,content]) =>
  [name, '"' + createHash("sha256").update(content).digest("hex") + '"']));
await mkdir(new URL("dist/server/", root), { recursive: true });
const previewImages = {};
for (const [path, file, type] of [
  ["/media/one-platform-next-move.jpg", "one-platform-next-move.jpg", "image/jpeg"],
  ["/media/one-platform-guides.jpg", "one-platform-guides.jpg", "image/jpeg"],
  ["/media/one-platform-icon-180.png", "one-platform-icon-180.png", "image/png"],
  ["/favicon.ico", "favicon.ico", "image/x-icon"],
  ["/media/one-platform-icon-64.png", "one-platform-icon-64.png", "image/png"],
]) {
  const bytes = await readFile(new URL("public/" + file, root));
  previewImages[path] = {type, size:bytes.length, data:bytes.toString("base64"),
    etag:'"' + createHash("sha256").update(bytes).digest("hex") + '"'};
}
await writeFile(new URL("dist/server/preview-images.mjs",root),"export const previewImages = " + JSON.stringify(previewImages) + ";\n");
await writeFile(new URL("dist/server/link-preview.mjs",root),await readFile(new URL("link-preview.mjs",root)));
await writeFile(new URL("dist/server/measurement.mjs",root),await readFile(new URL("measurement.mjs",root)));
await writeFile(new URL("dist/server/signup-source.mjs",root),await readFile(new URL("signup-source.mjs",root)));
await writeFile(new URL("dist/server/countries.mjs",root),cvAssets["countries.mjs"]);
await writeFile(new URL("dist/server/posting-context.mjs",root),cvAssets["posting-context.mjs"]);
await writeFile(new URL("dist/server/generated-text.mjs",root),cvAssets["generated-text.mjs"]);
await writeFile(new URL("dist/server/regional-search.mjs",root),await readFile(new URL("regional-search.mjs",root)));
await writeFile(new URL("dist/server/job-sources.mjs",root),await readFile(new URL("job-sources.mjs",root)));
await writeFile(new URL("dist/server/capacity.mjs",root),await readFile(new URL("capacity.mjs",root)));
await writeFile(new URL("dist/server/interview-chat.mjs",root),await readFile(new URL("interview-chat.mjs",root)));
await writeFile(new URL("dist/server/job-source-connectors.mjs",root),await readFile(new URL("job-source-connectors.mjs",root)));
await writeFile(new URL("dist/server/job-ats-registry.mjs",root),await readFile(new URL("job-ats-registry.mjs",root)));
await writeFile(new URL("dist/server/ats-rules.mjs",root),await readFile(new URL("ats-rules.mjs",root)));
await writeFile(new URL("dist/server/section-agent.mjs",root),await readFile(new URL("section-agent.mjs",root)));
await writeFile(new URL("dist/server/certificate-images.mjs",root),cvAssets["certificate-images.mjs"]);
await writeFile(new URL("dist/server/cover-contract.mjs",root),await readFile(new URL("cover-contract.mjs",root)));
await writeFile(new URL("dist/server/privacy-mail.mjs",root),await readFile(new URL("privacy-mail.mjs",root)));
await writeFile(new URL("dist/server/service-mail.mjs",root),await readFile(new URL("service-mail.mjs",root)));
await writeFile(new URL("dist/server/ats-example.mjs",root),await readFile(new URL("ats-example.mjs",root)));
await writeFile(new URL("dist/server/resume-bullets.mjs",root),await readFile(new URL("resume-bullets.mjs",root)));
for(const module of ["cv-entry-groups.mjs","search-guides.mjs","regional-guides.mjs","weekly-examples.mjs","search-visibility.mjs","public-explainers.mjs","service-ops.mjs","legal-pages.mjs","document-language.mjs","billing-archive.mjs","ai-models.mjs","ai-drafting.mjs","cv-job-search.mjs"])await writeFile(new URL("dist/server/"+module,root),await readFile(new URL(module,root)));
await writeFile(new URL("dist/server/prepaid.mjs",root),await readFile(new URL("prepaid.mjs",root)));
await writeFile(new URL("dist/server/referrals.mjs",root),await readFile(new URL("referrals.mjs",root)));
await writeFile(new URL("dist/server/razorpay.mjs",root),await readFile(new URL("razorpay.mjs",root)));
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
  source + "\nconst APPLICATIONS_PAGE="+JSON.stringify(await toolPage("applications.html"))+";\nconst SUPPORT_PAGE="+JSON.stringify(await toolPage("support.html"))+";\nconst PRIVACY_DE="+JSON.stringify(await readFile(new URL("privacy-de.html",root),"utf8"))+";const PRIVACY_EN="+JSON.stringify(await readFile(new URL("privacy-en.html",root),"utf8"))+";\nconst FREE_ATS_PAGE="+JSON.stringify(freeAts)+";const PLANS_PAGE="+JSON.stringify(plans)+";\n" + auth + "\nconst PAGE = " + JSON.stringify(page) + ";\nconst HOME_PAGE = " + JSON.stringify(home) + ";\nconst PROFILE_PAGE = " + JSON.stringify(profile) + ";\nconst LANDING_PAGE = " + JSON.stringify(landing) + ";\nconst WELCOME = " + JSON.stringify(welcome) +
  ";\nconst TOOL_OVERVIEW_PAGE = " + JSON.stringify(toolOverview) + ";\nconst CV_PAGE = " + JSON.stringify(cv) + ";\nconst RESUME_BUILDER_PAGE = " + JSON.stringify(resumeBuilderPage) +
  ";\nconst COVER_LETTER_PAGE = " + JSON.stringify(coverLetterPage) + ";\nconst INTERVIEW_PREP_PAGE = " + JSON.stringify(interviewPrepPage) + ";\nconst ATS_CHECKER_PAGE = " + JSON.stringify(atsCheckerPage) +
  ";\nconst COPILOT_PRIVACY_PAGE = " + JSON.stringify(copilotPrivacyPage) +
  ";\nconst CV_ASSETS = " + JSON.stringify(cvAssets) + ";\nconst CV_ASSET_TAGS = " + JSON.stringify(assetTags) + ";\nconst CV_PRESETS = " + JSON.stringify(cvPresets) + ";\n");
