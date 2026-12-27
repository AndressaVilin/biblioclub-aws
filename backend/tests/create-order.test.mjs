import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ana, evento, simularDynamo, corpo } from "./helpers.mjs";

const { handler } = await import("../functions/create-order/index.mjs");

const produtos = {
  p1: { id: "p1", titulo: "Livro A", autor: "Autor A", preco: 50, estoque: 5 },
  p2: { id: "p2", titulo: "Livro B", autor: "Autor B", preco: 29.9, estoque: 1 },
};

const clienteValido = {
  nome: "Ana Souza",
  email: "outro@falso.com",
  endereco: {
    cep: "01001-000",
    rua: "Praça da Sé",
    numero: "1",
    bairro: "Sé",
    cidade: "São Paulo",
    estado: "sp",
  },
};

function pedido(sobrescrever = {}) {
  return JSON.stringify({
    customer: clienteValido,
    paymentMethod: "pix",
    items: [{ productId: "p1", quantidade: 1 }],
    ...sobrescrever,
  });
}

function bancoPadrao() {
  return simularDynamo((nome, input) => {
    if (nome === "GetCommand") return { Item: produtos[input.Key.id] };
    return {};
  });
}

const chamar = (body, claims = ana) => handler(evento(claims, { body }));

describe("autenticação", () => {
  test("sem token responde 401 e não consulta o banco", async () => {
    const enviados = bancoPadrao();
    const r = await chamar(pedido(), null);
    assert.equal(r.statusCode, 401);
    assert.equal(enviados.length, 0);
  });
});

describe("validação da requisição", () => {
  const casos = [
    ["corpo vazio", ""],
    ["JSON inválido", "{ não é json"],
    ["corpo que não é objeto", "[]"],
    ["sem cliente", pedido({ customer: undefined })],
    ["cliente com campo extra", pedido({ customer: { ...clienteValido, cpf: "1" } })],
    ["nome curto", pedido({ customer: { ...clienteValido, nome: "A" } })],
    ["e-mail inválido", pedido({ customer: { ...clienteValido, email: "sem-arroba" } })],
    [
      "CEP inválido",
      pedido({
        customer: { ...clienteValido, endereco: { ...clienteValido.endereco, cep: "123" } },
      }),
    ],
    [
      "estado com mais de duas letras",
      pedido({
        customer: { ...clienteValido, endereco: { ...clienteValido.endereco, estado: "SAO" } },
      }),
    ],
    ["pagamento inválido", pedido({ paymentMethod: "boleto" })],
    ["sem itens", pedido({ items: [] })],
    ["quantidade zero", pedido({ items: [{ productId: "p1", quantidade: 0 }] })],
    ["quantidade decimal", pedido({ items: [{ productId: "p1", quantidade: 1.5 }] })],
    [
      "item com preço enviado pelo cliente",
      pedido({ items: [{ productId: "p1", quantidade: 1, preco: 1 }] }),
    ],
  ];

  for (const [nome, body] of casos) {
    test(`${nome} responde 400`, async () => {
      bancoPadrao();
      assert.equal((await chamar(body)).statusCode, 400);
    });
  }
});

describe("regras de negócio", () => {
  test("produto inexistente responde 404", async () => {
    bancoPadrao();
    const r = await chamar(pedido({ items: [{ productId: "nao-existe", quantidade: 1 }] }));
    assert.equal(r.statusCode, 404);
  });

  test("estoque insuficiente responde 409 e não grava nada", async () => {
    const enviados = bancoPadrao();
    const r = await chamar(pedido({ items: [{ productId: "p2", quantidade: 2 }] }));
    assert.equal(r.statusCode, 409);
    assert.equal(corpo(r).estoqueDisponivel, 1);
    assert.equal(enviados.some((c) => c.nome === "TransactWriteCommand"), false);
  });

  test("conflito na transação (estoque mudou) responde 409", async () => {
    simularDynamo((nome, input) => {
      if (nome === "GetCommand") return { Item: produtos[input.Key.id] };
      const erro = new Error("cancelada");
      erro.name = "TransactionCanceledException";
      throw erro;
    });
    assert.equal((await chamar(pedido())).statusCode, 409);
  });

  test("erro de throttling do DynamoDB responde 503", async () => {
    simularDynamo(() => {
      const erro = new Error("limite");
      erro.name = "ThrottlingException";
      throw erro;
    });
    assert.equal((await chamar(pedido())).statusCode, 503);
  });
});

describe("pedido criado", () => {
  test("calcula preço e frete no servidor, ignorando o que o cliente enviar", async () => {
    const enviados = bancoPadrao();
    const r = await chamar(pedido({ items: [{ productId: "p1", quantidade: 1 }] }));

    assert.equal(r.statusCode, 201);
    // 50,00 de subtotal fica abaixo de 150,00: frete de 15,00
    assert.deepEqual(corpo(r).resumo, { subtotal: 50, frete: 15, total: 65 });

    const transacao = enviados.find((c) => c.nome === "TransactWriteCommand");
    assert.ok(transacao, "deve usar uma transação");
  });

  test("frete grátis a partir de R$ 150,00", async () => {
    bancoPadrao();
    const r = await chamar(pedido({ items: [{ productId: "p1", quantidade: 3 }] }));
    assert.equal(r.statusCode, 201);
    assert.deepEqual(corpo(r).resumo, { subtotal: 150, frete: 0, total: 150 });
  });

  test("agrupa produtos repetidos", async () => {
    const enviados = bancoPadrao();
    const r = await chamar(
      pedido({
        items: [
          { productId: "p1", quantidade: 1 },
          { productId: "p1", quantidade: 2 },
        ],
      })
    );

    assert.equal(r.statusCode, 201);
    const itens = enviados.find((c) => c.nome === "TransactWriteCommand").input.TransactItems;
    const atualizacoes = itens.filter((i) => i.Update);
    assert.equal(atualizacoes.length, 1);
    assert.equal(atualizacoes[0].Update.ExpressionAttributeValues[":quantidade"], 3);
  });

  test("debita o estoque e grava o pedido na mesma transação", async () => {
    const enviados = bancoPadrao();
    await chamar(
      pedido({
        items: [
          { productId: "p1", quantidade: 2 },
          { productId: "p2", quantidade: 1 },
        ],
      })
    );

    const itens = enviados.find((c) => c.nome === "TransactWriteCommand").input.TransactItems;
    const atualizacoes = itens.filter((i) => i.Update);
    const gravacoes = itens.filter((i) => i.Put);

    assert.equal(atualizacoes.length, 2);
    assert.equal(gravacoes.length, 1);

    for (const { Update } of atualizacoes) {
      assert.equal(Update.TableName, "Products");
      assert.match(Update.ConditionExpression, /#estoque >= :quantidade/);
    }

    assert.equal(gravacoes[0].Put.TableName, "Orders");
    assert.match(gravacoes[0].Put.ConditionExpression, /attribute_not_exists\(orderId\)/);
  });

  test("grava o dono do pedido e usa o e-mail do token, não o do corpo", async () => {
    const enviados = bancoPadrao();
    await chamar(pedido());

    const item = enviados
      .find((c) => c.nome === "TransactWriteCommand")
      .input.TransactItems.find((i) => i.Put).Put.Item;

    assert.equal(item.userId, "ana");
    assert.equal(item.cliente.email, "ana@mail.com");
    assert.equal(item.status, "PENDENTE");
    assert.equal(item.cliente.endereco.cep, "01001000");
    assert.equal(item.cliente.endereco.estado, "SP");
  });

  test("guarda preço e título do banco, não valores do cliente", async () => {
    const enviados = bancoPadrao();
    await chamar(pedido());

    const item = enviados
      .find((c) => c.nome === "TransactWriteCommand")
      .input.TransactItems.find((i) => i.Put).Put.Item;

    assert.equal(item.itens[0].precoUnitarioCentavos, 5000);
    assert.equal(item.itens[0].titulo, "Livro A");
  });
});
