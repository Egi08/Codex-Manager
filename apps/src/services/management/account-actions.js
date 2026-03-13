import * as api from "../../api.js";
import { calcAvailability } from "../../utils/format.js";

const EMPTY_REFRESH_PROGRESS = Object.freeze({
  active: false,
  manual: false,
  completed: 0,
  total: 0,
  remaining: 0,
  lastTaskLabel: "",
});

let refreshAllProgress = { ...EMPTY_REFRESH_PROGRESS };
const ACCOUNT_IMPORT_BATCH_SIZE = 50;
const ACCOUNT_IMPORT_MAX_CONCURRENCY = 4;

function isMissingCommandError(err) {
  const message = String(err && err.message ? err.message : err).toLowerCase();
  if (
    message.includes("not found")
    || message.includes("unknown command")
    || message.includes("no such command")
    || message.includes("not managed")
    || message.includes("does not exist")
    || message.includes("unknown_method")
  ) {
    return true;
  }
  return message.includes("invalid args") && message.includes("for command");
}

function ensureSelectedAccountIdSet(sourceState) {
  if (sourceState?.selectedAccountIds instanceof Set) {
    return sourceState.selectedAccountIds;
  }
  const next = new Set(Array.isArray(sourceState?.selectedAccountIds) ? sourceState.selectedAccountIds : []);
  if (sourceState && typeof sourceState === "object") {
    sourceState.selectedAccountIds = next;
  }
  return next;
}

function pickImportTokenField(record, keys) {
  const source = record && typeof record === "object" ? record : null;
  if (!source) return "";
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

function normalizeSingleImportRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return record;
  }
  const tokens = record.tokens;
  if (tokens && typeof tokens === "object" && !Array.isArray(tokens)) {
    return record;
  }

  const accessToken = pickImportTokenField(record, ["access_token", "accessToken"]);
  const idToken = pickImportTokenField(record, ["id_token", "idToken"]);
  const refreshToken = pickImportTokenField(record, ["refresh_token", "refreshToken"]);
  if (!accessToken || !idToken || !refreshToken) {
    return record;
  }

  const accountIdHint = pickImportTokenField(record, [
    "account_id",
    "accountId",
    "chatgpt_account_id",
    "chatgptAccountId",
  ]);
  const normalizedTokens = {
    access_token: accessToken,
    id_token: idToken,
    refresh_token: refreshToken,
  };
  if (accountIdHint) {
    normalizedTokens.account_id = accountIdHint;
  }

  return {
    ...record,
    tokens: normalizedTokens,
  };
}

function normalizeImportContentForCompatibility(rawContent) {
  const text = String(rawContent || "").trim();
  if (!text) return text;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return JSON.stringify(parsed.map(normalizeSingleImportRecord));
    }
    if (parsed && typeof parsed === "object") {
      return JSON.stringify(normalizeSingleImportRecord(parsed));
    }
    return text;
  } catch {
    return text;
  }
}

function chunkItems(items, chunkSize) {
  const normalizedChunkSize = Math.max(1, Number(chunkSize || 0));
  const out = [];
  for (let index = 0; index < items.length; index += normalizedChunkSize) {
    out.push(items.slice(index, index + normalizedChunkSize));
  }
  return out;
}

function createEmptyImportSummary(total) {
  return {
    total,
    created: 0,
    updated: 0,
    failed: 0,
    errors: [],
  };
}

function mergeImportBatchResult(summary, batchResult, batchOffset) {
  const result = batchResult && typeof batchResult === "object" ? batchResult : {};
  summary.total += Number(result.total || 0);
  summary.created += Number(result.created || 0);
  summary.updated += Number(result.updated || 0);
  summary.failed += Number(result.failed || 0);

  const errors = Array.isArray(result.errors) ? result.errors : [];
  for (const item of errors) {
    summary.errors.push({
      index: batchOffset + Math.max(1, Number(item?.index || 1)),
      message: String(item?.message || "unknown error"),
    });
  }
}

async function importContentsInParallel(contents, importBatch) {
  const batches = chunkItems(contents, ACCOUNT_IMPORT_BATCH_SIZE);
  const summary = createEmptyImportSummary(0);
  if (!batches.length) {
    return summary;
  }

  const workerCount = Math.max(1, Math.min(ACCOUNT_IMPORT_MAX_CONCURRENCY, batches.length));
  let cursor = 0;

  async function worker() {
    while (cursor < batches.length) {
      const batchIndex = cursor;
      cursor += 1;

      const batch = batches[batchIndex];
      const batchOffset = batchIndex * ACCOUNT_IMPORT_BATCH_SIZE;
      try {
        const result = await importBatch(batch);
        mergeImportBatchResult(summary, result, batchOffset);
      } catch (err) {
        summary.total += batch.length;
        summary.failed += batch.length;
        summary.errors.push({
          index: batchOffset + 1,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      await nextPaintTick();
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return summary;
}

export const __accountImportTestHooks = {
  chunkItems,
  importContentsInParallel,
  ensureSelectedAccountIdSet,
};

function nextPaintTick() {
  return new Promise((resolve) => {
    const raf = typeof globalThis !== "undefined" ? globalThis.requestAnimationFrame : null;
    if (typeof raf === "function") {
      raf(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });
}

function normalizeProgress(next) {
  const total = Math.max(0, Number(next?.total || 0));
  const completed = Math.min(total, Math.max(0, Number(next?.completed || 0)));
  return {
    active: Boolean(next?.active) && total > 0,
    manual: Boolean(next?.manual),
    total,
    completed,
    remaining: Math.max(0, total - completed),
    lastTaskLabel: String(next?.lastTaskLabel || "").trim(),
  };
}

export function setRefreshAllProgress(progress) {
  refreshAllProgress = normalizeProgress(progress);
  return { ...refreshAllProgress };
}

export function clearRefreshAllProgress() {
  refreshAllProgress = { ...EMPTY_REFRESH_PROGRESS };
  return { ...refreshAllProgress };
}

export function getRefreshAllProgress() {
  return { ...refreshAllProgress };
}

export function createAccountActions({
  state,
  ensureConnected,
  refreshAccountsAndUsage,
  renderAccountsView,
  renderCurrentPageView,
  showToast,
  showConfirmDialog,
}) {
  let accountOpsQueue = Promise.resolve();
  let refreshSectionInFlight = null;

  function enqueueAccountOp(task) {
    const run = accountOpsQueue.then(task, task);
    accountOpsQueue = run.catch(() => {});
    return run;
  }

  const refreshAccountsSection = async () => {
    if (refreshSectionInFlight) {
      return refreshSectionInFlight;
    }
    refreshSectionInFlight = (async () => {
      const ok = await refreshAccountsAndUsage();
      if (!ok) {
        showToast("Account data refresh failed, please try again later.", "error");
        return false;
      }
      renderAccountsView();
      return true;
    })();
    try {
      return await refreshSectionInFlight;
    } finally {
      refreshSectionInFlight = null;
    }
  };

  function removeSelectedAccountIds(accountIds) {
    const selected = ensureSelectedAccountIdSet(state);
    for (const accountId of accountIds || []) {
      selected.delete(String(accountId || "").trim());
    }
  }

  async function deleteAccountsSequentially(accountIds) {
    const normalizedIds = Array.from(accountIds || [])
      .map((item) => String(item || "").trim())
      .filter(Boolean);
    const result = {
      requested: normalizedIds.length,
      deleted: 0,
      failed: 0,
      deletedAccountIds: [],
      errors: [],
    };

    for (const accountId of normalizedIds) {
      try {
        let response = await api.serviceAccountDelete(accountId);
        if (response && response.error === "unknown_method") {
          response = await api.localAccountDelete(accountId);
        }
        if (response && response.ok) {
          result.deleted += 1;
          result.deletedAccountIds.push(accountId);
          continue;
        }
        result.failed += 1;
        result.errors.push({
          accountId,
          message: String(response?.error || "Delete failed"),
        });
      } catch (err) {
        result.failed += 1;
        result.errors.push({
          accountId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return result;
  }

  async function updateAccountSort(accountId, sort, previousSort) {
    if (Number.isFinite(previousSort) && previousSort === sort) {
      return;
    }
    const ok = await ensureConnected();
    if (!ok) return;
    const res = await api.serviceAccountUpdate(accountId, sort);
    if (res && res.ok === false) {
      showToast(res.error || "Sort update failed", "error");
      return;
    }
    const refreshed = await refreshAccountsAndUsage({ includeUsage: false });
    if (!refreshed) {
      showToast("The account sorting has been updated, but the list refresh failed, please try again later.", "error");
      return;
    }
    renderAccountsView();
  }

  async function deleteAccount(account) {
    if (!account || !account.id) return;
    const confirmed = await showConfirmDialog({
      title: "Delete account",
      message: `Confirm to delete account ${account.label} ? It cannot be recovered after deletion.`,
      confirmText: "delete",
      cancelText: "Cancel",
    });
    if (!confirmed) return;
    await enqueueAccountOp(async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      const res = await api.serviceAccountDelete(account.id);
      if (res && res.error === "unknown_method") {
        const fallback = await api.localAccountDelete(account.id);
        if (fallback && fallback.ok) {
          await refreshAccountsSection();
          return;
        }
        const msg = fallback && fallback.error ? fallback.error : "Delete failed";
        showToast(msg, "error");
        return;
      }
      if (res && res.ok) {
        await refreshAccountsSection();
        showToast("Account has been deleted");
      } else {
        const msg = res && res.error ? res.error : "Delete failed";
        showToast(msg, "error");
      }
    });
  }

  async function setManualPreferredAccount(account) {
    if (!account || !account.id) return;
    const ok = await ensureConnected();
    if (!ok) return;
    await enqueueAccountOp(async () => {
      const usageList = Array.isArray(state?.usageList) ? state.usageList : [];
      const usage = usageList.find((item) => item && item.accountId === account.id) || null;
      const status = calcAvailability(usage, account);
      if (status.level === "warn" || status.level === "bad") {
        showToast(`Account is currently unavailable (${status.text}), unable to lock`, "error");
        return;
      }
      const res = await api.serviceGatewayManualAccountSet(account.id);
      if (res && res.ok === false) {
        showToast(res.error || "Failed to lock current account", "error");
        return;
      }
      if (state && typeof state === "object") {
        state.manualPreferredAccountId = account.id;
      }
      showToast(`locked ${account.label || account.id}, will continue to be used first before exception.`);
      renderAccountsView?.();
      renderCurrentPageView?.();
    });
  }

  async function deleteSelectedAccounts() {
    const selectedIds = Array.from(ensureSelectedAccountIdSet(state)).filter(Boolean);
    if (!selectedIds.length) {
      showToast("Please check the account you want to delete first", "error");
      return;
    }
    const confirmed = await showConfirmDialog({
      title: "Delete accounts in batches",
      message: `Confirm to delete selected ${selectedIds.length} An account? It cannot be recovered after deletion.`,
      confirmText: "delete",
      cancelText: "Cancel",
    });
    if (!confirmed) return;

    await enqueueAccountOp(async () => {
      const ok = await ensureConnected();
      if (!ok) return;

      let result = null;
      try {
        result = await api.serviceAccountDeleteMany(selectedIds);
      } catch (err) {
        if (!isMissingCommandError(err)) {
          showToast(err instanceof Error ? err.message : String(err), "error");
          return;
        }
      }
      if (!result || result.error === "unknown_method") {
        result = await deleteAccountsSequentially(selectedIds);
      }

      const deleted = Number(result?.deleted || 0);
      const failed = Number(result?.failed || 0);
      const deletedAccountIds = Array.isArray(result?.deletedAccountIds)
        ? result.deletedAccountIds
        : [];
      const errors = Array.isArray(result?.errors) ? result.errors : [];

      removeSelectedAccountIds(deletedAccountIds);
      await refreshAccountsSection();

      if (deleted > 0 && failed === 0) {
        showToast(`Deleted ${deleted} accounts`);
        return;
      }
      if (deleted > 0) {
        showToast(`Deleted ${deleted} account, failed ${failed} indivual`);
      } else {
        showToast(`Account not deleted, failed ${failed} indivual`, "error");
      }
      if (errors.length > 0) {
        const first = errors[0];
        showToast(
          `First failed account ${String(first?.accountId || "-")}: ${String(first?.message || "unknown error")}`,
          "error",
        );
      }
    });
  }

  async function deleteUnavailableFreeAccounts() {
    const confirmed = await showConfirmDialog({
      title: "Remove unavailable free accounts with one click",
      message: "Accounts that are currently unavailable and identified as free plans will be deleted and this operation is irreversible. Continue?",
      confirmText: "Remove now",
      cancelText: "Cancel",
    });
    if (!confirmed) return;

    await enqueueAccountOp(async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      const result = await api.serviceAccountDeleteUnavailableFree();
      const scanned = Number(result?.scanned || 0);
      const deleted = Number(result?.deleted || 0);
      const skippedAvailable = Number(result?.skippedAvailable || 0);
      const skippedNonFree = Number(result?.skippedNonFree || 0);
      const skippedMissingUsage = Number(result?.skippedMissingUsage || 0);
      const skippedMissingToken = Number(result?.skippedMissingToken || 0);

      await refreshAccountsSection();

      if (deleted > 0) {
        showToast(
          `Removed ${deleted} unavailable free accounts (scan${scanned}, can be skipped${skippedAvailable}, non-free skip${skippedNonFree})`,
        );
        return;
      }
      showToast(
        `Account not removed (scan${scanned}, available${skippedAvailable}, not free${skippedNonFree}, lack of dosage${skippedMissingUsage}, missing token${skippedMissingToken})`,
      );
    });
  }

  async function exportAccountsByFile() {
    await enqueueAccountOp(async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      const result = await api.serviceAccountExportByAccountFiles();
      if (result?.canceled) {
        showToast("Export canceled");
        return;
      }
      const exported = Number(result?.exported || 0);
      const skippedMissingToken = Number(result?.skippedMissingToken || 0);
      const outputDir = String(result?.outputDir || "").trim();
      const outputHint = outputDir ? `,Table of contents:${outputDir}` : "";
      showToast(`Export completed:${exported} accounts${skippedMissingToken > 0 ? `,jump over${skippedMissingToken}indivual` : ""}${outputHint}`);
    });
  }

  async function submitImportedContents(contents, sourceLabel = "") {
    const normalizedContents = Array.from(contents || [])
      .map((item) => String(item || "").trim())
      .filter(Boolean)
      .map((item) => normalizeImportContentForCompatibility(item));
    if (!normalizedContents.length) {
      showToast("No importable content found", "error");
      return;
    }

    await enqueueAccountOp(async () => {
      await nextPaintTick();
      let res = null;
      try {
        res = await importContentsInParallel(
          normalizedContents,
          async (batchContents) => {
            const batchResult = await api.serviceAccountImport(batchContents);
            if (batchResult && batchResult.error) {
              throw new Error(batchResult.error || "Import failed");
            }
            return batchResult;
          },
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), "error");
        return;
      }
      const total = Number(res?.total || 0);
      const created = Number(res?.created || 0);
      const updated = Number(res?.updated || 0);
      const failed = Number(res?.failed || 0);

      await refreshAccountsSection();
      const sourceSuffix = sourceLabel ? `（${sourceLabel}）` : "";
      showToast(`Import completed${sourceSuffix}:common${total}, add${created},renew${updated},fail${failed}`);
      await nextPaintTick();
      if (failed > 0 && Array.isArray(res?.errors) && res.errors.length > 0) {
        const first = res.errors[0];
        const index = Number(first?.index || 0);
        const message = String(first?.message || "unknown error");
        showToast(`first failed item #${index}: ${message}`, "error");
      }
    });
  }

  async function importAccountsFromFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const ok = await ensureConnected();
    if (!ok) return;

    // Chinese annotation: multiple files/When reading large files, avoid Promise.all Trigger all at the same time file.text() lead to UI Jitter or stuttering.
    // Here it is changed to sequential reading and a drawing opportunity is given at the critical stage.
    const totalBytes = files.reduce((sum, file) => sum + Math.max(0, Number(file?.size || 0)), 0);
    const shouldShowProgressToast = files.length > 1 || totalBytes >= 2 * 1024 * 1024;
    if (shouldShowProgressToast) {
      showToast(`Reading and importing accounts (${files.length} files)...`);
    }
    await nextPaintTick();

    const contents = [];
    const yieldEvery = files.length > 6 || totalBytes >= 8 * 1024 * 1024 ? 1 : 2;
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      let text = "";
      try {
        if (file && typeof file.text === "function") {
          text = await file.text();
        }
      } catch {
        text = "";
      }
      const trimmed = String(text || "").trim();
      if (trimmed) {
        contents.push(trimmed);
      }
      if ((index + 1) % yieldEvery === 0) {
        await nextPaintTick();
      }
    }

    await nextPaintTick();
    await submitImportedContents(contents, `${files.length} files`);
  }

  async function importAccountsFromDirectory() {
    const ok = await ensureConnected();
    if (!ok) return;

    let result = null;
    try {
      result = await api.serviceAccountImportByDirectory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "error");
      return;
    }
    if (result?.canceled) {
      showToast("Import canceled");
      return;
    }
    const contents = Array.isArray(result?.contents) ? result.contents : [];
    const fileCount = Number(result?.fileCount || contents.length || 0);
    const directoryPath = String(result?.directoryPath || "").trim();
    if (!contents.length) {
      const pathHint = directoryPath ? `：${directoryPath}` : "";
      showToast(`No importable files were found in the selected folder. JSON document${pathHint}`, "error");
      return;
    }

    showToast(`正在导入文件夹（${fileCount} indivual JSON document)...`);
    await nextPaintTick();
    await submitImportedContents(contents, `${fileCount} indivual JSON document`);
  }

  return {
    updateAccountSort,
    deleteAccount,
    deleteSelectedAccounts,
    importAccountsFromFiles,
    importAccountsFromDirectory,
    setManualPreferredAccount,
    deleteUnavailableFreeAccounts,
    exportAccountsByFile,
  };
}

