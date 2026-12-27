import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ORDER_ID, simularDynamo, simularSqs } from "./helpers.mjs";

const publicar = (await import("../functions/publish-order/index.mjs")).handler;
const processar = (await import("../functions/process-order/index.mjs")).handler;

const registroDynamo = (eventName, orderId = ORDER_ID) => ({
  eventName,
  dynamodb: { NewImage: orderId ? { orderId: { S: orderId } } : {} },
});

describe("PublishOrder (DynamoDB Streams → SQS)", () => {
  test("publica na fila só os eventos INSERT", async () => {
    const mensagens = simularSqs();

    await publicar({
      Records: [registroDynamo("INSERT"), registroDynamo("MODIFY"), registroDynamo("REMOVE")],
    });

    assert.equal(mensagens.length, 1);
    assert.equal(mensagens[0].input.QueueUrl, "https://sqs.local/orders");
    assert.deepEqual(JSON.parse(mensagens[0].input.MessageBody), {
      eventType: "ORDER_CREATED",
      orderId: ORDER_ID,
    });
  });

  test("a mensagem leva só o identificador, sem dados do cliente", async () => {
    const mensagens = simularSqs();
    await publicar({ Records: [registroDynamo("INSERT")] });
    assert.deepEqual(Object.keys(JSON.parse(mensagens[0].input.MessageBody)).sort(), [
      "eventType",
      "orderId",
    ]);
  });

  test("evento sem orderId falha, para o Streams repetir e enviar à DLQ", async () => {
    simularSqs();
    await assert.rejects(() => publicar({ Records: [registroDynamo("INSERT", null)] }), /orderId/);
  });

  test("falha ao enviar ao SQS propaga o erro (permite nova tentativa)", async () => {
    simularSqs(async () => {
      throw new Error("SQS indisponível");
    });
    await assert.rejects(() => publicar({ Records: [registroDynamo("INSERT")] }), /SQS/);
  });
});

describe("ProcessOrder (SQS → DynamoDB)", () => {
  let enviados;
  let pedidoNoBanco;

  beforeEach(() => {
    pedidoNoBanco = { orderId: ORDER_ID };
    enviados = simularDynamo((nome) => (nome === "GetCommand" ? { Item: pedidoNoBanco } : {}));
  });

  const mensagem = (corpo) => ({ Records: [{ body: JSON.stringify(corpo) }] });

  test("inicializa a etapa de preparação do pedido", async () => {
    await processar(mensagem({ eventType: "ORDER_CREATED", orderId: ORDER_ID }));

    const atualizacao = enviados.find((c) => c.nome === "UpdateCommand").input;
    assert.equal(atualizacao.Key.orderId, ORDER_ID);
    assert.equal(atualizacao.ExpressionAttributeValues[":status"], "AGUARDANDO_SEPARACAO");
  });

  test("é idempotente: não sobrescreve uma etapa já definida", async () => {
    await processar(mensagem({ eventType: "ORDER_CREATED", orderId: ORDER_ID }));
    const atualizacao = enviados.find((c) => c.nome === "UpdateCommand").input;
    assert.match(atualizacao.UpdateExpression, /if_not_exists\(preparacaoStatus/);
  });

  test("ignora eventos de outro tipo", async () => {
    await processar(mensagem({ eventType: "OUTRO", orderId: ORDER_ID }));
    assert.equal(enviados.length, 0);
  });

  test("mensagem sem orderId falha (vai para a DLQ após as tentativas)", async () => {
    await assert.rejects(() => processar(mensagem({ eventType: "ORDER_CREATED" })), /orderId/);
  });

  test("pedido inexistente falha para a mensagem ser reenviada", async () => {
    pedidoNoBanco = undefined;
    await assert.rejects(
      () => processar(mensagem({ eventType: "ORDER_CREATED", orderId: ORDER_ID })),
      /não encontrado/
    );
  });
});
