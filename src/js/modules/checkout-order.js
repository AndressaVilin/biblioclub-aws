
const API_URL =
  "https://1d3d82zwb9.execute-api.us-east-1.amazonaws.com/prod/orders";

export async function criarPedido(carrinho, dadosCliente, paymentMethod) {
  if (!Array.isArray(carrinho) || carrinho.length === 0) {
    throw new Error("O carrinho está vazio.");
  }

  if (!dadosCliente || !dadosCliente.endereco) {
    throw new Error("Os dados do cliente estão incompletos.");
  }

  const items = carrinho.map((item) => {
    const productId = String(item.id ?? "").trim();
    const quantidade = Number(item.quantidade);

    if (
      !productId ||
      !Number.isSafeInteger(quantidade) ||
      quantidade <= 0
    ) {
      throw new Error(
        "Existe um produto com dados inválidos no carrinho."
      );
    }

    return {
      productId,
      quantidade
    };
  });

  const body = {
    customer: dadosCliente,
    paymentMethod,
    items
  };

  const resposta = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  let resultado;

  try {
    resultado = await resposta.json();
  } catch {
    const erro = new Error(
      "A API retornou uma resposta inválida."
    );

    erro.status = resposta.status;
    throw erro;
  }

  if (!resposta.ok) {
    const erro = new Error(
      resultado.message ||
      "Não foi possível criar o pedido."
    );

    erro.status = resposta.status;
    throw erro;
  }

  if (!resultado.orderId) {
    const erro = new Error(
      "A API não retornou o identificador do pedido."
    );

    erro.status = resposta.status;
    throw erro;
  }

  return resultado;
}
