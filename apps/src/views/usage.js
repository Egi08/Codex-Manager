import { dom } from "../ui/dom.js";
import { state } from "../state.js";
import {
  formatLimitLabel,
  formatResetLabel,
  remainingPercent,
  parseCredits,
} from "../utils/format.js";

// Find the usage snapshot of a specified account
export function findUsage(accountId) {
  return state.usageList.find((item) => item.accountId === accountId);
}

// Open the usage pop-up window
export function openUsageModal(account) {
  dom.modalUsage.classList.add("active");
  dom.usageTitle.textContent = `Usage query · ${account.label}`;
  dom.usageDetail.textContent = "Refreshing...";
  dom.usageProgress.innerHTML = "";
  state.currentUsageAccount = account;
}

// Close usage pop-up window
export function closeUsageModal() {
  dom.modalUsage.classList.remove("active");
  state.currentUsageAccount = null;
}

// Update usage details display
export function renderUsageSnapshot(snapshot) {
  dom.usageProgress.innerHTML = "";
  if (!snapshot) {
    dom.usageDetail.textContent = "No usage data yet.";
    return;
  }

  const primaryRemain = remainingPercent(snapshot.usedPercent);
  const secondaryRemain = remainingPercent(snapshot.secondaryUsedPercent);
  const primaryLevel =
    primaryRemain != null && primaryRemain <= 5
      ? "danger"
      : primaryRemain != null && primaryRemain <= 15
        ? "warn"
        : "";
  const secondaryLevel =
    secondaryRemain != null && secondaryRemain <= 5
      ? "danger"
      : secondaryRemain != null && secondaryRemain <= 15
        ? "warn"
        : "";

  const primaryLabel = formatLimitLabel(snapshot.windowMinutes, "5hourly dosage");
  const secondaryLabel = formatLimitLabel(
    snapshot.secondaryWindowMinutes,
    "7Daily dosage",
  );

  dom.usageProgress.appendChild(
    renderProgressRow(primaryLabel, primaryRemain, snapshot.resetsAt, primaryLevel),
  );
  const hasSecondaryWindow =
    snapshot.secondaryUsedPercent != null || snapshot.secondaryWindowMinutes != null;
  if (hasSecondaryWindow) {
    dom.usageProgress.appendChild(
      renderProgressRow(
        secondaryLabel,
        secondaryRemain,
        snapshot.secondaryResetsAt,
        secondaryLevel,
      ),
    );
  }

  const credits = parseCredits(snapshot.creditsJson);
  if (credits && credits.balance != null) {
    dom.usageDetail.textContent = `Quota:${credits.balance}(${credits.unlimited ? "Unlimited" : "There are restrictions"})`;
  } else {
    dom.usageDetail.textContent = "Refreshed";
  }
}

function renderProgressRow(label, percent, resetsAt, level) {
  const row = document.createElement("div");
  row.className = "progress-row";
  const rowLabel = document.createElement("div");
  rowLabel.className = "progress-label";
  const left = document.createElement("span");
  left.textContent = label;
  const right = document.createElement("span");
  right.textContent = percent == null ? "--" : `${percent}% Remaining`;
  rowLabel.appendChild(left);
  rowLabel.appendChild(right);
  const track = document.createElement("div");
  track.className = "progress-track";
  const fill = document.createElement("div");
  fill.className = "progress-fill";
  if (level === "warn") fill.classList.add("warn");
  if (level === "danger") fill.classList.add("danger");
  fill.style.width = percent == null ? "0%" : `${percent}%`;
  track.appendChild(fill);
  row.appendChild(rowLabel);
  row.appendChild(track);
  if (resetsAt) {
    const reset = document.createElement("div");
    reset.className = "hint";
    reset.textContent = formatResetLabel(resetsAt);
    row.appendChild(reset);
  }
  return row;
}
