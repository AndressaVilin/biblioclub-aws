# BiblioClub — E-commerce Serverless na AWS
 
O BiblioClub é uma aplicação de comércio eletrônico de livros desenvolvida como parte de um desafio prático de arquitetura Serverless na AWS.
 
O projeto simula o funcionamento de uma livraria virtual, permitindo consultar um catálogo de livros, adicionar produtos ao carrinho, realizar pedidos e acompanhar seu processamento.
 
A solução utiliza serviços gerenciados da AWS, combinando comunicação síncrona por meio de APIs e processamento assíncrono orientado a eventos, com infraestrutura definida como código utilizando AWS Cloud Development Kit (CDK).
 
## 1. Entregáveis
 
- **Repositório GitHub:** https://github.com/AndressaVilin/biblioclub-aws
- **Loja publicada:** https://d3p8f1ga981xrd.cloudfront.net
- **Página administrativa:** https://d3p8f1ga981xrd.cloudfront.net/admin-pedidos.html
 
## 2. Tecnologias utilizadas
 
**Frontend**
- HTML5
- CSS3
- JavaScript
- Tailwind CSS
 
**Backend e infraestrutura**
- Node.js
- AWS Lambda
- Amazon API Gateway
- Amazon DynamoDB
- Amazon DynamoDB Streams
- Amazon SQS
- Amazon S3
- Amazon CloudFront
- AWS CDK
 
## 3. Funcionalidades
 
### Loja virtual
 
- Visualização do catálogo de livros.
- Consulta de produtos.
- Adição e remoção de produtos do carrinho.
- Finalização de pedidos.
- Consulta do histórico de pedidos.
- Acompanhamento do status e da preparação dos pedidos.
 
### Administração de pedidos
 
O projeto também possui uma página administrativa destinada ao gerenciamento dos pedidos realizados na loja.
 
**Acesso:** https://d3p8f1ga981xrd.cloudfront.net/admin-pedidos.html
 
Essa página não possui um link na navegação pública da loja e é acessada diretamente pela URL.
 
Por meio da interface administrativa, é possível:
 
- Consultar os pedidos registrados.
- Visualizar informações dos pedidos.
- Atualizar o status de um pedido.
- Gerenciar as etapas de preparação dos pedidos.
 
Quando o administrador atualiza um status, a página envia uma requisição pelo método `PATCH` ao API Gateway. A Lambda responsável realiza a atualização no DynamoDB e retorna o resultado à interface.
 
Essa operação utiliza comunicação síncrona e não passa pela fila SQS.
 
**Importante:** a página administrativa é demonstrativa e não possui autenticação ou controle de acesso adequado. Portanto, não deve ser considerada segura para uso em um ambiente de produção.
 
A API também não possui autenticação: qualquer pessoa que conheça a URL pode consultar pedidos (incluindo dados do cliente) e alterar status. Use apenas dados de teste.
 
## 4. Arquitetura AWS
 
A aplicação utiliza uma arquitetura Serverless, na qual os serviços gerenciados da AWS são responsáveis por hospedar o frontend, disponibilizar a API, armazenar os dados e executar o processamento dos pedidos.
 
### Diagrama da arquitetura
 
![Arquitetura AWS do BiblioClub](docs/arquitetura-biblioclub.png)
 
*Setas azuis: comunicação síncrona. Setas laranja: comunicação assíncrona. Setas vermelhas tracejadas: falhas encaminhadas às DLQs.*
 
### Principais serviços e responsabilidades
 
| Serviço | Responsabilidade no projeto |
|---|---|
| Amazon S3 | Armazena os arquivos estáticos do frontend da loja. |
| Amazon CloudFront | Distribui o frontend pela internet, permitindo o acesso público à aplicação. |
| Amazon API Gateway | Disponibiliza os endpoints HTTP e encaminha as requisições para as funções Lambda correspondentes. |
| AWS Lambda | Executa a lógica de negócio, atende às requisições da API e realiza o processamento assíncrono dos pedidos. |
| Amazon DynamoDB | Armazena os dados dos produtos e dos pedidos. |
| Amazon DynamoDB Streams | Detecta alterações na tabela de pedidos e disponibiliza eventos para processamento. |
| Amazon SQS | Armazena mensagens de forma assíncrona, desacoplando a publicação dos eventos do processamento posterior dos pedidos. |
| Dead Letter Queues (DLQs) | Armazenam informações sobre eventos e mensagens que não conseguiram ser processados após as tentativas configuradas. |
| AWS CDK | Define e provisiona a infraestrutura da aplicação por meio de código. |
 
### Visão geral da comunicação
 
A arquitetura utiliza três fluxos principais:
 
- **Hospedagem do frontend:** o Amazon CloudFront distribui os arquivos estáticos armazenados no Amazon S3. O navegador utiliza esses arquivos para apresentar a loja e a página administrativa.
- **Comunicação síncrona:** o frontend envia requisições diretamente ao API Gateway, que aciona as funções Lambda responsáveis pelas operações e retorna uma resposta ao cliente.
- **Comunicação assíncrona:** a criação de um pedido gera um evento no DynamoDB Streams, que é publicado no SQS por uma Lambda e posteriormente consumido por outra função Lambda.
 
Essa separação permite que o registro do pedido aconteça independentemente do processamento assíncrono posterior.
 
## 5. Comunicação síncrona e assíncrona
 
Um dos objetivos do projeto é demonstrar a utilização de dois modelos de comunicação: síncrono e assíncrono.
 
### 5.1. Comunicação síncrona
 
Na comunicação síncrona, a aplicação faz uma solicitação e aguarda a execução da operação e o retorno da resposta.
 
No BiblioClub, esse modelo é utilizado nas operações disponibilizadas pela API, como:
 
- Consulta de produtos.
- Criação de pedidos.
- Consulta de pedidos.
- Consulta do acompanhamento de pedidos.
- Atualização do status de pedidos pela página administrativa.
 
**Exemplo: atualização de um pedido pelo administrador**
 
1. O administrador acessa a página de gerenciamento.
2. Seleciona o pedido e solicita uma atualização de status.
3. O frontend envia uma requisição `PATCH` ao API Gateway.
4. O API Gateway aciona a Lambda `BiblioclubUpdateOrderStatus`.
5. A Lambda atualiza as informações na tabela `BiblioclubOrders`, no DynamoDB.
6. A resposta retorna pela API e a interface apresenta o resultado da operação.
 
Nesse fluxo, o administrador aguarda a resposta da operação. Não existe uma mensagem enviada à fila SQS para realizar essa atualização.
 
### 5.2. Comunicação assíncrona
 
Na comunicação assíncrona, uma operação pode gerar um evento que será processado posteriormente, sem que a aplicação precise aguardar a conclusão de todas as etapas seguintes.
 
No BiblioClub, esse modelo é utilizado no processamento inicial dos pedidos, por meio do DynamoDB Streams, das funções Lambda e do Amazon SQS.
 
**Exemplo: processamento de um novo pedido**
 
1. O cliente finaliza a compra na loja.
2. O frontend envia uma requisição `POST` ao API Gateway.
3. O API Gateway aciona a Lambda `BiblioclubCreateOrder`.
4. A Lambda consulta os produtos, verifica o estoque e, em uma transação do DynamoDB, atualiza o estoque e registra o pedido na tabela `BiblioclubOrders`. Em seguida, retorna a resposta da criação ao cliente.
5. O DynamoDB Streams identifica a inserção do novo pedido.
6. A Lambda `BiblioclubPublishOrder` recebe o evento e publica uma mensagem na fila `BiblioclubOrdersQueue`.
7. A fila SQS armazena a mensagem até que ela seja consumida.
8. A Lambda `BiblioclubProcessOrder` consome a mensagem e realiza o processamento inicial do pedido.
9. A função verifica o campo de preparação e, caso ainda não esteja definido, atualiza seu valor para `AGUARDANDO_SEPARACAO` no DynamoDB.
 
O processamento assíncrono ocorre independentemente da resposta inicial do checkout. Portanto, o cliente não precisa aguardar a conclusão dessa etapa para receber a confirmação do registro do pedido.
 
**Importante:** nesse projeto, o processamento assíncrono inicializa o status de preparação do pedido. As etapas posteriores são atualizadas manualmente pela interface administrativa, por meio da API.
 
### 5.3. Diferença entre os dois modelos no projeto
 
| Comunicação síncrona | Comunicação assíncrona |
|---|---|
| O solicitante aguarda a resposta da operação. | O processamento posterior acontece de forma independente. |
| Utiliza API Gateway e Lambda. | Utiliza DynamoDB Streams, Lambda e SQS. |
| Exemplo: atualização de status pelo administrador. | Exemplo: publicação e processamento inicial de um novo pedido. |
| Retorna uma resposta diretamente à requisição. | Utiliza mensagens para comunicação entre etapas. |
 
## 6. Processamento de pedidos e filas SQS
 
O Amazon SQS é utilizado para desacoplar a publicação de eventos de novos pedidos de seu processamento posterior.
 
No BiblioClub, sua responsabilidade é receber e armazenar as mensagens geradas pela Lambda publicadora, permitindo que outra função Lambda realize o processamento de forma assíncrona.
 
### Como funciona a fila principal
 
A fila principal utilizada é a `BiblioclubOrdersQueue`.
 
O funcionamento envolve duas funções Lambda:
 
**BiblioclubPublishOrder**
 
- Recebe os eventos de inserção de novos pedidos disponibilizados pelo DynamoDB Streams.
- Identifica os pedidos criados.
- Publica uma mensagem do tipo `ORDER_CREATED` na fila principal, contendo a identificação do pedido.
 
**BiblioclubProcessOrder**
 
- Consome as mensagens disponibilizadas pela fila.
- Utiliza a identificação do pedido para realizar o processamento inicial.
- Verifica se o campo `preparacaoStatus` está definido.
- Caso esteja ausente, atualiza o campo para `AGUARDANDO_SEPARACAO` no DynamoDB.
- Após o processamento bem-sucedido, a mensagem é removida da fila pelo mecanismo de integração entre SQS e Lambda.
 
### Qual é a importância do SQS nesse fluxo?
 
O SQS permite separar a criação do pedido do processamento posterior, evitando que a conclusão do checkout dependa da execução dessa etapa assíncrona.
 
Além disso, a fila oferece:
 
- Armazenamento temporário de mensagens.
- Desacoplamento entre a função publicadora e a consumidora.
- Possibilidade de novas tentativas em caso de falhas.
- Encaminhamento de mensagens com falha para uma Dead Letter Queue.
 
No escopo atual, o SQS é utilizado para demonstrar esse processamento assíncrono inicial. Ele não automatiza todas as etapas de preparação ou envio dos pedidos.
 
### 6.1. Etapas de preparação dos pedidos
 
Os pedidos possuem etapas que representam seu andamento na preparação e entrega:
 
- `AGUARDANDO_SEPARACAO`: pedido aguardando o início da preparação.
- `EM_PREPARACAO`: pedido em preparação.
- `ENVIADO`: pedido enviado.
- `ENTREGUE`: pedido entregue.
 
O processamento assíncrono inicializa o status como `AGUARDANDO_SEPARACAO`, caso ele ainda não esteja definido. As atualizações posteriores são realizadas manualmente pela interface administrativa.
 
### 6.2. Tratamento de falhas e DLQs
 
O projeto utiliza duas Dead Letter Queues (DLQs), responsáveis por receber informações sobre eventos e mensagens que não conseguiram ser processados após as tentativas configuradas.
 
**BiblioclubPublishOrderDLQ**
 
Recebe eventos do DynamoDB Streams que não conseguiram ser processados pela Lambda `BiblioclubPublishOrder` após o esgotamento das tentativas configuradas no Event Source Mapping (`retryAttempts: 3`).
 
Essa fila registra informações dos eventos que falharam durante a etapa de publicação na fila principal, permitindo identificar o que precisa ser investigado.
 
**BiblioclubOrdersDLQ**
 
Recebe mensagens da fila principal `BiblioclubOrdersQueue` que falharam durante o processamento pela Lambda `BiblioclubProcessOrder`, respeitando o limite de recebimentos configurado (`maxReceiveCount: 3`).
 
Essa fila preserva as mensagens que não conseguiram ser processadas pelo consumidor.
 
**Recuperação de falhas**
 
A separação das DLQs permite identificar em qual etapa ocorreu a falha:
 
- **Falha na publicação:** problema durante o processamento do evento pelo publicador.
- **Falha no consumo:** problema durante o processamento da mensagem pela função consumidora.
 
As DLQs guardam as mensagens (e, no caso do publicador, informações sobre os eventos) para investigação e possível recuperação posterior. O reprocessamento não acontece automaticamente e exige uma ação posterior.
 
## 7. Endpoints da API
 
**Base URL:**
 
`https://1d3d82zwb9.execute-api.us-east-1.amazonaws.com/prod`
 
| Método | Endpoint | Descrição |
|---|---|---|
| GET | `/products` | Lista os produtos disponíveis. |
| POST | `/orders` | Cria um novo pedido. |
| GET | `/orders` | Consulta os pedidos registrados. |
| GET | `/orders/{orderId}` | Consulta um pedido específico. |
| GET | `/orders/{orderId}/tracking` | Consulta o acompanhamento de um pedido. |
| PATCH | `/orders/{orderId}/status` | Atualiza o status de um pedido. |
 
## 8. Testes realizados
 
Durante o desenvolvimento, foram realizados testes para verificar o funcionamento das funcionalidades e a integração entre os serviços.
 
Entre as validações realizadas estão:
 
- Consulta de produtos pela API.
- Criação de pedidos.
- Consulta de pedidos registrados.
- Histórico de pedidos.
- Acompanhamento da preparação dos pedidos.
- Atualização de status pela interface administrativa.
- Processamento assíncrono utilizando Amazon SQS.
- Teste de falha do consumidor, com encaminhamento de mensagem para `BiblioclubOrdersDLQ`.
- Verificação da configuração da DLQ do publicador.
 
**Observação:** o encaminhamento para a DLQ do consumidor foi validado por teste prático. A DLQ do publicador foi implementada e configurada, mas não foi submetida a um teste de falha controlada.
 
## 9. Como executar e implantar
 
### Pré-requisitos
 
- Node.js e npm.
- Conta AWS.
- AWS CLI configurada com credenciais válidas.
- AWS CDK.
- Git.
 
### Clonar o repositório
 
```bash
git clone https://github.com/AndressaVilin/biblioclub-aws.git
```
 
### Instalar as dependências da infraestrutura
 
A infraestrutura está definida com AWS CDK no diretório `infra`.
 
```bash
cd biblioclub-aws/infra
npm install
```
 
### Preparar o ambiente AWS CDK
 
Caso seja a primeira utilização do CDK nessa conta e região, execute:
 
```bash
npx cdk bootstrap
```
 
Essa preparação é necessária apenas uma vez por ambiente AWS CDK.
 
### Conferir as alterações da infraestrutura
 
Antes de realizar a implantação, é possível conferir as alterações que serão aplicadas:
 
```bash
npx cdk diff --strict
```
 
### Implantar a infraestrutura
 
```bash
npx cdk deploy
```
 
A implantação exige uma conta AWS configurada e permissões adequadas para criar e atualizar os recursos utilizados pelo projeto.
 
**Atenção:** a utilização dos serviços AWS pode gerar custos, dependendo dos recursos provisionados e do consumo.
 
**Limpeza:** as tabelas DynamoDB foram configuradas com `RemovalPolicy.RETAIN`. Por isso, `npx cdk destroy` não as remove, e elas continuam existindo (e podendo gerar custo) até serem excluídas manualmente no console da AWS.
 
## 10. Segurança e limitações
 
- A aplicação não possui autenticação de clientes com Amazon Cognito.
- A página administrativa é demonstrativa e não possui autenticação ou controle de acesso adequado para produção.
- A API não possui autenticação: qualquer pessoa que conheça a URL pode consultar pedidos (incluindo dados do cliente) e alterar status. Use apenas dados de teste.
- O fluxo de pagamento é demonstrativo e não utiliza integração com um provedor de pagamentos real.
- As DLQs armazenam mensagens e informações de eventos com falha, mas não realizam reprocessamento automático.
- O processamento assíncrono pelo SQS é limitado à inicialização do status de preparação do pedido, caso o campo ainda não esteja definido.
- As etapas posteriores de preparação são gerenciadas manualmente pela interface administrativa.
- O projeto foi desenvolvido com finalidade educacional e demonstrativa, não devendo ser considerado pronto para uma operação comercial real sem melhorias adicionais de segurança e confiabilidade.
 
## 11. Autora
 
Desenvolvido por Andressa Evilin como parte de um desafio prático de desenvolvimento de uma aplicação de comércio eletrônico utilizando arquitetura Serverless na AWS.