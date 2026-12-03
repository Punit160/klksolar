import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import exportFromJSON from "export-from-json";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { formatDate, formatNumber } from "../../data/rmsData";
import { PageHead, StatStrip, TablePager, usePaged } from "./bits";

const TYPES = [
  ["plant", "Plant total"],
  ["date", "Date-wise"],
  ["district", "District"],
  ["block", "Block"],
  ["panchayat", "Panchayat"],
  ["village", "Village"],
  ["month", "Monthly"],
  ["capacity", "Capacity versus generation"],
  ["offline", "Offline devices"],
];

function Reports() {
  const [type, setType] = useState("district");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const weekAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const [from, setFrom] = useState(weekAgo);
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api(`/api/reports?type=${encodeURIComponent(type)}&from=${from}&to=${to}`)
      .then((data) => {
        if (active) setRows(data.rows || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [type, from, to]);

  const grouped = ["district", "block", "panchayat", "village", "date", "month"].includes(type);
  const pager = usePaged(rows);
  const energy = rows.reduce((sum, row) => sum + Number(row.energy || 0), 0);
  const capacity = rows.reduce((sum, row) => sum + Number(row.capacity || 0), 0);
  const exportCsv = () => {
    exportFromJSON({ data: rows, fileName: `klk-solar-${type}-${from}-${to}`, exportType: exportFromJSON.types.csv });
  };

  return (
    <Layout title="Generation reports" content="container">
      <PageHead title="Generation reports" lead="District, block, panchayat, village, monthly, and date-wise totals. Block uses the block name, or the division when the block is blank. The same rule applies to panchayat and village." trail={[{ label: "Reports" }]}>
        <Button variant="outline-primary" onClick={exportCsv}>Export CSV</Button>
      </PageHead>
      <Block>
        <Card>
          <Card.Body>
            {error && <p className="text-danger">{error}</p>}
            <Row className="g-3 rms-filters">
              <Col md="3">
                <Form.Label>Report</Form.Label>
                <Form.Select value={type} onChange={(event) => setType(event.target.value)}>
                  {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Form.Select>
              </Col>
              <Col md="3">
                <Form.Label>From</Form.Label>
                <Form.Control type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              </Col>
              <Col md="3">
                <Form.Label>To</Form.Label>
                <Form.Control type="date" value={to} onChange={(event) => setTo(event.target.value)} />
              </Col>
              <Col md="3" className="d-flex align-items-end">
                <Link to="/reports/generation">Daily plant report</Link>
              </Col>
            </Row>
            <StatStrip items={[
              { label: "Rows", value: formatNumber(rows.length) },
              { label: "Capacity", value: `${formatNumber(capacity, 1)} kW` },
              { label: "Energy", value: `${formatNumber(energy, 1)} kWh` },
              { label: "Range", value: `${formatDate(from)} – ${formatDate(to)}` },
            ]} />
            <div className="table-responsive">
              <Table hover className="rms-table align-middle">
                <thead>
                  <tr>
                    {type === "offline" ? (
                      <>
                        <th>Consumer</th>
                        <th>District</th>
                        <th className="rms-num">kW</th>
                        <th>DTU</th>
                        <th>Inverter</th>
                        <th>Error</th>
                      </>
                    ) : grouped ? (
                      <>
                        <th>{type === "date" || type === "month" ? "Period" : "Area"}</th>
                        <th className="rms-num">Plants</th>
                        <th className="rms-num">Capacity kW</th>
                        <th className="rms-num">Energy kWh</th>
                        {type !== "date" && type !== "month" && <th className="rms-num">Avg CUF</th>}
                      </>
                    ) : (
                      <>
                        <th>Consumer</th>
                        <th>District</th>
                        <th className="rms-num">Capacity kW</th>
                        <th className="rms-num">Energy kWh</th>
                        <th className="rms-num">Peak W</th>
                        <th className="rms-num">Sunshine h</th>
                        <th className="rms-num">CUF</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {type === "offline" && pager.rows.map((row) => (
                    <tr key={row.consumerId}>
                      <td><Link to={`/plants/${row.consumerId}`}>{row.name || row.consumerId}</Link></td>
                      <td>{row.district}</td>
                      <td className="rms-num">{formatNumber(row.capacity, 2)}</td>
                      <td>{row.dtu}</td>
                      <td>{row.inverter}</td>
                      <td className="rms-mono">{row.errorCode || "—"}</td>
                    </tr>
                  ))}
                  {grouped && pager.rows.map((row) => (
                    <tr key={row.label}>
                      <td><strong>{row.label}</strong></td>
                      <td className="rms-num">{row.plants}</td>
                      <td className="rms-num">{formatNumber(row.capacity, 2)}</td>
                      <td className="rms-num">{formatNumber(row.energy, 3)}</td>
                      {type !== "date" && type !== "month" && <td className="rms-num">{row.cuf ? `${formatNumber(row.cuf, 2)}%` : "—"}</td>}
                    </tr>
                  ))}
                  {!grouped && type !== "offline" && pager.rows.map((row) => (
                    <tr key={row.consumerId}>
                      <td>
                        <div className="rms-who">
                          <Link to={`/plants/${row.consumerId}`}>{row.name || row.consumerId}</Link>
                          <span className="rms-mono">{row.consumerId}</span>
                        </div>
                      </td>
                      <td>{row.district}</td>
                      <td className="rms-num">{formatNumber(row.capacity, 2)}</td>
                      <td className="rms-num">{formatNumber(row.energy, 3)}</td>
                      <td className="rms-num">{formatNumber(row.peak, 0)}</td>
                      <td className="rms-num">{formatNumber(row.sunshine, 1)}</td>
                      <td className="rms-num">{row.cuf ? `${formatNumber(row.cuf, 2)}%` : "—"}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr><td colSpan={7} className="text-light">No rows for this report.</td></tr>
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

export default Reports;
