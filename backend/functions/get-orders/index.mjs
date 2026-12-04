import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

// Cliente do DynamoDB
const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

// Nome da tabela de pedidos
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
export async function handler() {
  try {
    // 1. Verifica a configuração
    if (!ORDERS_TABLE) {
      console.error("Tabela de pedidos não configurada.");

      return responder(500, {
        message: "Configuração interna do servidor inválida.",
      });
    }

    // 2. Busca todos os pedidos, percorrendo as páginas
    const pedidos = [];
    let ultimaChave;

    do {
      const resultado = await docClient.send(
        new ScanCommand({
          TableName: ORDERS_TABLE,
          ExclusiveStartKey: ultimaChave,
        })
      );

      pedidos.push(...(resultado.Items || []));

      ultimaChave = resultado.LastEvaluatedKey;
    } while (ultimaChave);

    // 3. Retorna os pedidos
    return responder(200, pedidos);
  } catch (erro) {
    console.error("Erro ao buscar pedidos:", erro);

    return responder(500, {
      message: "Erro interno ao consultar pedidos.",
    });
  }
}
