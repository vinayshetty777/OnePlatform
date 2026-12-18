import test from "node:test";
import assert from "node:assert/strict";
import { regionalGuides } from "../regional-guides.mjs";
import { guides } from "../search-guides.mjs";
import { publicPaths } from "../search-visibility.mjs";

const markets = [
  ["/guides/english-speaking-jobs-europe", "CV", "europa.eu"],
  ["/guides/uk-cv", "CV", "gov.uk"],
  ["/guides/career-change-resume-us", "resume", "edu"],
  ["/guides/australia-resume", "resume", "gov.au"],
  ["/guides/off-campus-fresher-resume-india", "resume", "ac.in"]
];

test("regional guides have public directory links, local document names and working section anchors", () => {
  for (const [path, documentName] of markets) {
    assert.ok(publicPaths.includes(path), path);
    assert.ok(guides["/guides"].html.includes('href="' + path + '"'), path);
    const { html } = guides[path];
    assert.ok(html.includes('href="/ats-checker">Check my ' + documentName + ' free'), path);
    assert.ok(html.includes('href="#worksheet"'), path);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
      assert.equal(html.split('id="' + id + '"').length - 1, 1, path + "#" + id);
    }
  }
});

test("readers can follow the cited local career resources directly from each article", () => {
  for (const [path, , domain] of markets) {
    const { sources } = regionalGuides.find(guide => guide.path === path);
    assert.ok(sources.some(({ url }) => new URL(url).hostname.endsWith("." + domain)), path);
    const article = guides[path].html.match(/<article\b[^>]*>([\s\S]+?)<\/article>/)[1];
    for (const { title, url } of sources) {
      const link = new URL(url);
      assert.equal(link.protocol, "https:");
      assert.notEqual(link.pathname, "/", url);
      assert.doesNotMatch(url, /utm_|["<>]/i);
      assert.doesNotMatch(title, /[<>&]/);
      assert.ok(article.includes('href="' + url + '">' + title + '</a>'), path + " missing " + title);
    }
  }
});

test("regional examples retain the language and application context of the vacancy", () => {
  const europe = guides["/guides/english-speaking-jobs-europe"].html;
  assert.match(europe, /lang="es">Analista de datos[^<]*Informes en inglés/);
  assert.match(europe, /B2 reading, B1 spoken interaction \(self-assessed\)/);
  const uk = guides["/guides/uk-cv"].html;
  assert.match(uk, /Personal statement excerpt/);
  assert.match(uk, /anonymised CV/);
  const us = guides["/guides/career-change-resume-us"].html;
  assert.match(us, /academic CV/);
  assert.match(us, /Shift Lead · North Street Market · Chicago, IL/);
  const australia = guides["/guides/australia-resume"].html;
  assert.match(australia, /Australian Public Service \(APS\)/);
  assert.match(australia, /Sample response · Explaining a change to a customer/);
});
