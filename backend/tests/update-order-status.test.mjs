import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ana, admin, ORDER_ID, evento, simularDynamo, corpo } from "./helpers.mjs";

const { handler } = await import("../functions/update-order-status/index.mjs");

let pedido;
let enviados;

const mudarPara = (etapa, claims = admin, extra = {}) =>
  handler(evento(claims, { body: JSON.stringify({ preparacaoStatus: etapa }), ...extra }));

beforeEach(() => {
  pedido = { orderId: ORDER_ID, userId: "ana", preparacaoStatus: "AGUARDANDO_SEPARACAO" };

  enviados = simularDynamo((nome, input) => {
    if (nome === "GetCommand") return { Item: pedido };
    if (nome === "UpdateCommand") {
      return {
        Attributes: {
          preparacaoStatus: input.ExpressionAttributeValues[":novoStatus"],
          status: input.ExpressionAttributeValues[":statusGeral"],
        },
      };
    }
    return {};
  });
});

describe("controle de acesso", () => {
  test("sem token responde 401", async () => {
    assert.equal((await mudarPara("EM_PREPARACAO", null)).statusCode, 401);
  });

  test("cliente comum não altera status (403) e o banco não é tocado", async () => {
    const r = await mudarPara("EM_PREPARACAO", ana);
    assert.equal(r.statusCode, 403);
    assert.equal(enviados.length, 0);
  });
});

describe("etapas do pedido", () => {
  test("avança para a próxima etapa", async () => {
    const r = await mudarPara("EM_PREPARACAO");
    assert.equal(r.statusCode, 200);

    const atualizacao = enviados.find((c) => c.nome === "UpdateCommand").input;
    assert.match(atualizacao.ConditionExpression, /preparacaoStatus = :statusAtual/);
    assert.equal(atualizacao.ExpressionAttributeValues[":statusGeral"], "EM_PROCESSAMENTO");
  });

  test("não permite pular etapas (409)", async () => {
    assert.equal((await mudarPara("ENVIADO")).statusCode, 409);
  });

  test("não permite voltar etapas (409)", async () => {
    pedido.preparacaoStatus = "ENVIADO";
    assert.equal((await mudarPara("EM_PREPARACAO")).statusCode, 409);
  });

  test("ao entregar, o pedido é concluído", async () => {
    pedido.preparacaoStatus = "ENVIADO";
    const r = await mudarPara("ENTREGUE");
    assert.equal(r.statusCode, 200);
    const atualizacao = enviados.find((c) => c.nome === "UpdateCommand").input;
    assert.equal(atualizacao.ExpressionAttributeValues[":statusGeral"], "CONCLUIDO");
  });

  test("pedido que ainda não tem etapa responde 409", async () => {
    delete pedido.preparacaoStatus;
    assert.equal((await mudarPara("EM_PREPARACAO")).statusCode, 409);
  });

  test("duas alterações simultâneas: a perdedora recebe 409", async () => {
    simularDynamo((nome) => {
      if (nome === "GetCommand") return { Item: pedido };
      const erro = new Error("condição falhou");
      erro.name = "ConditionalCheckFailedException";
      throw erro;
    });
    assert.equal((await mudarPara("EM_PREPARACAO")).statusCode, 409);
  });
});

describe("validação", () => {
  test("etapa desconhecida responde 400", async () => {
    assert.equal((await mudarPara("INVENTADA")).statusCode, 400);
  });

  test("campos extras no corpo respondem 400", async () => {
    const body = JSON.stringify({ preparacaoStatus: "EM_PREPARACAO", status: "CONCLUIDO" });
    assert.equal((await handler(evento(admin, { body }))).statusCode, 400);
  });

  test("pedido inexistente responde 404", async () => {
    simularDynamo(() => ({}));
    const r = await mudarPara("EM_PREPARACAO");
    assert.equal(r.statusCode, 404);
    assert.ok(corpo(r).message);
  });
});
