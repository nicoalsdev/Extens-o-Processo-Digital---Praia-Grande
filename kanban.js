 let isRefreshing = false;
 let cachedBoards = [];
// NOVO: Controle para garantir que o listener de refresh só seja anexado uma vez
 let autoRefreshListenerAttached = false;
//LOAD


//computeLoadForecast - para remover depois
 
 const DEFAULT_SETTINGS = {
    sortHomepage: true,
    sortFolders: true,
    showTags: true,
    menuType: 'Avancado',//'Simples',
    darkMode: false, // 👈 adicionar
    showBoard: true


};
var view_board = DEFAULT_SETTINGS.showBoard;
// --- CÓDIGO EXISTENTE NO KANBAN.JS ---
chrome.storage.local.get('userSettings', (data) => {
    const settings = { ...DEFAULT_SETTINGS, ...data.userSettings };
    console.log(settings);
    view_board = settings.showBoard;
});

// --- ADICIONE ESTE BLOCO LOGO ABAIXO ---
if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes.userSettings) {
            const newSettings = changes.userSettings.newValue || {};
            // Atualiza a variável de controle da visualização
            if (typeof newSettings.showBoard !== 'undefined') {
                view_board = newSettings.showBoard;
                
                // Se a função init existir, recarrega o quadro com a nova configuração
                if (typeof init === 'function') {
                    init();
                }
            }
        }
    });
}
 // MOCK do storage (substitua por chrome.storage.local na extensão)
const mockStorage = {
 predefinedTags: [{}
         /*
         name: "Em análise", color: "#0d6efd" },
         { name: "Em andamento", color: "#198754" },
         { name: "Concluído", color: "#6c757d"
         */
 ],
 processTags: {},
     // processData armazena dataPrazo, board e description (separado das tags)
 processData: {}
};

let modalDirty = false;

function sortPredefinedTags(tags) {
  return [...tags].sort((a, b) => {
    const orderA = typeof a.order === 'number' ? a.order : 999;
    const orderB = typeof b.order === 'number' ? b.order : 999;
    return orderA - orderB;
});
}



// Abrir modal ao clicar no botão "+"
document.addEventListener("click", (e) => {
  if (e.target.classList.contains("add-task-btn")) {
    const board = e.target.dataset.board;
    document.getElementById("createProcessModal").dataset.board = board;

    document.getElementById("newProcessNumber").value = "";
    document.getElementById("newProcessNumber").focus();

    new bootstrap.Modal(document.getElementById("createProcessModal")).show();
}
});

// Adiciona o evento ao documento (ou a um container pai fixo)
document.addEventListener('auxclick', function(e) {
    // Verifica se é o botão do meio (scroll)
    if (e.button === 1) {

        // Tenta encontrar a div .task mais próxima do clique
        const taskElement = e.target.closest(".task");

        // Se encontrou a task e ela tem o atributo data-process-id
        if (taskElement && taskElement.dataset.processId) {

            const processId = taskElement.dataset.processId;
            const url = `https://processodigital.praiagrande.sp.gov.br/processo/${processId}`;

            
            // Impede o comportamento de scroll do navegador
            e.preventDefault();
            
            // Abre o link em nova guia
            window.open(url, '_blank');
        }
    }
});

// Evita que o ícone de "setas de rolagem" apareça ao clicar
document.addEventListener('mousedown', function(e) {
    if (e.button === 1 && e.target.closest(".task")) {
        e.preventDefault();
    }
});


// Salvar processo manual
document.getElementById("saveNewProcess").addEventListener("click", async () => {
  const modal = document.getElementById("createProcessModal");
  const board = modal.dataset.board;
  const processNumber = document.getElementById("newProcessNumber").value.trim();

  if (!processNumber) {
    alert("Digite o número do processo!");
    return;
}

const data = await getStorageData();
if (!data.processData) data.processData = {};
if (!data.processTags) data.processTags = {};

const boardInfo = data.predefinedTags.find(
    b => b.name === board && b.showOnBoard
);

if (!boardInfo) {
    console.error("Board não encontrado:", board);
    alert("Erro: não foi possível localizar o board.");
    return;
}

const processId = "manual-" + Date.now();

data.processData[processId] = {
    processNumber,
    board,
    type: "manual",
    boardColor: boardInfo.color,
    description: "",
    dataPrazo: "",
    enteredBoardAt: Date.now(),
    lastMove: Date.now(),
    history: [
      {
        date: Date.now(),
        action: `Processo criado manualmente no board '${board}'`
    }
]
};

data.processTags[`${processId}-${Date.now()}`] = {
    processId,
    processNumber,
    name: board,
    color: boardInfo.color || "#777777",
    isBoardTag: true
};

await setStorageData(data);

  // 🤖 Dispara regras "Ao mover/entrar na coluna" também na criação manual
if (typeof AutomationEngine !== "undefined") {
    await AutomationEngine.runOnMoveRules(processId, board);
}

bootstrap.Modal.getInstance(modal).hide();
await init();
});

async function fixCorruptedKanbanData() {
    console.log("🛠️ INICIANDO CORREÇÃO DE DADOS PERMANENTES DO KANBAN...");
    
    // 1. Obter dados atuais do Chrome Storage
    const data = await new Promise(resolve => {
        // Verifica se a API do Chrome Storage está disponível
        (typeof chrome !== 'undefined' && chrome.storage.local) ? 
        chrome.storage.local.get(['processData', 'processTags'], resolve) : 
        resolve({ processData: {}, processTags: {} });
    });

    let { processData, processTags } = data;
    
    if (!processData) {
        console.error("❌ Não foi possível carregar 'processData'. O script foi interrompido.");
        return;
    }

    console.log(`Processos encontrados: ${Object.keys(processData).length}`);
    
    const correctedTags = {};
    let boardsToUpdateCount = 0;

    // 2. Iterar sobre processData para LIMPAR tags de board antigas e GERAR novas
    for (const processId in processData) {
        if (!processData.hasOwnProperty(processId)) continue;
        
        const processEntry = processData[processId];
        const currentBoard = processEntry.board; // O board que ele está ATUALMENTE em processData

        if (currentBoard) {
            boardsToUpdateCount++;
            
            // A) LIMPEZA: Remove tags de board (isBoardTag: true) antigas para este processo
            for (const tagKey in processTags) {
                if (tagKey.startsWith(processId + "-") && processTags[tagKey].isBoardTag === true) {
                    delete processTags[tagKey];
                }
            }

            // B) CRIAÇÃO: Cria uma nova Tag de Board correta e fresca (com timestamp novo)
            const tagId = `${processId}-${Date.now() + boardsToUpdateCount}`; // Adiciona offset para garantir ordem
            
            correctedTags[tagId] = {
                name: currentBoard, // Usa o board atual como o nome da tag
                color: "#000000", // Cor placeholder
                processId: processId,
                processNumber: processEntry.processNumber || processId,
                isBoardTag: true // CRÍTICO: Marca como tag de board
            };

            // ⚠️ O processo 46917/2025 será corrigido aqui, garantindo que "Em Andamento" seja a tag de board mais recente.

        }
    }
    
    // 3. Consolida as novas processTags (mantém tags NÃO-BOARD existentes + tags BOARD corrigidas)
    const newProcessTags = {
        ...processTags, // Tags não-board que sobraram (ex: "Aguardando Resposta Cliente")
        ...correctedTags // Novas tags de board
    };
    
    // 4. Salvar os dados de volta no storage
    console.log(`✅ ${boardsToUpdateCount} processos corrigidos. Salvando no storage...`);
    
    await new Promise(resolve => {
       (typeof chrome !== 'undefined' && chrome.storage.local) ? 
       chrome.storage.local.set({ processData: processData, processTags: newProcessTags }, resolve) : 
       resolve();
   });

    console.log("🎉 CORREÇÃO CONCLUÍDA! O Kanban será re-inicializado.");
    
    // 5. Força a re-inicialização do Kanban
    // Assumindo que a função init() está no escopo global
    if (typeof init === 'function') {
        init();
    } else {
        console.warn("⚠️ A função 'init()' não está acessível globalmente. Por favor, recarregue a página do Kanban manualmente para aplicar as alterações.");
    }
}


async function clearAllKanbanTasks() {
    console.log("🛠️ INICIANDO LIMPEZA DE TODAS AS TASKS (cards) DO KANBAN...");
    
    // 1. Obter dados atuais do Chrome Storage
    const data = await new Promise(resolve => {
        // Verifica se a API do Chrome Storage está disponível
        (typeof chrome !== 'undefined' && chrome.storage.local) ? 
        chrome.storage.local.get(['processData', 'processTags', 'predefinedTags'], resolve) : 
        resolve({ processData: {}, processTags: {}, predefinedTags: [] });
    });

    let { processTags, predefinedTags } = data;
    
    // 2. Cria um novo objeto processData vazio
    const newProcessData = {};

    console.log(`Processos encontrados antes da limpeza: ${Object.keys(data.processData || {}).length}`);
    console.log(`Tags de Processo mantidas: ${Object.keys(processTags || {}).length}`);
    
    // 3. Salvar os dados limpos de volta no storage (apenas processData é zerado)
    console.log("✅ Limpando 'processData' (tasks/cards)...");
    
    await new Promise(resolve => {
       (typeof chrome !== 'undefined' && chrome.storage.local) ? 
       chrome.storage.local.set({ 
                processData: newProcessData, // Dados zerados
                processTags: processTags,    // Tags mantidas
                predefinedTags: predefinedTags // Tags pré-definidas mantidas
            }, resolve) : 
       resolve();
   });

    console.log("🎉 LIMPEZA CONCLUÍDA! O Kanban será re-inicializado, e todos os cards desaparecerão.");
    
    // 4. Força a re-inicialização do Kanban para atualizar a visualização
    if (typeof init === 'function') {
        init();
    } else {
        console.warn("⚠️ A função 'init()' não está acessível globalmente. Por favor, recarregue a página do Kanban manualmente para ver as alterações.");
    }
}



// =========================================================================
// SCRIPT DE LIMPEZA GERAL DE DADOS DO KANBAN (Execute no F12)
// ZERA: processData (tasks/cards) e processTags (tags manuais e de board)
// PRESERVA: predefinedTags (Tags Rápidas)
// =========================================================================

async function fullKanbanCleanup() {
    console.log("🛠️ INICIANDO LIMPEZA GERAL DE DADOS DE PROCESSOS E TAGS MANUAIS...");
    
    // 1. Obter dados atuais do Chrome Storage para PRESERVAR Tags Rápidas
    const data = await new Promise(resolve => {
        // Verifica se a API do Chrome Storage está disponível
        (typeof chrome !== 'undefined' && chrome.storage.local) ? 
        chrome.storage.local.get(['processData', 'processTags', 'predefinedTags'], resolve) : 
        resolve({ processData: {}, processTags: {}, predefinedTags: [] });
    });

    // Mantém as tags rápidas (predefinedTags)
    const { predefinedTags } = data;
    
    // 2. Cria novos objetos vazios para os dados que serão zerados
    const newProcessData = {}; // Zera todas as tasks/cards
    const newProcessTags = {};  // Zera todas as tags manuais e de board

    console.log(`Processos removidos: ${Object.keys(data.processData || {}).length}`);
    console.log(`Tags de Processo removidas: ${Object.keys(data.processTags || {}).length}`);
    console.log(`Tags Rápidas (predefinedTags) preservadas: ${predefinedTags.length || 0}`);
    
    // 3. Salvar os dados limpos de volta no storage
    console.log("✅ Limpeza concluída. Salvando no storage...");
    
    await new Promise(resolve => {
       (typeof chrome !== 'undefined' && chrome.storage.local) ? 
       chrome.storage.local.set({ 
        processData: newProcessData, 
        processTags: newProcessTags, 
                predefinedTags: predefinedTags // PRESERVADO!
            }, resolve) : 
       resolve();
   });

    console.log("🎉 LIMPEZA GERAL CONCLUÍDA! O Kanban será re-inicializado.");
    
    // 4. Força a re-inicialização do Kanban para atualizar a visualização
    if (typeof init === 'function') {
        init();
    } else {
        console.warn("⚠️ A função 'init()' não está acessível globalmente. Por favor, recarregue a página do Kanban manualmente para aplicar as alterações.");
    }
}

function formatElapsedTime(timestamp) {
  if (!timestamp) return "—";

  const now = Date.now();
  const diff = now - timestamp;

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(diff / (1000 * 60));
  const hours   = Math.floor(diff / (1000 * 60 * 60));
  const days    = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days > 0) return `${days} dia(s) e ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}min`;
  if (minutes > 0) return `${minutes}min`;
  return `${seconds}s`;
}

async function renderBoardTime(processId) {
  const container = document.getElementById("boardTimeInfo");
  if (!container) return;

  const data = await getStorageData();
  const info = data.processData?.[processId];

  if (!info || !info.enteredBoardAt) {
    container.innerHTML = `
      <span class="text-muted"><i class="fa-regular fa-calendar me-1"></i>Sem registro de entrada</span>
    `;
    return;
}

const dateStr = formatDateTime(info.enteredBoardAt);
const elapsed = formatElapsedTime(info.enteredBoardAt);

container.innerHTML = `
    <span class="text-secondary" title="Entrada nesta coluna">
      <i class="fa-regular fa-calendar text-muted me-1"></i>
      Entrada: <strong class="text-dark fw-semibold">${dateStr}</strong>
    </span>
    <span class="text-muted d-none d-sm-inline">|</span>
    <span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-semibold" title="Tempo parado nesta coluna">
      <i class="fa-solid fa-stopwatch me-1"></i> Parado há ${elapsed}
    </span>
`;
}



function daysBetween(date1, date2) {
  const d1 = new Date(date1).setHours(0,0,0,0);
  const d2 = new Date(date2).setHours(0,0,0,0);
  return Math.floor((d1 - d2) / (1000*60*60*24));
}

function isSameWeek(date) {
  const now = new Date();
  const dt = new Date(date);

  const start = new Date(now);
  start.setDate(now.getDate() - now.getDay());

  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  return dt >= start && dt <= end;
}

async function computeLoadForecast() {
  const data = await getStorageData();
  const processData = data.processData || {};

  const today = new Date();

  let vencemHoje = 0;
  let vencemAmanha = 0;
  let vencem3dias = 0;
  let vencemSemana = 0;
  let vencidos = 0;

  const boardsCount = {};

  for (const [processId, p] of Object.entries(processData)) {
    const prazo = p.dataPrazo;
    const board = p.board || "Sem board";

    if (!boardsCount[board]) boardsCount[board] = 0;
    boardsCount[board]++;

    if (prazo) {
      const diff = daysBetween(prazo, today);

      if (diff === 0) vencemHoje++;
      if (diff === 1) vencemAmanha++;
      if (diff > 1 && diff <= 3) vencem3dias++;
      if (isSameWeek(prazo)) vencemSemana++;
      if (diff < 0) vencidos++;
  }
}

renderLoadForecast({
    vencemHoje,
    vencemAmanha,
    vencem3dias,
    vencemSemana,
    vencidos,
    boardsCount
});
}

function renderLoadForecast(data) {
  const div = document.getElementById("loadForecast");
  if (!div) return;

  const boardLines = Object.entries(data.boardsCount)
  .map(([board, count]) => `<div>${board}: <strong>${count}</strong></div>`)
  .join("");

  div.innerHTML = `
  <h5 style="margin:0 0 8px 0;">📊 Previsão de Carga</h5>

  <div>Hoje: <strong>${data.vencemHoje}</strong></div>
  <div>Amanhã: <strong>${data.vencemAmanha}</strong></div>
  <div>Próximos 3 dias: <strong>${data.vencem3dias}</strong></div>
  <div>Esta semana: <strong>${data.vencemSemana}</strong></div>
  <div style="color:#f55">Vencidos: <strong>${data.vencidos}</strong></div>

  <hr style="background:#333">

  <h6 style="margin:6px 0 4px 0;">📌 Por Board:</h6>
  ${boardLines}
  `;
}



function formatDateTime(timestamp) {
  const dt = new Date(timestamp);
  return dt.toLocaleString("pt-BR");
}

async function renderHistory(processId) {
  const container = document.getElementById("historyList");
  if (!container) return;

  const data = await getStorageData();
  const history = data.processData?.[processId]?.history || [];

  if (history.length === 0) {
    container.innerHTML = "<div class='py-1 text-muted'>Nenhum histórico registrado.</div>";
    return;
}

const sorted = history.slice().sort((a, b) => b.date - a.date);

container.innerHTML = sorted.map(h => `
    <div class="py-1 border-bottom border-light">
      <strong class="text-dark">${formatDateTime(h.date)}</strong> — ${h.action}
    </div>
`).join("");
}




//
function filterTasks(term) {
  const normalizedTerm = normalizeText(term);

  document.querySelectorAll(".task").forEach(task => {
    const text = normalizeText(task.innerText);
    task.style.display = text.includes(normalizedTerm) ? "block" : "none";
});
}

function formatDuration(ms) {
  const sec = Math.floor(ms / 1000);
  const min = Math.floor(sec / 60);
  const hrs = Math.floor(min / 60);
  const days = Math.floor(hrs / 24);

  if (days > 0) return `${days} dia(s)`;
  if (hrs > 0) return `${hrs} hora(s)`;
  if (min > 0) return `${min} minuto(s)`;
  return `${sec} segundo(s)`;
}

document.getElementById("kanbanFilterInput").addEventListener("input", e => {
  filterTasks(e.target.value);
});

function normalizeText(str) {
  if (!str) return "";
  return str
    .normalize("NFD")                      // quebra acentos
    .replace(/[\u0300-\u036f]/g, "")       // remove acentos
    .replace(/[^a-zA-Z0-9\s]/g, "")        // remove pontuação
    .replace(/\s+/g, " ")                  // colapsa espaços
    .trim()
    .toLowerCase();
}



async function runGlobalSearch(term) {
  const resultBox = document.getElementById("globalSearchResults");
  resultBox.innerHTML = "<p class='text-muted'>Buscando...</p>";

  const data = await getStorageData();
  const { processTags, processData } = data;

  term = normalizeText(term); // Normaliza o termo de busca logo no início

  if (!term) {
    resultBox.innerHTML = "";
    return;
}

const found = [];
  const addedIds = new Set(); // Controle para evitar duplicatas

  // Percorrer as tags de processo
  for (const [key, tag] of Object.entries(processTags || {})) {
    const processId = tag.processId || key.split("-")[0];
    
    // Se já adicionamos este processo, pula para a próxima tag
    if (addedIds.has(processId)) continue;

    const processNumber = tag.processNumber || "";
    const description = processData?.[processId]?.description || "";
    const board = processData?.[processId]?.board || "";

    // Criamos um super texto contendo tudo que pode ser pesquisado para esse processo
    // Incluímos todas as tags do mesmo processo na busca de uma vez
    const allTagsForThisProcess = Object.values(processTags)
    .filter(t => t.processId === processId)
    .map(t => t.name)
    .join(" ");

    const searchText = normalizeText(`
      ${processId}
      ${processNumber}
      ${allTagsForThisProcess}
      ${description}
      ${board}
    `);

    if (searchText.includes(term)) {
      found.push({ processId, processNumber, description, board });
      addedIds.add(processId); // Marca como adicionado
  }
}

  // Renderização dos resultados (mantida conforme seu original)
if (found.length === 0) {
    resultBox.innerHTML = "<p class='text-muted'>Nenhum resultado encontrado.</p>";
    return;
}

resultBox.innerHTML = "";
found.forEach(item => {
    const div = document.createElement("div");
    div.className = "p-2 search-item";
    div.style.cursor = "pointer";
    div.style.borderBottom = "1px solid #333";

    div.innerHTML = `
      <strong class='text-dark'>${item.processNumber || "(Sem número)"}</strong> — ${item.description || ""}
      <br><small class="text-muted">Board: ${item.board}</small>
    `;

    div.addEventListener("click", () => {
      bootstrap.Modal.getInstance(document.getElementById("globalSearchModal")).hide();
      
      const targetBoard = document.querySelector(`.board[data-board="${item.board}"]`);
      if (targetBoard) targetBoard.scrollIntoView({ behavior: "smooth" });

      setTimeout(() => {
        const taskEl = document.querySelector(`.task[data-process-id="${item.processId}"]`);

        if (taskEl) {
                // 1. Centraliza o card na tela
            taskEl.scrollIntoView({ behavior: "smooth", block: "center" });

                // 2. Define a cor de fundo atual para o CSS não "vazar" (opcional)
            const currentBg = window.getComputedStyle(taskEl).backgroundColor;
            taskEl.style.setProperty('--card-bg-color', currentBg);

                // 3. Adiciona a classe da borda animada
            taskEl.classList.add("task-highlight-search");

                // 4. Remove após 4 segundos (tempo suficiente para o usuário ver)
            setTimeout(() => {
                taskEl.classList.remove("task-highlight-search");
                taskEl.style.removeProperty('--card-bg-color');
            }, 4000);
        }
    }, 500);
  });

    resultBox.appendChild(div);
});
}
document.addEventListener("keydown", e => {
  // 1. Atalho Ctrl + F (ou Cmd + F no Mac) -> Abre Busca Global e bloqueia busca do navegador
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
    e.preventDefault();
    e.stopPropagation();

    const modalElement = document.getElementById("globalSearchModal");
    const modal = bootstrap.Modal.getOrCreateInstance(modalElement);

    modalElement.addEventListener('shown.bs.modal', () => {
      const input = document.getElementById("globalSearchInput");
      input.focus();
      input.value = "";
      document.getElementById("globalSearchResults").innerHTML = "";
  }, { once: true });

    modal.show();
    return;
}

  // 2. Atalho ESC -> Abre o modal de Tags Rápidas (apenas se nenhum outro modal/alerta estiver aberto)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    // 1. Verifica modais abertos, em transição de fechamento ou o backdrop na tela
    const anyModalOpen = document.querySelector(".modal.show, .modal[style*='display: block'], .modal-backdrop");
    const swalOpen = document.querySelector(".swal2-container");

    // Se houver qualquer modal, backdrop ou SweetAlert, apenas deixa fechar e interrompe
    if (anyModalOpen || swalOpen) {
      return;
  }

  e.preventDefault();
  const quickTagsEl = document.getElementById("quickTagsModal");
  if (quickTagsEl) {
      const quickTagsModal = bootstrap.Modal.getOrCreateInstance(quickTagsEl);

      quickTagsEl.addEventListener("shown.bs.modal", () => {
        document.getElementById("newTagName")?.focus();
    }, { once: true });

      quickTagsModal.show();
  }
}
}, true); // <-- O 'true' (useCapture) garante que seu código rode ANTES do Bootstrap fechar o modal atual
});


document.getElementById("globalSearchInput").addEventListener("input", e => {
  runGlobalSearch(e.target.value);
});

window.addEventListener("load", () => {
  setTimeout(() => {
    document.getElementById("kanbanFilterInput")?.focus();
}, 200);
});


//


 // Função auxiliar: detectar se está em extensão
function isExtensionEnv() {
 return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
}

async function getStorageData() {
  if (isExtensionEnv()) {
    return new Promise(resolve => {
      chrome.storage.local.get(["predefinedTags", "processTags", "processData"], result => {

                // Garante estruturas mínimas
        result.predefinedTags = result.predefinedTags || [];
        result.processTags = result.processTags || {};
        result.processData = result.processData || {};

    //            console.log(result);
        resolve(result);
    });
  });
} else {
    return mockStorage;
}
}


function renderGuide(boards) {
   const guide = document.getElementById("kanbanGuide");
   guide.innerHTML = "";

   boards.forEach(board => {
     const item = document.createElement("div");
     item.className = "kanban-guide-item";

     item.innerHTML = `
   <span class="kanban-color-dot" style="background:${board.color}"></span>
   <span>${board.name}</span>
     `;

     item.addEventListener("click", () => {
       const target = document.querySelector(`.board[data-board="${board.name}"]`);
       if (target) {
         target.scrollIntoView({
           behavior: "smooth",
           block: "start",
           inline: "center"
       });
     }
 });

     guide.appendChild(item);
 });
}


async function setStorageData(data) {
   if (isExtensionEnv()) {
     return new Promise(resolve => {
       chrome.storage.local.set(data, () => {
                 //console.log("📦 Dados salvos em chrome.storage.local:", data);
           resolve();
       });
   });
 } else {
     Object.assign(mockStorage, data);
         //console.log("💾 Salvo no mockStorage:", data);
 }
}

 // === helper: obtém processNumber real para um processId (procura nas tags do processo)
function getProcessNumberFor(processId, data) {
  if (!data) return null;

  const entries = Object.entries(data.processTags || {})
  .filter(([key, tag]) => tag?.processId === processId || key.startsWith(processId + "-"));

  if (entries.length) {
    entries.sort((a, b) => {
      const at = Number(a[0].slice(a[0].lastIndexOf("-") + 1)) || 0;
      const bt = Number(b[0].slice(b[0].lastIndexOf("-") + 1)) || 0;
      return bt - at;
  });
    const latestTag = entries[0][1];
    if (latestTag && latestTag.processNumber) return latestTag.processNumber;
}

if (data.processData?.[processId]?.processNumber) {
    return data.processData[processId].processNumber;
}

return null;
}



 // =============================================================
 // FUNÇÃO DE ATUALIZAÇÃO DE TAGS AO MOVER DE BOARD
 // =============================================================
async function updateTagOnBoardChange(
  processId,
  oldBoard,
  newBoard,
  processNumber,
  options = {}
) {

  const source = options.source || 'manual';

  // 🔒 SOMENTE DRAG & DROP DO KANBAN
  if (source !== 'kanban') {
    console.log('[updateTagOnBoardChange] Ignorado — origem:', source);
    return;
}

const data = await getStorageData();
let { processTags = {}, predefinedTags = [] } = data;

const matchingBoard = predefinedTags.find(b => b.name === newBoard);
const finalColor = matchingBoard ? matchingBoard.color : "#6c757d";

  // 1️⃣ Remove APENAS tags de board deste processo
for (const [key, tag] of Object.entries({ ...processTags })) {

    if (tag.processId !== processId) continue;

    if (tag.isBoardTag === true) {
      console.log(`DELETING board tag: ${key} (${tag.name})`);
      delete processTags[key];
  }
}

  // 2️⃣ Cria a nova tag de board
const tagInstanceId = `${processId}-${Date.now()}`;

let finalProcessNumber = processNumber;
if (data.processData?.[processId]?.processNumber) {
    finalProcessNumber = data.processData[processId].processNumber;
}
if (!finalProcessNumber || finalProcessNumber === "(sem número)") {
    const oldNumber = getProcessNumberFor(processId, data);
    if (oldNumber) finalProcessNumber = oldNumber;
}

processTags[tagInstanceId] = {
    processId,
    name: newBoard,
    color: finalColor,
    processNumber: finalProcessNumber,
    isBoardTag: true
};

  // 3️⃣ Salva
await setStorageData({ processTags });
}





document.getElementById("taskModal").addEventListener("click", (e) => {
  const btn = e.target.closest(".tag-manager-btn");
  
    // Verifica se o clique foi no botão de Gerenciar Tags
  if (btn) {
        // Impede qualquer propagação de clique que possa interferir no modal
    e.stopPropagation(); 
    e.preventDefault();

    const processId = btn.dataset.processId;
    const processNumber = btn.dataset.processNumber;

        // Envia mensagem ao background para abrir a janela do Tag Manager
    chrome.runtime.sendMessage({
      action: "openTagManager", 
      processId,
      processNumber
  }, response => {
      if (chrome.runtime.lastError) {
        console.error("Erro ao enviar mensagem para abrir Tag Manager:", chrome.runtime.lastError.message);
    }
});

        // OPCIONAL: Se você quiser fechar o modal de detalhes após clicar no botão Gerenciar Tags, descomente a linha abaixo:
        // bootstrap.Modal.getInstance(document.getElementById("taskModal")).hide();
}
});


 // RENDER BOARDS
// RENDER BOARDS
function renderBoards(boards) {

  const container = document.getElementById("boardsContainer");
  container.innerHTML = "";

  // 🔒 Segurança extra: só boards válidos
  const validBoards = boards.filter(
    b => b && b.name && b.showOnBoard === true
);

  validBoards.forEach(board => {

    const boardEl = document.createElement("div");
    boardEl.classList.add("board");
    boardEl.dataset.board = board.name;

    // ================= HEADER =================
    const header = document.createElement("div");
    header.classList.add(
      "board-header",
      "d-flex",
      "justify-content-between",
      "align-items-center"
  );

    header.style.backgroundColor = board.color;

    // Nome do board
    const titleSpan = document.createElement("span");
    titleSpan.style.textShadow = "-1px 1px 10px black";
    titleSpan.textContent = board.name;

    // Botão +
    const addBtn = document.createElement("button");
    addBtn.className = "btn btn-sm text-white fw-bold add-task-btn";
    addBtn.dataset.board = board.name;
    addBtn.textContent = "+";
    addBtn.style.fontSize = "20px";
    addBtn.style.borderRadius = "6px";

    header.appendChild(titleSpan);
    header.appendChild(addBtn);
    boardEl.appendChild(header);

    // ================= TASK LIST =================
    const taskList = document.createElement("div");
    taskList.classList.add("task-list");
    boardEl.appendChild(taskList);

    container.appendChild(boardEl);

    // ================= SORTABLE =================
    new Sortable(taskList, {
      group: "shared",
      animation: 150,

      onEnd: async evt => {

        const processId = evt.item.dataset.processId;
        const newBoard = evt.to.closest(".board")?.dataset.board;

        if (!processId || !newBoard) return;

        const data = await getStorageData();
        if (!data.processData) data.processData = {};
        if (!data.processData[processId]) data.processData[processId] = {};

        const oldBoard = data.processData[processId].board || "Nenhum";

        // 🚫 Se soltou no mesmo board, ignora
        if (oldBoard === newBoard) return;

        // 🔒 Garante que o destino ainda é um board válido
        const isValidTarget = validBoards.some(b => b.name === newBoard);
        if (!isValidTarget) {
          console.warn("Board inválido:", newBoard);
          return;
      }

        // ================= UPDATE STORAGE =================
      data.processData[processId].board = newBoard;
      data.processData[processId].enteredBoardAt = Date.now();
      data.processData[processId].lastMove = Date.now();

      if (!data.processData[processId].history)
          data.processData[processId].history = [];

      data.processData[processId].history.push({
          date: Date.now(),
          action: `Movido de ${oldBoard} para ${newBoard}`
      });

      await setStorageData({ processData: data.processData });

        // ================= TAG DE BOARD =================
      const processNumber =
      getProcessNumberFor(processId, data) || "(sem número)";

      await updateTagOnBoardChange(
          processId,
          oldBoard,
          newBoard,
          processNumber,
          { source: 'kanban' }
      );

      // 🤖 Dispara automações de entrada na coluna
      if (typeof AutomationEngine !== "undefined") {
          const ruleChanged = await AutomationEngine.runOnMoveRules(processId, newBoard);
          if (ruleChanged) {
            await init();
            return;
        }
        const stateCheck = await AutomationEngine.runStateRules();
        if (stateCheck.hideEmptyBoards?.length > 0) {
            AutomationEngine.applyBoardVisibility(stateCheck.hideEmptyBoards);
        }
    }

        // 🔥 Garante permanência visual
    evt.to.appendChild(evt.item);

    computeLoadForecast();
}
});
});
}


 // CRIA TASKS a partir de processTags (mantém apenas 1 task por processId)
function createTasks(processTags, processData = {}) {
  const tasks = [];

  // 1) a partir das tags (mantém apenas 1 task por processId)
  for (const [key, tag] of Object.entries(processTags || {})) {

    // 🔥 CORREÇÃO: Usar a propriedade processId salva no objeto tag
    const processId = tag.processId;

        // ignora tags corrompidas
    if (!processId || processId === "undefined" || !tag) {
      console.warn("Ignorando tag inválida:", key, tag);
      continue;
  }

        // evita duplicação
  if (processId && !tasks.find(t => t.processId === processId)) {
    tasks.push({
      processId,
      processNumber: tag.processNumber || "",
      color: tag.color || "#6c237d",
      name: tag.name || ""
  });
}
}

    // 2) incluir processos que EXISTEM só em processData (sem nenhuma tag)
for (const [processId, pdata] of Object.entries(processData || {})) {
  if (!tasks.find(t => t.processId === processId)) {
    tasks.push({
      processId,
      processNumber: pdata.processNumber || pdata.processNumber || "",
      color: "#6c237d",
      name: pdata.board || ""
  });
}
}

return tasks;
}


function getTwoBusinessDaysAhead() {
 const date = new Date();
 let daysToAdd = 2;

 while (daysToAdd > 0) {
   date.setDate(date.getDate() + 1);
   const day = date.getDay();
         if (day !== 0 && day !== 6) { // pula fim de semana
             daysToAdd--;
         }
     }
     date.setHours(0, 0, 0, 0);
     return date;
 }

 // RENDER TASKS em seus boards (usando processData para board e dataprazo/description)
 async function renderTasks(tasks, processData, visualAlerts = {}) {
    // 1. Primeiro aguarda a leitura do storage (sub-kanban + preferências de exibição)
    const { subKanbanAll, showTaskProgress } = await new Promise(resolve => {
        if (typeof chrome !== "undefined" && chrome.storage?.local) {
            chrome.storage.local.get(["subKanbanData", "kanbanDisplaySettings"], res => {
                const display = res.kanbanDisplaySettings || {};
                resolve({
                    subKanbanAll: res.subKanbanData || {},
                    showTaskProgress: display.showTaskProgress !== false
                });
            });
        } else {
            resolve({ subKanbanAll: {}, showTaskProgress: true });
        }
    });

    // 2. Só limpa os boards imediatamente antes de inserir os cards (evita duplicação por concorrência)
    document.querySelectorAll(".task-list").forEach(l => l.innerHTML = "");

    // helper: normaliza nomes (remove acentos, minuscula, trim)
    function normalizeName(s) {
        if (!s) return "";
        return s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    }

    const allBoards = [...document.querySelectorAll(".board")];

    for (const task of tasks) {
        let boardName = (processData && processData[task.processId] && processData[task.processId].board);

        // 🔥 Bloqueio imediato se o board estiver desativado
        if (!view_board && (!boardName || boardName === "Em análise" || boardName === "Sem Board")) {
            continue;
        }

        if (!boardName) boardName = "Em análise";

        let boardEl = allBoards.find(b => b.dataset.board === boardName);

        if (!boardEl) {
            const targetNorm = normalizeName(boardName);
            boardEl = allBoards.find(b => normalizeName(b.dataset.board) === targetNorm);
        }

        if (!boardEl) {
            if (!view_board) {
                continue;
            }
            boardEl = allBoards[0];
            if (!boardEl) continue;
        }

        const taskList = boardEl.querySelector(".task-list");
        if (!taskList) continue;

        const prazo = processData?.[task.processId]?.dataPrazo || "";
        const description = processData?.[task.processId]?.description || "";

        let formattedDate = "";
        let colortask = "#444A4F"; // padrão cinza

        chrome.storage.local.get(['userSettings', 'customTheme'], (data) => {
            const isDark = data.customTheme?.isDark || data.userSettings?.darkMode || false;
            if (isDark === false) { colortask = "#444A4F"; } else { colortask = "#fff"; }
        });

        if (prazo) {
            const parts = prazo.split('-').map(Number);
            if (parts.length === 3) {
                const expiryDate = new Date(parts[0], parts[1] - 1, parts[2]);
                expiryDate.setHours(0, 0, 0, 0);

                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const twoBusinessDaysAhead = getTwoBusinessDaysAhead();

                const day = String(expiryDate.getDate()).padStart(2, '0');
                const month = String(expiryDate.getMonth() + 1).padStart(2, '0');
                const year = expiryDate.getFullYear();
                formattedDate = `${day}/${month}/${year}`;

                if (expiryDate.getTime() <= today.getTime()) {
                    colortask = "#940D0D"; // vermelho - vencido
                } else if (expiryDate.getTime() <= twoBusinessDaysAhead.getTime()) {
                    colortask = "#FF9900"; // amarelo - 2 dias úteis restantes
                } else {
                    colortask = "#444A4F"; // cinza - ok
                }
            }
        }

        // 📊 Indicador minimalista do Sub-Kanban no Card (apenas barra + 5/8)
        const subStats = extractSubKanbanStats(subKanbanAll[task.processId]);
        let subKanbanHtml = "";
        if (showTaskProgress && subStats.total > 0) {
            const pct = Math.round((subStats.done / subStats.total) * 100);
            const isComplete = subStats.done === subStats.total;
            subKanbanHtml = `
                <div class="d-flex align-items-center gap-2 mt-2">
                    <div class="progress flex-grow-1" style="height: 5px; background-color: #dee2e6;">
                        <div class="progress-bar ${isComplete ? "bg-success" : "bg-primary"}" style="width: ${pct}%"></div>
                    </div>
                    <span class="text-muted fw-bold" style="font-size: 0.7rem; line-height: 1;">
                        ${subStats.done}/${subStats.total}
                    </span>
                </div>
            `;
        }

        // 🤖 Alertas visuais vindos do Motor de Automação
        const cardAlerts = visualAlerts[task.processId] || [];
        const alertsHtml = cardAlerts.map(a => `
            <div class="mt-1 px-2 py-1 rounded text-white fw-semibold" style="background-color: ${a.color}; font-size: 0.7rem;">
                <i class="fa-solid fa-bolt me-1"></i> ${a.message}
            </div>
        `).join("");

        // cria elementos
        const taskEl = document.createElement("div");
        taskEl.classList.add("task");
        taskEl.style.setProperty('border-left', `6px solid ${colortask}`, 'important');
        taskEl.dataset.processId = task.processId;

        taskEl.innerHTML = `
            <div class="task-content" style="max-width: 100%; overflow: hidden;">
                <span><strong>${task.processNumber || "(Sem número)"}</strong></span>
            ${description ? `
                    <br>
                    <small class="text-secondary text-truncate d-inline-block w-100" title="${description}">
                        <i class="fa fa-quote-left"></i> ${description}
                    </small>
                ` : ''}
                ${formattedDate ? `
                    <br><i class="fa fa-calendar" aria-hidden="true"></i>
                    <small class="due-date">Prazo: ${formattedDate}</small>
                    ` : ''}
                ${subKanbanHtml}
                ${alertsHtml}
            </div>
                `;

                taskEl.dataset.description = description;
                taskEl.addEventListener("click", () =>
                    openModal(task, {
                        dataPrazo: prazo,
                        description
                    })
                );

                taskList.appendChild(taskEl);
                updateTaskElement(task.processId, prazo, description);
            }
        }


        let currentTask = null;

        async function openModal(task, dataFromStorage = {}) {
          currentTask = task;
          document.getElementById("modalProcessId").textContent = task.processId;
          document.getElementById("modalProcessNumber").textContent = task.processNumber || "(Sem número)";
          document.getElementById("modalDataPrazo").value = dataFromStorage.dataPrazo || "";
          document.getElementById("modalDescription").value = dataFromStorage.description || "";

          const modal = new bootstrap.Modal(document.getElementById("taskModal"));
          modal.show();

  // Reseta o collapse do histórico para fechado ao abrir
          resetHistoryToggle();

  // Renderiza as informações dinâmicas
          await renderTagsInsideModal(task.processId, task.processNumber);
          renderHistory(task.processId);
          renderBoardTime(task.processId);
          renderSubKanbanInModal(task.processId);

          // Verificar se o processo está prorrogado e exibir badge (agora dentro das tags)
          const processData = (await getStorageData()).processData || {};
          const procInfo = processData[task.processId];
          const tagsContainer = document.getElementById("tagsListModal");
          let prorrogadoBadge = document.getElementById("modalProrrogadoBadge");
          if (procInfo?.prorrogado) {
            // Se o badge não existe (foi limpo pelo renderTagsInsideModal), cria
            if (!prorrogadoBadge && tagsContainer) {
              prorrogadoBadge = document.createElement("span");
              prorrogadoBadge.id = "modalProrrogadoBadge";
              prorrogadoBadge.className = "badge bg-warning-subtle text-warning-emphasis border border-warning";
              tagsContainer.appendChild(prorrogadoBadge);
          }
          if (prorrogadoBadge) {
              prorrogadoBadge.classList.remove("d-none");
              prorrogadoBadge.title = `Prorrogado em: ${procInfo.dataProrrogacao || "Data não informada"}`;
              prorrogadoBadge.textContent = "⏳ Prazo Prorrogado";
          }
      } else if (prorrogadoBadge) {
        prorrogadoBadge.classList.add("d-none");
        prorrogadoBadge.title = "";
    }

    modalDirty = false;

    const prazoInput = document.getElementById("modalDataPrazo");
    const descInput = document.getElementById("modalDescription");

  // Evita duplicar listeners se o modal abrir várias vezes
    prazoInput.oninput = () => { modalDirty = true; };
    descInput.oninput = () => { modalDirty = true; };

  // Configura o botão lateral "Gerenciar Empresas" (Sub-Kanban)
    const btnSubKanban = document.getElementById("btn-abrir-subkanban");
    if (btnSubKanban) {
        btnSubKanban.onclick = async () => {
          const processId = task.processId;

          await new Promise(resolve => {
            chrome.storage.local.get(['subKanbanData'], async (result) => {
              let subKanbans = result.subKanbanData || {};
              if (!subKanbans[processId]) {
                subKanbans[processId] = {};
                await new Promise(r => chrome.storage.local.set({ subKanbanData: subKanbans }, r));
            }
            resolve();
        });
        });

          const url = chrome.runtime.getURL(`kanban_processo.html?processId=${processId}&processNumber=${encodeURIComponent(task.processNumber)}`);
          window.open(url, '_blank');
      };
  }

          // Botão Prorrogação Rápida
  const btnProrrogar = document.getElementById("btnProrrogarPrazoModal");
  if (btnProrrogar) {
            // Desabilita se já foi prorrogado
    const jaProrrogado = procInfo?.prorrogado === true;
    btnProrrogar.disabled = jaProrrogado;
    if (jaProrrogado) {
      btnProrrogar.title = "Prazo já foi prorrogado uma vez";
      btnProrrogar.classList.add("disabled");
      btnProrrogar.style.opacity = "0.5";
      btnProrrogar.style.cursor = "not-allowed";
  } else {
      btnProrrogar.classList.remove("disabled");
      btnProrrogar.style.opacity = "";
      btnProrrogar.style.cursor = "";
  }
  btnProrrogar.onclick = async () => {
      if (!currentTask) return;
              // Verificação extra de segurança
      if (procInfo?.prorrogado) {
        Swal.fire({ title: "Já prorrogado", text: "O prazo só pode ser prorrogado uma vez.", icon: "warning", timer: 2000, showConfirmButton: false });
        return;
    }
    const result = await Swal.fire({
        title: "Prorrogar Prazo?",
        text: "O prazo será prorrogado por +5 dias úteis e registrado no histórico.",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#ffc107",
        confirmButtonText: "Sim, prorrogar",
        cancelButtonText: "Cancelar"
    });
    if (result.isConfirmed) {
        try {
          await ConvocacaoBridge.prorrogarProcesso(currentTask.processId, 5);
                  // Recarregar dados do processo
          const updatedData = await getStorageData();
          const updatedProc = updatedData.processData?.[currentTask.processId];
          if (updatedProc?.dataPrazo) {
            prazoInput.value = updatedProc.dataPrazo;
        }
                  // Atualizar badge de prorrogado
        if (updatedProc?.prorrogado) {
            const tagsContainer = document.getElementById("tagsListModal");
            let badge = document.getElementById("modalProrrogadoBadge");
            if (!badge && tagsContainer) {
              badge = document.createElement("span");
              badge.id = "modalProrrogadoBadge";
              badge.className = "badge bg-warning-subtle text-warning-emphasis border border-warning";
              badge.textContent = "⏳ Prazo Prorrogado";
              tagsContainer.appendChild(badge);
          }
          if (badge) {
              badge.classList.remove("d-none");
              badge.title = `Prorrogado em: ${updatedProc.dataProrrogacao || "Data não informada"}`;
          }
      }
                  // Desabilitar botão após prorrogar
      btnProrrogar.disabled = true;
      btnProrrogar.classList.add("disabled");
      btnProrrogar.style.opacity = "0.5";
      btnProrrogar.style.cursor = "not-allowed";
      btnProrrogar.title = "Prazo já foi prorrogado uma vez";
                  // Atualizar histórico no modal
      renderHistory(currentTask.processId);
                  // Atualizar card no quadro
      updateTaskElement(currentTask.processId, updatedProc?.dataPrazo || "", updatedProc?.description || "");
      Swal.fire({ title: "Prorrogado!", text: "Prazo atualizado com sucesso.", icon: "success", timer: 1500, showConfirmButton: false });
  } catch (e) {
      console.error("Erro ao prorrogar:", e);
      Swal.fire({ title: "Erro", text: "Não foi possível prorrogar o prazo.", icon: "error" });
  }
}
};
}

          // Botão Convocação Geral
const btnConvocacaoGeral = document.getElementById("btnConvocacaoGeralModal");
if (btnConvocacaoGeral) {
    btnConvocacaoGeral.onclick = () => {
      if (!currentTask) return;
      const url = chrome.runtime.getURL(`tools/Emails/convocacao_geral.html?processId=${currentTask.processId}&processNumber=${encodeURIComponent(currentTask.processNumber || "")}`);
      window.open(url, '_blank');
  };
}

          // Botão Convocações Individuais
const btnConvocacoesIndividuais = document.getElementById("btnConvocacoesIndividuaisModal");
if (btnConvocacoesIndividuais) {
    btnConvocacoesIndividuais.onclick = async () => {
      if (!currentTask) return;

      const processId = currentTask.processId;
      const processNumber = currentTask.processNumber || "";
      const { subKanbanData = {} } = await new Promise(resolve => {
        if (typeof chrome !== "undefined" && chrome.storage?.local) {
          chrome.storage.local.get(["subKanbanData"], resolve);
      } else {
          resolve({ subKanbanData: {} });
      }
  });

      const empresasObj = subKanbanData[processId] || {};
      const empresasList = Object.entries(empresasObj)
      .filter(([, emp]) => emp && typeof emp === "object")
      .map(([key, emp]) => ({
                id: key, // 👈 usa a chave real salva no storage (evita colisão/undefined)
                ata: emp.ata || "",
                nome: emp.nomeAbreviado || emp.nomeCompleto || emp.razaoSocial || "Empresa sem nome",
                status: emp.status || "Pendente"
            }))
      .sort((a, b) => String(a.ata).localeCompare(String(b.ata), undefined, { numeric: true, sensitivity: "base" }));

              // 1. Nenhuma empresa vinculada -> avisa
      if (empresasList.length === 0) {
        Swal.fire({
          title: "Nenhuma empresa vinculada",
          text: "Este processo ainda não possui empresas cadastradas no Sub-Kanban.",
          icon: "warning",
          confirmButtonText: "Entendi"
      });
        return;
    }

              // 2. Apenas 1 empresa vinculada -> abre direto passando o empresaId
    if (empresasList.length === 1) {
        const unica = empresasList[0];
        const url = chrome.runtime.getURL(
        `tools/Emails/convocacao_individual.html?processId=${encodeURIComponent(processId)}&processNumber=${encodeURIComponent(processNumber)}&empresaId=${encodeURIComponent(unica.id)}`
    );
        console.log("[Convocação Individual] Selecionada:", empresaSelecionadaId, "URL:", url);
        window.open(url, "_blank");
        return;
    }

              // 3. Mais de 1 empresa vinculada -> pede para selecionar qual
    const inputOptions = {};
    empresasList.forEach(emp => {
        const labelAta = emp.ata ? `Ata ${emp.ata} - ` : "";
        inputOptions[emp.id] = `${labelAta}${emp.nome} (${emp.status})`;
    });

    const { value: empresaSelecionadaId } = await Swal.fire({
        title: "Selecione a empresa",
        text: "Este processo possui mais de uma empresa vinculada:",
        input: "select",
        inputOptions,
        inputPlaceholder: "Escolha uma empresa...",
        showCancelButton: true,
        confirmButtonText: "Gerar e-mail",
        cancelButtonText: "Cancelar",
        inputValidator: (value) => {
          if (!value) return "Selecione uma empresa para continuar.";
      }
  });

    if (empresaSelecionadaId) {
        const url = chrome.runtime.getURL(
        `tools/Emails/convocacao_individual.html?processId=${encodeURIComponent(processId)}&processNumber=${encodeURIComponent(processNumber)}&empresaId=${encodeURIComponent(empresaSelecionadaId)}`
    );
        window.open(url, "_blank");
    }
};
}
}

 // =============================================================
 // RENDERIZA AS TAGS DO PROCESSO DENTRO DO MODAL
 // =============================================================
async function renderTagsInsideModal(processId, processNumber) {
    const container = document.getElementById("tagsListModal");
    if (!container) return;

    const data = await getStorageData();
    const processTags = data.processTags || {};
    const processInfo = data.processData ? data.processData[processId] : null;

    // Verifica se é manual pelo atributo type que criamos acima
    const isManual = processInfo && processInfo.type === 'manual';

    // Filtramos as tags (aceitando os dois tipos de separadores por segurança)
    const tagsForProcess = Object.entries(processTags)
    .filter(([key]) => key.startsWith(processId + "-") || key.startsWith(processId + "_"))
    .map(([key, tag]) => ({ id: key, name: tag.name, color: tag.color }));

    container.innerHTML = "";

    // Criamos o botão de engrenagem
    const gearBtn = document.createElement("button");
    gearBtn.className = `btn btn-sm p-0 tag-manager-btn ${isManual ? 'disabled' : ''}`;
    gearBtn.dataset.processId = processId;
    gearBtn.dataset.processNumber = processNumber || "(Sem número)";
    gearBtn.title = isManual ? "Processos manuais não podem ser editados" : "Gerenciar Tags";
    
    // Estilo do botão
    gearBtn.style.cssText = `
        flex-shrink: 0; background: none; border: none;
        color: ${isManual ? '#d3d3d3' : '#6c757d'}; 
        cursor: ${isManual ? 'not-allowed' : 'pointer'};
        opacity: ${isManual ? '0.5' : '0.7'};
        margin-right: 8px;
    `;

    // BLOQUEIO REAL: Se for manual, desativamos o botão
    if (isManual) {
        gearBtn.disabled = true;
        gearBtn.onclick = (e) => { e.preventDefault(); return false; };
    }

    gearBtn.innerHTML = '<i class="fa-solid fa-gear"></i>';
    container.appendChild(gearBtn);

    // Renderiza as tags ao lado do botão
    if (tagsForProcess.length === 0) {
        container.insertAdjacentHTML('beforeend', '<span class="text-muted small">Sem tags.</span>');
    } else {
        tagsForProcess.forEach(tag => {
            const tagSpan = document.createElement("span");
            tagSpan.className = "badge";
            tagSpan.style.cssText = `background-color: ${tag.color};  margin-left: 4px; font-weight: normal; color: #000`;
            tagSpan.textContent = tag.name;
            container.appendChild(tagSpan);
        });
    }
}



 // =============================================================
 // BOTÃO ABRIR PROCESSO — Abre a URL do processo em nova aba
 // =============================================================
document.getElementById("openProcessBtn").addEventListener("click", () => {
  if (!currentTask) return;
  const processId = currentTask.processId;
  const url = `https://processodigital.praiagrande.sp.gov.br/processo/${processId}`;
  window.open(url, '_blank');
});

document.getElementById("SearchProcessBtn").addEventListener("click", () => {
  if (!currentTask) return;

  const rawProcess = currentTask.processNumber || "";

  // Converte "26.120/2026" -> "26120-26" e "71/2026 F" -> "71-26"
  const formattedProcess = rawProcess
  .trim()
    .replace(/\./g, "")                   // Remove pontos ("26.120" -> "26120")
    .replace(/\/\d{2}(\d{2}).*$/, "-$1"); // Pega os 2 últimos dígitos do ano e ignora o que vier depois

    const baseUrl = chrome.runtime.getURL("lista_assinador.html");
    const url = `${baseUrl}?busca=${encodeURIComponent(formattedProcess)}`;

    window.open(url, '_blank');
});

// =========================================================================
// NO ARQUIVO: kanban.js
// =========================================================================

document.getElementById("removeTaskBtn").addEventListener("click", async () => {
    if (!currentTask) return;

    const confirm = await Swal.fire({
        title: "Remover processo e dados?",
        text: "Isso removerá as tags, o prazo, a descrição e o sub-kanban de empresas deste processo.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#d33",
        cancelButtonColor: "#6c757d",
        confirmButtonText: "Sim, remover tudo",
        cancelButtonText: "Cancelar"
    });

    if (confirm.isConfirmed) {
        const data = await getStorageData();
        const processId = currentTask.processId;

        for (const key of Object.keys(data.processTags || {})) {
            if (key.startsWith(processId + "-")) {
                delete data.processTags[key];
            }
        }

        if (data.processData && data.processData[processId]) {
            delete data.processData[processId];
        }

        // 🔥 CORREÇÃO 1: Limpeza atômica do subKanbanData no Kanban
        chrome.storage.local.get(['subKanbanData'], async (res) => {
            let subKanbans = res.subKanbanData || {};
            if (subKanbans[processId]) {
                delete subKanbans[processId];
                await new Promise(r => chrome.storage.local.set({ subKanbanData: subKanbans }, r));
            }
        });

        await setStorageData({
            processTags: data.processTags,
            processData: data.processData
        });

        Swal.fire({
            title: "Removido!",
            text: "O processo foi removido do quadro.",
            icon: "success",
            timer: 1500,
            showConfirmButton: false
        });

        document.querySelector("#taskModal .btn-close")?.click();
        await init();
    }
});



 // Salva dataPrazo e description em processData e re-renderiza
document.getElementById("saveTaskBtn").addEventListener("click", async () => {
  if (!currentTask) return;

  const dataPrazo = document.getElementById("modalDataPrazo").value || "";
  const description = document.getElementById("modalDescription").value || "";
  const processId = currentTask.processId;

  const data = await getStorageData();
  if (!data.processData) data.processData = {};
  if (!data.processData[processId]) {
    data.processData[processId] = {
      processNumber: getProcessNumberFor(processId, data) || "",
        board: currentTask.name || "Em análise",       // garante que o board exista ANTES da troca
        description: "",
        dataPrazo: "",
        enteredBoardAt: Date.now(),
        lastMove: Date.now(),
        history: []
    };
}

  // salvar dados
data.processData[processId].dataPrazo = dataPrazo;
data.processData[processId].description = description;

  // histórico
if (!data.processData[processId].history) {
    data.processData[processId].history = [];
}

data.processData[processId].history.push({
    date: Date.now(),
    action: `Alterou dados: prazo (${dataPrazo || "vazio"}) e/ou descrição`
});

  // salvar no storage
await setStorageData({ processData: data.processData });

  // atualizar task na UI
updateTaskElement(processId, dataPrazo, description);

modalDirty = false;
computeLoadForecast();

document.querySelector("#taskModal .btn-close")?.click();
});


function updateTaskElement(processId, dataPrazo, description) {
 const taskEl = document.querySelector(`.task[data-process-id="${processId}"]`);
 if (!taskEl) {
   console.warn("❌ Task não encontrada para processId:", processId);
   return;
}

     //console.log("✅ Atualizando task:", processId, "com prazo:", dataPrazo);

     // Atualiza a descrição no dataset (mantém compatível com modal)
taskEl.dataset.description = description || "";

let formattedDate = "";
let colortask = "#6c757d";

if (dataPrazo) {
 const parts = dataPrazo.split('-').map(Number);
 if (parts.length === 3) {
   const expiryDate = new Date(parts[0], parts[1] - 1, parts[2]);
   expiryDate.setHours(0, 0, 0, 0);

   const today = new Date();
   today.setHours(0, 0, 0, 0);

   const twoBusinessDaysAhead = getTwoBusinessDaysAhead();

   const day = String(expiryDate.getDate()).padStart(2, '0');
   const month = String(expiryDate.getMonth() + 1).padStart(2, '0');
   const year = expiryDate.getFullYear();
   formattedDate = `${day}/${month}/${year}`;

   if (expiryDate.getTime() <= today.getTime()) {
                 colortask = "#dc3545"; // vencido - vermelho
             } else if (expiryDate.getTime() <= twoBusinessDaysAhead.getTime()) {
                 colortask = "#ffc107"; // expira em até 2 dias úteis - amarelo
             } else {
                 colortask = "#6c757d"; // dentro do prazo - cinza
             }

             //console.log("🟢 Cor aplicada:", colortask);
         }
     }

     // Aplica a borda lateral colorida
     taskEl.style.borderLeft = `6px solid ${colortask}`;

     // Atualiza ou cria o elemento que exibe o prazo
     let dueDateEl = taskEl.querySelector(".due-date");
     if (!dueDateEl) {
         dueDateEl = document.createElement("div");
         dueDateEl.className = "due-date small text-muted";
         taskEl.appendChild(dueDateEl);
     }

     dueDateEl.textContent = formattedDate ? `Prazo: ${formattedDate}` : "";
 }


 const collapseHistoricoEl = document.getElementById("collapseHistorico");
 const historyToggleLabel = document.getElementById("historyToggleLabel");

 if (collapseHistoricoEl && historyToggleLabel) {
  collapseHistoricoEl.addEventListener("show.bs.collapse", () => {
    historyToggleLabel.innerHTML = 'Ocultar Histórico <i class="fa-solid fa-chevron-up ms-1" style="font-size: 0.7rem;"></i>';
});
  collapseHistoricoEl.addEventListener("hide.bs.collapse", () => {
    historyToggleLabel.innerHTML = 'Histórico <i class="fa-solid fa-chevron-down ms-1" style="font-size: 0.7rem;"></i>';
});
}

function resetHistoryToggle() {
  if (collapseHistoricoEl && collapseHistoricoEl.classList.contains("show")) {
    const bsCollapse = bootstrap.Collapse.getInstance(collapseHistoricoEl);
    if (bsCollapse) {
      bsCollapse.hide();
  } else {
      collapseHistoricoEl.classList.remove("show");
  }
}
if (historyToggleLabel) {
    historyToggleLabel.innerHTML = 'Histórico <i class="fa-solid fa-chevron-down ms-1" style="font-size: 0.7rem;"></i>';
}
}



// =========================================================================
// FUNÇÃO DE VERIFICAÇÃO DE TRAMITAÇÃO EM SEGUNDO PLANO (ATUALIZADA)
// =========================================================================
async function obterMeuLocalSalvo() {
    if (typeof chrome === "undefined" || !chrome.storage?.local) {
        return null;
    }

    return new Promise((resolve) => {
        chrome.storage.local.get(["dadosPessoais"], (result) => {
            const destino = result?.dadosPessoais?.destino;
            resolve(destino ? destino.trim() : null);
        });
    });
}

const tramitesCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

function aplicarAvisoTramite(taskEl, nomeLocalAtual, meuLocal) {
    const avisoExistente = taskEl.querySelector(".aviso-finalizado");
    if (avisoExistente) avisoExistente.remove();

    // Normaliza espaços e caixa para evitar falsos positivos na comparação
    const localProcessoNorm = (nomeLocalAtual || "").trim().toUpperCase();
    const meuLocalNorm = (meuLocal || "").trim().toUpperCase();

    if (localProcessoNorm && meuLocalNorm && localProcessoNorm !== meuLocalNorm) {
        const aviso = document.createElement("div");
        aviso.className = "aviso-finalizado";
        aviso.title = `Processo já tramitado/encaminhado para: ${nomeLocalAtual}`;
        aviso.style.cssText = `
            position: absolute;
            right: 8px;
            top: 50%;
            transform: translateY(-50%);
            width: 20px;
            height: 20px;
            background-color: #ffc107;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #000;
            font-weight: bold;
            font-size: 12px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.2);
            z-index: 5;
            cursor: help;
        `;
        aviso.textContent = "!";

        if (window.getComputedStyle(taskEl).position === "static") {
            taskEl.style.position = "relative";
        }

        const contentEl = taskEl.querySelector(".task-content");
        if (contentEl) {
            contentEl.style.paddingRight = "24px";
        }

        taskEl.appendChild(aviso);
    }
}

async function verificarTramitesProcessos(forcarAtualizacao = false) {
    const meuLocal = await obterMeuLocalSalvo();

    // Se ainda não há local salvo em dadosPessoais, não assume nenhum setor fixo
    if (!meuLocal) {
        console.warn("[Kanban] Local do usuário ainda não encontrado em dadosPessoais. Aguardando captura.");
        return;
    }

    const taskElements = [...document.querySelectorAll(".task")];
    const agora = Date.now();
    const pendentesDeFetch = [];

    for (const taskEl of taskElements) {
        const processId = taskEl.dataset.processId;
        if (!processId || processId.startsWith("manual-")) continue;

        const cached = tramitesCache.get(processId);
        if (cached && !forcarAtualizacao) {
            aplicarAvisoTramite(taskEl, cached.nomeLocalAtual, meuLocal);

            if ((agora - cached.timestamp) <= CACHE_TTL_MS) {
                continue;
            }
        }

        pendentesDeFetch.push({ taskEl, processId });
    }

    if (pendentesDeFetch.length === 0) return;

    const CONCORRENCIA = 5;
    let indice = 0;

    async function worker() {
        while (indice < pendentesDeFetch.length) {
            const { taskEl, processId } = pendentesDeFetch[indice++];

            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 8000);

                const response = await fetch(
                `https://processodigital.praiagrande.sp.gov.br/Tramite/Historico/${processId}`,
                { signal: controller.signal }
            );
                clearTimeout(timeoutId);

                if (!response.ok) continue;

                const historicoJson = await response.json();
                if (Array.isArray(historicoJson) && historicoJson.length > 0) {
                    const nomeLocalAtual = (historicoJson[0].nomeLocalAtual || "").trim();

                    tramitesCache.set(processId, {
                        nomeLocalAtual,
                        timestamp: Date.now()
                    });

                    if (document.body.contains(taskEl)) {
                        aplicarAvisoTramite(taskEl, nomeLocalAtual, meuLocal);
                    }
                }
            } catch (error) {
                if (error.name !== "AbortError") {
                    console.error(`Erro ao consultar histórico do processo ${processId}:`, error);
                }
            }
        }
    }

    const workers = Array.from({ length: Math.min(CONCORRENCIA, pendentesDeFetch.length) }, () => worker());
    await Promise.all(workers);
}


let syncAssinadorEmAndamento = false;
let ultimoSyncAssinador = 0;
const SYNC_ASSINADOR_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutos

async function sincronizarAssinadoresNoKanban(forcar = false) {
    if (typeof AssinadorSync === "undefined") return;
    if (syncAssinadorEmAndamento) return;

    const agora = Date.now();
    if (!forcar && (agora - ultimoSyncAssinador) < SYNC_ASSINADOR_COOLDOWN_MS) return;

    syncAssinadorEmAndamento = true;
    ultimoSyncAssinador = agora;

    try {
        const { mudouAlgum, detalhes } = await AssinadorSync.syncTodosProcessosKanban();
        if (mudouAlgum) {
            for (const d of detalhes) {
                const numero =
                d.processNumber ||
                (d.processId ? getProcessNumberFor(d.processId, data) : null) ||
                d.processId ||
                "(Sem número)";

                await NotificationCenter.add({
                    type: "assinatura",
                    title: d.todasAssinadas ? "100% Assinado!" : "Assinatura detectada",
                    message: `${d.totalAtualizados} empresa(s) atualizada(s) no Assinador Digital.`,
                    processId: d.processId,
                    processNumber: numero
                });
            }
            const data = await getStorageData();

            const resumo = detalhes
            .map(d => {
                const numero =
                d.processNumber ||
                (d.processId ? getProcessNumberFor(d.processId, data) : null) ||
                d.processId ||
                "(Sem número)";

                return `Processo ${numero}: ${d.totalAtualizados} atualizada(s)${d.todasAssinadas ? " (100% assinado!)" : ""}`;
            })
            .join("<br>");

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    toast: true,
                    position: "bottom-end",
                    icon: "success",
                    title: "Assinador Digital atualizado!",
                    html: `<div class="small text-start">${resumo}</div>`,
                    showConfirmButton: false,
                    timer: 5000
                });
            }
        }
    } finally {
        syncAssinadorEmAndamento = false;
    }
}

async function init() {
  const data = await getStorageData();

  let predefinedTags = data.predefinedTags || [];
  predefinedTags = sortPredefinedTags(predefinedTags);

     //let predefined = data.predefinedTags || [];

  const predefined = predefinedTags.filter(tag => tag.showOnBoard === true);
  cachedBoards = predefined;
// Corrige tags que não possuem processId
  for (const [key, tag] of Object.entries(data.processTags || {})) {
      const lastDash = key.lastIndexOf("-");
      const pid = lastDash > 0 ? key.slice(0, lastDash) : key;
      if (!tag.processId) {
        tag.processId = pid;
        data.processTags[key] = tag;
    }
}




// Salva correção
await setStorageData({ processTags: data.processTags });

renderGuide(predefined);

     // 🔹 Garante que o primeiro board "Em análise" exista
const defaultBoardName = "Em análise";
if (view_board) {
    if (!predefined.some(b => b.name === defaultBoardName)) {
        predefined.unshift({
            name: defaultBoardName,
            color: "#0d6efd",
            showOnBoard: true
        });
    }
}

     // 🔹 Cria tasks a partir das tags existentes
const tasks = createTasks(data.processTags || {});

     // 🔹 Define board de cada processo conforme tags
const processData = data.processData || {};

    // define board de cada processo conforme tags
// Não recalcular o board pelas tags.
// Se o processo não tiver board ainda, assume o default.

// === CORREÇÃO DEFINITIVA PARA O BOARD ENTRAR CERTO ===
for (const task of tasks) {
    const processId = task.processId;

    if (!processData[processId]) {
        processData[processId] = {};
    }

    // Se já tem board salvo, respeita
    if (processData[processId].board) continue;//

    // Busca a tag mais recente do processo
    const tagEntry = Object.entries(data.processTags || {})
    .filter(([key, tag]) => tag?.processId === processId || key.startsWith(processId + "-"))
    .sort((a, b) => {
        const timeA = Number(a[0].slice(a[0].lastIndexOf("-") + 1)) || 0;
        const timeB = Number(b[0].slice(b[0].lastIndexOf("-") + 1)) || 0;
        return timeB - timeA;
    })[0];

    if (tagEntry) {
        const tagObj = tagEntry[1];
        processData[processId].board = tagObj.name || defaultBoardName;
    } else {
        // 🔥 ALTERAÇÃO AQUI:
        // Se view_board for false, não atribuímos "Em análise" como fallback
        processData[processId].board = view_board ? defaultBoardName : "Sem Board";
    }
}

 // 🔹 Atualiza storage local com possíveis ajustes
await setStorageData({
    processData
});

    // 🤖 Executa regras de estado (vencimentos, estagnação, movimentação automática e ordenação)
let automationResult = { movedAny: false, visualAlerts: {}, sortRules: [] };
if (typeof AutomationEngine !== "undefined") {
    automationResult = await AutomationEngine.runStateRules();
    if (automationResult.movedAny) {
        const refreshed = await getStorageData();
        Object.assign(processData, refreshed.processData || {});
    }
}

    // 🔹 Renderiza a interface uma única vez
renderBoards(predefined);
await renderTasks(tasks, processData, automationResult.visualAlerts);

    // Aplica regras de ordenação (A-Z, Vencimento, Tempo Parado) nas colunas configuradas
if (typeof AutomationEngine !== "undefined" && automationResult.sortRules?.length > 0) {
    AutomationEngine.applyBoardSorting(automationResult.sortRules, processData);
}

    // Oculta boards vazios configurados nas regras de automação
if (typeof AutomationEngine !== "undefined" && automationResult.hideEmptyBoards?.length > 0) {
    AutomationEngine.applyBoardVisibility(automationResult.hideEmptyBoards);
}

computeLoadForecast();
verificarTramitesProcessos();
sincronizarAssinadoresNoKanban();
enableAutoRefresh();
NotificationCenter.registrarPrazosVencidos(processData);
NotificationCenter.updateBadge();

}


function inject_scroll(){
  // Remove estilo anterior se você já tiver rodado o outro script
  document.getElementById("teste-scroll-horizontal")?.remove();

  // 1. Injeta o CSS (sem scroll-behavior: smooth, pois o JS fará a suavização)
  const style = document.createElement("style");
  style.id = "teste-scroll-horizontal";
  style.innerHTML = `
    html, body {
      height: 100vh !important;
      overflow-y: hidden !important;
      overflow-x: auto !important;
      margin: 0 !important;
      scroll-behavior: auto !important; 
    }
    body {
      display: flex !important;
      flex-direction: row !important;
      width: max-content !important;
    }
  `;
  document.head.appendChild(style);

  // --- CONFIGURAÇÕES DE VELOCIDADE E SUAVIDADE ---
  const MULTIPLICADOR = 2.5; // Quanto maior, mais longe ele anda por girada (ex: 2.0, 2.5, 3.0)
  const SUAVIDADE = 0.08;    // Entre 0.05 (bem suave/longo) e 0.20 (mais rápido/firme)

  let targetScroll = window.scrollX || document.documentElement.scrollLeft;
  let currentScroll = targetScroll;
  let isAnimating = false;

  function animarScroll() {
    // Calcula a distância restante até o alvo e move uma fração dela
    currentScroll += (targetScroll - currentScroll) * SUAVIDADE;

    document.documentElement.scrollLeft = currentScroll;
    document.body.scrollLeft = currentScroll;

    // Continua animando enquanto não chegar bem perto do alvo
    if (Math.abs(targetScroll - currentScroll) > 0.5) {
      requestAnimationFrame(animarScroll);
  } else {
      currentScroll = targetScroll;
      document.documentElement.scrollLeft = currentScroll;
      document.body.scrollLeft = currentScroll;
      isAnimating = false;
  }
}

  // 2. Intercepta a rodinha do mouse
window.addEventListener("wheel", (e) => {
    if (document.querySelector(".modal.show, .swal2-container")) return;

    if (e.deltaY !== 0) {
      e.preventDefault();

      // Calcula o limite máximo da largura da página
      const maxScroll = Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth
    ) - window.innerWidth;

      // Soma o movimento multiplicado e trava entre 0 e o limite máximo
      targetScroll += e.deltaY * MULTIPLICADOR;
      targetScroll = Math.max(0, Math.min(targetScroll, maxScroll));

      // Inicia o loop de animação se ainda não estiver rodando
      if (!isAnimating) {
        isAnimating = true;
        requestAnimationFrame(animarScroll);
    }
}
}, { passive: false });

console.log("✅ Scroll Horizontal turbinado e suave ativado!");
}


function extractSubKanbanStats(subData) {
  if (!subData || typeof subData !== "object") return { total: 0, done: 0 };

  let items = [];
  if (Array.isArray(subData)) {
    items = subData;
} else if (Array.isArray(subData.empresas)) {
    items = subData.empresas;
} else if (Array.isArray(subData.cards)) {
    items = subData.cards;
} else {
    // Caso seja um objeto indexado por ID/CNPJ
    items = Object.values(subData).filter(v => v && typeof v === "object" && !Array.isArray(v));
}

const total = items.length;
if (total === 0) return { total: 0, done: 0 };

const doneKeywords = ["assinado", "assinada", "concluido", "concluído", "finalizado", "finalizada", "ok", "entregue"];
const done = items.filter(item => {
    if (item.completed === true || item.assinado === true || item.concluido === true) return true;
    const statusText = String(item.status || item.board || item.coluna || item.etapa || "").toLowerCase();
    return doneKeywords.some(kw => statusText.includes(kw));
}).length;

return { total, done };
}


function getSubKanbanItemsList(subData) {
  if (!subData || typeof subData !== "object") return [];

  let rawItems = [];
  if (Array.isArray(subData)) {
    rawItems = subData;
} else if (Array.isArray(subData.empresas)) {
    rawItems = subData.empresas;
} else if (Array.isArray(subData.cards)) {
    rawItems = subData.cards;
} else {
    rawItems = Object.entries(subData)
    .filter(([, v]) => v && typeof v === "object" && !Array.isArray(v))
    .map(([key, v]) => ({ _key: key, ...v }));
}

const doneKeywords = ["assinado", "assinada", "concluido", "concluído", "finalizado", "finalizada", "ok", "entregue"];
const dateOrNumRegex = /^(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2}|\d+([.,/-]\d+)*)$/;

return rawItems.map(item => {
    // 1. Tenta chaves conhecidas de nome/razão social
    let name = item.nome || item.empresa || item.nomeEmpresa || item.fornecedor ||
    item.razaoSocial || item.razao_social || item.title || item.name;

    // 2. Fallback inteligente: ignora chaves técnicas, e-mails, datas e números
    if (!name) {
      const ignoredKeys = new Set([
        "_key", "id", "status", "board", "coluna", "etapa", "color", "cor",
        "cnpj", "documento", "email", "e_mail", "mail", "telefone", "contato",
        "data", "dataAssinatura", "assinadoEm", "createdAt", "updatedAt",
        "observacao", "obs", "descricao"
    ]);
      for (const [k, v] of Object.entries(item)) {
        const val = typeof v === "string" ? v.trim() : "";
        if (
          !ignoredKeys.has(k) &&
          !k.toLowerCase().includes("data") &&
          !k.toLowerCase().includes("date") &&
          val.length > 1 &&
          !val.includes("@") &&
          !val.startsWith("#") &&
          !val.startsWith("emp_") &&
          !dateOrNumRegex.test(val)
      ) {
          name = val;
          break;
      }
  }
}

if (!name) name = item._key || "Empresa sem nome";

const status = item.status || item.board || item.coluna || item.etapa || (item.assinado || item.completed ? "Concluído" : "Pendente");
const cnpj = item.cnpj || item.documento || "";
const email = item.email || item.e_mail || item.mail || "";
const dataAssinatura = item.dataAssinatura || item.assinadoEm || item.data || "";
const obs = item.observacao || item.obs || item.descricao || "";

    // Junta CNPJ, e-mail, data de assinatura e observação para o subtítulo no modal
const extraInfo = [
  cnpj,
  email,
  dataAssinatura ? `Assinado em: ${dataAssinatura}` : "",
  obs
].filter(Boolean).join(" • ");

const isDone = item.completed === true ||
item.assinado === true ||
item.concluido === true ||
doneKeywords.some(kw => String(status).toLowerCase().includes(kw));

return { name, status, extraInfo, isDone };
});
}

async function renderSubKanbanInModal(processId) {
  const rowEl = document.getElementById("modalSubKanbanRow");
  const counterEl = document.getElementById("modalSubKanbanCounter");
  const progressEl = document.getElementById("modalSubKanbanProgress");
  const progressContainerEl = progressEl?.parentElement;
  const listEl = document.getElementById("modalSubKanbanList");

  if (!rowEl || !listEl) return;

  const { subKanbanAll, showModalCompanies } = await new Promise(resolve => {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.get(["subKanbanData", "kanbanDisplaySettings"], res => {
        const display = res.kanbanDisplaySettings || {};
        resolve({
          subKanbanAll: res.subKanbanData || {},
          showModalCompanies: display.showModalCompanies !== false
      });
    });
  } else {
      resolve({ subKanbanAll: {}, showModalCompanies: true });
  }
});

  const items = getSubKanbanItemsList(subKanbanAll[processId]);

  if (items.length === 0) {
    rowEl.classList.add("d-none");
    return;
}

rowEl.classList.remove("d-none");

const doneCount = items.filter(i => i.isDone).length;
const totalCount = items.length;
const pct = Math.round((doneCount / totalCount) * 100);
const isComplete = doneCount === totalCount;

  // Barra de progresso e contador sempre aparecem no modal quando há empresas
counterEl.textContent = `${doneCount}/${totalCount} (${pct}%)`;
counterEl.className = `badge border fw-semibold ${isComplete ? "bg-success-subtle text-success border-success" : "bg-primary-subtle text-primary border-primary"}`;

progressEl.style.width = `${pct}%`;
progressEl.className = `progress-bar ${isComplete ? "bg-success" : "bg-primary"}`;

  // Controla apenas a exibição da lista de empresas conforme o switch
if (!showModalCompanies) {
    listEl.classList.add("d-none");
    if (progressContainerEl) progressContainerEl.classList.remove("mb-3");
    return;
}

listEl.classList.remove("d-none");
if (progressContainerEl) progressContainerEl.classList.add("mb-3");

  // Ordena: pendentes primeiro (para destacar o que falta), depois alfabética
items.sort((a, b) => {
    if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
    return a.name.localeCompare(b.name, "pt-BR");
});

listEl.innerHTML = items.map(emp => `
    <div class="list-group-item py-2 px-3 d-flex justify-content-between align-items-center gap-2 bg-transparent">
      <div class="text-truncate">
        <div class="fw-semibold small text-dark text-truncate">
          <i class="fa-solid ${emp.isDone ? "fa-circle-check text-success" : "fa-clock text-warning"} me-1"></i>
          ${emp.name}
        </div>
    ${emp.extraInfo ? `
          <div class="text-muted text-truncate" style="font-size: 0.72rem;">
            ${emp.extraInfo}
          </div>
        ` : ""}
      </div>
      <span class="badge rounded-pill ${emp.isDone ? "bg-success-subtle text-success border border-success" : "bg-transparent text-secondary border"} fw-medium" style="font-size: 0.7rem;">
        ${emp.status}
      </span>
    </div>
    `).join("");
}


// =========================================================================
// CENTRAL DE NOTIFICAÇÕES (LOG DO SISTEMA)
// =========================================================================
const NotificationCenter = {
    STORAGE_KEY: "kanbanNotificationsLog",
    MAX_ITEMS: 150,
    currentFilter: "all",

    async getAll() {
        return new Promise(resolve => {
            if (typeof chrome !== "undefined" && chrome.storage?.local) {
                chrome.storage.local.get([this.STORAGE_KEY], res => {
                    resolve(Array.isArray(res[this.STORAGE_KEY]) ? res[this.STORAGE_KEY] : []);
                });
            } else {
                resolve([]);
            }
        });
    },

    async saveAll(list) {
        return new Promise(resolve => {
            if (typeof chrome !== "undefined" && chrome.storage?.local) {
                chrome.storage.local.set({ [this.STORAGE_KEY]: list }, resolve);
            } else {
                resolve();
            }
        });
    },

    /**
     * Registra uma nova notificação no log.
     * @param {Object} param0
     * @param {"prazo"|"automacao"|"assinatura"|"sistema"} param0.type
     * @param {string} param0.title
     * @param {string} param0.message
     * @param {string} [param0.processId]
     * @param {string} [param0.processNumber]
     * @param {string} [param0.dedupeKey] Evita repetir a mesma notificação
     */
    async add({ type = "sistema", title, message, processId = null, processNumber = null, dedupeKey = null }) {
        const list = await this.getAll();

        if (dedupeKey && list.some(item => item.dedupeKey === dedupeKey)) {
            return;
        }

        const entry = {
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type,
            title,
            message,
            processId,
            processNumber,
            dedupeKey,
            read: false,
            timestamp: Date.now()
        };

        list.unshift(entry);
        if (list.length > this.MAX_ITEMS) list.length = this.MAX_ITEMS;

        await this.saveAll(list);
        await this.updateBadge();
    },

    async updateBadge() {
        const list = await this.getAll();
        const unread = list.filter(i => !i.read).length;
        const badge = document.getElementById("notificationsBadge");
        const totalLabel = document.getElementById("notificationsTotalLabel");

        if (totalLabel) totalLabel.textContent = list.length;
        if (!badge) return;

        if (unread > 0) {
            badge.textContent = unread > 99 ? "99+" : unread;
            badge.classList.remove("d-none");
        } else {
            badge.classList.add("d-none");
        }
    },

    async markAllAsRead() {
        const list = await this.getAll();
        let changed = false;
        for (const item of list) {
            if (!item.read) {
                item.read = true;
                changed = true;
            }
        }
        if (changed) await this.saveAll(list);
        await this.updateBadge();
    },

    async clearAll() {
        await this.saveAll([]);
        await this.updateBadge();
        await this.render();
    },

    getMeta(type) {
        const map = {
            prazo: { icon: "fa-calendar-xmark", badge: "bg-danger-subtle text-danger border-danger-subtle", label: "Prazo" },
            automacao: { icon: "fa-robot", badge: "bg-warning-subtle text-warning-emphasis border-warning-subtle", label: "Automação" },
            assinatura: { icon: "fa-file-signature", badge: "bg-success-subtle text-success border-success-subtle", label: "Assinatura" },
            sistema: { icon: "fa-circle-info", badge: "bg-primary-subtle text-primary border-primary-subtle", label: "Sistema" }
        };
        return map[type] || map.sistema;
    },

    async render() {
        const container = document.getElementById("notificationsListContainer");
        if (!container) return;

        const all = await this.getAll();
        const filtered = this.currentFilter === "all"
        ? all
        : all.filter(i => i.type === this.currentFilter);

        if (filtered.length === 0) {
            container.innerHTML = `
            <div class="text-center text-muted py-5 small">
                <i class="fa-regular fa-bell-slash fs-4 d-block mb-2 opacity-50"></i>
                Nenhuma notificação nesta categoria.
            </div>
            `;
            return;
        }

    // 👇 1. ADICIONADO: carrega os dados para resolver o número real do processo
        const data = await getStorageData();

        container.innerHTML = filtered.map(item => {
            const meta = this.getMeta(item.type);
            const dataStr = new Date(item.timestamp).toLocaleString("pt-BR");

        // 👇 2. ALTERADO: se estiver vazio ou igual ao ID, busca o número real nas tags/processData
            let numeroExibicao = item.processNumber;
            if (!numeroExibicao || numeroExibicao === item.processId) {
                const resolved = item.processId ? getProcessNumberFor(item.processId, data) : null;
                numeroExibicao = resolved || item.processNumber || "";
            }

            const procBadge = numeroExibicao
            ? `<span class="badge bg-light text-dark border font-monospace ms-1">${numeroExibicao}</span>`
            : "";

            return `
            <div class="bg-white border rounded-3 p-3 d-flex gap-3 align-items-start shadow-sm ${item.read ? "opacity-75" : "border-primary-subtle"}">
                <div class="badge ${meta.badge} border p-2 rounded-2 flex-shrink-0">
                    <i class="fa-solid ${meta.icon} fa-fw"></i>
                </div>
                <div class="flex-grow-1 min-w-0">
                    <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap mb-1">
                        <div class="fw-bold small text-dark">
                            ${item.title} ${procBadge}
                        </div>
                        <span class="text-muted" style="font-size: 0.72rem;">${dataStr}</span>
                    </div>
                    <div class="text-secondary small" style="line-height: 1.35;">${item.message}</div>
                </div>
            </div>
            `;
        }).join("");
    },

    async registrarPrazosVencidos(processData) {
        const data = await getStorageData();
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const hojeKey = hoje.toISOString().slice(0, 10);

        for (const [processId, proc] of Object.entries(processData || {})) {
            if (!proc?.dataPrazo) continue;
            const parts = String(proc.dataPrazo).split("-").map(Number);
            if (parts.length !== 3) continue;

            const venc = new Date(parts[0], parts[1] - 1, parts[2]);
            venc.setHours(0, 0, 0, 0);

            if (venc.getTime() < hoje.getTime()) {
                const diasAtraso = Math.round((hoje.getTime() - venc.getTime()) / (1000 * 60 * 60 * 24));
                const dataBr = `${String(parts[2]).padStart(2, "0")}/${String(parts[1]).padStart(2, "0")}/${parts[0]}`;
                const num = getProcessNumberFor(processId, data) || proc.processNumber || "(Sem número)";

                await this.add({
                    type: "prazo",
                    title: "Prazo vencido",
                    message: `Venceu em <strong>${dataBr}</strong> (${diasAtraso} dia(s) de atraso) no board <strong>${proc.board || "Em análise"}</strong>.`,
                    processId,
                    processNumber: num,
                    dedupeKey: `prazo-${processId}-${hojeKey}`
                });
            }
        }
    }
};

// Eventos do Sino e do Modal de Notificações
document.getElementById("openNotificationsBtn")?.addEventListener("click", async () => {
    const hubModalEl = document.getElementById("settingsHubModal");
    const notifModalEl = document.getElementById("notificationsModal");

    if (hubModalEl) {
        bootstrap.Modal.getInstance(hubModalEl)?.hide();
    }

    await NotificationCenter.render();
    await NotificationCenter.markAllAsRead();
    bootstrap.Modal.getOrCreateInstance(notifModalEl).show();
});

document.getElementById("clearNotificationsBtn")?.addEventListener("click", async () => {
    await NotificationCenter.clearAll();
});

document.getElementById("notificationsFilterBar")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-filter]");
    if (!btn) return;

    document.querySelectorAll("#notificationsFilterBar button").forEach(b => {
        b.classList.remove("btn-dark", "active");
        b.classList.add("btn-outline-secondary");
    });
    btn.classList.remove("btn-outline-secondary");
    btn.classList.add("btn-dark", "active");

    NotificationCenter.currentFilter = btn.dataset.filter;
    await NotificationCenter.render();
});


// kanban.js

function enableAutoRefresh() {
  // 🔒 Garante que o listener seja anexado APENAS UMA VEZ
  if (autoRefreshListenerAttached) return;
  autoRefreshListenerAttached = true;

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.onChanged.addListener(async (changes, areaName) => {
        if (changes.dadosPessoais) {
            verificarTramitesProcessos(false);
        }
        if (areaName !== "local") return;

      // Ignora se nenhuma chave relevante dos cards mudou
        if (!changes.processTags && !changes.processData && !changes.predefinedTags && !changes.subKanbanData) {
            return;
        }

        const modalEl = document.getElementById("taskModal");
        const isModalOpen = modalEl && modalEl.classList.contains("show") && currentTask;

        if (isModalOpen && (changes.processTags || changes.subKanbanData)) {
            renderTagsInsideModal(currentTask.processId, currentTask.processNumber, currentTask.type);
            renderHistory(currentTask.processId);
            renderBoardTime(currentTask.processId);
            renderSubKanbanInModal(currentTask.processId);
        }
      // 🔥 SINCRONIZAÇÃO TAG → BOARD
        if (changes.processTags) {
            const data = await getStorageData();
            let boardUpdated = false;

            for (const [fullKey, tag] of Object.entries(data.processTags || {})) {
              const lastDash = fullKey.lastIndexOf("-");
              const processId = tag.processId || (lastDash > 0 ? fullKey.slice(0, lastDash) : fullKey);
              if (!tag.isBoardTag) continue;

              const boardObj = (data.predefinedTags || []).find(b => b.name === tag.name);
              if (!boardObj) continue;

              if (!data.processData[processId]) {
                data.processData[processId] = {};
            }

            if (data.processData[processId].board === boardObj.name) continue;

            data.processData[processId].board = boardObj.name;
            data.processData[processId].enteredBoardAt = Date.now();
            data.processData[processId].lastMove = Date.now();

            if (!data.processData[processId].history) {
                data.processData[processId].history = [];
            }

            data.processData[processId].history.push({
                date: Date.now(),
                action: `Board atualizado automaticamente para '${boardObj.name}' devido à tag.`
            });
            boardUpdated = true;
            NotificationCenter.add({
                type: "sistema",
                title: "Board sincronizado pela Tag",
                message: `Card movido automaticamente para <strong>${boardObj.name}</strong>.`,
                processId,
                processNumber: tag.processNumber || processId
            });
        }

        if (boardUpdated) {
          await setStorageData({ processData: data.processData });
      }
  }

      // 🔄 Atualização automática do Kanban (com trava)
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    await init();
} finally {
    setTimeout(() => (isRefreshing = false), 300);
}
});
} else {
    setInterval(async () => {
      if (isRefreshing) return;
      isRefreshing = true;
      try {
        await init();
    } finally {
        isRefreshing = false;
    }
}, 1500);
}
}



// Inicializa o componente unificado no modal do Kanban
const kanbanTagsManager = initQuickTagsManager('kanbanQuickTagsContainer', {
  maxHeight: '360px',
  onUpdate: async () => {
    await init(); // Recarrega colunas e guia lateral do Kanban imediatamente
}
});

document.getElementById('quickTagsModal')?.addEventListener('show.bs.modal', () => {
  kanbanTagsManager?.reload();
});





inject_scroll();
enableAutoRefresh();
init();