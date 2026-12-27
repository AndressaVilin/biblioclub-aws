import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ana, evento, simularDynamo } from "./helpers.mjs";

const getProducts = (await import("../functions/get-products/index.mjs")).handler;
const getOrders = (await import("../functions/get-orders/index.mjs")).handler;
const createOrder = (await import("../functions/create-order/index.mjs")).handler;

simularDynamo((nome) => (nome === "ScanCommand" || nome === "QueryCommand" ? { Items: [] } : {}));

const origem = (resposta) => resposta.headers["Access-Control-Allow-Origin"];
const comOrigem = (valor, claims = ana) => evento(claims, { headers: { origin: valor } });

describe("CORS restrito às origens configuradas", () => {
  test("origem permitida é devolvida como está", async () => {
    const r = await getProducts(comOrigem("https://site.exemplo.com"));
    assert.equal(origem(r), "https://site.exemplo.com");
    assert.equal(r.headers.Vary, "Origin");
  });

  test("origem de desenvolvimento configurada também é aceita", async () => {
    const r = await getProducts(comOrigem("http://localhost:8080"));
    assert.equal(origem(r), "http://localhost:8080");
  });

  test("origem desconhecida nunca é refletida e jamais vira '*'", async () => {
    const r = await getProducts(comOrigem("https://site-malicioso.com"));
    assert.notEqual(origem(r), "https://site-malicioso.com");
    assert.notEqual(origem(r), "*");
    assert.equal(origem(r), "https://site.exemplo.com");
  });

  test("a mesma regra vale nas respostas de erro", async () => {
    const r = await createOrder(comOrigem("https://site-malicioso.com", null));
    assert.equal(r.statusCode, 401);
    assert.equal(origem(r), "https://site.exemplo.com");
  });

  test("a origem de uma requisição não vaza para a seguinte", async () => {
    await getOrders(comOrigem("http://localhost:8080"));
    const r = await getOrders(comOrigem("https://site-malicioso.com"));
    assert.equal(origem(r), "https://site.exemplo.com");
  });
});
