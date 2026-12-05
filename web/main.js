// Starts the app. Loaded last, after all the other scripts.
start().catch((e) => {
  console.error(e);
  showToast(e.message || String(e), true);
  if (state.store && state.store.mode === "google") showSignIn();
});

// Make the app installable (phone home screen + Share menu).
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker not registered", e));
}

// Chrome offers an install prompt; keep it for the "Install" button in Settings.
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  $("installRow").classList.remove("hidden");
});
$("installBtn").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const choice = await installPrompt.userChoice;
  installPrompt = null;
  $("installRow").classList.add("hidden");
  if (choice.outcome === "accepted") showToast("Installed. Look for Tracker on your home screen.");
});
window.addEventListener("appinstalled", () => $("installRow").classList.add("hidden"));
