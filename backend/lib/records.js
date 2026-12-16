import { daySummary } from "./localGeneration.js";

const SERIAL = /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/;

export function plantLabel(consumer = {}) {
  const first = String(consumer.first_name || "").trim();
  const last = String(consumer.last_name || "").trim();
  if (last && first.toLowerCase().includes(last.toLowerCase())) return first;
  return [first, last].filter(Boolean).join(" ");
}

export function ensureOps(db) {
  let changed = false;
  if (!Array.isArray(db.logs)) {
    db.logs = [];
    changed = true;
  }
  if (!db.sync) {
    db.sync = {
      enabled: true,
      intervalMinutes: 30,
      lastRunAt: null,
      lastSuccessAt: null,
      lastError: "",
      running: false,
    };
    changed = true;
  }
  if (!db.sync.nbpdcl) {
    db.sync.nbpdcl = {
      enabled: false,
      time: "19:00",
      lastRunOn: "",
      lastRunAt: null,
      lastMessage: "",
      lastError: "",
      running: false,
    };
    changed = true;
  }
  return changed;
}

export function isMapped(plant) {
  if (plant.postedAt) return true;
  const registration = plant.registration || {};
  return Boolean(plant.sid) && registration.status === "success" && registration.message === "success" && !registration.error_code;
}

export function districtName(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (all, lead, letter) => `${lead}${letter.toUpperCase()}`);
}

export function placeName(plant, level) {
  const consumer = plant.consumer || {};
  if (level === "district") return districtName(consumer.district_name) || "Not set";
  if (level === "block") return consumer.block_name || consumer.divname || "Not set";
  if (level === "panchayat") return consumer.panchayat_name || consumer.subname || "Not set";
  if (level === "village") {
    const village = String(consumer.village_name || "").trim();
    if (village && !/^\d+$/.test(village)) return village;
    const match = String(consumer.address_line1 || "").match(/VILL-([^,]+)/i);
    return match ? match[1].trim() : (village || consumer.secname || "Not set");
  }
  return "Not set";
}

export function serialProblem(plant, plants = []) {
  const materials = Array.isArray(plant.materials) ? plant.materials : [];
  const seen = new Set();
  for (const item of materials) {
    const serial = String(item.serial_number || "").trim();
    if (!SERIAL.test(serial)) return `DEV_SN_ERROR: Serial number format error${serial ? ` (${serial})` : ""}.`;
    const key = `${item.material_type}:${serial.toUpperCase()}`;
    if (seen.has(key)) return `DEV_SN_ERROR: Serial number ${serial} is repeated on this plant.`;
    seen.add(key);
  }
  const consumerId = plant.consumer?.consumer_id;
  for (const other of plants) {
    if (other.consumer?.consumer_id === consumerId) continue;
    for (const item of materials) {
      if (item.material_type !== "dtu" && item.material_type !== "microinverter") continue;
      const clash = (other.materials || []).find((row) => row.material_type === item.material_type && String(row.serial_number || "").toUpperCase() === String(item.serial_number || "").toUpperCase());
      if (!clash) continue;
      if (item.material_type === "dtu") return "DTU_EXIST: The DTU already exists.";
      return "MI_EXIST: The microinverter already exists.";
    }
  }
  return "";
}

export function storeReading(plant, date, reading) {
  if (!reading?.ok || !reading.summary) return false;
  plant.generation = plant.generation || {};
  const previous = plant.generation[date]?.series || [];
  const byTime = new Map(previous.map((point) => [point.timestamp, point]));
  for (const point of reading.series || []) {
    if (!point?.timestamp) continue;
    byTime.set(point.timestamp, {
      timestamp: point.timestamp,
      power_w: Number(point.power_w) || 0,
      energy_kwh: Number(point.energy_kwh) || 0,
    });
  }
  plant.generation[date] = {
    fetchedAt: new Date().toISOString(),
    summary: reading.summary,
    series: [...byTime.values()].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))),
    source: reading.source || "",
  };
  if (reading.api) {
    plant.api = plant.api || {};
    plant.api.updatedAt = plant.generation[date].fetchedAt;
    if (reading.api.gpw) plant.api.gpw = reading.api.gpw;
    if (reading.api.devices) plant.api.devices = reading.api.devices;
    if (reading.api.devicesFetchedAt) plant.devicesFetchedAt = reading.api.devicesFetchedAt;
  }
  if ("dtu" in reading || "inverters" in reading) {
    plant.deviceStatus = {
      updatedAt: plant.generation[date].fetchedAt,
      dtu: reading.dtu || null,
      inverters: reading.inverters || [],
    };
  }
  plant.lastSyncAt = plant.generation[date].fetchedAt;
  return true;
}

export function summaryForDate(plant, date) {
  return plant.generation?.[date]?.summary || daySummary(plant, date);
}

export function addLog(db, entry) {
  const now = new Date().toISOString();
  const log = {
    id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    consumerId: entry.consumerId || "",
    apiName: entry.apiName,
    requestedAt: now,
    status: entry.status,
    errorCode: entry.errorCode || "",
    message: entry.message || "",
    retryCount: entry.retryCount || 0,
    request: entry.request || null,
    response: entry.response || null,
    lastSuccessAt: entry.status === "success" ? now : null,
  };
  db.logs.unshift(log);
  if (db.logs.length > 400) db.logs.length = 400;
  return log;
}

export function eachDate(from, to) {
  const dates = [];
  let cursor = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(`${to}T00:00:00+05:30`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) return dates;
  while (cursor.getTime() <= end.getTime() && dates.length < 62) {
    dates.push(cursor.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
  }
  return dates;
}

export function buildReport(plants, { type, from, to }) {
  const dates = eachDate(from, to);
  const plantRows = plants.map((plant) => {
    const days = dates.map((date) => ({ date, summary: summaryForDate(plant, date) }));
    const energy = days.reduce((sum, day) => sum + (day.summary.total_energy_kwh || 0), 0);
    const peak = days.reduce((max, day) => Math.max(max, day.summary.peak_power_w || 0), 0);
    const sunshine = days.reduce((sum, day) => sum + (day.summary.sunshine_hours || 0), 0);
    const capacity = Number(plant.installation?.system_capacity_kw) || 0;
    const cuf = sunshine > 0 && capacity > 0 ? Math.round((energy / (capacity * sunshine)) * 10000) / 100 : 0;
    return { plant, days, energy, peak, sunshine, capacity, cuf };
  });

  if (type === "date") {
    return dates.map((date) => ({
      label: date,
      plants: plants.length,
      capacity: plantRows.reduce((sum, row) => sum + row.capacity, 0),
      energy: plantRows.reduce((sum, row) => sum + (row.days.find((day) => day.date === date)?.summary.total_energy_kwh || 0), 0),
    }));
  }

  if (type === "month") {
    const months = new Map();
    for (const row of plantRows) {
      for (const day of row.days) {
        const key = day.date.slice(0, 7);
        const bucket = months.get(key) || { label: key, plants: new Set(), capacity: 0, energy: 0 };
        bucket.plants.add(row.plant.consumer.consumer_id);
        bucket.energy += day.summary.total_energy_kwh || 0;
        months.set(key, bucket);
      }
    }
    return [...months.values()].map((bucket) => ({
      label: bucket.label,
      plants: bucket.plants.size,
      capacity: plantRows.reduce((sum, row) => sum + row.capacity, 0),
      energy: Math.round(bucket.energy * 1000) / 1000,
    }));
  }

  if (type === "district" || type === "block" || type === "panchayat" || type === "village") {
    const groups = new Map();
    for (const row of plantRows) {
      const label = placeName(row.plant, type);
      const bucket = groups.get(label) || { label, plants: 0, capacity: 0, energy: 0, cuf: 0, cufCount: 0 };
      bucket.plants += 1;
      bucket.capacity += row.capacity;
      bucket.energy += row.energy;
      if (row.cuf > 0) {
        bucket.cuf += row.cuf;
        bucket.cufCount += 1;
      }
      groups.set(label, bucket);
    }
    return [...groups.values()]
      .map((bucket) => ({
        label: bucket.label,
        plants: bucket.plants,
        capacity: Math.round(bucket.capacity * 100) / 100,
        energy: Math.round(bucket.energy * 1000) / 1000,
        cuf: bucket.cufCount ? Math.round((bucket.cuf / bucket.cufCount) * 100) / 100 : 0,
      }))
      .sort((a, b) => b.energy - a.energy);
  }

  if (type === "offline") {
    return plants
      .filter((plant) => plant.dtu?.status === "offline" || ["offline", "none", "error", "pending"].includes(plant.deviceMode))
      .map((plant) => ({
        consumerId: plant.consumer.consumer_id,
        name: plantLabel(plant.consumer),
        district: districtName(plant.consumer.district_name),
        capacity: plant.installation?.system_capacity_kw || 0,
        dtu: plant.dtu?.status || "not linked",
        inverter: (plant.inverters || []).some((item) => item.status === "online") ? "online" : "offline",
        errorCode: plant.registration?.error_code || "",
      }));
  }

  return plantRows
    .map((row) => ({
      consumerId: row.plant.consumer.consumer_id,
      name: plantLabel(row.plant.consumer),
      district: placeName(row.plant, "district"),
      capacity: row.capacity,
      energy: Math.round(row.energy * 1000) / 1000,
      peak: Math.round(row.peak * 100) / 100,
      sunshine: Math.round(row.sunshine * 10) / 10,
      cuf: row.cuf,
      mapped: isMapped(row.plant),
    }))
    .sort((a, b) => b.energy - a.energy);
}
