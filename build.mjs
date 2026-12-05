import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("./", import.meta.url);
const source = await readFile(new URL("worker.mjs", root), "utf8");
const auth = await readFile(new URL("email-auth.mjs", root), "utf8");
const page = await readFile(new URL("index.html", root), "utf8");
const welcome = await readFile(new URL("welcome.html", root), "utf8");
await mkdir(new URL("dist/server/", root), { recursive: true });
await writeFile(new URL("dist/server/index.js", root),
  source + "\n" + auth + "\nconst PAGE = " + JSON.stringify(page) + ";\nconst WELCOME = " + JSON.stringify(welcome) + ";\n");
