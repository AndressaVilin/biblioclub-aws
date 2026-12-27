import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const ORDERS_TABLE = process.env.ORDERS_TABLE;

// Índice secundário que agrupa os pedidos por usuário
const USER_ORDERS_INDEX = "UserOrdersIndex";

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

// Dados do usuário autenticado. As claims vêm do token validado pelo
// authorizer do Cognito no API Gateway.
function obterUsuario(event) {
  const claims = event.requestContext?.authorizer?.claims ?? {};

  return {
    userId: typeof claims.sub === "string" ? claims.sub : "",
  };
}

// Lista somente os pedidos do usuário autenticado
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
    if (!ORDERS_TABLE) {
      console.error("Tabela de pedidos não configurada.");

      return responder(500, {
        message: "Configuração interna do servidor inválida.",
      });
    }

    const usuario = obterUsuario(event);

    if (!usuario.userId) {
      return responder(401, {
        message: "Usuário não autenticado.",
      });
    }

    const pedidos = [];
    let ultimaChave;

    do {
      const resultado = await docClient.send(
        new QueryCommand({
          TableName: ORDERS_TABLE,
          IndexName: USER_ORDERS_INDEX,
          KeyConditionExpression: "userId = :userId",
          ExpressionAttributeValues: {
            ":userId": usuario.userId,
          },
          // Pedidos mais recentes primeiro
          ScanIndexForward: false,
          ExclusiveStartKey: ultimaChave,
        })
      );

      pedidos.push(...(resultado.Items || []));

      ultimaChave = resultado.LastEvaluatedKey;
    } while (ultimaChave);

    // Mesmo formato usado pelo acompanhamento de pedidos
    return responder(
      200,
      pedidos.map((pedido) => ({
        orderId: pedido.orderId,
        dataCriacao: pedido.dataCriacao,
        status: pedido.status,
        preparacaoStatus: pedido.preparacaoStatus ?? "AGUARDANDO_ATUALIZACAO",
        formaPagamento: pedido.formaPagamento,
        itens: pedido.itens,
        resumo: {
          subtotal: pedido.subtotalCentavos / 100,
          frete: pedido.freteCentavos / 100,
          total: pedido.totalCentavos / 100,
        },
      }))
    );
  } catch (erro) {
    console.error("Erro ao buscar pedidos:", erro);

    return responder(500, {
      message: "Erro interno ao consultar pedidos.",
    });
  }
}
