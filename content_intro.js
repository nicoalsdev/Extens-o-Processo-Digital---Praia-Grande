(() => {
    const path = window.location.pathname.toLowerCase();
    if (path !== '/' && !path.startsWith('/paginainicial')) return;

    // 1. Centraliza o .container.simples e corrige os .container internos
    const aplicarEstiloCentralizado = () => {
        if (document.getElementById('ext-fix-container-intro')) return;

        const style = document.createElement('style');
        style.id = 'ext-fix-container-intro';
        style.textContent = `
            main.layout-principal-corpo > .container.simples {
                margin-left: auto !important;
                margin-right: auto !important;
                float: none !important;
                display: block !important;
            }
            main.layout-principal-corpo > .container.simples > .container {
                width: 100% !important;
                max-width: 100% !important;
                padding-left: 0 !important;
                padding-right: 0 !important;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    };

    // 2. Troca a imagem do banner
    const novaImagem = chrome.runtime.getURL('imgs/intro.webp');

    const trocarBanner = () => {
        const img = document.querySelector('img.inicial[src*="banner2.png"], img[src="/Content/img/banner2.png"], img.inicial');
        if (img && img.src !== novaImagem) {
            img.src = novaImagem;
            img.removeAttribute('srcset');
        }
    };

    aplicarEstiloCentralizado();
    trocarBanner();

    document.addEventListener('DOMContentLoaded', () => {
        aplicarEstiloCentralizado();
        trocarBanner();
    });

    window.addEventListener('load', trocarBanner);

    const observer = new MutationObserver(() => {
        aplicarEstiloCentralizado();
        trocarBanner();
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    setTimeout(() => observer.disconnect(), 10000);
})();