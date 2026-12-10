Roadmap e Sugestões de Melhorias — Kanban (Processo Digital)

Este documento consolida a análise técnica do estado atual do Kanban da extensão e reúne sugestões de melhorias e novas funcionalidades organizadas por área de impacto.

1. Ajustes Técnicos e Correções Recomendadas

Antes ou durante a implementação de novos recursos, recomenda-se corrigir alguns pontos identificados nos arquivos atuais (kanban.js e kanban-automations.js):

Listener duplicado no atalho ESC (kanban.js): O evento keydown para a tecla Escape está registrado dentro do listener global de keydown (do Ctrl + F), fazendo com que um novo listener seja criado a cada tecla pressionada. Mover o bloco para fora evita vazamento de memória e múltiplos disparos.

Função duplicada renderTagsInsideModal (kanban.js): Existem duas definições consecutivas dessa função; a segunda sobrescreve a primeira em tempo de execução. Remover a primeira mantém o código limpo.

Variável indefinida no evento saveTaskBtn (kanban.js): Caso um processo ainda não exista em processData, o código referencia oldBoard (que não existe nesse escopo). Substituir por currentTask.name || "Em análise".

Fuso horário na comparação de datas (kanban.js e kanban-automations.js): Em daysBetween e getDaysDiffFromToday, new Date("YYYY-MM-DD") é interpretado como UTC 00:00:00, o que no fuso UTC-3 pode antecipar o vencimento em 1 dia. Padronizar o parse com dateStr.split('-').map(Number) resolve o problema.

Sincronização assíncrona ao remover processo (kanban.js): No evento removeTaskBtn, transformar a limpeza de subKanbanData em Promise com await antes de chamar init() evita race conditions na renderização.

Sanitização de texto (XSS): Criar um helper escapeHtml() para sanitizar description, processNumber e nomes de empresas antes de inseri-los via innerHTML.

2. Produtividade e Fluxo Operacional

Contador de cards no cabeçalho das colunas: Exibir um badge discreto ao lado do título de cada board (ex.: Em análise (12)), com destaque visual caso haja itens vencidos naquela coluna.

Painel interativo de "Previsão de Carga": Ativar a área já calculada por computeLoadForecast() em um painel ou modal acessível pelo topo/Hub, tornando os indicadores (Hoje, Amanhã, 3 dias, Semana, Vencidos) clicáveis para filtrar os cards diretamente no quadro.

Barra de Filtros Rápidos (Quick Filters): Adicionar botões de filtro rápido no topo da tela:

Todos

🔴 Vencidos

🟡 Vence em 2 dias

⚠️ Tramitados fora do setor

🏢 Com empresas pendentes

Arquivamento de Processos: Criar uma opção de Arquivar/Concluir no modal (além do Remover), ocultando o card do quadro principal mas preservando seu histórico e sub-kanban para consultas futuras na Busca Global.

Atalhos de Prazo no Modal: Adicionar botões rápidos ao lado do campo de data (+2d úteis, +5d úteis, +15d, Limpar) para agilizar o preenchimento de prazos recorrentes.

Checklist interno rápido no Modal: Permitir criar pequenas tarefas internas dentro de um processo individual (ex.: "Conferir certidão", "Minutar despacho") sem precisar abrir o Sub-Kanban de empresas.

Modo Foco ("Meu Dia"): Permitir marcar com estrela (⭐) os processos prioritários do dia e filtrar o quadro para exibir apenas eles.

Navegação por teclado: Suporte às setas direcionais (↑, ↓, ←, →) para navegar entre cards e Enter para abrir o modal de detalhes.

3. Integração e Inteligência com o Processo Digital

Preview da última tramitação no Modal: Aproveitar a requisição já feita em /Tramite/Historico/${processId} para armazenar e exibir no modal a data/hora da última movimentação, o usuário remetente e o despacho/motivo.

Alerta de "Processo Retornou ao Setor": Detectar quando um processo que estava fora do setor (localAnterior !== meuLocal) retorna para a divisão do usuário, exibindo um badge "Retornou" e uma notificação toast.

Criação de Processos em Lote: Permitir colar múltiplos números de processo separados por quebra de linha ou vírgula no modal Novo Processo para criar vários cards simultaneamente.

Botão "Copiar Resumo" no Modal: Copiar com 1 clique uma linha formatada para a área de transferência (ex.: Processo 12345/2026 — Prazo: 15/12/2026 — Obs: ...) para uso rápido em e-mails e mensagens.

4. Visualização e Layout do Quadro

Modo de Visualização Compacto vs. Detalhado: Adicionar um seletor em Exibição & Escala para alternar entre o card completo e uma visualização compacta (apenas número do processo, borda de urgência e badge de prazo).

Colunas Recolhíveis (Collapse de Board): Permitir minimizar colunas pouco usadas para uma barra vertical estreita com o nome e o contador, otimizando o espaço horizontal.

Diferenciação visual para Processos Manuais: Exibir um ícone discreto ou estilo de borda específico para identificar rapidamente cards criados manualmente (type: "manual") em relação aos processos vinculados ao sistema.

Agrupamento / Destaque por Etiqueta ou Urgência: Opção visual para destacar ou agrupar cards por tag/prazo sem alterar a coluna original.

5. Evolução do Motor de Automações (AutomationEngine)

Gatilho "Sub-Kanban 100% Concluído": Monitorar alterações em subKanbanData e, quando todas as empresas de um processo estiverem concluídas (done === total), disparar automaticamente uma regra (ex.: mover o card para "Pronto para Tramitar" e notificar).

Gatilho "Processo Tramitado para Fora do Setor": Integrar a verificação de trâmites ao motor de regras para mover automaticamente cards encaminhados a outros setores para uma coluna de acompanhamento (ex.: "Aguardando Retorno").

Ação "Adicionar / Remover Tag": Permitir que regras apliquem ou removam etiquetas automaticamente com base em prazos ou movimentações.

Contagem de dias úteis na estagnação: Adicionar opção para que stagnantDays desconsidere finais de semana, evitando falsos alertas na segunda-feira.

6. Segurança de Dados e Relatórios

Backup e Restauração (JSON): Adicionar botões de Exportar Backup e Importar Backup na Central de Configurações salvando processData, processTags, predefinedTags, subKanbanData e kanbanRules.

Exportação de Relatório (CSV/Excel): Gerar planilhas a partir do history e dos dados atuais dos processos (número, board atual, tempo parado, prazo e status das empresas).

Notificações Nativas do Chrome (chrome.notifications): Alertar o usuário sobre vencimentos do dia ou retorno de processos mesmo quando a aba do Kanban não estiver em foco.