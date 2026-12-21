window.addEventListener('load', () => {
    initSecretariasAutocomplete();
    initContratadosAutocomplete();
    initSidebarAudesp();
});

// ==========================================
// 1. LÓGICA DAS SECRETARIAS (Dados Estáticos)
// ==========================================
function initSecretariasAutocomplete() {
    const inputDoc = document.querySelector('input[name="numDocContratante"]') || document.getElementById('numDocContratante');
    const inputNome = document.querySelector('input[name="nomeContratante"]') || document.getElementById('nomeContratante');

    if (!inputDoc || !inputNome) {
        setTimeout(initSecretariasAutocomplete, 1500);
        return;
    }

    const dataListNome = document.createElement('datalist');
    dataListNome.id = 'lista-nomes-secretarios';
    
    const dataListDoc = document.createElement('datalist');
    dataListDoc.id = 'lista-docs-secretarios';

    secretarias.forEach(sec => {
        const optionNome = document.createElement('option');
        optionNome.value = sec.nome;
        optionNome.textContent = sec.secretaria; 
        dataListNome.appendChild(optionNome);

        const optionDoc = document.createElement('option');
        optionDoc.value = sec.cpf; 
        optionDoc.textContent = sec.nome;
        dataListDoc.appendChild(optionDoc);
    });

    document.body.appendChild(dataListNome);
    document.body.appendChild(dataListDoc);

    inputNome.setAttribute('list', dataListNome.id);
    inputDoc.setAttribute('list', dataListDoc.id);
    inputNome.setAttribute('autocomplete', 'off');
    inputDoc.setAttribute('autocomplete', 'off');

    inputNome.addEventListener('input', (e) => {
        const selecionado = secretarias.find(s => s.nome === e.target.value);
        if (selecionado) inputDoc.value = selecionado.cpf;
    });

    inputDoc.addEventListener('input', (e) => {
        const valorDigitado = e.target.value.trim();
        const selecionado = secretarias.find(s => s.cpf === valorDigitado || s.cpf.replace(/\D/g, '') === valorDigitado.replace(/\D/g, ''));
        if (selecionado) inputNome.value = selecionado.nome;
    });
}

// ==========================================
// 2. LÓGICA DOS CONTRATADOS (Dados Dinâmicos)
// ==========================================
function initContratadosAutocomplete() {
    const inputDoc = document.getElementById('numDocContratado') || document.querySelector('input[name="numDocContratado"]');
    const inputNome = document.getElementById('nomeContratado') || document.querySelector('input[name="nomeContratado"]') || document.getElementById('nomeContratadoConclusao') || document.querySelector('input[name="nomeContratadoConclusao"]');
    const btnSalvar = document.getElementById('ajusteConclusaoContratadoBtn');

    if (!inputDoc || !inputNome || !btnSalvar) {
        setTimeout(initContratadosAutocomplete, 1500);
        return;
    }

    const dataListDoc = document.createElement('datalist');
    dataListDoc.id = 'lista-docs-contratados';
    
    const dataListNome = document.createElement('datalist');
    dataListNome.id = 'lista-nomes-contratados';

    document.body.appendChild(dataListDoc);
    document.body.appendChild(dataListNome);

    inputDoc.setAttribute('list', dataListDoc.id);
    inputNome.setAttribute('list', dataListNome.id);
    inputDoc.setAttribute('autocomplete', 'off');
    inputNome.setAttribute('autocomplete', 'off');

    carregarListasContratados();

    btnSalvar.addEventListener('click', () => {
        const doc = inputDoc.value.trim();
        const nome = inputNome.value.trim();

        if (doc && nome) {
            chrome.storage.local.get(['contratados_salvos'], (result) => {
                let contratados = result.contratados_salvos || [];
                const index = contratados.findIndex(c => c.doc === doc);
                if (index === -1) {
                    contratados.push({ doc, nome }); 
                } else {
                    contratados[index].nome = nome; 
                }

                chrome.storage.local.set({ contratados_salvos: contratados }, () => {
                    atualizarDatalists(contratados);
                });
            });
        }
    });

    inputNome.addEventListener('input', (e) => {
        chrome.storage.local.get(['contratados_salvos'], (result) => {
            const contratados = result.contratados_salvos || [];
            const selecionado = contratados.find(c => c.nome === e.target.value);
            if (selecionado) inputDoc.value = selecionado.doc;
        });
    });

    inputDoc.addEventListener('input', (e) => {
        chrome.storage.local.get(['contratados_salvos'], (result) => {
            const contratados = result.contratados_salvos || [];
            const valorDoc = e.target.value.trim().replace(/\D/g, '');
            const selecionado = contratados.find(c => String(c.doc || '').trim() === e.target.value.trim() || String(c.doc || '').replace(/\D/g, '') === valorDoc);
            if (selecionado) inputNome.value = selecionado.nome;
        });
    });
}

function carregarListasContratados() {
    chrome.storage.local.get(['contratados_salvos'], (result) => {
        const contratados = result.contratados_salvos || [];
        atualizarDatalists(contratados);
    });
}

function atualizarDatalists(contratados) {
    const dataListDoc = document.getElementById('lista-docs-contratados');
    const dataListNome = document.getElementById('lista-nomes-contratados');
    
    if (!dataListDoc || !dataListNome) return;

    dataListDoc.innerHTML = '';
    dataListNome.innerHTML = '';

    contratados.forEach(c => {
        const optionDoc = document.createElement('option');
        optionDoc.value = c.doc;
        optionDoc.textContent = c.nome;
        dataListDoc.appendChild(optionDoc);

        const optionNome = document.createElement('option');
        optionNome.value = c.nome;
        optionNome.textContent = `Documento: ${c.doc}`;
        dataListNome.appendChild(optionNome);
    });
}

// ==========================================
// 3. INJETAR ESTILOS DA SIDEBAR
// ==========================================
function injetarEstilosSidebar() {
    if (document.getElementById('mgc-sidebar-style')) return;

    const style = document.createElement('style');
    style.id = 'mgc-sidebar-style';
    style.innerHTML = `
        #mgc-sidebar-audesp {
            position: fixed;
            top: 0;
            right: -360px;
            width: 360px;
            height: 100vh;
            z-index: 999999;
            background-color: #f8f9fa !important; 
            opacity: 1 !important;
            transition: right 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            box-shadow: -4px 0 12px rgba(0, 0, 0, 0.15) !important;
        }
        #mgc-sidebar-audesp.aberta { right: 0; }
        
        #mgc-sidebar-toggle-audesp {
            position: absolute;
            top: 50%;
            left: -40px;
            width: 40px;
            height: 80px;
            background-color: #ffffff !important;
            border-radius: 0.5rem 0 0 0.5rem;
            border-right: none !important;
            cursor: pointer;
            transform: translateY(-50%);
            transition: background-color 0.2s;
        }

        #mgc-lista-contratos-salvos {
            max-height: calc(100vh - 160px);
            overflow-y: auto;
        }
        
        .contrato-row {
            cursor: pointer;
            user-select: none;
            transition: all 0.15s ease-in-out;
            font-size: 0.825rem;
            background-color: #ffffff !important; 
        }
        
        .contrato-row:hover {
            background-color: #e9ecef !important;
            border-color: #ced4da !important;
        }

        .contrato-row.ativa {
            background-color: #e7f1ff !important;
            border-color: #b6d4fe !important;
            color: #084298;
        }
    `;
    document.head.appendChild(style);
}

// ==========================================
// 4. INICIALIZAR A BARRA LATERAL DA AUDESP
// ==========================================
function initSidebarAudesp() {
    injetarEstilosSidebar();

    const sidebar = document.createElement('div');
    sidebar.id = 'mgc-sidebar-audesp';
    sidebar.className = 'bg-light text-dark shadow d-flex flex-column border-start';

    sidebar.innerHTML = `
        <button id="mgc-sidebar-toggle-audesp" class="btn btn-light border shadow-sm d-flex align-items-center justify-content-center" title="Abrir/Fechar Lista">
            <span class="fs-5">◀</span>
        </button>
        
        <div class="p-3 text-center fw-bold border-bottom bg-white fs-5 d-flex justify-content-between align-items-center">
            <span id="titulo-sidebar-audesp">Carregando...</span>
            <button id="btn-atualizar-contratos" class="btn btn-sm btn-outline-primary" title="Atualizar Lista">🔄</button>
        </div>
        
        <div class="p-3 flex-grow-1 overflow-auto">
            <div id="mgc-lista-contratos-salvos" class="list-group shadow-sm">
                <!-- Itens injetados via JS -->
            </div>
        </div>
    `;
    document.body.appendChild(sidebar);

    const btnToggle = document.getElementById('mgc-sidebar-toggle-audesp');
    btnToggle.addEventListener('click', () => {
        sidebar.classList.toggle('aberta');
        btnToggle.querySelector('span').innerText = sidebar.classList.contains('aberta') ? '▶' : '◀';
    });

    document.getElementById('btn-atualizar-contratos').addEventListener('click', renderizarListaContratos);

    renderizarListaContratos();
}

// Variável global para armazenar a instância nativa do Modal do Bootstrap
let modalEdicaoInstancia = null;

// ==========================================
// 5. RENDERIZAR LISTA DE CONTRATOS/ADITAMENTOS
// ==========================================
function renderizarListaContratos() {
    const listaContainer = document.getElementById('mgc-lista-contratos-salvos');
    if (!listaContainer) return;

    const isAudespAditamento = window.location.href.includes('iniciarTermoAditivo.do');
    const storageKey = isAudespAditamento ? 'mgc_dados_aditamentos' : 'mgc_dados_contratos';
    
    document.getElementById('titulo-sidebar-audesp').innerText = isAudespAditamento ? 'Aditamentos Salvos' : 'Contratos Salvos';

    chrome.storage.local.get(storageKey, (result) => {
        const bancoDados = result[storageKey];
        listaContainer.innerHTML = '';

        if (!bancoDados || Object.keys(bancoDados).length === 0) {
            listaContainer.innerHTML = `<div class="text-center p-3 text-muted small">Nenhum registro salvo.</div>`;
            return;
        }

        Object.keys(bancoDados).forEach(chave => {
            const dadosRegistro = bancoDados[chave];
            const item = document.createElement('div');
            item.className = 'list-group-item list-group-item-action contrato-row p-3 mb-2 border rounded shadow-sm';
            
            const infoExtra = isAudespAditamento 
                ? `<b>Base:</b> ${dadosRegistro.contrato_base || 'N/A'}` 
                : `<b>Licitação:</b> ${dadosRegistro.numero_licitacao || 'S/N'}/${dadosRegistro.ano_licitacao || ''}`;
            
            const qtdResp = Array.isArray(dadosRegistro.responsaveis) ? dadosRegistro.responsaveis.length : 0;

            item.innerHTML = `
                <div class="d-flex justify-content-between align-items-center mb-2">
                    <strong class="text-primary fs-6">${isAudespAditamento ? chave : `Contrato ${chave}`}</strong>
                    <span class="badge bg-secondary">${dadosRegistro.data_assinatura || 'Sem Data'}</span>
                </div>
                <div class="text-muted small mb-3 lh-sm">
                    <div>${infoExtra}</div>
                    <div><b>Responsáveis:</b> ${qtdResp} selecionado(s)</div>
                </div>
                <div class="d-flex justify-content-end gap-2 border-top pt-2">
                    <button class="btn btn-sm btn-outline-primary btn-editar">Editar</button>
                    <button class="btn btn-sm btn-outline-danger btn-remover">Remover</button>
                </div>
            `;

            // Selecionar (preencher formulário)
            item.addEventListener('click', (e) => {
                if (e.target.tagName === 'BUTTON') return; 
                document.querySelectorAll('.contrato-row').forEach(el => el.classList.remove('active'));
                item.classList.add('active');
                carregarDadosFormulario(dadosRegistro);
            });

            // Remover
            item.querySelector('.btn-remover').addEventListener('click', (e) => {
                e.stopPropagation();
                if(confirm(`Tem certeza que deseja remover ${isAudespAditamento ? chave : `Contrato ${chave}`}?`)) {
                    delete bancoDados[chave];
                    chrome.storage.local.set({ [storageKey]: bancoDados }, renderizarListaContratos);
                }
            });

            // Editar
            item.querySelector('.btn-editar').addEventListener('click', (e) => {
                e.stopPropagation();
                abrirModalEdicao(chave, dadosRegistro, storageKey, bancoDados);
            });

            listaContainer.appendChild(item);
        });
    });
}

// ==========================================
// 5.1 LÓGICA DO MODAL DE EDIÇÃO (BOOTSTRAP NATIVO)
// ==========================================
function injetarModalBase() {
    if (document.getElementById('mgc-modal-edicao')) return;

    // HTML Oficial do Modal do Bootstrap
    const modalHTML = `
        <div class="modal fade" id="mgc-modal-edicao" tabindex="-1" aria-labelledby="mgc-modal-title" aria-hidden="true">
            <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
                <div class="modal-content shadow-lg border-0">
                    <div class="modal-header bg-light border-bottom-0">
                        <h5 class="modal-title fw-bold text-dark" id="mgc-modal-title">Editar Dados</h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                    </div>
                    <div class="modal-body p-4" id="mgc-modal-edicao-body">
                        <!-- Campos injetados via JS -->
                    </div>
                    <div class="modal-footer bg-light border-top-0">
                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
                        <button type="button" class="btn btn-primary px-4" id="mgc-modal-salvar">Salvar Alterações</button>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Inicializa a instância nativa do Bootstrap vinculada ao HTML criado
    const modalEl = document.getElementById('mgc-modal-edicao');
    modalEdicaoInstancia = new bootstrap.Modal(modalEl);
}

function abrirModalEdicao(chave, dadosRegistro, storageKey, bancoDados) {
    injetarModalBase();
    
    const modalBody = document.getElementById('mgc-modal-edicao-body');
    const btnSalvar = document.getElementById('mgc-modal-salvar');
    
    modalBody.innerHTML = ''; 

    // Gera os campos
    Object.keys(dadosRegistro).forEach(key => {
        if (typeof dadosRegistro[key] === 'object' && dadosRegistro[key] !== null) return;

        const fieldDiv = document.createElement('div');
        fieldDiv.className = 'mb-3';
        fieldDiv.innerHTML = `
            <label class="form-label small fw-semibold text-secondary mb-1">${key.replace(/_/g, ' ').toUpperCase()}</label>
            <input type="text" class="form-control mgc-edit-input" data-key="${key}" value="${dadosRegistro[key] || ''}">
        `;
        modalBody.appendChild(fieldDiv);
    });

    // Abre o modal usando a API nativa do Bootstrap
    modalEdicaoInstancia.show();

    // Renova o botão salvar para evitar duplicação de cliques
    const novoBtnSalvar = btnSalvar.cloneNode(true);
    btnSalvar.parentNode.replaceChild(novoBtnSalvar, btnSalvar);

    novoBtnSalvar.addEventListener('click', () => {
        document.getElementById('mgc-modal-edicao-body').querySelectorAll('.mgc-edit-input').forEach(input => {
            dadosRegistro[input.getAttribute('data-key')] = input.value;
        });

        bancoDados[chave] = dadosRegistro;
        
        chrome.storage.local.set({ [storageKey]: bancoDados }, () => {
            modalEdicaoInstancia.hide(); // Fecha o modal usando a API nativa
            renderizarListaContratos();  // Atualiza a listagem
        });
    });
}

// ==========================================
// 6. PREENCHIMENTO DOS CAMPOS NA PÁGINA
// ==========================================
function salvarResponsaveisContratadaNoAutocomplete(responsaveis) {
    if (!Array.isArray(responsaveis) || !responsaveis.length) return;

    chrome.storage.local.get(['contratados_salvos'], (result) => {
        const contratados = Array.isArray(result.contratados_salvos) ? result.contratados_salvos : [];

        responsaveis.forEach(pessoa => {
            const nome = String(pessoa.nome || '').trim();
            const doc = String(pessoa.cpf || pessoa.doc || '').trim();
            if (!nome || !doc) return;

            const existente = contratados.find(c =>
                String(c.doc || '').replace(/\D/g, '') === doc.replace(/\D/g, '')
                || String(c.nome || '').trim().toLowerCase() === nome.toLowerCase()
            );

            if (existente) {
                existente.doc = doc;
                existente.nome = nome;
            } else {
                contratados.push({ doc, nome });
            }
        });

        chrome.storage.local.set({ contratados_salvos: contratados }, () => {
            atualizarDatalists(contratados);
        });
    });
}

function carregarDadosFormulario(dados) {
    if (!dados) return;

    // Verifica se estamos na tela de Aditamento da Audesp
    const isAudespAditamento = window.location.href.includes('iniciarTermoAditivo.do');

    const preencherCampo = (seletorOuEl, valor) => {
        if (valor === undefined || valor === null || valor === '') return;
        const input = typeof seletorOuEl === 'string' 
            ? (document.querySelector(seletorOuEl) || document.getElementById(seletorOuEl))
            : seletorOuEl;

        if (input) {
            input.value = valor;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
    };
    console.log(dados);
    // --- CAMPOS COMUNS (Contratante / Contratado) ---
    preencherCampo('#numDocContratante', dados.cpf_contratante);
    preencherCampo('#nomeContratante', dados.nome_contratante);
    const responsaveisContratada = Array.isArray(dados.responsaveis_contratada)
        ? dados.responsaveis_contratada
        : [];

    // Importa todos os responsáveis para o autocomplete. Os campos de formulário
    // representam uma pessoa por vez, então são preenchidos inicialmente com o primeiro.
    if (responsaveisContratada.length) {
        salvarResponsaveisContratadaNoAutocomplete(responsaveisContratada);
        const primeiroResponsavel = responsaveisContratada[0];
        preencherCampo('#numDocContratado', primeiroResponsavel.cpf || primeiroResponsavel.doc);
        preencherCampo('#nomeContratado', primeiroResponsavel.nome);
        preencherCampo('#nomeContratadoConclusao', primeiroResponsavel.nome);
        preencherCampo('#assinouContratoContratado', 'true');
    } else {
        preencherCampo('#numDocContratado', dados.cpf_contratado || dados.cnpj_contratado);
        preencherCampo('#nomeContratado', dados.nome_contratado);
        preencherCampo('#nomeContratadoConclusao', dados.nome_contratado);
    }
    
    if (isAudespAditamento) {
        // --- MAPEAMENTO ESPECÍFICO PARA ADITAMENTO ---
        preencherCampo('#numTermo', dados.numero_aditamento);
        preencherCampo('#anoTermo', dados.ano_aditamento);
        
        // Objeto e Justificativa
        //preencherCampo('#objetoTermo', dados.descricao_alteracao);
        preencherCampo('#justificativa', 'true'); // Sempre sim
        preencherCampo('#justificativaAssinatura', dados.descricao_justificativa);
        
        // Datas
        preencherCampo('#dtInicioVigencia', dados.data_assinatura);
        preencherCampo('#dtFimVigencia', dados.data_termino);

        preencherCampo('#dtAssinatura', dados.data_assinatura);
        

        // Exigência de Garantia (Converte S/N do MGC para true/false da Audesp)
        if (dados.exigencia_garantia) {
            const exigenciaBool = dados.exigencia_garantia === 'S' ? 'true' : 'false';
            preencherCampo('#exigenciaGarantia', exigenciaBool);
        }

        // Autorização do Termo Aditivo
        if (dados.data_autorizacao) {
            preencherCampo('#autorizacaoAssinatura', 'true');
            preencherCampo('#dtAutorizacao', dados.data_autorizacao);
        }

    } else {
        // --- MAPEAMENTO ORIGINAL PARA CONTRATOS ---
        preencherCampo('input[name="numeroLicitacao"]', dados.numero_licitacao);
        preencherCampo('input[name="anoLicitacao"]', dados.ano_licitacao);
        preencherCampo('#anoContrato', dados.ano_contrato);
        preencherCampo('#clausulasFinanceiras', dados.clausulas_financeiras);
        preencherCampo('#clausulasPenais', dados.clausulas_penais);
        preencherCampo('#dtInicioVigencia', dados.inicio_vigencia);
        preencherCampo('#dtFimVigencia', dados.termino_vigencia);
        preencherCampo('#dtAssinatura', dados.inicio_vigencia);
        preencherCampo('#numContrato', dados.numero_contrato);
        preencherCampo('#objetoContrato', dados.objeto_licitacao);
        preencherCampo('#exigenciaClausulasPenais', 'true');
        preencherCampo('#tipoVigenciaId', '1');
    }
}

// ==========================================
// CONFIGURAÇÕES E REGEX DAS FONTES
// ==========================================
const fontesMap = {
  "1": "TESOURO",
  "2": "TRANSFERENCIAS E CONVENIOS ESTADUAIS-VINCULADOS",
  "3": "RECURSOS PROPRIOS DE FUNDOS ESPECIAIS DE DESPESA-VINCULADOS",
  "4": "RECURSOS PROPRIOS DA ADMINISTRACAO INDIRETA",
  "5": "TRANSFERENCIAS E CONVENIOS FEDERAIS-VINCULADOS",
  "6": "OUTRAS FONTES DE RECURSOS",
  "7": "OPERACOES DE CREDITO",
  "8": "EMENDAS PARLAMENTARES INDIVIDUAIS"
};
pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('js/pdf.worker.min.js');

// Se precisar, certifique-se de definir o Worker do PDF.js apontando para o arquivo local da sua extensão
// pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.js');

// ============================================================
// IMPORTAÇÃO UNIFICADA DE NOTAS DE EMPENHO
// Compartilha leitura, validação, fila e controle entre
// Contratos e Termos Aditivos. Apenas os seletores variam.
// ============================================================

const EMPENHO_IMPORT_CONFIG = {
    contrato: {
        fieldset: 'fieldset.ajusteEmpenho',
        buttonId: 'btn-importar-empenhos-pdf',
        fileId: 'input-pdf-empenhos-unificado',
        fields: {
            numero: '#numNotaEmpenho',
            data: '#dtNotaEmpenho',
            valor: '#vrNotaEmpenho',
            fonte: '#fonteRecursos'
        },
        addButton: '.ajusteEmpenhoBtn',
        formatarNumero: (numero) => numero
    },
    aditivo: {
        fieldset: '#fieldTermoNotaEmpenho',
        buttonId: 'btnImportarPdfEmpenhoAditivo',
        fileId: 'input-pdf-empenhos-unificado',
        fields: {
            numero: '#numeroNotaEmpenho',
            data: '#dataNotaEmpenho',
            valor: '#notaEmpenho',
            fonte: '#fonteRecursos'
        },
        addButton: '#btnTermoFinanceiroNotaEmpenho',
        formatarNumero: (numero) => numero
    }
};

let estadoImportacaoEmpenhos = null;

function obterTipoTelaEmpenho() {
    return window.location.href.includes('iniciarTermoAditivo.do') ||
        document.querySelector('#fieldTermoNotaEmpenho')
        ? 'aditivo'
        : 'contrato';
}

function aguardar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function normalizarTextoPdf(texto) {
    return String(texto || '').replace(/\s+/g, ' ').trim();
}

function converterFonteEmpenho(textoFonte, textoCompleto = '') {
    const normalizar = texto => String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase();

    const fonte = normalizar(textoFonte);
    const texto = normalizar(textoCompleto);

    // Primeiro tenta identificar pela descrição da fonte.
    if (fonte.includes('EMENDAS PARLAMENTARES INDIVIDUAIS') || fonte.includes('EMENDA')) return '8';
    if (fonte.includes('TESOURO')) return '1';
    if (fonte.includes('TRANSFERENCIAS') && fonte.includes('ESTAD')) return '2';
    if (fonte.includes('TRANSFERENCIAS') && fonte.includes('UNIAO')) return '5';
    if (fonte.includes('PROPRIOS') && fonte.includes('FUNDOS')) return '3';
    if (fonte.includes('PROPRIOS') || fonte.includes('INDIRETA')) return '4';
    if (fonte.includes('CONVENIOS') && fonte.includes('FEDERAIS')) return '5';
    if (fonte.includes('CONVENIOS') && fonte.includes('ESTAD')) return '2';
    if (fonte.includes('OPERACOES DE CREDITO')) return '7';
    if (fonte.includes('OUTRAS FONTES')) return '6';
    if (fonte.includes('FUNDOS')) return '3';

    // Fallback: código numérico que antecede a descrição no PDF.
    const codigo = texto.match(/\b0?([1-8])\s+(?=TESOURO|TRANSFERENCIAS|RECURSOS|OUTRAS|OPERACOES|EMENDAS)/i);
    if (codigo) return String(Number(codigo[1]));

    const codigoDireto = fonte.match(/^\s*([1-8])\b/);
    return codigoDireto ? codigoDireto[1] : '';
}

function normalizarDataOcr(texto) {
    let bruto = String(texto || '')
        .replace(/[’'`]/g, '')
        .replace(/[OoQ]/g, '0')
        .replace(/[Il|]/g, '1')
        .replace(/[.:]/g, '/');

    // Alguns OCRs confundem o 7 em datas como 07/12/2026 (ex.: 0?/12/2026).
    bruto = bruto.replace(/\b0[?T_\/]/g, '07/').replace(/\/{2,}/g, '/');
    const match = bruto.match(/(\d{1,2})\s*[/]\s*(\d{1,2})\s*[/]\s*(\d{4})/);
    if (!match) return '';

    let [, dia, mes, ano] = match;
    if (dia.length === 1) dia = dia.padStart(2, '0');
    if (mes.length === 1) mes = mes.padStart(2, '0');

    const d = Number(dia), m = Number(mes), a = Number(ano);
    const data = new Date(a, m - 1, d);
    if (data.getFullYear() !== a || data.getMonth() !== m - 1 || data.getDate() !== d) return '';
    return `${dia}/${mes}/${ano}`;
}

function extrairDataEmpenho(texto) {
    // Procura primeiro na região textual do cabeçalho, onde fica a coluna Data.
    const cabecalho = String(texto || '').match(/Data([\s\S]{0,220}?)(?:Processo|Empenho)/i);
    const dataCabecalho = cabecalho && normalizarDataOcr(cabecalho[1]);
    if (dataCabecalho) return dataCabecalho;

    const datas = String(texto || '').match(/[0-9OoQ?IlT_]{1,2}\s*[/’'`.:]\s*[0-9OoQIl]{1,2}\s*[/’'`.:]\s*20[0-9OoQIl]{2}/g) || [];
    for (const candidata of datas) {
        const data = normalizarDataOcr(candidata);
        if (data) return data;
    }
    return '';
}

function extrairValorEmpenho(texto) {
    // O valor correto é o segundo valor do intervalo entre Saldo Anterior e
    // Saldo da Dotação: saldo anterior -> Esta Nota -> saldo final.
    // A regex aceita caracteres confundidos pelo OCR para que o item seja
    // apresentado para correção, em vez de escolher outro valor da página.
    const intervalo = String(texto || '').match(/Saldo\s+Anterior([\s\S]{0,260}?)Saldo\s+da\s+\w{3,15}/i);
    const padraoValor = /\b\d[\d.]*,\s*[A-Z0-9?'’]{2}\b/gi;
    if (intervalo) {
        const valores = intervalo[1].match(padraoValor) || [];
        if (valores.length >= 2) return valores[1].replace(/\s+/g, '');
    }

    // Fallback pelo rótulo, inclusive quando o OCR lê "Esta" como "Bata".
    const rotulo = String(texto || '').match(/(?:Esta|Ista|Bata|Bst[aâ])\s+Nota([\s\S]{0,100})/i);
    if (rotulo) {
        const valor = rotulo[1].match(padraoValor);
        if (valor) return valor[0].replace(/\s+/g, '');
    }
    return '';
}

function extrairDadosEmpenhoUnificado(textoPagina, numeroPagina) {
    const texto = normalizarTextoPdf(textoPagina);

    // Ex.: 11/12/2026 E00150-2025 24730 ou 15/12/2026 P00001-2026 24875.
    const principal = texto.match(
        /\b(\d{2}\/\d{2}\/(\d{4}))\s+[A-Z]?\d{4,6}-(\d{4})\s+(\d{1,8})\b/i
    );

    const dataExtraida = extrairDataEmpenho(texto);
    const dataPartes = dataExtraida.match(/^(\d{2}\/\d{2}\/(\d{4}))$/);
    const dataMatch = dataPartes;
    const processoNumero = texto.match(/\b[A-Z]?(\d{4,6})-(\d{4})\s+(\d{1,8})\b/i);
    const numero = principal?.[4] || processoNumero?.[3] || '';

    let fonteTexto = '';
    const fonteMatch = texto.match(/Fonte\s+([\s\S]{1,180}?)(?=C\.?\s*Apl|Processo\s+Contabil|Dotac[aã]o|Saldo\s+da\s+Dotac[aã]o|$)/i);
    if (fonteMatch) fonteTexto = fonteMatch[1].trim();

    const valor = extrairValorEmpenho(texto);
    const fonte = converterFonteEmpenho(fonteTexto, texto);

    // Não descarta páginas de empenho incompletas: elas precisam ser revisadas.
    const pareceEmpenho = Boolean(
        numero || dataMatch || valor || fonte ||
        /NOTA\s+DE\s+EMPENHO|EMPENHO\s+N[º°.]?/i.test(texto)
    );

    if (!pareceEmpenho) return null;

    return {
        paginaOrigem: numeroPagina,
        numero,
        ano: dataMatch?.[2] || principal?.[3] || processoNumero?.[2] || '',
        data: dataMatch?.[1] || '',
        valor,
        fonte
    };
}

async function extrairEmpenhosPdfUnificado(file) {
    if (typeof pdfjsLib === 'undefined') {
        throw new Error('pdfjsLib não está definido neste contexto.');
    }

    if (!pdfjsLib.GlobalWorkerOptions.workerSrc && typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('js/pdf.worker.min.js');
    }

    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const empenhos = [];

    for (let pagina = 1; pagina <= pdf.numPages; pagina++) {
        const page = await pdf.getPage(pagina);
        const content = await page.getTextContent();
        const texto = content.items.map(item => item.str).join(' ');
        const normalizado = normalizarTextoPdf(texto);

        // Ignora folha de verificação de assinatura que não seja também uma nota.
        if (/Verifica[cç][aã]o de assinatura/i.test(normalizado) &&
            !/NOTA\s+DE\s+EMPENHO/i.test(normalizado)) {
            continue;
        }

        const dados = extrairDadosEmpenhoUnificado(normalizado, pagina);
        if (dados) empenhos.push(dados);
    }

    return empenhos;
}

function obterElementosEmpenho(config) {
    return {
        numero: document.querySelector(config.fields.numero),
        data: document.querySelector(config.fields.data),
        valor: document.querySelector(config.fields.valor),
        fonte: document.querySelector(config.fields.fonte),
        botaoAdicionar: document.querySelector(config.addButton)
    };
}

function formatarValorParaCampo(valor) {
    if (!valor) return '';
    // Mantém o padrão brasileiro esperado pelos campos da AUDESP.
    return String(valor).replace(/[^\d.,]/g, '');
}

function dispararEventosCampoEmpenho(elemento) {
    if (!elemento) return;
    elemento.dispatchEvent(new Event('input', { bubbles: true }));
    elemento.dispatchEvent(new Event('change', { bubbles: true }));
    elemento.dispatchEvent(new Event('blur', { bubbles: true }));
}

function preencherFormularioEmpenho(emp, config, elementos) {
    const tipo = obterTipoTelaEmpenho();
    const numeroFormatado = config.formatarNumero(emp.numero, emp.ano);

    elementos.numero.value = numeroFormatado || '';
    elementos.data.value = emp.data || '';
    elementos.valor.value = formatarValorParaCampo(emp.valor);
    elementos.fonte.value = emp.fonte || '';

    Object.values({
        numero: elementos.numero,
        data: elementos.data,
        valor: elementos.valor,
        fonte: elementos.fonte
    }).forEach(dispararEventosCampoEmpenho);

    if (tipo === 'aditivo') {
        const houveEmissao = document.querySelector('#houveEmissaoNota');
        if (houveEmissao && houveEmissao.value !== 'true') {
            houveEmissao.value = 'true';
            dispararEventosCampoEmpenho(houveEmissao);
        }

        const controle = document.querySelector('#controle_houveEmissaoNota');
        if (controle && getComputedStyle(controle).display === 'none') {
            controle.style.display = '';
        }
    }
}

function validarEmpenhoAtual(elementos) {
    const erros = [];

    if (!elementos.numero?.value.trim()) erros.push('Número do empenho');
    if (!elementos.data?.value.trim() || !/^\d{2}\/\d{2}\/\d{4}$/.test(elementos.data.value.trim())) {
        erros.push('Data (formato DD/MM/AAAA)');
    }

    const valor = elementos.valor?.value.trim() || '';
    if (!valor || !/^\d+(?:\.\d{3})*,\d{2}$|^\d+,\d{2}$/.test(valor)) {
        erros.push('Valor');
    }

    if (!elementos.fonte?.value || !/^[1-8]$/.test(elementos.fonte.value)) {
        erros.push('Fonte de recursos');
    }

    if (!elementos.botaoAdicionar) erros.push('Botão de adicionar empenho não encontrado');
    return erros;
}

function criarPainelControleEmpenhos(container) {
    let painel = document.getElementById('mgc-controle-importacao-empenhos');
    if (painel) return painel;

    painel = document.createElement('div');
    painel.id = 'mgc-controle-importacao-empenhos';
    painel.className = 'mt-3 p-3 border rounded bg-light text-dark';
    painel.style.cssText = 'display:none; border-left:4px solid #0d6efd !important;';
    painel.innerHTML = `
        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <strong id="mgc-importacao-titulo">Conferência da nota de empenho</strong>
            <span id="mgc-importacao-status" class="badge bg-warning text-dark">Aguardando</span>
        </div>
        <div id="mgc-importacao-progresso" class="small text-muted mb-2"></div>
        <div id="mgc-importacao-mensagem" class="small mb-3"></div>
        <div id="mgc-revisao-empenho" class="row g-2 mb-3">
            <div class="col-6 col-md-3"><label class="form-label small mb-1" for="mgc-revisao-numero">Número</label><input id="mgc-revisao-numero" class="form-control form-control-sm" inputmode="numeric"></div>
            <div class="col-6 col-md-3"><label class="form-label small mb-1" for="mgc-revisao-data">Data</label><input id="mgc-revisao-data" class="form-control form-control-sm" placeholder="DD/MM/AAAA" inputmode="numeric"></div>
            <div class="col-6 col-md-3"><label class="form-label small mb-1" for="mgc-revisao-valor">Valor — Esta Nota</label><input id="mgc-revisao-valor" class="form-control form-control-sm" placeholder="0,00" inputmode="decimal"></div>
            <div class="col-6 col-md-3"><label class="form-label small mb-1" for="mgc-revisao-fonte">Fonte</label>
                <select id="mgc-revisao-fonte" class="form-select form-select-sm">
                    <option value="">Selecione</option>
                    <option value="1">1 — Tesouro</option><option value="2">2 — Transferências estaduais</option>
                    <option value="3">3 — Fundos especiais</option><option value="4">4 — Administração indireta</option>
                    <option value="5">5 — Transferências federais</option><option value="6">6 — Outras fontes</option>
                    <option value="7">7 — Operações de crédito</option><option value="8">8 — Emendas parlamentares</option>
                </select>
            </div>
        </div>
        <div class="small text-muted mb-2">Confira ou corrija os campos acima. <b>Próximo</b> cadastra somente esta nota e abre a seguinte para conferência. <b>Continuar</b> cadastra esta e as demais automaticamente.</div>
        <div class="d-flex flex-wrap gap-2">
            <button type="button" id="mgc-importacao-continuar" class="btn btn-sm btn-success">▶ Continuar</button>
            <button type="button" id="mgc-importacao-proximo" class="btn btn-sm btn-primary">Adicionar e revisar próximo</button>
            <button type="button" id="mgc-importacao-cancelar" class="btn btn-sm btn-outline-danger">Cancelar</button>
        </div>
    `;

    container.appendChild(painel);

    // Remove o destaque vermelho assim que o usuário começar a corrigir o campo.
    painel.querySelectorAll('#mgc-revisao-empenho input, #mgc-revisao-empenho select').forEach(campo => {
        campo.addEventListener('input', () => campo.classList.remove('is-invalid'));
        campo.addEventListener('change', () => campo.classList.remove('is-invalid'));
    });

    painel.querySelector('#mgc-importacao-continuar').addEventListener('click', continuarImportacaoEmpenhos);
    painel.querySelector('#mgc-importacao-proximo').addEventListener('click', avancarImportacaoEmpenhosManual);
    painel.querySelector('#mgc-importacao-cancelar').addEventListener('click', cancelarImportacaoEmpenhos);
    return painel;
}

function preencherCamposRevisaoEmpenho(emp) {
    const painel = estadoImportacaoEmpenhos?.painel;
    if (!painel || !emp) return;
    painel.querySelector('#mgc-revisao-numero').value = emp.numero || '';
    painel.querySelector('#mgc-revisao-data').value = emp.data || '';
    painel.querySelector('#mgc-revisao-valor').value = emp.valor || '';
    painel.querySelector('#mgc-revisao-fonte').value = emp.fonte || '';
}

function aplicarCamposRevisaoEmpenho() {
    const estado = estadoImportacaoEmpenhos;
    if (!estado?.atual || !estado.painel) return;
    const painel = estado.painel;
    estado.atual.numero = painel.querySelector('#mgc-revisao-numero').value.trim();
    estado.atual.data = painel.querySelector('#mgc-revisao-data').value.trim();
    estado.atual.valor = painel.querySelector('#mgc-revisao-valor').value.trim();
    estado.atual.fonte = painel.querySelector('#mgc-revisao-fonte').value;
    if (estado.elementos) preencherFormularioEmpenho(estado.atual, estado.config, estado.elementos);
}

function destacarCamposComErroEmpenho(erros = []) {
    const painel = estadoImportacaoEmpenhos?.painel;
    if (!painel) return;

    const campos = {
        'Número do empenho': '#mgc-revisao-numero',
        'Data (formato DD/MM/AAAA)': '#mgc-revisao-data',
        'Valor': '#mgc-revisao-valor',
        'Fonte de recursos': '#mgc-revisao-fonte'
    };

    // Limpa os destaques anteriores antes de marcar os erros desta validação.
    Object.values(campos).forEach(seletor => painel.querySelector(seletor)?.classList.remove('is-invalid'));
    erros.forEach(erro => {
        const seletor = campos[erro];
        if (seletor) painel.querySelector(seletor)?.classList.add('is-invalid');
    });
}

function atualizarPainelImportacao(status, mensagem = '') {
    const estado = estadoImportacaoEmpenhos;
    if (!estado?.painel) return;

    const painel = estado.painel;
    painel.style.display = 'block';
    painel.querySelector('#mgc-importacao-status').textContent = status;
    painel.querySelector('#mgc-importacao-progresso').textContent =
        `Empenho ${Math.min(estado.indice + 1, estado.lista.length)} de ${estado.lista.length}` +
        (estado.atual?.paginaOrigem ? ` · Página ${estado.atual.paginaOrigem} do PDF` : '');
    painel.querySelector('#mgc-importacao-mensagem').textContent = mensagem;

    const bloqueado = estado.cancelado || estado.finalizado || estado.executando;
    painel.querySelector('#mgc-importacao-continuar').disabled = bloqueado;
    painel.querySelector('#mgc-importacao-proximo').disabled = bloqueado;
    painel.querySelector('#mgc-importacao-cancelar').disabled = estado.cancelado || estado.finalizado;
}

function pausarImportacaoEmpenhos(erros) {
    const estado = estadoImportacaoEmpenhos;
    destacarCamposComErroEmpenho(erros);
    estado.pausado = true;
    estado.executando = false;
    atualizarPainelImportacao('Pausado', `Revise os campos na página da AUDESP: ${erros.join(', ')}. Depois escolha Continuar ou Próximo.`);
}

async function carregarEmpenhoAtual() {
    const estado = estadoImportacaoEmpenhos;
    if (!estado || estado.cancelado || estado.indice >= estado.lista.length) return false;

    const config = estado.config;
    const elementos = obterElementosEmpenho(config);
    const ausentes = Object.entries(elementos)
        .filter(([chave, elemento]) => chave !== 'botaoAdicionar' && !elemento)
        .map(([chave]) => chave);

    if (ausentes.length || !elementos.botaoAdicionar) {
        pausarImportacaoEmpenhos([`campos da tela não encontrados (${ausentes.join(', ')})`]);
        return false;
    }

    estado.atual = estado.lista[estado.indice];
    estado.elementos = elementos;
    preencherFormularioEmpenho(estado.atual, config, elementos);
    preencherCamposRevisaoEmpenho(estado.atual);
    estado.formularioCarregado = true;

    const erros = validarEmpenhoAtual(elementos);
    if (erros.length) {
        pausarImportacaoEmpenhos(erros);
        return false;
    }

    return true;
}

async function adicionarEmpenhoAtual() {
    const estado = estadoImportacaoEmpenhos;
    const erros = validarEmpenhoAtual(estado.elementos);
    if (erros.length) {
        pausarImportacaoEmpenhos(erros);
        return false;
    }

    estado.elementos.botaoAdicionar.click();
    await aguardar(600);
    estado.indice++;
    estado.atual = null;
    estado.formularioCarregado = false;
    return true;
}

async function executarImportacaoEmpenhos(modo) {
    const estado = estadoImportacaoEmpenhos;
    if (!estado || estado.cancelado || estado.finalizado || estado.executando) return;

    estado.executando = true;
    estado.pausado = false;
    aplicarCamposRevisaoEmpenho();
    atualizarPainelImportacao('Processando', 'Adicionando empenhos à AUDESP...');

    // "continuar" roda até o fim ou até a próxima inconsistência.
    // "proximo" adiciona apenas o atual e deixa o seguinte aguardando.
    while (estado.indice < estado.lista.length && !estado.cancelado) {
        // Se o empenho já foi exibido para correção manual, não sobrescreve
        // os valores digitados pelo usuário ao clicar em Continuar/Próximo.
        if (!estado.formularioCarregado) {
            const pronto = await carregarEmpenhoAtual();
            if (!pronto) return;
        }

        const errosAtuais = validarEmpenhoAtual(estado.elementos);
        if (errosAtuais.length) {
            pausarImportacaoEmpenhos(errosAtuais);
            return;
        }

        const adicionou = await adicionarEmpenhoAtual();
        if (!adicionou) return;

        if (modo === 'manual') {
            if (estado.indice >= estado.lista.length) break;
            estado.executando = false;
            estado.pausado = true;
            const proximoPronto = await carregarEmpenhoAtual();
            if (proximoPronto) {
                estado.pausado = true;
                atualizarPainelImportacao('Pausado', 'Próximo empenho carregado. Confira os dados e escolha Continuar ou Próximo.');
            }
            return;
        }
    }

    if (estado.cancelado) return;

    estado.executando = false;
    estado.finalizado = true;
    atualizarPainelImportacao('Concluído', `Importação finalizada: ${estado.indice} de ${estado.lista.length} empenho(s) adicionados.`);
}

function continuarImportacaoEmpenhos() {
    executarImportacaoEmpenhos('automatico');
}

function avancarImportacaoEmpenhosManual() {
    executarImportacaoEmpenhos('manual');
}

function cancelarImportacaoEmpenhos() {
    if (!estadoImportacaoEmpenhos) return;
    estadoImportacaoEmpenhos.cancelado = true;
    estadoImportacaoEmpenhos.executando = false;
    estadoImportacaoEmpenhos.pausado = false;
    atualizarPainelImportacao('Cancelado', `Importação cancelada. ${estadoImportacaoEmpenhos.indice} de ${estadoImportacaoEmpenhos.lista.length} empenho(s) foram adicionados. Os demais não serão processados.`);
}

async function iniciarImportacaoEmpenhos(file, config, container) {
    const painel = criarPainelControleEmpenhos(container);
    estadoImportacaoEmpenhos = {
        config, painel, lista: [], indice: 0, atual: null, elementos: null,
        formularioCarregado: false, executando: false, pausado: false,
        cancelado: false, finalizado: false
    };
    painel.style.display = 'block';
    painel.querySelector('#mgc-importacao-status').textContent = 'Lendo PDF';
    painel.querySelector('#mgc-importacao-mensagem').textContent = 'Extraindo os dados das páginas...';

    try {
        const lista = await extrairEmpenhosPdfUnificado(file);
        if (!lista.length) {
            atualizarPainelImportacao('Nenhum empenho', 'Não foram identificadas páginas de notas de empenho neste PDF.');
            return;
        }

        estadoImportacaoEmpenhos = {
            config,
            painel,
            lista,
            indice: 0,
            atual: null,
            elementos: null,
            formularioCarregado: false,
            executando: false,
            pausado: false,
            cancelado: false,
            finalizado: false
        };

        atualizarPainelImportacao('Preparando', `${lista.length} empenho(s) identificado(s). Confira a primeira nota antes de cadastrar.`);
        const pronto = await carregarEmpenhoAtual();
        if (pronto) {
            estadoImportacaoEmpenhos.pausado = true;
            estadoImportacaoEmpenhos.executando = false;
            atualizarPainelImportacao('Conferir dados', 'A primeira nota está carregada. Corrija os campos acima se necessário e escolha Continuar ou Adicionar e revisar próximo.');
        }
    } catch (erro) {
        console.error('[Empenhos] Erro ao importar PDF:', erro);
        atualizarPainelImportacao('Erro', `Não foi possível processar o PDF: ${erro.message || erro}`);
    }
}

function injetarBotaoImportacaoUnificada() {
    const tipo = obterTipoTelaEmpenho();
    const config = EMPENHO_IMPORT_CONFIG[tipo];
    const fieldset = document.querySelector(config.fieldset);
    if (!fieldset) return;

    if (fieldset.querySelector(`#${config.buttonId}`)) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'my-2 p-2 border rounded bg-light text-dark';
    wrapper.id = 'mgc-wrapper-importacao-empenhos';
    wrapper.innerHTML = `
        <strong>🤖 Importação de notas de empenho</strong>
        <button type="button" id="${config.buttonId}" class="btn btn-sm btn-primary ms-2">
            Selecionar PDF
        </button>
        <input type="file" id="${config.fileId}" accept="application/pdf,.pdf" style="display:none">
    `;

    const painel = criarPainelControleEmpenhos(wrapper);
    painel.style.display = 'none';

    const referencia = fieldset.querySelector('legend');
    if (referencia?.nextSibling) {
        fieldset.insertBefore(wrapper, referencia.nextSibling);
    } else {
        fieldset.prepend(wrapper);
    }

    const botao = wrapper.querySelector(`#${config.buttonId}`);
    const input = wrapper.querySelector(`#${config.fileId}`);

    botao.addEventListener('click', () => {
        input.value = '';
        input.click();
    });

    input.addEventListener('change', async event => {
        const file = event.target.files?.[0];
        if (!file) return;

        botao.disabled = true;
        botao.textContent = 'Processando PDF...';

        try {
            await iniciarImportacaoEmpenhos(file, config, wrapper);
        } finally {
            botao.disabled = false;
            botao.textContent = 'Selecionar PDF';
            input.value = '';
        }
    });
}

// Inicialização compatível com telas que carregam os fieldsets dinamicamente.
function observarTelaImportacaoEmpenhos() {
    const tentarInjetar = () => injetarBotaoImportacaoUnificada();
    tentarInjetar();

    const observer = new MutationObserver(tentarInjetar);
    observer.observe(document.documentElement, { childList: true, subtree: true });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observarTelaImportacaoEmpenhos, { once: true });
} else {
    observarTelaImportacaoEmpenhos();
}
