import {previewImages} from "./preview-images.mjs";

const publicTitles = new Map([
  ["/", "One Platform · A résumé for your next move"],
  ["/enhance-cv", "Enhance CV · One Platform"],
  ["/resume-builder", "Résumé Builder · One Platform"],
  ["/cover-letter", "Cover Letter · One Platform"],
  ["/jobs", "Job Search · One Platform"],
  ["/register", "Join One Platform"],
  ["/login", "Sign in to One Platform"],
]);
const imagePath = "/media/one-platform-next-move.jpg";
const iconPath = "/media/one-platform-icon-64.png";
const iconLink = `<link rel="icon" type="image/png" sizes="64x64" href="${iconPath}">`;
const description = "Tailor your résumé to a job posting, write a cover letter, and prepare for the interview.";
const imageAlt = "One Platform. A résumé for your next move. A résumé folds into a green paper airplane.";

function shareHead(url) {
  const origin = url.hostname === "oneplatformcareers.com"
    ? "https://oneplatformcareers.com" : "https://app.oneplatformcareers.com";
  const title = publicTitles.get(url.pathname);
  return `<meta property="og:type" content="website">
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
    if (["GET","HEAD"].includes(request.method) && Object.hasOwn(previewImages, url.pathname))
      return imageResponse(request, previewImages[url.pathname]);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/cv-assets/")) return app.fetch(request, env, ctx);
    const publicPage = publicTitles.has(url.pathname);
    const headOnly = request.method === "HEAD" && publicPage;
    const response = await app.fetch(headOnly ? new Request(request, {method:"GET"}) : request, env, ctx);
    if (headOnly) return new Response(null, response);
    if (!response.body || !response.headers.get("Content-Type")?.includes("text/html") ||
        response.headers.has("Content-Disposition")) return response;
    const anonymousPreview = publicPage && request.method === "GET" && response.status === 200 &&
      !/(?:^|;\s*)__Host-role-desk-session=/.test(request.headers.get("Cookie") || "");
    const markup = iconLink + (anonymousPreview ? shareHead(url) : "");
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    const policy = headers.get("Content-Security-Policy") || "";
    if (/(?:^|;)\s*default-src 'none'\s*(?:;|$)/i.test(policy) && !/(?:^|;)\s*img-src\s/i.test(policy)) {
      headers.set("Content-Security-Policy", policy + "; img-src " + url.origin + iconPath);
    }
    const init = {headers, status:response.status, statusText:response.statusText};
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
