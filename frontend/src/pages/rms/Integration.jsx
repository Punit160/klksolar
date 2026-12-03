import { useEffect, useState } from "react";
import { Alert, Button, Card, Col, Form, Row } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { PageHead } from "./bits";

const EMPTY = {
  enabled: false,
  baseUrl: "",
  plantPath: "",
  generationPath: "",
  hasKey: false,
  keyHint: "",
};

function joinUrl(baseUrl, path) {
  if (!baseUrl || !path) return "Fill the base URL and path";
  return `${baseUrl.replace(/\/+$/, "")}${path}?key=••••`;
}

function Integration() {
  const [form, setForm] = useState(EMPTY);
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/api/integration")
      .then((data) => {
        setForm({ ...EMPTY, ...data.integration });
        setApiKey(data.integration?.apiKey || "");
      })
      .catch((err) => setError(err.message));
  }, []);

  const setField = (key) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const data = await api("/api/integration", {
        method: "PUT",
        body: {
          enabled: form.enabled,
          baseUrl: form.baseUrl,
          plantPath: form.plantPath,
          generationPath: form.generationPath,
          apiKey,
        },
      });
      setForm({ ...EMPTY, ...data.integration });
      setApiKey(data.integration?.apiKey || "");
      setSaved("Integration details are saved on the server.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout title="Plant link" content="container">
      <PageHead
        title="Plant link"
        lead="When this connection is on, KLK Solar reads the plant list, today's production, power, devices, and working status."
        trail={[{ label: "Access" }, { label: "Plant link" }]}
      />
      <Block>
        <Form onSubmit={save}>
          {error && <Alert variant="danger">{error}</Alert>}
          {saved && <Alert variant="success">{saved}</Alert>}
          <Row className="g-gs">
            <Col xl="7">
              <Card className="mb-3">
                <Card.Body>
                  <h3 className="rms-chart-title">Connection</h3>
                  <p className="rms-chart-sub mb-3">Calls are HTTP POST with a JSON body. The key is sent as the query parameter <span className="rms-mono">key</span>. Status 0 is success. Energy values come back in Wh and are shown here in kWh.</p>
                  <Form.Group className="mb-3">
                    <Form.Label>Base URL</Form.Label>
                    <Form.Control value={form.baseUrl} onChange={setField("baseUrl")} placeholder="https://openind.hoymiles.com" required />
                  </Form.Group>
                  <Form.Group className="mb-3">
                    <Form.Label>API key</Form.Label>
                    <Form.Control
                      type="text"
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder="Paste the key issued for this account"
                      autoComplete="off"
                      required={form.enabled}
                    />
                    <div className="rms-chart-sub">{form.keyHint || "No key is saved yet."}</div>
                  </Form.Group>
                  <Form.Check
                    type="switch"
                    id="integration-enabled"
                    label="Read plants, generation, and working status through this connection"
                    checked={form.enabled}
                    onChange={setField("enabled")}
                  />
                </Card.Body>
              </Card>

              <Card>
                <Card.Body>
                  <h3 className="rms-chart-title">API paths</h3>
                  <p className="rms-chart-sub mb-3">The server calls the V1.1 plant paths below. The plant id from the list is filled in where the path shows <span className="rms-mono">{"{sid}"}</span>.</p>
                  <Form.Group className="mb-3">
                    <Form.Label>Plant list</Form.Label>
                    <Form.Control value={form.plantPath} onChange={setField("plantPath")} placeholder="/v2/plant/list/{next}" required />
                    <div className="rms-chart-sub">Pages through the account, 10 plants at a time. Status 40 means the plant is built completely.</div>
                  </Form.Group>
                  <Form.Group>
                    <Form.Label>Today's production</Form.Label>
                    <Form.Control value={form.generationPath} onChange={setField("generationPath")} placeholder="/v2/plant/{sid}/production_today" required />
                    <div className="rms-chart-sub">Today's energy. Earlier days use production statistics, and the power curve uses the past 15 days.</div>
                  </Form.Group>
                  <Button className="mt-4" type="submit" variant="primary" disabled={busy}>{busy ? "Saving" : "Save integration"}</Button>
                </Card.Body>
              </Card>
            </Col>

            <Col xl="5">
              <Card className="mb-3">
                <Card.Body>
                  <h3 className="rms-chart-title">Calls this connection makes</h3>
                  <p className="rms-chart-sub mb-3">The key stays on the server. These are the data calls from the S-Miles Cloud India V1.1 document.</p>
                  <div className="rms-endpoint">
                    <span>POST</span>
                    <strong>Plant list</strong>
                    <code>{joinUrl(form.baseUrl, "/v2/plant/list/{next}")}</code>
                  </div>
                  <div className="rms-endpoint">
                    <span>POST</span>
                    <strong>Today's production</strong>
                    <code>{joinUrl(form.baseUrl, "/v2/plant/{sid}/production_today")}</code>
                  </div>
                  <div className="rms-endpoint">
                    <span>POST</span>
                    <strong>Plant status</strong>
                    <code>{joinUrl(form.baseUrl, "/v2/plant/{sid}/gpw")}</code>
                  </div>
                  <div className="rms-endpoint">
                    <span>POST</span>
                    <strong>Devices</strong>
                    <code>{joinUrl(form.baseUrl, "/v2/plant/{sid}/devices")}</code>
                  </div>
                </Card.Body>
              </Card>
              <Card>
                <Card.Body>
                  <h3 className="rms-chart-title">What each plant reading uses</h3>
                  <ul className="rms-integration-list">
                    <li>Plant id, name, country, installed capacity, and whether the plant is complete</li>
                    <li>Today's production energy, converted from Wh to kWh</li>
                    <li>Daily production for the previous week, and power points for the last 15 days</li>
                    <li>Working status: offline, unstable network, device alarm, and grid alarm</li>
                    <li>Devices: DTU, microinverter, meter, and inverter serials</li>
                  </ul>
                </Card.Body>
              </Card>
            </Col>
          </Row>
        </Form>
      </Block>
    </Layout>
  );
}

export default Integration;
