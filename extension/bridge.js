// Runs inside the Marketplace Tracker web app tab (only there, see manifest.json).
// Passes messages between the extension and the web app page:
//   extension  --chrome message-->  bridge  --window message-->  web app
//   extension  <--reply-----------  bridge  <--window message--  web app
// The web app answers "app-hello" once it's ready to take messages.

(function () {
  if (window.__mtBridge) return; // already running in this tab
  window.__mtBridge = true;

  var appReady = false;
  var waiting = []; // messages held until the web app says hello
  var pending = {}; // reqId -> function to send the reply back to the extension

  function post(msg) { window.postMessage(msg, location.origin); }

  window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data) return;
    if (e.data.mt === "app-hello") {
      appReady = true;
      waiting.splice(0).forEach(post);
    } else if (e.data.mt === "from-app" && pending[e.data.reqId]) {
      pending[e.data.reqId](e.data.result);
      delete pending[e.data.reqId];
    }
  });

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.mt !== "request") return;
    if (msg.kind === "ping") { sendResponse({ bridge: true }); return; }
    var reqId = Date.now().toString(36) + Math.random().toString(36).slice(2);
    pending[reqId] = sendResponse;
    var m = { mt: "to-app", reqId: reqId, kind: msg.kind, payload: msg.payload };
    if (appReady) post(m); else waiting.push(m);
    return true; // the reply comes later
  });

  post({ mt: "bridge-hello" });
})();
