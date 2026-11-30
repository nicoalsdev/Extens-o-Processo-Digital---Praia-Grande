const SECRETARIAS_PROIBIDAS = [
    "SESAP", "SETRAN", "SEDUC", "SEFIN", "SUBJUV",
    "SEEL", "SEAS", "SEG", "GP", "SEHAB", "SEAD"
];

let cacheAnualValidos = [];
let diasSelecionados = 30;

function filtrarDocumentoValido(doc) {
    if (doc.Categoria && String(doc.Categoria).toLowerCase().trim() === "empenho") return false;
    if (!doc.Title) return false;
    
    const titulo = String(doc.Title).toUpperCase().trim();
    if (/EMP/i.test(titulo)) return false;
    if (/ESTORNO/i.test(titulo)) return false;
    
    const secretaria = titulo.split(" ")[0];
    if (SECRETARIAS_PROIBIDAS.includes(secretaria)) return false;
    
    return true;
}

function limparNomeServidor(nomeBruto) {
    if (!nomeBruto) return "Desconhecido";
    return nomeBruto.split(/ - | RF/i)[0].trim();
}

function renderizarPeriodo(dias) {
    diasSelecionados = dias;

    const statusMsg = document.getElementById("status-msg");
    const tabela = document.getElementById("tabela-ranking");
    const tbody = document.getElementById("tbody-ranking");

    const hoje = new Date();
    const dataLimite = new Date();
    dataLimite.setDate(hoje.getDate() - dias);

    const rotulos = { 7: "Última Semana (7 dias)", 30: "Último Mês (30 dias)", 365: "Último Ano (365 dias)" };
    document.getElementById("titulo-relatorio").textContent = `📊 Processos Subidos (${rotulos[dias]})`;
    document.getElementById("periodo-texto").textContent = 
        `De ${dataLimite.toLocaleDateString('pt-BR')} até ${hoje.toLocaleDateString('pt-BR')}`;

    const filtradosNoPeriodo = cacheAnualValidos.filter(doc => {
        if (!doc.Created) return false;
        return new Date(doc.Created) >= dataLimite;
    });

    const contagemPorAutor = {};
    filtradosNoPeriodo.forEach(doc => {
        const autor = limparNomeServidor(doc.Author?.Title);
        contagemPorAutor[autor] = (contagemPorAutor[autor] || 0) + 1;
    });

    const ranking = Object.entries(contagemPorAutor)
        .map(([nome, qtd]) => ({ nome, qtd }))
        .sort((a, b) => b.qtd - a.qtd);

    const totalGeral = filtradosNoPeriodo.length;
    document.getElementById("total-processos").textContent = totalGeral;
    document.getElementById("total-autores").textContent = ranking.length;

    if (ranking.length === 0) {
        tabela.classList.add("d-none");
        statusMsg.classList.remove("d-none");
        statusMsg.innerHTML = "Nenhum processo encontrado neste período.";
        return;
    }

    tbody.innerHTML = ranking.map((item, index) => {
        const percentual = totalGeral > 0 ? ((item.qtd / totalGeral) * 100).toFixed(1) : 0;
        const medalha = index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : `${index + 1}º`;

        return `
            <tr>
                <td class="text-center fw-bold">${medalha}</td>
                <td class="fw-semibold text-dark">${item.nome}</td>
                <td>
                    <div class="progress">
                        <div class="progress-bar bg-primary" role="progressbar" style="width: ${percentual}%;">
                            ${percentual}%
                        </div>
                    </div>
                </td>
                <td class="text-center text-white">
                    <span class="badge bg-dark fs-6 text-white">${item.qtd}</span>
                </td>
            </tr>
        `;
    }).join("");

    statusMsg.classList.add("d-none");
    tabela.classList.remove("d-none");
}

async function buscarDadosAnuais() {
    const statusMsg = document.getElementById("status-msg");
    const tabela = document.getElementById("tabela-ranking");
    
    tabela.classList.add("d-none");
    statusMsg.classList.remove("d-none");
    statusMsg.innerHTML = `<div class="spinner-border spinner-border-sm text-primary me-2" role="status"></div>Buscando registros dos últimos 365 dias no SharePoint...`;

    const dataLimiteAno = new Date();
    dataLimiteAno.setDate(dataLimiteAno.getDate() - 365);

    const ENDPOINT = 
        `https://www.intra.pg/SEAD/_api/web/lists/getbyID('da67fc64-1b63-4608-b859-8de4bc9b1fd8')/items` +
        `?$filter=Created ge datetime'${dataLimiteAno.toISOString()}'` +
        `&$select=ID,Title,Categoria,Created,Author/Title` +
        `&$expand=Author` +
        `&$top=30000`;

    try {
        const res = await fetch(ENDPOINT, {
            method: "GET",
            headers: { "Accept": "application/json;odata=verbose" },
            credentials: "include"
        });

        if (!res.ok) throw new Error(`Erro HTTP: ${res.status}`);

        const data = await res.json();
        const itens = data.d?.results || [];

        cacheAnualValidos = itens.filter(filtrarDocumentoValido);
        renderizarPeriodo(diasSelecionados);

    } catch (erro) {
        console.error(erro);
        statusMsg.innerHTML = `<span class="text-danger">❌ Erro ao carregar dados: ${erro.message}. Verifique se você está logado na intranet.</span>`;
    }
}

document.querySelectorAll(".btn-periodo").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".btn-periodo").forEach(b => {
            b.classList.remove("btn-primary", "active");
            b.classList.add("btn-outline-primary");
        });
        btn.classList.remove("btn-outline-primary");
        btn.classList.add("btn-primary", "active");

        const dias = Number(btn.getAttribute("data-dias"));
        renderizarPeriodo(dias);
    });
});

document.getElementById("btnAtualizar").addEventListener("click", buscarDadosAnuais);
document.addEventListener("DOMContentLoaded", buscarDadosAnuais);