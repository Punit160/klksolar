import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Col, Row } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { EnergyBars, TrendArea } from "./charts";
import { useRms } from "../../data/RmsContext";
import { CO2_KG_PER_KWH, consumerName, fleetGroup, formatDate, formatNumber, workingState } from "../../data/rmsData";
import { WorkingBadge } from "./bits";
import SiteMap, { plantMarker } from "./SiteMap";

const STATES = [
  { key: "generating", label: "Generating", color: "#10B981" },
  { key: "partial", label: "Partial", color: "#F97316" },
  { key: "offline", label: "DTU offline", color: "#EF4444" },
  { key: "none", label: "No generation", color: "#94A3B8" },
];

const DISTRICT_VIEWS = [
  { key: "energy", label: "Energy", unit: "kWh", hint: "Today’s kWh", color: "#2563eb", to: "/reports", link: "Open report" },
  { key: "capacity", label: "Capacity", unit: "kW", hint: "Installed kW", color: "#1d4ed8", to: "/plants", link: "All plants" },
  { key: "yield", label: "Yield", unit: "kWh/kW", hint: "kWh per installed kW", color: "#059669", to: "/reports/generation", link: "Generation report" },
  { key: "generating", label: "Generating", unit: "plants", hint: "Plants generating today", color: "#059669", to: "/reports/working", link: "Working report" },
];

function useCount(value, digits) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = Number(value) || 0;
    if (reduce) {
      setShown(target);
      return undefined;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now) => {
      const progress = Math.min(1, (now - start) / 800);
      setShown(target * (1 - (1 - progress) ** 3));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return formatNumber(shown, digits);
}

function Glyph({ name }) {
  const paths = {
    plant: "M4 20h16M12 20V8M8 12h8M9 8l3-4 3 4",
    bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
    signal: "M4 18v-3M9 18V9M14 18V5M19 18v-6",
    week: "M5 4h14v16H5zM5 9h14M8 4v3M16 4v3",
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function Dashboard() {
  const { plants, plantsReady, reportDate, fleet, fleetReady, fleetError, summaryFor, viewPlant } = useRms();
  const [range, setRange] = useState("today");
  const [districtView, setDistrictView] = useState("energy");

  const stats = useMemo(() => {
    const summaries = plants.map((plant) => {
      const view = viewPlant(plant);
      const summary = summaryFor(plant);
      const state = workingState(view, reportDate, summary);
      return { plant: view, summary, state, group: fleetGroup(state.key) };
    });
    const energy = summaries.reduce((sum, item) => sum + item.summary.total_energy_kwh, 0);
    const capacity = plants.reduce((sum, plant) => sum + Number(plant.installation.system_capacity_kw || 0), 0);
    const counts = { generating: 0, partial: 0, offline: 0, none: 0 };
    summaries.forEach((item) => { counts[item.group] += 1; });
    const onlineDtus = summaries.filter((item) => item.plant.dtu?.status === "online").length;
    const districts = {};
    summaries.forEach(({ plant, summary, group }) => {
      const key = plant.consumer.district_name || "Not assigned";
      if (!districts[key]) districts[key] = { district: key, plants: 0, generating: 0, capacity: 0, energy: 0 };
      const row = districts[key];
      row.plants += 1;
      if (group === "generating") row.generating += 1;
      row.capacity += Number(plant.installation.system_capacity_kw || 0);
      row.energy += summary.total_energy_kwh;
    });
    const attention = summaries
      .filter((item) => item.group === "offline" || item.group === "partial")
      .sort((a, b) => Number(a.group === "partial") - Number(b.group === "partial") || consumerName(a.plant.consumer).localeCompare(consumerName(b.plant.consumer)));
    const markers = summaries.map((item) => plantMarker(item.plant, item.state)).filter(Boolean);
    return { energy, capacity, counts, onlineDtus, districts: Object.values(districts), attention, markers };
  }, [plants, reportDate, summaryFor, viewPlant]);

  const history = fleet.history?.length ? fleet.history : (fleet.trend || []);
  const week = (fleet.trend || []).reduce((sum, item) => sum + Number(item.kwh || 0), 0);
  const rangeDays = range === "30d" ? history : history.slice(-7);
  const fleetLabels = rangeDays.map((item) => formatDate(item.date).replace(/ 2026/, ""));
  const fleetValues = rangeDays.map((item) => Number(item.kwh.toFixed(2)));
  const fleetTotal = fleetValues.reduce((sum, value) => sum + value, 0);
  const fleetAvg = fleetValues.length ? fleetTotal / fleetValues.length : 0;
  const bestIndex = fleetValues.reduce((best, value, index) => (value > fleetValues[best] ? index : best), 0);
  const previousEnergy = fleet.trend?.length > 1 ? Number(fleet.trend[fleet.trend.length - 2].kwh) : null;
  const dayDelta = previousEnergy == null ? null : stats.energy - previousEnergy;
  const curve = fleet.curve || [];
  const ranked = (key) => [...stats.districts]
    .map((row) => ({ ...row, yield: row.capacity > 0 ? Number((row.energy / row.capacity).toFixed(3)) : 0 }))
    .sort((a, b) => b[key] - a[key]);
  const activeDistrict = DISTRICT_VIEWS.find((item) => item.key === districtView);
  const districtRows = ranked(activeDistrict.key);
  const districtMax = Math.max(...districtRows.map((row) => Number(row[activeDistrict.key]) || 0), 0);
  const energyText = useCount(stats.energy, 1);
  const plantText = useCount(plants.length, 0);
  const capacityText = useCount(stats.capacity, 1);
  const onlineText = useCount(stats.onlineDtus, 0);
  const weekText = useCount(week, 1);
  const loading = !plantsReady || !fleetReady;
  const total = plants.length || 1;

  return (
    <Layout title="Dashboard" content="container">
      <Block>
        {fleetError && <p className="text-danger mb-3">{fleetError}</p>}
        {loading ? (
          <div className="rms-skeleton rms-skeleton-hero" />
        ) : (
          <section className="rms-overview">
            <div className="rms-overview-head">
              <div>
                <span className="rms-live-tag"><i /> Live plants</span>
                <h2 className="rms-hero-kicker">Today’s generation</h2>
              </div>
              <div className="rms-range" role="tablist" aria-label="Chart range">
                {[["today", "Today"], ["7d", "7D"], ["30d", "30D"]].map(([key, label]) => (
                  <button key={key} type="button" className={range === key ? "is-on" : ""} onClick={() => setRange(key)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="rms-overview-body">
              <div className="rms-overview-figure">
                <p className="rms-overview-value">{energyText}<em>kWh</em></p>
                <p className="rms-overview-meta">
                  {formatDate(reportDate)}
                  {dayDelta != null && <strong className={dayDelta >= 0 ? "is-up" : "is-down"}>{dayDelta >= 0 ? "▲" : "▼"} {formatNumber(Math.abs(dayDelta), 1)} kWh vs yesterday</strong>}
                </p>
                <dl className="rms-overview-facts">
                  <div>
                    <dt>Specific yield</dt>
                    <dd>{formatNumber(stats.capacity > 0 ? stats.energy / stats.capacity : 0, 3)}<small>kWh/kW</small></dd>
                  </div>
                  <div>
                    <dt>CO₂ avoided</dt>
                    <dd>{formatNumber(stats.energy * CO2_KG_PER_KWH, 1)}<small>kg</small></dd>
                  </div>
                </dl>
              </div>
              <div className="rms-overview-chart">
                <span>{range === "today" && curve.length > 1 ? "Power through the day, kW" : range === "30d" ? "Last 30 stored days" : "Last 7 stored days"}</span>
                <div className="rms-overview-plot">
                  {range === "today" && curve.length > 1 ? (
                    <TrendArea labels={curve.map((item) => item.time)} values={curve.map((item) => item.kw)} series="Power (kW)" color="#1d4ed8" unit="kW" sparse />
                  ) : (
                    <TrendArea
                      labels={rangeDays.map((item) => formatDate(item.date).replace(/ 2026/, ""))}
                      values={rangeDays.map((item) => Number(item.kwh.toFixed(2)))}
                      series="Energy (kWh)"
                      color="#1d4ed8"
                      unit="kWh"
                    />
                  )}
                </div>
              </div>
            </div>
            <div className="rms-mini-row">
              <div><i className="is-blue"><Glyph name="plant" /></i><span>Plants</span><strong>{plantText}</strong></div>
              <div><i className="is-blue"><Glyph name="bolt" /></i><span>Installed kW</span><strong>{capacityText}</strong></div>
              <div><i className="is-green"><Glyph name="signal" /></i><span>DTUs online</span><strong>{onlineText}</strong></div>
              <div><i className="is-blue"><Glyph name="week" /></i><span>This week</span><strong>{weekText}<small>kWh</small></strong></div>
            </div>
          </section>
        )}

        <div className="rms-stack-card">
          <div className="rms-stack" aria-hidden="true">
            {STATES.map((item) => (
              <i key={item.key} className={stats.counts[item.key] ? "is-live" : ""} style={{ width: `${(stats.counts[item.key] / total) * 100}%`, background: item.color }} />
            ))}
          </div>
          <div className="rms-state-cards">
            {STATES.map((item) => {
              const share = (stats.counts[item.key] / total) * 100;
              return (
                <Link key={item.key} className={`rms-state-card is-${item.key}`} style={{ "--tone": item.color }} to={`/plants?status=${item.key}`}>
                  <span>{item.label}</span>
                  <em>{formatNumber(share, 1)}%</em>
                  <strong>{formatNumber(stats.counts[item.key])}</strong>
                  <b className="rms-state-meter"><i style={{ width: `${share}%` }} /></b>
                </Link>
              );
            })}
          </div>
        </div>

        <Row className="g-gs">
          <Col lg="5">
            <Card className="h-100">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Needs attention</h3>
                    <div className="rms-chart-sub">{formatNumber(stats.attention.length)} DTUs offline or partial</div>
                  </div>
                  <Link to="/reports/working?status=offline" className="rms-pill-btn">Working report <span>→</span></Link>
                </div>
                <ul className="rms-attention">
                  {stats.attention.slice(0, 5).map((item) => (
                    <li key={item.plant.consumer.consumer_id}>
                      <div>
                        <strong>{consumerName(item.plant.consumer) || item.plant.consumer.consumer_id}</strong>
                        <small>{item.plant.consumer.district_name || "District not set"}</small>
                      </div>
                      <WorkingBadge state={item.state} />
                      <Link className="rms-pill-btn" to={`/plants/${item.plant.consumer.consumer_id}`}>View <span>→</span></Link>
                    </li>
                  ))}
                </ul>
              </Card.Body>
            </Card>
          </Col>
          <Col lg="7">
            <Card className="h-100">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Plant map</h3>
                    <div className="rms-chart-sub">{formatNumber(stats.markers.length)} plants with coordinates</div>
                  </div>
                  <Link to="/plants/map" className="rms-pill-btn">Open map <span>→</span></Link>
                </div>
                {stats.markers.length ? <SiteMap markers={stats.markers} height={300} /> : <p className="rms-chart-sub">No coordinates on the plants yet.</p>}
              </Card.Body>
            </Card>
          </Col>

          <Col lg="7">
            <Card className="h-100 rms-panel">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Fleet generation</h3>
                    <div className="rms-chart-sub">{range === "30d" ? "Last 30 stored days" : "Last 7 days"} · darkest bar is today · dashed line is the average</div>
                  </div>
                  <Link to="/reports/generation" className="rms-pill-btn">Generation report <span>→</span></Link>
                </div>
                <div className="rms-fleet-stats">
                  <div><span>Total</span><strong>{formatNumber(fleetTotal, 1)}<small>kWh</small></strong></div>
                  <div><span>Average</span><strong>{formatNumber(fleetAvg, 1)}<small>kWh</small></strong></div>
                  <div><span>Best day</span><strong>{fleetLabels[bestIndex] || "—"}<small>{fleetValues.length ? `${formatNumber(fleetValues[bestIndex], 1)} kWh` : ""}</small></strong></div>
                </div>
                <div className="rms-fleet-chart">
                  <EnergyBars labels={fleetLabels} values={fleetValues} todayIndex={fleetValues.length - 1} average />
                </div>
              </Card.Body>
            </Card>
          </Col>
          <Col lg="5">
            <Card className="h-100 rms-panel">
              <Card.Body>
                <div className="rms-chart-head">
                  <div>
                    <h3 className="rms-chart-title">Districts</h3>
                    <div className="rms-chart-sub">{activeDistrict.hint}</div>
                  </div>
                  <Link to={activeDistrict.to} className="rms-pill-btn">{activeDistrict.link} <span>→</span></Link>
                </div>
                <div className="rms-metric-tabs" role="tablist" aria-label="District comparison">
                  {DISTRICT_VIEWS.map((item) => (
                    <button key={item.key} type="button" className={districtView === item.key ? "is-on" : ""} onClick={() => setDistrictView(item.key)}>{item.label}</button>
                  ))}
                </div>
                <ol className="rms-rank-list">
                  {districtRows.map((row, index) => {
                    const value = Number(row[activeDistrict.key]) || 0;
                    const digits = activeDistrict.key === "generating" ? 0 : activeDistrict.key === "yield" ? 3 : 1;
                    const width = districtMax > 0 ? (value / districtMax) * 100 : 0;
                    return (
                      <li key={row.district}>
                        <span className={index === 0 ? "is-lead" : ""} style={index === 0 ? { background: activeDistrict.color } : undefined}>{index + 1}</span>
                        <div>
                          <strong>{row.district}</strong>
                          <small>{formatNumber(row.plants)} plants</small>
                          <b style={{ "--bar": activeDistrict.color }}><i style={{ width: `${width}%` }} /></b>
                        </div>
                        <em>{formatNumber(value, digits)}<small>{activeDistrict.unit}</small></em>
                      </li>
                    );
                  })}
                </ol>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Block>
    </Layout>
  );
}

export default Dashboard;
