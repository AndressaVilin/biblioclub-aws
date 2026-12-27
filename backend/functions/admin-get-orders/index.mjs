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
      ...cabecalhosCors(),
    },
    body: JSON.stringify(dados),
  };
}

// Handler da Lambda
// Dados do usuário autenticado. As claims vêm do token validado pelo
// authorizer do Cognito no API Gateway.
function obterUsuario(event) {
  const claims = event.requestContext?.authorizer?.claims ?? {};

  const grupos = String(claims["cognito:groups"] ?? "")
    .replace(/[\[\]]/g, "")
    .split(/[,\s]+/)
    .filter(Boolean);

  return {
    userId: typeof claims.sub === "string" ? claims.sub : "",
    email:
      typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "",
    ehAdmin: grupos.includes("admin"),
  };
}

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
    // 1. Verifica a configuração
    if (!ORDERS_TABLE) {
      console.error("Tabela de pedidos não configurada.");

      return responder(500, {
        message: "Configuração interna do servidor inválida.",
      });
    }

    // 2. Busca todos os pedidos, percorrendo as páginas
    const usuario = obterUsuario(event);

    if (!usuario.userId) {
      return responder(401, {
        message: "Usuário não autenticado.",
      });
    }

    if (!usuario.ehAdmin) {
      return responder(403, {
        message: "Acesso restrito a administradores.",
      });
    }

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
