const THEME_OPTIONS = [
  { id: "tech", label: "Technology blue" },
  { id: "dark", label: "dark night black" },
  { id: "business", label: "Business gold" },
  { id: "mint", label: "mint green" },
  { id: "sunset", label: "sunset orange" },
  { id: "grape", label: "Grape purple" },
  { id: "ocean", label: "Bay green" },
  { id: "forest", label: "pine forest green" },
  { id: "rose", label: "rose pink" },
  { id: "slate", label: "slate gray" },
  { id: "aurora", label: "Aurora Blue" },
];

export function createThemeController({ dom, onThemeChange = null }) {
  const validThemes = new Set(THEME_OPTIONS.map((item) => item.id));

  function renderThemeButtons() {
    if (!dom.themePanel) return;
    dom.themePanel.innerHTML = "";
    THEME_OPTIONS.forEach((theme) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.dataset.theme = theme.id;
      button.textContent = theme.label;
      dom.themePanel.appendChild(button);
    });
  }

  function applyTheme(theme) {
    const nextTheme = validThemes.has(theme) ? theme : "tech";
    document.body.dataset.theme = nextTheme;
    if (dom.themePanel) {
      dom.themePanel.querySelectorAll("button[data-theme]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.theme === nextTheme);
      });
    }
    if (dom.themeToggle) {
      const activeTheme = THEME_OPTIONS.find((item) => item.id === nextTheme);
      dom.themeToggle.textContent = activeTheme ? `theme · ${activeTheme.label}` : "theme";
    }
    return nextTheme;
  }

  function setTheme(theme, options = {}) {
    const nextTheme = applyTheme(theme);
    const persist = !options || options.persist !== false;
    if (persist && onThemeChange) {
      Promise.resolve(onThemeChange(nextTheme)).catch((err) => {
        console.error("[theme] persist failed", err);
      });
    }
    return nextTheme;
  }

  function restoreTheme(theme = "tech") {
    setTheme(theme, { persist: false });
  }

  function closeThemePanel() {
    if (!dom.themePanel || !dom.themeToggle) return;
    dom.themePanel.hidden = true;
    dom.themeToggle.setAttribute("aria-expanded", "false");
  }

  function openThemePanel() {
    if (!dom.themePanel || !dom.themeToggle) return;
    dom.themePanel.hidden = false;
    dom.themeToggle.setAttribute("aria-expanded", "true");
  }

  function toggleThemePanel() {
    if (!dom.themePanel) return;
    if (dom.themePanel.hidden) {
      openThemePanel();
    } else {
      closeThemePanel();
    }
  }

  return {
    renderThemeButtons,
    setTheme,
    restoreTheme,
    closeThemePanel,
    toggleThemePanel,
  };
}
