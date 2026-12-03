
export function configurarPagamento() {
    const radiosPagamento = document.querySelectorAll(
      'input[name="pagamento"]'
    );
  
    const containerCartao = document.getElementById("container-cartao");
    const containerPix = document.getElementById("container-pix");
    const containerQrCode = document.getElementById("pix-qrcode");
  
    const mensagemProximaEtapa = document.getElementById(
      "mensagem-proxima-etapa"
    );
  
    const camposCartao = [
      "nome-cartao",
      "numero-cartao",
      "validade-cartao",
      "cvv-cartao"
    ];
  
    let qrCodeGerado = false;
  
    function obterPagamento() {
      return document.querySelector(
        'input[name="pagamento"]:checked'
      )?.value || "pix";
    }
  
    function gerarQrCodeDemonstrativo() {
      if (!containerQrCode || qrCodeGerado) return;
  
      const BibliotecaQRCode = window.QRCode;
  
      if (typeof BibliotecaQRCode === "undefined") {
        console.error("Biblioteca QRCode.js não foi carregada.");
  
        containerQrCode.textContent =
          "Não foi possível carregar o QR Code demonstrativo.";
  
        return;
      }
  
      containerQrCode.innerHTML = "";
  
      new BibliotecaQRCode(containerQrCode, {
        text: "BIBLIOCLUB-DEMO-NAO-REALIZA-PAGAMENTO",
        width: 180,
        height: 180,
        colorDark: "#4a3b32",
        colorLight: "#ffffff",
        correctLevel: BibliotecaQRCode.CorrectLevel.M
      });
  
      qrCodeGerado = true;
    }
  
    function atualizarDestaque() {
      radiosPagamento.forEach((radio) => {
        const labelBox = radio.closest("label");
  
        if (!labelBox) return;
  
        labelBox.classList.remove(
          "border-[#556b2f]",
          "bg-white/60",
          "dark:bg-stone-900/60"
        );
  
        labelBox.classList.add(
          "border-[#4a3b32]/15",
          "dark:border-white/15",
          "bg-white/40",
          "dark:bg-stone-900/40"
        );
  
        if (radio.checked) {
          labelBox.classList.remove(
            "border-[#4a3b32]/15",
            "dark:border-white/15",
            "bg-white/40",
            "dark:bg-stone-900/40"
          );
  
          labelBox.classList.add(
            "border-[#556b2f]",
            "bg-white/60",
            "dark:bg-stone-900/60"
          );
        }
      });
    }
  
    function atualizarPagamento(tipoPagamento) {
      atualizarDestaque();
  
      if (tipoPagamento === "pix") {
        containerPix?.classList.remove("hidden");
        containerCartao?.classList.add("hidden");
        mensagemProximaEtapa?.classList.remove("hidden");
  
        gerarQrCodeDemonstrativo();
  
        camposCartao.forEach((id) => {
          const input = document.getElementById(id);
  
          if (!input) return;
  
          input.removeAttribute("required");
          input.classList.remove("!border-[#d98880]");
          input.removeAttribute("aria-invalid");
  
          const feedback = input.nextElementSibling;
  
          if (feedback?.hasAttribute("data-validation-feedback")) {
            feedback.remove();
          }
        });
  
      } else if (tipoPagamento === "cartao") {
        containerPix?.classList.add("hidden");
        containerCartao?.classList.remove("hidden");
        mensagemProximaEtapa?.classList.add("hidden");
  
        camposCartao.forEach((id) => {
          const input = document.getElementById(id);
  
          if (input) {
            input.setAttribute("required", "true");
          }
        });
      }
    }
  
    radiosPagamento.forEach((radio) => {
      radio.addEventListener("change", (e) => {
        atualizarPagamento(e.target.value);
      });
    });
  
    atualizarPagamento(obterPagamento());
  
    return {
      obterPagamento
    };
  }
  