// js/auth-ui.js
// Mostra "Entrar" ou o usuário logado (com "Sair") no cabeçalho de todas as páginas.

import { getUser, logout, urlDoLogin } from "./modules/auth.js";

const CLASSE_BOTAO =
  "px-3 py-2 rounded-lg border border-[#4a3b32]/20 dark:border-white/20 hover:bg-[#556b2f]/10 " +
  "text-[#4a3b32] dark:text-[#f5f5f4] text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap";

function criarLink(texto, href) {
  const link = document.createElement("a");

  link.href = href;
  link.className = CLASSE_BOTAO;
  link.textContent = texto;

  return link;
}

function criarBotao(texto, aoClicar) {
  const botao = document.createElement("button");

  botao.type = "button";
  botao.className = CLASSE_BOTAO;
  botao.textContent = texto;
  botao.addEventListener("click", aoClicar);

  return botao;
}

function montar() {
  const referencia = document.querySelector(".btn-theme-toggle");

  if (!referencia || document.getElementById("auth-area")) return;

  // A própria página de login não precisa dos botões.
  if (window.location.pathname.endsWith("/login.html")) return;

  const area = document.createElement("div");

  area.id = "auth-area";
  area.className = "flex items-center gap-2";

  const usuario = getUser();

  if (usuario) {
    const saudacao = document.createElement("span");

    saudacao.className =
      "hidden md:inline text-xs text-[#4a3b32]/80 dark:text-[#f5f5f4]/80 max-w-[160px] truncate";
    saudacao.textContent = usuario.nome;
    saudacao.title = usuario.email;

    area.append(saudacao);

    if (usuario.ehAdmin) {
      const link = document.createElement("a");

      link.href = "admin-pedidos.html";
      link.className = CLASSE_BOTAO;
      link.textContent = "Administração";

      area.append(link);
    }

    area.append(criarBotao("Sair", () => logout()));
  } else {
    area.append(
      criarLink("Entrar", urlDoLogin()),
      criarLink("Criar conta", urlDoLogin({ cadastro: true }))
    );
  }

  referencia.parentElement.insertBefore(area, referencia);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", montar);
} else {
  montar();
}
