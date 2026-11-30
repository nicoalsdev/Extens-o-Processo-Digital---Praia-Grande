import { obterDadosCNPJ } from './pncp-service.js';

const COLUNAS = [
  'ata', 'razao_social', 'abrev', 'cnpj', 'endereco', 'cep',
  'responsavel', 'cpf', 'cargo', 'responsavel2', 'cpf2', 'cargo2',
  'email', 'telefone', 'itens'
];

const STORAGE_KEY = 'planilha_atas_cnpj_v1';
const IMPORT_KEY = 'importar_vencedores_pncp_v1';
const tbody = document.getElementById('table-body');
const globalStatus = document.getElementById('global-status');

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnVoltarPregoes').addEventListener('click', () => {
    window.location.href = 'index.html';
  });
  document.getElementById('btnAdd5').addEventListener('click', () => adicionarLinhas(5));
  document.getElementById('btnAdd1').addEventListener('click', () => adicionarLinhas(1));
  document.getElementById('btnCopiar').addEventListener('click', copiarTabela);
  document.getElementById('btnExportar').addEventListener('click', exportarCSV);
  document.getElementById('btnLimpar').addEventListener('click', limparTudo);

  carregarDados();
  processarImportacaoDoPNCP();
});

function formatarCNPJ(valor) {
  const nums = String(valor || '').replace(/\D/g, '').slice(0, 14);
  if (nums.length <= 2) return nums;
  if (nums.length <= 5) return `${nums.slice(0, 2)}.${nums.slice(2)}`;
  if (nums.length <= 8) return `${nums.slice(0, 2)}.${nums.slice(2, 5)}.${nums.slice(5)}`;
  if (nums.length <= 12) return `${nums.slice(0, 2)}.${nums.slice(2, 5)}.${nums.slice(5, 8)}/${nums.slice(8)}`;
  return `${nums.slice(0, 2)}.${nums.slice(2, 5)}.${nums.slice(5, 8)}/${nums.slice(8, 12)}-${nums.slice(12, 14)}`;
}

function setStatus(msg, color = '#cccccc') {
  globalStatus.innerHTML = msg;
  globalStatus.style.color = color;
}

function criarLinhaHTML(dados = {}) {
  const tr = document.createElement('tr');
  tr.dataset.ultimoCnpjConsultado = (dados.cnpj || '').replace(/\D/g, '');

  const tdIndex = document.createElement('td');
  tdIndex.className = 'row-num';
  tr.appendChild(tdIndex);

  COLUNAS.forEach(col => {
    const td = document.createElement('td');
    const input = document.createElement('input');
    input.type = 'text';
    input.dataset.col = col;
    input.value = dados[col] || '';

    if (col === 'cnpj') {
      td.className = 'cnpj-cell';
      input.placeholder = '00.000.000/0000-00';
      input.maxLength = 18;

      input.addEventListener('input', (e) => {
        const formatado = formatarCNPJ(e.target.value);
        e.target.value = formatado;
        salvarDados();

        const limpo = formatado.replace(/\D/g, '');
        if (limpo.length === 14 && limpo !== tr.dataset.ultimoCnpjConsultado) {
          dispararBuscaNaLinha(tr, td, formatado);
        }
      });

      input.addEventListener('blur', (e) => {
        const limpo = e.target.value.replace(/\D/g, '');
        if (limpo.length === 14 && limpo !== tr.dataset.ultimoCnpjConsultado) {
          dispararBuscaNaLinha(tr, td, e.target.value);
        }
      });
    } else {
      input.addEventListener('input', salvarDados);
    }

    input.addEventListener('keydown', (e) => navegarGrade(e, tr, col));

    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAct = document.createElement('td');
  const divAct = document.createElement('div');
  divAct.className = 'row-actions';
  const btnDel = document.createElement('button');
  btnDel.className = 'btn-del';
  btnDel.title = 'Excluir linha';
  btnDel.textContent = '✕';
  btnDel.addEventListener('click', () => removerLinha(btnDel));
  divAct.appendChild(btnDel);
  tdAct.appendChild(divAct);
  tr.appendChild(tdAct);

  return tr;
}

async function dispararBuscaNaLinha(tr, tdCnpj, cnpjValor) {
  const limpo = cnpjValor.replace(/\D/g, '');
  tr.dataset.ultimoCnpjConsultado = limpo;

  tdCnpj.classList.remove('cnpj-success', 'cnpj-error');
  tdCnpj.classList.add('cnpj-loading');
  setStatus(`Consultando CNPJ ${cnpjValor}...`, '#d29922');

  try {
    const resultado = await obterDadosCNPJ(limpo);

    const setCampo = (nomeCol, valor) => {
      const inp = tr.querySelector(`input[data-col="${nomeCol}"]`);
      if (inp && valor) inp.value = valor;
    };

    setCampo('razao_social', resultado.nome);
    setCampo('endereco', resultado.endereco);
    setCampo('cep', resultado.cep);
    setCampo('email', resultado.email);
    setCampo('telefone', resultado.telefone);

    if (resultado.socio && resultado.socio.length > 0) {
      setCampo('responsavel', resultado.socio[0].nome);
      setCampo('cargo', resultado.socio[0].qualificacao);
    }
    if (resultado.socio && resultado.socio.length > 1) {
      setCampo('responsavel2', resultado.socio[1].nome);
      setCampo('cargo2', resultado.socio[1].qualificacao);
    }

    tdCnpj.classList.remove('cnpj-loading');
    tdCnpj.classList.add('cnpj-success');
    const origem = resultado.cached ? ' (cache)' : '';
    setStatus(`CNPJ ${cnpjValor} preenchido${origem}: <strong>${resultado.nome}</strong>`, '#2ea043');
    salvarDados();
  } catch (err) {
    tr.dataset.ultimoCnpjConsultado = '';
    tdCnpj.classList.remove('cnpj-loading');
    tdCnpj.classList.add('cnpj-error');
    setStatus(`Erro ao consultar ${cnpjValor}: ${err.message}`, '#f85149');
  }
}

function navegarGrade(e, tr, colAtual) {
  if (e.key === 'Enter') {
    e.preventDefault();
    const proximaLinha = tr.nextElementSibling;
    if (proximaLinha) {
      proximaLinha.querySelector(`input[data-col="${colAtual}"]`)?.focus();
    } else {
      adicionarLinhas(1);
      tbody.lastElementChild.querySelector(`input[data-col="${colAtual}"]`)?.focus();
    }
  } else if (e.key === 'ArrowDown') {
    tr.nextElementSibling?.querySelector(`input[data-col="${colAtual}"]`)?.focus();
  } else if (e.key === 'ArrowUp') {
    tr.previousElementSibling?.querySelector(`input[data-col="${colAtual}"]`)?.focus();
  }
}

function atualizarNumeracao() {
  Array.from(tbody.children).forEach((tr, idx) => {
    tr.querySelector('.row-num').textContent = idx + 1;
  });
}

function adicionarLinhas(qtd = 1, listaDados = []) {
  const novasLinhas = [];
  for (let i = 0; i < qtd; i++) {
    const tr = criarLinhaHTML(listaDados[i] || {});
    tbody.appendChild(tr);
    novasLinhas.push(tr);
  }
  atualizarNumeracao();
  salvarDados();
  return novasLinhas;
}

function removerLinha(btn) {
  const tr = btn.closest('tr');
  if (tbody.children.length > 1) {
    tr.remove();
    atualizarNumeracao();
    salvarDados();
  } else {
    tr.querySelectorAll('input').forEach(i => i.value = '');
    tr.dataset.ultimoCnpjConsultado = '';
    salvarDados();
  }
}

function salvarDados() {
  const linhas = Array.from(tbody.children).map(tr => {
    const obj = {};
    COLUNAS.forEach(col => {
      obj[col] = tr.querySelector(`input[data-col="${col}"]`).value;
    });
    return obj;
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(linhas));
}

async function processarImportacaoDoPNCP() {
  const pendente = localStorage.getItem(IMPORT_KEY);
  if (!pendente) return;

  localStorage.removeItem(IMPORT_KEY);

  let lista;
  try {
    lista = JSON.parse(pendente);
  } catch (e) {
    return;
  }

  if (!Array.isArray(lista) || lista.length === 0) return;

  localStorage.removeItem(STORAGE_KEY);
  tbody.innerHTML = '';

  const dadosIniciais = lista.map(item => ({
    ata: item.ata || '',
    razao_social: item.nome || '',
    cnpj: formatarCNPJ(item.cnpj || ''),
    itens: item.itens || ''
  }));

  const linhasCriadas = adicionarLinhas(dadosIniciais.length, dadosIniciais);
  setStatus(`Importando ${linhasCriadas.length} fornecedor(es) do PNCP e buscando dados cadastrais...`, '#d29922');

  for (let i = 0; i < linhasCriadas.length; i++) {
    const tr = linhasCriadas[i];
    const tdCnpj = tr.querySelector('td.cnpj-cell');
    const cnpjVal = tr.querySelector('input[data-col="cnpj"]').value;
    const limpo = cnpjVal.replace(/\D/g, '');

    if (limpo.length === 14) {
      tr.dataset.ultimoCnpjConsultado = '';
      await dispararBuscaNaLinha(tr, tdCnpj, cnpjVal);
      if (i < linhasCriadas.length - 1) {
        await new Promise(r => setTimeout(r, 450));
      }
    }
  }

  setStatus(`Importação concluída: ${linhasCriadas.length} fornecedor(es) preenchido(s) com itens e dados cadastrais.`, '#2ea043');
}

function carregarDados() {
  const salvo = localStorage.getItem(STORAGE_KEY);
  if (salvo) {
    try {
      const linhas = JSON.parse(salvo);
      if (Array.isArray(linhas) && linhas.length > 0) {
        adicionarLinhas(linhas.length, linhas);
        return;
      }
    } catch (e) {}
  }
  adicionarLinhas(15);
}

function limparTudo() {
  if (confirm('Deseja limpar todos os dados da planilha?')) {
    localStorage.removeItem(STORAGE_KEY);
    tbody.innerHTML = '';
    adicionarLinhas(15);
    setStatus('Planilha limpa.', '#cccccc');
  }
}

function copiarTabela() {
  const cabecalho = ['Ata', 'Razão Social', 'abrev', 'CNPJ', 'Endereço', 'CEP', 'Responsável', 'CPF', 'Cargo', 'Responsável2', 'CPF2', 'Cargo2', 'Email', 'Telefone', 'Itens'].join('\t');
  const linhas = Array.from(tbody.children)
    .map(tr => COLUNAS.map(col => tr.querySelector(`input[data-col="${col}"]`).value.replace(/\t/g, ' ')).join('\t'))
    .filter(linha => linha.trim() !== '');

  const tsv = [cabecalho, ...linhas].join('\n');
  navigator.clipboard.writeText(tsv).then(() => {
    setStatus('Tabela copiada! Basta colar (Ctrl+V) diretamente no Excel.', '#2ea043');
  });
}

function exportarCSV() {
  const cabecalho = ['Ata', 'Razão Social', 'abrev', 'CNPJ', 'Endereço', 'CEP', 'Responsável', 'CPF', 'Cargo', 'Responsável2', 'CPF2', 'Cargo2', 'Email', 'Telefone', 'Itens'].join(';');
  const linhas = Array.from(tbody.children)
    .map(tr => COLUNAS.map(col => `"${tr.querySelector(`input[data-col="${col}"]`).value.replace(/"/g, '""')}"`).join(';'))
    .filter(l => l.replace(/[";]/g, '').trim() !== '');

  const csvContent = '\uFEFF' + [cabecalho, ...linhas].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'planilha_atas_fornecedores.csv';
  a.click();
  URL.revokeObjectURL(url);
  setStatus('Arquivo CSV exportado com sucesso.', '#2ea043');
}

tbody.addEventListener('paste', (e) => {
  const target = e.target;
  if (target.tagName !== 'INPUT') return;

  const textoColado = (e.clipboardData || window.clipboardData).getData('text');
  const linhasColadas = textoColado.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (linhasColadas.length > 1) {
    e.preventDefault();
    const colAtual = target.dataset.col;
    let trAtual = target.closest('tr');

    linhasColadas.forEach((valor, idx) => {
      if (idx > 0) {
        if (!trAtual.nextElementSibling) adicionarLinhas(1);
        trAtual = trAtual.nextElementSibling;
      }

      const inputAlvo = trAtual.querySelector(`input[data-col="${colAtual}"]`);
      if (inputAlvo) {
        if (colAtual === 'cnpj') {
          inputAlvo.value = formatarCNPJ(valor);
          const limpo = inputAlvo.value.replace(/\D/g, '');
          if (limpo.length === 14) {
            setTimeout(() => dispararBuscaNaLinha(trAtual, inputAlvo.closest('td'), inputAlvo.value), idx * 450);
          }
        } else {
          inputAlvo.value = valor;
        }
      }
    });
    salvarDados();
  }
});

window.addEventListener('storage', (e) => {
  if (e.key === IMPORT_KEY && e.newValue) {
    processarImportacaoDoPNCP();
  }
});