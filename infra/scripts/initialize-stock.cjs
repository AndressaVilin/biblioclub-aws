
const {
    DynamoDBClient,
  } = require('@aws-sdk/client-dynamodb');
  
  const {
    DynamoDBDocumentClient,
    ScanCommand,
    UpdateCommand,
  } = require('@aws-sdk/lib-dynamodb');
  
  const TABLE_NAME = 'BiblioclubProducts';
  const INITIAL_STOCK = 10;
  
  // Por padrão, apenas simula.
  // Para gravar no banco, execute com APPLY=true.
  const APPLY = process.env.APPLY === 'true';
  
  const client = new DynamoDBClient({
    region: 'us-east-1',
  });
  
  const dynamodb = DynamoDBDocumentClient.from(client);
  
  async function initializeStock() {
    console.log('Iniciando verificação do estoque...');
    console.log(`Modo: ${APPLY ? 'APLICAÇÃO' : 'SIMULAÇÃO'}`);
  
    let lastEvaluatedKey;
    let total = 0;
    let updated = 0;
    let skipped = 0;
  
    do {
      const resultado = await dynamodb.send(
        new ScanCommand({
          TableName: TABLE_NAME,
          ProjectionExpression: 'id, estoque',
          ExclusiveStartKey: lastEvaluatedKey,
        })
      );
  
      for (const produto of resultado.Items ?? []) {
        total++;
  
        if (produto.estoque !== undefined) {
          console.log(
            `Ignorado: produto ${produto.id} já possui estoque ${produto.estoque}`
          );
          skipped++;
          continue;
        }
  
        console.log(
          `Produto ${produto.id}: estoque inicial ${INITIAL_STOCK}`
        );
  
        if (APPLY) {
          await dynamodb.send(
            new UpdateCommand({
              TableName: TABLE_NAME,
              Key: {
                id: produto.id,
              },
              UpdateExpression: 'SET estoque = :estoque',
              ConditionExpression: 'attribute_not_exists(estoque)',
              ExpressionAttributeValues: {
                ':estoque': INITIAL_STOCK,
              },
            })
          );
  
          updated++;
        }
      }
  
      lastEvaluatedKey = resultado.LastEvaluatedKey;
  
    } while (lastEvaluatedKey);
  
    console.log('\nResumo da operação:');
    console.log(`Produtos encontrados: ${total}`);
    console.log(`Produtos atualizados: ${updated}`);
    console.log(`Produtos ignorados: ${skipped}`);
  
    if (!APPLY) {
      console.log(
        '\nSIMULAÇÃO concluída. Nenhum dado foi alterado.'
      );
      console.log(
        'Para aplicar, execute novamente com APPLY=true.'
      );
    } else {
      console.log('\nEstoque inicial configurado com sucesso!');
    }
  }
  
  initializeStock().catch((erro) => {
    console.error('Erro ao inicializar estoque:', erro);
    process.exitCode = 1;
  });
  