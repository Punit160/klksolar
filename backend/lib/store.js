import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const jsonFile = join(root, "data/db.json");

function loadEnvFile() {
  const envFile = join(root, ".env");
  if (!existsSync(envFile)) return;
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile();
if (!process.env.DATABASE_URL?.startsWith("mysql://")) {
  console.error("Set DATABASE_URL to a MySQL connection string in backend/.env");
  process.exit(1);
}

const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();

const DEFAULT_INTEGRATION = {
  enabled: false,
  baseUrl: "https://openind.hoymiles.com",
  apiKey: "",
  plantPath: "/v2/plant/list/{next}",
  generationPath: "/v2/plant/{sid}/production_today",
  updatedAt: null,
};

const DEFAULT_SYNC = {
  enabled: true,
  intervalMinutes: 30,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: "",
  running: false,
};

let memory = null;
let timer = null;
let chain = Promise.resolve();

function emptyDb() {
  return {
    users: [],
    plants: [],
    sessions: [],
    logs: [],
    manualGeneration: [],
    integration: { ...DEFAULT_INTEGRATION },
    sync: { ...DEFAULT_SYNC },
  };
}

function readJsonFile() {
  if (!existsSync(jsonFile)) return null;
  const db = JSON.parse(readFileSync(jsonFile, "utf8"));
  if (db.sync) db.sync.running = false;
  if (!Array.isArray(db.logs)) db.logs = [];
  if (!Array.isArray(db.manualGeneration)) db.manualGeneration = [];
  if (!db.integration) db.integration = { ...DEFAULT_INTEGRATION };
  if (!db.sync) db.sync = { ...DEFAULT_SYNC };
  return db;
}

function plantRow(plant) {
  const sid = String(plant.sid || "");
  const consumerId = plant.consumer?.consumer_id || (sid ? `SID-${sid}` : "");
  if (!sid || !consumerId) return null;
  return { sid, consumerId, document: plant };
}

function manualRow(entry) {
  if (!entry?.consumerId || !entry?.date) return null;
  return { consumerId: entry.consumerId, date: entry.date, document: entry };
}

async function writeSnapshot(db) {
  const users = db.users || [];
  const sessions = (db.sessions || []).filter((item) => users.some((user) => user.id === item.userId));
  const plants = (db.plants || []).map(plantRow).filter(Boolean);
  const logs = (db.logs || []).filter((item) => item?.id).slice(0, 400);
  const manuals = (db.manualGeneration || []).map(manualRow).filter(Boolean);

  await prisma.$transaction(async (tx) => {
    await tx.session.deleteMany();
    await tx.user.deleteMany();
    await tx.plant.deleteMany();
    await tx.apiLog.deleteMany();
    await tx.manualGeneration.deleteMany();

    if (users.length) {
      await tx.user.createMany({
        data: users.map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          passwordHash: user.passwordHash,
          role: user.role,
          active: user.active !== false,
        })),
      });
    }
    if (sessions.length) {
      await tx.session.createMany({
        data: sessions.map((item) => ({ token: item.token, userId: item.userId })),
      });
    }
    for (let index = 0; index < plants.length; index += 50) {
      await tx.plant.createMany({ data: plants.slice(index, index + 50) });
    }
    if (logs.length) {
      await tx.apiLog.createMany({
        data: logs.map((item) => ({ id: item.id, document: item })),
      });
    }
    if (manuals.length) {
      await tx.manualGeneration.createMany({ data: manuals });
    }
    await tx.appState.upsert({
      where: { id: "app" },
      create: {
        id: "app",
        integration: db.integration || { ...DEFAULT_INTEGRATION },
        syncState: db.sync || { ...DEFAULT_SYNC },
      },
      update: {
        integration: db.integration || { ...DEFAULT_INTEGRATION },
        syncState: db.sync || { ...DEFAULT_SYNC },
      },
    });
  }, { maxWait: 20000, timeout: 120000 });
}

function enqueue() {
  const snapshot = memory;
  chain = chain.then(() => writeSnapshot(snapshot)).catch((err) => {
    console.error("Database save failed", err.message);
  });
  return chain;
}

export function loadDb() {
  if (!memory) throw new Error("Database is not ready.");
  return memory;
}

export function saveDb(db) {
  memory = db;
  clearTimeout(timer);
  timer = setTimeout(() => {
    void enqueue();
  }, 1000);
}

async function ensureSchema() {
  try {
    await prisma.user.count();
  } catch (err) {
    const missing = err.code === "P2021" || /does not exist/i.test(err.message || "");
    if (!missing) throw err;
    execFileSync(join(root, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate"], {
      cwd: root,
      env: process.env,
      stdio: "inherit",
    });
  }
}

async function hydrate() {
  mkdirSync(dirname(jsonFile), { recursive: true });
  await ensureSchema();
  const users = await prisma.user.count();
  if (users === 0) {
    memory = readJsonFile() || emptyDb();
    await enqueue();
    return;
  }
  const [userRows, sessionRows, plantRows, logRows, manualRows, state] = await Promise.all([
    prisma.user.findMany(),
    prisma.session.findMany(),
    prisma.plant.findMany(),
    prisma.apiLog.findMany(),
    prisma.manualGeneration.findMany(),
    prisma.appState.findUnique({ where: { id: "app" } }),
  ]);
  const sync = state?.syncState || { ...DEFAULT_SYNC };
  sync.running = false;
  memory = {
    users: userRows.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      passwordHash: user.passwordHash,
      role: user.role,
      active: user.active,
    })),
    sessions: sessionRows.map((item) => ({ token: item.token, userId: item.userId })),
    plants: plantRows.map((item) => item.document),
    logs: logRows.map((item) => item.document),
    manualGeneration: manualRows.map((item) => item.document),
    integration: state?.integration || { ...DEFAULT_INTEGRATION },
    sync,
  };
}

export const ready = hydrate();
