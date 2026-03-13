import { state } from "../state";
import { dom } from "../ui/dom";
import {
  calcAvailability,
  formatLimitLabel,
  computeAggregateRemainingStats,
  computeUsageStats,
  formatCompactNumber,
  formatTs,
} from "../utils/format";
import { buildProgressLine } from "./dashboard-progress";
import { renderRecommendations } from "./dashboard-recommendations";

const dashboardDerivedCache = {
  usageListRef: null,
  usageMap: new Map(),
  statsAccountListRef: null,
  statsUsageMapRef: null,
  usageStats: null,
};

function toSafeNumber(value, fallback = 0) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function formatTokenCount(value) {
  const num = Math.max(0, Math.round(toSafeNumber(value, 0)));
  return formatCompactNumber(num, { fallback: "0", maxFractionDigits: 1 });
}

function formatEstimatedCost(value) {
  const num = Math.max(0, toSafeNumber(value, 0));
  return `$${num.toFixed(2)}`;
}

function formatPercentMetric(value) {
  return value == null ? "--" : `${value}%`;
}

function getUsageMapFromState() {
  const list = Array.isArray(state.usageList) ? state.usageList : [];
  if (dashboardDerivedCache.usageListRef === list) {
    return dashboardDerivedCache.usageMap;
  }
  const map = new Map();
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    const accountId = item?.accountId;
    if (accountId) {
      map.set(accountId, item);
    }
  }
  dashboardDerivedCache.usageListRef = list;
  dashboardDerivedCache.usageMap = map;
  return map;
}

function getUsageStats(accounts, usageMap) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (
    dashboardDerivedCache.statsAccountListRef === list
    && dashboardDerivedCache.statsUsageMapRef === usageMap
    && dashboardDerivedCache.usageStats
  ) {
    return dashboardDerivedCache.usageStats;
  }
  const stats = computeUsageStats(list, usageMap);
  dashboardDerivedCache.statsAccountListRef = list;
  dashboardDerivedCache.statsUsageMapRef = usageMap;
  dashboardDerivedCache.usageStats = stats;
  return stats;
}

// Render a dashboard view
export function renderDashboard() {
  const usageMap = getUsageMapFromState();

  const stats = getUsageStats(state.accountList, usageMap);
  if (dom.metricTotal) dom.metricTotal.textContent = stats.total;
  if (dom.metricAvailable) dom.metricAvailable.textContent = stats.okCount;
  if (dom.metricUnavailable) dom.metricUnavailable.textContent = stats.unavailableCount;
  if (dom.metricLowQuota) dom.metricLowQuota.textContent = stats.lowCount;
  if (dom.metricTodayTokens) {
    dom.metricTodayTokens.textContent = formatTokenCount(state.requestLogTodaySummary?.todayTokens);
  }
  if (dom.metricCachedInputTokens) {
    dom.metricCachedInputTokens.textContent = formatTokenCount(
      state.requestLogTodaySummary?.cachedInputTokens,
    );
  }
  if (dom.metricReasoningOutputTokens) {
    dom.metricReasoningOutputTokens.textContent = formatTokenCount(
      state.requestLogTodaySummary?.reasoningOutputTokens,
    );
  }
  if (dom.metricTodayCost) {
    dom.metricTodayCost.textContent = formatEstimatedCost(state.requestLogTodaySummary?.estimatedCost);
  }
  const aggregateStats = normalizeAggregateStats(
    state.usageAggregateSummary,
    state.accountList,
    usageMap,
  );
  if (dom.metricPoolPrimaryRemain) {
    dom.metricPoolPrimaryRemain.textContent = formatPercentMetric(
      aggregateStats.primaryRemainPercent,
    );
  }
  if (dom.metricPoolSecondaryRemain) {
    dom.metricPoolSecondaryRemain.textContent = formatPercentMetric(
      aggregateStats.secondaryRemainPercent,
    );
  }
  if (dom.metricPoolRemainMeta) {
    dom.metricPoolRemainMeta.replaceChildren();
    const primaryMeta = document.createElement("span");
    primaryMeta.className = "aggregate-meta-line";
    primaryMeta.textContent =
      `Already counted 5 hours ${aggregateStats.primaryKnownCount}/${aggregateStats.primaryBucketCount}`;
    const secondaryMeta = document.createElement("span");
    secondaryMeta.className = "aggregate-meta-line";
    secondaryMeta.textContent =
      `Already counted 7 days ${aggregateStats.secondaryKnownCount}/${aggregateStats.secondaryBucketCount}`;
    dom.metricPoolRemainMeta.append(primaryMeta, secondaryMeta);
  }

  renderCurrentAccount(
    state.accountList,
    usageMap,
    state.requestLogList,
    state.manualPreferredAccountId,
  );
  renderRecommendations(state.accountList, usageMap);
}

function normalizeAggregateStats(summary, accounts, usageMap) {
  if (summary && typeof summary === "object") {
    const hasPrimary =
      summary.primaryBucketCount != null || summary.primaryRemainPercent != null;
    const hasSecondary =
      summary.secondaryBucketCount != null || summary.secondaryRemainPercent != null;
    if (hasPrimary || hasSecondary) {
      return summary;
    }
  }
  return computeAggregateRemainingStats(accounts, usageMap);
}

function canParticipateInRouting(level) {
  // Chinese note:warn/bad All belong to“Currently unavailable”, should not participate in gateway routing (order priority/balanced polling).
  return level !== "warn" && level !== "bad";
}

function pickCurrentAccount(accounts, usageMap, requestLogs, manualPreferredAccountId) {
  const accountList = Array.isArray(accounts) ? accounts : [];
  if (!accountList.length) return null;

  const preferredId = String(manualPreferredAccountId || "").trim();
  if (preferredId) {
    const preferred = accountList.find((item) => item.id === preferredId);
    if (preferred) {
      const status = calcAvailability(usageMap.get(preferred.id), preferred);
      if (canParticipateInRouting(status.level)) {
        return preferred;
      }
    }
  }

  const logList = Array.isArray(requestLogs) ? requestLogs : [];
  let latestHit = null;
  for (let i = 0; i < logList.length; i += 1) {
    const item = logList[i];
    const accountId = String(item?.accountId || "").trim();
    if (!accountId) continue;
    if (!latestHit || Number(item?.createdAt || 0) > Number(latestHit?.createdAt || 0)) {
      latestHit = item;
    }
  }
  if (latestHit) {
    const found = accountList.find((item) => item.id === latestHit.accountId);
    if (found) {
      const status = calcAvailability(usageMap.get(found.id), found);
      if (canParticipateInRouting(status.level)) {
        return found;
      }
    }
  }

  // Chinese annotation: priority display“Participate in gateway routing”account to avoid misunderstandings caused by unavailable accounts displayed on the dashboard.
  const firstParticipating = accountList.find((item) => {
    const status = calcAvailability(usageMap.get(item.id), item);
    return canParticipateInRouting(status.level);
  });
  if (firstParticipating) {
    return firstParticipating;
  }

  // Chinese note: Fall back to the original logic when everything is unavailable, at least ensuring that the content is displayed.
  if (preferredId) {
    const preferred = accountList.find((item) => item.id === preferredId);
    if (preferred) return preferred;
  }
  if (latestHit) {
    const found = accountList.find((item) => item.id === latestHit.accountId);
    if (found) return found;
  }
  return accountList[0];
}

function renderCurrentAccount(accounts, usageMap, requestLogs, manualPreferredAccountId) {
  if (!dom.currentAccountCard) return;
  dom.currentAccountCard.innerHTML = "";
  if (!accounts.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "No account yet";
    dom.currentAccountCard.appendChild(empty);
    return;
  }
  const account = pickCurrentAccount(accounts, usageMap, requestLogs, manualPreferredAccountId);
  if (!account) return;
  const usage = usageMap.get(account.id);
  const status = calcAvailability(usage, account);

  const header = document.createElement("div");
  header.className = "panel-header";
  const title = document.createElement("h3");
  title.textContent = "Current account";
  header.appendChild(title);
  const statusTag = document.createElement("span");
  statusTag.className = "status-tag";
  statusTag.textContent = status.text;
  if (status.level === "ok") statusTag.classList.add("status-ok");
  if (status.level === "warn") statusTag.classList.add("status-warn");
  if (status.level === "bad") statusTag.classList.add("status-bad");
  if (status.level === "unknown") statusTag.classList.add("status-unknown");
  header.appendChild(statusTag);
  dom.currentAccountCard.appendChild(header);

  const summary = document.createElement("div");
  summary.className = "cell";
  const summaryTitle = document.createElement("strong");
  summaryTitle.textContent = account.label || "-";
  const summaryMeta = document.createElement("small");
  summaryMeta.textContent = `${account.id || "-"}`;
  summary.appendChild(summaryTitle);
  summary.appendChild(summaryMeta);
  dom.currentAccountCard.appendChild(summary);

  const usageWrap = document.createElement("div");
  usageWrap.className = "mini-usage";
  const primaryLabel = formatLimitLabel(usage?.windowMinutes, "5 hours");
  usageWrap.appendChild(
    buildProgressLine(primaryLabel, usage ? usage.usedPercent : null, usage?.resetsAt, false),
  );
  const hasSecondaryWindow = usage
    && (usage.secondaryUsedPercent != null || usage.secondaryWindowMinutes != null);
  if (hasSecondaryWindow) {
    usageWrap.appendChild(
      buildProgressLine(
        "7 days",
        usage ? usage.secondaryUsedPercent : null,
        usage?.secondaryResetsAt,
        true,
      ),
    );
  }
  dom.currentAccountCard.appendChild(usageWrap);

  const updated = document.createElement("div");
  updated.className = "hint";
  updated.textContent = usage?.capturedAt
    ? `Recently refreshed ${formatTs(usage.capturedAt)}`
    : "No refresh record yet";
  dom.currentAccountCard.appendChild(updated);
}

