// Extension background: delivers listings from the popup to the web app tab.
// If the web app isn't open, it opens it in a background tab.

importScripts("config.js");

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise(function (_, reject) { setTimeout(function () { reject(new Error(message)); }, ms); }),
  ]);
}

async function findAppTab() {
  var tabs = await chrome.tabs.query({ url: EXT_CONFIG.appTabPatterns });
  return tabs[0] || null;
}

// Wait until the bridge (bridge.js) is running in the web app tab.
async function waitForBridge(tabId) {
  for (var i = 0; i < 40; i++) {
    try {
      var r = await chrome.tabs.sendMessage(tabId, { mt: "request", kind: "ping" });
      if (r && r.bridge) return;
    } catch (e) { /* tab still loading */ }
    // A tab opened before the extension was installed has no bridge yet: add it.
    if (i === 6) {
      try { await chrome.scripting.executeScript({ target: { tabId: tabId }, files: ["bridge.js"] }); } catch (e) { /* ignore */ }
    }
    await sleep(500);
  }
  throw new Error("Couldn't reach the Marketplace Tracker tab. Try reloading that tab, then save again.");
}

async function sendToApp(kind, payload) {
  var tab = await findAppTab();
  if (!tab) tab = await chrome.tabs.create({ url: EXT_CONFIG.appUrl, active: false });
  await waitForBridge(tab.id);
  var result = await withTimeout(
    chrome.tabs.sendMessage(tab.id, { mt: "request", kind: kind, payload: payload }),
    EXT_CONFIG.timeoutSeconds * 1000,
    "Marketplace Tracker didn't answer. Check its tab, then try again."
  );
  if (result && result.needSignIn) {
    // Bring the web app forward so the person can tap "Sign in".
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
  return result || { ok: false, error: "No answer from Marketplace Tracker." };
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || ["save", "update", "sync"].indexOf(msg.mt) === -1) return;
  sendToApp(msg.mt, msg.payload).then(sendResponse, function (err) {
    sendResponse({ ok: false, error: err.message || String(err) });
  });
  return true; // reply comes later
});
