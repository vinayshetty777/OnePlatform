// Only offer pages need to recheck access when a customer returns from checkout.
const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("one-platform-purchases"):null;
export function notifyPurchase(){
  channel?.postMessage("confirmed");
}

if(!(location.pathname==="/plans" && new URLSearchParams(location.search).get("order"))){
  let checking=false;
  async function checkAccess(){
    if(checking)return;
    checking=true;
    try{
      const response=await fetch("/api/account",{cache:"no-store"});
      if(response.ok && (await response.json()).active){
        // Keep an in-progress ATS upload or job description available for the existing editor handoff.
        if(location.pathname==="/ats-checker" && (document.querySelector("#file")?.files.length || document.querySelector("#jd")?.value || document.querySelector("#url")?.value)){
          const link=document.querySelector(".upgrade a");
          if(link){link.href="/enhance-cv";link.textContent="Open Enhance CV";}
          document.querySelector("#balance")?.setAttribute("hidden","");
        }else if(location.pathname==="/plans" && !new URLSearchParams(location.search).has("extend")){
          // Re-enter via the Worker so an active pass opens the chosen design.
          location.reload();
        }
        else if(location.pathname!=="/plans")location.reload();
      }
    }catch{ /* The next visit checks access again. */ }
    finally{checking=false;}
  }
  channel?.addEventListener("message",e=>{if(e.data==="confirmed")checkAccess();});
  addEventListener("pageshow",e=>{if(e.persisted)checkAccess();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkAccess();});
}
