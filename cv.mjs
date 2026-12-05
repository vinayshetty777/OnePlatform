const get = id => document.getElementById(id);
const resume = get("resume"), job = get("jd"), result = get("result");
const paper = get("paper"), status = get("status");
let selectedTemplate = Object.keys(CV_PRESETS)[0];
const method = get("method");
const headingPattern = /^(summary|professional summary|profile|objective|experience|professional experience|work experience|employment(?: history)?|education|(?:technical |core )?skills|core competencies|projects|certifications|credentials|languages|publications|awards|volunteering|interests|kurzprofil|profil|zusammenfassung|berufserfahrung|beruflicher werdegang|ausbildung|studium|(?:technische )?kenntnisse|fähigkeiten|kompetenzen|projekte|zertifikate|zertifizierungen|sprachen|sprachkenntnisse|veröffentlichungen|auszeichnungen|ehrenamt|interessen)\s*:?$/i;
const bulletPattern = /^\s*[-•●▪*–]\s+/;
const keywords = text => text.toLowerCase().match(/[\p{L}\p{N}]+(?:[+#]+)?/gu) || [];

export function prioritize(text, description) {
  const relevant = new Set(keywords(description).filter(word => word.length > 3));
  const score = line => new Set(keywords(line).filter(word => relevant.has(word))).size;
  return text.replace(/(?:^[ \t]*[-•●▪*–][ \t]+[^\r\n]+(?:\r?\n|$))+/gm, group => {
    const trailing = group.endsWith("\n") ? "\n" : "";
    return group.trimEnd().split(/\r?\n/).sort((a,b) => score(b) - score(a)).join("\n") + trailing;
  });
}

function appendText(parent, tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  parent.append(element);
  return element;
}

function render() {
  const value = result.value.trim();
  paper.className = "paper " + selectedTemplate;
  paper.replaceChildren();
  get("print").disabled = !value;
  if (!value) {
    appendText(paper, "p", "Your résumé preview will appear here.").className = "empty";
    return;
  }
  const lines = value.split(/\r?\n/);
  const identity = document.createElement("header");
  identity.className = "identity";
  appendText(identity,"h2",lines.shift().replace(/^#+\s*/, "").trim());
  paper.append(identity);
  const columns = document.createElement("div");
  const content = document.createElement("div");
  const sidebar = document.createElement("aside");
  columns.className = "columns";
  columns.append(content);
  paper.append(columns);
  let section = identity, list = null;
  for (const raw of lines) {
    const line = raw.trim();
    const clean = line.replace(/^#+\s*/, "").replace(/^\*\*(.*?)\*\*$/, "$1");
    if (headingPattern.test(clean)) {
      const narrow = selectedTemplate === "sidebar" && /skills|competencies|certifications|credentials|languages|kenntnisse|fähigkeiten|kompetenzen|zertifikate|zertifizierungen|sprachen/i.test(clean);
      const parent = narrow ? sidebar : content;
      section = document.createElement("section");
      parent.append(section);
      appendText(section,"h3",clean.replace(/:$/, ""));
      list = null;
    } else if (bulletPattern.test(line)) {
      if (section === identity) section = content;
      if (!list) {
        list = document.createElement("ul");
        section.append(list);
      }
      appendText(list,"li",line.replace(bulletPattern,""));
    } else {
      list = null;
      if (line) appendText(section,"p",line);
      else if (section === identity) section = content;
    }
  }
  if (sidebar.childElementCount) columns.append(sidebar);
  else columns.classList.remove("columns");
}

function showTemplate() {
  const [name, focus] = CV_PRESETS[selectedTemplate];
  get("template-focus").textContent = "Emphasize where relevant: " + focus;
  get("preview-label").textContent = name + " preview";
  render();
}

for (const [layout, [name]] of Object.entries(CV_PRESETS)) {
  const card = document.createElement("label");
  card.className = "template-card";
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "cv-template";
  radio.value = layout;
  radio.checked = layout === selectedTemplate;
  radio.onchange = () => {
    selectedTemplate = radio.value;
    showTemplate();
  };
  card.append(radio);
  const thumbnail = document.createElement("span");
  thumbnail.className = "thumbnail " + layout;
  thumbnail.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 4; i++) thumbnail.append(document.createElement("span"));
  card.append(thumbnail);
  appendText(card, "span", name).className = "template-name";
  get("template-gallery").append(card);
}

async function extract(file) {
  if (!file.size || file.size > 5 * 1024 * 1024) throw Error("Choose a nonempty file up to 5 MB.");
  if (/\.txt$/i.test(file.name)) return file.text();
  if (/\.docx$/i.test(file.name)) {
    const {unzipSync,strFromU8} = await import("/cv-assets/zip.js");
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()),{
      filter: entry => entry.name === "word/document.xml" && entry.originalSize <= 2 * 1024 * 1024,
    });
    const data = archive["word/document.xml"];
    if (!data) throw Error("This DOCX has no readable document text.");
    const xml = new DOMParser().parseFromString(strFromU8(data),"application/xml");
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    return Array.from(xml.getElementsByTagNameNS(ns,"p"), paragraph =>
      Array.from(paragraph.getElementsByTagNameNS(ns,"t"), node => node.textContent).join("")
    ).join("\n");
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import("/cv-assets/pdf.js");
    pdfjs.GlobalWorkerOptions.workerSrc = "/cv-assets/pdf-worker.js";
    const loadingTask = pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useWasm:false});
    try {
      const document = await loadingTask.promise;
      if (document.numPages > 3) throw Error("Choose a PDF with up to 3 pages.");
      const pages = [];
      for (let i = 1; i <= document.numPages; i++) {
        const page = await document.getPage(i);
        const {items} = await page.getTextContent();
        pages.push(items.map(item => (item.str || "") + (item.hasEOL ? "\n" : " ")).join("").trim());
      }
      return pages.join("\n");
    } finally { await loadingTask.destroy(); }
  }
  throw Error("Choose a PDF, DOCX, or TXT file.");
}

get("upload").onchange = async event => {
  const input = event.target, file = input.files[0];
  if (!file) return;
  input.disabled = true;
  status.textContent = "Reading your résumé…";
  try {
    const text = (await extract(file)).trim();
    if (!text) throw Error("No selectable text found. Paste the résumé or upload a text-based file.");
    resume.value = text.slice(0,resume.maxLength);
    status.textContent = text.length > resume.maxLength
      ? "Imported the first 24,000 characters. Review the text and include the sections you want to tailor."
      : "Résumé imported. Review the extracted text before tailoring.";
  } catch(error) {
    status.textContent = error.message || "Could not read the file. Try pasting the résumé.";
  } finally { input.value = ""; input.disabled = false; }
};
method.onchange = () => {
  const ai = method.value === "ai";
  get("consent-label").hidden = !ai;
  get("output-language-field").hidden = !ai;
  get("consent").required = ai;
  get("method-note").textContent = ai
    ? "Uses the configured model to rewrite your résumé. Hosted AI uses your drafting subscription."
    : "Move relevant bullets up within each group while keeping your wording.";
};
get("tailor-form").onsubmit = async event => {
  event.preventDefault();
  const profile = resume.value.trim(), description = job.value.trim();
  if (!profile || !description) {
    status.textContent = "Add your résumé and the job description.";
    return;
  }
  get("tailor").disabled = true;
  try {
    if (method.value === "ai") {
      status.textContent = "Tailoring your résumé…";
      const response = await fetch("/api/draft",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({profile,job:description,kind:"resume",template:selectedTemplate,
          language:get("output-language").value}),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Could not generate the draft.");
      result.value = data.resume;
    } else {
      result.value = prioritize(profile,description);
    }
    status.textContent = "Draft ready. Review it before exporting.";
    render();
  } catch(error) { status.textContent = error.message; }
  finally { get("tailor").disabled = false; }
};
result.oninput = render;
get("print").onclick = () => window.print();
showTemplate();
