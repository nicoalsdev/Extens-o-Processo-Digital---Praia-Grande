// assinador-sync.js
// Módulo compartilhado entre kanban.js, kanban_processo.js e kanban-automations.js

const AssinadorSync = {
    normalizarNomeAssinante(str) {
        return (str || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toUpperCase()
            .trim();
    },

    obterNomesInternosPrefeitura() {
        const internos = new Set([
            "ALBERTO PEREIRA MOURAO",
            "SORAIA MOURAO MILAN"
        ]);

        if (typeof secretarias !== "undefined" && Array.isArray(secretarias)) {
            for (const sec of secretarias) {
                if (sec?.nome) {
                    internos.add(this.normalizarNomeAssinante(sec.nome));
                }
            }
        }
        return internos;
    },

    async consultarAssinaturasDocumento(idAssinador) {
        if (!idAssinador) return [];
        const url = `https://assinadordigitalexterno.praiagrande.sp.gov.br/sign/pades/signers/${idAssinador}`;
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000);
            const res = await fetch(url, {
                method: "GET",
                credentials: "include",
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            if (!res.ok) return [];
            const data = await res.json();
            return Array.isArray(data) ? data : [];
        } catch (e) {
            if (e.name !== "AbortError") {
                console.warn(`[AssinadorSync] Falha ao consultar (${idAssinador}):`, e);
            }
            return [];
        }
    },

    verificarAssinaturaEmpresa(assinaturas, empresa) {
        if (!Array.isArray(assinaturas) || assinaturas.length === 0) {
            return { assinou: false, dataMaisRecente: null };
        }

        const rep1 = this.normalizarNomeAssinante(empresa.representante1);
        const rep2 = this.normalizarNomeAssinante(empresa.representante2);
        const repsCadastrados = [rep1, rep2].filter(Boolean);
        const nomesPrefeitura = this.obterNomesInternosPrefeitura();

        const assinaturasEmpresa = assinaturas.filter(a => {
            const nome = this.normalizarNomeAssinante(a.responsavel);
            if (!nome) return false;
            if (nomesPrefeitura.has(nome)) return false;

            if (repsCadastrados.length > 0) {
                return repsCadastrados.some(rep => nome.includes(rep) || rep.includes(nome));
            }
            return true;
        });

        if (assinaturasEmpresa.length === 0) {
            return { assinou: false, dataMaisRecente: null };
        }

        let maiorTimestamp = 0;
        for (const a of assinaturasEmpresa) {
            const rawData = a.dataHora || a.data || a.created || a.dataAssinatura || a.Data || a.signedAt;
            if (rawData) {
                const dt = new Date(rawData);
                if (!isNaN(dt.getTime()) && dt.getTime() > maiorTimestamp) {
                    maiorTimestamp = dt.getTime();
                }
            }
        }

        const dataFormatada = maiorTimestamp > 0
            ? new Date(maiorTimestamp).toLocaleDateString("pt-BR")
            : new Date().toLocaleDateString("pt-BR");

        return { assinou: true, dataMaisRecente: dataFormatada };
    },

    /**
     * Sincroniza as empresas de UM processo específico.
     * Não altera o storage diretamente aqui para facilitar uso em lote.
     */
    async syncProcesso(empresasObj) {
        const empresas = Object.values(empresasObj || {});
        let houveAlteracao = false;
        let totalAtualizados = 0;
        const empresasAtualizadas = [];

        for (const emp of empresas) {
            const docPrincipal = emp.assinadorDocs?.principal;
            const docTCN = emp.assinadorDocs?.anexoTCN;

            if (!docPrincipal?.idAssinador && !docTCN?.idAssinador) continue;
            if (emp.status === "NaoAssinara") continue;

            let mudouEstaEmpresa = false;
            let dataAssinaturaEncontrada = emp.dataAssinatura || "";

            // 1. Termo Principal
            if (docPrincipal?.idAssinador) {
                const assinaturasPrin = await this.consultarAssinaturasDocumento(docPrincipal.idAssinador);
                const checkPrin = this.verificarAssinaturaEmpresa(assinaturasPrin, emp);

                if (checkPrin.assinou) {
                    if (!emp.assinaturaAjuste) {
                        emp.assinaturaAjuste = true;
                        emp.assinadorDocs.principal.assinadoDigital = true;
                        mudouEstaEmpresa = true;
                    }
                    if (checkPrin.dataMaisRecente && dataAssinaturaEncontrada !== checkPrin.dataMaisRecente) {
                        dataAssinaturaEncontrada = checkPrin.dataMaisRecente;
                    }
                }
            }

            // 2. Anexo TCN
            if (docTCN?.idAssinador) {
                const assinaturasTCN = await this.consultarAssinaturasDocumento(docTCN.idAssinador);
                const checkTCN = this.verificarAssinaturaEmpresa(assinaturasTCN, emp);

                if (checkTCN.assinou) {
                    if (!emp.assinaturaTCN) {
                        emp.assinaturaTCN = true;
                        emp.assinadorDocs.anexoTCN.assinadoDigital = true;
                        mudouEstaEmpresa = true;
                    }
                    if (!dataAssinaturaEncontrada && checkTCN.dataMaisRecente) {
                        dataAssinaturaEncontrada = checkTCN.dataMaisRecente;
                    }
                }
            }

            // 3. Atualiza status conforme estado real dos arquivos
            const temDoisArquivos = !!(docPrincipal?.idAssinador && docTCN?.idAssinador);
            const assinouOsDois = temDoisArquivos && !!emp.assinaturaAjuste && !!emp.assinaturaTCN;
            const assinouPeloMenosUm = !!emp.assinaturaAjuste || !!emp.assinaturaTCN;

            const statusAnterior = emp.status || "Pendente";
            let novoStatus = statusAnterior;

            if (assinouOsDois) {
                novoStatus = "Assinada";
            } else if (assinouPeloMenosUm) {
                novoStatus = "Convocada";
            }

            if (novoStatus !== statusAnterior) {
                emp.status = novoStatus;
                mudouEstaEmpresa = true;
            }

            if (assinouPeloMenosUm && dataAssinaturaEncontrada && emp.dataAssinatura !== dataAssinaturaEncontrada) {
                emp.dataAssinatura = dataAssinaturaEncontrada;
                mudouEstaEmpresa = true;
            }

            if (mudouEstaEmpresa) {
                houveAlteracao = true;
                totalAtualizados++;
                empresasAtualizadas.push(emp.nomeAbreviado || emp.ata || emp.id);
            }
        }

        // Calcula se todas as empresas ativas (exceto NaoAssinara) estão assinadas
        const ativas = empresas.filter(e => e.status !== "NaoAssinara");
        const todasAssinadas = ativas.length > 0 && ativas.every(e => e.status === "Assinada");

        return {
            houveAlteracao,
            totalAtualizados,
            empresasAtualizadas,
            todasAssinadas,
            totalEmpresas: ativas.length,
            totalAssinadas: ativas.filter(e => e.status === "Assinada").length
        };
    },

    /**
     * Sincroniza todos os processos que possuem subKanbanData no Kanban principal.
     * Salva direto via ConvocacaoBridge/chrome.storage.local apenas o que mudou.
     */
    async syncTodosProcessosKanban() {
        const allSub = await ConvocacaoBridge.getSubKanbanData();
        const processIds = Object.keys(allSub || {});
        if (processIds.length === 0) {
            return { mudouAlgum: false, detalhes: [] };
        }

        let mudouAlgum = false;
        const detalhes = [];

        for (const processId of processIds) {
            const empresasObj = allSub[processId];
            if (!empresasObj || Object.keys(empresasObj).length === 0) continue;

            const resultado = await this.syncProcesso(empresasObj);
            if (resultado.houveAlteracao) {
                await ConvocacaoBridge.setSubKanbanData(processId, empresasObj);
                mudouAlgum = true;
                detalhes.push({ processId, ...resultado });
            }
        }

        return { mudouAlgum, detalhes };
    }
};