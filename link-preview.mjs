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
const description = "Tailor your résumé to a job posting, write a cover letter, and prepare for the interview.";
const imageAlt = "One Platform. A résumé for your next move. A résumé folds into a green paper airplane.";

function shareHead(url) {
  const origin = url.hostname === "oneplatformcareers.com"
    ? "https://oneplatformcareers.com" : "https://app.oneplatformcareers.com";
  const title = publicTitles.get(url.pathname);
  return `<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48 64x64">
<meta property="og:type" content="website">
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
    if (request.method !== "GET" && request.method !== "HEAD") return app.fetch(request, env, ctx);
    const url = new URL(request.url);
    if (Object.hasOwn(previewImages, url.pathname)) return imageResponse(request, previewImages[url.pathname]);
    if (!publicTitles.has(url.pathname)) return app.fetch(request, env, ctx);
    const headOnly = request.method === "HEAD";
    const response = await app.fetch(headOnly ? new Request(request, {method:"GET"}) : request, env, ctx);
    if (headOnly) return new Response(null, response);
    if (response.status !== 200 || !response.headers.get("Content-Type")?.includes("text/html") ||
        /(?:^|;\s*)__Host-role-desk-session=/.test(request.headers.get("Cookie") || "")) return response;
    const body = await response.text();
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    return new Response(body.replace(/<title>/i, () => shareHead(url) + "<title>"), {headers});
  }};
}
