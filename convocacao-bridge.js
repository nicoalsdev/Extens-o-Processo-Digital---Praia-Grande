/**
 * ConvocacaoBridge - Ponte compartilhada para chrome.storage.local (Manifest V3)
 *
 * Fornece acesso unificado às chaves:
 * - convocacoesData: emails gerais (convocações)
 * - subKanbanData: dados do sub-kanban de empresas por processo
 * - processData: dados de processos do Kanban principal (prazos, histórico, etc)
 *
 * Inclui:
 * - Migração automática de localStorage (emailsGerais) → chrome.storage.local
 * - Cálculo de dias úteis com feriados (cache gpd_calendario_feriados_*)
 * - Prorrogação de processos com atualização sincronizada
 */

const ConvocacaoBridge = (function () {
  "use strict";

  // ============================================================
  // CONSTANTES E CHAVES DE STORAGE
  // ============================================================
  const STORAGE_KEYS = {
    CONVOCACOES: "convocacoesData",
    SUB_KANBAN: "subKanbanData",
    PROCESS_DATA: "processData",
    FERIADOS_CACHE: "gpd_calendario_feriados_cache_v1",
    FERIADOS_MUNICIPAIS: "gpd_calendario_feriados_municipais_v1",
    LEGACY_EMAILS: "emailsGerais", // localStorage antigo
    CONVOCACAO_UNICA_TEMP: "convocacaoUnicaTemp", // Para modo único de convocacao_individual
  };

  // ============================================================
  // HELPERS DE STORAGE (chrome.storage.local com Promise)
  // ============================================================
  function isExtensionEnv() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  function storageGet(keys) {
    if (isExtensionEnv()) {
      return new Promise((resolve) => {
        chrome.storage.local.get(keys, resolve);
      });
    }
    // Fallback para desenvolvimento sem extensão
    const mock = {};
    keys.forEach((k) => {
      try {
        mock[k] = JSON.parse(localStorage.getItem(k) || "null");
      } catch {
        mock[k] = null;
      }
    });
    return Promise.resolve(mock);
  }

  function storageSet(data) {
    if (isExtensionEnv()) {
      return new Promise((resolve) => {
        chrome.storage.local.set(data, resolve);
      });
    }
    Object.entries(data).forEach(([k, v]) => {
      localStorage.setItem(k, JSON.stringify(v));
    });
    return Promise.resolve();
  }

  // ============================================================
  // MIGRAÇÃO LOCALSTORAGE → CHROME.STORAGE.LOCAL
  // ============================================================
  async function migrarLocalStorageSeNecessario() {
    try {
      // Verifica se já existe dados no chrome.storage.local
      const existing = await storageGet([STORAGE_KEYS.CONVOCACOES]);
      if (existing[STORAGE_KEYS.CONVOCACOES] && Array.isArray(existing[STORAGE_KEYS.CONVOCACOES]) && existing[STORAGE_KEYS.CONVOCACOES].length > 0) {
        console.log("[ConvocacaoBridge] Migração não necessária: convocacoesData já populado.");
        return { migrated: false, reason: "already_populated" };
      }

      // Tenta ler do localStorage legado
      const legacyRaw = localStorage.getItem(STORAGE_KEYS.LEGACY_EMAILS);
      if (!legacyRaw) {
        console.log("[ConvocacaoBridge] Nenhum dado legado encontrado em localStorage.");
        return { migrated: false, reason: "no_legacy_data" };
      }

      let legacyData;
      try {
        legacyData = JSON.parse(legacyRaw);
      } catch (e) {
        console.error("[ConvocacaoBridge] Erro ao parsear localStorage legado:", e);
        return { migrated: false, reason: "parse_error", error: e.message };
      }

      if (!Array.isArray(legacyData) || legacyData.length === 0) {
        console.log("[ConvocacaoBridge] Dados legados vazios ou inválidos.");
        return { migrated: false, reason: "empty_legacy" };
      }

      // Normaliza os dados legados para o formato esperado
      const normalized = legacyData.map((item, index) => ({
        id: item.id || Date.now() + index,
        objeto_termo: item.objeto_termo || "",
        modalidade_licitacao: item.modalidade_licitacao || "",
        numero_processo: item.numero_processo || "",
        data_inicio: item.data_inicio || "",
        data_fim: item.data_fim || item.data_fim_automatica || "",
        data_inicio_formatada: item.data_inicio_formatada || "",
        data_fim_formatada: item.data_fim_formatada || "",
        numeroDiasUteis: item.numeroDiasUteis || 5,
        prorrogado: !!item.prorrogado,
        // Campos extras para compatibilidade
        data_fim_automatica: item.data_fim_automatica || "",
        data_fim_manual: item.data_fim_manual || "",
      }));

      await storageSet({ [STORAGE_KEYS.CONVOCACOES]: normalized });
      console.log(`[ConvocacaoBridge] ✅ Migração concluída: ${normalized.length} convocações migradas.`);

      // Opcional: limpar localStorage após migração bem-sucedida
      // localStorage.removeItem(STORAGE_KEYS.LEGACY_EMAILS);

      return { migrated: true, count: normalized.length };
    } catch (err) {
      console.error("[ConvocacaoBridge] Erro durante migração:", err);
      return { migrated: false, reason: "exception", error: err.message };
    }
  }

  // ============================================================
  // FERIADOS - LEITURA E PROCESSAMENTO DO CACHE
  // ============================================================
  let _feriadosCache = null;
  let _feriadosCachePromise = null;

  function extrairDatasFeriados(obj) {
    const datas = [];
    if (!obj || typeof obj !== "object") return datas;

    if (Array.isArray(obj)) {
      obj.forEach((item) => datas.push(...extrairDatasFeriados(item)));
      return datas;
    }

    if (obj.date || obj.data) {
      datas.push(obj);
    } else {
      Object.values(obj).forEach((val) => {
        if (typeof val === "object" && val !== null) {
          datas.push(...extrairDatasFeriados(val));
        }
      });
    }
    return datas;
  }

  function processarFeriadosBrutos(dadosBrutos) {
    let obj = dadosBrutos;
    if (typeof dadosBrutos === "string") {
      try {
        obj = JSON.parse(dadosBrutos);
      } catch {
        return [];
      }
    }

    const eventosEncontrados = extrairDatasFeriados(obj);
    return eventosEncontrados
      .map((item) => {
        let dataStr = item.date || item.data;
        if (typeof dataStr === "string" && dataStr.length >= 10) {
          dataStr = dataStr.substring(0, 10); // YYYY-MM-DD
        } else {
          return null;
        }

        const jsonStr = JSON.stringify(item)
          .toLowerCase()
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "");
        const isPF = jsonStr.includes("facultativo");
        const isFeriado = jsonStr.includes("feriado") || !isPF;

        return { data: dataStr, isPF, isFeriado };
      })
      .filter((d) => d !== null);
  }

  async function carregarFeriadosDoStorage() {
    if (_feriadosCache) return _feriadosCache;

    if (_feriadosCachePromise) return _feriadosCachePromise;

    _feriadosCachePromise = (async () => {
      try {
        const result = await storageGet([STORAGE_KEYS.FERIADOS_CACHE, STORAGE_KEYS.FERIADOS_MUNICIPAIS]);
        const estFed = processarFeriadosBrutos(result[STORAGE_KEYS.FERIADOS_CACHE]);
        const mun = processarFeriadosBrutos(result[STORAGE_KEYS.FERIADOS_MUNICIPAIS]);
        _feriadosCache = [...estFed, ...mun];
        console.log(`[ConvocacaoBridge] Feriados carregados: ${_feriadosCache.length} (${estFed.length} est/fed + ${mun.length} municipais)`);
        return _feriadosCache;
      } catch (err) {
        console.error("[ConvocacaoBridge] Erro ao carregar feriados:", err);
        _feriadosCache = [];
        return _feriadosCache;
      }
    })();

    return _feriadosCachePromise;
  }

  function limparCacheFeriados() {
    _feriadosCache = null;
    _feriadosCachePromise = null;
  }

  // ============================================================
  // UTILITÁRIOS DE DATA
  // ============================================================
  function parseISO(dataISO) {
    // Aceita YYYY-MM-DD ou DD/MM/YYYY
    if (!dataISO) return null;
    const parts = dataISO.includes("/") ? dataISO.split("/") : dataISO.split("-");
    if (parts.length !== 3) return null;

    if (dataISO.includes("/")) {
      // DD/MM/YYYY
      const dia = parseInt(parts[0], 10);
      const mes = parseInt(parts[1], 10) - 1;
      const ano = parseInt(parts[2], 10);
      return new Date(ano, mes, dia, 12, 0, 0);
    } else {
      // YYYY-MM-DD
      const ano = parseInt(parts[0], 10);
      const mes = parseInt(parts[1], 10) - 1;
      const dia = parseInt(parts[2], 10);
      return new Date(ano, mes, dia, 12, 0, 0);
    }
  }

  function formatISO(data) {
    const z = (n) => (n < 10 ? "0" : "") + n;
    return `${data.getFullYear()}-${z(data.getMonth() + 1)}-${z(data.getDate())}`;
  }

  function formatBR(data) {
    const z = (n) => (n < 10 ? "0" : "") + n;
    return `${z(data.getDate())}/${z(data.getMonth() + 1)}/${data.getFullYear()}`;
  }

  // ============================================================
  // CÁLCULO DE DIAS ÚTEIS (CORE)
  // ============================================================
  async function contarDiasUteis(inicioISO, fimISO, feriadosExternos = null) {
    const feriados = feriadosExternos || await carregarFeriadosDoStorage();
    const inicio = parseISO(inicioISO);
    const fim = parseISO(fimISO);

    if (!inicio || !fim || inicio >= fim) return 0;

    let dataAtual = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate(), 12, 0, 0);
    const dataFim = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate(), 12, 0, 0);
    let diasUteis = 0;

    // Contagem inicia no dia seguinte à data de início
    dataAtual.setDate(dataAtual.getDate() + 1);

    while (dataAtual <= dataFim) {
      const diaSemana = dataAtual.getDay();
      const isoDate = formatISO(dataAtual);
      const isFeriado = feriados.some((f) => f.data === isoDate);

      if (diaSemana !== 0 && diaSemana !== 6 && !isFeriado) {
        diasUteis++;
      }
      dataAtual.setDate(dataAtual.getDate() + 1);
    }

    return Math.max(diasUteis, 0);
  }

  async function adicionarDiasUteis(dataBaseISO, qtdDias) {
    if (qtdDias <= 0) return dataBaseISO;

    const feriados = await carregarFeriadosDoStorage();
    let dataAtual = parseISO(dataBaseISO);

    if (!dataAtual) return dataBaseISO;

    dataAtual = new Date(dataAtual.getFullYear(), dataAtual.getMonth(), dataAtual.getDate(), 12, 0, 0);
    let adicionados = 0;

    while (adicionados < qtdDias) {
      dataAtual.setDate(dataAtual.getDate() + 1);
      const diaSemana = dataAtual.getDay();
      const isoDate = formatISO(dataAtual);
      const isFeriado = feriados.some((f) => f.data === isoDate);

      if (diaSemana !== 0 && diaSemana !== 6 && !isFeriado) {
        adicionados++;
      }
    }

    return formatISO(dataAtual);
  }

  // ============================================================
  // API PÚBLICA - CONVOCACOES DATA
  // ============================================================
  async function getConvocacoesData(processId = null) {
    await migrarLocalStorageSeNecessario();
    const result = await storageGet([STORAGE_KEYS.CONVOCACOES]);
    const all = result[STORAGE_KEYS.CONVOCACOES] || [];
    if (processId) {
      // Se for objeto chaveado por processId
      if (all && typeof all === 'object' && !Array.isArray(all)) {
        return all[processId] || null;
      }
      // Se for array, procurar por numero_processo ou id
      return all.find(c => c.numero_processo === processId || String(c.id) === String(processId)) || null;
    }
    return all;
  }

  async function setConvocacoesData(processId, data) {
    const result = await storageGet([STORAGE_KEYS.CONVOCACOES]);
    let all = result[STORAGE_KEYS.CONVOCACOES] || {};

    // Se não existe ou é array, converter para objeto chaveado por processId
    if (Array.isArray(all)) {
      const newObj = {};
      all.forEach(item => {
        const key = item.numero_processo || item.id;
        if (key) newObj[key] = item;
      });
      all = newObj;
    }

    all[processId] = data;
    await storageSet({ [STORAGE_KEYS.CONVOCACOES]: all });
  }

  // Convocação Única Temporária (para modo único do convocacao_individual)
  async function getConvocacaoUnicaTemp() {
    const result = await storageGet([STORAGE_KEYS.CONVOCACAO_UNICA_TEMP]);
    return result[STORAGE_KEYS.CONVOCACAO_UNICA_TEMP] || null;
  }

  async function setConvocacaoUnicaTemp(data) {
    await storageSet({ [STORAGE_KEYS.CONVOCACAO_UNICA_TEMP]: data });
  }

  async function clearConvocacaoUnicaTemp() {
    await storageSet({ [STORAGE_KEYS.CONVOCACAO_UNICA_TEMP]: null });
  }

  // Helper: get all convocacoes as flat array (for legacy compatibility)
  async function _getAllConvocacoesFlat() {
    const all = await getConvocacoesData();
    if (Array.isArray(all)) return all;
    if (all && typeof all === 'object') {
      return Object.values(all).flatMap(v => Array.isArray(v) ? v : [v]);
    }
    return [];
  }

  async function _setAllConvocacoesFromFlat(flatArray) {
    // Convert flat array to keyed object by processId/numero_processo
    const keyed = {};
    flatArray.forEach(item => {
      const key = item.numero_processo || item.id;
      if (key) keyed[key] = item;
    });
    await storageSet({ [STORAGE_KEYS.CONVOCACOES]: keyed });
  }

  async function getConvocacaoById(id) {
    const all = await _getAllConvocacoesFlat();
    return all.find((c) => c.id === id) || null;
  }

  async function updateConvocacao(id, updates) {
    const all = await _getAllConvocacoesFlat();
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error(`Convocação ${id} não encontrada`);
    all[idx] = { ...all[idx], ...updates };
    await _setAllConvocacoesFromFlat(all);
    return all[idx];
  }

  async function addConvocacao(data) {
    const all = await _getAllConvocacoesFlat();
    const novo = {
      id: Date.now(),
      ...data,
      prorrogado: false,
      numeroDiasUteis: data.numeroDiasUteis || 5,
    };
    all.push(novo);
    await _setAllConvocacoesFromFlat(all);
    return novo;
  }

  async function deleteConvocacao(id) {
    const all = await _getAllConvocacoesFlat();
    const filtered = all.filter((c) => c.id !== id);
    await _setAllConvocacoesFromFlat(filtered);
  }

  // ============================================================
  // API PÚBLICA - SUB KANBAN DATA
  // ============================================================
  async function getSubKanbanData(processId = null) {
    const result = await storageGet([STORAGE_KEYS.SUB_KANBAN]);
    const all = result[STORAGE_KEYS.SUB_KANBAN] || {};
    if (processId) return all[processId] || {};
    return all;
  }

  async function setSubKanbanData(processId, data) {
    const result = await storageGet([STORAGE_KEYS.SUB_KANBAN]);
    const all = result[STORAGE_KEYS.SUB_KANBAN] || {};
    all[processId] = data;
    await storageSet({ [STORAGE_KEYS.SUB_KANBAN]: all });
  }

  async function updateSubKanbanEmpresa(processId, empresaId, updates) {
    const subData = await getSubKanbanData(processId);
    if (!subData[empresaId]) throw new Error(`Empresa ${empresaId} não encontrada no sub-kanban ${processId}`);
    subData[empresaId] = { ...subData[empresaId], ...updates };
    await setSubKanbanData(processId, subData);
    return subData[empresaId];
  }

  async function deleteSubKanbanEmpresa(processId, empresaId) {
    const subData = await getSubKanbanData(processId);
    delete subData[empresaId];
    await setSubKanbanData(processId, subData);
  }

  // ============================================================
  // API PÚBLICA - PROCESS DATA (KANBAN PRINCIPAL)
  // ============================================================
  async function getProcessData(processId = null) {
    const result = await storageGet([STORAGE_KEYS.PROCESS_DATA]);
    const all = result[STORAGE_KEYS.PROCESS_DATA] || {};
    if (processId) return all[processId] || null;
    return all;
  }

  async function setProcessData(processId, data) {
    const result = await storageGet([STORAGE_KEYS.PROCESS_DATA]);
    const all = result[STORAGE_KEYS.PROCESS_DATA] || {};
    all[processId] = { ...all[processId], ...data };
    await storageSet({ [STORAGE_KEYS.PROCESS_DATA]: all });
    return all[processId];
  }

  async function updateProcessData(processId, updates) {
    return setProcessData(processId, updates);
  }

  // ============================================================
  // PRORROGAÇÃO DE PROCESSO (FUNCIONALIDADE CENTRAL)
  // ============================================================
  /**
   * Prorroga um processo adicionando dias úteis à data de fim
   *
   * @param {string|number} processId - ID do processo
   * @param {number} diasUteis - Quantidade de dias úteis a adicionar (padrão: 5)
   * @returns {Promise<Object>} Resultado da operação com dados atualizados
   */
  async function prorrogarProcesso(processId, diasUteis = 5) {
    try {
      // 1. Carrega dados atuais de ambas as fontes
      const [convocacao, processData] = await Promise.all([
        getConvocacoesData(processId), // Nova API keyed by processId
        getProcessData(processId),
      ]);

      // 2. Se não achou por processId direto, tenta buscar por numero_processo no legacy
      let convocacaoEncontrada = convocacao;
      if (!convocacaoEncontrada && processData?.processNumber) {
        const allLegacy = await _getAllConvocacoesFlat();
        convocacaoEncontrada = allLegacy.find((c) => c.numero_processo === processData.processNumber);
      }

      // 3. Atualiza convocacoesData (se existir)
      let convocacaoAtualizada = null;
      if (convocacaoEncontrada) {
        const dataFimAtual = convocacaoEncontrada.data_fim || convocacaoEncontrada.data_fim_automatica;
        if (dataFimAtual) {
          const novaDataFimISO = await adicionarDiasUteis(dataFimAtual, diasUteis);
          const novaDataFimBR = formatBR(parseISO(novaDataFimISO));
          const novoNumeroDiasUteis = (convocacaoEncontrada.numeroDiasUteis || 5) + diasUteis;

          // Usar updateConvocacao se tem id numérico, senão setConvocacoesData direto
          if (convocacaoEncontrada.id && typeof convocacaoEncontrada.id === 'number') {
            convocacaoAtualizada = await updateConvocacao(convocacaoEncontrada.id, {
              data_fim: novaDataFimISO,
              data_fim_automatica: novaDataFimISO,
              data_fim_formatada: novaDataFimBR,
              numeroDiasUteis: novoNumeroDiasUteis,
              prorrogado: true,
            });
          } else {
            // Atualização direta via processId
            const dadosAtualizados = {
              ...convocacaoEncontrada,
              data_fim: novaDataFimISO,
              data_fim_automatica: novaDataFimISO,
              data_fim_formatada: novaDataFimBR,
              numeroDiasUteis: novoNumeroDiasUteis,
              prorrogado: true,
            };
            await setConvocacoesData(processId, dadosAtualizados);
            convocacaoAtualizada = dadosAtualizados;
          }
        }
      }

      // 4. Atualiza processData (Kanban principal)
      let processDataAtualizado = null;
      if (processData) {
        const dataPrazoAtual = processData.dataPrazo;
        let novaDataPrazoISO = dataPrazoAtual;

        if (dataPrazoAtual) {
          novaDataPrazoISO = await adicionarDiasUteis(dataPrazoAtual, diasUteis);
        } else if (convocacaoAtualizada) {
          // Se não tinha dataPrazo, usa a nova data da convocação
          novaDataPrazoISO = convocacaoAtualizada.data_fim;
        }

        const qtdProrrogacoes = (processData.qtdProrrogacoes || 0) + 1;
        const historyEntry = {
          date: Date.now(),
          action: `Prorrogação de ${diasUteis} dias úteis. Novo prazo: ${formatBR(parseISO(novaDataPrazoISO))}`,
        };

        const history = [...(processData.history || []), historyEntry];

        processDataAtualizado = await updateProcessData(processId, {
          dataPrazo: novaDataPrazoISO,
          prorrogado: true,
          dataProrrogacao: Date.now(),
          qtdProrrogacoes,
          history,
        });
      }

      // 5. Retorna resultado consolidado
      return {
        success: true,
        processId,
        diasUteisAdicionados: diasUteis,
        convocacao: convocacaoAtualizada,
        processData: processDataAtualizado,
        novaDataFim: convocacaoAtualizada?.data_fim || processDataAtualizado?.dataPrazo,
        novaDataFimFormatada: convocacaoAtualizada?.data_fim_formatada || (processDataAtualizado?.dataPrazo ? formatBR(parseISO(processDataAtualizado.dataPrazo)) : null),
      };
    } catch (err) {
      console.error("[ConvocacaoBridge] Erro ao prorrogar processo:", err);
      return {
        success: false,
        processId,
        error: err.message,
      };
    }
  }

  // ============================================================
  // EXPORT DO NAMESPACE GLOBAL
  // ============================================================
  const API = {
    // Storage keys (para debug/inspeção)
    STORAGE_KEYS,

    // Migração
    migrarLocalStorageSeNecessario,

    // Feriados
    carregarFeriadosDoStorage,
    limparCacheFeriados,

    // Dias úteis
    contarDiasUteis,
    adicionarDiasUteis,

    // ConvocacoesData
    getConvocacoesData,
    setConvocacoesData,
    getConvocacaoById,
    updateConvocacao,
    addConvocacao,
    deleteConvocacao,

    // Convocacao Unica Temp
    getConvocacaoUnicaTemp,
    setConvocacaoUnicaTemp,
    clearConvocacaoUnicaTemp,

    // SubKanbanData
    getSubKanbanData,
    setSubKanbanData,
    updateSubKanbanEmpresa,
    deleteSubKanbanEmpresa,

    // ProcessData
    getProcessData,
    setProcessData,
    updateProcessData,

    // Prorrogação
    prorrogarProcesso,

    // Utils
    parseISO,
    formatISO,
    formatBR,
  };

  // Torna global
  if (typeof window !== "undefined") {
    window.ConvocacaoBridge = API;
  }

  return API;
})();

// Export para módulos (se usando bundler)
if (typeof module !== "undefined" && module.exports) {
  module.exports = ConvocacaoBridge;
}