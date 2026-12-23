// kanban-automations.js

const AutomationEngine = {
  rules: [],
  notifiedSession: new Set(),

  async loadRules() {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      return new Promise(resolve => {
        chrome.storage.local.get(["kanbanRules"], res => {
          this.rules = res.kanbanRules || [];
          resolve(this.rules);
        });
      });
    }
    return this.rules;
  },

  async saveRules(rules) {
    this.rules = rules;
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      return new Promise(resolve => {
        chrome.storage.local.set({ kanbanRules: rules }, resolve);
      });
    }
  },

  addBusinessDays(startDate, daysToAdd) {
    const date = new Date(startDate);
    let remaining = parseInt(daysToAdd, 10) || 0;
    while (remaining > 0) {
      date.setDate(date.getDate() + 1);
      const day = date.getDay();
      if (day !== 0 && day !== 6) remaining--;
    }
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  },

  getDaysDiffFromToday(dateStr) {
    if (!dateStr) return null;
    const cleanDate = String(dateStr).trim().slice(0, 10);
    const parts = cleanDate.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;

    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    target.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  },

  getDaysStagnant(enteredBoardAt) {
    if (!enteredBoardAt) return 0;
    return Math.floor((Date.now() - enteredBoardAt) / (1000 * 60 * 60 * 24));
  },

  // 1. Executa regras disparadas ao mover um card (Drag & Drop)
  // 1. Executa regras disparadas ao mover um card (Drag & Drop)
  async runOnMoveRules(processId, targetBoard) {
    await this.loadRules();
    const activeRules = this.rules.filter(
      r => r.active && r.trigger === "onMove" && r.sourceBoard === targetBoard
    );
    if (!activeRules.length) return false;

    const data = await getStorageData();
    const proc = data.processData?.[processId];
    if (!proc) return false;

    let changed = false;

    for (const rule of activeRules) {
      if (rule.action === "setDueDate") {
        const onlyIfEmpty = rule.onlyIfEmpty !== false;
        if (!onlyIfEmpty || !proc.dataPrazo) {
          const newDate = this.addBusinessDays(new Date(), rule.actionValue || 2);
          proc.dataPrazo = newDate;
          proc.history = proc.history || [];
          proc.history.push({
            date: Date.now(),
            action: `🤖 Automação "${rule.name}": prazo definido para ${newDate.split("-").reverse().join("/")}`
          });
          changed = true;
          //Notificação
          if (typeof NotificationCenter !== "undefined") {
            NotificationCenter.add({
              type: "automacao",
              title: `Automação: ${rule.name}`,
              message: `Prazo definido automaticamente para <strong>${newDate.split("-").reverse().join("/")}</strong>.`,
              processId,
              processNumber: proc.processNumber || processId
            });
          }
        }
      }

      if (rule.action === "notifyToast") {
        Swal.fire({
          toast: true,
          position: "bottom-end",
          icon: "info",
          title: `🤖 ${rule.name}`,
          text: `${proc.processNumber || processId}: ${rule.actionMessage || "Regra acionada."}`,
          showConfirmButton: false,
          timer: 4500
        });
      }

      // Garante re-renderização para exibir o alerta visual no card imediatamente após mover
      if (rule.action === "cardAlert") {
        changed = true;
      }
    }

    if (changed) {
      await setStorageData({ processData: data.processData });
    }
    return changed;
  },

  // 2. Executa regras periódicas / de estado e alertas visuais ativos
  async runStateRules() {
    await this.loadRules();
    // Inclui regras onCheck E alertas visuais (cardAlert) de regras onMove enquanto o card estiver na coluna
    const activeRules = this.rules.filter(
      r => r.active && (r.trigger === "onCheck" || (r.trigger === "onMove" && r.action === "cardAlert"))
    );
    if (!activeRules.length) return { movedAny: false, visualAlerts: {}, sortRules: [] };

    const data = await getStorageData();
    const processData = data.processData || {};
    let movedAny = false;
    const visualAlerts = {};
    const sortRules = [];
    const hideEmptyBoards = [];
    const toastMessages = [];

    for (const rule of activeRules) {
      if (rule.action === "sortBoard") {
        sortRules.push({
          board: rule.sourceBoard,
          criteria: rule.sortCriteria || "az"
        });
        continue;
      }

      if (rule.action === "hideWhenEmpty") {
        hideEmptyBoards.push(rule.sourceBoard);
        continue;
      }

      for (const [processId, proc] of Object.entries(processData)) {
        const currentBoard = proc.board || "Em análise";
        if (rule.sourceBoard !== "*" && currentBoard !== rule.sourceBoard) continue;

        let conditionMet = false;

        if (rule.trigger === "onMove" && rule.action === "cardAlert") {
          // Se o card está na coluna configurada na regra onMove, exibe o alerta visual
          conditionMet = true;
        } else if (rule.condition === "isOverdue") {
          const diff = this.getDaysDiffFromToday(proc.dataPrazo);
          conditionMet = diff !== null && diff < 0;
        } else if (rule.condition === "dueInDays") {
          const diff = this.getDaysDiffFromToday(proc.dataPrazo);
          const limit = parseInt(rule.conditionValue, 10) || 0;
          conditionMet = diff !== null && diff >= 0 && diff <= limit;
        } else if (rule.condition === "stagnantDays") {
          const days = this.getDaysStagnant(proc.enteredBoardAt);
          const limit = parseInt(rule.conditionValue, 10) || 1;
          conditionMet = days >= limit;
        }

        if (!conditionMet) continue;

        if (rule.action === "moveBoard" && rule.targetBoard && rule.targetBoard !== currentBoard) {
          const oldBoard = currentBoard;
          proc.board = rule.targetBoard;
          proc.enteredBoardAt = Date.now();
          proc.lastMove = Date.now();
          proc.history = proc.history || [];
          proc.history.push({
            date: Date.now(),
            action: `🤖 Automação "${rule.name}": movido de '${oldBoard}' para '${rule.targetBoard}'`
          });

          const pNum = getProcessNumberFor(processId, data) || proc.processNumber || "(sem número)";
          await updateTagOnBoardChange(processId, oldBoard, rule.targetBoard, pNum, { source: "kanban" });

          // Mantém o objeto data sincronizado caso outras regras rodem no mesmo ciclo
          const refreshedTags = await getStorageData();
          data.processTags = refreshedTags.processTags;
          movedAny = true;

          // Notificação
          if (typeof NotificationCenter !== "undefined") {
            NotificationCenter.add({
              type: "automacao",
              title: `Automação: ${rule.name}`,
              message: `Movido de <strong>${oldBoard}</strong> para <strong>${rule.targetBoard}</strong>.`,
              processId,
              processNumber: pNum
            });
          }

        }

        if (rule.action === "cardAlert") {
          if (!visualAlerts[processId]) visualAlerts[processId] = [];
          visualAlerts[processId].push({
            message: rule.actionMessage || rule.name,
            color: rule.alertColor || "#dc3545"
          });
        }

        if (rule.action === "notifyToast") {
          const key = `${rule.id}-${processId}`;
          if (!this.notifiedSession.has(key)) {
            this.notifiedSession.add(key);
            toastMessages.push(`<strong>${proc.processNumber || processId}</strong>: ${rule.actionMessage || rule.name}`);
          }
        }

        if (rule.condition === "allSubSigned") {
          const subObj = subKanbanAll[processId];
          if (subObj && typeof subObj === "object") {
            const ativas = Object.values(subObj).filter(e => e && typeof e === "object" && e.status !== "NaoAssinara");
            conditionMet = ativas.length > 0 && ativas.every(e => e.status === "Assinada");
          }
        }
      }
    }

    if (movedAny) {
      await setStorageData({ processData });
    }

    if (toastMessages.length > 0) {
      Swal.fire({
        toast: true,
        position: "bottom-end",
        icon: "warning",
        title: `🤖 Alertas de Automação (${toastMessages.length})`,
        html: `<div class="small text-start" style="max-height:140px;overflow-y:auto;">${toastMessages.join("<br>")}</div>`,
        showConfirmButton: true,
        confirmButtonText: "OK",
        timer: 8000
      });
    }

    return { movedAny, visualAlerts, sortRules, hideEmptyBoards };
  },


  // 3. Aplica ordenação visual nos boards configurados
  applyBoardSorting(sortRules, processData) {
    if (!sortRules || !sortRules.length) return;

    sortRules.forEach(({ board, criteria }) => {
      const boardEl = document.querySelector(`.board[data-board="${board}"]`);
      if (!boardEl) return;

      const taskList = boardEl.querySelector(".task-list");
      const tasks = Array.from(taskList.querySelectorAll(".task"));
      if (tasks.length < 2) return;

      tasks.sort((a, b) => {
        const idA = a.dataset.processId;
        const idB = b.dataset.processId;
        const pA = processData[idA] || {};
        const pB = processData[idB] || {};

        if (criteria === "az" || criteria === "za") {
          const numA = (a.querySelector("strong")?.innerText || "").trim();
          const numB = (b.querySelector("strong")?.innerText || "").trim();
          const cmp = numA.localeCompare(numB, "pt-BR", { numeric: true });
          return criteria === "az" ? cmp : -cmp;
        }

        if (criteria === "dueDate") {
          // Sem prazo vai para o final
          const dA = pA.dataPrazo ? new Date(pA.dataPrazo).getTime() : Number.MAX_SAFE_INTEGER;
          const dB = pB.dataPrazo ? new Date(pB.dataPrazo).getTime() : Number.MAX_SAFE_INTEGER;
          return dA - dB;
        }

        if (criteria === "stagnant") {
          // Mais antigo (menor enteredBoardAt) vai para o topo
          const tA = pA.enteredBoardAt || Date.now();
          const tB = pB.enteredBoardAt || Date.now();
          return tA - tB;
        }

        return 0;
      });

      tasks.forEach(t => taskList.appendChild(t));
    });
  },

// 4. Oculta boards vazios configurados com a regra "hideWhenEmpty"
  applyBoardVisibility(hideEmptyBoards) {
    if (!hideEmptyBoards || !hideEmptyBoards.length) return;

    const allBoards = document.querySelectorAll(".board");
    const guideItems = document.querySelectorAll(".kanban-guide-item");

    allBoards.forEach(boardEl => {
      const boardName = boardEl.dataset.board;
      const shouldHideIfEmpty = hideEmptyBoards.includes("*") || hideEmptyBoards.includes(boardName);
      if (!shouldHideIfEmpty) return;

      const taskCount = boardEl.querySelectorAll(".task-list .task").length;
      const isEmpty = taskCount === 0;

      // Notificação
      if (isEmpty && boardEl.style.display !== "none" && typeof NotificationCenter !== "undefined") {
        NotificationCenter.add({
          type: "automacao",
          title: "Board ocultado automaticamente",
          message: `A coluna <strong>${boardName}</strong> foi ocultada por estar vazia.`,
          dedupeKey: `hide-board-${boardName}-${new Date().toISOString().slice(0, 10)}`
        });
      }

      // Oculta ou mostra a coluna no Kanban
      boardEl.style.display = isEmpty ? "none" : "inline-block";

      // Sincroniza a visibilidade no guia lateral esquerdo
      guideItems.forEach(item => {
        const label = item.querySelector("span:last-child")?.textContent?.trim();
        if (label === boardName) {
          item.style.display = isEmpty ? "none" : "flex";
        }
      });
    });
  },

  // ================= UI DO GERENCIADOR DE REGRAS =================
  async openManagerModal() {
    await this.loadRules();
    const data = await getStorageData();
    const boards = (data.predefinedTags || []).filter(b => b.showOnBoard);

    const boardSelects = [
      document.getElementById("ruleSourceBoard"),
      document.getElementById("ruleTargetBoard")
    ];

    boardSelects.forEach((sel, idx) => {
      if (!sel) return;
      sel.innerHTML = idx === 0 ? `<option value="*">Qualquer Board (*)</option>` : "";
      boards.forEach(b => {
        sel.innerHTML += `<option value="${b.name}">${b.name}</option>`;
      });
    });

    this.renderRulesList();
    this.updateFormVisibility();
    bootstrap.Modal.getOrCreateInstance(document.getElementById("automationsModal")).show();
  },

  updateFormVisibility() {
    const trigger = document.getElementById("ruleTrigger").value;
    const condition = document.getElementById("ruleCondition").value;
    const action = document.getElementById("ruleAction").value;

    // Se gatilho for "onMove", oculta condição de tempo/vencimento
    document.getElementById("groupCondition").classList.toggle("d-none", trigger === "onMove");
    document.getElementById("groupConditionValue").classList.toggle(
      "d-none",
      trigger === "onMove" || condition === "isOverdue" || condition === "always"
    );

    // Campos dinâmicos da Ação
    document.getElementById("groupTargetBoard").classList.toggle("d-none", action !== "moveBoard");
    document.getElementById("groupActionDays").classList.toggle("d-none", action !== "setDueDate");
    document.getElementById("groupActionMessage").classList.toggle(
      "d-none",
      action !== "cardAlert" && action !== "notifyToast"
    );
    document.getElementById("groupSortCriteria").classList.toggle("d-none", action !== "sortBoard");

    // Se ação for ordenar, força gatilho onCheck e condição always
    if (action === "sortBoard" || action === "hideWhenEmpty") {
      document.getElementById("ruleTrigger").value = "onCheck";
      document.getElementById("ruleCondition").value = "always";
      document.getElementById("groupCondition").classList.add("d-none");
      document.getElementById("groupConditionValue").classList.add("d-none");
    }

    document.getElementById("groupConditionValue").classList.toggle(
      "d-none",
      trigger === "onMove" || condition === "isOverdue" || condition === "always" || condition === "allSubSigned"
    );
  },

  renderRulesList() {
    const container = document.getElementById("rulesListContainer");
    if (!container) return;

    if (!this.rules.length) {
      container.innerHTML = `<div class="text-center text-muted py-4 small">Nenhuma regra configurada ainda. Crie sua primeira automação ao lado.</div>`;
      return;
    }

    container.innerHTML = this.rules.map(r => `
      <div class="card mb-2 border ${r.active ? "bg-white" : "bg-light opacity-75"}">
        <div class="card-body p-2 px-3 d-flex justify-content-between align-items-center gap-2">
          <div>
            <div class="fw-bold small text-dark">${r.name}</div>
            <div class="text-muted" style="font-size: 0.75rem;">${this.describeRule(r)}</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <label class="switch m-0" title="${r.active ? "Desativar regra" : "Ativar regra"}">
              <input class="toggle-rule-btn" type="checkbox" data-id="${r.id}" ${r.active ? "checked" : ""}>
              <span class="slider"></span>
            </label>
            <button class="btn btn-sm btn-outline-danger border-0 delete-rule-btn" data-id="${r.id}" title="Excluir regra">
              <i class="fa-regular fa-trash-can"></i>
            </button>
          </div>
        </div>
      </div>
    `).join("");
  },

  describeRule(r) {

    const boardTxt = r.sourceBoard === "*" ? "qualquer coluna" : `coluna <b>${r.sourceBoard}</b>`;
    allSubSigned: "todas as empresas assinarem"
    if (r.action === "sortBoard") {
      const map = { az: "A → Z", za: "Z → A", dueDate: "Data de Vencimento", stagnant: "Mais tempo parado" };
      return `Na ${boardTxt}, ordenar cards por <b>${map[r.sortCriteria] || r.sortCriteria}</b>.`;
    }
    if (r.action === "hideWhenEmpty") {
      return `Mostrar ${boardTxt} <b>apenas quando houver processos/tags</b> (ocultar se vazio).`;
    }
    const actMap = {
      moveBoard: `mover para <b>${r.targetBoard}</b>`,
      cardAlert: `exibir alerta "<b>${r.actionMessage || r.name}</b>" no card`,
      notifyToast: `notificar "<b>${r.actionMessage || r.name}</b>"`,
      setDueDate: `definir prazo (<b>+${r.actionValue} dias úteis</b>)`
    };

    if (r.trigger === "onMove") {
      return `Ao entrar na ${boardTxt} → ${actMap[r.action] || "executar ação"}.`;
    }
    

    const condMap = {
      isOverdue: "prazo vencer",
      dueInDays: `faltarem ≤ ${r.conditionValue} dia(s) p/ vencer`,
      stagnantDays: `ficar parado ≥ ${r.conditionValue} dia(s)`
    };

    return `Se na ${boardTxt} ${condMap[r.condition] || ""} → ${actMap[r.action] || ""}.`;
  }
};

// Inicialização dos eventos do formulário de regras
document.addEventListener("DOMContentLoaded", () => {
  ["ruleTrigger", "ruleCondition", "ruleAction"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", () => AutomationEngine.updateFormVisibility());
  });

  document.getElementById("saveRuleForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newRule = {
      id: "rule-" + Date.now(),
      active: true,
      name: document.getElementById("ruleName").value.trim() || "Regra sem nome",
      trigger: document.getElementById("ruleTrigger").value,
      sourceBoard: document.getElementById("ruleSourceBoard").value,
      condition: document.getElementById("ruleCondition").value,
      conditionValue: document.getElementById("ruleConditionValue").value,
      action: document.getElementById("ruleAction").value,
      targetBoard: document.getElementById("ruleTargetBoard").value,
      actionValue: document.getElementById("ruleActionDays").value,
      onlyIfEmpty: document.getElementById("ruleOnlyIfEmpty").checked,
      actionMessage: document.getElementById("ruleActionMessage").value.trim(),
      alertColor: document.getElementById("ruleAlertColor").value,
      sortCriteria: document.getElementById("ruleSortCriteria").value
    };

    const rules = await AutomationEngine.loadRules();
    rules.push(newRule);
    await AutomationEngine.saveRules(rules);

    e.target.reset();
    AutomationEngine.updateFormVisibility();
    AutomationEngine.renderRulesList();
    if (typeof init === "function") await init();
  });

  document.getElementById("rulesListContainer")?.addEventListener("click", async (e) => {
    const delBtn = e.target.closest(".delete-rule-btn");
    if (delBtn) {
      const id = delBtn.dataset.id;
      const rules = (await AutomationEngine.loadRules()).filter(r => r.id !== id);
      await AutomationEngine.saveRules(rules);
      AutomationEngine.renderRulesList();
      if (typeof init === "function") await init();
    }
  });

  document.getElementById("rulesListContainer")?.addEventListener("change", async (e) => {
    if (e.target.classList.contains("toggle-rule-btn")) {
      const id = e.target.dataset.id;
      const rules = await AutomationEngine.loadRules();
      const target = rules.find(r => r.id === id);
      if (target) target.active = e.target.checked;
      await AutomationEngine.saveRules(rules);
      AutomationEngine.renderRulesList();
      if (typeof init === "function") await init();
    }
  });
});

document.getElementById("openAutomationsBtn")?.addEventListener("click", () => {
  AutomationEngine.openManagerModal();
});