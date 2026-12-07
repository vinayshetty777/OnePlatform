// ---------- Résumé as an ATS-friendly PDF, in the Centred template ----------
// Draws the blocks from centredBlocks() (studio-core.mjs): the same layout, sizes and colours as the résumé builder's
// Centred template, in the standard serif PDF fonts (Times; the builder's serif is Caladea/Cambria, which may not be
// redistributed, and Times is the template's own fallback). Real text only (no embedded fonts, images or tables),
// with clickable links, so every applicant tracking system reads it. No imports: it loads the same way in the
// browser and in Node. Returns the file as a Uint8Array.

// Character widths per 1000 units of font size for ASCII 32–126, from the standard Times metrics.
const WIDTHS = {
  R: [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,
    921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,
    333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541],
  B: [250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,
    930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,
    333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520],
  I: [250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,
    920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,
    333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541],
  BI: [250,389,555,500,500,833,778,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,
    832,667,667,667,722,667,667,722,778,389,500,667,611,889,722,722,611,722,667,556,611,722,667,889,667,611,611,333,278,333,570,500,
    333,500,500,444,500,444,333,500,556,278,278,500,278,778,556,500,500,500,389,389,278,556,444,667,500,444,389,348,220,348,570],
};
const FONT = {R: ["F1", "Times-Roman"], B: ["F2", "Times-Bold"], I: ["F3", "Times-Italic"], BI: ["F4", "Times-BoldItalic"]};
// Windows-1252 characters above 127 in the fonts' WinAnsiEncoding, with their Times widths.
const EXTRA = {"€": [0x80, 500], "‚": [0x82, 333], "„": [0x84, 444], "…": [0x85, 1000], "•": [0x95, 350], "–": [0x96, 500], "—": [0x97, 1000],
  "‘": [0x91, 333], "’": [0x92, 333], "“": [0x93, 444], "”": [0x94, 444], "™": [0x99, 980], "Š": [0x8a, 556], "š": [0x9a, 389], "Œ": [0x8c, 889],
  "œ": [0x9c, 722], "Ž": [0x8e, 611], "ž": [0x9e, 444], "Ÿ": [0x9f, 722], "ƒ": [0x83, 500], "†": [0x86, 500], "‡": [0x87, 500], "‰": [0x89, 1000]};
const WIDTH_OF_CODE = Object.fromEntries(Object.values(EXTRA).map(([code, w]) => [code, w]));
const SUBSTITUTE = {"₹": "Rs.", "→": "->", "←": "<-", "✓": "-", "✔": "-", "★": "*", "●": "•", "▪": "•", "◦": "•", " ": " ", " ": " ", " ": " ",
  "‐": "-", "‑": "-", "−": "-", "​": ""};

function encode(text) {
  const out = [];
  for (const raw of String(text || "")) {
    for (const c of SUBSTITUTE[raw] ?? raw) {
      const code = c.codePointAt(0);
      if (code >= 32 && code <= 126) out.push(code);
      else if (EXTRA[c]) out.push(EXTRA[c][0]);
      else if (code >= 0xa0 && code <= 0xff) out.push(code);
      else out.push(...[...c.normalize("NFD").replace(/[̀-ͯ]/g, "")].map(b => { const n = b.codePointAt(0); return n >= 32 && n <= 126 ? n : 63; }));
    }
  }
  return out;
}
// Latin-1 letters with marks take the width of their base letter (é as e, Ü as U).
const latinBase = Object.fromEntries(Array.from({length: 96}, (_, i) => 0xa0 + i).map(code => {
  const base = String.fromCharCode(code).normalize("NFD")[0].codePointAt(0);
  return [code, base >= 32 && base <= 126 && base !== code ? base : 0];
}));
function widthOf(bytes, style, size) {
  const table = WIDTHS[style];
  let w = 0;
  for (const b of bytes) w += b >= 32 && b <= 126 ? table[b - 32] : WIDTH_OF_CODE[b] ?? (latinBase[b] ? table[latinBase[b] - 32] : 500);
  return w * size / 1000;
}
const pdfString = bytes => "(" + bytes.map(b => b === 40 || b === 41 || b === 92 ? "\\" + String.fromCharCode(b) : b >= 32 && b <= 126 ? String.fromCharCode(b) : "\\" + b.toString(8).padStart(3, "0")).join("") + ")";
const styleOf = run => run.bold && run.italic ? "BI" : run.bold ? "B" : run.italic ? "I" : "R";
const rgb = hex => { const n = parseInt(hex || "1A1A1A", 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(" "); };

// Breaks styled runs into lines that fit the width. Each line is a list of pieces {text, run, w}.
function layoutRuns(runs, width, baseSize) {
  const words = [];
  for (const run of runs) {
    for (const part of String(run.text).split(/(\s+)/)) {
      if (!part) continue;
      words.push(/^\s+$/.test(part) ? {space: true, run} : {text: part, run});
    }
  }
  const lines = [];
  let line = [], lineW = 0, pendingSpace = null;
  const measure = (text, run) => widthOf(encode(text), styleOf(run), run.size || baseSize);
  for (const w of words) {
    if (w.space) { if (line.length) pendingSpace = w.run; continue; }
    const spaceW = pendingSpace ? measure(" ", pendingSpace) : 0;
    let ww = measure(w.text, w.run);
    if (line.length && lineW + spaceW + ww > width) { lines.push(line); line = []; lineW = 0; pendingSpace = null; }
    if (pendingSpace && line.length) { line.push({text: " ", run: pendingSpace, w: spaceW}); lineW += spaceW; }
    pendingSpace = null;
    // A word longer than the line (a long URL) is cut.
    let text = w.text;
    while (ww > width - lineW && text.length > 1 && ww > width) {
      let cut = text.length - 1;
      while (cut > 1 && measure(text.slice(0, cut), w.run) > width - lineW) cut--;
      line.push({text: text.slice(0, cut), run: w.run, w: measure(text.slice(0, cut), w.run)});
      lines.push(line); line = []; lineW = 0;
      text = text.slice(cut); ww = measure(text, w.run);
    }
    line.push({text, run: w.run, w: ww}); lineW += ww;
  }
  if (line.length) lines.push(line);
  return lines;
}

export function resumePdf({blocks, paper = "a4", title = "Résumé", author = ""}) {
  const [pw, ph] = paper === "letter" ? [612, 792] : [595.28, 841.89];
  const left = 54, right = pw - 54, width = right - left, top = ph - 40, bottom = 42;
  const body = 9.6, lead = 1.3, em = body;
  const pages = [];
  let page, y;
  const newPage = () => { page = {ops: [], links: []}; pages.push(page); y = top; };
  newPage();
  const drawLine = (pieces, x) => {
    let cx = x;
    for (const piece of pieces) {
      const r = piece.run, size = r.size || body, [font] = FONT[styleOf(r)];
      if (piece.text.trim()) {
        page.ops.push(`BT /${font} ${size} Tf ${rgb(r.color)} rg ${cx.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(encode(piece.text))} Tj ET`);
        if (r.underline) page.ops.push(`${rgb(r.color)} RG ${(size * 0.05).toFixed(2)} w ${cx.toFixed(2)} ${(y - size * 0.14).toFixed(2)} m ${(cx + piece.w).toFixed(2)} ${(y - size * 0.14).toFixed(2)} l S`);
        if (r.link) page.links.push({x1: cx, y1: y - size * 0.25, x2: cx + piece.w, y2: y + size * 0.85, uri: r.link});
      }
      cx += piece.w;
    }
  };
  // Lays out a block: its lines and line height, so a heading can be kept with what follows.
  const measureBlock = blk => {
    const indent = blk.kind === "bullet" ? body * (blk.hanging ? 1.98 : 1.354) : 0;
    const lines = blk.runs.length ? layoutRuns(blk.runs, width - indent, body) : [];
    const size = Math.max(body, ...blk.runs.map(r => r.size || body));
    return {lines, indent, lineH: size * (blk.kind === "name" ? 1.1 : blk.kind === "headline" ? 1.15 : lead)};
  };
  const rule = () => page.ops.push(`0.6 0.6 0.6 RG 0.7 w ${left} ${y.toFixed(2)} m ${right} ${y.toFixed(2)} l S`);
  blocks.forEach((blk, i) => {
    if (blk.kind === "rule") { y -= 0.6 * em; rule(); y -= 0.25 * em; return; }
    const m = measureBlock(blk);
    const before = {name: 0, headline: 0.25 * em, contact: blocks[i - 1]?.kind === "contact" ? 0 : 0.3 * em, heading: 0.75 * 12.5}[blk.kind] ?? (blk.gapBefore || 0) * em;
    const after = {heading: 0.35 * em, bullet: 0.15 * em}[blk.kind] ?? (blk.gapAfter || 0) * em;
    // Keep a heading (or a line marked keepNext) on the same page as the start of the next block.
    const next = blocks[i + 1] && (blk.kind === "heading" || blk.keepNext) ? measureBlock(blocks[i + 1]) : null;
    const need = before + m.lines.length * m.lineH + (next ? next.lineH * Math.min(2, next.lines.length) + 6 : 0);
    if (y - need < bottom && y < top - 1) newPage(); else y -= before;
    m.lines.forEach((pieces, li) => {
      if (y - m.lineH < bottom) newPage();
      y -= m.lineH;
      const lineW = pieces.reduce((s, p) => s + p.w, 0);
      const x = blk.align === "center" ? left + (width - lineW) / 2 : left + m.indent;
      if (blk.kind === "bullet" && li === 0) page.ops.push(`BT /F1 ${body} Tf ${rgb()} rg ${(left + body * (blk.hanging ? 1.04 : 0.42)).toFixed(2)} ${y.toFixed(2)} Td ${pdfString(encode("•"))} Tj ET`);
      drawLine(pieces, x);
    });
    if (blk.kind === "heading") { y -= 0.14 * em; rule(); }
    y -= after;
  });

  // ---- Assemble the file ----
  const objects = [];
  const add = text => { objects.push(text); return objects.length; };
  const catalog = add(""), pagesId = add("");
  const fonts = Object.fromEntries(Object.values(FONT).map(([key, base]) => [key, add(`<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`)]));
  const fontDict = Object.entries(fonts).map(([key, id]) => `/${key} ${id} 0 R`).join(" ");
  const kids = [];
  for (const pg of pages) {
    const stream = pg.ops.join("\n");
    const content = add(`<< /Length ${latin1(stream).length} >>\nstream\n${stream}\nendstream`);
    const annots = pg.links.map(l => add(`<< /Type /Annot /Subtype /Link /Rect [${[l.x1, l.y1, l.x2, l.y2].map(v => v.toFixed(2)).join(" ")}] /Border [0 0 0] /A << /S /URI /URI ${pdfString(encode(l.uri))} >> >>`));
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /Font << ${fontDict} >> >> /Contents ${content} 0 R` +
      (annots.length ? ` /Annots [${annots.map(a => a + " 0 R").join(" ")}]` : "") + " >>"));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfString(encode(title))} /Author ${pdfString(encode(author))} /Producer (One Platform) >>`);
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets = [];
  objects.forEach((text, i) => { offsets.push(latin1(out).length); out += `${i + 1} 0 obj\n${text}\nendobj\n`; });
  const xref = latin1(out).length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return latin1(out);
}
// Every character in the file is one byte: text was encoded to Windows-1252 above.
function latin1(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes;
}
