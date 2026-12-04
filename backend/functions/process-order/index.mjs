import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const ORDERS_TABLE = process.env.ORDERS_TABLE;

export const handler = async (event) => {
  for (const record of event.Records) {
    const message = JSON.parse(record.body);

    if (message.eventType !== "ORDER_CREATED") {
      console.log("Tipo de evento ignorado:", message.eventType);
      continue;
    }

    const { orderId } = message;

    if (!orderId) {
      throw new Error("Mensagem sem orderId.");
    }

    // Consulta o pedido no DynamoDB
    const result = await docClient.send(
      new GetCommand({
        TableName: ORDERS_TABLE,
        Key: { orderId },
      })
    );

    if (!result.Item) {
      throw new Error(`Pedido ${orderId} não encontrado.`);
    }

    // Atualiza o estado de preparação
    await docClient.send(
      new UpdateCommand({
        TableName: ORDERS_TABLE,
        Key: { orderId },
        UpdateExpression:
          "SET preparacaoStatus = if_not_exists(preparacaoStatus, :status)",
        ExpressionAttributeValues: {
          ":status": "AGUARDANDO_SEPARACAO",
        },
      })
    );

    console.log(`Pedido ${orderId} atualizado para AGUARDANDO_SEPARACAO.`);
  }
};
