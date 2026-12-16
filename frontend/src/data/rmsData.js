export const ERROR_CODES = [
  { code: "DTU_NOT_CONNECT", description: "DTU is offline." },
  { code: "DTU_SN_EMPTY", description: "The DTU serial number cannot be empty." },
  { code: "DTU_EXIST", description: "The DTU already exists." },
  { code: "DTU_EXIST_DEVICE", description: "Sub-devices already exist for this DTU." },
  { code: "STATION_CLASSIFY_ERR", description: "Unknown plant type." },
  { code: "MICRO_SN_EMPTY", description: "The microinverter serial number cannot be empty." },
  { code: "NO_OPERATION_PERMISSION", description: "No operation permission." },
  { code: "SYSTEM_ERROR", description: "System error." },
  { code: "MI_EXIST", description: "The microinverter already exists." },
  { code: "DEV_SN_ERROR", description: "Serial number format error." },
  { code: "STATION_NOT_FOUNT", description: "Plant not found." },
  { code: "NO_DEVICE", description: "No device for the plant." },
];

export const MATERIAL_TYPES = ["pv_module", "microinverter", "dtu", "M2M SIM Card"];

export function districtName(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (all, lead, letter) => `${lead}${letter.toUpperCase()}`);
}

export function consumerName(consumer) {
  const first = String(consumer?.first_name || "").trim();
  const middle = String(consumer?.middle_name || "").trim();
  const last = String(consumer?.last_name || "").trim();
  const station = first.toLowerCase();
  return [first, middle, last]
    .filter((part, index) => part && (index === 0 || !station.includes(part.toLowerCase())))
    .join(" ");
}

export const CO2_KG_PER_KWH = 0.716;
export const TREE_ABSORB_KG = 22;

export function fleetGroup(stateKey) {
  if (stateKey === "generating") return "generating";
  if (stateKey === "partial") return "partial";
  if (stateKey === "offline" || stateKey === "error") return "offline";
  return "none";
}

export function formatNumber(value, digits = 0) {
  return Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatDate(isoDate) {
  if (!isoDate) return "—";
  return new Date(`${isoDate}T00:00:00+05:30`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

export function formatWhen(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

export function emptySummary() {
  return {
    total_energy_kwh: 0,
    peak_power_w: 0,
    peak_power_time: null,
    sunshine_hours: 0,
    cuf: 0,
    performance_ratio: 0,
  };
}

export function daySummary() {
  return emptySummary();
}

export function discomName(plant) {
  const value = String(plant?.consumer?.distribution || "").trim();
  if (!value || value === plant?.gid) return "";
  return value;
}

export function siteVillage(consumer = {}) {
  const village = String(consumer.village_name || "").trim();
  if (village && !/^\d+$/.test(village)) return village;
  const match = String(consumer.address_line1 || consumer.address_line2 || "").match(/VILL-([^,]+)/i);
  return match ? match[1].trim() : village;
}

export function workingState(plant, date, summary) {
  const energy = (summary || daySummary(plant, date)).total_energy_kwh;
  if (plant.deviceMode === "error") return { key: "error", label: "API error" };
  if (plant.deviceMode === "pending" && energy <= 0) return { key: "pending", label: "Awaiting generation" };
  if (plant.deviceMode === "none" || plant.registration?.error_code === "NO_DEVICE") {
    return { key: "none", label: "No device" };
  }
  if (plant.deviceMode === "offline" || plant.dtu?.status === "offline") {
    return { key: "offline", label: "DTU offline" };
  }
  if (plant.deviceMode === "partial") {
    const energy = (summary || daySummary(plant, date)).total_energy_kwh;
    return { key: "partial", label: energy > 0 ? "Partial generation" : "Needs a check" };
  }
  const inverters = plant.inverters || [];
  const offline = inverters.filter((item) => item.status !== "online");
  if (inverters.length === 0) return energy > 0 ? { key: "generating", label: "Generating" } : { key: "none", label: "No inverter" };
  if (offline.length === inverters.length) return { key: "offline", label: "Inverters offline" };
  if (offline.length > 0) return { key: "partial", label: energy > 0 ? "Partial generation" : "Partial, no generation" };
  if (energy <= 0) return { key: "idle", label: "Online, no generation" };
  return { key: "generating", label: "Generating" };
}

export function needsAttention(plant, date, summary) {
  const state = workingState(plant, date, summary);
  const day = summary || daySummary(plant, date);
  if (state.key === "pending") return false;
  if (state.key !== "generating") return true;
  return day.cuf > 0 && day.cuf < 40;
}
