import { obterPregoesPorAno, obterDetalhesPregao } from './pncp-service.js';

let dadosAnoAtual = [];
let todosDadosBusca = [];

const bsModal = new bootstrap.Modal(document.getElementById('detalhesModal'));

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnAtualizarLista').addEventListener('click', () => carregarPregoes(true));
  document.getElementById('searchInput').addEventListener('input', filtrarTabela);
  carregarPregoes();
});

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

function escapeHtml(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function formatarMoeda(valor) {
  if (valor === null || valor === undefined || valor === '') return '-';
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return '-';

  return numero.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 4,
    maximumFractionDigits: 4
  });
}

function formatarDocumento(valor) {
  if (!valor) return 'Não informado';
  return escapeHtml(valor);
}

function normalizarLista(resposta) {
  if (Array.isArray(resposta)) return resposta;
  if (!resposta || typeof resposta !== 'object') return [];

  return (
    resposta.listaResultados ||
    resposta.data ||
    resposta.resultados ||
    resposta.itens ||
    []
  );
}

function resultadoEhVencedor(emp) {
  if (!emp || emp.cancelado || emp.dataCancelamento) return false;

  const situacao = String(emp.situacao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/cancelad|anulad|fracassad|desert|revogad|invalid/.test(situacao)) return false;
  if (/homologad|adjudicad|vencedor/.test(situacao)) return true;

  if (emp.classificacao !== null && emp.classificacao !== undefined && emp.classificacao !== '') {
    return Number(emp.classificacao) === 1;
  }

  return false;
}

function numeroParaCalculo(valor) {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;

  const texto = String(valor).trim();
  const normalizado = texto.includes(',')
    ? texto.replace(/\./g, '').replace(',', '.')
    : texto;
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : 0;
}

// ============================================================
// CARREGAR PREGÕES
// ============================================================

async function carregarPregoes(forcarAtualizacao = false) {
  const corpo = document.getElementById('listaCorpo');
  const anoAtual = new Date().getFullYear();
  const anoAnterior = anoAtual - 1;

  corpo.innerHTML = `
    <tr>
      <td colspan="6" class="text-center py-4 text-muted">
        <div class="spinner-border spinner-border-sm text-primary"></div>
        Carregando pregões (${anoAtual} e base de pesquisa ${anoAnterior})...
      </td>
    </tr>
  `;

  try {
    const [jsonAtual, jsonAnterior] = await Promise.all([
      obterPregoesPorAno(anoAtual, forcarAtualizacao),
      obterPregoesPorAno(anoAnterior, forcarAtualizacao).catch(() => ({ data: [] }))
    ]);

    dadosAnoAtual = jsonAtual.data || [];
    const dadosAnterior = jsonAnterior.data || [];

    todosDadosBusca = [...dadosAnoAtual, ...dadosAnterior];
    filtrarTabela();
  } catch (err) {
    console.error('Erro ao carregar pregões:', err);
    corpo.innerHTML = `
      <tr>
        <td colspan="6" class="text-center py-4 text-danger">
          Erro ao consultar dados no PNCP.
          <br>
          <small>${escapeHtml(err.message)}</small>
        </td>
      </tr>
    `;
  }
}

// ============================================================
// RENDERIZAR TABELA DE PREGÕES
// ============================================================

function renderizarTabela(dados) {
  const corpo = document.getElementById('listaCorpo');

  if (!dados || dados.length === 0) {
    corpo.innerHTML = `
      <tr>
        <td colspan="6" class="text-center py-4 text-muted">
          Nenhum pregão encontrado.
        </td>
      </tr>
    `;
    return;
  }

  corpo.innerHTML = '';

  dados.forEach(item => {
    const tr = document.createElement('tr');
    tr.className = 'clickable-row';
    tr.innerHTML = `
      <td class="fw-bold text-primary">${escapeHtml(item.numeroPregao)}</td>
      <td>${escapeHtml(item.processo || '-')}</td>
      <td>${escapeHtml(item.dataPublicacao || '-')}</td>
      <td>${escapeHtml(item.objeto || '-')}</td>
      <td>${formatarMoeda(item.valorEstimado)}</td>
      <td>
        <span class="badge bg-secondary">
          ${escapeHtml(item.situacao || '-')}
        </span>
      </td>
    `;

    tr.addEventListener('click', () => {
      abrirDetalhes(
        item.anoCompra,
        item.sequencialCompra,
        item.cnpjOrgao,
        item.numeroPregao,
        item.objeto || ''
      );
    });

    corpo.appendChild(tr);
  });
}

// ============================================================
// FILTRAR PREGÕES
// ============================================================

function filtrarTabela() {
  const termo = document.getElementById('searchInput').value.toLowerCase().trim();

  if (!termo) {
    renderizarTabela(dadosAnoAtual);
    return;
  }

  const filtrados = todosDadosBusca.filter(item => {
    return (
      String(item.numeroPregao || '').toLowerCase().includes(termo) ||
      String(item.processo || '').toLowerCase().includes(termo) ||
      String(item.objeto || '').toLowerCase().includes(termo)
    );
  });

  renderizarTabela(filtrados);
}

// ============================================================
// ABRIR DETALHES DO PREGÃO
// ============================================================

async function abrirDetalhes(ano, sequencial, cnpj, numeroPregao, objeto) {
  document.getElementById('modalTitle').innerText = `Pregão Nº ${numeroPregao}`;
  document.getElementById('modalSubTitle').innerText = objeto;

  const modalLoading = document.getElementById('modalLoading');
  modalLoading.innerHTML = `
    <div class="spinner-border text-primary" role="status"></div>
    <p class="mt-2 text-secondary">
      Consultando itens, fornecedores e atas no PNCP...
    </p>
  `;
  modalLoading.style.display = 'block';
  document.getElementById('modalConteudo').style.display = 'none';

  bsModal.show();

  try {
    const data = await obterDetalhesPregao(ano, sequencial, cnpj);

    const c = data.contratacao || {};
    document.getElementById('dadosContratacao').innerHTML = `
      <div class="card p-3">
        <div class="row g-3">
          <div class="col-md-3">
            <small class="text-secondary">Nº Contratação</small>
            <div class="fw-bold">${escapeHtml(c.numeroCompra || '-')}</div>
          </div>
          <div class="col-md-3">
            <small class="text-secondary">Processo</small>
            <div class="fw-bold">${escapeHtml(c.processo || '-')}</div>
          </div>
          <div class="col-md-3">
            <small class="text-secondary">Modalidade</small>
            <div class="fw-bold">${escapeHtml(c.modalidadeNome || 'Pregão')}</div>
          </div>
          <div class="col-md-3">
            <small class="text-secondary">Valor Estimado</small>
            <div class="fw-bold text-success">${formatarMoeda(c.valorTotalEstimado)}</div>
          </div>
          <div class="col-12">
            <small class="text-secondary">Objeto</small>
            <div>${escapeHtml(c.objetoCompra || objeto)}</div>
          </div>
        </div>
      </div>
    `;

    const itens = data.itens || [];
    const listaItensCorpo = document.getElementById('listaItensCorpo');

    if (itens.length === 0) {
      let htmlVazio = `
        <tr>
          <td colspan="7" class="text-center py-4 text-warning">
            Sem planilha de itens individualizada cadastrada no PNCP.
            <br>
            <span class="text-secondary">Consulte os editais e anexos disponíveis.</span>
          </td>
        </tr>
      `;

      if (data.arquivos && data.arquivos.length > 0) {
        htmlVazio += data.arquivos.map(a => `
          <tr>
            <td colspan="7" class="text-center py-2">
              📄
              <a
                href="${escapeHtml(a.url)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-sm btn-outline-primary">
                ${escapeHtml(a.titulo)} (${escapeHtml(a.tipo)})
              </a>
            </td>
          </tr>
        `).join('');
      }

      listaItensCorpo.innerHTML = htmlVazio;
    } else {
      listaItensCorpo.innerHTML = itens.map(it => {
        const fornecedores = normalizarLista(it.fornecedores);

        const htmlFornecedores = fornecedores.length > 0
          ? fornecedores.map(emp => `
              <div class="empresa-item">
                <div class="text-success fw-bold">
                  ${escapeHtml(emp.nome || 'Fornecedor não identificado')}
                </div>
                <small class="text-secondary">
                  CNPJ/CPF: ${formatarDocumento(emp.cnpj)}
                </small>
                <div class="small text-secondary mt-1">
                  Quantidade homologada: ${escapeHtml(emp.quantidadeHomologada ?? '-')}
                </div>
                <div class="small text-success">
                  Valor homologado: ${formatarMoeda(emp.valorTotalHomologado)}
                </div>
              </div>
            `).join('')
          : `<span class="text-muted">Sem vencedor / Em andamento</span>`;

        let valorTotalItem = 0;
        let possuiValorFornecedor = false;

        fornecedores.forEach(emp => {
          if (emp.valorTotalHomologado !== null && emp.valorTotalHomologado !== undefined) {
            valorTotalItem += Number(emp.valorTotalHomologado) || 0;
            possuiValorFornecedor = true;
          }
        });

        const valorHomologado = possuiValorFornecedor ? valorTotalItem : it.valorHomologado;

        return `
          <tr>
            <td class="fw-bold text-center">${escapeHtml(it.numeroItem)}</td>
            <td>${escapeHtml(it.descricao || '-')}</td>
            <td class="text-center">${escapeHtml(it.quantidade ?? '-')}</td>
            <td class="text-center">
              <span class="badge bg-dark">${escapeHtml(it.unidadeMedida || 'UN')}</span>
            </td>
            <td>${formatarMoeda(it.valorUnitarioEstimado)}</td>
            <td>${htmlFornecedores}</td>
            <td class="fw-bold text-success">${formatarMoeda(valorHomologado)}</td>
          </tr>
        `;
      }).join('');
    }

    const empresasAtasContratos = data.empresasHomologadas || [];
    const divEmpresas = document.getElementById('resumoEmpresasCorpo');
    const empresasDosItensMap = {};

    itens.forEach(it => {
      const fornecedores = normalizarLista(it.fornecedores).filter(resultadoEhVencedor);

      fornecedores.forEach(emp => {
        const chave = emp.cnpj || emp.nome;
        if (!chave) return;

        if (!empresasDosItensMap[chave]) {
          empresasDosItensMap[chave] = {
            nome: emp.nome || 'Fornecedor não identificado',
            cnpj: emp.cnpj || 'Não Informado',
            itens: [],
            valorTotal: 0
          };
        }

        const itemJaAdicionado = empresasDosItensMap[chave].itens.some(
          existente => String(existente.numeroItem) === String(it.numeroItem)
        );
        if (itemJaAdicionado) return;

        let valorItem = emp.valorTotalHomologado;
        if (valorItem === null || valorItem === undefined) {
          const quantidade = Number(emp.quantidadeHomologada || 0);
          const valorUnitario = Number(emp.valorUnitarioHomologado || 0);
          valorItem = quantidade * valorUnitario;
        }

        empresasDosItensMap[chave].itens.push({
          numeroItem: it.numeroItem,
          descricao: it.descricao,
          catmat: it.catmat ?? it.codigoItemCatalogo ?? null,
          quantidade: emp.quantidadeHomologada ?? it.quantidade,
          unidadeMedida: it.unidadeMedida,
          valorUnitarioHomologado: emp.valorUnitarioHomologado,
          valorHomologado: valorItem
        });

        empresasDosItensMap[chave].valorTotal += Number(valorItem || 0);
      });
    });

    const listaEmpresasItens = Object.values(empresasDosItensMap);
    window.vencedoresAtuaisParaTabela = listaEmpresasItens;

    const divListaVencedores = document.getElementById('listaNomesVencedores');

    if (listaEmpresasItens.length === 0) {
      divListaVencedores.innerHTML = '';
      divEmpresas.innerHTML = `
        <div class="alert alert-secondary text-center my-3">
          Nenhuma empresa vencedora foi identificada nos resultados disponíveis do PNCP.
        </div>
      `;
    } else {
      divListaVencedores.innerHTML = `
        <div class="card empresa-card">
          <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 class="fw-bold mb-0 text-info">Resumo dos vencedores</h6>
            <button
              type="button"
              id="btnEnviarVencedores"
              class="btn btn-success btn-sm fw-semibold">
              📊 Enviar todos para Tabela (${listaEmpresasItens.length})
            </button>
          </div>
          <div class="table-responsive">
            <table class="table table-sm table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Razão social</th>
                  <th class="text-nowrap">CNPJ</th>
                  <th>Itens</th>
                </tr>
              </thead>
              <tbody>
                ${listaEmpresasItens.map(emp => `
                  <tr>
                    <td class="fw-semibold">${escapeHtml(emp.nome || 'Empresa não identificada')}</td>
                    <td class="text-nowrap">${escapeHtml(formatarDocumento(emp.cnpj) || '-')}</td>
                    <td>${emp.itens
                      .map(i => String(i.numeroItem).padStart(2, '0'))
                      .sort((a, b) => Number(a) - Number(b))
                      .join(', ')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('btnEnviarVencedores').addEventListener('click', enviarVencedoresParaTabela);

      let htmlEmpresas = `
        <h6 class="fw-bold my-3 text-success">
          Empresas vencedoras — detalhamento por item
          <span class="badge bg-success ms-2">${listaEmpresasItens.length}</span>
        </h6>
      `;

      htmlEmpresas += listaEmpresasItens.map(emp => `
        <div class="card empresa-card mb-4">
          <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <h6 class="fw-bold mb-1 text-success">${escapeHtml(emp.nome)}</h6>
              <small class="text-secondary">CNPJ/CPF: ${formatarDocumento(emp.cnpj)}</small>
            </div>
            <span class="badge bg-success fs-6">${formatarMoeda(emp.valorTotal)}</span>
          </div>

          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-dark-custom table-bordered table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Item do TR</th>
                    <th>Especificação</th>
                    <th>CATMAT</th>
                    <th>Unid. de Medida</th>
                    <th class="text-end">Quant.</th>
                    <th class="text-end">Valor Unit.</th>
                    <th class="text-end">Valor Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${emp.itens.map(i => {
                    const quantidade = numeroParaCalculo(i.quantidade);
                    const valorTotal = numeroParaCalculo(i.valorHomologado);
                    const valorUnitario = quantidade > 0 ? valorTotal / quantidade : 0;

                    return `
                      <tr>
                        <td class="fw-bold text-center">${escapeHtml(i.numeroItem)}</td>
                        <td style="min-width: 280px; white-space: normal;">${escapeHtml(i.descricao || '-')}</td>
                        <td>${escapeHtml(i.catmat || '-')}</td>
                        <td>${escapeHtml(i.unidadeMedida || '-')}</td>
                        <td class="text-end">${quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</td>
                        <td class="text-end text-nowrap">${formatarMoeda(valorUnitario)}</td>
                        <td class="text-end text-nowrap fw-bold text-success">${formatarMoeda(valorTotal)}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
                <tfoot>
                  <tr>
                    <th colspan="6" class="text-end">Total da empresa</th>
                    <th class="text-end text-success">${formatarMoeda(emp.valorTotal)}</th>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      `).join('');

      divEmpresas.innerHTML = htmlEmpresas;
    }

    if (empresasAtasContratos.length > 0) {
      const htmlAtasContratos = `
        <h6 class="fw-bold my-4 text-info">Atas e contratos registrados</h6>
        ${empresasAtasContratos.map(emp => `
          <div class="card empresa-card mb-3 border-info">
            <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div>
                <h6 class="fw-bold mb-1 text-primary">${escapeHtml(emp.nome || 'Empresa não identificada')}</h6>
                <small class="text-secondary">
                  CNPJ/CPF: ${formatarDocumento(emp.cnpj)} |
                  ${escapeHtml(emp.origem || 'Documento')} Nº ${escapeHtml(emp.numeroDocumento || '-')}
                </small>
              </div>
              <span class="badge bg-info text-dark fs-6">
                ${formatarMoeda(emp.valorTotal) === '-' ? 'Registrado' : formatarMoeda(emp.valorTotal)}
              </span>
            </div>
            <div class="card-body py-2">
              <small class="text-secondary">Data de assinatura: ${escapeHtml(emp.dataAssinatura || '-')}</small>
            </div>
          </div>
        `).join('')}
      `;
      divEmpresas.innerHTML += htmlAtasContratos;
    }

    modalLoading.style.display = 'none';
    document.getElementById('modalConteudo').style.display = 'block';
  } catch (err) {
    console.error('Erro ao carregar detalhes:', err);
    modalLoading.innerHTML = `
      <div class="text-center text-danger">
        <h5>Erro ao carregar detalhes</h5>
        <p>${escapeHtml(err.message)}</p>
        <button id="btnFecharErro" class="btn btn-outline-secondary btn-sm">Fechar</button>
      </div>
    `;
    document.getElementById('btnFecharErro').addEventListener('click', () => bsModal.hide());
  }
}

// ============================================================
// ENVIAR TODOS OS VENCEDORES E ITENS PARA tabela.html
// ============================================================

function enviarVencedoresParaTabela() {
  const lista = window.vencedoresAtuaisParaTabela || [];

  if (lista.length === 0) {
    alert('Nenhuma empresa vencedora disponível para enviar.');
    return;
  }

  const payload = lista
    .map(emp => {
      const cnpjLimpo = String(emp.cnpj || '').replace(/\D/g, '');
      const itensFormatados = (emp.itens || [])
        .map(i => String(i.numeroItem).padStart(2, '0'))
        .sort((a, b) => Number(a) - Number(b))
        .join(', ');

      return {
        cnpj: cnpjLimpo,
        nome: emp.nome || '',
        itens: itensFormatados
      };
    })
    .filter(item => item.cnpj.length === 14);

  if (payload.length === 0) {
    alert('Nenhuma das empresas vencedoras possui um CNPJ válido (14 dígitos).');
    return;
  }

  localStorage.setItem('importar_vencedores_pncp_v1', JSON.stringify(payload));
  window.open('tabela.html', '_blank');
}
