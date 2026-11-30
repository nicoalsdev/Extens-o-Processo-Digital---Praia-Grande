import { consultarCNPJ } from './consulta.js';

export const CNPJ_PRAIA_GRANDE = '46177531000155';

const PNCP_CONSULTA_BASE = 'https://pncp.gov.br/api/consulta/v1';
const PNCP_API_BASE = 'https://pncp.gov.br/api/pncp/v1';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_TTL_ATUAL_MS = 6 * 60 * 60 * 1000;          // 6 horas para o ano atual
const CACHE_TTL_HISTORICO_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias para anos anteriores

const TIMEOUT_PNCP = 90000;
const MAX_TENTATIVAS = 4;
const TAMANHO_PAGINA = 50;

const STORAGE_CACHE_KEY = 'pncp_extension_cache_v1';

// ============================================================
// CACHE PERSISTENTE (MEMÓRIA + CHROME.STORAGE.LOCAL)
// ============================================================

const cachePregoes = new Map();
const cacheDetalhes = new Map();
const cacheCnpjs = new Map();
let cacheInicializado = false;

async function garantirCacheCarregado() {
  if (cacheInicializado) return;
  try {
    const res = await chrome.storage.local.get(STORAGE_CACHE_KEY);
    const json = res[STORAGE_CACHE_KEY];
    if (json) {
      if (json.pregoes) {
        Object.entries(json.pregoes).forEach(([key, val]) => cachePregoes.set(key, val));
      }
      if (json.detalhes) {
        Object.entries(json.detalhes).forEach(([key, val]) => cacheDetalhes.set(key, val));
      }
      if (json.cnpjs) {
        Object.entries(json.cnpjs).forEach(([key, val]) => cacheCnpjs.set(key, val));
      }
    }
  } catch (err) {
    console.warn(`[CACHE] Não foi possível ler chrome.storage.local: ${err.message}`);
  } finally {
    cacheInicializado = true;
  }
}

async function salvarCacheNoStorage() {
  try {
    const objetoCache = {
      pregoes: Object.fromEntries(cachePregoes),
      detalhes: Object.fromEntries(cacheDetalhes),
      cnpjs: Object.fromEntries(cacheCnpjs)
    };
    await chrome.storage.local.set({ [STORAGE_CACHE_KEY]: objetoCache });
  } catch (err) {
    console.error(`[CACHE] Erro ao salvar no storage: ${err.message}`);
  }
}

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

function aguardar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function somenteNumeros(valor) {
  return String(valor || '').replace(/\D/g, '');
}

function formatarData(data) {
  if (!data) return '-';
  const d = new Date(data);
  if (Number.isNaN(d.getTime())) return String(data);
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

function numeroSeguro(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function extrairLista(json, propriedades = []) {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== 'object') return [];

  for (const propriedade of propriedades) {
    if (Array.isArray(json[propriedade])) return json[propriedade];
  }

  const propriedadesPadrao = [
    'data', 'itens', 'atas', 'contratos', 'documentos',
    'arquivos', 'listaResultados', 'resultados', 'content'
  ];

  for (const propriedade of propriedadesPadrao) {
    if (Array.isArray(json[propriedade])) return json[propriedade];
  }

  return [];
}

async function executarEmLotes(itens, tamanhoLote, fnAssincrona) {
  const resultados = [];
  for (let i = 0; i < itens.length; i += tamanhoLote) {
    const lote = itens.slice(i, i + tamanhoLote);
    const respostasLote = await Promise.all(lote.map(fnAssincrona));
    resultados.push(...respostasLote);

    if (i + tamanhoLote < itens.length) {
      await aguardar(300);
    }
  }
  return resultados;
}

// ============================================================
// REQUISIÇÃO AO PNCP COM RETENTATIVAS
// ============================================================

async function requisitarPNCP(url, opcoes = {}) {
  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_PNCP);

    try {
      console.log(`[PNCP] Consultando (${tentativa}/${MAX_TENTATIVAS}): ${url}`);

      // Nota: Navegadores bloqueiam o header 'User-Agent' customizado em fetch(), por isso foi omitido
      const resposta = await fetch(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          ...(opcoes.headers || {})
        },
        signal: controller.signal
      });

      clearTimeout(timeout);

      if (resposta.ok) {
        const texto = await resposta.text();
        if (!texto) return null;
        try {
          return JSON.parse(texto);
        } catch (erro) {
          throw new Error(`Resposta JSON inválida: ${erro.message}`);
        }
      }

      const temporario = [408, 425, 429, 500, 502, 503, 504].includes(resposta.status);

      if (temporario && tentativa < MAX_TENTATIVAS) {
        const retryAfter = Number(resposta.headers.get('retry-after'));
        const esperaBase = Math.min(3000 * Math.pow(2, tentativa - 1), 20000);
        const espera = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.max(retryAfter * 1000, esperaBase)
          : esperaBase;

        console.warn(`[PNCP] HTTP ${resposta.status}. Nova tentativa em ${espera / 1000}s.`);
        await aguardar(espera);
        continue;
      }

      const detalhe = await resposta.text().catch(() => '');
      throw new Error(`PNCP HTTP ${resposta.status}: ${detalhe.slice(0, 500)}`);
    } catch (erro) {
      clearTimeout(timeout);

      const erroAbort = erro.name === 'AbortError';
      const erroConexao = erro.name === 'TypeError';

      if ((erroAbort || erroConexao) && tentativa < MAX_TENTATIVAS) {
        const espera = Math.min(3000 * Math.pow(2, tentativa - 1), 20000);
        console.warn(`[PNCP] ${erroAbort ? 'Timeout' : 'Falha de conexão'}. Aguardando ${espera / 1000}s.`);
        await aguardar(espera);
        continue;
      }

      throw erro;
    }
  }

  throw new Error('Número máximo de tentativas excedido.');
}

async function requisitarOpcional(url, nome) {
  try {
    return await requisitarPNCP(url);
  } catch (erro) {
    console.warn(`[PNCP] Não foi possível consultar ${nome}: ${erro.message}`);
    return null;
  }
}

// ============================================================
// 1. LISTAR PREGÕES
// ============================================================

async function buscarTodasPaginasPregoes(baseUrl) {
  const primeiraUrl = `${baseUrl}&pagina=1`;
  const primeiraResposta = await requisitarPNCP(primeiraUrl);
  const registros = extrairLista(primeiraResposta, ['data']);

  const totalPaginas = Math.max(1, Number(primeiraResposta?.totalPaginas || 1));

  if (totalPaginas > 1) {
    const paginasRestantes = Array.from({ length: totalPaginas - 1 }, (_, idx) => idx + 2);
    const listasPorPagina = await executarEmLotes(paginasRestantes, 3, async (pagina) => {
      const resposta = await requisitarPNCP(`${baseUrl}&pagina=${pagina}`);
      return extrairLista(resposta, ['data']);
    });

    for (const lista of listasPorPagina) {
      registros.push(...lista);
    }
  }

  return registros;
}

const ANO_ATUAL = new Date().getFullYear();
const promessasEmAndamento = new Map();

export async function obterPregoesPorAno(ano, forcarAtualizacao = false) {
  await garantirCacheCarregado();
  const anoStr = String(ano);

  if (!/^\d{4}$/.test(anoStr)) {
    throw new Error('Ano inválido.');
  }

  const agora = Date.now();
  const cache = cachePregoes.get(anoStr);
  const ttlAplicavel = Number(anoStr) < ANO_ATUAL ? CACHE_TTL_HISTORICO_MS : CACHE_TTL_ATUAL_MS;

  if (!forcarAtualizacao && cache && agora - cache.timestamp < ttlAplicavel) {
    return {
      total: cache.data.length,
      data: cache.data,
      cached: true
    };
  }

  if (promessasEmAndamento.has(anoStr)) {
    return promessasEmAndamento.get(anoStr);
  }

  const tarefaBusca = (async () => {
    const dataInicial = `${anoStr}0101`;
    const dataFinal = `${anoStr}1231`;

    const baseUrl =
      `${PNCP_CONSULTA_BASE}/contratacoes/publicacao` +
      `?cnpj=${CNPJ_PRAIA_GRANDE}` +
      `&codigoModalidadeContratacao=6` +
      `&dataInicial=${dataInicial}` +
      `&dataFinal=${dataFinal}` +
      `&tamanhoPagina=50`;

    try {
      const todosRegistros = await buscarTodasPaginasPregoes(baseUrl);

      const formatados = todosRegistros.map(item => ({
        cnpjOrgao: item.orgaoEntidade?.cnpj || CNPJ_PRAIA_GRANDE,
        numeroCompra: item.numeroCompra,
        anoCompra: item.anoCompra,
        sequencialCompra: item.sequencialCompra,
        numeroPregao: `${item.numeroCompra}/${item.anoCompra}`,
        processo: item.processo || '',
        unidade: item.unidadeOrgao?.nomeUnidade || 'Prefeitura de Praia Grande',
        objeto: item.objetoCompra || '',
        situacao: item.situacaoCompraNome || '',
        dataPublicacao: formatarData(item.dataPublicacaoPncp),
        valorEstimado: item.valorTotalEstimado
      }));

      cachePregoes.set(anoStr, {
        timestamp: Date.now(),
        data: formatados
      });
      await salvarCacheNoStorage();

      return {
        total: formatados.length,
        data: formatados,
        cached: false
      };
    } catch (erro) {
      const cacheAnterior = cachePregoes.get(anoStr);
      if (cacheAnterior) {
        return {
          total: cacheAnterior.data.length,
          data: cacheAnterior.data,
          cached: true,
          aviso: 'O PNCP está temporariamente indisponível. Exibindo dados em cache.'
        };
      }
      throw erro;
    } finally {
      promessasEmAndamento.delete(anoStr);
    }
  })();

  promessasEmAndamento.set(anoStr, tarefaBusca);
  return tarefaBusca;
}

// ============================================================
// 2. DETALHES DA CONTRATAÇÃO, ITENS E FORNECEDORES
// ============================================================

async function buscarTodosItens(baseUrl) {
  const itens = [];
  let pagina = 1;
  let totalPaginas = 1;

  do {
    const url = `${baseUrl}/itens?pagina=${pagina}&tamanhoPagina=${TAMANHO_PAGINA}`;
    const resposta = await requisitarPNCP(url);
    const lista = extrairLista(resposta, ['itens', 'data']);
    itens.push(...lista);
    totalPaginas = Math.max(1, Number(resposta?.totalPaginas || 1));
    pagina++;
  } while (pagina <= totalPaginas);

  return itens;
}

async function buscarResultadosItem(baseUrl, numeroItem) {
  const url = `${baseUrl}/itens/${encodeURIComponent(numeroItem)}/resultados`;
  const resposta = await requisitarOpcional(url, `resultados do item ${numeroItem}`);
  if (!resposta) return [];
  return extrairLista(resposta, ['listaResultados', 'resultados', 'data']);
}

function normalizarFornecedor(resultado) {
  const quantidade = numeroSeguro(resultado.quantidadeHomologada);
  const valorUnitario = numeroSeguro(resultado.valorUnitarioHomologado);
  let valorTotal = numeroSeguro(resultado.valorTotalHomologado);

  if (valorTotal === null && quantidade !== null && valorUnitario !== null) {
    valorTotal = quantidade * valorUnitario;
  }

  const cancelado = Boolean(resultado.dataCancelamento);

  return {
    nome: resultado.nomeRazaoSocialFornecedor || resultado.niFornecedor || 'Fornecedor não identificado',
    cnpj: resultado.niFornecedor || null,
    tipoPessoa: resultado.tipoPessoa || resultado.tipoPessoaId || null,
    quantidadeHomologada: quantidade,
    valorUnitarioHomologado: valorUnitario,
    valorTotalHomologado: valorTotal,
    classificacao: resultado.ordemClassificacaoSrp ?? null,
    sequencialResultado: resultado.sequencialResultado ?? null,
    dataResultado: resultado.dataResultado || null,
    dataCancelamento: resultado.dataCancelamento || null,
    motivoCancelamento: resultado.motivoCancelamento || null,
    situacaoId: resultado.situacaoCompraItemResultadoId ?? null,
    situacao: resultado.situacaoCompraItemResultadoNome || null,
    reservaRemanescente: resultado.reservaRemanescenteId || null,
    cancelado
  };
}

async function processarItens(baseUrl, itens) {
  const itensProcessados = [];

  for (const item of itens) {
    const numeroItem = item.numeroItem;
    const resultados = await buscarResultadosItem(baseUrl, numeroItem);

    const fornecedores = resultados
      .filter(resultado => !resultado.dataCancelamento)
      .map(normalizarFornecedor);

    const primeiroFornecedor = fornecedores[0] || null;

    itensProcessados.push({
      numeroItem: item.numeroItem,
      descricao: item.descricao || item.informacaoComplementar || '',
      quantidade: item.quantidade,
      unidadeMedida: item.unidadeMedida || 'UN',
      valorUnitarioEstimado: item.valorUnitarioEstimado,
      valorTotalEstimado: item.valorTotal,
      fornecedores,
      vencedor: primeiroFornecedor ? primeiroFornecedor.nome : 'Sem vencedor / Em andamento',
      cnpjFornecedor: primeiroFornecedor ? primeiroFornecedor.cnpj : null,
      valorHomologado: primeiroFornecedor ? primeiroFornecedor.valorTotalHomologado : null
    });
  }

  return itensProcessados;
}

function processarAtas(resposta) {
  const atas = extrairLista(resposta, ['atas', 'data']);
  return atas.map(a => ({
    origem: 'Ata de Registro de Preços',
    numeroDocumento: a.numeroAtaRegistroPreco || a.numeroAta || a.numeroControlePNCPAta || '-',
    nome: a.nomeRazaoSocialFornecedor || a.nomeFornecedor || a.niFornecedor || 'Empresa Detentora',
    cnpj: a.niFornecedor || a.cnpjFornecedor || 'Não Informado',
    valorTotal: a.valorTotal || a.valorGlobal || null,
    dataAssinatura: formatarData(a.dataAssinatura || a.dataPublicacaoPncp)
  }));
}

function processarContratos(resposta) {
  const contratos = extrairLista(resposta, ['contratos', 'data']);
  return contratos.map(c => ({
    origem: 'Contrato',
    numeroDocumento: c.numeroContratoEmpresa || c.numeroContrato || c.numeroControlePNCPContrato || '-',
    nome: c.nomeRazaoSocialFornecedor || c.nomeFornecedor || c.niFornecedor || 'Empresa Contratada',
    cnpj: c.niFornecedor || c.cnpjFornecedor || 'Não Informado',
    valorTotal: c.valorTotalInicial || c.valorGlobal || c.valorTotal || null,
    dataAssinatura: formatarData(c.dataAssinatura || c.dataPublicacaoPncp)
  }));
}

function processarArquivos(resposta) {
  const arquivos = extrairLista(resposta, ['documentos', 'arquivos', 'data']);
  return arquivos.map(a => ({
    titulo: a.titulo || a.documentoNome || a.nomeArquivo || 'Edital / Documento',
    url: a.url || a.uri || null,
    tipo: a.tipoDocumentoNome || a.tipoDocumento || 'Documento',
    sequencialDocumento: a.sequencialDocumento ?? null,
    dataPublicacao: formatarData(a.dataPublicacaoPncp)
  }));
}

export async function obterDetalhesPregao(ano, sequencial, cnpjInput = CNPJ_PRAIA_GRANDE, forcarAtualizacao = false) {
  await garantirCacheCarregado();

  const anoStr = String(ano);
  const seqStr = String(sequencial);
  const cnpj = somenteNumeros(cnpjInput || CNPJ_PRAIA_GRANDE);

  if (!/^\d{4}$/.test(anoStr)) throw new Error('Ano da contratação inválido.');
  if (!/^\d+$/.test(seqStr)) throw new Error('Sequencial da contratação inválido.');
  if (!/^\d{14}$/.test(cnpj)) throw new Error('CNPJ do órgão inválido.');

  const chaveCache = `${cnpj}_${anoStr}_${seqStr}`;
  const agora = Date.now();
  const cacheExistente = cacheDetalhes.get(chaveCache);

  if (!forcarAtualizacao && cacheExistente && agora - cacheExistente.timestamp < CACHE_TTL_MS) {
    return {
      ...cacheExistente.data,
      cached: true
    };
  }

  const urlConsultaCompra = `${PNCP_CONSULTA_BASE}/orgaos/${cnpj}/compras/${anoStr}/${seqStr}`;
  const baseUrl = `${PNCP_API_BASE}/orgaos/${cnpj}/compras/${anoStr}/${seqStr}`;

  try {
    const contratacao = await requisitarPNCP(urlConsultaCompra);
    if (!contratacao) {
      throw new Error('O PNCP não retornou os dados da contratação.');
    }

    const itensOriginais = await buscarTodosItens(baseUrl);
    const itensProcessados = await processarItens(baseUrl, itensOriginais);

    const [respostaAtas, respostaContratos, respostaArquivos] = await Promise.all([
      requisitarOpcional(`${baseUrl}/atas`, 'atas'),
      requisitarOpcional(`${baseUrl}/contratos`, 'contratos'),
      requisitarOpcional(`${baseUrl}/arquivos`, 'arquivos')
    ]);

    const empresasAtas = processarAtas(respostaAtas);
    const empresasContratos = processarContratos(respostaContratos);
    const arquivos = processarArquivos(respostaArquivos);
    const empresasIdentificadas = [...empresasAtas, ...empresasContratos];

    const totalFornecedores = itensProcessados.reduce(
      (total, item) => total + item.fornecedores.length,
      0
    );

    const objetoResposta = {
      sucesso: true,
      ano: anoStr,
      sequencial: seqStr,
      cnpj,
      contratacao,
      totalItens: itensProcessados.length,
      totalFornecedores,
      itens: itensProcessados,
      empresasHomologadas: empresasIdentificadas,
      arquivos
    };

    cacheDetalhes.set(chaveCache, {
      timestamp: Date.now(),
      data: objetoResposta
    });
    await salvarCacheNoStorage();

    return {
      ...objetoResposta,
      cached: false
    };
  } catch (erro) {
    const cacheAnterior = cacheDetalhes.get(chaveCache);
    if (cacheAnterior) {
      return {
        ...cacheAnterior.data,
        cached: true,
        aviso: 'O PNCP está temporariamente indisponível. Exibindo dados em cache.'
      };
    }
    throw erro;
  }
}

// ============================================================
// 3. CONSULTA DE CNPJ COM CACHE
// ============================================================

export async function obterDadosCNPJ(cnpjRaw) {
  await garantirCacheCarregado();

  const cnpjLimpo = somenteNumeros(cnpjRaw);
  if (cnpjLimpo.length !== 14) {
    throw new Error('CNPJ inválido. Deve conter exatamente 14 dígitos.');
  }

  const agora = Date.now();
  const cacheExistente = cacheCnpjs.get(cnpjLimpo);

  if (cacheExistente && agora - cacheExistente.timestamp < CACHE_TTL_MS) {
    return {
      sucesso: true,
      ...cacheExistente.data,
      cached: true
    };
  }

  const dados = await consultarCNPJ(cnpjLimpo);

  cacheCnpjs.set(cnpjLimpo, {
    timestamp: Date.now(),
    data: dados
  });
  await salvarCacheNoStorage();

  return {
    sucesso: true,
    ...dados,
    cached: false
  };
}
