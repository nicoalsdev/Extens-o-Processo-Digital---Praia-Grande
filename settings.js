// Arquivo: settings.js (VERSÃO FINAL COMPLETA)


// =========================================================================
// FUNÇÕES DE ALERTA (SweetAlert2) - Precisa que sweetalert2.min.js esteja no settings.html
// =========================================================================

/**
 * Exibe uma notificação Toast.
 * @param {string} icon - Ícone do toast ('success', 'error', 'warning', 'info', 'question').
 * @param {string} title - Mensagem do toast.
 */
function showToast(icon, title) {
    if (typeof Swal === 'undefined') {
        console.error(`Swal não está definido. Toast de ${icon}: ${title}`);
        return;
    }
    const Toast = Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
        didOpen: (toast) => {
            toast.addEventListener('mouseenter', Swal.stopTimer);
            toast.addEventListener('mouseleave', Swal.resumeTimer);
        }
    });
    Toast.fire({
        icon: icon,
        title: title
    });
}

function alternarTexto() {
  document.querySelectorAll('.btn-text').forEach(el => {
    el.classList.toggle('d-none');
});
}
alternarTexto();

/**
 * Exibe um alerta de confirmação centralizado e retorna uma Promise.
 * Utiliza swal.fire
 * @returns {Promise<boolean>} Retorna true se o usuário confirmar.
 */
function showConfirmation(title, text, confirmButtonText, icon = 'warning') {
    if (typeof Swal === 'undefined') {
        console.error(`Swal não está definido. Confirmação: ${title}`);
        return Promise.resolve(confirm(title + '\n' + text)); // Fallback simples
    }
    return Swal.fire({
        title: title,
        text: text,
        icon: icon,
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: confirmButtonText,
        cancelButtonText: 'Cancelar'
    }).then((result) => {
        return result.isConfirmed;
    });
}


const DEFAULT_SETTINGS = {
    sortHomepage: true,
    sortFolders: true,
    showTags: true,
    menuType: 'Avancado',//'Simples',
    darkMode: false, // 👈 adicionar
    showBoard: true

};

const PREDEFINED_TAGS_KEY = 'predefinedTags';
// NOVA CHAVE: para as tags aplicadas aos processos
const PROCESS_TAGS_KEY = 'processTags';
const PROCESS_DATA = 'processData';

// --- FUNÇÕES AUXILIARES ---

function escapeHtml(s) {
    return String(s || '').replace(/[&<>\"'/]/g, function(c) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '\"': '&quot;',
            "\'": '&#39;',
            '/': '&#47;'
        } [c];
    });
}

// 1. Carrega as configurações salvas e atualiza os inputs
function loadSettings() {
    chrome.storage.local.get('userSettings', (data) => {
        const settings = { ...DEFAULT_SETTINGS, ...data.userSettings };
        //console.log(settings);
        // Switches originais   
        document.getElementById('sortHomepage').checked = settings.sortHomepage;
        document.getElementById('sortFolders').checked = settings.sortFolders;
        document.getElementById('showTags').checked = settings.showTags;
        document.getElementById('darkMode').checked = settings.darkMode;
        document.getElementById('showBoard').checked = settings.showBoard;

        const isDark = document.getElementById('darkMode').checked;

        // Define o ícone inicial correto
        if (isDark) {
            themeIcon.className = 'fa-solid fa-moon text-dark';
        } else {
            themeIcon.className = 'fa-solid fa-sun text-dark';
        }


        if (document.getElementById('menuType')) {
            document.getElementById('menuType').value = settings.menuType;
        }
    });
}


// 2. Salva uma única configuração
function saveSetting(key, value) {

    chrome.storage.local.get('userSettings', (data) => {
        const currentSettings = data.userSettings || {};
        currentSettings[key] = value;
        chrome.storage.local.set({
            userSettings: currentSettings
        }, () => {
            // Notifica o content script que as configurações mudaram (para recarregar)
            //showToast('success', 'Configurações salvas com sucesso!');
            chrome.tabs.query({}, (tabs) => {
                tabs.forEach(tab => {
                    if (tab.id) {
                        chrome.tabs.sendMessage(tab.id, {
                            action: 'settingsUpdated'
                        }).catch(() => {
                        /* Ignora erro se content.js não estiver na aba */ });
                        }
                    });
            });
        });
    });
}



// Funções de UI

// 3. LÓGICA DO MENU COLLAPSIBLE (CORRIGIDA)
function toggleCollapsible(headerId, contentId) {
    const header = document.getElementById(headerId);
    const content = document.getElementById(contentId);
    const icon = header ? header.querySelector('.collapse-icon') : null;

    if (!header || !content || !icon) return;

    const isExpanded = content.classList.contains('expanded');

    if (isExpanded) {
        // Para fechar com transição: define a altura atual e depois zera
        content.style.maxHeight = content.scrollHeight + 'px';
        content.offsetHeight; // Força o reflow
        content.style.maxHeight = '0'; // Inicia a transição de fechar
        content.classList.remove('expanded');
        header.setAttribute('aria-expanded', 'false');
        icon.style.transform = 'rotate(0deg)';
    } else {
        // Para expandir: define a altura de rolagem
        content.style.maxHeight = content.scrollHeight + 'px';
        content.classList.add('expanded');
        header.setAttribute('aria-expanded', 'true');
        icon.style.transform = 'rotate(90deg)';

        // Timeout para remover o maxHeight e garantir que o conteúdo dinâmico não seja cortado
        setTimeout(() => {
            if (header.getAttribute('aria-expanded') === 'true') {
                content.style.maxHeight = '500px'; // Altura grande o suficiente
            }
        }, 300); // 300ms = tempo da transição no CSS
    }
}


async function exportTags() {
    try {
        // Busca exatamente o que está marcado no backup.html (ou o padrão se nunca foi aberto)
        const { payload, count } = await BackupManager.buildBackupPayload();

        const jsonContent = JSON.stringify(payload, null, 2);
        const blob = new Blob([jsonContent], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `backup_gerenciador_processo_digital_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();

        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        if (typeof showToast === 'function') {
            showToast('success', `Backup realizado com sucesso (${count} itens selecionados)!`);
        }
    } catch (error) {
        console.error('Erro ao exportar backup:', error);
        if (typeof showToast === 'function') {
            showToast('error', error.message || 'Erro ao gerar o arquivo de backup.');
        } else {
            alert(error.message);
        }
    }
}

/**
 * Importa dados a partir de um arquivo JSON (suporta backup v2.0 legado e v3.0 multi-storage).
 * @param {File} file - O arquivo JSON a ser lido.
 */
function importTags(file) {
    if (!file) return;

    const reader = new FileReader();
    const importMessage = document.getElementById('importMessage');

    if (importMessage) importMessage.style.display = 'none';

    reader.onload = async (e) => {
        try {
            const importedData = JSON.parse(e.target.result);

            if (!importedData || typeof importedData !== 'object') {
                throw new Error("Formato de JSON inválido.");
            }

            // Detecta se é o formato novo (v3.0 com bloco "data") ou o formato antigo (v2.0 plano)
            const isV3 = Boolean(importedData.data && typeof importedData.data === 'object');

            // Extrai as chaves de chrome.storage.local
            let localDataToSave = {};
            if (isV3) {
                localDataToSave = { ...(importedData.data.chrome_local || {}) };
            } else {
                // Retrocompatibilidade com backup 2.0 (ignora metadados de versão/data)
                const { versaoBackup, dataExportacao, ...legacyKeys } = importedData;
                localDataToSave = legacyKeys;
            }

            // 1. Restaura chrome.storage.local
            if (Object.keys(localDataToSave).length > 0) {
                await chrome.storage.local.set(localDataToSave);
            }

            // 2. Se for v3.0, restaura também os demais storages caso estejam no arquivo
            if (isV3) {
                if (importedData.data.chrome_sync && Object.keys(importedData.data.chrome_sync).length > 0) {
                    await chrome.storage.sync.set(importedData.data.chrome_sync);
                }

                if (importedData.data.local_storage) {
                    for (const [k, v] of Object.entries(importedData.data.local_storage)) {
                        localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
                    }
                }

                if (importedData.data.session_storage) {
                    for (const [k, v] of Object.entries(importedData.data.session_storage)) {
                        sessionStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
                    }
                }

                if (importedData.data.cache_api && 'caches' in window) {
                    for (const [cacheName, entries] of Object.entries(importedData.data.cache_api)) {
                        const cache = await caches.open(cacheName);
                        for (const entry of entries) {
                            await cache.put(entry.url, new Response(entry.body));
                        }
                    }
                }
            }

            // Atualiza a interface e notifica os content scripts abertos (mantido igual ao seu código)
            settingsTagsManager?.reload();
            if (typeof loadSettings === 'function') loadSettings();

            chrome.runtime.sendMessage({ action: 'predefinedTagsUpdated' }).catch(() => {});
            chrome.tabs.query({}, (tabs) => {
                tabs.forEach(tab => {
                    if (tab.id) {
                        chrome.tabs.sendMessage(tab.id, { action: 'settingsUpdated' }).catch(() => {});
                    }
                });
            });

            // Contadores para o feedback visual
            const processCount = Object.keys(localDataToSave.processTags || {}).length;
            const predefinedCount = (localDataToSave.predefinedTags || []).length;
            const totalKeysImported = isV3
            ? Object.values(importedData.data).reduce((acc, obj) => acc + Object.keys(obj || {}).length, 0)
            : Object.keys(localDataToSave).length;

            if (importMessage) {
                importMessage.innerHTML = `Sucesso! <b>${totalKeysImported}</b> blocos de dados restaurados.<br>Tags Rápidas: ${predefinedCount} | Processos: ${processCount}.`;
                importMessage.style.display = 'block';
                importMessage.style.color = '#198754';
            }

            if (typeof showToast === 'function') {
                showToast('success', `Importação concluída (${totalKeysImported} itens restaurados)!`);
            }

        } catch (error) {
            if (importMessage) {
                importMessage.textContent = 'Erro ao processar o arquivo: JSON malformado ou inválido.';
                importMessage.style.display = 'block';
                importMessage.style.color = '#dc3545';
            }
            console.error('Erro de importação:', error);
            if (typeof showToast === 'function') {
                showToast('error', 'Erro ao processar o arquivo de importação.');
            }
        }
    };

    reader.onerror = () => {
        if (importMessage) {
            importMessage.textContent = 'Erro ao ler o arquivo.';
            importMessage.style.display = 'block';
            importMessage.style.color = '#dc3545';
        }
        if (typeof showToast === 'function') {
            showToast('error', 'Erro na leitura do arquivo.');
        }
    };

    reader.readAsText(file);
}





const manifest = chrome.runtime.getManifest();

// Exibe nome e versão no console (opcional)
//console.log("📦 Extensão:", manifest.name, "Versão:", manifest.version);

// Exemplo de uso no HTM
// --- LISTENERS E INICIALIZAÇÃO ---

document.addEventListener('DOMContentLoaded', () => {
    loadSettings();

    const settingsTagsManager = initQuickTagsManager('settingsQuickTagsContainer', {
      maxHeight: '240px'
  });
    const infoEl = document.getElementById("extInfo");
    

    // Listener para o tipo de menu
    const menuTypeSelect = document.getElementById('menuType');
    if (menuTypeSelect) {
        menuTypeSelect.addEventListener('change', (e) => {
            saveSetting('menuType', e.target.value);
        });
    }

    // Listeners dos switches 
    document.getElementById('sortHomepage').addEventListener('change', (e) => {
        saveSetting('sortHomepage', e.target.checked);
    });

    document.getElementById('sortFolders').addEventListener('change', (e) => {
        saveSetting('sortFolders', e.target.checked);
    });

    document.getElementById('showTags').addEventListener('change', (e) => {
        saveSetting('showTags', e.target.checked);
    });
    document.getElementById('showBoard').addEventListener('change', (e) => {
        saveSetting('showBoard', e.target.checked);
    });

    document.getElementById('darkMode').addEventListener('change', (e) => {
        const isDark = e.target.checked;
        const themeIcon = document.getElementById('themeIcon');
        const themeText = document.getElementById('themeText');

    // 1. Atualiza o Texto e o Ícone
        if (isDark) {
            themeText.textContent = 'Modo Escuro';
            themeIcon.className = 'fa-regular fa-moon text-dark';
        } else {
            themeText.textContent = 'Modo Claro';
            themeIcon.className = 'fa-regular fa-sun text-dark';
        }

    // 2. Salva nas configurações gerais
        saveSetting('darkMode', isDark);

    // 3. Salva para o theme.js
        chrome.storage.local.set({ customTheme: { isDark: isDark } });

    // 4. Notifica a troca imediata
        chrome.runtime.sendMessage({
            action: 'toggleTheme',
            darkMode: isDark
        });
    });


    // Listener para o menu collapsible (Tags)
    const tagsHeader = document.getElementById('tagsManagerHeader');
    if (tagsHeader) {
        tagsHeader.addEventListener('click', () => toggleCollapsible('tagsManagerHeader', 'tagsContent'));
    }

    // Listener para o menu collapsible (Geral) - Se houver
    const generalHeader = document.getElementById('generalSettingsHeader');
    if (generalHeader) {
        generalHeader.addEventListener('click', () => toggleCollapsible('generalSettingsHeader', 'generalContent'));
    }

    // NOVO: Listeners para Exportar/Importar Tags
    const exportBtn = document.getElementById('exportTagsBtn');
    const importBtn = document.getElementById('importTagsBtn');
    const importFileInput = document.getElementById('importFile');

    if (exportBtn) {
        exportBtn.addEventListener('click', exportTags);
    }

    if (importBtn && importFileInput) {
        importBtn.addEventListener('click', () => {
            // Simula um clique no input file
            importFileInput.click();
        });

        importFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                importTags(file);
            }
            // Limpa o valor para permitir a importação do mesmo arquivo novamente
            e.target.value = null;
        });
    }
});