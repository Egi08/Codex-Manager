export function createRequestLogActions({
  dom,
  state,
  ensureConnected,
  withButtonBusy,
  showToast,
  showConfirmDialog,
  clearRequestLogs,
  refreshRequestLogs,
  renderRequestLogs,
}) {
  async function handleClearRequestLogs() {
    const confirmed = await showConfirmDialog({
      title: "Clear request log",
      message: "Are you sure you want to clear the request log? This action cannot be undone.",
      confirmText: "Clear",
      cancelText: "Cancel",
    });
    if (!confirmed) return;
    await withButtonBusy(dom.clearRequestLogs, "Clear the air...", async () => {
      const ok = await ensureConnected();
      if (!ok) return;
      try {
        const res = await clearRequestLogs();
        if (res && res.ok === false) {
          showToast(res.error || "Failed to clear logs", "error");
          return;
        }
        const applied = await refreshRequestLogs(state.requestLogQuery, { latestOnly: true });
        if (applied !== false) {
          renderRequestLogs();
        }
        showToast("The request log has been cleared");
      } catch (err) {
        showToast(`Failed to clear log:${err instanceof Error ? err.message : String(err)}`, "error");
      }
    });
  }

  return { handleClearRequestLogs };
}
