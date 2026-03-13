export function createServiceLifecycle({
  state,
  dom,
  setServiceHint,
  normalizeAddr,
  startService,
  stopService,
  waitForConnection,
  refreshAll,
  hydrateStartupData,
  maybeRefreshApiModelsCache,
  ensureAutoRefreshTimer,
  stopAutoRefreshTimer,
  onStartupState,
}) {
  function isTauriRuntime() {
    return Boolean(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
  }

  function notifyStartupState(loading, message) {
    if (typeof onStartupState !== "function") return;
    onStartupState(loading, message);
  }

  function updateServiceToggle() {
    if (!dom.serviceToggleBtn) return;
    if (state.serviceBusy) return;
    dom.serviceToggleBtn.checked = state.serviceConnected;
    dom.serviceToggleBtn.setAttribute("aria-checked", state.serviceConnected ? "true" : "false");
    if (dom.serviceToggleText) {
      dom.serviceToggleText.textContent = state.serviceConnected ? "Connected" : "Disconnected";
    }
  }

  function setServiceBusy(busy, mode) {
    state.serviceBusy = busy;
    if (!dom.serviceToggleBtn) return;
    dom.serviceToggleBtn.disabled = busy;
    dom.serviceToggleBtn.classList.toggle("is-busy", busy);
    if (busy) {
      if (dom.serviceToggleText) {
        dom.serviceToggleText.textContent = mode === "stop" ? "Disconnecting..." : "Connecting...";
      }
    } else {
      updateServiceToggle();
    }
  }

  function syncServiceAddrFromInput() {
    if (!dom.serviceAddrInput) return;
    const raw = dom.serviceAddrInput.value;
    if (!raw) return;
    try {
      state.serviceAddr = normalizeAddr(raw);
    } catch (err) {
      // ignore invalid input during bootstrap
    }
  }

  function restoreServiceAddr() {
    const savedAddr = typeof state.serviceAddr === "string" ? state.serviceAddr.trim() : "";
    if (savedAddr) {
      state.serviceAddr = savedAddr;
      dom.serviceAddrInput.value = savedAddr;
      syncServiceAddrFromInput();
      return;
    }
    dom.serviceAddrInput.value = "48760";
    syncServiceAddrFromInput();
  }

  async function runStartupDataHydration() {
    if (typeof hydrateStartupData !== "function") {
      return;
    }
    try {
      await hydrateStartupData();
    } catch (err) {
      logStartupHydrationError(err);
    }
  }

  function logStartupHydrationError(err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[service-lifecycle] startup data hydration failed", message);
  }

  async function handleStartService(options = {}) {
    const { fromBootstrap = false } = options;
    if (fromBootstrap) {
      notifyStartupState(true, "Starting local service...");
    }
    setServiceBusy(true, "start");
    const started = await startService(dom.serviceAddrInput.value, {
      skipInitialize: true,
    });
    dom.serviceAddrInput.value = state.serviceAddr;
    if (!started) {
      setServiceBusy(false);
      updateServiceToggle();
      if (fromBootstrap) notifyStartupState(false);
      return false;
    }
    const probeId = state.serviceProbeId + 1;
    state.serviceProbeId = probeId;
    if (fromBootstrap) {
      notifyStartupState(true, "Waiting for service response...");
    }
    const ok = await waitForConnection({ retries: 12, delayMs: 400, silent: true });
    if (state.serviceProbeId !== probeId) {
      if (fromBootstrap) notifyStartupState(false);
      return false;
    }
    setServiceBusy(false);
    updateServiceToggle();
    if (!ok) {
      const reason = state.serviceLastError ? `：${state.serviceLastError}` : "";
      setServiceHint(`Connection failed${reason}, please check the port or service status`, true);
      if (fromBootstrap) notifyStartupState(false);
      return false;
    }
    if (fromBootstrap) {
      notifyStartupState(true, "Loading account and usage data...");
    }
    await runStartupDataHydration();
    void maybeRefreshApiModelsCache?.();
    ensureAutoRefreshTimer(state, async () => {
      await refreshAll({ refreshRemoteUsage: true, refreshRemoteModels: false });
      void maybeRefreshApiModelsCache?.();
    });
    if (fromBootstrap) notifyStartupState(false);
    return true;
  }

  async function handleStopService() {
    setServiceBusy(true, "stop");
    state.serviceProbeId += 1;
    await stopService();
    setServiceBusy(false);
    updateServiceToggle();
    stopAutoRefreshTimer(state);
  }

  async function handleServiceToggle() {
    if (state.serviceBusy) return;
    if (!isTauriRuntime()) {
      setServiceHint("The browser mode does not support starting and stopping the service, please start it manually. codexmanager-service", true);
      updateServiceToggle();
      return;
    }
    if (state.serviceConnected) {
      await handleStopService();
    } else {
      await handleStartService();
    }
  }

  async function autoStartService() {
    if (!dom.serviceAddrInput) return;
    notifyStartupState(true, "Checking service connection...");
    syncServiceAddrFromInput();
    const probeId = state.serviceProbeId + 1;
    state.serviceProbeId = probeId;
    const ok = await waitForConnection({
      retries: 1,
      delayMs: 200,
      silent: true,
    });
    if (state.serviceProbeId !== probeId) {
      notifyStartupState(false);
      return false;
    }
    if (ok) {
      updateServiceToggle();
      notifyStartupState(true, "Loading account and usage data...");
      await runStartupDataHydration();
      void maybeRefreshApiModelsCache?.();
      // Chinese note: Immediately reuse the unified timer entrance after the detection is successful to avoid“Connected but automatic refresh not started”The state is bifurcated.
      ensureAutoRefreshTimer(state, async () => {
        await refreshAll({ refreshRemoteUsage: true, refreshRemoteModels: false });
        void maybeRefreshApiModelsCache?.();
      });
      notifyStartupState(false);
      return true;
    }
    if (!isTauriRuntime()) {
      notifyStartupState(false);
      updateServiceToggle();
      setServiceHint("Service not detected, please start it first codexmanager-service", true);
      return false;
    }
    return handleStartService({ fromBootstrap: true });
  }

  return {
    updateServiceToggle,
    restoreServiceAddr,
    autoStartService,
    handleServiceToggle,
  };
}
