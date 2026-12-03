import {
    DynamoDBClient
  } from '@aws-sdk/client-dynamodb';
  
  import {
    DynamoDBDocumentClient,
    ScanCommand
  } from '@aws-sdk/lib-dynamodb';
  
 
  const client = new DynamoDBClient({});
  
  const docClient = DynamoDBDocumentClient.from(client);
  
  export async function handler(event) {
    try {
      const tabela = process.env.PRODUCTS_TABLE;
  
      
      const produtos = [];
      let lastEvaluatedKey;
  
      do {
        const resposta = await docClient.send(
          new ScanCommand({
            TableName: tabela,
            ExclusiveStartKey: lastEvaluatedKey
          })
        );
  
        produtos.push(...(resposta.Items || []));
  
        lastEvaluatedKey = resposta.LastEvaluatedKey;
  
      } while (lastEvaluatedKey);
  
     
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify(produtos)
      };
  
    } catch (erro) {
      console.error('Erro ao buscar produtos:', erro);
  
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({
          message: 'Erro interno ao consultar catálogo.'
        })
      };
    }
  }