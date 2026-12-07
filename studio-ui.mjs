// Shared browser helpers for the Resume builder and Cover letter editor:
// local cache with timestamps, account sync, and drag-to-reorder.
// Served as /cv-assets/studio-ui.js.

// ---------- Local cache ----------

export function readLocal(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key));
    if (!raw) return null;
    // Older saves stored the document directly, without a timestamp.
    if (raw.doc && typeof raw.updatedAt === "number") return raw;
    return {doc: raw, updatedAt: 0};
  } catch {
    return null;
  }
}

export function writeLocal(key, doc, updatedAt) {
  try {
    localStorage.setItem(key, JSON.stringify({doc, updatedAt}));
    return true;
  } catch {
    return false;
  }
}

// ---------- Account sync ----------

// Returns {document, updatedAt}, or null when the server cannot be reached (for example the local preview).
export async function fetchRemote(kind) {
  try {
    const response = await fetch("/api/studio/" + kind, {headers: {Accept: "application/json"}});
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function pushRemote(kind, document) {
  const response = await fetch("/api/studio/" + kind, {
    method: "PUT",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({document}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || "Could not save to your account.");
  return data;
}

// Chooses the newer of the local cache and the account copy, and returns the document to show.
export async function loadDocument(kind, localKey, migrate, fallback) {
  const local = readLocal(localKey);
  const remote = await fetchRemote(kind);
  if (remote?.document && remote.updatedAt > (local?.updatedAt || 0)) {
    const doc = migrate(remote.document);
    writeLocal(localKey, doc, remote.updatedAt);
    return {doc, updatedAt: remote.updatedAt, synced: true};
  }
  if (local) {
    return {doc: migrate(local.doc), updatedAt: local.updatedAt, synced: Boolean(remote), needsPush: Boolean(remote) && local.updatedAt > 0};
  }
  return {doc: fallback(), updatedAt: 0, synced: Boolean(remote)};
}

// Debounced saver: writes the local cache immediately and pushes to the account after a pause.
export function createSaver(kind, localKey, onStatus) {
  let timer;
  let latest;
  return function save(doc) {
    latest = doc;
    const now = Date.now();
    const cached = writeLocal(localKey, doc, now);
    clearTimeout(timer);
    onStatus(cached ? "Saving…" : "Could not save in this browser. Export a JSON copy.");
    timer = setTimeout(async () => {
      try {
        const result = await pushRemote(kind, latest);
        writeLocal(localKey, latest, result.updatedAt);
        onStatus("Saved to your account " + new Date().toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"}));
      } catch (error) {
        onStatus(cached ? "Saved in this browser. " + (error.message || "Sync will retry on the next change.") : "Could not save.");
      }
    }, 1200);
  };
}

// ---------- Drag to reorder ----------

let activeDrag = null;

// Makes a card reorderable by dragging its handle. `source()` returns {group, index} at render time.
// Cards only accept drops from the same group, so sections and entries cannot be mixed up.
export function makeReorderable(card, handle, source, onMove) {
  handle.addEventListener("mousedown", () => { card.draggable = true; });
  // dragstart and dragend bubble, so ignore events that began inside a nested card.
  card.addEventListener("dragstart", event => {
    if (event.target !== card) return;
    const current = source();
    activeDrag = current;
    event.dataTransfer.setData("text/plain", "studio-reorder");
    event.dataTransfer.effectAllowed = "move";
    card.classList.add("dragging");
  });
  card.addEventListener("dragend", event => {
    if (event.target !== card) return;
    card.draggable = false;
    card.classList.remove("dragging");
    activeDrag = null;
  });
  card.addEventListener("dragover", event => {
    if (activeDrag && activeDrag.group === source().group) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }
  });
  card.addEventListener("drop", event => {
    if (!activeDrag || activeDrag.group !== source().group) return;
    event.preventDefault();
    event.stopPropagation();
    const from = activeDrag.index;
    const to = source().index;
    activeDrag = null;
    if (from !== to) onMove(from, to);
  });
}

export function moveInList(list, from, to) {
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
}

// ---------- Page fitting ----------

// Usable height of one printed page in CSS pixels: paper height minus the 15 mm top and bottom margins.
// A 2 % allowance keeps a line from being cut at a page break.
export const CONTENT_PX = {
  a4: (297 - 30) * 96 / 25.4 * 0.98,
  letter: (279.4 - 30) * 96 / 25.4 * 0.98,
};

// Candidate font sizes and line heights, from the user's settings downwards.
function fitLadder(size, leading) {
  const sizes = [size, 10.5, 10, 9.5, 9].filter((s, i, all) => s <= size && all.indexOf(s) === i);
  const leadings = [leading, 1.3, 1.25, 1.2].filter((l, i, all) => l <= leading + 1e-9 && all.indexOf(l) === i);
  const ladder = [];
  for (const l of leadings) for (const s of sizes) ladder.push({size: s, leading: l});
  return ladder;
}

// Renders each candidate into the sheet, measures the real height and returns the first that fits the target.
// Returns the last candidate tried with fits:false when nothing fits.
// minPages (for example 1.5 for a 2-page target): when the content fits at the user's settings but fills less
// than this, slightly larger type and spacing are tried, and the fullest version that still fits is used.
export function fitToPages({sheet, render, settings, target, paper, minPages = 0, heightFraction = 1}) {
  const printableHeight = CONTENT_PX[paper === "letter" ? "letter" : "a4"] * heightFraction;
  // Allow for headings and their following lines moving together in the printed resume.
  const limit = target > 1 ? printableHeight * 0.95 : printableHeight;
  // On small screens the sheet is scaled down to fit (a CSS transform); measure at its real, unscaled size.
  // Read the applied scale itself: comparing widths would turn sub-pixel rounding into a false scale.
  const scale = Number((/scale\(([\d.]+)\)/.exec(sheet.style.transform) || [])[1]) || 1;
  const measure = candidate => {
    sheet.innerHTML = render(candidate);
    const doc = sheet.querySelector(".doc");
    const height = (doc?.getBoundingClientRect().height || 0) / scale;
    const pages = Math.max(1, Math.ceil(height / limit));
    return {...candidate, pages, height, limit, fill: height / limit, fits: pages <= target};
  };
  const base = {size: Number(settings.size), leading: Number(settings.leading)};
  let result = null;
  for (const candidate of fitLadder(base.size, base.leading)) {
    result = measure(candidate);
    if (result.fits) break;
  }
  if (result.fits && minPages && result.fill < minPages && result.size === base.size && result.leading === base.leading) {
    const growth = [];
    for (const extraLeading of [0, 0.07, 0.14]) {
      for (const extraSize of [0, 0.4, 0.9]) {
        if (extraLeading || extraSize) {
          growth.push({size: +(base.size + extraSize).toFixed(2), leading: +(base.leading + extraLeading).toFixed(2),
            amount: extraSize / 0.9 + extraLeading / 0.14});
        }
      }
    }
    growth.sort((a, b) => a.amount - b.amount);
    for (const {size, leading} of growth) {
      const grown = measure({size, leading});
      if (grown.fits && grown.fill > result.fill) result = {...grown, grown: true};
    }
  }
  sheet.innerHTML = render({size: result.size, leading: result.leading});
  return result;
}

// Sets the printed page size to match the chosen paper, so the browser does not print Letter content on A4.
export function applyPrintSize(paper) {
  let style = document.getElementById("print-size");
  if (!style) {
    style = document.createElement("style");
    style.id = "print-size";
    document.head.append(style);
  }
  style.textContent = "@page { size: " + (paper === "letter" ? "letter" : "A4") + "; margin: 0; }";
}

// ---------- CV file import ----------

// Joins PDF text items into lines using their positions: a single space for a normal word gap, three spaces for
// a column gap (such as right-aligned dates), and nothing between runs that touch (bold and regular text in one
// sentence). Lone page numbers are dropped.
// Two-column CVs (a sidebar, or Canva-style layouts) often store their text line by line across both columns, so
// reading in file order mixes the columns. This finds a vertical gutter: a band in the middle of the page that almost
// no text crosses, with real text on both sides. If there is one, the page is read as the lines that cross it (the
// header with the name), then the left column, then the right column, each from top to bottom. One-column pages are
// read as before.
export function columnOrderedText(items, width) {
  const words = items.filter(it => (it.str || "").trim());
  if (words.length < 20 || !width) return joinPdfItems(items);
  const bins = 100, cover = new Array(bins).fill(0);
  const span = it => [Math.max(0, Math.floor(it.transform[4] / width * bins)), Math.min(bins - 1, Math.floor((it.transform[4] + (it.width || 0)) / width * bins))];
  for (const it of words) { const [a, b] = span(it); for (let k = a; k <= b; k++) cover[k]++; }
  // The widest run of nearly empty bins between 18% and 75% of the page width.
  const allowed = Math.max(2, Math.round(words.length * 0.04));
  let best = null;
  for (let k = 18, start = -1; k <= 75; k++) {
    if (cover[k] <= allowed) { if (start < 0) start = k; }
    if ((cover[k] > allowed || k === 75) && start >= 0) {
      const end = cover[k] > allowed ? k - 1 : k;
      if (!best || end - start > best.end - best.start) best = {start, end};
      start = -1;
    }
  }
  if (!best || best.end - best.start < 2) return joinPdfItems(items);
  const cut = (best.start + best.end + 1) / 2 / bins * width;
  const crosses = it => it.transform[4] < cut && it.transform[4] + (it.width || 0) > cut;
  const left = words.filter(it => !crosses(it) && it.transform[4] + (it.width || 0) <= cut);
  const right = words.filter(it => !crosses(it) && it.transform[4] >= cut);
  const full = words.filter(crosses);
  const chars = list => list.reduce((s, it) => s + it.str.trim().length, 0);
  const total = chars(words);
  // Both sides need real text; a column of right-aligned dates is not a second column.
  const leftLines = new Set(left.map(it => Math.round(it.transform[5]))).size, rightLines = new Set(right.map(it => Math.round(it.transform[5]))).size;
  if (chars(left) < total * 0.15 || chars(right) < total * 0.15 || leftLines < 6 || rightLines < 6) return joinPdfItems(items);
  const dateOnly = right.filter(it => /^\s*(?:\d{1,2}[\/.])?(?:19|20)\d{2}\b|present|heute/i.test(it.str)).length;
  if (dateOnly > right.length * 0.4) return joinPdfItems(items);
  const topDown = list => [...list].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
  // Header lines above both columns come first; anything crossing the gutter further down stays in reading order.
  const top = Math.max(...words.map(it => it.transform[5]));
  const firstColumnLine = Math.max(...[...left, ...right].map(it => it.transform[5]), -Infinity);
  const header = full.filter(it => it.transform[5] >= firstColumnLine - 1 || it.transform[5] > top - 120);
  const rest = full.filter(it => !header.includes(it));
  return [header, left, [...right, ...rest]].filter(list => list.length).map(list => joinPdfItems(topDown(list))).join("\n\n");
}

function joinPdfItems(items) {
  let text = "";
  let prevEnd = null;
  let prevY = null;
  for (const item of items) {
    const str = item.str || "";
    const [a, b, c, d, x, y] = item.transform;
    const size = Math.hypot(c, d) || Math.hypot(a, b) || 10;
    // A new line starts when the baseline moves; a blank line marks a paragraph gap (more than about two lines).
    if (prevY !== null && Math.abs(y - prevY) > size * 0.6 && str.trim()) {
      if (!text.endsWith("\n")) text += "\n";
      if (Math.abs(y - prevY) > size * 1.9 && !text.endsWith("\n\n")) text += "\n";
      prevEnd = null;
    }
    // Whitespace items carry no text of their own; the gap is measured to the next visible item instead.
    if (!str.trim()) {
      if (item.hasEOL && !text.endsWith("\n")) {
        text += "\n";
        prevEnd = null;
      }
      continue;
    }
    if (prevEnd !== null) {
      const gap = x - prevEnd;
      if (gap > size * 0.9) text += "   ";
      // Word spaces are about a quarter of the font size; letter-spaced headings sit below this threshold.
      else if (gap > size * 0.17 && !/\s$/.test(text)) text += " ";
    }
    text += str;
    prevEnd = x + (item.width || 0);
    prevY = y;
    if (item.hasEOL && !text.endsWith("\n")) {
      text += "\n";
      prevEnd = null;
    }
  }
  return text.split("\n").map(line => line.replace(/[ \t]+$/, "")).filter(line => !/^\s*\d{1,2}\s*$/.test(line)).join("\n").trim();
}
// Reads text from a PDF, DOCX or TXT CV in the browser. The file never leaves the device.
function withLinkTargets(text,targets) {
  const links = [...new Set(targets.filter(url => typeof url === "string" && /^https?:\/\/[^\s]+$/i.test(url)))];
  return [text,...links.map(url => "Link target: " + url)].join("\n");
}

export async function extractCvText(file) {
  if (!file || !file.size || file.size > 5 * 1024 * 1024) throw Error("Choose a non-empty file up to 5 MB.");
  if (/\.txt$/i.test(file.name)) return file.text();
  if (/\.docx$/i.test(file.name)) {
    const {unzipSync, strFromU8} = await import("/cv-assets/zip.js");
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: entry => ["word/document.xml","word/_rels/document.xml.rels"].includes(entry.name) && entry.originalSize <= 2 * 1024 * 1024,
    });
    const data = archive["word/document.xml"];
    if (!data) throw Error("This DOCX has no readable document text.");
    const xml = new DOMParser().parseFromString(strFromU8(data), "application/xml");
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const text = Array.from(xml.getElementsByTagNameNS(ns, "p"), paragraph =>
      Array.from(paragraph.getElementsByTagNameNS(ns, "t"), node => node.textContent).join("")).join("\n");
    const relationships = archive["word/_rels/document.xml.rels"];
    if (!relationships) return text;
    const rels = new DOMParser().parseFromString(strFromU8(relationships),"application/xml");
    const targets = new Map(Array.from(rels.getElementsByTagNameNS("*","Relationship"))
      .filter(rel => rel.getAttribute("Type")?.endsWith("/hyperlink") && rel.getAttribute("TargetMode") === "External")
      .map(rel => [rel.getAttribute("Id"),rel.getAttribute("Target")]));
    const links = Array.from(xml.getElementsByTagNameNS(ns,"hyperlink"),link =>
      targets.get(link.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")));
    return withLinkTargets(text,links);
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import("/cv-assets/pdf.js");
    pdfjs.GlobalWorkerOptions.workerSrc = "/cv-assets/pdf-worker.js";
    const task = pdfjs.getDocument({data: await file.arrayBuffer(), isEvalSupported: false, useWasm: false});
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 4) throw Error("Choose a PDF with up to 4 pages.");
      const pages = [], links = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const {items} = await page.getTextContent();
        for (const note of await page.getAnnotations()) {
          if (note.subtype === "Link" && note.url) links.push(note.unsafeUrl || note.url);
        }
        pages.push(columnOrderedText(items, page.getViewport({scale: 1}).width));
      }
      return withLinkTargets(pages.join("\n"),links);
    } finally {
      await task.destroy();
    }
  }
  throw Error("Choose a PDF, DOCX or TXT file.");
}

// ---------- Small screens ----------
// The A4 or Letter sheet is wider than a phone. Each sheet is scaled down to fit its container (fitToPages measures
// at the real size), and a floating button jumps between the editor and the preview, which are stacked.
function scaleSheet(wrap) {
  const sheet = wrap.querySelector(".sheet");
  if (!sheet || !sheet.offsetWidth || !wrap.clientWidth) return;
  let scale = Math.min(1, wrap.clientWidth / sheet.offsetWidth);
  const pane = wrap.closest("[data-page-preview]");
  if (pane) {
    const zoom = pane.querySelector("#preview-size").value;
    if (zoom === "auto" && (sheet.classList.contains("no-print") || sheet.id === "sample-letter")) {
      scale = Math.min(scale, 220 / sheet.offsetWidth, innerHeight * 0.38 / sheet.offsetHeight);
    }
    if (zoom === "actual") scale = 1;
    if (zoom === "page") {
      const nav = document.querySelector(".op-header")?.offsetHeight || 0;
      const sample = pane.querySelector("#sample-panel");
      let controls = wrap.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      if (sample.open && !sample.contains(wrap)) controls -= sample.offsetHeight;
      const available = Math.max(100, window.innerHeight - nav - controls - 20);
      scale = Math.min(scale, available / sheet.offsetHeight);
    }
    wrap.style.setProperty("--sheet-offset", Math.max(0,(wrap.clientWidth - sheet.offsetWidth * scale) / 2) + "px");
  }
  sheet.style.transformOrigin = "top left";
  sheet.style.transform = scale < 1 ? "scale(" + scale.toFixed(4) + ")" : "";
  wrap.style.height = scale < 1 ? Math.ceil(sheet.offsetHeight * scale) + "px" : "";
  wrap.style.overflow = scale < 1 ? "hidden" : "";
}
if (typeof ResizeObserver === "function" && typeof document !== "undefined") {
  const pendingWraps = new Set();
  let resizeFrame = 0;
  const observer = new ResizeObserver(entries => {
    for (const {target} of entries) {
      const wrap = target.closest(".sheet-wrap");
      if (wrap) pendingWraps.add(wrap);
    }
    if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      for (const wrap of pendingWraps) scaleSheet(wrap);
      pendingWraps.clear();
    });
  });
  const watch = () => document.querySelectorAll(".sheet-wrap").forEach(wrap => {
    observer.observe(wrap);
    wrap.querySelectorAll(".sheet").forEach(sheet => observer.observe(sheet));
  });
  const pane = document.querySelector("[data-page-preview]");
  if (pane) {
    const resize = () => pane.querySelectorAll(".sheet-wrap").forEach(scaleSheet);
    const picker=pane.querySelector("#preview-size");
    const phone=matchMedia("(max-width:640px)");
    const phoneOption=new Option("Auto · compact sample","auto");
    const setDefault=()=>{
      if(phone.matches){picker.prepend(phoneOption);picker.value="auto";}
      else {phoneOption.remove();picker.value="actual";}
      resize();
    };
    setDefault();
    phone.addEventListener("change",setDefault);
    picker.addEventListener("change", resize);
    new MutationObserver(resize).observe(pane.querySelector("#sheet"),{attributes:true,attributeFilter:["class"]});
    window.addEventListener("resize", resize);
    const controls = new ResizeObserver(resize);
    for (const el of [document.querySelector(".op-header"), ...pane.querySelectorAll(".toolbar, #page-meta, #sample-panel > summary")]) {
      if (el) controls.observe(el);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
  const jump = () => {
    const editor = document.querySelector(".editor-pane");
    const preview = document.querySelector(".preview-pane");
    if (!editor || !preview || document.querySelector(".mobile-jump")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mobile-jump no-print";
    const label = () => {
      const previewTop = preview.getBoundingClientRect().top;
      button.textContent = previewTop < innerHeight * 0.5 ? "Back to editor" : "See preview";
    };
    button.onclick = () => {
      const toPreview = preview.getBoundingClientRect().top >= innerHeight * 0.5;
      (toPreview ? preview : editor).scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start"});
    };
    addEventListener("scroll", label, {passive: true});
    label();
    document.body.append(button);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", jump); else jump();
}
