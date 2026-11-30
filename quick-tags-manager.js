// quick-tags-manager.js
(function () {
  const STORAGE_KEY = 'predefinedTags';

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"'/]/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '/': '&#47;'
    }[c]));
  }

  function sortTags(tags) {
    return [...tags].sort((a, b) => {
      const orderA = typeof a.order === 'number' ? a.order : 999;
      const orderB = typeof b.order === 'number' ? b.order : 999;
      return orderA - orderB;
    });
  }

  function injectStyles() {
    if (document.getElementById('qtm-styles')) return;

    const style = document.createElement('style');
    style.id = 'qtm-styles';
    style.textContent = `
      .qtm-creator-bar {
        display: flex;
        align-items: center;
        border: 1px solid #ced4da;
        border-radius: 8px;
        padding: 4px 6px;
        transition: border-color 0.2s, box-shadow 0.2s;
      }
      .qtm-creator-bar:focus-within {
        border-color: #0d6efd;
        box-shadow: 0 0 0 0.2rem rgba(13, 110, 253, 0.15);
      }
      .qtm-color-input {
        -webkit-appearance: none;
        appearance: none;
        width: 28px;
        height: 28px;
        border: none;
        background: transparent;
        cursor: pointer;
        padding: 0;
        flex-shrink: 0;
      }
      .qtm-color-input::-webkit-color-swatch-wrapper { padding: 2px; }
      .qtm-color-input::-webkit-color-swatch {
        border: 1px solid rgba(0,0,0,0.15);
        border-radius: 6px;
      }
      .qtm-name-input {
        border: none;
        flex: 1;
        padding: 5px 10px;
        font-size: 0.9rem;
        outline: none;
        min-width: 0;
      }
      .qtm-list {
        list-style: none;
        padding: 0 2px 0 0;
        margin: 0;
        overflow-y: auto;
      }
      .qtm-list::-webkit-scrollbar { width: 6px; }
      .qtm-list::-webkit-scrollbar-thumb {
        background: #cbd5e1;
        border-radius: 4px;
      }
      .qtm-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        border: 1px solid #dee2e6;
        border-radius: 8px;
        padding: 7px 10px;
        margin-bottom: 6px;
        gap: 8px;
        transition: background-color 0.15s, border-color 0.15s, opacity 0.15s;
        user-select: none;
      }
      .qtm-row:hover {
        border-color: #adb5bd;
      }
      .qtm-row.qtm-dragging {
        opacity: 0.4;
        border: 1px dashed #0d6efd !important;
        background-color: #e7f1ff !important;
      }
      .qtm-drag-handle {
        color: #adb5bd;
        cursor: grab;
        padding: 4px 8px 4px 2px;
        font-size: 0.95rem;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
      }
      .qtm-drag-handle:hover { color: #495057; }
      .qtm-drag-handle:active { cursor: grabbing; }
      .qtm-dot-edit {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        flex-shrink: 0;
        cursor: pointer;
        border: 1px solid rgba(0, 0, 0, 0.2);
        transition: transform 0.15s;
      }
      .qtm-dot-edit:hover { transform: scale(1.2); }
      .qtm-label {
        font-size: 0.82rem;
        font-weight: 600;
        letter-spacing: 0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .qtm-pills {
        display: flex;
        gap: 5px;
        align-items: center;
        flex-shrink: 0;
      }
      .qtm-pill { margin: 0; }
      .qtm-pill input { display: none; }
      .qtm-pill span {
        display: inline-flex;
        align-items: center;
        font-size: 0.72rem;
        font-weight: 600;
        padding: 3px 9px;
        border-radius: 999px;
        color: #6c757d;
        border: 1px solid transparent;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .qtm-pill input:checked + span {
        background-color: rgba(13, 110, 253, 0.12);
        color: #0d6efd;
        border-color: rgba(13, 110, 253, 0.35);
      }
      .qtm-btn-delete {
        background: transparent;
        border: none;
        color: #adb5bd;
        padding: 4px 6px;
        border-radius: 6px;
        cursor: pointer;
        flex-shrink: 0;
        transition: all 0.15s;
      }
      .qtm-btn-delete:hover {
        background-color: rgba(220, 53, 69, 0.12);
        color: #dc3545;
      }
    `;
    document.head.appendChild(style);
  }

  function notifyToast(icon, title) {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon,
        title,
        showConfirmButton: false,
        timer: 2200
      });
    }
  }

  function broadcastUpdate() {
    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.sendMessage({ action: 'predefinedTagsUpdated' }).catch(() => {});
      chrome.tabs?.query({}, (tabs) => {
        tabs.forEach(tab => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { action: 'settingsUpdated' }).catch(() => {});
          }
        });
      });
    }
  }

  function getDragAfterElement(container, y) {
    const items = [...container.querySelectorAll('li.qtm-row:not(.qtm-dragging)')];
    return items.reduce((closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      }
      return closest;
    }, { offset: Number.NEGATIVE_INFINITY }).element;
  }

  window.initQuickTagsManager = function (containerId, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    injectStyles();

    const maxHeight = options.maxHeight || '340px';
    const onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : () => {};
    let draggedRow = null;
    let canDrag = false;

    container.classList.add('bg-light', 'text-dark');
    container.innerHTML = `
      <form class="qtm-creator-bar bg-light text-dark mb-3" data-qtm-form>
        <input type="color" class="qtm-color-input" data-qtm-color value="#0d6efd" title="Escolher cor da tag">
        <input type="text" class="qtm-name-input bg-light text-dark" data-qtm-name placeholder="Nova tag (ex: URGENTE)..." autocomplete="off">
        <button type="submit" class="btn btn-primary btn-sm px-3 fw-medium" title="Adicionar Tag">
          <i class="fa-solid fa-plus me-1"></i> Criar
        </button>
      </form>

      <div class="d-flex justify-content-between align-items-center px-1 mb-2">
        <small class="text-secondary" style="font-size: 0.74rem;">
          <i class="fa-solid fa-grip-vertical me-1"></i> Arraste pelo ícone para ordenar • Clique na cor para editar
        </small>
        <small class="text-secondary" style="font-size: 0.74rem;">Exibir em:</small>
      </div>

      <ul class="qtm-list" data-qtm-list style="max-height: ${maxHeight};"></ul>
      <p class="text-secondary text-center small my-3" data-qtm-empty style="display: none;">
        Nenhuma tag rápida definida.
      </p>
    `;

    const form = container.querySelector('[data-qtm-form]');
    const nameInput = container.querySelector('[data-qtm-name]');
    const colorInput = container.querySelector('[data-qtm-color]');
    const listEl = container.querySelector('[data-qtm-list]');
    const emptyEl = container.querySelector('[data-qtm-empty]');

    const getTags = () => new Promise(resolve => {
      chrome.storage.local.get(STORAGE_KEY, data => resolve(data[STORAGE_KEY] || []));
    });

    const saveTags = async (tags, triggerBoardReload = false) => {
      await new Promise(resolve => chrome.storage.local.set({ [STORAGE_KEY]: tags }, resolve));
      broadcastUpdate();
      if (triggerBoardReload) await onUpdate();
    };

    // Eventos nativos de Drag-and-Drop na lista
    listEl.addEventListener('mousedown', (e) => {
      canDrag = Boolean(e.target.closest('.qtm-drag-handle'));
    });

    listEl.addEventListener('mouseup', () => {
      canDrag = false;
    });

    listEl.addEventListener('dragstart', (e) => {
      const row = e.target.closest('li.qtm-row');
      if (!row || !canDrag) {
        e.preventDefault();
        return;
      }
      draggedRow = row;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', row.dataset.name);
      requestAnimationFrame(() => row.classList.add('qtm-dragging'));
    });

    listEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!draggedRow) return;
      const afterElement = getDragAfterElement(listEl, e.clientY);
      if (afterElement == null) {
        listEl.appendChild(draggedRow);
      } else {
        listEl.insertBefore(draggedRow, afterElement);
      }
    });

    listEl.addEventListener('dragend', async () => {
      if (!draggedRow) return;
      draggedRow.classList.remove('qtm-dragging');
      draggedRow = null;
      canDrag = false;

      const current = await getTags();
      const rows = [...listEl.querySelectorAll('li.qtm-row')];
      rows.forEach((row, index) => {
        const target = current.find(t => t.name === row.dataset.name);
        if (target) target.order = index;
      });
      await saveTags(current, true);
    });

    async function render() {
      const tags = await getTags();
      listEl.innerHTML = '';

      if (!tags.length) {
        emptyEl.style.display = 'block';
        listEl.style.display = 'none';
        return;
      }

      emptyEl.style.display = 'none';
      listEl.style.display = 'block';

      const sorted = sortTags(tags);

      sorted.forEach((tag, idx) => {
        if (typeof tag.showOnBoard !== 'boolean') tag.showOnBoard = true;
        if (typeof tag.showInAdvancedMenu !== 'boolean') tag.showInAdvancedMenu = true;
        if (typeof tag.order !== 'number') tag.order = idx;

        const li = document.createElement('li');
        li.className = 'qtm-row bg-light text-dark';
        li.dataset.name = tag.name;
        li.draggable = true;

        // Esquerda: Alça + Cor editável + Nome
        const leftDiv = document.createElement('div');
        leftDiv.className = 'd-flex align-items-center overflow-hidden flex-grow-1';

        const handle = document.createElement('span');
        handle.className = 'qtm-drag-handle';
        handle.title = 'Arrastar para reordenar';
        handle.innerHTML = '<i class="fa-solid fa-grip-vertical"></i>';

        const rowColorInput = document.createElement('input');
        rowColorInput.type = 'color';
        rowColorInput.value = tag.color || '#0d6efd';
        rowColorInput.style.display = 'none';

        const dot = document.createElement('span');
        dot.className = 'qtm-dot-edit me-2';
        dot.style.backgroundColor = escapeHtml(tag.color);
        dot.title = 'Clique para alterar a cor';
        dot.addEventListener('click', () => rowColorInput.click());

        rowColorInput.addEventListener('change', async (e) => {
          const newColor = e.target.value;
          dot.style.backgroundColor = newColor;
          const current = await getTags();
          const target = current.find(t => t.name === tag.name);
          if (target) {
            target.color = newColor;
            await saveTags(current, true);
          }
        });

        const label = document.createElement('span');
        label.className = 'qtm-label text-dark';
        label.textContent = tag.name;
        label.title = tag.name;

        leftDiv.append(handle, rowColorInput, dot, label);

        // Direita: Pills (Board / Menu) + Excluir
        const rightDiv = document.createElement('div');
        rightDiv.className = 'd-flex align-items-center gap-1 flex-shrink-0';

        const pillsDiv = document.createElement('div');
        pillsDiv.className = 'qtm-pills';

        const createPill = (text, key, checked) => {
          const lbl = document.createElement('label');
          lbl.className = 'qtm-pill';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = checked;
          cb.addEventListener('change', async (e) => {
            const current = await getTags();
            const target = current.find(t => t.name === tag.name);
            if (target) {
              target[key] = e.target.checked;
              await saveTags(current, key === 'showOnBoard');
            }
          });
          const span = document.createElement('span');
          span.textContent = text;
          lbl.append(cb, span);
          return lbl;
        };

        pillsDiv.append(
          createPill('Board', 'showOnBoard', tag.showOnBoard),
          createPill('Menu', 'showInAdvancedMenu', tag.showInAdvancedMenu)
        );

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'qtm-btn-delete';
        delBtn.title = 'Remover tag';
        delBtn.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
        delBtn.addEventListener('click', async () => {
          let confirmed = true;
          if (typeof Swal !== 'undefined') {
            const res = await Swal.fire({
              title: 'Confirmar Exclusão',
              text: `Deseja remover a tag "${tag.name}"?`,
              icon: 'warning',
              showCancelButton: true,
              confirmButtonColor: '#dc3545',
              cancelButtonColor: '#6c757d',
              confirmButtonText: 'Sim, remover',
              cancelButtonText: 'Cancelar'
            });
            confirmed = res.isConfirmed;
          }
          if (!confirmed) return;

          const current = (await getTags()).filter(t => t.name !== tag.name);
          await saveTags(current, true);
          await render();
          notifyToast('info', 'Tag removida.');
        });

        rightDiv.append(pillsDiv, delBtn);
        li.append(leftDiv, rightDiv);
        listEl.appendChild(li);
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const color = colorInput.value;

      if (!name) {
        notifyToast('warning', 'Digite o nome da tag.');
        nameInput.focus();
        return;
      }

      const current = await getTags();
      if (current.some(t => t.name.toLowerCase() === name.toLowerCase())) {
        notifyToast('warning', `A tag "${name}" já existe.`);
        return;
      }

      current.push({
        name,
        color,
        showOnBoard: true,
        showInAdvancedMenu: true,
        order: current.length
      });

      nameInput.value = '';
      colorInput.value = '#0d6efd';
      await saveTags(current, true);
      await render();
      notifyToast('success', `Tag "${name}" criada!`);
    });

    render();
    return { reload: render };
  };
})();