import { dom } from "./dom.js";
import { state } from "../state.js";

// Set top status prompt
export function setStatus(message, ok) {
  if (!dom.statusEl) return;
  if (message) {
    dom.statusEl.textContent = message;
    return;
  }
  if (ok) {
    dom.statusEl.textContent = "Connected";
  } else if (state.serviceAddr) {
    dom.statusEl.textContent = "Disconnected";
  } else {
    dom.statusEl.textContent = "Not started";
  }
}

// Set service prompt information
export function setServiceHint(text, isError = false) {
  if (!dom.serviceHint) return;
  dom.serviceHint.textContent = text || "";
  dom.serviceHint.classList.toggle("error", Boolean(isError));
}
