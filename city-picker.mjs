import {aliases,countryCodes,deepMarkets,locationWords,metroAreas,statesOf,worldCountries,worldPlaceCountry} from "./job-geo.mjs";

const featured={
  india:["Mumbai","Bengaluru","Hyderabad","Pune","Chennai","New Delhi","Gurugram","Kolkata"],
  germany:["Berlin","Munich","Hamburg","Frankfurt am Main","Cologne","Stuttgart","Düsseldorf"],
  us:["New York City","San Francisco","Seattle","Chicago","Austin","Boston","Los Angeles"]
};
const fold=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const title=s=>s.replace(/(^|[ -])\p{L}/gu,v=>v.toUpperCase());
const directories=new Map();
function directory(code){
  if(!directories.has(code)){
    directories.set(code,fetch("/cv-assets/cities-"+code+".json").then(r=>{
      if(!r.ok)throw Error("Unavailable city directory");
      return r.json().then(data=>data.regions);
    }).catch(()=>{directories.delete(code);return {};}));
  }
  return directories.get(code);
}

function catalogue(country,regions){
  const entries=[],byName=new Map();
  function add(name,region="",isRegion=false){
    const key=locationWords(name);
    const item={name,region,isRegion,value:name,terms:new Set([fold(name),key])};
    entries.push(item);
    if(!byName.has(key))byName.set(key,[]);
    byName.get(key).push(item);
    return item;
  }
  for(const [region,cities] of Object.entries(regions)){
    for(const name of cities)add(name,region);
  }
  const favorites=featured[country] || (worldCountries[country.toUpperCase()]?.cities || []).map(title);
  const states=statesOf[country] || [];
  const localNames=[...favorites,...states.flatMap(([,cities])=>cities),...Object.values(metroAreas[country]||{}).flat()];
  for(const name of localNames)if(!byName.has(locationWords(name)))add(title(name));
  for(const [names] of states){
    if(byName.has(locationWords(names[0])))continue;
    const item=add(title(names[0]),"",true);
    for(const alias of names)item.terms.add(fold(alias));
  }
  for(const [alias,name] of Object.entries(aliases)){
    for(const item of byName.get(locationWords(name))||[])item.terms.add(fold(alias));
  }
  for(const same of byName.values()){
    if(same.length>1)for(const item of same)if(item.region)item.value=item.name+", "+item.region;
  }
  const priorities=favorites.map(locationWords);
  for(const item of entries){
    const rank=priorities.indexOf(locationWords(item.name));
    item.priority=rank<0?Infinity:rank;
    item.full=fold(item.value);
  }
  return entries.sort((a,b)=>a.priority-b.priority || a.name.localeCompare(b.name) || a.region.localeCompare(b.region));
}

// Prefill only recognised catalogue places. Never send a CV's raw contact line,
// street address or postal code to job providers as a location query.
export function resumeSearchPlace(location,defaultCountry){
  const name=String(location || "").trim();
  const code=name && worldPlaceCountry({name});
  const country=code ? deepMarkets[code] || code.toLowerCase() : defaultCountry;
  const parts=name.split(",").map(part=>locationWords(part.replace(/\b\d{4,6}(?:-\d{4})?\b/g,""))).filter(Boolean);
  if(parts.length){
    const cities=catalogue(country,{}).filter(item=>!item.isRegion);
    for(const part of parts){
      const matches=cities.filter(item=>item.terms.has(part));
      if(matches.length===1)return {country,city:matches[0].name};
    }
  }
  return {country,city:""};
}

// Adjacent transpositions, missing letters and substitutions cover common typing mistakes.
function nearby(a,b,limit){
  if(Math.abs(a.length-b.length)>limit)return false;
  let prev=Array.from({length:b.length+1},(_,i)=>i),before;
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++){
      let n=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1])n=Math.min(n,before[j-2]+1);
      row.push(n);
    }
    if(Math.min(...row)>limit)return false;
    before=prev;prev=row;
  }
  return prev[b.length]<=limit;
}

export function attachCityPicker(input){
  const field=input.closest(".city-field"),form=input.form;
  const menu=field.querySelector("[role=listbox]"),toggle=field.querySelector("button");
  const flag=field.querySelector("[name=placeChoice]"),feedback=field.querySelector("[role=status]");
  let country,entries=[],pending,confirmed="",active=-1,limit=28,choices=[],generation=0;
  function hide(){
    menu.hidden=true;active=-1;input.removeAttribute("aria-activedescendant");
    for(const el of [input,toggle])el.setAttribute("aria-expanded","false");
  }
  function reset(){
    confirmed="";flag.value="";flag.disabled=true;feedback.textContent="";input.removeAttribute("aria-invalid");
  }
  function confirm(value,kind,notify){
    input.value=value;
    if(notify)input.dispatchEvent(new Event("input",{bubbles:true}));
    reset();confirmed=value;flag.value=kind;flag.disabled=!value;
    hide();
  }
  function exact(item,q){
    return item.full===q || item.terms.has(q) || (item.region && fold(item.name+", "+item.region)===q);
  }
  function show(browseAll=false){
    const raw=browseAll===true || confirmed && input.value===confirmed?"":input.value.trim(),q=fold(raw);
    const groups=[[],[],[],[]];
    for(const item of entries){
      if(!q || exact(item,q)){groups[0].push(item);continue;}
      const terms=[...item.terms];
      if(terms.some(t=>t.startsWith(q)) || item.full.startsWith(q)){groups[1].push(item);continue;}
      if(terms.some(t=>t.includes(" "+q))){groups[2].push(item);continue;}
      if(q.length>=3 && terms.some(t=>nearby(q,t,q.length>5?2:1)))groups[3].push(item);
    }
    const ranked=groups.flat();
    choices=q?[]:[{name:"All cities",value:"",kind:"selected"}];
    choices.push(...ranked.slice(0,limit));
    if(ranked.length>limit)choices.push({name:"Show more places",more:true});
    if(raw && groups[0].length===0)choices.push({name:"Use “"+raw+"” as entered",value:raw,kind:"custom"});
    menu.replaceChildren(...choices.map((item,i)=>{
      const li=document.createElement("li");li.id=menu.id+"-"+i;li.dataset.index=i;
      li.setAttribute("role","option");li.setAttribute("aria-selected",String(item.value===confirmed && item.value===input.value));li.textContent=item.name;
      if(item.region || item.isRegion){
        const detail=document.createElement("small");detail.textContent=item.region || "Region";li.append(detail);
      }
      return li;
    }));
    active=-1;input.removeAttribute("aria-activedescendant");menu.hidden=false;
    for(const el of [input,toggle])el.setAttribute("aria-expanded","true");
  }
  function highlight(i){
    if(active>=0 && menu.children[active])delete menu.children[active].dataset.active;
    active=i;
    const option=menu.children[i];
    option.dataset.active="";input.setAttribute("aria-activedescendant",option.id);
    option.scrollIntoView({block:"nearest"});
  }
  function choose(i){
    const item=choices[i];if(!item)return;
    input.focus();
    if(item.more){const prior=i;limit+=28;show();highlight(prior);return;}
    confirm(item.value,item.kind||"selected",true);
  }
  input.addEventListener("focus",show);
  input.addEventListener("click",()=>{if(menu.hidden)show();});
  input.addEventListener("input",()=>{reset();limit=28;show();});
  input.addEventListener("blur",hide);
  form.addEventListener("focusin",e=>{if(!field.contains(e.target))hide();});
  form.addEventListener("change",e=>{if(!field.contains(e.target))hide();});
  document.addEventListener("pointerdown",e=>{if(!field.contains(e.target))hide();});
  toggle.addEventListener("mousedown",e=>e.preventDefault());
  toggle.addEventListener("click",()=>{const open=menu.hidden;input.focus();if(open)show(true);else hide();});
  menu.addEventListener("mousedown",e=>e.preventDefault());
  menu.addEventListener("click",e=>{const option=e.target.closest("[data-index]");if(option)choose(Number(option.dataset.index));});
  input.addEventListener("keydown",e=>{
    if(e.isComposing)return;
    if(e.key==="Escape" && !menu.hidden){e.preventDefault();hide();return;}
    if(e.key==="Enter" && !menu.hidden && active>=0){e.preventDefault();choose(active);return;}
    if(e.key!=="ArrowDown" && e.key!=="ArrowUp")return;
    e.preventDefault();if(menu.hidden)show();
    const n=choices.length;
    if(n)highlight(active<0?(e.key==="ArrowDown"?0:n-1):(active+(e.key==="ArrowDown"?1:-1)+n)%n);
  });
  form.addEventListener("submit",e=>{
    const raw=input.value.trim();
    if(!raw){confirm("","",false);return;}
    if(raw===confirmed){hide();return;}
    if(pending){
      e.preventDefault();e.stopImmediatePropagation();
      const original=generation;
      pending.then(()=>{if(generation===original && input.value.trim()===raw)form.requestSubmit();});
      return;
    }
    const matches=entries.filter(item=>exact(item,fold(raw)));
    if(matches.length===1){confirm(matches[0].value,"selected",false);return;}
    e.preventDefault();e.stopImmediatePropagation();input.focus();show();
    input.setAttribute("aria-invalid","true");
    feedback.textContent=matches.length?"Choose the city and region you mean.":"Choose a suggested place or confirm your spelling.";
  },true);
  return {
    setCountry(next,initialKind=""){
      generation++;country=next;reset();hide();
      if(initialKind==="selected" || initialKind==="custom")confirm(input.value,initialKind,false);
      else if(!initialKind)input.value="";
      entries=catalogue(next,{});
      pending=null;
      if(!countryCodes[next] && !worldCountries[next.toUpperCase()]?.cities.length)return;
      const task=directory(countryCodes[next] || next.toUpperCase()).then(regions=>{
        if(pending!==task)return;
        entries=catalogue(next,regions);pending=null;
        if(!menu.hidden)show();
      });
      pending=task;
    }
  };
}
