import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import express from "express";
import { loadDb, ready, saveDb } from "./lib/store.js";
import {
  integrationLive,
  listPlants,
  mergeCloudPlant,
  plantFromCloud,
  readFleet,
  readMonthProduction,
  readPlantGeneration,
  refreshCloudPlant,
  rememberDevices,
  validateStation,
} from "./lib/sunray.js";
import { addLog, buildReport, eachDate, ensureOps, isMapped, serialProblem, storeReading } from "./lib/records.js";
import { SLOT_TIMES, enteredKwh, manualEntries, manualFor, maskedPlant, presentReading } from "./lib/manual.js";

const ROLES = {
  admin: ["users", "integration", "import", "plants.write", "reports"],
  operator: ["import", "plants.write", "reports"],
  viewer: ["reports"],
};

const SEED_USERS = [
  { name: "Control room", email: "admin@ularms.local", password: "Admin@123", role: "admin" },
  { name: "Plant operator", email: "operator@ularms.local", password: "Operator@123", role: "operator" },
  { name: "Report viewer", email: "viewer@ularms.local", password: "Viewer@123", role: "viewer" },
];

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function checkPassword(password, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const actual = scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    permissions: ROLES[user.role] || [],
  };
}

const DEFAULT_INTEGRATION = {
  enabled: false,
  baseUrl: "https://openind.hoymiles.com",
  apiKey: "",
  plantPath: "/v2/plant/list/{next}",
  generationPath: "/v2/plant/{sid}/production_today",
  updatedAt: null,
};

function ensureIntegration(db) {
  if (!db.integration) {
    db.integration = { ...DEFAULT_INTEGRATION };
    saveDb(db);
  }
  return db.integration;
}

function publicIntegration(item) {
  const key = String(item.apiKey || "");
  return {
    enabled: Boolean(item.enabled),
    baseUrl: item.baseUrl || "",
    plantPath: item.plantPath || DEFAULT_INTEGRATION.plantPath,
    generationPath: item.generationPath || DEFAULT_INTEGRATION.generationPath,
    hasKey: key.length > 0,
    apiKey: key,
    keyHint: key.length > 4 ? `Saved key ends ${key.slice(-4)}` : key ? "A key is saved" : "",
    updatedAt: item.updatedAt || null,
  };
}

function ensureDb() {
  const db = loadDb();
  ensureIntegration(db);
  if (ensureOps(db)) saveDb(db);
  if (!db.users.length) {
    db.users = SEED_USERS.map((user, index) => ({
      id: `user-${index + 1}`,
      name: user.name,
      email: user.email.toLowerCase(),
      passwordHash: hashPassword(user.password),
      role: user.role,
      active: true,
    }));
    db.plants = [];
    db.sessions = [];
    saveDb(db);
  }
  return db;
}

function auth(req, res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const db = ensureDb();
  const session = db.sessions.find((item) => item.token === token);
  const user = session && db.users.find((item) => item.id === session.userId && item.active);
  if (!user) {
    res.status(401).json({ message: "Sign in required." });
    return;
  }
  req.user = user;
  req.db = db;
  next();
}

function allow(...permissions) {
  return (req, res, next) => {
    const granted = ROLES[req.user.role] || [];
    if (!permissions.some((permission) => granted.includes(permission))) {
      res.status(403).json({ message: "You do not have access to this action." });
      return;
    }
    next();
  };
}

function splitCsv(line) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return [];
  const headers = splitCsv(lines[0]).map((header) => header.toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = splitCsv(line);
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] || ""]));
  });
}

function coordinate(value) {
  const number = Number(String(value ?? "").trim());
  return Number.isFinite(number) ? number : NaN;
}

function serialList(value) {
  const seen = new Set();
  const serials = [];
  for (const part of String(value ?? "").split(/[,;\n\r|]+/)) {
    const serial = part.trim();
    const key = serial.toUpperCase();
    if (!serial || seen.has(key)) continue;
    seen.add(key);
    serials.push(serial);
  }
  return serials;
}

function plantFromRecord(record, sid) {
  const source = record.consumer ? record : null;
  const latitude = coordinate(source ? source.consumer.latitude : (record.latitude ?? record.lat));
  const longitude = coordinate(source ? source.consumer.longitude : (record.longitude ?? record.lng ?? record.long));
  const consumer = source ? { ...record.consumer, latitude, longitude } : {
    consumer_id: record.consumer_id,
    uscno: record.uscno,
    first_name: record.first_name,
    middle_name: record.middle_name || "",
    last_name: record.last_name || "",
    mobile_primary: record.mobile || record.mobile_primary || "",
    address_line1: record.address || record.address_line1 || "",
    address_line2: record.address_line2 || "",
    district_name: record.district || record.district_name || "",
    block_name: record.block || record.block_name || "",
    panchayat_name: record.panchayat || record.panchayat_name || "",
    village_name: record.village || record.village_name || "",
    state: record.state || "Andhra Pradesh",
    pincode: record.pincode || "",
    latitude,
    longitude,
    distribution: record.distribution || record.discom || "",
    cirname: record.cirname || "",
    divname: record.divname || "",
    subname: record.subname || "",
    secname: record.secname || "",
  };
  const installation = source ? { ...record.installation } : {
    installation_id: record.installation_id || randomBytes(8).toString("hex"),
    system_capacity_kw: Number(record.capacity_kw || record.system_capacity_kw || 0),
    panel_count: Number(record.panel_count || 0),
    inverter_capacity_kw: Number(record.inverter_capacity_kw || record.capacity_kw || 0),
    completion_date: record.completion_date || "",
  };
  let materials = source ? record.materials || [] : [];
  if (!source) {
    const modules = serialList(record.module_serial);
    const inverters = serialList(record.inverter_serial);
    if (record.dtu_serial) materials.push({ material_name: "DTU Unit", material_type: "dtu", serial_number: String(record.dtu_serial).trim(), quantity: 1 });
    for (const serial of inverters) materials.push({ material_name: "Microinverter", material_type: "microinverter", serial_number: serial, quantity: 1 });
    if (modules.length === 1) {
      materials.push({ material_name: "PV Module", material_type: "pv_module", serial_number: modules[0], quantity: Number(record.panel_count || 1) });
    } else {
      for (const serial of modules) materials.push({ material_name: "PV Module", material_type: "pv_module", serial_number: serial, quantity: 1 });
    }
    if (!(Number(installation.panel_count) > 0) && modules.length) installation.panel_count = modules.length;
  }
  const dtuMaterial = materials.find((item) => item.material_type === "dtu");
  const inverters = materials.filter((item) => item.material_type === "microinverter").map((item) => ({
    serial_number: item.serial_number,
    status: "online",
    last_seen: null,
  }));
  return {
    sid,
    deviceMode: dtuMaterial ? "pending" : "none",
    registration: { status: "success", message: "Imported", error_code: "" },
    consumer,
    installation,
    materials,
    dtu: dtuMaterial ? { serial_number: dtuMaterial.serial_number, status: "online", last_seen: null } : null,
    inverters,
    baseSummary: record.baseSummary || null,
  };
}

const app = express();
app.use(express.json({ limit: "4mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/auth/login", (req, res) => {
  const db = ensureDb();
  const email = String(req.body.email || "").trim().toLowerCase();
  const user = db.users.find((item) => item.email === email);
  if (!user || !user.active || !checkPassword(String(req.body.password || ""), user.passwordHash)) {
    res.status(401).json({ message: "Email or password is incorrect." });
    return;
  }
  const token = randomBytes(24).toString("hex");
  db.sessions.push({ token, userId: user.id });
  saveDb(db);
  res.json({ token, user: publicUser(user) });
});

app.get("/api/auth/me", auth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.get("/api/users", auth, allow("users"), (req, res) => {
  res.json({ users: req.db.users.map(publicUser) });
});

app.post("/api/users", auth, allow("users"), (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const role = req.body.role;
  if (!name || !email || password.length < 6) {
    res.status(400).json({ message: "Name, email, and a password of at least 6 characters are required." });
    return;
  }
  if (!ROLES[role]) {
    res.status(400).json({ message: "Role must be admin, operator, or viewer." });
    return;
  }
  if (req.db.users.some((item) => item.email === email)) {
    res.status(409).json({ message: "A user with this email already exists." });
    return;
  }
  const user = {
    id: `user-${Date.now()}`,
    name,
    email,
    passwordHash: hashPassword(password),
    role,
    active: true,
  };
  req.db.users.push(user);
  saveDb(req.db);
  res.status(201).json({ user: publicUser(user) });
});

app.patch("/api/users/:id", auth, allow("users"), (req, res) => {
  const user = req.db.users.find((item) => item.id === req.params.id);
  if (!user) {
    res.status(404).json({ message: "User not found." });
    return;
  }
  if (req.body.role && !ROLES[req.body.role]) {
    res.status(400).json({ message: "Role must be admin, operator, or viewer." });
    return;
  }
  if (user.id === req.user.id && (req.body.active === false || (req.body.role && req.body.role !== "admin"))) {
    res.status(400).json({ message: "You cannot remove your own admin access." });
    return;
  }
  if (req.body.role) user.role = req.body.role;
  if (typeof req.body.active === "boolean") user.active = req.body.active;
  if (req.body.name) user.name = String(req.body.name).trim();
  saveDb(req.db);
  res.json({ user: publicUser(user) });
});

function visiblePlants(db) {
  return db.plants;
}

function upsertCloudPlant(db, row) {
  const sid = String(row.sid);
  const index = db.plants.findIndex((plant) => String(plant.sid) === sid || plant.consumer?.consumer_id === `SID-${sid}`);
  if (index === -1) {
    db.plants.push(plantFromCloud(row));
    return true;
  }
  mergeCloudPlant(db.plants[index], row);
  return false;
}

let refreshChain = Promise.resolve();

async function refreshLivePlants(db, options) {
  const run = refreshChain.then(() => refreshLivePlantsNow(db, options));
  refreshChain = run.then(() => undefined, () => undefined);
  return run;
}

function withLatestDb(mutator) {
  const db = loadDb();
  ensureIntegration(db);
  ensureOps(db);
  mutator(db);
  saveDb(db);
  return db;
}

function applyApiReading(plant, date, reading) {
  if (!reading) return;
  if (reading.api?.devicesFetchedAt) plant.devicesFetchedAt = reading.api.devicesFetchedAt;
  rememberDevices(plant, reading);
  if (!reading.ok) return;
  storeReading(plant, date, reading);
  for (const day of reading.history || []) {
    if (!day?.date || day.date === date) continue;
    storeReading(plant, day.date, {
      ok: true,
      summary: { ...reading.summary, total_energy_kwh: day.kwh, peak_power_w: 0, peak_power_time: null },
      series: [],
      dtu: reading.dtu,
      inverters: reading.inverters,
      source: "api",
    });
  }
}

function saveApiReading(sid, date, reading, logEntry) {
  withLatestDb((db) => {
    const plant = db.plants.find((item) => String(item.sid) === String(sid));
    if (plant) applyApiReading(plant, date, reading);
    if (logEntry) addLog(db, logEntry);
  });
}

async function refreshLivePlantsNow(db, { limit = 4, date = todayIST() } = {}) {
  const integration = ensureIntegration(db);
  if (!integrationLive(integration)) return { live: false, listed: 0, synced: 0, failed: 0 };
  const opened = loadDb();
  const listFresh = opened.sync?.plantListAt && Date.now() - Date.parse(opened.sync.plantListAt) < 10 * 60 * 1000 && opened.plants.some((plant) => plant.hoymiles);
  const rows = listFresh ? [] : await listPlants(integration);
  if (rows.length) {
    withLatestDb((latest) => {
      rows.forEach((row) => upsertCloudPlant(latest, row));
      latest.sync.plantListAt = new Date().toISOString();
    });
  }
  const saved = loadDb();
  const stale = saved.plants.filter((plant) => {
    if (!plant.hoymiles) return false;
    const fetched = Date.parse(plant.generation?.[date]?.fetchedAt || "");
    return !fetched || Date.now() - fetched > 15 * 60 * 1000;
  });
  let synced = 0;
  let failed = 0;
  for (const plant of stale.slice(0, limit)) {
    const outcome = await refreshCloudPlant(integration, plant, date, { curve: false, history: true });
    saveApiReading(plant.sid, date, outcome.reading);
    if (outcome.reading.ok) synced += 1;
    else failed += 1;
  }
  return { live: true, listed: rows.length, synced, failed, pending: Math.max(0, stale.length - limit) };
}

app.get("/api/plants", auth, (req, res) => {
  const live = integrationLive(ensureIntegration(req.db));
  res.json({ plants: visiblePlants(req.db), live });
  if (live) refreshLivePlants(req.db, { limit: 0 }).catch(() => {});
});

function sendFailure(res, err) {
  const status = err.status || 502;
  res.status(status).json({ message: err.message || "The plant API call failed.", error_code: err.code || "" });
}

async function postStation(db, plant, { deleting = false } = {}) {
  const integration = ensureIntegration(db);
  const problem = validateStation(plant, { deleting });
  if (problem) {
    const error = new Error(problem);
    error.status = 400;
    throw error;
  }
  if (!deleting) {
    const clash = serialProblem(plant, db.plants);
    if (clash) {
      const error = new Error(clash);
      error.status = 400;
      throw error;
    }
  }
  if (!integrationLive(integration)) return { posted: false };
  return { posted: false };
}

app.post("/api/plants", auth, allow("plants.write"), async (req, res) => {
  try {
    const consumerId = req.body?.consumer?.consumer_id;
    if (!consumerId) {
      res.status(400).json({ message: "consumer.consumer_id is required." });
      return;
    }
    if (req.db.plants.some((item) => item.consumer.consumer_id === consumerId)) {
      res.status(409).json({ message: "This consumer is already registered." });
      return;
    }
    const highest = req.db.plants.reduce((max, item) => Math.max(max, Number(item.sid) || 0), 100);
    const plant = { ...req.body, sid: String(highest + 1) };
    const outcome = await postStation(req.db, plant);
    if (!outcome.posted) {
      plant.registration = {
        status: "stored",
        message: "Stored in KLK Solar. Turn on the API connection to post this plant.",
        error_code: "",
      };
    }
    req.db.plants.unshift(plant);
    saveDb(req.db);
    res.status(201).json({ plant, posted: outcome.posted });
  } catch (err) {
    sendFailure(res, err);
  }
});

app.put("/api/plants/:consumerId", auth, allow("plants.write"), async (req, res) => {
  try {
    const index = req.db.plants.findIndex((item) => item.consumer.consumer_id === req.params.consumerId);
    if (index === -1) {
      res.status(404).json({ message: "Plant not found." });
      return;
    }
    const current = req.db.plants[index];
    const deleting = !Array.isArray(req.body.materials) || req.body.materials.length === 0;
    if (deleting) {
      await postStation(req.db, current, { deleting: true });
      req.db.plants.splice(index, 1);
      saveDb(req.db);
      res.json({ ok: true, deleted: true });
      return;
    }
    const plant = { ...current, ...req.body, sid: current.sid, server_consumer_id: current.server_consumer_id };
    const outcome = await postStation(req.db, plant);
    if (!outcome.posted) {
      plant.registration = {
        ...(plant.registration || {}),
        status: "stored",
        message: "Stored in KLK Solar. Turn on the API connection to post this plant.",
        error_code: plant.registration?.error_code || "",
      };
    }
    req.db.plants[index] = plant;
    saveDb(req.db);
    res.json({ plant, posted: outcome.posted });
  } catch (err) {
    sendFailure(res, err);
  }
});

app.delete("/api/plants/:consumerId", auth, allow("plants.write"), async (req, res) => {
  try {
    const index = req.db.plants.findIndex((item) => item.consumer.consumer_id === req.params.consumerId);
    if (index === -1) {
      res.status(404).json({ message: "Plant not found." });
      return;
    }
    await postStation(req.db, req.db.plants[index], { deleting: true });
    req.db.plants.splice(index, 1);
    saveDb(req.db);
    res.json({ ok: true });
  } catch (err) {
    sendFailure(res, err);
  }
});

app.get("/api/generation", auth, async (req, res) => {
  try {
    const date = String(req.query.date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ message: "date is required as YYYY-MM-DD." });
      return;
    }
    const integration = ensureIntegration(req.db);
    const audience = visiblePlants(req.db);
    const plants = req.user.role === "admin" ? audience : audience.map((plant) => maskedPlant(plant, req.db));
    const fleet = await readFleet(integration, plants, date, { trend: req.query.trend === "1" });
    if (req.user.role === "admin") {
      fleet.plants = fleet.plants.map((row) => {
        const entry = manualFor(req.db, row.consumer_id, fleet.date);
        return entry ? { ...row, manual_energy_kwh: Number(entry.total_energy_kwh) || 0 } : row;
      });
    }
    res.json(fleet);
    if (integrationLive(integration)) refreshLivePlants(req.db, { limit: 1, date }).catch(() => {});
  } catch (err) {
    sendFailure(res, err);
  }
});

function monthPayload(plant, month, today, { live, pending }) {
  const days = monthDates(month).map((date) => ({
    date,
    kwh: date > today ? null : Number(plant.generation?.[date]?.summary?.total_energy_kwh) || 0,
  }));
  const total = days.reduce((sum, day) => sum + (day.kwh || 0), 0);
  const stored = days.some((day) => day.kwh);
  return {
    month,
    live,
    source: stored ? "api" : "register",
    pending,
    total_kwh: Math.round(total * 1000) / 1000,
    days,
  };
}

function rememberMonth(sid, days) {
  withLatestDb((latest) => {
    const target = latest.plants.find((item) => String(item.sid) === String(sid));
    if (!target) return;
    for (const day of days) {
      const previous = target.generation?.[day.date]?.summary || {};
      storeReading(target, day.date, {
        ok: true,
        summary: {
          total_energy_kwh: day.kwh,
          peak_power_w: previous.peak_power_w || 0,
          peak_power_time: previous.peak_power_time || null,
          sunshine_hours: previous.sunshine_hours || 0,
          cuf: previous.cuf || 0,
          performance_ratio: previous.performance_ratio || 0,
        },
        series: previous.peak_power_w ? target.generation?.[day.date]?.series || [] : [],
        source: "api",
      });
    }
  });
}

app.get("/api/plants/:consumerId/generation-month", auth, (req, res) => {
  const month = String(req.query.month || "").trim();
  const today = todayIST();
  if (!/^\d{4}-\d{2}$/.test(month)) {
    res.status(400).json({ message: "month is required as YYYY-MM." });
    return;
  }
  const plant = req.db.plants.find((item) => item.consumer.consumer_id === req.params.consumerId);
  if (!plant) {
    res.status(404).json({ message: "Plant not found." });
    return;
  }
  const integration = ensureIntegration(req.db);
  const live = integrationLive(integration) && Boolean(plant.sid);
  const body = monthPayload(plant, month, today, { live: integrationLive(integration), pending: live });
  const admin = req.user.role === "admin";
  body.days = body.days.map((day) => {
    const entry = manualFor(req.db, plant.consumer.consumer_id, day.date);
    if (!entry) return day;
    const entered = enteredKwh(plant, entry, day.date);
    if (admin) return { ...day, entered_kwh: entered };
    if (day.kwh == null) return day;
    return { ...day, kwh: entered };
  });
  body.total_kwh = Math.round(body.days.reduce((sum, day) => sum + (day.kwh || 0), 0) * 1000) / 1000;
  res.json(body);
  if (!live) return;
  readMonthProduction(integration, plant, month)
    .then((days) => rememberMonth(plant.sid, days))
    .catch(() => {});
});

app.get("/api/plants/:consumerId/generation", auth, async (req, res) => {
  try {
    const date = String(req.query.date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ message: "date is required as YYYY-MM-DD." });
      return;
    }
    const plant = req.db.plants.find((item) => item.consumer.consumer_id === req.params.consumerId);
    if (!plant) {
      res.status(404).json({ message: "Plant not found." });
      return;
    }
    const integration = ensureIntegration(req.db);
    const stored = plant.generation?.[date];
    if (stored?.summary) {
      const age = Date.now() - Date.parse(stored.fetchedAt || 0);
      res.json(presentReading({
        live: integrationLive(integration),
        date,
        ok: true,
        status: "success",
        message: plant.registration?.message || "success",
        error_code: "",
        summary: stored.summary,
        series: stored.series || [],
        dtu: plant.dtu || null,
        inverters: plant.inverters || [],
        deviceMode: plant.deviceMode || "online",
        source: stored.source || "api",
      }, manualFor(req.db, plant.consumer.consumer_id, date), { role: req.user.role, date }));
      if (!(age < 15 * 60 * 1000)) {
        readPlantGeneration(integration, plant, date).then((reading) => {
          saveApiReading(plant.sid, date, reading);
        }).catch(() => {});
      }
      return;
    }
    const reading = await readPlantGeneration(integration, plant, date);
    saveApiReading(plant.sid, date, reading);
    res.json(presentReading({
      live: integrationLive(integration),
      date,
      ...reading,
    }, manualFor(req.db, plant.consumer.consumer_id, date), { role: req.user.role, date }));
  } catch (err) {
    sendFailure(res, err);
  }
});

app.get("/api/integration", auth, allow("integration"), (req, res) => {
  res.json({ integration: publicIntegration(ensureIntegration(req.db)) });
});

app.put("/api/integration", auth, allow("integration"), (req, res) => {
  const current = ensureIntegration(req.db);
  const baseUrl = String(req.body.baseUrl || "").trim().replace(/\/+$/, "");
  const plantPath = String(req.body.plantPath || "").trim();
  const generationPath = String(req.body.generationPath || "").trim();
  const incomingKey = String(req.body.apiKey || "").trim();
  const enabled = Boolean(req.body.enabled);

  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    parsed = null;
  }
  if (!parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
    res.status(400).json({ message: "Base URL must start with https:// or http://." });
    return;
  }
  if (!plantPath.startsWith("/") || !generationPath.startsWith("/")) {
    res.status(400).json({ message: "Both API paths must start with /." });
    return;
  }
  const apiKey = incomingKey || current.apiKey;
  if (enabled && !apiKey) {
    res.status(400).json({ message: "Add the API key before turning the connection on." });
    return;
  }

  req.db.integration = {
    enabled,
    baseUrl,
    apiKey,
    plantPath,
    generationPath,
    updatedAt: new Date().toISOString(),
  };
  saveDb(req.db);
  res.json({ integration: publicIntegration(req.db.integration) });
});

function matchPlant(plants, consumerId) {
  const id = String(consumerId || "").trim();
  const sid = id.replace(/^SID-/i, "");
  if (!sid) return null;
  return plants.find((item) => {
    const plantSid = String(item.sid || "");
    const plantConsumer = String(item.consumer?.consumer_id || "");
    return plantConsumer === id || plantSid === sid || plantConsumer === `SID-${sid}`;
  }) || null;
}

function stationAlreadyHas(station, part) {
  const name = String(station || "").trim().toLowerCase();
  const extra = String(part || "").trim().toLowerCase();
  return Boolean(extra) && name.includes(extra);
}

function usableCoordinate(value) {
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) > 0.01;
}

app.post("/api/plants/import", auth, allow("import"), async (req, res) => {
  let records = [];
  if (Array.isArray(req.body)) records = req.body;
  else if (Array.isArray(req.body.plants)) records = req.body.plants;
  else if (typeof req.body.csv === "string") records = parseCsv(req.body.csv);
  else {
    res.status(400).json({ message: "Send a plants array or csv text." });
    return;
  }

  const errors = [];
  let created = 0;
  let updated = 0;
  let highest = req.db.plants.reduce((max, item) => Math.max(max, Number(item.sid) || 0), 100);

  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    const consumerId = record?.consumer?.consumer_id || record?.consumer_id;
    if (!consumerId) {
      errors.push({ row: index + 1, message: "consumer_id is missing." });
      continue;
    }
    const existing = matchPlant(req.db.plants, consumerId);
    const incoming = plantFromRecord(record, existing?.sid || String(highest + 1));
    const draft = existing
      ? { ...existing, ...incoming, sid: existing.sid, hoymiles: existing.hoymiles, gid: existing.gid, generation: existing.generation, deviceStatus: existing.deviceStatus, lastSyncAt: existing.lastSyncAt, devicesFetchedAt: existing.devicesFetchedAt }
      : incoming;
    if (existing) {
      draft.baseSummary = existing.baseSummary;
      draft.deviceMode = existing.deviceMode || draft.deviceMode;
      draft.dtu = existing.dtu || draft.dtu;
      draft.inverters = existing.inverters?.length ? existing.inverters : draft.inverters;
      draft.registration = existing.registration;
      if (!draft.materials.length) draft.materials = existing.materials;
      draft.consumer = {
        ...existing.consumer,
        ...incoming.consumer,
        consumer_id: existing.hoymiles ? existing.consumer.consumer_id : incoming.consumer.consumer_id,
        first_name: existing.hoymiles && existing.consumer.first_name ? existing.consumer.first_name : incoming.consumer.first_name,
        last_name: stationAlreadyHas(existing.hoymiles ? existing.consumer.first_name : incoming.consumer.first_name, incoming.consumer.last_name) ? "" : incoming.consumer.last_name,
      };
      if (!usableCoordinate(incoming.consumer.latitude) || !usableCoordinate(incoming.consumer.longitude)) {
        draft.consumer.latitude = existing.consumer.latitude;
        draft.consumer.longitude = existing.consumer.longitude;
      }
    }
    const problem = validateStation(draft);
    if (problem) {
      errors.push({ row: index + 1, message: problem });
      continue;
    }
    try {
      const outcome = await postStation(req.db, draft);
      if (!outcome.posted && !existing) {
        draft.registration = {
          status: "stored",
          message: "Stored in KLK Solar. Turn on the API connection to post this plant.",
          error_code: "",
        };
      }
    } catch (err) {
      errors.push({ row: index + 1, message: err.message });
      continue;
    }
    if (existing) {
      const at = req.db.plants.indexOf(existing);
      req.db.plants[at] = draft;
      updated += 1;
    } else {
      highest += 1;
      draft.sid = draft.sid || String(highest);
      req.db.plants.unshift(draft);
      created += 1;
    }
  }

  saveDb(req.db);
  res.json({ created, updated, errors, plants: req.db.plants, posted: integrationLive(ensureIntegration(req.db)) });
});

function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function monthDates(month) {
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const dates = [];
  for (let day = 1; day <= last; day += 1) {
    dates.push(`${month}-${String(day).padStart(2, "0")}`);
  }
  return dates;
}

async function fetchGeneration(db, plant, date, { retryCount = 0 } = {}) {
  const integration = ensureIntegration(db);
  const request = { sid: plant.sid || "", date };
  const reading = await readPlantGeneration(integration, plant, date);
  applyApiReading(plant, date, reading);
  saveApiReading(plant.sid, date, reading, integrationLive(integration) ? {
    consumerId: plant.consumer.consumer_id,
    apiName: "generation",
    status: reading.ok ? "success" : "failed",
    errorCode: reading.error_code,
    message: reading.message,
    retryCount,
    request,
    response: {
      status: reading.status,
      message: reading.message,
      error_code: reading.error_code,
      dtu: reading.dtu,
      inverters: reading.inverters,
      daily_summary: reading.summary,
      points: reading.series?.length || 0,
    },
  } : null);
  return { live: integrationLive(integration), reading };
}

let syncing = false;

async function runSync() {
  if (syncing) return { skipped: true, reason: "A synchronization is already running." };
  syncing = true;
  const date = todayIST();
  withLatestDb((db) => {
    db.sync.running = true;
    db.sync.lastRunAt = new Date().toISOString();
  });
  try {
    const db = loadDb();
    if (!integrationLive(ensureIntegration(db))) {
      withLatestDb((latest) => {
        latest.sync.lastError = "API connection is off. Turn it on to read plants from S-Miles Cloud.";
      });
      return { date, synced: 0, failed: 0, live: false };
    }
    const outcome = await refreshLivePlants(db, { limit: 2, date });
    const synced = outcome.synced || 0;
    const failed = outcome.failed || 0;
    withLatestDb((latest) => {
      latest.sync.lastError = failed
        ? `${failed} generation fetch${failed === 1 ? "" : "es"} failed.`
        : (outcome.pending ? `${outcome.pending} plants still waiting for today's reading.` : "");
      if (synced > 0) latest.sync.lastSuccessAt = new Date().toISOString();
    });
    return { date, synced, failed, pending: outcome.pending || 0, listed: outcome.listed || 0, live: true };
  } finally {
    syncing = false;
    withLatestDb((latest) => {
      latest.sync.running = false;
    });
  }
}

app.get("/api/sync", auth, (req, res) => {
  const sync = ensureOps(req.db) ? req.db.sync : req.db.sync;
  res.json({
    sync,
    live: integrationLive(ensureIntegration(req.db)),
    plants: req.db.plants.map((plant) => ({
      consumerId: plant.consumer.consumer_id,
      name: [plant.consumer.first_name, plant.consumer.last_name].filter(Boolean).join(" "),
      mapped: isMapped(plant),
      sid: plant.sid || "",
      lastSyncAt: plant.lastSyncAt || null,
      dtu: plant.dtu?.status || "",
      errorCode: plant.registration?.error_code || "",
    })),
  });
});

app.put("/api/sync", auth, allow("plants.write"), (req, res) => {
  ensureOps(req.db);
  const minutes = Number(req.body.intervalMinutes);
  req.db.sync.enabled = req.body.enabled !== false;
  if (Number.isFinite(minutes)) req.db.sync.intervalMinutes = Math.min(180, Math.max(15, Math.round(minutes)));
  saveDb(req.db);
  res.json({ sync: req.db.sync });
});

app.post("/api/sync/run", auth, allow("plants.write"), async (req, res) => {
  try {
    const result = await runSync();
    res.json(result);
  } catch (err) {
    sendFailure(res, err);
  }
});

app.post("/api/plants/:consumerId/fetch", auth, allow("plants.write"), async (req, res) => {
  try {
    const date = String(req.body?.date || todayIST());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ message: "date is required as YYYY-MM-DD." });
      return;
    }
    const plant = req.db.plants.find((item) => item.consumer.consumer_id === req.params.consumerId);
    if (!plant) {
      res.status(404).json({ message: "Plant not found." });
      return;
    }
    const outcome = await fetchGeneration(req.db, plant, date);
    res.json({ plant, date, reading: outcome.reading, live: outcome.live });
  } catch (err) {
    sendFailure(res, err);
  }
});

app.get("/api/logs", auth, (req, res) => {
  ensureOps(req.db);
  res.json({ logs: req.db.logs });
});

app.post("/api/logs/:id/retry", auth, allow("plants.write"), async (req, res) => {
  try {
    ensureOps(req.db);
    const log = req.db.logs.find((item) => item.id === req.params.id);
    if (!log) {
      res.status(404).json({ message: "API log not found." });
      return;
    }
    const plant = req.db.plants.find((item) => item.consumer.consumer_id === log.consumerId);
    if (!plant) {
      res.status(404).json({ message: "That consumer is no longer in the register." });
      return;
    }
    if (log.apiName === "generation") {
      const date = log.request?.date || todayIST();
      const outcome = await fetchGeneration(req.db, plant, date, { retryCount: (log.retryCount || 0) + 1 });
      res.json({ ok: Boolean(outcome.reading?.ok), reading: outcome.reading });
      return;
    }
    await postStation(req.db, plant, { deleting: log.apiName === "delete" });
    saveDb(req.db);
    res.json({ ok: true, plant });
  } catch (err) {
    sendFailure(res, err);
  }
});

app.get("/api/reports", auth, (req, res) => {
  const from = String(req.query.from || todayIST());
  const to = String(req.query.to || todayIST());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    res.status(400).json({ message: "from and to are required as YYYY-MM-DD." });
    return;
  }
  const type = String(req.query.type || "plant");
  const audience = visiblePlants(req.db);
  const plants = req.user.role === "admin" ? audience : audience.map((plant) => maskedPlant(plant, req.db));
  res.json({ type, from, to, rows: buildReport(plants, { type, from, to }) });
});

app.get("/api/manual-generation", auth, allow("users"), (req, res) => {
  const consumerId = String(req.query.consumerId || "").trim();
  const from = String(req.query.from || "").trim();
  const to = String(req.query.to || "").trim();
  const entries = manualEntries(req.db).filter((item) => {
    if (consumerId && item.consumerId !== consumerId) return false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(from) && item.date < from) return false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(to) && item.date > to) return false;
    return true;
  });
  if (consumerId && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const plant = req.db.plants.find((item) => item.consumer.consumer_id === consumerId);
    if (!plant) {
      res.status(404).json({ message: "Plant not found." });
      return;
    }
    res.json({
      days: eachDate(from, to).map((date) => ({
        date,
        api_kwh: Number(plant.generation?.[date]?.summary?.total_energy_kwh) || 0,
        entered_kwh: enteredKwh(plant, manualFor(req.db, consumerId, date), date),
      })),
    });
    return;
  }
  const names = new Map(req.db.plants.map((plant) => [plant.consumer.consumer_id, plant.consumer.first_name || plant.consumer.consumer_id]));
  res.json({
    entries: entries
      .map((item) => ({
        id: item.id,
        consumerId: item.consumerId,
        name: names.get(item.consumerId) || item.consumerId,
        date: item.date,
        total_energy_kwh: enteredKwh(req.db.plants.find((plant) => plant.consumer.consumer_id === item.consumerId), item, item.date),
        enteredAt: item.enteredAt,
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)),
  });
});

function findGenerationPlant(plants, token) {
  const id = String(token || "").trim();
  if (!id) return { plant: null, reason: "Plant id is blank." };
  const sid = id.replace(/^SID-/i, "");
  const matches = plants.filter((plant) => {
    const consumerId = String(plant.consumer?.consumer_id || "");
    return consumerId === id
      || consumerId.toLowerCase() === `sid-${sid}`.toLowerCase()
      || String(plant.sid) === sid
      || String(plant.consumer?.uscno || "") === id;
  });
  if (matches.length === 1) return { plant: matches[0] };
  if (matches.length > 1) return { plant: null, reason: `${id} matches more than one plant.` };
  return { plant: null, reason: `No plant found for ${id}.` };
}

function slotsEnergy(slots) {
  return Math.round(SLOT_TIMES.reduce((sum, time) => {
    const powerKw = Number(slots?.[time]);
    return sum + (Number.isFinite(powerKw) ? powerKw * 0.25 : 0);
  }, 0) * 1000) / 1000;
}

function writeManualDays(db, userId, items) {
  if (!Array.isArray(db.manualGeneration)) db.manualGeneration = [];
  let saved = 0;
  let cleared = 0;
  for (const item of items) {
    const index = db.manualGeneration.findIndex((entry) => entry.consumerId === item.consumerId && entry.date === item.date);
    const existing = index >= 0 ? db.manualGeneration[index] : null;
    if (item.slots) {
      const record = {
        id: existing?.id || `mg-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        consumerId: item.consumerId,
        date: item.date,
        total_energy_kwh: slotsEnergy(item.slots),
        slots: item.slots,
        enteredBy: userId,
        enteredAt: new Date().toISOString(),
      };
      if (index >= 0) db.manualGeneration[index] = record;
      else db.manualGeneration.push(record);
      saved += 1;
      continue;
    }
    if (item.total_energy_kwh == null || item.total_energy_kwh === "") {
      if (index >= 0) {
        db.manualGeneration.splice(index, 1);
        cleared += 1;
      }
      continue;
    }
    const nextTotal = Math.round(Number(item.total_energy_kwh) * 1000) / 1000;
    if (existing?.slots) {
      const plant = db.plants.find((entry) => entry.consumer?.consumer_id === item.consumerId);
      const current = enteredKwh(plant, existing, item.date);
      if (Math.abs(current - nextTotal) < 0.001) {
        existing.enteredAt = new Date().toISOString();
        existing.enteredBy = userId;
        existing.total_energy_kwh = current;
        saved += 1;
        continue;
      }
    }
    const record = {
      id: existing?.id || `mg-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      consumerId: item.consumerId,
      date: item.date,
      total_energy_kwh: nextTotal,
      enteredBy: userId,
      enteredAt: new Date().toISOString(),
    };
    if (index >= 0) db.manualGeneration[index] = record;
    else db.manualGeneration.push(record);
    saved += 1;
  }
  return { saved, cleared };
}

app.get("/api/manual-generation/sheet", auth, allow("users"), (req, res) => {
  const from = String(req.query.from || "").trim();
  const to = String(req.query.to || from).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    res.status(400).json({ message: "Choose a from and to date." });
    return;
  }
  const dates = eachDate(from, to);
  let plants = req.db.plants;
  const consumerId = String(req.query.consumerId || "").trim();
  if (consumerId) {
    const found = findGenerationPlant(plants, consumerId);
    if (!found.plant) {
      res.status(404).json({ message: found.reason });
      return;
    }
    plants = [found.plant];
  }
  if (plants.length * dates.length > 8000) {
    res.status(400).json({ message: "That range covers more than 8000 plant-days. Shorten the dates or choose one plant." });
    return;
  }
  const rows = [];
  for (const plant of plants) {
    for (const date of dates) {
      const entry = manualFor(req.db, plant.consumer.consumer_id, date);
      const apiSeries = plant.generation?.[date]?.series || [];
      const points = {};
      if (entry?.slots) {
        for (const time of SLOT_TIMES) {
          if (entry.slots[time] == null) continue;
          points[time] = entry.slots[time];
        }
      }
      for (const point of apiSeries) {
        const time = String(point.timestamp || "").slice(11, 16);
        if (!SLOT_TIMES.includes(time) || points[time] != null) continue;
        points[time] = Math.round(Number(point.power_w) || 0) / 1000;
      }
      rows.push({
        consumer_id: plant.consumer.consumer_id,
        date,
        points,
      });
    }
  }
  res.json({ slots: SLOT_TIMES, rows });
});

app.post("/api/manual-generation/import", auth, allow("users"), (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rows.length) {
    res.status(400).json({ message: "The sheet has no generation rows." });
    return;
  }
  if (rows.length > 8000) {
    res.status(400).json({ message: "One file can hold up to 8000 plant-days." });
    return;
  }
  const accepted = [];
  const errors = [];
  rows.forEach((row, index) => {
    const line = Number(row.row) || index + 2;
    const plantToken = String(row.plant || row.consumer_id || "").trim();
    const date = String(row.date || "").trim().slice(0, 10);
    const hasSlots = row.slots && typeof row.slots === "object" && Object.keys(row.slots).length > 0;
    const raw = row.kwh ?? row.generation_kwh;
    if (!hasSlots && (raw === "" || raw == null)) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push({ row: line, message: "Date must be YYYY-MM-DD." });
      return;
    }
    const found = findGenerationPlant(req.db.plants, plantToken);
    if (!found.plant) {
      errors.push({ row: line, message: found.reason });
      return;
    }
    if (hasSlots) {
      const slots = {};
      let invalid = false;
      for (const [time, cell] of Object.entries(row.slots)) {
        if (!SLOT_TIMES.includes(time)) {
          errors.push({ row: line, message: `${time} is outside 06:00 to 18:30.` });
          invalid = true;
          break;
        }
        if (cell === "" || cell == null) continue;
        const powerKw = Number(cell);
        if (!Number.isFinite(powerKw) || powerKw < 0 || powerKw > 10000) {
          errors.push({ row: line, message: `${time} must be power in kW, from 0 upward.` });
          invalid = true;
          break;
        }
        slots[time] = Math.round(powerKw * 1000) / 1000;
      }
      if (invalid || !Object.keys(slots).length) return;
      accepted.push({
        consumerId: found.plant.consumer.consumer_id,
        date,
        slots,
      });
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 100000) {
      errors.push({ row: line, message: "Generation must be a kWh figure from 0 upward." });
      return;
    }
    accepted.push({
      consumerId: found.plant.consumer.consumer_id,
      date,
      total_energy_kwh: value,
    });
  });
  const plants = new Set(accepted.map((item) => item.consumerId));
  let saved = 0;
  let cleared = 0;
  if (accepted.length) {
    withLatestDb((latest) => {
      const written = writeManualDays(latest, req.user.id, accepted);
      saved = written.saved;
      cleared = written.cleared;
    });
  }
  res.json({ saved, cleared, plants: plants.size, errors });
});

app.put("/api/manual-generation", auth, allow("users"), (req, res) => {
  const consumerId = String(req.body.consumerId || "").trim();
  const days = Array.isArray(req.body.days) ? req.body.days.slice(0, 31) : [];
  if (!consumerId || !days.length) {
    res.status(400).json({ message: "Choose a plant and at least one day." });
    return;
  }
  if (!req.db.plants.some((item) => item.consumer.consumer_id === consumerId)) {
    res.status(404).json({ message: "Plant not found." });
    return;
  }
  for (const day of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ""))) {
      res.status(400).json({ message: "Each day needs a date as YYYY-MM-DD." });
      return;
    }
    if (day.total_energy_kwh == null || day.total_energy_kwh === "") continue;
    const value = Number(day.total_energy_kwh);
    if (!Number.isFinite(value) || value < 0 || value > 100000) {
      res.status(400).json({ message: "Generation must be a kWh figure from 0 upward." });
      return;
    }
  }
  withLatestDb((latest) => {
    writeManualDays(latest, req.user.id, days.map((day) => ({
      consumerId,
      date: day.date,
      total_energy_kwh: day.total_energy_kwh,
    })));
  });
  res.json({ ok: true });
});

const port = process.env.PORT || 4002;

function startSchedules() {
  setTimeout(() => {
    refreshLivePlants(ensureDb(), { limit: 0 }).catch((err) => {
      console.error("Plant list sync failed", err.message);
    });
  }, 1000);

  setInterval(() => {
    const db = ensureDb();
    if (!db.sync?.enabled || syncing) return;
    const live = integrationLive(ensureIntegration(db));
    const today = todayIST();
    const stale = live && db.plants.some((plant) => {
      if (!plant.hoymiles) return false;
      const fetched = Date.parse(plant.generation?.[today]?.fetchedAt || "");
      return !fetched || Date.now() - fetched > 15 * 60 * 1000;
    });
    const wait = stale ? 60 * 1000 : (Number(db.sync.intervalMinutes) || 30) * 60 * 1000;
    const last = db.sync.lastRunAt ? Date.parse(db.sync.lastRunAt) : 0;
    if (!stale && Date.now() - last < wait) return;
    if (stale && Date.now() - last < 60 * 1000) return;
    runSync().catch((err) => {
      console.error("Generation sync failed", err.message);
    });
  }, 60 * 1000);
}

ready.then(() => {
  ensureDb();
  app.listen(port, () => {
    console.log(`KLK Solar API listening on http://127.0.0.1:${port}`);
  });
  startSchedules();
}).catch((err) => {
  console.error("Database failed to open", err);
  process.exit(1);
});
