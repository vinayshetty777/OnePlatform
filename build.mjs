import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("./", import.meta.url);
const source = await readFile(new URL("worker.mjs", root), "utf8");
const auth = await readFile(new URL("email-auth.mjs", root), "utf8");
const page = await readFile(new URL("index.html", root), "utf8");
const welcome = await readFile(new URL("welcome.html", root), "utf8");
const cv = await readFile(new URL("cv.html", root), "utf8");
const cvPresets = JSON.parse((await readFile(new URL("cv-presets.json", root), "utf8")).replace(/^\uFEFF/, ""));
const cvAssets = Object.fromEntries(await Promise.all(Object.entries({
  "cv.css": "cv.css",
  "cv.js": "cv.mjs",
  "pdf.js": "node_modules/pdfjs-dist/build/pdf.min.mjs",
  "pdf-worker.js": "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "zip.js": "node_modules/fflate/esm/browser.js",
}).map(async ([name, path]) => [name, await readFile(new URL(path, root), "utf8")])));
cvAssets["cv.js"] = "const CV_PRESETS = " + JSON.stringify(cvPresets) + ";\n" + cvAssets["cv.js"];
await mkdir(new URL("dist/server/", root), { recursive: true });
await writeFile(new URL("dist/server/index.js", root),
  source + "\n" + auth + "\nconst PAGE = " + JSON.stringify(page) + ";\nconst WELCOME = " + JSON.stringify(welcome) +
  ";\nconst CV_PAGE = " + JSON.stringify(cv) + ";\nconst CV_ASSETS = " + JSON.stringify(cvAssets) +
  ";\nconst CV_PRESETS = " + JSON.stringify(cvPresets) + ";\n");
