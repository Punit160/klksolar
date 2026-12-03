import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { useAuth } from "../../data/AuthContext";
import { formatWhen } from "../../data/rmsData";
import { PageHead } from "./bits";

function ApiLogs() {
  const { can } = useAuth();
  const [logs, setLogs] = useState([]);
  const [openId, setOpenId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = () => api("/api/logs").then((data) => setLogs(data.logs || []));

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  const retry = async (log) => {
    setError("");
    setMessage("");
    try {
      await api(`/api/logs/${log.id}/retry`, { method: "POST", body: {} });
      setMessage(`Retried ${log.apiName} for ${log.consumerId}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Layout title="Plant logs" content="container">
      <PageHead title="Plant logs" lead="Readings requested for the plants, with the response and a retry when a call fails." trail={[{ label: "S-Miles" }, { label: "Plant logs" }]} />
      <Block>
        {error && <Alert variant="danger">{error}</Alert>}
        {message && <Alert variant="success">{message}</Alert>}
        <Card>
          <Card.Body>
            {logs.length === 0 && <p className="text-light mb-0">No S-Miles calls have been recorded yet. A log is written when generation is fetched with the connection on.</p>}
            {logs.length > 0 && (
              <div className="table-responsive">
                <Table className="rms-table align-middle">
                  <thead>
                    <tr>
                      <th>Consumer</th>
                      <th>API</th>
                      <th>Request</th>
                      <th>Status</th>
                      <th>Error</th>
                      <th className="rms-num">Retries</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <Fragment key={log.id}>
                        <tr>
                          <td>{log.consumerId ? <Link to={`/plants/${log.consumerId}`}>{log.consumerId}</Link> : "—"}</td>
                          <td>{log.apiName}</td>
                          <td>{formatWhen(log.requestedAt)}</td>
                          <td>{log.status === "success" ? "Success" : "Failed"}</td>
                          <td className="rms-mono">{log.errorCode || "—"}</td>
                          <td className="rms-num">{log.retryCount || 0}</td>
                          <td className="text-end">
                            <Button size="sm" variant="outline-primary" className="me-2" onClick={() => setOpenId(openId === log.id ? "" : log.id)}>View</Button>
                            {can("plants.write") && log.status !== "success" && (
                              <Button size="sm" variant="outline-danger" onClick={() => retry(log)}>Retry</Button>
                            )}
                          </td>
                        </tr>
                        {openId === log.id && (
                          <tr>
                            <td colSpan={7}>
                              <div className="small text-light mb-2">Last success {formatWhen(log.lastSuccessAt)}. {log.message}</div>
                              <div className="row g-3">
                                <div className="col-md-6">
                                  <div className="rms-kicker mb-2">Request</div>
                                  <pre className="rms-mono small mb-0">{JSON.stringify(log.request, null, 2)}</pre>
                                </div>
                                <div className="col-md-6">
                                  <div className="rms-kicker mb-2">Response</div>
                                  <pre className="rms-mono small mb-0">{JSON.stringify(log.response, null, 2)}</pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Card.Body>
        </Card>
      </Block>
    </Layout>
  );
}

export default ApiLogs;
