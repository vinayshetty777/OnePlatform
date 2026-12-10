import test from "node:test";
import assert from "node:assert/strict";
import {readCertificateImage} from "../certificate-images.mjs";

test("issuer page, redirect and relative metadata resolve to bounded public image bytes",async()=>{
  const steps=[new Response(null,{status:302,headers:{location:"/credential/1"}}),
    new Response('<meta content="/art.png?x=1&amp;y=2" property="og:image">',{headers:{"content-type":"text/html"}}),
    new Response(Uint8Array.from([1,2,3]),{headers:{"content-type":"image/png"}})];
  const urls=[];
  const blob=await readCertificateImage("https://www.credly.com/badges/example",{issuerOnly:true,request:async(url,options)=>{
    assert.equal(options.credentials,"omit");assert.equal(options.redirect,"manual");urls.push(url);return steps.shift();
  }});
  assert.equal(blob.type,"image/png");assert.equal(blob.size,3);assert.equal(urls.at(-1),"https://www.credly.com/art.png?x=1&y=2");
});
test("issuer lookup declines unapproved redirects, oversized files and pages without an image",async()=>{
  for(const response of [new Response("",{status:302,headers:{location:"https://other.example/image.png"}}),
      new Response("too big",{headers:{"content-type":"image/png","content-length":5000000}}),
      new Response("<title>Login</title>",{headers:{"content-type":"text/html"}})]){
    let calls=0;
    await assert.rejects(readCertificateImage("https://www.credly.com/badges/example",{issuerOnly:true,request:()=>{calls++;return response;}}));
    assert.equal(calls,1);
  }
});
