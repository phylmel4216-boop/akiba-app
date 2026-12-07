// @ts-nocheck
import http from "http";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
const DB_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DB_DIR, "database.json");

// =========================================================================
// 🔑 API KEYS (Read from environment variables when deployed/pushed)
// =========================================================================
const API_KEYS = {
  gemini: process.env.GEMINI_API_KEY || "",
  claude: process.env.CLAUDE_API_KEY || "",
  openai: process.env.OPENAI_API_KEY || ""
};

const DEFAULT_PROVIDER = "gemini";
// =========================================================================

const MODELS = {
  gemini: "gemini-2.5-flash",
  claude: "claude-sonnet-5-5",
  openai: "gpt-4o-mini"
};

if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({ users: [] }, null, 2));
}

function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { users: [] };
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function hashSecret(secret, salt) {
  return crypto.createHash("sha256").update(`${salt}:${secret}`).digest("hex");
}

function defaultUserData() {
  return {
    cashAtHand: 0,
    income: 0,
    tx: [],
    limits: {},
    goal: { name: "", target: 0, saved: 0 }
  };
}

function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    hasFingerprint: Boolean(u.biometric)
  };
}

const providers = {
  async gemini(key, prompt) {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODELS.gemini}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      }
    );
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || "Gemini API error");
    return d.candidates[0].content.parts[0].text;
  },
  async claude(key, prompt) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: MODELS.claude,
        max_tokens: 1500,
        messages: [{ role: "user", content: prompt }]
      })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || "Claude API error");
    return d.content[0].text;
  },
  async openai(key, prompt) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key
      },
      body: JSON.stringify({
        model: MODELS.openai,
        messages: [{ role: "user", content: prompt }]
      })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || "OpenAI API error");
    return d.choices[0].message.content;
  }
};

const TYPES = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON payload"));
      }
    });
  });
}

http.createServer(async (req, res) => {
  const send = (code, obj) => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end(JSON.stringify(obj));
  };

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    return res.end();
  }

  if (req.method === "POST" && req.url === "/api/signup") {
    try {
      const { username, email, password, safeword } = await parseBody(req);
      if (!username || !email || !password || !safeword) {
        return send(400, { error: "Username, email, password, and safeword are required" });
      }

      const db = readDB();
      const exists = db.users.find(
        u =>
          u.email.toLowerCase() === email.trim().toLowerCase() ||
          u.username.toLowerCase() === username.trim().toLowerCase()
      );
      if (exists) return send(400, { error: "Username or Email already exists" });

      const salt = crypto.randomBytes(16).toString("hex");
      const newUser = {
        id: crypto.randomUUID(),
        username: username.trim(),
        email: email.trim().toLowerCase(),
        salt,
        passwordHash: hashSecret(password, salt),
        safewordHash: hashSecret(safeword.trim().toLowerCase(), salt),
        biometric: null,
        data: defaultUserData()
      };

      db.users.push(newUser);
      writeDB(db);
      return send(200, { user: publicUser(newUser), data: newUser.data });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  if (req.method === "POST" && req.url === "/api/login") {
    try {
      const { loginId, password } = await parseBody(req);
      if (!loginId || !password) return send(400, { error: "Enter username/email and password" });

      const db = readDB();
      const idLower = loginId.trim().toLowerCase();
      const user = db.users.find(
        u =>
          (u.email.toLowerCase() === idLower || u.username.toLowerCase() === idLower) &&
          u.passwordHash === hashSecret(password, u.salt)
      );
      if (!user) return send(401, { error: "Invalid credentials. Access denied." });

      const mergedData = { ...defaultUserData(), ...(user.data || {}) };
      if (!mergedData.cashAtHand && mergedData.income) {
        mergedData.cashAtHand = mergedData.income;
      }
      return send(200, { user: publicUser(user), data: mergedData });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  if (req.method === "POST" && req.url === "/api/verify-safeword") {
    try {
      const { userId, safeword } = await parseBody(req);
      if (!userId || !safeword) return send(400, { error: "Safeword is required" });

      const db = readDB();
      const user = db.users.find(u => u.id === userId);
      if (!user) return send(404, { error: "User not found" });

      const valid = user.safewordHash === hashSecret(safeword.trim().toLowerCase(), user.salt);
      if (!valid) return send(401, { error: "Incorrect safeword" });

      return send(200, { ok: true });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  if (req.method === "POST" && req.url === "/api/biometric/register") {
    try {
      const { userId, credentialId } = await parseBody(req);
      if (!userId || !credentialId) return send(400, { error: "Missing biometric credential" });

      const db = readDB();
      const idx = db.users.findIndex(u => u.id === userId);
      if (idx === -1) return send(404, { error: "User not found" });

      db.users[idx].biometric = { credentialId, enrolledAt: new Date().toISOString() };
      writeDB(db);
      return send(200, { ok: true, user: publicUser(db.users[idx]) });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  if (req.method === "POST" && req.url === "/api/biometric/login") {
    try {
      const { credentialId, loginId } = await parseBody(req);
      const db = readDB();
      let user = null;

      if (credentialId) {
        user = db.users.find(u => u.biometric?.credentialId === credentialId);
      } else if (loginId) {
        const idLower = loginId.trim().toLowerCase();
        user = db.users.find(
          u => (u.email.toLowerCase() === idLower || u.username.toLowerCase() === idLower) && u.biometric
        );
      }

      if (!user) return send(401, { error: "No matching fingerprint profile found" });
      const mergedData = { ...defaultUserData(), ...(user.data || {}) };
      if (!mergedData.cashAtHand && mergedData.income) {
        mergedData.cashAtHand = mergedData.income;
      }
      return send(200, { user: publicUser(user), data: mergedData });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  if (req.method === "POST" && req.url === "/api/sync") {
    try {
      const { userId, data } = await parseBody(req);
      if (!userId || !data) return send(400, { error: "Missing userId or data" });

      const db = readDB();
      const idx = db.users.findIndex(u => u.id === userId);
      if (idx === -1) return send(404, { error: "User not found in database" });

      db.users[idx].data = { ...defaultUserData(), ...data };
      writeDB(db);
      return send(200, { ok: true });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  if (req.method === "POST" && req.url === "/api/ai") {
    try {
      const { provider, prompt } = await parseBody(req);
      const activeProvider = provider || DEFAULT_PROVIDER;
      const key = API_KEYS[activeProvider];

      if (!providers[activeProvider]) return send(400, { error: "Unknown AI provider" });
      if (!key) {
        return send(400, { error: `Set ${activeProvider.toUpperCase()}_API_KEY in your environment first.` });
      }

      const text = await providers[activeProvider](key, prompt);
      return send(200, { text });
    } catch (e) {
      return send(500, { error: e.message });
    }
  }

  const cleanUrl = req.url === "/" ? "index.html" : req.url.split("?")[0];
  const file = path.normalize(path.join(PUBLIC, cleanUrl));
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403);
    return res.end();
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "File not found!" }));
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Akiba Server running at http://localhost:${PORT}`));
