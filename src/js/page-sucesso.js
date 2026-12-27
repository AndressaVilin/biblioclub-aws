
import { updateCartBadge } from './modules/cart.js';
import { apiFetch } from './modules/api-client.js';
import { requireLogin } from './modules/auth.js';

document.addEventListener("DOMContentLoaded", async () => {
  updateCartBadge();

  if (!(await requireLogin())) return;

  const parametros = new URLSearchParams(window.location.search);
  const orderId = parametros.get("orderId");
  const botaoAcompanhar = document.getElementById(
    "btn-acompanhar-pedido"
  );
  
  if (botaoAcompanhar) {
    botaoAcompanhar.href =
      `acompanhamento.html?orderId=${encodeURIComponent(orderId)}`;
  }

  if (!orderId) {
    window.location.href = "index.html";
    return;
  }

  function formatarMoeda(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });
  }

  function preencher(id, valor) {
    const elemento = document.getElementById(id);

    if (elemento) {
      elemento.textContent = valor ?? "";
    }
  }

  function mostrarErro(mensagem) {
    const container = document.getElementById("pedido-itens");

    if (container) {
      container.textContent = mensagem;
      container.className =
        "text-xs text-[#4a3b32]/70 dark:text-[#f5f5f4]/70";
    }
  }

  function formatarPagamento(formaPagamento) {
    const formas = {
      pix: "Pix",
      cartao: "Cartão de crédito"
    };

    return formas[formaPagamento] || "Não informado";
  }

  try {
    // 1. CONSULTA O PEDIDO NA AWS
    const resposta = await apiFetch(
      `/orders/${encodeURIComponent(orderId)}`,
      { auth: true }
    );

    const pedido = await resposta.json();

    if (!resposta.ok) {
      throw new Error(
        pedido.message || "Não foi possível consultar o pedido."
      );
    }

    // 2. INFORMAÇÕES DO PEDIDO
    preencher("pedido-id", pedido.orderId);

    const dataFormatada = pedido.dataCriacao
      ? new Date(pedido.dataCriacao).toLocaleString("pt-BR")
      : "Data não informada";

    preencher("pedido-data", `Realizado em ${dataFormatada}`);

    // 3. DADOS DO CLIENTE
    const cliente = pedido.cliente || {};
    const endereco = cliente.endereco || {};

    preencher("pedido-cliente", cliente.nome || "Não informado");
    preencher("pedido-email", cliente.email || "E-mail não informado");

    preencher(
      "pedido-endereco",
      [
        endereco.rua,
        endereco.numero,
        endereco.complemento
      ].filter(Boolean).join(", ") || "Endereço não informado"
    );

    preencher(
      "pedido-localidade",
      [
        endereco.bairro,
        endereco.cidade,
        endereco.estado
      ].filter(Boolean).join(" - ")
    );

    preencher(
      "pedido-cep",
      endereco.cep ? `CEP: ${endereco.cep}` : ""
    );

    // 4. STATUS DO PEDIDO
    const statusElemento = document.getElementById("pedido-status");

    if (statusElemento) {
      const status = pedido.status || "PENDENTE";

      statusElemento.textContent =
        status === "PENDENTE" ? "Pedido pendente" : status;

      statusElemento.className =
        "text-xs font-bold px-3 py-1.5 rounded-full bg-[#d98880]/20 text-[#4a3b32] dark:text-[#f5f5f4]";
    }

    // 5. LIVROS DO PEDIDO
    const containerItens = document.getElementById("pedido-itens");

    if (containerItens) {
      containerItens.innerHTML = "";

      const itens = pedido.itens || [];

      if (itens.length === 0) {
        const mensagem = document.createElement("p");

        mensagem.className =
          "text-xs text-[#4a3b32]/60 dark:text-white/50";

        mensagem.textContent = "Nenhum item encontrado neste pedido.";

        containerItens.appendChild(mensagem);
      }

      itens.forEach((item) => {
        const quantidade = Number(item.quantidade || 0);
        const totalItem = Number(item.totalItemCentavos || 0) / 100;

        const linha = document.createElement("div");

        linha.className =
          "flex items-center gap-3 bg-white/70 dark:bg-stone-900/60 rounded-xl p-3 border border-[#4a3b32]/10 dark:border-white/10";

        const detalhes = document.createElement("div");
        detalhes.className = "min-w-0 flex-1";

        const titulo = document.createElement("p");
        titulo.className =
          "font-bold text-sm text-[#4a3b32] dark:text-[#f5f5f4]";
        titulo.textContent = item.titulo || "Livro";

        const autor = document.createElement("p");
        autor.className =
          "text-xs text-[#4a3b32]/60 dark:text-white/50 mt-1";
        autor.textContent = item.autor || "";

        const quantidadeTexto = document.createElement("p");
        quantidadeTexto.className =
          "text-xs text-[#4a3b32]/60 dark:text-white/50 mt-1";
        quantidadeTexto.textContent = `Quantidade: ${quantidade}`;

        const precoTexto = document.createElement("p");
        precoTexto.className =
          "text-xs font-semibold text-[#556b2f] dark:text-[#8a9a5b] mt-1";
        precoTexto.textContent = formatarMoeda(totalItem);

        detalhes.append(
          titulo,
          autor,
          quantidadeTexto,
          precoTexto
        );

        linha.appendChild(detalhes);
        containerItens.appendChild(linha);
      });
    }

    // 6. PAGAMENTO E VALORES
    preencher(
      "pedido-pagamento",
      formatarPagamento(pedido.formaPagamento)
    );

    preencher(
      "pedido-subtotal",
      formatarMoeda(pedido.resumo?.subtotal)
    );

    preencher(
      "pedido-frete",
      formatarMoeda(pedido.resumo?.frete)
    );

    preencher(
      "pedido-total",
      formatarMoeda(pedido.resumo?.total)
    );

    console.log("Pedido consultado na AWS:", pedido);

  } catch (erro) {
    console.error("Erro ao consultar pedido:", erro);

    mostrarErro(
      "Não foi possível carregar os dados do pedido. Atualize a página para tentar novamente."
    );
  }
});
