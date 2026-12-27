import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarFicha, validar } from "../scripts/enriquecer.mjs";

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
