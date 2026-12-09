import { maintenance as privacyMaintenance } from "./privacy-mail.mjs";
import { localAccounts } from "./local-accounts.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import worker from "./dist/server/index.js";

const port = 8766;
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
const env = {
  DRAFT_PROVIDER:"openai",MODEL_API_MODEL:"gpt-6.1-terra",
  ...Object.fromEntries(["USAJOBS_EMAIL","USAJOBS_API_KEY","ADZUNA_APP_ID","ADZUNA_APP_KEY","JSEARCH_API_KEY","JSEARCH_MAX_PAGES","OPENWEBNINJA_JOBS_PRODUCT","THEIRSTACK_API_KEY",
    "SEARCHAPI_API_KEY","SEARCHAPI_DAILY_LIMIT","SEARCHAPI_MAX_PAGES","NAUKRI_MAX_PAGES","JOOBLE_DE_KEY","JOOBLE_US_KEY","JOOBLE_IN_KEY","STRIPE_SECRET_KEY","STRIPE_PRICE_ID","STRIPE_WEBHOOK_SECRET","STRIPE_INDIA_UPI_CONFIGURATION","RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET",
    "SUPPORT_INBOX","PRIVACY_CONTROLLER_NAME","PRIVACY_CONTROLLER_ADDRESS","RESEND_API_KEY","APPLY_FROM_EMAIL","APPLY_DAILY_LIMIT","FREE_AUTO_APPLY_LIMIT","FREE_PROJECT_LIMIT",
    "OPENAI_API_KEY","DRAFT_PROVIDER","MODEL_API_BASE_URL","MODEL_API_KEY","MODEL_API_MODEL","COPILOT_CHROME_URL","COPILOT_EDGE_URL"].filter(key => process.env[key]).map(key => [key,process.env[key]])),
  ...localAccounts(),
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
setInterval(()=>{
  env.localAuth.clearExpiredSignups();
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
    }), env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end("Could not load the preview.");
  }
}).listen(port,"127.0.0.1",() => console.log(`Preview: ${origin}${cv ? "/resume-builder" : "/"}`));
