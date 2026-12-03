// js/page-checkout.js
import { getCart, calcularFrete, clearCart } from './modules/cart.js';

document.addEventListener("DOMContentLoaded", () => {
  const carrinho = getCart();

  const containerItens = document.getElementById("resumo-itens-checkout");
  const spanSubtotal = document.getElementById("checkout-subtotal");
  const spanFrete = document.getElementById("checkout-frete");
  const spanTotal = document.getElementById("checkout-total");
  const formCheckout = document.getElementById("form-checkout");

  let subtotal = 0;

  if (!carrinho || carrinho.length === 0) {
    containerItens.innerHTML = `
      <p class="text-xs text-[#4a3b32]/60 dark:text-[#f5f5f4]/60 text-center py-4">
        Seu carrinho está vazio. <a href="carrinho.html" class="text-[#556b2f] underline font-bold">Voltar ao Carrinho</a>
      </p>
    `;
  } else {
    containerItens.innerHTML = "";
    carrinho.forEach((item) => {
      const precoNum = Number(item.preco || 0);
      const qtd = Number(item.quantidade || 1);
      const totalItem = precoNum * qtd;
      subtotal += totalItem;

      const tituloItem = item.titulo || "Livro";
      const imagemItem = item.imagem || "";

      const divItem = document.createElement("div");
      divItem.className = "flex items-center justify-between gap-3 text-xs bg-white/40 dark:bg-stone-900/40 p-2.5 rounded-xl border border-[#4a3b32]/5 dark:border-white/5";
      divItem.innerHTML = `
        <div class="flex items-center gap-2.5 overflow-hidden">
          <img src="${imagemItem}" alt="${tituloItem}" class="w-10 h-10 object-cover rounded-lg shrink-0 bg-white">
          <div class="truncate">
            <p class="font-bold text-[#4a3b32] dark:text-[#f5f5f4] truncate">${tituloItem}</p>
            <p class="text-[10px] text-[#4a3b32]/60 dark:text-[#f5f5f4]/60">Qtd: ${qtd}</p>
          </div>
        </div>
        <span class="font-mono font-bold text-[#556b2f] dark:text-[#8a9a5b] shrink-0">R$ ${totalItem.toFixed(2).replace(".", ",")}</span>
      `;
      containerItens.appendChild(divItem);
    });
  }


  const valorFrete = calcularFrete(subtotal);
  const totalGeral = subtotal > 0 ? subtotal + valorFrete : 0;

  spanSubtotal.textContent = `R$ ${subtotal.toFixed(2).replace(".", ",")}`;
  spanFrete.textContent = valorFrete === 0 ? "Grátis" : `R$ ${valorFrete.toFixed(2).replace(".", ",")}`;
  if (valorFrete === 0) {
    spanFrete.className = "font-bold text-[#556b2f] dark:text-[#8a9a5b]";
  }
  spanTotal.textContent = `R$ ${totalGeral.toFixed(2).replace(".", ",")}`;

  const radiosPagamento = document.querySelectorAll('input[name="pagamento"]');
  const containerCartao = document.getElementById("container-cartao");
  const containerPix = document.getElementById("container-pix");

  radiosPagamento.forEach((radio) => {
    radio.addEventListener("change", (e) => {
      radiosPagamento.forEach((r) => {
        const labelBox = r.closest("label");
        labelBox.classList.remove("border-[#556b2f]", "bg-white/60", "dark:bg-stone-900/60");
        labelBox.classList.add("border-[#4a3b32]/15", "dark:border-white/15", "bg-white/40", "dark:bg-stone-900/40");
      });

      const labelSelecionada = e.target.closest("label");
      labelSelecionada.classList.remove("border-[#4a3b32]/15", "dark:border-white/15", "bg-white/40", "dark:bg-stone-900/40");
      labelSelecionada.classList.add("border-[#556b2f]", "bg-white/60", "dark:bg-stone-900/60");

      if (e.target.value === "pix") {
        if (containerPix) containerPix.classList.remove("hidden");
        if (containerCartao) containerCartao.classList.add("hidden");
        containerCartao?.querySelectorAll("input").forEach((inp) => inp.removeAttribute("required"));
      } else if (e.target.value === "cartao") {
        if (containerPix) containerPix.classList.add("hidden");
        if (containerCartao) containerCartao.classList.remove("hidden");
        containerCartao?.querySelectorAll("input").forEach((inp) => inp.setAttribute("required", "true"));
      }
    });
  });


  formCheckout.addEventListener("submit", (e) => {
    e.preventDefault();
    if (carrinho.length === 0) {
      alert("Seu carrinho está vazio!");
      return;
    }

    const nomeCliente = document.getElementById("nome-cliente").value;
    const emailCliente = document.getElementById("email-cliente").value;
    const pagamentoSelecionado = document.querySelector('input[name="pagamento"]:checked');
    const tipoPagamento = pagamentoSelecionado ? pagamentoSelecionado.value : "pix";

    const dadosPedido = {
      idPedido: "#BC-" + Math.floor(100000 + Math.random() * 900000),
      data: new Date().toLocaleDateString('pt-BR'),
      cliente: {
        nome: nomeCliente,
        email: emailCliente
      },
      itens: carrinho,
      subtotal: subtotal,
      frete: valorFrete,
      total: totalGeral,
      pagamento: tipoPagamento.toUpperCase()
    };

   
    localStorage.setItem("ultimoPedido", JSON.stringify(dadosPedido));

   
    clearCart();

  
    window.location.href = "sucesso.html";
  });
});