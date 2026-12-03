import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import { consumerName } from "../../data/rmsData";
import { PageHead, TablePager, usePaged } from "./bits";

function Consumers() {
  const { plants } = useRms();
  const [query, setQuery] = useState("");
  const [district, setDistrict] = useState("");
  const districts = useMemo(() => [...new Set(plants.map((plant) => plant.consumer.district_name))].sort(), [plants]);
  const rows = plants.filter((plant) => {
    const consumer = plant.consumer;
    const haystack = `${consumer.consumer_id} ${consumer.uscno} ${consumerName(consumer)} ${consumer.mobile_primary}`.toLowerCase();
    if (query && !haystack.includes(query.trim().toLowerCase())) return false;
    if (district && consumer.district_name !== district) return false;
    return true;
  });
  const pager = usePaged(rows);

  return (
    <Layout title="Consumers" content="container">
      <PageHead title="Consumers" lead="Every solar consumer in the register. Plants read from S-Miles Cloud use the plant id as SID- followed by that id." trail={[{ label: "Consumers" }]} />
      <Block>
        <Card>
          <Card.Body>
            <Row className="g-3 rms-filters">
              <Col md="6">
                <Form.Control value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search consumer id, USC number, name, or mobile" />
              </Col>
              <Col md="3">
                <Form.Select value={district} onChange={(event) => setDistrict(event.target.value)}>
                  <option value="">All districts</option>
                  {districts.map((item) => <option key={item}>{item}</option>)}
                </Form.Select>
              </Col>
            </Row>
            <div className="table-responsive">
              <Table hover className="rms-table align-middle">
                <thead>
                  <tr>
                    <th>Consumer</th>
                    <th>USC no.</th>
                    <th>Mobile</th>
                    <th>District</th>
                    <th>Division</th>
                    <th>Section</th>
                    <th>Coordinates</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map((plant) => {
                    const consumer = plant.consumer;
                    return (
                      <tr key={consumer.consumer_id}>
                        <td>
                          <div className="rms-who">
                            <Link to={`/plants/${consumer.consumer_id}`}>{consumerName(consumer)}</Link>
                            <span className="rms-mono">{consumer.consumer_id}</span>
                          </div>
                        </td>
                        <td className="rms-mono">{consumer.uscno}</td>
                        <td>{consumer.mobile_primary || "—"}</td>
                        <td>{consumer.district_name}</td>
                        <td>{consumer.divname || consumer.block_name || "—"}</td>
                        <td>{consumer.secname || consumer.village_name || "—"}</td>
                        <td className="rms-mono">{consumer.latitude}, {consumer.longitude}</td>
                      </tr>
                    );
                  })}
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

export default Consumers;
