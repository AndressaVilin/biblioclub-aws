
import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';

import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as path from 'node:path';

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const siteBucket = new s3.Bucket(this, 'BiblioclubSiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // Tabela de produtos
    const productsTable = new dynamodb.Table(this, 'BiblioclubProductsTable', {
      tableName: 'BiblioclubProducts',
      partitionKey: {
        name: 'id',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Tabela de pedidos
    const ordersTable = new dynamodb.Table(this, 'BiblioclubOrdersTable', {
      tableName: 'BiblioclubOrders',
      partitionKey: {
        name: 'orderId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Lambda para consultar produtos
    const getProductsFunction = new lambda.Function(
      this,
      'GetProductsFunction',
      {
        functionName: 'BiblioclubGetProducts',
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: 'index.handler',
        code: lambda.Code.fromAsset(
          path.join(__dirname, '../../backend/functions/get-products')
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
      'CreateOrderFunction',
      {
        functionName: 'BiblioclubCreateOrder',
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: 'index.handler',
        code: lambda.Code.fromAsset(
          path.join(__dirname, '../../backend/functions/create-order')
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
      'dynamodb:GetItem',
      'dynamodb:UpdateItem',
      'dynamodb:TransactWriteItems'
    );

    ordersTable.grant(
      createOrderFunction,
      'dynamodb:TransactWriteItems',
      'dynamodb:PutItem'
    );

    // Lambda para consultar um pedido
    const getOrderFunction = new lambda.Function(
      this,
      'GetOrderFunction',
      {
        functionName: 'BiblioclubGetOrder',
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: 'index.handler',
        code: lambda.Code.fromAsset(
          path.join(__dirname, '../../backend/functions/get-order')
        ),
        environment: {
          ORDERS_TABLE: ordersTable.tableName,
        },
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
      }
    );

    // Permite consultar somente um pedido pelo seu ID
ordersTable.grant(
  getOrderFunction,
  'dynamodb:GetItem'
);
    // API Gateway
    const productsApi = new apigateway.RestApi(
      this,
      'BiblioclubProductsApi',
      {
        restApiName: 'Biblioclub API',
        description: 'API para catálogo e pedidos do Biblioclub',
        defaultCorsPreflightOptions: {
          allowOrigins: apigateway.Cors.ALL_ORIGINS,
          allowMethods: ['GET', 'POST', 'OPTIONS'],
          allowHeaders: ['Content-Type'],
        },
      }
    );

    // Integração GET /products
    const productsIntegration = new apigateway.LambdaIntegration(
      getProductsFunction
    );

    const productsResource = productsApi.root.addResource('products');

    productsResource.addMethod(
      'GET',
      productsIntegration
    );

    // Recurso /orders
    const ordersResource = productsApi.root.addResource('orders');

    // Integração POST /orders
    const ordersIntegration = new apigateway.LambdaIntegration(
      createOrderFunction
    );

    ordersResource.addMethod(
      'POST',
      ordersIntegration
    );

    // Integração GET /orders/{orderId}
    const orderByIdResource = ordersResource.addResource('{orderId}');

    const getOrderIntegration = new apigateway.LambdaIntegration(
      getOrderFunction
    );

    orderByIdResource.addMethod(
      'GET',
      getOrderIntegration
    );

    // CloudFront
    const distribution = new cloudfront.Distribution(
      this,
      'BiblioclubDistribution',
      {
        defaultBehavior: {
          origin: origins.S3BucketOrigin.withOriginAccessControl(
            siteBucket
          ),
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        },
        defaultRootObject: 'index.html',
      }
    );

    // Publicação dos arquivos do frontend
    new s3deploy.BucketDeployment(this, 'DeployWebsiteFiles', {
      sources: [s3deploy.Source.asset('../src')],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    // Outputs
    new cdk.CfnOutput(this, 'CloudFrontURL', {
      value: `https://${distribution.domainName}`,
      description: 'URL publica do CloudFront para acessar o Biblioclub',
    });

    new cdk.CfnOutput(this, 'ProductsTableName', {
      value: productsTable.tableName,
      description: 'Nome da tabela DynamoDB do catálogo',
    });

    new cdk.CfnOutput(this, 'OrdersTableName', {
      value: ordersTable.tableName,
      description: 'Nome da tabela DynamoDB de pedidos',
    });

    new cdk.CfnOutput(this, 'ProductsApiURL', {
      value: productsApi.url,
      description: 'URL base da API do Biblioclub',
    });
  }
}
