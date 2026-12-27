// js/page-index
import { fetchProducts } from './modules/api.js';
import { apiFetch } from './modules/api-client.js';
import { addToCart, updateCartBadge } from './modules/cart.js';

let todosProdutos = [];
let categoriaAtual = 'todos';
let termoBusca = '';
let limiteProdutos = 8; 
// Ids devolvidos pela busca semântica, do mais ao menos parecido
let idsSemanticos = [];
let esperaBusca;

document.addEventListener('DOMContentLoaded', async () => {
  updateCartBadge();
  
  try {
    const dados = await fetchProducts();
    todosProdutos = Array.isArray(dados) ? dados : (dados.produtos || []);
  } catch (erro) {
    console.error("Erro ao carregar produtos da API:", erro);
    todosProdutos = [];
  }
  
  setupFiltrosCategorias();
  setupBusca();
  renderizarProdutos();
});

function mostrarNotificacao(mensagem) {
  const antiga = document.getElementById('toast-notificacao');
  if (antiga) antiga.remove();

  const toast = document.createElement('div');
  toast.id = 'toast-notificacao';
  toast.className = 'fixed bottom-5 right-5 z-50 bg-[#4a3b32] dark:bg-stone-700 text-[#fdfbf7] dark:text-[#f5f5f4] px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-xs sm:text-sm font-medium transition-all duration-300 transform translate-y-5 opacity-0 border border-white/10 max-w-[90%] sm:max-w-md';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = `
    <iconify-icon icon="lucide:check-circle" class="text-[#8a9a5b] text-lg shrink-0" aria-hidden="true"></iconify-icon>
    <span class="truncate">${mensagem}</span>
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

function setupFiltrosCategorias() {
  const btnToggle = document.getElementById('btn-toggle-categorias');
  const painel = document.getElementById('painel-categorias');
  const iconSeta = document.getElementById('icon-seta');
  
  const botoesCat = document.querySelectorAll('.btn-cat, .btn-cat-mobile');

  if (btnToggle && painel) {
    btnToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = !painel.classList.contains('hidden');
      if (isOpen) {
        fecharPainel();
      } else {
        abrirPainel();
      }
    });

    painel.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  botoesCat.forEach(btn => {
    btn.style.outline = 'none';

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      botoesCat.forEach(b => {
        b.classList.remove('bg-[#556b2f]', 'text-white', 'font-bold', 'shadow-sm', 'active', 'bg-[#d98880]');
        b.removeAttribute('aria-current');
        if (b.classList.contains('btn-cat-mobile')) {
          b.classList.add('bg-[#f4efe6]', 'dark:bg-stone-800', 'text-[#4a3b32]', 'dark:text-[#f5f5f4]');
        } else {
          b.classList.add('hover:bg-[#556b2f]/10', 'dark:hover:bg-white/10', 'text-[#4a3b32]', 'dark:text-[#f5f5f4]');
        }
      });

      btn.classList.remove('hover:bg-[#556b2f]/10', 'dark:hover:bg-white/10', 'text-[#4a3b32]', 'dark:text-[#f5f5f4]', 'bg-[#d98880]', 'bg-[#f4efe6]', 'dark:bg-stone-800');
      btn.classList.add('bg-[#556b2f]', 'text-white', 'font-bold', 'shadow-sm', 'active');
      btn.setAttribute('aria-current', 'true');

      categoriaAtual = (btn.getAttribute('data-cat') || 'todos').toLowerCase().trim();
      limiteProdutos = 8;
      
      renderizarProdutos();
    });
  });

  function abrirPainel() {
    if (!painel) return;
    painel.classList.remove('hidden');
    if (btnToggle) btnToggle.setAttribute('aria-expanded', 'true');
    setTimeout(() => {
      painel.classList.remove('opacity-0', 'translate-y-2');
      if (iconSeta) iconSeta.style.transform = 'rotate(180deg)';
    }, 10);
  }

  function fecharPainel() {
    if (!painel) return;
    painel.classList.add('opacity-0', 'translate-y-2');
    if (btnToggle) btnToggle.setAttribute('aria-expanded', 'false');
    if (iconSeta) iconSeta.style.transform = 'rotate(0deg)';
    setTimeout(() => {
      painel.classList.add('hidden');
    }, 300);
  }
}

function setupBusca() {
  const inputBusca = document.getElementById('input-busca');
  const inputBuscaMobile = document.getElementById('input-busca-mobile');

  const executarBusca = (e) => {
    termoBusca = e.target.value.toLowerCase().trim();
    limiteProdutos = 8;
    idsSemanticos = [];
    renderizarProdutos();
    agendarBuscaSemantica(termoBusca);
  };

  if (inputBusca) inputBusca.addEventListener('input', executarBusca);
  if (inputBuscaMobile) inputBuscaMobile.addEventListener('input', executarBusca);
}

// Espera o cliente parar de digitar antes de chamar o Bedrock
function agendarBuscaSemantica(termo) {
  clearTimeout(esperaBusca);
  if (termo.length < 3) return;

  esperaBusca = setTimeout(async () => {
    try {
      const resposta = await apiFetch(`/search?q=${encodeURIComponent(termo.slice(0, 200))}`);
      if (!resposta.ok) throw new Error(`Erro HTTP: ${resposta.status}`);
      const { resultados } = await resposta.json();
      if (termo !== termoBusca) return; // resposta atrasada
      idsSemanticos = resultados.map(r => String(r.id));
      renderizarProdutos();
    } catch (erro) {
      // A busca por título e autor continua funcionando
      console.error("Busca semântica indisponível:", erro);
    }
  }, 600);
}

function renderizarProdutos() {
  const grid = document.getElementById('grid-produtos');
  const contador = document.getElementById('contador-titulos');
  const btnVerMais = document.getElementById('btn-ver-mais');
  const qtdRestante = document.getElementById('qtd-restante');
  
  if (!grid) return;

  const produtosFiltrados = todosProdutos.filter(p => {
    const pCat = (p.categoria || '').toLowerCase().trim();
    const matchCat = categoriaAtual === 'todos' || pCat === categoriaAtual;
    
    const titulo = (p.titulo || '').toLowerCase();
    const autor = (p.autor || '').toLowerCase();
    const matchBusca = titulo.includes(termoBusca) || autor.includes(termoBusca)
      || idsSemanticos.includes(String(p.id));
    
    return matchCat && matchBusca;
  });

  if (idsSemanticos.length) {
    // Correspondência exata primeiro, depois a ordem de similaridade
    const posicao = p => {
      const literal = `${p.titulo} ${p.autor}`.toLowerCase().includes(termoBusca);
      return literal ? -1 : idsSemanticos.indexOf(String(p.id));
    };
    produtosFiltrados.sort((a, b) => posicao(a) - posicao(b));
  }

  if (contador) {
    contador.textContent = `Mostrando ${Math.min(limiteProdutos, produtosFiltrados.length)} de ${produtosFiltrados.length} títulos`;
  }

  if (produtosFiltrados.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full text-center py-16 text-[#4a3b32]/80 dark:text-[#f5f5f4]/80">
        <iconify-icon icon="lucide:search-x" class="text-4xl mb-2 text-[#d98880]" aria-hidden="true"></iconify-icon>
        <p class="font-bold text-base text-[#4a3b32] dark:text-[#f5f5f4]">Nenhum livro encontrado.</p>
        <p class="text-xs mt-1 font-semibold">Tente buscar por outro termo ou categoria.</p>
      </div>
    `;
    
    if (btnVerMais) {
      btnVerMais.classList.remove('flex');
      btnVerMais.classList.add('hidden');
    }
    return;
  }

  const produtosParaExibir = produtosFiltrados.slice(0, limiteProdutos);

  grid.innerHTML = produtosParaExibir.map(p => `
    <div class="bg-[#f4efe6] dark:bg-stone-800 rounded-2xl p-3 sm:p-4 border border-[#4a3b32]/15 dark:border-white/10 flex flex-col justify-between transition-all duration-300 hover:shadow-lg group">
      <div>
        <a href="produto.html?id=${p.id}" aria-label="Ver detalhes do livro ${p.titulo}" class="block overflow-hidden rounded-xl mb-3 bg-white dark:bg-stone-900 aspect-[3/4]">
          <img src="${p.imagem}" alt="Capa do livro ${p.titulo}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
        </a>
        <span class="text-[10px] font-mono uppercase tracking-wider bg-[#556b2f]/15 dark:bg-white/10 text-[#556b2f] dark:text-[#8a9a5b] px-2 py-0.5 rounded font-semibold inline-block">
          ${p.categoriaNome || p.categoria}
        </span>
        <h3 class="font-bold text-sm sm:text-base text-[#4a3b32] dark:text-[#f5f5f4] mt-2 line-clamp-1 group-hover:text-[#556b2f] dark:group-hover:text-[#8a9a5b] transition">
          <a href="produto.html?id=${p.id}">${p.titulo}</a>
        </h3>
        <p class="text-[11px] sm:text-xs text-[#4a3b32]/80 dark:text-[#f5f5f4]/80 line-clamp-1 mt-0.5 font-medium">${p.autor}</p>
      </div>

      <div class="mt-4 pt-3 border-t border-[#4a3b32]/15 dark:border-white/10 flex flex-col gap-2.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] sm:text-xs text-[#4a3b32]/80 dark:text-[#f5f5f4]/80 font-semibold">Preço:</span>
          <span class="font-black text-sm sm:text-base text-[#556b2f] dark:text-[#8a9a5b]">R$ ${Number(p.preco).toFixed(2)}</span>
        </div>

        <div class="flex items-center gap-1.5">
          <div class="flex items-center border border-[#4a3b32]/20 dark:border-white/20 bg-white dark:bg-stone-900 rounded-xl overflow-hidden shrink-0">
            <button type="button" aria-label="Diminuir quantidade de ${p.titulo}" class="btn-qtd-menos px-2.5 py-2 text-[#4a3b32] dark:text-[#f5f5f4] hover:bg-[#556b2f]/10 transition cursor-pointer" data-id="${p.id}">
              <iconify-icon icon="lucide:minus" class="text-[10px]" aria-hidden="true"></iconify-icon>
            </button>
            <span id="qtd-val-${p.id}" class="text-xs font-bold px-1.5 text-[#4a3b32] dark:text-[#f5f5f4]" aria-live="polite">1</span>
            <button type="button" aria-label="Aumentar quantidade de ${p.titulo}" class="btn-qtd-mais px-2.5 py-2 text-[#4a3b32] dark:text-[#f5f5f4] hover:bg-[#556b2f]/10 transition cursor-pointer" data-id="${p.id}">
              <iconify-icon icon="lucide:plus" class="text-[10px]" aria-hidden="true"></iconify-icon>
            </button>
          </div>

          <button data-id="${p.id}" aria-label="Adicionar ${p.titulo} ao carrinho" class="btn-comprar-direto flex-1 bg-[#556b2f] hover:bg-[#4a3b32] dark:bg-[#8a9a5b] dark:hover:bg-[#78884c] text-white text-[11px] sm:text-xs font-bold py-2.5 px-2 rounded-xl transition shadow-sm flex items-center justify-center gap-1 min-w-0 cursor-pointer">
            <iconify-icon icon="lucide:shopping-bag" class="text-xs sm:text-sm shrink-0" aria-hidden="true"></iconify-icon>
            <span class="truncate">Adicionar</span>
          </button>
        </div>
      </div>
    </div>
  `).join('');

  if (btnVerMais) {
    if (limiteProdutos < produtosFiltrados.length) {
      btnVerMais.classList.remove('hidden');
      btnVerMais.classList.add('flex');
      
      const restantes = produtosFiltrados.length - limiteProdutos;
      if (qtdRestante) {
        qtdRestante.textContent = `+${Math.min(8, restantes)}`;
      }

      btnVerMais.onclick = () => {
        limiteProdutos += 8;
        renderizarProdutos();
      };
    } else {
      btnVerMais.classList.remove('flex');
      btnVerMais.classList.add('hidden');
    }
  }

  document.querySelectorAll('.btn-qtd-menos').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const spanQtd = document.getElementById(`qtd-val-${id}`);
      let atual = parseInt(spanQtd.textContent);
      if (atual > 1) {
        spanQtd.textContent = atual - 1;
      }
    });
  });

  document.querySelectorAll('.btn-qtd-mais').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const spanQtd = document.getElementById(`qtd-val-${id}`);
      let atual = parseInt(spanQtd.textContent);
      if (atual < 99) {
        spanQtd.textContent = atual + 1;
      }
    });
  });

  document.querySelectorAll('.btn-comprar-direto').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const idProd = btn.getAttribute('data-id');
      const produto = todosProdutos.find(item => String(item.id) === String(idProd));
      const spanQtd = document.getElementById(`qtd-val-${idProd}`);
      const quantidade = parseInt(spanQtd.textContent) || 1;

      if (produto) {
        addToCart(produto, quantidade);
        updateCartBadge();
        mostrarNotificacao(`${quantidade}x "${produto.titulo}" adicionado(s) ao carrinho!`);

        const textoOriginal = btn.innerHTML;

        btn.classList.remove('bg-[#556b2f]', 'hover:bg-[#4a3b32]', 'dark:bg-[#8a9a5b]', 'dark:hover:bg-[#78884c]');
        btn.classList.add('bg-[#d98880]');
        btn.innerHTML = `
          <iconify-icon icon="lucide:check-circle" class="text-xs shrink-0" aria-hidden="true"></iconify-icon>
          <span class="truncate">Adicionado!</span>
        `;

        setTimeout(() => {
          btn.classList.remove('bg-[#d98880]');
          btn.classList.add('bg-[#556b2f]', 'dark:bg-[#8a9a5b]');
          btn.innerHTML = textoOriginal;
        }, 2000);
      }
    });
  });
}