import * as api from "../api.js";
import { createAbortError, isAbortError, sleep } from "../utils/request.js";

function parseCallbackUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) {
    return { error: "Please paste the callback link" };
  }
  let url;
  try {
    url = new URL(value);
  } catch (_err) {
    try {
      url = new URL(`http://${value}`);
    } catch (_error) {
      return { error: "Callback link format is incorrect" };
    }
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return { error: "Callback link missing code/state" };
  }
  const redirectUri = `${url.origin}${url.pathname}`;
  return { code, state, redirectUri };
}

async function waitForLogin(loginId, { dom, signal, api: apiClient }) {
  if (!loginId) return false;
  if (signal && signal.aborted) {
    throw createAbortError();
  }
  const deadline = Date.now() + 2 * 60 * 1000;
  while (Date.now() < deadline) {
    const res = await apiClient.serviceLoginStatus(loginId, {
      signal,
      timeoutMs: 6000,
    });
    if (res && res.status === "success") return true;
    if (res && res.status === "failed") {
      dom.loginHint.textContent = `Login failed:${res.error || "unknown error"}`;
      return false;
    }
    await sleep(1500, signal);
  }
  dom.loginHint.textContent = "Login timed out, please try again.";
  return false;
}

export function createLoginFlow({
  dom,
  state,
  withButtonBusy,
  ensureConnected,
  refreshAll,
  refreshAccountsPage,
  closeAccountModal,
  api: apiClient = api,
}) {
  let activeLoginAbortController = null;

  function abortActiveLogin() {
    if (activeLoginAbortController) {
      activeLoginAbortController.abort();
      activeLoginAbortController = null;
    }
    state.activeLoginId = null;
  }

  async function handleLogin() {
    abortActiveLogin();
    const controller = new AbortController();
    activeLoginAbortController = controller;
    await withButtonBusy(dom.submitLogin, "Authorizing...", async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      dom.loginUrl.value = "Generating authorization link...";
      try {
        const res = await apiClient.serviceLoginStart({
          loginType: "chatgpt",
          openBrowser: false,
          note: dom.inputNote.value.trim(),
          tags: dom.inputTags.value.trim(),
          groupName: dom.inputGroup.value.trim(),
        });
        if (controller.signal.aborted) {
          return;
        }
        if (res && res.error) {
          dom.loginHint.textContent = `Login failed:${res.error}`;
          dom.loginUrl.value = "";
          return;
        }
        dom.loginUrl.value = res && res.authUrl ? res.authUrl : "";
        if (res && res.authUrl) {
          await apiClient.openInBrowser(res.authUrl);
          if (controller.signal.aborted) {
            return;
          }
          if (res.warning) {
            dom.loginHint.textContent = `Notice:${res.warning}. If the callback cannot be made, you can paste the callback link below to manually resolve it.`;
          } else {
            dom.loginHint.textContent = "The browser has been opened, please complete the authorization.";
          }
        } else {
          dom.loginHint.textContent = "The authorization link was not obtained, please try again.";
        }
        if (controller.signal.aborted) {
          return;
        }
        state.activeLoginId = res && res.loginId ? res.loginId : null;
        const success = await waitForLogin(state.activeLoginId, {
          dom,
          signal: controller.signal,
          api: apiClient,
        });
        if (success) {
          await refreshAll();
          await refreshAccountsPage?.({
            latestOnly: true,
            silent: true,
            ensureConnection: false,
          });
          closeAccountModal();
        } else {
          dom.loginHint.textContent = "Login failed, please try again.";
        }
      } catch (err) {
        if (isAbortError(err)) {
          return;
        }
        dom.loginUrl.value = "";
        dom.loginHint.textContent = "Login failed, please check the service status.";
      } finally {
        if (activeLoginAbortController === controller) {
          activeLoginAbortController = null;
        }
      }
    });
  }

  function handleCancelLogin() {
    abortActiveLogin();
  }

  async function handleManualCallback() {
    const parsed = parseCallbackUrl(dom.manualCallbackUrl.value);
    if (parsed.error) {
      dom.loginHint.textContent = parsed.error;
      return;
    }
    await withButtonBusy(dom.manualCallbackSubmit, "Parsing...", async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      dom.loginHint.textContent = "Parsing callback...";
      try {
        const res = await apiClient.serviceLoginComplete(
          parsed.state,
          parsed.code,
          parsed.redirectUri,
        );
        if (res && res.ok) {
          dom.loginHint.textContent = "Login successful, refreshing...";
          await refreshAll();
          await refreshAccountsPage?.({
            latestOnly: true,
            silent: true,
            ensureConnection: false,
          });
          closeAccountModal();
          return;
        }
        const msg = res && res.error ? res.error : "Parsing failed";
        dom.loginHint.textContent = `Login failed:${msg}`;
      } catch (err) {
        dom.loginHint.textContent = `Login failed:${String(err)}`;
      }
    });
  }

  return {
    handleLogin,
    handleCancelLogin,
    handleManualCallback,
  };
}

