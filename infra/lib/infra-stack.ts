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
import * as lambdaDestinations from "aws-cdk-lib/aws-lambda-destinations";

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
        ORDERS_TABLE: ordersTable.tableName,
      },
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
    });

    // Permite consultar somente um pedido pelo seu ID
    ordersTable.grant(getOrderFunction, "dynamodb:GetItem");

    // Lambda para listar todos os pedidos
    const getOrdersFunction = new lambda.Function(this, "GetOrdersFunction", {
      functionName: "BiblioclubGetOrders",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "../../backend/functions/get-orders")
      ),
      environment: {
        ORDERS_TABLE: ordersTable.tableName,
      },
      timeout: cdk.Duration.seconds(15),
      memorySize: 128,
    });

    // Permite listar os pedidos no DynamoDB
    ordersTable.grant(getOrdersFunction, "dynamodb:Scan");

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

    // API Gateway
    const productsApi = new apigateway.RestApi(this, "BiblioclubProductsApi", {
      restApiName: "Biblioclub API",
      description: "API para catálogo e pedidos do Biblioclub",
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: ["GET", "POST", "PATCH", "OPTIONS"],
        allowHeaders: ["Content-Type"],
      },
    });

    // Integração GET /products
    const productsIntegration = new apigateway.LambdaIntegration(
      getProductsFunction
    );

    const productsResource = productsApi.root.addResource("products");

    productsResource.addMethod("GET", productsIntegration);

    // Recurso /orders
    const ordersResource = productsApi.root.addResource("orders");

    // Integração GET /orders
    const getOrdersIntegration = new apigateway.LambdaIntegration(
      getOrdersFunction
    );

    ordersResource.addMethod("GET", getOrdersIntegration);

    // Integração POST /orders
    const ordersIntegration = new apigateway.LambdaIntegration(
      createOrderFunction
    );

    ordersResource.addMethod("POST", ordersIntegration);

    // Integração GET /orders/{orderId}
    const orderByIdResource = ordersResource.addResource("{orderId}");

    const getOrderIntegration = new apigateway.LambdaIntegration(
      getOrderFunction
    );

    orderByIdResource.addMethod("GET", getOrderIntegration);

    // Integração GET /orders/{orderId}/tracking
    const getOrderTrackingIntegration = new apigateway.LambdaIntegration(
      getOrderTrackingFunction
    );

    // Recurso /orders/{orderId}/tracking
    const orderTrackingResource = orderByIdResource.addResource("tracking");

    orderTrackingResource.addMethod("GET", getOrderTrackingIntegration);

    // Integração PATCH /orders/{orderId}/status
    const updateOrderStatusIntegration = new apigateway.LambdaIntegration(
      updateOrderStatusFunction
    );

    // Recurso /orders/{orderId}/status
    const orderStatusResource = orderByIdResource.addResource("status");

    orderStatusResource.addMethod("PATCH", updateOrderStatusIntegration);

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

    // Publicação dos arquivos do frontend
    new s3deploy.BucketDeployment(this, "DeployWebsiteFiles", {
      sources: [s3deploy.Source.asset("../src")],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ["/*"],
    });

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

    new cdk.CfnOutput(this, "ProductsApiURL", {
      value: productsApi.url,
      description: "URL base da API do Biblioclub",
    });
  }
}
