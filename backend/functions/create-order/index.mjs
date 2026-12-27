import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";

import { randomUUID } from "node:crypto";

// Cliente do DynamoDB
const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

// Nomes das tabelas
const PRODUCTS_TABLE = process.env.PRODUCTS_TABLE;
const ORDERS_TABLE = process.env.ORDERS_TABLE;

// Resposta padronizada da API
function responder(statusCode, dados) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      ...cabecalhosCors(),
    },
    body: JSON.stringify(dados),
  };
}

// Verifica se o valor é um objeto válido
function ehObjeto(valor) {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

// Handler da Lambda
// Dados do usuário autenticado. As claims vêm do token validado pelo
// authorizer do Cognito no API Gateway.
function obterUsuario(event) {
  const claims = event.requestContext?.authorizer?.claims ?? {};

  const grupos = String(claims["cognito:groups"] ?? "")
    .replace(/[\[\]]/g, "")
    .split(/[,\s]+/)
    .filter(Boolean);

  return {
    userId: typeof claims.sub === "string" ? claims.sub : "",
    email:
      typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "",
    ehAdmin: grupos.includes("admin"),
  };
}

// CORS: só as origens configuradas no CDK (ALLOWED_ORIGINS) recebem permissão.
const ORIGENS_PERMITIDAS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origem) => origem.trim())
  .filter(Boolean);

let origemDaRequisicao = ORIGENS_PERMITIDAS[0] ?? "";

function definirOrigem(event) {
  const origem = event?.headers?.origin ?? event?.headers?.Origin ?? "";

  origemDaRequisicao = ORIGENS_PERMITIDAS.includes(origem)
    ? origem
    : (ORIGENS_PERMITIDAS[0] ?? "");
}

function cabecalhosCors() {
  return origemDaRequisicao
    ? { "Access-Control-Allow-Origin": origemDaRequisicao, Vary: "Origin" }
    : {};
}

export async function handler(event) {
  definirOrigem(event);

  try {
    // 1. Verifica as variáveis de ambiente
    if (!PRODUCTS_TABLE || !ORDERS_TABLE) {
      console.error("Nome de tabela não configurado.");

      return responder(500, {
        message: "Configuração interna do servidor inválida.",
      });
    }

    const usuario = obterUsuario(event);

    if (!usuario.userId) {
      return responder(401, {
        message: "Usuário não autenticado.",
      });
    }

    // 2. Verifica o corpo da requisição
    if (typeof event.body !== "string" || event.body.trim() === "") {
      return responder(400, {
        message: "Corpo da requisição não informado.",
      });
    }

    // 3. Converte o JSON recebido
    let body;

    try {
      const conteudo = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf-8")
        : event.body;

      body = JSON.parse(conteudo);
    } catch {
      return responder(400, {
        message: "O corpo da requisição contém um JSON inválido.",
      });
    }

    // 4. Valida a estrutura do pedido
    if (!ehObjeto(body)) {
      return responder(400, {
        message: "O corpo da requisição deve ser um objeto JSON.",
      });
    }

    // 5. Valida os dados do cliente
    if (!ehObjeto(body.customer)) {
      return responder(400, {
        message: "Os dados do cliente são obrigatórios.",
      });
    }

    const propriedadesClientePermitidas = ["nome", "email", "endereco"];

    if (
      Object.keys(body.customer).some(
        (propriedade) => !propriedadesClientePermitidas.includes(propriedade)
      )
    ) {
      return responder(400, {
        message: "Os dados do cliente contêm propriedades não permitidas.",
      });
    }

    const { nome, email, endereco } = body.customer;

    // Valida nome
    if (
      typeof nome !== "string" ||
      nome.trim().length < 2 ||
      nome.trim().length > 100
    ) {
      return responder(400, {
        message: "Nome do cliente inválido.",
      });
    }

    // Valida e-mail
    const emailNormalizado =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado);

    if (!emailValido || emailNormalizado.length > 254) {
      return responder(400, {
        message: "E-mail do cliente inválido.",
      });
    }

    // 6. Valida endereço
    if (!ehObjeto(endereco)) {
      return responder(400, {
        message: "O endereço do cliente é obrigatório.",
      });
    }

    const propriedadesEnderecoPermitidas = [
      "cep",
      "rua",
      "numero",
      "complemento",
      "bairro",
      "cidade",
      "estado",
    ];

    if (
      Object.keys(endereco).some(
        (propriedade) => !propriedadesEnderecoPermitidas.includes(propriedade)
      )
    ) {
      return responder(400, {
        message: "O endereço contém propriedades não permitidas.",
      });
    }

    const camposEndereco = [
      "cep",
      "rua",
      "numero",
      "bairro",
      "cidade",
      "estado",
    ];

    for (const campo of camposEndereco) {
      if (
        typeof endereco[campo] !== "string" ||
        endereco[campo].trim() === ""
      ) {
        return responder(400, {
          message: `O campo ${campo} do endereço é obrigatório.`,
        });
      }
    }

    // Valida complemento, caso informado
    if (
      endereco.complemento !== undefined &&
      typeof endereco.complemento !== "string"
    ) {
      return responder(400, {
        message: "Complemento do endereço inválido.",
      });
    }

    // Normaliza CEP e estado
    const cepNormalizado = endereco.cep.replace(/\D/g, "");
    const estadoNormalizado = endereco.estado.trim().toUpperCase();

    if (!/^\d{8}$/.test(cepNormalizado)) {
      return responder(400, {
        message: "CEP inválido.",
      });
    }

    if (!/^[A-Z]{2}$/.test(estadoNormalizado)) {
      return responder(400, {
        message: "Estado inválido. Informe a sigla com duas letras.",
      });
    }

    // Valida tamanho dos campos
    if (
      endereco.rua.trim().length > 150 ||
      endereco.numero.trim().length > 20 ||
      endereco.bairro.trim().length > 100 ||
      endereco.cidade.trim().length > 100 ||
      (typeof endereco.complemento === "string" &&
        endereco.complemento.trim().length > 100)
    ) {
      return responder(400, {
        message: "Um dos campos do endereço ultrapassou o limite permitido.",
      });
    }

    // Cria endereço normalizado
    const enderecoNormalizado = {
      cep: cepNormalizado,
      rua: endereco.rua.trim(),
      numero: endereco.numero.trim(),
      complemento:
        typeof endereco.complemento === "string"
          ? endereco.complemento.trim()
          : "",
      bairro: endereco.bairro.trim(),
      cidade: endereco.cidade.trim(),
      estado: estadoNormalizado,
    };

    // 7. Valida a forma de pagamento
    const formasPagamentoPermitidas = ["pix", "cartao"];

    if (!formasPagamentoPermitidas.includes(body.paymentMethod)) {
      return responder(400, {
        message: "Forma de pagamento inválida.",
      });
    }

    // 8. Valida os produtos
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return responder(400, {
        message: "O pedido precisa conter pelo menos um produto.",
      });
    }

    // 9. Valida os itens recebidos
    for (const item of body.items) {
      if (!ehObjeto(item)) {
        return responder(400, {
          message: "Um dos itens do pedido possui formato inválido.",
        });
      }

      // Não aceita propriedades inesperadas
      const propriedadesPermitidas = ["productId", "quantidade"];

      const possuiPropriedadeInvalida = Object.keys(item).some(
        (propriedade) => !propriedadesPermitidas.includes(propriedade)
      );

      if (possuiPropriedadeInvalida) {
        return responder(400, {
          message: "Um dos itens contém propriedades não permitidas.",
        });
      }

      // Valida o ID
      if (
        typeof item.productId !== "string" ||
        item.productId.trim() === "" ||
        item.productId.trim().length > 100
      ) {
        return responder(400, {
          message: "Identificador de produto inválido.",
        });
      }

      // Valida a quantidade
      if (!Number.isSafeInteger(item.quantidade) || item.quantidade <= 0) {
        return responder(400, {
          message: "A quantidade deve ser um número inteiro positivo.",
        });
      }
    }

    // 10. Agrupa produtos repetidos
    const quantidadesPorProduto = new Map();

    for (const item of body.items) {
      const productId = item.productId.trim();

      const quantidadeAtual = quantidadesPorProduto.get(productId) || 0;

      const novaQuantidade = quantidadeAtual + item.quantidade;

      if (!Number.isSafeInteger(novaQuantidade)) {
        return responder(400, {
          message: "Quantidade inválida para um dos produtos.",
        });
      }

      quantidadesPorProduto.set(productId, novaQuantidade);
    }

    const itensNormalizados = Array.from(
      quantidadesPorProduto,
      ([productId, quantidade]) => ({
        productId,
        quantidade,
      })
    );

    // Uma operação por produto + uma operação para gravar o pedido
    if (itensNormalizados.length > 99) {
      return responder(400, {
        message: "O pedido possui produtos demais.",
      });
    }

    // 11. Consulta os produtos no DynamoDB
    const produtosEncontrados = [];

    for (const item of itensNormalizados) {
      const resultado = await docClient.send(
        new GetCommand({
          TableName: PRODUCTS_TABLE,
          Key: {
            id: item.productId,
          },
        })
      );

      produtosEncontrados.push({
        produto: resultado.Item,
        productId: item.productId,
        quantidade: item.quantidade,
      });
    }

    // 12. Verifica se todos os produtos existem
    for (const item of produtosEncontrados) {
      if (!item.produto) {
        return responder(404, {
          message: `Produto ${item.productId} não encontrado.`,
        });
      }
    }

    // 13. Valida os dados e monta os itens do pedido
    let subtotalCentavos = 0;

    const itensDoPedido = [];

    for (const item of produtosEncontrados) {
      const produto = item.produto;
      const quantidade = item.quantidade;

      // Verifica a integridade dos dados do produto
      if (
        typeof produto.id !== "string" ||
        produto.id !== item.productId ||
        typeof produto.titulo !== "string" ||
        produto.titulo.trim() === "" ||
        typeof produto.autor !== "string" ||
        produto.autor.trim() === ""
      ) {
        console.error("Dados incompletos do produto:", item.productId);

        return responder(500, {
          message: "Os dados de um produto estão inconsistentes.",
        });
      }

      // Valida o estoque
      if (!Number.isSafeInteger(produto.estoque) || produto.estoque < 0) {
        console.error("Estoque inválido:", produto.id);

        return responder(500, {
          message: "Não foi possível validar o estoque de um produto.",
        });
      }

      if (quantidade > produto.estoque) {
        return responder(409, {
          message: `Estoque insuficiente para o produto ${produto.id}.`,
          estoqueDisponivel: produto.estoque,
        });
      }

      // Valida o preço
      if (
        typeof produto.preco !== "number" ||
        !Number.isFinite(produto.preco) ||
        produto.preco < 0
      ) {
        console.error("Preço inválido:", produto.id);

        return responder(500, {
          message: "Não foi possível calcular o preço de um produto.",
        });
      }

      // Converte para centavos e verifica a precisão
      const valorEmCentavos = produto.preco * 100;
      const precoUnitarioCentavos = Math.round(valorEmCentavos);

      if (
        !Number.isSafeInteger(precoUnitarioCentavos) ||
        Math.abs(valorEmCentavos - precoUnitarioCentavos) > 0.000001
      ) {
        console.error("Preço com precisão inválida:", produto.id);

        return responder(500, {
          message: "O preço de um produto possui formato inválido.",
        });
      }

      // Calcula o total do item
      const totalItemCentavos = precoUnitarioCentavos * quantidade;

      if (!Number.isSafeInteger(totalItemCentavos)) {
        return responder(500, {
          message: "Valor inválido para um dos produtos.",
        });
      }

      subtotalCentavos += totalItemCentavos;

      if (!Number.isSafeInteger(subtotalCentavos)) {
        return responder(500, {
          message: "O valor total do pedido ultrapassa o limite permitido.",
        });
      }

      // Guarda os dados do produto no momento da compra
      itensDoPedido.push({
        productId: produto.id,
        titulo: produto.titulo,
        autor: produto.autor,
        precoUnitarioCentavos,
        quantidade,
        totalItemCentavos,
      });
    }

    // 14. Calcula o frete
    const freteCentavos = subtotalCentavos >= 15000 ? 0 : 1500;

    // 15. Calcula o total
    const totalCentavos = subtotalCentavos + freteCentavos;

    if (!Number.isSafeInteger(totalCentavos)) {
      return responder(500, {
        message: "O valor total do pedido ultrapassa o limite permitido.",
      });
    }

    // 16. Cria o pedido
    const pedido = {
      orderId: randomUUID(),
      dataCriacao: new Date().toISOString(),
      status: "PENDENTE",
      userId: usuario.userId,

      cliente: {
        nome: nome.trim(),
        email: usuario.email || emailNormalizado,
        endereco: enderecoNormalizado,
      },

      formaPagamento: body.paymentMethod,

      itens: itensDoPedido,
      subtotalCentavos,
      freteCentavos,
      totalCentavos,
    };

    // 17. Prepara as operações da transação
    const operacoes = [];

    // Atualiza o estoque de cada produto
    for (const item of produtosEncontrados) {
      operacoes.push({
        Update: {
          TableName: PRODUCTS_TABLE,

          Key: {
            id: item.produto.id,
          },

          UpdateExpression: "SET #estoque = #estoque - :quantidade",

          ConditionExpression:
            "attribute_exists(id) AND #estoque >= :quantidade",

          ExpressionAttributeNames: {
            "#estoque": "estoque",
          },

          ExpressionAttributeValues: {
            ":quantidade": item.quantidade,
          },
        },
      });
    }

    // Grava o pedido
    operacoes.push({
      Put: {
        TableName: ORDERS_TABLE,
        Item: pedido,

        ConditionExpression: "attribute_not_exists(orderId)",
      },
    });

    // 18. Executa a transação atomicamente
    await docClient.send(
      new TransactWriteCommand({
        TransactItems: operacoes,
      })
    );

    // 19. Monta o resumo em reais
    const resumo = {
      subtotal: subtotalCentavos / 100,
      frete: freteCentavos / 100,
      total: totalCentavos / 100,
    };

    console.log("Pedido criado:", pedido.orderId);
    console.log("Resumo do pedido:", resumo);

    // 20. Retorna sucesso
    return responder(201, {
      message: "Pedido criado com sucesso.",
      orderId: pedido.orderId,
      status: pedido.status,
      resumo,
      cliente: pedido.cliente,
      formaPagamento: pedido.formaPagamento,
    });
  } catch (erro) {
    console.error("Erro ao criar pedido:", erro);

    // Conflito durante a transação
    if (erro.name === "TransactionCanceledException") {
      return responder(409, {
        message:
          "Não foi possível concluir o pedido. O estoque pode ter sido alterado. Atualize o carrinho e tente novamente.",
      });
    }

    // Erros temporários do DynamoDB
    if (
      erro.name === "ThrottlingException" ||
      erro.name === "ProvisionedThroughputExceededException" ||
      erro.name === "RequestLimitExceeded"
    ) {
      return responder(503, {
        message: "Serviço temporariamente indisponível. Tente novamente.",
      });
    }

    // Demais erros internos
    return responder(500, {
      message: "Erro interno ao criar pedido.",
    });
  }
}
