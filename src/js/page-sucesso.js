// js/page-success
document.addEventListener("DOMContentLoaded", () => {
    const jsonContainer = document.getElementById("json-container");
    const pedidoSalvo = localStorage.getItem("ultimoPedido");
  
    if (pedidoSalvo) {
      try {
        const objetoJson = JSON.parse(pedidoSalvo);
        jsonContainer.textContent = JSON.stringify(objetoJson, null, 2);
      } catch (e) {
        jsonContainer.textContent = pedidoSalvo;
      }
  
      localStorage.removeItem("ultimoPedido");
      
    } else {
      window.location.href = "index.html";
    }
  });