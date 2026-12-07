// Runs on One Platform pages only. Passes "Connect Copilot" from the Auto-apply page to the extension and tells the page
// that the extension is installed. Messages are accepted only from this same page.
(() => {
  const post = data => window.postMessage({source: "one-platform-copilot", ...data}, location.origin);
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== "one-platform-page") return;
    const {type, token, answers} = event.data;
    if (type === "connect") chrome.runtime.sendMessage({type: "connect", origin: location.origin, token, answers}, reply => post({type: "connected", ok: !reply?.error, error: reply?.error}));
    if (type === "answers") chrome.runtime.sendMessage({type: "answers", answers});
    if (type === "disconnect") chrome.runtime.sendMessage({type: "disconnect"}, () => post({type: "status", connected: false}));
    if (type === "hello") chrome.runtime.sendMessage({type: "status"}, reply => post({type: "status", connected: Boolean(reply?.connected && reply.origin === location.origin)}));
  });
  post({type: "ready"});
})();
