import { useEffect, useState } from "react";
import { Alert, Button, Card, Col, Form, Row, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { api } from "../../data/api";
import { useAuth } from "../../data/AuthContext";
import { PageHead } from "./bits";

const ROLES = [
  { value: "admin", label: "Admin", note: "Users, API integration, plant import, registration, and reports" },
  { value: "operator", label: "Operator", note: "Plant import, registration, and reports" },
  { value: "viewer", label: "Viewer", note: "Dashboards and reports only" },
];

function Users() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "operator" });

  const load = () => api("/api/users").then((data) => setUsers(data.users)).catch((err) => setError(err.message));

  useEffect(() => {
    load();
  }, []);

  const createUser = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/api/users", { method: "POST", body: form });
      setForm({ name: "", email: "", password: "", role: "operator" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const updateUser = async (id, patch) => {
    setError("");
    try {
      await api(`/api/users/${id}`, { method: "PATCH", body: patch });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Layout title="Users" content="container">
      <PageHead title="Users" lead="Decide who can import plants, register them, and who can only read reports." trail={[{ label: "Access" }, { label: "Users" }]} />
      <Block>
        {error && <Alert variant="danger">{error}</Alert>}
        <Row className="g-gs">
          <Col xl="8">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title">People who can sign in</h3>
                <p className="rms-chart-sub mb-3">An admin decides who can import plants and who can only read reports.</p>
                <div className="table-responsive">
                  <Table className="rms-table align-middle">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Access</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="rms-who">
                              <strong>{item.name}</strong>
                              {item.id === user.id && <span>Signed in</span>}
                            </div>
                          </td>
                          <td className="rms-meta">{item.email}</td>
                          <td>
                            <Form.Select
                              value={item.role}
                              disabled={item.id === user.id}
                              onChange={(event) => updateUser(item.id, { role: event.target.value })}
                            >
                              {ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                            </Form.Select>
                          </td>
                          <td>
                            <Form.Check
                              type="switch"
                              checked={item.active}
                              disabled={item.id === user.id}
                              label={item.active ? "Active" : "Disabled"}
                              onChange={(event) => updateUser(item.id, { active: event.target.checked })}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </Card.Body>
            </Card>
          </Col>
          <Col xl="4">
            <Card>
              <Card.Body>
                <h3 className="rms-chart-title mb-3">Add user</h3>
                <Form onSubmit={createUser}>
                  <Form.Group className="mb-3">
                    <Form.Label>Name</Form.Label>
                    <Form.Control value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
                  </Form.Group>
                  <Form.Group className="mb-3">
                    <Form.Label>Email</Form.Label>
                    <Form.Control type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
                  </Form.Group>
                  <Form.Group className="mb-3">
                    <Form.Label>Password</Form.Label>
                    <Form.Control type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
                  </Form.Group>
                  <Form.Group className="mb-3">
                    <Form.Label>Role</Form.Label>
                    <Form.Select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                      {ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                    </Form.Select>
                    <div className="rms-chart-sub">{ROLES.find((role) => role.value === form.role)?.note}</div>
                  </Form.Group>
                  <Button type="submit" variant="primary">Create user</Button>
                </Form>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Block>
    </Layout>
  );
}

export default Users;
