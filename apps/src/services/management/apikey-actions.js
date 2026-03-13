import * as api from "../../api.js";
import { copyText } from "../../utils/clipboard.js";

export function createApiKeyActions({
  dom,
  ensureConnected,
  withButtonBusy,
  showToast,
  showConfirmDialog,
  refreshApiModels,
  refreshApiKeys,
  populateApiKeyModelSelect,
  renderApiKeys,
  closeApiKeyModal,
  apiClient = api,
}) {
  let actions = null;

  const renderApiKeyList = () => {
    renderApiKeys({
      onToggleStatus: actions.toggleApiKeyStatus,
      onDelete: actions.deleteApiKey,
      onUpdateModel: actions.updateApiKeyModel,
    });
  };

  const refreshApiKeyList = async () => {
    try {
      await refreshApiKeys();
      renderApiKeyList();
      return true;
    } catch (err) {
      showToast(`Platform key refresh failed:${err instanceof Error ? err.message : String(err)}`, "error");
      return false;
    }
  };

  async function refreshApiModelsNow(options = {}) {
    const silent = options && options.silent === true;
    const hasButtonOption = options && Object.prototype.hasOwnProperty.call(options, "button");
    const busyTarget = hasButtonOption ? options.button : dom.refreshApiModelsBtn;
    const runner = async () => {
      const ok = await ensureConnected();
      if (!ok) return false;
      await refreshApiModels({ refreshRemote: true });
      populateApiKeyModelSelect();
      renderApiKeyList();
      if (!silent) {
        showToast("Model list has been refreshed");
      }
      return true;
    };

    if (busyTarget) {
      return withButtonBusy(busyTarget, "Refreshing...", runner);
    }
    return runner();
  }

  async function createApiKey() {
    await withButtonBusy(dom.submitApiKey, "Creating...", async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      const modelSlug = dom.inputApiKeyModel.value || null;
      const reasoningEffort = modelSlug ? (dom.inputApiKeyReasoning.value || null) : null;
      const protocolType = dom.inputApiKeyProtocol?.value || "openai_compat";
      const isAzureProtocol = protocolType === "azure_openai";
      const upstreamBaseUrl = isAzureProtocol ? (dom.inputApiKeyEndpoint?.value.trim() || null) : null;
      const azureApiKey = isAzureProtocol ? (dom.inputApiKeyAzureApiKey?.value.trim() || null) : null;
      const staticHeadersJson = isAzureProtocol && azureApiKey
        ? JSON.stringify({ "api-key": azureApiKey })
        : null;
      const res = await apiClient.serviceApiKeyCreate(
        dom.inputApiKeyName.value.trim() || null,
        modelSlug,
        reasoningEffort,
        {
          protocolType,
          upstreamBaseUrl,
          staticHeadersJson,
        },
      );
      if (res && res.error) {
        showToast(res.error, "error");
        return;
      }
      dom.apiKeyValue.value = res && res.key ? res.key : "";
      closeApiKeyModal?.();
      if (await refreshApiKeyList()) {
        showToast("Platform key created successfully");
      } else {
        showToast("Platform key created but list refresh failed", "error");
      }
    });
  }

  async function deleteApiKey(item) {
    if (!item || !item.id) return;
    const confirmed = await showConfirmDialog({
      title: "Delete platform key",
      message: `Confirm to delete platform key ${item.id} ?`,
      confirmText: "delete",
      cancelText: "Cancel",
    });
    if (!confirmed) return;
    const ok = await ensureConnected();
    if (!ok) return;
    const res = await apiClient.serviceApiKeyDelete(item.id);
    if (res && res.ok === false) {
      showToast(res.error || "Platform key deletion failed", "error");
      return;
    }
    if (await refreshApiKeyList()) {
      showToast("Platform key deleted");
    }
  }

  async function toggleApiKeyStatus(item) {
    if (!item || !item.id) return;
    const ok = await ensureConnected();
    if (!ok) return;
    const isDisabled = String(item.status || "").toLowerCase() === "disabled";
    let result;
    if (isDisabled) {
      result = await apiClient.serviceApiKeyEnable(item.id);
    } else {
      result = await apiClient.serviceApiKeyDisable(item.id);
    }
    if (result && result.ok === false) {
      showToast(result.error || "Platform key status update failed", "error");
      return;
    }
    if (await refreshApiKeyList()) {
      showToast(isDisabled ? "Platform key is enabled" : "Platform key disabled");
    }
  }

  async function updateApiKeyModel(item, modelSlug, reasoningEffort) {
    if (!item || !item.id) return;
    const ok = await ensureConnected();
    if (!ok) return;
    const normalizedModel = modelSlug || null;
    const normalizedEffort = normalizedModel ? (reasoningEffort || null) : null;
    const res = await apiClient.serviceApiKeyUpdateModel(item.id, normalizedModel, normalizedEffort, {
      protocolType: item.protocolType || "openai_compat",
      upstreamBaseUrl: item.upstreamBaseUrl || null,
      staticHeadersJson: item.staticHeadersJson || null,
    });
    if (res && res.ok === false) {
      showToast(res.error || "Model configuration failed to save", "error");
      return;
    }
    await refreshApiKeyList();
  }

  async function copyApiKey(item, button) {
    if (!item || !item.id) return;
    await withButtonBusy(button, "Copying...", async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      const res = await apiClient.serviceApiKeyReadSecret(item.id);
      const secret = res && typeof res.key === "string" ? res.key.trim() : "";
      if (!secret) {
        showToast("This key was created in an old version and the plaintext cannot be retrieved. Please delete it and create it again.", "error");
        return;
      }
      const copied = await copyText(secret);
      if (copied) {
        showToast("Full key copied");
      } else {
        showToast("Copy failed, please try again", "error");
      }
    });
  }

  actions = {
    createApiKey,
    deleteApiKey,
    toggleApiKeyStatus,
    updateApiKeyModel,
    copyApiKey,
    refreshApiModelsNow,
  };
  return actions;
}


