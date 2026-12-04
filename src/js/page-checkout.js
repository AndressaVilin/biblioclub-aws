
import {
  getCart,
  calcularFrete,
  clearCart
} from "./modules/cart.js";

import {
  configurarValidacao,
  validarFormulario
} from "./modules/checkout-validation.js";

import {
  configurarPagamento
} from "./modules/checkout-payment.js";

import {
  criarPedido
} from "./modules/checkout-order.js";


document.addEventListener("DOMContentLoaded", () => {

  // ==========================================
  // 1. ELEMENTOS PRINCIPAIS
  // ==========================================

  const carrinho = getCart();

  const containerItens = document.getElementById(
    "resumo-itens-checkout"
  );

  const spanSubtotal = document.getElementById(
    "checkout-subtotal"
  );

  const spanFrete = document.getElementById(
    "checkout-frete"
  );

  const spanTotal = document.getElementById(
    "checkout-total"
  );

  const formCheckout = document.getElementById(
    "form-checkout"
  );

  const botaoFinalizar = document.getElementById(
    "btn-finalizar-pedido"
  );

  const mensagemErro = document.getElementById(
    "mensagem-erro-pedido"
  );

  if (!formCheckout) {
    console.error("Formulário de checkout não encontrado.");
    return;
  }

  formCheckout.noValidate = true;


  // ==========================================
  // 2. MENSAGENS DE ERRO
  // ==========================================

  function mostrarErro(mensagem) {
    if (!mensagemErro) return;

    mensagemErro.textContent = mensagem;
    mensagemErro.classList.remove("hidden");

    mensagemErro.scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });
  }

  function limparErro() {
    if (!mensagemErro) return;

    mensagemErro.textContent = "";
    mensagemErro.classList.add("hidden");
  }

  function obterMensagemErro(erro) {
    const status = erro.status;

    if (status === 409) {
      return "Um ou mais livros do seu pedido estão esgotados ou não possuem estoque suficiente. Atualize seu carrinho e tente novamente.";
    }

    if (status === 0 || erro.name === "TypeError") {
      return "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.";
    }

    return "Não foi possível finalizar seu pedido no momento. Tente novamente.";
  }


  // ==========================================
  // 3. FORMATAÇÃO E RESUMO DO CARRINHO
  // ==========================================

  function formatarMoeda(valor) {
    return Number(valor).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });
  }

  let subtotal = 0;

  function renderizarCarrinho() {
    if (!containerItens) return;

    if (!carrinho || carrinho.length === 0) {
      containerItens.innerHTML = `
        <p class="text-xs text-[#4a3b32]/60 dark:text-[#f5f5f4]/60 text-center py-4">
          Seu carrinho está vazio.
          <a href="carrinho.html" class="text-[#556b2f] underline font-bold">
            Voltar ao Carrinho
          </a>
        </p>
      `;

      return;
    }

    containerItens.innerHTML = "";
    subtotal = 0;

    carrinho.forEach((item) => {
      const precoNum = Number(item.preco || 0);
      const qtd = Number(item.quantidade || 1);
      const totalItem = precoNum * qtd;

      subtotal += totalItem;

      const tituloItem = item.titulo || "Livro";
      const imagemItem = item.imagem || "";

      const divItem = document.createElement("div");

      divItem.className =
        "flex items-center justify-between gap-3 text-xs bg-white/40 dark:bg-stone-900/40 p-2.5 rounded-xl border border-[#4a3b32]/5 dark:border-white/5";

      const areaProduto = document.createElement("div");

      areaProduto.className =
        "flex items-center gap-2.5 overflow-hidden";

      const imagem = document.createElement("img");

      imagem.src = imagemItem;
      imagem.alt = tituloItem;

      imagem.className =
        "w-10 h-10 object-cover rounded-lg shrink-0 bg-white";

      const detalhes = document.createElement("div");
      detalhes.className = "truncate";

      const titulo = document.createElement("p");

      titulo.className =
        "font-bold text-[#4a3b32] dark:text-[#f5f5f4] truncate";

      titulo.textContent = tituloItem;

      const quantidade = document.createElement("p");

      quantidade.className =
        "text-[10px] text-[#4a3b32]/60 dark:text-[#f5f5f4]/60";

      quantidade.textContent = `Qtd: ${qtd}`;

      const valor = document.createElement("span");

      valor.className =
        "font-mono font-bold text-[#556b2f] dark:text-[#8a9a5b] shrink-0";

      valor.textContent = formatarMoeda(totalItem);

      detalhes.append(titulo, quantidade);
      areaProduto.append(imagem, detalhes);
      divItem.append(areaProduto, valor);

      containerItens.appendChild(divItem);
    });
  }

  renderizarCarrinho();

  const valorFrete = calcularFrete(subtotal);

  const totalGeral = subtotal > 0
    ? subtotal + valorFrete
    : 0;

  if (spanSubtotal) {
    spanSubtotal.textContent = formatarMoeda(subtotal);
  }

  if (spanFrete) {
    spanFrete.textContent =
      valorFrete === 0 ? "Grátis" : formatarMoeda(valorFrete);

    if (valorFrete === 0) {
      spanFrete.className =
        "font-bold text-[#556b2f] dark:text-[#8a9a5b]";
    }
  }

  if (spanTotal) {
    spanTotal.textContent = formatarMoeda(totalGeral);
  }


  // ==========================================
  // 4. INICIALIZAÇÃO DOS MÓDULOS
  // ==========================================

  const pagamento = configurarPagamento();

  configurarValidacao(pagamento.obterPagamento);


  // ==========================================
  // 5. COLETAR DADOS DO CLIENTE
  // ==========================================

  function obterDadosCliente() {
    return {
      nome: document.getElementById("nome-cliente").value.trim(),
      email: document.getElementById("email-cliente").value.trim(),

      endereco: {
        cep: document.getElementById("cep-cliente").value.trim(),
        rua: document.getElementById("rua-cliente").value.trim(),
        numero: document.getElementById("numero-cliente").value.trim(),

        complemento:
          document.getElementById("complemento-cliente")?.value.trim() || "",

        bairro: document.getElementById("bairro-cliente").value.trim(),
        cidade: document.getElementById("cidade-cliente").value.trim(),
        estado: document.getElementById("estado-cliente").value
      }
    };
  }


  // ==========================================
  // 6. FINALIZAÇÃO E INTEGRAÇÃO COM A AWS
  // ==========================================

  formCheckout.addEventListener("submit", async (e) => {
    e.preventDefault();
    e.stopPropagation();

    limparErro();

    if (!carrinho || carrinho.length === 0) {
      mostrarErro(
        "Seu carrinho está vazio. Adicione livros antes de finalizar o pedido."
      );
      return;
    }

    const tipoPagamento = pagamento.obterPagamento();

    if (!validarFormulario(tipoPagamento)) {
      return;
    }

    if (botaoFinalizar?.disabled) return;

    const conteudoOriginal = botaoFinalizar?.innerHTML;

    if (botaoFinalizar) {
      botaoFinalizar.disabled = true;
      botaoFinalizar.textContent = "Criando pedido...";
    }

    try {
      // Remove apenas o identificador de uma tentativa anterior.
      sessionStorage.removeItem("ultimoPedidoId");

      const dadosCliente = obterDadosCliente();

      const resultado = await criarPedido(
        carrinho,
        dadosCliente,
        tipoPagamento
      );

      console.log("Pedido criado na AWS:", resultado);

      const orderId = resultado?.orderId;

      if (
        typeof orderId !== "string" ||
        orderId.trim() === ""
      ) {
        throw new Error(
          "A API não retornou um identificador válido para o pedido."
        );
      }

      // Guarda o identificador para a página de sucesso.
      sessionStorage.setItem("ultimoPedidoId", orderId);

      // Guarda o identificador no histórico de pedidos.
try {
  const chaveHistorico = "biblioclub_pedidos";

  // Recupera os pedidos já registrados.
  const pedidosSalvos = JSON.parse(
    localStorage.getItem(chaveHistorico) || "[]"
  );

  // Evita registrar o mesmo pedido duas vezes.
  if (!pedidosSalvos.includes(orderId)) {
    pedidosSalvos.push(orderId);
  }

  // Atualiza o histórico no navegador.
  localStorage.setItem(
    chaveHistorico,
    JSON.stringify(pedidosSalvos)
  );

  console.log("Histórico de pedidos atualizado:", pedidosSalvos);

} catch (erro) {
  // O pedido já foi criado na AWS.
  // Uma falha no histórico local não deve impedir a confirmação.
  console.error("Não foi possível salvar o histórico local:", erro);
}

      console.log(
        "ID salvo na sessão:",
        sessionStorage.getItem("ultimoPedidoId")
      );

      // Limpa o carrinho somente depois da confirmação da API.
      clearCart();

      window.location.href = "sucesso.html";

    } catch (erro) {
      console.error("Erro ao finalizar pedido:", erro);

      mostrarErro(obterMensagemErro(erro));

    } finally {
      if (botaoFinalizar) {
        botaoFinalizar.disabled = false;
        botaoFinalizar.innerHTML = conteudoOriginal;
      }
    }
  });


  // ==========================================
  // 7. ESTADO INICIAL DO BOTÃO
  // ==========================================

  if (botaoFinalizar) {
    botaoFinalizar.disabled = false;
  }

});
