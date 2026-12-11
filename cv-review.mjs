import {headerLinksEditor} from "/cv-assets/studio-ui.js";
import {competencyRows,postingTerms,keywordTokens,SECTION_TYPES, newItem, newSection, parseCv, resumeText} from "/cv-assets/studio-core.js";

export function importReview({$, h, button, input, area, onChange}) {
  let raw = "", doc, baseline="", lastTemplate="", pendingMap;
  function remember(){
    for (const section of doc.sections) for (const item of section.items || []) item.reviewId=crypto.randomUUID();
    baseline=JSON.stringify(doc);
  }
  function get() {
    const value = $("cv-text").value.trim();
    if (value !== raw || !doc) {
      raw = value;
      doc = parseCv(raw);
      lastTemplate="";remember();
    }
    return doc;
  }
  function draw() {
    const cv = get();
    const update = () => { draw(); onChange(); };
    const contactTitle=h("summary", {});
    function showContactStatus(){
      const missing=["name","email","phone"].filter(key=>!cv.personal[key].trim());
      contactTitle.textContent="Contact and summary"+(missing.length?" · No "+missing.join(", ")+" entered":"");
    }
    showContactStatus();
    const field = (object, key, label, multiline) => {
      const edit = value => { object[key] = value; if(object===cv.personal)showContactStatus(); onChange(); };
      return h("label", {}, label, multiline ? area(object[key], edit) : input(object[key], edit));
    };
    const blocks = (cv.importWarnings || []).map(warning=>h("p",{class:"hint",role:"status"},warning));
    for(const line of cv.previousApplicationLines || []){
      blocks.push(h("section",{},h("p",{class:"hint"},"Line from your previous application, not used"),
        h("p",{},line),button("Restore line",()=>{
          let section=cv.sections.find(section=>section.type==="custom" && section.title==="Additional details");
          if(!section){section=newSection("custom","Additional details");cv.sections.push(section);}
          section.text=[section.text,line].filter(Boolean).join("\n");
          cv.previousApplicationLines=cv.previousApplicationLines.filter(value=>value!==line);
          update();
        })));
    }
    blocks.push(h("details", {}, contactTitle,
      ...Object.keys(cv.personal).filter(key=>!["links","linkLabels"].includes(key)).map(key => field(cv.personal,key,key,false)),headerLinksEditor(cv.personal,{h,button,input,onChange}),field(cv,"summary","Summary",true)));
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
      const inclusion=section.type==="custom" || section.suggested?h("label",{},h("input",{type:"checkbox",checked:section.visible!==false,
        onchange:e=>{section.visible=e.target.checked;onChange();}}),section.suggested?" Include this section built from existing résumé evidence":" Include this additional block in the selected template"):null;
      blocks.push(h("section", {}, h("h4",{},section.title),inclusion, ...(section.items ? entries : [field(section,"text",section.title,true)])));
    }
    $("import-fields").replaceChildren(...blocks);
  }
  function reset(open=false) {
    raw=""; doc=null;
    const present=$("cv-text").value.trim().length>=20;
    $("import-review").hidden=!present;
    if (!present) $("import-review").open=false;
    $("import-fields").replaceChildren();
    if (present && (open || $("import-review").open)) draw();
  }
  $("import-review").ontoggle=()=>{ if ($("import-review").open) draw(); };
  async function mapTemplate(text,template,request){
    const snapshot=JSON.stringify(get());
    if(pendingMap?.text===text && pendingMap.template===template && pendingMap.snapshot===snapshot)return pendingMap.promise;
    if(snapshot!==baseline || template===lastTemplate)return "";
    const pending={text,template,snapshot};
    pendingMap=pending;
    pending.promise=(async()=>{
      try{
        const {plan}=await request();
        if($("cv-text").value.trim()!==text || JSON.stringify(get())!==snapshot || pendingMap!==pending)return "";
        if(!Array.isArray(plan?.blocks))return " Local section detection was used.";
        doc=parseCv(text,plan);lastTemplate=template;remember();draw();onChange();
        return " Source sections mapped.";
      }catch{return " Local section detection was used.";}
      finally{if(pendingMap===pending)pendingMap=null;}
    })();
    return pending.promise;
  }
  return {get,reset,mapTemplate};
}

export {translateDoc} from "/cv-assets/studio-core.js";

export function evidenceLines(doc, report, source) {
  const draft=resumeText(doc).split(/\r?\n/), original=String(source || "").split(/\r?\n/);
  const normalize=s=>" "+s.toLowerCase().replace(/[^\p{L}\p{N}+#/.-]+/gu," ").replace(/\.(?=\s|$)/g," ").trim()+" ";
  return (report?.keywords || []).map(({term})=>{
    const contains=line=>normalize(line).includes(normalize(term));
    const line=draft.find(contains);
    if(line) return [term,line];
    const other=original.find(contains);
    return [term,other ? "Source CV only: "+other : "No matching line. Add experience only if you can support it."];
  });
}
export function reviewChanges(source, generated, current, {h,button,apply,job="",onHighlights=()=>{}}) {
  const rows=[],changes=[],kept=[];
  const requirements=job.split(/\n+|(?<=[.!?])\s+/).map(s=>s.trim()).filter(s=>s.length>=15);
  function bestLine(lines,terms){
    return lines.map(line=>{
      const tokens=new Set(keywordTokens(line));
      return {line,matched:terms.filter(t=>tokens.has(t))};
    }).sort((a,b)=>b.matched.length-a.matched.length)[0];
  }
  const wording=s=>(s || "").match(/[\p{L}\p{N}]+/gu)?.join(" ") || "";
  const lines=value=>String(value || "").split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  function row(label,original,proposed,actual,write,display=value=>value){
    if(wording(original)===wording(proposed) && wording(proposed)===wording(actual)){
      if(actual)kept.push(h("section",{},h("h4",{},label),h("small",{},"Kept as written"),h("blockquote",{},display(actual))));
      return;
    }
    const reverted=actual===original;
    const applied=proposed && actual===proposed;
    const terms=postingTerms(proposed || original || "");
    const requirement=bestLine(requirements,terms);

    const note={label,terms:requirement?.matched || [],original:original || "",proposed:proposed || "",
      requirement:requirement?.matched.length?requirement.line:"",
      evidence:original || ""};
    if(applied)changes.push({note,weight:requirement?.matched.length || 0,index:rows.length});
    rows.push(h("section",{},h("h4",{},label),
      note.terms.length?h("p",{},"Addresses "+note.terms.join(", ")+"."):"",
      note.requirement?h("p",{},h("b",{},"Posting excerpt "),note.requirement):"",
      note.requirement?h("p",{},h("b",{},"Source résumé "),note.evidence || "No matching source line. Verify this wording before using it."):"",h("small",{},"Original"),h("blockquote",{},display(original) || "Empty"),
      h("small",{},applied?"Tailored":proposed?"Suggested wording":"Omitted"),
      h("blockquote",applied?{"data-review":"tailored"}:{},display(proposed) || "Omitted"),
      button(reverted?"Use tailored wording":"Restore original",()=>apply(()=>write(reverted?proposed:original)))));
  }
  function field(label,original,proposed,obj,key,kind){
    if(kind==="bullets"){
      const before=lines(original),after=lines(proposed),actual=lines(obj[key]);
      if(before.length===after.length && actual.length===after.length){
        for(const [index,line] of before.entries())row(label,line,after[index],actual[index],value=>{
          const currentLines=lines(obj[key]);currentLines[index]=value;obj[key]=currentLines.join("\n");
        });
        return;
      }
    }
    row(label,original,proposed,obj[key],value=>{obj[key]=value??"";});
  }
  field("Headline",source.personal.headline,generated.personal.headline,current.personal,"headline");
  field("Summary",source.summary,generated.summary,current,"summary");
  for (const section of source.sections) {
    const after=generated.sections.find(s=>s.id===section.id);
    const active=current.sections.find(s=>s.id===section.id);
    if (active?.visible===false || !active && after) continue;
    if(section.text!==undefined && active){
      if(section.type==="skills")row(section.title,section.text,after?.text,active.text,value=>{active.text=value ?? "";},
        value=>competencyRows(value,current.settings?.competencyFormat).join("\n"));
      else field(section.title,section.text,after?.text,active,"text");
    }
    for (const [index,item] of (section.items || []).entries()) {
      const match=(candidate,position)=>item.reviewId?candidate.reviewId===item.reviewId:position===index;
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
        for(const [key,label,kind] of SECTION_TYPES[section.type].fields) field(title+" · "+label,item[key],proposed[key],entry,key,kind);
      }
    }
  }
  const top=changes.sort((a,b)=>b.weight-a.weight).slice(0,3);
  onHighlights(top.map(x=>x.note));
  const selected=new Set(top.map(x=>x.index));
  const other=rows.filter((_,i)=>!selected.has(i));
  const sourceTokens=new Set(keywordTokens(resumeText(source)));
  const missing=postingTerms(job).filter(term=>!sourceTokens.has(term));
  const result=top.map(x=>rows[x.index]);
  if(other.length)result.push(h("details",{},h("summary",{},"Other changes ("+other.length+")"),...other));
  if(kept.length)result.push(h("details",{},h("summary",{},"Kept as written ("+kept.length+")"),...kept));
  if(missing.length)result.push(h("p",{},"Posting terms without a source match: "+missing.join(", ")+"."));
  return result.length?result:[h("p",{},"No wording or entry changes.")];
}
