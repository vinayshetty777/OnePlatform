import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import worker from "../dist/server/index.js";

test("public links advertise the branded preview in the initial HTML without sharing query strings", async () => {
  for (const host of ["oneplatformcareers.com","app.oneplatformcareers.com"]) {
    const origin = "https://" + host;
    for (const path of ["/","/enhance-cv","/register"]) {
      const request = new Request(origin + path + "?ref=private-test-value");
      const page = await worker.fetch(request, {});
      if (host==="oneplatformcareers.com" && path==="/register") {
        assert.equal(page.status,302);
        assert.equal(page.headers.get("Location"),"https://app.oneplatformcareers.com/register?ref=private-test-value");
        continue;
      }
      const canonical = path === "/register" ? origin : "https://oneplatformcareers.com";
      assert.equal(page.status, 200);
      const head = (await page.text()).split("</head>")[0];
      assert.ok(head.includes(`property="og:url" content="${canonical}${path}"`));
      assert.ok(head.includes(`property="og:image" content="${canonical}/media/one-platform-next-move.jpg?v=mono1"`));
      assert.match(head, /name="twitter:card" content="summary_large_image"/);
      assert.equal(head.match(/property="og:image"/g).length, 1);
      assert.ok(!head.includes("private-test-value"));
    }
  }
});

test("thumbnail and favicon serve the original bytes with public GET, HEAD and cache validation", async () => {
  for (const [path,file,type] of [
    ["/media/one-platform-next-move.jpg","one-platform-next-move.jpg","image/jpeg"],
    ["/media/one-platform-icon-180.png","one-platform-icon-180.png","image/png"],
    ["/media/one-platform-guides.jpg","one-platform-guides.jpg","image/jpeg"],
    ["/favicon.ico","favicon.ico","image/x-icon"],
    ["/media/one-platform-icon-64.png","one-platform-icon-64.png","image/png"],
  ]) {
    const url = "https://app.oneplatformcareers.com" + path;
    const bytes = await readFile(new URL("../public/"+file,import.meta.url));
    const get = await worker.fetch(new Request(url), {});
    assert.equal(get.status, 200);
    assert.equal(get.headers.get("Content-Type"), type);
    assert.equal(Number(get.headers.get("Content-Length")), bytes.length);
    assert.deepEqual(Buffer.from(await get.arrayBuffer()), bytes);
    const head = await worker.fetch(new Request(url,{method:"HEAD"}), {});
    assert.equal(head.status,200);
    assert.equal(await head.text(),"");
    const cached = await worker.fetch(new Request(url,{headers:{"If-None-Match":get.headers.get("etag")}}), {});
    assert.equal(cached.status,304);
  }
});

test("the browser icon is present on auth and support pages and stays separate from public share metadata", async () => {
  const origin = "https://app.oneplatformcareers.com";
  const path = "/media/one-platform-icon-64.png";
  for (const route of ["/login", "/register", "/confirm-email", "/privacy", "/support"]) {
    const response = await worker.fetch(new Request(origin+route), {});
    assert.ok((await response.text()).includes(`rel="icon" type="image/png" sizes="64x64" href="${path}?v=mono1"`),route);
    if (["/login","/register"].includes(route)) {
      const policy = response.headers.get("Content-Security-Policy");
      assert.ok(policy.includes("default-src 'none'"));
      assert.ok(policy.includes("img-src "+origin+path));
    }
  }
});
