import { daySummary, emptySummary, localReading, registerDates } from "./localGeneration.js";

const MATERIAL_TYPES = new Set(["pv_module", "microinverter", "dtu", "M2M SIM Card"]);

const ERROR_TEXT = {
  DTU_NOT_CONNECT: "DTU is offline.",
  DTU_SN_EMPTY: "The DTU serial number cannot be empty.",
  DTU_EXIST: "The DTU already exists.",
  DTU_EXIST_DEVICE: "Sub-devices already exist for this DTU.",
  STATION_CLASSIFY_ERR: "Unknown plant type.",
  MICRO_SN_EMPTY: "The microinverter serial number cannot be empty.",
  NO_OPERATION_PERMISSION: "No operation permission.",
  SYSTEM_ERROR: "System error.",
  MI_EXIST: "The microinverter already exists.",
  DEV_SN_ERROR: "Serial number format error.",
  STATION_NOT_FOUNT: "Plant not found.",
  NO_DEVICE: "No device for the plant.",
  2: "Verify parameter error.",
  3: "System error.",
  100: "User key invalid. Contact Hoymiles.",
  101: "Permission denied.",
};

const cache = new Map();
const CACHE_MS = 60_000;

function text(value) {
  return String(value ?? "").trim();
}

function decimal(value, digits) {
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
}

function missing(value) {
  return text(value) === "";
}

export function integrationLive(integration) {
  return Boolean(integration?.enabled && text(integration.apiKey) && text(integration.baseUrl));
}

export function describeError(code, fallback = "") {
  const known = ERROR_TEXT[code];
  if (known && code) return `${code}: ${known}`;
  if (fallback && code) return `${code}: ${fallback}`;
  return fallback || known || "The plant API rejected the call.";
}

function addOptional(target, key, value) {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim() === "") return;
  target[key] = typeof value === "string" ? value.trim() : value;
}

export function stationPayload(plant, { deleting = false } = {}) {
  const consumer = plant.consumer || {};
  const installation = plant.installation || {};
  const consumerBody = {
    consumer_id: text(consumer.consumer_id),
    uscno: text(consumer.uscno),
    first_name: text(consumer.first_name),
    address_line1: text(consumer.address_line1),
    district_name: text(consumer.district_name),
    state: text(consumer.state),
    latitude: decimal(consumer.latitude, 8),
    longitude: decimal(consumer.longitude, 8),
  };
  addOptional(consumerBody, "middle_name", consumer.middle_name);
  addOptional(consumerBody, "last_name", consumer.last_name);
  addOptional(consumerBody, "mobile_primary", consumer.mobile_primary);
  addOptional(consumerBody, "address_line2", consumer.address_line2);
  addOptional(consumerBody, "pincode", consumer.pincode);
  addOptional(consumerBody, "distribution", consumer.distribution);
  addOptional(consumerBody, "cirname", consumer.cirname);
  addOptional(consumerBody, "divname", consumer.divname);
  addOptional(consumerBody, "subname", consumer.subname);
  addOptional(consumerBody, "secname", consumer.secname);

  const installationBody = {
    system_capacity_kw: decimal(installation.system_capacity_kw, 2),
  };
  addOptional(installationBody, "installation_id", installation.installation_id);
  addOptional(installationBody, "panel_count", decimal(installation.panel_count, 0));
  addOptional(installationBody, "inverter_capacity_kw", decimal(installation.inverter_capacity_kw, 2));
  addOptional(installationBody, "completion_date", installation.completion_date);

  const materials = deleting
    ? []
    : (plant.materials || []).map((item) => {
      const row = {
        material_type: text(item.material_type),
        serial_number: text(item.serial_number),
      };
      addOptional(row, "material_name", item.material_name);
      addOptional(row, "quantity", decimal(item.quantity, 0));
      return row;
    });

  return { consumer: consumerBody, installation: installationBody, materials };
}

export function validateStation(plant, { deleting = false, updating = false } = {}) {
  const consumer = plant.consumer || {};
  if (missing(consumer.consumer_id)) return "consumer.consumer_id is required.";
  if (deleting) return "";
  if (updating) {
    if (missing(consumer.uscno)) return "USC number is required.";
    if (missing(consumer.first_name)) return "First name is required.";
    if (!(Number(plant.installation?.system_capacity_kw) > 0)) return "System capacity in kW is required.";
    return "";
  }

  const required = [
    ["uscno", "USC number"],
    ["first_name", "First name"],
    ["address_line1", "Address line 1"],
    ["district_name", "District"],
    ["state", "State"],
  ];
  for (const [key, label] of required) {
    if (missing(consumer[key])) return `${label} is required.`;
  }
  if (!Number.isFinite(Number(consumer.latitude)) || missing(consumer.latitude)) return "Latitude is required.";
  if (!Number.isFinite(Number(consumer.longitude)) || missing(consumer.longitude)) return "Longitude is required.";
  if (!(Number(plant.installation?.system_capacity_kw) > 0)) return "System capacity in kW is required.";

  const materials = Array.isArray(plant.materials) ? plant.materials : [];
  const dtu = materials.find((item) => item.material_type === "dtu" && text(item.serial_number));
  if (!dtu) return describeError("DTU_SN_EMPTY");

  for (const item of materials) {
    const type = text(item.material_type);
    if (!MATERIAL_TYPES.has(type)) return "Material type must be pv_module, microinverter, dtu, or M2M SIM Card.";
    if (!text(item.serial_number)) {
      if (type === "microinverter") return describeError("MICRO_SN_EMPTY");
      if (type === "dtu") return describeError("DTU_SN_EMPTY");
      return "Every material needs a serial number.";
    }
  }
  return "";
}

export function interpret(data) {
  const body = data && typeof data === "object" ? data : {};
  const status = text(body.status).toLowerCase();
  const explicit = text(body.error_code || body.ErrorCode || body.errorCode);
  const message = text(body.message);
  const numeric = status !== "" && !Number.isNaN(Number(status));
  const failedStatus = status === "error" || status === "fail" || status === "failed" || (numeric && Number(status) !== 0);
  const failedCode = Boolean(explicit && ERROR_TEXT[explicit]);
  const ok = !failedStatus && !failedCode && (status === "" || status === "success" || status === "ok" || status === "0");
  const code = explicit || (failedStatus ? status : "");
  return {
    ok,
    status: body.status ?? "",
    message: ok ? (message || "success") : describeError(code, message && message.toLowerCase() !== "success" ? message : ""),
    error_code: ok ? "" : code,
    sid: body.sid,
    server_consumer_id: body.server_consumer_id,
    data: body,
  };
}

export function applyStationResult(plant, result) {
  if (result.sid !== undefined && result.sid !== null && String(result.sid) !== "") plant.sid = String(result.sid);
  if (result.server_consumer_id) plant.server_consumer_id = String(result.server_consumer_id);
  plant.registration = { status: "success", message: result.message || "success", error_code: "" };
  plant.postedAt = new Date().toISOString();
  return plant;
}

function endpoint(integration, path) {
  const base = text(integration.baseUrl).replace(/\/+$/, "");
  const url = new URL(`${base}${path}`);
  url.searchParams.set("key", integration.apiKey);
  return url;
}

let apiQueue = Promise.resolve();
let apiNotBefore = 0;
const API_GAP_MS = 5000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueApi(task) {
  const run = apiQueue.then(async () => {
    const wait = apiNotBefore - Date.now();
    if (wait > 0) await delay(wait);
    apiNotBefore = Date.now() + API_GAP_MS;
    return task();
  });
  apiQueue = run.then(() => undefined, () => undefined);
  return run;
}

function rateLimited(result) {
  return /times of calls/i.test(String(result?.message || ""));
}

async function postApiOnce(integration, path, body) {
  let response;
  try {
    response = await fetch(endpoint(integration, path), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "*/*" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    const failure = new Error(err.name === "TimeoutError" ? "The plant API did not respond in time." : "Could not reach the plant API.");
    failure.status = 502;
    failure.offline = true;
    throw failure;
  }

  const raw = await response.text();
  let data = {};
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = { status: "error", message: raw.slice(0, 300) };
    }
  }
  if (!response.ok && (data.status === undefined || data.status === "")) {
    data = { status: "error", message: data.message || `The plant API returned HTTP ${response.status}.` };
  }
  return interpret(data);
}

export async function postApi(integration, path, body) {
  return enqueueApi(async () => {
    let result = await postApiOnce(integration, path, body);
    if (rateLimited(result)) {
      apiNotBefore = Date.now() + 25000;
      await delay(25000);
      result = await postApiOnce(integration, path, body);
    }
    return result;
  });
}

function deviceModeFrom(reading) {
  const code = reading.error_code;
  if (code === "NO_DEVICE" || code === "STATION_NOT_FOUNT") return "none";
  if (!reading.ok && !reading.dtu) return "error";
  if (!reading.dtu) return "none";
  if (reading.dtu.status === "offline" || code === "DTU_NOT_CONNECT") return "offline";
  const inverters = reading.inverters || [];
  if (inverters.length === 0) return "none";
  if (inverters.every((item) => item.status !== "online")) return "offline";
  if (inverters.some((item) => item.status !== "online")) return "partial";
  return "online";
}

export function normalizeGeneration(data, plant) {
  const result = interpret(data);
  const summaryIn = result.data.daily_summary || {};
  const capacity = Number(plant.installation?.system_capacity_kw) || 0;
  const energy = Number(summaryIn.total_energy_kwh) || 0;
  const sunshine = Number(summaryIn.sunshine_hours) || 0;
  const givenCuf = summaryIn.cuf;
  const cuf = givenCuf === undefined || givenCuf === null || givenCuf === ""
    ? (sunshine > 0 && capacity > 0 ? Math.round((energy / (capacity * sunshine)) * 10000) / 100 : 0)
    : Number(givenCuf) || 0;
  const dtu = result.data.dtu
    ? {
      serial_number: result.data.dtu.serial_number || "",
      status: result.data.dtu.status || "",
      last_seen: result.data.dtu.last_seen || null,
    }
    : null;
  const inverters = Array.isArray(result.data.inverters)
    ? result.data.inverters.map((item) => ({
      serial_number: item.serial_number || "",
      status: item.status || "",
      last_seen: item.last_seen || null,
    }))
    : [];
  const series = Array.isArray(result.data.generation_data)
    ? result.data.generation_data.map((point) => ({
      timestamp: point.timestamp,
      power_w: Number(point.power_w) || 0,
      energy_kwh: Number(point.energy_kwh) || 0,
    }))
    : [];
  const reading = {
    consumer_id: plant.consumer.consumer_id,
    ok: result.ok,
    status: result.ok ? "success" : "error",
    message: result.ok ? (result.message || "success") : result.message,
    error_code: result.error_code,
    summary: result.ok ? {
      total_energy_kwh: energy,
      peak_power_w: Number(summaryIn.peak_power_w) || 0,
      peak_power_time: summaryIn.peak_power_time || null,
      sunshine_hours: sunshine,
      cuf,
      performance_ratio: Number(summaryIn.performance_ratio) || 0,
    } : emptySummary(),
    dtu,
    inverters,
    series: result.ok ? series : [],
    source: "api",
  };
  reading.deviceMode = deviceModeFrom(reading);
  return reading;
}

function failedReading(plant, message) {
  return {
    consumer_id: plant.consumer.consumer_id,
    ok: false,
    status: "error",
    message,
    error_code: "SYSTEM_ERROR",
    summary: emptySummary(),
    dtu: null,
    inverters: [],
    series: [],
    deviceMode: "error",
    source: "api",
  };
}

function cacheKey(integration, consumerId, date) {
  return `${integration.updatedAt || ""}|${consumerId}|${date}`;
}

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function shiftDay(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * 86400000).toISOString().slice(0, 10);
}

function whToKwh(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round((number / 1000) * 1000) / 1000;
}

function payloadData(result) {
  return result?.data?.data;
}

function mapDevices(list, offline) {
  const status = offline ? "offline" : "online";
  const inverters = [];
  let dtu = null;
  const pushInverter = (item) => {
    const type = Number(item?.type);
    if (type !== 3 && type !== 6) return;
    inverters.push({
      serial_number: item.sn || "",
      status,
      model: item.model || "",
      last_seen: null,
    });
  };
  for (const item of list || []) {
    if (Number(item.type) === 1 && !dtu) {
      dtu = { serial_number: item.sn || "", status, model: item.model || "", last_seen: null };
    }
    pushInverter(item);
    for (const sub of item.subsets || []) pushInverter(sub);
  }
  return { dtu, inverters };
}

export function plantFromCloud(row) {
  const sid = String(row.sid);
  const built = Number(row.status) === 40;
  return {
    sid,
    hoymiles: true,
    gid: row.gid || "",
    tzName: row.tz_name || "",
    picPath: row.pic_path || "",
    plantStatus: Number(row.status) || 0,
    deviceMode: "pending",
    registration: {
      status: built ? "success" : "pending",
      message: built ? "success" : "Plant is not completed.",
      error_code: "",
    },
    consumer: {
      consumer_id: `SID-${sid}`,
      uscno: sid,
      first_name: row.name || `Plant ${sid}`,
      middle_name: "",
      last_name: "",
      mobile_primary: "",
      address_line1: "",
      address_line2: "",
      district_name: "",
      state: row.country === "IN" ? "India" : (row.country || ""),
      pincode: "",
      latitude: "",
      longitude: "",
      distribution: row.gid || "",
      cirname: "",
      divname: "",
      subname: "",
      secname: "",
    },
    installation: {
      system_capacity_kw: Number(row.capacitor) || 0,
      panel_count: 0,
      inverter_capacity_kw: Number(row.capacitor) || 0,
      completion_date: String(row.create_at || "").slice(0, 10),
    },
    materials: [],
    dtu: null,
    inverters: [],
  };
}

export function mergeCloudPlant(existing, row) {
  const fresh = plantFromCloud(row);
  if (!existing) return fresh;
  existing.hoymiles = true;
  existing.sid = fresh.sid;
  existing.gid = fresh.gid;
  existing.tzName = fresh.tzName;
  existing.picPath = fresh.picPath;
  existing.plantStatus = fresh.plantStatus;
  existing.registration = fresh.registration;
  const latitude = existing.consumer?.latitude;
  const longitude = existing.consumer?.longitude;
  existing.consumer = {
    ...fresh.consumer,
    ...existing.consumer,
    first_name: existing.consumer?.first_name || fresh.consumer.first_name,
    consumer_id: existing.consumer?.consumer_id || fresh.consumer.consumer_id,
  };
  if (latitude !== "" && latitude != null) existing.consumer.latitude = latitude;
  if (longitude !== "" && longitude != null) existing.consumer.longitude = longitude;
  const station = String(existing.consumer.first_name || "").toLowerCase();
  const surname = String(existing.consumer.last_name || "").trim();
  if (surname && station.includes(surname.toLowerCase())) existing.consumer.last_name = "";
  const keptCapacity = Number(existing.installation?.system_capacity_kw);
  existing.installation = {
    ...fresh.installation,
    ...existing.installation,
    system_capacity_kw: keptCapacity > 0 ? keptCapacity : fresh.installation.system_capacity_kw,
  };
  if (!existing.deviceMode) existing.deviceMode = "pending";
  if (!Array.isArray(existing.materials)) existing.materials = [];
  return existing;
}

let listCache = { at: 0, key: "", rows: [] };

export async function listPlants(integration) {
  const cacheId = `${text(integration.baseUrl)}|${integration.updatedAt || ""}|${text(integration.apiKey).slice(-4)}`;
  if (listCache.key === cacheId && Date.now() - listCache.at < 10 * 60 * 1000 && listCache.rows.length) {
    return listCache.rows;
  }
  const rows = [];
  let next = 0;
  for (let page = 0; page < 100; page += 1) {
    const result = await postApi(integration, `/v2/plant/list/${encodeURIComponent(next)}`, {});
    if (!result.ok) {
      const error = new Error(result.message || "Could not read the plant list.");
      error.status = 502;
      error.code = result.error_code || "";
      throw error;
    }
    const payload = payloadData(result) || {};
    const list = Array.isArray(payload.list) ? payload.list : [];
    rows.push(...list);
    console.log(`S-Miles plant list page ${page + 1}: ${list.length} plants`);
    const upcoming = Number(payload.next);
    if (!list.length || !Number.isFinite(upcoming) || upcoming === Number(next)) break;
    next = upcoming;
  }
  listCache = { at: Date.now(), key: cacheId, rows };
  console.log(`S-Miles plant list: ${rows.length} plants`);
  return rows;
}

export async function refreshCloudPlant(integration, plant, date, { curve = false, history = false } = {}) {
  const sid = text(plant.sid);
  if (!sid) return { reading: failedReading(plant, "This plant has no S-Miles plant id."), history: [] };
  const today = todayKey();
  let energyResult;
  try {
    energyResult = date === today
      ? await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/production_today`, {})
      : await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/production_stats`, {
        start_date: date,
        end_date: date,
        granularity: "day",
      });
  } catch (err) {
    return { reading: failedReading(plant, err.message || "Could not reach the plant API."), history: [] };
  }

  let statusResult = { ok: false, message: "", error_code: "", data: {} };
  try {
    statusResult = await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/gpw`, {});
  } catch (err) {
    if (err.offline) return { reading: failedReading(plant, err.message), history: [] };
  }

  const devicesStale = !plant.devicesFetchedAt || Date.now() - Date.parse(plant.devicesFetchedAt) > 12 * 60 * 60 * 1000;
  let deviceResult = null;
  if (curve || devicesStale) {
    try {
      const loaded = await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/devices`, {});
      if (loaded.ok) {
        deviceResult = loaded;
        plant.devicesFetchedAt = new Date().toISOString();
      }
    } catch (err) {
      if (err.offline) return { reading: failedReading(plant, err.message), history: [] };
    }
  }

  let series = [];
  const dayAge = Math.round((Date.parse(`${today}T00:00:00+05:30`) - Date.parse(`${date}T00:00:00+05:30`)) / 86400000);
  if (curve && dayAge >= 0 && dayAge <= 15) {
    try {
      const powerResult = await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/power_production_stats`, { date });
      const points = Array.isArray(payloadData(powerResult)) ? payloadData(powerResult) : [];
      series = points.map((point) => ({
        timestamp: `${date}T${point.tm}:00+05:30`,
        power_w: Number(point.p) || 0,
        energy_kwh: 0,
      }));
    } catch (err) {
      if (err.offline) return { reading: failedReading(plant, err.message), history: [] };
    }
  }

  let historyRows = [];
  if (history) {
    const end = date === today ? shiftDay(date, -1) : date;
    const start = shiftDay(end, -6);
    try {
      const stats = await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/production_stats`, {
        start_date: start,
        end_date: end,
        granularity: "day",
      });
      const rows = Array.isArray(payloadData(stats)) ? payloadData(stats) : [];
      historyRows = rows
        .filter((row) => row.ymd && row.ymd !== date)
        .map((row) => ({ date: row.ymd, kwh: whToKwh(row.e) }));
    } catch (err) {
      if (err.offline) return { reading: failedReading(plant, err.message), history: [] };
    }
  }

  let energy = 0;
  if (energyResult.ok) {
    if (date === today) energy = whToKwh(payloadData(energyResult));
    else {
      const rows = Array.isArray(payloadData(energyResult)) ? payloadData(energyResult) : [];
      energy = whToKwh(rows.find((row) => row.ymd === date)?.e);
    }
  }

  const gpw = statusResult.ok && payloadData(statusResult) && typeof payloadData(statusResult) === "object"
    ? payloadData(statusResult)
    : null;
  const offline = Boolean(gpw?.offline);
  const mapped = deviceResult
    ? mapDevices(Array.isArray(payloadData(deviceResult)) ? payloadData(deviceResult) : [], offline)
    : {
      dtu: plant.dtu
        ? { ...plant.dtu, status: gpw ? (offline ? "offline" : "online") : plant.dtu.status }
        : (gpw ? { serial_number: "", status: offline ? "offline" : "online", last_seen: null } : null),
      inverters: (plant.inverters || []).map((item) => ({
        ...item,
        status: offline ? "offline" : (item.status || "online"),
      })),
    };

  if (gpw?.last_at && mapped.dtu) mapped.dtu.last_seen = gpw.last_at;
  const peak = series.reduce((best, point) => (point.power_w > best.power_w ? point : best), { power_w: 0, timestamp: null });
  const failed = !energyResult.ok && !statusResult.ok;
  const notes = [
    gpw?.unstable ? "DTU network is unstable." : "",
    gpw?.mi_warn ? "Device alarm." : "",
    gpw?.g_warn ? "Grid alarm." : "",
  ].filter(Boolean);
  const reading = {
    consumer_id: plant.consumer.consumer_id,
    ok: !failed,
    status: failed ? "error" : "success",
    message: failed ? (energyResult.message || statusResult.message || "The plant API rejected the call.") : (notes.join(" ") || "success"),
    error_code: failed ? (energyResult.error_code || statusResult.error_code || "") : "",
    summary: failed ? emptySummary() : {
      total_energy_kwh: energy,
      peak_power_w: peak.power_w || 0,
      peak_power_time: peak.timestamp || null,
      sunshine_hours: 0,
      cuf: 0,
      performance_ratio: 0,
    },
    dtu: mapped.dtu,
    inverters: mapped.inverters,
    series,
    source: "api",
    api: {
      gpw: gpw ? {
        offline: Boolean(gpw.offline),
        unstable: Boolean(gpw.unstable),
        u_matched: Boolean(gpw.u_matched),
        mi_warn: Boolean(gpw.mi_warn),
        g_warn: Boolean(gpw.g_warn),
        last_at: gpw.last_at || null,
        tz_name: gpw.tz_name || "",
      } : null,
      devices: deviceResult ? payloadData(deviceResult) : null,
      devicesFetchedAt: deviceResult ? plant.devicesFetchedAt || new Date().toISOString() : "",
    },
  };
  reading.deviceMode = failed ? "error" : deviceModeFrom(reading);
  if (!failed && (gpw?.unstable || gpw?.mi_warn || gpw?.g_warn) && reading.deviceMode === "online") {
    reading.deviceMode = "partial";
  }
  return { reading, history: historyRows };
}

function storedCloudReading(plant, date) {
  const stored = plant.generation?.[date];
  if (!stored?.summary) {
    return {
      consumer_id: plant.consumer.consumer_id,
      ok: true,
      status: "pending",
      message: "Waiting for the next S-Miles reading.",
      error_code: "",
      summary: emptySummary(),
      dtu: plant.dtu || null,
      inverters: plant.inverters || [],
      deviceMode: plant.deviceMode || "pending",
      source: "api",
    };
  }
  return {
    consumer_id: plant.consumer.consumer_id,
    ok: true,
    status: "success",
    message: plant.registration?.message || "success",
    error_code: "",
    summary: stored.summary,
    dtu: plant.dtu || null,
    inverters: plant.inverters || [],
    deviceMode: plant.deviceMode || "online",
    source: "api",
  };
}

export function trendDates(date, live) {
  if (!live) return registerDates();
  const end = new Date(`${date}T00:00:00+05:30`);
  const dates = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(end.getTime() - offset * 24 * 60 * 60 * 1000);
    dates.push(day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  }
  return dates;
}

export async function readMonthProduction(integration, plant, month) {
  const sid = text(plant.sid);
  if (!sid) throw new Error("This plant has no S-Miles plant id.");
  const today = todayKey();
  const [year, mon] = month.split("-").map(Number);
  const start = `${month}-01`;
  const lastDate = new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
  const yesterday = shiftDay(today, -1);
  const end = lastDate < yesterday ? lastDate : yesterday;
  const days = [];
  if (start <= end) {
    const stats = await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/production_stats`, {
      start_date: start,
      end_date: end,
      granularity: "day",
    });
    if (!stats.ok) {
      const error = new Error(stats.message || "Could not read daily generation.");
      error.status = 502;
      throw error;
    }
    const rows = Array.isArray(payloadData(stats)) ? payloadData(stats) : [];
    for (const row of rows) {
      if (!row?.ymd || !String(row.ymd).startsWith(`${month}-`)) continue;
      days.push({ date: row.ymd, kwh: whToKwh(row.e) });
    }
  }
  if (month === today.slice(0, 7)) {
    const todayResult = await postApi(integration, `/v2/plant/${encodeURIComponent(sid)}/production_today`, {});
    if (todayResult.ok) days.push({ date: today, kwh: whToKwh(payloadData(todayResult)) });
  }
  return days;
}

export async function readPlantGeneration(integration, plant, date) {
  if (!integrationLive(integration)) return localReading(plant, date);
  const outcome = await refreshCloudPlant(integration, plant, date, { curve: true, history: true });
  outcome.reading.history = outcome.history;
  return outcome.reading;
}

function fleetPower(plants, date) {
  const buckets = new Map();
  for (const plant of plants) {
    const series = plant.generation?.[date]?.series;
    if (!Array.isArray(series)) continue;
    for (const point of series) {
      const time = String(point.timestamp || "").slice(11, 16);
      if (!/^\d{2}:\d{2}$/.test(time)) continue;
      const hour = Number(time.slice(0, 2));
      if (hour < 6 || hour > 18) continue;
      buckets.set(time, (buckets.get(time) || 0) + (Number(point.power_w) || 0));
    }
  }
  return [...buckets.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([time, watts]) => ({ time, kw: Number((watts / 1000).toFixed(3)) }));
}

function storedDays(plants, date, count) {
  const end = new Date(`${date}T12:00:00+05:30`);
  const days = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const day = new Date(end.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    let kwh = 0;
    for (const plant of plants) kwh += Number(plant.generation?.[key]?.summary?.total_energy_kwh) || 0;
    days.push({ date: key, kwh: Number(kwh.toFixed(3)) });
  }
  return days;
}

export async function readFleet(integration, plants, date, { trend = false } = {}) {
  const live = integrationLive(integration);
  if (!live) {
    const plantsOut = plants.map((plant) => {
      const reading = localReading(plant, date);
      const { series, ...row } = reading;
      return row;
    });
    const dates = trend ? trendDates(date, false) : [];
    return {
      live: false,
      source: "register",
      date,
      plants: plantsOut,
      trend: dates.map((day) => ({
        date: day,
        kwh: plants.reduce((sum, plant) => sum + daySummary(plant, day).total_energy_kwh, 0),
      })),
      history: storedDays(plants, date, 30),
      curve: fleetPower(plants, date),
    };
  }

  const cloudPlants = plants.filter((plant) => plant.hoymiles);
  const sourcePlants = cloudPlants.length ? cloudPlants : [];
  const dates = trend ? trendDates(date, true) : [];
  return {
    live: true,
    source: "api",
    date,
    plants: sourcePlants.map((plant) => storedCloudReading(plant, date)),
    trend: dates.map((day) => ({
      date: day,
      kwh: sourcePlants.reduce((sum, plant) => sum + (plant.generation?.[day]?.summary?.total_energy_kwh || 0), 0),
    })),
    history: storedDays(sourcePlants, date, 30),
    curve: fleetPower(sourcePlants, date),
  };
}

export function rememberDevices(plant, reading) {
  if (!reading || reading.source !== "api" || reading.deviceMode === "error" || reading.deviceMode === "pending") return false;
  if (!reading.dtu && plant.dtu) return false;
  const next = {
    dtu: reading.dtu,
    inverters: reading.inverters,
    deviceMode: reading.deviceMode,
    error_code: reading.error_code || "",
    status: reading.status || "",
    message: reading.message || "",
  };
  const prev = {
    dtu: plant.dtu || null,
    inverters: plant.inverters || [],
    deviceMode: plant.deviceMode || "",
    error_code: plant.registration?.error_code || "",
    status: plant.registration?.status || "",
    message: plant.registration?.message || "",
  };
  if (JSON.stringify(prev) === JSON.stringify(next)) return false;
  plant.dtu = reading.dtu;
  plant.inverters = reading.inverters;
  plant.deviceMode = reading.deviceMode;
  plant.registration = {
    status: reading.status || plant.registration?.status || "",
    message: reading.message || "",
    error_code: reading.error_code || "",
  };
  return true;
}
