// Fetch on disclosure. Suggestions are never written to shared browser storage.
const fields=[...document.querySelectorAll("textarea[data-posting-history]")];
const account=await (document.querySelector(".op-header")?.accountReady ||
  fetch("/api/account",{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null));
if(account?.storageKey && account.privacy?.rememberPostings!==false && fields.length){
  const headers={"X-Workspace-Account":account.storageKey};
  let writes=Promise.resolve();
  const closeAll=()=>document.querySelectorAll(".recent-postings").forEach(box=>{box.open=false;box.querySelector("div").replaceChildren();});
  addEventListener("pagehide",closeAll);
  addEventListener("blur",closeAll);
  for(const field of fields){
    const box=document.createElement("details"), summary=document.createElement("summary"), list=document.createElement("div");
    box.className="recent-postings no-print";summary.textContent="Recent descriptions · last 3 pastes saved";
    list.setAttribute("aria-live","polite");box.append(summary,list);
    (field.closest("label")||field).after(box);
    field.addEventListener("paste",event=>{
      const description=event.clipboardData?.getData("text/plain")?.trim();
      if(!description || description.length>24000)return;
      closeAll();
      writes=writes.then(()=>fetch("/api/posting-history",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({description})})).catch(()=>{});
    });
    let generation=0;
    box.addEventListener("toggle",async()=>{
      const generationAtOpen=++generation;
      list.replaceChildren();
      if(!box.open)return;
      list.textContent="Loading…";
      try{
        await writes;
        const response=await fetch("/api/posting-history",{headers,cache:"no-store"});
        if(!response.ok)throw Error();
        const {descriptions}=await response.json();
        if(generationAtOpen!==generation || !box.open)return;
        list.replaceChildren();
        for(const description of descriptions){
          const button=document.createElement("button");
          button.type="button";button.className="ghost";
          const caption=description.replace(/\s+/g," ");
          button.textContent=caption.length>98?caption.slice(0,95)+"…":caption;
          button.onclick=()=>{
            field.value=field.maxLength>0?description.slice(0,field.maxLength):description;
            field.dispatchEvent(new Event("input",{bubbles:true}));box.open=false;field.focus();
          };
          list.append(button);
        }
        if(!descriptions.length)list.textContent="Your last three pasted descriptions will appear here.";
      }catch{if(generationAtOpen===generation && box.open)list.textContent="Could not load suggestions for this account.";}
    });
  }
}
