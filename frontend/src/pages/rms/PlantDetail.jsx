import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { useRms } from "../../data/RmsContext";
import { useAuth } from "../../data/AuthContext";
import { EnergyBars, TrendArea } from "./charts";
import {
  consumerName,
  discomName,
  emptySummary,
  formatDate,
  siteVillage,
  formatNumber,
  formatTime,
  formatWhen,
  workingState,
} from "../../data/rmsData";
import { DeviceBadge, PageHead, WorkingBadge } from "./bits";
import SiteMap, { plantMarker } from "./SiteMap";

function completeMonth(month, days, today) {
  const [year, mon] = month.split("-").map(Number);
  if (!year || !mon) return days;
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const byDate = new Map(days.map((day) => [day.date, Number(day.kwh) || 0]));
  return Array.from({ length: last }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    if (date > today) return { date, kwh: null };
    return { date, kwh: byDate.has(date) ? byDate.get(date) : 0 };
  });
}

const DAY_MARKS = new Set([
  ...Array.from({ length: 12 }, (_, index) => `${String(6 + index).padStart(2, "0")}:00`),
  "18:30",
]);

function slotLabel(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function daylightCurve(points) {
  const bySlot = new Map();
  for (const point of points || []) {
    const match = String(point.timestamp || "").match(/T(\d{1,2}):(\d{2})/);
    if (!match) continue;
    const minutes = Number(match[1]) * 60 + Number(match[2]);
    if (minutes < 6 * 60 || minutes > 18 * 60 + 30) continue;
    const snapped = Math.min(18 * 60 + 30, Math.max(6 * 60, Math.round(minutes / 15) * 15));
    const key = slotLabel(snapped);
    const power = Number(point.power_w) || 0;
    const previous = bySlot.get(key);
    if (!previous || power >= previous.power) bySlot.set(key, { power, energy: Number(point.energy_kwh) || 0 });
  }
  const slots = [];
  for (let minutes = 6 * 60; minutes <= 18 * 60 + 30; minutes += 15) {
    const time = slotLabel(minutes);
    const point = bySlot.get(time);
    slots.push({
      label: DAY_MARKS.has(time) ? time : "",
      power: point ? point.power : null,
      energy: point ? point.energy : null,
    });
  }
  let last = -1;
  slots.forEach((slot, index) => {
    if (slot.power != null) last = index;
  });
  let running = 0;
  let previousPower = 0;
  for (let index = 0; index <= last; index += 1) {
    const slot = slots[index];
    if (slot.power == null) {
      slots[index] = { ...slot, power: 0, energy: Math.round(running * 1000) / 1000 };
      continue;
    }
    running += ((previousPower + slot.power) / 2) * 0.25 / 1000;
    if (slot.energy > running) running = slot.energy;
    previousPower = slot.power;
    slots[index] = { ...slot, energy: Math.round(running * 1000) / 1000 };
  }
  return slots;
}

function slotSeries(points, pick, hold) {
  const bySlot = new Map();
  for (const point of points || []) {
    const match = String(point.time || "").match(/(\d{1,2}):(\d{2})/);
    if (!match) continue;
    const minutes = Number(match[1]) * 60 + Number(match[2]);
    if (minutes < 6 * 60 || minutes > 18 * 60 + 30) continue;
    const snapped = Math.min(18 * 60 + 30, Math.max(6 * 60, Math.round(minutes / 15) * 15));
    const value = Number(pick(point));
    if (!Number.isFinite(value)) continue;
    bySlot.set(slotLabel(snapped), value);
  }
  const slots = [];
  let last = -1;
  for (let minutes = 6 * 60; minutes <= 18 * 60 + 30; minutes += 15) {
    const time = slotLabel(minutes);
    const value = bySlot.has(time) ? bySlot.get(time) : null;
    if (value != null) last = slots.length;
    slots.push({ label: DAY_MARKS.has(time) ? time : "", value });
  }
  if (last < 0) return { slots: slots.map((slot) => ({ ...slot, value: 0 })), empty: true };
  let carried = 0;
  for (let index = 0; index <= last; index += 1) {
    if (slots[index].value == null) slots[index] = { ...slots[index], value: hold ? carried : 0 };
    else carried = slots[index].value;
  }
  return { slots, empty: false };
}

function inverterChoices(curve, stored, consumerId) {
  const fromCurve = !curve?.consumer_id || curve.consumer_id === consumerId ? curve?.inverters || [] : [];
  const bySerial = new Map();
  for (const item of [...(stored?.inverters || []), ...fromCurve]) {
    if (!item?.serial_number) continue;
    bySerial.set(item.serial_number, { ...bySerial.get(item.serial_number), ...item });
  }
  return [...bySerial.values()];
}

function flowPoint(point) {
  if (point.watts != null) return point.watts;
  if (point.kwh != null) return point.kwh;
  if (point.exportKwh != null || point.importKwh != null) return (Number(point.exportKwh) || 0) - (Number(point.importKwh) || 0);
  return null;
}

function Fact({ label, value }) {
  return (
    <div className="rms-fact">
      <span>{label}</span>
      <strong>{value || "—"}</strong>
    </div>
  );
}

function PlantDetail() {
  const { consumerId } = useParams();
  const navigate = useNavigate();
  const { plants, plantsReady, reportDate, removePlant, loadCurve, viewPlant, refreshToken } = useRms();
  const { can } = useAuth();
  const stored = plants.find((item) => item.consumer.consumer_id === consumerId);
  const plant = stored ? viewPlant(stored) : null;
  const [date, setDate] = useState(reportDate);
  const [month, setMonth] = useState(reportDate.slice(0, 7));
  const [curve, setCurve] = useState(null);
  const [curveError, setCurveError] = useState("");
  const [monthDays, setMonthDays] = useState([]);
  const [monthTotal, setMonthTotal] = useState(0);
  const [monthError, setMonthError] = useState("");
  const [monthBusy, setMonthBusy] = useState(false);
  const [monthEntered, setMonthEntered] = useState(0);
  const [flows, setFlows] = useState(null);
  const [flowError, setFlowError] = useState("");
  const [extraKind, setExtraKind] = useState("production-energy");
  const [extraSeries, setExtraSeries] = useState(null);
  const [extraError, setExtraError] = useState("");
  const [microSn, setMicroSn] = useState("");
  const [micro, setMicro] = useState(null);
  const [microError, setMicroError] = useState("");
  const [commandNote, setCommandNote] = useState("");
  const [activePower, setActivePower] = useState("100");
  const [reactivePower, setReactivePower] = useState("0");
  const [powerFactor, setPowerFactor] = useState("1.0");

  useEffect(() => {
    setDate(reportDate);
    setMonth(reportDate.slice(0, 7));
  }, [reportDate]);

  useEffect(() => {
    if (!consumerId || !/^\d{4}-\d{2}$/.test(month)) return undefined;
    let active = true;
    const applyMonth = (data) => {
      setMonthDays(completeMonth(month, data.days || [], reportDate));
      setMonthTotal(Number(data.total_kwh) || 0);
      setMonthEntered((data.days || []).filter((day) => day.entered_kwh != null).length);
      setMonthError("");
    };
    setMonthDays([]);
    setMonthTotal(0);
    setMonthEntered(0);
    setMonthBusy(true);
    setMonthError("");
    const path = `/api/plants/${encodeURIComponent(consumerId)}/generation-month?month=${encodeURIComponent(month)}`;
    api(path)
      .then((data) => {
        if (!active) return;
        applyMonth(data);
        if (!data.pending) return;
        window.setTimeout(() => {
          if (!active) return;
          api(path).then((next) => {
            if (active) applyMonth(next);
          }).catch(() => {});
        }, 8000);
      })
      .catch((err) => {
        if (!active) return;
        setMonthError(err.message === "Failed to fetch" ? "The plant service did not respond. Saved generation stays on this page." : err.message);
      })
      .finally(() => {
        if (active) setMonthBusy(false);
      });
    return () => {
      active = false;
    };
  }, [consumerId, month, reportDate]);

  useEffect(() => {
    if (!consumerId) return undefined;
    let active = true;
    setCurveError("");
    loadCurve(consumerId, date)
      .then((data) => {
        if (active) setCurve(data);
      })
      .catch((err) => {
        if (!active) return;
        setCurveError(err.message === "Failed to fetch" ? "The plant service did not respond." : err.message);
      });
    return () => {
      active = false;
    };
  }, [consumerId, date, loadCurve]);

  useEffect(() => {
    if (!consumerId) return undefined;
    let active = true;
    setFlows(null);
    setFlowError("");
    api(`/api/plants/${encodeURIComponent(consumerId)}/flows`)
      .then((data) => {
        if (active) setFlows(data);
      })
      .catch((err) => {
        if (active) setFlowError(err.message);
      });
    return () => {
      active = false;
    };
  }, [consumerId]);

  useEffect(() => {
    if (!consumerId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    let active = true;
    setExtraError("");
    api(`/api/plants/${encodeURIComponent(consumerId)}/series?date=${encodeURIComponent(date)}&kind=${encodeURIComponent(extraKind)}`)
      .then((data) => {
        if (active) setExtraSeries(data);
      })
      .catch((err) => {
        if (active) setExtraError(err.message === "Failed to fetch" ? "The plant service did not respond." : err.message);
      });
    return () => {
      active = false;
    };
  }, [consumerId, date, extraKind]);

  useEffect(() => {
    setMicroSn("");
    setMicro(null);
    setMicroError("");
  }, [consumerId]);

  useEffect(() => {
    const list = inverterChoices(curve, stored, consumerId);
    const first = list.find((item) => item.serial_number)?.serial_number || "";
    if (!first) return;
    setMicroSn((current) => (current && list.some((item) => item.serial_number === current) ? current : first));
  }, [curve, stored, consumerId]);

  const seenRefresh = useRef(refreshToken);
  useEffect(() => {
    if (seenRefresh.current === refreshToken) return undefined;
    seenRefresh.current = refreshToken;
    if (!consumerId) return undefined;
    let active = true;
    loadCurve(consumerId, date).then((data) => {
      if (active) setCurve(data);
    }).catch(() => {});
    api(`/api/plants/${encodeURIComponent(consumerId)}/flows`).then((data) => {
      if (active) setFlows(data);
    }).catch(() => {});
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      api(`/api/plants/${encodeURIComponent(consumerId)}/series?date=${encodeURIComponent(date)}&kind=${encodeURIComponent(extraKind)}`).then((data) => {
        if (active) setExtraSeries(data);
      }).catch(() => {});
    }
    if (microSn && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      api(`/api/plants/${encodeURIComponent(consumerId)}/micro?sn=${encodeURIComponent(microSn)}&date=${encodeURIComponent(date)}`).then((data) => {
        if (active) setMicro(data);
      }).catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [refreshToken, consumerId, date, extraKind, microSn, loadCurve]);

  useEffect(() => {
    if (!consumerId || !microSn || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    let active = true;
    setMicroError("");
    api(`/api/plants/${encodeURIComponent(consumerId)}/micro?sn=${encodeURIComponent(microSn)}&date=${encodeURIComponent(date)}`)
      .then((data) => {
        if (active) setMicro(data);
      })
      .catch((err) => {
        if (active) setMicroError(err.message === "Failed to fetch" ? "The plant service did not respond." : err.message);
      });
    return () => {
      active = false;
    };
  }, [consumerId, microSn, date]);

  const sendCommand = async (action, extra = {}) => {
    const labels = {
      micro_on: "Start this microinverter",
      micro_off: "Shut down this microinverter",
      micro_restart: "Restart this microinverter",
      power_active: `Set active power to ${extra.p_a}%`,
      power_reactive: `Set reactive power to ${extra.p_a}%`,
      power_factor: `Set the power factor to ${extra.pf_a}`,
    };
    if (!window.confirm(`${labels[action] || "Send this command"}?`)) return;
    setCommandNote("Sending the command…");
    try {
      const sent = await api(`/api/plants/${encodeURIComponent(consumerId)}/command`, {
        method: "POST",
        body: { action, ...extra },
      });
      setCommandNote("Command sent. Waiting for the device.");
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 6000));
        const result = await api(`/api/commands/${encodeURIComponent(sent.tid)}`);
        setCommandNote(result.label || "Waiting");
        if (result.done) return;
      }
    } catch (err) {
      setCommandNote(err.message);
    }
  };

  const summary = curve?.date === date ? curve.summary : emptySummary();
  const series = curve?.date === date ? curve.series || [] : [];
  const detail = plant && curve?.date === date
    ? {
      ...plant,
      dtu: curve.dtu,
      inverters: curve.inverters || [],
      meters: curve.meters?.length ? curve.meters : plant.meters,
      repeaters: curve.repeaters?.length ? curve.repeaters : plant.repeaters,
      deviceMode: curve.deviceMode || plant.deviceMode,
      registration: {
        status: curve.status || plant.registration?.status || "",
        message: curve.message || plant.registration?.message || "",
        error_code: curve.error_code || "",
      },
    }
    : plant;

  if (!plantsReady) {
    return (
      <Layout title="Plant" content="container">
        <PageHead title="Loading plant" trail={[{ label: "Plants", to: "/plants" }, { label: consumerId }]} />
      </Layout>
    );
  }

  if (!plant) {
    return (
      <Layout title="Plant not found" content="container">
        <PageHead title="Plant not found" trail={[{ label: "Plants", to: "/plants" }, { label: consumerId }]} />
        <Block>
          <Card><Card.Body>This consumer is not in the plant register. <Link to="/plants">Back to plants</Link></Card.Body></Card>
        </Block>
      </Layout>
    );
  }

  const shown = detail;
  const flowValue = (row, digits = 3) => (row?.ok ? formatNumber(row.kwh, digits) : "—");
  const pairValue = (row, key) => (row?.ok ? formatNumber(row[key], 3) : "—");
  const flowCurve = slotSeries(extraSeries?.points, flowPoint, !String(extraKind).includes("power"));
  const microCurve = slotSeries(micro?.points, (point) => point.power, false);
  const latestMicro = micro?.points?.at(-1);
  const consumer = shown.consumer;
  const state = workingState(shown, date, summary);
  const daylight = daylightCurve(series);

  const deletePlant = async () => {
    const confirmed = window.confirm("Delete this plant? When the API connection is on, this posts an empty materials list, which is how the plant API removes the plant and its devices.");
    if (!confirmed) return;
    try {
      await removePlant(consumer.consumer_id);
      navigate("/plants");
    } catch (err) {
      window.alert(err.message);
    }
  };

  const latitude = Number(consumer.latitude);
  const longitude = Number(consumer.longitude);
  const marker = plantMarker(shown, state, { selected: true });
  const metrics = [
    ["Energy", `${formatNumber(summary.total_energy_kwh, 3)} kWh`],
    ["Peak power", summary.peak_power_w ? `${formatNumber(summary.peak_power_w, 0)} W` : "—"],
    ["Peak time", formatTime(summary.peak_power_time)],
    ["Sunshine", summary.sunshine_hours ? `${formatNumber(summary.sunshine_hours, 1)} h` : "—"],
    ["CUF", summary.sunshine_hours ? `${formatNumber(summary.cuf, 2)}%` : "—"],
    ["Performance", summary.performance_ratio ? `${formatNumber(summary.performance_ratio, 1)}%` : "—"],
  ];

  return (
    <Layout title={consumerName(consumer)} content="container">
      <PageHead
        title={consumerName(consumer)}
        lead={`${consumer.district_name} · ${consumer.distribution} · ${formatNumber(plant.installation.system_capacity_kw, 2)} kW`}
        trail={[{ label: "Plants", to: "/plants" }, { label: consumer.consumer_id }]}
      >
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <Form.Control type="date" value={date} onChange={(event) => setDate(event.target.value)} style={{ width: 180 }} />
          {can("plants.write") && (
            <>
              <Button as={Link} to={`/plants/${consumer.consumer_id}/edit`} variant="primary">Update plant</Button>
              <Button variant="outline-danger" onClick={deletePlant}>Delete</Button>
            </>
          )}
        </div>
      </PageHead>

      <Block>
        <Row className="g-gs">
          <Col xs="12">
            <div className="rms-hero rms-plant-hero">
              <div>
                <p className="rms-hero-kicker">{consumer.consumer_id} · USC {consumer.uscno}</p>
                <h2>{formatNumber(summary.total_energy_kwh, 1)} <span>kWh</span></h2>
                <p>{formatDate(date)} · {consumer.district_name}, {consumer.state}</p>
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <WorkingBadge state={state} />
                  {shown.registration?.error_code && <span className="small">{shown.registration.error_code}</span>}
                </div>
                {curveError && <p className="small mt-2 mb-0">{curveError}</p>}
                {can("users") && curve?.manual_energy_kwh != null && (
                  <p className="small mt-2 mb-0">Live {formatNumber(summary.total_energy_kwh, 3)} kWh · Entered {formatNumber(curve.manual_energy_kwh, 3)} kWh. Other roles see the entered figure.</p>
                )}
              </div>
              <div className="rms-hero-stats">
                <div><span>Capacity</span><strong>{formatNumber(plant.installation.system_capacity_kw, 2)} kW</strong></div>
                <div><span>Panels</span><strong>{plant.installation.panel_count || "—"}</strong></div>
                <div><span>Inverter</span><strong>{plant.installation.inverter_capacity_kw ? `${formatNumber(plant.installation.inverter_capacity_kw, 2)} kW` : "—"}</strong></div>
              </div>
            </div>
          </Col>

          <Col lg="7">
            <Card className="h-100">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Site</h3>
                    <div className="rms-chart-sub">{Number.isFinite(latitude) ? latitude.toFixed(5) : "—"}, {Number.isFinite(longitude) ? longitude.toFixed(5) : "—"}</div>
                  </div>
                  <Link to="/plants/map" className="rms-pill-btn">All sites <span>→</span></Link>
                </div>
                {marker ? <SiteMap markers={[marker]} height={320} /> : <p className="text-light mb-0">This plant has no coordinates yet.</p>}
              </Card.Body>
            </Card>
          </Col>
          <Col lg="5">
            <Card className="h-100">
              <Card.Body>
                <h3 className="rms-chart-title mb-3">Plant profile</h3>
                <Fact label="Address" value={[consumer.address_line1, consumer.address_line2 !== consumer.address_line1 ? consumer.address_line2 : "", consumer.district_name, consumer.state, consumer.pincode].filter(Boolean).join(", ")} />
                <Fact label="DISCOM" value={discomName(shown) || "—"} />
                <Fact label="Block / panchayat" value={[consumer.block_name || consumer.divname, consumer.panchayat_name || consumer.subname, siteVillage(consumer) || consumer.secname].filter(Boolean).join(" · ")} />
                <Fact label="Mobile" value={consumer.mobile_primary} />
                <Fact label="Installation" value={plant.installation.completion_date ? (/^\d{4}-\d{2}-\d{2}$/.test(plant.installation.completion_date) ? formatDate(plant.installation.completion_date) : formatWhen(plant.installation.completion_date)) : "—"} />
              </Card.Body>
            </Card>
          </Col>

          <Col xs="12">
            <Card className="overflow-hidden">
              <div className="rms-metric-strip">
                {metrics.map(([label, value]) => (
                  <article key={label}>
                    <div className="rms-kicker">{label}</div>
                    <strong>{value}</strong>
                  </article>
                ))}
              </div>
            </Card>
          </Col>

          <Col xs="12">
            <Card>
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Daily generation</h3>
                    <div className="rms-chart-sub">
                      {monthBusy ? "Reading this month." : `${formatNumber(monthTotal, 3)} kWh in ${formatDate(`${month}-01`).replace(/^\d{2}\s/, "")}`}
                    </div>
                    {can("users") && monthEntered > 0 && (
                      <div className="rms-chart-sub">{monthEntered} {monthEntered === 1 ? "day has" : "days have"} entered generation. Other roles see those figures.</div>
                    )}
                  </div>
                  <Form.Control type="month" value={month} max={reportDate.slice(0, 7)} onChange={(event) => setMonth(event.target.value)} style={{ width: 170 }} />
                </div>
                {monthError && <p className="text-danger mb-3">{monthError}</p>}
                <div className="rms-month-chart" data-days={monthDays.length}>
                  <div style={{ height: 320, width: "100%", minWidth: monthDays.length > 0 ? monthDays.length * 28 : undefined }}>
                    <EnergyBars
                      full
                      labels={monthDays.map((day) => String(Number(day.date.slice(8, 10))))}
                      values={monthDays.map((day) => day.kwh)}
                    />
                  </div>
                </div>
              </Card.Body>
            </Card>
          </Col>

          <Col lg="6">
            <Card className="h-100">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Power</h3>
                    <div className="rms-chart-sub">06:00–18:30 · {formatDate(date)}{curve?.source === "api" ? "" : " · No reading yet"}</div>
                  </div>
                </div>
                <div style={{ height: 280 }}>
                  <TrendArea day labels={daylight.map((slot) => slot.label)} values={daylight.map((slot) => slot.power)} series="Power (W)" color="#1d4ed8" />
                </div>
              </Card.Body>
            </Card>
          </Col>
          <Col lg="6">
            <Card className="h-100">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Cumulative energy</h3>
                    <div className="rms-chart-sub">06:00–18:30 · running total, kWh</div>
                  </div>
                </div>
                <div style={{ height: 280 }}>
                  <TrendArea day labels={daylight.map((slot) => slot.label)} values={daylight.map((slot) => slot.energy)} series="Energy (kWh)" color="#1d4ed8" />
                </div>
              </Card.Body>
            </Card>
          </Col>

          <Col xs="12">
            <Card>
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Energy flows</h3>
                    <div className="rms-chart-sub">Consumption, grid, battery, and PV meter for today. A dash means this plant has no reading of that kind.</div>
                  </div>
                </div>
                {flowError && <p className="text-danger">{flowError}</p>}
                <div className="rms-metric-strip">
                  <article><div className="rms-kicker">Consumption</div><strong>{flowValue(flows?.consumption)} kWh</strong></article>
                  <article><div className="rms-kicker">Grid import</div><strong>{pairValue(flows?.grid, "importKwh")} kWh</strong></article>
                  <article><div className="rms-kicker">Grid export</div><strong>{pairValue(flows?.grid, "exportKwh")} kWh</strong></article>
                  <article><div className="rms-kicker">Battery charge</div><strong>{pairValue(flows?.battery, "importKwh")} kWh</strong></article>
                  <article><div className="rms-kicker">Battery discharge</div><strong>{pairValue(flows?.battery, "exportKwh")} kWh</strong></article>
                  <article><div className="rms-kicker">PV meter</div><strong>{flowValue(flows?.meter)} kWh</strong></article>
                </div>
                <div className="d-flex flex-wrap gap-2 align-items-end mt-3">
                  <Form.Select value={extraKind} onChange={(event) => setExtraKind(event.target.value)} style={{ maxWidth: 320 }}>
                    <option value="grid-power">Grid power</option>
                    <option value="consumption-power">Consumption power</option>
                    <option value="battery-power">Battery power</option>
                    <option value="pv-power">PV meter power</option>
                    <option value="production-energy">Production energy</option>
                    <option value="consumption-energy">Consumption energy</option>
                    <option value="grid-energy">Grid energy</option>
                    <option value="battery-energy">Battery energy</option>
                    <option value="pv-energy">PV meter energy</option>
                  </Form.Select>
                </div>
                <p className="rms-chart-sub mt-2 mb-0">
                  {extraSeries ? (flowCurve.empty ? "No points for this day." : "06:00–18:30") : "Reading this curve."}
                  {extraKind === "grid-power" ? " Negative power is import from the grid. Positive power is export." : ""}
                  {extraKind === "battery-power" ? " Negative power is charging. Positive power is discharging." : ""}
                  {extraKind.endsWith("energy") && extraKind !== "production-energy" && extraKind !== "consumption-energy" && extraKind !== "pv-energy" ? " The line is export minus import." : ""}
                </p>
                {extraError && <p className="text-danger mt-3 mb-0">{extraError}</p>}
                {extraSeries && !flowCurve.empty && (
                  <div style={{ height: 280 }} className="mt-3">
                    <TrendArea
                      day
                      labels={flowCurve.slots.map((slot) => slot.label)}
                      values={flowCurve.slots.map((slot) => slot.value)}
                      series={String(extraKind).includes("power") ? "Power (W)" : "Energy (kWh)"}
                      unit={String(extraKind).includes("power") ? "W" : "kWh"}
                      color="#1d4ed8"
                    />
                  </div>
                )}
              </Card.Body>
            </Card>
          </Col>

          <Col xs="12">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title mb-3">Microinverter</h3>
                <div className="d-flex flex-wrap gap-2 align-items-end">
                  <Form.Select value={microSn} onChange={(event) => setMicroSn(event.target.value)} style={{ maxWidth: 280 }}>
                    <option value="">Choose a microinverter</option>
                    {inverterChoices(curve, stored, consumerId).map((item) => (
                      <option key={item.serial_number} value={item.serial_number}>{item.serial_number}{item.model ? ` · ${item.model}` : ""}</option>
                    ))}
                  </Form.Select>
                </div>
                <p className="rms-chart-sub mt-2 mb-0">
                  {microSn ? (micro ? (microCurve.empty ? "No module points for this day." : "AC power, 06:00–18:30") : "Reading this module.") : "This plant has no microinverter serial yet."}
                </p>
                {microError && <p className="text-danger mt-3 mb-0">{microError}</p>}
                {micro && !microCurve.empty && (
                  <div style={{ height: 280 }} className="mt-3">
                    <TrendArea
                      day
                      labels={microCurve.slots.map((slot) => slot.label)}
                      values={microCurve.slots.map((slot) => slot.value)}
                      series="AC power (W)"
                      unit="W"
                      color="#1d4ed8"
                    />
                  </div>
                )}
                {latestMicro && (
                  <>
                    <div className="rms-metric-strip mt-3">
                      <article><div className="rms-kicker">AC power</div><strong>{formatNumber(latestMicro.power, 1)} W</strong></article>
                      <article><div className="rms-kicker">Voltage</div><strong>{formatNumber(latestMicro.voltage, 1)} V</strong></article>
                      <article><div className="rms-kicker">Frequency</div><strong>{formatNumber(latestMicro.frequency, 1)} Hz</strong></article>
                      <article><div className="rms-kicker">Temperature</div><strong>{formatNumber(latestMicro.temperature, 1)} °C</strong></article>
                      <article><div className="rms-kicker">Time</div><strong>{latestMicro.time}</strong></article>
                    </div>
                    <div className="table-responsive mt-3">
                      <Table className="rms-table">
                        <thead>
                          <tr>
                            <th>Port</th>
                            <th className="rms-num">Power W</th>
                            <th className="rms-num">Voltage V</th>
                            <th className="rms-num">Current A</th>
                            <th className="rms-num">Today Wh</th>
                          </tr>
                        </thead>
                        <tbody>
                          {latestMicro.ports.map((port) => (
                            <tr key={port.port}>
                              <td>{port.port}</td>
                              <td className="rms-num">{formatNumber(port.power, 1)}</td>
                              <td className="rms-num">{formatNumber(port.voltage, 1)}</td>
                              <td className="rms-num">{formatNumber(port.current, 2)}</td>
                              <td className="rms-num">{formatNumber(port.energyWh, 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  </>
                )}
                {can("plants.write") && (
                  <div className="mt-4">
                    <h3 className="rms-chart-title mb-2">Device commands</h3>
                    <p className="rms-chart-sub">Start, shut down, or restart the selected microinverter. Power settings apply to the whole plant. Reactive power and power factor need a DTU-Pro.</p>
                    <div className="d-flex flex-wrap gap-2 mb-3">
                      <Button size="sm" variant="outline-primary" disabled={!microSn} onClick={() => sendCommand("micro_on", { sn: microSn })}>Start</Button>
                      <Button size="sm" variant="outline-danger" disabled={!microSn} onClick={() => sendCommand("micro_off", { sn: microSn })}>Shut down</Button>
                      <Button size="sm" variant="outline-primary" disabled={!microSn} onClick={() => sendCommand("micro_restart", { sn: microSn })}>Restart</Button>
                    </div>
                    <div className="d-flex flex-wrap gap-2 align-items-end">
                      <Form.Group>
                        <Form.Label>Active power %</Form.Label>
                        <Form.Control type="number" min="2" max="100" value={activePower} onChange={(event) => setActivePower(event.target.value)} style={{ width: 120 }} />
                      </Form.Group>
                      <Button size="sm" onClick={() => sendCommand("power_active", { p_a: Number(activePower) })}>Apply</Button>
                      <Form.Group>
                        <Form.Label>Reactive %</Form.Label>
                        <Form.Control type="number" min="-50" max="50" value={reactivePower} onChange={(event) => setReactivePower(event.target.value)} style={{ width: 120 }} />
                      </Form.Group>
                      <Button size="sm" variant="outline-primary" onClick={() => sendCommand("power_reactive", { p_a: Number(reactivePower) })}>Apply</Button>
                      <Form.Group>
                        <Form.Label>Power factor</Form.Label>
                        <Form.Control value={powerFactor} onChange={(event) => setPowerFactor(event.target.value)} style={{ width: 120 }} />
                      </Form.Group>
                      <Button size="sm" variant="outline-primary" onClick={() => sendCommand("power_factor", { pf_a: powerFactor })}>Apply</Button>
                    </div>
                    {commandNote && <p className="mt-3 mb-0">{commandNote}</p>}
                  </div>
                )}
              </Card.Body>
            </Card>
          </Col>

          <Col lg="5">
            <Card className="h-100">
              <Card.Body>
                <h3 className="rms-chart-title mb-3">Devices</h3>
                <div className="table-responsive">
                <Table className="rms-table align-middle">
                  <thead>
                    <tr>
                      <th>Device</th>
                      <th>Model</th>
                      <th>Serial</th>
                      <th>Version</th>
                      <th>Status</th>
                      <th>Last seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>DTU</td>
                      <td>{shown.dtu?.model || "—"}</td>
                      <td className="rms-mono">{shown.dtu?.serial_number || "—"}</td>
                      <td>{[shown.dtu?.software, shown.dtu?.hardware].filter(Boolean).join(" / ") || "—"}</td>
                      <td><DeviceBadge status={shown.dtu?.status} /></td>
                      <td>{formatWhen(shown.dtu?.last_seen)}</td>
                    </tr>
                    {(shown.inverters || []).map((inverter) => (
                      <tr key={inverter.serial_number}>
                        <td>{inverter.type === 6 ? "Inverter" : "Microinverter"}</td>
                        <td>{inverter.model || "—"}</td>
                        <td className="rms-mono">{inverter.serial_number}</td>
                        <td>{[inverter.software, inverter.hardware].filter(Boolean).join(" / ") || "—"}</td>
                        <td><DeviceBadge status={inverter.status} /></td>
                        <td>{formatWhen(inverter.last_seen)}</td>
                      </tr>
                    ))}
                    {(shown.meters || plant.meters || []).map((meter) => (
                      <tr key={`meter-${meter.serial_number}-${meter.location}`}>
                        <td>Meter{meter.location ? ` ${meter.location}` : ""}</td>
                        <td>{meter.model || "—"}</td>
                        <td className="rms-mono">{meter.serial_number}</td>
                        <td>—</td>
                        <td><DeviceBadge status={meter.status} /></td>
                        <td>{formatWhen(meter.last_seen)}</td>
                      </tr>
                    ))}
                    {(shown.repeaters || plant.repeaters || []).map((item) => (
                      <tr key={`repeater-${item.serial_number}`}>
                        <td>Repeater</td>
                        <td>{item.model || "—"}</td>
                        <td className="rms-mono">{item.serial_number}</td>
                        <td>—</td>
                        <td><DeviceBadge status={item.status} /></td>
                        <td>{formatWhen(item.last_seen)}</td>
                      </tr>
                    ))}
                    {(shown.inverters || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="text-light">No microinverter is linked.</td>
                      </tr>
                    )}
                  </tbody>
                </Table>
                </div>
              </Card.Body>
            </Card>
          </Col>

          <Col lg="7">
            <Card className="h-100">
              <Card.Body>
                <h5 className="title mb-3">Materials</h5>
                <div className="table-responsive">
                <Table className="rms-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Serial number</th>
                      <th className="rms-num">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plant.materials.map((item) => (
                      <tr key={`${item.material_type}-${item.serial_number}`}>
                        <td>{item.material_name}</td>
                        <td>{item.material_type}</td>
                        <td className="rms-mono">{item.serial_number}</td>
                        <td className="rms-num">{item.quantity}</td>
                      </tr>
                    ))}
                    {plant.materials.length === 0 && (
                      <tr>
                        <td colSpan={4} className="text-light">No materials. An empty materials list is how the plant API deletes a plant.</td>
                      </tr>
                    )}
                  </tbody>
                </Table>
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Block>
    </Layout>
  );
}

export default PlantDetail;
