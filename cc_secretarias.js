const SECRETARIAS_CC = [
 { nome: "SEDUC", emails: ["seduc.compras@praiagrande.sp.gov.br", "seduc.adm@praiagrande.sp.gov.br", "seduc.compras2@praiagrande.sp.gov.br"] },
 { nome: "SESAP", emails: ["compras1saude@praiagrande.sp.gov.br", "compras.saude.pg@gmail.com", "compras.saude@praiagrande.sp.gov.br", "administracao.sesap@praiagrande.sp.gov.br", "contratossaude@praiagrande.sp.gov.br"] },
 { nome: "COMUNICAÇÃO SOCIAL", emails: ["comunicacaoadm@praiagrande.sp.gov.br"] },
 { nome: "SEPLAN", emails: ["suporte@praiagrande.so.gov.br", "seplan@praiagrande.sp.gov.br", "fibraoptica@praiagrande.sp.gov.br"] },
 { nome: "SEASP", emails: ["galhardo@praiagrande.sp.gov.br", "izumi@praiagrande.sp.gov.br", "divisaodeapoiogcm@praiagrande.sp.gov.br"] },
 { nome: "PATRIMÔNIO - SEAD", emails: ["sead.div.mob@praiagrande.sp.gov.br"] },
 { nome: "ALMOXARIFADO SEAD", emails: ["almoxsead@praiagrande.sp.gov.br", "almoxsead_c@praiagrande.sp.gov.br", "almoxsead_d@praiagrande.sp.gov.br"] },
 { nome: "PROGEM", emails: ["progem6011a@praiagrande.sp.gov.br", "progem6n@praiagrande.sp.gov.br"] },
 { nome: "SEFIN", emails: ["sefingabinete1@praiagrande.sp.gov.br", "departamentoreceita@praiagrande.sp.gov.br"] },
 { nome: "SEAS", emails: ["seasgabinete@praiagrande.sp.gov.br", "seascompras@praiagrande.sp.gov.br"] },
 { nome: "SEURB", emails: ["seurb@praiagrande.sp.gov.br"] },
 { nome: "SEOP", emails: ["seop150@praiagrande.sp.gov.br", "seop15@praiagrande.sp.gov.br"] },
 { nome: "SEHAB", emails: ["sehab@praiagrande.sp.gov.br"] },
 { nome: "SESURB", emails: ["sesurbcompras@praiagrande.sp.gov.br", "sesurbdeptoadm@praiagrande.sp.gov.br", "sesurbdeptoadmf@praiagrande.sp.gov.br", "sesurbdeptoadmg@praiagrande.sp.gov.br"] },
 { nome: "SETRAN", emails: ["setranadministracao@praiagrande.sp.gov.br"] },
 { nome: "SETRANSP", emails: ["setranspac@praiagrande.sp.gov.br", "divplanejamentosetransp@praiagrande.sp.gov.br"] },
 { nome: "SEAI", emails: ["seai1801@praiagrande.sp.gov.br", "joaocorreia@praiagrande.sp.gov.br"] },
 { nome: "SECTUR", emails: ["secturadm@praiagrande.sp.gov.br", "secturac@praiagrande.sp.gov.br"] },
 { nome: "SEEL", emails: ["seeladma@praiagrande.sp.gov.br", "seeladm@praiagrande.sp.gov.br", "seelcompras@praiagrande.sp.gov.br", "seel@praiagrande.sp.gov.br"] },
 { nome: "SEDI", emails: ["sediorcamento@praiagrande.sp.gov.br"] }
];

function inicializarBotoesCC() {
    const container = document.getElementById("lista_botoes_cc");
    const input = document.getElementById("emails_copia");
    if (!container || !input) return;

    container.innerHTML = "";

    SECRETARIAS_CC.forEach((sec, idx) => {
        const id = `cc_sec_${idx}`;

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "btn-check";
        checkbox.id = id;
        checkbox.autocomplete = "off";
        const label = document.createElement("label");
        label.className = "btn btn-sm btn-outline-dark rounded-pill py-0 px-2";
        label.htmlFor = id;
        label.textContent = sec.nome;
        label.title = sec.emails.join(", ");

        checkbox.addEventListener("change", () => {
            if (checkbox.checked) {
                label.classList.remove("btn-outline-dark");
                label.classList.add("btn-success", "text-white");
            } else {
                label.classList.remove("btn-success", "text-white");
                label.classList.add("btn-outline-dark");
            }
            let atuais = input.value
            .split(/[,;]+/)
            .map(e => e.trim())
            .filter(Boolean);

            if (checkbox.checked) {
                sec.emails.forEach(email => {
                    if (!atuais.some(a => a.toLowerCase() === email.toLowerCase())) {
                        atuais.push(email);
                    }
                });
            } else {
                const remover = new Set(sec.emails.map(e => e.toLowerCase()));
                atuais = atuais.filter(a => !remover.has(a.toLowerCase()));
            }

            input.value = atuais.join(", ");
        });

        container.appendChild(checkbox);
        container.appendChild(label);
    });
}

document.addEventListener("DOMContentLoaded", inicializarBotoesCC);