const versions=new WeakMap();

function setupUpload(zone) {
  const input=zone.querySelector("input");
  const replace=zone.querySelector("[data-cv-replace]");
  replace.onclick=()=>input.click();
  input.addEventListener("change",()=>{
    if(!input.files.length)return;
    showCvUpload(input,input.files[0].name);
  },true);
  for(const event of ["dragenter","dragover"])
    zone.addEventListener(event,e=>{if(e.dataTransfer?.types.includes("Files")){e.preventDefault();zone.classList.add("is-over");}});
  zone.addEventListener("dragleave",e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove("is-over");});
  zone.addEventListener("drop",e=>{
    if(!e.dataTransfer?.types.includes("Files"))return;
    e.preventDefault();
    zone.classList.remove("is-over");
    if(input.matches(":disabled") || !e.dataTransfer.files.length)return;
    const transfer=new DataTransfer();
    transfer.items.add(e.dataTransfer.files[0]);
    input.files=transfer.files;
    input.dispatchEvent(new Event("input",{bubbles:true}));
    input.dispatchEvent(new Event("change",{bubbles:true}));
  });
}

export function showCvUpload(input,name,message="") {
  const zone=input.closest("[data-cv-upload]");
  zone.querySelector("[data-cv-name]").textContent=name;
  zone.querySelector(".cv-upload-selected").hidden=false;
  zone.querySelector(".cv-upload-status").textContent=message;
}

export function clearCvUpload(input) {
  const zone=input.closest("[data-cv-upload]");
  if(!zone)return;
  versions.delete(input);
  input.value="";
  zone.querySelector(".cv-upload-selected").hidden=true;
  zone.querySelector(".cv-upload-status").textContent="";
}

export async function readCvUpload(input, file, read) {
  const zone=input.closest("[data-cv-upload]");
  if(!zone || !file)return read(file);
  const version={};
  versions.set(input,version);
  const status=zone.querySelector(".cv-upload-status");
  status.textContent="Reading your CV…";
  try{
    const result=await read(file);
    const pages=result?.pages ?? result?.facts?.pages;
    if(versions.get(input)===version)status.textContent=pages?"Read "+pages+(pages===1?" page":" pages"):"Read your CV.";
    return result;
  }catch(error){
    if(versions.get(input)===version)status.textContent=error.message || "This file could not be read.";
    throw error;
  }
}

document.querySelectorAll("[data-cv-upload]").forEach(setupUpload);
