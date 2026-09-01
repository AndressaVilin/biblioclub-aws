export function getCart() {
  try {
    const cart = JSON.parse(localStorage.getItem('biblioclub_cart'));
    return Array.isArray(cart) ? cart : [];
  } catch (e) {
    return [];
  }
}

export function saveCart(cart) {
  localStorage.setItem('biblioclub_cart', JSON.stringify(cart));
  updateCartBadge();
}

export function clearCart() {
  localStorage.removeItem('biblioclub_cart');
  updateCartBadge();
}

export function addToCart(produto, quantidade = 1) {
  const cart = getCart();
  const index = cart.findIndex(item => String(item.id) === String(produto.id));

  if (index > -1) {
    cart[index].quantidade += Number(quantidade);
  } else {
    cart.push({
      id: produto.id,
      titulo: produto.titulo,
      autor: produto.autor,
      preco: Number(produto.preco),
      imagem: produto.imagem,
      quantidade: Number(quantidade)
    });
  }

  saveCart(cart);
}

export function removeFromCart(id) {
  let cart = getCart();
  cart = cart.filter(item => String(item.id) !== String(id));
  saveCart(cart);
}

export function updateQuantity(id, novaQuantidade) {
  const cart = getCart();
  const index = cart.findIndex(item => String(item.id) === String(id));

  if (index > -1) {
    cart[index].quantidade = Math.max(1, Number(novaQuantidade));
    saveCart(cart);
  }
}

export function calcularSubtotal(cart) {
  return cart.reduce((acc, item) => acc + (Number(item.preco || 0) * Number(item.quantidade || 1)), 0);
}

export function calcularFrete(subtotal) {
  return subtotal >= 150 ? 0 : 15.00;
}

export function updateCartBadge() {
  const cart = getCart();
  const totalItens = cart.reduce((acc, item) => {
    const qtd = Number(item.quantidade);
    return acc + (isNaN(qtd) ? 0 : qtd);
  }, 0);
  
  const badges = document.querySelectorAll('.qtd-carrinho-val, #cart-badge');
  badges.forEach(badge => {
    badge.textContent = totalItens;
    // Garante que leitores de tela anunciem quando a quantidade de itens no carrinho mudar
    badge.setAttribute('aria-live', 'polite');
    badge.setAttribute('aria-label', `${totalItens} itens no carrinho de compras`);
  });
}