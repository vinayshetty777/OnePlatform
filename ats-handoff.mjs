const prefix = "ats-enhance:";

// Only report a fresh, signed-in result. Never send the score, job or résumé.
let reported=false;
export function reportAtsCheck(accountKey){
  if(!accountKey || reported)return;
  reported=true;
  fetch("/api/ats-first-completion",{method:"POST",keepalive:true,headers:{"X-Workspace-Account":accountKey}})
    .then(r=>{if(!r.ok)reported=false;}).catch(()=>{reported=false;});
}

export function connectAtsHandoff(accountKey, checkedInput) {
  if (!accountKey) return;
  const key = prefix + accountKey;
  // Carry the inputs only when the user leaves for the paid workspace or its plans.
  for (const link of document.querySelectorAll('#op-main-menu a[href="/enhance-cv"], .upgrade a[href="/plans"], #open-preview')) {
    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      try {
        const input = checkedInput();
        if (input) sessionStorage.setItem(key, JSON.stringify({...input, expires: Date.now() + 30 * 60 * 1000}));
        else sessionStorage.removeItem(key);
      } catch { /* The navigation also works with browser storage disabled. */ }
    });
  }
}

export function takeAtsInput(accountKey) {
  if(!accountKey)return null;
  try {
    const key = prefix + accountKey;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    const input = JSON.parse(raw);
    return input?.expires > Date.now() && typeof input.text === "string" && typeof input.job === "string" ? input : null;
  } catch { return null; }
}
