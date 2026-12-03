import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import { consumerName } from "../../data/rmsData";
import { PageHead, TablePager, usePaged } from "./bits";

const LABELS = {
  pv_module: "Solar panel",
  microinverter: "Microinverter",
  dtu: "DTU",
  "M2M SIM Card": "M2M SIM",
};

function Equipment() {
  const { plants } = useRms();
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const rows = useMemo(() => plants.flatMap((plant) => (plant.materials || []).map((item) => ({ plant, item }))), [plants]);
  const visible = rows.filter(({ plant, item }) => {
    if (kind && item.material_type !== kind) return false;
    const haystack = `${item.serial_number} ${plant.consumer.consumer_id} ${consumerName(plant.consumer)}`.toLowerCase();
    return !query || haystack.includes(query.trim().toLowerCase());
  });
  const pager = usePaged(visible);

  return (
    <Layout title="Equipment" content="container">
      <PageHead title="Equipment" lead="Panels, microinverters, DTUs, and M2M SIMs. A plant can hold more than one record of each type. Serial numbers are checked before a plant is posted." trail={[{ label: "Equipment" }]} />
      <Block>
        <Card>
          <Card.Body>
            <Row className="g-3 rms-filters">
              <Col md="5">
                <Form.Control value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search serial number or consumer" />
              </Col>
              <Col md="3">
                <Form.Select value={kind} onChange={(event) => setKind(event.target.value)}>
                  <option value="">All equipment</option>
                  {Object.entries(LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Form.Select>
              </Col>
            </Row>
            <div className="table-responsive">
              <Table hover className="rms-table align-middle">
                <thead>
                  <tr>
                    <th>Equipment</th>
                    <th>Serial number</th>
                    <th className="rms-num">Qty</th>
                    <th>Consumer</th>
                    <th>Plant</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map(({ plant, item }) => (
                    <tr key={`${plant.consumer.consumer_id}-${item.material_type}-${item.serial_number}`}>
                      <td>{LABELS[item.material_type] || item.material_type}</td>
                      <td className="rms-mono">{item.serial_number}</td>
                      <td className="rms-num">{item.quantity}</td>
                      <td>
                        <Link to={`/plants/${plant.consumer.consumer_id}`}>{plant.consumer.consumer_id}</Link>
                      </td>
                      <td>{consumerName(plant.consumer)}</td>
                    </tr>
                  ))}
                  {pager.total === 0 && (
                    <tr><td colSpan={5} className="text-light">No equipment matches these filters.</td></tr>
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

export default Equipment;
