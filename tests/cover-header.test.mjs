import test from "node:test";
import assert from "node:assert/strict";
import {cleanCoverTitle,emptyCover,renderCoverHtml} from "../studio-core.mjs";
test("the cover header uses the applicant headline while the subject uses the vacancy",()=>{
  for(const tag of ["(m/w/d)","(m/f/d)","(m/w/div)","(gn)"]){
    const cover=emptyCover();
    cover.sender.name="Alex Morgan";
    cover.sender.headline="Product Analyst";
    cover.job.role="Senior Product Analyst "+tag;
    cover.subject="Application: "+cover.job.role;
    const markup=renderCoverHtml(cover);
    const header=markup.match(/<header[^>]*>([\s\S]*?)<\/header>/)[1];
    assert.match(header,/Product Analyst/);
    assert.doesNotMatch(header,/Senior/);
    assert.ok(!markup.includes(tag));
    assert.equal(cleanCoverTitle(cover.job.role),"Senior Product Analyst");
  }
});
