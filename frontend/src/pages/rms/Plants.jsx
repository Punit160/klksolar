import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { Icon } from "../../components";
import { useRms } from "../../data/RmsContext";
import { useAuth } from "../../data/AuthContext";
import {
  consumerName,
  discomName,
  fleetGroup,
  formatDate,
  formatNumber,
  siteVillage,
  workingState,
} from "../../data/rmsData";
import { DeviceBadge, EnteredNote, PageHead, TablePager, usePaged, WorkingBadge } from "./bits";

function hasSite(plant) {
  const latitude = Number(plant.consumer?.latitude);
  const longitude = Number(plant.consumer?.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) && (Math.abs(latitude) > 0.01 || Math.abs(longitude) > 0.01);
}

function siteLabel(plant) {
  if (!hasSite(plant)) return "";
  const latitude = Number(plant.consumer.latitude);
  const longitude = Number(plant.consumer.longitude);
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

function Plants() {
  const { plants, plantsReady, reportDate, summaryFor, viewPlant } = useRms();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [discom, setDiscom] = useState("");
  const [district, setDistrict] = useState("");
  const requested = params.get("status");
  const status = ["generating", "partial", "offline", "none", "active"].includes(requested) ? requested : "all";
  const setStatus = (key) => {
    const next = new URLSearchParams(params);
    if (key && key !== "all") next.set("status", key);
    else next.delete("status");
    setParams(next, { replace: true });
  };

  const discoms = useMemo(() => [...new Set(plants.map((plant) => discomName(plant)).filter(Boolean))].sort(), [plants]);
  const districts = useMemo(() => [...new Set(plants.map((plant) => plant.consumer.district_name).filter(Boolean))].sort(), [plants]);
  const located = plants.filter(hasSite).length;

  const rows = plants.filter((plant) => {
    const consumer = plant.consumer;
    const haystack = `${consumer.consumer_id} ${consumer.uscno} ${consumerName(consumer)} ${consumer.district_name} ${siteVillage(consumer)} ${consumer.block_name || ""} ${siteLabel(plant)}`.toLowerCase();
    if (query && !haystack.includes(query.trim().toLowerCase())) return false;
    if (discom && discomName(plant) !== discom) return false;
    if (district && consumer.district_name !== district) return false;
    if (status !== "all") {
      const state = workingState(viewPlant(plant), reportDate, summaryFor(plant));
      const group = fleetGroup(state.key);
      if (status === "active" ? group !== "generating" && group !== "partial" : group !== status) return false;
    }
    return true;
  }).sort((a, b) => Number(hasSite(b)) - Number(hasSite(a)));

  const statusCounts = plants.reduce((counts, plant) => {
    const state = workingState(viewPlant(plant), reportDate, summaryFor(plant));
    counts[fleetGroup(state.key)] += 1;
    return counts;
  }, { generating: 0, partial: 0, offline: 0, none: 0 });
  const pager = usePaged(rows);

  return (
    <Layout title="Plants" content="container">
      <PageHead title="Plants" lead={`${plants.length} plants · ${located} with map coordinates · ${formatDate(reportDate)}`} trail={[{ label: "All plants" }]}>
        <div className="d-flex gap-2">
          {can("import") && (
            <Button as={Link} to="/plants/import" variant="outline-primary">
              <Icon name="upload" />
              <span>Import</span>
            </Button>
          )}
          <Button as={Link} to="/plants/map" variant="outline-primary">
            <Icon name="map" />
            <span>Site map</span>
          </Button>
          {can("plants.write") && (
            <Button as={Link} to="/plants/register" variant="primary">
              <Icon name="plus" />
              <span>Register plant</span>
            </Button>
          )}
        </div>
      </PageHead>

      <Block>
        <Card>
          <Card.Body>
            <Row className="g-3 rms-filters">
              <Col md="5">
                <Form.Control value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search consumer, USC number, or name" />
              </Col>
              <Col md="3">
                <Form.Select value={discom} onChange={(event) => setDiscom(event.target.value)}>
                  <option value="">All DISCOMs</option>
                  {discoms.map((item) => <option key={item}>{item}</option>)}
                </Form.Select>
              </Col>
              <Col md="3">
                <Form.Select value={district} onChange={(event) => setDistrict(event.target.value)}>
                  <option value="">All Districts</option>
                  {districts.map((item) => <option key={item}>{item}</option>)}
                </Form.Select>
              </Col>
            </Row>
            <div className="rms-status-filters">
              {[
                ["all", `Total (${plants.length})`, "#1f2937"],
                ["generating", `Generating (${statusCounts.generating})`, "#10B981"],
                ["partial", `Partial (${statusCounts.partial})`, "#F97316"],
                ["offline", `Offline (${statusCounts.offline})`, "#EF4444"],
                ["none", `No generation (${statusCounts.none})`, "#94A3B8"],
              ].map(([key, label, color]) => (
                <button key={key} type="button" className={status === key || (status === "active" && (key === "generating" || key === "partial")) ? "is-on" : ""} onClick={() => setStatus(key)}>
                  <i className="rms-dot" style={{ color }} />
                  {label}
                </button>
              ))}
            </div>
            <div className="table-responsive">
              <Table hover className="rms-table align-middle">
                <thead>
                  <tr>
                    <th>Consumer</th>
                    <th>USC no.</th>
                    <th>Site</th>
                    <th>DISCOM</th>
                    <th className="rms-num">Capacity</th>
                    <th>DTU</th>
                    <th className="rms-num">Today kWh</th>
                    <th className="rms-num">CUF</th>
                    <th>Working</th>
                    <th>Connection</th>
                    {can("plants.write") && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map((item) => {
                    const plant = viewPlant(item);
                    const summary = summaryFor(item);
                    return (
                      <tr key={plant.consumer.consumer_id}>
                        <td>
                          <div className="rms-who">
                            <Link to={`/plants/${plant.consumer.consumer_id}`}>{consumerName(plant.consumer)}</Link>
                            <span>{plant.consumer.consumer_id} · SID {plant.sid}</span>
                          </div>
                        </td>
                        <td className="rms-mono">{plant.consumer.uscno}</td>
                        <td>
                          <div className="rms-who">
                            <strong>{plant.consumer.district_name || "—"}</strong>
                            <span>{[plant.consumer.block_name, siteVillage(plant.consumer)].filter(Boolean).join(" · ") || "—"}</span>
                          </div>
                        </td>
                        <td>{discomName(plant) ? <span className="rms-chip">{discomName(plant)}</span> : "—"}</td>
                        <td className="rms-num">{formatNumber(plant.installation.system_capacity_kw, 2)} kW</td>
                        <td><DeviceBadge status={plant.deviceMode === "pending" && !plant.dtu?.model ? "pending" : plant.dtu?.status} /></td>
                        <td className="rms-num">{formatNumber(summary.total_energy_kwh, 2)}<EnteredNote summary={summary} /></td>
                        <td className="rms-num">{summary.sunshine_hours > 0 ? `${formatNumber(summary.cuf, 1)}%` : "—"}</td>
                        <td><WorkingBadge state={workingState(plant, reportDate, summary)} /></td>
                        <td>{plant.hoymiles ? <span className="rms-chip">Connected</span> : <span className="rms-pill rms-pill-none">Not connected</span>}</td>
                        {can("plants.write") && <td><Link to={`/plants/${plant.consumer.consumer_id}/edit`}>Edit</Link></td>}
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={can("plants.write") ? 11 : 10} className="text-light">{plantsReady ? "No plants match these filters." : "Loading plants."}</td>
                    </tr>
                  )}
                </tbody>
                </Table>
            </div>
            <TablePager pager={pager} />
          </Card.Body>
        </Card>
      </Block>
    </Layout>
  );
}

export default Plants;
