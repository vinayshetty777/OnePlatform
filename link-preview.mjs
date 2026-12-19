import {previewImages} from "./preview-images.mjs";
import {tagSignupLinks} from "./signup-source.mjs";
import {measurementFrame,measurementMarkup} from "./measurement.mjs";

import {listing,discovery,publicHost,publicRoutePath,searchHead,escape,site,appOrigin,socialImage} from "./search-visibility.mjs";

const authTitles = new Map([
  ["/register", "Join One Platform"],
  ["/login", "Sign in to One Platform"],
]);
const iconPath = "/media/one-platform-icon-64.png";
const iconLink = `<link rel="icon" type="image/png" sizes="64x64" href="${iconPath}?v=mono1">`;
const authDescription = "Tailor your résumé to a job posting, write a cover letter, and prepare for the interview.";
const touchIcon = '<link rel="apple-touch-icon" sizes="180x180" href="/media/one-platform-icon-180.png"><meta name="theme-color" content="#101010">';

function shareHead(url) {
  const origin = listing(url.pathname) ? site : appOrigin;
  const guide = url.pathname === "/guides" || url.pathname.startsWith("/guides/");
  const imagePath = (guide ? "/media/one-platform-guides.jpg" : socialImage)+"?v=mono1";
  const imageAlt = "One Platform. " + (guide ? "Job application guides." : "A résumé for every role.") + " Three overlapping résumé templates in black and white.";
  const [title,description] = (listing(url.pathname) || [authTitles.get(url.pathname),authDescription]).map(escape);
  const type = url.pathname.startsWith("/guides/") ? "article" : "website";
  return `<meta property="og:type" content="${type}">
<meta property="og:site_name" content="One Platform">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${origin}${url.pathname}">
<meta property="og:image" content="${origin}${imagePath}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${imageAlt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${origin}${imagePath}">
<meta name="twitter:image:alt" content="${imageAlt}">`;
}

function imageResponse(request, image) {
  const headers = {"Content-Type":image.type, "Cache-Control":"public, max-age=86400",
    "X-Content-Type-Options":"nosniff", "ETag":image.etag};
  const tags = (request.headers.get("If-None-Match") || "").split(",").map(tag => tag.trim().replace(/^W\//,""));
  if (tags.includes(image.etag) || tags.includes("*")) return new Response(null, {status:304, headers});
  headers["Content-Length"] = String(image.size);
  return new Response(request.method === "HEAD" ? null : Uint8Array.from(atob(image.data), c => c.charCodeAt(0)), {headers});
}

export function withLinkPreviews(app) {
  return {...app, async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Only the public catalog lives on the apex. Authentication, account data,
    // free builds and billing always stay on the original production app host.
    const alias = url.hostname === "www.oneplatformcareers.com";
    if(alias && url.pathname==="/audience/frame")return measurementFrame(request,env);
    const marketing = alias || url.hostname === "oneplatformcareers.com";
    if (marketing) {
      const path=url.pathname;
      const clean=publicRoutePath(path);
      const asset=path.startsWith("/cv-assets/") || Object.hasOwn(previewImages,path);
      const publicRoute=clean || asset;
      const crawlerFile=clean==="/robots.txt" || clean==="/sitemap.xml";
      // Only public paths on this host may upgrade here. Private redirects and API
      // restrictions below continue to apply even when a visitor uses HTTP.
      if (publicRoute && ["GET","HEAD"].includes(request.method) &&
          (alias || url.protocol==="http:" || (clean && clean!==path) || (crawlerFile && url.search))) {
        return Response.redirect(site + (clean || path) + (crawlerFile?"":url.search),301);
      }
      if(!publicRoute || alias){
        const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};
        // Never forward API bodies, credentials or arbitrary unknown paths.
        if(!["GET","HEAD"].includes(request.method) ||
          !/^\/(?:home|login|register|logout|confirm-email|resend-confirmation|forgot-password|reset-password|verify-email|profile|plans|application|applications|ats-checker|jobs\/prep|interview-prep|impressum|terms|withdraw|privacy|support|copilot\/privacy|germany|india|us|[a-z]{2})$/i.test(path)){
          return new Response("Page not found",{status:404,headers});
        }
        return new Response(null,{status:302,headers:{...headers,Location:appOrigin+path+url.search}});
      }
      // Never reinterpret a session issued on the former testing hostname.
      if(request.headers.has("Cookie") || request.headers.has("Authorization")){
        const safe=new Headers(request.headers);
        const price=(safe.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>/^__Host-one-platform-pricing=[a-z]+$/.test(v));
        safe.delete("Cookie");
        safe.delete("Authorization");
        if(price)safe.set("Cookie",price);
        request=new Request(request,{headers:safe});
      }
    }
    const file = await discovery(request,url,env);
    if (file) return file;
    if (["GET","HEAD"].includes(request.method) && Object.hasOwn(previewImages, url.pathname))
      return imageResponse(request, previewImages[url.pathname]);
    if (url.pathname.startsWith("/cv-assets/")) return app.fetch(request, env, ctx);
    const listed = listing(url.pathname);
    const auth = authTitles.has(url.pathname);
    const headOnly = request.method === "HEAD" && (listed || auth);
    const response = await app.fetch(headOnly ? new Request(request, {method:"GET"}) : request, env, ctx);
    const headers = new Headers(response.headers);
    const document = headers.get("X-Public-Document") === "1";
    headers.delete("X-Public-Document");
    const html = response.body && headers.get("Content-Type")?.includes("text/html") &&
      !headers.has("Content-Disposition") && !url.pathname.startsWith("/api/");
    const guest = html && (request.method === "GET" || headOnly) && response.status === 200 &&
      !/(?:^|;\s*)__Host-role-desk-session=/.test(request.headers.get("Cookie") || "");
    const catalog = guest && document && listed;
    const campaignOnly = [...url.searchParams.keys()].every(k=>/^(?:utm_\w+|gclid|fbclid|ref)$/i.test(k));
    const indexable = catalog && publicHost(url,env) && campaignOnly;
    if(indexable)headers.append("Link","<"+site+url.pathname+'>; rel="canonical"');
    if (!indexable) headers.set("X-Robots-Tag","noindex, nofollow");
    if (listed) headers.append("Vary","Cookie, Accept-Language");
    const init = {headers, status:response.status, statusText:response.statusText};
    if (!html) return new Response(response.body, init);
    const tracking=response.status===200 && (request.method==="GET" || url.pathname==="/confirm-email")
      ? measurementMarkup(url,env,headers,listed) : "";
    const markup = tracking + iconLink + (catalog ? touchIcon : "") + (catalog || (guest && auth) ? shareHead(url) : "");
    headers.delete("Content-Length");
    const policy = headers.get("Content-Security-Policy") || "";
    if (/(?:^|;)\s*default-src 'none'\s*(?:;|$)/i.test(policy) && !/(?:^|;)\s*img-src\s/i.test(policy)) {
      headers.set("Content-Security-Policy", policy + "; img-src " + url.origin + iconPath);
    }
    if (headOnly) return new Response(null,init);
    if (catalog) {
      // Replace the static fallback metadata in the head only, before any client JS.
      let body = await response.text();
      if(!url.pathname.startsWith("/guides") || url.searchParams.has("utm_medium") || url.searchParams.has("via"))
        body=tagSignupLinks(body,url);
      if(marketing)body=body.replace(/(<a\s[^>]*?href=")(\/(?:login|home|register|plans|applications|profile|ats-checker|jobs\/prep|support|impressum|terms|privacy|withdraw))(?=[?#"])/gi,
        (_,before,path)=>before+appOrigin+path);
      return new Response(body.replace(/<head>[\s\S]*?<\/head>/i, head=>head
        .replace(/<meta\s+name=["']description["'][^>]*>/gi,"")
        .replace(/<title>[^<]*<\/title>/i,()=>markup + searchHead(url.pathname,env,indexable))),init);
    }
    if (typeof HTMLRewriter !== "undefined") {
      let inserted = false;
      return new HTMLRewriter().on("title",{element(title) {
        if (!inserted) title.before(markup,{html:true});
        inserted = true;
      }}).transform(new Response(response.body, init));
    }
    const body = await response.text();
    return new Response(body.replace(/<title>/i, tag => markup + tag), init);
  }};
}
