// ================================================
// lista_assinador.js — versão adaptada (Completa)
// ================================================
let tooltipRetryCount = 0;
const MAX_RETRIES = 15;

// ================================
// IndexedDB — Cache da lista pesada
// ================================
const DB_NAME = "assinadorDB";
const DB_VERSION = 1;
const STORE_DOCS = "documentos";
const STORE_META = "meta";

const urlParams = new URLSearchParams(window.location.search);
const termoPesquisado = urlParams.get('busca');

if (termoPesquisado) {
    document.title = termoPesquisado + " Documentos a Assinar";
}

function abrirDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_DOCS)) {
                db.createObjectStore(STORE_DOCS, { keyPath: "ID" });
            }
            if (!db.objectStoreNames.contains(STORE_META)) {
                db.createObjectStore(STORE_META, { keyPath: "key" });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function salvarListaCache(lista) {
    const db = await abrirDB();

    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_DOCS, STORE_META], "readwrite");
        const storeDocs = tx.objectStore(STORE_DOCS);
        const storeMeta = tx.objectStore(STORE_META);

        for (const item of lista) {
            storeDocs.put(item);
        }

        storeMeta.put({
            key: "lastUpdate",
            value: Date.now()
        });

        tx.oncomplete = () => {
            console.log(`💾 Cache salvo com sucesso (${lista.length} itens)`);
            resolve();
        };

        tx.onerror = () => {
            console.error("❌ Erro ao salvar cache IndexedDB", tx.error);
            reject(tx.error);
        };
    });
}

async function lerListaCache() {
    const db = await abrirDB();

    return new Promise((resolve) => {
        const tx = db.transaction(STORE_DOCS, "readonly");
        const store = tx.objectStore(STORE_DOCS);
        const req = store.getAll();

        req.onsuccess = () => {
            console.log(`📦 Cache lido: ${req.result.length} itens`);
            resolve(req.result || []);
        };

        req.onerror = () => {
            console.warn("⚠️ Falha ao ler cache");
            resolve([]);
        };
    });
}

function initializeTooltips() {
    document.querySelectorAll('.tooltip').forEach(t => t.remove());

    const tooltipTriggerList = document.querySelectorAll('[data-bs-toggle="tooltip"]');

    if (typeof bootstrap !== 'undefined' && bootstrap.Tooltip) {
        tooltipRetryCount = MAX_RETRIES;

        [...tooltipTriggerList].forEach(el => {
            const instanciaExistente = bootstrap.Tooltip.getInstance(el);
            if (instanciaExistente) {
                instanciaExistente.dispose();
            }
        });

        [...tooltipTriggerList].map(tooltipTriggerEl => new bootstrap.Tooltip(tooltipTriggerEl));
        return;
    } else if (tooltipRetryCount < MAX_RETRIES) {
        tooltipRetryCount++;
        setTimeout(initializeTooltips, 200);
    } else {
        console.error("❌ Erro: Bootstrap JS Tooltip class não está disponível.");
    }
}

const documentsList = document.getElementById("documents-list");
const loadingModal = document.getElementById("loading-modal");
const countDocsElement = document.getElementById("countDocs");

let todosDocumentos = [];
let listaBusca = [];

// ENDPOINT OFICIAL (lista do assinador)
const API_URL =
"https://www.intra.pg/SEAD/_api/web/lists(guid'DA67FC64-1B63-4608-B859-8DE4BC9B1FD8')/items" +
"?$filter=Finalidado eq false" +
"&$select=" +
[
  "ID",
  "Title",
  "Link_x0020_Documento",
  "ContentType/Id",
  "Contagem",
  "Concluidos",
  "Categoria",
  "Locais",
  "ContagemSelecionados",
  "Calculado",
  "Finalidado",
  "Created",
  "Modified",
  "Author/Title",
  "Editor/Title"
].join(",") +
"&$expand=ContentType,Author,Editor" +
"&$top=30000";

// Endpoint para busca completa (10k)
const SEARCH_ENDPOINT =
"https://www.intra.pg/SEAD/_api/web/lists/getbyID('da67fc64-1b63-4608-b859-8de4bc9b1fd8')/items" +
"?$select=" +
[
  "ID",
  "Title",
  "Link_x0020_Documento",
  "ContentType/Id",
  "Contagem",
  "Concluidos",
  "Categoria",
  "Locais",
  "ContagemSelecionados",
  "Calculado",
  "Finalidado",
  "Created",
  "Modified",
  "Author/Title",
  "Editor/Title"
].join(",") +
"&$expand=ContentType,Author,Editor" +
"&$orderby=Modified desc" +
"&$top=30000";

function showToast(icon, title) {
    const Toast = Swal.mixin({
        toast: true,
        position: "bottom-end",
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
        background: "#fff",
        color: "#000",
    });

    Toast.fire({ icon, title });
}

// ------------------------------
// Utilitários
// ------------------------------
function showLoading() {
    if (loadingModal) {
        loadingModal.style.display = "block";
    } else if (documentsList) {
        documentsList.innerHTML = "<p>Carregando documentos...</p>";
    }
}

function hideLoading() {
    if (loadingModal) {
        loadingModal.style.display = "none";
    }
}

function sanitizeLinkField(raw) {
    if (!raw) return null;
    if (typeof raw === "object" && raw && raw.Url) return raw.Url;

    const str = String(raw);

    const hrefMatch = str.match(/href=(?:"|')([^"']+)(?:"|')/i);
    if (hrefMatch && hrefMatch[1]) return hrefMatch[1].trim();

    const onclickMatch = str.match(/['"]https?:\/\/[^'"]+/i);
    if (onclickMatch) return onclickMatch[0].replace(/^['"]/, '').trim();

    const urlMatch = str.match(/https?:\/\/[^\s'">]+/i);
    if (urlMatch) return urlMatch[0].trim();

    const idOnlyMatch = str.match(/^[A-Z0-9_-]{10,}$/i);
    if (idOnlyMatch) return idOnlyMatch[0].trim();

    return null;
}

function extrairIdAssinador(rawLink) {
    if (!rawLink) return null;

    let str = String(rawLink).trim();

    if (/^[A-Z0-9]{20,50}$/i.test(str)) {
        return str;
    }

    const hrefMatch = str.match(/href=["']([^"']+)["']/i);
    if (hrefMatch) {
        str = hrefMatch[1];
    }

    const onclickMatch = str.match(/['"](https:\/\/assinadordigitalexterno[^'"]+)/i);
    if (onclickMatch) {
        str = onclickMatch[1];
    }

    const tokenMatch = str.match(/\/assinar\/([A-Z0-9]+)(?=\?|$)/i);
    if (tokenMatch) {
        return tokenMatch[1];
    }

    const fallback = str.match(/[A-Z0-9]{25,50}/i);
    if (fallback) {
        return fallback[0];
    }

    console.warn("extrairIdAssinador: não conseguiu extrair de", rawLink);
    return null;
}

// =======================================================================
// VERIFICA ASSINATURAS PENDENTES
// =======================================================================
function verificarAssinaturasPendentes(locais_necessarios, assinaturas_feitas, secretarias_map) {
    const normalize = str =>
    (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

    const responsaveis_que_assinaram = new Set(
        assinaturas_feitas.map(a => normalize(corrigirNomeAssinante(a.responsavel)))
    );

    const localParaSecretariaMap = new Map();
    const nomeParaSecretariaMap = new Map();

    (secretarias_map || []).forEach(sec => {
        localParaSecretariaMap.set(normalize(sec.abreviacao), sec);
        localParaSecretariaMap.set(normalize(sec.secretaria), sec);
        nomeParaSecretariaMap.set(normalize(sec.nome), sec);

        if (sec.abreviacao === "GP") { localParaSecretariaMap.set(normalize("GERAL DO GABINETE"), sec); }
        if (sec.abreviacao === "Ações da Cidadania") { localParaSecretariaMap.set(normalize("SUBS. DE AÇÕES DE CIDADANIA"), sec); }
        if (sec.abreviacao === "Assuntos da Juventude") { localParaSecretariaMap.set(normalize("SUBS. DE ASSUNTOS DA JUVENTUDE"), sec); }
        if (sec.abreviacao === "Controle Interno") { localParaSecretariaMap.set(normalize("SUBS. DE CONTROLE INTERNO"), sec); }
        if (sec.abreviacao === "Comunicação Social") { localParaSecretariaMap.set(normalize("SUBS. DE COMUNICACAO SOCIAL"), sec); }
    });

    const resultado = [];
    const chavesRequeridasProcessadas = new Set();
    const responsaveis_accounted_for = new Set();

    for (const local of (locais_necessarios || [])) {
        const localNorm = normalize(local);
        const sec = localParaSecretariaMap.get(localNorm);

        if (sec) {
            const chave = sec.abreviacao;
            if (chavesRequeridasProcessadas.has(chave)) continue;
            chavesRequeridasProcessadas.add(chave);

            const nomeResponsavelNorm = normalize(sec.nome);
            const assinado = responsaveis_que_assinaram.has(nomeResponsavelNorm);

            if (assinado) {
                responsaveis_accounted_for.add(nomeResponsavelNorm);
            }

            resultado.push({
                abreviacao: sec.abreviacao,
                secretaria: sec.secretaria,
                assinado: assinado,
                responsavel: assinado ? sec.nome : null
            });
        } else {
            const chave = localNorm;
            if (chavesRequeridasProcessadas.has(chave)) continue;
            chavesRequeridasProcessadas.add(chave);

            resultado.push({
                abreviacao: local,
                secretaria: local,
                assinado: false,
                responsavel: "Não mapeado (Pendente)"
            });
        }
    }

    const extraSignersAdded = new Set();

    for (const assinatura of assinaturas_feitas) {
        const signatarioNomeOriginal = assinatura.responsavel;
        const signatarioNome = corrigirNomeAssinante(signatarioNomeOriginal);
        const signatarioNorm = normalize(signatarioNome);

        if (responsaveis_accounted_for.has(signatarioNorm)) continue;

        if (signatarioNome === "SORAIA M. MILAN") {
            resultado.push({
                abreviacao: "SORAIA M. MILAN",
                secretaria: "Assinatura Aprovada",
                assinado: true,
                responsavel: "SORAIA M. MILAN"
            });
            continue;
        }

        if (extraSignersAdded.has(signatarioNorm)) continue;
        extraSignersAdded.add(signatarioNorm);

        const secExtra = nomeParaSecretariaMap.get(signatarioNorm);

        if (secExtra) {
            resultado.push({
                abreviacao: secExtra.abreviacao,
                secretaria: secExtra.secretaria,
                assinado: true,
                responsavel: "Signatário Extra"
            });
        } else {
            resultado.push({
                abreviacao: signatarioNomeOriginal,
                secretaria: "Assinatura Especial",
                assinado: true,
                responsavel: "Signatário Extra"
            });
        }
    }

    return resultado;
}

async function startRealSignaturesUpdateTabela(lista) {
    const linhas = document.querySelectorAll("#documents-list table tbody tr");
    if (!linhas.length) return;

    const updatePromises = [...linhas].map(row => {
        const idAssinador = row.getAttribute("data-id");
        const sigCell = row.querySelector(".td-assinaturas");

        const docId = row.querySelector("td")?.innerText;
        const doc = lista.find(x => String(x.ID) === String(docId));

        if (!idAssinador || !sigCell || !doc) return Promise.resolve();
        return buscarAssinaturasTabela(idAssinador, sigCell, doc);
    });

    await Promise.all(updatePromises);
    initializeTooltips();
}

function generateAssinaturaTooltipContent(status_assinaturas, agrupadas = {}, ultimaAssinaturaStr = "") {
    let tooltipHtml = `<span class='d-block text-center mb-1'>SECRETARIAS</span>`;

    const normalize = str =>
    (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

    const badgesHtml = status_assinaturas.map(status => {
        let label = status.abreviacao || status.secretaria;
        let type = 'secondary';

        const nomeComparacao = status.responsavel;
        const key = Object.keys(agrupadas).find(k => k === normalize(nomeComparacao));

        if (key && agrupadas[key].count > 1) {
            label = `${agrupadas[key].count}x ${label}`;
        }

        if (status.responsavel === "Não mapeado (Pendente)" || status.responsavel === "Signatário Extra") {
            type = 'warning';
        } else if (status.assinado) {
            type = 'success';
        }

        return `<span class='badge text-bg-${type} d-inline-block me-1 mb-1'>${label}</span>`;
    }).join("");

    tooltipHtml += badgesHtml;

    if (ultimaAssinaturaStr) {
        tooltipHtml += `<hr class='m-1 border-secondary'>`;
        tooltipHtml += `<span class='d-block text-center mt-1 small'>Ultima Assinatura: ${ultimaAssinaturaStr}</span>`;
    }

    return tooltipHtml;
}

async function buscarAssinaturasTabela(id, elementoDestino, doc) {
    if (!id || !elementoDestino) return;
    const listatotal = doc.Locais?.results || [];
    const assinaturas = await buscarAssinaturas(id);

    const agrupadas = agruparAssinaturas(assinaturas);
    const concluidos = Object.keys(agrupadas).length;
    const total = Number(doc.Contagem) || 0;

    const listaSecretarias = typeof secretarias !== 'undefined' ? secretarias : [];
    const status_assinaturas = verificarAssinaturasPendentes(listatotal, assinaturas, listaSecretarias);

    let ultimaAssinaturaStr = "";
    if (assinaturas && assinaturas.length > 0) {
        let datasEncontradas = [];

        assinaturas.forEach(a => {
            const dataDireta = a.dataHora || a.data || a.created || a.dataAssinatura || a.Data || a.signedAt;
            if (dataDireta) datasEncontradas.push(new Date(dataDireta));

            Object.values(a).forEach(valor => {
                if (typeof valor === 'string' && valor.match(/^\d{4}-\d{2}-\d{2}/)) {
                    const d = new Date(valor);
                    if (!isNaN(d.getTime())) datasEncontradas.push(d);
                }
            });
        });

        const datasValidas = datasEncontradas.filter(d => !isNaN(d.getTime()) && d.getTime() > 0);

        if (datasValidas.length > 0) {
            const dataMaisRecente = new Date(Math.max(...datasValidas));
            const dia = String(dataMaisRecente.getDate()).padStart(2, '0');
            const mes = String(dataMaisRecente.getMonth() + 1).padStart(2, '0');
            const ano = dataMaisRecente.getFullYear();
            const horas = String(dataMaisRecente.getHours()).padStart(2, '0');
            const minutos = String(dataMaisRecente.getMinutes()).padStart(2, '0');
            ultimaAssinaturaStr = `${dia}/${mes}/${ano} ${horas}:${minutos}`;
        }
    }

    const tooltipContent = generateAssinaturaTooltipContent(status_assinaturas, agrupadas, ultimaAssinaturaStr);
    const escapedTooltipContent = tooltipContent.replace(/"/g, '&quot;');

    let colortextspan = "dark";
    if (concluidos > total) {
        colortextspan = "success";
    } else if (concluidos == total) {
        colortextspan = "primary";
    }

    elementoDestino.innerHTML = `
        <span
            class="fw-bold text-${colortextspan}"
            data-bs-toggle="tooltip"
            data-bs-placement="right"
            data-bs-html="true"
            data-bs-title="${escapedTooltipContent}"
        >
            ${concluidos}/${total}
        </span>
    `;

    const linha = elementoDestino.closest("tr");
    if (linha) {
        if (concluidos >= total && total > 0) {
            linha.classList.add("assinaturas-completas");
        } else {
            linha.classList.remove("assinaturas-completas");
        }

        if (concluidos > 0) {
            const botao = linha.querySelector(".btn-enviar");
            if (botao) botao.remove();
        }
    }
}

function corrigirNomeAssinante(nome) {
    if (!nome) return "";
    const nomeTrim = nome.trim();
    if (nomeTrim === "SORAIA MOURAO MILAN") return "SORAIA M. MILAN";
    return nomeTrim;
}

function agruparAssinaturas(assinaturas) {
    const normalize = str =>
    (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

    const contagem = {};

    assinaturas.forEach(a => {
        let nomeTratado = corrigirNomeAssinante(a.responsavel);
        const nome = normalize(nomeTratado);

        if (!contagem[nome]) {
            contagem[nome] = {
                nomeOriginal: nomeTratado,
                count: 0
            };
        }

        contagem[nome].count++;
    });

    return contagem;
}

async function buscarAssinaturas(idOrLink) {
    const possibleLink = sanitizeLinkField(idOrLink) || idOrLink;
    const id = extrairIdAssinador(possibleLink);
    if (!id) return [];

    const url = `https://assinadordigitalexterno.praiagrande.sp.gov.br/sign/pades/signers/${id}`;

    try {
        const res = await fetch(url, {
            method: "GET",
            credentials: "include"
        });

        if (res.status === 404 || !res.ok) return [];

        const data = await res.json();
        return Array.isArray(data) ? data : [];
    } catch (e) {
        console.error("Erro de conexão ao buscar assinaturas:", e);
        return [];
    }
}

// ------------------------------
// Data fetching
// ------------------------------
async function fetchDocuments() {
    try {
        const res = await fetch(API_URL, {
            method: "GET",
            headers: { "Accept": "application/json;odata=verbose" },
            credentials: "include"
        });

        if (!res.ok) {
            console.error("Erro ao buscar itens:", res.status, res.statusText);
            return [];
        }

        const data = await res.json();
        return data.d && data.d.results ? data.d.results : [];
    } catch (e) {
        console.error("fetchDocuments erro:", e);
        return [];
    }
}

async function buscarListaCompleta() {
    if (listaBusca.length > 0) return listaBusca;

    const cache = await lerListaCache();
    if (cache.length > 0) {
        listaBusca = cache;
        atualizarCacheEmBackground(cache);
        return listaBusca;
    }

    const lista = await buscarListaCompletaDoServidor();
    if (lista.length > 0) {
        listaBusca = lista;
        await salvarListaCache(lista);
    }

    return listaBusca;
}

async function buscarListaCompletaDoServidor() {
    try {
        const res = await fetch(SEARCH_ENDPOINT, {
            method: "GET",
            headers: { "Accept": "application/json;odata=verbose" },
            credentials: "include"
        });

        if (!res.ok) {
            console.error("Erro ao buscar lista completa:", res.status);
            return [];
        }

        const data = await res.json();
        return data.d?.results || [];
    } catch (e) {
        console.error("Erro fetch lista completa:", e);
        return [];
    }
}

async function atualizarCacheEmBackground(cacheAtual) {
    setTimeout(async () => {
        const listaNova = await buscarListaCompletaDoServidor();
        if (listaNova.length === 0) return;

        const map = new Map(cacheAtual.map(item => [item.ID, item]));
        listaNova.forEach(item => map.set(item.ID, item));

        const listaMesclada = Array.from(map.values());
        listaBusca = listaMesclada;
        await salvarListaCache(listaMesclada);
    }, 200);
}

function preloadListaBusca() {
    if (listaBusca.length > 0) return;

    setTimeout(() => {
        console.log("🔄 Pré-carregando lista de busca (10k) em background...");
        buscarListaCompleta().then(() => {
            console.log(`✅ Lista completa carregada (cache): ${listaBusca.length} registros`);
            showToast("success", "Página Carregada!");
        });
    }, 100);
}

function mapearAssinaturasPorSecretaria(assinaturas, secretarias, locaisProcesso) {
    const normalize = str =>
    (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

    const nomesAssinantes = assinaturas.map(a => normalize(a.responsavel));
    let secretariasProcesso = [];

    locaisProcesso.forEach(local => {
        const localNorm = normalize(local);
        const sec = secretarias.find(s => normalize(s.abreviacao) === localNorm);

        if (sec) {
            const assinou = nomesAssinantes.includes(normalize(sec.nome));
            secretariasProcesso.push({
                abreviacao: sec.abreviacao,
                nome: sec.nome,
                assinou,
                tipo: assinou ? "success" : "secondary"
            });
        } else {
            secretariasProcesso.push({
                abreviacao: local,
                nome: local,
                assinou: false,
                tipo: "warning"
            });
        }
    });

    const badgesHTML = secretariasProcesso.map(s => `
        <span class="badge text-bg-${s.tipo} me-1">${s.abreviacao}</span>
    `).join("");

    return {
        total: secretariasProcesso.length,
        assinadas: secretariasProcesso.filter(s => s.assinou).length,
        badgesHTML,
        secretariasProcesso
    };
}

// ================================================
// FILTROS MISTOS E GERENCIAMENTO DE GRUPOS
// ================================================
let grupos = JSON.parse(localStorage.getItem("assinador_grupos")) || {};

function obterGrupos() {
    try {
        const armazenado = localStorage.getItem("assinador_grupos");
        if (!armazenado || armazenado === "undefined" || armazenado === "null") return {};
        const dados = JSON.parse(armazenado);
        return (typeof dados === 'object' && dados !== null) ? dados : {};
    } catch (e) {
        return {};
    }
}

function salvarGrupos(novosGrupos) {
    const dadoSeguro = (novosGrupos && typeof novosGrupos === 'object') ? novosGrupos : {};
    localStorage.setItem("assinador_grupos", JSON.stringify(dadoSeguro));
    renderizarOpcoesMistas();
}

function renderizarOpcoesMistas() {
    const select = document.getElementById("selectGrupo");
    if (!select) return;

    const listaGrupos = obterGrupos();
    const criadores = [...new Set(todosDocumentos.map(doc => doc.Author?.Title?.split(/ - | RF/i)[0].trim()).filter(Boolean))].sort();

    let html = '<option value="todos">📁 Todos os Documentos</option>';
    html += '<option value="monitorados" style="color: #ff9800; font-weight: bold;">🔔 Processos Monitorados</option>';

    html += '<optgroup label="Seus Grupos">';
    for (const nome in listaGrupos) {
        const qtd = listaGrupos[nome].length;
        html += `<option value="grupo:${nome}">📂 ${nome} (${qtd})</option>`;
    }
    html += '</optgroup>';

    html += '<optgroup label="Filtrar por Criador">';
    criadores.forEach(nome => {
        html += `<option value="criador:${nome}">👤 ${nome}</option>`;
    });
    html += '</optgroup>';

    select.innerHTML = html;
}

async function filtrarMisto() {
    const select = document.getElementById("selectGrupo");
    const valorSelecionado = select.value;

    // Atualiza visibilidade do botão Vincular Kanban
    const btnVincular = document.getElementById("btnVincularKanban");
    if (btnVincular) {
        if (valorSelecionado && valorSelecionado.startsWith("grupo:")) {
            btnVincular.classList.remove("d-none");
        } else {
            btnVincular.classList.add("d-none");
        }
    }

    if (valorSelecionado === "todos") {
        aplicarModoVisualizacao(todosDocumentos);
        return;
    }

    showLoading();
    let filtrados = [];

    if (valorSelecionado === "monitorados") {
        const monitorados = await new Promise((resolve) => {
            chrome.storage.local.get(['processosMonitorados'], (result) => {
                resolve(result.processosMonitorados || []);
            });
        });

        const idsMonitorados = monitorados.map(m => String(m.idAssinador));

        filtrados = todosDocumentos.filter(doc => {
            const link = sanitizeLinkField(doc.Link_x0020_Documento);
            const idDoc = extrairIdAssinador(link);
            return idsMonitorados.includes(String(idDoc));
        });

        if (filtrados.length < idsMonitorados.length) {
            const listaCache = await buscarListaCompleta();
            filtrados = listaCache.filter(doc => {
                const link = sanitizeLinkField(doc.Link_x0020_Documento);
                const idDoc = extrairIdAssinador(link);
                return idsMonitorados.includes(String(idDoc));
            });
        }
    } else if (valorSelecionado.startsWith("grupo:")) {
        const nomeGrupo = valorSelecionado.replace("grupo:", "");
        const listaGrupos = obterGrupos();
        const idsNoGrupo = (listaGrupos[nomeGrupo] || []).map(id => String(id));

        filtrados = todosDocumentos.filter(doc => idsNoGrupo.includes(String(doc.ID)));

        if (filtrados.length < idsNoGrupo.length) {
            const listaCache = await buscarListaCompleta();
            filtrados = listaCache.filter(doc => idsNoGrupo.includes(String(doc.ID)));
        }
    } else if (valorSelecionado.startsWith("criador:")) {
        const nomeCriador = valorSelecionado.replace("criador:", "");
        filtrados = todosDocumentos.filter(doc => {
            const nomeBruto = doc.Author?.Title || "";
            return nomeBruto.includes(nomeCriador);
        });
    }

    aplicarModoVisualizacao(filtrados);
    hideLoading();
}

function atualizarSelectGrupos() {
    const select = document.getElementById("selectGrupo");
    if (!select) return;

    const valorAtual = select.value;
    select.innerHTML = '<option value="todos">📁 Todos os Documentos</option>';

    Object.keys(grupos).forEach(nome => {
        const opt = document.createElement("option");
        opt.value = nome;
        opt.textContent = `📂 ${nome} (${grupos[nome].length})`;
        select.appendChild(opt);
    });
    select.value = valorAtual || "todos";
}

async function criarNovoGrupo() {
    const { value: nomeGrupo } = await Swal.fire({
        title: 'Novo Grupo',
        input: 'text',
        inputPlaceholder: 'Nome do grupo...',
        showCancelButton: true,
        inputValidator: (value) => {
            if (!value) return 'O nome não pode ser vazio!';
            const grupos = obterGrupos();
            if (grupos[value]) return 'Este grupo já existe!';
        }
    });

    if (nomeGrupo) {
        const gruposAtuais = obterGrupos();
        gruposAtuais[nomeGrupo] = [];
        salvarGrupos(gruposAtuais);

        await Swal.fire('Sucesso!', `Grupo "${nomeGrupo}" criado.`, 'success');

        const select = document.getElementById("selectGrupo");
        if (select) {
            select.value = `grupo:${nomeGrupo}`;
            filtrarMisto();
        }
    }
}

async function deletarGrupoAtual() {
    const select = document.getElementById("selectGrupo");
    const valorSelecionado = select.value;

    if (!valorSelecionado || valorSelecionado === "todos" || valorSelecionado.startsWith("criador:")) {
        Swal.fire({
            title: 'Não é possível excluir',
            text: 'Você só pode excluir grupos criados por você, não filtros de sistema ou criadores.',
            icon: 'error',
            confirmButtonText: 'Entendido'
        });
        return;
    }

    const nomeGrupo = valorSelecionado.replace("grupo:", "");

    const { isConfirmed } = await Swal.fire({
        title: `Excluir "${nomeGrupo}"?`,
        text: "Os processos não serão apagados, apenas a pasta do grupo.",
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        confirmButtonText: 'Sim, excluir'
    });

    if (isConfirmed) {
        const grupos = obterGrupos();
        delete grupos[nomeGrupo];
        salvarGrupos(grupos);

        select.value = "todos";
        filtrarMisto();
        showToast("success", "Grupo removido.");
    }
}

async function adicionarProcessoAoGrupo(idDoc) {
    const listaGrupos = obterGrupos();
    const nomes = Object.keys(listaGrupos);

    if (nomes.length === 0) {
        const { isConfirmed } = await Swal.fire({
            title: 'Nenhum grupo!',
            text: 'Crie um grupo primeiro no menu superior.',
            icon: 'info',
            showCancelButton: true,
            confirmButtonText: 'Criar agora'
        });
        if (isConfirmed) criarNovoGrupo();
        return;
    }

    const { value: grupoAlvo } = await Swal.fire({
        title: 'Adicionar ao Grupo',
        input: 'select',
        inputOptions: nomes.reduce((acc, curr) => ({ ...acc, [curr]: curr }), {}),
        showCancelButton: true,
        confirmButtonText: 'Adicionar'
    });

    if (grupoAlvo) {
        const idStr = String(idDoc);
        if (!listaGrupos[grupoAlvo]) listaGrupos[grupoAlvo] = [];

        if (!listaGrupos[grupoAlvo].includes(idStr)) {
            listaGrupos[grupoAlvo].push(idStr);
            salvarGrupos(listaGrupos);
            showToast("success", `Adicionado a ${grupoAlvo}`);

            if (document.getElementById("selectGrupo").value !== "todos") {
                filtrarMisto();
            }
        } else {
            showToast("info", "Este processo já está no grupo.");
        }
    }
}

async function removerProcessoDoGrupo(idDoc) {
    const select = document.getElementById("selectGrupo");
    let valorSelecionado = select ? select.value : "todos";

    if (!valorSelecionado.startsWith("grupo:")) return;
    const nomeGrupo = valorSelecionado.replace("grupo:", "");

    const { isConfirmed } = await Swal.fire({
        title: 'Remover do grupo?',
        text: `Remover este processo de "${nomeGrupo}"?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        confirmButtonText: 'Sim, remover'
    });

    if (isConfirmed) {
        let gruposAtuais = obterGrupos();
        const idStr = String(idDoc);

        if (gruposAtuais[nomeGrupo]) {
            gruposAtuais[nomeGrupo] = gruposAtuais[nomeGrupo].filter(id => String(id) !== idStr);
            localStorage.setItem("assinador_grupos", JSON.stringify(gruposAtuais));

            renderizarOpcoesMistas();
            select.value = valorSelecionado;
            filtrarMisto();
            showToast("success", "Removido do grupo");
        }
    }
}

function formatarData(dataISO) {
    if (!dataISO) return "-";
    const data = new Date(dataISO);
    if (isNaN(data)) return "-";

    return data.toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short"
    });
}

// ===================================================
// RENDERIZAÇÃO EM TABELA
// ===================================================
function renderTabela(lista) {
    const container = document.getElementById("documents-list");
    if (!container) return;

    container.innerHTML = "";

    let html = `
    <table id="documents-table" class="table table-bordered table-striped shadow-sm table-hover">
        <thead class="table-dark">
            <tr>
                <th class='d-none'>ID</th>
                <th class='text-center'>Editar</th>
                <th>Título</th>
                <th class='text-center text-withe'>Categoria</th>
                <th class='text-center'>Assinaturas</th>
                <th class='text-center'>Ações</th>
            </tr>
        </thead>
        <tbody>
    `;

    for (const doc of lista) {
        const link = sanitizeLinkField(doc.Link_x0020_Documento);
        const idAssinador = extrairIdAssinador(link);

        const criadoPor = doc.Author?.Title || "-";
        const dataCriacao = doc.Created ? formatarData(doc.Created) : "-";
        const editadoPor = doc.Editor?.Title || "-";
        const dataEdicao = doc.Modified ? formatarData(doc.Modified) : "-";

        const escapedTitle = doc.Title ? doc.Title.replace(/"/g, '&quot;') : "";
        const isFinalizado = (doc.Finalidado === true || String(doc.Finalidado).toLowerCase() === 'true');

        html += `
            <tr data-id="${idAssinador || ''}" data-docid="${doc.ID}" data-titulo="${escapedTitle}" data-contagem="${doc.Contagem}" data-link="${link}" data-finalizado="${isFinalizado ? 'true' : 'false'}" style="cursor: pointer; transition: background-color 0.2s;">
                <td class='d-none'>${doc.ID}</td>
                <td class='text-center'>
                    <a target="_blank" href="http://www.intra.pg/SEAD/_layouts/15/listform.aspx?PageType=6&ListId=%7BDA67FC64%2D1B63%2D4608%2DB859%2D8DE4BC9B1FD8%7D&ID=${doc.ID}" class="btn btn-sm btn-secondary">
                       <i class="fa fa-cog" aria-hidden="true"></i>
                    </a>
                </td>
                <td class="td-titulo position-relative fw-bold">
                    <a class="text-dark" href="${link || '#'}" target="_blank">
                        ${doc.Title}
                    </a>
                    <i class="fa-solid fa-circle-info info-icon text-muted ms-1" data-bs-toggle="tooltip" data-bs-placement="right" data-bs-html="true" data-bs-title="<b>Criado:</b> ${criadoPor} - <b>Data:</b> ${dataCriacao}<br><hr class='m-1'><b>Editado:</b> ${editadoPor} - <b>Data:</b> ${dataEdicao}"></i>
                </td>
                <td class='text-center text-dark'>${doc.Categoria || ""}</td>
                <td class="td-assinaturas text-center">
                    Carregando...
                </td>
                <td class='align-middle' style="min-width: 120px;">
                    <div class="d-flex justify-content-evenly align-items-center w-100">
                        <a target="_blank" class="d-flex align-items-center justify-content-center text-info-emphasis text-decoration-none p-0 m-0" style="width: 32px; height: 32px; line-height: 1;" href="https://assinadordigitalexterno.praiagrande.sp.gov.br/pdfjs-4.5/web/viewer.html?file=/impressao/${idAssinador}" title="Visualizar">
                            <i class="fa fa-eye fa-lg m-0 p-0" aria-hidden="true"></i>
                        </a>
                        <div style="width: 1px; height: 20px; background-color: #6c757d; opacity: 0.5;"></div>
                        <button type="button" class="btn-copy-link border-0 bg-transparent p-0 m-0 d-flex align-items-center justify-content-center text-info-emphasis" style="width: 32px; height: 32px; line-height: 1; cursor: pointer;" data-link="${link}" title="Copiar Link">
                            <i class="fa-solid fa-link fa-lg m-0 p-0"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }

    html += "</tbody></table>";
    container.innerHTML = html;

    atualizarSinosMonitoramento();
    startRealSignaturesUpdateTabela(lista);
}

// ===================================================
// LÓGICA DE INJEÇÃO (MENU DIREITO + BARRA FLUTUANTE)
// ===================================================
function injetarElementosDeInterface() {
    if (document.getElementById('customContextMenu')) return;

    const uiHtml = `
    <style>
        tr.tr-selecionada > td {
            background-color: #cfe2ff !important;
            border-color: #9ec5fe !important;
        }
        tr.tr-selecionada > td:first-child {
            box-shadow: inset 4px 0 0 #0d6efd !important;
        }
        .floating-selection-count {
            color: #0d2c5e !important;
        }
        .floating-selection-bar {
            display: none;
            flex-direction: row !important;
            position: fixed;
            bottom: 30px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 1060;
            align-items: center;
            justify-content: center;
            gap: 12px;
            padding: 12px 24px;
            border-radius: 50px;
            border: 2px solid #0d6efd;
            background: #ffffff;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
            white-space: nowrap;
            transition: opacity 0.2s ease, transform 0.2s ease;
        }
        #btnClearSelection {
            width: 34px;
            height: 34px;
            padding: 0;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 8px;
            border: none;
            background: transparent;
            color: #6c757d;
            cursor: pointer;
        }
        #btnClearSelection:hover {
            background: #f1f3f5;
            color: #dc3545;
        }
        @media (max-width: 600px) {
            .floating-selection-bar {
                bottom: 12px;
                width: calc(100% - 24px);
                overflow-x: auto;
                justify-content: flex-start;
                border-radius: 12px;
            }
            .floating-selection-count span {
                display: none;
            }
        }
    </style>

    <ul id="customContextMenu" class="dropdown-menu shadow" style="display:none; position:absolute; z-index:1060; min-width: 230px;">
        <li><a class="dropdown-item" href="#" id="ctx-baixar"><i class="fa fa-download text-primary me-2" style="width:20px; text-align:center;"></i> Baixar Documento</a></li>
        <li><a class="dropdown-item" href="#" id="ctx-monitorar">
            <i class="fa-regular fa-bell text-warning me-2" id="ctx-monitor-icon" style="width:20px; text-align:center;"></i> 
            <span id="ctx-monitor-text">Ativar Monitoramento</span>
        </a></li>
        <li><hr class="dropdown-divider"></li>
        <li><a class="dropdown-item" href="#" id="ctx-add-grupo"><i class="fa fa-folder-plus text-success me-2" style="width:20px; text-align:center;"></i> Adicionar ao Grupo</a></li>
        <li id="ctx-rem-grupo-container" style="display: none;">
            <a class="dropdown-item" href="#" id="ctx-rem-grupo"><i class="fa fa-trash text-danger me-2" style="width:20px; text-align:center;"></i> Remover do Grupo</a>
        </li>
    </ul>

    <div id="floatingSelectionBar" class="floating-selection-bar shadow-lg">
        <span id="selectionCount" class="floating-selection-count fw-bold m-0 p-0">0 selecionados</span>
        <div class="vr bg-secondary opacity-25 mx-2"></div>

        <button id="btnBulkDownload" type="button" class="selection-action btn btn-primary">
            <i class="fa fa-download"></i>
            <span>Baixar</span>
        </button>

        <button id="btnBulkAddGroup" type="button" class="selection-action btn btn-success">
            <i class="fa fa-folder-plus"></i>
            <span>Adicionar</span>
        </button>

        <button id="btnBulkRemoveGroup" type="button" class="selection-action btn btn-danger" style="display: none;">
            <i class="fa fa-folder-minus"></i>
            <span>Remover</span>
        </button>

        <button id="btnBulkFinalizar" type="button" class="selection-action btn btn-warning text-dark d-flex align-items-center gap-2" style="display: none;">
            <i class="fa fa-check-circle m-0 p-0"></i>
            <span class="m-0 p-0">Finalizar</span>
        </button>

        <!-- Botão Convocação Individual Direta (visível só quando 2 selecionados) -->
        <button id="btnConvocacaoUnica" type="button" class="selection-action btn btn-info text-white d-none" title="Convocação Individual Direta (1 Termo + 1 TCN)">
            <i class="fa fa-envelope"></i>
            <span>Convocação Individual</span>
        </button>

        <button id="btnClearSelection" type="button" title="Limpar seleção">
            <i class="fa fa-times"></i>
        </button>
    </div>
    `;
    document.body.insertAdjacentHTML('beforeend', uiHtml);
}

function atualizarBarraFlutuante() {
    const checkeds = document.querySelectorAll('.tr-selecionada');
    const barra = document.getElementById('floatingSelectionBar');
    if (!barra) return;

    if (checkeds.length > 0) {
        barra.style.display = 'flex';
        document.getElementById('selectionCount').innerText = `${checkeds.length} processo(s)`;

        const temNaoFinalizado = Array.from(checkeds).some(row =>
            row.getAttribute('data-finalizado') === 'false' && !row.classList.contains('ja-finalizado')
        );

        const btnFinalizar = document.getElementById('btnBulkFinalizar');
        if (btnFinalizar) {
            btnFinalizar.style.display = temNaoFinalizado ? 'inline-flex' : 'none';
        }

        const filtroAtivo = document.getElementById("selectGrupo")?.value || "todos";
        const btnAdd = document.getElementById('btnBulkAddGroup');
        const btnRem = document.getElementById('btnBulkRemoveGroup');

        if (filtroAtivo.startsWith("grupo:")) {
            if (btnAdd) btnAdd.style.display = 'none';
            if (btnRem) btnRem.style.display = 'inline';
        } else {
            if (btnAdd) btnAdd.style.display = 'inline';
            if (btnRem) btnRem.style.display = 'none';
        }

        // Botão Convocação Individual Direta (exatamente 2 selecionados)
        const btnConvocacaoUnica = document.getElementById('btnConvocacaoUnica');
        if (btnConvocacaoUnica) {
            if (checkeds.length === 2) {
                btnConvocacaoUnica.classList.remove('d-none');
            } else {
                btnConvocacaoUnica.classList.add('d-none');
            }
        }
    } else {
        barra.style.display = 'none';
    }
}

// ===================================================
// EVENTOS GLOBAIS DE CLIQUE E MENU DE CONTEXTO (ASYNC)
// ===================================================
document.addEventListener('click', async e => {
    // 1. Seleção visual da linha
    const tr = e.target.closest('tr[data-id]');
    if (tr && tr.closest('#documents-table') && !e.target.closest('a') && !e.target.closest('button') && !e.target.closest('.info-icon')) {
        tr.classList.toggle('tr-selecionada');
        atualizarBarraFlutuante();
    }

    // 2. Esconder menu de botão direito se clicar fora
    const menu = document.getElementById('customContextMenu');
    if (menu && !e.target.closest('#customContextMenu')) {
        menu.style.display = 'none';
    }

    // 3. Limpar seleção na barra flutuante
    if (e.target.closest('#btnClearSelection')) {
        document.querySelectorAll('.tr-selecionada').forEach(row => row.classList.remove('tr-selecionada'));
        atualizarBarraFlutuante();
        return;
    }

    // 4. Botões individuais dentro da tabela
    const btnAddTab = e.target.closest(".btn-adicionar-ao-grupo, .btn-add-grupo");
    if (btnAddTab) {
        e.preventDefault();
        adicionarProcessoAoGrupo(btnAddTab.getAttribute("data-id"));
        return;
    }

    const btnRemTab = e.target.closest(".btn-remover-do-grupo");
    if (btnRemTab) {
        e.preventDefault();
        removerProcessoDoGrupo(btnRemTab.getAttribute("data-id"));
        return;
    }

    const btnCopy = e.target.closest('.btn-copy-link');
    if (btnCopy) {
        e.preventDefault();
        const link = btnCopy.getAttribute('data-link');
        if (link) navigator.clipboard.writeText(link).then(() => showToast("success", "Link copiado!"));
        return;
    }

    // 5. Barra Flutuante (Adicionar em Lote)
    if (e.target.closest('#btnBulkAddGroup')) {
        const selectedRows = Array.from(document.querySelectorAll('.tr-selecionada'));
        if (selectedRows.length === 0) return;

        const checkedsDocIDs = selectedRows.map(row => row.getAttribute('data-docid'));
        const listaGrupos = obterGrupos();
        const nomes = Object.keys(listaGrupos);

        if (nomes.length === 0) {
            Swal.fire('Nenhum grupo!', 'Crie um grupo primeiro no menu superior.', 'info');
            return;
        }

        Swal.fire({
            title: `Adicionar ${checkedsDocIDs.length} processo(s)`,
            input: 'select',
            inputOptions: nomes.reduce((acc, curr) => ({ ...acc, [curr]: curr }), {}),
            showCancelButton: true,
            confirmButtonText: 'Adicionar Todos'
        }).then(({ value: grupoAlvo }) => {
            if (grupoAlvo) {
                if (!listaGrupos[grupoAlvo]) listaGrupos[grupoAlvo] = [];
                let adicionados = 0;

                checkedsDocIDs.forEach(idStr => {
                    if (!listaGrupos[grupoAlvo].includes(String(idStr))) {
                        listaGrupos[grupoAlvo].push(String(idStr));
                        adicionados++;
                    }
                });

                salvarGrupos(listaGrupos);
                showToast("success", `${adicionados} processo(s) salvo(s) em ${grupoAlvo}`);

                document.querySelectorAll('.tr-selecionada').forEach(row => row.classList.remove('tr-selecionada'));
                atualizarBarraFlutuante();

                if (document.getElementById("selectGrupo").value !== "todos") {
                    filtrarMisto();
                }
            }
        });
    }

    // 6. Barra Flutuante (Remover em Lote)
    if (e.target.closest('#btnBulkRemoveGroup')) {
        const selectedRows = Array.from(document.querySelectorAll('.tr-selecionada'));
        if (selectedRows.length === 0) return;

        const checkedsDocIDs = selectedRows.map(row => row.getAttribute('data-docid'));
        const filtroAtivo = document.getElementById("selectGrupo")?.value;

        if (!filtroAtivo || !filtroAtivo.startsWith("grupo:")) return;
        const nomeGrupo = filtroAtivo.replace("grupo:", "");

        Swal.fire({
            title: `Remover processos?`,
            text: `Deseja remover ${checkedsDocIDs.length} processo(s) do grupo "${nomeGrupo}"?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'Sim, remover'
        }).then(({ isConfirmed }) => {
            if (isConfirmed) {
                let gruposAtuais = obterGrupos();

                if (gruposAtuais[nomeGrupo]) {
                    gruposAtuais[nomeGrupo] = gruposAtuais[nomeGrupo].filter(id => !checkedsDocIDs.includes(String(id)));
                    salvarGrupos(gruposAtuais);
                    showToast("success", `${checkedsDocIDs.length} processo(s) removido(s)`);

                    document.querySelectorAll('.tr-selecionada').forEach(row => row.classList.remove('tr-selecionada'));
                    atualizarBarraFlutuante();
                    filtrarMisto();
                }
            }
        });
    }

    // 7. Barra Flutuante (Download em Lote)
    if (e.target.closest('#btnBulkDownload')) {
        const selectedRows = Array.from(document.querySelectorAll('.tr-selecionada'));
        if (selectedRows.length === 0) return;

        const checkedsIDs = selectedRows.map(row => row.getAttribute('data-id')).filter(id => id);
        if (checkedsIDs.length === 0) return;

        showToast("info", `Iniciando o download de ${checkedsIDs.length} arquivo(s)...`);

        checkedsIDs.forEach((idAssinador, index) => {
            setTimeout(() => {
                const linkPDF = `https://assinadordigitalexterno.praiagrande.sp.gov.br/impressao/${idAssinador}`;
                let iframe = document.createElement("iframe");
                iframe.style.display = "none";
                iframe.src = linkPDF;
                document.body.appendChild(iframe);
                setTimeout(() => { iframe.remove(); }, 10000);
            }, index * 1000);
        });

        document.querySelectorAll('.tr-selecionada').forEach(row => row.classList.remove('tr-selecionada'));
        atualizarBarraFlutuante();
        return;
    }

    // 8. Opções do Menu de Botão Direito
    if (menu && e.target.closest('#ctx-baixar')) {
        e.preventDefault();
        const idAssinador = menu.getAttribute('data-idassinador');
        const linkPDF = `https://assinadordigitalexterno.praiagrande.sp.gov.br/impressao/${idAssinador}`;

        let iframe = document.getElementById("hidden-downloader");
        if (!iframe) {
            iframe = document.createElement("iframe");
            iframe.id = "hidden-downloader";
            iframe.style.display = "none";
            document.body.appendChild(iframe);
        }
        iframe.src = linkPDF;
        menu.style.display = 'none';
    } else if (menu && e.target.closest('#ctx-add-grupo')) {
        e.preventDefault();
        adicionarProcessoAoGrupo(menu.getAttribute('data-docid'));
        menu.style.display = 'none';
    } else if (menu && e.target.closest('#ctx-rem-grupo')) {
        e.preventDefault();
        removerProcessoDoGrupo(menu.getAttribute('data-docid'));
        menu.style.display = 'none';
    } else if (menu && e.target.closest('#ctx-monitorar')) {
        e.preventDefault();
        const idAssinador = menu.getAttribute("data-idassinador");
        const titulo = menu.getAttribute("data-titulo");
        const contagem = parseInt(menu.getAttribute("data-contagem")) || 0;

        const docId = menu.getAttribute("data-docid");
        const doc = todosDocumentos.find(d => String(d.ID) === String(docId));
        const locaisRequeridos = doc && doc.Locais && doc.Locais.results ? doc.Locais.results : [];

        buscarAssinaturas(idAssinador).then(assinaturas => {
            const assinantesIniciais = assinaturas.map(a => a.responsavel.trim().toUpperCase());
            chrome.runtime.sendMessage({
                action: "trackProcess",
                doc: {
                    idAssinador,
                    titulo,
                    contagemTotal: contagem,
                    locaisRequeridos: locaisRequeridos,
                    secretariasMap: typeof secretarias !== 'undefined' ? secretarias : [],
                    assinantesIniciais
                }
            }, (res) => {
                if (res && res.success) {
                    showToast("success", res.status === "adicionado" ? "Monitoramento Ativado!" : "Monitoramento Removido.");
                    atualizarSinosMonitoramento();
                } else {
                    Swal.fire("Limite Atingido", res?.error || "Erro ao monitorar.", "warning");
                }
            });
        });
        menu.style.display = 'none';
    }

    // 9. Marcar como Finalizado em Lote via API
    if (e.target.closest('#btnBulkFinalizar')) {
        const selectedRows = Array.from(document.querySelectorAll('.tr-selecionada')).filter(row =>
            row.getAttribute('data-finalizado') === 'false' && !row.classList.contains('ja-finalizado')
        );

        if (selectedRows.length === 0) return;

        const itensParaFinalizar = selectedRows.map(row => ({
            docid: row.getAttribute('data-docid')
        })).filter(item => item.docid);

        Swal.fire({
            title: `Finalizar ${itensParaFinalizar.length} processo(s)?`,
            text: "Os processos serão finalizados instantaneamente no sistema.",
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, finalizar',
            cancelButtonText: 'Cancelar'
        }).then((result) => {
            if (result.isConfirmed) {
                showToast("info", "Finalizando no servidor...");
                processarFinalizacaoEmSegundoPlano(itensParaFinalizar, selectedRows);
            }
        });
    }

    // 10. Convocação Individual Direta (exatamente 2 selecionados: 1 Termo + 1 TCN)
    if (e.target.closest('#btnConvocacaoUnica')) {
        const checkeds = document.querySelectorAll('.tr-selecionada');
        if (checkeds.length !== 2) return;

        const rows = Array.from(checkeds);
        const docs = rows.map(row => ({
            docid: row.getAttribute('data-docid'),
            idAssinador: row.getAttribute('data-id'),
            titulo: row.getAttribute('data-titulo'),
            link: row.getAttribute('data-link'),
            categoria: row.querySelector('td:nth-child(4)')?.textContent?.trim() || ''
        }));

        const ehTCN = (cat, title) => {
            const t = (cat + ' ' + title).toUpperCase();
            return t.includes('TCN') || t.includes('CIENCIA') || t.includes('CIÊNCIA') ||
            t.includes('NOTIFICACAO') || t.includes('NOTIFICAÇÃO') || t.includes('LC-01');
        };

        const normalizarBase = (str) => {
            if (!str) return '';
            return str
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase()
            .replace(/TCN|TERMO\s+DE\s+CIENCIA\s+E\s+NOTIFICACAO|ANEXO\s+LC-01|CONTRATO|TERMO|ATA|CIENCIA|CIÊNCIA|NOTIFICACAO|NOTIFICAÇÃO/gi, '')
            .replace(/[^A-Z0-9]/g, '')
            .trim();
        };

        const [docA, docB] = docs;
        const isTCNA = ehTCN(docA.categoria, docA.titulo);
        const isTCNB = ehTCN(docB.categoria, docB.titulo);

        if (isTCNA === isTCNB) {
            Swal.fire('Par inválido', 'Selecione exatamente 1 documento Principal (Contrato/Ata/Termo) e 1 Anexo TCN/Ciência/Notificação.', 'warning');
            return;
        }

        const principal = isTCNA ? docB : docA;
        const anexoTCN = isTCNA ? docA : docB;

        const basePrincipal = normalizarBase(principal.titulo);
        const baseAnexo = normalizarBase(anexoTCN.titulo);
        if (basePrincipal !== baseAnexo || !basePrincipal) {
            Swal.fire('Par inválido', 'Os dois documentos não parecem referir-se ao mesmo ajuste/empresa (nomes base diferentes após normalização).', 'warning');
            return;
        }

        const processData = await obterProcessosCompletosKanban();
        let opcoesHtml = '<option value="" selected>— Não vincular / Avulso —</option>';
        if (processData && Object.keys(processData).length > 0) {
            for (const [pid, pdata] of Object.entries(processData)) {
                if (!pdata.processNumber) continue;
                const board = pdata.board || 'Sem board';
                const prazo = pdata.dataPrazo ? ConvocacaoBridge.formatBR(ConvocacaoBridge.parseISO(pdata.dataPrazo)) : '—';
                opcoesHtml += `<option value="${pid}">${pdata.processNumber}</option>`;
            }
        }

        const { value: processoEscolhido, isConfirmed } = await Swal.fire({
            title: 'Convocação Individual Direta',
            html: `
                <div class="text-start mb-3">
                    <div class="fw-bold text-primary">Documentos validados:</div>
                    <div class="small text-muted">Principal: ${principal.titulo}</div>
                    <div class="small text-success">Anexo TCN: ${anexoTCN.titulo}</div>
                </div>
                <label class="form-label fw-bold">Vincular a processo do Kanban (opcional):</label>
                <select id="swalSelectProcessoUnico" class="form-select">${opcoesHtml}</select>
                `,
                showCancelButton: true,
                confirmButtonText: 'Abrir Convocação Individual',
                confirmButtonColor: '#0dcaf0',
                cancelButtonText: 'Cancelar',
                focusConfirm: false,
                preConfirm: () => {
                    return document.getElementById('swalSelectProcessoUnico')?.value || '';
                }
            });

        if (!isConfirmed) return;

        // Monta o par no mesmo formato esperado por salvarVinculacaoKanban
        const parSelecionado = [{
            principal: {
                ID: principal.docid,
                Title: principal.titulo,
                Link_x0020_Documento: principal.link
            },
            anexoTCN: {
                ID: anexoTCN.docid,
                Title: anexoTCN.titulo,
                Link_x0020_Documento: anexoTCN.link
            },
            isOrphanTCN: false
        }];

        // Se o usuário selecionou um processo do Kanban, vincula efetivamente no subKanbanData e processData
        if (processoEscolhido) {
            await salvarVinculacaoKanban(
                processoEscolhido,
                parSelecionado,
                "Convocação Individual Direta",
                processData
            );
        }

        const tempData = {
            linkPrincipal: principal.link,
            linkTCN: anexoTCN.link,
            tituloPrincipal: principal.titulo,
            idAssinadorPrincipal: principal.idAssinador,
            idAssinadorTCN: anexoTCN.idAssinador,
            processId: processoEscolhido || null
        };

        await chrome.storage.local.set({ convocacaoUnicaTemp: tempData });

        const url = `tools/Emails/convocacao_individual.html?modo=unico${processoEscolhido ? '&processId=' + encodeURIComponent(processoEscolhido) : ''}`;
        window.open(url, '_blank');
    }
});

// Ação de Clique Direito (Abrir Menu)
document.addEventListener('contextmenu', e => {
    const tr = e.target.closest('tr[data-id]');
    if (tr && tr.closest('#documents-table')) {
        e.preventDefault();

        injetarElementosDeInterface();
        const menu = document.getElementById('customContextMenu');
        const idAssinador = tr.getAttribute('data-id');

        if (!tr.classList.contains('tr-selecionada')) {
            document.querySelectorAll('#documents-table tr.tr-selecionada').forEach(row => row.classList.remove('tr-selecionada'));
            tr.classList.add('tr-selecionada');
            atualizarBarraFlutuante();
        }

        menu.setAttribute('data-idassinador', idAssinador);
        menu.setAttribute('data-docid', tr.getAttribute('data-docid'));
        menu.setAttribute('data-titulo', tr.getAttribute('data-titulo'));
        menu.setAttribute('data-contagem', tr.getAttribute('data-contagem'));

        const filtroAtivo = document.getElementById("selectGrupo")?.value || "todos";
        document.getElementById('ctx-rem-grupo-container').style.display = filtroAtivo.startsWith("grupo:") ? 'block' : 'none';

        chrome.storage.local.get(['processosMonitorados'], (result) => {
            const monitorados = result.processosMonitorados || [];
            const sendoVigiado = monitorados.some(p => String(p.idAssinador) === String(idAssinador));

            const txtSino = document.getElementById('ctx-monitor-text');
            const iconSino = document.getElementById('ctx-monitor-icon');

            if (sendoVigiado) {
                txtSino.innerText = "Parar de Acompanhar";
                iconSino.className = "fa-solid fa-bell-slash text-secondary me-2";
            } else {
                txtSino.innerText = "Ativar Monitoramento";
                iconSino.className = "fa-regular fa-bell text-warning me-2";
            }

            menu.style.display = 'block';

            let x = e.pageX;
            let y = e.pageY;

            const limiteX = window.innerWidth + window.scrollX;
            const limiteY = window.innerHeight + window.scrollY;

            if (x + 230 > limiteX) x = limiteX - 240;
            if (y + 160 > limiteY) y = limiteY - 170;

            menu.style.left = x + 'px';
            menu.style.top = y + 'px';
        });
    }
});

// ===================================================
// ATUALIZAÇÃO VISUAL DOS SININHOS DE MONITORAMENTO
// ===================================================
function atualizarSinosMonitoramento() {
    chrome.storage.local.get(['processosMonitorados'], (result) => {
        const monitorados = result.processosMonitorados || [];
        const idsMonitorados = monitorados.map(p => String(p.idAssinador));

        document.querySelectorAll('.badge-monitorado').forEach(el => el.remove());

        document.querySelectorAll('#documents-table tbody tr').forEach(tr => {
            const idAssinador = String(tr.getAttribute('data-id'));

            if (idsMonitorados.includes(idAssinador)) {
                const iconeInfo = tr.querySelector('.info-icon');
                if (iconeInfo) {
                    iconeInfo.insertAdjacentHTML('beforebegin', `
                        <i class="fa-solid fa-bell text-warning ms-1 badge-monitorado" 
                           data-bs-toggle="tooltip" 
                           data-bs-placement="right" 
                           data-bs-title="Processo sendo monitorado em tempo real">
                        </i>
                    `);
                }
            }
        });

        if (typeof initializeTooltips === 'function') {
            initializeTooltips();
        }
    });
}

async function processarFinalizacaoEmSegundoPlano(itens, rowsHtmlSelecionadas) {
    try {
        const resDigest = await fetch("https://www.intra.pg/SEAD/_api/contextinfo", {
            method: "POST",
            headers: { "Accept": "application/json;odata=verbose" },
            credentials: "include"
        });
        const dataDigest = await resDigest.json();
        const digestValue = dataDigest.d.GetContextWebInformation.FormDigestValue;

        const resList = await fetch("https://www.intra.pg/SEAD/_api/web/lists(guid'DA67FC64-1B63-4608-B859-8DE4BC9B1FD8')", {
            method: "GET",
            headers: { "Accept": "application/json;odata=verbose" },
            credentials: "include"
        });
        const dataList = await resList.json();
        const entityTypeName = dataList.d.ListItemEntityTypeFullName;

        for (const [index, item] of itens.entries()) {
            const updateRes = await fetch(`https://www.intra.pg/SEAD/_api/web/lists(guid'DA67FC64-1B63-4608-B859-8DE4BC9B1FD8')/items(${item.docid})`, {
                method: "POST",
                headers: {
                    "Accept": "application/json;odata=verbose",
                    "Content-Type": "application/json;odata=verbose",
                    "X-RequestDigest": digestValue,
                    "IF-MATCH": "*",
                    "X-HTTP-Method": "MERGE"
                },
                credentials: "include",
                body: JSON.stringify({
                    "__metadata": { "type": entityTypeName },
                    "Finalidado": true
                })
            });

            if (updateRes.ok && rowsHtmlSelecionadas[index]) {
                rowsHtmlSelecionadas[index].classList.add('ja-finalizado');
                rowsHtmlSelecionadas[index].classList.remove('tr-selecionada');
                rowsHtmlSelecionadas[index].style.opacity = '0.5';
                rowsHtmlSelecionadas[index].setAttribute('data-finalizado', 'true');
            }

            await new Promise(r => setTimeout(r, 200));
        }

        showToast("success", "Processos finalizados com sucesso!");
        atualizarBarraFlutuante();
    } catch (error) {
        console.error("Erro ao finalizar via API:", error);
        showToast("error", "Ocorreu um erro na comunicação com o sistema.");
    }
}

// ------------------------------
// Busca (10k)
// ------------------------------
function normalizarParaBusca(str) {
    if (!str) return "";
    return str.toString().toLowerCase().replace(/[\.\-\/]/g, "").trim();
}

async function executarBusca(termoManual = null) {
    const input = document.getElementById("Busca");
    const valorOriginal = termoManual !== null ? termoManual : (input ? input.value : "");
    const valorLimpo = normalizarParaBusca(valorOriginal);

    if (valorOriginal.trim() === "") {
        aplicarModoVisualizacao(todosDocumentos);
        return;
    }

    showLoading();

    if (termoManual && input) {
        input.value = termoManual;
    }

    const lista = await buscarListaCompleta();

    let resultados = lista.filter(item => {
        if (item.Categoria && String(item.Categoria).toLowerCase().trim() === "empenho") {
            return false;
        }

        const tituloLimpo = normalizarParaBusca(item.Title);
        const link = sanitizeLinkField(item.Link_x0020_Documento);
        const idAssinadorItem = extrairIdAssinador(link);
        const idLimpo = normalizarParaBusca(idAssinadorItem);
        const categoriaLimpa = normalizarParaBusca(item.Categoria || "");

        return tituloLimpo.includes(valorLimpo) || (idLimpo && idLimpo === valorLimpo) || categoriaLimpa.includes(valorLimpo);
    });

    const filtroAtivo = document.getElementById("selectGrupo")?.value;
    if (filtroAtivo && filtroAtivo !== "todos") {
        if (filtroAtivo.startsWith("criador:")) {
            const nomeCriador = filtroAtivo.replace("criador:", "");
            resultados = resultados.filter(doc => doc.Author?.Title?.includes(nomeCriador));
        } else if (filtroAtivo.startsWith("grupo:")) {
            const nomeGrupo = filtroAtivo.replace("grupo:", "");
            const grupos = obterGrupos();
            const idsNoGrupo = (grupos[nomeGrupo] || []).map(id => String(id));
            resultados = resultados.filter(doc => idsNoGrupo.includes(String(doc.ID)));
        }
    }

    aplicarModoVisualizacao(resultados);
    hideLoading();
}

function atualizarContagem(count) {
    if (countDocsElement) {
        countDocsElement.textContent = `${count} Documento${count !== 1 ? 's' : ''}`;
    }
}

async function loadAssinador() {
    if (!documentsList) {
        console.error("Container 'documents-list' não encontrado no HTML.");
        return;
    }
    showLoading();
    documentsList.innerHTML = "<p>Carregando documentos...</p>";

    const items = await fetchDocuments();

    const SECRETARIAS_PROIBIDAS = [
        "SESAP", "SETRAN", "SEDUC", "SEFIN", "SUBJUV",
        "SEEL", "SEAS", "SEG", "GP", "SEHAB", "SEAD"
    ];

    const filtrados = (items || []).filter(doc => {
        if (doc.Categoria && String(doc.Categoria).toLowerCase().trim() == "empenho") {
            return false;
        }
        if (!doc.Title) return false;

        const titulo = String(doc.Title).toUpperCase().trim();
        if (/EMP/i.test(titulo)) return false;
        if (/ESTORNO/i.test(titulo)) return false;

        const secretaria = titulo.split(" ")[0];
        if (SECRETARIAS_PROIBIDAS.includes(secretaria)) return false;
        return true;
    });

    todosDocumentos = filtrados;

    hideLoading();
    renderizarOpcoesMistas();
    aplicarModoVisualizacao(todosDocumentos);
    preloadListaBusca();
}

function aplicarModoVisualizacao(listaParaExibir = todosDocumentos) {
    atualizarContagem(listaParaExibir.length);
    renderTabela(listaParaExibir || []);
}

async function verificarParametrosURL() {
    const urlParams = new URLSearchParams(window.location.search);
    const termoBusca = urlParams.get('busca');
    if (termoBusca) {
        setTimeout(() => {
            executarBusca(termoBusca);
        }, 500);
    }
}

async function limparCacheBusca() {
    try {
        listaBusca = [];
        const db = await abrirDB();

        return new Promise((resolve, reject) => {
            const tx = db.transaction([STORE_DOCS, STORE_META], "readwrite");
            tx.objectStore(STORE_DOCS).clear();
            tx.objectStore(STORE_META).clear();

            tx.oncomplete = () => {
                console.log("🧹 Cache do IndexedDB limpo com sucesso!");
                if (typeof showToast === "function") showToast("success", "Cache de busca limpo!");
                resolve(true);
            };

            tx.onerror = () => {
                console.error("❌ Erro ao limpar o cache do IndexedDB:", tx.error);
                reject(tx.error);
            };
        });
    } catch (error) {
        console.error("Erro na rotina de limpeza de cache:", error);
    }
}

// ============================================================
// VINCULAR GRUPO AO KANBAN
// ============================================================

document.getElementById("btnVincularKanban")?.addEventListener("click", async function () {
    const selectGrupo = document.getElementById("selectGrupo");
    const valorSelecionado = selectGrupo?.value;

    if (!valorSelecionado || !valorSelecionado.startsWith("grupo:")) {
        Swal.fire("Aviso", "Selecione um grupo primeiro.", "warning");
        return;
    }

    const nomeGrupo = valorSelecionado.replace("grupo:", "");
    await vincularGrupoAoKanban(nomeGrupo);
});

async function vincularGrupoAoKanban(nomeGrupo) {
    // 1. Carrega documentos (prioriza todosDocumentos em memória + cache completo)
    const listaCompleta = await buscarListaCompleta();
    const mapaDocs = new Map();
    (listaCompleta || []).forEach(d => mapaDocs.set(String(d.ID), d));
    (todosDocumentos || []).forEach(d => mapaDocs.set(String(d.ID), d));

    if (mapaDocs.size === 0) {
        Swal.fire("Erro", "Não foi possível carregar a lista de documentos.", "error");
        return;
    }

    // 2. Obtém IDs do grupo selecionado
    const grupos = obterGrupos();
    const idsGrupo = (grupos[nomeGrupo] || []).map(id => String(id));
    if (idsGrupo.length === 0) {
        Swal.fire("Aviso", `O grupo "${nomeGrupo}" está vazio.`, "info");
        return;
    }

    // 3. Filtra documentos do grupo
    const docsGrupo = idsGrupo
    .map(id => mapaDocs.get(id))
    .filter(Boolean);

    if (docsGrupo.length === 0) {
        Swal.fire("Aviso", "Nenhum documento encontrado para este grupo.", "info");
        return;
    }

    // 4. Agrupa em pares: Principal + Anexo TCN
    const pares = agruparDocumentosEmPares(docsGrupo);

    // 5. Lê processData via ConvocacaoBridge ou busca no chrome.storage.local o objeto que contém processNumber
    let processData = {};
    if (typeof ConvocacaoBridge !== "undefined" && typeof ConvocacaoBridge.getProcessData === "function") {
        processData = await obterProcessosCompletosKanban();
    }

    const temProcessNumber = (obj) => {
        if (!obj || typeof obj !== "object") return false;
        return Object.values(obj).some(v => v && typeof v === "object" && v.processNumber);
    };

    if (!temProcessNumber(processData)) {
        processData = await new Promise((resolve) => {
            chrome.storage.local.get(null, (allStorage) => {
                // 1º: verifica se alguma chave raiz do storage já é um mapa com .processNumber
                for (const [key, val] of Object.entries(allStorage)) {
                    if (temProcessNumber(val)) {
                        resolve(val);
                        return;
                    }
                }

                // 2º: verifica se os cards estão dentro de boards/columns (ex: kanbanState)
                const extraido = {};
                for (const val of Object.values(allStorage)) {
                    if (!val || typeof val !== "object") continue;
                    // Procura arrays de cards ou objetos aninhados com processNumber
                    const buscarRecursivo = (node, boardNome = "") => {
                        if (!node || typeof node !== "object") return;
                        if (Array.isArray(node)) {
                            node.forEach(item => {
                                if (item && typeof item === "object" && item.processNumber) {
                                    const pid = item.id || item.processId || item.processNumber;
                                    extraido[pid] = { ...item, board: item.board || boardNome || "Geral" };
                                } else {
                                    buscarRecursivo(item, boardNome);
                                }
                            });
                            return;
                        }
                        if (node.processNumber) {
                            const pid = node.id || node.processId || node.processNumber;
                            extraido[pid] = { ...node, board: node.board || boardNome || "Geral" };
                            return;
                        }
                        const proximoBoard = node.title || node.name || node.board || boardNome;
                        for (const child of Object.values(node)) {
                            if (child && typeof child === "object") {
                                buscarRecursivo(child, proximoBoard);
                            }
                        }
                    };
                    buscarRecursivo(val);
                }

                resolve(Object.keys(extraido).length > 0 ? extraido : (allStorage.processData || {}));
            });
        });
    }

    if (!processData || Object.keys(processData).length === 0) {
        Swal.fire("Erro", "Nenhum processo encontrado no Kanban principal.", "error");
        return;
    }

    // 6. Prepara opções do <select> usando estritamente processNumber
    const opcoesKanban = prepararOpcoesKanban(processData, pares, nomeGrupo);

    if (opcoesKanban.length === 0) {
        console.warn("[VincularKanban] Nenhum item com processNumber encontrado em:", processData);
        Swal.fire("Aviso", "Nenhum card com número de processo (processNumber) foi encontrado no Kanban.", "warning");
        return;
    }

    // 7. Exibe modal Swal
    const { value: processoEscolhido } = await Swal.fire({
        title: `Vincular Grupo: <strong>${nomeGrupo}</strong>`,
        html: gerarHtmlModalVinculacao(pares, opcoesKanban),
        width: "900px",
        showCancelButton: true,
        confirmButtonText: "Confirmar Vinculação",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#198754",
        focusConfirm: false,
        preConfirm: () => {
            const select = document.getElementById("swal-select-processo");
            if (!select || !select.value) {
                Swal.showValidationMessage("Selecione um processo do Kanban");
                return false;
            }
            return select.value;
        },
        didOpen: () => {
            const select = document.getElementById("swal-select-processo");
            if (select) {
                destacarCardsCorrespondentes(select, pares);
            }
        }
    });

    if (!processoEscolhido) return;

    // 8. Salva no subKanbanData e processData
    await salvarVinculacaoKanban(processoEscolhido, pares, nomeGrupo, processData);

    const opcaoSelecionada = opcoesKanban.find(o => String(o.processId) === String(processoEscolhido));
    Swal.fire({
        icon: "success",
        title: "Vinculado com sucesso!",
        text: `Grupo "${nomeGrupo}" vinculado ao processo ${opcaoSelecionada?.processNumber || processoEscolhido}.`,
        timer: 2500,
        showConfirmButton: false
    });
}

function agruparDocumentosEmPares(docs) {
    const ehAnexoTCN = (doc) => {
        const textoCompleto = `${doc.Categoria || ""} ${doc.Title || ""}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase();

        return (
            textoCompleto.includes("TCN") ||
            textoCompleto.includes("CIENCIA") ||
            textoCompleto.includes("NOTIFICACAO") ||
            textoCompleto.includes("LC-01") ||
            textoCompleto.includes("LC 01")
        );
    };

    // Extrai a base limpa (remove palavras do tipo de documento para sobrar só empresa/número)
    const extrairBaseLimpa = (titulo) => {
        if (!titulo) return "";
        return titulo
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/\b(TERMO\s+DE\s+CIENCIA\s+E\s+DE?\s*NOTIFICACAO|ANEXO\s+LC[\s-]*01|TCN|CONTRATO|TERMO\s+ADITIVO|ADITIVO|TERMO|ATA\s+DE\s+REGISTRO\s+DE\s+PRECOS|ATA|CIENCIA|NOTIFICACAO|N[º°o]?)\b/g, " ")
        .replace(/[^A-Z0-9]/g, "")
        .trim();
    };

    const principais = [];
    const anexos = [];

    for (const doc of docs) {
        if (ehAnexoTCN(doc)) {
            anexos.push(doc);
        } else {
            principais.push(doc);
        }
    }

    const pares = [];
    const anexosUsados = new Set();

    for (const principal of principais) {
        const basePrincipal = extrairBaseLimpa(principal.Title);
        let anexoEncontrado = null;
        let idxAnexo = -1;

        for (let i = 0; i < anexos.length; i++) {
            if (anexosUsados.has(i)) continue;
            const baseAnexo = extrairBaseLimpa(anexos[i].Title);

            if (
                basePrincipal &&
                baseAnexo &&
                (basePrincipal === baseAnexo ||
                   baseAnexo.includes(basePrincipal) ||
                   basePrincipal.includes(baseAnexo))
            ) {
                anexoEncontrado = anexos[i];
                idxAnexo = i;
                break;
            }
        }

        if (anexoEncontrado) {
            anexosUsados.add(idxAnexo);
            pares.push({ principal, anexoTCN: anexoEncontrado });
        } else {
            pares.push({ principal, anexoTCN: null });
        }
    }

    // TCNs que sobraram sem principal correspondente
    for (let i = 0; i < anexos.length; i++) {
        if (!anexosUsados.has(i)) {
            pares.push({ principal: anexos[i], anexoTCN: null, isOrphanTCN: true });
        }
    }

    return pares;
}

function prepararOpcoesKanban(processData, pares, nomeGrupo = "") {
    const limparNumero = (str) => String(str || "").replace(/[\.\-\s]/g, "").toUpperCase();
    const grupoLimpo = limparNumero(nomeGrupo);
    const grupoDigitos = String(nomeGrupo || "").replace(/\D/g, "");

    const processosNosTitulos = new Set();
    for (const { principal, anexoTCN } of pares) {
        for (const doc of [principal, anexoTCN].filter(Boolean)) {
            const matches = (doc.Title || "").match(/(\d{1,6}(?:\.\d{3})?\/\d{4})/g);
            if (matches) matches.forEach(m => processosNosTitulos.add(limparNumero(m)));
        }
    }

    const opcoes = [];
    for (const [processId, data] of Object.entries(processData)) {
        if (!data || typeof data !== "object" || !data.processNumber) continue;

        const processNumber = String(data.processNumber).trim();
        const pnLimpo = limparNumero(processNumber);
        const pnDigitos = processNumber.replace(/\D/g, "");
        const board = data.board || data.coluna || data.status || "Geral";
        const objeto = data.objeto || data.empresa || "";

        let dataPrazo = "—";
        if (data.dataPrazo) {
            dataPrazo = (typeof ConvocacaoBridge !== "undefined" && ConvocacaoBridge.formatBR)
                ? ConvocacaoBridge.formatBR(ConvocacaoBridge.parseISO(data.dataPrazo))
                : data.dataPrazo;
        }

        const extraInfo = objeto ? ` — ${truncar(objeto, 35)}` : "";
        const titulo = `${processNumber}${extraInfo}`;

        // Prioridade 1: match com o nome do grupo
        const matchGrupo = (
            (grupoLimpo && (pnLimpo.includes(grupoLimpo) || grupoLimpo.includes(pnLimpo))) ||
            (grupoDigitos.length >= 4 && (pnDigitos.includes(grupoDigitos) || grupoDigitos.includes(pnDigitos)))
        );

        // Prioridade 2: match com números encontrados nos títulos dos documentos
        const matchTitulo = [...processosNosTitulos].some(
            pn => pnLimpo.includes(pn) || pn.includes(pnLimpo)
        );

        const temMatch = matchGrupo || matchTitulo;

        opcoes.push({
            processId,
            processNumber,
            board,
            dataPrazo,
            titulo,
            temMatch,
            matchGrupo
        });
    }

    opcoes.sort((a, b) => {
        if (a.matchGrupo !== b.matchGrupo) return b.matchGrupo - a.matchGrupo;
        if (a.temMatch !== b.temMatch) return b.temMatch - a.temMatch;
        if (a.board !== b.board) return a.board.localeCompare(b.board);
        return a.processNumber.localeCompare(b.processNumber, undefined, { numeric: true });
    });

    return opcoes;
}

function gerarHtmlModalVinculacao(pares, opcoesKanban) {
    let html = `
        <style>
            #swal-vinculacao-resumo { max-height: 300px; overflow-y: auto; margin-bottom: 1rem; }
            .par-row { display: flex; gap: 0.5rem; padding: 0.5rem; border-bottom: 1px solid #dee2e6; font-size: 0.85rem; }
            .par-principal { flex: 1; }
            .par-anexo { flex: 1; color: #198754; }
            .par-orphan { color: #dc3545; font-style: italic; }
            .par-label { font-weight: 600; min-width: 80px; }
            #swal-select-processo {
                width: 100%; padding: 0.5rem; font-size: 0.9rem;
            }
            .opcao-match { font-weight: 600; }
            .optgroup-label { font-weight: 700; }
        </style>
        <div id="swal-vinculacao-resumo">
            <div class="fw-bold mb-2 text-primary">Pares identificados (${pares.length}):</div>
    `;

    for (const { principal, anexoTCN, isOrphanTCN } of pares) {
        if (isOrphanTCN) {
            html += `
                <div class="par-row par-orphan">
                    <span class="par-label">TCN órfão:</span>
                    <span>${principal.Title}</span>
                </div>
            `;
        } else {
            html += `
                <div class="par-row">
                    <span class="par-label">Principal:</span>
                    <span class="par-principal" title="${principal.Title}">${truncar(principal.Title, 60)}</span>
                </div>
            `;
            if (anexoTCN) {
                html += `
                    <div class="par-row">
                        <span class="par-label">Anexo TCN:</span>
                        <span class="par-anexo" title="${anexoTCN.Title}">${truncar(anexoTCN.Title, 60)}</span>
                    </div>
                `;
            } else {
                html += `
                    <div class="par-row">
                        <span class="par-label">Anexo TCN:</span>
                        <span class="text-muted fst-italic">— não encontrado —</span>
                    </div>
                `;
            }
        }
    }

    html += `</div>`;

    html += `
        <label for="swal-select-processo" class="form-label fw-bold">Selecione o processo no Kanban:</label>
        <select id="swal-select-processo" class="form-select text-dark" required>
            <option value="" disabled selected>— Escolha um processo —</option>
    `;

    let boardAtual = null;
    for (const op of opcoesKanban) {
        if (op.board !== boardAtual) {
            if (boardAtual !== null) html += `</optgroup>`;
            html += `<optgroup label="${op.board}" class="optgroup-label">`;
            boardAtual = op.board;
        }
        const matchClass = op.temMatch ? "opcao-match" : "";
        html += `<option value="${op.processId}" class="${matchClass}" data-process-number="${op.processNumber}">${op.titulo}</option>`;
    }
    if (boardAtual !== null) html += `</optgroup>`;

    html += `</select>`;

    return html;
}

function tornarSelectPesquisavel(select) {
    if (select.dataset.searchable === "true") return;
    select.dataset.searchable = "true";

    const wrapper = document.createElement("div");
    wrapper.style.cssText = "position: relative;";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "form-control mb-2";
    input.placeholder = "🔍 Digite para filtrar processos...";
    input.style.cssText = "width: 100%;";

    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(input);
    wrapper.appendChild(select);

    input.addEventListener("input", () => {
        const termo = input.value.toLowerCase().trim();
        for (const opt of select.options) {
            if (!opt.value) continue;
            const texto = opt.textContent.toLowerCase();
            opt.style.display = texto.includes(termo) ? "" : "none";
        }
    });

    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            select.focus();
        }
    });
}

function destacarCardsCorrespondentes(select, pares) {
    for (const opt of select.options) {
        if (opt.classList.contains("opcao-match")) {
            opt.selected = true;
            break;
        }
    }
}

function truncar(str, max) {
    if (!str) return "";
    return str.length > max ? str.substring(0, max) + "…" : str;
}

async function salvarVinculacaoKanban(processId, pares, nomeGrupo, processData) {
 const subKanbanAtual = await ConvocacaoBridge.getSubKanbanData(processId) || {};

 for (const { principal, anexoTCN, isOrphanTCN } of pares) {
    if (isOrphanTCN) continue;

    const empresaKey = gerarChaveEmpresa(principal.Title);
    if (!empresaKey) continue;

    const sharepointId = String(principal.ID);
    const idAssinador = extrairIdAssinador(principal.Link_x0020_Documento) || "";
    const linkAssinador = sanitizeLinkField(principal.Link_x0020_Documento) || "";

    let anexoTCNData = null;
    if (anexoTCN) {
        anexoTCNData = {
            sharepointId: String(anexoTCN.ID),
            idAssinador: extrairIdAssinador(anexoTCN.Link_x0020_Documento) || "",
            titulo: anexoTCN.Title,
            link: sanitizeLinkField(anexoTCN.Link_x0020_Documento) || "",
            assinadoDigital: false
        };
    }

    const empresaExistente = subKanbanAtual[empresaKey];

    subKanbanAtual[empresaKey] = {
        ...empresaExistente,
        id: empresaKey,
        nomeAbreviado: extrairNomeEmpresa(principal.Title) || empresaKey,
        assinadorDocs: {
            principal: {
                sharepointId,
                idAssinador,
                titulo: principal.Title,
                link: linkAssinador,
                assinadoDigital: empresaExistente?.assinadorDocs?.principal?.assinadoDigital || false
            },
            anexoTCN: anexoTCNData
        },
        incluirTCN: !!anexoTCNData,
        ata: empresaExistente?.ata || extrairNumeroAta(principal.Title) || "",
        status: empresaExistente?.status || "Pendente"
    };
}

await ConvocacaoBridge.setSubKanbanData(processId, subKanbanAtual);

const procData = processData[processId] || {};
await ConvocacaoBridge.updateProcessData(processId, {
    grupoAssinadorVinculado: nomeGrupo,
    history: [
        ...(procData.history || []),
        {
            date: Date.now(),
            action: `Grupo do Assinador "${nomeGrupo}" vinculado (${pares.length} pares de documentos)`
        }
    ]
});

console.log(`[VincularKanban] Processo ${processId} atualizado com grupo "${nomeGrupo}"`);
}

function gerarChaveEmpresa(titulo) {
    if (!titulo) return null;
    const partes = titulo.split(/[-–—]/).map(p => p.trim()).filter(Boolean);
    if (partes.length >= 2) {
        return partes[0].replace(/[^A-Z0-9]/gi, "_").substring(0, 50);
    }
    return titulo.replace(/[^A-Z0-9]/gi, "_").substring(0, 50);
}

function extrairNomeEmpresa(titulo) {
    if (!titulo) return null;
    const partes = titulo.split(/[-–—]/).map(p => p.trim()).filter(Boolean);
    if (partes.length >= 2) return partes[0];
    return partes[0] || null;
}

function extrairNumeroAta(titulo) {
    if (!titulo) return "";
    const match = titulo.match(/(\d{1,5}\/\d{4})/);
    return match ? match[1] : "";
}

async function obterProcessosCompletosKanban() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['processData', 'processTags'], (res) => {
            const processData = res.processData || {};
            const processTags = res.processTags || {};
            const consolidado = {};

            // 1. Copia tudo de processData
            for (const [pid, pdata] of Object.entries(processData)) {
                consolidado[pid] = { ...pdata };
            }

            // 2. Completa processNumber e board a partir de processTags
            for (const [key, tag] of Object.entries(processTags)) {
                const pid = tag.processId || key.split('-')[0];
                if (!pid) continue;
                if (!consolidado[pid]) consolidado[pid] = {};
                if (!consolidado[pid].processNumber && tag.processNumber) {
                    consolidado[pid].processNumber = tag.processNumber;
                }
                if (!consolidado[pid].board && tag.isBoardTag && tag.name) {
                    consolidado[pid].board = tag.name;
                }
            }
            resolve(consolidado);
        });
    });
}


// ===================================================
// INICIALIZAÇÃO ÚNICA E LIMPA
// ===================================================
document.addEventListener('DOMContentLoaded', () => {
    injetarElementosDeInterface();
    atualizarSelectGrupos();

    loadAssinador().then(() => {
        verificarParametrosURL();
    });

    const btnVoltar = document.getElementById('VoltaAssinador');
    if (btnVoltar) {
        btnVoltar.addEventListener("click", (event) => {
            event.preventDefault();
            chrome.storage.local.remove("assinador_preferencia", () => {
                chrome.runtime.sendMessage({ action: "goToOriginalAssinador" });
            });
        });
    }

    document.getElementById('btnCriarGrupo')?.addEventListener('click', criarNovoGrupo);
    document.getElementById('btnGerenciarGrupos')?.addEventListener('click', deletarGrupoAtual);
    document.getElementById("selectGrupo")?.addEventListener("change", filtrarMisto);

    document.getElementById("Busca")?.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
            e.preventDefault();
            executarBusca();
        }
    });
});