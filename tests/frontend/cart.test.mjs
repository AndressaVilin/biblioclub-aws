import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { limparArmazenamento } from "./stubs.mjs";
import {
  getCart,
  addToCart,
  removeFromCart,
  updateQuantity,
  clearCart,
  calcularSubtotal,
  calcularFrete,
} from "../../src/js/modules/cart.js";

const livro = { id: "p1", titulo: "Livro", autor: "Autor", preco: "50.00", imagem: "x.png" };

beforeEach(limparArmazenamento);

describe("carrinho", () => {
  test("começa vazio", () => {
    assert.deepEqual(getCart(), []);
  });

  test("adiciona um produto e converte o preço para número", () => {
    addToCart(livro);
    assert.equal(getCart().length, 1);
    assert.equal(getCart()[0].preco, 50);
    assert.equal(getCart()[0].quantidade, 1);
  });

  test("somar o mesmo produto aumenta a quantidade", () => {
    addToCart(livro);
    addToCart(livro, 2);
    assert.equal(getCart().length, 1);
    assert.equal(getCart()[0].quantidade, 3);
  });

  test("a quantidade nunca fica abaixo de 1", () => {
    addToCart(livro);
    updateQuantity("p1", 0);
    assert.equal(getCart()[0].quantidade, 1);
  });

  test("remove um produto e esvazia o carrinho", () => {
    addToCart(livro);
    addToCart({ ...livro, id: "p2" });
    removeFromCart("p1");
    assert.deepEqual(getCart().map((i) => i.id), ["p2"]);
    clearCart();
    assert.deepEqual(getCart(), []);
  });

  test("carrinho corrompido no localStorage vira lista vazia", () => {
    localStorage.setItem("biblioclub_cart", "{ quebrado");
    assert.deepEqual(getCart(), []);
  });
});

describe("subtotal e frete", () => {
  test("soma preço x quantidade", () => {
    assert.equal(
      calcularSubtotal([
        { preco: 50, quantidade: 2 },
        { preco: 29.9, quantidade: 1 },
      ]),
      129.9
    );
  });

  test("frete de R$ 15,00 abaixo de R$ 150,00", () => {
    assert.equal(calcularFrete(149.99), 15);
  });

  test("frete grátis a partir de R$ 150,00", () => {
    assert.equal(calcularFrete(150), 0);
    assert.equal(calcularFrete(300), 0);
  });
});
