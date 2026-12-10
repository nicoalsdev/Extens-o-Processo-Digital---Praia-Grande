(() => {
  "use strict";

  const el = (id) => document.getElementById(id);
  const files = { A: null, B: null };
  let extracted = { A: "", B: "" };

  const fileInputs = { A: el("fileA"), B: el("fileB") };

  function setStatus(message, isError = false) {
    const statusEl = el("status");
    statusEl.textContent = message;
    statusEl.classList.toggle("text-danger", isError);
    statusEl.classList.toggle("fw-semibold", isError);
    statusEl.classList.toggle("text-secondary", !isError);
  }

  function updateReady() {
    el("compareBtn").disabled = !(files.A && files.B);
  }

  function showFile(side, file) {
    files[side] = file || null;
    const card = fileInputs[side].closest(".upload-card");
    card.classList.toggle("border-primary", Boolean(file));

    el("name" + side).textContent = file
      ? `${file.name} · ${formatBytes(file.size)}`
      : "Clique aqui ou arraste um arquivo .docx";

    el("label" + side).textContent = file
      ? "Documento selecionado"
      : (side === "A" ? "Selecionar documento original" : "Selecionar documento atualizado");

    updateReady();
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function acceptFile(side, file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setStatus("Formato inválido. Selecione um arquivo .docx.", true);
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setStatus("O arquivo ultrapassa o limite de 40 MB.", true);
      return;
    }
    showFile(side, file);
    setStatus("Arquivos selecionados. Clique em “Comparar documentos”.");
  }

  Object.entries(fileInputs).forEach(([side, input]) => {
    input.addEventListener("change", () => acceptFile(side, input.files[0]));
    const card = input.closest(".upload-card");
    ["dragenter", "dragover"].forEach(evt => card.addEventListener(evt, e => {
      e.preventDefault();
      card.classList.add("dragover");
    }));
    ["dragleave", "drop"].forEach(evt => card.addEventListener(evt, e => {
      e.preventDefault();
      card.classList.remove("dragover");
    }));
    card.addEventListener("drop", e => acceptFile(side, e.dataTransfer.files[0]));
  });

  async function extractText(file) {
    if (!window.mammoth) {
      throw new Error("A biblioteca de leitura Word não carregou. Verifique sua conexão e atualize a página.");
    }
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value || "";
  }

  function paragraphs(text) {
    return text
      .replace(/\r\n?/g, "\n")
      .split(/\n+/)
      .map(p => p.trim())
      .filter(Boolean);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
  }

  function normalizeText(str) {
    return str.replace(/\s+/g, " ").trim();
  }

  function inlineDiff(oldText, newText) {
    if (!window.Diff) return { oldHtml: escapeHtml(oldText), newHtml: escapeHtml(newText) };
    const parts = Diff.diffWordsWithSpace(oldText, newText);
    let oldHtml = "", newHtml = "";
    for (const part of parts) {
      const safe = escapeHtml(part.value);
      if (part.added) newHtml += `<ins>${safe}</ins>`;
      else if (part.removed) oldHtml += `<del>${safe}</del>`;
      else { oldHtml += safe; newHtml += safe; }
    }
    return { oldHtml, newHtml };
  }

  function makeCell(content, className, label) {
    const col = document.createElement("div");
    col.className = "col-md-6";

    const cell = document.createElement("div");
    cell.className = `diff-cell h-100 p-3 border rounded-3 bg-white ${className}`;

    if (label) {
      const tag = document.createElement("span");
      tag.className = "row-label d-block mb-1 text-uppercase fw-bold text-secondary";
      tag.style.fontSize = "0.65rem";
      tag.style.letterSpacing = "0.08em";
      tag.textContent = label;
      cell.appendChild(tag);
    }

    const body = document.createElement("div");
    body.innerHTML = content || "&nbsp;";
    cell.appendChild(body);
    col.appendChild(cell);

    return col;
  }

  function addRow(oldHtml, newHtml, oldClass, newClass, labelA, labelB) {
    const row = document.createElement("div");
    row.className = "row g-2 g-md-3 pb-2 pb-md-0 border-bottom border-md-0";
    row.append(
      makeCell(oldHtml, oldClass, labelA),
      makeCell(newHtml, newClass, labelB)
    );
    el("comparison").appendChild(row);
  }

  function renderComparison(oldText, newText) {
    const oldParts = paragraphs(oldText);
    const newParts = paragraphs(newText);
    const changes = Diff.diffArrays(oldParts, newParts);
    const container = el("comparison");
    container.innerHTML = "";

    // 1. Mapeia todos os itens removidos e adicionados com seus índices globais
    // para identificar parágrafos idênticos que apenas mudaram de posição.
    const removedPool = new Map();
    const addedPool = new Map();
    let idxA = 0, idxB = 0;

    changes.forEach((part, blockIdx) => {
      if (!part.added && !part.removed) {
        idxA += part.value.length;
        idxB += part.value.length;
      } else if (part.removed) {
        part.value.forEach((text, offset) => {
          const norm = normalizeText(text);
          if (!removedPool.has(norm)) removedPool.set(norm, []);
          removedPool.get(norm).push({ text, posA: idxA + offset + 1, blockIdx, offset, movedTo: null });
        });
        idxA += part.value.length;
      } else if (part.added) {
        part.value.forEach((text, offset) => {
          const norm = normalizeText(text);
          if (!addedPool.has(norm)) addedPool.set(norm, []);
          addedPool.get(norm).push({ text, posB: idxB + offset + 1, blockIdx, offset, movedFrom: null });
        });
        idxB += part.value.length;
      }
    });

    // Pareia ocorrências idênticas entre o que saiu de uma posição e entrou em outra
    const movedMapA = new Map();
    const movedMapB = new Map();

    for (const [norm, remItems] of removedPool.entries()) {
      const addItems = addedPool.get(norm);
      if (addItems && addItems.length > 0) {
        const pairs = Math.min(remItems.length, addItems.length);
        for (let k = 0; k < pairs; k++) {
          movedMapA.set(`${remItems[k].blockIdx}:${remItems[k].offset}`, addItems[k].posB);
          movedMapB.set(`${addItems[k].blockIdx}:${addItems[k].offset}`, remItems[k].posA);
        }
      }
    }

    // 2. Renderiza os blocos
    let added = 0, removed = 0, same = 0, changed = 0, moved = 0;
    let i = 0;

    while (i < changes.length) {
      const part = changes[i];

      if (!part.added && !part.removed) {
        for (const p of part.value) {
          addRow(escapeHtml(p), escapeHtml(p), "same", "same", "", "");
          same++;
        }
        i++;
        continue;
      }

      const removedBlock = [];
      const addedBlock = [];

      while (i < changes.length && (changes[i].removed || changes[i].added)) {
        const currentBlockIdx = i;
        if (changes[i].removed) {
          changes[i].value.forEach((text, offset) => {
            const movedTo = movedMapA.get(`${currentBlockIdx}:${offset}`) || null;
            removedBlock.push({ text, movedTo });
          });
        }
        if (changes[i].added) {
          changes[i].value.forEach((text, offset) => {
            const movedFrom = movedMapB.get(`${currentBlockIdx}:${offset}`) || null;
            addedBlock.push({ text, movedFrom });
          });
        }
        i++;
      }

      // Primeiro renderiza os itens que foram apenas movidos (em amarelo)
      const pureRemoved = [];
      const pureAdded = [];

      for (const item of removedBlock) {
        if (item.movedTo !== null) {
          addRow(
            `<mark class="moved-text">${escapeHtml(item.text)}</mark>`,
            "",
            "moved",
            "empty",
            `Movido para o parágrafo #${item.movedTo}`,
            ""
          );
          moved++;
        } else {
          pureRemoved.push(item.text);
        }
      }

      for (const item of addedBlock) {
        if (item.movedFrom !== null) {
          addRow(
            "",
            `<mark class="moved-text">${escapeHtml(item.text)}</mark>`,
            "empty",
            "moved",
            "",
            `Movido do parágrafo #${item.movedFrom}`
          );
        } else {
          pureAdded.push(item.text);
        }
      }

      // Depois pareia os realmente modificados (vermelho vs verde)
      const paired = Math.min(pureRemoved.length, pureAdded.length);
      for (let j = 0; j < paired; j++) {
        const diff = inlineDiff(pureRemoved[j], pureAdded[j]);
        addRow(diff.oldHtml, diff.newHtml, "removed", "added", "Texto anterior", "Texto novo");
        changed++;
      }
      for (let j = paired; j < pureRemoved.length; j++) {
        addRow(escapeHtml(pureRemoved[j]), "", "removed", "empty", "Removido", "");
        removed++;
      }
      for (let j = paired; j < pureAdded.length; j++) {
        addRow("", escapeHtml(pureAdded[j]), "empty", "added", "", "Adicionado");
        added++;
      }
    }

    const hasDifferences = changes.some(p => p.added || p.removed);

    el("countChanged").textContent = changed;
    el("countMoved").textContent = moved;
    el("countAdded").textContent = added;
    el("countRemoved").textContent = removed;
    el("countSame").textContent = same;

    el("emptyState").classList.toggle("d-none", hasDifferences);
    el("comparison").classList.toggle("d-none", !hasDifferences);
    el("results").classList.remove("d-none");
  }

  el("compareBtn").addEventListener("click", async () => {
    if (!files.A || !files.B) return;
    if (!window.Diff) {
      setStatus("A biblioteca de comparação não carregou. Verifique a conexão e atualize a página.", true);
      return;
    }
    el("compareBtn").disabled = true;
    el("results").classList.add("d-none");
    setStatus("Lendo os documentos...");
    try {
      const [textA, textB] = await Promise.all([extractText(files.A), extractText(files.B)]);
      extracted = { A: textA, B: textB };
      el("headingA").textContent = files.A.name;
      el("headingB").textContent = files.B.name;
      if (!textA.trim() && !textB.trim()) {
        setStatus("Não foi possível encontrar texto nos documentos.", true);
        return;
      }
      renderComparison(textA, textB);
      setStatus("Comparação concluída.");
      el("results").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      console.error(error);
      setStatus(error.message || "Ocorreu um erro ao comparar os arquivos.", true);
    } finally {
      updateReady();
    }
  });

  el("clearBtn").addEventListener("click", () => {
    files.A = files.B = null;
    fileInputs.A.value = fileInputs.B.value = "";
    showFile("A", null);
    showFile("B", null);
    el("results").classList.add("d-none");
    el("comparison").innerHTML = "";
    setStatus("Selecione os dois arquivos para começar.");
  });
})();