const get = id => document.getElementById(id);
const resume = get("resume"), job = get("jd"), result = get("result");
const paper = get("paper"), status = get("status");
const pageTarget = get("page-target");
let selectedTemplate = Object.keys(CV_PRESETS)[0];
let removedSection;
const method = get("method");
const headingPattern = /^(headline|summary|professional summary|profile|objective|experience|professional experience|work experience|employment(?: history)?|education|(?:technical |core )?skills|core competencies|projects|achievements|strengths|certifications|credentials|languages|publications|awards|volunteering|interests|day of my life|life philosophy|kurzprofil|profil|zusammenfassung|berufserfahrung|beruflicher werdegang|ausbildung|studium|(?:technische )?kenntnisse|fähigkeiten|kompetenzen|projekte|erfolge|stärken|zertifikate|zertifizierungen|sprachen|sprachkenntnisse|veröffentlichungen|auszeichnungen|ehrenamt|interessen)\s*:?$/i;
const bulletPattern = /^\s*[-•●▪*–]\s+/;
const cleanHeading = text => text.trim().replace(/^#+\s*/, "").replace(/^\*\*(.*?)\*\*$/, "$1");
const keywords = text => text.normalize("NFKC").toLowerCase().match(/\.?[\p{L}][\p{L}\p{N}]*(?:[./-][\p{L}\p{N}]+)*(?:[+#]+)?/gu) || [];
const commonWords = new Set(("about after also among and are based been being can career company day days description drive each employer " +
  "employment ensure experience for from full have help hiring including job join looking make more must new offer opportunities " +
  "our preferred qualifications required requirements responsibilities role skills strong support team than that the them their " +
  "these they this through time using use will with work working year years you your und oder der die das den dem des ein eine " +
  "einen einer eines auch auf aus bei bis für hat im in ist mit nach nicht oder sind sie sich sowie über um von vor wir werden " +
  "wird zum zur unser unsere ihnen deine dein suchen erfahrung kenntnisse anforderungen aufgaben mitbringen bieten innerhalb").split(" "));
const skillPhrases = ["ab testing","A/B testing","Power BI","machine learning","deep learning","data analysis","data modeling",
  "data pipelines","data engineering","data visualization","data quality","project management","product analytics","product strategy",
  "stakeholder management","customer service","large language models","financial reporting","quality assurance","Google Analytics",
  "künstliche Intelligenz","maschinelles Lernen","Datenanalyse","Datenmodellierung","Business Intelligence","REST API","CI/CD"];

function postingTerms(description) {
  const words = keywords(description);
  const text = " " + words.join(" ") + " ";
  const phrases = skillPhrases.map(label => ({label,key:keywords(label).join(" ")}))
    .filter(({key}) => text.includes(" " + key + " "));
  const covered = new Set(phrases.flatMap(({key}) => key.split(" ")));
  const counts = new Map();
  for (const word of words) {
    if (!commonWords.has(word) && !covered.has(word) && (word.length >= 3 || /^(r|go|bi|c\+\+|c#|ai|ml|ux|ui)$/.test(word))) {
      counts.set(word,(counts.get(word) ?? 0) + 1);
    }
  }
  const ranked = [...counts].sort((a,b) => b[1] - a[1]);
  return [...phrases,...ranked.map(([key]) => ({label:key,key}))].slice(0,20);
}

function matchedTerms(text, terms) {
  const candidate = " " + keywords(text).join(" ") + " ";
  return terms.filter(({key}) => candidate.includes(" " + key + " "));
}

function showKeywordMatch() {
  const terms = postingTerms(job.value);
  const matched = matchedTerms(result.value.trim() || resume.value,terms);
  const keys = new Set(matched.map(term => term.key));
  const missing = terms.filter(term => !keys.has(term.key));
  get("keyword-score").textContent = terms.length
    ? Math.round(matched.length / terms.length * 100) + "% · " + matched.length + " of " + terms.length + " tracked terms"
    : "Paste a job description to check keyword coverage.";
  get("keyword-details").hidden = !terms.length;
  get("keyword-matched").textContent = "Matched: " + (matched.map(term => term.label).join(", ") || "None yet");
  get("keyword-missing").textContent = "Missing: " + (missing.map(term => term.label).join(", ") || "None");
}

export function prioritize(text, description) {
  const terms = postingTerms(description);
  const score = line => matchedTerms(line,terms).length;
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
  paper.className = "paper " + selectedTemplate + " target-" + pageTarget.value;
  const layout = applyPageSettings();
  paper.replaceChildren();
  get("print").disabled = !value;
  get("download-txt").disabled = !value;
  get("plain-cv").textContent = plainText(value);
  showKeywordMatch();
  get("page-status").textContent = "";
  if (!value) {
    showChecks(value,0);
    appendText(paper, "p", "Your résumé preview will appear here.").className = "empty";
    return;
  }
  const lines = value.split(/\r?\n/);
  const identity = document.createElement("header");
  identity.className = "identity";
  appendText(identity,"h2",lines.shift().replace(/^#+\s*/, "").trim());
  paper.append(identity);
  const content = document.createElement("div");
  content.className = "document-body " + get("paper-columns").value;
  paper.append(content);
  let section = identity, list = null;
  for (const raw of lines) {
    const line = raw.trim();
    const clean = cleanHeading(line);
    if (headingPattern.test(clean)) {
      section = document.createElement("section");
      content.append(section);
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
  showChecks(value,showPageEstimate(layout));
}

function applyPageSettings() {
  const letter = get("paper-size").value === "letter";
  const requestedMargin = Number(get("paper-margin").value);
  const margin = [12.7,15,25.4].includes(requestedMargin) ? requestedMargin : 15;
  const font = get("paper-font").value, spacing = get("paper-spacing").value;
  paper.style.fontSize = font ? font + "pt" : "";
  paper.style.lineHeight = get("paper-leading").value;
  paper.style.setProperty("--heading-spacing",spacing ? spacing + "rem" : "");
  const rule = get("print-size") || appendText(document.head,"style","");
  rule.id = "print-size";
  rule.textContent = "@page { size: " + (letter ? "letter" : "A4") + "; margin: " + margin + "mm; }";
  get("column-hint").hidden = get("paper-columns").value !== "two";
  return {name:letter ? "US Letter" : "A4",width:(letter ? 215.9 : 210) - margin*2,height:(letter ? 279.4 : 297) - margin*2};
}

function plainText(value) {
  return value.split(/\r?\n/).map(line => {
    const clean = cleanHeading(line);
    if (headingPattern.test(clean)) return clean;
    return line.trim().replace(bulletPattern,"- ");
  }).join("\n");
}

function showChecks(value,pages) {
  const checks = get("cv-checks");
  const summary = get("cv-check-summary");
  checks.replaceChildren();
  if (!value) {
    summary.textContent = "Add a draft to run layout and content checks.";
    return;
  }
  const lines = value.split(/\r?\n/);
  const headings = lines.map(cleanHeading).filter(line => headingPattern.test(line));
  const hasSection = pattern => headings.some(heading => pattern.test(heading));
  const bullets = lines.filter(line => bulletPattern.test(line));
  const longBullets = bullets.filter(line => line.length > 200).length;
  const firstHeading = lines.findIndex((line,index) => index > 0 && headingPattern.test(cleanHeading(line)));
  const contact = lines.slice(0,firstHeading < 0 ? 8 : Math.min(firstHeading,8));
  const hasEmail = contact.some(line => /[^\s@]+@[^\s@]+\.[^\s@]+/.test(line));
  const groups = [
    ["Layout and structure", [
      [get("paper-columns").value === "one","Single-column layout","Consider one column for simpler parser reading order."],
      [pages <= Number(pageTarget.value),"Fits estimated page target","Review the draft length against your page target."],
      [headings.length > 0,"Recognized section headings","Use standalone headings such as Experience or Berufserfahrung."],
      [!value.includes("�"),"No replacement characters","Correct replacement characters left by the file import."],
      [new Set(headings.map(heading => heading.toLowerCase().replace(/:$/, ""))).size === headings.length,"No repeated section headings","Review repeated section headings."],
      [sectionBlocks(value).slice(1).every(block => block.body),"No empty sections","Fill or remove empty sections before exporting."],
    ]],
    ["Content and readability", [
      [hasEmail,"Email found near the top","Check that your email address appears near the top."],
      [hasSection(/experience|employment|berufserfahrung|werdegang/i),"Experience section found","Add an Experience section if it reflects your background."],
      [hasSection(/skills|competenc|kenntnisse|fähigkeiten|kompetenzen/i),"Skills section found","Consider a Skills section with relevant abilities."],
      [hasSection(/education|ausbildung|studium/i),"Education section found","Consider listing relevant education or training."],
      [bullets.length > 0,"Bullets found","Use bullets to make responsibilities and achievements easier to scan."],
      [!longBullets,"Bullets stay within 200 characters",longBullets + " bullets exceed 200 characters."],
      [bullets.some(line => /\d\s*(?:%|€|\$|hours?|stunden|tage|days|weeks?|wochen|users?|nutzer)/i.test(line)),
        "A quantified result was detected","Where you have evidence, consider quantifying an outcome."],
      [!/(?:\[first last\]|\[company\]|\[your name\]|\[firmenname\]|\[name\]|lorem ipsum)/i.test(value),
        "No common placeholder text detected","Replace common template placeholders with your own details."],
    ]],
  ];
  summary.textContent = "Layout and content checks flag items to review before exporting.";
  for (const [label,items] of groups) {
    const group = document.createElement("details");
    appendText(group,"summary",label + " · " + items.filter(([ok]) => ok).length + " of " + items.length);
    const list = document.createElement("ul");
    list.className = "check-list";
    for (const [ok,pass,review] of items) {
      const item = document.createElement("li");
      appendText(item,"strong",ok ? "Pass " : "Review ");
      item.append(document.createTextNode(ok ? pass : review));
      list.append(item);
    }
    group.append(list);
    checks.append(group);
  }
}

function sectionBlocks(value) {
  const blocks = [{heading:"",lines:[]}];
  for (const [index,line] of value.split(/\r?\n/).entries()) {
    if (index && headingPattern.test(cleanHeading(line))) blocks.push({heading:cleanHeading(line),lines:[]});
    else blocks.at(-1).lines.push(line);
  }
  return blocks.map(block => ({heading:block.heading,body:block.lines.join("\n").trim()}));
}

function saveBlocks(blocks) {
  const draft = blocks.map(({heading,body}) => [heading,body].filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
  if (draft.length > result.maxLength) {
    get("section-status").textContent = "The draft is over the editing limit. Shorten this section before leaving the editor.";
    return false;
  }
  result.value = draft;
  get("section-status").textContent = "";
  render();
  return true;
}

function showSections(focusIndex) {
  const fields = get("section-fields");
  const blocks = sectionBlocks(result.value);
  let draggedIndex;
  fields.replaceChildren();
  blocks.forEach((block,index) => {
    const row = document.createElement("div");
    row.className = "section-fields-row";
    const name = block.heading.replace(/:$/, "") || "Name and contact details";
    const label = appendText(row,"label",name);
    const field = document.createElement("textarea");
    field.id = "cv-section-" + index;
    label.htmlFor = field.id;
    field.rows = 3;
    field.value = block.body;
    field.oninput = () => {
      block.body = field.value;
      saveBlocks(blocks);
    };
    row.append(field);
    if (index) {
      label.draggable = true;
      label.ondragstart = event => {
        draggedIndex = index;
        event.dataTransfer.setData("text/plain",name);
        event.dataTransfer.effectAllowed = "move";
      };
      label.ondragend = () => { draggedIndex = undefined; };
      row.ondragover = event => {
        if (draggedIndex !== undefined && draggedIndex !== index) event.preventDefault();
      };
      row.ondrop = event => {
        if (draggedIndex === undefined || draggedIndex === index) return;
        event.preventDefault();
        const reordered = blocks.slice();
        reordered.splice(index,0,...reordered.splice(draggedIndex,1));
        if (saveBlocks(reordered)) showSections(index);
      };
      const actions = document.createElement("div");
      actions.className = "section-actions";
      for (const [offset,title] of [[-1,"Move up"],[1,"Move down"]]) {
        const button = appendText(actions,"button",title);
        button.type = "button";
        button.className = "secondary-cv";
        button.setAttribute("aria-label",title + " " + name);
        const target = index + offset;
        button.disabled = target < 1 || target >= blocks.length;
        button.onclick = () => {
          [blocks[index],blocks[target]] = [blocks[target],blocks[index]];
          if (saveBlocks(blocks)) showSections(target);
          else [blocks[index],blocks[target]] = [blocks[target],blocks[index]];
        };
      }
      const remove = appendText(actions,"button","Remove");
      remove.type = "button";
      remove.className = "secondary-cv";
      remove.setAttribute("aria-label","Remove " + name);
      remove.onclick = () => {
        const remaining = blocks.filter((_,position) => position !== index);
        if (!saveBlocks(remaining)) return;
        removedSection = {index,block};
        const restore = get("restore-section");
        restore.hidden = false;
        showSections();
        restore.focus();
        get("section-status").textContent = name + " removed.";
      };
      row.append(actions);
    }
    fields.append(row);
  });
  if (focusIndex !== undefined) get("cv-section-" + focusIndex)?.focus();
}

function showPageEstimate(layout) {
  const measure = paper.cloneNode(true);
  measure.removeAttribute("id");
  measure.classList.add("print-measure");
  measure.style.width = layout.width + "mm";
  measure.setAttribute("aria-hidden","true");
  document.body.append(measure);
  const pages = Math.ceil(measure.getBoundingClientRect().height / (layout.height * 96 / 25.4));
  measure.remove();
  const target = Number(pageTarget.value);
  get("page-status").textContent = pages > target
    ? "Estimated " + pages + " pages. Shorten the draft to meet your " + target + "-page target."
    : "Estimated " + pages + " " + (pages === 1 ? "page" : "pages") + " on " + layout.name + ". Check the print preview before saving.";
  return pages;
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
    showKeywordMatch();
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
          language:get("output-language").value,pages:Number(pageTarget.value),keywords:postingTerms(description).map(term => term.label)}),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Could not generate the draft.");
      result.value = data.resume;
    } else {
      result.value = prioritize(profile,description);
    }
    status.textContent = "Draft ready. Review it before exporting.";
    render();
    if (get("section-editor").open) showSections();
  } catch(error) { status.textContent = error.message; }
  finally { get("tailor").disabled = false; }
};
result.oninput = () => {
  render();
  if (get("section-editor").open) showSections();
};
get("section-editor").ontoggle = event => {
  if (event.target.open) showSections();
};
get("restore-section").onclick = () => {
  if (!removedSection) return;
  const blocks = sectionBlocks(result.value);
  const position = Math.min(removedSection.index,blocks.length);
  blocks.splice(position,0,removedSection.block);
  if (!saveBlocks(blocks)) return;
  removedSection = undefined;
  get("restore-section").hidden = true;
  showSections(position);
};
get("add-section").onclick = () => {
  const blocks = sectionBlocks(result.value);
  if (!blocks[0].body) {
    get("section-status").textContent = "Add your name and contact details first.";
    get("cv-section-0").focus();
    return;
  }
  const heading = get("new-section").value;
  const existing = blocks.findIndex(block => block.heading.replace(/:$/, "").toLowerCase() === heading.toLowerCase());
  if (existing >= 0) {
    get("section-status").textContent = heading + " is already in your draft.";
    get("cv-section-" + existing).focus();
    return;
  }
  blocks.push({heading,body:""});
  if (saveBlocks(blocks)) showSections(blocks.length - 1);
};
pageTarget.onchange = render;
for (const id of ["paper-size","paper-columns","paper-margin","paper-font","paper-spacing","paper-leading"]) {
  get(id).onchange = render;
}
job.oninput = resume.oninput = showKeywordMatch;
get("print").onclick = () => window.print();
get("download-txt").onclick = () => {
  const url = URL.createObjectURL(new Blob([plainText(result.value.trim()) + "\n"],{type:"text/plain;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "resume.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
};
showTemplate();
