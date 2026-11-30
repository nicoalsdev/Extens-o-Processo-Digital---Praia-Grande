// Arquivo: updater.js

/**
 * Compara se a versão remota é maior que a local (ex: "1.2" > "1.0")
 */
function isNewerVersion(local, remote) {
    const pLocal = local.split('.').map(Number);
    const pRemote = remote.split('.').map(Number);
    for (let i = 0; i < Math.max(pLocal.length, pRemote.length); i++) {
        const l = pLocal[i] || 0;
        const r = pRemote[i] || 0;
        if (r > l) return true;
        if (r < l) return false;
    }
    return false;
}

/**
 * Verifica o manifest.json do repositório uma vez por dia e atualiza o rodapé
 */
function verificarAtualizacaoDiaria(localVersion, infoEl) {
    const repo = "nicoalsdev/Extens-o-Processo-Digital---Praia-Grande";
    const hoje = new Date().toDateString();

    // Texto padrão que aparece primeiro
    infoEl.textContent = `Versão ${localVersion} • ©Gerenciador Processo Digital`;

    chrome.storage.local.get(['lastUpdateCheckDate', 'latestGithubVersion'], async (data) => {
        let latestVersion = data.latestGithubVersion;

        // Faz a requisição apenas se a data de hoje for diferente da última verificação
        if (data.lastUpdateCheckDate !== hoje) {
            try {
                const response = await fetch(`https://api.github.com/repos/${repo}/contents/manifest.json`);
                if (response.ok) {
                    const json = await response.json();

                    // Decodifica o conteúdo Base64 devolvido pela API do GitHub
                    const manifestString = decodeURIComponent(escape(atob(json.content)));
                    const manifestRemoto = JSON.parse(manifestString);
                    latestVersion = manifestRemoto.version;

                    // Salva a versão encontrada e a data de hoje para não consultar mais no mesmo dia
                    chrome.storage.local.set({
                        lastUpdateCheckDate: hoje,
                        latestGithubVersion: latestVersion
                    });
                }
            } catch (e) {
                console.error("Erro ao checar atualização silenciosa:", e);
            }
        }

        // Se houver uma versão no GitHub maior que a local, exibe o botão de download
        if (latestVersion && isNewerVersion(localVersion, latestVersion)) {
            const zipDownloadUrl = `https://github.com/${repo}/archive/refs/heads/main.zip`;

            infoEl.innerHTML = `Versão ${localVersion} • 
                <a href="${zipDownloadUrl}" class="btn btn-sm btn-success text-white px-2 py-0 ms-1" style="font-size: 0.85rem; text-decoration: none;">
                    <i class="fa fa-file-zipper"></i> Baixar Atualização v${latestVersion}
                </a>`;
        }
    });
}

// Inicializa automaticamente em qualquer página que tenha o rodapé #extInfo
document.addEventListener('DOMContentLoaded', () => {
    const infoEl = document.getElementById("extInfo");
    if (infoEl && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
        const manifest = chrome.runtime.getManifest();
        verificarAtualizacaoDiaria(manifest.version, infoEl);
    }
});