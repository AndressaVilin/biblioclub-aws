import { test, describe } from "node:test";
import assert from "node:assert/strict";
import "./stubs.mjs";
import { lerClaims, destinoSeguro } from "../../src/js/modules/auth.js";
import { validarConfig } from "../../src/js/modules/config.js";

function token(claims) {
  const codificar = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${codificar({ alg: "RS256" })}.${codificar(claims)}.assinatura`;
}

describe("lerClaims", () => {
  test("lê as claims do ID token, inclusive com acentos", () => {
    const claims = lerClaims(token({ sub: "abc", email: "a@b.com", name: "José Conceição" }));
    assert.equal(claims.sub, "abc");
    assert.equal(claims.name, "José Conceição");
  });

  test("token inválido devolve null em vez de lançar erro", () => {
    assert.equal(lerClaims("isso-nao-e-um-token"), null);
    assert.equal(lerClaims(undefined), null);
  });
});

describe("destinoSeguro (redirecionamento depois do login)", () => {
  test("aceita páginas do próprio site", () => {
    assert.equal(destinoSeguro("checkout.html"), "checkout.html");
    assert.equal(destinoSeguro("acompanhamento.html?id=123"), "acompanhamento.html?id=123");
  });

  for (const perigoso of [
    "https://site-malicioso.com",
    "//site-malicioso.com",
    "javascript:alert(1)",
    "/etc/passwd",
    "../fora.html",
    "pagina.html#x",
  ]) {
    test(`bloqueia ${perigoso}`, () => {
      assert.equal(destinoSeguro(perigoso), "index.html");
    });
  }

  test("sem destino volta para a página inicial", () => {
    assert.equal(destinoSeguro(undefined), "index.html");
  });
});

describe("config.json (sem URL fixa no código)", () => {
  test("rejeita configuração sem apiUrl com mensagem clara", () => {
    assert.throws(() => validarConfig({}), /config\.json/);
    assert.throws(() => validarConfig(null), /config\.json/);
  });

  test("normaliza a URL, removendo a barra final", () => {
    const cfg = validarConfig({ apiUrl: "https://api.exemplo.com/prod/", region: "us-east-1", clientId: "abc" });
    assert.equal(cfg.apiUrl, "https://api.exemplo.com/prod");
    assert.equal(cfg.region, "us-east-1");
    assert.equal(cfg.clientId, "abc");
  });
});
