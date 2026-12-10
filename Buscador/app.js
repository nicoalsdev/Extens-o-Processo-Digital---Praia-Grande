// Evita travamento silencioso ao abrir arquivos locais
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

document.getElementById('btnBuscarUrl').addEventListener('click', () => {
    const url = document.getElementById('urlInput').value.trim();
    if (url) processarPdfPorUrl(url);
});

document.getElementById('pdfInput').addEventListener('change', async function(event) {
    const file = event.target.files[0];
    if (!file) return;
    const arrayBuffer = await file.arrayBuffer();
    await lerArrayBufferPdf(arrayBuffer);
});

async function processarPdfPorUrl(urlInformada) {
    const outputDiv = document.getElementById('output');
    const elObjeto = document.getElementById('resObjeto');
    const elModalidade = document.getElementById('resModalidade');
    
    outputDiv.style.display = 'block';
    elObjeto.textContent = 'Baixando PDF...';
    elModalidade.textContent = '...';

    try {
        const urlObj = new URL(urlInformada);
        let pdfUrl = urlInformada;

        // Converte o link do viewer.html para o link real do arquivo PDF
        if (urlObj.pathname.includes('viewer.html') && urlObj.searchParams.has('file')) {
            const caminhoArquivo = urlObj.searchParams.get('file');
            pdfUrl = new URL(caminhoArquivo, urlObj.origin).href;
        }

        // Busca através da rota local do servidor.py
        const response = await fetch(`/baixar-pdf?url=${encodeURIComponent(pdfUrl)}`);
        
        if (!response.ok) {
            const erroTxt = await response.text();
            throw new Error(`Status ${response.status}: ${erroTxt}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        await lerArrayBufferPdf(arrayBuffer);

    } catch (erro) {
        console.error('Erro detalhado:', erro);
        elObjeto.textContent = 'Erro: ' + erro.message;
        elModalidade.textContent = '-';
    }
}

async function lerArrayBufferPdf(arrayBuffer) {
    // disableWorker: true garante que funcione sem bloqueios de origem
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true });
    const pdf = await loadingTask.promise;
    
    let textoCompleto = '';

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        textoCompleto += reconstruirTextoDaPagina(textContent.items) + ' ';
    }

    const textoLimpo = corrigirEspacosIndevidos(textoCompleto);
    extrairDados(textoLimpo);
}

function reconstruirTextoDaPagina(items) {
    let texto = '';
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
            const fimDoAnterior = ultimoX + ultimaLargura;
            const distancia = x - fimDoAnterior;

            if (mudouDeLinha || distancia > 2) {
                texto += ' ';
            }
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
        .replace(/\s+/g, ' ')
        .replace(/\b([dDnN])\s+([eEoOaAsS])\b/g, '$1$2')
        .replace(/\b([eE])\s+([mM])\b/g, '$1$2')
        .replace(/\b([aAoO])\s+([sS])\b/g, '$1$2')
        .replace(/\b([bcdfghjklmnpqrstvwxyzçBCDFGHJKLMNPQRSTVWXYZÇ])\s+([a-záéíóúâêôãõç]{2,})\b/g, '$1$2')
        .replace(/\bn\s+([º°])/gi, 'n$1')
        .trim();
}

function extrairDados(texto) {
    const regexParagrafo = /OBJETO:\s*(.*?)(?=\s*Pelo presente TERMO)/i;
    const matchParagrafo = texto.match(regexParagrafo);

    const outputDiv = document.getElementById('output');
    const elObjeto = document.getElementById('resObjeto');
    const elModalidade = document.getElementById('resModalidade');

    outputDiv.style.display = 'block';

    if (!matchParagrafo) {
        elObjeto.textContent = 'Campo OBJETO não encontrado no padrão esperado.';
        elModalidade.textContent = '-';
        return;
    }

    const textoObjetoCompleto = matchParagrafo[1].trim();
    const regexSeparador = /,?\s*oriundo de procedimento licitatório,?\s*na modalidade\s*/i;
    const partes = textoObjetoCompleto.split(regexSeparador);

    if (partes.length >= 2) {
        elObjeto.textContent = partes[0].trim();
        elModalidade.textContent = partes[1].trim();
    } else {
        elObjeto.textContent = textoObjetoCompleto;
        elModalidade.textContent = 'Não identificada no texto padrão';
    }
}