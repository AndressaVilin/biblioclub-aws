
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

const sqsClient = new SQSClient({});

const ORDERS_QUEUE_URL = process.env.ORDERS_QUEUE_URL;

export const handler = async (event) => {
  for (const record of event.Records) {
    // Só queremos processar pedidos recém-criados
    if (record.eventName !== "INSERT") {
      continue;
    }

    // Recupera o ID do pedido criado
    const orderId = record.dynamodb?.NewImage?.orderId?.S;

    if (!orderId) {
      throw new Error("Evento sem orderId.");
    }

    // Monta a mensagem que será enviada ao SQS
    const message = {
      eventType: "ORDER_CREATED",
      orderId,
    };

    // Publica a mensagem na fila principal
    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: ORDERS_QUEUE_URL,
        MessageBody: JSON.stringify(message),
      })
    );

    console.log(`Pedido ${orderId} enviado para a fila.`);
  }
};
