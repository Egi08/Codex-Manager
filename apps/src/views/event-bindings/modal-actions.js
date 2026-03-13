import { copyText } from "../../utils/clipboard.js";

let apiModelLoadSeq = 0;
let modalActionEventsBound = false;

export function bindModalActionEvents({
  dom,
  state,
  openAccountModal,
  openApiKeyModal,
  closeAccountModal,
  handleLogin,
  handleCancelLogin,
  showToast,
  handleManualCallback,
  closeUsageModal,
  refreshUsageForAccount,
  closeApiKeyModal,
  createApiKey,
  ensureConnected,
  refreshApiModels,
  refreshApiModelsNow,
  populateApiKeyModelSelect,
  importAccountsFromFiles,
  importAccountsFromDirectory,
  deleteSelectedAccounts,
  deleteUnavailableFreeAccounts,
  exportAccountsByFile,
}) {
  if (modalActionEventsBound) {
    return;
  }
  modalActionEventsBound = true;

  const setAccountOpsMenuOpen = (open) => {
    if (!dom.accountOpsMenu || !dom.accountOpsToggle) return;
    const nextOpen = Boolean(open);
    dom.accountOpsMenu.hidden = !nextOpen;
    dom.accountOpsToggle.setAttribute("aria-expanded", nextOpen ? "true" : "false");
    dom.accountOps?.classList?.toggle("is-open", nextOpen);
  };

  const closeAccountOpsMenu = () => {
    setAccountOpsMenuOpen(false);
  };

  if (dom.accountOpsToggle && dom.accountOpsMenu) {
    dom.accountOpsToggle.addEventListener("click", (event) => {
      event.stopPropagation();
      const shouldOpen = dom.accountOpsMenu.hidden;
      setAccountOpsMenuOpen(shouldOpen);
    });
    document.addEventListener("click", (event) => {
      const target = event?.target;
      if (!dom.accountOps || !(target instanceof Node) || !dom.accountOps.contains(target)) {
        closeAccountOpsMenu();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeAccountOpsMenu();
      }
    });
  }

  if (dom.addAccountBtn) dom.addAccountBtn.addEventListener("click", openAccountModal);
  if (dom.importAccountsBtn && dom.importAccountsInput) {
    dom.importAccountsBtn.addEventListener("click", () => {
      dom.importAccountsInput.click();
    });
    dom.importAccountsInput.addEventListener("change", (event) => {
      const files = event?.target?.files;
      void importAccountsFromFiles?.(files);
      event.target.value = "";
    });
  }
  if (dom.importAccountsFolderBtn) {
    dom.importAccountsFolderBtn.addEventListener("click", () => {
      void importAccountsFromDirectory?.();
    });
  }
  if (dom.deleteSelectedAccountsBtn) {
    dom.deleteSelectedAccountsBtn.addEventListener("click", () => {
      void deleteSelectedAccounts?.();
    });
  }
  if (dom.removeUnavailableFreeBtn) {
    dom.removeUnavailableFreeBtn.addEventListener("click", () => {
      void deleteUnavailableFreeAccounts?.();
    });
  }
  if (dom.exportAccountsBtn) {
    dom.exportAccountsBtn.addEventListener("click", () => {
      void exportAccountsByFile?.();
    });
  }

  const closeAccountOpsButtons = [
    dom.addAccountBtn,
    dom.importAccountsBtn,
    dom.importAccountsFolderBtn,
    dom.deleteSelectedAccountsBtn,
    dom.removeUnavailableFreeBtn,
    dom.exportAccountsBtn,
    dom.refreshAll,
  ];
  for (const btn of closeAccountOpsButtons) {
    if (!btn) continue;
    btn.addEventListener("click", closeAccountOpsMenu);
  }

  if (dom.refreshApiModelsBtn) {
    dom.refreshApiModelsBtn.addEventListener("click", () => {
      void refreshApiModelsNow?.();
    });
  }

  if (dom.createApiKeyBtn) dom.createApiKeyBtn.addEventListener("click", async () => {
    openApiKeyModal();
    // Chinese note: First use local cache to open in seconds; only lazily load in the background when the model list is empty to avoid the pop-up window being slowed down by the network.
    if (state.apiModelOptions && state.apiModelOptions.length > 0) {
      return;
    }
    const currentSeq = ++apiModelLoadSeq;
    const ok = await ensureConnected();
    if (!ok || currentSeq !== apiModelLoadSeq) return;
    try {
      if (typeof refreshApiModelsNow === "function") {
        await refreshApiModelsNow({ silent: true, button: null });
      } else {
        await refreshApiModels({ refreshRemote: true });
      }
    } catch (err) {
      showToast(`Model list refresh failed:${err instanceof Error ? err.message : String(err)}`, "error");
      return;
    }
    if (currentSeq !== apiModelLoadSeq) return;
    if (!dom.modalApiKey || !dom.modalApiKey.classList.contains("active")) return;
    populateApiKeyModelSelect();
  });
  const closeLoginModal = () => {
    if (typeof handleCancelLogin === "function") {
      handleCancelLogin();
    }
    closeAccountModal();
  };
  if (dom.closeAccountModal) {
    dom.closeAccountModal.addEventListener("click", closeLoginModal);
  }
  if (dom.cancelLogin) dom.cancelLogin.addEventListener("click", closeLoginModal);
  if (dom.submitLogin) dom.submitLogin.addEventListener("click", handleLogin);
  if (dom.copyLoginUrl) dom.copyLoginUrl.addEventListener("click", async () => {
    if (!dom.loginUrl.value) return;
    const ok = await copyText(dom.loginUrl.value);
    if (ok) {
      showToast("Authorization link copied");
    } else {
      showToast("Copy failed, please copy the link manually", "error");
    }
  });
  if (dom.manualCallbackSubmit) dom.manualCallbackSubmit.addEventListener("click", handleManualCallback);
  if (dom.closeUsageModal) dom.closeUsageModal.addEventListener("click", closeUsageModal);
  if (dom.refreshUsageSingle) dom.refreshUsageSingle.addEventListener("click", refreshUsageForAccount);
  if (dom.closeApiKeyModal) {
    dom.closeApiKeyModal.addEventListener("click", closeApiKeyModal);
  }
  if (dom.cancelApiKey) dom.cancelApiKey.addEventListener("click", closeApiKeyModal);
  if (dom.submitApiKey) dom.submitApiKey.addEventListener("click", createApiKey);
  if (dom.copyApiKey) dom.copyApiKey.addEventListener("click", async () => {
    if (!dom.apiKeyValue.value) return;
    const ok = await copyText(dom.apiKeyValue.value);
    if (ok) {
      showToast("Platform key copied");
    } else {
      showToast("Copy failed, please copy manually", "error");
    }
  });
  if (dom.inputApiKeyModel && dom.inputApiKeyReasoning) {
    const syncReasoningSelect = () => {
      const enabled = Boolean((dom.inputApiKeyModel.value || "").trim());
      dom.inputApiKeyReasoning.disabled = !enabled;
      if (!enabled) {
        dom.inputApiKeyReasoning.value = "";
      }
    };
    dom.inputApiKeyModel.addEventListener("change", syncReasoningSelect);
    syncReasoningSelect();
  }
  if (dom.inputApiKeyProtocol) {
    const syncApiKeyProtocolFields = () => {
      const protocolType = dom.inputApiKeyProtocol.value || "openai_compat";
      const isAzureProtocol = protocolType === "azure_openai";
      if (dom.apiKeyAzureFields) {
        dom.apiKeyAzureFields.hidden = !isAzureProtocol;
      }
      if (!isAzureProtocol) {
        if (dom.inputApiKeyEndpoint) {
          dom.inputApiKeyEndpoint.value = "";
        }
        if (dom.inputApiKeyAzureApiKey) {
          dom.inputApiKeyAzureApiKey.value = "";
        }
      }
    };
    dom.inputApiKeyProtocol.addEventListener("change", syncApiKeyProtocolFields);
    syncApiKeyProtocolFields();
  }
}
