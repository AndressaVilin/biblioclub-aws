// js/page-carrinho.js
import { getCart, removeFromCart, updateQuantity, updateCartBadge, calcularSubtotal, calcularFrete } from './modules/cart.js';

document.addEventListener('DOMContentLoaded', () => {
  updateCartBadge();
  renderizarCarrinho();
});

function renderizarCarrinho() {
  const containerCarrinho = document.getElementById('container-carrinho');
  const resumoPedido = document.getElementById('resumo-pedido');
  const subtituloCarrinho = document.getElementById('subtitulo-carrinho');
  
  if (!containerCarrinho) return;

  const cart = getCart();
  const totalItens = cart.reduce((acc, item) => acc + Number(item.quantidade || 1), 0);

  if (subtituloCarrinho) {
    subtituloCarrinho.textContent = `${totalItens} ${totalItens === 1 ? 'item selecionado' : 'itens selecionados'}`;
  }

  if (cart.length === 0) {
    const parentGrid = containerCarrinho.closest('.grid');
    if (parentGrid) {
      parentGrid.classList.add('grid', 'grid-cols-1', 'lg:grid-cols-12', 'gap-8', 'items-start');
      parentGrid.classList.remove('flex', 'justify-center', 'w-full');
    }

 
    containerCarrinho.className = "lg:col-span-12 w-full flex flex-col";
    containerCarrinho.innerHTML = `
      <div class="w-full flex flex-col items-center justify-center text-center py-20 bg-[#f4efe6] dark:bg-stone-800 rounded-2xl border border-[#4a3b32]/10 dark:border-white/15 p-8 shadow-sm">
        <iconify-icon icon="lucide:shopping-cart" class="text-5xl mb-3 text-[#d98880]"></iconify-icon>
        <h2 class="font-bold text-lg text-[#4a3b32] dark:text-[#f5f5f4]">Seu carrinho está vazio</h2>
        <p class="text-xs sm:text-sm text-[#4a3b32]/70 dark:text-[#f5f5f4]/70 mt-1 mb-6">Explore nossa curadoria literária e descubra títulos incríveis.</p>
        <a href="index.html" class="inline-flex items-center gap-2 bg-[#556b2f] hover:bg-[#4a3b32] dark:bg-[#8a9a5b] dark:hover:bg-[#78884c] text-white text-xs sm:text-sm font-bold py-3 px-6 rounded-xl transition shadow-sm">
          <iconify-icon icon="lucide:arrow-left" class="text-sm"></iconify-icon>
          Voltar à Loja
        </a>
      </div>
    `;
    if (resumoPedido) resumoPedido.style.display = 'none';
    return;
  }

  const parentGrid = containerCarrinho.closest('.grid');
  if (parentGrid) {
    parentGrid.classList.add('grid', 'grid-cols-1', 'lg:grid-cols-12', 'gap-8', 'items-start');
    parentGrid.classList.remove('flex', 'justify-center', 'w-full');
  }
  containerCarrinho.className = "lg:col-span-7 flex flex-col gap-4";

  if (resumoPedido) resumoPedido.style.display = 'block';

  const subtotal = calcularSubtotal(cart);
  const valorFrete = calcularFrete(subtotal);
  const totalGeral = subtotal > 0 ? subtotal + valorFrete : 0;
  

  const metaFrete = 150;
  const progressoFrete = Math.min(100, (subtotal / metaFrete) * 100);
  const ganhouFrete = subtotal >= metaFrete;

  let htmlItens = `<div class="flex flex-col gap-4">`;

  cart.forEach(item => {
    const qtd = Number(item.quantidade || 1);
    const preco = Number(item.preco || 0);
    const totalItem = preco * qtd;
    const categoria = (item.categoria || 'NÃO-FICÇÃO').toUpperCase();

    htmlItens += `
      <div class="bg-[#f4efe6] dark:bg-[#1c1917] rounded-2xl p-5 border border-[#4a3b32]/10 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative shadow-sm">
        
        <!-- Botão Lixeira -->
        <button type="button" class="btn-remover text-[#4a3b32]/40 dark:text-white/40 hover:text-red-500 transition absolute top-4 right-4" data-id="${item.id}" title="Remover item">
          <iconify-icon icon="lucide:trash-2" class="text-base"></iconify-icon>
        </button>

        <div class="flex items-start sm:items-center gap-4 w-full sm:w-auto pr-6 sm:pr-0">
          <div class="w-20 h-28 sm:w-24 sm:h-32 rounded-xl overflow-hidden bg-white dark:bg-stone-900 shrink-0 aspect-[3/4] border border-[#4a3b32]/10 dark:border-white/10 shadow-sm">
            <img src="${item.imagem || ''}" alt="${item.titulo}" class="w-full h-full object-cover">
          </div>
          <div class="flex-1 min-w-0">
            <span class="text-[9px] font-mono uppercase tracking-wider bg-[#556b2f]/15 dark:bg-white/10 text-[#556b2f] dark:text-[#8a9a5b] px-2 py-0.5 rounded font-bold inline-block mb-1.5">
              ${categoria}
            </span>
            <h3 class="font-bold text-sm sm:text-base text-[#4a3b32] dark:text-[#f5f5f4] line-clamp-1">
              ${item.titulo}
            </h3>
            <p class="text-xs text-[#4a3b32]/70 dark:text-[#f5f5f4]/70 line-clamp-1 mt-0.5 mb-3">${item.autor || ''}</p>
            
            <div class="flex items-center gap-3">
              <div class="flex items-center border border-[#4a3b32]/20 dark:border-white/20 bg-white dark:bg-stone-900 rounded-xl overflow-hidden shrink-0 shadow-sm">
                <button type="button" class="btn-diminuir px-2.5 py-1.5 text-[#4a3b32] dark:text-[#f5f5f4] hover:bg-[#556b2f]/10 transition" data-id="${item.id}">
                  <iconify-icon icon="lucide:minus" class="text-xs"></iconify-icon>
                </button>
                <span class="text-xs font-bold px-3 text-[#4a3b32] dark:text-[#f5f5f4]">${qtd}</span>
                <button type="button" class="btn-aumentar px-2.5 py-1.5 text-[#4a3b32] dark:text-[#f5f5f4] hover:bg-[#556b2f]/10 transition" data-id="${item.id}">
                  <iconify-icon icon="lucide:plus" class="text-xs"></iconify-icon>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-0 border-[#4a3b32]/10 dark:border-white/10 mt-2 sm:mt-0">
          <div class="flex sm:flex-col items-baseline sm:items-end gap-2 sm:gap-0">
            <span class="font-black text-base sm:text-lg text-[#4a3b32] dark:text-[#f5f5f4]">R$ ${totalItem.toFixed(2)}</span>
            ${qtd > 1 ? `<span class="text-[10px] text-[#4a3b32]/50 dark:text-[#f5f5f4]/50 font-mono">${qtd}x R$ ${preco.toFixed(2)}</span>` : ''}
          </div>
        </div>
      </div>
    `;
  });

  htmlItens += `</div>`;

  let barraFreteHtml = `
    <div class="bg-[#f4efe6] dark:bg-[#1c1917] rounded-2xl p-4 border border-[#4a3b32]/10 dark:border-white/10 mt-4 shadow-sm">
      <div class="flex items-center justify-between text-xs font-medium text-[#4a3b32] dark:text-[#f5f5f4] mb-2">
        <span class="flex items-center gap-1.5">
          <iconify-icon icon="lucide:truck" class="text-sm text-[#556b2f] dark:text-[#8a9a5b]"></iconify-icon>
          ${ganhouFrete ? 'Você ganhou frete grátis!' : `Faltam R$ ${(metaFrete - subtotal).toFixed(2)} para frete grátis`}
        </span>
        <span class="font-mono text-[10px] text-[#4a3b32]/60 dark:text-white/60">${progressoFrete.toFixed(0)}%</span>
      </div>
      <div class="w-full bg-[#4a3b32]/10 dark:bg-white/10 h-1.5 rounded-full overflow-hidden">
        <div class="bg-[#556b2f] dark:bg-[#8a9a5b] h-full transition-all duration-500 rounded-full" style="width: ${progressoFrete}%"></div>
      </div>
    </div>
  `;

  containerCarrinho.innerHTML = htmlItens + barraFreteHtml;

  if (resumoPedido) {
    resumoPedido.innerHTML = `
      <div class="bg-[#f4efe6] dark:bg-[#1c1917] rounded-2xl p-5 border border-[#4a3b32]/10 dark:border-white/10 sticky top-24 shadow-lg">
        <h3 class="font-bold text-base text-[#4a3b32] dark:text-[#f5f5f4] mb-4 pb-3 border-b border-[#4a3b32]/10 dark:border-white/10">Resumo do Pedido</h3>
        
        <div class="flex items-center justify-between text-xs sm:text-sm text-[#4a3b32]/80 dark:text-[#f5f5f4]/80 mb-3">
          <span>Subtotal (${totalItens} ${totalItens === 1 ? 'item' : 'itens'})</span>
          <span class="font-bold font-mono">R$ ${subtotal.toFixed(2)}</span>
        </div>

        <div class="flex items-center justify-between text-xs sm:text-sm text-[#4a3b32]/80 dark:text-[#f5f5f4]/80 mb-4 pb-4 border-b border-[#4a3b32]/10 dark:border-white/10">
          <span class="flex items-center gap-1">
            <iconify-icon icon="lucide:truck" class="text-xs"></iconify-icon> Frete
          </span>
          <span class="font-bold text-[#556b2f] dark:text-[#8a9a5b]">${valorFrete === 0 ? 'Grátis' : `R$ ${valorFrete.toFixed(2)}`}</span>
        </div>

        <div class="flex items-center justify-between mb-6">
          <div>
            <span class="text-[10px] uppercase tracking-wider font-semibold text-[#4a3b32]/60 dark:text-[#f5f5f4]/60 block">TOTAL</span>
            <span class="text-[9px] text-[#4a3b32]/50 dark:text-[#f5f5f4]/50">em até 6x sem juros</span>
          </div>
          <span class="font-black text-xl sm:text-2xl text-[#556b2f] dark:text-[#8a9a5b] font-mono">R$ ${totalGeral.toFixed(2)}</span>
        </div>

        <button type="button" id="btn-finalizar" class="w-full bg-[#556b2f] hover:bg-[#4a3b32] text-white text-sm font-bold py-3.5 px-4 rounded-xl transition shadow-md flex items-center justify-center gap-2 mb-3">
          Finalizar Pedido
        </button>

        <div class="mt-5 pt-4 border-t border-[#4a3b32]/10 dark:border-white/10 flex items-center justify-around text-[9px] font-mono text-[#4a3b32]/50 dark:text-[#f5f5f4]/50 tracking-wider">
          <span class="flex items-center gap-1"><iconify-icon icon="lucide:lock" class="text-xs"></iconify-icon> COMPRA SEGURA</span>
        </div>
      </div>
    `;

    document.getElementById('btn-finalizar')?.addEventListener('click', () => {
      window.location.href = 'checkout.html';
    });
  }


  document.querySelectorAll('.btn-aumentar').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const item = cart.find(i => String(i.id) === String(id));
      if (item) {
        updateQuantity(id, Number(item.quantidade || 1) + 1);
        updateCartBadge();
        renderizarCarrinho();
      }
    });
  });

  document.querySelectorAll('.btn-diminuir').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const item = cart.find(i => String(i.id) === String(id));
      if (item && Number(item.quantidade || 1) > 1) {
        updateQuantity(id, Number(item.quantidade) - 1);
        updateCartBadge();
        renderizarCarrinho();
      } else if (item) {
        removeFromCart(id);
        updateCartBadge();
        renderizarCarrinho();
      }
    });
  });

  document.querySelectorAll('.btn-remover').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      removeFromCart(id);
      updateCartBadge();
      renderizarCarrinho();
    });
  });
}