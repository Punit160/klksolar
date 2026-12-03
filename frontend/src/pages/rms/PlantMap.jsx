import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Col, Form, Row } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import { workingState } from "../../data/rmsData";
import { PageHead } from "./bits";
import SiteMap, { plantMarker } from "./SiteMap";

function PlantMap() {
  const { plants, reportDate, summaryFor, viewPlant } = useRms();
  const [district, setDistrict] = useState("");
  const districts = useMemo(() => [...new Set(plants.map((plant) => plant.consumer.district_name).filter(Boolean))].sort(), [plants]);
  const markers = plants
    .filter((plant) => !district || plant.consumer.district_name === district)
    .map((plant) => {
      const view = viewPlant(plant);
      const summary = summaryFor(plant);
      return plantMarker(view, workingState(view, reportDate, summary));
    })
    .filter(Boolean);

  return (
    <Layout title="Site map" content="container">
      <PageHead title="Site map" lead="Each pin is a plant at its latitude and longitude. Colour follows the working state." trail={[{ label: "Plants", to: "/plants" }, { label: "Site map" }]} />
      <Block>
        <Card>
          <Card.Body>
            <Row className="g-3 rms-filters">
              <Col md="4">
                <Form.Select value={district} onChange={(event) => setDistrict(event.target.value)}>
                  <option value="">All districts</option>
                  {districts.map((item) => <option key={item}>{item}</option>)}
                </Form.Select>
              </Col>
              <Col md="8" className="d-flex align-items-center">
                <Link to="/plants">Plant list</Link>
              </Col>
            </Row>
            {markers.length === 0 ? (
              <p className="text-light mb-0">No plant in this district has coordinates yet.</p>
            ) : (
              <SiteMap markers={markers} height={560} />
            )}
            <div className="rms-map-legend">
              <span><i style={{ background: "#10B981" }} />Generating</span>
              <span><i style={{ background: "#F97316" }} />Partial or awaiting</span>
              <span><i style={{ background: "#EF4444" }} />Offline</span>
              <span><i style={{ background: "#94A3B8" }} />No generation</span>
            </div>
          </Card.Body>
        </Card>
      </Block>
    </Layout>
  );
}

export default PlantMap;
