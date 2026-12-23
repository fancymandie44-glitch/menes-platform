const appState = document.getElementById("appState");
const aiState = document.getElementById("aiState");
const agentsState = document.getElementById("agentsState");
const appFacts = document.getElementById("appFacts");
const aiFacts = document.getElementById("aiFacts");
const agentFacts = document.getElementById("agentFacts");
const healthNote = document.getElementById("healthNote");

function setState(el, value) {
  el.textContent = value || "inconnu";
  el.className = "state " + String(value || "").toLowerCase();
}

function fill(list, rows) {
  list.innerHTML = rows
    .map(([k, v]) => `<li><span>${k}</span><strong>${v}</strong></li>`)
    .join("");
}

function agentsSummary(agents) {
  const values = Object.values(agents || {});
  if (!values.length) return "unavailable";
  if (values.every((v) => v === "unavailable")) return "unavailable";
  if (values.some((v) => v === "down")) return "down";
  return "standby";
}

async function loadHealth() {
  healthNote.textContent = "Lecture de /health…";
  try {
    const res = await fetch("/health", { cache: "no-store" });
    const data = await res.json();
    const app = data.application || {};
    setState(appState, app.status);
    fill(appFacts, [
      ["API", app.api || "—"],
      ["PostgreSQL", app.postgres || "—"],
      ["Redis", app.redis || "—"],
      ["Disque", app.disk || "—"],
      ["Boots", app.runtime ? String(app.runtime.boot_count) : "—"],
    ]);

    const ai = data.ai || {};
    setState(aiState, ai.status);
    fill(aiFacts, [
      ["Fournisseur", ai.provider || "aucun"],
      ["Plafond mensuel", ai.monthlyUsdCap != null ? `${ai.monthlyUsdCap} USD` : "—"],
      ["Détail", ai.reason || "disponible"],
    ]);

    const agents = data.agents || {};
    setState(agentsState, agentsSummary(agents));
    fill(
      agentFacts,
      Object.entries(agents).map(([name, status]) => [name, status])
    );

    healthNote.textContent =
      (data.note || "") +
      (data.checkedAt ? ` · ${new Date(data.checkedAt).toLocaleString("fr-CA")}` : "");
  } catch (err) {
    setState(appState, "down");
    setState(aiState, "unavailable");
    setState(agentsState, "unavailable");
    healthNote.textContent = "Impossible de joindre /health : " + err.message;
  }
}

document.getElementById("refreshBtn").addEventListener("click", loadHealth);
loadHealth();
setInterval(loadHealth, 15000);

const standalone =
  window.navigator.standalone === true ||
  window.matchMedia("(display-mode: standalone)").matches;
const isiOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installBanner = document.getElementById("installBanner");
if (installBanner && isiOS && !standalone) {
  installBanner.hidden = false;
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
