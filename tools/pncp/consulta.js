// Consulta de CNPJ direto do navegador (BrasilAPI com fallback para ReceitaWS)
export async function consultarCNPJ(cnpjLimpo) {
  const numeros = String(cnpjLimpo || '').replace(/\D/g, '');
  if (numeros.length !== 14) {
    throw new Error('CNPJ inválido. Deve conter exatamente 14 dígitos.');
  }

  // Tentativa 1: BrasilAPI
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${numeros}`);
    if (res.status === 404) {
      throw new Error('CNPJ não encontrado na base da Receita Federal.');
    }
    if (res.ok) {
      const d = await res.json();
      const logradouro = [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(' ');
      const numero = d.numero ? `, ${d.numero}` : '';
      const complemento = d.complemento ? ` - ${d.complemento}` : '';
      const bairro = d.bairro ? ` - ${d.bairro}` : '';
      const cidadeUf = [d.municipio, d.uf].filter(Boolean).join('/');
      const enderecoCompleto = `${logradouro}${numero}${complemento}${bairro}${cidadeUf ? ' - ' + cidadeUf : ''}`.trim();

      const socios = Array.isArray(d.qsa)
        ? d.qsa.map(s => ({
            nome: s.nome_socio || '',
            qualificacao: s.qualificacao_socio || ''
          }))
        : [];

      const telefone = d.ddd_telefone_1
        ? String(d.ddd_telefone_1).replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3')
        : '';

      const cep = d.cep
        ? String(d.cep).replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2')
        : '';

      return {
        cnpj: numeros,
        nome: d.razao_social || d.nome_fantasia || '',
        fantasia: d.nome_fantasia || '',
        endereco: enderecoCompleto,
        cep,
        email: (d.email || '').toLowerCase(),
        telefone,
        socio: socios
      };
    }
  } catch (err) {
    if (err.message.includes('não encontrado')) throw err;
    console.warn('[CNPJ] BrasilAPI falhou, tentando ReceitaWS...', err.message);
  }

  // Tentativa 2: ReceitaWS (Fallback)
  const resFallback = await fetch(`https://receitaws.com.br/v1/cnpj/${numeros}`);
  if (!resFallback.ok) {
    throw new Error(`Erro HTTP ${resFallback.status} ao consultar CNPJ.`);
  }

  const r = await resFallback.json();
  if (r.status === 'ERROR') {
    throw new Error(r.message || 'CNPJ não encontrado.');
  }

  const endereco = [
    r.logradouro,
    r.numero ? `, ${r.numero}` : '',
    r.complemento ? ` - ${r.complemento}` : '',
    r.bairro ? ` - ${r.bairro}` : '',
    r.municipio && r.uf ? ` - ${r.municipio}/${r.uf}` : ''
  ].join('').trim();

  const socios = Array.isArray(r.qsa)
    ? r.qsa.map(s => ({
        nome: s.nome || '',
        qualificacao: s.qual || ''
      }))
    : [];

  return {
    cnpj: numeros,
    nome: r.nome || r.fantasia || '',
    fantasia: r.fantasia || '',
    endereco,
    cep: r.cep || '',
    email: (r.email || '').toLowerCase(),
    telefone: r.telefone || '',
    socio: socios
  };
}
