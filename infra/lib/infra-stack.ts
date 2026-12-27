import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";

import * as s3 from "aws-cdk-lib/aws-s3";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as path from "node:path";
import * as fs from "node:fs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambdaDestinations from "aws-cdk-lib/aws-lambda-destinations";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as budgets from "aws-cdk-lib/aws-budgets";

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const siteBucket = new s3.Bucket(this, "BiblioclubSiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // CloudFront
    const distribution = new cloudfront.Distribution(
      this,
      "BiblioclubDistribution",
      {
        defaultBehavior: {
          origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket),
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        },
        defaultRootObject: "index.html",
      }
    );

    // Origens autorizadas a chamar a API (CORS). Para testar a partir do
    // computador, informe -c devOrigin=http://localhost:8080 no deploy.
    const siteUrl = `https://${distribution.distributionDomainName}`;
    const devOrigin = this.node.tryGetContext("devOrigin") as string | undefined;
    const allowedOrigins = [siteUrl, ...(devOrigin ? [devOrigin] : [])];
    const corsEnv = { ALLOWED_ORIGINS: allowedOrigins.join(",") };

    // Tabela de produtos
    const productsTable = new dynamodb.Table(this, "BiblioclubProductsTable", {
      tableName: "BiblioclubProducts",
      partitionKey: {
        name: "id",
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Tabela de pedidos
    const ordersTable = new dynamodb.Table(this, "BiblioclubOrdersTable", {
      tableName: "BiblioclubOrders",
      partitionKey: {
        name: "orderId",
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      stream: dynamodb.StreamViewType.NEW_IMAGE,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Índice para listar os pedidos de cada usuário, do mais recente ao mais antigo
    ordersTable.addGlobalSecondaryIndex({
      indexName: "UserOrdersIndex",
      partitionKey: {
        name: "userId",
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: "dataCriacao",
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Cognito: contas dos clientes
    const userPool = new cognito.UserPool(this, "BiblioclubUserPool", {
      userPoolName: "BiblioclubUsers",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: false },
        fullname: { required: true, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Grupo dos administradores da loja
    new cognito.CfnUserPoolGroup(this, "BiblioclubAdminGroup", {
      userPoolId: userPool.userPoolId,
      groupName: "admin",
      description: "Administradores do BiblioClub",
    });

    // Fila para mensagens que falharam no processamento
    const ordersDlq = new sqs.Queue(this, "OrdersDLQ", {
      queueName: "BiblioclubOrdersDLQ",
      retentionPeriod: cdk.Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });

    // Fila para eventos que falharam ao serem publicados no SQS
    const publishOrderDlq = new sqs.Queue(this, "PublishOrderDLQ", {
      queueName: "BiblioclubPublishOrderDLQ",
      retentionPeriod: cdk.Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });

    // Fila principal de pedidos
    const ordersQueue = new sqs.Queue(this, "OrdersQueue", {
      queueName: "BiblioclubOrdersQueue",
      retentionPeriod: cdk.Duration.days(4),
      visibilityTimeout: cdk.Duration.seconds(60),
      encryption: sqs.QueueEncryption.SQS_MANAGED,

      deadLetterQueue: {
        queue: ordersDlq,
        maxReceiveCount: 3,
      },
    });

    // Lambda responsável por enviar novos pedidos para o SQS
    const publishOrderFunction = new lambda.Function(
      this,
      "PublishOrderFunction",
      {
        functionName: "BiblioclubPublishOrder",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/publish-order")
        ),
        environment: {
          ORDERS_QUEUE_URL: ordersQueue.queueUrl,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    // Permite que a Lambda leia os eventos do DynamoDB Streams
    ordersTable.grantStreamRead(publishOrderFunction);

    // Permite que a Lambda envie mensagens para a fila SQS
    ordersQueue.grantSendMessages(publishOrderFunction);

    // Aciona a Lambda quando houver eventos no DynamoDB Streams
    publishOrderFunction.addEventSource(
      new lambdaEventSources.DynamoEventSource(ordersTable, {
        startingPosition: lambda.StartingPosition.LATEST,
        batchSize: 1,
        retryAttempts: 3,
        onFailure: new lambdaDestinations.SqsDestination(publishOrderDlq),
      })
    );

    // Lambda responsável por processar os pedidos recebidos pelo SQS
    const processOrderFunction = new lambda.Function(
      this,
      "ProcessOrderFunction",
      {
        functionName: "BiblioclubProcessOrder",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/process-order")
        ),
        environment: {
          ORDERS_TABLE: ordersTable.tableName,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    // Permite consultar e atualizar os pedidos no DynamoDB
    ordersTable.grant(
      processOrderFunction,
      "dynamodb:GetItem",
      "dynamodb:UpdateItem"
    );

    // Aciona a Lambda quando houver mensagens na fila principal
    processOrderFunction.addEventSource(
      new lambdaEventSources.SqsEventSource(ordersQueue, {
        batchSize: 1,
        maxBatchingWindow: cdk.Duration.seconds(0),
      })
    );
    // Lambda para consultar produtos
    const getProductsFunction = new lambda.Function(
      this,
      "GetProductsFunction",
      {
        functionName: "BiblioclubGetProducts",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/get-products")
        ),
        environment: {
          ...corsEnv,
          PRODUCTS_TABLE: productsTable.tableName,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    productsTable.grantReadData(getProductsFunction);

    // Lambda para criar pedidos
    const createOrderFunction = new lambda.Function(
      this,
      "CreateOrderFunction",
      {
        functionName: "BiblioclubCreateOrder",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/create-order")
        ),
        environment: {
          ...corsEnv,
          PRODUCTS_TABLE: productsTable.tableName,
          ORDERS_TABLE: ordersTable.tableName,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    productsTable.grant(
      createOrderFunction,
      "dynamodb:GetItem",
      "dynamodb:UpdateItem",
      "dynamodb:TransactWriteItems"
    );

    ordersTable.grant(
      createOrderFunction,
      "dynamodb:TransactWriteItems",
      "dynamodb:PutItem"
    );

    // Lambda para consultar um pedido
    const getOrderFunction = new lambda.Function(this, "GetOrderFunction", {
      functionName: "BiblioclubGetOrder",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "../../backend/functions/get-order")
      ),
      environment: {
        ...corsEnv,
        ORDERS_TABLE: ordersTable.tableName,
      },
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
    });

    // Permite consultar somente um pedido pelo seu ID
    ordersTable.grant(getOrderFunction, "dynamodb:GetItem");

    // Lambda para listar os pedidos do usuário autenticado
    const getOrdersFunction = new lambda.Function(this, "GetOrdersFunction", {
      functionName: "BiblioclubGetOrders",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "../../backend/functions/get-orders")
      ),
      environment: {
        ...corsEnv,
        ORDERS_TABLE: ordersTable.tableName,
      },
      timeout: cdk.Duration.seconds(15),
      memorySize: 128,
    });

    // Permite listar os pedidos no DynamoDB
    // Lista somente os pedidos do usuário autenticado, pelo índice por usuário
    ordersTable.grant(getOrdersFunction, "dynamodb:Query");

    // Lambda para listar todos os pedidos (somente administradores)
    const adminGetOrdersFunction = new lambda.Function(
      this,
      "AdminGetOrdersFunction",
      {
        functionName: "BiblioclubAdminGetOrders",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/admin-get-orders")
        ),
        environment: {
          ...corsEnv,
          ORDERS_TABLE: ordersTable.tableName,
        },
        timeout: cdk.Duration.seconds(15),
        memorySize: 128,
      }
    );

    ordersTable.grant(adminGetOrdersFunction, "dynamodb:Scan");

    // Lambda para consultar os dados de acompanhamento do pedido
    const getOrderTrackingFunction = new lambda.Function(
      this,
      "GetOrderTrackingFunction",
      {
        functionName: "BiblioclubGetOrderTracking",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/get-order-tracking")
        ),
        environment: {
          ...corsEnv,
          ORDERS_TABLE: ordersTable.tableName,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    // Permite consultar somente um pedido pelo seu ID
    ordersTable.grant(getOrderTrackingFunction, "dynamodb:GetItem");

    // Lambda para atualizar o status de preparação do pedido
    const updateOrderStatusFunction = new lambda.Function(
      this,
      "UpdateOrderStatusFunction",
      {
        functionName: "BiblioclubUpdateOrderStatus",
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/update-order-status")
        ),
        environment: {
          ...corsEnv,
          ORDERS_TABLE: ordersTable.tableName,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    // Permite consultar e atualizar os pedidos no DynamoDB
    ordersTable.grant(
      updateOrderStatusFunction,
      "dynamodb:GetItem",
      "dynamodb:UpdateItem"
    );

    // ==========================================
    // IA: busca semântica e chat com RAG (Amazon Bedrock)
    // ==========================================
    const embedModelId = "amazon.titan-embed-text-v2:0";
    const chatModel = "amazon.nova-2-lite-v1:0";
    const chatProfileId = `us.${chatModel}`;

    // Um vetor por livro; é recriado pela Lambda se for apagado
    const embeddingsTable = new dynamodb.Table(this, "BiblioclubEmbeddingsTable", {
      tableName: "BiblioclubEmbeddings",
      partitionKey: { name: "id", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const modeloArn = (regiao: string, modelo: string) =>
      `arn:${this.partition}:bedrock:${regiao}::foundation-model/${modelo}`;

    const criarFuncaoIa = (id: string, nome: string, handler: string) => {
      const funcao = new lambda.Function(this, id, {
        functionName: nome,
        runtime: lambda.Runtime.NODEJS_22_X,
        handler,
        code: lambda.Code.fromAsset(
          path.join(__dirname, "../../backend/functions/ai")
        ),
        environment: {
          ...corsEnv,
          PRODUCTS_TABLE: productsTable.tableName,
          EMBEDDINGS_TABLE: embeddingsTable.tableName,
          EMBED_MODEL_ID: embedModelId,
          CHAT_MODEL_ID: chatProfileId,
        },
        // O API Gateway espera no máximo 29 segundos
        timeout: cdk.Duration.seconds(29),
        memorySize: 512,
      });

      productsTable.grant(funcao, "dynamodb:Scan");
      embeddingsTable.grant(funcao, "dynamodb:Scan", "dynamodb:PutItem");
      funcao.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["bedrock:InvokeModel"],
          resources: [modeloArn(this.region, embedModelId)],
        })
      );
      return funcao;
    };

    const searchFunction = criarFuncaoIa("SearchFunction", "BiblioclubSearch", "index.searchHandler");
    const chatFunction = criarFuncaoIa("ChatFunction", "BiblioclubChat", "index.chatHandler");

    // O perfil "us." distribui as chamadas entre três regiões dos EUA
    chatFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["bedrock:InvokeModel"],
        resources: [
          this.formatArn({
            service: "bedrock",
            resource: "inference-profile",
            resourceName: chatProfileId,
          }),
          ...["us-east-1", "us-east-2", "us-west-2"].map((r) => modeloArn(r, chatModel)),
        ],
      })
    );

    // API Gateway
    const productsApi = new apigateway.RestApi(this, "BiblioclubProductsApi", {
      restApiName: "Biblioclub API",
      description: "API para catálogo e pedidos do Biblioclub",
      // Limite de chamadas nas rotas que geram custo no Bedrock
      deployOptions: {
        methodOptions: {
          "/search/GET": { throttlingRateLimit: 5, throttlingBurstLimit: 10 },
          "/chat/POST": { throttlingRateLimit: 2, throttlingBurstLimit: 5 },
        },
      },
      defaultCorsPreflightOptions: {
        allowOrigins: allowedOrigins,
        allowMethods: ["GET", "POST", "PATCH", "OPTIONS"],
        allowHeaders: ["Content-Type", "Authorization"],
      },
    });

    // Respostas de erro do próprio API Gateway (401, 403, 5xx) também
    // precisam de CORS, senão o navegador esconde o motivo do erro.
    const corsGatewayHeaders = {
      "Access-Control-Allow-Origin": `'${siteUrl}'`,
      "Access-Control-Allow-Headers": "'Content-Type,Authorization'",
    };

    productsApi.addGatewayResponse("Default4xxResponse", {
      type: apigateway.ResponseType.DEFAULT_4XX,
      responseHeaders: corsGatewayHeaders,
    });

    productsApi.addGatewayResponse("Default5xxResponse", {
      type: apigateway.ResponseType.DEFAULT_5XX,
      responseHeaders: corsGatewayHeaders,
    });

    // Valida o token (ID token) do Cognito antes de chamar a Lambda
    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(
      this,
      "BiblioclubAuthorizer",
      {
        cognitoUserPools: [userPool],
        identitySource: "method.request.header.Authorization",
      }
    );

    const protegido: apigateway.MethodOptions = {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
    };

    // Integração GET /products (público)
    const productsIntegration = new apigateway.LambdaIntegration(
      getProductsFunction
    );

    const productsResource = productsApi.root.addResource("products");

    productsResource.addMethod("GET", productsIntegration);

    // GET /search (público) e POST /chat (exige login)
    productsApi.root
      .addResource("search")
      .addMethod("GET", new apigateway.LambdaIntegration(searchFunction));
    productsApi.root
      .addResource("chat")
      .addMethod("POST", new apigateway.LambdaIntegration(chatFunction), protegido);

    // Recurso /orders
    const ordersResource = productsApi.root.addResource("orders");

    // Integração GET /orders
    const getOrdersIntegration = new apigateway.LambdaIntegration(
      getOrdersFunction
    );

    ordersResource.addMethod("GET", getOrdersIntegration, protegido);

    // Integração POST /orders
    const ordersIntegration = new apigateway.LambdaIntegration(
      createOrderFunction
    );

    ordersResource.addMethod("POST", ordersIntegration, protegido);

    // Integração GET /orders/{orderId}
    const orderByIdResource = ordersResource.addResource("{orderId}");

    const getOrderIntegration = new apigateway.LambdaIntegration(
      getOrderFunction
    );

    orderByIdResource.addMethod("GET", getOrderIntegration, protegido);

    // Integração GET /orders/{orderId}/tracking
    const getOrderTrackingIntegration = new apigateway.LambdaIntegration(
      getOrderTrackingFunction
    );

    // Recurso /orders/{orderId}/tracking
    const orderTrackingResource = orderByIdResource.addResource("tracking");

    orderTrackingResource.addMethod("GET", getOrderTrackingIntegration, protegido);

    // Integração PATCH /orders/{orderId}/status
    const updateOrderStatusIntegration = new apigateway.LambdaIntegration(
      updateOrderStatusFunction
    );

    // Recurso /orders/{orderId}/status
    const orderStatusResource = orderByIdResource.addResource("status");

    orderStatusResource.addMethod(
      "PATCH",
      updateOrderStatusIntegration,
      protegido
    );

    // Integração GET /admin/orders (a Lambda exige o grupo admin)
    const adminGetOrdersIntegration = new apigateway.LambdaIntegration(
      adminGetOrdersFunction
    );

    productsApi.root
      .addResource("admin")
      .addResource("orders")
      .addMethod("GET", adminGetOrdersIntegration, protegido);

    // App client do frontend. O login usa páginas próprias do site, que chamam
    // a API do Cognito diretamente (sem o Hosted UI e sem URLs de callback).
    const userPoolClient = userPool.addClient("BiblioclubWebClient", {
      userPoolClientName: "BiblioclubWeb",
      generateSecret: false,
      preventUserExistenceErrors: true,
      authFlows: { userPassword: true },
      idTokenValidity: cdk.Duration.hours(1),
      accessTokenValidity: cdk.Duration.hours(1),
      refreshTokenValidity: cdk.Duration.days(30),
    });

    // Por padrão, cada deploy invalida o cache do CloudFront. Se a conta bloquear
    // cloudfront:CreateInvalidation (por exemplo, por uma política da organização),
    // o deploy falha. Nesse caso use: npx cdk deploy -c skipInvalidation=true
    // Sem a invalidação, arquivos alterados do site só aparecem quando o cache
    // do CloudFront expira (até 24 horas) ou quando alguém invalida manualmente.
    const semInvalidacao = ["true", true].includes(
      this.node.tryGetContext("skipInvalidation")
    );

    // Publicação dos arquivos do frontend
    new s3deploy.BucketDeployment(this, "DeployWebsiteFiles", {
      sources: [
        s3deploy.Source.asset("../src"),
        // Configuração gerada no deploy, lida pelo frontend (config.json)
        s3deploy.Source.jsonData("config.json", {
          apiUrl: productsApi.url,
          region: this.region,
          clientId: userPoolClient.userPoolClientId,
        }),
      ],
      destinationBucket: siteBucket,
      // .well-known é publicado abaixo, com o tipo JSON
      exclude: [".well-known/*"],
      ...(semInvalidacao ? {} : { distribution, distributionPaths: ["/*"] }),
    });

    // Gerado por scripts/gerar-geo.mjs
    const wellKnown = path.join(__dirname, "../../src/.well-known");
    if (fs.existsSync(wellKnown)) {
      new s3deploy.BucketDeployment(this, "DeployWellKnown", {
        sources: [s3deploy.Source.asset(wellKnown)],
        destinationBucket: siteBucket,
        destinationKeyPrefix: ".well-known",
        contentType: "application/json",
        prune: false,
        ...(semInvalidacao ? {} : { distribution, distributionPaths: ["/.well-known/*"] }),
      });
    }

    // ==========================================
    // Monitoramento: alarmes e orçamento
    // ==========================================
    // Informe o e-mail que receberá os avisos no deploy:
    //   npx cdk deploy -c alertEmail=voce@exemplo.com -c monthlyBudgetUsd=10
    const alertEmail = this.node.tryGetContext("alertEmail") as
      | string
      | undefined;

    const monthlyBudgetUsd = Number(
      this.node.tryGetContext("monthlyBudgetUsd") ?? 10
    );

    const alertsTopic = new sns.Topic(this, "BiblioclubAlertsTopic", {
      topicName: "BiblioclubAlerts",
      displayName: "Alertas do BiblioClub",
    });

    if (alertEmail) {
      alertsTopic.addSubscription(new subscriptions.EmailSubscription(alertEmail));
    } else {
      cdk.Annotations.of(this).addWarningV2(
        "biblioclub:no-alert-email",
        "Sem -c alertEmail=<e-mail>: os alarmes serão criados, mas ninguém será avisado, e o Budget não será criado."
      );
    }

    const alarmAction = new cloudwatchActions.SnsAction(alertsTopic);
    const cincoMinutos = cdk.Duration.minutes(5);

    const criarAlarme = (
      id: string,
      metric: cloudwatch.IMetric,
      descricao: string,
      threshold = 1
    ) => {
      const alarme = new cloudwatch.Alarm(this, id, {
        metric,
        threshold,
        evaluationPeriods: 1,
        comparisonOperator:
          cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        alarmDescription: descricao,
      });

      alarme.addAlarmAction(alarmAction);

      return alarme;
    };

    // Mensagem parada em uma DLQ significa pedido que não foi processado
    criarAlarme(
      "OrdersDlqAlarm",
      ordersDlq.metricApproximateNumberOfMessagesVisible({
        period: cincoMinutos,
        statistic: "Maximum",
      }),
      "Há mensagens na BiblioclubOrdersDLQ: falha no processamento de pedidos."
    );

    criarAlarme(
      "PublishOrderDlqAlarm",
      publishOrderDlq.metricApproximateNumberOfMessagesVisible({
        period: cincoMinutos,
        statistic: "Maximum",
      }),
      "Há eventos na BiblioclubPublishOrderDLQ: falha ao publicar pedidos na fila."
    );

    // Eventos do DynamoDB Streams esperando mais de 5 minutos para serem lidos
    criarAlarme(
      "PublishOrderIteratorAgeAlarm",
      publishOrderFunction.metric("IteratorAge", {
        period: cincoMinutos,
        statistic: "Maximum",
      }),
      "A Lambda BiblioclubPublishOrder está atrasada na leitura do DynamoDB Streams.",
      5 * 60 * 1000
    );

    const funcoesMonitoradas: Record<string, lambda.Function> = {
      GetProducts: getProductsFunction,
      CreateOrder: createOrderFunction,
      GetOrder: getOrderFunction,
      GetOrders: getOrdersFunction,
      AdminGetOrders: adminGetOrdersFunction,
      GetOrderTracking: getOrderTrackingFunction,
      UpdateOrderStatus: updateOrderStatusFunction,
      PublishOrder: publishOrderFunction,
      ProcessOrder: processOrderFunction,
      Search: searchFunction,
      Chat: chatFunction,
    };

    for (const [nome, funcao] of Object.entries(funcoesMonitoradas)) {
      criarAlarme(
        `${nome}ErrorsAlarm`,
        funcao.metricErrors({ period: cincoMinutos, statistic: "Sum" }),
        `A Lambda ${funcao.functionName} registrou erros nos últimos 5 minutos.`
      );
    }

    criarAlarme(
      "ApiServerErrorsAlarm",
      productsApi.metricServerError({ period: cincoMinutos, statistic: "Sum" }),
      "O API Gateway devolveu erros 5xx nos últimos 5 minutos.",
      5
    );

    // Orçamento mensal da conta (todos os serviços), com aviso por e-mail
    if (alertEmail) {
      const assinante = [
        { subscriptionType: "EMAIL", address: alertEmail },
      ];

      new budgets.CfnBudget(this, "BiblioclubMonthlyBudget", {
        budget: {
          budgetName: "BiblioclubMensal",
          budgetType: "COST",
          timeUnit: "MONTHLY",
          budgetLimit: { amount: monthlyBudgetUsd, unit: "USD" },
        },
        notificationsWithSubscribers: [
          {
            notification: {
              notificationType: "ACTUAL",
              comparisonOperator: "GREATER_THAN",
              threshold: 80,
              thresholdType: "PERCENTAGE",
            },
            subscribers: assinante,
          },
          {
            notification: {
              notificationType: "FORECASTED",
              comparisonOperator: "GREATER_THAN",
              threshold: 100,
              thresholdType: "PERCENTAGE",
            },
            subscribers: assinante,
          },
        ],
      });
    }

    // Outputs
    new cdk.CfnOutput(this, "CloudFrontURL", {
      value: `https://${distribution.domainName}`,
      description: "URL publica do CloudFront para acessar o Biblioclub",
    });

    new cdk.CfnOutput(this, "ProductsTableName", {
      value: productsTable.tableName,
      description: "Nome da tabela DynamoDB do catálogo",
    });

    new cdk.CfnOutput(this, "OrdersTableName", {
      value: ordersTable.tableName,
      description: "Nome da tabela DynamoDB de pedidos",
    });

    new cdk.CfnOutput(this, "AlertsTopicArn", {
      value: alertsTopic.topicArn,
      description: "Tópico SNS que recebe os alarmes",
    });

    new cdk.CfnOutput(this, "UserPoolId", {
      value: userPool.userPoolId,
      description: "ID do Cognito User Pool",
    });

    new cdk.CfnOutput(this, "UserPoolClientId", {
      value: userPoolClient.userPoolClientId,
      description: "ID do app client do frontend",
    });

    new cdk.CfnOutput(this, "ProductsApiURL", {
      value: productsApi.url,
      description: "URL base da API do Biblioclub",
    });
  }
}
