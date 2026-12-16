import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Card, Col, Form, Row } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import { MATERIAL_TYPES, districtName } from "../../data/rmsData";
import { PageHead } from "./bits";

const EMPTY_MATERIAL = { material_name: "", material_type: "microinverter", serial_number: "", quantity: 1 };

function blankForm() {
  return {
    consumer_id: "",
    uscno: "",
    first_name: "",
    middle_name: "",
    last_name: "",
    mobile_primary: "",
    address_line1: "",
    address_line2: "",
    district_name: "",
    block_name: "",
    panchayat_name: "",
    village_name: "",
    state: "Andhra Pradesh",
    pincode: "",
    latitude: "",
    longitude: "",
    distribution: "APCPDCL",
    cirname: "",
    divname: "",
    subname: "",
    secname: "",
    system_capacity_kw: "",
    panel_count: "",
    inverter_capacity_kw: "",
    completion_date: "",
    materials: [{ ...EMPTY_MATERIAL, material_type: "dtu" }, { ...EMPTY_MATERIAL }],
  };
}

const DISCOMS = ["NBPDCL", "SBPDCL", "APCPDCL", "APSPDCL", "APEPDCL"];

function text(value) {
  return String(value ?? "").trim();
}

function fromPlant(plant) {
  const consumer = plant.consumer || {};
  const materials = (Array.isArray(plant.materials) ? plant.materials : []).map((item) => ({
    material_name: item.material_name || "",
    material_type: item.material_type || "microinverter",
    serial_number: item.serial_number || "",
    quantity: item.quantity || 1,
  }));
  const hasDtu = materials.some((item) => item.material_type === "dtu" && text(item.serial_number));
  if (!hasDtu && plant.dtu?.serial_number) {
    materials.unshift({ material_name: "DTU Unit", material_type: "dtu", serial_number: plant.dtu.serial_number, quantity: 1 });
  }
  if (!materials.length) materials.push({ ...EMPTY_MATERIAL });
  const form = { ...blankForm(), ...consumer, materials };
  for (const key of Object.keys(blankForm())) {
    if (key !== "materials" && form[key] == null) form[key] = "";
  }
  form.latitude = consumer.latitude ?? "";
  form.longitude = consumer.longitude ?? "";
  form.distribution = consumer.distribution || "NBPDCL";
  form.system_capacity_kw = plant.installation?.system_capacity_kw ?? "";
  form.panel_count = plant.installation?.panel_count ?? "";
  form.inverter_capacity_kw = plant.installation?.inverter_capacity_kw ?? "";
  form.completion_date = plant.installation?.completion_date ? String(plant.installation.completion_date).slice(0, 16) : "";
  return form;
}

function PlantForm() {
  const { consumerId } = useParams();
  const navigate = useNavigate();
  const { plants, savePlant, nextSid } = useRms();
  const existing = plants.find((item) => item.consumer.consumer_id === consumerId);
  const [form, setForm] = useState(() => (existing ? fromPlant(existing) : blankForm()));
  const [error, setError] = useState("");

  useEffect(() => {
    const current = plants.find((item) => item.consumer.consumer_id === consumerId);
    setForm(current ? fromPlant(current) : blankForm());
    setError("");
  }, [consumerId, plants]);

  const setField = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const setMaterial = (index, key, value) => {
    setForm((current) => {
      const materials = current.materials.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item));
      return { ...current, materials };
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    const required = existing
      ? ["consumer_id", "uscno", "first_name", "system_capacity_kw"]
      : ["consumer_id", "uscno", "first_name", "address_line1", "district_name", "state", "latitude", "longitude", "system_capacity_kw"];
    const missing = required.filter((key) => String(form[key] ?? "").trim() === "");
    if (missing.length) {
      setError(existing
        ? "Consumer id, USC number, name, and system capacity are required. Fill the other details when you have them."
        : "Fill every required field. Consumer id, USC number, name, address, district, state, coordinates, and system capacity are required.");
      return;
    }
    const duplicate = plants.some((item) => item.consumer.consumer_id === text(form.consumer_id) && item.consumer.consumer_id !== consumerId);
    if (duplicate) {
      setError("This consumer id is already registered.");
      return;
    }
    const materials = form.materials
      .filter((item) => text(item.serial_number) || text(item.material_name))
      .map((item) => ({
        material_name: text(item.material_name) || item.material_type,
        material_type: item.material_type,
        serial_number: text(item.serial_number),
        quantity: Number(item.quantity) || 1,
      }));
    const blankMicro = materials.find((item) => item.material_type === "microinverter" && !item.serial_number);
    if (blankMicro) {
      setError("MICRO_SN_EMPTY: The microinverter serial number cannot be empty.");
      return;
    }
    if (materials.some((item) => !item.serial_number)) {
      setError("Every material row needs a serial number.");
      return;
    }
    if (!existing && !materials.some((item) => item.material_type === "dtu" && item.serial_number)) {
      setError("A new plant needs a DTU serial number.");
      return;
    }
    if (materials.some((item) => !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(item.serial_number))) {
      setError("DEV_SN_ERROR: Serial number format error. Use letters, numbers, dots, or hyphens.");
      return;
    }

    const dtu = materials.find((item) => item.material_type === "dtu");
    const inverters = materials.filter((item) => item.material_type === "microinverter");
    const plant = {
      sid: existing?.sid || nextSid(),
      deviceMode: existing?.deviceMode || "pending",
      registration: existing?.registration || { status: "success", message: "success", error_code: "" },
      consumer: {
        consumer_id: text(form.consumer_id),
        uscno: text(form.uscno),
        first_name: text(form.first_name),
        middle_name: text(form.middle_name),
        last_name: text(form.last_name),
        mobile_primary: text(form.mobile_primary),
        address_line1: text(form.address_line1),
        address_line2: text(form.address_line2),
        district_name: districtName(text(form.district_name)),
        block_name: text(form.block_name),
        panchayat_name: text(form.panchayat_name),
        village_name: text(form.village_name),
        state: text(form.state),
        pincode: text(form.pincode),
        latitude: String(form.latitude).trim() === "" ? "" : Number(form.latitude),
        longitude: String(form.longitude).trim() === "" ? "" : Number(form.longitude),
        distribution: form.distribution,
        cirname: text(form.cirname),
        divname: text(form.divname),
        subname: text(form.subname),
        secname: text(form.secname),
      },
      installation: {
        installation_id: existing?.installation.installation_id || crypto.randomUUID(),
        system_capacity_kw: Number(form.system_capacity_kw),
        panel_count: form.panel_count === "" ? "" : Number(form.panel_count),
        inverter_capacity_kw: form.inverter_capacity_kw === "" ? "" : Number(form.inverter_capacity_kw),
        completion_date: form.completion_date ? new Date(form.completion_date).toISOString() : "",
      },
      materials,
      dtu: dtu ? { serial_number: dtu.serial_number, status: existing?.dtu?.status || "online", last_seen: existing?.dtu?.last_seen || null } : null,
      inverters: inverters.map((item) => {
        const previous = existing?.inverters.find((inverter) => inverter.serial_number === item.serial_number);
        return { serial_number: item.serial_number, status: previous?.status || "online", last_seen: previous?.last_seen || null };
      }),
      baseSummary: existing?.baseSummary || null,
    };

    if (!existing) plant.deviceMode = dtu ? "pending" : "none";
    try {
      const saved = await savePlant(plant);
      navigate(`/plants/${saved.consumer.consumer_id}`);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Layout title={existing ? "Update plant" : "Register plant"} content="container">
      <PageHead
        title={existing ? "Update plant" : "Register plant"}
        lead={existing ? "Update the consumer, site, and meter details saved for this plant." : "Register a plant with the consumer, site, and meter details."}
        trail={[{ label: "Plants", to: "/plants" }, { label: existing ? "Update" : "Register" }]}
      />
      <Block>
        <Form onSubmit={submit}>
          {error && <Alert variant="danger">{error}</Alert>}
          <Card className="mb-3">
            <Card.Body>
              <h5 className="title mb-3">Consumer</h5>
              <Row className="g-3">
                <Field label="Consumer id" required value={form.consumer_id} onChange={setField("consumer_id")} placeholder="SID-13135624" readOnly={Boolean(existing)} />
                <Field label="USC number" required value={form.uscno} onChange={setField("uscno")} />
                <Field label="First name" required value={form.first_name} onChange={setField("first_name")} />
                <Field label="Middle name" value={form.middle_name} onChange={setField("middle_name")} />
                <Field label="Last name" value={form.last_name} onChange={setField("last_name")} />
                <Field label="Mobile" value={form.mobile_primary} onChange={setField("mobile_primary")} />
                <Field label="Address line 1" required={!existing} wide value={form.address_line1} onChange={setField("address_line1")} />
                <Field label="Address line 2" wide value={form.address_line2} onChange={setField("address_line2")} />
                <Field label="District" required={!existing} value={form.district_name} onChange={setField("district_name")} />
                <Field label="Block" value={form.block_name} onChange={setField("block_name")} />
                <Field label="Panchayat" value={form.panchayat_name} onChange={setField("panchayat_name")} />
                <Field label="Village" value={form.village_name} onChange={setField("village_name")} />
                <Field label="State" required={!existing} value={form.state} onChange={setField("state")} />
                <Field label="Pincode" value={form.pincode} onChange={setField("pincode")} />
                <Field label="Latitude" required={!existing} value={form.latitude} onChange={setField("latitude")} />
                <Field label="Longitude" required={!existing} value={form.longitude} onChange={setField("longitude")} />
                <Col md="4">
                  <Form.Group>
                    <Form.Label>DISCOM</Form.Label>
                    <Form.Select value={form.distribution || "NBPDCL"} onChange={setField("distribution")}>
                      {[...new Set([form.distribution, ...DISCOMS].filter(Boolean))].map((name) => <option key={name}>{name}</option>)}
                    </Form.Select>
                  </Form.Group>
                </Col>
                <Field label="Circle" value={form.cirname} onChange={setField("cirname")} />
                <Field label="Division" value={form.divname} onChange={setField("divname")} />
                <Field label="Sub-division" value={form.subname} onChange={setField("subname")} />
                <Field label="Section" value={form.secname} onChange={setField("secname")} />
              </Row>
            </Card.Body>
          </Card>

          <Card className="mb-3">
            <Card.Body>
              <h5 className="title mb-3">Installation</h5>
              <Row className="g-3">
                <Field label="System capacity (kW)" required value={form.system_capacity_kw} onChange={setField("system_capacity_kw")} />
                <Field label="Panel count" value={form.panel_count} onChange={setField("panel_count")} />
                <Field label="Inverter capacity (kW)" value={form.inverter_capacity_kw} onChange={setField("inverter_capacity_kw")} />
                <Col md="4">
                  <Form.Group>
                    <Form.Label>Completion date</Form.Label>
                    <Form.Control type="datetime-local" value={form.completion_date} onChange={setField("completion_date")} />
                  </Form.Group>
                </Col>
              </Row>
            </Card.Body>
          </Card>

          <Card className="mb-3">
            <Card.Body>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="title mb-0">Materials</h5>
                <Button type="button" size="sm" variant="outline-primary" onClick={() => setForm((current) => ({ ...current, materials: [...current.materials, { ...EMPTY_MATERIAL }] }))}>
                  Add material
                </Button>
              </div>
              <p className="small text-light">Blank material rows are left out. A serial already on the plant stays when you save the other details.</p>
              {form.materials.map((item, index) => (
                <Row className="g-3 mb-3" key={index}>
                  <Col md="3">
                    <Form.Label>Type</Form.Label>
                    <Form.Select value={item.material_type} onChange={(event) => setMaterial(index, "material_type", event.target.value)}>
                      {MATERIAL_TYPES.map((type) => <option key={type}>{type}</option>)}
                    </Form.Select>
                  </Col>
                  <Col md="3">
                    <Form.Label>Name</Form.Label>
                    <Form.Control value={item.material_name} onChange={(event) => setMaterial(index, "material_name", event.target.value)} />
                  </Col>
                  <Col md="4">
                    <Form.Label>Serial number</Form.Label>
                    <Form.Control value={item.serial_number} onChange={(event) => setMaterial(index, "serial_number", event.target.value)} />
                  </Col>
                  <Col md="2">
                    <Form.Label>Qty</Form.Label>
                    <Form.Control type="number" min="1" value={item.quantity} onChange={(event) => setMaterial(index, "quantity", event.target.value)} />
                  </Col>
                </Row>
              ))}
            </Card.Body>
          </Card>

          <div className="d-flex gap-2">
            <Button type="submit" variant="primary">{existing ? "Save changes" : "Create plant"}</Button>
            <Button as={Link} to={existing ? `/plants/${existing.consumer.consumer_id}` : "/plants"} variant="light">Cancel</Button>
          </div>
        </Form>
      </Block>
    </Layout>
  );
}

function Field({ label, required, wide, value, onChange, placeholder, readOnly }) {
  return (
    <Col md={wide ? 8 : 4}>
      <Form.Group>
        <Form.Label>{label}{required ? " *" : ""}</Form.Label>
        <Form.Control value={value ?? ""} onChange={onChange} placeholder={placeholder} readOnly={readOnly} />
      </Form.Group>
    </Col>
  );
}

export default PlantForm;
