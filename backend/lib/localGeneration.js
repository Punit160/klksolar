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

export function registerDates() {
  return [];
}

export function localReading(plant) {
  return {
    consumer_id: plant.consumer?.consumer_id || "",
    ok: true,
    status: plant.registration?.status || "",
    message: plant.registration?.message || "",
    error_code: plant.registration?.error_code || "",
    summary: emptySummary(),
    dtu: plant.dtu || null,
    inverters: plant.inverters || [],
    series: [],
    deviceMode: plant.deviceMode || "pending",
    source: "register",
  };
}
