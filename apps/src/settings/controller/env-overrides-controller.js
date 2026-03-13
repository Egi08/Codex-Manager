export function createEnvOverridesController(deps = {}) {
  const {
    dom = {},
    getDocumentRef = () => null,
    patchAppSettingsSnapshot,
    getAppSettingsSnapshot,
    buildEnvOverrideDescription,
    buildEnvOverrideOptionLabel,
    filterEnvOverrideCatalog,
    formatEnvOverrideDisplayValue,
    normalizeEnvOverrideCatalog,
    normalizeEnvOverrides,
  } = deps;

  let envOverrideSelectedKey = "";

  function readEnvOverridesSetting() {
    return normalizeEnvOverrides(getAppSettingsSnapshot().envOverrides);
  }

  function saveEnvOverridesSetting(value) {
    patchAppSettingsSnapshot({
      envOverrides: normalizeEnvOverrides(value),
    });
  }

  function setEnvOverridesHint(message) {
    if (!dom.envOverridesHint) {
      return;
    }
    dom.envOverridesHint.textContent = String(message || "").trim()
      || "After selecting a variable, you can directly modify the value; restoring to default will fall back to the startup environment value or built-in default value.";
  }

  function setEnvOverrideDescription(message) {
    if (!dom.envOverrideDescription) {
      return;
    }
    dom.envOverrideDescription.textContent = String(message || "").trim()
      || "The description of the current variable will be displayed here.";
  }

  function readEnvOverrideCatalog() {
    const reservedKeys = new Set(
      (Array.isArray(getAppSettingsSnapshot().envOverrideReservedKeys)
        ? getAppSettingsSnapshot().envOverrideReservedKeys
        : [])
        .map((item) => String(item || "").trim().toUpperCase())
        .filter(Boolean),
    );
    return normalizeEnvOverrideCatalog(getAppSettingsSnapshot().envOverrideCatalog)
      .filter((item) => !reservedKeys.has(item.key));
  }

  function findEnvOverrideCatalogItem(key, catalog = readEnvOverrideCatalog()) {
    const normalizedKey = String(key || "").trim().toUpperCase();
    return catalog.find((item) => item.key === normalizedKey) || null;
  }

  function resolveEnvOverrideSelection(preferredKey) {
    const catalog = filterEnvOverrideCatalog(
      readEnvOverrideCatalog(),
      dom.envOverrideSearchInput ? dom.envOverrideSearchInput.value : "",
    );
    const nextKey = [preferredKey, envOverrideSelectedKey]
      .map((item) => String(item || "").trim().toUpperCase())
      .find((key) => key && catalog.some((item) => item.key === key))
      || (catalog[0] ? catalog[0].key : "");

    envOverrideSelectedKey = nextKey;
    return {
      catalog,
      selectedItem: catalog.find((item) => item.key === nextKey) || null,
    };
  }

  function buildEnvOverrideHint(item, currentValue, prefix = "") {
    if (!item) {
      return prefix || "Please enter a search term and select a variable from the drop-down.";
    }
    const scopeLabel = item.scope === "web"
      ? "Web"
      : item.scope === "desktop"
        ? "Desktop"
        : "Server";
    const parts = [];
    if (prefix) {
      parts.push(prefix);
    }
    parts.push(`default value:${formatEnvOverrideDisplayValue(item.defaultValue)}`);
    parts.push(`Current value:${formatEnvOverrideDisplayValue(currentValue)}`);
    parts.push(`Scope:${scopeLabel}`);
    parts.push(item.applyMode === "restart" ? "After saving, the relevant processes need to be restarted." : "The heat takes effect after saving");
    return parts.join("；");
  }

  function renderEnvOverrideSelector(preferredKey = envOverrideSelectedKey) {
    const { catalog, selectedItem } = resolveEnvOverrideSelection(preferredKey);
    if (!dom.envOverrideSelect) {
      return selectedItem;
    }

    const doc = getDocumentRef();
    if (!doc) {
      return selectedItem;
    }

    dom.envOverrideSelect.replaceChildren();
    if (catalog.length === 0) {
      const option = doc.createElement("option");
      option.value = "";
      option.textContent = "No variable found";
      dom.envOverrideSelect.appendChild(option);
      dom.envOverrideSelect.disabled = true;
      dom.envOverrideSelect.value = "";
      return null;
    }

    for (const item of catalog) {
      const option = doc.createElement("option");
      option.value = item.key;
      option.textContent = buildEnvOverrideOptionLabel(item);
      dom.envOverrideSelect.appendChild(option);
    }
    dom.envOverrideSelect.disabled = false;
    dom.envOverrideSelect.value = selectedItem ? selectedItem.key : catalog[0].key;
    return selectedItem;
  }

  function renderEnvOverrideEditor(preferredKey = envOverrideSelectedKey, hint = "") {
    const item = renderEnvOverrideSelector(preferredKey);
    const overrides = readEnvOverridesSetting();
    const currentValue = item ? (overrides[item.key] ?? item.defaultValue ?? "") : "";

    if (dom.envOverrideNameValue) {
      dom.envOverrideNameValue.textContent = item ? item.label : "Not selected";
    }
    if (dom.envOverrideKeyValue) {
      dom.envOverrideKeyValue.textContent = item ? item.key : "-";
    }
    if (dom.envOverrideMeta) {
      const scopeLabel = item?.scope === "web"
        ? "Web"
        : item?.scope === "desktop"
          ? "Desktop"
          : "Server";
      dom.envOverrideMeta.textContent = item
        ? `${scopeLabel} · ${item.applyMode === "restart" ? "Restart takes effect" : "Thermal effect"}`
        : "Please select a variable first";
    }
    if (dom.envOverrideValueInput) {
      dom.envOverrideValueInput.disabled = !item;
      dom.envOverrideValueInput.value = item ? currentValue : "";
      dom.envOverrideValueInput.placeholder = item
        ? "Leave blank and save to restore default values"
        : "Please select a variable first";
    }
    if (dom.envOverridesSave) {
      dom.envOverridesSave.disabled = !item;
    }
    if (dom.envOverrideReset) {
      dom.envOverrideReset.disabled = !item;
    }

    setEnvOverridesHint(hint || buildEnvOverrideHint(item, currentValue));
    setEnvOverrideDescription(buildEnvOverrideDescription(item));
    return item;
  }

  function initEnvOverridesSetting() {
    envOverrideSelectedKey = "";
    renderEnvOverrideEditor("", "After selecting a variable, you can directly modify the value; restoring to default will fall back to the startup environment value or built-in default value.");
  }

  return {
    getEnvOverrideSelectedKey: () => envOverrideSelectedKey,
    findEnvOverrideCatalogItem,
    setEnvOverridesHint,
    readEnvOverridesSetting,
    buildEnvOverrideHint,
    saveEnvOverridesSetting,
    renderEnvOverrideEditor,
    initEnvOverridesSetting,
  };
}
