import dns from "node:dns/promises";
import https from "node:https";

const DEFAULTS = {
  tokenUrl: "https://api.bsphcl.co.in/nbfgauth/realms/TPS/protocol/openid-connect/token",
  meterUrl: "https://api.bsphcl.co.in/nbrms/api/v1/solar/genMeterStock",
  monthlyUrl: "https://api.bsphcl.co.in/nbrms/api/v1/solar/monthlyBP",
  clientId: "sso_poc",
};

// The IPSec tunnel publishes two addresses for api.bsphcl.co.in. A resolver
// that returns only the first one leaves Check sign-in stuck on a dead path.
const TUNNEL_ADDRESSES = ["186.244.160.38", "118.95.188.38"];
const CONNECT_MS = 12000;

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

function parseBody(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 500);
  }
}

async function addressesFor(hostname) {
  const found = [];
  try {
    found.push(...await dns.resolve4(hostname));
  } catch {
    // The tunnel can still be reached through the known addresses.
  }
  if (hostname === "api.bsphcl.co.in") found.push(...TUNNEL_ADDRESSES);
  return [...new Set(found)];
}

function requestOnce(url, { method, headers, body }, address) {
  const target = new URL(url);
  const payload = body == null ? "" : String(body);
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const req = https.request({
      host: address,
      servername: target.hostname,
      port: Number(target.port) || 443,
      method,
      path: `${target.pathname}${target.search}`,
      headers: {
        ...headers,
        Host: target.hostname,
        "Content-Length": Buffer.byteLength(payload),
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => finish(resolve, { status: res.statusCode || 0, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", (err) => finish(reject, err));
    });
    timer = setTimeout(() => {
      req.destroy(new Error(`Connect Timeout Error (${address}:443, timeout: ${CONNECT_MS}ms)`));
    }, CONNECT_MS);
    req.on("error", (err) => finish(reject, err));
    req.write(payload);
    req.end();
  });
}

function nbpdclRequest(url, options) {
  return addressesFor(new URL(url).hostname).then((addresses) => new Promise((resolve, reject) => {
    if (!addresses.length) {
      const error = new Error("Could not reach NBPDCL. The host name did not resolve.");
      error.status = 502;
      reject(error);
      return;
    }
    let pending = addresses.length;
    let done = false;
    let fallback = null;
    const failures = [];
    const finish = (result) => {
      if (done) return;
      done = true;
      resolve(result);
    };
    const fail = (label, result) => {
      if (done) return;
      if (result) fallback = result;
      failures.push(label);
      pending -= 1;
      if (pending > 0) return;
      done = true;
      if (fallback) resolve(fallback);
      else {
        const error = new Error(`Could not reach NBPDCL. ${failures.join("; ")}`);
        error.status = 502;
        reject(error);
      }
    };
    addresses.forEach((address) => {
      requestOnce(url, options, address).then((result) => {
        if (result.status >= 200 && result.status < 300) finish(result);
        else fail(`${address}: HTTP ${result.status}`, result);
      }, (err) => fail(`${address}: ${err.message}`));
    });
  }));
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
    response = await nbpdclRequest(config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch (err) {
    cached = null;
    if (err.status) throw err;
    const error = new Error(err.message || "Could not reach NBPDCL.");
    error.status = 502;
    throw error;
  }
  const payload = parseBody(response.text);
  const httpOk = response.status >= 200 && response.status < 300;
  if (!httpOk || !payload?.access_token) {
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
    response = await nbpdclRequest(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(rows),
    });
  } catch (err) {
    if (err.status) throw err;
    const error = new Error(err.message || "Could not reach NBPDCL.");
    error.status = 502;
    throw error;
  }
  const payload = parseBody(response.text);
  return { ok: response.status >= 200 && response.status < 300, status: response.status, body: payload };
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
