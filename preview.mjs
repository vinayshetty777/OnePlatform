import { createServer } from "node:http";
import worker from "./dist/server/index.js";

const port = 8766;
const origin = `http://127.0.0.1:${port}`;
const cv = process.argv.includes("--cv");
const env = cv ? {
  LOCAL_CV_PREVIEW:true, OLLAMA_BASE_URL:"http://127.0.0.1:11434",
  OLLAMA_MODEL:process.env.OLLAMA_MODEL,
} : {};
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    const read = req.method === "GET" && (["/","/login","/register"].includes(url.pathname) ||
      (cv && (url.pathname === "/enhance-cv" || url.pathname.startsWith("/cv-assets/"))));
    const write = cv && req.method === "POST" && url.pathname === "/api/draft" && req.headers.origin === origin;
    if (url.origin !== origin || (!read && !write)) {
      res.writeHead(404).end();
      return;
    }
    const chunks = [];
    let size = 0;
    if (write) for await (const chunk of req) {
      size += chunk.length;
      if (size > 70000) {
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
}).listen(port,"127.0.0.1",() => console.log(`Preview: ${origin}${cv ? "/enhance-cv" : "/"}`));
