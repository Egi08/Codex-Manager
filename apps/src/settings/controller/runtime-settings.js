import {
  BACKGROUND_TASKS_RESTART_KEYS_DEFAULT,
  BACKGROUND_TASKS_RESTART_KEY_LABELS,
  GATEWAY_TRANSPORT_HINT_TEXT,
  ROUTE_STRATEGY_BALANCED,
  SERVICE_LISTEN_MODE_ALL_INTERFACES,
  UPSTREAM_PROXY_HINT_TEXT,
  defaultNormalizeAddr,
} from "./shared.js";

export function createRuntimeSettingsController(deps = {}) {
  const {
    dom = {},
    state = {},
    showToast = () => {},
    normalizeErrorMessage = (err) => String(err?.message || err || ""),
    normalizeAddr = defaultNormalizeAddr,
    saveAppSettingsPatch,
    patchAppSettingsSnapshot,
    getAppSettingsSnapshot,
    normalizeServiceListenMode,
    serviceListenModeLabel,
    normalizeRouteStrategy,
    normalizeCpaNoCookieHeaderMode,
    normalizeUpstreamProxyUrl,
    normalizeGatewayTransportSettings,
    normalizeBackgroundTasksSettings,
  } = deps;

  let serviceListenModeSyncInFlight = null;

  function buildServiceListenModeHint(mode, requiresRestart = true) {
    const normalized = normalizeServiceListenMode(mode);
    const suffix = normalized === SERVICE_LISTEN_MODE_ALL_INTERFACES
      ? "For LAN access, please use the actual machine IP."
      : "External devices will not have direct access.";
    if (requiresRestart) {
      return `saved as${serviceListenModeLabel(normalized)}, it will take effect after restarting the service;${suffix}`;
    }
    return `Currently${serviceListenModeLabel(normalized)};${suffix}`;
  }

  function setServiceListenModeSelect(mode) {
    if (!dom.serviceListenModeSelect) {
      return;
    }
    dom.serviceListenModeSelect.value = normalizeServiceListenMode(mode);
  }

  function setServiceListenModeHint(message) {
    if (!dom.serviceListenModeHint) {
      return;
    }
    dom.serviceListenModeHint.textContent = String(message || "").trim()
      || "After saving, restart the service to take effect; please use the actual local area network access IP.";
  }

  function readServiceListenModeSetting() {
    return normalizeServiceListenMode(getAppSettingsSnapshot().serviceListenMode);
  }

  function initServiceListenModeSetting() {
    const mode = readServiceListenModeSetting();
    setServiceListenModeSelect(mode);
    setServiceListenModeHint(buildServiceListenModeHint(mode, true));
  }

  async function applyServiceListenModeToService(mode, { silent = true } = {}) {
    const normalized = normalizeServiceListenMode(mode);
    if (serviceListenModeSyncInFlight) {
      return serviceListenModeSyncInFlight;
    }
    serviceListenModeSyncInFlight = (async () => {
      const settings = await saveAppSettingsPatch({
        serviceListenMode: normalized,
      });
      const resolved = {
        mode: normalizeServiceListenMode(settings.serviceListenMode),
        requiresRestart: true,
      };
      setServiceListenModeSelect(resolved.mode);
      setServiceListenModeHint(buildServiceListenModeHint(resolved.mode, resolved.requiresRestart));
      if (!silent) {
        showToast(`Listen mode has been saved as${serviceListenModeLabel(resolved.mode)}, it will take effect after restarting the service.`);
      }
      return true;
    })();

    try {
      return await serviceListenModeSyncInFlight;
    } catch (err) {
      if (!silent) {
        showToast(`Save failed:${normalizeErrorMessage(err)}`, "error");
        setServiceListenModeHint(`Save failed:${normalizeErrorMessage(err)}`);
      }
      return false;
    } finally {
      serviceListenModeSyncInFlight = null;
    }
  }

  async function syncServiceListenModeOnStartup() {
    initServiceListenModeSetting();
  }

  function updateRouteStrategyHint(strategy) {
    if (!dom.routeStrategyHint) {
      return;
    }
    let hintText = "Requests are prioritized in order of accounts, and available accounts are used first (unavailable accounts will not participate in route selection).";
    if (normalizeRouteStrategy(strategy) === ROUTE_STRATEGY_BALANCED) {
      hintText = "by key + The model strictly balances polling among all available accounts; unavailable accounts will not participate in route selection.";
    }
    dom.routeStrategyHint.title = hintText;
    dom.routeStrategyHint.setAttribute("aria-label", `Gateway routing strategy description:${hintText}`);
  }

  function readRouteStrategySetting() {
    return normalizeRouteStrategy(getAppSettingsSnapshot().routeStrategy);
  }

  function saveRouteStrategySetting(strategy) {
    patchAppSettingsSnapshot({
      routeStrategy: normalizeRouteStrategy(strategy),
    });
  }

  function setRouteStrategySelect(strategy) {
    const normalized = normalizeRouteStrategy(strategy);
    if (dom.routeStrategySelect) {
      dom.routeStrategySelect.value = normalized;
    }
    updateRouteStrategyHint(normalized);
  }

  function initRouteStrategySetting() {
    const mode = readRouteStrategySetting();
    setRouteStrategySelect(mode);
  }

  function readCpaNoCookieHeaderModeSetting() {
    return normalizeCpaNoCookieHeaderMode(getAppSettingsSnapshot().cpaNoCookieHeaderModeEnabled);
  }

  function saveCpaNoCookieHeaderModeSetting(enabled) {
    patchAppSettingsSnapshot({
      cpaNoCookieHeaderModeEnabled: normalizeCpaNoCookieHeaderMode(enabled),
    });
  }

  function setCpaNoCookieHeaderModeToggle(enabled) {
    if (dom.cpaNoCookieHeaderMode) {
      dom.cpaNoCookieHeaderMode.checked = Boolean(enabled);
    }
  }

  function initCpaNoCookieHeaderModeSetting() {
    const enabled = readCpaNoCookieHeaderModeSetting();
    setCpaNoCookieHeaderModeToggle(enabled);
  }

  function readUpstreamProxyUrlSetting() {
    return normalizeUpstreamProxyUrl(getAppSettingsSnapshot().upstreamProxyUrl);
  }

  function saveUpstreamProxyUrlSetting(value) {
    patchAppSettingsSnapshot({
      upstreamProxyUrl: normalizeUpstreamProxyUrl(value),
    });
  }

  function setUpstreamProxyInput(value) {
    if (!dom.upstreamProxyUrlInput) {
      return;
    }
    dom.upstreamProxyUrlInput.value = normalizeUpstreamProxyUrl(value);
  }

  function setUpstreamProxyHint(message) {
    if (!dom.upstreamProxyHint) {
      return;
    }
    dom.upstreamProxyHint.textContent = message;
  }

  function initUpstreamProxySetting() {
    const proxyUrl = readUpstreamProxyUrlSetting();
    setUpstreamProxyInput(proxyUrl);
    setUpstreamProxyHint(UPSTREAM_PROXY_HINT_TEXT);
  }

  function readGatewayTransportSetting() {
    return normalizeGatewayTransportSettings({
      sseKeepaliveIntervalMs: getAppSettingsSnapshot().sseKeepaliveIntervalMs,
      upstreamStreamTimeoutMs: getAppSettingsSnapshot().upstreamStreamTimeoutMs,
    });
  }

  function saveGatewayTransportSetting(settings) {
    patchAppSettingsSnapshot(normalizeGatewayTransportSettings(settings));
  }

  function setGatewayTransportForm(settings) {
    const normalized = normalizeGatewayTransportSettings(settings);
    if (dom.gatewayTransportSseKeepaliveIntervalMs) {
      dom.gatewayTransportSseKeepaliveIntervalMs.value = String(normalized.sseKeepaliveIntervalMs);
    }
    if (dom.gatewayTransportUpstreamStreamTimeoutMs) {
      dom.gatewayTransportUpstreamStreamTimeoutMs.value = String(normalized.upstreamStreamTimeoutMs);
    }
  }

  function readGatewayTransportForm() {
    const keepaliveRaw = dom.gatewayTransportSseKeepaliveIntervalMs
      ? String(dom.gatewayTransportSseKeepaliveIntervalMs.value || "").trim()
      : "";
    const keepalive = Number(keepaliveRaw);
    if (!Number.isFinite(keepalive) || keepalive <= 0 || Math.floor(keepalive) !== keepalive) {
      return { ok: false, error: "SSE The keep-alive interval must be filled in as a positive integer" };
    }

    const timeoutRaw = dom.gatewayTransportUpstreamStreamTimeoutMs
      ? String(dom.gatewayTransportUpstreamStreamTimeoutMs.value || "").trim()
      : "";
    const timeout = Number(timeoutRaw);
    if (!Number.isFinite(timeout) || timeout < 0 || Math.floor(timeout) !== timeout) {
      return { ok: false, error: "The upstream streaming timeout requires a non-negative integer" };
    }

    return {
      ok: true,
      settings: normalizeGatewayTransportSettings({
        sseKeepaliveIntervalMs: keepalive,
        upstreamStreamTimeoutMs: timeout,
      }),
    };
  }

  function setGatewayTransportHint(message) {
    if (!dom.gatewayTransportHint) {
      return;
    }
    dom.gatewayTransportHint.textContent = String(message || "").trim() || GATEWAY_TRANSPORT_HINT_TEXT;
  }

  function initGatewayTransportSetting() {
    const settings = readGatewayTransportSetting();
    setGatewayTransportForm(settings);
    setGatewayTransportHint(GATEWAY_TRANSPORT_HINT_TEXT);
  }

  function readBackgroundTasksSetting() {
    return normalizeBackgroundTasksSettings(getAppSettingsSnapshot().backgroundTasks);
  }

  function saveBackgroundTasksSetting(settings) {
    patchAppSettingsSnapshot({
      backgroundTasks: normalizeBackgroundTasksSettings(settings),
    });
  }

  function setBackgroundTasksForm(settings) {
    const normalized = normalizeBackgroundTasksSettings(settings);
    if (dom.backgroundUsagePollingEnabled) {
      dom.backgroundUsagePollingEnabled.checked = normalized.usagePollingEnabled;
    }
    if (dom.backgroundUsagePollIntervalSecs) {
      dom.backgroundUsagePollIntervalSecs.value = String(normalized.usagePollIntervalSecs);
    }
    if (dom.backgroundGatewayKeepaliveEnabled) {
      dom.backgroundGatewayKeepaliveEnabled.checked = normalized.gatewayKeepaliveEnabled;
    }
    if (dom.backgroundGatewayKeepaliveIntervalSecs) {
      dom.backgroundGatewayKeepaliveIntervalSecs.value = String(normalized.gatewayKeepaliveIntervalSecs);
    }
    if (dom.backgroundTokenRefreshPollingEnabled) {
      dom.backgroundTokenRefreshPollingEnabled.checked = normalized.tokenRefreshPollingEnabled;
    }
    if (dom.backgroundTokenRefreshPollIntervalSecs) {
      dom.backgroundTokenRefreshPollIntervalSecs.value = String(normalized.tokenRefreshPollIntervalSecs);
    }
    if (dom.backgroundUsageRefreshWorkers) {
      dom.backgroundUsageRefreshWorkers.value = String(normalized.usageRefreshWorkers);
    }
    if (dom.backgroundHttpWorkerFactor) {
      dom.backgroundHttpWorkerFactor.value = String(normalized.httpWorkerFactor);
    }
    if (dom.backgroundHttpWorkerMin) {
      dom.backgroundHttpWorkerMin.value = String(normalized.httpWorkerMin);
    }
    if (dom.backgroundHttpStreamWorkerFactor) {
      dom.backgroundHttpStreamWorkerFactor.value = String(normalized.httpStreamWorkerFactor);
    }
    if (dom.backgroundHttpStreamWorkerMin) {
      dom.backgroundHttpStreamWorkerMin.value = String(normalized.httpStreamWorkerMin);
    }
  }

  function readBackgroundTasksForm() {
    const integerFields = [
      ["usagePollIntervalSecs", dom.backgroundUsagePollIntervalSecs, "Usage polling interval"],
      ["gatewayKeepaliveIntervalSecs", dom.backgroundGatewayKeepaliveIntervalSecs, "Gateway keepalive interval"],
      ["tokenRefreshPollIntervalSecs", dom.backgroundTokenRefreshPollIntervalSecs, "Token refresh interval"],
      ["usageRefreshWorkers", dom.backgroundUsageRefreshWorkers, "Number of usage refresh threads"],
      ["httpWorkerFactor", dom.backgroundHttpWorkerFactor, "Normal request thread factor"],
      ["httpWorkerMin", dom.backgroundHttpWorkerMin, "Minimum number of threads for normal requests"],
      ["httpStreamWorkerFactor", dom.backgroundHttpStreamWorkerFactor, "Streaming request thread factor"],
      ["httpStreamWorkerMin", dom.backgroundHttpStreamWorkerMin, "Minimum number of threads for streaming requests"],
    ];
    const numbers = {};
    for (const [key, input, label] of integerFields) {
      const raw = input ? String(input.value || "").trim() : "";
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed <= 0 || Math.floor(parsed) !== parsed) {
        return { ok: false, error: `${label} Positive integer required` };
      }
      numbers[key] = parsed;
    }

    const currentSettings = readBackgroundTasksSetting();
    return {
      ok: true,
      settings: normalizeBackgroundTasksSettings({
        usagePollingEnabled: dom.backgroundUsagePollingEnabled
          ? Boolean(dom.backgroundUsagePollingEnabled.checked)
          : currentSettings.usagePollingEnabled,
        usagePollIntervalSecs: numbers.usagePollIntervalSecs,
        gatewayKeepaliveEnabled: dom.backgroundGatewayKeepaliveEnabled
          ? Boolean(dom.backgroundGatewayKeepaliveEnabled.checked)
          : currentSettings.gatewayKeepaliveEnabled,
        gatewayKeepaliveIntervalSecs: numbers.gatewayKeepaliveIntervalSecs,
        tokenRefreshPollingEnabled: dom.backgroundTokenRefreshPollingEnabled
          ? Boolean(dom.backgroundTokenRefreshPollingEnabled.checked)
          : currentSettings.tokenRefreshPollingEnabled,
        tokenRefreshPollIntervalSecs: numbers.tokenRefreshPollIntervalSecs,
        usageRefreshWorkers: numbers.usageRefreshWorkers,
        httpWorkerFactor: numbers.httpWorkerFactor,
        httpWorkerMin: numbers.httpWorkerMin,
        httpStreamWorkerFactor: numbers.httpStreamWorkerFactor,
        httpStreamWorkerMin: numbers.httpStreamWorkerMin,
      }),
    };
  }

  function updateBackgroundTasksHint(requiresRestartKeys) {
    if (!dom.backgroundTasksHint) {
      return;
    }
    const keys = Array.isArray(requiresRestartKeys) ? requiresRestartKeys : [];
    if (keys.length === 0) {
      dom.backgroundTasksHint.textContent = "It takes effect immediately after saving.";
      return;
    }
    const labels = keys.map((key) => BACKGROUND_TASKS_RESTART_KEY_LABELS[key] || key);
    dom.backgroundTasksHint.textContent = `Saved. The following parameters need to be restarted to take effect:${labels.join(",")}.`;
  }

  function initBackgroundTasksSetting() {
    const settings = readBackgroundTasksSetting();
    setBackgroundTasksForm(settings);
    updateBackgroundTasksHint(BACKGROUND_TASKS_RESTART_KEYS_DEFAULT);
  }

  async function persistServiceAddrInput({ silent = true } = {}) {
    if (!dom.serviceAddrInput) {
      return false;
    }
    let normalized = "";
    try {
      normalized = normalizeAddr(dom.serviceAddrInput.value || "");
    } catch (err) {
      if (!silent) {
        showToast(`The service address format is incorrect:${normalizeErrorMessage(err)}`, "error");
      }
      return false;
    }
    dom.serviceAddrInput.value = normalized;
    state.serviceAddr = normalized;
    patchAppSettingsSnapshot({ serviceAddr: normalized });
    try {
      await saveAppSettingsPatch({
        serviceAddr: normalized,
      });
      return true;
    } catch (err) {
      if (!silent) {
        showToast(`Failed to save service address:${normalizeErrorMessage(err)}`, "error");
      }
      return false;
    }
  }

  return {
    buildServiceListenModeHint,
    setServiceListenModeSelect,
    setServiceListenModeHint,
    readServiceListenModeSetting,
    initServiceListenModeSetting,
    applyServiceListenModeToService,
    syncServiceListenModeOnStartup,
    readRouteStrategySetting,
    saveRouteStrategySetting,
    setRouteStrategySelect,
    initRouteStrategySetting,
    readCpaNoCookieHeaderModeSetting,
    saveCpaNoCookieHeaderModeSetting,
    setCpaNoCookieHeaderModeToggle,
    initCpaNoCookieHeaderModeSetting,
    readUpstreamProxyUrlSetting,
    saveUpstreamProxyUrlSetting,
    setUpstreamProxyInput,
    setUpstreamProxyHint,
    initUpstreamProxySetting,
    readGatewayTransportSetting,
    saveGatewayTransportSetting,
    setGatewayTransportForm,
    readGatewayTransportForm,
    setGatewayTransportHint,
    initGatewayTransportSetting,
    readBackgroundTasksSetting,
    saveBackgroundTasksSetting,
    setBackgroundTasksForm,
    readBackgroundTasksForm,
    updateBackgroundTasksHint,
    initBackgroundTasksSetting,
    persistServiceAddrInput,
    upstreamProxyHintText: UPSTREAM_PROXY_HINT_TEXT,
    gatewayTransportHintText: GATEWAY_TRANSPORT_HINT_TEXT,
    backgroundTasksRestartKeysDefault: BACKGROUND_TASKS_RESTART_KEYS_DEFAULT,
  };
}
