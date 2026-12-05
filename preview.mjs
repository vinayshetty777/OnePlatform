import { createServer } from "node:http";
import worker from "./dist/server/index.js";

const port = 8766;
const origin = `http://127.0.0.1:${port}`;
createServer(async (req, res) => {
  if (req.method !== "GET") {
    res.writeHead(405, {Allow:"GET"}).end();
    return;
  }
  try {
    const url = new URL(req.url, origin);
    if (url.origin !== origin || !["/","/login","/register"].includes(url.pathname)) {
      res.writeHead(404).end();
      return;
    }
    const response = await worker.fetch(new Request(url), {});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end("Could not load the preview.");
  }
}).listen(port,"127.0.0.1",() => console.log(`Login preview: ${origin}/`));
