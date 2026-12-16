import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { useAuth } from "../../data/AuthContext";
import { formatWhen } from "../../data/rmsData";
import { PageHead, TablePager, usePaged } from "./bits";

function Sync() {
  const { can } = useAuth();
  const [sync, setSync] = useState(null);
  const [plants, setPlants] = useState([]);
  const [live, setLive] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/sync").then((data) => {
    setSync(data.sync);
    setPlants(data.plants || []);
    setLive(Boolean(data.live));
  });

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  const pager = usePaged(plants);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await api("/api/sync", { method: "PUT", body: { enabled: sync.enabled, intervalMinutes: Number(sync.intervalMinutes) } });
      setSync(data.sync);
      window.dispatchEvent(new CustomEvent("klk-sync-interval", { detail: data.sync }));
      setMessage("Synchronization settings are saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api("/api/sync/run", { method: "POST", body: {} });
      if (result.live === false) setMessage("The API connection is off, so this run did not call S-Miles Cloud.");
      else setMessage(`Fetched generation for ${result.synced} plants. ${result.failed || 0} failed.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout title="Data synchronization" content="container">
      <PageHead title="Data synchronization" lead="Reads the plant list, today's production, and plant status." trail={[{ label: "S-Miles" }, { label: "Synchronization" }]} />
      <Block>
        {error && <Alert variant="danger">{error}</Alert>}
        {message && <Alert variant="success">{message}</Alert>}
        <Row className="g-gs">
          <Col xl="5">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Schedule</h3>
                <p className="rms-chart-sub mb-3">{live ? "The plant connection is on. Each run reads another batch of plants." : "The plant connection is off. Turn it on from Plant link."}</p>
                {sync && (
                  <Form onSubmit={save}>
                    <Form.Check className="mb-3" type="switch" id="sync-enabled" label="Run automatic generation sync" checked={Boolean(sync.enabled)} onChange={(event) => setSync({ ...sync, enabled: event.target.checked })} disabled={!can("plants.write")} />
                    <Form.Group className="mb-3">
                      <Form.Label>Interval (minutes)</Form.Label>
                      <Form.Control type="number" min="15" max="180" value={sync.intervalMinutes} onChange={(event) => setSync({ ...sync, intervalMinutes: event.target.value })} disabled={!can("plants.write")} />
                    </Form.Group>
                    <p className="small text-light mb-3">Last run {formatWhen(sync.lastRunAt)}. Last success {formatWhen(sync.lastSuccessAt)}. {sync.note || ""} {sync.lastError || "No sync error is stored."}</p>
                    {can("plants.write") && (
                      <div className="d-flex gap-2">
                        <Button type="submit" variant="primary" disabled={busy}>Save schedule</Button>
                        <Button type="button" variant="outline-primary" onClick={run} disabled={busy}>{busy ? "Working" : "Sync now"}</Button>
                      </div>
                    )}
                  </Form>
                )}
              </Card.Body>
            </Card>
          </Col>
          <Col xl="7">
            <Card className="h-100">
              <Card.Body>
                <h3 className="rms-chart-title mb-3">S-Miles plants</h3>
                <div className="table-responsive">
                  <Table className="rms-table align-middle">
                    <thead>
                      <tr>
                        <th>Consumer</th>
                        <th>Plant id</th>
                        <th>Connection</th>
                        <th>Last sync</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pager.rows.map((plant) => (
                        <tr key={plant.consumerId}>
                          <td>
                            <div className="rms-who">
                              <Link to={`/plants/${plant.consumerId}`}>{plant.name || plant.consumerId}</Link>
                              <span className="rms-mono">{plant.consumerId}</span>
                            </div>
                          </td>
                          <td className="rms-mono">{plant.sid || "—"}</td>
                          <td>{plant.connected ? <span className="rms-chip">Connected</span> : <span className="rms-pill rms-pill-none">Not connected</span>}</td>
                          <td>{formatWhen(plant.lastSyncAt)}</td>
                        </tr>
                      ))}
                      {plants.length === 0 && (
                        <tr>
                          <td colSpan={4} className="text-light">No plants yet.</td>
                        </tr>
                      )}
                    </tbody>
                  </Table>
                </div>
                <TablePager pager={pager} />
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Block>
    </Layout>
  );
}

export default Sync;
