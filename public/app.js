// @ts-nocheck
const CATS = ["Food", "Transport", "Rent", "Airtime & Data", "Health", "Fun", "Savings", "Other"];
const $ = id => document.getElementById(id);

const EMPTY_DATA = () => ({
  income: 0,
  tx: [],
  limits: {},
  goal: { name: "", target: 0, saved: 0 }
});

const SAVED_CREDS_KEY = "akiba_saved_creds";
const BIO_CRED_KEY = "akiba_bio_cred_id";

let currentUser = JSON.parse(sessionStorage.getItem("akiba_user") || "null");
let S = JSON.parse(sessionStorage.getItem("akiba_data") || "null") || EMPTY_DATA();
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

// ---------- Local Fallback DB (when running outside Node /api routes) ----------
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
  const r = await fetch(url, {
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

// ---------- Save & Sync ----------
async function save() {
  sessionStorage.setItem("akiba_data", JSON.stringify(S));
  render();
  if (!currentUser) return;

  try {
    await postJSON("/api/sync", { userId: currentUser.id, data: S });
  } catch {
    const db = getLocalDB();
    const idx = db.users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) {
      db.users[idx].data = S;
      setLocalDB(db);
    }
  }
}

// ---------- Digital Movie Intro ----------
window.addEventListener("DOMContentLoaded", () => {
  const statusEl = $("cinemaStatus");
  setTimeout(() => {
    if (statusEl) statusEl.textContent = "[VERIFYING SAFEWORD VAULT...]";
  }, 750);
  setTimeout(() => {
    if (statusEl) statusEl.textContent = "[AKIBA ONLINE.]";
  }, 1650);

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
    }, 650);
  }, 2350);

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
    // ignore storage parse error
  }
}

function persistCredentialsIfRequested(loginId, password) {
  if ($("rememberCreds").checked) {
    localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ loginId, password }));
  } else {
    localStorage.removeItem(SAVED_CREDS_KEY);
  }
}

// ---------- Auth Tabs & Animations ----------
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
  S = data || EMPTY_DATA();
  sessionStorage.setItem("akiba_user", JSON.stringify(currentUser));
  sessionStorage.setItem("akiba_data", JSON.stringify(S));
  const card = document.querySelector(".auth-card");
  card.classList.add("success-exit");
  setTimeout(() => {
    card.classList.remove("success-exit");
    enterApp();
  }, 480);
}

// ---------- Sign Up (with Safeword) ----------
$("signupForm").onsubmit = async e => {
  e.preventDefault();
  const btn = $("btnSignup");
  btn.textContent = "Initializing...";
  btn.disabled = true;

  const username = $("sUser").value.trim();
  const email = $("sEmail").value.trim().toLowerCase();
  const password = $("sPass").value;
  const safeword = $("sSafeword").value.trim();

  if (!safeword) {
    btn.textContent = "Initialize Account";
    btn.disabled = false;
    return triggerAuthError("Please create a safeword for logout protection.");
  }

  try {
    const d = await postJSON("/api/signup", { username, email, password, safeword });
    localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ loginId: username, password }));
    toast("Account & safeword registered.");
    finishAuth(d.user, d.data);
  } catch (err) {
    if (err.isStaticPreview) {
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
        toast("Account created (local mode).");
        finishAuth(
          { id: newUser.id, username: newUser.username, email: newUser.email, hasFingerprint: false },
          newUser.data
        );
      }
    } else {
      triggerAuthError(err.message);
    }
  } finally {
    btn.textContent = "Initialize Account";
    btn.disabled = false;
  }
};

// ---------- Login ----------
$("loginForm").onsubmit = async e => {
  e.preventDefault();
  const btn = $("btnLogin");
  btn.textContent = "Decrypting...";
  btn.disabled = true;

  const loginId = $("lUser").value.trim();
  const password = $("lPass").value;

  try {
    const d = await postJSON("/api/login", { loginId, password });
    persistCredentialsIfRequested(loginId, password);
    finishAuth(d.user, d.data);
  } catch (err) {
    if (err.isStaticPreview) {
      const db = getLocalDB();
      const foundUser = db.users.find(
        u =>
          (u.email === loginId.toLowerCase() || u.username.toLowerCase() === loginId.toLowerCase()) &&
          u.password === password
      );
      if (!foundUser) {
        triggerAuthError("Invalid credentials (local mode).");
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
    btn.textContent = "Access Vault";
    btn.disabled = false;
  }
};

// ---------- Safeword Prompt on Logout ----------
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
    toast("Safeword verified. Locking session...");
    setTimeout(() => location.reload(), 450);
  } catch (err) {
    if (err.isStaticPreview) {
      const db = getLocalDB();
      const u = db.users.find(item => item.id === currentUser?.id);
      if (u && u.safeword === sw.toLowerCase()) {
        $("safewordModal").classList.add("hidden");
        sessionStorage.removeItem("akiba_user");
        sessionStorage.removeItem("akiba_data");
        toast("Safeword verified (local mode).");
        setTimeout(() => location.reload(), 450);
      } else {
        toast("Wrong safeword.");
      }
    } else {
      toast(err.message || "Safeword check failed.");
    }
  }
};

// ---------- WebAuthn Fingerprint / Biometric Support ----------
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
    return toast("Biometrics not supported in this browser/context.");
  }

  try {
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: { name: "Akiba Digital Vault" },
        user: {
          id: new TextEncoder().encode(currentUser.id),
          name: currentUser.email || currentUser.username,
          displayName: currentUser.username
        },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: {
          userVerification: "required"
        },
        timeout: 60000
      }
    });

    const credentialId = bytesToB64(cred.rawId);
    localStorage.setItem(BIO_CRED_KEY, credentialId);

    try {
      await postJSON("/api/biometric/register", { userId: currentUser.id, credentialId });
    } catch {
      const db = getLocalDB();
      const idx = db.users.findIndex(u => u.id === currentUser.id);
      if (idx !== -1) {
        db.users[idx].biometricId = credentialId;
        setLocalDB(db);
      }
    }

    toast("Fingerprint enrolled for @" + currentUser.username);
  } catch (err) {
    toast("Fingerprint setup cancelled or unavailable: " + err.message);
  }
};

$("btnBioLogin").onclick = async () => {
  if (!window.PublicKeyCredential || !navigator.credentials?.get) {
    return triggerAuthError("Biometric login not supported here. Use password.");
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
      toast("Biometric match confirmed.");
      finishAuth(d.user, d.data);
    } catch (err) {
      if (err.isStaticPreview) {
        const db = getLocalDB();
        const foundUser = db.users.find(u => u.biometricId === credentialId);
        if (!foundUser) return triggerAuthError("No local biometric account linked.");
        toast("Biometric match confirmed (local mode).");
        finishAuth(
          { id: foundUser.id, username: foundUser.username, email: foundUser.email, hasFingerprint: true },
          foundUser.data
        );
      } else {
        triggerAuthError(err.message);
      }
    }
  } catch (err) {
    triggerAuthError("Fingerprint scan failed: " + err.message);
  }
};

// ---------- Hacker Dark-Web Expense Tracker ----------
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
    `> INITIATING ENCRYPTED PACKET [${hexHash}]...`,
    `> ROUTING KES ${amount} -> NODE [${cat.toUpperCase()}]...`,
    `> HASHING ITEM "${name.toUpperCase()}" INTO DATABASE...`,
    `> [SUCCESS] BLOCK COMMITTED TO AKIBA LEDGER.`
  ];
  logEl.textContent = "";
  steps.forEach((line, idx) => {
    setTimeout(() => {
      logEl.textContent += (idx > 0 ? "\n" : "") + line;
    }, idx * 220);
  });
}

// ---------- Alerts & Health Score ----------
function spentBy() {
  const m = {};
  monthTx().forEach(t => {
    m[t.cat] = (m[t.cat] || 0) + t.amount;
  });
  return m;
}

function analyse() {
  const by = spentBy();
  const total = Object.values(by).reduce((a, b) => a + b, 0);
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

  if (S.income) {
    const big = monthTx().find(t => t.amount > S.income * 0.3);
    if (big) {
      alerts.push(["bad", `"${big.name}" (${kes(big.amount)}) is over 30% of your income. Was it worth it?`]);
      score -= 10;
    }
    const wants = (by.Fun || 0) + (by.Other || 0);
    if (wants > S.income * 0.25) {
      alerts.push(["warn", "Fun and Other are above 25% of your income. Try trimming wants."]);
      score -= 10;
    }
    if (total > S.income) {
      alerts.push(["bad", "You have spent more than your income this month."]);
      score -= 20;
    }
  } else {
    alerts.push(["warn", "Set your income in the Budget tab so Akiba can protect it."]);
  }

  if (!alerts.length) alerts.push(["ok", "All good. You are within your limits."]);
  return { by, total, alerts, score: Math.max(0, score) };
}

// ---------- Render Screens ----------
function render() {
  const a = analyse();
  $("left").textContent = kes(S.income - a.total);
  $("inc").textContent = kes(S.income);
  $("spent").textContent = kes(a.total);
  $("score").textContent = a.score;
  $("jarFill").style.width = S.income ? Math.max(0, Math.min(100, ((S.income - a.total) / S.income) * 100)) + "%" : "0";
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
        t => `<li><div>${esc(t.name)}<small>${esc(t.cat)} · ${t.date}</small></div><div>${kes(t.amount)} <button class="ghost" onclick="delTx(${t.id})">✕</button></div></li>`
      )
      .join("") || '<p class="hint">Nothing yet.</p>';

  $("limits").innerHTML = CATS.map(
    c => `<div class="lim"><label>${esc(c)}</label><input type="number" inputmode="numeric" value="${S.limits[c] || ""}" placeholder="0" onchange="setLimit('${c}',this.value)"></div>`
  ).join("");
  $("income").value = S.income || "";
}

window.delTx = id => {
  S.tx = S.tx.filter(t => t.id !== id);
  save();
};
window.setLimit = (c, v) => {
  S.limits[c] = +v || 0;
  save();
};

// ---------- AI ----------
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
    toast(e.isStaticPreview ? "Run 'node server.js' to use AI routes." : e.message);
  }
  btn.textContent = old;
  btn.disabled = false;
}

// ---------- Actions ----------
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
  toast("Transaction committed");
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
      (p, i) => `<li><div>${esc(p.name)}<small>${esc(p.unit)} · estimate</small></div><div>${kes(p.price)} <button onclick="logPrice(${i})">Log</button></div></li>`
    )
    .join("");
  $("pTotal").textContent = found.length ? "Basket total (estimate): " + kes(found.reduce((a, p) => a + p.price, 0)) : "";
}

window.logPrice = i => {
  const p = found[i];
  S.tx.push({ id: Date.now(), name: p.name, amount: p.price, cat: $("pCat").value, date: new Date().toISOString().slice(0, 10) });
  save();
  toast("Logged as expense");
};

$("income").onchange = e => {
  S.income = +e.target.value || 0;
  save();
};

$("gen").onclick = () =>
  busy($("gen"), "Building budget…", async () => {
    if (!S.income) throw new Error("Enter your income first.");
    const t = await ai(
      `Monthly income is KES ${S.income}, living in Nakuru, Kenya. About me: ${$("notes").value || "no details"}. Make a realistic monthly budget using exactly these categories: ${CATS.join(", ")}. Limits must add up to at most my income and include savings. Reply ONLY with JSON: {"limits":{"Food":0},"tip":"one short sentence"}`
    );
    const d = parse(t);
    CATS.forEach(c => {
      S.limits[c] = Math.round(d.limits[c] || 0);
    });
    save();
    $("genOut").textContent = d.tip || "Budget ready. Edit any limit below.";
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
      `You are Akiba, a friendly money coach for someone in Nakuru, Kenya. Income KES ${S.income}. Spent this month by category: ${JSON.stringify(a.by)}. Limits: ${JSON.stringify(S.limits)}. Give 4 short, practical tips in simple English. Be honest about overspending. Plain text, no markdown.`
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

$("prov").onchange = () => {
  activeProvider = $("prov").value;
  localStorage.setItem("akiba_provider", activeProvider);
  toast("Switched AI engine to " + activeProvider.toUpperCase());
};

$("wipe").onclick = () => {
  if (confirm("Erase all your budget and expense data?")) {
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