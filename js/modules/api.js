export async function fetchProducts() {
  try {
    const resposta = await fetch('./public/data/products.json');
    if (!resposta.ok) throw new Error('Erro ao carregar');
    return await resposta.json(); 
  } catch (erro) {
    console.error('Erro na API:', erro);
    return [];
  }
}