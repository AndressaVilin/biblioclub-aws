// js/modules/auth.js
// Autenticação com o Amazon Cognito, usando as páginas do próprio site.
// Entrar, criar conta, confirmar e-mail e recuperar senha chamam a API do
// Cognito (cognito-idp) direto do navegador. O fluxo de login é USER_PASSWORD_AUTH.
// O ID token resultante é enviado ao API Gateway.

import { loadConfig } from "./config.js";

const CHAVE_SESSAO = "biblioclub_auth";

// ---------- armazenamento (com fallback em memória) ----------

let sessaoEmMemoria = null;

function lerSessao() {
  try {
    const bruto = localStorage.getItem(CHAVE_SESSAO);
    return bruto ? JSON.parse(bruto) : sessaoEmMemoria;
  } catch {
    return sessaoEmMemoria;
  }
}

function gravarSessao(sessao) {
  sessaoEmMemoria = sessao;

  try {
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
  } catch {
    // Sem localStorage: a sessão vale só até recarregar a página.
  }
}

export function limparSessao() {
  sessaoEmMemoria = null;

  try {
    localStorage.removeItem(CHAVE_SESSAO);
  } catch {
    // Ignora.
  }
}

export function lerClaims(token) {
  try {
    const parte = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(parte), (c) => c.charCodeAt(0));

    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

// ---------- chamadas ao Cognito ----------

export class ErroAuth extends Error {
  constructor(mensagem, codigo) {
    super(mensagem);
    this.codigo = codigo;
  }
}

const MENSAGEM_SENHA =
  "A senha precisa ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número.";

const MENSAGENS = {
  NotAuthorizedException: "E-mail ou senha incorretos.",
  UserNotFoundException: "E-mail ou senha incorretos.",
  UserNotConfirmedException: "Confirme seu e-mail para entrar.",
  UsernameExistsException:
    "Já existe uma conta com este e-mail. Entre ou recupere a senha.",
  InvalidPasswordException: MENSAGEM_SENHA,
  CodeMismatchException: "Código incorreto. Confira o e-mail e tente novamente.",
  ExpiredCodeException: "O código expirou. Peça um novo código.",
  LimitExceededException:
    "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  TooManyRequestsException:
    "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  TooManyFailedAttemptsException:
    "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  PasswordResetRequiredException:
    'É necessário redefinir a senha. Use "Esqueci minha senha".',
  CodeDeliveryFailureException:
    "Não foi possível enviar o e-mail com o código. Tente novamente.",
};

function traduzir(codigo, original) {
  if (MENSAGENS[codigo]) return MENSAGENS[codigo];

  if (/password/i.test(original || "")) return MENSAGEM_SENHA;

  return "Não foi possível concluir a operação. Confira os dados e tente novamente.";
}

async function chamarCognito(acao, corpo) {
  const cfg = await loadConfig();

  if (!cfg.clientId || !cfg.region) {
    throw new ErroAuth(
      "Login indisponível: configuração do Cognito não encontrada.",
      "SemConfig"
    );
  }

  let resposta;

  try {
    resposta = await fetch(`https://cognito-idp.${cfg.region}.amazonaws.com/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": `AWSCognitoIdentityProviderService.${acao}`,
      },
      body: JSON.stringify({ ClientId: cfg.clientId, ...corpo }),
    });
  } catch {
    throw new ErroAuth(
      "Não foi possível conectar. Verifique sua internet e tente novamente.",
      "Rede"
    );
  }

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    const codigo = String(dados.__type || "").split("#").pop();

    throw new ErroAuth(traduzir(codigo, dados.message), codigo);
  }

  return dados;
}

function normalizarEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function guardarTokens(resultado, refreshAtual) {
  gravarSessao({
    idToken: resultado.IdToken,
    refreshToken: resultado.RefreshToken || refreshAtual,
    expiraEm: Date.now() + Number(resultado.ExpiresIn || 3600) * 1000,
  });
}

// ---------- operações das páginas de login ----------

export async function signIn(email, senha) {
  const resposta = await chamarCognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: normalizarEmail(email), PASSWORD: senha },
  });

  if (!resposta.AuthenticationResult) {
    throw new ErroAuth(
      "Não foi possível concluir o login. Tente recuperar a senha.",
      "Desafio"
    );
  }

  guardarTokens(resposta.AuthenticationResult);
}

export async function signUp({ nome, email, senha }) {
  const resposta = await chamarCognito("SignUp", {
    Username: normalizarEmail(email),
    Password: senha,
    UserAttributes: [
      { Name: "email", Value: normalizarEmail(email) },
      { Name: "name", Value: String(nome).trim() },
    ],
  });

  return {
    confirmado: Boolean(resposta.UserConfirmed),
    destino: resposta.CodeDeliveryDetails?.Destination || "",
  };
}

export async function confirmSignUp(email, codigo) {
  await chamarCognito("ConfirmSignUp", {
    Username: normalizarEmail(email),
    ConfirmationCode: String(codigo).trim(),
  });
}

export async function reenviarCodigo(email) {
  const resposta = await chamarCognito("ResendConfirmationCode", {
    Username: normalizarEmail(email),
  });

  return resposta.CodeDeliveryDetails?.Destination || "";
}

export async function esqueciSenha(email) {
  const resposta = await chamarCognito("ForgotPassword", {
    Username: normalizarEmail(email),
  });

  return resposta.CodeDeliveryDetails?.Destination || "";
}

export async function redefinirSenha(email, codigo, novaSenha) {
  await chamarCognito("ConfirmForgotPassword", {
    Username: normalizarEmail(email),
    ConfirmationCode: String(codigo).trim(),
    Password: novaSenha,
  });
}

// ---------- sessão ----------

// Devolve um ID token válido (renova com o refresh token, se preciso).
export async function getIdToken() {
  const sessao = lerSessao();

  if (!sessao?.idToken) return null;

  if (sessao.expiraEm - Date.now() > 60 * 1000) {
    return sessao.idToken;
  }

  if (!sessao.refreshToken) {
    limparSessao();
    return null;
  }

  try {
    const resposta = await chamarCognito("InitiateAuth", {
      AuthFlow: "REFRESH_TOKEN_AUTH",
      AuthParameters: { REFRESH_TOKEN: sessao.refreshToken },
    });

    guardarTokens(resposta.AuthenticationResult, sessao.refreshToken);

    return resposta.AuthenticationResult.IdToken;
  } catch (erro) {
    console.warn("Não foi possível renovar a sessão:", erro);

    // Falha de rede não derruba a sessão. Só descarta se o Cognito recusou.
    if (erro.codigo !== "Rede") limparSessao();

    return null;
  }
}

// Dados do usuário logado, lidos do token guardado (sem chamar a rede).
export function getUser() {
  const sessao = lerSessao();
  const claims = sessao?.idToken ? lerClaims(sessao.idToken) : null;

  if (!claims?.sub) return null;

  const grupos = Array.isArray(claims["cognito:groups"])
    ? claims["cognito:groups"]
    : [];

  return {
    userId: claims.sub,
    email: claims.email || "",
    nome: claims.name || claims.email || "",
    ehAdmin: grupos.includes("admin"),
  };
}

export async function logout() {
  const sessao = lerSessao();

  limparSessao();

  // Invalida o refresh token no Cognito. Se falhar, o logout local já valeu.
  if (sessao?.refreshToken) {
    try {
      await chamarCognito("RevokeToken", { Token: sessao.refreshToken });
    } catch (erro) {
      console.warn("Não foi possível revogar o token:", erro);
    }
  }

  window.location.assign("index.html");
}

// ---------- navegação para o login ----------

// Aceita só páginas do próprio site, para evitar redirecionamento externo.
export function destinoSeguro(destino) {
  return /^[a-z0-9-]+\.html(\?[^#\s]*)?$/i.test(destino || "")
    ? destino
    : "index.html";
}

export function paginaAtual() {
  const pagina = window.location.pathname.split("/").pop() || "index.html";

  return destinoSeguro(`${pagina}${window.location.search}`);
}

export function urlDoLogin({ cadastro = false, voltarPara } = {}) {
  const parametros = new URLSearchParams({
    voltar: destinoSeguro(voltarPara ?? paginaAtual()),
  });

  if (cadastro) parametros.set("modo", "cadastro");

  return `login.html?${parametros}`;
}

export function irParaLogin(opcoes) {
  window.location.assign(urlDoLogin(opcoes));
}

// Garante usuário logado. Sem sessão válida, leva para a página de login
// (que explica o motivo e devolve o usuário para cá) e retorna null.
export async function requireLogin() {
  if (await getIdToken()) {
    return getUser();
  }

  irParaLogin();

  return null;
}
