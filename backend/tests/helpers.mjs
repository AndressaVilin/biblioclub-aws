// Utilitários dos testes: variáveis de ambiente e um DynamoDB/SQS simulados.
// Este arquivo precisa ser importado ANTES de qualquer Lambda, porque elas
// leem as variáveis de ambiente quando o módulo é carregado.
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { SQSClient } from "@aws-sdk/client-sqs";

process.env.ORDERS_TABLE = "Orders";
process.env.PRODUCTS_TABLE = "Products";
process.env.ORDERS_QUEUE_URL = "https://sqs.local/orders";
process.env.ALLOWED_ORIGINS = "https://site.exemplo.com,http://localhost:8080";

// Silencia os logs das Lambdas durante os testes
console.log = () => {};
console.error = () => {};

export const ORDER_ID = "11111111-1111-1111-1111-111111111111";

export const ana = { sub: "ana", email: "Ana@Mail.com" };
export const bia = { sub: "bia", email: "bia@mail.com" };
export const admin = {
  sub: "adm",
  email: "adm@mail.com",
  "cognito:groups": "[admin]",
};

// Monta um evento do API Gateway. claims = null simula requisição sem token.
export function evento(claims, extra = {}) {
  return {
    headers: {},
    pathParameters: { orderId: ORDER_ID },
    requestContext: { authorizer: claims ? { claims } : undefined },
    ...extra,
  };
}

// Substitui o envio ao DynamoDB. `responder(nome, input)` devolve a resposta
// (ou lança um erro). Retorna a lista de comandos enviados.
export function simularDynamo(responder) {
  const enviados = [];

  DynamoDBDocumentClient.prototype.send = async function (comando) {
    const nome = comando.constructor.name;
    enviados.push({ nome, input: comando.input });
    return (await responder(nome, comando.input)) ?? {};
  };

  return enviados;
}

export function simularSqs(responder = async () => ({})) {
  const enviados = [];

  SQSClient.prototype.send = async function (comando) {
    enviados.push({ nome: comando.constructor.name, input: comando.input });
    return responder(comando.input);
  };

  return enviados;
}

export const corpo = (resposta) => JSON.parse(resposta.body);
