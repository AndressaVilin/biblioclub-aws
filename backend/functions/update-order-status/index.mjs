import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

// Cliente do DynamoDB
const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

// Nome da tabela
const ORDERS_TABLE = process.env.ORDERS_TABLE;

// Etapas permitidas
const ETAPAS = ["AGUARDANDO_SEPARACAO", "EM_PREPARACAO", "ENVIADO", "ENTREGUE"];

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

    // Somente administradores podem alterar o status.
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

    // 2. Valida o identificador do pedido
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

    // 3. Verifica o corpo da requisição
    if (typeof event.body !== "string" || event.body.trim() === "") {
      return responder(400, {
        message: "Corpo da requisição não informado.",
      });
    }

    // 4. Converte o JSON recebido
    let body;

    try {
      const conteudo = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf-8")
        : event.body;

      body = JSON.parse(conteudo);
    } catch {
      return responder(400, {
        message: "O corpo da requisição contém um JSON inválido.",
      });
    }

    // 5. Valida o conteúdo
    if (
      body === null ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !Object.hasOwn(body, "preparacaoStatus")
    ) {
      return responder(400, {
        message: "Informe somente o campo preparacaoStatus.",
      });
    }

    const novoStatus = body.preparacaoStatus;

    if (!ETAPAS.includes(novoStatus)) {
      return responder(400, {
        message: "Etapa de preparação inválida.",
      });
    }

    // 6. Consulta o pedido
    const resultado = await docClient.send(
      new GetCommand({
        TableName: ORDERS_TABLE,
        Key: { orderId },
      })
    );

    if (!resultado.Item) {
      return responder(404, {
        message: "Pedido não encontrado.",
      });
    }

    const pedido = resultado.Item;
    const statusAtual = pedido.preparacaoStatus;

    // 7. Verifica se o pedido possui gerenciamento de etapas
    if (!statusAtual || !ETAPAS.includes(statusAtual)) {
      return responder(409, {
        message: "Este pedido ainda não possui uma etapa de preparação válida.",
      });
    }

    // 8. Verifica se a mudança segue a ordem das etapas
    const indiceAtual = ETAPAS.indexOf(statusAtual);
    const indiceNovo = ETAPAS.indexOf(novoStatus);

    if (indiceNovo !== indiceAtual + 1) {
      return responder(409, {
        message: "A etapa informada não é a próxima etapa permitida.",
        statusAtual,
        proximaEtapa: ETAPAS[indiceAtual + 1] ?? null,
      });
    }

    // 9. Atualiza o pedido
    const statusGeral =
      novoStatus === "ENTREGUE" ? "CONCLUIDO" : "EM_PROCESSAMENTO";

    const atualizacao = await docClient.send(
      new UpdateCommand({
        TableName: ORDERS_TABLE,
        Key: { orderId },

        UpdateExpression:
          "SET preparacaoStatus = :novoStatus, #status = :statusGeral",

        ConditionExpression:
          "attribute_exists(orderId) AND preparacaoStatus = :statusAtual",

        ExpressionAttributeNames: {
          "#status": "status",
        },

        ExpressionAttributeValues: {
          ":novoStatus": novoStatus,
          ":statusGeral": statusGeral,
          ":statusAtual": statusAtual,
        },

        ReturnValues: "ALL_NEW",
      })
    );

    console.log(
      `Pedido ${orderId} atualizado de ${statusAtual} para ${novoStatus}.`
    );

    // 10. Retorna os dados atualizados
    return responder(200, {
      message: "Status do pedido atualizado com sucesso.",
      orderId,
      status: atualizacao.Attributes.status,
      preparacaoStatus: atualizacao.Attributes.preparacaoStatus,
    });
  } catch (erro) {
    console.error("Erro ao atualizar status do pedido:", erro);

    if (erro.name === "ConditionalCheckFailedException") {
      return responder(409, {
        message:
          "O status do pedido foi alterado por outra operação. Consulte novamente o pedido.",
      });
    }

    return responder(500, {
      message: "Erro interno ao atualizar o status do pedido.",
    });
  }
}
