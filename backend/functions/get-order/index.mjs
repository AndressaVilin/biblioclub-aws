import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";

// Cliente do DynamoDB
const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

// Nome da tabela
const ORDERS_TABLE = process.env.ORDERS_TABLE;

// Resposta padronizada
function responder(statusCode, dados) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
    body: JSON.stringify(dados),
  };
}

// Handler da Lambda
export async function handler(event) {
  try {
    // 1. Verifica a configuração
    if (!ORDERS_TABLE) {
      console.error("Tabela de pedidos não configurada.");

      return responder(500, {
        message: "Configuração interna do servidor inválida.",
      });
    }

    // 2. Obtém o ID pela rota da API
    const orderId = event.pathParameters?.orderId;

    if (
      typeof orderId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        orderId
      )
    ) {
      return responder(400, {
        message: "Identificador do pedido inválido.",
      });
    }

    // 3. Consulta o pedido no DynamoDB
    const resultado = await docClient.send(
      new GetCommand({
        TableName: ORDERS_TABLE,
        Key: {
          orderId,
        },
      })
    );

    // 4. Verifica se o pedido existe
    if (!resultado.Item) {
      return responder(404, {
        message: "Pedido não encontrado.",
      });
    }

    // 5. Retorna os dados do pedido
    const pedido = resultado.Item;

    return responder(200, {
      orderId: pedido.orderId,
      dataCriacao: pedido.dataCriacao,
      status: pedido.status,
      preparacaoStatus: pedido.preparacaoStatus,
      cliente: pedido.cliente,
      formaPagamento: pedido.formaPagamento,
      itens: pedido.itens,
      resumo: {
        subtotal: pedido.subtotalCentavos / 100,
        frete: pedido.freteCentavos / 100,
        total: pedido.totalCentavos / 100,
      },
    });
  } catch (erro) {
    console.error("Erro ao consultar pedido:", erro);

    return responder(500, {
      message: "Erro interno ao consultar pedido.",
    });
  }
}
