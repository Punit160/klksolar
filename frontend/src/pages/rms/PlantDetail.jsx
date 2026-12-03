import { useEffect, useState } from "react";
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

function daylightCurve(points) {
  const byTime = new Map();
  for (const point of points) {
    const time = String(point.timestamp || "").slice(11, 16);
    if (!/^\d{2}:\d{2}$/.test(time)) continue;
    const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    if (minutes < 6 * 60 || minutes > 18 * 60 + 30) continue;
    byTime.set(time, point);
  }
  let lastKnown = -1;
  for (const time of byTime.keys()) {
    const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    if (minutes > lastKnown) lastKnown = minutes;
  }
  const slots = [];
  for (let minutes = 6 * 60; minutes <= 18 * 60 + 30; minutes += 15) {
    const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    const point = byTime.get(time);
    const known = point || (lastKnown >= 0 && minutes < lastKnown ? { power_w: 0, energy_kwh: 0 } : null);
    slots.push({
      label: DAY_MARKS.has(time) ? time : "",
      power: known ? known.power_w : null,
      energy: known ? known.energy_kwh : null,
    });
  }
  return slots;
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
  const { plants, plantsReady, reportDate, removePlant, loadCurve, viewPlant } = useRms();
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

  const summary = curve?.date === date ? curve.summary : emptySummary();
  const series = curve?.date === date ? curve.series || [] : [];
  const detail = plant && curve?.date === date
    ? {
      ...plant,
      dtu: curve.dtu,
      inverters: curve.inverters || [],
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

          <Col lg="5">
            <Card className="h-100">
              <Card.Body>
                <h3 className="rms-chart-title mb-3">Devices</h3>
                <div className="table-responsive">
                <Table className="rms-table align-middle">
                  <thead>
                    <tr>
                      <th>Device</th>
                      <th>Serial</th>
                      <th>Status</th>
                      <th>Last seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>DTU</td>
                      <td className="rms-mono">{shown.dtu?.serial_number || "—"}</td>
                      <td><DeviceBadge status={shown.dtu?.status} /></td>
                      <td>{formatWhen(shown.dtu?.last_seen)}</td>
                    </tr>
                    {(shown.inverters || []).map((inverter) => (
                      <tr key={inverter.serial_number}>
                        <td>Microinverter</td>
                        <td className="rms-mono">{inverter.serial_number}</td>
                        <td><DeviceBadge status={inverter.status} /></td>
                        <td>{formatWhen(inverter.last_seen)}</td>
                      </tr>
                    ))}
                    {(shown.inverters || []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="text-light">No microinverter is linked.</td>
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
