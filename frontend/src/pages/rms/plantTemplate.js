import * as XLSX from "xlsx";

export const PLANT_COLUMNS = [
  { name: "consumer_id", required: "Yes", description: "Unique consumer id from the AP project, for example DISCOM-900001." },
  { name: "uscno", required: "Yes", description: "DISCOM utility service connection number." },
  { name: "first_name", required: "Yes", description: "Consumer first name." },
  { name: "middle_name", required: "No", description: "Consumer middle name." },
  { name: "last_name", required: "No", description: "Consumer last name." },
  { name: "mobile", required: "No", description: "Primary mobile number." },
  { name: "address", required: "Yes", description: "House number and street." },
  { name: "address_line2", required: "No", description: "Landmark or locality." },
  { name: "district", required: "Yes", description: "District name." },
  { name: "block", required: "No", description: "Block name. Reports use the division name when this is blank." },
  { name: "panchayat", required: "No", description: "Panchayat name. Reports use the subdivision name when this is blank." },
  { name: "village", required: "No", description: "Village name. Reports use the section name when this is blank." },
  { name: "state", required: "Yes", description: "State name. Use Andhra Pradesh for this fleet." },
  { name: "pincode", required: "No", description: "PIN code." },
  { name: "latitude", required: "Yes", description: "GPS latitude of the plant." },
  { name: "longitude", required: "Yes", description: "GPS longitude of the plant." },
  { name: "distribution", required: "Yes", description: "DISCOM: APCPDCL, APSPDCL, or APEPDCL." },
  { name: "cirname", required: "No", description: "Circle name." },
  { name: "divname", required: "No", description: "Division name." },
  { name: "subname", required: "No", description: "Subdivision name." },
  { name: "secname", required: "No", description: "Section name." },
  { name: "capacity_kw", required: "Yes", description: "Installed system capacity in kW." },
  { name: "panel_count", required: "No", description: "Number of PV panels." },
  { name: "inverter_capacity_kw", required: "No", description: "Inverter capacity in kW. Leave blank to use system capacity." },
  { name: "completion_date", required: "No", description: "Installation completion date, YYYY-MM-DD." },
  { name: "dtu_serial", required: "Yes", description: "DTU serial number. The plant API returns DTU_SN_EMPTY when this is blank, and creates the plant only when the DTU is online." },
  { name: "inverter_serial", required: "No", description: "Microinverter serial number." },
  { name: "module_serial", required: "No", description: "One PV module serial, or several serials separated by commas. For a long list, add one row per module on the Modules sheet." },
];

const EXAMPLE = {
  consumer_id: "DISCOM-900001",
  uscno: "990001",
  first_name: "Example",
  middle_name: "",
  last_name: "Plant",
  mobile: "9876500099",
  address: "H.No 1, Temple Road",
  address_line2: "",
  district: "Guntur",
  state: "Andhra Pradesh",
  pincode: "522001",
  latitude: 16.3067,
  longitude: 80.4365,
  distribution: "APCPDCL",
  cirname: "Guntur Circle",
  divname: "Guntur Division",
  subname: "Guntur Sub",
  secname: "Guntur Section",
  capacity_kw: 3,
  panel_count: 6,
  inverter_capacity_kw: 3,
  completion_date: "2026-03-01",
  dtu_serial: "DTU-900001",
  inverter_serial: "MI-900001",
  module_serial: "",
};

function workbook() {
  const headers = PLANT_COLUMNS.map((column) => column.name);
  const plants = XLSX.utils.aoa_to_sheet([
    headers,
    headers.map((name) => EXAMPLE[name] ?? ""),
  ]);
  plants["!cols"] = headers.map((name) => ({ wch: Math.max(18, name.length + 2) }));

  const guide = XLSX.utils.aoa_to_sheet([
    ["Column", "Required", "What to enter"],
    ...PLANT_COLUMNS.map((column) => [column.name, column.required, column.description]),
  ]);
  guide["!cols"] = [{ wch: 24 }, { wch: 12 }, { wch: 78 }];

  const modules = XLSX.utils.aoa_to_sheet([
    ["consumer_id", "module_serial"],
    [EXAMPLE.consumer_id, "MOD-900001-A"],
    [EXAMPLE.consumer_id, "MOD-900001-B"],
  ]);
  modules["!cols"] = [{ wch: 24 }, { wch: 24 }];

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, plants, "Plants");
  XLSX.utils.book_append_sheet(book, modules, "Modules");
  XLSX.utils.book_append_sheet(book, guide, "Column guide");
  return book;
}

function splitSerials(value) {
  return String(value ?? "").split(/[,;\n\r|]+/).map((item) => item.trim()).filter(Boolean);
}

function uniqueSerials(values) {
  const seen = new Set();
  const serials = [];
  for (const value of values) {
    const key = value.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    serials.push(value);
  }
  return serials;
}

export function downloadPlantTemplate() {
  XLSX.writeFile(workbook(), "klk-solar-plant-import-template.xlsx");
}

export async function excelToCsv(file) {
  const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const name = book.SheetNames.find((sheet) => sheet.toLowerCase() === "plants") || book.SheetNames[0];
  if (!name) throw new Error("The workbook has no sheets.");
  const plants = XLSX.utils.sheet_to_json(book.Sheets[name], { defval: "", raw: false });
  if (!plants.length) throw new Error("The Plants sheet is empty.");

  const moduleName = book.SheetNames.find((sheet) => sheet.toLowerCase() === "modules");
  const moduleRows = moduleName ? XLSX.utils.sheet_to_json(book.Sheets[moduleName], { defval: "", raw: false }) : [];
  const extras = new Map();
  for (const row of moduleRows) {
    const consumerId = String(row.consumer_id || "").trim();
    const serials = splitSerials(row.module_serial || row.serial_number);
    if (!consumerId || !serials.length) continue;
    extras.set(consumerId, uniqueSerials([...(extras.get(consumerId) || []), ...serials]));
  }

  const merged = [];
  const indexByConsumer = new Map();
  for (const row of plants) {
    const consumerId = String(row.consumer_id || "").trim();
    const serials = uniqueSerials([...splitSerials(row.module_serial), ...(extras.get(consumerId) || [])]);
    if (consumerId && indexByConsumer.has(consumerId)) {
      const previous = merged[indexByConsumer.get(consumerId)];
      previous.module_serial = uniqueSerials([...splitSerials(previous.module_serial), ...serials]).join(", ");
      continue;
    }
    row.module_serial = serials.join(", ");
    if (consumerId) indexByConsumer.set(consumerId, merged.length);
    merged.push(row);
  }

  const missing = [...extras.keys()].filter((consumerId) => !indexByConsumer.has(consumerId));
  if (missing.length) {
    throw new Error(`The Modules sheet has consumer ids that are not on the Plants sheet: ${missing.slice(0, 5).join(", ")}.`);
  }

  const headers = PLANT_COLUMNS.map((column) => column.name);
  const sheet = XLSX.utils.json_to_sheet(merged, { header: headers });
  return XLSX.utils.sheet_to_csv(sheet).trim();
}
