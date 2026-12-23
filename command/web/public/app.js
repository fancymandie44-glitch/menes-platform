const appState = document.getElementById("appState");
const aiState = document.getElementById("aiState");
const agentsState = document.getElementById("agentsState");
const appFacts = document.getElementById("appFacts");
const aiFacts = document.getElementById("aiFacts");
const agentFacts = document.getElementById("agentFacts");
const healthNote = document.getElementById("healthNote");
const loginPanel = document.getElementById("loginPanel");
const resetPanel = document.getElementById("resetPanel");
const appPanel = document.getElementById("appPanel");
const forgotForm = document.getElementById("forgotForm");
const resetForm = document.getElementById("resetForm");
const forgotNote = document.getElementById("forgotNote");
const resetError = document.getElementById("resetError");
const phaseBanner = document.getElementById("phaseBanner");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const loginNote = document.getElementById("loginNote");
const totpField = document.getElementById("totpField");
const sessionBar = document.getElementById("sessionBar");
const sessionLabel = document.getElementById("sessionLabel");
const sessionFacts = document.getElementById("sessionFacts");
const jobFacts = document.getElementById("jobFacts");
const jobsNote = document.getElementById("jobsNote");
const fileFacts = document.getElementById("fileFacts");
const backupNote = document.getElementById("backupNote");
const aiNote = document.getElementById("aiNote");
const askAnswer = document.getElementById("askAnswer");
const alertFacts = document.getElementById("alertFacts");
const ledgerNote = document.getElementById("ledgerNote");
const ledgerFacts = document.getElementById("ledgerFacts");
const shopNote = document.getElementById("shopNote");
const shopFacts = document.getElementById("shopFacts");
const totpPanel = document.getElementById("totpPanel");
const totpSetupBtn = document.getElementById("totpSetupBtn");
const totpSecretNote = document.getElementById("totpSecretNote");
const totpEnableForm = document.getElementById("totpEnableForm");

let currentUser = null;
let healthTimer = null;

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

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "requête refusée");
    err.status = res.status;
    err.totpRequired = !!data.totpRequired;
    throw err;
  }
  return data;
}

function showLogin() {
  currentUser = null;
  loginPanel.hidden = false;
  resetPanel.hidden = true;
  appPanel.hidden = true;
  sessionBar.hidden = true;
  if (phaseBanner) {
    phaseBanner.textContent =
      "Mode local, sans VPS. Si le PC est éteint, COMMAND s’arrête. Connectez-vous pour ouvrir le tableau de bord.";
  }
  if (healthTimer) {
    clearInterval(healthTimer);
    healthTimer = null;
  }
}

function showApp(user) {
  const firstOpen = appPanel.hidden;
  currentUser = user;
  loginPanel.hidden = true;
  resetPanel.hidden = true;
  appPanel.hidden = false;
  sessionBar.hidden = false;
  if (phaseBanner) {
    phaseBanner.textContent =
      "Mode local, sans VPS. Si le PC est éteint, COMMAND s’arrête. Session ouverte sur cet appareil.";
  }
  sessionLabel.textContent = `${user.username} · ${user.role}`;
  totpPanel.hidden = user.role !== "owner";
  if (firstOpen) showView("center");
  if (!healthTimer) healthTimer = setInterval(loadDashboard, 15000);
}

function renderHealth(data) {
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
}

async function loadSessions() {
  const data = await api("/api/auth/sessions");
  sessionFacts.innerHTML = (data.sessions || [])
    .filter((session) => !session.revoked)
    .map((session) => {
      const label = `${session.current ? "cet appareil" : session.ip || "session"} · ${session.revoked ? "révoquée" : "active"}`;
      const action = session.revoked
        ? ""
        : ` <button type="button" data-revoke="${session.id}">Révoquer</button>`;
      return `<li><span>${label}</span><strong>${new Date(session.lastSeenAt).toLocaleString("fr-CA")}${action}</strong></li>`;
    })
    .join("");
}

async function loadJobs() {
  const data = await api("/api/jobs");
  if (jobsNote) {
    jobsNote.textContent = `${data.effects || 0} effet(s) unique(s). Une reprise ne recrée pas le même effet.`;
  }
  jobFacts.innerHTML = (data.jobs || [])
    .slice(0, 8)
    .map((job) => {
      const label = `${job.type} · ${job.status}`;
      return `<li><span>${label}</span><strong>${job.idempotency_key}</strong></li>`;
    })
    .join("");
}

function showView(name) {
  document.querySelectorAll(".view").forEach((view) => {
    view.hidden = view.getAttribute("data-view") !== name;
  });
  document.querySelectorAll("#mainNav button").forEach((button) => {
    button.classList.toggle("active", button.getAttribute("data-view") === name);
  });
}

function emptyFact(text) {
  return `<li><span>${text}</span><strong>—</strong></li>`;
}

async function loadCenter() {
  const data = await api("/api/command-center");
  const control = data.control || {};
  document.getElementById("centerNote").textContent = control.emergency_stop
    ? "Arrêt d’urgence actif. Les tâches sont suspendues."
    : "Vue centrale. Aucune donnée métier n’est inventée.";
  document.getElementById("stopNote").textContent = control.emergency_stop
    ? `Arrêt actif${control.reason ? " · " + control.reason : ""}`
    : "Suspend les tâches et bloque les nouvelles actions sensibles.";
  document.getElementById("businessLinks").innerHTML = (data.businesses || [])
    .map((biz) => `<a href="${biz.url}" target="_blank" rel="noopener">${biz.name}</a>`)
    .join("");
  document.getElementById("centerMetrics").innerHTML = [
    ["Agents", String(data.agentCount || (data.agents || []).length)],
    ["Tâches", String(data.taskCount || 0)],
    ["Unités", "02"],
  ].map(([label, value]) => `<article class="card"><p class="label">${label}</p><strong>${value}</strong></article>`).join("");
  fill(document.getElementById("centerFacts"), [
    ["Application", data.health && data.health.application ? data.health.application.status : "—"],
    ["IA", data.health && data.health.ai ? data.health.ai.status : "—"],
    ["Approbations", String(data.pendingApprovals || 0)],
    ["Agents", String((data.agents || []).length)],
  ]);
  const approvals = await api("/api/approvals");
  const pending = (approvals.approvals || []).filter((item) => item.status === "pending");
  document.getElementById("centerApprovals").innerHTML = pending.length
    ? pending.map((item) => `<li><span>${item.summary}</span><strong>${item.action_type}</strong></li>`).join("")
    : emptyFact("Aucune approbation en attente");
  document.getElementById("centerNotifications").innerHTML = (data.notifications || []).length
    ? data.notifications.map((item) => `<li><span>${item.kind}</span><strong>${item.message}</strong></li>`).join("")
    : emptyFact("Aucune notification");
}

async function loadAgentFoundation() {
  const data = await api("/api/agents");
  document.getElementById("agentRegistry").innerHTML = (data.agents || [])
    .map((agent) => `<li><span>${agent.name} · ${agent.business_context}</span><strong>${agent.status}</strong></li>`)
    .join("");
  document.getElementById("agentTasks").innerHTML = (data.tasks || []).length
    ? data.tasks.slice(0, 8).map((task) => `<li><span>${task.agent_id} · ${task.type}</span><strong>${task.status}</strong></li>`).join("")
    : emptyFact("Aucune tâche");
  const memory = await api("/api/memory?context=shared");
  document.getElementById("memoryFacts").innerHTML = (memory.memory || []).length
    ? memory.memory.map((item) => `<li><span>${item.memory_key}${item.demo ? " · DEMO" : ""}</span><strong>${item.business_context}</strong></li>`).join("")
    : emptyFact("Mémoire vide");
}

async function loadApprovals() {
  const data = await api("/api/approvals");
  document.getElementById("approvalCards").innerHTML = (data.approvals || []).map((item) => {
    const actions = item.status === "pending"
      ? `<button type="button" data-approve="${item.id}">Approuver</button> <button type="button" data-reject="${item.id}">Refuser</button>`
      : "";
    return `<article class="approval-card"><p class="label">${item.status}</p><p>${item.summary}</p><pre>${JSON.stringify(item.details, null, 2)}</pre>${actions}</article>`;
  }).join("") || `<p class="note">Aucune demande.</p>`;
}

async function loadActivity() {
  const data = await api("/api/activity");
  document.getElementById("activityFacts").innerHTML = (data.audit || []).slice(0, 10)
    .map((item) => `<li><span>${item.action}</span><strong>${item.actor || "système"} · ${item.result}</strong></li>`)
    .join("") || emptyFact("Aucune activité");
  document.getElementById("agentLogFacts").innerHTML = (data.agentActions || []).slice(0, 10)
    .map((item) => `<li><span>${item.action}</span><strong>${item.result}</strong></li>`)
    .join("") || emptyFact("Aucun journal agent");
}

async function loadRecords() {
  const data = await api("/api/agents");
  document.getElementById("recentTasks").innerHTML = (data.tasks || []).slice(0, 6).map((task) =>
    `<li><span>${task.title || task.type} · ${task.business_unit || "shared"}</span><strong>${task.status}</strong></li>`
  ).join("") || emptyFact("Aucune tâche");
}

async function loadIntelligence() {
  const data = await api("/api/workforce");
  document.getElementById("intelligenceReports").innerHTML = (data.reports || []).slice(0, 8).map((item) =>
    `<article class="approval-card"><p class="label">${item.agent_id}</p><p>${item.title}</p><p class="note">${(item.body && item.body.summary) || ""}</p></article>`
  ).join("") || `<p class="note">Aucun rapport enregistré.</p>`;
}

async function loadFinance() {
  const data = await api("/api/ledger");
  document.getElementById("financeFacts").innerHTML = (data.entries || []).slice(0, 8).map((entry) =>
    `<li><span>${entry.booked_on} · ${entry.label}</span><strong>${entry.cents} ¢</strong></li>`
  ).join("") || emptyFact("Aucune écriture COMMAND");
}

async function loadCalendar() {
  const data = await api("/api/calendar");
  document.getElementById("calendarNote").textContent = data.note;
  document.getElementById("calendarFacts").innerHTML = (data.items || []).map((item) =>
    `<li><span>${item.title}</span><strong>${item.cadence}</strong></li>`
  ).join("");
}

async function loadSettings() {
  const data = await api("/api/settings");
  fill(document.getElementById("settingsFacts"), [
    ["Compte", `${data.user.username} · ${data.user.role}`],
    ["Application", data.application && data.application.status],
    ["IA", data.ai && data.ai.status],
    ["Hôte", data.host],
    ["Secrets exposés", data.secretsExposed ? "oui" : "non"],
  ]);
}

async function loadWorkforce() {
  const data = await api("/api/workforce");
  const metrics = Object.fromEntries((data.metrics || []).map((row) => [row.agent_id, row]));
  const openTask = {};
  for (const task of data.tasks || []) {
    if (!openTask[task.agent_id] && ["queued", "running", "awaiting_approval"].includes(task.status)) {
      openTask[task.agent_id] = task;
    }
  }
  document.getElementById("workforceAgents").innerHTML = (data.agents || [])
    .filter((agent) => ["jarvis", "clothing", "jewelry", "research", "strategy"].includes(agent.id))
    .map((agent) => {
      const metric = metrics[agent.id] || { done: 0, failed: 0, open: 0 };
      const current = openTask[agent.id];
      return `<li><span>${agent.name} · ${agent.role || agent.status}<br>${agent.success_criterion || ""}</span><strong>${current ? `${current.type} · ${current.status}` : "idle"} · ${metric.done} faits</strong></li>`;
    })
    .join("");
  document.getElementById("workforceReports").innerHTML = (data.reports || []).slice(0, 6).map((item) => {
    const findings = (item.body && item.body.findings) || [];
    const lines = findings.slice(0, 4).map((finding) => `${finding.classification}: ${finding.claim}`).join("<br>");
    return `<article class="approval-card"><p class="label">${item.agent_id}</p><p>${item.title}</p><p class="note">${(item.body && item.body.summary) || ""}</p><p class="note">${lines}</p></article>`;
  }).join("") || `<p class="note">Aucun rapport.</p>`;
  const errors = (data.errors || []).map((item) => `<li><span>${item.agent_id} · ${item.type}</span><strong>${item.last_error || "erreur"}</strong></li>`);
  const approvals = (data.pendingApprovals || []).map((item) => `<li><span>${item.summary}</span><strong>${item.status}</strong></li>`);
  document.getElementById("workforceErrors").innerHTML = errors.concat(approvals).join("") || emptyFact("Aucune erreur");
}

async function loadDashboard() {
  healthNote.textContent = "Lecture du tableau de bord…";
  try {
    const data = await api("/api/dashboard");
    showApp(data.user);
    renderHealth(data.health || {});
    await loadSessions();
    await loadJobs();
    await loadFiles().catch(() => {});
    await loadAi().catch(() => {});
    await loadAlerts().catch(() => {});
    await loadLedger().catch(() => {});
    await loadShop();
    await loadCenter().catch(() => {});
    await loadAgentFoundation().catch(() => {});
    await loadApprovals().catch(() => {});
    await loadActivity().catch(() => {});
    await loadWorkforce().catch(() => {});
    await loadRecords().catch(() => {});
    await loadIntelligence().catch(() => {});
    await loadFinance().catch(() => {});
    await loadCalendar().catch(() => {});
    await loadSettings().catch(() => {});
  } catch (err) {
    if (err.status === 401) {
      showLogin();
      return;
    }
    healthNote.textContent = "Impossible de lire le tableau de bord : " + err.message;
  }
}

async function loadFiles() {
  const files = await api("/api/files");
  const backups = await api("/api/backups");
  const last = (backups.backups || [])[0];
  backupNote.textContent = last
    ? `Dernière opération : ${last.kind} · ${last.status} · ${new Date(last.created_at).toLocaleString("fr-CA")}`
    : "Aucune sauvegarde encore. Les copies restent sur ce PC.";
  fileFacts.innerHTML = (files.files || [])
    .slice(0, 8)
    .map((file) => `<li><span>${file.name}</span><strong>${file.size_bytes} o</strong></li>`)
    .join("");
}

async function loadAi() {
  const data = await api("/api/ai");
  aiNote.textContent = `${data.status} · plafond ${data.monthlyUsdCap} USD · dépensé ${data.spentUsd || 0} USD. ${data.reason || ""}`;
}

async function loadAlerts() {
  const data = await api("/api/alerts");
  alertFacts.innerHTML = (data.alerts || [])
    .slice(0, 8)
    .map((alert) => `<li><span>${alert.level}</span><strong>${alert.message}</strong></li>`)
    .join("") || `<li><span>aucune</span><strong>pas d’alerte</strong></li>`;
}

async function loadLedger() {
  const data = await api("/api/ledger");
  ledgerNote.textContent = `Total ${data.totalCents} cents. Ledger Maison Windows reste séparé.`;
  ledgerFacts.innerHTML = (data.entries || [])
    .slice(0, 8)
    .map((entry) => `<li><span>${entry.booked_on} · ${entry.label}</span><strong>${entry.cents}</strong></li>`)
    .join("");
}

async function loadShop() {
  try {
    const data = await api("/api/shop");
    shopNote.textContent = `${data.productCount} produit(s) lus. ${data.note}`;
    shopFacts.innerHTML = (data.products || [])
      .map((product) => `<li><span>${product.name}</span><strong>${product.price}</strong></li>`)
      .join("");
  } catch (err) {
    shopNote.textContent = "Boutique injoignable. COMMAND reste en ligne.";
    shopFacts.innerHTML = "";
  }
}

document.getElementById("fileForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const content = String(form.get("content") || "");
  try {
    await api("/api/files", {
      method: "POST",
      body: JSON.stringify({ name: form.get("name"), contentBase64: btoa(unescape(encodeURIComponent(content))) }),
    });
    event.target.reset();
    await loadFiles();
  } catch (err) {
    backupNote.textContent = err.message;
  }
});

document.getElementById("backupBtn").addEventListener("click", async () => {
  backupNote.textContent = "Sauvegarde en cours…";
  try {
    await api("/api/backups", { method: "POST", body: "{}" });
    await loadFiles();
  } catch (err) {
    backupNote.textContent = err.message;
  }
});

document.getElementById("drillBtn").addEventListener("click", async () => {
  backupNote.textContent = "Test de restauration en cours…";
  try {
    const result = await api("/api/backups/restore-drill", { method: "POST", body: "{}" });
    await loadFiles();
    backupNote.textContent = `Restauration réussie en ${result.elapsedMs} ms.`;
  } catch (err) {
    backupNote.textContent = err.message;
  }
});

document.getElementById("askForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const data = await api("/api/jarvis/ask", {
      method: "POST",
      body: JSON.stringify({ prompt: form.get("prompt") }),
    });
    askAnswer.hidden = false;
    askAnswer.textContent = data.answer;
  } catch (err) {
    askAnswer.hidden = false;
    askAnswer.textContent = err.message;
  }
  await loadAi();
  await loadAlerts();
});

document.getElementById("ledgerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    await api("/api/ledger/entries", {
      method: "POST",
      body: JSON.stringify({
        bookedOn: form.get("bookedOn"),
        label: form.get("label"),
        cents: Number(form.get("cents")),
        accountId: "cash",
      }),
    });
    event.target.reset();
    await loadLedger();
  } catch (err) {
    ledgerNote.textContent = err.message;
  }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  if (loginNote) loginNote.hidden = true;
  const form = new FormData(loginForm);
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: form.get("username"),
        password: form.get("password"),
        totp: form.get("totp"),
      }),
    });
    loginForm.password.value = "";
    showApp(data.user);
    await loadDashboard();
  } catch (err) {
    if (err.totpRequired) totpField.hidden = false;
    loginError.hidden = false;
    loginError.textContent = err.message;
  }
});

document.getElementById("forgotToggle").addEventListener("click", () => {
  loginPanel.hidden = true;
  resetPanel.hidden = false;
  forgotNote.hidden = true;
  resetError.hidden = true;
});

document.getElementById("backToLogin").addEventListener("click", showLogin);

forgotForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  resetError.hidden = true;
  const form = new FormData(forgotForm);
  try {
    const data = await api("/api/auth/forgot", {
      method: "POST",
      body: JSON.stringify({ username: form.get("username") }),
    });
    forgotNote.hidden = false;
    forgotNote.textContent = data.message;
    resetForm.username.value = form.get("username");
  } catch (err) {
    resetError.hidden = false;
    resetError.textContent = err.message;
  }
});

resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  resetError.hidden = true;
  const form = new FormData(resetForm);
  try {
    await api("/api/auth/reset", {
      method: "POST",
      body: JSON.stringify({
        username: form.get("username"),
        code: form.get("code"),
        password: form.get("password"),
      }),
    });
    resetForm.password.value = "";
    resetForm.code.value = "";
    showLogin();
    loginNote.hidden = false;
    loginNote.textContent = "Mot de passe mis à jour. Connectez-vous.";
  } catch (err) {
    resetError.hidden = false;
    resetError.textContent = err.message;
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {});
  showLogin();
});

document.getElementById("refreshBtn").addEventListener("click", loadDashboard);

document.getElementById("mainNav").addEventListener("click", (event) => {
  const view = event.target && event.target.getAttribute("data-view");
  if (view) showView(view);
});

document.getElementById("briefForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/agent-tasks", {
    method: "POST",
    body: JSON.stringify({
      agentId: form.get("agentId"),
      title: form.get("title"),
      description: form.get("description"),
      businessUnit: form.get("businessUnit"),
      idempotencyKey: `ui-brief-${Date.now()}`,
    }),
  });
  event.target.reset();
  await loadRecords();
});

document.getElementById("agentForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/agents", {
    method: "POST",
    body: JSON.stringify({
      slug: form.get("slug"),
      name: form.get("name"),
      businessUnit: form.get("businessUnit"),
      description: form.get("description"),
    }),
  });
  event.target.reset();
  await loadAgentFoundation();
});

document.getElementById("approvalForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/approvals", {
    method: "POST",
    body: JSON.stringify({
      actionType: form.get("actionType"),
      businessUnit: form.get("businessUnit"),
      summary: form.get("summary"),
      payload: { source: "dashboard" },
    }),
  });
  event.target.reset();
  await loadApprovals();
});

document.getElementById("workforceView").addEventListener("click", async (event) => {
  const spec = event.target && event.target.getAttribute("data-workforce");
  if (!spec) return;
  const [agentId, type] = spec.split(":");
  await api("/api/agent-tasks", {
    method: "POST",
    body: JSON.stringify({
      agentId,
      type,
      idempotencyKey: `ui-${agentId}-${type}-${Date.now()}`,
      payload: { source: "dashboard" },
    }),
  });
  document.getElementById("workforceNote").textContent = `Tâche ${type} assignée à ${agentId}.`;
  setTimeout(() => loadWorkforce().catch(() => {}), 1500);
});

document.getElementById("stopBtn").addEventListener("click", async () => {
  await api("/api/control/emergency-stop", { method: "POST", body: JSON.stringify({ reason: "Arrêt demandé depuis le Command Center" }) });
  await loadDashboard();
});

document.getElementById("resumeBtn").addEventListener("click", async () => {
  await api("/api/control/resume", { method: "POST", body: "{}" });
  await loadDashboard();
});

document.getElementById("taskForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/agent-tasks", {
    method: "POST",
    body: JSON.stringify({
      agentId: form.get("agentId"),
      type: form.get("type"),
      idempotencyKey: `ui-task-${Date.now()}`,
      payload: { note: form.get("note") },
    }),
  });
  await loadAgentFoundation();
});

document.getElementById("memoryForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/memory", {
    method: "POST",
    body: JSON.stringify({
      businessContext: form.get("businessContext"),
      key: form.get("key"),
      content: form.get("content"),
      demo: false,
    }),
  });
  const memory = await api(`/api/memory?context=${encodeURIComponent(form.get("businessContext"))}`);
  document.getElementById("memoryFacts").innerHTML = (memory.memory || [])
    .map((item) => `<li><span>${item.memory_key}${item.demo ? " · DEMO" : ""}</span><strong>${item.business_context}</strong></li>`)
    .join("");
});

document.getElementById("sensitiveForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/agent-tasks", {
    method: "POST",
    body: JSON.stringify({
      agentId: "jarvis",
      type: form.get("type"),
      summary: String(form.get("detail") || ""),
      idempotencyKey: `ui-sensitive-${Date.now()}`,
      payload: { detail: form.get("detail") },
    }),
  });
  event.target.reset();
  await loadApprovals();
  await loadCenter();
});

document.getElementById("approvalCards").addEventListener("click", async (event) => {
  const approve = event.target && event.target.getAttribute("data-approve");
  const reject = event.target && event.target.getAttribute("data-reject");
  if (!approve && !reject) return;
  const id = approve || reject;
  await api(`/api/approvals/${id}/${approve ? "approve" : "reject"}`, { method: "POST", body: "{}" });
  await loadApprovals();
  await loadAgentFoundation();
  await loadCenter();
});

sessionFacts.addEventListener("click", async (event) => {
  const id = event.target && event.target.getAttribute("data-revoke");
  if (!id) return;
  await api(`/api/auth/sessions/${id}/revoke`, { method: "POST", body: "{}" });
  if (currentUser && currentUser.sessionId === id) {
    showLogin();
    return;
  }
  await loadSessions();
});

totpSetupBtn.addEventListener("click", async () => {
  const data = await api("/api/auth/totp/setup", { method: "POST", body: "{}" });
  totpSecretNote.hidden = false;
  totpSecretNote.textContent = `Secret : ${data.secret} · ${data.otpauth}`;
  totpEnableForm.hidden = false;
});

totpEnableForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(totpEnableForm);
  await api("/api/auth/totp/enable", {
    method: "POST",
    body: JSON.stringify({ code: form.get("code") }),
  });
  totpSecretNote.textContent = "Double authentification activée.";
  totpEnableForm.hidden = true;
});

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

api("/api/auth/session")
  .then((data) => {
    showApp(data.user);
    return loadDashboard();
  })
  .catch(() => showLogin());
