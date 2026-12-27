// js/modules/api.js
import { apiFetch } from './api-client.js';


export async function fetchProducts() {
  try {
    const resposta = await apiFetch('/products');

    if (!resposta.ok) {
      throw new Error(`Erro HTTP: ${resposta.status}`);
    }

    return await resposta.json();

  } catch (erro) {
    console.error('Erro ao consultar catálogo AWS:', erro);
    throw erro;
  }
}