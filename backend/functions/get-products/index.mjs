import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});

const docClient = DynamoDBDocumentClient.from(client);

// CORS: só as origens configuradas no CDK (ALLOWED_ORIGINS) recebem permissão.
const ORIGENS_PERMITIDAS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origem) => origem.trim())
  .filter(Boolean);

let origemDaRequisicao = ORIGENS_PERMITIDAS[0] ?? "";

function definirOrigem(event) {
  const origem = event?.headers?.origin ?? event?.headers?.Origin ?? "";

  origemDaRequisicao = ORIGENS_PERMITIDAS.includes(origem)
    ? origem
    : (ORIGENS_PERMITIDAS[0] ?? "");
}

function cabecalhosCors() {
  return origemDaRequisicao
    ? { "Access-Control-Allow-Origin": origemDaRequisicao, Vary: "Origin" }
    : {};
}

export async function handler(event) {
  definirOrigem(event);

  try {
    const tabela = process.env.PRODUCTS_TABLE;

    const produtos = [];
    let lastEvaluatedKey;

    do {
      const resposta = await docClient.send(
        new ScanCommand({
          TableName: tabela,
          ExclusiveStartKey: lastEvaluatedKey,
        })
      );

      produtos.push(...(resposta.Items || []));

      lastEvaluatedKey = resposta.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        ...cabecalhosCors(),
      },
      body: JSON.stringify(produtos),
    };
  } catch (erro) {
    console.error("Erro ao buscar produtos:", erro);

    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        ...cabecalhosCors(),
      },
      body: JSON.stringify({
        message: "Erro interno ao consultar catálogo.",
      }),
    };
  }
}
