import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { useRms } from "../../data/RmsContext";
import { consumerName, formatDate, formatNumber } from "../../data/rmsData";
import { PageHead } from "./bits";
import { downloadGenerationSheet, downloadGenerationTemplate, readGenerationFile } from "./generationTemplate";

function todayISO() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function shiftISO(iso, days) {
  const date = new Date(`${iso}T00:00:00+05:30`);
  date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000);
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function ManualGeneration() {
  const { plants } = useRms();
  const today = todayISO();
  const [query, setQuery] = useState("");
  const [consumerId, setConsumerId] = useState("");
  const [from, setFrom] = useState(shiftISO(today, -2));
  const [to, setTo] = useState(today);
  const [days, setDays] = useState([]);
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheetRows, setSheetRows] = useState([]);
  const [sheetName, setSheetName] = useState("");
  const [importResult, setImportResult] = useState(null);
  const [sheetFrom, setSheetFrom] = useState(today);
  const [sheetTo, setSheetTo] = useState(today);

  const matches = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (text.length < 2) return [];
    return plants.filter((plant) => {
      const consumer = plant.consumer || {};
      const haystack = [consumerName(consumer), consumer.consumer_id, consumer.uscno, plant.sid, consumer.district_name].join(" ").toLowerCase();
      return haystack.includes(text);
    }).slice(0, 8);
  }, [plants, query]);

  const selected = plants.find((plant) => plant.consumer.consumer_id === consumerId);

  const loadEntries = () => api("/api/manual-generation").then((data) => setEntries(data.entries || [])).catch((err) => setError(err.message));

  useEffect(() => {
    loadEntries();
  }, []);

  const loadDays = async (event) => {
    event?.preventDefault();
    setError("");
    setSaved("");
    if (!consumerId) {
      setError("Choose a plant first.");
      return;
    }
    setBusy(true);
    try {
      const data = await api(`/api/manual-generation?consumerId=${encodeURIComponent(consumerId)}&from=${from}&to=${to}`);
      setDays((data.days || []).map((day) => ({ ...day, value: day.entered_kwh == null ? "" : String(day.entered_kwh) })));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const readSheet = async (file) => {
    setError("");
    setSaved("");
    setImportResult(null);
    setSheetName(file.name);
    setSheetRows(await readGenerationFile(file));
  };

  const importSheet = async () => {
    setError("");
    setSaved("");
    setBusy(true);
    try {
      const data = await api("/api/manual-generation/import", { method: "POST", body: { rows: sheetRows } });
      setImportResult(data);
      setSheetRows([]);
      setSheetName("");
      await loadEntries();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const filledRows = sheetRows.filter((row) => (row.slots && Object.keys(row.slots).length > 0) || (row.kwh !== "" && row.kwh != null));
  const sheetPlants = new Set(filledRows.map((row) => row.plant)).size;

  const downloadReadings = async () => {
    setError("");
    setSaved("");
    setBusy(true);
    try {
      const query = new URLSearchParams({ from: sheetFrom, to: sheetTo });
      if (consumerId) query.set("consumerId", consumerId);
      const data = await api(`/api/manual-generation/sheet?${query.toString()}`);
      downloadGenerationSheet(data, sheetFrom, sheetTo);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveDays = async () => {
    setError("");
    setSaved("");
    setBusy(true);
    try {
      await api("/api/manual-generation", {
        method: "PUT",
        body: {
          consumerId,
          days: days.map((day) => ({
            date: day.date,
            total_energy_kwh: day.value === "" ? "" : Number(day.value),
          })),
        },
      });
      setSaved("Saved. Other roles now see the entered generation for those days.");
      await loadDays();
      await loadEntries();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout title="Entered generation" content="container">
      <PageHead
        title="Entered generation"
        lead="Download the 15-minute readings from 06:00 to 18:30, change any plant and any time, then upload that file. Other roles see the edited curve. Your own screens keep the API reading and show the entered total beside it."
        trail={[{ label: "Entered generation" }]}
      >
        <Button variant="outline-primary" onClick={downloadGenerationTemplate}>Excel template</Button>
      </PageHead>
      <Block>
        {error && <Alert variant="danger">{error}</Alert>}
        {saved && <Alert variant="success">{saved}</Alert>}
        <Row className="g-gs">
          <Col xs="12">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Excel import</h3>
                <p className="rms-chart-sub mb-3">Each row is one plant on one date. Columns run every 15 minutes from 06:00 to 18:30, in kW. A blank cell keeps the API reading for that time. One file can hold one plant or the whole fleet.</p>
                <Row className="g-2 align-items-end mb-3">
                  <Col sm="3">
                    <Form.Label>From</Form.Label>
                    <Form.Control type="date" value={sheetFrom} max={sheetTo} onChange={(event) => setSheetFrom(event.target.value)} />
                  </Col>
                  <Col sm="3">
                    <Form.Label>To</Form.Label>
                    <Form.Control type="date" value={sheetTo} min={sheetFrom} onChange={(event) => setSheetTo(event.target.value)} />
                  </Col>
                  <Col sm="auto">
                    <Button variant="outline-primary" disabled={busy} onClick={downloadReadings}>
                      {consumerId ? "Download this plant" : "Download all plants"}
                    </Button>
                  </Col>
                </Row>
                {importResult && (
                  <Alert variant={importResult.errors?.length ? "warning" : "success"}>
                    Saved {importResult.saved} day{importResult.saved === 1 ? "" : "s"} across {importResult.plants} plant{importResult.plants === 1 ? "" : "s"}.
                    {importResult.errors?.length ? ` ${importResult.errors.length} row${importResult.errors.length === 1 ? "" : "s"} skipped.` : ""}
                  </Alert>
                )}
                <Form.Group className="mb-3">
                  <Form.Label>File</Form.Label>
                  <Form.Control
                    type="file"
                    accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) readSheet(file).catch((err) => setError(err.message));
                    }}
                  />
                </Form.Group>
                {sheetName && filledRows.length > 0 && (
                  <>
                    <p className="mb-2">{sheetName}: {filledRows.length} day{filledRows.length === 1 ? "" : "s"} across {sheetPlants} plant{sheetPlants === 1 ? "" : "s"}.</p>
                    <Table className="rms-table">
                      <thead>
                        <tr><th>Row</th><th>Plant</th><th>Date</th><th className="rms-num">Times filled</th></tr>
                      </thead>
                      <tbody>
                        {filledRows.slice(0, 8).map((row) => (
                          <tr key={`${row.row}-${row.plant}-${row.date}`}>
                            <td>{row.row}</td>
                            <td>{row.plant}</td>
                            <td>{row.date || "—"}</td>
                            <td className="rms-num">{row.slots ? Object.keys(row.slots).length : row.kwh}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                    {filledRows.length > 8 && <p className="small text-light">Showing the first 8 of {filledRows.length} rows.</p>}
                    <Button variant="primary" disabled={busy} onClick={importSheet}>{busy ? "Importing" : "Import generation"}</Button>
                  </>
                )}
                {importResult?.errors?.length > 0 && (
                  <Table className="rms-table mt-3">
                    <thead><tr><th>Row</th><th>Problem</th></tr></thead>
                    <tbody>
                      {importResult.errors.map((item) => (
                        <tr key={`${item.row}-${item.message}`}><td>{item.row}</td><td>{item.message}</td></tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card.Body>
            </Card>
          </Col>
          <Col lg="5">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">One plant</h3>
                <Form.Control className="mt-3" value={query} placeholder="Search name, SID, or USC" onChange={(event) => setQuery(event.target.value)} />
                <div className="mt-2">
                  {matches.map((plant) => (
                    <button
                      key={plant.consumer.consumer_id}
                      type="button"
                      className="btn btn-link px-0 d-block text-start"
                      onClick={() => {
                        setConsumerId(plant.consumer.consumer_id);
                        setQuery(consumerName(plant.consumer));
                        setDays([]);
                        setSaved("");
                      }}
                    >
                      {consumerName(plant.consumer)}
                      <span className="d-block small text-light">{plant.consumer.consumer_id} · {plant.consumer.district_name}</span>
                    </button>
                  ))}
                </div>
                {selected && <p className="small mb-0">Selected {consumerName(selected.consumer)} · {selected.consumer.consumer_id}</p>}
              </Card.Body>
            </Card>
          </Col>
          <Col lg="7">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Days</h3>
                <p className="rms-chart-sub mb-0">Sets the daily total. The time graph then follows a daylight shape. Use the Excel file when you want to change a 15-minute reading.</p>
                <Form className="mt-3" onSubmit={loadDays}>
                  <Row className="g-2 align-items-end">
                    <Col sm="4">
                      <Form.Label>From</Form.Label>
                      <Form.Control type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} required />
                    </Col>
                    <Col sm="4">
                      <Form.Label>To</Form.Label>
                      <Form.Control type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} required />
                    </Col>
                    <Col sm="4">
                      <Button type="submit" variant="primary" disabled={busy || !consumerId}>Show days</Button>
                    </Col>
                  </Row>
                </Form>
                {days.length > 0 && (
                  <>
                    <Table className="rms-table mt-3 align-middle">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th className="rms-num">API kWh</th>
                          <th className="rms-num">Entered kWh</th>
                        </tr>
                      </thead>
                      <tbody>
                        {days.map((day, index) => (
                          <tr key={day.date}>
                            <td>{formatDate(day.date)}</td>
                            <td className="rms-num">{formatNumber(day.api_kwh, 3)}</td>
                            <td className="rms-num">
                              <Form.Control
                                type="number"
                                min="0"
                                step="0.001"
                                value={day.value}
                                placeholder="Leave blank to use the API"
                                onChange={(event) => {
                                  const next = days.slice();
                                  next[index] = { ...day, value: event.target.value };
                                  setDays(next);
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                    <Button variant="primary" disabled={busy} onClick={saveDays}>Save entered generation</Button>
                  </>
                )}
              </Card.Body>
            </Card>
          </Col>
          <Col xs="12">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">Saved days</h3>
                <div className="table-responsive mt-3">
                  <Table className="rms-table">
                    <thead>
                      <tr>
                        <th>Plant</th>
                        <th>Date</th>
                        <th className="rms-num">Entered kWh</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="rms-who">
                              <strong>{item.name}</strong>
                              <span>{item.consumerId}</span>
                            </div>
                          </td>
                          <td>{formatDate(item.date)}</td>
                          <td className="rms-num">{formatNumber(item.total_energy_kwh, 3)}</td>
                        </tr>
                      ))}
                      {entries.length === 0 && (
                        <tr>
                          <td colSpan={3} className="text-light">No entered generation yet.</td>
                        </tr>
                      )}
                    </tbody>
                  </Table>
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Block>
    </Layout>
  );
}

export default ManualGeneration;
