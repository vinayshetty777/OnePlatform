// High-confidence groups in the physical, pre-unwrapped rows of a CV section.
// Return null for ambiguous layouts so the general field mapper can take over.
import {dateRange,singleDate} from "./global-language.mjs";

const bullet=/^[-•●▪*–]\s*/u;
const clean=text=>text.trim().replace(/\s+/gu," ");
function physicalRow(row){
  if(typeof row!=="string")return row;
  const parts=row.trim().split(/(?:\t+| {3,})/u).map(clean);
  return {line:clean(row),parts};
}

const school=/(?<!\p{L})(?:universit(?:y|ies|ät|é|à|eit|at)|universidad|universidade|college|institut(?:e|o)?|polytechnic|hochschule|fachhochschule|academy|school|école)(?!\p{L})/iu;
const degree=/^(?:(?:executive|integrated|professional)\s+)?(?:bachelors?|masters?|doctor(?:ate)?|associate(?:’s|'s)? degree|diplom[a]?|abitur|licence|licenciatura|grado|bacharelado|b\.?\s?(?:a|s|sc|eng|tech|e|com|ed)|m\.?\s?(?:a|s|sc|eng|tech|e|com|ed|ba)|ph\.?d|mba)\b/iu;
const locality=/^\p{Lu}[\p{L}\p{M} .’'()-]{1,48},\s*\p{Lu}[\p{L}\p{M} .’'()-]{1,48}$/u;

// Treat dates as metadata. They may align with either line in a school/degree
// pair or occupy their own baseline between the two or after the second line.
function education(rows){
  const items=[];
  let item;
  for(const row of rows){
    if(bullet.test(row.line)){
      if(!item)return null;
      item.details=[item.details,row.line.replace(bullet,"")].filter(Boolean).join("\n");
      continue;
    }
    const cells=[],dates=[];
    for(const part of row.parts || [row.line]){
      const range=part.match(dateRange);
      if(range)dates.push([range[1],range[2]]);
      else if(singleDate.test(part)){dates.push([part,""]);continue;}
      const text=part.replace(dateRange,"").replace(/^[ |·•,]+|[ |·•,]+$/gu,"");
      if(!text)continue;
      const pair=text.split(/\s+[–—-]\s+/u);
      if(pair.length===2 && ((degree.test(pair[0]) && school.test(pair[1])) ||
         (school.test(pair[0]) && degree.test(pair[1]))))cells.push(...pair);
      else cells.push(...text.split(/\s+[|·•]\s+/u));
    }
    const anchor=cells.find(cell=>degree.test(cell)||school.test(cell));
    const key=anchor && (degree.test(anchor)?"degree":"school");
    const precedingDate=!cells.length && (item?.start || row.gapBefore && item?.school && item.degree);
    if(!item || key && item[key] || precedingDate){
      if(item && (!item.degree || !item.school))return null;
      item={school:"",degree:"",start:"",end:"",location:"",details:""};
      items.push(item);
    }
    if(dates.length>1 || dates.length && item.start)return null;
    if(dates.length)[item.start,item.end]=dates[0];
    for(const cell of cells){
      if(degree.test(cell) && !item.degree && !school.test(cell))item.degree=cell;
      else if(school.test(cell) && !item.school && !degree.test(cell))item.school=cell;
      else if(!item.location && locality.test(cell))item.location=cell;
      else if(item.school && item.degree && !anchor && !dates.length)
        item.details=[item.details,cell].filter(Boolean).join(" ");
      else return null;
    }
  }
  return items.length && items.every(i=>i.degree && i.school)?{items}:null;
}

const stack=/^(?:(?:tech(?:nology)?|software)\s+stack|tech(?:nologies|nology)?\s+used|tools(?:\s+used)?|technologies|technologien|stack)\s*:\s*/iu;
const metadata=/^(?:(?:personal|academic|professional|freelance|client|university|capstone|open[- ]source) project|(?:\S+\s+)?thesis|(?:key )?highlights)\b/iu;
// Some PDF exports use the same font for a heading, an unlabelled list
// of tools and the following bullets. Match the entire repeated structure
// before unwrapping any of the lines. A comma in a sentence isn't a boundary.
function toolList(line){
  if(!line || bullet.test(line) || /[.!?:]$/u.test(line))return false;
  const tools=line.split(/,\s+|\s+[|·]\s+/u);
  return tools.length>=3 && tools.every(s=>s.length>0 && s.length<=42 && s.split(/\s+/).length<=5);
}
function appendLine(item,line){
  if(bullet.test(line))item.bullets=[item.bullets,line.replace(bullet,"")].filter(Boolean).join("\n");
  else if(item.bullets)item.bullets+=" "+line;
  else return false;
  return true;
}
function stackedProjects(rows){
  const items=[];
  let item;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],next=rows[i+1];
    if(!bullet.test(row.line) && row.line.length<=140 && !/[.!?]$/u.test(row.line) &&
       !metadata.test(row.line) && !stack.test(row.line) && toolList(next?.line) &&
       bullet.test(rows[i+2]?.line || "")){
      item={name:row.line,link:[next.line,...(row.links || []),...(next.links || [])].join(" | "),bullets:""};
      items.push(item);
      i++;
    }else if(!item || row.links?.length || stack.test(row.line) || metadata.test(row.line) ||
      row.gapBefore && !bullet.test(row.line) || !appendLine(item,row.line))return null;
  }
  return items.length>=2 && items.every(i=>i.bullets)?{items}:null;
}

// Role – employer, dates in the right column, optional wrapped employer
// or tools, followed by marked achievements. Fall back on mixed layouts.
function datedExperience(rows){
  const items=[];
  let item;
  for(const row of rows){
    if(row.links?.length || experienceSubheading(row.line))return null;
    const dates=row.line.match(dateRange);
    if(dates && !bullet.test(row.line)){
      const header=row.line.replace(dateRange,"").replace(/[ |·,]+$/u,"");
      const pair=header.split(/\s+[–—-]\s+/u);
      if(pair.length!==2 || !pair[0] || !pair[1])return null;
      item={title:pair[0],company:pair[1],start:dates[1],end:dates[2],bullets:""};
      items.push(item);
    }else if(!item)return null;
    else if(!item.bullets && !bullet.test(row.line)){
      if(toolList(row.line) && !item.tools)item.tools=row.line;
      else if(!row.gapBefore && row.line.length<=55 && /\([\p{Lu}\d&.-]{2,}\)$/u.test(row.line))item.company+=" "+row.line;
      else return null;
    }else if(!appendLine(item,row.line))return null;
  }
  if(items.length<2 || items.some(i=>!i.bullets))return null;
  for(const entry of items)if(entry.tools){
    entry.bullets+="\n"+entry.tools;
    delete entry.tools;
  }
  return {items};
}

export function skillColumns(rows){
  const groups=[];
  for(const row of rows){
    if(row.parts?.length===2 && row.left && row.right && row.left.length<=55 && !/[,;:]/.test(row.left)){
      const previous=groups.at(-1);
      if(previous && !row.gapBefore && /,$/.test(previous.text) && /^\p{Ll}/u.test(row.right)){
        previous.label+=" "+row.left;
        previous.text+=" "+row.right;
      }else groups.push({label:row.left,text:row.right});
    }else if(row.parts?.length===1 && groups.length && !row.gapBefore)groups.at(-1).text+=" "+row.line;
    else return null;
  }
  return groups.length>=2 && groups.some(g=>toolList(g.text))?groups.map(g=>g.label+": "+g.text):null;
}
// A trailing, labelled technology list is a strong project boundary, even
// without blank lines. Only accept this pattern if all records are complete.
function projects(rows){
  if(!rows.some(row=>stack.test(row.line)))return null;
  const items=[];
  let item;
  for(const row of rows){
    const {line}=row;
    if(metadata.test(line) || /^,\s*\S/u.test(line) || item?.date && dateRange.test(line))return null;
    if(stack.test(line)){
      if(!item || !(item.description || item.bullets))return null;
      const value=line.replace(stack,"").replace(/,(?=\p{L})/gu,", ");
      if(!value)return null;
      item.link=[item.link,value,...(row.links || [])].filter(Boolean).join(" | ");
      item=null;
      continue;
    }
    if(!item){
      const name=line.replace(dateRange,"").replace(/^[ ,]+|[ |·,]+$/gu,"");
      if(!name || name.length>130 || bullet.test(name) || /[.!?:]$|\s\|\s/u.test(name) || row.parts?.length>1 && !dateRange.test(line))return null;
      item={kind:"",role:"",name,date:line.match(dateRange)?.[0] || "",link:"",description:"",bullets:""};
      items.push(item);
    }else if(!item.date && line.match(dateRange)?.[0]===line)item.date=line;
    else if(bullet.test(line))item.bullets=[item.bullets,line.replace(bullet,"")].filter(Boolean).join("\n");
    else if(line){
      if(row.gapBefore && item.description && !/[.!?]$/u.test(line) && /^\p{Lu}/u.test(line))return null;
      const field=item.bullets?"bullets":"description";
      item[field]=[item[field],line].filter(Boolean).join(" ");
    }
    if(row.links?.length)item.link=[item.link,...row.links].filter(Boolean).join(" | ");
  }
  return !item && items.length?{items}:null;
}

// Reassemble columns only when both columns continue on subsequent rows.
// A lone right-hand cell can be the issuer/date, which the main parser handles.
function certifications(rows){
  const width=rows[0]?.parts?.length;
  if(!width || width<2 || width>4 || rows.length<2 || rows.length>4)return null;
  if(rows.some((row,index)=>row.parts?.length!==width || index && row.gapBefore ||
    row.parts.some(cell=>singleDate.test(cell)||dateRange.test(cell)||bullet.test(cell))))return null;
  if(!rows[1].parts.every(cell=>/^\p{Ll}/u.test(cell)))return null;
  return {items:rows[0].parts.map((_,column)=>({
    name:rows.map(row=>row.parts[column]).join(" "),issuer:"",date:""
  }))};
}

export function groupedEntries(type,rows){
  const parse=type==="education"?education:type==="projects"?physical=>stackedProjects(physical)||projects(physical):
    type==="experience"?datedExperience:type==="certifications"?certifications:null;
  if(!parse || !rows.length)return null;
  return parse(rows.map(physicalRow));
}

// These headings group bullets inside a role. Keep them out of AI rewrite units.
export function experienceSubheading(line){
  return /^(?:project|projekt)\s+\d+\s*:\s*\S/iu.test(line) ||
    /^[\p{L}\p{M}][\p{L}\p{M}\d ,&/()+’'-]{1,68}:$/u.test(line) && line.split(/\s+/u).length<=9;
}
