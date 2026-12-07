import {
  coverReference, postingTitle, coverPageFraction, COVER_TEMPLATES, emptyCover, migrateCover, migrateResume, parseCv, renderCoverHtml,
  resumeText, localCoverLetter, keywordMatch, postingCompany,
} from "/cv-assets/studio-core.js";
import {loadDocument, createSaver, makeReorderable, moveInList, readLocal, extractCvText, applyPrintSize} from "/cv-assets/studio-ui.js";

const $ = id => document.getElementById(id);

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked") node[key] = value;
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const input = (value, onChange, extra = {}) =>
  h("input", {type: "text", value: value || "", oninput: e => onChange(e.target.value), ...extra});
const area = (value, onChange, rows = 3) =>
  h("textarea", {rows, value: value || "", oninput: e => onChange(e.target.value)});
const button = (label, onClick, className = "ghost", extra = {}) =>
  h("button", {type: "button", class: className, onclick: onClick, ...extra}, label);
const handle = title => h("span", {class: "handle", title: title + " (drag to reorder)", "aria-hidden": "true"}, "⋮⋮");

// ---------- Startup: local cache and account copy ----------

let storageKey = "local";
try {
  const account = await document.querySelector(".op-header")?.accountReady;
  if (account) storageKey = account.storageKey || "local";
} catch {}
const localKey = "studio:cover:" + storageKey;
const resumeLocalKey = "studio:resume:" + storageKey;
let coverFit = {fits: true};

const saver = createSaver("cover", localKey, text => { $("save-status").textContent = text; });
let cover;
{
  const loaded = await loadDocument("cover", localKey, migrateCover, emptyCover);
  cover = loaded.doc;
  if (loaded.needsPush) saver(cover);
  if (!loaded.synced) $("save-status").textContent = "Saved in this browser. Sign in to sync across devices.";
}

// The resume saved in the Resume builder. Read from the local cache, which the builder keeps up to date.
function savedResume() {
  const local = readLocal(resumeLocalKey);
  if (!local) return null;
  try {
    return migrateResume(local.doc);
  } catch {
    return null;
  }
}

function refresh({structure = false} = {}) {
  saver(cover);
  renderPreview();
  renderChecks();
  if (structure) renderBody();
}

// ---------- Preview and checks ----------

function sampleForLength(mode) {
  const opening = "At Northbridge Market you are trying to understand why customers abandon a basket they have already filled. That was the question behind my last checkout project, and it is why I am applying for the Product Analyst position.";
  const evidence = [
    "At a small online retailer, I joined checkout events to support tickets. On mobile, a sharp drop appeared at the point where customers first saw the delivery fee. Reading the tickets helped me distinguish confusion about the price from a technical problem with the payment form.",
    "Before sharing that finding, I traced several orders through the raw events. A page refresh could record the same visit twice, so I rebuilt the funnel around sessions and checked the totals against completed orders.",
    "I worked with a designer to test showing the delivery fee on the basket page. We agreed on the primary measure before the test began and wrote down which customers should be included. That made it easier to explain the result when the first week's numbers arrived.",
    "The most difficult part was interpreting the smaller customer groups. A busy weekend changed the mix of returning shoppers. I showed the team the separate trends and explained where the sample was still too small to support a decision.",
    "For the weekly review I built a report that let colleagues move from the overall conversion figure to individual checkout steps. I wrote a short definition beside each measure so people could compare the same figures after I handed it over.",
    "A support colleague later spotted a cluster of tickets about gift cards. We followed one purchase together and discovered that the error message disappeared when the customer changed payment method. That conversation gave the team a much clearer starting point for the next experiment.",
    "I like working close enough to a product to see what the numbers leave out. Talking to the people answering customer questions changed which events I looked at and helped me write recommendations that a designer or engineer could actually test.",
    "I would bring that habit to your first checkout review. I would start by asking how the team defines a successful visit, read a handful of recent tickets, and follow a real basket from its first item through payment before proposing another dashboard."
  ];
  const close = "I would welcome the chance to walk you through the checkout report and hear which customer question your team wants to answer next. Thank you for considering my application.";
  const paragraphs = mode === "half" ? [opening, evidence[0] + " " + evidence[1], close] :
    [opening,...evidence.slice(0, mode === "three-quarter" ? 5 : 8),close];
  return {...emptyCover(),sender:{name:"Alex Morgan",phone:"+1 202 555 0146",email:"alex@example.com",location:"Berlin",links:"https://linkedin.com/in/example https://github.com/example"},
    job:{role:"Product Analyst"},recipient:{company:"Northbridge Market",address:"Berlin"},subject:"Application: Product Analyst",greeting:"Dear Northbridge team,",paragraphs};
}

// Measure from the top of the printed sheet to the end of the signature.
function fitLetter(letter) {
  const sheet = $("sheet");
  const paper = letter.settings.paper === "letter" ? "letter" : "a4";
  const height = paper === "letter" ? 279.4 : 297;
  const reference = coverReference(letter.settings.lengthMode);
  const targetMm = height * reference.baseline / 841.89 - 15 + 1;
  const limit = targetMm * 96 / 25.4 + 8;
  sheet.innerHTML = renderCoverHtml(letter);
  const doc = sheet.querySelector(".doc");
  const measured = doc.offsetHeight;
  const fit = {size:Number(letter.settings.size), leading:Number(letter.settings.leading), height:measured, limit,
    fill:measured/limit, fits:measured <= limit};
  fit.onTarget = fit.fits && measured >= limit - 28 &&
    letter.paragraphs.join(" ").trim().split(/\s+/).length >= reference.words * 0.8;
  return fit;
}

function renderPreview() {
  const sample = $("sample-letter");
  sample.className = "sheet" + (cover.settings.paper === "letter" ? " letter" : "");
  sample.innerHTML = renderCoverHtml({...sampleForLength(cover.settings.lengthMode), template:cover.template, settings:cover.settings});
  const sheet = $("sheet");
  sheet.className = "sheet" + (cover.settings.paper === "letter" ? " letter" : "");
  const defaults = emptyCover();
  const showingSample = ![...Object.values(cover.sender), ...Object.values(cover.recipient),
    cover.job.role, cover.subject, ...cover.paragraphs].some(value => String(value || "").trim()) &&
    cover.greeting === defaults.greeting && cover.closing === defaults.closing;
  const preview = showingSample ? {...sampleForLength(cover.settings.lengthMode), template:cover.template, settings:cover.settings} : cover;
  sheet.classList.toggle("no-print", showingSample);
  $("sample-panel").hidden = showingSample;
  sheet.innerHTML = renderCoverHtml(preview);
  const paper = cover.settings.paper === "letter" ? "letter" : "a4";
  const fit = fitLetter(preview);
  coverFit = fit;
  const paperName = paper === "letter" ? "US Letter" : "A4";
  $("page-meta").textContent = showingSample ? "Sample cover letter in your selected template. Write or generate a letter to see yours here." : fit.onTarget
    ? "Fits the "+(100*coverPageFraction(cover.settings.lengthMode)+"% page")+" target on " + paperName + (fit.size !== Number(cover.settings.size) ? " at " + fit.size + " pt to make it fit." : ". Use the print dialog to save a PDF.")
    : fit.fits ? "Below the " + Math.round(100 * coverPageFraction(cover.settings.lengthMode)) + "% target. Add another relevant example to fill the selected length."
    : "Too long for the selected length on " + paperName + ". Shorten the letter. Printing is paused until it fits.";
  applyPrintSize(paper);
  $("print").disabled = showingSample || !fit.fits;
}

function coverChecks() {
  const paragraphs = cover.paragraphs.map(p => p.trim()).filter(Boolean);
  const text = [cover.greeting, ...paragraphs, cover.closing].join("\n");
  const words = paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
  const company = cover.recipient.company.trim();
  const role = cover.job.role.trim();
  const match = cover.job.role && $("job").value.trim() ? keywordMatch(text, $("job").value) : null;
  const groups = [
    ["Letter", [
      [!!cover.sender.name.trim(), "Your name in the header", "Add your name to the header."],
      [/@/.test(cover.sender.email), "Email address present", "Add an email address."],
      [paragraphs.length === coverReference(cover.settings.lengthMode).blocks, "Paragraphs match the reference layout", "Use " + coverReference(cover.settings.lengthMode).blocks + " paragraphs for this length."],
      [coverFit.onTarget, "Fills the selected page length", $("page-meta").textContent],
      [!!cover.greeting.trim() && !!cover.closing.trim(), "Greeting and sign-off present", "Add a greeting and a closing line."],
    ]],
    ["Targeting", [
      [!!company, "Company named", "Add the company you are applying to."],
      [!!role, "Role named", "Add the job title you are applying for."],
      [!company || text.includes(company), "Company named in the body", "Mention the company in the body text."],
      [!/\[(company|name|role|firmenname)\]|lorem ipsum|dear \[/i.test(text), "No placeholder text", "Replace placeholders with real details."],
    ]],
  ];
  if (match) groups.push(["Job match", [[match.percent >= 50, "Keyword coverage " + match.percent + "%",
    "Consider these terms if they reflect your experience: " + match.missing.slice(0, 6).join(", ") + "."]]]);
  const all = groups.flatMap(([, items]) => items);
  return {groups, score: Math.round(all.filter(([ok]) => ok).length / all.length * 100)};
}

function renderChecks() {
  const {groups, score} = coverChecks();
  $("checks").replaceChildren(
    h("p", {}, h("span", {class: "score"}, score + "%"), " of checks passed"),
    ...groups.map(([label, items]) => h("details", {class: "check-group"},
      h("summary", {}, label + " · " + items.filter(([ok]) => ok).length + " of " + items.length),
      h("ul", {class: "check-list"}, ...items.map(([ok, pass, review]) => h("li", {},
        h("span", {class: ok ? "pass" : "review"}, ok ? "Pass " : "Review "), ok ? pass : review))),
    )),
  );
}

// ---------- Template and style ----------

let comparing;
function letterExample(id) {
  const started=cover.paragraphs.some(p=>p.trim()) || cover.subject.trim() || cover.sender.name.trim();
  return {...(started?cover:sampleForLength(cover.settings.lengthMode)),template:id,settings:cover.settings};
}
function compare(id) {
  comparing=id;
  $("layout-paper").innerHTML=renderCoverHtml(letterExample(id));
  $("layout-name").textContent=COVER_TEMPLATES.find(t=>t.id===id).name;
  for(const card of $("gallery").children)card.setAttribute("aria-pressed",String(card.value===id));
}
function populatePicker() {
  const choices=COVER_TEMPLATES.filter(t=>$("letter-filter").value==="all" || t.portrait);
  $("gallery").replaceChildren(...choices.map(t=>{
    const mini=h("span",{class:"layout-mini",inert:true,"aria-hidden":"true"});
    mini.innerHTML=renderCoverHtml(letterExample(t.id));
    return h("button",{type:"button",value:t.id,onclick:()=>compare(t.id)},mini,t.name);
  }));
  compare(choices.some(t=>t.id===comparing)?comparing:choices[0].id);
}
$("choose-letter").onclick=$("style-picker").onclick=()=>{
  comparing=cover.template;$("letter-filter").value="all";populatePicker();$("layout-dialog").showModal();
};
$("letter-filter").onchange=populatePicker;
$("close-layout").onclick=()=>$("layout-dialog").close();
$("use-layout").onclick=()=>{cover.template=comparing;renderGallery();refresh();$("layout-dialog").close();};
function renderGallery() {
  $("choose-letter").textContent="Compare templates · "+COVER_TEMPLATES.find(t=>t.id===cover.template).name;
  $("letter-length").value=cover.settings.lengthMode || "full";
  $("letter-photo").hidden=!COVER_TEMPLATES.find(t=>t.id===cover.template).portrait;
  $("photo-side").value=cover.settings.portraitSide || "left";$("photo-shape").value=cover.settings.portraitShape || "round";
}
$("letter-length").onchange=e=>{cover.settings.lengthMode=e.target.value;refresh();};
$("photo-side").onchange=e=>{cover.settings.portraitSide=e.target.value;refresh();};
$("photo-shape").onchange=e=>{cover.settings.portraitShape=e.target.value;refresh();};
$("clear-image").onclick=()=>{delete cover.settings.portrait;$("letter-image").value="";refresh();};
$("letter-image").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try {
    if(file.size>8*1024*1024)throw Error("Choose a photo under 8 MB.");
    const image=await createImageBitmap(file),size=Math.min(image.width,image.height);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=144;
    canvas.getContext("2d").drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,144,144);
    image.close();cover.settings.portrait=canvas.toDataURL("image/jpeg",.76);refresh();
  } catch(error){draftStatus(error.message);}
};
function bindStyle() {
  $("accent").value = cover.settings.accent;
  $("paper").value = cover.settings.paper;
  $("size").value = String(cover.settings.size);
  $("leading").value = String(cover.settings.leading);
  $("accent").oninput = e => { cover.settings.accent = e.target.value; refresh(); };
  $("paper").onchange = e => { cover.settings.paper = e.target.value; refresh(); };
  $("size").onchange = e => { cover.settings.size = Number(e.target.value); refresh(); };
  $("leading").onchange = e => { cover.settings.leading = Number(e.target.value); refresh(); };
}

// ---------- Details ----------

function renderDetails() {
  const field = (label, value, onChange, type = "text") => h("label", {}, label, input(value, onChange, {type}));
  $("details").replaceChildren(
    field("Your name", cover.sender.name, v => { cover.sender.name = v; refresh(); }),
    field("Email", cover.sender.email, v => { cover.sender.email = v; refresh(); }, "email"),
    field("Phone", cover.sender.phone, v => { cover.sender.phone = v; refresh(); }),
    field("Profile links", cover.sender.links || "", v => { cover.sender.links = v; refresh(); }),
    field("Your location", cover.sender.location, v => { cover.sender.location = v; refresh(); }),
    field("Date", cover.date, v => { cover.date = v; refresh(); }, "date"),
    field("Hiring manager or team (optional)", cover.recipient.name, v => { cover.recipient.name = v; refresh(); }),
    field("Company", cover.recipient.company, v => { cover.recipient.company = v; refresh(); }),
    field("Company address (optional)", cover.recipient.address, v => { cover.recipient.address = v; refresh(); }),
    field("Job title you are applying for", cover.job.role, v => { cover.job.role = v; refresh(); }),
    field("Subject line (optional)", cover.subject, v => { cover.subject = v; refresh(); }),
    field("Greeting", cover.greeting, v => { cover.greeting = v; refresh(); }),
    field("Closing", cover.closing, v => { cover.closing = v; refresh(); }),
  );
}

// ---------- Body paragraphs ----------

function renderBody() {
  const paragraphs = cover.paragraphs;
  $("body").replaceChildren(
    ...paragraphs.map((text, index) => {
      const paragraphHandle = handle("Paragraph");
      const card = h("div", {class: "card"},
        h("div", {class: "card-head"}, paragraphHandle, h("strong", {}, "Paragraph " + (index + 1))),
        area(text, value => { paragraphs[index] = value; refresh(); }, 4),
        h("div", {class: "row-actions"},
          button("Up", () => { moveInList(paragraphs, index, index - 1); refresh({structure: true}); }, "ghost", {disabled: index === 0}),
          button("Down", () => { moveInList(paragraphs, index, index + 1); refresh({structure: true}); }, "ghost", {disabled: index === paragraphs.length - 1}),
          button("Remove", () => { paragraphs.splice(index, 1); refresh({structure: true}); }, "danger", {disabled: paragraphs.length <= 1}),
        ),
      );
      makeReorderable(card, paragraphHandle, () => ({group: "paragraphs", index}),
        (from, to) => { moveInList(paragraphs, from, to); refresh({structure: true}); });
      return card;
    }),
    h("div", {class: "toolbar"}, button("Add paragraph", () => {
      if (paragraphs.length >= 12) return;
      paragraphs.push("");
      refresh({structure: true});
    }, "ghost")),
  );
}

// ---------- Drafting ----------

const draftStatus = text => { $("draft-status").textContent = text; };
const jobText = () => $("job").value.trim();

$("use-saved").onclick = () => {
  const resume = savedResume();
  if (!resume) return draftStatus("No saved résumé found. Upload a file or paste the text.");
  $("cv-text").value = resumeText(resume);
  draftStatus("Saved résumé loaded.");
};

$("cv-file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  $("generate").disabled = true;
  $("cv-file").disabled = true;
  try {
    $("cv-text").value = await extractCvText(file);
    draftStatus($("cv-text").value.trim() ? "Résumé loaded." : "No readable text found. Paste your résumé below.");
  } catch (error) {
    $("cv-text").value = "";
    draftStatus(error.message);
  } finally {
    event.target.value = "";
    $("cv-file").disabled = $("generate").disabled = false;
  }
};

let importedUrl = "";
let readingPosting = false;
async function readPosting(link) {
  if (readingPosting) return false;
  readingPosting = true;
  $("fetch-job").disabled = true;
  const status = $("job-link-status");
  status.textContent = "Reading the posting…";
  const previous = jobText();
  try {
    const response = await fetch("/api/job-text", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({url:link})});
    const result = await response.json();
    if (!response.ok || !result.text?.trim()) throw Error(result.error || "Could not read the posting. Paste its description below.");
    if ($("job-url").value.trim() !== link || jobText() !== previous) {
      status.textContent = "The input changed. Use Get description to read the current link.";
      return false;
    }
    cover.job.role = postingTitle(result.text,result.title);
    cover.recipient.company = result.company || postingCompany(result.text);
    $("job").value = result.text.trim().slice(0,9000);
    importedUrl = link;
    renderDetails();
    refresh();
    status.textContent = "Description added. You can edit it below.";
    return true;
  } catch (error) {
    status.textContent = error.message || "Could not read the posting. Paste its description below.";
    return false;
  } finally {
    readingPosting = false;
    $("fetch-job").disabled = false;
  }
}
$("fetch-job").onclick = () => {
  const link = $("job-url").value.trim();
  if (link) return readPosting(link);
  $("job-link-status").textContent = "Enter a job posting link.";
  $("job-url").focus();
};

$("generate").onclick = async () => {
  const profile = $("cv-text").value.trim();
  if (profile.length < 100) return draftStatus("Upload or paste your résumé first.");
  if (readingPosting) return draftStatus("Wait for the posting to finish loading.");
  if (/^https?:\/\/\S+$/i.test(jobText())) $("job-url").value = jobText();
  const link = $("job-url").value.trim();
  if (link && (link !== importedUrl || !jobText() || jobText() === link) && !await readPosting(link)) {
    return draftStatus("Clear the link to use a pasted description, or try another posting.");
  }
  const job = jobText();
  if (profile.length < 100 || job.length < 10) return draftStatus("Add your résumé and the job description first.");
  $("generate").disabled = $("cv-file").disabled = true;
  draftStatus("Writing your letter…");
  try {
    const resume = parseCv(profile);
    const reference = coverReference(cover.settings.lengthMode);
    const originalRole=cover.job.role, originalCompany=cover.recipient.company;
    const target = {...cover, job:{role:cover.job.role || postingTitle(job)}, recipient:{...cover.recipient,company:cover.recipient.company || postingCompany(job)}};
    let paragraphs, fallback = false;
    const requestDraft = async (targetWords) => {
      const response = await fetch("/api/draft", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind:"cover_letter",targetWords,profile,job,role:target.job.role,company:target.recipient.company,language:"en",lengthMode:cover.settings.lengthMode || "full",format:cover.template}),
      });
      const data = await response.json();
      if (!response.ok || data.validated!==true) {
        const error=Error(data.error || "The letter did not pass source validation.");
        error.validation=response.status===422 || response.ok;
        throw error;
      }
      return data.cover_letter.trim().split(/\n+/).map(p => p.trim().replace(/\bi\b/g,"I")).filter(Boolean);
    };
    try {
      paragraphs = await requestDraft(reference.words);
      if (!paragraphs.length) throw Error();
    } catch(error) {
      if(error.validation)return draftStatus(error.message);
      fallback = true;
      paragraphs = localCoverLetter(target,resume,job);
    }
    const candidate = {...target,sender:{...cover.sender,links:resume.personal.links || cover.sender.links},paragraphs};
    for (const key of ["name","email","phone","location"]) {
      if (resume.personal[key]) candidate.sender[key] = resume.personal[key];
    }
    let fit = fitLetter(candidate);
    if (!fallback && (candidate.paragraphs.length < 3 || (fit.fits && !fit.onTarget))) {
      const header = fitLetter({...candidate,paragraphs:[]}).height;
      const doc = $("sheet").querySelector(".doc");
      const style = getComputedStyle(doc);
      const canvas = document.createElement("canvas").getContext("2d");
      canvas.font = style.fontSize + " " + style.fontFamily;
      const vocabulary = profile.split(/\s+/).filter(w => /^[A-Za-z]{2,20}[.,]?$/.test(w)).slice(0,250);
      const sample = vocabulary.length ? vocabulary : ["working","with","the","team"];
      const wordWidth = canvas.measureText(sample.join(" ") + " ").width / sample.length;
      const lines = (fit.limit - header - 4 * 8 * 96 / 72) / parseFloat(style.lineHeight);
      const targetWords = Math.ceil(lines * doc.clientWidth / wordWidth);
      try {
        const expanded = await requestDraft(Math.min(650, Math.max(80,targetWords)));
        const revised = fitLetter({...candidate,paragraphs:expanded});
        if (expanded.length >= 3 && Math.abs(1-revised.fill) < Math.abs(1-fit.fill)) {
          candidate.paragraphs = expanded;
          fit = revised;
        }
      } catch { /* Continue with evidence from the uploaded résumé. */ }
    }
    if (fallback && fit.fits && !fit.onTarget) {
      const evidence = localCoverLetter(target,resume,job,32).slice(1,-1);
      for (const paragraph of evidence) {
        if (fit.onTarget) break;
        if (candidate.paragraphs.some(p => p.toLowerCase().includes(paragraph.toLowerCase()))) continue;
        const extended = [...candidate.paragraphs];
        if (extended.length < reference.blocks) extended.splice(-1,0,paragraph);
        else {
          const shortest = extended.slice(1,-1).reduce((best,p,i) => p.length < extended[best].length ? i + 1 : best,1);
          extended[shortest] += " " + paragraph;
        }
        const next = fitLetter({...candidate,paragraphs:extended});
        if (next.fits && (next.onTarget || next.fill > fit.fill)) {
          candidate.paragraphs = extended;
          fit = next;
        }
      }
    }
    const completeDraft = [...candidate.paragraphs];
    while (!fit.fits) {
      const sentences = candidate.paragraphs.map(p => p.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [p]);
      const longest = sentences.reduce((best,parts,i) => parts.length > 1 &&
        (best < 0 || candidate.paragraphs[i].length > candidate.paragraphs[best].length) ? i : best,-1);
      if (fallback && longest >= 0) candidate.paragraphs[longest] = sentences[longest].slice(0,-1).join("").trim();
      else if (candidate.paragraphs.length > 2) candidate.paragraphs.splice(-2,1);
      else {
        renderPreview();
        return draftStatus("The letter could not fit. Shorten the header details or choose a smaller font and generate again.");
      }
      fit = fitLetter(candidate);
    }
    if (!fit.onTarget || candidate.paragraphs.length !== reference.blocks) {
      // Compose complete sentences into the same number of blocks as the selected PDF.
      // Measure each version at the selected type size. A longer letter needs more evidence.
      const source = fallback ? [...candidate.paragraphs.slice(0,-1),...completeDraft.slice(0,-1),...localCoverLetter(target,resume,job,80).slice(1,-1)] : candidate.paragraphs.slice(0,-1);
      const segmenter = new Intl.Segmenter("en", {granularity:"sentence"});
      const closing = candidate.paragraphs.at(-1);
      const sentences = [...new Set(source.flatMap(p => [...segmenter.segment(p)].map(s => s.segment.trim())).filter(Boolean))];
      let best = null;
      for (let count = fallback ? reference.blocks - 1 : Math.max(reference.blocks - 1,sentences.length); count <= sentences.length; count++) {
        const used = sentences.slice(0,count);
        const blocks = [];
        for (let left = reference.blocks - 1; left > 0; left--) {
          const goal = used.join(" ").length / left;
          let block = used.shift();
          while (used.length >= left && (left === 1 || block.length + used[0].length / 2 < goal)) block += " " + used.shift();
          blocks.push(block);
        }
        blocks.push(closing);
        const result = fitLetter({...candidate,paragraphs:blocks});
        if (result.onTarget && (!best || result.height > best.fit.height)) best = {blocks,fit:result};
      }
      if (best) { candidate.paragraphs = best.blocks; fit = best.fit; }
    }
    if (!fit.onTarget || candidate.paragraphs.length !== reference.blocks) {
      renderPreview();
      return draftStatus("The generated text did not fill the selected reference format. Your previous letter is preserved. Add more experience or project details, or choose a shorter letter.");
    }
    if($("cv-text").value.trim()!==profile || jobText()!==job || cover.job.role!==originalRole || cover.recipient.company!==originalCompany){
      renderPreview();return draftStatus("Your inputs changed. Generate again using the updated details.");
    }
    cover = candidate;
    $("sample-panel").open = false;
    rebuildAll();
    draftStatus(!coverFit.onTarget ? "Draft saved below the selected length. Add more relevant résumé details or edit the paragraphs." : fallback ? "Draft ready using local résumé matching." : "Your letter was checked against your résumé and the posting.");
  } finally {
    $("generate").disabled = $("cv-file").disabled = false;
  }
};

// ---------- Import, export, reset ----------

$("export-json").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(cover, null, 2)], {type: "application/json"}));
  const link = h("a", {href: url, download: "cover-letter-" + (cover.job.role || "draft").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".json"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("io-status").textContent = "Exported JSON.";
};

$("import-json").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw Error("Choose a JSON file under 2 MB.");
    cover = migrateCover(JSON.parse(await file.text()));
    $("io-status").textContent = "Imported.";
    rebuildAll();
  } catch (error) {
    $("io-status").textContent = error.message || "Could not import that file.";
  } finally {
    event.target.value = "";
  }
};

$("download-txt").onclick = () => {
  const lines = [cover.sender.name, [cover.sender.email, cover.sender.phone, cover.sender.location].filter(Boolean).join(" | "), "",
    cover.date, "", ...[cover.recipient.name, cover.recipient.company, cover.recipient.address].filter(Boolean), "",
    cover.subject, cover.greeting, "", ...cover.paragraphs.map(p => p.trim()).filter(Boolean).join("\n\n").split("\n"), "",
    cover.closing, cover.sender.name];
  const url = URL.createObjectURL(new Blob([lines.filter((l, i, a) => l || a[i - 1] !== "").join("\n") + "\n"],
    {type: "text/plain;charset=utf-8"}));
  const link = h("a", {href: url, download: "cover-letter.txt"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$("reset").onclick = () => {
  if (!confirm("Start over? This clears the cover letter saved for your account.")) return;
  cover = emptyCover();
  $("job-url").value = importedUrl = "";
  $("job-link-status").textContent = "";
  $("job").value = "";
  rebuildAll();
};

$("print").onclick = () => window.print();
$("job").oninput = () => renderChecks();

function rebuildAll() {
  renderGallery();
  bindStyle();
  renderDetails();
  renderBody();
  refresh();
}

$("sample-panel").open = false;
rebuildAll();

async function loadLetterProjects() {
  const response = await fetch("/api/resume-projects");
  if (!response.ok) return;
  const {projects} = await response.json();
  for (const {name} of projects) $("letter-project").add(new Option(name,name));
  $("project-source").hidden = !projects.length;
}

// Opened from a résumé project ("Write cover letter" in the résumé builder): load that project and write the letter.
async function openFromProject() {
  await loadLetterProjects();
  const params = new URLSearchParams(location.search);
  const name = params.get("project");
  if (!name || ![...$("letter-project").options].some(option => option.value === name)) {
    if (name) draftStatus("The project “" + name + "” was not found. Choose one below.");
    return;
  }
  $("letter-project").value = name;
  const loaded = await loadProject(name);
  history.replaceState(null, "", location.pathname);
  if (loaded && params.get("generate") === "1") $("generate").click();
}
openFromProject().catch(() => {});

async function loadProject(name) {
  $("letter-project").disabled = true;
  try {
    const response = await fetch("/api/resume-projects?"+new URLSearchParams({name}));
    if (!response.ok) throw Error();
    const project = await response.json();
    const doc = migrateResume(project.document);
    $("job-url").value = importedUrl = "";
    $("job-link-status").textContent = "";
    $("cv-text").value = resumeText(doc);
    $("job").value = project.job || project.matchJob || "";
    // The role is the résumé's headline, which is the posting's title for a tailored résumé.
    cover.job.role = doc.personal.headline || postingTitle($("job").value);
    const company = postingCompany($("job").value);
    if (cover.recipient.company !== company) {
      cover.recipient = {...emptyCover().recipient,company};
      cover.greeting = emptyCover().greeting;
    }
    cover.subject = cover.job.role ? "Application: " + cover.job.role : "";
    renderDetails();
    refresh();
    renderChecks();
    draftStatus("Résumé and posting loaded from “" + name + "”. Review them before generating.");
    return true;
  } catch {
    draftStatus("Could not load this project. Try again.");
    return false;
  } finally {
    $("letter-project").disabled = false;
  }
}
$("letter-project").onchange = async event => {
  if (event.target.value) await loadProject(event.target.value);
};

const incomingPosting = new URLSearchParams(location.search).get("posting");
if (/^posting-[a-f0-9-]{36}$/.test(incomingPosting || "")) {
  const raw = sessionStorage.getItem(incomingPosting);
  if (raw) {
    const posting = JSON.parse(raw);
    $("job-url").value = posting.url || "";
    $("job").value = (posting.description || "").trim().slice(0,9000);
    importedUrl = $("job").value ? $("job-url").value : "";
    cover.job.role = posting.title || postingTitle($("job").value);
    cover.recipient = {...emptyCover().recipient, company:posting.company || ""};
    cover.greeting = emptyCover().greeting;
    cover.subject = cover.job.role ? "Application: " + cover.job.role : "";
    renderDetails();
    $("job-url").closest("details").open = true;
    if (!$("job").value && posting.url) readPosting(posting.url);
    sessionStorage.removeItem(incomingPosting);
    history.replaceState(null,"",location.pathname);
  }
}
