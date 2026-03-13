import test from "node:test";
import assert from "node:assert/strict";

import {
  buildEnvOverrideDescription,
  buildEnvOverrideOptionLabel,
  filterEnvOverrideCatalog,
  formatEnvOverrideDisplayValue,
  normalizeEnvOverrideCatalog,
  normalizeEnvOverrides,
  normalizeStringList,
} from "../env-overrides.js";

test("normalize helpers keep deterministic env maps and arrays", () => {
  assert.deepEqual(normalizeStringList([" b ", "a", "", "a"]), ["a", "b"]);
  assert.deepEqual(
    normalizeEnvOverrides({
      foo: "bar",
      CODEXMANAGER_UPSTREAM_BASE_URL: " https://chatgpt.com ",
      CODEXMANAGER_UPSTREAM_COOKIE: "",
    }),
    {
      CODEXMANAGER_UPSTREAM_BASE_URL: "https://chatgpt.com",
      CODEXMANAGER_UPSTREAM_COOKIE: "",
    },
  );
});

test("normalizeEnvOverrideCatalog keeps label and defaultValue", () => {
  assert.deepEqual(
    normalizeEnvOverrideCatalog([
      {
        key: "CODEXMANAGER_UPSTREAM_TOTAL_TIMEOUT_MS",
        label: "Total upstream timeout",
        scope: "service",
        applyMode: "runtime",
        defaultValue: 120000,
      },
      {
        key: "codexmanager_web_root",
        scope: "web",
        applyMode: "restart",
        defaultValue: "",
      },
    ]),
    [
      {
        key: "CODEXMANAGER_UPSTREAM_TOTAL_TIMEOUT_MS",
        label: "Total upstream timeout",
        scope: "service",
        applyMode: "runtime",
        defaultValue: "120000",
      },
      {
        key: "CODEXMANAGER_WEB_ROOT",
        label: "CODEXMANAGER_WEB_ROOT",
        scope: "web",
        applyMode: "restart",
        defaultValue: "",
      },
    ],
  );
});

test("filterEnvOverrideCatalog supports label and key search", () => {
  const catalog = normalizeEnvOverrideCatalog([
    {
      key: "CODEXMANAGER_UPSTREAM_TOTAL_TIMEOUT_MS",
      label: "Total upstream timeout",
      scope: "service",
      applyMode: "runtime",
      defaultValue: "120000",
    },
    {
      key: "CODEXMANAGER_PROMPT_CACHE_TTL_SECS",
      label: "Prompt cache TTL",
      scope: "service",
      applyMode: "runtime",
      defaultValue: "3600",
    },
  ]);

  assert.deepEqual(
    filterEnvOverrideCatalog(catalog, "cache").map((item) => item.key),
    ["CODEXMANAGER_PROMPT_CACHE_TTL_SECS"],
  );
  assert.deepEqual(
    filterEnvOverrideCatalog(catalog, "timeout").map((item) => item.key),
    ["CODEXMANAGER_UPSTREAM_TOTAL_TIMEOUT_MS"],
  );
});

test("display helpers format empty values predictably", () => {
  const item = {
    key: "CODEXMANAGER_UPSTREAM_TOTAL_TIMEOUT_MS",
    label: "Total upstream timeout",
  };
  assert.equal(buildEnvOverrideOptionLabel(item), "Total upstream timeout");
  assert.match(buildEnvOverrideDescription(item), /maximum time|timeout/i);
  assert.match(
    buildEnvOverrideDescription({
      key: "CODEXMANAGER_PROMPT_CACHE_CAPACITY",
      label: "Prompt cache capacity",
    }),
    /capacity/i,
  );
  assert.equal(formatEnvOverrideDisplayValue(""), "null");
  assert.equal(formatEnvOverrideDisplayValue("  600 "), "600");
});
