
pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('js/pdf.worker.min.js');
// ==========================================
// 1. INJETAR ESTILOS DA SIDEBAR (Isolado e Blindado)
// ==========================================
const style = document.createElement('style');
style.innerHTML = `
    #mgc-sidebar {
        position: fixed !important;
        top: 0 !important;
        right: -340px !important;
        width: 340px !important;
        height: 100vh !important;
        z-index: 999999 !important;
        transition: right 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
        background-color: #f8f9fa !important;
        color: #ffffff !important;
        box-shadow: -4px 0 15px rgba(0,0,0,0.3) !important;
        display: flex !important;
        flex-direction: column !important;
        font-family: inherit !important;
    }
    
    #mgc-sidebar.aberta { 
        right: 0 !important; 
    }
    
    #mgc-sidebar-toggle {
        position: absolute !important;
        top: 50% !important;
        left: -40px !important;
        width: 40px !important;
        height: 80px !important;
        border-radius: 0.5rem 0 0 0.5rem !important;
        border: 1px solid #ccc !important;
        border-right: none !important;
        background: #fff !important;
        color: #333 !important;
        cursor: pointer !important;
        transform: translateY(-50%) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
    }

    #mgc-sidebar-header {
        padding: 1rem !important;
        text-align: center !important;
        font-weight: bold !important;
        border-bottom: 1px solid #dee2e6 !important;
        background: #ffffff !important;
        color: #212529 !important;
        font-size: 1.25rem !important;
    }
    
    #mgc-sidebar-content {
        padding: 1rem !important;
        flex-grow: 1 !important;
        overflow-y: auto !important;
    }

    #mgc-lista-secretarios {
        max-height: 600px !important;
        overflow-y: auto !important;
        background: #fff !important;
        border-radius: 0.375rem !important;
        border: 1px solid #dee2e6 !important;
    }
    
    .secretaria-row {
        cursor: pointer !important;
        user-select: none !important;
        transition: background-color 0.15s ease-in-out !important;
        font-size: 0.825rem !important;
        padding: 0.5rem 0.75rem !important;
        display: flex !important;
        align-items: center !important;
        border-bottom: 1px solid #f1f1f1 !important;
        color: #212529 !important; /* Letras escuras legíveis dentro da lista branca */
    }
    
    .secretaria-row:hover {
        background-color: #f8f9fa !important;
    }

    .secretaria-row.selecionada {
        background-color: #e7f1ff !important;
        border-color: #b6d4fe !important;
        color: #0d6efd !important;
        font-weight: 600 !important;
    }

    .sec-col-nome {
        flex-grow: 1 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        color: inherit !important;
    }

    .chk-secretario { 
        display: none !important; 
    }
    
    /* Utilitários rápidos para os rótulos internos */
    #mgc-sidebar label {
        font-size: 0.75rem !important;
        font-weight: bold !important;
        text-transform: uppercase !important;
        color: #6c757d !important;
        display: block !important;
        margin-bottom: 0.5rem !important;
        letter-spacing: 0.5px !important;
    }
`;
document.head.appendChild(style);

// ==========================================
// 2. CRIAR ESTRUTURA HTML DA SIDEBAR
// ==========================================
const sidebar = document.createElement('div');
sidebar.id = 'mgc-sidebar';
sidebar.className = 'bg-light text-dark shadow d-flex flex-column border-start';

sidebar.innerHTML = `
    <button id="mgc-sidebar-toggle" class="btn btn-light border shadow-sm d-flex align-items-center justify-content-center" title="Abrir/Fechar Automação">
        <span class="fs-5">◀</span>
    </button>
    
    <div id="mgc-sidebar-header" class="p-3 text-center fw-bold border-bottom bg-white fs-5">
        Automação MGC
    </div>
    
    <div id="mgc-sidebar-content" class="p-3 flex-grow-1 overflow-auto">
        <div class="mb-4">
            <label class="form-label text-uppercase text-secondary fw-bold mb-2" style="font-size: 0.75rem; letter-spacing: 0.5px;">Ações Gerais</label>
            <div class="row g-2">
                <div class="col-6 d-none">
                    <button id="btn-empenhos" class="btn btn-primary w-100 fw-semibold d-flex align-items-center justify-content-center gap-2">
                        <span>🔄</span> Empenhos
                    </button>
                </div>
                <div class="col">
                    <button id="btn-salvar-dados" class="btn btn-warning w-100 fw-semibold text-dark d-flex align-items-center justify-content-center gap-2">
                        <span>💾</span> Salvar
                    </button>
                </div>
            </div>
        </div>
        
        <hr class="my-3 text-secondary opacity-25">
        
        <div class="mb-3">
            <label class="form-label text-uppercase text-secondary fw-bold mb-2" style="font-size: 0.75rem; letter-spacing: 0.5px;">Responsáveis Contratante</label>
            <div id="mgc-lista-secretarios" class="list-group shadow-sm mb-3"></div>
            <div class="btn-group w-100 shadow-sm" role="group">
                <button id="btn-marcar-todos" class="btn btn-outline-secondary btn-sm fw-semibold">☑️ Marcar Todos</button>
                <button id="btn-injetar-pessoa" class="btn btn-success btn-sm fw-semibold">➕ Injetar</button>
            </div>
        </div>
    </div>
`;
document.body.appendChild(sidebar);


// ==========================================
// 3. BASE DE DADOS E PREENCHIMENTO DA LISTA
// ==========================================

window.secretarias = [
    {
        nome: "KATSU YONAMINE",
        cargo: "Chefe do Gabinete do Prefeito",
        email: "chefedegabinete@praiagrande.sp.gov.br",
        codigo_orgao: "1 0 0",
        orgao: "GABINETE DO PREFEITO",
        id_gestor_orgao: "277"
    },
    {
        nome: "REINALDO MOREIRA BRUNO",
        cargo: "SECRETÁRIO GERAL DO GABINETE DO PREFEITO",
        email: "minutaprefeito@praiagrande.sp.gov.br",
        codigo_orgao: "1 1 0",
        orgao: "GABINETE DO PREFEITO",
        id_gestor_orgao: "292"
    },
    {
        nome: "Alexandre Gallo Rodrigues",
        cargo: "secretário de Governo",
        email: "seg@praiagrande.sp.gov.br",
        codigo_orgao: "2 2 0",
        orgao: "GABINETE E DEPENDENCIAS SEG",
        id_gestor_orgao: "296"
    },
    {
        nome: "JOSIE YABUTA DE LIMA HOLLANDA",
        cargo: "Secretária Municipal de Planejamento",
        email: "josieh@praiagrande.sp.gov.br",
        codigo_orgao: "3 2 0",
        orgao: "GABINETE E DEPENDENCIAS",
        id_gestor_orgao: "266"
    },
    {
        nome: "MAURICIO VIEIRA IZUMI",
        cargo: "SECRETÁRIO MUNICIPAL DE ASSUNTOS DE SEGURANÇA PÚBLICA",
        email: "seasp@praiagrande.sp.gov.br",
        codigo_orgao: "4 0 0",
        orgao: "SECRETARIA DE ASSUNTOS DE SEG PUBLICA",
        id_gestor_orgao: "280"
    },
    {
        nome: "RONALDO FERREIRA DE ALCANTARA",
        cargo: "SUBSECRTÁRIO DE GESTÃO DE PESSOAS",
        email: "sead53@praiagrande.sp.gov.br",
        codigo_orgao: "5 0 0",
        orgao: "SECRETARIA DE ADMINISTRACAO",
        id_gestor_orgao: "253"
    },
    {
        nome: "GLAUCIA ANTUNES ALVAREZ",
        cargo: "PROCURADORA CHEFE DA PROCURADORIA CONTENCIOSA",
        email: "procuradorchefe@praiagrande.sp.gov.br",
        codigo_orgao: "6 0 0",
        orgao: "PROCURADORIA GERAL DO MUNICIPIO",
        id_gestor_orgao: "259"
    },
    {
        nome: "CRISTIANO DE MOLA",
        cargo: "SECRETARIO MUNICIPAL DE FINANCAS",
        email: "cristianomola@praiagrande.sp.gov.br",
        codigo_orgao: "7 2 0",
        orgao: "GABINETE E DEPENDENCIAS",
        id_gestor_orgao: "121"
    },
    {
        nome: "GISELE DOMINGUES",
        cargo: "SECRETÁRIA MUNICIPAL DE ASSISTENCIA SOCIAL",
        email: "seasgabinete@praiagrande.sp.gov.br",
        codigo_orgao: "8 0 0",
        orgao: "SECRETARIA DE ASSISTENCIA SOCIAL",
        id_gestor_orgao: "281"
    },
    {
        nome: "PATRICIA CONCEIÇÃO ALMEIDA DIAS",
        cargo: "SECRETÁRIA MUNICIPAL DE EDUCAÇÃO",
        email: "seduc.gabinete@praiagrande.sp.gov.br",
        codigo_orgao: "9 0 0",
        orgao: "SECRETARIA DE EDUCACAO",
        id_gestor_orgao: "282"
    },
    {
        nome: "JOSÉ ISAIAS COSTA LIMA",
        cargo: "SECRETÁRIO MUNICIPAL DE SAÚDE PÚBLICA",
        email: "secretario.sesap@praiagrande.sp.gov.br",
        codigo_orgao: "10 0 0",
        orgao: "SECRETARIA DE SAUDE PUBLICA",
        id_gestor_orgao: "283"
    },
    {
        nome: "LUIS FERNANDO FELIX DE PAULA",
        cargo: "Secretário Municipal de Urbanismo",
        email: "seurb13@praiagrande.sp.gov.br",
        codigo_orgao: "11 0 0",
        orgao: "SECRETARIA DE URBANISMO",
        id_gestor_orgao: "243"
    },
    {
        nome: "VALDIR PEREIRA RAMOS FILHO",
        cargo: "SECRETÁRIO MUNICIPAL DE MEIO AMBIENTE",
        email: "sema12@praiagrande.sp.gov.br",
        codigo_orgao: "12 0 0",
        orgao: "SECRETARIA DE MEIO AMBIENTE",
        id_gestor_orgao: "285"
    },
    {
        nome: "ELOISA OJEA GOMES TAVARES",
        cargo: "SECRETÁRIA DE OBRAS PÚBLICAS",
        email: "seop15@praiagrande.sp.gov.br",
        codigo_orgao: "13 0 0",
        orgao: "SECRETARIA DE OBRAS PUBLICAS",
        id_gestor_orgao: "236"
    },
    {
        nome: "FABRÍCIO MENEZES DE PAULA",
        cargo: "SECRETÁRIO MUNICIPAL DE HABITAÇÃO",
        email: "sehab@praiagrande.sp.gov.br",
        codigo_orgao: "14 0 0",
        orgao: "SECRETARIA DE HABITACAO",
        id_gestor_orgao: "287"
    },
    {
        nome: "SORAIA M. MILAN",
        cargo: "Secretária Municipal",
        email: "sesurbgabinete@praiagrande.sp.gov.br",
        codigo_orgao: "15 0 0",
        orgao: "SECRETARIA DE SERVICOS URBANOS",
        id_gestor_orgao: "238"
    },
    {
        nome: "MARCELINO SANTOS GOMES",
        cargo: "Secretário Municipal de Trânsito",
        email: "setran@praiagrande.sp.gov.br",
        codigo_orgao: "16 2 0",
        orgao: "GABINETE E DEPENDENCIAS",
        id_gestor_orgao: "265"
    },
    {
        nome: "LEANDRO AVELINO RODRIGUES CRUZ",
        cargo: "Secretário Municipal de Transportes",
        email: "setransp@praiagrande.sp.gov.br",
        codigo_orgao: "17 0 0",
        orgao: "SECRETARIA DE TRANSPORTES",
        id_gestor_orgao: "246"
    },
    {
        nome: "JOÃO ALVES CORREA NETO",
        cargo: "SECRETÁRIO MUNICIPAL DE ASSUNTOS INSTITUCIONAIS",
        email: "joaocorrea@praiagrande.sp.gov.br",
        codigo_orgao: "18 0 0",
        orgao: "SECR. DE ASSUNTOS INSTITUCIONAIS - SEAI",
        id_gestor_orgao: "289"
    },
    {
        nome: "MAURICIO DA SILVA PETIZ",
        cargo: "secretário municipal de cultura e turismo",
        email: "sectur@praiagrande.sp.gov.br",
        codigo_orgao: "19 0 0",
        orgao: "SECRETARIA DE CULTURA E TURISMO",
        id_gestor_orgao: "232"
    },
    {
        nome: "RODRIGO SANTANA",
        cargo: "SECRETARIO MUNICIPAL DE ESPORTE E LAZER",
        email: "seel@praiagrande.sp.gov.br",
        codigo_orgao: "20 0 0",
        orgao: "SECRETARIA DE ESPORTES E LAZER",
        id_gestor_orgao: "235"
    },
    {
        nome: "VERA LUCIA FIGUEIREDO BENICIO",
        cargo: "SECRETARIA MUNICIPAL DA DIVERSIDADE E INCLUSAO",
        email: "sedi@praiagrande.sp.gov.br",
        codigo_orgao: "24 0 0",
        orgao: "SECRETARIA DA DIVERSIDADE E INCLUSAO",
        id_gestor_orgao: "294"
    },
    {
        nome: "APARECIDA REGINA FERMINO DA SILVA",
        cargo: "SECRETÁRIA MUNICIPAL",
        email: "sepee@praiagrande.sp.gov.br",
        codigo_orgao: "23 0 0",
        orgao: "SECRETARIA DE PROJ.ESPECIAIS E ESTRATEG",
        id_gestor_orgao: "298"
    },
    {
        nome: "ERIKA CRISTINA PICOLO DA SILVA",
        cargo: "Subsecretária de Controle Interno",
        email: "controleinterno@praiagrande.sp.gov.br",
        codigo_orgao: "1 10 0",
        orgao: "SUBSECRETARIA DE CONTROLE INTERNO",
        id_gestor_orgao: "267"
    },
    {
        nome: "PAOLA KRISTINA VIEIRA DA SILVA",
        cargo: "SUBSECRETARIA DE COMUNICACAO SOCIAL",
        email: "paolavs@praiagrande.sp.gov.br",
        codigo_orgao: "1 24 0",
        orgao: "SUBSECRETARIA DE COMUNICACAO SOCIAL",
        id_gestor_orgao: "264"
    },
    {
        nome: "DENYS DOS SANTOS FONSECA",
        cargo: "SUBSECRETARIO DE PLANEJAMENTO DE EXPANSAO DE REDE",
        email: "seduc.redeescolar@praiagrande.sp.gov.br",
        codigo_orgao: "9 18 0",
        orgao: "SUBSECRETARIA PLANEJ.EXPANSAO REDE ESCOL",
        id_gestor_orgao: "6"
    }
];

// ==========================================
// RENDERIZAR LISTA DE SECRETÁRIOS
// ==========================================

const listaSecretariosDiv = document.getElementById('mgc-lista-secretarios');

listaSecretariosDiv.innerHTML = '';

window.secretarias.forEach((sec, index) => {

    const div = document.createElement('div');

    div.className = 'list-group-item list-group-item-action secretaria-row d-flex align-items-center py-2 px-3';

    const checkboxId = `chk-sec-${index}`;

    div.innerHTML = `
        <input
            type="checkbox"
            class="chk-secretario"
            value="${index}"
            id="${checkboxId}"
        >

        <div class="sec-col-nome" title="${sec.nome}">
            <div>${sec.nome}</div>
            <small class="text-muted fw-normal">
                ${sec.orgao}
            </small>
        </div>
    `;

    // Seleção individual
    div.addEventListener('click', function(e) {

        const chk = this.querySelector('.chk-secretario');

        chk.checked = !chk.checked;

        if (chk.checked) {
            this.classList.add('selecionada');
        } else {
            this.classList.remove('selecionada');
        }
    });

    // Duplo clique: injeção individual
  div.addEventListener('dblclick', function(e) {
    e.preventDefault();
    e.stopPropagation();

    console.log(`⚡ Injeção rápida: ${sec.nome}`);

    document.dispatchEvent(new CustomEvent('AUTO_GESTORES', {
        detail: [sec]
    }));

    document.dispatchEvent(new CustomEvent('AUTO_RESPONSAVEIS', {
        detail: [sec]
    }));
});

    listaSecretariosDiv.appendChild(div);
});

console.log(`🟢 ${window.secretarias.length} secretários carregados.`);


// ==========================================
// 4. LÓGICA DA INTERFACE E EVENTOS
// ==========================================
const btnToggle = document.getElementById('mgc-sidebar-toggle');
btnToggle.addEventListener('click', () => {
    sidebar.classList.toggle('aberta');
    btnToggle.innerText = sidebar.classList.contains('aberta') ? '▶' : '◀';
});

const btnMarcarTodos = document.getElementById('btn-marcar-todos');
let todosMarcados = false;
btnMarcarTodos.addEventListener('click', () => {
    todosMarcados = !todosMarcados;
    document.querySelectorAll('.chk-secretario').forEach(chk => {
        chk.checked = todosMarcados;
        const linha = chk.closest('.secretaria-row');
        if (todosMarcados) linha.classList.add('selecionada');
        else linha.classList.remove('selecionada');
    });
    btnMarcarTodos.innerHTML = todosMarcados ? "🔲 Desmarcar Todos" : "☑️ Marcar Todos";
});

// Injeção do script externo (preservado do seu código)
const scriptExt = document.createElement('script');
scriptExt.src = chrome.runtime.getURL('inject_novo_contrato.js');
scriptExt.onload = function() { this.remove(); };
(document.head || document.documentElement).appendChild(scriptExt);

document.getElementById('btn-empenhos').addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('AUTO_EMPENHOS'));
});

document.getElementById('btn-injetar-pessoa').addEventListener('click', () => {

    const selecionados = Array.from(
        document.querySelectorAll('.chk-secretario:checked')
    )
    .map(chk => window.secretarias[Number(chk.value)])
    .filter(Boolean);

    if (selecionados.length === 0) {
        alert("⚠️ Selecione pelo menos um responsável na lista.");
        return;
    }

    console.log("📋 Registros selecionados para injeção:", selecionados);

    document.dispatchEvent(new CustomEvent('AUTO_GESTORES', {
        detail: selecionados
    }));

    document.dispatchEvent(new CustomEvent('AUTO_RESPONSAVEIS', {
        detail: selecionados
    }));

});


// ==========================================
// 5. DETECÇÃO DE CONTEXTO E SALVAMENTO UNIFICADO
// ==========================================
const isAditamento = window.location.href.includes('mgc_aditamento.php');
let contratoBaseAditamento = "S/N";

if (isAditamento) {
    const tabelas = document.querySelectorAll('.textoPadrao');
    tabelas.forEach(tabela => {
        if (tabela.innerHTML.includes('Contrato') && tabela.innerHTML.includes('Licitação')) {
            const celulas = tabela.querySelectorAll('tr:nth-child(2) td');
            if (celulas.length > 0) {
                contratoBaseAditamento = celulas[0].innerText.trim();
            }
        }
    });
}

// Extrai nome e CPF dos responsáveis pela contratada selecionados no formulário.
function coletarResponsaveisContratada() {
    const select = document.getElementById('frm_responsavel_contratada_selecionados[]')
        || document.querySelector('select[name="frm_responsavel_contratada_selecionados[]"]')
        || document.querySelector('select.responsavel_contratada_selecionados');

    if (!select) return [];

    const opcoes = Array.from(select.selectedOptions || []);
    return opcoes
        .map(option => {
            const texto = (option.textContent || '').replace(/\s+/g, ' ').trim();
            // Formato esperado: "940 - NOME COMPLETO - 045.346.448-33 - email..."
            const match = texto.match(/^\s*(?:\d+\s*-\s*)?(.+?)\s*-\s*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\s*(?:-|$)/);
            if (!match) return null;

            const nome = match[1].trim();
            const cpf = match[2].trim();
            if (!nome || !cpf) return null;
            return { nome, cpf };
        })
        .filter((p, index, lista) =>
            p && lista.findIndex(x => x.nome.toLowerCase() === p.nome.toLowerCase()
                || x.cpf.replace(/\D/g, '') === p.cpf.replace(/\D/g, '')) === index
        );
}

function salvarDadosMGC(callback = null) {
    const responsaveisAssinatura = [];
    document.querySelectorAll('.chk-secretario:checked').forEach(chk => {
        const nomeSelecionado = chk.value;
        const dadosSecretario = window.secretarias ? window.secretarias.find(sec => sec.nome === nomeSelecionado) : null;
        if (dadosSecretario) {
            responsaveisAssinatura.push({ nome: dadosSecretario.nome, cpf: dadosSecretario.cpf });
        }
    });

    const responsaveisContratada = coletarResponsaveisContratada();

    let chaveRegistro = "";
    let dadosSalvar = {
        responsaveis: responsaveisAssinatura,
        responsaveis_contratada: responsaveisContratada
    };
    let storageKey = "";

   if (isAditamento) {
        storageKey = 'mgc_dados_aditamentos';
        const numAdit = document.getElementById('frm_numero') ? document.getElementById('frm_numero').value.trim() : '000';
        const anoAdit = document.getElementById('frm_ano') ? document.getElementById('frm_ano').value.trim() : new Date().getFullYear();
        
        chaveRegistro = `aditamento ${numAdit}/${anoAdit} do contrato: ${contratoBaseAditamento}`;
        
        // Coletar quais tipos de aditamento foram marcados nos checkboxes
        const tiposSelecionados = Array.from(document.querySelectorAll('.tipo_aditamento:checked')).map(chk => chk.value);
        
        dadosSalvar = {
            ...dadosSalvar,
            tipo: 'aditamento',
            contrato_base: contratoBaseAditamento,
            numero_aditamento: numAdit,
            ano_aditamento: anoAdit,
            data_cadastro: document.getElementById('frm_data_cadastro') ? document.getElementById('frm_data_cadastro').value : '',
            data_assinatura: document.getElementById('frm_data_assinatura') ? document.getElementById('frm_data_assinatura').value : '',
            data_inicio: document.getElementById('frm_data_inicio') ? document.getElementById('frm_data_inicio').value : '',
            data_termino: document.getElementById('frm_data_termino') ? document.getElementById('frm_data_termino').value : '',
            data_publicacao: document.getElementById('frm_data_publicacao') ? document.getElementById('frm_data_publicacao').value : '',
            descricao_alteracao: document.getElementById('frm_descricao_alteracao') ? document.getElementById('frm_descricao_alteracao').value : '',
            descricao_justificativa: document.getElementById('frm_descricao_justificativa') ? document.getElementById('frm_descricao_justificativa').value: '',
            data_autorizacao: document.getElementById('frm_data_autorizacao') ? document.getElementById('frm_data_autorizacao').value: '',
            descricao_autorizacao: document.getElementById('frm_motivo') ? document.getElementById('frm_motivo').value: '',
            tipos_aditamento: tiposSelecionados.join(', ') // Salva os valores "01, 02, etc" separados por vírgula
        };


    } else {
       
        storageKey = 'mgc_dados_contratos';
        const numContratoInput = document.getElementById('frm_numero_contrato');
        const anoContratoInput = document.getElementById('frm_ano_contrato');
        const numContrato = numContratoInput && numContratoInput.value.trim() !== '' ? numContratoInput.value.trim() : '00000';
        const anoContrato = anoContratoInput && anoContratoInput.value.trim() !== '' ? anoContratoInput.value.trim() : new Date().getFullYear();
        
        chaveRegistro = `${numContrato}/${anoContrato}`;
        
        dadosSalvar = {
            ...dadosSalvar,
            tipo: 'contrato',
            numero_contrato: numContrato,
            ano_contrato: anoContrato,
            id_licitacao: document.getElementById('frm_id_licitacao') ? document.getElementById('frm_id_licitacao').value : '',
            numero_licitacao: document.getElementById('frm_numero_licitacao') ? document.getElementById('frm_numero_licitacao').value : '',
            ano_licitacao: document.getElementById('frm_ano_licitacao') ? document.getElementById('frm_ano_licitacao').value : '',
            id_modalidade: document.getElementById('frm_id_modalidade') ? document.getElementById('frm_id_modalidade').value : '',
            objeto_licitacao: document.getElementById('frm_objeto_licitacao') ? document.getElementById('frm_objeto_licitacao').value : '',
            id_fornecedor: document.getElementById('frm_id_fornecedor') ? document.getElementById('frm_id_fornecedor').value : '',
            data_cadastro: document.getElementById('frm_data_cadastro') ? document.getElementById('frm_data_cadastro').value : '',
            data_assinatura: document.getElementById('frm_data_assinatura') ? document.getElementById('frm_data_assinatura').value : '',
            inicio_vigencia: document.getElementById('frm_inicio_vigencia') ? document.getElementById('frm_inicio_vigencia').value : '',
            termino_vigencia: document.getElementById('frm_termino_vigencia') ? document.getElementById('frm_termino_vigencia').value : '',
            clausulas_financeiras: document.getElementById('frm_descritivo_clausula_financeira') ? document.getElementById('frm_descritivo_clausula_financeira').value : '',
            clausulas_penais: document.getElementById('frm_descricao_clausula_penal') ? document.getElementById('frm_descricao_clausula_penal').value : '',
            tipo_contratacao: document.getElementById('frm_id_tipo_contratacao') ? document.getElementById('frm_id_tipo_contratacao').value : '',
            plano_contas: document.getElementById('frm_id_plano_contas') ? document.getElementById('frm_id_plano_contas').value : ''
        };
    }

    chrome.storage.local.get([storageKey], (result) => {
        let bancoDados = result[storageKey] || {};
        bancoDados[chaveRegistro] = dadosSalvar;

        chrome.storage.local.set({ [storageKey]: bancoDados }, () => {
            console.log(`💾 JSON Atualizado no chrome.storage (${storageKey}):`, bancoDados);
            if (callback) {
                callback(); 
            } else {
                alert(`✅ Dados salvos com sucesso na Extensão: ${chaveRegistro}`);
            }
        });
    });
}

document.getElementById('btn-salvar-dados').addEventListener('click', () => salvarDadosMGC());

// ==========================================
// 6. ONLOAD: INTERCEPTADORES E PREENCHIMENTOS
// ==========================================
window.addEventListener('load', () => {
    // Intercepta os botões contornando o bloqueio de CSP (Content Security Policy)
    ['link_confirmar', 'link_continuar'].forEach(id => {
        const btnOriginal = document.getElementById(id);
        
        // Verifica se o botão existe (removida a obrigatoriedade do atributo 'onclick')
        if (btnOriginal) {
            
            // 1. Cria um clone exato do botão para a interface
            const btnClone = btnOriginal.cloneNode(true);
            btnClone.id = id + '_ext_clone'; // Altera o ID para não causar conflitos
            
            // Limpa atributos de ação direta do clone para ele não pular nosso script
            btnClone.removeAttribute('onclick'); 
            if (btnClone.tagName.toLowerCase() === 'a') {
                btnClone.setAttribute('href', 'javascript:void(0);');
            }
            
            // 2. Oculta o botão original na tela, mantendo-o no DOM
            btnOriginal.style.display = 'none';
            
            // 3. Insere o clone visualmente no exato local do original
            btnOriginal.parentNode.insertBefore(btnClone, btnOriginal.nextSibling);
            
            // 4. Adiciona o nosso evento de salvar no botão clonado
            btnClone.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                // Feedback visual de carregamento
                const textoOriginal = btnClone.innerHTML;
                btnClone.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Salvando...';
                btnClone.disabled = true;

                // Executa a nossa rotina de salvamento
                salvarDadosMGC(() => {
                    // Restaura o botão clonado
                    btnClone.innerHTML = textoOriginal;
                    btnClone.disabled = false;
                    
                    // Clica programaticamente no botão original oculto
                    // Isso aciona as funções nativas sem violar o CSP!
                    btnOriginal.click();
                });
            });
        }
    });

    console.log("🟢 Iniciando preenchimento automático...");

    // 1. Gerar a Data de Hoje no formato DD/MM/AAAA
    const hoje = new Date();
    const dia = String(hoje.getDate()).padStart(2, '0');
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const ano = hoje.getFullYear(); 
    const dataAtual = `${dia}/${mes}/${ano}`;

    // Função auxiliar para preencher inputs de texto/ocultos
    const setValor = (id, valor) => {
        const el = document.getElementById(id);
        if (el) el.value = valor;
    };

    // Função auxiliar para marcar checkboxes/radios
    const checkRadio = (id) => {
        const el = document.getElementById(id);
        if (el) el.checked = true;
    };


   if (!isAditamento) {
        setValor('frm_ano_contrato', '2026');
        setValor('frm_data_cadastro', dataAtual);
        setValor('frm_descritivo_clausula_financeira', 'Cláusula Quinta e Cláusula Décima Segunda');
        setValor('frm_descricao_clausula_penal', 'Cláusula Décima');
        checkRadio('frm_permite_aditamento_n');
        checkRadio('frm_exigencia_garantia_n');
        
        const radioExigenciaS = document.getElementById('frm_exigencia_s');
        if (radioExigenciaS) radioExigenciaS.click();
        
        setValor('frm_id_indice_financeiro', '1'); 
        setValor('frm_abreviacao_moeda', 'R$');
        setValor('frm_nome_moeda', 'Real');
    } else {
        // Preenchimento automático específico para aditamentos
        setValor('frm_ano', '2026');
        setValor('frm_data_cadastro', dataAtual);
    }
    
    setValor('frm_data_assinatura', dataAtual);
    
    // O ID do campo de vigência muda dependendo se é contrato ou aditamento
    const idCampoVigencia = isAditamento ? 'frm_data_inicio' : 'frm_inicio_vigencia';
    setValor(idCampoVigencia, dataAtual);

    const inputAssinatura = document.getElementById('frm_data_assinatura');
    const inputVigencia = document.getElementById(idCampoVigencia);

    // Espelha a data de assinatura na vigência / início
    if (inputAssinatura && inputVigencia) {
        const espelharData = (e) => {
            inputVigencia.value = e.target.value;
            inputVigencia.dispatchEvent(new Event('input', { bubbles: true }));
            inputVigencia.dispatchEvent(new Event('change', { bubbles: true }));
        };
        inputAssinatura.addEventListener('input', espelharData);
        inputAssinatura.addEventListener('change', espelharData);
    }

    const campoNotificarSelect = document.getElementById('frm_notificar_termino_vigencia');
    if (campoNotificarSelect) {
        campoNotificarSelect.value = 'N'; 
        campoNotificarSelect.addEventListener('change', (e) => {
            if (e.target.value !== 'N') {
                e.target.value = 'N'; 
                console.log("🔒 Sistema tentou alterar 'Notificar Término'. Revertido para 'Não'.");
            }
        });
    }
});




// ======================================================
// CAPTURA AUTOMÁTICA DE GESTORES
// ======================================================
/*
(function inicializarCapturaGestores() {

    // Banco temporário durante a sessão da página
    const gestoresCapturados = [];

    // Evita duplicações
    function gestorJaExiste(novoGestor) {
        return gestoresCapturados.some(g =>
            g.nome.toLowerCase() === novoGestor.nome.toLowerCase() &&
            g.cargo.toLowerCase() === novoGestor.cargo.toLowerCase() &&
            g.email.toLowerCase() === novoGestor.email.toLowerCase() &&
            g.orgao.toLowerCase() === novoGestor.orgao.toLowerCase()
        );
    }

    // Captura os dados dos campos
    function capturarDadosGestor() {

        const obterValor = (id) => {
            const campo = document.getElementById(id);
            return campo ? campo.value.trim() : '';
        };

        return {
            nome: obterValor('frm_nome_pessoa'),
            cargo: obterValor('frm_cargo'),
            email: obterValor('frm_email'),
            codigo_orgao: obterValor('frm_codigo_orgao'),
            orgao: obterValor('frm_orgao'),
            id_gestor_orgao: obterValor('frm_id_gestor_orgao')
        };
    }

    // Escuta o clique na seta de adicionar gestor
    document.addEventListener('click', function(event) {

        const botao = event.target.closest('#seta_descer_orgao');

        if (!botao) return;

        // Captura antes da execução da função original
        const gestor = capturarDadosGestor();

        // Não registra campos completamente vazios
        if (!gestor.nome) {
            console.warn('⚠️ Nenhum nome de gestor encontrado.');
            return;
        }

        // Evita registros duplicados
        if (gestorJaExiste(gestor)) {
            console.info('ℹ️ Gestor já registrado:', gestor.nome);
            return;
        }

        gestoresCapturados.push(gestor);

        console.groupCollapsed(
            `👤 Gestor capturado: ${gestor.nome}`
        );

        console.log('Dados individuais:', gestor);

        console.log(
            '📋 JSON COMPLETO ATUALIZADO:\n',
            JSON.stringify(gestoresCapturados, null, 4)
        );

        console.table(gestoresCapturados);

        console.groupEnd();

    }, true);

    // Disponibiliza funções para consulta pelo console
    window.exportarGestoresCapturados = function() {

        const json = JSON.stringify(gestoresCapturados, null, 4);

        console.log('📦 BASE COMPLETA DE GESTORES:\n' + json);

        return json;
    };

    window.limparGestoresCapturados = function() {
        gestoresCapturados.length = 0;
        console.clear();
        console.log('🗑️ Base temporária de gestores limpa.');
    };

    console.log('🟢 Captura automática de gestores inicializada.');

})();
*/

// ======================================================
// DISPONIBILIZAR SALVAMENTO NO CONSOLE DA PÁGINA
// ======================================================

const scriptConsole = document.createElement('script');

scriptConsole.textContent = `
    window.salvarDadosMGCConsole = function() {
        document.dispatchEvent(
            new CustomEvent('MGC_SOLICITAR_SALVAMENTO')
        );

        console.log('💾 Solicitação de salvamento enviada para a extensão.');
    };

    console.log('🟢 Comando disponível: salvarDadosMGCConsole()');
`;

(document.head || document.documentElement).appendChild(scriptConsole);
scriptConsole.remove();

// Recebe a solicitação no contexto da extensão
document.addEventListener('MGC_SOLICITAR_SALVAMENTO', () => {

    console.log('💾 Executando salvamento MGC...');

    salvarDadosMGC(() => {
        console.log('✅ Dados salvos com sucesso no chrome.storage.local!');
    });

});




// ==========================================
// INJEÇÃO DO BOTÃO EXTRATOR DE EMPENHOS
// ==========================================

function injetarBotaoExtratorPdf() {
    const divEmpenho = document.getElementById('div_empenho');

    if (!divEmpenho) {
        setTimeout(injetarBotaoExtratorPdf, 1500);
        return;
    }

    // Evita duplicidade
    if (document.getElementById('btn-importar-empenhos-pdf')) return;

    const campos = divEmpenho.querySelectorAll('.row > .col-sm-auto.mb-3');

    if (campos.length < 2) {
        setTimeout(injetarBotaoExtratorPdf, 1500);
        return;
    }

    // Segunda coluna vazia: fica depois do campo Valor
    const colunaDestino = campos[1];

    colunaDestino.style.display = 'flex';
    colunaDestino.style.alignItems = 'end';
    colunaDestino.style.paddingBottom = '16px';

    // Container
    const container = document.createElement('div');
    container.style.width = '100%';

    // Label
    const lbl = document.createElement('label');
    lbl.htmlFor = 'numero_ano_empenho'; // Define o atributo for="numero_ano_empenho"
    lbl.className = 'form-label required';
    lbl.textContent = 'Empenho'; // textContent é mais seguro e rápido que innerHTML para texto puro

    // Botão
    const btn = document.createElement('button');
    btn.id = 'btn-importar-empenhos-pdf';
    btn.type = 'button';
    btn.className = 'btn btn-outline-primary btn-sm';
    btn.innerHTML = '<i class="fa fa-file-pdf"></i> Importar Empenhos PDF';

    const fileInput = document.createElement('input');

    fileInput.type = 'file';
    fileInput.accept = '.pdf,application/pdf';
    fileInput.style.display = 'none';

    btn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', processarPdfEmpenhos);

    container.appendChild(lbl);
    container.appendChild(btn);
    container.appendChild(fileInput);

    colunaDestino.appendChild(container);
}


// ==========================================
// PROCESSAMENTO DO PDF
// ==========================================

async function processarPdfEmpenhos(event) {

    const file = event.target.files[0];

    if (!file) return;

    const btn = document.getElementById('btn-importar-empenhos-pdf');

    const textoOriginal = '<i class="fa fa-file-pdf"></i> Importar Empenhos PDF';

    btn.disabled = true;
    btn.textContent = 'Processando PDF...';

    try {

        const arrayBuffer = await file.arrayBuffer();
        const typedarray = new Uint8Array(arrayBuffer);

        const pdf = await pdfjsLib.getDocument({
            data: typedarray
        }).promise;

        let empenhosExtraidos = [];

        for (let i = 1; i <= pdf.numPages; i++) {

            btn.textContent = `Lendo página ${i}/${pdf.numPages}...`;

            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();

            const textoPagina = textContent.items
                .map(item => item.str)
                .join(' ');

            const dados = extrairDadosEmpenho(textoPagina, i);

            if (dados.numeroEmpenho !== 'Não encontrado') {
                empenhosExtraidos.push(dados);
            }
        }

        if (!empenhosExtraidos.length) {
            alert('Nenhum empenho válido foi encontrado no PDF.');
            return;
        }

        btn.textContent = `Inserindo 0/${empenhosExtraidos.length}...`;

        await injetarEmpenhosNaPagina(empenhosExtraidos, btn);

        alert(
            `${empenhosExtraidos.length} empenho(s) processado(s) com sucesso!`
        );

    } catch (error) {

        console.error('[Extrator Empenhos] Erro:', error);

        alert('Erro ao processar o PDF. Verifique o console.');

    } finally {

        btn.disabled = false;
        btn.innerHTML = textoOriginal;

        event.target.value = '';
    }
}


// ==========================================
// EXTRAÇÃO DOS DADOS DO EMPENHO
// ==========================================

function extrairDadosEmpenho(textoPage, numeroPagina) {

    // Número do empenho
    const matchNumEmpenho = textoPage.match(
        /\d{4,6}-\d{4}[^\d]*(\d{4,6})/
    );

    // Ano do empenho
    const matchAno = textoPage.match(
        /\/(20\d{2})/
    );

    return {

        paginaOrigem: numeroPagina,

        numeroEmpenho: matchNumEmpenho
            ? matchNumEmpenho[1]
            : 'Não encontrado',

        anoEmpenho: matchAno
            ? matchAno[1]
            : 'Não encontrado'
    };
}


// ==========================================
// PREENCHIMENTO AUTOMÁTICO DOS EMPENHOS
// ==========================================

async function injetarEmpenhosNaPagina(empenhos, btn) {

    const inputNumero = document.getElementById('frm_numero_empenho');
    const inputAno = document.getElementById('frm_exercicio_empenho');

    const campoDescricao = document.getElementById('frm_descricao_empenho');

    const setaDescer = document.getElementById('seta_descer_empenho');

    if (!inputNumero || !inputAno || !campoDescricao || !setaDescer) {
        throw new Error('Não foi possível localizar todos os campos do formulário.');
    }

    let inseridos = 0;

    for (const empenho of empenhos) {

        if (empenho.numeroEmpenho === 'Não encontrado') continue;

        btn.textContent = `Inserindo ${inseridos + 1}/${empenhos.length}...`;

        // 1. Preenche número e ano
        inputNumero.value = empenho.numeroEmpenho;
        inputAno.value = empenho.anoEmpenho;

        // 2. Dispara eventos para atualizar os scripts da página
        [inputNumero, inputAno].forEach(campo => {

            campo.dispatchEvent(
                new Event('input', { bubbles: true })
            );

            campo.dispatchEvent(
                new Event('change', { bubbles: true })
            );

        });

        // 3. Simula interação com o campo de descrição
        campoDescricao.dispatchEvent(
            new MouseEvent('click', {
                bubbles: true,
                cancelable: true,
                view: window
            })
        );

        // Aguarda a busca AJAX preencher os dados do empenho
        await new Promise(resolve => setTimeout(resolve, 800));

        // 4. Adiciona o empenho
        setaDescer.click();

        inseridos++;

        // 5. Aguarda a inclusão antes do próximo
        await new Promise(resolve => setTimeout(resolve, 1000));
    }

    btn.textContent = 'Concluído!';

    console.log(
        `[Extrator Empenhos] ${inseridos} empenho(s) inserido(s).`
    );
}


// ==========================================
// INICIALIZAÇÃO
// ==========================================

injetarBotaoExtratorPdf();
