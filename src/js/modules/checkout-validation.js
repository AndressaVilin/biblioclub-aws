
const camposComuns = [
    "nome-cliente",
    "email-cliente",
    "cep-cliente",
    "rua-cliente",
    "numero-cliente",
    "bairro-cliente",
    "cidade-cliente",
    "estado-cliente"
  ];
  
  const camposCartao = [
    "nome-cartao",
    "numero-cartao",
    "validade-cartao",
    "cvv-cartao"
  ];
  
  const camposJaValidados = new Set();
  
  function mostrarFeedback(input, valido, mensagem = "") {
    let feedback = input.nextElementSibling;
  
    if (valido) {
      input.classList.remove("!border-[#d98880]");
      input.removeAttribute("aria-invalid");
  
      if (feedback?.hasAttribute("data-validation-feedback")) {
        feedback.remove();
      }
  
      return;
    }
  
    if (
      !feedback ||
      !feedback.hasAttribute("data-validation-feedback")
    ) {
      feedback = document.createElement("div");
  
      feedback.setAttribute("data-validation-feedback", "");
  
      feedback.className =
        "flex items-center gap-1.5 mt-1.5 text-xs text-[#d98880]";
  
      input.insertAdjacentElement("afterend", feedback);
    }
  
    input.classList.add("!border-[#d98880]");
    input.setAttribute("aria-invalid", "true");
  
    feedback.innerHTML = "";
  
    const icone = document.createElement("iconify-icon");
    icone.setAttribute("icon", "lucide:circle-x");
    icone.className = "text-sm shrink-0";
  
    const texto = document.createElement("span");
    texto.textContent = mensagem;
  
    feedback.append(icone, texto);
  }
  
  function limparFeedback(input) {
    input.classList.remove("!border-[#d98880]");
    input.removeAttribute("aria-invalid");
  
    const feedback = input.nextElementSibling;
  
    if (feedback?.hasAttribute("data-validation-feedback")) {
      feedback.remove();
    }
  }
  
  function validarCampo(input) {
    const valor = input.value.trim();
    const id = input.id;
  
    let mensagem = "";
  
    switch (id) {
      case "nome-cliente":
        if (!valor) {
          mensagem = "Informe seu nome completo.";
        } else if (valor.length < 3) {
          mensagem = "Digite um nome com pelo menos 3 caracteres.";
        }
        break;
  
      case "email-cliente":
        if (!valor) {
          mensagem = "Informe seu e-mail.";
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) {
          mensagem = "Digite um endereço de e-mail válido.";
        }
        break;
  
      case "cep-cliente": {
        const cep = valor.replace(/\D/g, "");
  
        if (!valor) {
          mensagem = "Informe seu CEP.";
        } else if (cep.length !== 8) {
          mensagem = "O CEP deve conter 8 números.";
        }
        break;
      }
  
      case "rua-cliente":
        if (!valor) {
          mensagem = "Informe o nome da rua ou avenida.";
        }
        break;
  
      case "numero-cliente":
        if (!valor) {
          mensagem = "Informe o número do endereço.";
        }
        break;
  
      case "bairro-cliente":
        if (!valor) {
          mensagem = "Informe seu bairro.";
        }
        break;
  
      case "cidade-cliente":
        if (!valor) {
          mensagem = "Informe sua cidade.";
        }
        break;
  
      case "estado-cliente":
        if (!valor) {
          mensagem = "Selecione seu estado.";
        }
        break;
  
      case "nome-cartao":
        if (!valor) {
          mensagem = "Informe um nome fictício para o titular.";
        } else if (valor.length < 3) {
          mensagem = "Digite pelo menos 3 caracteres.";
        }
        break;
  
      case "numero-cartao": {
        const numero = valor.replace(/\D/g, "");
  
        if (!valor) {
          mensagem = "Informe um número fictício para o cartão.";
        } else if (numero.length < 13 || numero.length > 19) {
          mensagem = "O número deve conter entre 13 e 19 dígitos.";
        }
        break;
      }
  
      case "validade-cartao": {
        if (!valor) {
          mensagem = "Informe uma validade fictícia.";
          break;
        }
  
        if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(valor)) {
          mensagem = "Use o formato MM/AA.";
          break;
        }
  
        const [mes, ano] = valor.split("/").map(Number);
  
        const agora = new Date();
        const anoAtual = agora.getFullYear();
        const mesAtual = agora.getMonth() + 1;
  
        const anoCompleto = 2000 + ano;
  
        if (
          anoCompleto < anoAtual ||
          (anoCompleto === anoAtual && mes < mesAtual)
        ) {
          mensagem = "A validade informada já expirou.";
        }
        break;
      }
  
      case "cvv-cartao": {
        const cvv = valor.replace(/\D/g, "");
  
        if (!valor) {
          mensagem = "Informe um código fictício.";
        } else if (!/^\d{3,4}$/.test(cvv)) {
          mensagem = "O código deve conter 3 ou 4 números.";
        }
        break;
      }
    }
  
    const valido = mensagem === "";
  
    mostrarFeedback(input, valido, mensagem);
  
    return valido;
  }
  
  function configurarMascaras() {
    const cepInput = document.getElementById("cep-cliente");
    const numeroCartaoInput = document.getElementById("numero-cartao");
    const validadeInput = document.getElementById("validade-cartao");
    const cvvInput = document.getElementById("cvv-cartao");
  
    cepInput?.addEventListener("input", (e) => {
      let valor = e.target.value.replace(/\D/g, "").slice(0, 8);
  
      if (valor.length > 5) {
        valor = valor.replace(/^(\d{5})(\d)/, "$1-$2");
      }
  
      e.target.value = valor;
    });
  
    numeroCartaoInput?.addEventListener("input", (e) => {
      let valor = e.target.value.replace(/\D/g, "").slice(0, 19);
  
      valor = valor.replace(/(\d{4})(?=\d)/g, "$1 ");
  
      e.target.value = valor;
    });
  
    validadeInput?.addEventListener("input", (e) => {
      let valor = e.target.value.replace(/\D/g, "").slice(0, 4);
  
      if (valor.length > 2) {
        valor = valor.replace(/^(\d{2})(\d)/, "$1/$2");
      }
  
      e.target.value = valor;
    });
  
    cvvInput?.addEventListener("input", (e) => {
      e.target.value = e.target.value
        .replace(/\D/g, "")
        .slice(0, 4);
    });
  }
  
  export function configurarValidacao(obterPagamento) {
    const todosCampos = [...camposComuns, ...camposCartao];
  
    todosCampos.forEach((id) => {
      const input = document.getElementById(id);
  
      if (!input) {
        console.warn(`Campo não encontrado: ${id}`);
        return;
      }
  
      input.addEventListener("blur", () => {
        if (
          camposCartao.includes(id) &&
          obterPagamento() !== "cartao"
        ) {
          return;
        }
  
        camposJaValidados.add(id);
        validarCampo(input);
      });
  
      input.addEventListener("input", () => {
        if (camposJaValidados.has(id)) {
          validarCampo(input);
        }
      });
  
      input.addEventListener("change", () => {
        if (camposJaValidados.has(id)) {
          validarCampo(input);
        }
      });
    });
  
    configurarMascaras();
  }
  
  export function validarFormulario(tipoPagamento) {
    let formularioValido = true;
    let primeiroCampoInvalido = null;
  
    const camposAtivos = [...camposComuns];
  
    if (tipoPagamento === "cartao") {
      camposAtivos.push(...camposCartao);
    }
  
    camposAtivos.forEach((id) => {
      const input = document.getElementById(id);
  
      if (!input) {
        console.warn(`Campo obrigatório não encontrado: ${id}`);
        formularioValido = false;
        return;
      }
  
      camposJaValidados.add(id);
  
      const valido = validarCampo(input);
  
      if (!valido) {
        formularioValido = false;
  
        if (!primeiroCampoInvalido) {
          primeiroCampoInvalido = input;
        }
      }
    });
  
    if (primeiroCampoInvalido) {
      primeiroCampoInvalido.focus();
  
      primeiroCampoInvalido.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });
    }
  
    return formularioValido;
  }
  