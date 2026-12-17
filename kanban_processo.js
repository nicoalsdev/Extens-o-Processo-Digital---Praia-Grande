const urlParams = new URLSearchParams(window.location.search);
const processId = urlParams.get('processId');
const processNumber = urlParams.get('processNumber') || processId;


let empresasData = {};
let currentEmpresaId = null;


document.addEventListener('DOMContentLoaded', async () => {
    if (!processId) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Erro', 'ID do processo não encontrado na URL.', 'error').then(() => window.close());
        } else {
            alert('ID do processo não encontrado na URL.');
            window.close();
        }
        return;
    }

    // Valida se o ID realmente existe persistido no storage antes de abrir
    const existeNoStorage = await ConvocacaoBridge.getSubKanbanData().then(allSub => !!allSub[processId]);

    if (!existeNoStorage) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Aviso', 'Este ID de subkanban não existe ou foi removido.', 'warning').then(() => window.close());
        } else {
            alert('Este ID de subkanban não existe ou foi removido.');
            window.close();
        }
        return;
    }

    document.getElementById('tituloProcesso').textContent = processNumber;
    await carregarDados();
    inicializarSortables();
    configurarEventosModais();

    // Executa automaticamente a verificação de assinaturas assim que o kanban_processo abrir
    await sincronizarStatusAssinaturas(true);

    // Vincula o botão manual caso exista no HTML
    document.getElementById('btnSincronizarAssinaturas')?.addEventListener('click', () => {
        sincronizarStatusAssinaturas(false);
    });
});

async function carregarDados() {
    const allSub = await ConvocacaoBridge.getSubKanbanData();
    empresasData = allSub[processId] || {};
    renderizarCards();
}

async function salvarDados() {
    await ConvocacaoBridge.setSubKanbanData(processId, empresasData);
}
// =========================================================================
// SINCRONIZAÇÃO AUTOMÁTICA DE ASSINATURAS COM O ASSINADOR DIGITAL EXTERNO
// =========================================================================
function normalizarNomeAssinante(str) {
    return (str || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .trim();
}

function obterNomesInternosPrefeitura() {
    const internos = new Set([
        "ALBERTO PEREIRA MOURAO", // Prefeito (não consta na lista de secretarias)
        "SORAIA MOURAO MILAN"     // Variação sem abreviação retornada pelo Assinador
    ]);

    // Lê todos os secretários e subsecretários diretamente do secretarias.js
    if (typeof secretarias !== "undefined" && Array.isArray(secretarias)) {
        for (const sec of secretarias) {
            if (sec?.nome) {
                internos.add(normalizarNomeAssinante(sec.nome));
            }
        }
    }
    return internos;
}

async function consultarAssinaturasDocumento(idAssinador) {
    if (!idAssinador) return [];
    const url = `https://assinadordigitalexterno.praiagrande.sp.gov.br/sign/pades/signers/${idAssinador}`;
    try {
        const res = await fetch(url, { method: "GET", credentials: "include" });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : [];
    } catch (e) {
        console.warn(`[SubKanban] Falha ao consultar assinador (${idAssinador}):`, e);
        return [];
    }
}

function verificarAssinaturaEmpresa(assinaturas, empresa) {
    if (!Array.isArray(assinaturas) || assinaturas.length === 0) {
        return { assinou: false, dataMaisRecente: null };
    }

    const rep1 = normalizarNomeAssinante(empresa.representante1);
    const rep2 = normalizarNomeAssinante(empresa.representante2);
    const repsCadastrados = [rep1, rep2].filter(Boolean);
    const nomesPrefeitura = obterNomesInternosPrefeitura();

    const assinaturasEmpresa = assinaturas.filter(a => {
        const nome = normalizarNomeAssinante(a.responsavel);
        if (!nome) return false;

        // Ignora qualquer secretário/subsecretário do secretarias.js e o Prefeito
        if (nomesPrefeitura.has(nome)) return false;

        // Se temos representantes cadastrados no card, exige correspondência com um deles
        if (repsCadastrados.length > 0) {
            return repsCadastrados.some(rep => nome.includes(rep) || rep.includes(nome));
        }

        // Sem representante cadastrado, aceita qualquer signatário externo (não Prefeitura)
        return true;
    });

    if (assinaturasEmpresa.length === 0) {
        return { assinou: false, dataMaisRecente: null };
    }

    let maiorTimestamp = 0;
    for (const a of assinaturasEmpresa) {
        const rawData = a.dataHora || a.data || a.created || a.dataAssinatura || a.Data || a.signedAt;
        if (rawData) {
            const dt = new Date(rawData);
            if (!isNaN(dt.getTime()) && dt.getTime() > maiorTimestamp) {
                maiorTimestamp = dt.getTime();
            }
        }
    }

    const dataFormatada = maiorTimestamp > 0
        ? new Date(maiorTimestamp).toLocaleDateString("pt-BR")
        : new Date().toLocaleDateString("pt-BR");

    return { assinou: true, dataMaisRecente: dataFormatada };
}

document.getElementById('excelUpload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
        const data = new Uint8Array(event.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(worksheet);

        let empresasImportadas = 0;
        let empresasMescladas = 0;

        json.forEach(row => {
            const ata = String(row['Ata'] || '').trim();
            const nomeComp = String(row['Razão Social'] || '').trim();
            const nomeAb = String(row['abrev'] || (nomeComp ? nomeComp.substring(0, 15) : '')).trim();
            const cnpj = String(row['CNPJ'] || '').trim();
            const email = String(row['Email'] || row['E-mail'] || '').trim();
            const responsavel = String(row['Responsável'] || '').trim();
            const rep1 = String(row['Representante 1'] || row['Representante1'] || '').trim();
            const rep2 = String(row['Representante 2'] || row['Representante2'] || '').trim();

            const existente = encontrarEmpresaExistente(ata, cnpj, nomeComp, nomeAb);

            if (existente) {
                // MESCLA: só preenche o que está vazio/faltando, sem mexer em datas, status, toggles ou assinadorDocs
                let atualizou = false;

                if (!existente.email && email) { existente.email = email; atualizou = true; }
                if (!existente.cnpj && cnpj) { existente.cnpj = cnpj; atualizou = true; }
                if (!existente.nomeCompleto && nomeComp) { existente.nomeCompleto = nomeComp; atualizou = true; }
                if (!existente.nomeAbreviado && nomeAb) { existente.nomeAbreviado = nomeAb; atualizou = true; }
                if (!existente.ata && ata) { existente.ata = ata; atualizou = true; }
                if (!existente.responsavel && responsavel) { existente.responsavel = responsavel; atualizou = true; }
                if (!existente.representante1 && rep1) { existente.representante1 = rep1; atualizou = true; }
                if (!existente.representante2 && rep2) { existente.representante2 = rep2; atualizou = true; }

                if (atualizou) empresasMescladas++;
            } else {
                // NOVA EMPRESA: só cria manual se não houver cadastro digital/existente
                const id = 'emp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

                empresasData[id] = {
                    id,
                    nomeAbreviado: nomeAb || 'Empresa Sem Nome',
                    nomeCompleto: nomeComp || nomeAb || 'Empresa Sem Nome',
                    ata,
                    cnpj,
                    email,
                    responsavel,
                    dataAssinatura: '',
                    status: 'Pendente',
                    assinaturaAjuste: false,
                    assinaturaTCN: false,
                    representante1: rep1,
                    representante2: rep2
                };
                empresasImportadas++;
            }
        });

        if (empresasImportadas > 0 || empresasMescladas > 0) {
            await salvarDados();
            renderizarCards();
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    toast: true,
                    position: 'bottom-end',
                    showConfirmButton: false,
                    timer: 4000,
                    icon: 'success',
                    title: `${empresasMescladas} mesclada(s), ${empresasImportadas} nova(s) importada(s)!`
                });
            }
        } else if (typeof Swal !== 'undefined') {
            Swal.fire({
                toast: true,
                position: 'bottom-end',
                showConfirmButton: false,
                timer: 3000,
                icon: 'info',
                title: 'Nenhum dado novo para mesclar ou importar.'
            });
        }

        e.target.value = '';
    };
    reader.readAsArrayBuffer(file);
});

async function sincronizarStatusAssinaturas(silencioso = true) {
    const btn = document.getElementById("btnSincronizarAssinaturas");
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa fa-spinner fa-spin"></i> Verificando...`;
    }

    let houveAlteracao = false;
    let totalAtualizados = 0;

    try {
        const empresas = Object.values(empresasData);

        for (const emp of empresas) {
            const docPrincipal = emp.assinadorDocs?.principal;
            const docTCN = emp.assinadorDocs?.anexoTCN;

            if (!docPrincipal?.idAssinador && !docTCN?.idAssinador) continue;
            if (emp.status === "NaoAssinara") continue;

            let mudouEstaEmpresa = false;
            let dataAssinaturaEncontrada = emp.dataAssinatura || "";

            // 1. Verifica Termo Principal
            if (docPrincipal?.idAssinador) {
                const assinaturasPrin = await consultarAssinaturasDocumento(docPrincipal.idAssinador);
                const checkPrin = verificarAssinaturaEmpresa(assinaturasPrin, emp);

                if (checkPrin.assinou) {
                    if (!emp.assinaturaAjuste) {
                        emp.assinaturaAjuste = true;
                        emp.assinadorDocs.principal.assinadoDigital = true;
                        mudouEstaEmpresa = true;
                    }
                    if (checkPrin.dataMaisRecente && dataAssinaturaEncontrada !== checkPrin.dataMaisRecente) {
                        dataAssinaturaEncontrada = checkPrin.dataMaisRecente;
                    }
                }
            }

            // 2. Verifica Anexo TCN
            if (docTCN?.idAssinador) {
                const assinaturasTCN = await consultarAssinaturasDocumento(docTCN.idAssinador);
                const checkTCN = verificarAssinaturaEmpresa(assinaturasTCN, emp);

                if (checkTCN.assinou) {
                    if (!emp.assinaturaTCN) {
                        emp.assinaturaTCN = true;
                        emp.assinadorDocs.anexoTCN.assinadoDigital = true;
                        mudouEstaEmpresa = true;
                    }
                    if (!dataAssinaturaEncontrada && checkTCN.dataMaisRecente) {
                        dataAssinaturaEncontrada = checkTCN.dataMaisRecente;
                    }
                }
            }

            // 3. Move o card conforme o estado real dos dois arquivos
            const temDoisArquivos = !!(docPrincipal?.idAssinador && docTCN?.idAssinador);
            const assinouOsDois = temDoisArquivos && !!emp.assinaturaAjuste && !!emp.assinaturaTCN;
            const assinouPeloMenosUm = !!emp.assinaturaAjuste || !!emp.assinaturaTCN;

            const statusAnterior = emp.status || "Pendente";
            let novoStatus = statusAnterior;

            if (assinouOsDois) {
                novoStatus = "Assinada";
            } else if (assinouPeloMenosUm) {
                // Assinou só um dos dois -> garante que fique em Convocada
                novoStatus = "Convocada";
            }

            if (novoStatus !== statusAnterior) {
                emp.status = novoStatus;
                mudouEstaEmpresa = true;
            }

            if (assinouPeloMenosUm && dataAssinaturaEncontrada && emp.dataAssinatura !== dataAssinaturaEncontrada) {
                emp.dataAssinatura = dataAssinaturaEncontrada;
                mudouEstaEmpresa = true;
            }

            if (mudouEstaEmpresa) {
                houveAlteracao = true;
                totalAtualizados++;
            }
        }

        if (houveAlteracao) {
            await salvarDados();
            renderizarCards();
            if (typeof Swal !== "undefined") {
                Swal.fire({
                    toast: true,
                    position: "bottom-end",
                    showConfirmButton: false,
                    timer: 3500,
                    icon: "success",
                    title: `${totalAtualizados} empresa(s) atualizada(s) pelo Assinador!`
                });
            }
        } else if (!silencioso && typeof Swal !== "undefined") {
            Swal.fire({
                toast: true,
                position: "bottom-end",
                showConfirmButton: false,
                timer: 2500,
                icon: "info",
                title: "Nenhuma nova assinatura encontrada."
            });
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa fa-sync-alt"></i> Sincronizar Assinaturas`;
        }
    }
}
// =========================================================================
// RENDERIZAÇÃO DOS CARDS E MODAIS
// =========================================================================
function renderizarCards() {
    document.querySelectorAll('.task-list').forEach(col => col.innerHTML = '');

    const empresasArray = Object.values(empresasData);

    empresasArray.sort((a, b) => {
        const ataA = a.ata ? String(a.ata) : '';
        const ataB = b.ata ? String(b.ata) : '';
        return ataA.localeCompare(ataB, undefined, { numeric: true, sensitivity: 'base' });
    });

    empresasArray.forEach(empresa => {
        const status = empresa.status || 'Pendente';
        let colId = '';

        if (status === 'Pendente') colId = 'col-pendente';
        else if (status === 'Convocada') colId = 'col-convocada';
        else if (status === 'Assinada') colId = 'col-assinada';
        else if (status === 'NaoAssinara') colId = 'col-nao-assinara';

        const colElement = document.getElementById(colId);
        if (colElement) {
            const card = document.createElement('div');
            card.className = 'task';
            card.dataset.id = empresa.id;

            let borderColor = '#6c757d';
            if (status === 'Convocada') borderColor = '#ffc107';
            if (status === 'Assinada') borderColor = '#198754';
            if (status === 'NaoAssinara') borderColor = '#dc3545';

            card.style.setProperty('border-left', `6px solid ${borderColor}`, 'important');

            const tituloCard = empresa.ata ? `${empresa.ata} - ${empresa.nomeAbreviado}` : empresa.nomeAbreviado;
            const comentario = empresa.description || '';

            const temAssinadorDocs = empresa.assinadorDocs && (empresa.assinadorDocs.principal || empresa.assinadorDocs.anexoTCN);
            const badgeClass = temAssinadorDocs ? 'bg-primary' : 'bg-secondary';
            const badgeText = temAssinadorDocs ? 'Digital' : 'Manual';
            const badgeHtml = `<span class="badge ${badgeClass} me-2" style="font-size: 0.65rem;">${badgeText}</span>`;

            const btnEmailHtml = `
                <button type="button" class="btn btn-sm btn-outline-info ms-auto btn-email-individual  d-none" data-empresa-id="${empresa.id}" title="Gerar e-mail individual">
                    <i class="fa fa-envelope"></i>
                </button>
            `;

            card.innerHTML = `
                <div class="task-content" style="min-width: 0; overflow: hidden;">
                    <div class="d-flex align-items-center gap-1 mb-1">
                        ${badgeHtml}
                        <span style="font-size: 13px;"><strong>${tituloCard.toUpperCase()}</strong></span>
                    </div>

                    ${comentario ? `
                    <small class="text-secondary" style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%; margin-top: 2px;" title="${comentario}">
                        <i class="fa fa-quote-left"></i> ${comentario}
                    </small>` : ''}

                    ${empresa.dataAssinatura ? `<small class="due-date text-success" style="display: block; margin-top: 2px;"><i class="fa fa-check"></i> Assinado: ${empresa.dataAssinatura}</small>` : ''}
                </div>
                ${btnEmailHtml}
            `;

            card.addEventListener('click', (e) => {
                if (!e.target.closest('.btn-email-individual')) {
                    abrirModalEmpresa(empresa.id);
                }
            });
            colElement.appendChild(card);
        }
    });
}

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-email-individual');
    if (btn) {
        e.stopPropagation();
        const empresaId = btn.dataset.empresaId;
        abrirEmailIndividual(empresaId);
    }
});
function abrirEmailIndividual(empresaId) {
    const url = `tools/Emails/convocacao_individual.html?processId=${encodeURIComponent(processId)}&processNumber=${encodeURIComponent(processNumber)}&empresaId=${encodeURIComponent(empresaId)}`;
    window.open(url, '_blank');
}

function abrirModalEmpresa(id) {
    currentEmpresaId = id;
    const empresa = empresasData[id];

    document.getElementById('modalEmpresaAta').textContent = empresa.ata || '-';
    document.getElementById('modalEmpresaNome').textContent = empresa.nomeAbreviado || '-';
    document.getElementById('modalEmpresaCnpj').textContent = empresa.cnpj || '-';

    document.getElementById('modalEmpresaComentario').value = empresa.description || '';
    document.getElementById('modalEmpresaRep1').value = empresa.representante1 || '';
    document.getElementById('modalEmpresaRep2').value = empresa.representante2 || '';

    document.getElementById('toggleAssinaturaAjuste').checked = !!empresa.assinaturaAjuste;
    document.getElementById('toggleAssinaturaTCN').checked = !!empresa.assinaturaTCN;
    document.getElementById('modalEmpresaEmail').value = empresa.email || '';
    const inputData = document.getElementById('modalEmpresaDataAssinatura');
    const dataSalva = empresa.dataAssinatura;

    if (dataSalva && dataSalva.includes('/')) {
        const [dia, mes, ano] = dataSalva.split('/');
        inputData.value = `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
    } else {
        inputData.value = '';
    }

    atualizarInfoAssinadorModal(empresa);

    const bs = window.bootstrap || bootstrap;
    if (bs) new bs.Modal(document.getElementById('empresaModal')).show();
}

function atualizarInfoAssinadorModal(empresa) {
    const badge = document.getElementById('badgeTipoAssinatura');
    const btnsContainer = document.getElementById('btnsAssinadorLinks');
    const btnTermo = document.getElementById('btnAbrirTermoPrincipal');
    const btnAnexo = document.getElementById('btnAbrirAnexoTCN');

    const temAssinadorDocs = empresa.assinadorDocs && (empresa.assinadorDocs.principal || empresa.assinadorDocs.anexoTCN);

    if (temAssinadorDocs) {
        badge.textContent = 'Digital';
        badge.className = 'badge bg-primary';
        badge.style.fontSize = '0.8rem';
        btnsContainer.classList.remove('d-none');

        if (empresa.assinadorDocs.principal?.link) {
            btnTermo.onclick = () => window.open(empresa.assinadorDocs.principal.link, '_blank');
            btnTermo.style.display = 'inline-flex';
        } else {
            btnTermo.style.display = 'none';
        }

        if (empresa.assinadorDocs.anexoTCN?.link) {
            btnAnexo.onclick = () => window.open(empresa.assinadorDocs.anexoTCN.link, '_blank');
            btnAnexo.style.display = 'inline-flex';
        } else {
            btnAnexo.style.display = 'none';
        }
    } else {
        badge.textContent = 'Físico / Externo';
        badge.className = 'badge bg-secondary';
        badge.style.fontSize = '0.8rem';
        btnsContainer.classList.add('d-none');
    }
}

document.getElementById('btnSalvarEdicaoEmpresa').addEventListener('click', async () => {
    if (!currentEmpresaId) return;

    const inputDataVal = document.getElementById('modalEmpresaDataAssinatura').value;
    let dataFormatada = "";
    if (inputDataVal) {
        const [ano, mes, dia] = inputDataVal.split('-');
        dataFormatada = `${dia}/${mes}/${ano}`;
    }
    empresasData[currentEmpresaId].dataAssinatura = dataFormatada;

    empresasData[currentEmpresaId].description = document.getElementById('modalEmpresaComentario').value.trim();
    empresasData[currentEmpresaId].representante1 = document.getElementById('modalEmpresaRep1').value.trim();
    empresasData[currentEmpresaId].representante2 = document.getElementById('modalEmpresaRep2').value.trim();

    empresasData[currentEmpresaId].email = document.getElementById('modalEmpresaEmail').value.trim();

    empresasData[currentEmpresaId].assinaturaAjuste = document.getElementById('toggleAssinaturaAjuste').checked;
    empresasData[currentEmpresaId].assinaturaTCN = document.getElementById('toggleAssinaturaTCN').checked;

    await salvarDados();
    renderizarCards();

    const bs = window.bootstrap || bootstrap;
    if (bs) {
        const modalInstance = bs.Modal.getInstance(document.getElementById('empresaModal'));
        if (modalInstance) modalInstance.hide();
    }

    if (typeof Swal !== 'undefined') Swal.fire({ toast: true, position: 'bottom-end', showConfirmButton: false, timer: 2000, icon: 'success', title: 'Salvo com sucesso!' });
});

document.getElementById('btnRemoverEmpresa').addEventListener('click', async () => {
    if (!currentEmpresaId) return;

    const confirm = await Swal.fire({
        title: "Remover Empresa?",
        text: "Tem certeza que deseja remover esta empresa do quadro?",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#d33",
        cancelButtonColor: "#6c757d",
        confirmButtonText: "Sim",
        cancelButtonText: "Cancelar"
    });

    if (confirm.isConfirmed) {
        delete empresasData[currentEmpresaId];
        await salvarDados();
        renderizarCards();

        const bs = window.bootstrap || bootstrap;
        if (bs) bs.Modal.getInstance(document.getElementById('empresaModal')).hide();
        Swal.fire({ title: "Removida!", icon: "success", timer: 1500, showConfirmButton: false });
    }
});

function inicializarSortables() {
    const colunas = document.querySelectorAll('.task-list');
    colunas.forEach(coluna => {
        new Sortable(coluna, {
            group: 'empresas',
            animation: 150,
            onStart: () => {
                document.body.classList.add('is-dragging-mode');
            },
            onEnd: async (evt) => {
                document.body.classList.remove('is-dragging-mode');

                const itemEl = evt.item;
                const empresaId = itemEl.dataset.id;
                const novoStatus = evt.to.closest('.board').dataset.status;

                if (empresasData[empresaId]) {
                    empresasData[empresaId].status = novoStatus;

                    if (novoStatus === 'Assinada') {
                        if (!empresasData[empresaId].dataAssinatura) {
                            empresasData[empresaId].dataAssinatura = new Date().toLocaleDateString('pt-BR');
                        }
                        empresasData[empresaId].assinaturaAjuste = true;
                        empresasData[empresaId].assinaturaTCN = true;
                    }

                    await salvarDados();
                    renderizarCards();
                }
            }
        });
    });
}

function normalizarCnpj(valor) {
    return String(valor || '').replace(/\D/g, '');
}

function normalizarAta(valor) {
    const str = String(valor || '').trim().toUpperCase();
    if (!str) return '';
    // Pega apenas os dígitos antes da barra (ex: "ATA 012/2026" -> "12", "005" -> "5")
    const partePrincipal = str.split('/')[0];
    const apenasNumeros = partePrincipal.replace(/\D/g, '');
    return apenasNumeros ? String(parseInt(apenasNumeros, 10)) : str.replace(/\s+/g, '');
}

function normalizarNomeEmpresa(valor) {
    return String(valor || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') // remove acentos
        .toUpperCase()
        .replace(/\b(LTDA|ME|EPP|EIRELI|S\/?A|SOCIEDADE|LIMITADA|COMERCIO|SERVICOS|DISTRIBUIDORA|INDUSTRIA|IMPORTADORA|EXPORTADORA|BRASIL|DO|DA|DE|DOS|DAS|E)\b/g, ' ')
        .replace(/[^A-Z0-9]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function ehDigital(emp) {
    return !!(emp.assinadorDocs && (emp.assinadorDocs.principal || emp.assinadorDocs.anexoTCN));
}

function encontrarEmpresaExistente(ataExcel, cnpjExcel, nomeCompExcel, nomeAbExcel) {
    const cnpjNorm = normalizarCnpj(cnpjExcel);
    const ataNorm = normalizarAta(ataExcel);
    const nomeCompNorm = normalizarNomeEmpresa(nomeCompExcel);
    const nomeAbNorm = normalizarNomeEmpresa(nomeAbExcel);

    // Ordena para checar as empresas DIGITAIS primeiro
    const existentes = Object.values(empresasData).sort((a, b) => {
        return (ehDigital(b) ? 1 : 0) - (ehDigital(a) ? 1 : 0);
    });

    // 1. Match por CNPJ (apenas números)
    if (cnpjNorm.length >= 11) {
        const porCnpj = existentes.find(emp => normalizarCnpj(emp.cnpj) === cnpjNorm);
        if (porCnpj) return porCnpj;
    }

    // 2. Match por Nº da Ata (número principal sem zeros à esquerda)
    if (ataNorm) {
        const porAta = existentes.find(emp => normalizarAta(emp.ata) === ataNorm);
        if (porAta) return porAta;
    }

    // 3. Match por Nome / Razão Social (ex: Excel "ACME COMÉRCIO LTDA" vs Digital "ACME")
    const nomesExcel = [nomeCompNorm, nomeAbNorm].filter(n => n.length >= 3);
    if (nomesExcel.length > 0) {
        const porNome = existentes.find(emp => {
            const nEmp1 = normalizarNomeEmpresa(emp.nomeCompleto);
            const nEmp2 = normalizarNomeEmpresa(emp.nomeAbreviado);
            const nomesEmp = [nEmp1, nEmp2].filter(n => n.length >= 3);

            return nomesExcel.some(ne =>
                nomesEmp.some(nd => ne === nd || ne.includes(nd) || nd.includes(ne))
            );
        });
        if (porNome) return porNome;
    }

    return null;
}


function configurarEventosModais() {
    document.getElementById('btnNovaEmpresaModal').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('novaEmpresaAta').value = '';
        document.getElementById('novaEmpresaNome').value = '';
        document.getElementById('novaEmpresaRazao').value = '';
        document.getElementById('novaEmpresaCnpj').value = '';
        document.getElementById('novaEmpresaEmail').value = '';
        document.getElementById('novaEmpresaRep1').value = '';
        document.getElementById('novaEmpresaRep2').value = '';
        const bs = window.bootstrap || bootstrap;
        if (bs) new bs.Modal(document.getElementById('novaEmpresaModal')).show();
    });

    document.getElementById('btnSalvarNovaEmpresa').addEventListener('click', async () => {
        const ata = document.getElementById('novaEmpresaAta').value.trim();
        const nomeAb = document.getElementById('novaEmpresaNome').value.trim();
        const nomeComp = document.getElementById('novaEmpresaRazao').value.trim();
        const cnpj = document.getElementById('novaEmpresaCnpj').value.trim();
        const email = document.getElementById('novaEmpresaEmail').value.trim();
        const rep1 = document.getElementById('novaEmpresaRep1').value.trim();
        const rep2 = document.getElementById('novaEmpresaRep2').value.trim();

        if (!ata || !nomeAb) {
            if (typeof Swal !== 'undefined') Swal.fire('Aviso', 'A Ata e o Nome Abreviado / Fantasia são obrigatórios.', 'warning');
            return;
        }

        const id = 'emp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

        empresasData[id] = {
            id, nomeAbreviado: nomeAb, nomeCompleto: nomeComp || nomeAb, ata, cnpj, email,
            dataAssinatura: '', status: 'Pendente',
            assinaturaAjuste: false, assinaturaTCN: false,
            representante1: rep1, representante2: rep2
        };

        await salvarDados();
        renderizarCards();

        const bs = window.bootstrap || bootstrap;
        if (bs) bs.Modal.getInstance(document.getElementById('novaEmpresaModal')).hide();
    });

document.getElementById('btnGerarEmailIndividual').addEventListener('click', () => {
        if (!currentEmpresaId) return;
        const url = `tools/Emails/convocacao_individual.html?processId=${encodeURIComponent(processId)}&processNumber=${encodeURIComponent(processNumber)}&empresaId=${encodeURIComponent(currentEmpresaId)}`;
        window.open(url, '_blank');
    });
}

function fecharMenuLateral() {
    const bs = window.bootstrap || bootstrap;
    if (bs) {
        const offcanvasElement = document.getElementById('sideMenu');
        const offcanvasInstance = bs.Offcanvas.getInstance(offcanvasElement);
        if (offcanvasInstance) offcanvasInstance.hide();
    }
}

document.getElementById('btnMenuImportar').addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('excelUpload').click();
    fecharMenuLateral();
});

document.getElementById('btnMenuGerarLista').addEventListener('click', () => {
    fecharMenuLateral();

    const empresasArray = Object.values(empresasData);
    if (empresasArray.length === 0) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Aviso', 'Não há empresas cadastradas para gerar a lista.', 'warning');
        } else {
            alert('Não há empresas cadastradas.');
        }
        return;
    }

    empresasArray.sort((a, b) => {
        const ataA = a.ata ? String(a.ata) : '';
        const ataB = b.ata ? String(b.ata) : '';
        return ataA.localeCompare(ataB, undefined, { numeric: true, sensitivity: 'base' });
    });

    let complemento = prompt("Deseja adicionar um complemento ao título? (Deixe em branco se não quiser)\nEx: Pregão 070/2026", "");
    let tituloTabela = `Processo ${processNumber}`;
    if (complemento) tituloTabela += ` - ${complemento}`;

    let htmlConteudo = `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
        <meta charset="UTF-8">
        <title>Lista de Empresas - ${processNumber}</title>
        <style>
            body { font-family: Calibri, Arial, sans-serif; margin: 20px; color: #000; }
            table { width: auto; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #000; padding: 4px 10px; font-size: 13px; vertical-align: middle; }
            th { text-align: center; background-color: #f2f2f2; font-weight: bold; }
            .header-main { font-size: 16px; font-weight: normal; text-align: center; background-color: #fff; }

            .col-ata { text-align: center; font-weight: bold; white-space: nowrap; }
            .col-empresa { text-align: left; white-space: nowrap; }
            .col-data { text-align: center; white-space: nowrap; }
            .col-status { text-align: left; color: #b02a37; font-weight: 600; white-space: nowrap; }
            .col-blank { width: 80px; }

            .btn-imprimir {
                margin-bottom: 20px; padding: 8px 15px; cursor: pointer;
                background-color: #0d6efd; color: white; border: none; border-radius: 4px; font-weight: bold;
            }
            .btn-imprimir:hover { background-color: #0b5ed7; }

            @media print {
                body { margin: 0; padding: 0; }
                .no-print { display: none !important; }
            }
        </style>
    </head>
    <body>
        <button class="btn-imprimir no-print" onclick="window.print()">🖨️ Imprimir Lista</button>

        <table>
            <thead>
                <tr>
                    <th colspan="5" class="header-main">${tituloTabela}</th>
                </tr>
                <tr>
                    <th>Ata</th>
                    <th>Empresa</th>
                    <th>Data Assinatura</th>
                    <th>Pendência</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
    `;

    empresasArray.forEach(empresa => {
        let textoPendencia = "";
        const status = empresa.status || 'Pendente';
        const assAjuste = !!empresa.assinaturaAjuste;
        const assTCN = !!empresa.assinaturaTCN;

        if (status === 'NaoAssinara') {
            textoPendencia = "Não vai Assinar";
        } else if (assAjuste || assTCN) {
            let pendencias = [];
            if (!assAjuste) pendencias.push("Falta assinar o Termo");
            if (!assTCN) pendencias.push("Falta assinar o TCN");

            textoPendencia = pendencias.length > 0 ? pendencias.join(" / ") : "";
        }

        let estiloData = "";
        if (empresa.dataAssinatura && !assAjuste && status !== 'NaoAssinara') {
            estiloData = 'style="color: #adb5bd;"';
        }

        htmlConteudo += `
                <tr>
                    <td class="col-ata">${empresa.ata || ''}</td>
                    <td class="col-empresa">${empresa.nomeAbreviado.toUpperCase()}</td>
                    <td class="col-data" ${estiloData}>${empresa.dataAssinatura || ''}</td>
                    <td class="col-status">${textoPendencia}</td>
                    <td class="col-blank"></td>
                </tr>
        `;
    });

    htmlConteudo += `
            </tbody>
        </table>
    </body>
    </html>
    `;

    const novaAba = window.open('', '_blank');
    if (novaAba) {
        novaAba.document.write(htmlConteudo);
        novaAba.document.close();
    } else {
        alert("O navegador bloqueou a abertura da nova guia. Por favor, permita os pop-ups.");
    }
});

document.getElementById('btnMenuGerarCota').addEventListener('click', () => {
    fecharMenuLateral();

    const empresasArray = Object.values(empresasData);
    if (empresasArray.length === 0) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Aviso', 'Não há empresas cadastradas para gerar a cota.', 'warning');
        } else {
            alert('Não há empresas cadastradas.');
        }
        return;
    }

    empresasArray.sort((a, b) => {
        const ataA = a.ata ? String(a.ata) : '';
        const ataB = b.ata ? String(b.ata) : '';
        return ataA.localeCompare(ataB, undefined, { numeric: true, sensitivity: 'base' });
    });

    const empresasParaCota = empresasArray.map(empresa => {
        const statusBoard = empresa.status || 'Pendente';
        const assAjuste = !!empresa.assinaturaAjuste;
        const assTCN = !!empresa.assinaturaTCN;
        let situacaoMapeada = "Não Respondeu";

        if (statusBoard === 'Assinada' && assAjuste && assTCN) {
            situacaoMapeada = "Assinou";
        } else if (statusBoard === 'NaoAssinara') {
            situacaoMapeada = "Não Irá Assinar";
        } else if ((assAjuste && !assTCN) || (!assAjuste && assTCN) || (statusBoard === 'Convocada')) {
            situacaoMapeada = "Não Assinou o Termo";
        } else {
            situacaoMapeada = "Não Respondeu";
        }

        return {
            ata: empresa.ata || "",
            empresa: empresa.nomeCompleto || empresa.nomeAbreviado || "",
            situacao: situacaoMapeada
        };
    });

    const dadosCodificados = encodeURIComponent(JSON.stringify(empresasParaCota));
    const urlCota = `/tools/Cota/cota.html?processNumber=${encodeURIComponent(processNumber)}&empresas=${dadosCodificados}`;
    window.open(urlCota, '_blank');
});

document.getElementById('btnMenuCopiarEmails').addEventListener('click', () => {
    fecharMenuLateral();

    const empresasArray = Object.values(empresasData);
    if (empresasArray.length === 0) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Aviso', 'Não há empresas cadastradas.', 'warning');
        } else {
            alert('Não há empresas cadastradas.');
        }
        return;
    }

    empresasArray.sort((a, b) => {
        const ataA = a.ata ? String(a.ata) : '';
        const ataB = b.ata ? String(b.ata) : '';
        return ataA.localeCompare(ataB, undefined, { numeric: true, sensitivity: 'base' });
    });

    const emailsPendentes = [];
    empresasArray.forEach(empresa => {
        const status = empresa.status || 'Pendente';
        if (status !== 'Assinada' && status !== 'NaoAssinara') {
            if (empresa.email && empresa.email.trim() !== '') {
                const emailTrim = empresa.email.trim();
                if (!emailsPendentes.includes(emailTrim)) {
                    emailsPendentes.push(emailTrim);
                }
            }
        }
    });

    if (emailsPendentes.length === 0) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Aviso', 'Nenhum e-mail encontrado para as empresas pendentes/convocadas.', 'info');
        } else {
            alert('Nenhum e-mail encontrado.');
        }
        return;
    }

    const textoEmails = emailsPendentes.join('; ');

    navigator.clipboard.writeText(textoEmails).then(() => {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                toast: true,
                position: 'bottom-end',
                showConfirmButton: false,
                timer: 3000,
                icon: 'success',
                title: `${emailsPendentes.length} e-mail(s) copiado(s) em ordem de ata!`
            });
        } else {
            alert('E-mails copiados para a área de transferência!');
        }
    }).catch(err => {
        console.error('Erro ao copiar e-mails: ', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire('Erro', 'Não foi possível copiar os e-mails automaticamente.', 'error');
        }
    });
});