// Operator tooling only. Feed the public, anonymous Worker responses directly
// into OpenSEO. No crawler credentials, customer data or provider credits.
import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
import {site,escape,publicPaths} from "../search-visibility.mjs";
import {focusQueries} from "../weekly-examples.mjs";
import {audit} from "./seo-audit.mjs";
import {analyzeHtml,runPageReporters,findDuplicates,getIssueDescriptor} from "./vendor/open-seo/audit.mjs";

// Editorial starting queries for OpenSEO's Saved Keywords import. No search
// volume, positions or competitive estimates are inferred from the crawl.
const queries=new Map([
  ...focusQueries,
  ["/","AI job application tools"],
  ["/tools/ats-checker","free ATS resume checker"],
  ["/jobs","AI job search by resume"],
  ["/enhance-cv","tailor CV to job description"],
  ["/resume-builder","online resume builder with templates"],
  ["/cover-letter","AI cover letter generator from resume"],
  ["/tools/interview-prep","AI interview practice"],
  ["/guides","job application guides"],
  ["/guides/ats-resume","is 70 a good ATS score"],
  ["/guides/ats-score-example","ATS score example with sample resume and job description"],
  ["/guides/resume-bullet-examples","resume bullet point examples by job title"],
  ["/guides/tailor-resume","how to match resume keywords to a job description"],
  ["/guides/cover-letter","how to write a tailored cover letter"],
  ["/guides/germany-cv","CV format for jobs in Germany"],
  ["/guides/english-speaking-jobs-germany","English speaking jobs in Germany for students"],
  ["/guides/english-speaking-jobs-europe","how to find English speaking jobs in Europe"],
  ["/guides/career-change-resume-us","US career change resume examples"],
  ["/guides/off-campus-fresher-resume-india","off campus fresher resume with final year project"],
  ["/guides/us-resume","US resume format"],
  ["/guides/usajobs-federal-resume","two page federal resume example for USAJOBS"],
  ["/guides/uk-cv","UK CV format and example"],
  ["/guides/nhs-supporting-information","NHS supporting information example for admin"],
  ["/guides/australia-resume","Australian resume example and selection criteria"],
  ["/guides/india-resume","resume format for jobs in India"],
  ["/guides/search-jobs-by-resume","how to find jobs that match my skills"],
  ["/guides/first-resume","how to write a resume with no experience"],
  ["/guides/star-interview-answers","STAR interview answer example"]
]);

export async function review(get){
  const pages=new Map(),assets=new Set();
  await audit(get,(path,html,response,elapsed)=>{
    const data=analyzeHtml(html,site+path,response.status,Math.round(elapsed));
    const robots=response.headers.get("x-robots-tag");
    const headerCanonical=response.headers.get("link")?.match(/<([^>]+)>\s*;\s*rel="?canonical\b/i)?.[1];
    const links=data.links.filter(l=>l.isInternal && !l.isNofollow)
      .map(l=>new URL(l.targetUrl)).filter(u=>u.origin===site && !u.search && u.pathname!==path);
    pages.set(path,{...data,id:path,canonicalUrl:data.canonical,headerCanonicalUrl:headerCanonical?new URL(headerCanonical,data.url).href:null,
      isIndexable:!/\b(?:none|noindex)\b/i.test([robots,data.robotsMeta].join(" ")),xRobotsTag:robots,
      isHtml:true,fetchClass:"ok",inSitemap:true,crawlDepth:null,
      h1Count:data.h1s.filter(h=>h.trim()).length,imagesTotal:data.images.length,imagesMissingAlt:data.images.filter(i=>i.alt===null).length,
      contentHash:createHash("sha256").update(data.bodyText).digest("hex"),
      targets:new Set(links.map(l=>l.pathname))});
    if(!data.ogTitle || !data.ogDescription || !data.ogImage || !data.hasStructuredData)
      throw Error("Incomplete sharing or structured data on "+path);
    if(![site+"/media/one-platform-next-move.jpg?v=mono1",site+"/media/one-platform-guides.jpg?v=mono1"].includes(data.ogImage))
      throw Error("Unexpected preview image on "+path);
    assets.add(data.ogImage.slice(site.length));
  });
  for(const path of assets){
    const image=await get(path);
    if(!image.ok || !image.headers.get("content-type")?.startsWith("image/jpeg") ||
       (await image.arrayBuffer()).byteLength<1024)throw Error("Missing social image "+path);
  }
  const queue=new Set(["/"]);
  pages.get("/").crawlDepth=0;
  for(const path of queue){
    const page=pages.get(path);
    for(const target of page.targets){
      if(!pages.has(target))throw Error("Unknown internal destination on "+path);
      if(queue.has(target))continue;
      pages.get(target).crawlDepth=page.crawlDepth+1;
      queue.add(target);
    }
  }
  const all=[...pages.values()];
  if(queue.size!==pages.size)throw Error("Public pages unreachable by followable links");
  const findings=[...all.flatMap(runPageReporters),...findDuplicates(all)].map(({pageId,issueType})=>{
    const {severity,title,howToFix}=getIssueDescriptor(issueType);
    return {path:pageId,code:issueType,severity,title,howToFix};
  });
  return {findings,pages:all.map(page=>({path:page.id,query:queries.get(page.id),title:page.title,description:page.metaDescription,
    titleChars:page.title.length,descriptionChars:page.metaDescription.length,words:page.wordCount,
    links:page.targets.size,depth:page.crawlDepth,issues:findings.filter(f=>f.path===page.id).length}))};
}

export function report({pages,findings},mode){
  const rows=pages.map(p=>'<tr><td><a href="'+site+escape(p.path)+'">'+escape(p.path)+'</a><strong>'+escape(p.title)+'</strong><span>'+escape(p.description)+'</span><small>Suggested query · '+escape(p.query || "Unassigned")+'</small></td>'+
    [p.titleChars,p.descriptionChars,p.words,p.links,p.depth,p.issues].map(n=>'<td>'+n+'</td>').join("")+'</tr>').join("");
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>One Platform · OpenSEO audit</title><style>body{margin:4vw auto;max-width:1100px;padding:0 20px;font:16px/1.5 system-ui;color:#191919}h1{font-size:clamp(2rem,4vw,3rem);letter-spacing:-.05em;margin:.3em 0}section{overflow:auto}table{border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;border-bottom:1px solid #ddd;padding:13px 10px;vertical-align:top}th:first-child,td:first-child{text-align:left;min-width:250px}strong,span{display:block}a{color:#155a53}span,small,td a{font-size:14px;color:#555}header{background:#161616;color:white;padding:22px;border-radius:16px}header small{color:#ccc}</style>'+
    '<header><small>ONE PLATFORM &nbsp; / &nbsp; OPENSEO &nbsp; / &nbsp; '+escape(mode)+'</small><h1>'+pages.length+' public pages · '+findings.length+' findings</h1>'+
    '<small>'+new Date().toISOString().slice(0,10)+' UTC · Anonymous HTML, sitemap, metadata, links and social images</small></header>'+
    findings.map(f=>'<p><b>'+escape(f.path)+' · '+escape(f.title)+'</b><br>'+escape(f.howToFix)+'</p>').join("")+
    '<p>Links open the public website. Local changes appear there after release. Title and description lengths are in characters.</p>'+
    '<section><table><thead><tr><th>Page and search preview</th><th>Title</th><th>Description</th><th>Words</th><th>Links</th><th>Depth</th><th>Issues</th></tr></thead><tbody>'+rows+'</tbody></table></section>'+
    '<p>Technical checks use <a href="https://github.com/every-app/open-seo">OpenSEO</a>. Search positions, traffic and field performance require separate measurement.</p></html>';
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const live=process.argv.includes("--live"),mode=live?"live":"local";
  const app=live?null:(await import("../dist/server/index.js")).default;
  const results=await review(path=>live?fetch(site+path,{redirect:"manual",signal:AbortSignal.timeout(20000)})
    :app.fetch(new Request(site+path),{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"}));
  if(!live && results.pages.length!==publicPaths.length)throw Error("Missing public pages in local sitemap");
  const dir=new URL("../.seo-reports/",import.meta.url);
  await mkdir(dir,{recursive:true});
  const dest=new URL(mode+".html",dir);
  await writeFile(dest,report(results,mode));
  await writeFile(new URL(mode+".json",dir),JSON.stringify(results,null,2));
  await writeFile(new URL(mode+"-keywords.txt",dir),results.pages.map(p=>p.query).filter(Boolean).join("\n")+"\n");
  console.log(mode,results.pages.length,"pages checked",results.findings.length,"findings",fileURLToPath(dest));
  if(results.findings.length){console.table(results.findings.map(({path,code,severity})=>({path,code,severity})));process.exitCode=1;}
}
