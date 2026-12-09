# Extensão Processo Digital - Praia Grande: Documentação de Arquitetura

**Data da Análise:** 2026-12-08  
**Versão da Extensão:** Manifest V3  
**Analista:** Especialista em Extensões Chrome  

---

## 📐 Visão Geral

Extensão Chrome Manifest V3 para gestão de processos digitais nos sistemas municipais de Praia Grande. Integra 8+ domínios, consome API PNCP, e oferece Kanban, automações, tags e sub-kanbans por empresa.

---

## 🏗️ Arquitetura de Componentes

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        BACKGROUND.JS (Service Worker)                   │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────────┐   │
│  │  Alarms     │ │  Notifica-  │ │  PNCP Cache     │   │
│  │  (3 jobs)   │ │  ções       │ │  (6h/30d TTL)   │   │
│  └─────────────┘ └─────────────┘ └─────────────────┘   │
│         │               │                │              │
│         └───────────────┴────────────────┘              │
│                              │                                          │
│                    chrome.runtime.sendMessage                           │
│                              │                                          │
└──────────────────────────────┼──────────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         CONTENT SCRIPTS (8 domínios)                    │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐   │
│  │ content.js   │ │ content_     │ │ content_     │ │ content_     │   │
│  │ (principal)  │ │ assinador.js │ │ contrato.js  │ │ audesp.js    │   │
│  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘   │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐   │
│  │ content_     │ │ content_     │ │ inject_      │ │ content_     │   │
│  │ intra.js     │ │ sead.js      │ │ novo_contrato│ │ siam.js      │   │
│  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘   │
└──────────────────────────────┬──────────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         PÁGINAS HTML/JS (UI)                            │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│  │ kanban.  │ │ settings.│ │ tagMan-  │ │ lista_   │ │ kanban_  │     │
│  │ html/js  │ │ html/js  │ │ ager.    │ │ assinador│ │ processo │     │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘     │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐                  │
│  │ popup.   │ │ backup_  │ │ quick-   │ │ kanban-  │                  │
│  │ html/js  │ │ manager  │ │ tags-    │ │ automati-│                  │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘                  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 💾 Esquema de Armazenamento (chrome.storage.local)

| Chave | Tipo | Descrição |
|-------|------|-----------|
| `processTags` | Object | Tags aplicadas por processo `{tagInstanceId: {name, color, processNumber, isBoardTag}}` |
| `processData` | Object | Dados do Kanban principal `{processId: {board, dueDate, description, history[], enteredBoardAt, lastMove, subKanbanStats}}` |
| `predefinedTags` | Array | Tags rápidas globais `[{name, color, order, showOnBoard, showInAdvancedMenu}]` |
| `subKanbanData` | Object | Sub-kanbans por processo `{processId: {empresaId: {ata, nomeAbreviado, nomeCompleto, cnpj, email, status, dataAssinatura, assinaturaAjuste, assinaturaTCN, description}}}` |
| `mapeamentoPastasProcessos` | Object | Mapeamento pasta→processos com prioridade (monitoradas primeiro) |
| `pastasMonitoradas` | Array | IDs de pastas monitoradas |
| `dadosPessoais` | Object | Perfil do usuário (nome, CPF, cargo, secretaria) |
| `userSettings` | Object | `{sortHomepage, sortFolders, showTags, menuType, darkMode, showBoard}` |
| `kanbanRules` | Array | Regras de automação (onMove/onCheck → actions) |
| `pncp_extension_cache_v1` | Object | Cache PNCP `{pregoes, detalhes, cnpjs}` com timestamps |

---

## 🔄 Fluxos de Dados Principais

### 1. Tag System (Popup → Content → Storage)
```
popup.js:saveTag() 
  → chrome.storage.local.set({processTags}) 
  → chrome.tabs.sendMessage(activeTab, 'addTagToProcess') 
  → content.js:applyTagToPage() 
  → chrome.runtime.sendMessage('tagAddedOrUpdated') 
  → popup/kanban/tagManager refrescam
```

### 2. Kanban Drag-Drop → Automações
```
kanban.js:SortableJS.onEnd 
  → updateTagOnBoardChange() 
  → AutomationEngine.runOnMoveRules() 
  → AutomationEngine.runStateRules() (vencimento, estagnação, movimentação, ordenação)
  → applyBoardSorting()/applyBoardVisibility()
  → chrome.storage.local.set({processData})
  → storage.onChanged → auto-refresh (debounced)
```

### 3. Monitoramento de Assinaturas (Background → Notifications)
```
background.js:alarms.monitorAssinaturas (3min)
  → verificarProcessosMonitorados() 
  → fetch(assinadorAPI) 
  → criarNotificacao(requireInteraction=true) 
  → notification.onClicked → open URL + stopMonitoring(processId)
  → notification.onClosed → cleanup
```


### 5. PNCP Integration (Background + Tools)
```
background.js:alarms.pncpAutoCache (6h) 
  → preCarregarPNCPBackground() 
  → pncp-service.js:obterPregoesPorAno(anoAtual, anoAnterior)
  → Cache dual: Map (memória) + chrome.storage.local (persistente)
  → TTL: 6h ano atual, 30d histórico
```

---

## 🎯 Funcionalidades por Domínio

| Domínio | Content Script | Funcionalidades |
|---------|----------------|-----------------|
| `processodigital.praiagrande.sp.gov.br` | content.js | Tags, Kanban, ordenação pastas, auto-seleção tipo doc (310+), tramitação, menu flutuante |
| `assinadordigitalexterno.praiagrande.sp.gov.br` | content_assinador.js | Batch upload PDF, IndexedDB cache (10k), verificação assinaturas, lista_assinador.html |
| `intra.pg` | content_intra.js | Redirect preferido para lista_assinador (always/test/later 24h) |
| `prefeitura.praiagrande.sp.gov.br` (MGC) | content_contrato.js + inject_novo_contrato.js | Sidebar secretarias (35), PDF empenho, gestores, responsáveis, form interception |
| `audesp.tce.sp.gov.br` | content_audesp.js | Autocomplete secretarias/contratados, sidebar contratos, PDF empenho, field mapping |
| `pncp.gov.br` | tools/pncp/* | Consulta pregões, itens, fornecedores, atas, contratos, arquivos |
| `brasilapi.com.br`, `receitaws.com.br` | pncp-service.js:consulta.js | CNPJ lookup fallback |
| `10.1.0.100:88` (SEAD/InfoPath) | content_sead.js | Preenchimento automático formulários (waitField, dropdowns, checkboxes) |

---

## ⚙️ Sistemas Técnicos-Chave

### Auto-Seleção de Tipo Documental (content.js: 310+ tipos)
```javascript
// Prioridade: ATA → COTA → TCN → DOM/DOU/DOE → AF/CF → RG/CPF/CNH → RELATORIO → AUDESP → longest match
forceSelectChange() → inicializarAutoSelecao(MutationObserver + 500ms polling)
```

### Mapeamento de Pastas com Priority Queue
```javascript
extrairEstruturaPastas() → mapearProcessosDasPastas() 
  → consultarPastaDoProcesso(processId) // monitoradas primeiro
  → atualizarBadgesPastas() // bg-warning para novos itens
```

### AutomationEngine (kanban-automations.js)
```javascript
// Triggers: onMove (drag-drop), onCheck (periódico)
// Conditions: isOverdue, dueInDays, stagnantDays  
// Actions: moveBoard, setDueDate, cardAlert, notifyToast, sortBoard, hideWhenEmpty
// Business days calc, visual alerts, toast notifications
```

### Theme System (theme.js)
```javascript
THEMES: {light, dark} color palettes
applyGlobalTheme() → massive CSS injection per page
kanban.html: color pickers para boardScale, modalScale, showTaskProgress, showModalCompanies
```

### Backup Multi-Storage v3.0 (backup_manager.js)
```javascript
Scans: chrome.storage.local, chrome.storage.sync, localStorage, sessionStorage, Cache API
buildBackupPayload() → structured export with metadata
importFromFile() → restores to appropriate backends
```

---

## 📊 Métricas do Projeto

| Métrica | Valor |
|---------|-------|
| **Arquivos JS principais** | 15+ |
| **Linhas de código (estimado)** | ~15.000+ |
| **Content scripts** | 8 domínios, 14 configs no manifest |
| **Tipos documentais** | 310+ códigos/nomes |
| **Secretarias mapeadas** | 35 |
| **Alarmes background** | 3 (cleanup 24h, monitor 3min, PNCP 6h) |
| **Máx. processos monitorados** | 20 |
| **Retenção tags** | 40 dias |
| **Cache PNCP** | 6h (atual) / 30d (histórico) |
| **IndexedDB assinador** | 10k itens |

---

## 🔗 Pontos de Integração Externa

1. **PNCP API** - `pncp.gov.br/api/consulta/v1` + `pncp.gov.br/api/pncp/v1`
2. **BrasilAPI / ReceitaWS** - Fallback CNPJ lookup
3. **MGC (prefeitura.praiagrande)** - `oManipulador_*` objects para automação
4. **AUDESP TCE** - Formulários contratos/aditamentos
5. **SEAD/InfoPath** - Campos `originalid` para preenchimento
6. **Assinador Digital Externo** - API assinaturas + batch upload

---

## 🎨 UI Libraries
- **Bootstrap 5** - Layout, modais, offcanvas, switches
- **FontAwesome 7** - Ícones
- **SweetAlert2** - Todos modals/toasts/confirmações
- **SortableJS** - Drag-drop Kanban + sub-kanban
- **XLSX (SheetJS)** - Import/Export Excel
- **pdfjsLib** - Extração texto PDF (empenhos)

---

## 🚀 Próximos Passos Sugeridos

Como especialista, identifiquei oportunidades de melhoria:

1. **Modularização** - Extrair `content.js` (4254 linhas) em módulos: `tagSystem.js`, `folderMapping.js`, `documentAutoSelect.js`, `kanbanIntegration.js`
2. **TypeScript** - Adicionar tipagem para `processTags`, `processData`, `subKanbanData`, `kanbanRules`
3. **Testes** - Jest + Puppeteer para fluxos críticos (tag save, kanban drag, PNCP fetch)
4. **Error Boundaries** - Try/catch consistente + Sentry/logging centralizado
5. **Performance** - Virtual scrolling no Kanban, debounce mais agressivo em MutationObservers
6. **Manifest V3 Compliance** - Verificar `host_permissions` vs `permissions`, CSP para eval/inline scripts

---

## 📁 Arquivos Principais do Projeto

```
├── manifest.json                 # Manifest V3 config
├── background.js                 # Service worker (803 linhas)
├── content.js                    # Content script principal (4254 linhas)
├── kanban.js                     # Kanban board (2270 linhas)
├── kanban_processo.js            # Sub-kanban empresas
├── kanban_processo.html          # Sub-kanban HTML
├── popup.js                      # Popup quick tags
├── settings.js                   # Página configurações
├── tagManager.js                 # Gerenciador tags dedicado
├── lista_assinador.js            # Lista assinador com IndexedDB
├── theme.js                      # Sistema de temas
├── quick-tags-manager.js         # Componente tags rápidas unificado
├── kanban-automations.js         # AutomationEngine
├── backup_manager.js             # Backup multi-storage v3.0
├── secretarias.js                # Mapeamento 35 secretarias
├── content_assinador.js          # Assinador digital externo
├── content_contrato.js           # MGC contratos
├── content_audesp.js             # AUDESP TCE
├── content_intra.js              # Intra redirect
├── content_sead.js               # SEAD/InfoPath
├── inject_novo_contrato.js       # MGC automação helpers
├── kanban-settings-hub.js        # Hub configurações kanban
└── tools/pncp/
    ├── pncp-service.js           # Cliente PNCP API completo
    ├── consulta.js               # CNPJ lookup
    ├── background.js             # PNCP background alarms
    ├── tabela.js                 # UI tabela
    └── index.js                  # UI principal
```