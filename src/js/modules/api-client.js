// js/modules/api-client.js
// Chamadas ao API Gateway. Com { auth: true }, envia o ID token do Cognito.

import { loadConfig } from "./config.js";
import { getIdToken, limparSessao, irParaLogin } from "./auth.js";

export async function apiFetch(caminho, { auth = false, ...opcoes } = {}) {
  const cfg = await loadConfig();
  const headers = new Headers(opcoes.headers || {});

  if (auth) {
    const token = await getIdToken();

    if (!token) {
      irParaLogin();
      throw new Error("Faça login para continuar.");
    }

    headers.set("Authorization", token);
  }

  const resposta = await fetch(`${cfg.apiUrl}${caminho}`, {
    ...opcoes,
    headers,
  });

  // Token recusado (expirado ou revogado): volta para o login.
  if (auth && resposta.status === 401) {
    limparSessao();
    irParaLogin();
    throw new Error("Sua sessão expirou. Faça login novamente.");
  }

  return resposta;
}
