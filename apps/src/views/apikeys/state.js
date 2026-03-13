export const REASONING_OPTIONS = [
  { value: "", label: "follow request level" },
  { value: "low", label: "Low" },
  { value: "medium", label: "middle" },
  { value: "high", label: "high" },
  { value: "xhigh", label: "extremely high" },
];

export function mapReasoningEffortToSelectValue(reasoningEffort) {
  return reasoningEffort === "extra_high"
    ? "xhigh"
    : (reasoningEffort || "");
}

export function getProtocolProfileLabel(protocolType) {
  if (protocolType === "azure_openai") {
    return "Azure OpenAI compatible";
  }
  return protocolType === "anthropic_native"
    ? "Claude Code compatible"
    : "OpenAI compatible";
}

export function getStatusViewModel(status) {
  const normalizedStatus = String(status || "").toLowerCase();
  if (normalizedStatus === "active") {
    return {
      className: "status-ok",
      label: "enable",
      isDisabled: false,
    };
  }
  if (normalizedStatus === "disabled") {
    return {
      className: "status-bad",
      label: "Disable",
      isDisabled: true,
    };
  }
  return {
    className: "status-unknown",
    label: status || "unknown",
    isDisabled: false,
  };
}
