
// =========================================================================
// FUNÇÕES DE ALERTA (SweetAlert2)
// =========================================================================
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

    Toast.fire({ icon, title });
}

function sortPredefinedTags(tags) {
    return [...tags].sort((a, b) => {
        const orderA = typeof a.order === 'number' ? a.order : 999;
        const orderB = typeof b.order === 'number' ? b.order : 999;
        return orderA - orderB;
    });
}

// =========================================================================
// FUNÇÃO DE SALVAR GENÉRICA
// =========================================================================
function saveTag(id, name, color, processNumber) {
    if (!id || !name) {
        showToast('warning', 'ID e nome da tag são obrigatórios.');
        return;
    }

    const tagInstanceId = `${id}-${Date.now()}`;
    const finalColor = color || '#1976d2';

    chrome.storage.local.get(
        ['processTags', 'predefinedTags'],
        ({ processTags = {}, predefinedTags = [] }) => {
            const predefined = predefinedTags.find(t => t.name === name);
            const isBoardTag = predefined?.showOnBoard === true;

            predefinedTags = sortPredefinedTags(predefinedTags);

            processTags[tagInstanceId] = {
                name,
                color: finalColor,
                processNumber,
                isBoardTag
            };

            chrome.storage.local.set({
                processTags,
                lastProcessId: id
            }, () => {
                chrome.tabs.query({
                    active: true,
                    currentWindow: true
                }, (tabs) => {
                    if (tabs && tabs[0] && tabs[0].id) {
                        chrome.tabs.sendMessage(tabs[0].id, {
                            action: 'addTagToProcess',
                            processoIdInstance: tagInstanceId,
                            nome: name,
                            cor: finalColor,
                            processNumber,
                            successMessage: `Tag "${name}" salva com sucesso para o processo ${processNumber || id}.`
                        });
                    }
                });

                chrome.runtime.sendMessage({
                    action: 'tagAddedOrUpdated',
                    processId: id
                }).catch(e => console.log(
                    'Erro ao enviar mensagem de atualização global:', e
                ));

                window.close();
            });
        }
    );
}

// =========================================================================
// INICIALIZAÇÃO DO POPUP
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
    const inputId = document.getElementById('processId');
    const inputNumber = document.getElementById('processNumber');
    const inputName = document.getElementById('tagName');
    const inputColor = document.getElementById('tagColor');
    const saveBtn = document.getElementById('saveTag');

    let currentProcessId = '';
    let currentProcessNumber = '';

    // Disponibiliza os dados para listTags.js
    window.currentProcessId = currentProcessId;
    window.currentProcessNumber = currentProcessNumber;

    // Recebe os dados do processo enviados pelo background.js
    chrome.runtime.onMessage.addListener((msg) => {
        if (msg.action === 'setProcessData') {
            const id = String(msg.processId);
            const number = String(msg.processNumber);

            currentProcessId = id;
            currentProcessNumber = number;

            window.currentProcessId = id;
            window.currentProcessNumber = number;

            inputId.value = id;

            if (inputNumber) {
                inputNumber.value = number;
            }

            inputId.readOnly = true;

            // Renderiza as galerias após receber o ID
            if (window.renderMostUsedTags && window.renderQuickTags) {
                window.renderMostUsedTags(id);
                window.renderQuickTags(id);
            }

            return false;
        }

        // Atualiza as galerias quando as tags predefinidas mudarem
        if (
            msg.action === 'predefinedTagsUpdated' &&
            window.renderQuickTags &&
            currentProcessId
        ) {
            window.renderQuickTags(currentProcessId);
            window.renderMostUsedTags(currentProcessId);
            return false;
        }
    });

    // Botão salvar
    saveBtn.addEventListener('click', () => {
        const id = currentProcessId || inputId.value.trim();
        const name = inputName.value.trim();
        const color = inputColor.value;
        const number = currentProcessNumber;

        saveTag(id, name, color, number);
    });

    // Enter também salva a tag
    inputName.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            saveBtn.click();
        }
    });

    // Disponibiliza a função para listTags.js
    window.quickSaveTag = (id, name, color, processNumber) => {
        saveTag(id, name, color, processNumber);
    };
});
