import {test} from "node:test";
import assert from "node:assert/strict";
import {renderOverview} from "../tool-overview.mjs";
const overview=(country,opts={})=>renderOverview("/enhance-cv",{
  country,locale:"en-US",signedIn:true,indiaPaused:true,scope:"us germany fr gb au india",paidScope:"us germany fr",...opts
});
const offer=country=>overview(country).match(/<div class="preview-pass">[\s\S]*?<\/div>\s*<a [^>]+>[^<]+<\/a>/)?.[0];

test("saved previews show a real entry pass, its duration, and US tax language",()=>{
  for(const country of ["germany","fr"]){
    assert.match(offer(country),/€3\.99 for 1 week\. Pay once, no automatic renewal/);
    assert.match(offer(country),/PDF or Word/);
  }
  assert.match(offer("us"),/\$19\.99 for 1 month plus applicable sales tax/);
  assert.doesNotMatch(overview("germany",{signedIn:false}),/preview-pass/);
});

test("paused countries retain the preview without a checkout prompt",()=>{
  for(const country of ["gb","au","india","unknown"]){
    const text=overview(country);
    assert.match(text,/New purchases are unavailable/);
    assert.doesNotMatch(text,/id="preview-upgrade"|Upgrade to Pro to build/);
  }
});
