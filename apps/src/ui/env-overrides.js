function normalizeEnvKey(value) {
  return String(value || "").trim().toUpperCase();
}

function normalizeEnvTextValue(value) {
  return String(value ?? "").trim();
}

function fallbackEnvLabel(key) {
  return key || "unnamed variable";
}

const ENV_OVERRIDE_DESCRIPTION_MAP = {
  CODEXMANAGER_UPSTREAM_TOTAL_TIMEOUT_MS: "Controls the maximum time allowed for a single upstream request to last, in milliseconds; after it is exceeded, the request will be actively terminated and a timeout error will be returned.",
  CODEXMANAGER_UPSTREAM_STREAM_TIMEOUT_MS: "Controls the maximum time allowed for streaming upstream requests, in milliseconds; fill in 0 The streaming timeout limit can be turned off, suitable for long-term continuous output SSE/Streaming connection.",
  CODEXMANAGER_SSE_KEEPALIVE_INTERVAL_MS: "Control reissue to downstream SSE keep-alive The interval between frames, in milliseconds; this can prevent the client from misjudging that the connection is interrupted when the upstream is quiet for a long time.",
  CODEXMANAGER_UPSTREAM_CONNECT_TIMEOUT_SECS: "Controls the timeout when connecting to the upstream server, in seconds; mainly affects the handshake and network establishment phases.",
  CODEXMANAGER_UPSTREAM_BASE_URL: "Controls the default upstream address; after modification, the gateway will forward requests to the new destination address.",
  CODEXMANAGER_UPSTREAM_COOKIE: "Supplement to upstream request Cookie Credentials, often used to pass challenge pages or maintain a protected session.",
  CODEXMANAGER_PROXY_LIST: "Configure the upstream proxy pool list; multiple proxies will be stably allocated according to accounts and used to divert traffic or isolate exports.",
  CODEXMANAGER_WEB_ADDR: "control Web The listening address and port of the management page; modification will affect the browser access entrance.",
  CODEXMANAGER_LOGIN_ADDR: "Controls the listening address of the local login callback service; used to return authorization results after the browser logs in.",
  CODEXMANAGER_REDIRECT_URI: "Callbacks used to control the login process URI;Needs to be consistent with the callback listening address.",
  CODEXMANAGER_WEB_ROOT: "control Web Static resource directory; suitable for customizing front-end resource locations or deployment directories.",
  CODEXMANAGER_UPDATE_REPO: "Controls what the desktop uses when checking for updates GitHub Warehouse address.",
  CODEXMANAGER_GITHUB_TOKEN: "Provide update check GitHub access token, reduce API Failure caused by current limiting or restricted access.",
};

function genericEnvOverrideDescription(item) {
  const key = String(item?.key || "").trim().toUpperCase();
  const label = String(item?.label || "").trim() || fallbackEnvLabel(key);

  if (ENV_OVERRIDE_DESCRIPTION_MAP[key]) {
    return ENV_OVERRIDE_DESCRIPTION_MAP[key];
  }
  if (key.includes("TIMEOUT")) {
    return `control${label}, after exceeding the set time, it will be judged as timeout according to the corresponding module; the time unit is in the variable name ms / secs shall prevail.`;
  }
  if (key.includes("INTERVAL")) {
    return `control${label}The execution interval; the smaller the value, the more frequent the trigger, but it will bring higher background scheduling overhead.`;
  }
  if (key.includes("TTL")) {
    return `control${label}The retention time; the longer the time, the higher the hit rate, but the state or cache will be retained longer.`;
  }
  if (key.includes("CAPACITY")) {
    return `control${label}The upper limit of capacity; larger values ​​can accommodate more data, but will occupy more memory or storage space.`;
  }
  if (key.includes("QUEUE")) {
    return `control${label}The size of the relevant queue; if it is too small, the flow will be limited earlier, and if it is too large, it may increase the accumulation.`;
  }
  if (key.includes("WORKER") || key.includes("INFLIGHT") || key.includes("BATCH_SIZE")) {
    return `control${label}Relevant concurrency or batch size; larger numbers generally result in higher throughput, but also increase resource usage.`;
  }
  if (key.includes("JITTER") || key.includes("BACKOFF")) {
    return `control${label}Related dithering or backoff strategies to reduce spike stress caused by fixed-frequency retries.`;
  }
  if (key.endsWith("_ADDR") || key.endsWith("_URI") || key.endsWith("_ROOT")) {
    return `control${label}The corresponding listening address, callback address or directory location; modification will usually affect the access entrance or resource path.`;
  }
  if (key.endsWith("_URL") || key.includes("BASE_URL")) {
    return `control${label}The target address of the access; after modification, the request will be forwarded to the new upstream location.`;
  }
  if (key.includes("TOKEN") || key.includes("COOKIE")) {
    return `control${label}Contents of the credentials used; typically used for authentication, authentication, or session persistence.`;
  }
  if (key.startsWith("CODEXMANAGER_ALLOW_")
    || key.startsWith("CODEXMANAGER_STRICT_")
    || key.startsWith("CODEXMANAGER_NO_")) {
    return `Control whether to enable“${label}”This type of behavior switch; different values ​​will directly change the operation mode of the corresponding module.`;
  }
  return `${label} correspond ${key} Environment variables, after modification, will be applied to relevant modules according to the current scope and effectiveness method.`;
}

export function normalizeStringList(value) {
  const items = Array.isArray(value) ? value : [];
  return [...new Set(items.map((item) => String(item || "").trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
}

export function normalizeEnvOverrides(value) {
  const source = value && typeof value === "object" ? value : {};
  const entries = [];
  for (const [rawKey, rawValue] of Object.entries(source)) {
    const key = normalizeEnvKey(rawKey);
    if (!key || !key.startsWith("CODEXMANAGER_")) {
      continue;
    }
    entries.push([key, normalizeEnvTextValue(rawValue)]);
  }
  entries.sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries);
}

export function normalizeEnvOverrideCatalog(value) {
  const source = Array.isArray(value) ? value : [];
  const catalog = new Map();
  for (const item of source) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const key = normalizeEnvKey(item.key);
    if (!key || !key.startsWith("CODEXMANAGER_")) {
      continue;
    }
    const scope = String(item.scope || "service").trim().toLowerCase() || "service";
    const applyMode = String(item.applyMode || "runtime").trim().toLowerCase() || "runtime";
    const label = String(item.label || "").trim() || fallbackEnvLabel(key);
    const defaultValue = normalizeEnvTextValue(item.defaultValue);
    catalog.set(key, {
      key,
      label,
      scope,
      applyMode,
      defaultValue,
    });
  }
  return [...catalog.values()].sort((left, right) => left.key.localeCompare(right.key));
}

export function filterEnvOverrideCatalog(catalog, keyword) {
  const items = Array.isArray(catalog) ? catalog : [];
  const query = String(keyword || "").trim().toLowerCase();
  if (!query) {
    return [...items];
  }
  return items.filter((item) => {
    const label = String(item.label || "").toLowerCase();
    const key = String(item.key || "").toLowerCase();
    return label.includes(query) || key.includes(query);
  });
}

export function buildEnvOverrideOptionLabel(item) {
  if (!item || typeof item !== "object") {
    return "";
  }
  return String(item.label || "").trim() || fallbackEnvLabel(item.key);
}

export function formatEnvOverrideDisplayValue(value) {
  const normalized = normalizeEnvTextValue(value);
  return normalized || "null";
}

export function buildEnvOverrideDescription(item) {
  if (!item || typeof item !== "object") {
    return "The description of the current variable will be displayed here.";
  }
  return genericEnvOverrideDescription(item);
}
