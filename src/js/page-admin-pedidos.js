
import { apiFetch } from "./modules/api-client.js";
import { requireLogin } from "./modules/auth.js";

// Elementos da página
const listaPedidos = document.getElementById("lista-pedidos");
const mensagemPedidos = document.getElementById("mensagem-pedidos");

const totalPedidos = document.getElementById("total-pedidos");
const pedidosAndamento = document.getElementById("pedidos-andamento");
const pedidosEntregues = document.getElementById("pedidos-entregues");

const botaoAtualizar = document.getElementById("btn-atualizar-pedidos");

// Exibe mensagens na página
function exibirMensagem(mensagem, tipo = "erro") {
  mensagemPedidos.classList.remove("hidden");

  mensagemPedidos.className =
    "mb-5 p-4 rounded-xl text-sm";

  if (tipo === "erro") {
    mensagemPedidos.classList.add(
      "bg-red-100",
      "text-red-800",
      "dark:bg-red-950",
      "dark:text-red-200"
    );
  } else {
    mensagemPedidos.classList.add(
      "bg-[#556b2f]/10",
      "text-[#4a3b32]",
      "dark:bg-stone-800",
      "dark:text-[#f5f5f4]"
    );
  }

  mensagemPedidos.textContent = mensagem;
}

// Formata valores em reais
function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

// Formata a data do pedido
function formatarData(data) {
  if (!data) return "Data não informada";

  return new Date(data).toLocaleString("pt-BR");
}

// Atualiza os indicadores do painel
function atualizarResumo(pedidos) {
  const entregues = pedidos.filter(
    pedido => pedido.preparacaoStatus === "ENTREGUE"
  ).length;

  const emAndamento = pedidos.length - entregues;

  totalPedidos.textContent = pedidos.length;
  pedidosAndamento.textContent = emAndamento;
  pedidosEntregues.textContent = entregues;
}

// Traduz o status geral do pedido
function obterStatusGeral(status) {
  const statusMap = {
    PENDENTE: "Pendente",
    EM_PROCESSAMENTO: "Em processamento",
    CONCLUIDO: "Concluído"
  };

  return statusMap[status] || status || "Não informado";
}

// Traduz a etapa de preparação
function obterEtapaPreparacao(status) {
  const etapas = {
    AGUARDANDO_SEPARACAO: "Aguardando separação",
    EM_PREPARACAO: "Em preparação",
    ENVIADO: "Enviado",
    ENTREGUE: "Entregue"
  };

  return etapas[status] || "Aguardando atualização";
}

// Define a próxima etapa permitida
function obterProximaEtapa(status) {
  const fluxo = {
    AGUARDANDO_SEPARACAO: {
      proxima: "EM_PREPARACAO",
      texto: "Iniciar preparação"
    },
    EM_PREPARACAO: {
      proxima: "ENVIADO",
      texto: "Marcar como enviado"
    },
    ENVIADO: {
      proxima: "ENTREGUE",
      texto: "Marcar como entregue"
    }
  };

  return fluxo[status] || null;
}

// Cria o cartão de cada pedido
function criarCardPedido(pedido) {
  const itensHTML = (pedido.itens || []).map(item => `
    <div class="flex justify-between gap-4 text-sm py-2 border-b border-[#4a3b32]/10 dark:border-white/10 last:border-0">
      <div>
        <p class="font-semibold">${item.quantidade}x ${item.titulo}</p>
        <p class="text-xs text-[#4a3b32]/60 dark:text-white/60">${item.autor || "Autor não informado"}</p>
      </div>

      <p class="font-medium whitespace-nowrap">
        ${formatarMoeda((item.totalItemCentavos || 0) / 100)}
      </p>
    </div>
  `).join("");

  const cliente = pedido.cliente || {};

  const nomeCliente =
    cliente.nome || cliente.name || "Cliente não informado";

  const etapa = obterEtapaPreparacao(pedido.preparacaoStatus);

  const proximaEtapa = obterProximaEtapa(pedido.preparacaoStatus);

  const card = document.createElement("article");

  card.className =
    "bg-[#fdfbf7] dark:bg-stone-800 border border-[#4a3b32]/15 dark:border-white/10 rounded-xl p-5 sm:p-6 shadow-sm";

  card.innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-5">

      <div>
        <p class="text-xs font-mono text-[#556b2f] dark:text-[#8a9a5b] font-bold uppercase tracking-wider mb-1">
          Pedido
        </p>

        <h3 class="font-bold text-sm break-all">
          ${pedido.orderId}
        </h3>

        <p class="text-xs text-[#4a3b32]/65 dark:text-white/60 mt-2">
          ${formatarData(pedido.dataCriacao)}
        </p>
      </div>

      <div class="sm:text-right">
        <p class="text-xs text-[#4a3b32]/60 dark:text-white/60 mb-1">
          Status geral
        </p>

        <span class="inline-block bg-[#556b2f]/10 dark:bg-[#8a9a5b]/20 text-[#556b2f] dark:text-[#b5c58b] text-xs font-bold px-3 py-1.5 rounded-lg">
          ${obterStatusGeral(pedido.status)}
        </span>
      </div>

    </div>

    <div class="mb-5">
      <p class="text-xs text-[#4a3b32]/60 dark:text-white/60 mb-1">
        Cliente
      </p>

      <p class="text-sm font-semibold">
        ${nomeCliente}
      </p>
    </div>

    <div class="mb-5">
      <h4 class="text-xs font-bold uppercase tracking-wider text-[#556b2f] dark:text-[#8a9a5b] mb-2">
        Itens do pedido
      </h4>

      ${itensHTML || '<p class="text-xs">Nenhum item informado.</p>'}
    </div>

    <div class="flex justify-between items-center pt-4 border-t border-[#4a3b32]/15 dark:border-white/10">
      <div>
        <p class="text-xs text-[#4a3b32]/60 dark:text-white/60">
          Etapa de preparação
        </p>

        <p class="text-sm font-semibold mt-1">
          ${etapa}
        </p>
      </div>

      <div class="text-right">
        <p class="text-xs text-[#4a3b32]/60 dark:text-white/60">
          Total
        </p>

        <p class="text-lg font-black text-[#556b2f] dark:text-[#8a9a5b]">
          ${formatarMoeda((pedido.totalCentavos || 0) / 100)}
        </p>
      </div>
    </div>

    ${
      proximaEtapa
        ? `
          <div class="mt-5 pt-4 border-t border-[#4a3b32]/15 dark:border-white/10">
            <button
              type="button"
              class="btn-avancar-status w-full sm:w-auto bg-[#556b2f] hover:bg-[#4a3b32] dark:bg-[#8a9a5b] dark:hover:bg-[#78884c] text-white font-bold text-sm px-5 py-3 rounded-lg transition shadow-sm"
              data-order-id="${pedido.orderId}"
              data-proximo-status="${proximaEtapa.proxima}"
            >
              ${proximaEtapa.texto}
            </button>
          </div>
        `
        : pedido.preparacaoStatus === "ENTREGUE"
          ? `
            <p class="mt-5 pt-4 border-t border-[#4a3b32]/15 dark:border-white/10 text-sm font-bold text-[#556b2f] dark:text-[#8a9a5b]">
              <span class="iconify inline-block mr-1" data-icon="lucide:check-circle"></span>
              Pedido concluído
            </p>
          `
          : `
            <p class="mt-5 pt-4 border-t border-[#4a3b32]/15 dark:border-white/10 text-sm text-amber-700 dark:text-amber-300">
              Etapa não disponível para atualização.
            </p>
          `
    }
  `;

  return card;
}


async function atualizarStatusPedido(orderId, proximoStatus, botao) {
    try {
      botao.disabled = true;
      botao.textContent = "Atualizando...";
  
      const resposta = await apiFetch(
        `/orders/${encodeURIComponent(orderId)}/status`,
        {
          auth: true,
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            preparacaoStatus: proximoStatus
          })
        }
      );
  
      const resultado = await resposta.json();
  
      if (!resposta.ok) {
        throw new Error(
          resultado.message || "Não foi possível atualizar o pedido."
        );
      }
  
      exibirMensagem(
        "Status do pedido atualizado com sucesso!",
        "sucesso"
      );
  
      // Busca novamente os pedidos para atualizar os cartões
      await carregarPedidos();
  
    } catch (erro) {
      console.error("Erro ao atualizar pedido:", erro);
  
      exibirMensagem(erro.message);
  
      botao.disabled = false;
      botao.textContent = obterProximaEtapa(
        proximoStatus === "EM_PREPARACAO"
          ? "AGUARDANDO_SEPARACAO"
          : proximoStatus === "ENVIADO"
            ? "EM_PREPARACAO"
            : "ENVIADO"
      )?.texto || "Tentar novamente";
    }
  }
  

// Renderiza todos os pedidos

function renderizarPedidos(pedidos) {
    listaPedidos.innerHTML = "";
  
    pedidos.forEach(pedido => {
      listaPedidos.appendChild(criarCardPedido(pedido));
    });
  
    // Adiciona o evento de clique aos botões
    const botoes = document.querySelectorAll(".btn-avancar-status");
  
    botoes.forEach(botao => {
      botao.addEventListener("click", () => {
        const orderId = botao.dataset.orderId;
        const proximoStatus = botao.dataset.proximoStatus;
  
        atualizarStatusPedido(orderId, proximoStatus, botao);
      });
    });
  }
  

// Consulta os pedidos na API
async function carregarPedidos() {
  try {
    listaPedidos.innerHTML = `
      <div class="bg-[#f4efe6] dark:bg-stone-800 rounded-xl p-8 text-center">
        <p class="text-sm">Carregando pedidos...</p>
      </div>
    `;

    mensagemPedidos.classList.add("hidden");

    botaoAtualizar.disabled = true;

    const resposta = await apiFetch("/admin/orders", { auth: true });

    if (resposta.status === 403) {
      throw new Error("Acesso restrito a administradores.");
    }

    if (!resposta.ok) {
      throw new Error("Não foi possível consultar os pedidos.");
    }

    const pedidos = await resposta.json();

    if (!Array.isArray(pedidos)) {
      throw new Error("A API retornou um formato inesperado.");
    }

    // Organiza do pedido mais recente para o mais antigo
    pedidos.sort((a, b) => {
      return new Date(b.dataCriacao) - new Date(a.dataCriacao);
    });

    atualizarResumo(pedidos);

    if (pedidos.length === 0) {
      listaPedidos.innerHTML = `
        <div class="bg-[#f4efe6] dark:bg-stone-800 rounded-xl p-8 text-center">
          <p class="text-sm font-semibold">Nenhum pedido encontrado.</p>
        </div>
      `;

      return;
    }

    // Renderiza os pedidos na tela
    renderizarPedidos(pedidos);

    exibirMensagem(
      `${pedidos.length} pedido(s) carregado(s).`,
      "sucesso"
    );

  } catch (erro) {
    console.error("Erro ao carregar pedidos:", erro);

    listaPedidos.innerHTML = `
      <div class="bg-[#f4efe6] dark:bg-stone-800 rounded-xl p-8 text-center">
        <p class="text-sm font-semibold">Não foi possível carregar os pedidos.</p>
        <p class="text-xs mt-2">Tente novamente.</p>
      </div>
    `;

    totalPedidos.textContent = "—";
    pedidosAndamento.textContent = "—";
    pedidosEntregues.textContent = "—";

    exibirMensagem(erro.message);

  } finally {
    botaoAtualizar.disabled = false;
  }
}

// O painel exige login e o grupo "admin" do Cognito.
// A API também confere o grupo, então esta checagem só melhora a mensagem.
const usuario = await requireLogin();

if (usuario && !usuario.ehAdmin) {
  botaoAtualizar.disabled = true;

  listaPedidos.innerHTML = `
    <div class="bg-[#f4efe6] dark:bg-stone-800 rounded-xl p-8 text-center">
      <p class="text-sm font-semibold">Acesso restrito a administradores.</p>
      <p class="text-xs mt-2">Entre com uma conta do grupo admin.</p>
    </div>
  `;
} else if (usuario) {
  // Atualiza a listagem ao clicar no botão
  botaoAtualizar.addEventListener("click", carregarPedidos);

  // Carrega os pedidos ao abrir a página
  carregarPedidos();
}
