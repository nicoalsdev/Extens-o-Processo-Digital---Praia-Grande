function formatarNomeArquivo(tituloTexto) {
  let texto = tituloTexto.trim().toUpperCase();

  // Substitui "PEDIDOS PENDENTES POR ORGAO" por "AF"
  let prefixo = texto.includes("PEDIDOS PENDENTES POR ORGAO")
    ? "AF"
    : texto.split("-")[0].trim().replace(/[^A-Z0-9 ]/g, "");

  // Extrai "011589/2026" -> remove zeros à esquerda ("11589") e pega os 2 últimos dígitos do ano ("26")
  const match = texto.match(/PEDIDO\s*NO\.?\s*0*(\d+)\/(\d{4})/i);

  if (match) {
    const numero = match[1];
    const ano = match[2].slice(-2);
    return `${prefixo} ${numero}-${ano}.pdf`;
  }

  // Fallback caso algum relatório tenha outro formato de título
  return `${texto.replace(/[\\/:*?"<>|]/g, "-")}.pdf`;
}

function injetarBotao() {
  if (document.getElementById("btnBaixarSelecionados")) return;

  // Localiza o botão "Imprimir selecionados" no cabeçalho da tabela
  const botoesHeader = Array.from(document.querySelectorAll("thead th button"));
  const btnImprimir = botoesHeader.find(b => b.textContent.includes("Imprimir selecionados"));

  if (!btnImprimir) return;

  // Cria o novo botão ao lado
  const btnBaixar = document.createElement("button");
  btnBaixar.id = "btnBaixarSelecionados";
  btnBaixar.type = "button";
  btnBaixar.className = "btn btn-sm btn-success";
  btnBaixar.style.marginLeft = "5px";
  btnBaixar.innerHTML = '<i class="fa fa-download"></i> Baixar selecionados';

  btnBaixar.addEventListener("click", (e) => {
    e.preventDefault();

    // Pega todos os checkboxes marcados no corpo da tabela
    const marcados = document.querySelectorAll('tbody input[type="checkbox"]:checked');

    if (marcados.length === 0) {
      alert("Selecione pelo menos um relatório na lista.");
      return;
    }

    const itensParaBaixar = [];

    marcados.forEach((checkbox) => {
      const linha = checkbox.closest("tr");
      if (!linha) return;

      const colunas = linha.querySelectorAll("td");
      const titulo = colunas[2] ? colunas[2].textContent : "";
      const linkPdf = linha.querySelector('a[href*="/pdf/"]');

      if (linkPdf) {
        itensParaBaixar.push({
          url: linkPdf.href, // Converte automaticamente "/pdf/55710a07ae" em "http://10.1.0.100:88/pdf/55710a07ae"
          filename: formatarNomeArquivo(titulo)
        });
      }
    });

    if (itensParaBaixar.length > 0) {
      chrome.runtime.sendMessage({
        action: "baixar_lote",
        itens: itensParaBaixar
      });
    }
  });

  btnImprimir.insertAdjacentElement("afterend", btnBaixar);
}

// Executa ao carregar e observa caso a tabela seja recarregada dinamicamente (AJAX/paginação)
injetarBotao();
const observer = new MutationObserver(() => injetarBotao());
observer.observe(document.body, { childList: true, subtree: true });