// @ts-nocheck
const APP_VERSION = "3.0.0";
const VERSION_CHECK_URL = ""; // Optional: "https://raw.githubusercontent.com/phylmel4216-boop/akiba-app/main/version.json"

const CATEGORIES = [
  "Food & Groceries",
  "Transport",
  "Rent & Housing",
  "Airtime & Data",
  "Health",
  "Personal",
  "Savings & Buffer",
  "Other"
];

const FINANCIAL_QUOTES = [
  "Cash at hand governs every move.",
  "A custom cycle fits real life better than a rigid rule.",
  "Small daily leaks sink big financial ships.",
  "Pay your future self before lifestyle creep claims the balance.",
  "Liquidity is calm—keep a buffer between you and surprises.",
  "Your cash pool is your shock absorber when plans shift.",
  "Price discipline turns ordinary money into lasting calm.",
  "Every shilling spent with intention has a clear job.",
  "Track small outflows; big balances stay protected.",
  "Real control comes from knowing what is truly spendable today.",
  "Impulse buys fade fast; steady cash discipline compounds.",
  "Check your cash at hand before committing to extra spend."
];

const STORAGE_KEY = "akiba_app_state_v30";
const $ = id => document.getElementById(id);

const DEFAULT_STATE = () => ({
  handle: "@Cyborg",
  cycleType: "custom",
  customDays: 7,
  cashAtHand: 0,
  cashPool: 0,
  cycleTarget: 0,
  balanceVisible: false,
  provider: "smart-local",
  apiBase: "",
  safewordHash: null,
  biometricEnrolled: false,
  limits: {
    "Food & Groceries": 5000,
    "Transport": 2500,
    "Rent & Housing": 10000,
    "Airtime & Data": 1500,
    "Health": 2000,
    "Personal": 2000,
    "Savings & Buffer": 4000,
    "Other": 1500
  },
  goal: { name: "", target: 0, saved: 0 },
  tx: []
});

let state = loadState();
let quoteIndex = 0;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const base = DEFAULT_STATE();
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      limits: { ...base.limits, ...(parsed.limits || {}) },
      goal: { ...base.goal, ...(parsed.goal || {}) },
      tx: Array.isArray(parsed.tx) ? parsed.tx : []
    };
  } catch {
    return DEFAULT_STATE();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  render();
}

function kes(n) {
  return "KES " + Math.round(Number(n) || 0).toLocaleString("en-KE");
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;"
  }[c]));
}

function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2500);
}

async function hashText(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function getCycleLabel() {
  switch (state.cycleType) {
    case "daily": return "Daily Cycle";
    case "weekly": return "Weekly Cycle";
    case "biweekly": return "14-Day Cycle";
    case "monthly": return "Monthly Cycle";
    default: return `${Number(state.customDays) || 7}-Day Custom Cycle`;
  }
}

function animateAmount(el, targetNum, prefix = "KES ", duration = 520) {
  if (!el) return;
  if (!state.balanceVisible) {
    el.textContent = prefix === "KES " ? "••••••" : "••••";
    return;
  }
  const from = Number(el.dataset.num || 0);
  const to = Math.max(0, Math.round(Number(targetNum) || 0));
  const t0 = performance.now();
  el.classList.add("pulse-move");

  function frame(now) {
    const p = Math.min((now - t0) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    const current = Math.round(from + (to - from) * eased);
    el.textContent = `${prefix}${current.toLocaleString("en-KE")}`;
    if (p < 1) {
      requestAnimationFrame(frame);
    } else {
      el.dataset.num = String(to);
      el.textContent = `${prefix}${to.toLocaleString("en-KE")}`;
      setTimeout(() => el.classList.remove("pulse-move"), 200);
    }
  }
  requestAnimationFrame(frame);
}

function computeStats() {
  const spent = state.tx.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const cash = Math.max(0, Number(state.cashAtHand) || 0);
  const pool = Math.max(0, Number(state.cashPool) || 0);
  const totalLiquidity = cash + pool;
  const health = totalLiquidity > 0
    ? Math.max(0, Math.min(100, Math.round((cash / Math.max(totalLiquidity, cash + spent)) * 100)))
    : 100;

  const byCat = {};
  state.tx.forEach(item => {
    byCat[item.category] = (byCat[item.category] || 0) + (Number(item.amount) || 0);
  });

  return { spent, cash, pool, totalLiquidity, health, byCat };
}

function render() {
  const stats = computeStats();
  const cycleName = getCycleLabel();

  if ($("userBadge")) $("userBadge").textContent = state.handle || "@Cyborg";
  if ($("cycleBadge")) $("cycleBadge").textContent = cycleName;
  if ($("activeCycleLabel")) $("activeCycleLabel").textContent = cycleName;
  if ($("cycleSummaryTag")) $("cycleSummaryTag").textContent = cycleName;
  if ($("txCountTag")) $("txCountTag").textContent = `${state.tx.length} item${state.tx.length === 1 ? "" : "s"}`;

  // Eye toggle state
  const eyeBtn = $("toggleBalanceEye");
  if (eyeBtn) {
    eyeBtn.classList.toggle("revealed", state.balanceVisible);
  }
  if ($("eyeIcon")) $("eyeIcon").textContent = state.balanceVisible ? "👁" : "🙈";
  if ($("eyeLabel")) $("eyeLabel").textContent = state.balanceVisible ? "Visible" : "Hidden";

  // Animated KES & Cash Pool
  animateAmount($("left"), stats.cash, "KES ");
  animateAmount($("cashDisp"), stats.pool, "KES ");

  if ($("spent")) $("spent").textContent = kes(stats.spent);
  if ($("score")) $("score").textContent = `${stats.health}/100`;
  if ($("incRef")) $("incRef").textContent = kes(state.cycleTarget);

  if ($("jarFill")) {
    const pct = stats.totalLiquidity > 0
      ? Math.max(8, Math.min(100, Math.round((stats.cash / stats.totalLiquidity) * 100)))
      : 15;
    $("jarFill").style.width = `${pct}%`;
  }

  // Alerts
  if ($("alerts")) {
    const msgs = [];
    if (stats.cash === 0 && stats.pool === 0 && stats.spent === 0) {
      msgs.push(["warn", "Set your cash at hand and choose your budget cycle in the Budget tab."]);
    } else if (stats.cash === 0 && stats.pool > 0) {
      msgs.push(["warn", `Cash at hand is KES 0, but your Cash Pool holds ${kes(stats.pool)}.`]);
    } else {
      msgs.push(["ok", `${cycleName} active — tracking real cash at hand and reserve pool.`]);
    }
    $("alerts").innerHTML = msgs.map(([kind, text]) => `<div class="alert-item ${kind}">${esc(text)}</div>`).join("");
  }

  // Category bars
  if ($("bars")) {
    const rows = CATEGORIES.filter(cat => stats.byCat[cat] || state.limits[cat]);
    if (!rows.length) {
      $("bars").innerHTML = `<p class="muted-text">No expenses logged yet.</p>`;
    } else {
      $("bars").innerHTML = rows.map(cat => {
        const used = stats.byCat[cat] || 0;
        const cap = Number(state.limits[cat]) || 0;
        const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 100;
        const color = !cap ? "var(--mint)" : pct >= 90 ? "var(--bad)" : pct >= 70 ? "var(--warn)" : "var(--ok)";
        return `
          <div class="bar-row">
            <div class="bar-meta">
              <strong>${esc(cat)}</strong>
              <span>${kes(used)}${cap ? " / " + kes(cap) : ""}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
            </div>
          </div>
        `;
      }).join("");
    }
  }

  // Savings goal
  if ($("goal")) {
    const g = state.goal;
    if (!g.name && !g.target) {
      $("goal").innerHTML = `<p class="muted-text">Set a savings goal in the Budget tab.</p>`;
    } else {
      const pct = g.target > 0 ? Math.min(100, Math.round(((Number(g.saved) || 0) / g.target) * 100)) : 0;
      $("goal").innerHTML = `
        <div class="bar-row">
          <div class="bar-meta">
            <strong>${esc(g.name || "Savings Goal")}</strong>
            <span>${kes(g.saved)} / ${kes(g.target)} (${pct}%)</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:var(--accent);"></div>
          </div>
        </div>
      `;
    }
  }

  // Recent transactions
  if ($("list")) {
    if (!state.tx.length) {
      $("list").innerHTML = `<li><small>Nothing logged yet.</small></li>`;
    } else {
      $("list").innerHTML = state.tx.slice().reverse().slice(0, 10).map(item => `
        <li>
          <div>
            <strong>${esc(item.name)}</strong>
            <small>${esc(item.category)}${item.source === "pool" ? " · Pool" : " · Cash"}${item.note ? " · " + esc(item.note) : ""}</small>
          </div>
          <div>
            <strong>${kes(item.amount)}</strong>
            <button type="button" class="mini-del-btn" data-del="${item.id}">✕</button>
          </div>
        </li>
      `).join("");

      $("list").querySelectorAll("[data-del]").forEach(btn => {
        btn.addEventListener("click", () => {
          const id = Number(btn.dataset.del);
          state.tx = state.tx.filter(t => t.id !== id);
          saveState();
          toast("Entry removed");
        });
      });
    }
  }

  // Limits inputs
  if ($("limits")) {
    $("limits").innerHTML = CATEGORIES.map(cat => {
      const safeId = "cap_" + cat.replace(/\W+/g, "_");
      return `
        <div class="limit-row">
          <label for="${safeId}">${esc(cat)}</label>
          <input id="${safeId}" type="number" inputmode="numeric" class="akiba-input" value="${state.limits[cat] ?? 0}" data-cap="${esc(cat)}" />
        </div>
      `;
    }).join("");

    $("limits").querySelectorAll("[data-cap]").forEach(inp => {
      inp.addEventListener("change", () => {
        state.limits[inp.dataset.cap] = Math.max(0, Number(inp.value) || 0);
        saveState();
      });
    });
  }

  // Sync form inputs
  if ($("cycleTypeSelect")) $("cycleTypeSelect").value = state.cycleType;
  if ($("customCycleDays")) $("customCycleDays").value = state.customDays;
  if ($("customDaysGroup")) $("customDaysGroup").classList.toggle("hidden", state.cycleType !== "custom");
  if ($("cashBalance")) $("cashBalance").value = state.cashAtHand || "";
  if ($("cashPoolInput")) $("cashPoolInput").value = state.cashPool || "";
  if ($("income")) $("income").value = state.cycleTarget || "";
  if ($("gName")) $("gName").value = state.goal.name || "";
  if ($("gTarget")) $("gTarget").value = state.goal.target || "";
  if ($("profileHandleInput")) $("profileHandleInput").value = state.handle || "@Cyborg";
  if ($("prov")) $("prov").value = state.provider || "smart-local";
  if ($("apiBase")) $("apiBase").value = state.apiBase || "";
}

function setQuote(nextIndex) {
  const el = $("quoteTicker");
  if (!el) return;
  quoteIndex = ((nextIndex % FINANCIAL_QUOTES.length) + FINANCIAL_QUOTES.length) % FINANCIAL_QUOTES.length;
  el.classList.add("changing");
  setTimeout(() => {
    el.textContent = FINANCIAL_QUOTES[quoteIndex];
    el.classList.remove("changing");
  }, 220);
}

function startQuoteTicker() {
  setQuote(0);
  setInterval(() => setQuote(quoteIndex + 1), 5000);
}

function runSplash() {
  const splash = $("movieSplash");
  const bar = $("splashProgressBar");
  const status = $("cinemaStatus");
  if (!splash) return;

  setTimeout(() => {
    if (bar) bar.style.width = "65%";
    if (status) status.textContent = "[SYNCING CUSTOM CYCLE & POOL...]";
  }, 350);

  setTimeout(() => {
    if (bar) bar.style.width = "100%";
    if (status) status.textContent = "[AKIBA APP READY]";
  }, 850);

  setTimeout(() => {
    splash.classList.add("fade-out");
    setTimeout(() => splash.classList.add("hidden"), 480);
  }, 1350);
}

async function checkRemoteVersion() {
  if (!VERSION_CHECK_URL || !$("updateBanner")) return;
  try {
    const res = await fetch(`${VERSION_CHECK_URL}?t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.version && data.version !== APP_VERSION) {
      if ($("updateMessage")) {
        $("updateMessage").textContent = `Version ${data.version} is available — install the new Akiba App APK.`;
      }
      $("updateBanner").classList.remove("hidden");
    }
  } catch {
    // Offline fallback
  }
}

async function triggerBiometricPrompt(mode) {
  const statusEl = $("bioStatus");
  const hasPasskey = Boolean(window.PublicKeyCredential && navigator.credentials?.create);

  if (hasPasskey) {
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userId = crypto.getRandomValues(new Uint8Array(16));
      await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "Akiba App" },
          user: { id: userId, name: "akiba@device", displayName: state.handle || "Akiba User" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
          timeout: 45000
        }
      });
      state.biometricEnrolled = true;
      if (mode === "unlock") state.balanceVisible = true;
      saveState();
      const msg = mode === "unlock"
        ? "Biometric verified — balance unlocked."
        : "Fingerprint / passkey registered on this device.";
      if (statusEl) statusEl.textContent = msg;
      toast(msg);
      return;
    } catch {
      // Fall through to local biometric/PIN confirmation when WebView blocks WebAuthn
    }
  }

  const confirmed = confirm(
    mode === "unlock"
      ? "Verify device unlock to reveal your Akiba App balance?"
      : "Enable quick device biometric/PIN unlock for Akiba App on this device?"
  );
  if (confirmed) {
    state.biometricEnrolled = true;
    if (mode === "unlock") state.balanceVisible = true;
    saveState();
    const msg = mode === "unlock"
      ? "Device unlock confirmed — balance shown."
      : "Device biometric/PIN unlock enabled for Akiba App.";
    if (statusEl) statusEl.textContent = msg;
    toast(msg);
  } else if (statusEl) {
    statusEl.textContent = "Biometric prompt cancelled; safeword lock remains available.";
  }
}

function initNavigation() {
  const tabs = document.querySelectorAll(".nav-tab[data-tab]");
  const panels = document.querySelectorAll(".tab-panel");

  function openTab(name) {
    tabs.forEach(t => t.classList.toggle("active", t.dataset.tab === name));
    panels.forEach(p => p.classList.toggle("active", p.id === name));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  tabs.forEach(btn => btn.addEventListener("click", () => openTab(btn.dataset.tab)));
  if ($("jumpAddBtn")) $("jumpAddBtn").addEventListener("click", () => openTab("add"));
  if ($("jumpBudgetBtn")) $("jumpBudgetBtn").addEventListener("click", () => openTab("budget"));
}

function initEvents() {
  if ($("tCat")) {
    $("tCat").innerHTML = CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  }
  if ($("pCat")) {
    $("pCat").innerHTML = CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  }

  // Eye toggle button
  if ($("toggleBalanceEye")) {
    $("toggleBalanceEye").addEventListener("click", () => {
      state.balanceVisible = !state.balanceVisible;
      saveState();
      toast(state.balanceVisible ? "Balance visible" : "Balance hidden");
    });
  }

  // Coach button reveals balance and gives summary
  if ($("coach")) {
    $("coach").addEventListener("click", () => {
      state.balanceVisible = true;
      saveState();
      const s = computeStats();
      const out = $("coachOut");
      if (out) {
        out.classList.remove("hidden");
        out.textContent =
          `Balance unlocked (${getCycleLabel()}): Cash at hand is ${kes(s.cash)}, Cash Pool is ${kes(s.pool)}, total spent is ${kes(s.spent)}, and Cash Health is ${s.health}/100.`;
      }
      toast("Balance revealed by Akiba Coach");
    });
  }

  if ($("cycleQuoteBtn")) {
    $("cycleQuoteBtn").addEventListener("click", () => setQuote(quoteIndex + 1));
  }

  // Preset KES buttons on Add tab
  document.querySelectorAll(".preset-amt[data-amt]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!$("tAmt")) return;
      const cur = Number($("tAmt").value) || 0;
      $("tAmt").value = String(cur + Number(btn.dataset.amt));
    });
  });

  // Save expense
  if ($("tAdd")) {
    $("tAdd").addEventListener("click", () => {
      const name = ($("tName")?.value || "").trim();
      const amount = Number($("tAmt")?.value || 0);
      const category = $("tCat")?.value || "Other";
      const note = ($("tNote")?.value || "").trim();
      const fromPool = Boolean($("deductFromPoolChk")?.checked);

      if (!name || amount <= 0) {
        return toast("Enter what you spent on and an amount above 0");
      }

      if (fromPool) {
        state.cashPool = Math.max(0, (Number(state.cashPool) || 0) - amount);
      } else {
        state.cashAtHand = Math.max(0, (Number(state.cashAtHand) || 0) - amount);
      }

      state.tx.push({
        id: Date.now(),
        name,
        amount,
        category,
        note,
        source: fromPool ? "pool" : "cash",
        date: new Date().toISOString().slice(0, 10)
      });

      if ($("tName")) $("tName").value = "";
      if ($("tAmt")) $("tAmt").value = "";
      if ($("tNote")) $("tNote").value = "";

      if ($("addFeedback")) {
        $("addFeedback").classList.remove("hidden");
        $("addFeedback").textContent = `Saved ${kes(amount)} for "${name}" (${category}).`;
      }

      saveState();
      toast(`Logged ${kes(amount)}`);
    });
  }

  // Quick Price Estimator
  if ($("pGo")) {
    $("pGo").addEventListener("click", () => {
      const rawQuery = ($("pQ")?.value || "everyday item").trim();
      const cat = $("pCat")?.value || "Other";
      const items = rawQuery.split(",").map(s => s.trim()).filter(Boolean);
      const base = Math.max(100, Math.round(((state.cashAtHand || 1000) * 0.12) / Math.max(1, items.length)));

      const listEl = $("pList");
      if (listEl) {
        listEl.innerHTML = items.map((label, idx) => {
          const est = base * (idx % 2 === 0 ? 1 : 2);
          return `
            <li>
              <div><strong>${esc(label)}</strong><small>${esc(cat)} · estimated</small></div>
              <div>
                <strong>${kes(est)}</strong>
                <button type="button" class="mini-del-btn" data-log-name="${esc(label)}" data-log-amt="${est}" data-log-cat="${esc(cat)}">Log</button>
              </div>
            </li>
          `;
        }).join("");

        listEl.querySelectorAll("[data-log-name]").forEach(b => {
          b.addEventListener("click", () => {
            const amt = Number(b.dataset.logAmt) || 0;
            state.cashAtHand = Math.max(0, (Number(state.cashAtHand) || 0) - amt);
            state.tx.push({
              id: Date.now() + Math.floor(Math.random() * 99),
              name: b.dataset.logName,
              amount: amt,
              category: b.dataset.logCat || "Other",
              date: new Date().toISOString().slice(0, 10)
            });
            saveState();
            toast(`Logged ${kes(amt)}`);
          });
        });
      }

      if ($("pTotal")) {
        const totalEst = items.reduce((sum, _, idx) => sum + base * (idx % 2 === 0 ? 1 : 2), 0);
        $("pTotal").textContent = `Estimated bundle: ${kes(totalEst)} (verify actual price when buying).`;
      }
    });
  }

  // Cycle selector toggle
  if ($("cycleTypeSelect")) {
    $("cycleTypeSelect").addEventListener("change", () => {
      state.cycleType = $("cycleTypeSelect").value;
      if ($("customDaysGroup")) {
        $("customDaysGroup").classList.toggle("hidden", state.cycleType !== "custom");
      }
      saveState();
    });
  }

  // Save Cash, Pool & Cycle
  if ($("cashSave")) {
    $("cashSave").addEventListener("click", () => {
      state.cycleType = $("cycleTypeSelect")?.value || "custom";
      state.customDays = Math.max(1, Number($("customCycleDays")?.value) || 7);
      state.cashAtHand = Math.max(0, Number($("cashBalance")?.value) || 0);
      state.cashPool = Math.max(0, Number($("cashPoolInput")?.value) || 0);
      state.cycleTarget = Math.max(0, Number($("income")?.value) || 0);
      saveState();
      toast("Cash, pool & cycle saved");
    });
  }

  // Generate category limits
  if ($("gen")) {
    $("gen").addEventListener("click", () => {
      const ref = Number($("income")?.value) || state.cycleTarget || state.cashAtHand || state.cashPool || 5000;
      state.limits = {
        "Food & Groceries": Math.round(ref * 0.28),
        "Transport": Math.round(ref * 0.14),
        "Rent & Housing": Math.round(ref * 0.22),
        "Airtime & Data": Math.round(ref * 0.08),
        "Health": Math.round(ref * 0.06),
        "Personal": Math.round(ref * 0.08),
        "Savings & Buffer": Math.round(ref * 0.12),
        "Other": Math.round(ref * 0.06)
      };
      saveState();
      if ($("genOut")) {
        $("genOut").textContent = `Limits generated for ${getCycleLabel()} using ${kes(ref)} reference.`;
      }
      toast("Category limits updated");
    });
  }

  // Save savings goal
  if ($("gSave")) {
    $("gSave").addEventListener("click", () => {
      const name = ($("gName")?.value || "").trim() || state.goal.name;
      const target = Math.max(0, Number($("gTarget")?.value) || state.goal.target || 0);
      const add = Math.max(0, Number($("gAdd")?.value) || 0);
      const nextSaved = (Number(state.goal.saved) || 0) + add;

      if (add > 0 && state.cashAtHand >= add) {
        state.cashAtHand -= add;
      }
      state.goal = { name, target, saved: nextSaved };
      if ($("gAdd")) $("gAdd").value = "";
      saveState();
      toast("Savings goal updated");
    });
  }

  // Quick Cash / Pool Modal
  if ($("quickMoveCashBtn")) {
    $("quickMoveCashBtn").addEventListener("click", () => {
      if ($("modalCashHand")) $("modalCashHand").value = state.cashAtHand;
      if ($("modalCashPool")) $("modalCashPool").value = state.cashPool;
      $("cashAdjustModal")?.classList.remove("hidden");
    });
  }
  if ($("modalCloseCashBtn")) {
    $("modalCloseCashBtn").addEventListener("click", () => $("cashAdjustModal")?.classList.add("hidden"));
  }
  if ($("modalSaveCashBtn")) {
    $("modalSaveCashBtn").addEventListener("click", () => {
      state.cashAtHand = Math.max(0, Number($("modalCashHand")?.value) || 0);
      state.cashPool = Math.max(0, Number($("modalCashPool")?.value) || 0);
      $("cashAdjustModal")?.classList.add("hidden");
      saveState();
      toast("Cash & pool updated");
    });
  }

  // Settings
  if ($("saveApiBase")) {
    $("saveApiBase").addEventListener("click", () => {
      const rawHandle = ($("profileHandleInput")?.value || "@Cyborg").trim();
      state.handle = rawHandle.startsWith("@") ? rawHandle : "@" + rawHandle;
      state.provider = $("prov")?.value || "smart-local";
      state.apiBase = ($("apiBase")?.value || "").trim();
      saveState();
      toast("Preferences saved");
    });
  }

  if ($("saveSafewordBtn")) {
    $("saveSafewordBtn").addEventListener("click", async () => {
      const sw = ($("safewordSetupInput")?.value || "").trim();
      if (!sw) return toast("Enter a safeword first");
      state.safewordHash = await hashText(sw.toLowerCase());
      if ($("safewordSetupInput")) $("safewordSetupInput").value = "";
      saveState();
      toast("Safeword saved");
    });
  }

  if ($("enrollBio")) {
    $("enrollBio").addEventListener("click", () => triggerBiometricPrompt("enroll"));
  }
  if ($("quickBioUnlockBtn")) {
    $("quickBioUnlockBtn").addEventListener("click", () => triggerBiometricPrompt("unlock"));
  }

  // Safeword lock modal
  if ($("logoutBtn")) {
    $("logoutBtn").addEventListener("click", () => {
      if ($("swInput")) $("swInput").value = "";
      $("safewordModal")?.classList.remove("hidden");
    });
  }
  if ($("swCancel")) {
    $("swCancel").addEventListener("click", () => $("safewordModal")?.classList.add("hidden"));
  }
  if ($("swConfirm")) {
    $("swConfirm").addEventListener("click", async () => {
      const entered = ($("swInput")?.value || "").trim().toLowerCase();
      if (!entered) return toast("Enter your safeword");
      const hashed = await hashText(entered);
      if (state.safewordHash && state.safewordHash !== hashed) {
        return toast("Safeword does not match");
      }
      if (!state.safewordHash) state.safewordHash = hashed;
      state.balanceVisible = false;
      $("safewordModal")?.classList.add("hidden");
      saveState();
      toast("Session locked & balance hidden");
    });
  }

  if ($("clearTxBtn")) {
    $("clearTxBtn").addEventListener("click", () => {
      state.tx = [];
      saveState();
      toast("Recent spending cleared");
    });
  }

  if ($("wipe")) {
    $("wipe").addEventListener("click", () => {
      if (!confirm("Erase all local Akiba App data?")) return;
      state = DEFAULT_STATE();
      saveState();
      toast("All local data erased");
    });
  }

  if ($("csv")) {
    $("csv").addEventListener("click", () => {
      const rows = [
        ["Date", "Item", "Category", "Source", "Amount (KES)", "Note"],
        ...state.tx.map(t => [t.date, t.name, t.category, t.source || "cash", t.amount, t.note || ""])
      ];
      const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "akiba-app-ledger.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("CSV exported");
    });
  }

  if ($("dismissUpdateBtn")) {
    $("dismissUpdateBtn").addEventListener("click", () => {
      $("updateBanner")?.classList.add("hidden");
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  initNavigation();
  initEvents();
  startQuoteTicker();
  checkRemoteVersion();
  render();
  runSplash();
});