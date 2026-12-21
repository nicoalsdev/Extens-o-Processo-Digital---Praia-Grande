// tools/Emails/tcn_extractor.js
const TCNExtractor = (function () {
    "use strict";

    function configurarWorker() {
        if (typeof pdfjsLib !== "undefined" && typeof chrome !== "undefined" && chrome.runtime?.getURL) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("js/pdf.worker.min.js");
        }
    }

    configurarWorker();
    // Ajusta o worker local do PDF.js (Manifest V3 CSP)
    if (typeof pdfjsLib !== "undefined" && typeof chrome !== "undefined" && chrome.runtime?.getURL) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("libs/pdf.worker.min.js"); // ajuste o caminho conforme sua pasta libs/
    }

    function extrairIdAssinador(urlOuId) {
        if (!urlOuId) return null;
        const str = String(urlOuId).trim();
        if (/^[A-Z0-9]{20,50}$/i.test(str)) return str;
        const match = str.match(/\/(?:assinar|impressao)\/([A-Z0-9]+)/i) || str.match(/[A-Z0-9]{25,50}/i);
        return match ? match[1] || match[0] : null;
    }

    function reconstruirTextoDaPagina(items) {
        let texto = "";
        let ultimoX = null;
        let ultimaLargura = 0;
        let ultimoY = null;

        for (const item of items) {
            const str = item.str;
            if (!str) continue;

            const x = item.transform[4];
            const y = item.transform[5];

            if (ultimoX !== null) {
                const mudouDeLinha = Math.abs(y - ultimoY) > 5;
                const distancia = x - (ultimoX + ultimaLargura);
                if (mudouDeLinha || distancia > 2) texto += " ";
            }

            texto += str;
            ultimoX = x;
            ultimaLargura = item.width;
            ultimoY = y;
        }
        return texto;
    }

    function corrigirEspacosIndevidos(texto) {
        return texto
        .replace(/\s+/g, " ")
        .replace(/\b([dDnN])\s+([eEoOaAsS])\b/g, "$1$2")
        .replace(/\b([eE])\s+([mM])\b/g, "$1$2")
        .replace(/\b([aAoO])\s+([sS])\b/g, "$1$2")
        .replace(/\b([bcdfghjklmnpqrstvwxyzçBCDFGHJKLMNPQRSTVWXYZÇ])\s+([a-záéíóúâêôãõç]{2,})\b/g, "$1$2")
        .replace(/\bn\s+([º°])/gi, "n$1")
        .trim();
    }

    function parsearTextoTCN(texto) {
        const resultado = {
            objeto: "",
            modalidade: "",
            processo: "",
            representante1: "",
            representante2: ""
        };

    // 1. Objeto e Modalidade
        const matchParagrafo = texto.match(/OBJETO:\s*(.*?)(?=\s*Pelo presente TERMO)/i);
        if (matchParagrafo) {
            const textoObjetoCompleto = matchParagrafo[1].trim();
        const partes = textoObjetoCompleto.split(/,?\s*oriundo de procedimento licitat[óo]rio,?\s*na modalidade\s*/i);

            if (partes.length >= 2) {
                resultado.objeto = partes[0].trim();
                resultado.modalidade = partes[1]
                .split(/,?\s*Processo\s+Administrativo/i)[0]
                .replace(/\.$/, "")
                .trim();
            } else {
                resultado.objeto = textoObjetoCompleto;
            }
        }

    // 2. Número do Processo (aceita ponto de milhar como "30.388/2026" ou "30388/2026")
        const matchProcesso =
        texto.match(/Processo\s+(?:Administrativo\s+)?n[º°o.]*\s*([\d.]+\/\d{4})/i) ||
        texto.match(/PROCESSO\s*N[º°o.]*\s*:?\s*([\d.]+\/\d{4})/i);

        if (matchProcesso) {
        // Remove pontos de milhar para manter o padrão limpo (ex: 30388/2026) — se preferir manter o ponto, remova o .replace(/\./g, "")
            resultado.processo = matchProcesso[1].replace(/\./g, "").trim();
        }

    // 3. Responsável(is) pela Contratada ("Pela contratada: Nome: ... Cargo: ...")
        const matchesContratada = [
            ...texto.matchAll(/Pel[ao]\s+contratad[ao]\s*:?\s*([\s\S]*?)(?=DEMAIS\s+RESPONS[ÁA]VEIS|ADVOGADO|FACULTATIVO|Praia\s+Grande|$)/gi)
        ];

        const blocoContratada = matchesContratada.length
        ? matchesContratada[matchesContratada.length - 1]
        : null;

        if (blocoContratada) {
    // Se dentro do bloco ainda houver "Pela contratante" antes ou depois, isola apenas a parte da contratada
            const trecho = blocoContratada[1].split(/Pel[ao]\s+contratante/i)[0];

            const nomes = [...trecho.matchAll(/Nome\s*:?\s*([A-ZÀ-Úa-zà-ú\s.'-]+?)(?=\s*(?:Cargo|CPF|RG|E-mail|Assinatura|$))/gi)]
            .map(m => m[1].trim())
            .filter(n => n.length > 2);

            if (nomes[0]) resultado.representante1 = nomes[0];
            if (nomes[1]) resultado.representante2 = nomes[1];
        }

        return resultado;
    }

    async function extrairDeUrlOuId(urlOuId) {
        if (typeof pdfjsLib === "undefined") {
            throw new Error("Biblioteca pdf.min.js não foi carregada no HTML.");
        }
        configurarWorker();
        const id = extrairIdAssinador(urlOuId);
        if (!id) return null;
        console.log("[TCN DEBUG] urlOuId recebido:", urlOuId);
        console.log("[TCN DEBUG] id extraído:", id);

        const pdfUrl = `https://assinadordigitalexterno.praiagrande.sp.gov.br/impressao/${id}`;
        console.log("[TCN DEBUG] pdfUrl que será baixada:", pdfUrl);
        const response = await fetch(pdfUrl, { method: "GET", credentials: "include" });
        if (!response.ok) throw new Error(`Falha ao baixar PDF TCN (${response.status})`);

        const arrayBuffer = await response.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true });
        const pdf = await loadingTask.promise;

        let textoCompleto = "";
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            textoCompleto += reconstruirTextoDaPagina(textContent.items) + " ";
        }

        const textoLimpo = corrigirEspacosIndevidos(textoCompleto);
        return parsearTextoTCN(textoLimpo);
    }

    return { extrairDeUrlOuId, extrairIdAssinador };
})();