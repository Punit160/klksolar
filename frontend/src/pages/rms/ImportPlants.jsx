import { useState } from "react";
import { Alert, Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import { PageHead } from "./bits";
import { downloadPlantTemplate, excelToCsv } from "./plantTemplate";

const SAMPLE = `consumer_id,uscno,first_name,last_name,mobile,address,district,state,pincode,latitude,longitude,distribution,capacity_kw,panel_count,dtu_serial,inverter_serial
DISCOM-200001,880001,Kiran,Reddy,9876500011,"H.No 3, Ring Road",Guntur,Andhra Pradesh,522002,16.31,80.44,APCPDCL,3,6,DTU-200001,MI-200001`;

function ImportPlants() {
  const { importPlants } = useRms();
  const [mode, setMode] = useState("csv");
  const [csv, setCsv] = useState(SAMPLE);
  const [jsonText, setJsonText] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const readFile = async (file) => {
    const name = file.name.toLowerCase();
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      setMode("csv");
      setCsv(await excelToCsv(file));
      return;
    }
    const text = await file.text();
    if (name.endsWith(".json")) {
      setMode("json");
      setJsonText(text);
    } else {
      setMode("csv");
      setCsv(text);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const payload = mode === "csv" ? { csv } : JSON.parse(jsonText);
      const data = await importPlants(payload);
      setResult(data);
    } catch (err) {
      setError(err.message || "The file could not be read.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout title="Import plants" content="container">
      <PageHead title="Import plants" lead="Download the Excel template and fill the Plants sheet. When a plant has more than one module, add one row per module on the Modules sheet, or separate the serials with commas in module_serial. A new consumer is created. An existing consumer id is updated." trail={[{ label: "Plants", to: "/plants" }, { label: "Import" }]}>
        <Button variant="outline-primary" onClick={downloadPlantTemplate}>Excel template</Button>
      </PageHead>
      <Block>
        <Row className="g-gs">
          <Col xl="8">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Bring plants in through the API</h3>
                <p className="rms-chart-sub mb-3">CSV or JSON is posted to the backend. A new consumer is created. An existing consumer id is updated.</p>
                {error && <Alert variant="danger">{error}</Alert>}
                {result && (
                  <Alert variant={result.errors?.length ? "warning" : "success"}>
                    Created {result.created}, updated {result.updated}
                    {result.posted ? ". Each saved row was posted to the plant API." : ". The API connection is off, so saved rows stay in KLK Solar until it is turned on."}
                    {result.errors?.length ? ` ${result.errors.length} row${result.errors.length === 1 ? "" : "s"} skipped.` : "."}
                    {result.errors?.length > 0 && (
                      <ul className="mb-0 mt-2">
                        {result.errors.map((item) => <li key={`${item.row}-${item.message}`}>Row {item.row}: {item.message}</li>)}
                      </ul>
                    )}
                  </Alert>
                )}
                <Form onSubmit={submit}>
                  <div className="d-flex gap-3 mb-3">
                    <Form.Check type="radio" name="mode" label="CSV" checked={mode === "csv"} onChange={() => setMode("csv")} />
                    <Form.Check type="radio" name="mode" label="JSON" checked={mode === "json"} onChange={() => setMode("json")} />
                  </div>
                  <Form.Group className="mb-3">
                    <Form.Label>File</Form.Label>
                    <Form.Control type="file" accept=".xlsx,.xls,.csv,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/json" onChange={(event) => event.target.files?.[0] && readFile(event.target.files[0]).catch((err) => setError(err.message))} />
                  </Form.Group>
                  {mode === "csv" ? (
                    <Form.Control as="textarea" rows={12} value={csv} onChange={(event) => setCsv(event.target.value)} className="font-monospace" />
                  ) : (
                    <Form.Control as="textarea" rows={12} value={jsonText} onChange={(event) => setJsonText(event.target.value)} placeholder='{"plants":[{"consumer":{"consumer_id":"DISCOM-200002"},"installation":{"system_capacity_kw":2},"materials":[]}]}' className="font-monospace" />
                  )}
                  <Button className="mt-3" type="submit" variant="primary" disabled={busy}>{busy ? "Importing" : "Import plants"}</Button>
                </Form>
                {result?.errors?.length > 0 && (
                  <Table className="rms-table mt-4">
                    <thead>
                      <tr><th>Row</th><th>Problem</th></tr>
                    </thead>
                    <tbody>
                      {result.errors.map((item) => (
                        <tr key={`${item.row}-${item.message}`}><td>{item.row}</td><td>{item.message}</td></tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card.Body>
            </Card>
          </Col>
          <Col xl="4">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Excel template</h3>
                <p className="rms-chart-sub">The Plants sheet is the import. The Column guide sheet explains every field. Do not rename the header row.</p>
                <Button variant="primary" onClick={downloadPlantTemplate}>Download template</Button>
                <ul className="small mt-3 mb-0">
                  <li>consumer_id, uscno, first_name, last_name</li>
                  <li>mobile, address, district, state, pincode</li>
                  <li>latitude, longitude, distribution</li>
                  <li>capacity_kw, panel_count, dtu_serial, inverter_serial</li>
                </ul>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Block>
    </Layout>
  );
}

export default ImportPlants;
