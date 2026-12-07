import {SECTION_TYPES, newItem, newSection, parseCv, resumeText} from "/cv-assets/studio-core.js";

export function importReview({$, h, button, input, area, onChange}) {
  let raw = "", doc;
  function get() {
    const value = $("cv-text").value.trim();
    if (value !== raw || !doc) {
      raw = value;
      doc = parseCv(raw);
      for (const section of doc.sections) for (const item of section.items || []) item.reviewId = crypto.randomUUID();
    }
    return doc;
  }
  function draw() {
    const cv = get();
    const update = () => { draw(); onChange(); };
    const field = (object, key, label, multiline) => {
      const edit = value => { object[key] = value; onChange(); };
      return h("label", {}, label, multiline ? area(object[key], edit) : input(object[key], edit));
    };
    const blocks = [];
    blocks.push(h("details", {}, h("summary", {}, "Contact and summary"),
      ...Object.keys(cv.personal).map(key => field(cv.personal,key,key,false)),field(cv,"summary","Summary",true)));
    for (const section of cv.sections) {
      const entries = [];
      for (const [i,item] of (section.items || []).entries()) {
        const name = item.title || item.name || item.degree || item.school || "Entry";
        const controls = [];
        if (section.type === "projects") controls.push(h("label", {},
          h("input",{type:"checkbox", checked:item.pinned, onchange:e=>{item.pinned=e.target.checked;}})," Always include this project"));
        if (i > 0 && ["education","experience","projects"].includes(section.type)) controls.push(button("Merge into previous entry", () => {
          const previous = section.items[i-1];
          const target = section.type === "education" ? "details" : "bullets";
          for (const [key] of SECTION_TYPES[section.type].fields) {
            if (!item[key] || item[key] === previous[key]) continue;
            if (!previous[key] || key === target || key === "description") previous[key] = [previous[key],item[key]].filter(Boolean).join("\n");
            else previous[target] = [previous[target],item[key]].filter(Boolean).join("\n");
          }
          previous.pinned ||= item.pinned;
          section.items.splice(i,1); update();
        }));
        if (["experience","projects"].includes(section.type)) {
          const to = section.type === "projects" ? "experience" : "projects";
          controls.push(button("Move to " + SECTION_TYPES[to].label, () => {
            let dest = cv.sections.find(s=>s.type===to);
            if (!dest) { dest=newSection(to); cv.sections.push(dest); }
            const converted = newItem(to);
            const extras = [];
            for (const [key] of SECTION_TYPES[section.type].fields) {
              if (!item[key]) continue;
              const mapped = to === "projects" ? ({title:"name",company:"role"})[key] : ({name:"title",role:"company"})[key];
              if (mapped || key in converted) converted[mapped || key]=item[key]; else extras.push(item[key]);
            }
            converted.bullets=[...extras,converted.bullets].filter(Boolean).join("\n");
            converted.reviewId=item.reviewId;
            dest.items.push(converted); section.items.splice(i,1); update();
          }));
        }
        entries.push(h("details", {}, h("summary", {}, name), ...SECTION_TYPES[section.type].fields.map(([key,label,kind]) =>
          field(item,key,label,kind==="bullets" || kind==="text")), ...controls));
      }
      blocks.push(h("section", {}, h("h4",{},section.title), ...(section.items ? entries : [field(section,"text",section.title,true)])));
    }
    $("import-fields").replaceChildren(...blocks);
  }
  function reset(open=false) {
    raw=""; doc=null;
    const present=$("cv-text").value.trim().length>=20;
    $("import-review").hidden=!present;
    if (!present) $("import-review").open=false;
    $("import-fields").replaceChildren();
    if (present && open) draw();
  }
  $("import-review").ontoggle=()=>{ if ($("import-review").open) draw(); };
  return {get,reset};
}

export async function translateDoc(doc, language, ask) {
  if (!language) return;
  doc.language=language;
  const fields=[];
  const add=(obj,key)=>{if(obj[key]?.trim()) fields.push([obj,key]);};
  const germanTitles = {experience:"Berufserfahrung",education:"Ausbildung",projects:"Projekte",skills:"Kenntnisse",
    achievements:"Erfolge",certifications:"Zertifikate",languages:"Sprachen"};
  add(doc.personal,"headline"); add(doc,"summary");
  for (const section of doc.sections) {
    const standard=[SECTION_TYPES[section.type]?.label,germanTitles[section.type]].filter(Boolean);
    if (germanTitles[section.type] && standard.some(title=>title.toLowerCase()===section.title.toLowerCase())) {
      section.title=language==="de"?germanTitles[section.type]:standard[0];
    } else add(section,"title");
    add(section,"text");
    for (const item of section.items || []) for (const [key] of SECTION_TYPES[section.type].fields) {
      if (!["company","school","issuer","location","link"].includes(key)) add(item,key);
    }
  }
  for (let i=0;i<fields.length;i+=12) {
    const batch=fields.slice(i,i+12);
    const data=await ask({kind:"translate",language,lines:batch.map(([obj,key])=>obj[key])});
    batch.forEach(([obj,key],index)=>{obj[key]=data.lines[index];});
  }
}

export function evidenceLines(doc, report, source) {
  const draft=resumeText(doc).split(/\r?\n/), original=String(source || "").split(/\r?\n/);
  const normalize=s=>" "+s.toLowerCase().replace(/[^\p{L}\p{N}+#/.-]+/gu," ").replace(/\.(?=\s|$)/g," ").trim()+" ";
  return (report?.keywords || []).map(({term})=>{
    const contains=line=>normalize(line).includes(normalize(term));
    const line=draft.find(contains);
    if(line) return [term,line];
    const other=original.find(contains);
    return [term,other ? "Source CV only — "+other : "No matching line. Add experience only if you can support it."];
  });
}
export function reviewChanges(source, generated, current, {h,button,apply}) {
  const rows=[];
  function field(label, original, proposed, obj, key) {
    if ((original || "") === (proposed || "")) return;
    const reverted=obj[key]===original;
    rows.push(h("section",{},h("h4",{},label),h("small",{},"Original"),h("blockquote",{},original || "Empty"),
      h("small",{},"Tailored"),h("blockquote",{},proposed || "Omitted"),
      button(reverted?"Use tailored wording":"Restore original",()=>apply(()=>{obj[key]=reverted?proposed:original;}))));
  }
  field("Headline",source.personal.headline,generated.personal.headline,current.personal,"headline");
  field("Summary",source.summary,generated.summary,current,"summary");
  for (const section of source.sections) {
    const after=generated.sections.find(s=>s.id===section.id);
    const active=current.sections.find(s=>s.id===section.id);
    if (!active && after) continue;
    if (section.text!==undefined && active) field(section.title,section.text,after?.text,active,"text");
    for (const [index,item] of (section.items || []).entries()) {
      const match=i=>i.reviewId===item.reviewId;
      const proposed=after?.items?.find(match);
      const entry=active?.items?.find(match);
      const title=item.name || item.title || item.degree || section.title;
      if (!proposed) {
        rows.push(h("section",{},h("h4",{},title),h("small",{},"Omitted entry"),h("blockquote",{},
          SECTION_TYPES[section.type].fields.map(([key])=>item[key]).filter(Boolean).join("\n")),
          button(entry?"Omit again":"Restore entry",()=>apply(()=>{
            let target=active;
            if(!target){target={...section,items:[]};current.sections.push(target);}
            if(entry) target.items.splice(target.items.indexOf(entry),1);
            else target.items.splice(index,0,structuredClone(item));
          }))));
      } else if (entry) {
        for(const [key,label] of SECTION_TYPES[section.type].fields) field(title+" · "+label,item[key],proposed[key],entry,key);
      }
    }
  }
  return rows.length?rows:[h("p",{},"No wording or entry changes.")];
}
