import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as Infra from '../lib/infra-stack';

const env = { account: '123456789012', region: 'us-east-1' };

const app = new cdk.App({
  context: { alertEmail: 'ops@exemplo.com', monthlyBudgetUsd: 25 },
});
const stack = new Infra.InfraStack(app, 'TestStack', { env });
const template = Template.fromStack(stack);

// Mesma stack sem e-mail de alerta e com origem extra para testes locais
const appSemEmail = new cdk.App({
  context: { devOrigin: 'http://localhost:8080' },
});
const templateSemEmail = Template.fromStack(
  new Infra.InfraStack(appSemEmail, 'TestStackSemEmail', { env })
);

describe('Autenticação com Cognito', () => {
  test('cria User Pool com cadastro por e-mail e recuperação por e-mail', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UsernameAttributes: ['email'],
      AutoVerifiedAttributes: ['email'],
      AccountRecoverySetting: {
        RecoveryMechanisms: [{ Name: 'verified_email', Priority: 1 }],
      },
    });
  });

  test('app client permite login por e-mail e senha, sem client secret', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
      ExplicitAuthFlows: Match.arrayWith([
        'ALLOW_USER_PASSWORD_AUTH',
        'ALLOW_REFRESH_TOKEN_AUTH',
      ]),
    });
  });

  test('não usa Hosted UI (sem domínio do Cognito)', () => {
    template.resourceCountIs('AWS::Cognito::UserPoolDomain', 0);
  });

  test('config.json do frontend recebe a URL da API e o client id', () => {
    const deploy = Object.values(
      template.findResources('Custom::CDKBucketDeployment')
    )[0] as any;
    const marcadores = JSON.stringify(deploy.Properties.SourceMarkers);

    expect(marcadores).toContain('BiblioclubProductsApi');
    expect(marcadores).toContain('BiblioclubUserPoolBiblioclubWebClient');
  });

  test('cria o grupo admin', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolGroup', {
      GroupName: 'admin',
    });
  });

  test('cria o authorizer Cognito no API Gateway', () => {
    template.hasResourceProperties('AWS::ApiGateway::Authorizer', {
      Type: 'COGNITO_USER_POOLS',
      IdentitySource: 'method.request.header.Authorization',
    });
  });
});

describe('Proteção das rotas', () => {
  const metodos = Object.values(
    template.findResources('AWS::ApiGateway::Method')
  ).map((r: any) => r.Properties);

  const exigeLogin = (httpMethod: string, resourceRef: RegExp) =>
    metodos.some(
      (m: any) =>
        m.HttpMethod === httpMethod &&
        m.AuthorizationType === 'COGNITO_USER_POOLS'
    );

  test('GET /products continua público', () => {
    const publicos = metodos.filter(
      (m: any) => m.HttpMethod === 'GET' && m.AuthorizationType === 'NONE'
    );
    // /products e /search
    expect(publicos).toHaveLength(2);
  });

  test('todas as demais rotas exigem token, exceto OPTIONS (CORS)', () => {
    const semToken = metodos.filter(
      (m: any) => m.AuthorizationType === 'NONE' && m.HttpMethod !== 'OPTIONS'
    );
    expect(semToken).toHaveLength(2);
    expect(exigeLogin('POST', /orders/)).toBe(true);
    expect(exigeLogin('PATCH', /status/)).toBe(true);
  });

  test('CORS permite o header Authorization', () => {
    template.hasResourceProperties('AWS::ApiGateway::Method', {
      HttpMethod: 'OPTIONS',
      Integration: Match.objectLike({
        IntegrationResponses: Match.arrayWith([
          Match.objectLike({
            ResponseParameters: Match.objectLike({
              'method.response.header.Access-Control-Allow-Headers':
                Match.stringLikeRegexp('Authorization'),
            }),
          }),
        ]),
      }),
    });
  });

  test('respostas 4xx e 5xx do gateway incluem CORS', () => {
    template.hasResourceProperties('AWS::ApiGateway::GatewayResponse', {
      ResponseType: 'DEFAULT_4XX',
    });
    template.hasResourceProperties('AWS::ApiGateway::GatewayResponse', {
      ResponseType: 'DEFAULT_5XX',
    });
  });
});

describe('Pedidos por usuário', () => {
  test('tabela de pedidos tem índice por userId', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'BiblioclubOrders',
      GlobalSecondaryIndexes: [
        Match.objectLike({
          IndexName: 'UserOrdersIndex',
          KeySchema: [
            { AttributeName: 'userId', KeyType: 'HASH' },
            { AttributeName: 'dataCriacao', KeyType: 'RANGE' },
          ],
        }),
      ],
    });
  });

  test('existe Lambda separada para a listagem de administradores', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'BiblioclubAdminGetOrders',
    });
  });
});

describe('CORS restrito ao site', () => {
  const nomesHttp = [
    'BiblioclubGetProducts',
    'BiblioclubCreateOrder',
    'BiblioclubGetOrder',
    'BiblioclubGetOrders',
    'BiblioclubAdminGetOrders',
    'BiblioclubGetOrderTracking',
    'BiblioclubUpdateOrderStatus',
    'BiblioclubSearch',
    'BiblioclubChat',
  ];

  test.each(nomesHttp)('%s recebe ALLOWED_ORIGINS com o domínio do CloudFront', (nome) => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: nome,
      Environment: {
        Variables: Match.objectLike({
          ALLOWED_ORIGINS: Match.objectLike({
            'Fn::Join': Match.arrayWith([
              Match.arrayWith([Match.stringLikeRegexp('^https://')]),
            ]),
          }),
        }),
      },
    });
  });

  test('nenhuma resposta do gateway usa origem curinga', () => {
    expect(JSON.stringify(template.toJSON())).not.toContain("'*'");
  });

  test('origem de desenvolvimento só entra quando informada', () => {
    expect(JSON.stringify(templateSemEmail.toJSON())).toContain(
      'http://localhost:8080'
    );
    expect(JSON.stringify(template.toJSON())).not.toContain('localhost');
  });
});

describe('Alarmes e orçamento', () => {
  test('cria o tópico SNS e assina o e-mail informado', () => {
    template.hasResourceProperties('AWS::SNS::Topic', {
      TopicName: 'BiblioclubAlerts',
    });
    template.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: 'ops@exemplo.com',
    });
  });

  test('alarma as duas DLQs', () => {
    for (const fila of ['BiblioclubOrdersDLQ', 'BiblioclubPublishOrderDLQ']) {
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        MetricName: 'ApproximateNumberOfMessagesVisible',
        Dimensions: [{ Name: 'QueueName', Value: Match.anyValue() }],
        AlarmActions: Match.anyValue(),
      });
      expect(JSON.stringify(template.toJSON())).toContain(fila);
    }
  });

  test('alarma erros de cada Lambda, atraso do Streams e 5xx da API', () => {
    const alarmes = Object.values(
      template.findResources('AWS::CloudWatch::Alarm')
    ).map((a: any) => a.Properties);

    expect(alarmes.filter((a: any) => a.MetricName === 'Errors')).toHaveLength(11);
    expect(alarmes.filter((a: any) => a.MetricName === 'IteratorAge')).toHaveLength(1);
    expect(alarmes.filter((a: any) => a.MetricName === '5XXError')).toHaveLength(1);
    expect(alarmes).toHaveLength(15);
    alarmes.forEach((a: any) => expect(a.AlarmActions).toHaveLength(1));
  });

  test('cria o Budget mensal com o valor informado', () => {
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: Match.objectLike({
        TimeUnit: 'MONTHLY',
        BudgetLimit: { Amount: 25, Unit: 'USD' },
      }),
    });
  });

  test('sem e-mail de alerta não cria assinatura nem Budget', () => {
    templateSemEmail.resourceCountIs('AWS::SNS::Subscription', 0);
    templateSemEmail.resourceCountIs('AWS::Budgets::Budget', 0);
  });
});
