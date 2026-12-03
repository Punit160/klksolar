import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import exportFromJSON from "export-from-json";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import {
  consumerName,
  formatDate,
  formatNumber,
  formatTime,
} from "../../data/rmsData";
import { EnteredNote, PageHead, StatStrip, TablePager, usePaged } from "./bits";

function GenerationReport() {
  const { plants, reportDate, setReportDate, summaryFor, viewPlant } = useRms();
  const [discom, setDiscom] = useState("");
  const [district, setDistrict] = useState("");

  const discoms = useMemo(() => [...new Set(plants.map((plant) => plant.consumer.distribution))].sort(), [plants]);
  const districts = useMemo(() => [...new Set(plants.map((plant) => plant.consumer.district_name))].sort(), [plants]);

  const rows = plants
    .filter((plant) => (!discom || plant.consumer.distribution === discom) && (!district || plant.consumer.district_name === district))
    .map((plant) => ({ plant: viewPlant(plant), summary: summaryFor(plant) }))
    .sort((a, b) => b.summary.total_energy_kwh - a.summary.total_energy_kwh);

  const totals = rows.reduce((sum, row) => ({
    capacity: sum.capacity + Number(row.plant.installation.system_capacity_kw || 0),
    energy: sum.energy + row.summary.total_energy_kwh,
    peak: sum.peak + row.summary.peak_power_w,
  }), { capacity: 0, energy: 0, peak: 0 });
  const pager = usePaged(rows);

  const exportCsv = () => {
    const data = rows.map(({ plant, summary }) => ({
      date: reportDate,
      consumer_id: plant.consumer.consumer_id,
      uscno: plant.consumer.uscno,
      name: consumerName(plant.consumer),
      district: plant.consumer.district_name,
      discom: plant.consumer.distribution,
      capacity_kw: plant.installation.system_capacity_kw,
      energy_kwh: summary.total_energy_kwh,
      peak_power_w: summary.peak_power_w,
      peak_power_time: summary.peak_power_time || "",
      sunshine_hours: summary.sunshine_hours,
      cuf: summary.cuf,
      performance_ratio: summary.performance_ratio,
    }));
    exportFromJSON({ data, fileName: `klk-solar-generation-${reportDate}`, exportType: exportFromJSON.types.csv });
  };

  return (
    <Layout title="Generation report" content="container">
      <PageHead title="Generation report" lead="Daily energy for each plant on the selected day." trail={[{ label: "Reports" }, { label: "Generation" }]}>
        <Button variant="outline-primary" onClick={exportCsv}>Export CSV</Button>
      </PageHead>
      <Block>
        <Card>
          <Card.Body>
            <Row className="g-3 rms-filters">
              <Col md="3">
                <Form.Label>Date</Form.Label>
                <Form.Control type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} />
              </Col>
              <Col md="3">
                <Form.Label>DISCOM</Form.Label>
                <Form.Select value={discom} onChange={(event) => setDiscom(event.target.value)}>
                  <option value="">All</option>
                  {discoms.map((item) => <option key={item}>{item}</option>)}
                </Form.Select>
              </Col>
              <Col md="3">
                <Form.Label>District</Form.Label>
                <Form.Select value={district} onChange={(event) => setDistrict(event.target.value)}>
                  <option value="">All</option>
                  {districts.map((item) => <option key={item}>{item}</option>)}
                </Form.Select>
              </Col>
            </Row>
            <StatStrip items={[
              { label: "Plants", value: formatNumber(rows.length) },
              { label: "Capacity", value: `${formatNumber(totals.capacity, 1)} kW` },
              { label: "Energy", value: `${formatNumber(totals.energy, 1)} kWh` },
              { label: "Peak power", value: `${formatNumber(totals.peak, 0)} W` },
            ]} />
            <p className="rms-note">One row per plant for {formatDate(reportDate)}. CUF is daily kWh divided by capacity times sunshine hours. Peak power is the highest 15-minute reading.</p>
            <div className="table-responsive">
              <Table hover className="rms-table align-middle">
                <thead>
                  <tr>
                    <th>Plant</th>
                    <th>District</th>
                    <th>DISCOM</th>
                    <th className="rms-num">kW</th>
                    <th className="rms-num">Energy kWh</th>
                    <th className="rms-num">Peak W</th>
                    <th className="rms-num">Peak time</th>
                    <th className="rms-num">Sunshine h</th>
                    <th className="rms-num">CUF</th>
                    <th className="rms-num">PR</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map(({ plant, summary }) => (
                    <tr key={plant.consumer.consumer_id}>
                      <td>
                        <div className="rms-who">
                          <Link to={`/plants/${plant.consumer.consumer_id}`}>{consumerName(plant.consumer)}</Link>
                          <span>{plant.consumer.uscno}</span>
                        </div>
                      </td>
                      <td>{plant.consumer.district_name}</td>
                      <td><span className="rms-chip">{plant.consumer.distribution}</span></td>
                      <td className="rms-num">{formatNumber(plant.installation.system_capacity_kw, 2)}</td>
                      <td className="rms-num">{formatNumber(summary.total_energy_kwh, 3)}<EnteredNote summary={summary} /></td>
                      <td className="rms-num">{formatNumber(summary.peak_power_w, 0)}</td>
                      <td className="rms-num">{formatTime(summary.peak_power_time)}</td>
                      <td className="rms-num">{formatNumber(summary.sunshine_hours, 1)}</td>
                      <td className="rms-num">{summary.sunshine_hours ? `${formatNumber(summary.cuf, 2)}%` : "—"}</td>
                      <td className="rms-num">{summary.performance_ratio ? `${formatNumber(summary.performance_ratio, 1)}%` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={3}>Total · {rows.length} plants</th>
                    <th className="rms-num">{formatNumber(totals.capacity, 2)}</th>
                    <th className="rms-num">{formatNumber(totals.energy, 3)}</th>
                    <th className="rms-num">{formatNumber(totals.peak, 0)}</th>
                    <th colSpan={4}></th>
                  </tr>
                </tfoot>
              </Table>
            </div>
            <TablePager pager={pager} />
          </Card.Body>
        </Card>
      </Block>
    </Layout>
  );
}

export default GenerationReport;
