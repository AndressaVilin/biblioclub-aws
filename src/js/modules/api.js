// js/modules/api.js

const API_URL = 'https://1d3d82zwb9.execute-api.us-east-1.amazonaws.com/prod/products';


export async function fetchProducts() {
  try {
    const resposta = await fetch(API_URL);

    if (!resposta.ok) {
      throw new Error(`Erro HTTP: ${resposta.status}`);
    }

    return await resposta.json();

  } catch (erro) {
    console.error('Erro ao consultar catálogo AWS:', erro);
    throw erro;
  }
}