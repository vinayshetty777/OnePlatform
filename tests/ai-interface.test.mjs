import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";

const root=new URL("../",import.meta.url);
const read=file=>readFileSync(new URL(file,root),"utf8");
const aiBrand=/\b(?:openai|chatgpt|ollama|luna|terra|gpt[- ]?\d[\w.-]*|anthropic|claude|qwen[\d.]*|gemini|deepseek)\b/i;

test("website copy, privacy notices and browser scripts omit AI vendor and model names",()=>{
  // Scan authored text, excluding generated language data and user/job content.
  const pages=readdirSync(root).filter(name=>name.endsWith(".html"));
  const scripts=[...read("build.mjs").matchAll(/"[^"]+\.(?:js|mjs)"\s*:\s*"([\w.-]+\.mjs)"/g)]
    .map(match=>match[1]);
  assert.ok(pages.includes("privacy-en.html") && pages.includes("privacy-de.html"));
  assert.ok(scripts.includes("prep-chat.mjs") && scripts.includes("interview-prep.mjs"));
  for(const name of new Set([...pages,...scripts,"landing.mjs","reel-wall.jsx","ats-rules.mjs","public-explainers.mjs","legal-pages.mjs"])){
    const match=read(name).match(aiBrand);
    assert.ok(!match,name+" exposes AI branding: "+match?.[0]);
  }
});
