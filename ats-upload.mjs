import {extractCvDocument} from "/cv-assets/studio-ui.js";
import {parseCv,estimatePages} from "/cv-assets/studio-core.js";
const privateUse = /[\uE000-\uF8FF]/g;  // icon fonts (Font Awesome and similar) put their symbols here

async function inspectDocx(file) {
  const {unzipSync, strFromU8} = await import("/cv-assets/zip.js");
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {filter: e => /^word\/(?:document|header\d*|footer\d*)\.xml$/.test(e.name) && e.originalSize <= 4 * 1024 * 1024});
  const body = parts["word/document.xml"] ? strFromU8(parts["word/document.xml"]) : "";
  const textOf = xml => (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, "")).join(" ");
  const headerFooterText = Object.entries(parts).filter(([n]) => /header|footer/.test(n)).map(([, d]) => textOf(strFromU8(d))).join(" ");
  // Layout tables are a problem; a one-row, one-cell "table" used for a line is still counted, as parsers trip on it too.
  return {tables: (body.match(/<w:tbl>/g) || []).length, textBoxes: (body.match(/<w:txbxContent/g) || []).length,
    images: (body.match(/<w:drawing>|<w:pict>/g) || []).length, columns: /<w:cols [^>]*w:num="[2-9]"/.test(body),
    iconGlyphs: (textOf(body).match(privateUse) || []).length + (body.match(/<w:sym /g) || []).length, headerFooterText, pages: 0};
}

async function inspectPdf(file) {
  const pdfjs = await import("/cv-assets/pdf.js");
  pdfjs.GlobalWorkerOptions.workerSrc = "/cv-assets/pdf-worker.js";
  const task = pdfjs.getDocument({data: await file.arrayBuffer(), isEvalSupported: false, useWasm: false});
  try {
    const pdf = await task.promise;
    const unreadablePages=[];
    let images = 0, iconGlyphs = 0, splitLines = 0, lines = 0, chars = 0;
    for (let i = 1; i <= Math.min(pdf.numPages, 4); i++) {
      const page = await pdf.getPage(i);
      const width = page.getViewport({scale: 1}).width;
      const {items} = await page.getTextContent();
      chars += items.reduce((s, it) => s + (it.str || "").trim().length, 0);
      iconGlyphs += items.reduce((s, it) => s + ((it.str || "").match(privateUse) || []).length, 0);
      // Two columns: many text lines that have words starting in both the left and the right half, with a wide gap.
      const rows = new Map();
      for (const it of items) {
        if (!(it.str || "").trim()) continue;
        const y = Math.round(it.transform[5] / 3);
        (rows.get(y) || rows.set(y, []).get(y)).push({x: it.transform[4], end: it.transform[4] + (it.width || 0)});
      }
      // A second column shows as rows whose text starts well in from the left margin, or as rows with a wide gap in the
      // middle. Right-aligned dates (a gap, then text near the right edge) are normal in one column and not counted.
      const margin = Math.min(...[...rows.values()].map(row => Math.min(...row.map(r => r.x))));
      for (const row of rows.values()) {
        lines++;
        row.sort((a, b) => a.x - b.x);
        if (row[0].x > margin + width * 0.22 && row[0].x < width * 0.7) { splitLines++; continue; }
        for (let k = 1; k < row.length; k++) {
          const gap = row[k].x - Math.max(...row.slice(0, k).map(r => r.end));
          if (gap > width * 0.06 && row[k].x > width * 0.22 && row[k].x < width * 0.7) { splitLines++; break; }
        }
      }
      const ops = await page.getOperatorList();
      const imageCount=ops.fnArray.filter(fn => fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject).length;
      images+=imageCount;
      if(imageCount && !items.some(it=>/[\p{L}]/u.test(it.str||"")))unreadablePages.push(i);
    }
    // Contact rows ("email | phone | city") split across the page too, so a few split lines are normal.
    return {pages: pdf.numPages, unreadablePages, images, iconGlyphs, columns: lines > 10 && splitLines >= 8 && splitLines / lines > 0.3,
      tables: 0, textBoxes: 0, headerFooterText: "", scanned: chars / pdf.numPages < 150 && images > 0};
  } finally { await task.destroy(); }
}

export async function readFile(file) {
  const {text,portrait} = await extractCvDocument(file,{allowScan:true});
  const type = /\.pdf$/i.test(file.name) ? "pdf" : /\.docx$/i.test(file.name) ? "docx" : "txt";
  const extra = type === "docx" ? await inspectDocx(file) : type === "pdf" ? await inspectPdf(file) : {tables: 0, textBoxes: 0, images: 0, columns: false, iconGlyphs: 0, headerFooterText: "", pages: 0};
  const facts = {type, name: file.name, sizeKB: Math.round(file.size / 1024), chars: text.replace(/\s+/g, "").length, scanned: false, ...extra};
  // DOCX and TXT have no fixed pages: estimate from the parsed CV.
  if (!facts.pages) facts.pages = estimatePages(parseCv(text));
  return {file, name: file.name, facts, text, portrait};
}
