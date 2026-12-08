// Arquivo: tagManager.js (Lógica de FILTRAGEM, ALTERAÇÃO e EXCLUSÃO)

const STORAGE_KEY = 'processTags';

let TM_processId = null;
let TM_processNumber = null;
let TM_initialized = false;

// =====================================================
// CARREGAMENTO INICIAL UNIFICADO
// =====================================================

function bootstrapTagManager() {
    chrome.storage.local.get(["currentProcessId", "currentProcessNumber"], data => {
        TM_processId = data.currentProcessId || getProcessIdFromUrl();
        TM_processNumber = data.currentProcessNumber || '';

        if (!TM_initialized) {
            TM_initialized = true;
            initTagManager();
        }
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrapTagManager);
} else {
    bootstrapTagManager();
}

async function initTagManager() {
    const tagsContainer = document.getElementById('tagsContainer');
    const processMeta = document.getElementById('processMeta');

    if (!TM_processId) {
        processMeta.innerHTML = '<span class="text-danger">Erro: ID do processo não especificado.</span>';
        tagsContainer.innerHTML = `
            <li class="empty-state">
                <i class="fa-solid fa-triangle-exclamation"></i>
                <p>Não foi possível identificar o processo.</p>
            </li>`;
        return;
    }

    // Atualiza cabeçalho com número e ID do processo
    const numDisplay = TM_processNumber ? `<span class="process-badge">${TM_processNumber}</span>` : '';
    processMeta.innerHTML = `${numDisplay}<span>ID: <strong>${TM_processId}</strong></span>`;

    // Verifica se é processo manual
    const data = await chrome.storage.local.get(["processData"]);
    const processInfo = data.processData ? data.processData[TM_processId] : null;

    if (processInfo && (processInfo.type === "manual" || String(TM_processId).startsWith("manual-"))) {
        const openPopupBtn = document.getElementById("openPopupBtn");
        if (openPopupBtn) openPopupBtn.style.display = "none";

        const alertContainer = document.getElementById("manualAlertContainer");
        if (alertContainer) {
            alertContainer.innerHTML = `
                <div class="manual-alert">
                    <i class="fa-solid fa-circle-info"></i>
                    <span>Processo manual: não permite adicionar novas tags rápidas.</span>
                </div>`;
        }
    }

    // Configura botão "Nova Tag Rápida"
    const openPopupBtn = document.getElementById("openPopupBtn");
    if (openPopupBtn) {
        openPopupBtn.addEventListener("click", (e) => {
            e.preventDefault();
            chrome.storage.local.set({ lastProcessId: TM_processId }, () => {
                chrome.runtime.sendMessage({
                    action: 'tagAddedOrUpdated',
                    processId: TM_processId,
                    processNumber: TM_processNumber
                });

                chrome.runtime.sendMessage({
                    action: "openPopupWithProcess",
                    processId: TM_processId,
                    processNumber: TM_processNumber
                }, () => {
                    setTimeout(() => window.close(), 50);
                });
            });
        });
    }

    // Configura botão "Remover Todas"
    const removeAllBtn = document.getElementById("removeAllBtn");
    if (removeAllBtn) {
        removeAllBtn.addEventListener("click", () => removeAllTagsForProcess());
    }

    loadAndRenderTags(TM_processId);
}

// =========================================================================
// FUNÇÕES DE ALERTA (SweetAlert2)
// =========================================================================

function showToast(icon, title) {
    if (typeof Swal === 'undefined') return;
    const Toast = Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 2800,
        timerProgressBar: true,
        didOpen: (toast) => {
            toast.addEventListener('mouseenter', Swal.stopTimer);
            toast.addEventListener('mouseleave', Swal.resumeTimer);
        }
    });
    Toast.fire({ icon, title });
}

function showConfirmation(title, text, confirmButtonText, icon = 'warning') {
    if (typeof Swal === 'undefined') {
        return Promise.resolve(confirm(`${title}\n${text}`));
    }
    return Swal.fire({
        title,
        text,
        icon,
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        cancelButtonColor: '#6c757d',
        confirmButtonText,
        cancelButtonText: 'Cancelar'
    }).then(result => result.isConfirmed);
}

function getProcessIdFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get('processId');
}

// -----------------------------------------------------------
// 1. CARREGAR E RENDERIZAR TAGS
// -----------------------------------------------------------

function loadAndRenderTags(processId) {
    const tagsContainer = document.getElementById('tagsContainer');
    const tagCountBadge = document.getElementById('tagCountBadge');
    const removeAllBtn = document.getElementById('removeAllBtn');

    chrome.storage.local.get(STORAGE_KEY, (result) => {
        const allTags = result[STORAGE_KEY] || {};
        const tagsForThisProcess = {};
        let tagsFoundCount = 0;

        Object.keys(allTags).forEach(tagInstanceId => {
            if (tagInstanceId.startsWith(processId + '-')) {
                tagsForThisProcess[tagInstanceId] = allTags[tagInstanceId];
                tagsFoundCount++;
            }
        });

        // Atualiza contador e estado do botão Remover Todas
        if (tagCountBadge) {
            tagCountBadge.textContent = `${tagsFoundCount} ${tagsFoundCount === 1 ? 'tag' : 'tags'}`;
        }
        if (removeAllBtn) {
            removeAllBtn.disabled = tagsFoundCount === 0;
        }

        if (tagsFoundCount === 0) {
            tagsContainer.innerHTML = `
                <li class="empty-state bg-white text-dark">
                    <i class="fa-solid fa-tag"></i>
                    <p>Nenhuma tag vinculada a este processo.</p>
                </li>`;
        } else {
            renderTags(tagsForThisProcess);
        }
    });
}

function renderTags(tags) {
    const tagsContainer = document.getElementById('tagsContainer');
    tagsContainer.innerHTML = '';

    Object.keys(tags).forEach(tagInstanceId => {
        const tag = tags[tagInstanceId];

        const listItem = document.createElement('li');
        listItem.className = 'tag-item bg-white text-dark';
        listItem.setAttribute('data-tag-instance-id', tagInstanceId);

        const row = document.createElement('div');
        row.className = 'tag-row';

        // --- Info da Tag ---
        const tagInfo = document.createElement('div');
        tagInfo.className = 'tag-info';

        const colorCircle = document.createElement('span');
        colorCircle.className = 'tag-color-dot';
        colorCircle.style.backgroundColor = tag.color;

        const textGroup = document.createElement('div');
        textGroup.className = 'tag-text-group';

        const tagName = document.createElement('span');
        tagName.className = 'tag-name text-dark';
        tagName.textContent = tag.name;
        tagName.title = tag.name;

        const instanceIdText = document.createElement('span');
        instanceIdText.className = 'tag-meta';
        const timestamp = tagInstanceId.split('-')[1] || '';
        instanceIdText.textContent = tag.isBoardTag ? `Kanban • #${timestamp}` : `#${timestamp}`;

        textGroup.appendChild(tagName);
        textGroup.appendChild(instanceIdText);

        tagInfo.appendChild(colorCircle);
        tagInfo.appendChild(textGroup);

        // --- Ações ---
        const actions = document.createElement('div');
        actions.className = 'tag-actions';

        const btnEdit = document.createElement('button');
        btnEdit.className = 'btn-icon btn-edit';
        btnEdit.title = 'Editar nome ou cor';
        btnEdit.innerHTML = '<i class="fa-solid fa-pen"></i>';
        btnEdit.onclick = () => showEditForm(listItem, tagInstanceId, tag);

        const btnRemove = document.createElement('button');
        btnRemove.className = 'btn-icon btn-remove';
        btnRemove.title = 'Remover esta tag';
        btnRemove.innerHTML = '<i class="fa-solid fa-trash"></i>';
        btnRemove.onclick = () => removeTag(tagInstanceId);

        actions.appendChild(btnEdit);
        actions.appendChild(btnRemove);

        row.appendChild(tagInfo);
        row.appendChild(actions);
        listItem.appendChild(row);

        tagsContainer.appendChild(listItem);
    });
}

// -----------------------------------------------------------
// 2. FORMULÁRIO DE EDIÇÃO INLINE
// -----------------------------------------------------------

let activeEditItem = null;

function showEditForm(listItem, tagInstanceId, tagData) {
    if (activeEditItem && activeEditItem !== listItem) {
        cancelEdit();
    }
    if (activeEditItem === listItem) {
        cancelEdit();
        return;
    }

    activeEditItem = listItem;

    const form = document.createElement('div');
    form.className = 'edit-form bg-light text-dark';

    const inputGroup = document.createElement('div');
    inputGroup.className = 'edit-input-group';

    const nameInput = document.createElement('input');
    nameInput.className = 'bg-white text-dark';
    nameInput.type = 'text';
    nameInput.value = tagData.name;
    nameInput.placeholder = 'Nome da tag';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = tagData.color.startsWith('#') ? tagData.color : '#' + tagData.color;
    colorInput.title = 'Escolher cor';

    inputGroup.appendChild(nameInput);
    inputGroup.appendChild(colorInput);

    const formActions = document.createElement('div');
    formActions.className = 'edit-form-actions';

    const btnCancel = document.createElement('button');
    btnCancel.className = 'btn-icon btn-cancel';
    btnCancel.innerHTML = '<i class="fa-solid fa-xmark"></i> Cancelar';
    btnCancel.onclick = cancelEdit;

    const btnSave = document.createElement('button');
    btnSave.className = 'btn-icon btn-save';
    btnSave.innerHTML = '<i class="fa-solid fa-check"></i> Salvar';
    btnSave.onclick = () => saveTagEdit(tagInstanceId, nameInput.value.trim(), colorInput.value);

    // Atalho Enter para salvar e Escape para cancelar
    nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveTagEdit(tagInstanceId, nameInput.value.trim(), colorInput.value);
        if (e.key === 'Escape') cancelEdit();
    });

    formActions.appendChild(btnCancel);
    formActions.appendChild(btnSave);

    form.appendChild(inputGroup);
    form.appendChild(formActions);
    listItem.appendChild(form);

    nameInput.focus();
    nameInput.select();
}

function cancelEdit() {
    if (activeEditItem) {
        const form = activeEditItem.querySelector('.edit-form');
        if (form) form.remove();
    }
    activeEditItem = null;
}

function saveTagEdit(tagInstanceId, newName, newColor) {
    if (!newName) {
        showToast('warning', 'O nome da tag não pode ficar vazio.');
        return;
    }

    chrome.storage.local.get(STORAGE_KEY, (result) => {
        const allTags = result[STORAGE_KEY] || {};

        if (allTags[tagInstanceId]) {
            allTags[tagInstanceId] = {
                ...allTags[tagInstanceId],
                name: newName,
                color: newColor
            };

            chrome.storage.local.set({ [STORAGE_KEY]: allTags }, () => {
                if (TM_processId) loadAndRenderTags(TM_processId);

                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (tabs?.[0]?.id) {
                        chrome.tabs.sendMessage(tabs[0].id, {
                            action: 'updateTag',
                            processoIdInstance: tagInstanceId,
                            nome: newName,
                            cor: newColor
                        });
                    }
                });

                cancelEdit();
                showToast('success', 'Tag atualizada.');
            });
        }
    });
}

// -----------------------------------------------------------
// 3. REMOÇÃO INDIVIDUAL E EM LOTE
// -----------------------------------------------------------

function removeTag(tagInstanceId) {
    showConfirmation(
        'Remover Tag',
        'Tem certeza que deseja deletar esta tag?',
        'Sim, remover'
    ).then(isConfirmed => {
        if (!isConfirmed) return;

        chrome.storage.local.get(['processTags', 'processData'], (result) => {
            const allTags = result.processTags || {};
            const allProcessData = result.processData || {};

            const tagToDelete = allTags[tagInstanceId];
            if (!tagToDelete) return;

            const processId = tagToDelete.processId || TM_processId;
            delete allTags[tagInstanceId];

            const remainsBoardTag = Object.values(allTags).some(t =>
                t.processId === processId && t.isBoardTag === true
            );

            if (!remainsBoardTag && allProcessData[processId]) {
                delete allProcessData[processId];
            }

            chrome.storage.local.set({
                processTags: allTags,
                processData: allProcessData
            }, () => {
                if (TM_processId) loadAndRenderTags(TM_processId);

                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (tabs?.[0]?.id) {
                        chrome.tabs.sendMessage(tabs[0].id, {
                            action: 'updateTag',
                            processoIdInstance: tagInstanceId,
                            nome: null,
                            successMessage: remainsBoardTag
                                ? "Tag removida."
                                : "Tag removida e dados do Kanban limpos."
                        });
                    }
                });

                showToast('info', 'Tag removida com sucesso.');
            });
        });
    });
}

function removeAllTagsForProcess() {
    if (!TM_processId) return;

    showConfirmation(
        'Remover Todas as Tags',
        'Isso removerá todas as tags vinculadas a este processo e limpará o status dele no Kanban. Deseja continuar?',
        'Sim, remover todas'
    ).then(isConfirmed => {
        if (!isConfirmed) return;

        chrome.storage.local.get(['processTags', 'processData'], (result) => {
            const allTags = result.processTags || {};
            const allProcessData = result.processData || {};
            const removedInstanceIds = [];

            Object.keys(allTags).forEach(tagInstanceId => {
                if (tagInstanceId.startsWith(TM_processId + '-')) {
                    removedInstanceIds.push(tagInstanceId);
                    delete allTags[tagInstanceId];
                }
            });

            if (removedInstanceIds.length === 0) return;

            // Como todas as tags do processo foram removidas, limpa também os dados do Kanban
            if (allProcessData[TM_processId]) {
                delete allProcessData[TM_processId];
            }

            chrome.storage.local.set({
                processTags: allTags,
                processData: allProcessData
            }, () => {
                loadAndRenderTags(TM_processId);

                // Notifica a aba ativa para remover cada instância visualmente
                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (tabs?.[0]?.id) {
                        removedInstanceIds.forEach((instanceId, index) => {
                            chrome.tabs.sendMessage(tabs[0].id, {
                                action: 'updateTag',
                                processoIdInstance: instanceId,
                                nome: null,
                                successMessage: index === removedInstanceIds.length - 1
                                    ? 'Todas as tags do processo foram removidas.'
                                    : null
                            });
                        });
                    }
                });

                showToast('success', `${removedInstanceIds.length} tag(s) removida(s).`);
            });
        });
    });
}

// -----------------------------------------------------------
// 4. ATUALIZAÇÃO AUTOMÁTICA VIA STORAGE
// -----------------------------------------------------------

chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.processTags && TM_processId) {
        loadAndRenderTags(TM_processId);
    }
});