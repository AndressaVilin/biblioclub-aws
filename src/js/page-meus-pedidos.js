
import { updateCartBadge } from './modules/cart.js';

const API_URL = "https://1d3d82zwb9.execute-api.us-east-1.amazonaws.com/prod";

// Aguarda o carregamento do HTML.
document.addEventListener("DOMContentLoaded", async () => {

  // Atualiza a quantidade exibida na bolinha do carrinho.
  updateCartBadge();

  const listaPedidos = document.getElementById("lista-pedidos");
  const mensagemPedidos = document.getElementById("mensagem-pedidos");
  const contadorPedidos = document.getElementById("contador-pedidos");

  // Recupera os identificadores salvos no navegador.
  const pedidosSalvos = JSON.parse(
    localStorage.getItem("biblioclub_pedidos") || "[]"
  );

  // Consulta o catálogo de produtos.
  async function buscarProdutos() {
    try {
      const resposta = await fetch(`${API_URL}/products`);

      if (!resposta.ok) {
        throw new Error(`Erro HTTP: ${resposta.status}`);
      }

      const dados = await resposta.json();

      if (Array.isArray(dados)) {
        return dados;
      }

      if (Array.isArray(dados.products)) {
        return dados.products;
      }

      if (Array.isArray(dados.items)) {
        return dados.items;
      }

      return Object.values(dados);

    } catch (erro) {
      console.error("Erro ao buscar catálogo:", erro);
      return [];
    }
  }

  // Consulta os dados de um pedido na API.
  async function buscarPedido(orderId) {
    try {
      const resposta = await fetch(
        `${API_URL}/orders/${orderId}/tracking`
      );

      if (!resposta.ok) {
        throw new Error(`Erro HTTP: ${resposta.status}`);
      }

      return await resposta.json();

    } catch (erro) {
      console.error(`Erro ao buscar pedido ${orderId}:`, erro);
      return null;
    }
  }

  // Cria a área visual de cada livro.
  function criarItemPedido(item, catalogo) {
    const produto = catalogo.get(String(item.productId));

    const container = document.createElement("div");
    container.className = "flex items-center gap-4 py-3";

    // Exibe a capa quando o produto é encontrado no catálogo.
    if (produto?.imagem) {
      const imagem = document.createElement("img");

      imagem.src = produto.imagem;
      imagem.alt = `Capa de ${item.titulo}`;
      imagem.className = "w-16 h-24 object-cover rounded-lg shadow-sm";

      container.appendChild(imagem);
    }

    const informacoes = document.createElement("div");
    informacoes.className = "flex-1";

    const titulo = document.createElement("p");
    titulo.className = "font-semibold text-[#4a3b32] dark:text-[#f5f5f4]";
    titulo.textContent = item.titulo;

    const quantidade = document.createElement("p");
    quantidade.className = "text-sm text-[#4a3b32]/80 dark:text-[#f5f5f4]/80";
    quantidade.textContent = `Quantidade: ${item.quantidade}`;

    informacoes.append(titulo, quantidade);
    container.appendChild(informacoes);

    return container;
  }

  // Cria o cartão visual de um pedido.
  function criarCartaoPedido(pedido, catalogo) {
    const card = document.createElement("article");

    card.className = `
      bg-[#f4efe6] dark:bg-stone-800
      border border-[#4a3b32]/10 dark:border-white/10
      rounded-2xl p-5 sm:p-6 shadow-sm
    `;

    const titulo = document.createElement("h3");
    titulo.className = "font-bold text-lg mb-2 text-[#4a3b32] dark:text-[#f5f5f4]";
    titulo.textContent = `Pedido ${pedido.orderId}`;

    // Formata os status para remover os underscores.
    function formatarStatus(valor) {
      if (!valor) return "Não informado";

      return valor
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, letra => letra.toUpperCase());
    }

    const status = document.createElement("p");
    status.className = "text-sm mb-2 text-[#4a3b32]/80 dark:text-[#f5f5f4]/80";
    status.textContent = `Status: ${formatarStatus(pedido.status)}`;

    const preparacao = document.createElement("p");
    preparacao.className = "text-sm mb-4 text-[#4a3b32]/80 dark:text-[#f5f5f4]/80";
    preparacao.textContent =
      `Preparação: ${formatarStatus(pedido.preparacaoStatus)}`;

    // Área com os livros do pedido.
    const tituloItens = document.createElement("h4");
    tituloItens.className = "font-semibold mt-4 mb-2 text-[#4a3b32] dark:text-[#f5f5f4]";
    tituloItens.textContent = "Livros do pedido";

    const listaItens = document.createElement("div");
    listaItens.className = "divide-y divide-[#4a3b32]/10 dark:divide-white/10";

    for (const item of pedido.itens || []) {
      listaItens.appendChild(criarItemPedido(item, catalogo));
    }

    // Total do pedido.
    const total = document.createElement("p");

    total.className = `
      font-bold text-[#556b2f] dark:text-[#8a9a5b]
      mt-5 mb-5
    `;

    total.textContent = `Total: ${Number(
      pedido.resumo?.total || 0
    ).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    })}`;

    // Botão para acompanhar.
    const botao = document.createElement("button");

    botao.type = "button";
    botao.className = `
      bg-[#556b2f] hover:bg-[#4a3b32]
      dark:bg-[#8a9a5b] dark:hover:bg-[#78884c]
      text-white px-5 py-2.5 rounded-lg
      text-sm font-semibold transition shadow-sm cursor-pointer
    `;

    botao.textContent = "Acompanhar pedido";

    botao.addEventListener("click", () => {
      window.location.href =
        `acompanhamento.html?orderId=${encodeURIComponent(pedido.orderId)}`;
    });

    card.append(
      titulo,
      status,
      preparacao,
      tituloItens,
      listaItens,
      total,
      botao
    );

    return card;
  }

  // Atualiza a quantidade de pedidos.
  contadorPedidos.textContent =
    `${pedidosSalvos.length} pedido(s)`;

  if (pedidosSalvos.length === 0) {
    mensagemPedidos.textContent =
      "Você ainda não realizou nenhum pedido.";
    return;
  }

  mensagemPedidos.textContent = "Carregando seus pedidos...";

  // Busca o catálogo uma única vez.
  const produtos = await buscarProdutos();

  // Cria um mapa para localizar produtos pelo ID.
  const catalogo = new Map(
    produtos.map(produto => [String(produto.id), produto])
  );

  mensagemPedidos.textContent = "";

  // Busca e exibe cada pedido.
  for (const orderId of pedidosSalvos) {
    const pedido = await buscarPedido(orderId);

    if (!pedido) {
      continue;
    }

    const card = criarCartaoPedido(pedido, catalogo);
    listaPedidos.appendChild(card);
  }

  if (listaPedidos.children.length === 0) {
    mensagemPedidos.textContent =
      "Não foi possível carregar seus pedidos. Tente novamente.";
  }

});
