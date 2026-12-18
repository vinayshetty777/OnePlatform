import { maintenance as privacyMaintenance } from "./privacy-mail.mjs";
import { localAccounts } from "./local-accounts.mjs";
import {pilotLimits,maintainCapacity} from "./capacity.mjs";
import {pruneServiceHistory} from "./service-ops.mjs";
import {localDraftQueue} from "./local-draft-queue.mjs";
import {configurePreviewOpenAI} from "./preview-openai.mjs";
import {prunePending as pruneReferrals} from "./referrals.mjs";
import {sourceEnvNames,logDailyJobSources} from "./job-sources.mjs";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { readFileSync } from "node:fs";
import worker,{refreshLocalJobFeeds} from "./dist/server/index.js";

const port = Number(process.argv.find(arg=>/^--port=\d+$/.test(arg))?.slice(7) || 8766);
const origin = `http://127.0.0.1:${port}`;
const cv = process.argv.includes("--cv");
// Keys for job sources, email sending and AI drafting can be kept in .env.local (KEY=value per line, not committed).
try {
  const { readFileSync } = await import("node:fs");
  for (const line of readFileSync(new URL(".env.local", import.meta.url), "utf8").split(String.fromCharCode(10))) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
} catch { /* No .env.local: keys come from the environment only. */ }
let localAtsTokens;
if(process.env.ATS_TENANT_CREDENTIALS){
  localAtsTokens=JSON.parse(process.env.ATS_TENANT_CREDENTIALS);
}
const env = {
  ATS_TENANT_CREDENTIALS:localAtsTokens,
  EUR_CHRISTMAS_2026:process.env.EUR_CHRISTMAS_2026 ?? "1",
  INDIA_PAYMENTS_PAUSED:process.env.INDIA_PAYMENTS_PAUSED ?? "1",
  FREE_JOB_SEARCH:process.env.FREE_JOB_SEARCH ?? "1",
  JOB_SOURCES_LOCAL_EXPANSION:"1",
  // Local pay-as-you-go defaults. Explicit environment ceilings below still win.
  ...(process.env.JSEARCH_API_KEY && {GOOGLE_JOBS_PROVIDER:"jsearch",JSEARCH_AUTO:"1",JSEARCH_MAX_PAGES:"1",
    PAID_SOURCES_ALWAYS:process.env.THEIRSTACK_API_KEY?"0":"1",PAID_MIN_FREE_RESULTS:"40"}),
  ...(process.env.THEIRSTACK_API_KEY && {THEIRSTACK_ENABLED:"1",THEIRSTACK_PRIMARY:"1",theirStackEvaluation:true}),
  ...(process.env.FANTASTIC_JOBS_API_KEY && {FANTASTIC_JOBS_ENABLED:"1"}),
  ...pilotLimits,OPS_MONITORING:"1",
  AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_MODEL:"gpt-6.1-terra",AI_REVIEW_MODEL:"gpt-5.4-nano",
  AI_MODEL_FAST:"",AI_MODEL_STANDARD:"gpt-6-luna",AI_MODEL_PREMIUM:"",AI_MODEL_COVER_LETTER:"",AI_MODEL_COVER_REVIEW:"gpt-5.4-mini",AI_MODEL_RESUME_EDIT_EVIDENCE:"",
  AI_FALLBACK_FAST:"",AI_FALLBACK_STANDARD:"",AI_FALLBACK_PREMIUM:"gpt-5.4-mini",
  AI_CONCURRENCY_FAST:"8",AI_CONCURRENCY_STANDARD:"8",AI_CONCURRENCY_PREMIUM:"8",
  AI_DAILY_LIMIT_FAST:"4000",AI_DAILY_LIMIT_STANDARD:"4000",AI_DAILY_LIMIT_PREMIUM:"4000",
  AI_TIER_FAST_ENABLED:"1",AI_TIER_STANDARD_ENABLED:"1",AI_TIER_PREMIUM_ENABLED:"1",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-5.4-nano#pricing. Account rate unverified.
  AI_PRICE_GPT_5_4_NANO_IN:"0.20",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-5.4-nano#pricing. Account rate unverified.
  AI_PRICE_GPT_5_4_NANO_OUT:"1.25",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-5.4-nano#pricing. Account rate unverified.
  AI_PRICE_GPT_5_4_NANO_CACHED:"0.02",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-5.4-mini#pricing. Account rate unverified.
  AI_PRICE_GPT_5_4_MINI_IN:"0.75",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-5.4-mini#pricing. Account rate unverified.
  AI_PRICE_GPT_5_4_MINI_OUT:"4.50",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-5.4-mini#pricing. Account rate unverified.
  AI_PRICE_GPT_5_4_MINI_CACHED:"0.075",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-6.1-terra#pricing. Account rate unverified.
  AI_PRICE_GPT_6_1_TERRA_IN:"1.00",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-6.1-terra#pricing. Account rate unverified.
  AI_PRICE_GPT_6_1_TERRA_OUT:"5.00",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-6.1-terra#pricing. Account rate unverified.
  AI_PRICE_GPT_6_1_TERRA_CACHED:"0.05",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-6-luna#pricing. Account rate unverified.
  AI_PRICE_GPT_6_LUNA_IN:"0.10",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-6-luna#pricing. Account rate unverified.
  AI_PRICE_GPT_6_LUNA_OUT:"0.50",
  // OpenAI public Standard API pricing, verified 2026-12-10: https://developers.openai.com/api/docs/models/gpt-6-luna#pricing. Account rate unverified.
  AI_PRICE_GPT_6_LUNA_CACHED:"0.01",
  ...Object.fromEntries([...sourceEnvNames.filter(key=>key!=="JOB_SOURCES_LOCAL_EXPANSION"),"JOB_API_DAILY_CALL_LIMIT",
    "STRIPE_SECRET_KEY","STRIPE_PRICE_ID","STRIPE_WEBHOOK_SECRET","STRIPE_INDIA_UPI_CONFIGURATION","INDIA_PAYMENT_PROVIDER","RAZORPAY_ACCOUNT_ID","RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET",
    "SUPPORT_INBOX","PRIVACY_CONTROLLER_NAME","PRIVACY_CONTROLLER_ADDRESS","RESEND_API_KEY","APPLY_FROM_EMAIL","APPLY_DAILY_LIMIT","FREE_AUTO_APPLY_LIMIT","FREE_PROJECT_LIMIT",
    "OPENAI_API_KEY","DRAFT_PROVIDER","MODEL_API_BASE_URL","MODEL_API_KEY","MODEL_API_MODEL","AI_REVIEW_MODEL","COPILOT_CHROME_URL","COPILOT_EDGE_URL",
    "ANTHROPIC_API_KEY","ANTHROPIC_MODEL","INTERVIEW_PROVIDER","OPS_MONITORING","CV_SEARCH_FREE_TEASER","CV_SEARCH_AI_REFINE","AI_MODEL_CV_SEARCH_PROFILE"].filter(key => process.env[key]).map(key => [key,process.env[key]])),
  ...Object.fromEntries(Object.entries(process.env).filter(([name])=>/^AI_(?:MODEL_|FALLBACK_|CONCURRENCY_|DAILY_(?:CALL_)?LIMIT|USER_DAILY_CALL_LIMIT|TIER_|PRICE_|EDIT_)/.test(name))),
  ...localAccounts(),
  ...Object.fromEntries(Object.keys(pilotLimits).filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
  ...(cv ? {
  LOCAL_CV_PREVIEW:true, OLLAMA_BASE_URL:"http://127.0.0.1:11434",
  // Normal preview enforces purchased access. --pro-preview is a local development fixture.
  PREVIEW_FREE_PLAN:!process.argv.includes("--pro-preview"),
  // --mail-sink logs application emails instead of sending them, for testing auto-apply.
  PREVIEW_MAIL_SINK:process.argv.includes("--mail-sink"),
  // --fake-jobs=<file.json> gives the daily auto-apply run a fixed list of jobs instead of the live sources, for tests.
  PREVIEW_FAKE_JOBS:(() => { const arg = process.argv.find(a => a.startsWith("--fake-jobs=")); if (!arg) return undefined;
    return JSON.parse(readFileSync(arg.slice("--fake-jobs=".length), "utf8")); })(),
  OLLAMA_MODEL:process.env.OLLAMA_MODEL,
} : {}),
};
configurePreviewOpenAI(env,process.argv);
if(cv && env.DRAFT_PROVIDER==="openai" && !env.MODEL_API_KEY && !env.OPENAI_API_KEY)
  console.warn("OpenAI drafting is off. Configure .env.local or use --shared-openai in a linked worktree.");
if(cv)env.DRAFT_QUEUE=localDraftQueue(batch=>worker.queue(batch,env));
if(env.DRAFT_PROVIDER!=="openai"){
  if(!process.env.AI_REVIEW_MODEL)delete env.AI_REVIEW_MODEL;
  if(!process.env.AI_MODEL_STANDARD)delete env.AI_MODEL_STANDARD;
  if(!process.env.AI_MODEL_COVER_LETTER)delete env.AI_MODEL_COVER_LETTER;
  if(!process.env.AI_MODEL_COVER_REVIEW)delete env.AI_MODEL_COVER_REVIEW;
  if(!process.env.AI_FALLBACK_PREMIUM)delete env.AI_FALLBACK_PREMIUM;
}
const rollUpJobUsage=()=>logDailyJobSources(env).catch(()=>console.warn("Could not roll up job source usage"));
rollUpJobUsage();
setInterval(rollUpJobUsage,3600000).unref();
if(env.NAV_JOB_FEED_TOKEN){
  const syncNav=()=>refreshLocalJobFeeds(env).catch(()=>console.warn("Could not synchronize the local NAV job feed"));
  setInterval(syncNav,30000).unref();
  syncNav();
}
setInterval(()=>{
  env.localAuth.clearExpiredSignups();
  Promise.resolve().then(()=>pruneReferrals(env)).catch(()=>console.error("Preview referral cleanup failed"));
  pruneServiceHistory(env).catch(()=>console.error("Preview service history cleanup failed"));
  privacyMaintenance(env).catch(()=>console.error("Privacy queue maintenance failed"));
},15*60*1000).unref();
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (url.pathname === "/brand-editor" && req.method === "GET") {
      res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"}).end(readFileSync(new URL("./brand-editor.html",import.meta.url)));
      return;
    }
    if (req.headers.host === "localhost:" + port && req.method === "GET") {
      res.writeHead(302,{Location:url.href}).end(); return;
    }
    const write = ["POST","PUT"].includes(req.method);
    // The Copilot extension calls its own endpoints from its extension origin, authenticated by its Copilot key.
    const fromCopilot = url.pathname.startsWith("/api/copilot/") && url.pathname !== "/api/copilot/connect" &&
      /^(?:chrome|moz)-extension:\/\//.test(req.headers.origin || "");
    if (url.origin !== origin || req.headers.host !== new URL(origin).host ||
        (write && req.headers.origin !== origin && !fromCopilot && !["/api/webhooks/stripe","/api/webhooks/razorpay"].includes(url.pathname))) {
      res.writeHead(403).end(); return;
    }
    const chunks = [];
    let size = 0;
    if (write) for await (const chunk of req) {
      size += chunk.length;
      if (size > 160000) {
        res.writeHead(413, {"Content-Type":"application/json"}).end(JSON.stringify({error:"Application input is too long."}));
        return;
      }
      chunks.push(chunk);
    }
    const response = await worker.fetch(new Request(url,{
      method:req.method, headers:req.headers, body:write ? Buffer.concat(chunks) : undefined,
    }), env,{waitUntil:promise=>promise.catch(()=>console.error("Preview background task failed"))});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if(response.body && response.headers.get("content-type")?.includes("application/x-ndjson")){
      // Forward early listings and propagate disconnects to the Worker.
      await pipeline(Readable.fromWeb(response.body),res);
    }else res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if(res.headersSent)res.destroy();
    else res.writeHead(500).end("Could not load the preview.");
  }
}).listen(port,"127.0.0.1",() => console.log(`Preview: ${origin}${cv ? "/resume-builder" : "/"}`));
setInterval(()=>maintainCapacity(env).catch(()=>console.error("Preview queue cleanup failed")),60000).unref();
setInterval(()=>import("./privacy-mail.mjs").then(mail=>mail.drainMail(env)).catch(()=>console.error("Mail retry failed")),60000).unref();
