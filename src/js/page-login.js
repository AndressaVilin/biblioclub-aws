// js/page-login.js
// Página de login do BiblioClub: entrar, criar conta, confirmar e-mail e
// recuperar senha. Tudo conversa com o Amazon Cognito pelo módulo auth.js.

import {
  getIdToken,
  signIn,
  signUp,
  confirmSignUp,
  reenviarCodigo,
  esqueciSenha,
  redefinirSenha,
  destinoSeguro,
} from "./modules/auth.js";

import { getCart, calcularSubtotal, updateCartBadge } from "./modules/cart.js";

const $ = (id) => document.getElementById(id);

const parametros = new URLSearchParams(window.location.search);
const destino = destinoSeguro(parametros.get("voltar"));

// Dados que ficam só na memória desta página (nunca são gravados).
let emailPendente = "";
let senhaPendente = "";

// ---------- aviso do motivo do login ----------

const CONTEXTOS = {
  "checkout.html": {
    titulo: "Falta pouco para finalizar sua compra",
    texto:
      "Para fechar o pedido, entre na sua conta ou crie uma nova. É rápido, e os itens do seu carrinho continuam salvos.",
    carrinho: true,
  },
  "meus-pedidos.html": {
    titulo: "Entre para ver seus pedidos",
    texto: "Seus pedidos ficam ligados à sua conta.",
  },
  "acompanhamento.html": {
    titulo: "Entre para acompanhar seu pedido",
    texto: "Só quem fez o pedido pode ver o acompanhamento.",
  },
  "sucesso.html": {
    titulo: "Entre para ver seu pedido",
    texto: "Só quem fez o pedido pode ver os detalhes.",
  },
  "admin-pedidos.html": {
    titulo: "Área restrita",
    texto: "Entre com uma conta de administrador.",
  },
};

function mostrarContexto() {
  const contexto = CONTEXTOS[destino.split("?")[0]];

  if (!contexto) return;

  $("contexto-titulo").textContent = contexto.titulo;
  $("contexto-texto").textContent = contexto.texto;
  $("contexto").hidden = false;

  if (contexto.carrinho) {
    const itens = getCart();
    const quantidade = itens.reduce(
      (total, item) => total + (Number(item.quantidade) || 0),
      0
    );

    if (quantidade > 0) {
      const subtotal = calcularSubtotal(itens).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      });

      $("contexto-carrinho").textContent =
        `Seu carrinho: ${quantidade} ${quantidade === 1 ? "item" : "itens"} · subtotal ${subtotal}`;
      $("contexto-carrinho").hidden = false;
    }
  }
}

// ---------- vistas (entrar, criar conta, etc.) ----------

const VISTAS = ["entrar", "cadastro", "confirmar", "esqueci", "redefinir"];

function limparMensagens() {
  $("msg-ok").hidden = true;
  $("msg-erro").hidden = true;
}

function mostrarOk(texto) {
  $("msg-erro").hidden = true;
  $("msg-ok").textContent = texto;
  $("msg-ok").hidden = false;
}

function mostrarErro(texto) {
  $("msg-ok").hidden = true;
  $("msg-erro").textContent = texto;
  $("msg-erro").hidden = false;
}

function irPara(vista, { manterMensagens = false } = {}) {
  if (!manterMensagens) limparMensagens();

  for (const nome of VISTAS) {
    $(`vista-${nome}`).hidden = nome !== vista;
  }

  // As abas só aparecem nas duas telas principais.
  const principal = vista === "entrar" || vista === "cadastro";

  $("abas").hidden = !principal;

  $("aba-entrar").setAttribute("aria-selected", String(vista === "entrar"));
  $("aba-cadastro").setAttribute("aria-selected", String(vista === "cadastro"));

  $(`vista-${vista}`).querySelector("input")?.focus();
}

function emProgresso(formulario, ativo) {
  formulario.querySelectorAll("button, input").forEach((el) => {
    el.disabled = ativo;
  });
}

// Executa uma ação do formulário mostrando erro e bloqueando duplo clique.
async function enviar(formulario, acao) {
  limparMensagens();
  emProgresso(formulario, true);

  try {
    await acao();
  } catch (erro) {
    mostrarErro(erro.message || "Algo deu errado. Tente novamente.");
    return erro;
  } finally {
    emProgresso(formulario, false);
  }

  return null;
}

function concluirLogin() {
  window.location.replace(destino);
}

// ---------- formulários ----------

function validarEmail(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
}

function validarSenha(valor) {
  return (
    valor.length >= 8 &&
    /[a-z]/.test(valor) &&
    /[A-Z]/.test(valor) &&
    /\d/.test(valor)
  );
}

const MENSAGEM_SENHA =
  "A senha precisa ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número.";

$("vista-entrar").addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const email = $("entrar-email").value;
  const senha = $("entrar-senha").value;

  if (!validarEmail(email) || !senha) {
    mostrarErro("Informe o e-mail e a senha.");
    return;
  }

  const erro = await enviar($("vista-entrar"), async () => {
    await signIn(email, senha);
    concluirLogin();
  });

  // Conta criada mas e-mail ainda não confirmado: pede o código.
  if (erro?.codigo === "UserNotConfirmedException") {
    emailPendente = email.trim();
    senhaPendente = senha;

    try {
      await reenviarCodigo(emailPendente);
    } catch {
      // O usuário pode pedir outro código na próxima tela.
    }

    $("confirmar-texto").textContent =
      "Sua conta ainda não foi confirmada. Enviamos um código para o seu e-mail.";
    irPara("confirmar");
  }
});

$("vista-cadastro").addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const nome = $("cad-nome").value.trim();
  const email = $("cad-email").value;
  const senha = $("cad-senha").value;

  if (nome.length < 2) return mostrarErro("Informe seu nome completo.");
  if (!validarEmail(email)) return mostrarErro("Informe um e-mail válido.");
  if (!validarSenha(senha)) return mostrarErro(MENSAGEM_SENHA);
  if (senha !== $("cad-senha2").value) {
    return mostrarErro("As senhas não são iguais.");
  }

  await enviar($("vista-cadastro"), async () => {
    const resultado = await signUp({ nome, email, senha });

    emailPendente = email.trim();
    senhaPendente = senha;

    if (resultado.confirmado) {
      await signIn(emailPendente, senhaPendente);
      concluirLogin();
      return;
    }

    $("confirmar-texto").textContent = resultado.destino
      ? `Enviamos um código de confirmação para ${resultado.destino}. Digite o código abaixo para ativar sua conta.`
      : "Enviamos um código de confirmação para o seu e-mail. Digite o código abaixo para ativar sua conta.";
    irPara("confirmar");
  });
});

$("vista-confirmar").addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const codigo = $("conf-codigo").value.trim();

  if (!codigo) return mostrarErro("Digite o código recebido por e-mail.");

  await enviar($("vista-confirmar"), async () => {
    await confirmSignUp(emailPendente, codigo);

    // Já tem a senha desta sessão: entra direto e segue para o destino.
    if (senhaPendente) {
      await signIn(emailPendente, senhaPendente);
      concluirLogin();
      return;
    }

    $("entrar-email").value = emailPendente;
    irPara("entrar");
    mostrarOk("E-mail confirmado. Entre para continuar.");
  });
});

$("reenviar").addEventListener("click", async () => {
  limparMensagens();

  try {
    await reenviarCodigo(emailPendente);
    mostrarOk("Enviamos um novo código para o seu e-mail.");
  } catch (erro) {
    mostrarErro(erro.message);
  }
});

$("vista-esqueci").addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const email = $("esq-email").value;

  if (!validarEmail(email)) return mostrarErro("Informe um e-mail válido.");

  await enviar($("vista-esqueci"), async () => {
    await esqueciSenha(email);

    emailPendente = email.trim();
    senhaPendente = "";

    $("redefinir-texto").textContent =
      "Se existir uma conta com este e-mail, enviamos um código. Digite o código e escolha a nova senha.";
    irPara("redefinir");
  });
});

$("vista-redefinir").addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const codigo = $("red-codigo").value.trim();
  const senha = $("red-senha").value;

  if (!codigo) return mostrarErro("Digite o código recebido por e-mail.");
  if (!validarSenha(senha)) return mostrarErro(MENSAGEM_SENHA);

  await enviar($("vista-redefinir"), async () => {
    await redefinirSenha(emailPendente, codigo, senha);

    $("entrar-email").value = emailPendente;
    $("entrar-senha").value = "";
    irPara("entrar");
    mostrarOk("Senha alterada. Entre com a nova senha.");
  });
});

// ---------- navegação entre vistas ----------

document.querySelectorAll("[data-ir]").forEach((el) => {
  el.addEventListener("click", () => irPara(el.dataset.ir));
});

$("aba-entrar").addEventListener("click", () => irPara("entrar"));
$("aba-cadastro").addEventListener("click", () => irPara("cadastro"));

$("ir-esqueci").addEventListener("click", () => {
  $("esq-email").value = $("entrar-email").value;
  irPara("esqueci");
});

// ---------- início ----------

updateCartBadge();

if (await getIdToken()) {
  // Quem já está logado não precisa ver esta página.
  concluirLogin();
} else {
  mostrarContexto();
  irPara(parametros.get("modo") === "cadastro" ? "cadastro" : "entrar");
}
