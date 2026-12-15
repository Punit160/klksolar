const DEFAULTS = {
  tokenUrl: "https://api.bsphcl.co.in/nbfgauth/realms/TPS/protocol/openid-connect/token",
  meterUrl: "https://api.bsphcl.co.in/nbrms/api/v1/solar/genMeterStock",
  monthlyUrl: "https://api.bsphcl.co.in/nbrms/api/v1/solar/monthlyBP",
  clientId: "sso_poc",
};

const TOKEN_SKEW_MS = 30_000;
const BATCH = 50;

let cached = null;

export function nbpdclConfig() {
  const username = String(process.env.NBPDCL_USERNAME || "").trim();
  const password = String(process.env.NBPDCL_PASSWORD || "");
  const clientId = String(process.env.NBPDCL_CLIENT_ID || DEFAULTS.clientId).trim();
  return {
    username,
    password,
    clientId,
    tokenUrl: String(process.env.NBPDCL_TOKEN_URL || DEFAULTS.tokenUrl).trim(),
    meterUrl: String(process.env.NBPDCL_METER_URL || DEFAULTS.meterUrl).trim(),
    monthlyUrl: String(process.env.NBPDCL_MONTHLY_URL || DEFAULTS.monthlyUrl).trim(),
    ready: Boolean(username && password && clientId),
  };
}

export function nbpdclPublic() {
  const config = nbpdclConfig();
  return {
    ready: config.ready,
    username: config.username,
    clientId: config.clientId,
    tokenUrl: config.tokenUrl,
    meterUrl: config.meterUrl,
    monthlyUrl: config.monthlyUrl,
  };
}

async function readBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 500);
  }
}

function excerpt(body) {
  if (body == null) return "";
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return text.slice(0, 500);
}

export async function nbpdclToken({ force = false } = {}) {
  const config = nbpdclConfig();
  if (!config.ready) {
    const error = new Error("NBPDCL sign-in is not set on the server.");
    error.status = 503;
    throw error;
  }
  if (!force && cached && cached.expiresAt > Date.now()) return cached.token;
  const body = new URLSearchParams({
    username: config.username,
    password: config.password,
    grant_type: "password",
    client_id: config.clientId,
  });
  let response;
  try {
    response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch (err) {
    cached = null;
    const cause = err?.cause?.message || err?.cause?.code || "";
    const error = new Error(cause ? `Could not reach NBPDCL. ${cause}` : "Could not reach NBPDCL.");
    error.status = 502;
    throw error;
  }
  const payload = await readBody(response);
  if (!response.ok || !payload?.access_token) {
    cached = null;
    const error = new Error(excerpt(payload) || `NBPDCL sign-in failed (${response.status}).`);
    error.status = response.status || 502;
    error.body = payload;
    throw error;
  }
  const expiresIn = Number(payload.expires_in) || 300;
  cached = { token: payload.access_token, expiresAt: Date.now() + expiresIn * 1000 - TOKEN_SKEW_MS };
  return cached.token;
}

async function postJson(url, rows, token) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(rows),
    });
  } catch (err) {
    const cause = err?.cause?.message || err?.cause?.code || "";
    const error = new Error(cause ? `Could not reach NBPDCL. ${cause}` : "Could not reach NBPDCL.");
    error.status = 502;
    throw error;
  }
  const payload = await readBody(response);
  return { ok: response.ok, status: response.status, body: payload };
}

export async function nbpdclPost(url, rows) {
  let token = await nbpdclToken();
  let result = await postJson(url, rows, token);
  if (result.status === 401) {
    token = await nbpdclToken({ force: true });
    result = await postJson(url, rows, token);
  }
  return result;
}

export async function nbpdclSend(url, rows) {
  const batches = [];
  for (let index = 0; index < rows.length; index += BATCH) batches.push(rows.slice(index, index + BATCH));
  const results = [];
  for (const batch of batches) {
    const result = await nbpdclPost(url, batch);
    results.push({
      count: batch.length,
      status: result.status,
      ok: result.ok,
      body: excerpt(result.body),
      consumerIds: batch.map((row) => row.consumerId).filter(Boolean),
    });
    if (!result.ok) break;
  }
  const sent = results.filter((item) => item.ok).reduce((sum, item) => sum + item.count, 0);
  const failed = results.find((item) => !item.ok) || null;
  return {
    ok: !failed,
    sent,
    total: rows.length,
    batches: results,
    message: failed ? failed.body || `NBPDCL rejected the send (${failed.status}).` : `Sent ${sent} plants.`,
  };
}
