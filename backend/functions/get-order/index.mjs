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

    const usuario = obterUsuario(event);

    if (!usuario.userId) {
      return responder(401, {
        message: "Usuário não autenticado.",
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

    // 5. Cada cliente só acessa os próprios pedidos (admin acessa todos).
    // Responde 404 para não revelar que o pedido existe.
    const pedido = resultado.Item;

    if (!usuario.ehAdmin && pedido.userId !== usuario.userId) {
      return responder(404, {
        message: "Pedido não encontrado.",
      });
    }

    // 6. Retorna os dados do pedido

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
