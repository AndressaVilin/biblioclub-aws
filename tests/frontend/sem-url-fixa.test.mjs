import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const raiz = new URL("../../src", import.meta.url).pathname;

function arquivos(pasta) {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : [caminho];
  });
}

test("nenhum arquivo do front-end tem URL do API Gateway escrita", () => {
  const comUrlFixa = arquivos(raiz)
    .filter((f) => /\.(js|html|css)$/.test(f))
    .filter((f) => /execute-api\.[a-z0-9-]+\.amazonaws\.com/.test(readFileSync(f, "utf-8")));

  assert.deepEqual(comUrlFixa, []);
});
