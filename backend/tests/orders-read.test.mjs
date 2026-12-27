import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ana, bia, admin, ORDER_ID, evento, simularDynamo, corpo } from "./helpers.mjs";

const getOrder = (await import("../functions/get-order/index.mjs")).handler;
const getTracking = (await import("../functions/get-order-tracking/index.mjs")).handler;
const getOrders = (await import("../functions/get-orders/index.mjs")).handler;
const adminGetOrders = (await import("../functions/admin-get-orders/index.mjs")).handler;

let pedidoNoBanco;
let enviados;

beforeEach(() => {
  pedidoNoBanco = {
    orderId: ORDER_ID,
    userId: "ana",
    dataCriacao: "2026-01-01T10:00:00.000Z",
    status: "PENDENTE",
    preparacaoStatus: "EM_PREPARACAO",
    formaPagamento: "pix",
    cliente: { nome: "Ana", email: "ana@mail.com", endereco: { rua: "Rua X" } },
    itens: [{ productId: "p1", titulo: "Livro", quantidade: 1 }],
    subtotalCentavos: 5000,
    freteCentavos: 1500,
    totalCentavos: 6500,
  };

  enviados = simularDynamo((nome) => {
    if (nome === "GetCommand") return { Item: pedidoNoBanco };
    if (nome === "QueryCommand" || nome === "ScanCommand") return { Items: [pedidoNoBanco] };
    return {};
  });
});

for (const [nome, handler] of [
  ["GET /orders/{orderId}", getOrder],
  ["GET /orders/{orderId}/tracking", getTracking],
]) {
  describe(nome, () => {
    test("sem token responde 401", async () => {
      assert.equal((await handler(evento(null))).statusCode, 401);
    });

    test("o dono acessa o próprio pedido", async () => {
      assert.equal((await handler(evento(ana))).statusCode, 200);
    });

    test("outro usuário recebe 404, sem revelar que o pedido existe", async () => {
      assert.equal((await handler(evento(bia))).statusCode, 404);
    });

    test("administrador acessa qualquer pedido", async () => {
      assert.equal((await handler(evento(admin))).statusCode, 200);
    });

    test("pedido antigo, sem dono, só aparece para o administrador", async () => {
      delete pedidoNoBanco.userId;
      assert.equal((await handler(evento(ana))).statusCode, 404);
      assert.equal((await handler(evento(admin))).statusCode, 200);
    });

    test("identificador inválido responde 400", async () => {
      const e = evento(ana, { pathParameters: { orderId: "abc" } });
      assert.equal((await handler(e)).statusCode, 400);
    });

    test("pedido inexistente responde 404", async () => {
      pedidoNoBanco = undefined;
      assert.equal((await handler(evento(ana))).statusCode, 404);
    });
  });
}

describe("GET /orders", () => {
  test("sem token responde 401", async () => {
    assert.equal((await getOrders(evento(null))).statusCode, 401);
  });

  test("consulta só os pedidos do usuário do token, pelo índice", async () => {
    const r = await getOrders(evento(ana));
    assert.equal(r.statusCode, 200);

    const consulta = enviados.find((c) => c.nome === "QueryCommand").input;
    assert.equal(consulta.IndexName, "UserOrdersIndex");
    assert.equal(consulta.ExpressionAttributeValues[":userId"], "ana");
    assert.equal(consulta.ScanIndexForward, false);
    assert.equal(enviados.some((c) => c.nome === "ScanCommand"), false);
  });

  test("a listagem não expõe dados pessoais do cliente", async () => {
    const lista = corpo(await getOrders(evento(ana)));
    assert.equal(lista.length, 1);
    assert.equal(lista[0].cliente, undefined);
    assert.deepEqual(lista[0].resumo, { subtotal: 50, frete: 15, total: 65 });
    assert.equal(JSON.stringify(lista).includes("ana@mail.com"), false);
  });
});

describe("GET /admin/orders", () => {
  test("sem token responde 401", async () => {
    assert.equal((await adminGetOrders(evento(null))).statusCode, 401);
  });

  test("usuário comum recebe 403", async () => {
    assert.equal((await adminGetOrders(evento(ana))).statusCode, 403);
  });

  test("administrador recebe a lista completa", async () => {
    const r = await adminGetOrders(evento(admin));
    assert.equal(r.statusCode, 200);
    assert.equal(corpo(r).length, 1);
  });
});
