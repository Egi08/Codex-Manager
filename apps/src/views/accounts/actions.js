import { dom } from "../../ui/dom.js";

// Open the account login pop-up window
export function openAccountModal() {
  dom.modalAccount.classList.add("active");
  dom.loginUrl.value = "";
  if (dom.manualCallbackUrl) {
    dom.manualCallbackUrl.value = "";
  }
  dom.loginHint.textContent = "After clicking to log in, the browser will open to complete authorization.";
  dom.inputNote.value = "";
  dom.inputTags.value = "";
  dom.inputGroup.value = "TEAM";
}

// Close the account login pop-up window
export function closeAccountModal() {
  dom.modalAccount.classList.remove("active");
}
