import { useState } from "react";
import { Alert, Button, Form } from "react-bootstrap";
import { Navigate, useNavigate } from "react-router-dom";
import Layout from "../../layout/fullpage";
import Logo from "../../components/Logo/Logo";
import { useAuth } from "../../data/AuthContext";

const POINTS = [
  { title: "Plant register", text: "Create, update, and import plants from the backend." },
  { title: "Generation", text: "Daily energy, peak power, and CUF for each consumer." },
  { title: "Working status", text: "DTU and inverter online, offline, and API error codes." },
];

function AuthLoginPage() {
  const { user, ready, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (ready && user) return <Navigate to="/" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout title="Sign in" className="rms-login-wrap">
      <div className="rms-login">
        <section className="rms-login-story">
          <Logo />
          <div className="rms-login-story-body">
            <p className="rms-login-kicker">Enterprise fleet</p>
            <h1>Generation and working status for every plant.</h1>
            <p>
              KLK Solar is the control room for solar plants registered through the plant API.
              Follow daily energy, capacity use, and device status across the DISCOM fleet.
            </p>
            <ul>
              {POINTS.map((point) => (
                <li key={point.title}>
                  <strong>{point.title}</strong>
                  <span>{point.text}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="rms-login-foot">Andhra Pradesh · APCPDCL · APSPDCL · APEPDCL</p>
        </section>

        <section className="rms-login-panel">
          <div className="rms-login-card">
            <p className="rms-kicker">Control room access</p>
            <h2>Sign in</h2>
            <p className="rms-login-lead">Use the account an admin issued for your role.</p>
            <Form onSubmit={submit}>
              {error && <Alert variant="danger">{error}</Alert>}
              <Form.Group className="mb-3">
                <Form.Label htmlFor="email">Email</Form.Label>
                <Form.Control
                  type="email"
                  id="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@ularms.local"
                  autoComplete="username"
                  required
                />
              </Form.Group>
              <Form.Group className="mb-4">
                <Form.Label htmlFor="password">Password</Form.Label>
                <div className="rms-password">
                  <Form.Control
                    type={showPassword ? "text" : "password"}
                    id="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="rms-password-toggle"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </Form.Group>
              <Button type="submit" variant="primary" className="w-100" disabled={busy}>
                {busy ? "Signing in" : "Sign in"}
              </Button>
            </Form>
          </div>
        </section>
      </div>
    </Layout>
  );
}

export default AuthLoginPage;
