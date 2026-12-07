// The toolbar popup: connection status, "Autofill this page" (for sites Copilot does not open on by itself), Disconnect.
const $ = id => document.getElementById(id);
chrome.runtime.sendMessage({type: "status"}, reply => {
  $("status").className = reply?.connected ? "ok" : "warn";
  $("status").textContent = reply?.connected ? "Connected to " + reply.origin : "Not connected. Open One Platform → Auto-apply → Connect Copilot.";
  $("disconnect").hidden = !reply?.connected;
});
$("fill").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (!tab?.id || !/^https?:/.test(tab.url || "")) { $("msg").textContent = "Open a job application page first."; return; }
  try {
    await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ["content.js"]});
    await chrome.scripting.executeScript({target: {tabId: tab.id}, func: () => window.__onePlatformCopilotShow && window.__onePlatformCopilotShow()});
    chrome.tabs.sendMessage(tab.id, {type: "autofill-now"});
    window.close();
  } catch (error) { $("msg").textContent = "This page can't be filled: " + error.message; }
});
$("disconnect").addEventListener("click", () => chrome.runtime.sendMessage({type: "disconnect"}, () => {
  $("status").className = "warn"; $("status").textContent = "Disconnected."; $("disconnect").hidden = true;
}));
