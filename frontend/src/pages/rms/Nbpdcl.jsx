import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, Col, Form, Modal, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { formatNumber } from "../../data/rmsData";
import { PageHead, TablePager, usePaged } from "./bits";

function currentMonth() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
}

function failureText(err) {
  const message = err?.message || "The request failed.";
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "Could not reach the portal.";
  return message;
}

function batchDetail(data) {
  const batches = data?.batches || [];
  if (!batches.length) return "";
  return batches.map((batch, index) => {
    const status = batch.status ? `status ${batch.status}` : "no response";
    return `Batch ${index + 1}: ${batch.count} plants, ${status}${batch.body ? `\n${batch.body}` : ""}`;
  }).join("\n\n");
}

function Field({ value, missing, numeric = false }) {
  if (missing) return <td className={numeric ? "rms-num" : ""}><span style={{ color: "#c2410c", fontWeight: 650 }}>Missing</span></td>;
  return <td className={numeric ? "rms-num" : "rms-mono"}>{value === 0 || value ? value : "—"}</td>;
}

function Nbpdcl() {
  const [info, setInfo] = useState(null);
  const [month, setMonth] = useState(currentMonth);
  const [preview, setPreview] = useState(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [sendResult, setSendResult] = useState(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [picked, setPicked] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [popup, setPopup] = useState(null);
  const [popupOpen, setPopupOpen] = useState(false);

  const load = () => {
    api("/api/nbpdcl")
      .then((data) => {
        setInfo(data);
        setSchedule(data.schedule || null);
      })
      .catch((err) => setError(err.message));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    const rows = preview?.rows || [];
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (onlyMissing && !row.missing?.length) return false;
      if (!needle) return true;
      return [row.uscno, row.consumerId, row.consumerName, row.district, row.meterSerialNo, row.sendMessage, ...(row.missing || [])].join(" ").toLowerCase().includes(needle);
    });
  }, [preview, query, onlyMissing]);
  const pager = usePaged(filtered);

  useEffect(() => {
    pager.setPage(1);
  }, [preview, query, onlyMissing]);

  const review = async (kind) => {
    setBusy(`review-${kind}`);
    setError("");
    setNote("");
    setPreview(null);
    setPicked(null);
    setSendResult(null);
    try {
      const path = kind === "monthly"
        ? `/api/nbpdcl/preview?kind=monthly&month=${encodeURIComponent(month)}`
        : "/api/nbpdcl/preview?kind=meter";
      const data = await api(path);
      if (!data.rows?.length) {
        setError("No plants are saved yet.");
        return;
      }
      setPreview(data);
      setQuery("");
      setOnlyMissing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  function onePlant(row) {
    const body = { ...row };
    delete body.sid;
    delete body.included;
    delete body.missing;
    delete body.readingDays;
    delete body.sent;
    delete body.sendMessage;
    delete body.sendAt;
    return body;
  }

  const send = async (row) => {
    if (!preview) return;
    const single = Boolean(row?.consumerId);
    setBusy(single ? `send-${row.consumerId}` : "send");
    setError("");
    setNote("");
    try {
      const body = single ? { consumerId: row.consumerId } : {};
      if (preview.kind === "monthly") body.month = preview.month;
      const data = preview.kind === "monthly"
        ? await api("/api/nbpdcl/monthly", { method: "POST", body })
        : await api("/api/nbpdcl/gen-meter", { method: "POST", body });
      setSendResult(data);
      if (data.ok === false) {
        setPopup({ title: "Send failed", message: data.message || "NBPDCL rejected the send.", detail: batchDetail(data) });
        setPopupOpen(true);
      } else {
        setNote(data.last?.message || data.message || "Sent.");
      }
      try { await refreshPreview(); } catch { /* the send result is already on screen */ }
      load();
    } catch (err) {
      setPopup({ title: "Send failed", message: failureText(err), detail: batchDetail(err.data) });
      setPopupOpen(true);
      try { await refreshPreview(); } catch { /* keep the send error visible */ }
      load();
    } finally {
      setBusy("");
    }
  };

  const refreshPreview = async () => {
    if (!preview) return;
    const path = preview.kind === "monthly"
      ? `/api/nbpdcl/preview?kind=monthly&month=${encodeURIComponent(preview.month)}`
      : "/api/nbpdcl/preview?kind=meter";
    const data = await api(path);
    setPreview(data);
    setPicked((current) => data.rows?.find((row) => row.consumerId === current?.consumerId) || null);
  };

  const ready = Boolean(info?.nbpdcl?.ready);
  const reviewed = preview?.kind === "meter" || (preview?.kind === "monthly" && preview.month === month);

  return (
    <Layout title="NBPDCL" content="container">
      <PageHead
        title="NBPDCL"
        lead="Review the rows first. Send the whole list, or send one plant from its row."
        trail={[{ label: "Access" }, { label: "NBPDCL" }]}
      />
      <Block>
        {error && <Alert variant="danger">{error}</Alert>}
        {note && <Alert variant="success">{note}</Alert>}
        <Row className="g-gs">
          <Col xl="8">
            <Card className="mb-3">
              <Card.Body>
                <h3 className="rms-chart-title">Automatic generation</h3>
                <p className="rms-chart-sub mb-3">Once each day, at the time below, the current month’s generation is sent for plants that have not been sent yet. A plant that was already sent stays out until you send that plant again.</p>
                {schedule && (
                  <Form onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy("schedule");
                    setError("");
                    setNote("");
                    try {
                      const data = await api("/api/nbpdcl/schedule", { method: "PUT", body: { enabled: schedule.enabled, time: schedule.time } });
                      setSchedule(data.schedule);
                      setNote(data.schedule.enabled ? `Automatic send is on at ${data.schedule.time}.` : "Automatic send is off.");
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setBusy("");
                    }
                  }}>
                    <Form.Check
                      className="mb-3"
                      type="switch"
                      id="nbpdcl-auto"
                      label="Send generation automatically"
                      checked={Boolean(schedule.enabled)}
                      onChange={(event) => setSchedule({ ...schedule, enabled: event.target.checked })}
                    />
                    <Form.Group className="mb-3" style={{ maxWidth: 220 }}>
                      <Form.Label>Time</Form.Label>
                      <Form.Control type="time" value={schedule.time || "19:00"} onChange={(event) => setSchedule({ ...schedule, time: event.target.value })} />
                    </Form.Group>
                    <Button type="submit" disabled={Boolean(busy) || !schedule.time}>
                      {busy === "schedule" ? "Saving…" : "Save schedule"}
                    </Button>
                    {schedule.lastRunAt && (
                      <p className="rms-chart-sub mt-3 mb-0">
                        Last run {new Date(schedule.lastRunAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}. {schedule.lastError || schedule.lastMessage || ""}
                      </p>
                    )}
                  </Form>
                )}
              </Card.Body>
            </Card>
            <Card className="mb-3">
              <Card.Body>
                <h3 className="rms-chart-title">Generation meter stock</h3>
                <p className="rms-chart-sub mb-3">Consumer, capacity, and meter serial for each plant with a USC number.</p>
                <Button disabled={Boolean(busy)} onClick={() => review("meter")}>
                  {busy === "review-meter" ? "Loading…" : "Review meter stock"}
                </Button>
              </Card.Body>
            </Card>
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Monthly generation</h3>
                <p className="rms-chart-sub mb-3">The month’s generation in kWh for each plant with a USC number.</p>
                <div className="d-flex flex-wrap gap-2 align-items-end">
                  <Form.Group style={{ maxWidth: 220 }}>
                    <Form.Label>Month</Form.Label>
                    <Form.Control type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
                  </Form.Group>
                  <Button disabled={Boolean(busy) || !month} onClick={() => review("monthly")}>
                    {busy === "review-monthly" ? "Loading…" : "Review monthly generation"}
                  </Button>
                </div>
              </Card.Body>
            </Card>
          </Col>
          <Col xl="4">
            <Card className="mb-3">
              <Card.Body>
                <h3 className="rms-chart-title">Tunnel account</h3>
                <p className="rms-chart-sub mb-3">
                  {ready
                    ? `Signed in as ${info.nbpdcl.username}. The password stays on the server.`
                    : "The NBPDCL account is not set in the server settings yet."}
                </p>
                <Button
                  variant="outline-primary"
                  disabled={!ready || Boolean(busy)}
                  onClick={async () => {
                    setBusy("sign-in");
                    setError("");
                    setNote("");
                    try {
                      const data = await api("/api/nbpdcl/sign-in", { method: "POST", body: {} });
                      setNote(data.last?.message || "Signed in to NBPDCL.");
                    } catch (err) {
                      setPopup({ title: "Sign-in failed", message: failureText(err) });
                      setPopupOpen(true);
                    } finally {
                      setBusy("");
                      load();
                    }
                  }}
                >
                  {busy === "sign-in" ? "Signing in…" : "Check sign-in"}
                </Button>
              </Card.Body>
            </Card>
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Addresses</h3>
                <p className="rms-chart-sub">Generation meter stock</p>
                <p className="rms-mono mb-3">{info?.nbpdcl?.meterUrl || "—"}</p>
                <p className="rms-chart-sub">Monthly generation</p>
                <p className="rms-mono mb-0">{info?.nbpdcl?.monthlyUrl || "—"}</p>
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {preview && (
          <>
            <Card className="mt-3">
              <Card.Body>
                <h3 className="rms-chart-title">How this is sent</h3>
                <p className="rms-chart-sub mb-3">
                  {picked
                    ? `This sends only USC ${picked.uscno}. The request is one JSON array with this plant.`
                    : `A full send posts a JSON array of ${preview.batchSize} plants at a time. Choose Send on a row to send only that plant.`}
                </p>
                <p className="rms-chart-sub mb-1">Request</p>
                <pre className="rms-mono mb-3" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{`POST ${preview.url}\nAuthorization: Bearer <tunnel token>\nContent-Type: application/json`}</pre>
                <div className="d-flex flex-wrap justify-content-between gap-2 mb-1">
                  <p className="rms-chart-sub mb-0">{picked ? `Plant ${picked.uscno}` : "One plant, in the format that is posted"}</p>
                  {picked && (
                    <Button size="sm" disabled={!ready || Boolean(busy) || !picked.included} onClick={() => send(picked)}>
                      {busy === `send-${picked.consumerId}` ? "Sending…" : picked.sent ? "Send this plant again" : "Send this plant"}
                    </Button>
                  )}
                </div>
                <pre className="rms-mono mb-0" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{JSON.stringify(picked ? onePlant(picked) : (preview.sample || {}), null, 2)}</pre>
              </Card.Body>
            </Card>
            <Card className="mt-3">
              <Card.Body>
                <div className="d-flex flex-wrap justify-content-between gap-3 mb-3">
                  <div>
                    <h3 className="rms-chart-title mb-1">{preview.kind === "monthly" ? `Monthly generation · ${preview.month}` : "Generation meter stock"}</h3>
                    <p className="rms-chart-sub mb-0">
                      {formatNumber(preview.pending || 0)} not sent yet
                      {preview.alreadySent ? ` · ${formatNumber(preview.alreadySent)} already sent` : ""}
                      {preview.kind === "monthly" ? ` · ${formatNumber(preview.totalKwh, 2)} kWh` : ""}
                      {preview.incomplete ? ` · ${formatNumber(preview.incomplete)} with missing details` : ""}
                      {preview.excluded ? ` · ${formatNumber(preview.excluded)} left out, no USC number` : ""}
                    </p>
                  </div>
                  <Button disabled={!ready || !reviewed || !preview.pending || Boolean(busy)} onClick={() => send()}>
                    {busy === "send" ? "Sending…" : preview.kind === "monthly" ? "Send plants not sent yet" : "Send plants not sent yet"}
                  </Button>
                </div>
                {Object.keys(preview.missingCounts || {}).length > 0 && (
                  <div className="d-flex flex-wrap gap-2 mb-3">
                    {Object.entries(preview.missingCounts).map(([label, count]) => (
                      <span key={label} className="rms-pill rms-pill-partial">{label}: {formatNumber(count)}</span>
                    ))}
                  </div>
                )}
                <div className="d-flex flex-wrap gap-2 mb-3">
                  <Form.Control
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search USC, consumer, district, meter serial, or a missing field"
                  />
                  <Button variant={onlyMissing ? "primary" : "outline-primary"} onClick={() => setOnlyMissing((current) => !current)}>
                    {onlyMissing ? "Showing missing only" : "Show missing only"}
                  </Button>
                </div>
                <div className="table-responsive">
                  <Table hover className="rms-table align-middle">
                    <thead>
                      <tr>
                        <th>Sent</th>
                        {preview.kind === "meter" ? (
                          <>
                            <th>uscno</th>
                            <th>consumerId</th>
                            <th>consumerName</th>
                            <th>mobile</th>
                            <th>address</th>
                            <th>District</th>
                            <th>state</th>
                            <th>pincode</th>
                            <th>latitude</th>
                            <th>longitude</th>
                            <th>discom</th>
                            <th className="rms-num">capacityKw</th>
                            <th>meterSerialNo</th>
                          </>
                        ) : (
                          <>
                            <th>uscno</th>
                            <th>consumerId</th>
                            <th>billMonth</th>
                            <th className="rms-num">generationKwh</th>
                            <th className="rms-num">capacityKw</th>
                            <th>meterSerialNo</th>
                          </>
                        )}
                        <th>Missing on this plant</th>
                        <th>Result</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {pager.rows.map((row) => {
                        const gaps = row.missing || [];
                        return (
                        <tr key={`${row.sid}-${row.consumerId}-${row.uscno}`}>
                          <td>
                            <div>{row.sent ? "Yes" : "No"}</div>
                            {row.consumerId && <Link to={`/plants/${encodeURIComponent(row.consumerId)}/edit`}>Edit</Link>}
                          </td>
                          {preview.kind === "meter" ? (
                            <>
                              <Field value={row.uscno} missing={gaps.includes("USC number")} />
                              <Field value={row.consumerId} missing={gaps.includes("Consumer id")} />
                              <Field value={row.consumerName} missing={gaps.includes("Consumer name")} />
                              <Field value={row.mobile} missing={gaps.includes("Mobile")} />
                              <Field value={row.address} missing={gaps.includes("Address")} />
                              <Field value={row.district} missing={gaps.includes("District")} />
                              <Field value={row.state} missing={gaps.includes("State")} />
                              <Field value={row.pincode} missing={gaps.includes("Pincode")} />
                              <Field value={row.latitude} missing={gaps.includes("Latitude")} />
                              <Field value={row.longitude} missing={gaps.includes("Longitude")} />
                              <Field value={row.discom} />
                              <Field value={formatNumber(row.capacityKw, 2)} missing={gaps.includes("Capacity")} numeric />
                              <Field value={row.meterSerialNo} missing={gaps.includes("Meter serial")} />
                            </>
                          ) : (
                            <>
                              <Field value={row.uscno} missing={gaps.includes("USC number")} />
                              <Field value={row.consumerId} missing={gaps.includes("Consumer id")} />
                              <Field value={row.billMonth} missing={gaps.includes("Month")} />
                              <Field value={row.readingDays ? formatNumber(row.generationKwh, 2) : ""} missing={gaps.includes("Generation this month")} numeric />
                              <Field value={formatNumber(row.capacityKw, 2)} missing={gaps.includes("Capacity")} numeric />
                              <Field value={row.meterSerialNo} missing={gaps.includes("Meter serial")} />
                            </>
                          )}
                          <td>{gaps.length ? gaps.join(", ") : "Complete"}</td>
                          <td>
                            {row.sendMessage ? (
                              <span style={{ color: row.sent ? "#047857" : "#b91c1c" }}>
                                {row.sendMessage}
                                {row.sendAt ? <span className="d-block rms-chart-sub">{new Date(row.sendAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span> : null}
                              </span>
                            ) : "—"}
                          </td>
                          <td>
                            {row.included ? (
                              <Button
                                size="sm"
                                variant={picked?.consumerId === row.consumerId ? "primary" : "outline-primary"}
                                disabled={Boolean(busy)}
                                onClick={() => setPicked(row)}
                              >
                                {picked?.consumerId === row.consumerId ? "Chosen" : row.sent ? "Send again" : "Send"}
                              </Button>
                            ) : "—"}
                          </td>
                        </tr>
                        );
                      })}
                      {pager.total === 0 && (
                        <tr>
                          <td colSpan={preview.kind === "monthly" ? 10 : 17}>No plants match this view.</td>
                        </tr>
                      )}
                    </tbody>
                  </Table>
                </div>
                <TablePager pager={pager} />
              </Card.Body>
            </Card>
            {sendResult && (
              <Card className="mt-3">
                <Card.Body>
                  <h3 className="rms-chart-title">Send result</h3>
                  <p className="rms-chart-sub mb-3">{sendResult.message}</p>
                  <p className="rms-chart-sub mb-3">{formatNumber(sendResult.sent || 0)} of {formatNumber(sendResult.total || 0)} plants accepted.</p>
                  {(sendResult.batches || []).map((batch, index) => (
                    <pre key={index} className="rms-mono mb-2" style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                      {`Batch ${index + 1}: ${batch.count} plants, status ${batch.status}${batch.body ? `\n${batch.body}` : ""}`}
                    </pre>
                  ))}
                </Card.Body>
              </Card>
            )}
          </>
        )}
      </Block>
      <Modal show={popupOpen} onHide={() => setPopupOpen(false)} onExited={() => setPopup(null)} centered scrollable>
        <Modal.Header closeButton>
          <Modal.Title as="h4">{popup?.title || "NBPDCL"}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-0" style={{ whiteSpace: "pre-wrap" }}>{popup?.message}</p>
          {popup?.detail ? <pre className="rms-mono mt-3 mb-0" style={{ whiteSpace: "pre-wrap" }}>{popup.detail}</pre> : null}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="primary" onClick={() => setPopupOpen(false)}>Close</Button>
        </Modal.Footer>
      </Modal>
    </Layout>
  );
}

export default Nbpdcl;
