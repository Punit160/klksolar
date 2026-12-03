import { emptySummary } from "./localGeneration.js";

export const SLOT_TIMES = Array.from({ length: ((18 * 60 + 30) - 6 * 60) / 15 + 1 }, (_, index) => {
  const minutes = 6 * 60 + index * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

const SLOT_MINUTES = SLOT_TIMES.map((time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)));

function slotMinutes(time) {
  if (!/^\d{2}:\d{2}$/.test(String(time || ""))) return null;
  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return SLOT_MINUTES.includes(minutes) ? minutes : null;
}

function istParts(now) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const pick = (type) => parts.find((part) => part.type === type).value;
  return {
    today: `${pick("year")}-${pick("month")}-${pick("day")}`,
    minutes: Number(pick("hour")) * 60 + Number(pick("minute")),
  };
}

export function manualEntries(db) {
  return Array.isArray(db.manualGeneration) ? db.manualGeneration : [];
}

export function manualFor(db, consumerId, date) {
  return manualEntries(db).find((item) => item.consumerId === consumerId && item.date === date) || null;
}

export function daylightSeries(date, kwh, now = new Date()) {
  const value = Math.max(0, Number(kwh) || 0);
  const start = 6 * 60;
  const end = 18 * 60 + 30;
  const slots = [];
  for (let minutes = start; minutes <= end; minutes += 15) slots.push(minutes);
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  let last = end;
  if (date === today) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const hour = Number(parts.find((part) => part.type === "hour").value);
    const minute = Number(parts.find((part) => part.type === "minute").value);
    last = Math.min(end, Math.floor((hour * 60 + minute) / 15) * 15);
  } else if (date > today) {
    last = -1;
  }
  const active = slots.filter((minutes) => minutes <= last);
  const weights = active.map((minutes) => Math.sin(Math.PI * (minutes - start) / (end - start)));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const powerSum = value * 4000;
  let running = 0;
  const byMinute = new Map();
  active.forEach((minutes, index) => {
    const power = (weights[index] / weightSum) * powerSum;
    running += (power * 0.25) / 1000;
    const finalPoint = index === active.length - 1;
    byMinute.set(minutes, {
      power_w: Math.round(power * 10) / 10,
      energy_kwh: Math.round((finalPoint ? value : running) * 1000) / 1000,
    });
  });
  return slots.map((minutes) => {
    const hit = byMinute.get(minutes);
    if (!hit) return null;
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    return {
      timestamp: `${date}T${hh}:${mm}:00+05:30`,
      power_w: hit.power_w,
      energy_kwh: hit.energy_kwh,
    };
  }).filter(Boolean);
}

function peakOf(series) {
  return series.reduce((best, point) => (point.power_w > best.power_w ? point : best), { power_w: 0, timestamp: null });
}

export function seriesFromSlots(date, slots, apiSeries = [], now = new Date()) {
  const entered = new Map();
  for (const [time, value] of Object.entries(slots || {})) {
    const minutes = slotMinutes(time);
    const powerKw = Number(value);
    if (minutes == null || !Number.isFinite(powerKw)) continue;
    entered.set(minutes, powerKw * 1000);
  }
  const api = new Map();
  for (const point of apiSeries || []) {
    const minutes = slotMinutes(String(point.timestamp || "").slice(11, 16));
    if (minutes == null) continue;
    api.set(minutes, Number(point.power_w) || 0);
  }
  const clock = istParts(now);
  let last = 18 * 60 + 30;
  if (date === clock.today) last = Math.min(last, Math.floor(clock.minutes / 15) * 15);
  else if (date > clock.today) return [];
  let lastKnown = -1;
  for (const minutes of SLOT_MINUTES) {
    if (minutes > last) continue;
    if (entered.has(minutes) || api.has(minutes)) lastKnown = minutes;
  }
  let running = 0;
  const series = [];
  for (const minutes of SLOT_MINUTES) {
    if (minutes > last || minutes > lastKnown) break;
    const power = entered.has(minutes) ? entered.get(minutes) : (api.get(minutes) || 0);
    running += (power * 0.25) / 1000;
    const label = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    series.push({
      timestamp: `${date}T${label}:00+05:30`,
      power_w: Math.round(power * 10) / 10,
      energy_kwh: Math.round(running * 1000) / 1000,
    });
  }
  return series;
}

export function enteredKwh(plant, entry, date, now = new Date()) {
  if (!entry) return null;
  if (entry.slots) {
    const series = seriesFromSlots(date, entry.slots, plant?.generation?.[date]?.series || [], now);
    return series.length ? series[series.length - 1].energy_kwh : 0;
  }
  return Number(entry.total_energy_kwh) || 0;
}

function shownSeries(entry, date, apiSeries) {
  if (entry.slots) return seriesFromSlots(date, entry.slots, apiSeries);
  return daylightSeries(date, entry.total_energy_kwh);
}

export function maskedPlant(plant, db) {
  const mine = manualEntries(db).filter((item) => item.consumerId === plant.consumer?.consumer_id);
  if (!mine.length) return plant;
  const generation = { ...(plant.generation || {}) };
  for (const entry of mine) {
    const previous = generation[entry.date]?.summary || emptySummary();
    const series = shownSeries(entry, entry.date, generation[entry.date]?.series || []);
    const peak = peakOf(series);
    const total = series.length ? series[series.length - 1].energy_kwh : (Number(entry.total_energy_kwh) || 0);
    generation[entry.date] = {
      ...generation[entry.date],
      fetchedAt: generation[entry.date]?.fetchedAt || entry.enteredAt,
      summary: {
        ...previous,
        total_energy_kwh: total,
        peak_power_w: peak.power_w || 0,
        peak_power_time: peak.timestamp,
      },
      series,
      source: generation[entry.date]?.source || "api",
    };
  }
  return { ...plant, generation };
}

export function presentReading(reading, entry, { role, date }) {
  if (!entry) return reading;
  const series = shownSeries(entry, date, reading.series || []);
  const total = series.length ? series[series.length - 1].energy_kwh : (Number(entry.total_energy_kwh) || 0);
  if (role === "admin") return { ...reading, manual_energy_kwh: total };
  const peak = peakOf(series);
  return {
    ...reading,
    summary: {
      ...(reading.summary || emptySummary()),
      total_energy_kwh: total,
      peak_power_w: peak.power_w || 0,
      peak_power_time: peak.timestamp,
    },
    series,
  };
}
