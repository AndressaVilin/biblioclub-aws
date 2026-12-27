
import { updateCartBadge } from './modules/cart.js';
import { apiFetch } from './modules/api-client.js';
import { requireLogin } from './modules/auth.js';

document.addEventListener("DOMContentLoaded", () => {

  // Atualiza a quantidade exibida na bolinha do carrinho.
  updateCartBadge();

  const parametros = new URLSearchParams(window.location.search);
  const orderId = parametros.get("orderId");

  const botaoAtualizar = document.getElementById("btn-atualizar");
  const iconeAtualizar = botaoAtualizar?.querySelector("iconify-icon");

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

  function formatarStatus(status) {
    const statusMap = {
      PENDENTE: "Pedido pendente",
      CONFIRMADO: "Pedido confirmado",
      CANCELADO: "Pedido cancelado",
      CONCLUIDO: "Pedido concluído",
      EM_PROCESSAMENTO: "Em processamento"
    };

    if (!status) return "Não informado";

    return statusMap[status] || status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, letra => letra.toUpperCase());
  }

  function formatarPreparacao(status) {
    const statusMap = {
      AGUARDANDO_ATUALIZACAO: "Aguardando atualização",
      AGUARDANDO_SEPARACAO: "Aguardando separação dos livros",
      EM_SEPARACAO: "Livros em separação",
      SEPARADO: "Livros separados",
      ENVIADO: "Pedido enviado"
    };

    if (!status) return "Não informado";

    return statusMap[status] || status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, letra => letra.toUpperCase());
  }

  function mostrarErro(mensagem) {
    preencher("pedido-itens", mensagem);
  }

  // Controla o estado visual do botão durante a consulta.
  function alterarEstadoBotao(carregando) {
    if (!botaoAtualizar) return;

    botaoAtualizar.disabled = carregando;

    botaoAtualizar.classList.toggle("opacity-60", carregando);
    botaoAtualizar.classList.toggle("cursor-not-allowed", carregando);

    if (iconeAtualizar) {
      iconeAtualizar.classList.toggle("animate-spin", carregando);
    }
  }

  async function carregarAcompanhamento() {
    if (!orderId) {
      window.location.href = "index.html";
      return;
    }

    if (!(await requireLogin())) return;

    try {
      alterarEstadoBotao(true);
      preencher("mensagem-atualizacao", "Consultando pedido...");

      const resposta = await apiFetch(
        `/orders/${encodeURIComponent(orderId)}/tracking`,
        { auth: true }
      );

      const pedido = await resposta.json();

      if (!resposta.ok) {
        throw new Error(
          pedido.message || "Não foi possível consultar o pedido."
        );
      }

      // Identificação do pedido.
      preencher("pedido-id", pedido.orderId);

      const dataFormatada = pedido.dataCriacao
        ? new Date(pedido.dataCriacao).toLocaleString("pt-BR")
        : "Data não informada";

      preencher("pedido-data", `Realizado em ${dataFormatada}`);

      // Status.
      preencher("pedido-status", formatarStatus(pedido.status));

      preencher(
        "pedido-preparacao",
        formatarPreparacao(pedido.preparacaoStatus)
      );

      // Livros.
      const containerItens = document.getElementById("pedido-itens");

      if (containerItens) {
        containerItens.innerHTML = "";

        (pedido.itens || []).forEach((item) => {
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

          const quantidade = document.createElement("p");
          quantidade.className =
            "text-xs text-[#4a3b32]/60 dark:text-white/50 mt-1";
          quantidade.textContent =
            `Quantidade: ${Number(item.quantidade || 0)}`;

          const totalItem = document.createElement("p");
          totalItem.className =
            "text-xs font-semibold text-[#556b2f] dark:text-[#8a9a5b] mt-1";
          totalItem.textContent = formatarMoeda(
            Number(item.totalItemCentavos || 0) / 100
          );

          detalhes.append(titulo, autor, quantidade, totalItem);
          linha.appendChild(detalhes);
          containerItens.appendChild(linha);
        });

        if (!pedido.itens || pedido.itens.length === 0) {
          mostrarErro("Nenhum livro encontrado neste pedido.");
        }
      }

      // Valores.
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

      preencher(
        "mensagem-atualizacao",
        `Última atualização: ${new Date().toLocaleTimeString("pt-BR")}`
      );

      console.log("Acompanhamento consultado na AWS:", pedido);

    } catch (erro) {
      console.error("Erro ao consultar acompanhamento:", erro);

      mostrarErro(
        "Não foi possível carregar o acompanhamento. Tente novamente."
      );

      preencher("mensagem-atualizacao", "Falha na atualização.");

    } finally {
      alterarEstadoBotao(false);
    }
  }

  if (botaoAtualizar) {
    botaoAtualizar.addEventListener("click", carregarAcompanhamento);
  }

  carregarAcompanhamento();
});
