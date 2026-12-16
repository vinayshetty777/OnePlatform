// No account, keys, AI requests or changes to Search Console. Default to the local build.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {site,listing} from "../search-visibility.mjs";

const required = ["/","/enhance-cv","/cover-letter","/jobs","/resume-builder","/tools/ats-checker","/tools/interview-prep","/guides"];
export async function audit(get,inspect) {
  async function read(path,format) {
    const start=performance.now();
    const response = await get(path);
    const elapsed=performance.now()-start;
    assert.equal(response.status,200,path+" returned "+response.status);
    assert.ok(response.headers.get("content-type")?.startsWith(format),path+" needs "+format);
    assert.doesNotMatch(response.headers.get("x-robots-tag")||"",/noindex/i,path);
    const text=await response.text();
    if(format==="text/html")inspect?.(path,text,response,elapsed);
    return text;
  }
  const robots = await read("/robots.txt","text/plain");
  assert.ok(robots.includes("Sitemap: "+site+"/sitemap.xml"));
  assert.doesNotMatch(robots,/^Disallow:\s*\/\s*$/im);
  const xml = await read("/sitemap.xml","application/xml");
  const paths = new Set();
  for (const [,value] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const {pathname} = new URL(value);
    assert.equal(value,site+pathname);
    assert.ok(listing(pathname),"Unexpected public URL");
    assert.ok(!paths.has(pathname),"Duplicate "+value);
    paths.add(pathname);
  }
  for(const path of required) assert.ok(paths.has(path),"Missing "+path);
  const queue=new Set(["/"]), titles=new Set(), descriptions=new Set(), rows=[];
  for(const path of queue){
    const body = await read(path,"text/html");
    const head = body.split("</head>")[0];
    const once = (html,re)=>{
      const matches = [...html.matchAll(re)];
      assert.equal(matches.length,1,path+" needs one "+re+" (found "+matches.length+")");
      return matches[0][1];
    };
    const title = once(head,/<title>([^<]+)<\/title>/gi);
    const description = once(head,/<meta name="description" content="([^"]+)"/gi);
    for(const [text,values] of [[title,titles],[description,descriptions]]){
      assert.ok(!values.has(text),"Duplicate metadata on "+path);
      values.add(text);
    }
    assert.equal(once(head,/<link rel="canonical" href="([^"]+)"/gi),site+path);
    assert.match(once(head,/<meta name="robots" content="([^"]+)"/gi),/^index,follow/);
    assert.equal(once(head,/<meta property="og:url" content="([^"]+)"/gi),site+path);
    once(body,/<h1(?:\s|>)/gi);
    const data = JSON.parse(once(head,/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi));
    const graph = data["@graph"];
    const page = graph.find(node=>node.url===site+path && node["@id"]===site+path+"#webpage");
    assert.ok(page && page.inLanguage==="en",path+" invalid WebPage");
    if(path!=="/")assert.ok(graph.some(node=>node["@type"]==="BreadcrumbList" && node.itemListElement.at(-1).item===site+path));
    if(path.startsWith("/guides/")) assert.ok(graph.some(node=>node["@type"]==="Article" && node.headline));
    const links = new Set();
    const visible = body.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
    for(const [,href] of visible.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi)){
      const u = new URL(href,site+path);
      if(u.origin!==site)continue;
      assert.ok(paths.has(u.pathname),path+" has an unlisted internal link");
      if(paths.has(u.pathname) && !u.search && u.pathname!==path){
        queue.add(u.pathname);
        links.add(u.pathname);
      }
    }
    rows.push({path,links:links.size,titleLength:title.length,descriptionLength:description.length});
  }
  assert.deepEqual([...paths].filter(p=>!queue.has(p)),[],"Unreachable from home without JavaScript");
  return rows;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const live=process.argv.includes("--live");
  const app=live?null:(await import("../dist/server/index.js")).default;
  const rows=await audit(path=>live?fetch(site+path,{redirect:"manual",signal:AbortSignal.timeout(15000)})
    :app.fetch(new Request(site+path),{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"}));
  console.table(rows);
  console.log((live?"Live":"Local build")+" — "+rows.length+" public pages passed.");
}
