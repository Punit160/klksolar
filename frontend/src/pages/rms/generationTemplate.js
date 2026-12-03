import * as XLSX from "xlsx";

export const SLOT_TIMES = Array.from({ length: ((18 * 60 + 30) - 6 * 60) / 15 + 1 }, (_, index) => {
  const minutes = 6 * 60 + index * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

const COLUMNS = [
  { name: "consumer_id", required: "Yes", description: "Plant id. Use the consumer id, the SID, SID- plus the number, or the USC number. One file can list one plant or many." },
  { name: "date", required: "Yes", description: "Day of generation, YYYY-MM-DD. Add one row for each plant and date." },
  { name: "06:00 … 18:30", required: "Any", description: "Power in kW at each 15-minute time from 06:00 through 18:30. A blank cell keeps the API reading for that time. 0 shows zero." },
];

function asDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const local = new Date(value.getTime() + 2 * 60 * 1000);
    const year = local.getFullYear();
    const month = String(local.getMonth() + 1).padStart(2, "0");
    const day = String(local.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const date = new Date(Date.UTC(1899, 11, 30 + Math.floor(value)));
    return date.toISOString().slice(0, 10);
  }
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parts = text.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
  if (!parts) return "";
  return `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}`;
}

function headerKey(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function isIdentity(key) {
  return ["consumer_id", "consumerid", "sid", "plant_id", "plant", "uscno", "usc", "usc_no"].includes(key);
}

function asSlot(value) {
  let minutes = null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const local = new Date(value.getTime() + 2 * 60 * 1000);
    minutes = local.getHours() * 60 + local.getMinutes();
  } else if (typeof value === "number" && value >= 0 && value < 1) {
    minutes = Math.round(value * 24 * 60);
  } else {
    const text = String(value ?? "").trim().toLowerCase();
    const match = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/);
    if (!match) return "";
    let hour = Number(match[1]);
    const minute = Number(match[2]);
    if (match[3] === "pm" && hour < 12) hour += 12;
    if (match[3] === "am" && hour === 12) hour = 0;
    minutes = hour * 60 + minute;
  }
  const rounded = Math.round(minutes);
  if (rounded % 15 !== 0 || rounded < 6 * 60 || rounded > 18 * 60 + 30) return "";
  return `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`;
}

function isKwh(key) {
  return ["generation_kwh", "kwh", "generation", "energy_kwh", "energy", "daily_kwh"].includes(key);
}

export function rowsFromSheet(matrix) {
  const table = matrix.filter((row) => Array.isArray(row) && row.some((cell) => String(cell ?? "").trim() !== ""));
  if (table.length < 2) throw new Error("The sheet needs a header row and at least one plant.");
  const headers = table[0];
  const keys = headers.map(headerKey);
  const dateCol = keys.findIndex((key) => key === "date" || key === "day");
  const kwhCol = keys.findIndex(isKwh);
  const idCol = keys.findIndex(isIdentity);
  const plantCol = idCol >= 0 ? idCol : 0;
  const slotCols = headers
    .map((header, index) => ({ index, time: asSlot(header) }))
    .filter((column) => column.time && column.index !== plantCol && column.index !== dateCol);
  const rows = [];
  if (slotCols.length && dateCol >= 0) {
    table.slice(1).forEach((row, index) => {
      const plant = String(row[plantCol] ?? "").trim();
      const date = asDate(row[dateCol]);
      const slots = {};
      slotCols.forEach((column) => {
        const raw = row[column.index];
        if (raw === "" || raw == null) return;
        slots[column.time] = raw;
      });
      if (!Object.keys(slots).length) return;
      rows.push({ row: index + 2, plant, date, slots });
    });
    return rows;
  }
  if (dateCol >= 0 && kwhCol >= 0) {
    table.slice(1).forEach((row, index) => {
      const plant = String(row[plantCol] ?? "").trim();
      const date = asDate(row[dateCol]);
      const raw = row[kwhCol];
      if (!plant && !date && (raw === "" || raw == null)) return;
      rows.push({ row: index + 2, plant, date, kwh: raw === "" || raw == null ? "" : raw });
    });
    return rows;
  }
  const dateCols = headers
    .map((header, index) => ({ index, date: asDate(header) }))
    .filter((item) => item.date && item.index !== plantCol);
  if (!dateCols.length) throw new Error("Use consumer_id, date, and a column for each time from 06:00 to 18:30.");
  table.slice(1).forEach((row, index) => {
    const plant = String(row[plantCol] ?? "").trim();
    if (!plant) return;
    dateCols.forEach((column) => {
      const raw = row[column.index];
      if (raw === "" || raw == null) return;
      rows.push({ row: index + 2, plant, date: column.date, kwh: raw });
    });
  });
  return rows;
}

function generationGuide() {
  const guide = XLSX.utils.aoa_to_sheet([
    ["Column", "Required", "What to enter"],
    ...COLUMNS.map((column) => [column.name, column.required, column.description]),
    ["", "", "One row is one plant on one date. The columns run every 15 minutes from 06:00 to 18:30."],
    ["", "", "Values are power in kW. Leave a cell blank to keep the API reading. Enter 0 to show zero at that time."],
    ["", "", "One workbook can hold a single plant or the whole fleet, for one day or many dates."],
  ]);
  guide["!cols"] = [{ wch: 20 }, { wch: 12 }, { wch: 96 }];
  return guide;
}

export function downloadGenerationTemplate() {
  const sample = SLOT_TIMES.map((time) => (time === "10:00" || time === "12:00" || time === "14:00" ? 0.8 : ""));
  const sheet = XLSX.utils.aoa_to_sheet([
    ["consumer_id", "date", ...SLOT_TIMES],
    ["SID-13139134", "2026-11-26", ...sample],
  ]);
  sheet["!cols"] = [{ wch: 22 }, { wch: 14 }, ...SLOT_TIMES.map(() => ({ wch: 8 }))];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Generation");
  XLSX.utils.book_append_sheet(book, generationGuide(), "Column guide");
  XLSX.writeFile(book, "klk-solar-generation-template.xlsx");
}

export function downloadGenerationSheet(payload, from, to) {
  const slots = payload.slots?.length ? payload.slots : SLOT_TIMES;
  const sheet = XLSX.utils.aoa_to_sheet([
    ["consumer_id", "date", ...slots],
    ...(payload.rows || []).map((row) => [
      row.consumer_id,
      row.date,
      ...slots.map((time) => (row.points?.[time] == null ? "" : row.points[time])),
    ]),
  ]);
  sheet["!cols"] = [{ wch: 22 }, { wch: 14 }, ...slots.map(() => ({ wch: 8 }))];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Generation");
  XLSX.utils.book_append_sheet(book, generationGuide(), "Column guide");
  const name = from === to ? `klk-solar-generation-${from}.xlsx` : `klk-solar-generation-${from}-to-${to}.xlsx`;
  XLSX.writeFile(book, name);
}

export async function readGenerationFile(file) {
  const name = file.name.toLowerCase();
  const book = name.endsWith(".csv")
    ? XLSX.read(await file.text(), { type: "string" })
    : XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const sheetName = book.SheetNames.find((sheet) => sheet.toLowerCase() === "generation") || book.SheetNames[0];
  if (!sheetName) throw new Error("The workbook has no sheets.");
  const matrix = XLSX.utils.sheet_to_json(book.Sheets[sheetName], { header: 1, defval: "", raw: true });
  const rows = rowsFromSheet(matrix);
  if (!rows.length) throw new Error("The Generation sheet has no generation figures.");
  return rows;
}
