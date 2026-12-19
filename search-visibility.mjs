import {guideCatalog} from "./search-guides.mjs";
import {editions} from "./weekly-examples.mjs";

// Use one public origin. Never derive canonical URLs from visitor headers,
// request parameters, account data or authenticated editor titles.
export const site = "https://oneplatformcareers.com";
export const appOrigin = "https://app.oneplatformcareers.com";
export const socialImage = "/media/one-platform-next-move.jpg";
const production = new Set([site,appOrigin]);
const publicPages = new Map([
  ["/", ["AI Resume Builder, ATS Checker & Job Search | One Platform",
    "Find jobs, tailor your resume to a posting and write a cover letter. Get unlimited free ATS checks with or without an account."]],
  ["/enhance-cv", ["Tailor Your CV to a Job Description | One Platform",
    "Compare your CV with a job posting, review keyword suggestions and preview one tailored resume free. Edit individual sections and export PDF or Word with Pro."]],
  ["/resume-builder", ["Online Resume Builder and CV Templates | One Platform",
    "Build a resume from scratch. Choose a template, organize your experience and skills, preview the page layout and download a PDF or Word file with Pro."]],
  ["/cover-letter", ["AI Cover Letter Generator from Your Resume | One Platform",
    "Draft a cover letter from your resume and the job description. Choose the company, language and length, edit each paragraph and export your letter with Pro."]],
  ["/jobs", ["AI Job Search by Resume, Skills and Location | One Platform",
    "Search jobs by title or use your CV to rank matches. Filter by country, region, experience and posting date, then tailor a resume and cover letter for a role."]],
  ["/tools/ats-checker", ["Free ATS Resume Checker Without Signup | One Platform",
    "Check your resume against a job description or link. See your match score, missing keywords and formatting issues. Unlimited free checks with no signup."]],
  ["/tools/interview-prep", ["Interview Prep and STAR Answer Practice | One Platform",
    "Prepare for a job interview using your resume and the job description. Practise role-specific questions and build STAR answers from your own experience."]],
]);
export const pathsFor=catalog=>[...publicPages.keys(),...Object.keys(catalog.pages)];
export const publicPaths=Object.freeze(pathsFor(guideCatalog()));
export function listing(path){
  if(path!=="/guides" && !path.startsWith("/guides/"))return publicPages.get(path);
  const page=guideCatalog().pages[path];
  return page && [page.title,page.description];
}
export function publicHost(url,env){
  return production.has(url.origin) && !(env.STRIPE_MODE==="live" && env.PUBLIC_LAUNCH!=="open");
}

// Resolve only paths in the published catalogue. Never redirect a private path,
// a protocol-relative address or the name of an unreleased guide here.
export function publicRoutePath(path){
  if(path.startsWith("//"))return null;
  const clean=path.toLowerCase().replace(/\/{2,}/g,"/").replace(/\/$/,"")||"/";
  return clean==="/robots.txt" || clean==="/sitemap.xml" || listing(clean) ? clean : null;
}

// Use editorial revisions for public pages, never the build or request time.
// The referral offer changed the home and tool pricing pages on 18 December.
const revisions=[
  ["/","2026-12-18"],["/enhance-cv","2026-12-18"],["/resume-builder","2026-12-18"],
  ["/cover-letter","2026-12-18"],["/jobs","2026-12-18"],
  ["/tools/ats-checker","2026-12-19"],["/tools/interview-prep","2026-12-16"]
];
// The directory changes when a regional series gains its first card. Later
// editions update the article only, leaving the directory's teaser unchanged.
const firstEditions=new Map();
for(const {market,date} of editions){
  if(!firstEditions.has(market) || date<firstEditions.get(market))firstEditions.set(market,date);
}
function sitemap(catalog){
  const revision=new Map(revisions);
  let directory="2026-12-19";
  for(const date of firstEditions.values())if(date<=catalog.slot && date>directory)directory=date;
  revision.set("/guides",directory);
  for(const {path,modified} of catalog.index)if(modified)revision.set(path,modified);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    pathsFor(catalog).map(path=>"  <url><loc>"+escape(site+path)+"</loc>"+
      (revision.has(path)?"<lastmod>"+revision.get(path)+"</lastmod>":"")+"</url>").join("\n")+"\n</urlset>\n";
}

export async function discovery(request,url,env){
  if(!["/robots.txt","/sitemap.xml"].includes(url.pathname) || !["GET","HEAD"].includes(request.method))return null;
  const live=publicHost(url,env);
  const robots=url.pathname==="/robots.txt";
  if(!robots && env.STRIPE_MODE==="live" && env.PUBLIC_LAUNCH!=="open"){
    return new Response(null,{status:503,headers:{"X-Robots-Tag":"noindex","Retry-After":"3600"}});
  }
  if(!robots && live && url.origin!==site)return Response.redirect(site+"/sitemap.xml",301);
  const headers={
    "Content-Type":(robots?"text/plain":"application/xml")+"; charset=utf-8",
    "Cache-Control":live?(robots?"public, max-age=300":"public, max-age=0, must-revalidate"):"no-store",
    "X-Content-Type-Options":"nosniff"
  };
  if(!live)headers["X-Robots-Tag"]="noindex";
  // Let search crawlers read noindex on sign-in and private HTML. API data
  // is separately access-controlled. Search crawlers share the same rules.
  const body=robots ? (live
    ? "User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: "+site+"/sitemap.xml\n"
    : "User-agent: *\nDisallow: /\n")
    : sitemap(guideCatalog());
  if(live){
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body));
    const tag='"'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("")+'"';
    headers.ETag="W/"+tag;
    if((request.headers.get("If-None-Match")||"").split(",").some(s=>s.trim()==="*" || s.trim().replace(/^W\//,"")===tag))
      return new Response(null,{status:304,headers});
  }
  return new Response(request.method==="HEAD"?null:body,{headers});
}

const name="One Platform";
export const escape=value=>value.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const label=title=>title.replace(/\s*[|·–—-]\s*One Platform(?: Careers)?$/i,"");
export function searchHead(path,env,indexable){
  const [title,description]=listing(path);
  const guideIndex=path.startsWith("/guides")?guideCatalog().index:[];
  const url=site+path;
  const guide=path.startsWith("/guides/");
  const org={"@type":"Organization","@id":site+"/#organization",name,url:site+"/",logo:site+"/media/one-platform-icon-180.png",
    sameAs:["https://www.linkedin.com/company/oneplatformcareers/","https://www.instagram.com/oneplatform.de/"]};
  const website={"@type":"WebSite","@id":site+"/#website",name,alternateName:"One Platform Careers",url:site+"/",publisher:{"@id":org["@id"]}};
  const page={"@type":path==="/guides"?"CollectionPage":"WebPage","@id":url+"#webpage",url,name:title,
    description,inLanguage:"en",isPartOf:{"@id":website["@id"]}};
  const graph=[org,website,page];
  if(path==="/tools/ats-checker"){
    page.mainEntity={"@id":url+"#checker"};
    graph.push({"@type":"WebApplication",...page.mainEntity,name:"One Platform ATS Checker",url:appOrigin+"/ats-checker",
      description,applicationCategory:"BusinessApplication",operatingSystem:"Any",publisher:{"@id":org["@id"]},
      isAccessibleForFree:true,featureList:["Résumé formatting checks","Job link import","Job description keyword comparison"]});
  }
  if(path!=="/"){
    const trail=[["/",name],...(guide?[["/guides","Guides"]]:[]),[path,label(title)]];
    page.breadcrumb={"@id":url+"#breadcrumb"};
    graph.push({"@type":"BreadcrumbList",...page.breadcrumb,itemListElement:trail.map(([part,text],i)=>({
      "@type":"ListItem",position:i+1,name:text,item:site+part
    }))});
  }
  if(path==="/guides"){
    page.mainEntity={"@id":url+"#articles"};
    graph.push({"@type":"ItemList",...page.mainEntity,numberOfItems:guideIndex.length,
      itemListElement:guideIndex.map(({path,heading},i)=>({"@type":"ListItem",position:i+1,name:heading,url:site+path}))});
  }
  if(guide){
    const {heading,modified,sources,parts}=guideIndex.find(item=>item.path===path);
    page.mainEntity={"@id":url+"#article"};
    graph.push({"@type":"Article",...page.mainEntity,headline:heading,url,description,inLanguage:"en",
      isAccessibleForFree:true,
      hasPart:parts.map(({id,title})=>({"@type":"WebPageElement","@id":url+"#"+id,
        url:url+"#"+id,name:title.replace(/<[^>]*>/g,"").replaceAll("&amp;","&")})),
      dateModified:modified,citation:sources?.map(({url})=>url),
      image:[site+"/media/one-platform-guides.jpg"],mainEntityOfPage:{"@id":page["@id"]},author:{"@id":org["@id"]},publisher:{"@id":org["@id"]}});
  }
  const ld=JSON.stringify({"@context":"https://schema.org","@graph":graph}).replaceAll("<","\\u003c");
  const tags=['<title>'+escape(title)+'</title>','<meta name="description" content="'+escape(description)+'">',
    '<link rel="canonical" href="'+url+'">',
    '<meta name="robots" content="'+(indexable?"index,follow,max-image-preview:large":"noindex,nofollow")+'">',
    '<script type="application/ld+json">'+ld+'</script>'];
  if(path==="/"){
    tags.push('<link rel="modulepreload" href="/cv-assets/reel-wall.js">',
      '<link rel="preload" as="image" href="/cv-assets/reel-0.jpg" fetchpriority="high">');
    if(indexable)for(const [field,token] of [["google-site-verification",env.GOOGLE_SITE_VERIFICATION],["msvalidate.01",env.BING_SITE_VERIFICATION]]){
      if(typeof token==="string" && /^[\w-]{10,160}$/.test(token))
        tags.push('<meta name="'+field+'" content="'+token+'">');
    }
  }
  return tags.join("\n");
}
