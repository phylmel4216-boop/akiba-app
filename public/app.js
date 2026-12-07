// @ts-nocheck
const CATS = ["Food", "Transport", "Rent", "Airtime & Data", "Health", "Fun", "Savings", "Other"];
const $ = id => document.getElementById(id);

const APP_VERSION = "2.5.0";
const VERSION_CHECK_URL = ""; // Optional: "https://raw.githubusercontent.com/phylmel4216-boop/akiba-app/main/version.json"

const FINANCIAL_QUOTES = [
  "Cash at hand governs every move.",
  "A budget tells your money where to go; cash at hand tells you what you truly have.",
  "Small daily leaks sink big financial ships.",
  "Pay your future self before lifestyle creep claims the balance.",
  "Liquidity is calm—keep a buffer between you and surprises.",
  "Never confuse monthly income with spendable cash today.",
  "Price discipline turns ordinary income into lasting independence.",
  "Every shilling spent without purpose delays a bigger goal.",
  "Track the small outflows; the big numbers take care of themselves.",
  "Real wealth is what stays with you when the rush stops.",
  "Impulse buys give a minute of noise; discipline gives months of calm.",
  "Protect your cash pool—it absorbs shock when plans shift.",
  "Know your true cash position before saying yes to any expense.",
  "Consistency beats intensity every time you manage cash.",
  "Spend intentionally today so tomorrow stays stress-free.",
  "Your cash pool is your runway when unexpected bills arrive."
];

const EMPTY_DATA = () => ({
  cashAtHand: 0,
  cashPool: 0,
  income: 0,
  balanceVisible: false,
  tx: [],
  limits: {},
  goal: { name: "", target: 0, saved: 0 }
});

const SAVED_CREDS_KEY = "akiba_saved_creds";
const BIO_CRED_KEY = "akiba_bio_cred_id";
const API_BASE_KEY = "akiba_api_base";

function normalizeData(raw) {
  const base = EMPTY_DATA();
  const merged = { ...base, ...(raw || {}) };
  if ((merged.cashAtHand === 0 || merged.cashAtHand == null) && Number(merged.income) > 0) {
    merged.cashAtHand = Number(merged.income);
  }
  merged.cashAtHand = Number(merged.cashAtHand) || 0;
  merged.cashPool = Number(merged.cashPool) || 0;
  merged.income = Number(merged.income) || 0;
  merged.balanceVisible = Boolean(merged.balanceVisible);
  merged.tx = Array.isArray(merged.tx) ? merged.tx : [];
  merged.limits = merged.limits && typeof merged.limits === "object" ? merged.limits : {};
  merged.goal = { ...base.goal, ...(merged.goal || {}) };
  return merged;
}

let apiBase = (localStorage.getItem(API_BASE_KEY) || "").trim().replace(/\/+$/, "");
let currentUser = JSON.parse(sessionStorage.getItem("akiba_user") || "null");
let S = normalizeData(JSON.parse(sessionStorage.getItem("akiba_data") || "null"));
let activeProvider = localStorage.getItem("akiba_provider") || "gemini";
let quoteIndex = 0;

const kes = n => "KES " + Math.round(Number(n) || 0).toLocaleString();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const thisMonth = () => new Date().toISOString().slice(0, 7);
const monthTx = () => S.tx.filter(t => String(t.date || "").startsWith(thisMonth()));

function toast(m) {
  const el = $("toast");
  if (!el) return;
  el.textContent = m;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2400);
}

function apiUrl(route) {
  return apiBase ? `${apiBase}${route}` : route;
}

function getLocalDB() {
  try {
    return JSON.parse(localStorage.getItem("akiba_local_db") || '{"users":[]}');
  } catch {
    return { users: [] };
  }
}

function setLocalDB(db) {
  localStorage.setItem("akiba_local_db", JSON.stringify(db));
}

async function postJSON(url, payload) {
  const r = await fetch(apiUrl(url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const raw = await r.text();
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    const err = new Error(raw || "Server returned non-JSON response");
    err.isStaticPreview = true;
    throw err;
  }
  if (!r.ok) throw new Error(d.error || "Request failed");
  return d;
}

async function save() {
  S = normalizeData(S);
  sessionStorage.setItem("akiba_data", JSON.stringify(S));
  render();
  if (!currentUser) return;

  const db = getLocalDB();
  const idx = db.users.findIndex(u => u.id === currentUser.id);
  if (idx !== -1) {
    db.users[idx].data = S;
    setLocalDB(db);
  }

  try {
    await postJSON("/api/sync", { userId: currentUser.id, data: S });
  } catch {
    // Kept safely in local device store
  }
}

function populateSelects() {
  if ($("tCat")) {
    $("tCat").innerHTML = CATS.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  }
  if ($("pCat")) {
    $("pCat").innerHTML = `<option value="">All categories</option>` + CATS.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  }
}

function startQuoteRotation() {
  const ticker = $("quoteTicker");
  if (!ticker) return;
  ticker.textContent = FINANCIAL_QUOTES[0];
  setInterval(() => {
    ticker.classList.add("swap");
    setTimeout(() => {
      quoteIndex = (quoteIndex + 1) % FINANCIAL_QUOTES.length;
      ticker.textContent = FINANCIAL_QUOTES[quoteIndex];
      ticker.classList.remove("swap");
    }, 280);
  }, 5200);
}

async function checkForUpdate() {
  if (!VERSION_CHECK_URL || !$("updateBanner")) return;
  try {
    const res = await fetch(`${VERSION_CHECK_URL}?cb=${Date.now()}`);
    if (!res.ok) return;
    const remote = await res.json();
    if (remote.version && remote.version !== APP_VERSION) {
      if ($("updateMessage")) {
        $("updateMessage").textContent = `Update v${remote.version} is out — install the latest Akiba App APK to upgrade.`;
      }
      $("updateBanner").classList.remove("hidden");
    }
  } catch {
    // Ignore offline check errors
  }
}

function animateKesValue(el, targetValue, prefix = "KES ", duration = 550) {
  if (!el) return;
  if (!S.balanceVisible) {
    el.textContent = prefix === "KES " ? "••••••" : "••••";
    return;
  }
  const start = Number(el.dataset.numVal || 0);
  const end = Math.max(0, Math.round(Number(targetValue) || 0));
  const startTime = performance.now();
  el.classList.add("ticking");

  function frame(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(start + (end - start) * eased);
    el.textContent = `${prefix}${current.toLocaleString()}`;
    if (progress < 1) {
      requestAnimationFrame(frame);
    } else {
      el.dataset.numVal = String(end);
      el.textContent = `${prefix}${end.toLocaleString()}`;
      setTimeout(() => el.classList.remove("ticking"), 180);
    }
  }
  requestAnimationFrame(frame);
}

function initTabs() {
  document.querySelectorAll("nav button[data-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("nav button[data-tab]").forEach(b => b.classList.remove("on"));
      document.querySelectorAll("main .tab").forEach(t => t.classList.remove("on"));
      btn.classList.add("on");
      const targetTab = $(btn.dataset.tab);
      if (targetTab) targetTab.classList.add("on");
    });
  });
}

window.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  populateSelects();
  initTabs();
  startQuoteRotation();
  checkForUpdate();

  if ($("apiBase")) $("apiBase").value = apiBase;
  if ($("prov")) $("prov").value = activeProvider;

  if ($("toggleBalanceEye")) {
    $("toggleBalanceEye").onclick = () => {
      S.balanceVisible = !S.balanceVisible;
      save();
    };
  }

  if ($("dismissUpdateBtn") && $("updateBanner")) {
    $("dismissUpdateBtn").onclick = () => $("updateBanner").classList.add("hidden");
  }

  const statusEl = $("cinemaStatus");
  setTimeout(() => { if (statusEl) statusEl.textContent = "[LOADING CASH-AT-HAND ENGINE...]"; }, 700);
  setTimeout(() => { if (statusEl) statusEl.textContent = "[AKIBA APP READY.]"; }, 1550);

  loadSavedCredentialsIntoForm();

  setTimeout(() => {
    if ($("movieSplash")) $("movieSplash").classList.add("fade-out");
    setTimeout(() => {
      if ($("movieSplash")) $("movieSplash").classList.add("hidden");
      if (currentUser) {
        enterApp();
      } else if ($("authScreen")) {
        $("authScreen").classList.remove("hidden");
      } else {
        enterApp();
      }
    }, 600);
  }, 2200);
});

function loadSavedCredentialsIntoForm() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_CREDS_KEY) || "null");
    if (saved?.loginId && saved?.password && $("lUser") && $("lPass")) {
      $("lUser").value = saved.loginId;
      $("lPass").value = saved.password;
      if ($("rememberCreds")) $("rememberCreds").checked = true;
    }
  } catch {
    // ignore
  }
}

function persistCredentialsIfRequested(loginId, password) {
  if ($("rememberCreds")?.checked) {
    localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ loginId, password }));
  } else {
    localStorage.removeItem(SAVED_CREDS_KEY);
  }
}

if ($("tabLogin")) {
  $("tabLogin").onclick = () => {
    $("tabLogin").classList.add("active");
    $("tabSignup").classList.remove("active");
    $("loginForm").classList.add("active");
    $("signupForm").classList.remove("active");
  };
}

if ($("tabSignup")) {
  $("tabSignup").onclick = () => {
    $("tabSignup").classList.add("active");
    $("tabLogin").classList.remove("active");
    $("signupForm").classList.add("active");
    $("loginForm").classList.remove("active");
  };
}

function triggerAuthError(msg) {
  toast(msg);
  const card = document.querySelector(".auth-card");
  if (!card) return;
  card.classList.remove("shake");
  void card.offsetWidth;
  card.classList.add("shake");
}

function enterApp() {
  if ($("authScreen")) $("authScreen").classList.add("hidden");
  if ($("appShell")) $("appShell").classList.remove("hidden");
  if ($("userBadge")) {
    $("userBadge").textContent = currentUser?.username ? "@" + currentUser.username : "@Cyborg";
  }
  render();
}

function finishAuth(user, data) {
  currentUser = user;
  S = normalizeData(data);
  sessionStorage.setItem("akiba_user", JSON.stringify(currentUser));
  sessionStorage.setItem("akiba_data", JSON.stringify(S));
  const card = document.querySelector(".auth-card");
  if (!card) return enterApp();
  card.classList.add("success-exit");
  setTimeout(() => {
    card.classList.remove("success-exit");
    enterApp();
  }, 450);
}

if ($("signupForm")) {
  $("signupForm").onsubmit = async e => {
    e.preventDefault();
    const btn = $("btnSignup");
    const oldText = btn.textContent;
    btn.textContent = "Creating App...";
    btn.disabled = true;

    const username = $("sUser").value.trim();
    const email = $("sEmail").value.trim().toLowerCase();
    const password = $("sPass").value;
    const safeword = $("sSafeword").value.trim();

    if (!safeword) {
      btn.textContent = oldText;
      btn.disabled = false;
      return triggerAuthError("Safeword is required for logout protection.");
    }

    try {
      const d = await postJSON("/api/signup", { username, email, password, safeword });
      localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ loginId: username, password }));
      toast("Account & safeword created.");
      finishAuth(d.user, d.data);
    } catch (err) {
      if (err.isStaticPreview || err.message.includes("Failed to fetch")) {
        const db = getLocalDB();
        const exists = db.users.some(
          u => u.email === email || u.username.toLowerCase() === username.toLowerCase()
        );
        if (exists) {
          triggerAuthError("Username or Email already exists.");
        } else {
          const newUser = {
            id: String(Date.now()),
            username,
            email,
            password,
            safeword: safeword.toLowerCase(),
            biometricId: null,
            data: EMPTY_DATA()
          };
          db.users.push(newUser);
          setLocalDB(db);
          localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ loginId: username, password }));
          toast("App account saved locally.");
          finishAuth(
            { id: newUser.id, username: newUser.username, email: newUser.email, hasFingerprint: false },
            newUser.data
          );
        }
      } else {
        triggerAuthError(err.message);
      }
    } finally {
      btn.textContent = oldText;
      btn.disabled = false;
    }
  };
}

if ($("loginForm")) {
  $("loginForm").onsubmit = async e => {
    e.preventDefault();
    const btn = $("btnLogin");
    const oldText = btn.textContent;
    btn.textContent = "Unlocking...";
    btn.disabled = true;

    const loginId = $("lUser").value.trim();
    const password = $("lPass").value;

    try {
      const d = await postJSON("/api/login", { loginId, password });
      persistCredentialsIfRequested(loginId, password);
      finishAuth(d.user, d.data);
    } catch (err) {
      if (err.isStaticPreview || err.message.includes("Failed to fetch")) {
        const db = getLocalDB();
        const foundUser = db.users.find(
          u =>
            (u.email === loginId.toLowerCase() || u.username.toLowerCase() === loginId.toLowerCase()) &&
            u.password === password
        );
        if (!foundUser) {
          triggerAuthError("Invalid credentials.");
        } else {
          persistCredentialsIfRequested(loginId, password);
          finishAuth(
            {
              id: foundUser.id,
              username: foundUser.username,
              email: foundUser.email,
              hasFingerprint: Boolean(foundUser.biometricId)
            },
            foundUser.data
          );
        }
      } else {
        triggerAuthError(err.message);
      }
    } finally {
      btn.textContent = oldText;
      btn.disabled = false;
    }
  };
}

if ($("logoutBtn")) {
  $("logoutBtn").onclick = () => {
    if ($("swInput")) $("swInput").value = "";
    if ($("safewordModal")) {
      $("safewordModal").classList.remove("hidden");
      setTimeout(() => $("swInput")?.focus(), 60);
    }
  };
}

if ($("swCancel")) {
  $("swCancel").onclick = () => $("safewordModal")?.classList.add("hidden");
}

if ($("swConfirm")) {
  $("swConfirm").onclick = async () => {
    const sw = ($("swInput")?.value || "").trim();
    if (!sw) return toast("Enter your safeword first.");

    try {
      await postJSON("/api/verify-safeword", { userId: currentUser?.id, safeword: sw });
      $("safewordModal")?.classList.add("hidden");
      S.balanceVisible = false;
      sessionStorage.removeItem("akiba_user");
      sessionStorage.removeItem("akiba_data");
      toast("Safeword verified. Locking app...");
      setTimeout(() => location.reload(), 400);
    } catch (err) {
      const db = getLocalDB();
      const u = db.users.find(item => item.id === currentUser?.id);
      if (u && u.safeword === sw.toLowerCase()) {
        $("safewordModal")?.classList.add("hidden");
        S.balanceVisible = false;
        sessionStorage.removeItem("akiba_user");
        sessionStorage.removeItem("akiba_data");
        toast("Safeword verified.");
        setTimeout(() => location.reload(), 400);
      } else if (err.isStaticPreview || err.message.includes("Failed to fetch")) {
        toast("Wrong safeword.");
      } else {
        toast(err.message || "Safeword check failed.");
      }
    }
  };
}

function randomChallenge() {
  return crypto.getRandomValues(new Uint8Array(32));
}

function bytesToB64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function b64ToBytes(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

function setBioMessage(msg) {
  if ($("bioStatus")) $("bioStatus").textContent = msg;
  toast(msg);
}

if ($("enrollBio")) {
  $("enrollBio").onclick = async () => {
    const userObj = currentUser || { id: "local-akiba-user", username: "Cyborg", email: "user@akiba.app" };
    if (!window.PublicKeyCredential || !navigator.credentials?.create) {
      return setBioMessage("Fingerprint passkey API unavailable in this WebView; safeword unlock remains active.");
    }

    try {
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge: randomChallenge(),
          rp: { name: "Akiba App" },
          user: {
            id: new TextEncoder().encode(String(userObj.id)),
            name: userObj.email || userObj.username,
            displayName: userObj.username
          },
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 }
          ],
          authenticatorSelection: {
            authenticatorAttachment: "platform",
            userVerification: "required"
          },
          timeout: 60000
        }
      });

      const credentialId = bytesToB64(cred.rawId);
      localStorage.setItem(BIO_CRED_KEY, credentialId);

      if (currentUser) {
        const db = getLocalDB();
        const idx = db.users.findIndex(u => u.id === currentUser.id);
        if (idx !== -1) {
          db.users[idx].biometricId = credentialId;
          setLocalDB(db);
        }
        try {
          await postJSON("/api/biometric/register", { userId: currentUser.id, credentialId });
        } catch {
          // saved locally
        }
      }

      setBioMessage("Fingerprint enrolled for @" + userObj.username);
    } catch {
      setBioMessage("Fingerprint prompt isn't allowed on this origin/view; use password or safeword.");
    }
  };
}

if ($("btnBioLogin")) {
  $("btnBioLogin").onclick = async () => {
    if (!window.PublicKeyCredential || !navigator.credentials?.get) {
      return triggerAuthError("Fingerprint unavailable here. Sign in with password.");
    }

    try {
      const storedCredId = localStorage.getItem(BIO_CRED_KEY);
      const options = {
        publicKey: {
          challenge: randomChallenge(),
          userVerification: "required",
          timeout: 60000
        }
      };
      if (storedCredId) {
        options.publicKey.allowCredentials = [{ type: "public-key", id: b64ToBytes(storedCredId) }];
      }

      const assertion = await navigator.credentials.get(options);
      const credentialId = bytesToB64(assertion.rawId);

      try {
        const d = await postJSON("/api/biometric/login", {
          credentialId,
          loginId: $("lUser")?.value.trim() || ""
        });
        toast("Fingerprint verified.");
        finishAuth(d.user, d.data);
      } catch {
        const db = getLocalDB();
        const foundUser = db.users.find(u => u.biometricId === credentialId);
        if (!foundUser) return triggerAuthError("No enrolled fingerprint found. Use password.");
        toast("Fingerprint verified.");
        finishAuth(
          { id: foundUser.id, username: foundUser.username, email: foundUser.email, hasFingerprint: true },
          foundUser.data
        );
      }
    } catch {
      triggerAuthError("Fingerprint scan timed out or cancelled. Use password.");
    }
  };
}

function spentBy() {
  const m = {};
  monthTx().forEach(t => {
    m[t.cat] = (m[t.cat] || 0) + (Number(t.amount) || 0);
  });
  return m;
}

function analyse() {
  const by = spentBy();
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  const cash = Number(S.cashAtHand) || 0;
  const alerts = [];
  let score = 100;

  CATS.forEach(c => {
    const lim = S.limits[c];
    if (!lim) return;
    if (by[c] > lim) {
      alerts.push(["bad", `${c}: over your limit by ${kes(by[c] - lim)}.`]);
      score -= 15;
    } else if (by[c] >= lim * 0.8) {
      alerts.push(["warn", `${c}: you have used ${Math.round((by[c] / lim) * 100)}% of your limit.`]);
      score -= 5;
    }
  });

  if (cash > 0) {
    const big = monthTx().find(t => t.amount > cash * 0.3);
    if (big) {
      alerts.push(["bad", `"${big.name}" (${kes(big.amount)}) is over 30% of your cash at hand.`]);
      score -= 10;
    }
    const wants = (by.Fun || 0) + (by.Other || 0);
    if (wants > cash * 0.25) {
      alerts.push(["warn", "Fun and Other are above 25% of your cash at hand."]);
      score -= 10;
    }
    if (total > cash) {
      alerts.push(["bad", "Spending has exceeded your cash at hand."]);
      score -= 20;
    }
  } else {
    alerts.push(["warn", "Set your current balance (cash at hand) in Budget so Akiba App judges real cash."]);
  }

  if (!alerts.length) alerts.push(["ok", "All good. Your spending fits your cash at hand."]);
  return { by, total, cash, alerts, score: Math.max(0, score) };
}

function render() {
  const a = analyse();
  const remaining = Math.max(0, a.cash - a.total);

  if ($("eyeIcon")) {
    $("eyeIcon").textContent = S.balanceVisible ? "👁" : "🙈";
  }

  animateKesValue($("left"), remaining, "KES ");
  animateKesValue($("cashDisp"), S.cashPool || a.cash, "");

  if ($("spent")) $("spent").textContent = kes(a.total);
  if ($("score")) $("score").textContent = String(a.score);
  if ($("incRef")) $("incRef").textContent = kes(S.income || 0);

  if ($("jarFill")) {
    $("jarFill").style.width = a.cash > 0
      ? Math.max(0, Math.min(100, (remaining / a.cash) * 100)) + "%"
      : "0%";
  }

  if ($("alerts")) {
    $("alerts").innerHTML = a.alerts.map(([k, m]) => `<div class="alert ${k}">${esc(m)}</div>`).join("");
  }

  if ($("bars")) {
    $("bars").innerHTML =
      CATS.filter(c => a.by[c] || S.limits[c])
        .map(c => {
          const lim = S.limits[c] || 0;
          const sp = a.by[c] || 0;
          const pct = lim ? Math.min(100, (sp / lim) * 100) : 100;
          const col = !lim ? "var(--dim)" : sp > lim ? "var(--bad)" : sp >= lim * 0.8 ? "var(--warn)" : "var(--ok)";
          return `<div class="bar">${esc(c)}<span>${kes(sp)}${lim ? " / " + kes(lim) : ""}</span><div class="t"><i style="width:${pct}%;background:${col}"></i></div></div>`;
        })
        .join("") || '<p class="hint">Add an expense to see your spending here.</p>';
  }

  if ($("goal")) {
    const g = S.goal;
    $("goal").innerHTML = g.target
      ? `<div class="bar">${esc(g.name || "My goal")}<span>${kes(g.saved)} / ${kes(g.target)}</span><div class="t"><i style="width:${Math.min(100, (g.saved / g.target) * 100)}%;background:var(--maize)"></i></div></div>`
      : '<p class="hint">Set a savings goal in the Budget tab.</p>';
  }

  if ($("list")) {
    $("list").innerHTML =
      S.tx
        .slice(-8)
        .reverse()
        .map(
          t => `<li><div>${esc(t.name)}<small>${esc(t.cat)} · ${esc(t.date)}</small></div><div>${kes(t.amount)} <button type="button" class="ghost" onclick="delTx(${t.id})">✕</button></div></li>`
        )
        .join("") || '<p class="hint">Nothing yet.</p>';
  }

  if ($("limits")) {
    $("limits").innerHTML = CATS.map(
      c => `<div class="lim"><label>${esc(c)}</label><input type="number" inputmode="numeric" value="${S.limits[c] || ""}" placeholder="0" onchange="setLimit('${c}',this.value)"></div>`
    ).join("");
  }

  if ($("cashBalance")) $("cashBalance").value = S.cashAtHand || "";
  if ($("cashPoolInput")) $("cashPoolInput").value = S.cashPool || "";
  if ($("income")) $("income").value = S.income || "";
}

window.delTx = id => {
  S.tx = S.tx.filter(t => t.id !== id);
  save();
};

window.setLimit = (c, v) => {
  S.limits[c] = +v || 0;
  save();
};

async function ai(prompt) {
  const d = await postJSON("/api/ai", { provider: activeProvider, prompt });
  return d.text;
}

const parse = t => JSON.parse(t.replace(/```json|```/g, "").trim());

async function busy(btn, label, fn) {
  const old = btn.textContent;
  btn.textContent = label;
  btn.disabled = true;
  try {
    await fn();
  } catch (e) {
    toast(e.isStaticPreview || e.message.includes("Failed to fetch")
      ? "Connect a running Akiba App backend URL in Settings for AI."
      : e.message);
  }
  btn.textContent = old;
  btn.disabled = false;
}

if ($("tAdd")) {
  $("tAdd").onclick = () => {
    const name = $("tName").value.trim();
    const amount = +$("tAmt").value;
    const cat = $("tCat").value;
    if (!name || !amount || amount <= 0) return toast("Enter a name and a valid KES amount.");
    S.tx.push({ id: Date.now(), name, amount, cat, date: new Date().toISOString().slice(0, 10) });
    S.cashAtHand = Math.max(0, Number(S.cashAtHand || 0) - amount);
    $("tName").value = "";
    $("tAmt").value = "";
    if ($("addFeedback")) {
      $("addFeedback").textContent = `Logged ${kes(amount)} for "${name}" under ${cat}.`;
    }
    save();
    toast("Expense logged against cash at hand");
  };
}

let found = [];
if ($("pGo")) {
  $("pGo").onclick = () =>
    busy($("pGo"), "Estimating…", async () => {
      const q = $("pQ").value.trim();
      if (!q) throw new Error("Type what you want a price estimate for.");
      const cat = $("pCat")?.value || "General";
      try {
        const t = await ai(
          `Give realistic general retail price estimates in Kenyan shillings (KES) for: ${q} (category: ${cat}). Reply ONLY with a JSON array, max 10 items: [{"name":"","unit":"","price":0}]`
        );
        found = parse(t);
      } catch {
        const base = Math.max(100, Math.round((S.cashAtHand || 1000) * 0.15));
        found = [
          { name: q, unit: "standard unit", price: base },
          { name: `${q} (bulk/pack)`, unit: "pack", price: base * 2 }
        ];
      }
      showPrices();
    });
}

function showPrices() {
  if (!$("pList") || !$("pTotal")) return;
  $("pList").innerHTML = found
    .map(
      (p, i) => `<li><div>${esc(p.name)}<small>${esc(p.unit || "estimate")}</small></div><div>${kes(p.price)} <button type="button" onclick="logPrice(${i})">Log</button></div></li>`
    )
    .join("");
  $("pTotal").textContent = found.length ? "Estimated total: " + kes(found.reduce((a, p) => a + (Number(p.price) || 0), 0)) : "";
}

window.logPrice = i => {
  const p = found[i];
  if (!p) return;
  const amt = Number(p.price) || 0;
  S.tx.push({ id: Date.now(), name: p.name, amount: amt, cat: $("pCat")?.value || "Other", date: new Date().toISOString().slice(0, 10) });
  S.cashAtHand = Math.max(0, Number(S.cashAtHand || 0) - amt);
  save();
  toast("Logged against cash at hand");
};

if ($("cashSave")) {
  $("cashSave").onclick = () => {
    S.cashAtHand = +$("cashBalance").value || 0;
    if ($("cashPoolInput")) S.cashPool = +$("cashPoolInput").value || 0;
    save();
    toast("Cash at hand & pool saved");
  };
}

if ($("income")) {
  $("income").onchange = () => {
    S.income = +$("income").value || 0;
    save();
  };
}

if ($("gen")) {
  $("gen").onclick = () =>
    busy($("gen"), "Generating…", async () => {
      const inc = +$("income").value || S.income || 0;
      const notes = $("notes").value.trim();
      try {
        const t = await ai(
          `Suggest monthly category limits in KES for a user with cash at hand ${kes(S.cashAtHand)}, cash pool ${kes(S.cashPool)}, optional income ${kes(inc)}, and notes: "${notes}". Categories: ${CATS.join(", ")}. Reply ONLY with JSON object mapping category to number.`
        );
        const obj = parse(t);
        CATS.forEach(c => {
          if (obj[c] != null) S.limits[c] = +obj[c] || 0;
        });
      } catch {
        const ref = inc || S.cashAtHand || 10000;
        S.limits = {
          "Food": Math.round(ref * 0.25),
          "Transport": Math.round(ref * 0.12),
          "Rent": Math.round(ref * 0.30),
          "Airtime & Data": Math.round(ref * 0.06),
          "Health": Math.round(ref * 0.07),
          "Fun": Math.round(ref * 0.08),
          "Savings": Math.round(ref * 0.12),
          "Other": Math.round(ref * 0.05)
        };
      }
      save();
      if ($("genOut")) $("genOut").textContent = "Category limits updated.";
      toast("Budget limits generated");
    });
}

if ($("gSave")) {
  $("gSave").onclick = () => {
    S.goal = {
      name: $("gName").value.trim() || S.goal.name,
      target: +$("gTarget").value || S.goal.target,
      saved: (Number(S.goal.saved) || 0) + (+$("gAdd").value || 0)
    };
    $("gAdd").value = "";
    save();
    toast("Savings goal saved");
  };
}

if ($("saveApiBase")) {
  $("saveApiBase").onclick = () => {
    apiBase = $("apiBase").value.trim().replace(/\/+$/, "");
    localStorage.setItem(API_BASE_KEY, apiBase);
    toast(apiBase ? "Backend URL saved." : "Local/same-origin mode set.");
  };
}

if ($("prov")) {
  $("prov").onchange = () => {
    activeProvider = $("prov").value;
    localStorage.setItem("akiba_provider", activeProvider);
    toast("AI engine updated");
  };
}

if ($("wipe")) {
  $("wipe").onclick = () => {
    if (!confirm("Erase all your Akiba App data, expenses, limits, and goals?")) return;
    S = EMPTY_DATA();
    save();
    toast("All data erased.");
  };
}

// Clicking Akiba coach reveals balance and reviews cash position
if ($("coach")) {
  $("coach").onclick = () => {
    S.balanceVisible = true;
    save();
    const a = analyse();
    const rem = Math.max(0, a.cash - a.total);
    if ($("coachOut")) {
      $("coachOut").textContent =
        `Balance unlocked: ${kes(rem)} remaining cash at hand | Cash pool: ${kes(S.cashPool)} | Spent this month: ${kes(a.total)} | Health: ${a.score}/100.`;
    }
  };
}

if ($("csv")) {
  $("csv").onclick = () => {
    const rows = [["Date", "Item", "Category", "Amount (KES)"], ...S.tx.map(t => [t.date, t.name, t.cat, t.amount])];
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "akiba-app-expenses.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
}