const SECRETARIAS_PROIBIDAS = [
    "SESAP", "SETRAN", "SEDUC", "SEFIN", "SUBJUV",
    "SEEL", "SEAS", "SEG", "GP", "SEHAB", "SEAD"
];

let cacheTodosValidos = [];
let filtroAtual = { tipo: "dias", valor: 30 };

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

function popularSelectAnos() {
    const selectAno = document.getElementById("selectAno");
    const anosSet = new Set();

    cacheTodosValidos.forEach(doc => {
        if (doc.Created) {
            anosSet.add(new Date(doc.Created).getFullYear());
        }
    });

    const anosOrdenados = Array.from(anosSet).sort((a, b) => b - a);
    const valorAnterior = selectAno.value;

    selectAno.innerHTML = `<option value="">Por ano...</option>` +
        anosOrdenados.map(ano => `<option value="${ano}">${ano}</option>`).join("");

    if (filtroAtual.tipo === "ano" && anosOrdenados.includes(Number(valorAnterior))) {
        selectAno.value = valorAnterior;
    }
}

function atualizarEstadoVisualFiltros() {
    const botoes = document.querySelectorAll(".btn-periodo");
    const selectAno = document.getElementById("selectAno");

    botoes.forEach(b => {
        b.classList.remove("btn-primary", "active");
        b.classList.add("btn-outline-primary");
    });

    if (filtroAtual.tipo === "ano") {
        selectAno.classList.add("border-primary", "text-primary", "fw-semibold");
    } else {
        selectAno.classList.remove("border-primary", "text-primary", "fw-semibold");
        selectAno.value = "";

        const btnAtivo = Array.from(botoes).find(
            b => b.getAttribute("data-tipo") === filtroAtual.tipo && 
                 String(b.getAttribute("data-valor")) === String(filtroAtual.valor)
        );
        if (btnAtivo) {
            btnAtivo.classList.remove("btn-outline-primary");
            btnAtivo.classList.add("btn-primary", "active");
        }
    }
}

function renderizarFiltro(tipo, valor) {
    filtroAtual = { tipo, valor };
    atualizarEstadoVisualFiltros();

    const statusMsg = document.getElementById("status-msg");
    const tabela = document.getElementById("tabela-ranking");
    const tbody = document.getElementById("tbody-ranking");
    const tituloEl = document.getElementById("titulo-relatorio");
    const periodoEl = document.getElementById("periodo-texto");

    let filtrados = [];

    if (tipo === "dias") {
        const dias = Number(valor);
        const hoje = new Date();
        const dataLimite = new Date();
        dataLimite.setDate(hoje.getDate() - dias);

        const rotulos = { 7: "Última Semana (7 dias)", 30: "Último Mês (30 dias)" };
        tituloEl.textContent = `📊 Processos Subidos (${rotulos[dias] || `Últimos ${dias} dias`})`;
        periodoEl.textContent = `De ${dataLimite.toLocaleDateString('pt-BR')} até ${hoje.toLocaleDateString('pt-BR')}`;

        filtrados = cacheTodosValidos.filter(doc => {
            if (!doc.Created) return false;
            return new Date(doc.Created) >= dataLimite;
        });

    } else if (tipo === "ano") {
        const anoSelecionado = Number(valor);
        tituloEl.textContent = `📊 Processos Subidos (${anoSelecionado})`;
        periodoEl.textContent = `De 01/01/${anoSelecionado} até 31/12/${anoSelecionado}`;

        filtrados = cacheTodosValidos.filter(doc => {
            if (!doc.Created) return false;
            return new Date(doc.Created).getFullYear() === anoSelecionado;
        });

    } else if (tipo === "tudo") {
        tituloEl.textContent = `📊 Processos Subidos (Todo o Período)`;

        if (cacheTodosValidos.length > 0) {
            const datas = cacheTodosValidos
                .map(d => new Date(d.Created).getTime())
                .filter(t => !isNaN(t));
            const maisAntiga = new Date(Math.min(...datas)).toLocaleDateString('pt-BR');
            const maisRecente = new Date(Math.max(...datas)).toLocaleDateString('pt-BR');
            periodoEl.textContent = `Histórico completo (${maisAntiga} até ${maisRecente})`;
        } else {
            periodoEl.textContent = `Histórico completo`;
        }

        filtrados = cacheTodosValidos;
    }

    const contagemPorAutor = {};
    filtrados.forEach(doc => {
        const autor = limparNomeServidor(doc.Author?.Title);
        contagemPorAutor[autor] = (contagemPorAutor[autor] || 0) + 1;
    });

    const ranking = Object.entries(contagemPorAutor)
        .map(([nome, qtd]) => ({ nome, qtd }))
        .sort((a, b) => b.qtd - a.qtd);

    const totalGeral = filtrados.length;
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

async function buscarTodosOsDados() {
    const statusMsg = document.getElementById("status-msg");
    const tabela = document.getElementById("tabela-ranking");
    
    tabela.classList.add("d-none");
    statusMsg.classList.remove("d-none");
    statusMsg.innerHTML = `<div class="spinner-border spinner-border-sm text-primary me-2" role="status"></div>Buscando histórico completo no SharePoint...`;

    let proximaUrl = 
        `https://www.intra.pg/SEAD/_api/web/lists/getbyID('da67fc64-1b63-4608-b859-8de4bc9b1fd8')/items` +
        `?$select=ID,Title,Categoria,Created,Author/Title` +
        `&$expand=Author` +
        `&$top=5000`;

    let todosItens = [];

    try {
        while (proximaUrl) {
            const res = await fetch(proximaUrl, {
                method: "GET",
                headers: { "Accept": "application/json;odata=verbose" },
                credentials: "include"
            });

            if (!res.ok) throw new Error(`Erro HTTP: ${res.status}`);

            const data = await res.json();
            const resultados = data.d?.results || [];
            todosItens = todosItens.concat(resultados);

            // Garante que o link de paginação mantenha o protocolo HTTPS
            proximaUrl = data.d?.__next 
                ? data.d.__next.replace(/^http:\/\//i, "https://") 
                : null;
        }

        cacheTodosValidos = todosItens.filter(filtrarDocumentoValido);
        popularSelectAnos();
        renderizarFiltro(filtroAtual.tipo, filtroAtual.valor);

    } catch (erro) {
        console.error(erro);
        statusMsg.innerHTML = `<span class="text-danger">❌ Erro ao carregar dados: ${erro.message}. Verifique se você está logado na intranet.</span>`;
    }
}

document.querySelectorAll(".btn-periodo").forEach(btn => {
    btn.addEventListener("click", () => {
        const tipo = btn.getAttribute("data-tipo");
        const valor = btn.getAttribute("data-valor");
        renderizarFiltro(tipo, valor);
    });
});

document.getElementById("selectAno").addEventListener("change", (e) => {
    if (e.target.value) {
        renderizarFiltro("ano", e.target.value);
    }
});

document.getElementById("btnAtualizar").addEventListener("click", buscarTodosOsDados);
document.addEventListener("DOMContentLoaded", buscarTodosOsDados);