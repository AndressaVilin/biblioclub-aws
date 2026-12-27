// js/page-produto.js
import { fetchProducts } from './modules/api.js';
import { addToCart, updateCartBadge } from './modules/cart.js';

document.addEventListener('DOMContentLoaded', async () => {
  updateCartBadge();

  const container = document.getElementById('detalhes-container');
  if (!container) return;

  const params = new URLSearchParams(window.location.search);
  const produtoId = params.get('id');

  if (!produtoId) {
    container.innerHTML = `
      <div class="col-span-full text-center py-12 text-[#4a3b32]/70 dark:text-[#f5f5f4]/70">
        <p class="font-bold text-lg mb-2">Livro não especificado.</p>
        <a href="index.html" class="text-[#556b2f] dark:text-[#8a9a5b] underline text-sm">Voltar para a loja</a>
      </div>
    `;
    return;
  }

  const produtos = await fetchProducts();
  const produto = produtos.find(p => String(p.id) === String(produtoId));

  if (!produto) {
    container.innerHTML = `
      <div class="col-span-full text-center py-12 text-[#4a3b32]/70 dark:text-[#f5f5f4]/70">
        <p class="font-bold text-lg mb-2">Livro não encontrado.</p>
        <a href="index.html" class="text-[#556b2f] dark:text-[#8a9a5b] underline text-sm">Voltar para a loja</a>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <!-- Imagem -->
    <div class="md:col-span-5 flex justify-center">
      <img src="${produto.imagem}" alt="${produto.titulo}" class="w-full max-w-[280px] sm:max-w-xs h-80 sm:h-96 object-cover rounded-xl shadow-lg border border-[#4a3b32]/10 dark:border-white/10">
    </div>

    <!-- Informações -->
    <div class="md:col-span-7 space-y-4">
      <div>
        <span class="text-xs font-mono uppercase tracking-widest bg-[#556b2f]/10 dark:bg-white/10 text-[#556b2f] dark:text-[#8a9a5b] px-2.5 py-1 rounded-md font-semibold">
          ${produto.categoriaNome || produto.categoria}
        </span>
        <h1 class="text-2xl sm:text-3xl font-black text-[#4a3b32] dark:text-[#f5f5f4] mt-2 mb-1">
          ${produto.titulo}
        </h1>
        <p class="text-sm sm:text-base text-[#4a3b32]/70 dark:text-[#f5f5f4]/70 font-medium">
          por <span class="text-[#4a3b32] dark:text-[#f5f5f4] font-bold">${produto.autor}</span>
        </p>
      </div>

      <div class="text-2xl sm:text-3xl font-black text-[#556b2f] dark:text-[#8a9a5b]">
        R$ ${Number(produto.preco).toFixed(2)}
      </div>

      <div class="border-t border-[#4a3b32]/10 dark:border-white/10 pt-4">
        <h3 class="text-xs font-mono uppercase tracking-wider text-[#4a3b32]/60 dark:text-[#f5f5f4]/60 mb-2 font-bold">Sinopse</h3>
        <p class="text-sm sm:text-base text-[#4a3b32]/80 dark:text-[#f5f5f4]/80 leading-relaxed">
          ${produto.sinopse}
        </p>
      </div>

      <p id="temas-livro" class="text-xs sm:text-sm font-medium"></p>

      <!-- Ações: Quantidade + Comprar -->
      <div class="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div class="flex items-center justify-center border border-[#4a3b32]/20 dark:border-white/20 bg-white dark:bg-stone-900 rounded-xl overflow-hidden shrink-0">
          <button type="button" id="btn-menos" class="px-3.5 py-2.5 text-[#4a3b32] dark:text-[#f5f5f4] hover:bg-[#556b2f]/10 transition">
            <iconify-icon icon="lucide:minus" class="text-xs"></iconify-icon>
          </button>
          <span id="val-qtd" class="text-sm font-bold px-3 text-[#4a3b32] dark:text-[#f5f5f4]">1</span>
          <button type="button" id="btn-mais" class="px-3.5 py-2.5 text-[#4a3b32] dark:text-[#f5f5f4] hover:bg-[#556b2f]/10 transition">
            <iconify-icon icon="lucide:plus" class="text-xs"></iconify-icon>
          </button>
        </div>

        <button id="btn-adicionar" class="flex-1 bg-[#556b2f] hover:bg-[#4a3b32] dark:bg-[#8a9a5b] dark:hover:bg-[#78884c] text-white font-bold py-3 px-6 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 text-sm">
          <iconify-icon icon="lucide:shopping-bag" class="text-lg"></iconify-icon>
          <span>Adicionar ao Carrinho</span>
        </button>
      </div>
    </div>
  `;

  // textContent: texto gerado por IA nunca é interpretado como HTML
  const temas = produto.enriquecimento?.temas || [];
  if (temas.length) {
    document.getElementById('temas-livro').textContent = `Temas: ${temas.join(', ')}`;
  }

  let quantidade = 1;
  const valQtdEl = document.getElementById('val-qtd');
  const btnMenos = document.getElementById('btn-menos');
  const btnMais = document.getElementById('btn-mais');
  const btnAdicionar = document.getElementById('btn-adicionar');

  btnMenos.addEventListener('click', () => {
    if (quantidade > 1) {
      quantidade--;
      valQtdEl.textContent = quantidade;
    }
  });

  btnMais.addEventListener('click', () => {
    if (quantidade < 99) {
      quantidade++;
      valQtdEl.textContent = quantidade;
    }
  });

  btnAdicionar.addEventListener('click', () => {
    addToCart(produto, quantidade);
    updateCartBadge();
    mostrarNotificacao(`${quantidade}x "${produto.titulo}" adicionado(s) ao carrinho!`);

    const textoOriginal = btnAdicionar.innerHTML;
    btnAdicionar.classList.remove('bg-[#556b2f]', 'hover:bg-[#4a3b32]', 'dark:bg-[#8a9a5b]', 'dark:hover:bg-[#78884c]');
    btnAdicionar.classList.add('bg-[#d98880]');
    btnAdicionar.innerHTML = `
      <iconify-icon icon="lucide:check-circle" class="text-lg"></iconify-icon>
      <span>Adicionado!</span>
    `;

    setTimeout(() => {
      btnAdicionar.classList.remove('bg-[#d98880]');
      btnAdicionar.classList.add('bg-[#556b2f]', 'dark:bg-[#8a9a5b]');
      btnAdicionar.innerHTML = textoOriginal;
    }, 2000);
  });
});

function mostrarNotificacao(mensagem) {
  const antiga = document.getElementById('toast-notificacao');
  if (antiga) antiga.remove();

  const toast = document.createElement('div');
  toast.id = 'toast-notificacao';
  toast.className = 'fixed bottom-5 right-5 z-50 bg-[#4a3b32] dark:bg-stone-700 text-[#fdfbf7] dark:text-[#f5f5f4] px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-xs sm:text-sm font-medium transition-all duration-300 transform translate-y-5 opacity-0 border border-white/10';
  toast.innerHTML = `
    <iconify-icon icon="lucide:check-circle" class="text-[#8a9a5b] text-lg"></iconify-icon>
    <span>${mensagem}</span>
  `;

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.classList.remove('translate-y-5', 'opacity-0');
  }, 10);

  setTimeout(() => {
    toast.classList.add('translate-y-5', 'opacity-0');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}