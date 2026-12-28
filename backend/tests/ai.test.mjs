import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { simularDynamo, corpo } from "./helpers.mjs";

process.env.EMBEDDINGS_TABLE = "Embeddings";
process.env.EMBED_MODEL_ID = "embed";
process.env.CHAT_MODEL_ID = "chat";

const { searchHandler, chatHandler, origemDoAutor } = await import("../functions/ai/index.mjs");

const produtos = [
  { id: "1", titulo: "Dom Casmurro", autor: "Machado de Assis", sinopse: "ciúme", preco: 30, estoque: 2 },
  { id: "2", titulo: "Drácula", autor: "Bram Stoker", sinopse: "vampiro", preco: 90, estoque: 1 },
];
// Vetor de mentira: eixo 0 = ciúme, eixo 1 = vampiro
const vetor = (t) => [t.includes("ciúme") ? 1 : 0, t.includes("vampiro") ? 1 : 0];

let banco, salvos, conversas, roteiro;

beforeEach(() => {
  salvos = [];
  conversas = [];
  banco = simularDynamo((nome, input) => {
    if (nome === "PutCommand") return void salvos.push(input.Item);
    return { Items: input.TableName === "Products" ? produtos : salvos };
  });
  BedrockRuntimeClient.prototype.send = async (cmd) => {
    if (cmd.constructor.name === "InvokeModelCommand") {
      const { inputText } = JSON.parse(cmd.input.body);
      return { body: new TextEncoder().encode(JSON.stringify({ embedding: vetor(inputText) })) };
    }
    conversas.push(structuredClone(cmd.input));
    return roteiro.shift();
  };
});

const buscaEvento = (q) => ({ headers: {}, queryStringParameters: { q } });
const chatEvento = (mensagens, sub = "ana") => ({
  headers: {},
  requestContext: { authorizer: { claims: sub ? { sub } : {} } },
  body: JSON.stringify({ mensagens }),
});

describe("Busca semântica", () => {
  test("ordena por significado e descarta o que não tem relação", async () => {
    const r = await searchHandler(buscaEvento("história de ciúme"));
    assert.deepEqual(corpo(r).resultados.map((x) => x.id), ["1"]);
  });

  test("palavra solta que está na origem do autor acha o livro (\"brasileiro\")", async () => {
    const r = await searchHandler(buscaEvento("brasileiro"));
    assert.deepEqual(corpo(r).resultados.map((x) => x.id), ["1"]);
  });

  test("quando a palavra bate com um livro, os que não batem saem (\"russos\" no plural)", async () => {
    produtos.push({ id: "3", titulo: "Crime e Castigo", autor: "Fiódor Dostoiévski", sinopse: "culpa", preco: 40, estoque: 3 });
    try {
      const r = await searchHandler(buscaEvento("russos"));
      assert.deepEqual(corpo(r).resultados.map((x) => x.id), ["3"]);
    } finally {
      produtos.pop();
    }
  });

  test("indexa cada livro uma vez só", async () => {
    await searchHandler(buscaEvento("ciúme"));
    await searchHandler(buscaEvento("vampiro"));
    assert.equal(banco.filter((c) => c.nome === "PutCommand").length, 2);
  });

  test("consulta curta demais responde 400", async () => {
    assert.equal((await searchHandler(buscaEvento("a"))).statusCode, 400);
  });
});

describe("Chat com RAG", () => {
  const pedeFerramenta = {
    stopReason: "tool_use",
    output: { message: { role: "assistant", content: [{ toolUse: { toolUseId: "t1", name: "buscar_livros", input: { consulta: "ciúme" } } }] } },
  };
  const final = {
    stopReason: "end_turn",
    output: { message: { role: "assistant", content: [{ text: "<thinking>x</thinking>Indico Dom Casmurro, R$ 30,00." }] } },
  };

  test("executa a ferramenta e devolve os dados do catálogo ao modelo", async () => {
    roteiro = [pedeFerramenta, final];
    const r = corpo(await chatHandler(chatEvento([{ role: "user", text: "algo sobre ciúme" }])));
    assert.equal(r.resposta, "Indico Dom Casmurro, R$ 30,00.");
    assert.deepEqual(r.livros, [{ id: "1", titulo: "Dom Casmurro" }]);
    const resultado = conversas[1].messages.at(-1).content[0].toolResult;
    assert.equal(resultado.content[0].json.livros[0].preco, 30);
  });

  test("sem login responde 401 e histórico inválido responde 400", async () => {
    assert.equal((await chatHandler(chatEvento([{ role: "user", text: "oi" }], null))).statusCode, 401);
    assert.equal((await chatHandler(chatEvento([{ role: "assistant", text: "oi" }]))).statusCode, 400);
    assert.equal((await chatHandler(chatEvento([{ role: "user", text: "a".repeat(501) }]))).statusCode, 400);
  });
});

describe("Origem do autor", () => {
  test("a lista conferida por uma pessoa vence o texto gerado pela IA", () => {
    const p = { autor: "George Orwell", enriquecimento: { origemAutor: "Reino Unido" } };
    assert.match(origemDoAutor(p), /inglês/);
  });

  test("autor fora da lista usa o que a IA gerou; sem nada, \"não informada\"", () => {
    assert.equal(origemDoAutor({ autor: "Fulano", enriquecimento: { origemAutor: "Portugal (português)" } }), "Portugal (português)");
    assert.equal(origemDoAutor({ autor: "Fulano" }), "não informada");
  });
});
