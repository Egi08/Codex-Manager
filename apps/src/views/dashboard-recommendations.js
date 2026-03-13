import { dom } from "../ui/dom.js";
import { calcAvailability, remainingPercent } from "../utils/format.js";

export function renderRecommendations(accounts, usageMap) {
  if (!dom.recommendations) return;
  dom.recommendations.innerHTML = "";
  const header = document.createElement("div");
  header.className = "panel-header";
  const title = document.createElement("h3");
  title.textContent = "Best account recommendation";
  const hint = document.createElement("span");
  hint.className = "hint";
  hint.textContent = "According to remaining balance";
  header.appendChild(title);
  header.appendChild(hint);
  dom.recommendations.appendChild(header);

  if (!accounts.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "There is currently no recommended account";
    dom.recommendations.appendChild(empty);
    return;
  }

  const list = document.createElement("div");
  list.className = "mini-usage";

  const { primaryPick, secondaryPick } = pickBestRecommendations(accounts, usageMap);
  list.appendChild(
    renderRecommendationItem("used for 5 hours", primaryPick?.account, primaryPick?.remain),
  );
  list.appendChild(
    renderRecommendationItem("used for 7 days", secondaryPick?.account, secondaryPick?.remain),
  );

  dom.recommendations.appendChild(list);
}

export function pickBestRecommendations(accounts, usageMap) {
  let primaryPick = null;
  let secondaryPick = null;

  (accounts || []).forEach((account) => {
    const usage = usageMap.get(account.id);
    const status = calcAvailability(usage, account);
    // Chinese note: Unavailable accounts will not participate in recommendations (consistent with the gateway candidate pool).
    if (status.level === "warn" || status.level === "bad") {
      return;
    }
    const primaryRemain = remainingPercent(usage ? usage.usedPercent : null);
    const secondaryRemain = remainingPercent(
      usage ? usage.secondaryUsedPercent : null,
    );

    if (primaryRemain != null && (!primaryPick || primaryRemain > primaryPick.remain)) {
      primaryPick = { account, remain: primaryRemain };
    }
    if (secondaryRemain != null && (!secondaryPick || secondaryRemain > secondaryPick.remain)) {
      secondaryPick = { account, remain: secondaryRemain };
    }
  });

  return { primaryPick, secondaryPick };
}

function renderRecommendationItem(label, account, remain) {
  const item = document.createElement("div");
  item.className = "cell";
  const itemLabel = document.createElement("small");
  itemLabel.textContent = label;
  item.appendChild(itemLabel);
  if (!account) {
    const empty = document.createElement("strong");
    empty.textContent = "No account yet";
    item.appendChild(empty);
    return item;
  }
  const accountLabel = document.createElement("strong");
  accountLabel.textContent = account.label || "-";
  const accountId = document.createElement("small");
  accountId.textContent = account.id || "-";
  item.appendChild(accountLabel);
  item.appendChild(accountId);
  const badge = document.createElement("span");
  badge.className = "status-tag status-ok";
  badge.textContent = remain == null ? "--" : `${remain}%`;
  item.appendChild(badge);
  return item;
}
