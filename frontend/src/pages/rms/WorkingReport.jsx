import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import {
  ERROR_CODES,
  consumerName,
  formatDate,
  formatNumber,
  formatWhen,
  workingState,
} from "../../data/rmsData";
import { DeviceBadge, EnteredNote, PageHead, TablePager, usePaged, WorkingBadge } from "./bits";

const FILTERS = [
  { value: "", label: "All states" },
  { value: "generating", label: "Generating" },
  { value: "partial", label: "Partial" },
  { value: "offline", label: "DTU offline" },
  { value: "idle", label: "Online, no generation" },
  { value: "none", label: "No device" },
  { value: "pending", label: "Awaiting generation" },
  { value: "error", label: "API error" },
];

function WorkingReport() {
  const { plants, reportDate, setReportDate, summaryFor, viewPlant } = useRms();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") || "";
  const setStatus = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set("status", value);
    else next.delete("status");
    setParams(next, { replace: true });
  };
  const [discom, setDiscom] = useState("");

  const discoms = useMemo(() => [...new Set(plants.map((plant) => plant.consumer.distribution))].sort(), [plants]);
  const decorated = plants.map((plant) => {
    const view = viewPlant(plant);
    const summary = summaryFor(plant);
    return { plant: view, state: workingState(view, reportDate, summary), summary };
  });
  const counts = decorated.reduce((map, item) => {
    map[item.state.key] = (map[item.state.key] || 0) + 1;
    return map;
  }, {});
  const rows = decorated.filter((item) => (!status || item.state.key === status) && (!discom || item.plant.consumer.distribution === discom));
  const pager = usePaged(rows);

  return (
    <Layout title="Working report" content="container">
      <PageHead title="Working report" lead={`DTU and inverter status on ${formatDate(reportDate)}.`} trail={[{ label: "Reports" }, { label: "Working status" }]} />
      <Block>
        <Row className="g-gs">
          {[
            ["Generating", counts.generating || 0, "generating"],
            ["Partial", counts.partial || 0, "partial"],
            ["DTU offline", counts.offline || 0, "offline"],
            ["No device", counts.none || 0, "none"],
          ].map(([label, value, tone]) => (
            <Col sm="6" xl="3" key={label}>
              <Card className={`rms-count rms-tone-${tone}`}>
                <Card.Body>
                  <div className="rms-kicker">{label}</div>
                  <div className="rms-kpi-value">{value}</div>
                </Card.Body>
              </Card>
            </Col>
          ))}

          <Col xl="8">
            <Card>
              <Card.Body>
                <Row className="g-3 rms-filters">
                  <Col md="3">
                    <Form.Control type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} />
                  </Col>
                  <Col md="4">
                    <Form.Select value={status} onChange={(event) => setStatus(event.target.value)}>
                      {FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </Form.Select>
                  </Col>
                  <Col md="4">
                    <Form.Select value={discom} onChange={(event) => setDiscom(event.target.value)}>
                      <option value="">All DISCOMs</option>
                      {discoms.map((item) => <option key={item}>{item}</option>)}
                    </Form.Select>
                  </Col>
                </Row>
                <p className="small text-light">Device status is the DTU and microinverter state. Last seen is the last communication time.</p>
                <div className="table-responsive">
                  <Table hover className="rms-table align-middle">
                    <thead>
                      <tr>
                        <th>Plant</th>
                        <th>DTU</th>
                        <th>Inverters</th>
                        <th>Last DTU contact</th>
                        <th className="rms-num">kWh</th>
                        <th>Working</th>
                        <th>Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pager.rows.map(({ plant, state, summary }) => {
                        const online = plant.inverters.filter((item) => item.status === "online").length;
                        return (
                          <tr key={plant.consumer.consumer_id}>
                            <td>
                              <div className="rms-who">
                                <Link to={`/plants/${plant.consumer.consumer_id}`}>{consumerName(plant.consumer)}</Link>
                                <span>{plant.consumer.district_name} · {plant.consumer.distribution}</span>
                              </div>
                            </td>
                            <td>
                              <div className="rms-mono">{plant.dtu?.serial_number || "—"}</div>
                              <DeviceBadge status={plant.dtu?.status} />
                            </td>
                            <td className="rms-num">{plant.inverters.length ? `${online}/${plant.inverters.length} online` : "—"}</td>
                            <td className="rms-meta">{formatWhen(plant.dtu?.last_seen)}</td>
                            <td className="rms-num">{formatNumber(summary.total_energy_kwh, 2)}<EnteredNote summary={summary} /></td>
                            <td><WorkingBadge state={state} /></td>
                            <td className="rms-mono">{plant.registration?.error_code || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </div>
                <TablePager pager={pager} />
              </Card.Body>
            </Card>
          </Col>

          <Col xl="4">
            <Card className="h-100">
              <Card.Body>
                <h3 className="rms-chart-title mb-3">API error codes</h3>
                <div className="table-responsive">
                <Table className="rms-table">
                  <tbody>
                    {ERROR_CODES.map((item) => (
                      <tr key={item.code}>
                        <td className="fw-medium">{item.code}</td>
                        <td>{item.description}</td>
                      </tr>
                    ))}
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

export default WorkingReport;
