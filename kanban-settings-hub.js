// kanban-settings-hub.js

const DisplaySettingsManager = {
  defaults: {
    boardScale: 1,
    modalScale: 1,
    showBoard: true
  },

  async init() {
    const saved = await this.load();
    this.applyBoardScale(saved.boardScale);
    this.applyModalScale(saved.modalScale);
    this.applyShowBoardUI(saved.showBoard);
    this.bindEvents(saved);
  },

  async load() {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      return new Promise(resolve => {
        chrome.storage.local.get(["kanbanDisplaySettings", "userSettings"], res => {
          const display = res.kanbanDisplaySettings || {};
          const user = res.userSettings || {};
          resolve({
            boardScale: display.boardScale ?? this.defaults.boardScale,
            modalScale: display.modalScale ?? this.defaults.modalScale,
            showBoard: typeof user.showBoard !== "undefined" ? user.showBoard : this.defaults.showBoard
          });
        });
      });
    }
    return { ...this.defaults };
  },

  async saveDisplay(settings) {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      return new Promise(resolve => {
        chrome.storage.local.set({
          kanbanDisplaySettings: {
            boardScale: settings.boardScale,
            modalScale: settings.modalScale
          }
        }, resolve);
      });
    }
  },

  async saveShowBoard(showBoard) {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      return new Promise(resolve => {
        chrome.storage.local.get(["userSettings"], res => {
          const current = res.userSettings || {};
          current.showBoard = showBoard;
          chrome.storage.local.set({ userSettings: current }, resolve);
        });
      });
    }
  },

  applyBoardScale(scale) {
    const boardContainer = document.getElementById("boardsContainer");
    if (boardContainer) {
      boardContainer.style.zoom = scale;
    }
    const label = document.getElementById("boardScaleValue");
    const input = document.getElementById("boardScaleRange");
    if (label) label.textContent = `${Math.round(scale * 100)}%`;
    if (input) input.value = scale;
  },

  applyModalScale(scale) {
    let styleTag = document.getElementById("dynamic-modal-scale-style");
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = "dynamic-modal-scale-style";
      document.head.appendChild(styleTag);
    }
    styleTag.innerHTML = `
      .modal-dialog {
        zoom: ${scale};
      }
    `;
    const label = document.getElementById("modalScaleValue");
    const input = document.getElementById("modalScaleRange");
    if (label) label.textContent = `${Math.round(scale * 100)}%`;
    if (input) input.value = scale;
  },

  applyShowBoardUI(showBoard) {
    const toggle = document.getElementById("showBoardEmAnaliseSwitch");
    if (toggle) toggle.checked = Boolean(showBoard);
  },

  bindEvents(currentSettings) {
    const state = { ...currentSettings };

    const boardInput = document.getElementById("boardScaleRange");
    const modalInput = document.getElementById("modalScaleRange");
    const showBoardSwitch = document.getElementById("showBoardEmAnaliseSwitch");
    const resetBtn = document.getElementById("resetDisplaySettingsBtn");

    boardInput?.addEventListener("input", async (e) => {
      state.boardScale = parseFloat(e.target.value);
      this.applyBoardScale(state.boardScale);
      await this.saveDisplay(state);
    });

    modalInput?.addEventListener("input", async (e) => {
      state.modalScale = parseFloat(e.target.value);
      this.applyModalScale(state.modalScale);
      await this.saveDisplay(state);
    });

    showBoardSwitch?.addEventListener("change", async (e) => {
      state.showBoard = e.target.checked;
      await this.saveShowBoard(state.showBoard);
    });

    resetBtn?.addEventListener("click", async () => {
      state.boardScale = 1;
      state.modalScale = 1;
      state.showBoard = true;
      this.applyBoardScale(1);
      this.applyModalScale(1);
      this.applyShowBoardUI(true);
      await this.saveDisplay(state);
      await this.saveShowBoard(true);
    });
  }
};

function initSettingsHub() {
  DisplaySettingsManager.init();

  const hubModalEl = document.getElementById("settingsHubModal");
  const openHubBtn = document.getElementById("openSettingsHubBtn");

  openHubBtn?.addEventListener("click", () => {
    bootstrap.Modal.getOrCreateInstance(hubModalEl).show();
  });

  document.querySelectorAll(".hub-action-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.targetModal;
      const hubInstance = bootstrap.Modal.getInstance(hubModalEl);

      hubModalEl.addEventListener("hidden.bs.modal", () => {
        if (targetId === "automationsModal" && typeof AutomationEngine !== "undefined") {
          AutomationEngine.openManagerModal();
          return;
        }

        const targetEl = document.getElementById(targetId);
        if (!targetEl) return;

        const targetModal = bootstrap.Modal.getOrCreateInstance(targetEl);

        if (targetId === "globalSearchModal") {
          targetEl.addEventListener("shown.bs.modal", () => {
            const input = document.getElementById("globalSearchInput");
            if (input) {
              input.value = "";
              input.focus();
            }
            const res = document.getElementById("globalSearchResults");
            if (res) res.innerHTML = "";
          }, { once: true });
        } else if (targetId === "quickTagsModal") {
          targetEl.addEventListener("shown.bs.modal", () => {
            document.getElementById("newTagName")?.focus();
          }, { once: true });
        }

        targetModal.show();
      }, { once: true });

      hubInstance?.hide();
    });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initSettingsHub);
} else {
  initSettingsHub();
}