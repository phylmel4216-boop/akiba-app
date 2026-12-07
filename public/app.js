// @ts-nocheck
const CATS = ["Food", "Transport", "Rent", "Airtime & Data", "Health", "Fun", "Savings", "Other"];
const $ = id => document.getElementById(id);

const EMPTY_DATA = () => ({
  cashAtHand: 0,
  income: 0,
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
  merged.income = Number(merged.income) || 0;
  merged.tx = Array.isArray(merged.tx) ? merged.tx : [];
  merged.limits = merged.limits && typeof merged.limits === "object" ? merged.limits : {};
  merged.goal = { ...base.goal, ...(merged.goal || {}) };
  return merged;
}

let apiBase = (localStorage.getItem(API_BASE_KEY) || "").trim().replace(/\/+$/, "");
let currentUser = JSON.parse(sessionStorage.getItem("akiba_user") || "null");
let S = normalizeData(JSON.parse(sessionStorage.getItem("akiba_data") || "null"));
let activeProvider = localStorage.getItem("akiba_provider") || "gemini";

const kes = n => "KES " + Math.round(n).toLocaleString();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const thisMonth = () => new Date().toISOString().slice(0, 7);
const monthTx = () => S.tx.filter(t => t.date.startsWith(thisMonth()));
const toast = m => {
  $("toast").textContent = m;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2400);
};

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

window.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  if ($("apiBase")) $("apiBase").value = apiBase;

  const statusEl = $("cinemaStatus");
  setTimeout(() => { if (statusEl) statusEl.textContent = "[LOADING CASH-AT-HAND ENGINE...]"; }, 700);
  setTimeout(() => { if (statusEl) statusEl.textContent = "[AKIBA APP READY.]"; }, 1550);

  loadSavedCredentialsIntoForm();

  setTimeout(() => {
    $("movieSplash").classList.add("fade-out");
    setTimeout(() => {
      $("movieSplash").classList.add("hidden");
      if (currentUser) {
        enterApp();
      } else {
        $("authScreen").classList.remove("hidden");
      }
    }, 600);
  }, 2200);

  startMatrixRain();
});

function loadSavedCredentialsIntoForm() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_CREDS_KEY) || "null");
    if (saved?.loginId && saved?.password) {
      $("lUser").value = saved.loginId;
      $("lPass").value = saved.password;
      $("rememberCreds").checked = true;
    }
  } catch {
    // ignore
  }
}

function persistCredentialsIfRequested(loginId, password) {
  if ($("rememberCreds").checked) {
    localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ loginId, password }));
  } else {
    localStorage.removeItem(SAVED_CREDS_KEY);
  }
}

$("tabLogin").onclick = () => {
  $("tabLogin").classList.add("active");
  $("tabSignup").classList.remove("active");
  $("loginForm").classList.add("active");
  $("signupForm").classList.remove("active");
};

$("tabSignup").onclick = () => {
  $("tabSignup").classList.add("active");
  $("tabLogin").classList.remove("active");
  $("signupForm").classList.add("active");
  $("loginForm").classList.remove("active");
};

function triggerAuthError(msg) {
  toast(msg);
  const card = document.querySelector(".auth-card");
  card.classList.remove("shake");
  void card.offsetWidth;
  card.classList.add("shake");
}

function enterApp() {
  $("authScreen").classList.add("hidden");
  $("appShell").classList.remove("hidden");
  $("userBadge").textContent = "@" + currentUser.username;
  render();
}

function finishAuth(user, data) {
  currentUser = user;
  S = normalizeData(data);
  sessionStorage.setItem("akiba_user", JSON.stringify(currentUser));
  sessionStorage.setItem("akiba_data", JSON.stringify(S));
  const card = document.querySelector(".auth-card");
  card.classList.add("success-exit");
  setTimeout(() => {
    card.classList.remove("success-exit");
    enterApp();
  }, 450);
}

$("signupForm").onsubmit = async e => {
  e.preventDefault();
  const btn = $("btnSignup");
  btn.textContent = "Creating App...";
  btn.disabled = true;

  const username = $("sUser").value.trim();
  const email = $("sEmail").value.trim().toLowerCase();
  const password = $("sPass").value;
  const safeword = $("sSafeword").value.trim();

  if (!safeword) {
    btn.textContent = "Create App Account";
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
    btn.textContent = "Create App Account";
    btn.disabled = false;
  }
};

$("loginForm").onsubmit = async e => {
  e.preventDefault();
  const btn = $("btnLogin");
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
    btn.textContent = "Access App";
    btn.disabled = false;
  }
};

$("logoutBtn").onclick = () => {
  $("swInput").value = "";
  $("safewordModal").classList.remove("hidden");
  setTimeout(() => $("swInput").focus(), 60);
};

$("swCancel").onclick = () => {
  $("safewordModal").classList.add("hidden");
};

$("swConfirm").onclick = async () => {
  const sw = $("swInput").value.trim();
  if (!sw) return toast("Enter your safeword first.");

  try {
    await postJSON("/api/verify-safeword", { userId: currentUser?.id, safeword: sw });
    $("safewordModal").classList.add("hidden");
    sessionStorage.removeItem("akiba_user");
    sessionStorage.removeItem("akiba_data");
    toast("Safeword verified. Locking app...");
    setTimeout(() => location.reload(), 400);
  } catch (err) {
    const db = getLocalDB();
    const u = db.users.find(item => item.id === currentUser?.id);
    if (u && u.safeword === sw.toLowerCase()) {
      $("safewordModal").classList.add("hidden");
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

function randomChallenge() {
  return crypto.getRandomValues(new Uint8Array(32));
}

function bytesToB64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function b64ToBytes(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

$("enrollBio").onclick = async () => {
  if (!currentUser) return toast("Sign in first.");
  if (!window.PublicKeyCredential || !navigator.credentials?.create) {
    return toast("Fingerprint API unavailable here; password & safeword remain active.");
  }

  try {
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: { name: "Akiba App" },
        user: {
          id: new TextEncoder().encode(currentUser.id),
          name: currentUser.email || currentUser.username,
          displayName: currentUser.username
        },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { userVerification: "required" },
        timeout: 60000
      }
    });

    const credentialId = bytesToB64(cred.rawId);
    localStorage.setItem(BIO_CRED_KEY, credentialId);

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

    toast("Fingerprint enrolled for @" + currentUser.username);
  } catch {
    toast("Fingerprint prompt timed out or isn't allowed on this view; use password/safeword.");
  }
};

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
        loginId: $("lUser").value.trim()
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

function startMatrixRain() {
  const bg = $("matrixBg");
  if (!bg) return;
  const chars = "01KES$#AKIBA9876543210ABCDEF";
  setInterval(() => {
    let stream = "";
    for (let i = 0; i < 420; i++) {
      stream += chars[Math.floor(Math.random() * chars.length)] + (i % 28 === 0 ? "\n" : " ");
    }
    bg.textContent = stream;
  }, 140);
}

function runHackerTransactionAnim(name, amount, cat) {
  const logEl = $("hackerLog");
  const hexHash = "0x" + Array.from({ length: 12 }, () => Math.floor(Math.random() * 16).toString(16)).join("").toUpperCase();
  const steps = [
    `> INITIATING CASH PACKET [${hexHash}]...`,
    `> DEDUCTING KES ${amount} -> NODE [${cat.toUpperCase()}]...`,
    `> HASHING ITEM "${name.toUpperCase()}" INTO LEDGER...`,
    `> [SUCCESS] BALANCE UPDATED.`
  ];
  logEl.textContent = "";
  steps.forEach((line, idx) => {
    setTimeout(() => {
      logEl.textContent += (idx > 0 ? "\n" : "") + line;
    }, idx * 210);
  });
}

function spentBy() {
  const m = {};
  monthTx().forEach(t => {
    m[t.cat] = (m[t.cat] || 0) + t.amount;
  });
  return m;
}

// Judges spending against ACTUAL CASH AT HAND (current balance), not monthly income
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
    alerts.push(["warn", "Set your current balance (cash at hand) in Budget so Akiba judges real cash."]);
  }

  if (!alerts.length) alerts.push(["ok", "All good. Your spending fits your cash at hand."]);
  return { by, total, cash, alerts, score: Math.max(0, score) };
}

function render() {
  const a = analyse();
  const remaining = a.cash - a.total;
  $("left").textContent = kes(remaining);
  $("cashDisp").textContent = kes(a.cash);
  $("spent").textContent = kes(a.total);
  $("score").textContent = a.score;
  if ($("incRef")) $("incRef").textContent = kes(S.income || 0);
  $("jarFill").style.width = a.cash > 0
    ? Math.max(0, Math.min(100, (remaining / a.cash) * 100)) + "%"
    : "0%";
  $("alerts").innerHTML = a.alerts.map(([k, m]) => `<div class="alert ${k}">${esc(m)}</div>`).join("");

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

  const g = S.goal;
  $("goal").innerHTML = g.target
    ? `<div class="bar">${esc(g.name || "My goal")}<span>${kes(g.saved)} / ${kes(g.target)}</span><div class="t"><i style="width:${Math.min(100, (g.saved / g.target) * 100)}%;background:var(--maize)"></i></div></div>`
    : '<p class="hint">Set a savings goal in the Budget tab.</p>';

  $("list").innerHTML =
    S.tx
      .slice(-8)
      .reverse()
      .map(
        t => `<li><div>${esc(t.name)}<small>${esc(t.cat)} · ${t.date}</small></div><div>${kes(t.amount)} <button type="button" class="ghost" onclick="delTx(${t.id})">✕</button></div></li>`
      )
      .join("") || '<p class="hint">Nothing yet.</p>';

  $("limits").innerHTML = CATS.map(
    c => `<div class="lim"><label>${esc(c)}</label><input type="number" inputmode="numeric" value="${S.limits[c] || ""}" placeholder="0" onchange="setLimit('${c}',this.value)"></div>`
  ).join("");

  if ($("cashBalance")) $("cashBalance").value = S.cashAtHand || "";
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
      ? "Connect a running Akiba backend URL in Settings for AI."
      : e.message);
  }
  btn.textContent = old;
  btn.disabled = false;
}

$("tAdd").onclick = () => {
  const name = $("tName").value.trim();
  const amount = +$("tAmt").value;
  const cat = $("tCat").value;
  if (!name || !amount) return toast("Enter a name and an amount.");
  S.tx.push({ id: Date.now(), name, amount, cat, date: new Date().toISOString().slice(0, 10) });
  runHackerTransactionAnim(name, amount, cat);
  $("tName").value = "";
  $("tAmt").value = "";
  save();
  toast("Expense logged against cash at hand");
};

let found = [];
$("pGo").onclick = () =>
  busy($("pGo"), "Asking AI…", async () => {
    const q = $("pQ").value.trim();
    if (!q) throw new Error("Type what you want prices for.");
    const t = await ai(
      `You are a price guide for Nakuru, Kenya. Give realistic estimated current retail prices in Kenyan shillings for: ${q}. Reply ONLY with a JSON array, max 12 items: [{"name":"","unit":"","price":0}]`
    );
    found = parse(t);
    showPrices();
  });

function showPrices() {
  $("pList").innerHTML = found
    .map(
      (p, i) => `<li><div>${esc(p.name)}<small>${esc(p.unit)} · estimate</small></div><div>${kes(p.price)} <button type="button" onclick="logPrice(${i})">Log</button></div></li>`
    )
    .join("");
  $("pTotal").textContent = found.length ? "Basket total (estimate): " + kes(found.reduce((a, p) => a + p.price, 0)) : "";
}

window.logPrice = i => {
  const p = found[i];
  S.tx.push({ id: Date.now(), name: p.name, amount: p.price, cat: $("pCat").value, date: new Date().toISOString().slice(0, 10) });
  save();
  toast("Logged against cash at hand");
};

$("cashSave").onclick = () => {
  S.cashAtHand = +$("cashBalance").value || 0;
  save();
  toast("Current balance (cash at hand) updated");
};

$("cashBalance").onchange = e => {
  S.cashAtHand = +e.target.value || 0;
  save();
};

$("income").onchange = e => {
  S.income = +e.target.value || 0;
  save();
};

$("gen").onclick = () =>
  busy($("gen"), "Building budget…", async () => {
    const baseAmount = S.income || S.cashAtHand;
    if (!baseAmount) throw new Error("Enter monthly income or cash at hand first.");
    const t = await ai(
      `Reference amount is KES ${baseAmount}, living in Nakuru, Kenya. About me: ${$("notes").value || "no details"}. Make a realistic monthly budget using exactly these categories: ${CATS.join(", ")}. Limits must add up to at most KES ${baseAmount} and include savings. Reply ONLY with JSON: {"limits":{"Food":0},"tip":"one short sentence"}`
    );
    const d = parse(t);
    CATS.forEach(c => {
      S.limits[c] = Math.round(d.limits[c] || 0);
    });
    save();
    $("genOut").textContent = d.tip || "Limits updated. Edit any limit below.";
  });

$("gSave").onclick = () => {
  S.goal.name = $("gName").value || S.goal.name;
  S.goal.target = +$("gTarget").value || S.goal.target;
  S.goal.saved += +$("gAdd").value || 0;
  $("gAdd").value = "";
  save();
  toast("Goal saved");
};

$("coach").onclick = () =>
  busy($("coach"), "Thinking…", async () => {
    const a = analyse();
    $("coachOut").textContent = await ai(
      `You are Akiba, a practical money coach for someone in Nakuru, Kenya. Judge spending strictly against current cash at hand (KES ${a.cash}), NOT monthly income (KES ${S.income || 0}). Remaining cash: KES ${a.cash - a.total}. Spent by category: ${JSON.stringify(a.by)}. Limits: ${JSON.stringify(S.limits)}. Give 4 short tips in plain text, no markdown.`
    );
  });

$("csv").onclick = () => {
  const rows = [
    "date,name,category,amount",
    ...S.tx.map(t => `${t.date},"${t.name.replace(/"/g, '""')}",${t.cat},${t.amount}`)
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
  a.download = "akiba-expenses.csv";
  a.click();
};

$("saveApiBase").onclick = () => {
  apiBase = ($("apiBase").value || "").trim().replace(/\/+$/, "");
  localStorage.setItem(API_BASE_KEY, apiBase);
  toast(apiBase ? "Saved backend URL" : "Using default same-origin URL");
};

$("prov").onchange = () => {
  activeProvider = $("prov").value;
  localStorage.setItem("akiba_provider", activeProvider);
  toast("Switched AI engine to " + activeProvider.toUpperCase());
};

$("wipe").onclick = () => {
  if (confirm("Erase all your cash balance, budget, and expense data?")) {
    S = EMPTY_DATA();
    save();
    toast("All data erased");
  }
};

document.querySelectorAll("nav button").forEach(b => {
  b.onclick = () => {
    document.querySelectorAll(".tab,nav button").forEach(e => e.classList.remove("on"));
    $(b.dataset.tab).classList.add("on");
    b.classList.add("on");
    scrollTo(0, 0);
  };
});

CATS.forEach(c => {
  $("tCat").add(new Option(c, c));
  $("pCat").add(new Option(c, c));
});
$("prov").value = activeProvider;