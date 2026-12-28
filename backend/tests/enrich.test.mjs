import { test } from "node:test";
import assert from "node:assert/strict";
import { avisos, gerarFicha, validar } from "../scripts/enriquecer.mjs";

test("extrai o JSON da resposta do modelo e descarta campos extras", async () => {
  const bedrock = {
    send: async () => ({
      output: { message: { content: [{ text: '```json\n{"temas":["ciúme"],"preco":1}\n```' }] } },
    }),
  };
  const ficha = await gerarFicha(bedrock, { titulo: "Dom Casmurro" });
  assert.deepEqual(ficha.temas, ["ciúme"]);
  assert.equal("preco" in ficha, false);
});

test("tipos errados viram vazio", () => {
  assert.deepEqual(validar({ temas: "x", origemAutor: 3 }).temas, []);
});

const hawking = {
  titulo: "Breves Respostas para Grandes Questões",
  autor: "Stephen Hawking",
  categoria: "Ciência",
  sinopse: "Hawking responde perguntas sobre buracos negros, o universo e o futuro da humanidade.",
};

test("avisos: tema sem relação com a sinopse é sinalizado", () => {
  const ficha = validar({
    origemAutor: "Reino Unido (britânico, inglês)",
    temas: ["buracos negros", "inteligência artificial"],
  });
  assert.deepEqual(avisos(ficha, hawking), ['tema sem relação com a sinopse: "inteligência artificial"']);
});

test("avisos: termo genérico e origem sem gentílico", () => {
  const ficha = validar({ origemAutor: "Israel", temas: ["sociedade"], palavrasChave: ["cultura"] });
  const lista = avisos(ficha, { titulo: "Sapiens", sinopse: "sociedade" });
  assert.ok(lista.includes('tema genérico: "sociedade"'));
  assert.ok(lista.includes('palavra-chave genérica: "cultura"'));
  assert.ok(lista.some((a) => a.startsWith("origemAutor sem gentílico")));
});

test("avisos: ficha boa não gera aviso (acentos e plural não atrapalham)", () => {
  const ficha = validar({
    origemAutor: "Reino Unido (britânico, inglês)",
    temas: ["universo", "futuro da humanidade"],
    palavrasChave: ["Stephen Hawking"],
  });
  assert.deepEqual(avisos(ficha, hawking), []);
});
