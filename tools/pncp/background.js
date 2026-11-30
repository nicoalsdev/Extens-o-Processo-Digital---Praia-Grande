import { obterPregoesPorAno } from './pncp-service.js';

const ANO_ATUAL = new Date().getFullYear();
const ANOS_PREFETCH = [String(ANO_ATUAL), String(ANO_ATUAL - 1)];

// Abre a interface completa em uma nova aba ao clicar no ícone da extensão
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});

// Pré-carrega os pregões ao instalar ou iniciar o navegador
async function executarPreCarregamento() {
  console.log(`[PNCP Extension] Iniciando pré-carregamento: ${ANOS_PREFETCH.join(', ')}`);
  for (const ano of ANOS_PREFETCH) {
    try {
      await obterPregoesPorAno(ano, false);
    } catch (err) {
      console.warn(`[PNCP Extension] Falha no pré-carregamento de ${ano}:`, err.message);
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('atualizarCachePNCP', { periodInMinutes: 360 });
  executarPreCarregamento();
});

chrome.runtime.onStartup.addListener(() => {
  executarPreCarregamento();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'atualizarCachePNCP') {
    executarPreCarregamento();
  }
});
