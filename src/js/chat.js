// Chat do BiblioClub: conversa com o agente (POST /chat)
import { apiFetch } from "./modules/api-client.js";
import { getIdToken } from "./modules/auth.js";

const historico = [];

const painel = document.createElement("div");
painel.innerHTML = `
  <button type="button" id="chat-abrir" aria-expanded="false" class="fixed bottom-20 right-5 z-50 bg-[#556b2f] text-white font-bold text-sm px-4 py-3 rounded-full shadow-xl cursor-pointer">Pergunte ao Bibli</button>
  <section id="chat-janela" aria-label="Chat com o assistente" class="hidden fixed bottom-36 right-3 z-50 w-[min(360px,calc(100vw-1.5rem))] h-[min(480px,65vh)] flex flex-col bg-[#fdfbf7] dark:bg-stone-800 text-[#4a3b32] dark:text-[#f5f5f4] border border-[#4a3b32]/20 rounded-2xl shadow-2xl">
    <div id="chat-mensagens" aria-live="polite" class="flex-1 overflow-y-auto p-3 space-y-2 text-sm"></div>
    <form id="chat-form" class="flex gap-2 p-3 border-t border-[#4a3b32]/15">
      <label for="chat-texto" class="sr-only">Sua pergunta</label>
      <input id="chat-texto" maxlength="500" autocomplete="off" placeholder="Ex.: um clássico sobre ciúme" class="flex-1 min-w-0 rounded-lg border border-[#4a3b32]/20 bg-white dark:bg-stone-900 px-3 py-2 text-sm">
      <button class="bg-[#556b2f] text-white rounded-lg px-3 text-sm font-bold cursor-pointer">Enviar</button>
    </form>
  </section>`;
document.body.appendChild(painel);

const janela = painel.querySelector("#chat-janela");
const lista = painel.querySelector("#chat-mensagens");
const form = painel.querySelector("#chat-form");
const campo = painel.querySelector("#chat-texto");
const abrir = painel.querySelector("#chat-abrir");

// textContent: resposta do modelo nunca é interpretada como HTML
function escrever(texto, doCliente = false) {
  const p = document.createElement("p");
  p.className = `whitespace-pre-wrap rounded-xl px-3 py-2 ${doCliente ? "bg-[#556b2f] text-white ml-8" : "bg-[#f4efe6] dark:bg-stone-900 mr-8"}`;
  p.textContent = texto;
  lista.appendChild(p);
  lista.scrollTop = lista.scrollHeight;
  return p;
}

escrever("Olá! Sou o Bibli. Me conte que tipo de livro você procura.");

abrir.addEventListener("click", () => {
  const fechado = janela.classList.toggle("hidden");
  abrir.setAttribute("aria-expanded", String(!fechado));
  if (!fechado) campo.focus();
});

let ocupado = false;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const texto = campo.value.trim();
  if (!texto || ocupado) return;

  if (!(await getIdToken())) {
    const aviso = escrever("Para usar o chat, ");
    const link = document.createElement("a");
    link.href = "login.html";
    link.className = "underline font-bold";
    link.textContent = "entre na sua conta";
    aviso.appendChild(link);
    return;
  }

  ocupado = true;
  campo.value = "";
  escrever(texto, true);
  const espera = escrever("Procurando...");

  try {
    const mensagens = [...historico.slice(-8), { role: "user", text: texto }];
    const resposta = await apiFetch("/chat", {
      auth: true,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensagens }),
    });
    const dados = await resposta.json();
    if (!resposta.ok) throw new Error(dados.message);

    espera.textContent = dados.resposta;
    for (const livro of dados.livros || []) {
      const link = document.createElement("a");
      link.href = `produto.html?id=${encodeURIComponent(livro.id)}`;
      link.className = "block underline font-bold mt-1";
      link.textContent = `Ver ${livro.titulo}`;
      espera.appendChild(link);
    }
    historico.push({ role: "user", text: texto }, { role: "assistant", text: dados.resposta.slice(0, 3000) });
  } catch (erro) {
    console.error(erro);
    espera.textContent = "Não consegui responder agora. Tente de novo.";
  } finally {
    ocupado = false;
  }
});
