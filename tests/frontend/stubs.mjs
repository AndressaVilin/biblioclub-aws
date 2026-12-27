// Simula o mínimo do navegador (localStorage e document) para testar os
// módulos do front-end no Node, sem depender de jsdom.
const dados = new Map();

globalThis.localStorage = {
  getItem: (chave) => (dados.has(chave) ? dados.get(chave) : null),
  setItem: (chave, valor) => dados.set(chave, String(valor)),
  removeItem: (chave) => dados.delete(chave),
  clear: () => dados.clear(),
};

globalThis.document = { querySelectorAll: () => [] };

export function limparArmazenamento() {
  dados.clear();
}
