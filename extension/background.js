// One Platform Copilot: keeps the connection (site, key, answers) and talks to the One Platform server, so content
// scripts on employer pages never handle the key themselves.
const get = keys => chrome.storage.local.get(keys);
let profileCache = null;

async function call(path, options = {}) {
  const {origin, token} = await get(["origin", "token"]);
  if (!origin || !token) throw new Error("Copilot is not connected. Open One Platform → Auto-apply → Connect Copilot.");
  const response = await fetch(origin + path, {...options, headers: {...(options.headers || {}), Authorization: "Bearer " + token}});
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { await chrome.storage.local.remove(["token"]); profileCache = null; }
  if (!response.ok) throw new Error(data.error || "One Platform did not answer (" + response.status + ").");
  return data;
}

async function handle(message) {
  switch (message.type) {
    case "connect": {
      // Only from the bridge on a One Platform page: the site address and a fresh key.
      if (!/^https?:\/\/[^/]+$/.test(message.origin || "") || !/^opc_[0-9a-f]{48}$/.test(message.token || "")) throw new Error("Invalid connection.");
      await chrome.storage.local.set({origin: message.origin, token: message.token, answers: message.answers || {}, connectedAt: Date.now()});
      profileCache = null;
      return {connected: true};
    }
    case "answers": await chrome.storage.local.set({answers: message.answers || {}}); return {saved: true};
    case "disconnect": await chrome.storage.local.remove(["token", "answers"]); profileCache = null; return {disconnected: true};
    case "status": { const {origin, token, connectedAt} = await get(["origin", "token", "connectedAt"]); return {connected: Boolean(origin && token), origin, connectedAt}; }
    case "fill-data": {
      // Everything the form filler needs for this page: profile, answers, and the prepared application if there is one.
      if (!profileCache || Date.now() - profileCache.at > 5 * 60000) profileCache = {at: Date.now(), data: await call("/api/copilot/profile")};
      const {answers = {}} = await get(["answers"]);
      let application = null;
      try { application = (await call("/api/copilot/application?" + new URLSearchParams({url: message.url}))).application; } catch { /* filled from the profile alone */ }
      // Answers typed on the auto-apply page win over the ones from the profile page.
      return {...profileCache.data, answers: {...(profileCache.data.answers || {}), ...answers}, application};
    }
    case "applied": return call("/api/copilot/applied", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({name: message.name})});
    default: throw new Error("Unknown request.");
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Connecting is accepted only from the bridge script, which runs on One Platform pages.
  if (message.type === "connect" && !/^http:\/\/127\.0\.0\.1:8766\//.test(sender.url || "") && !sender.url?.startsWith((message.origin || "?") + "/auto-apply")) {
    reply({error: "Connections are only accepted from One Platform."});
    return false;
  }
  handle(message).then(reply, error => reply({error: error.message}));
  return true;
});

// Right after installing, open One Platform's Auto-apply page, which asks the user to confirm connecting Copilot.
// The site is the first One Platform address the bridge runs on (the live site when the extension was built for it).
chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason !== "install") return;
  const bridge = chrome.runtime.getManifest().content_scripts.find(script => script.js.includes("bridge.js"));
  const sites = (bridge?.matches || []).map(pattern => pattern.replace(/\/\*$/, ""));
  const site = sites.find(origin => origin.startsWith("https://")) || sites[0];
  if (site) chrome.tabs.create({url: site + "/auto-apply?copilot=installed"});
});
