
// js/modules/config.js
// Lê o config.json gerado pelo CDK no deploy (URL da API e dados do Cognito).
// Nenhum endereço fica escrito no código do front-end. Para testar localmente,
// copie src/config.example.json para src/config.json e preencha com os
// outputs do deploy.

let configPromise = null;

export function validarConfig(cfg) {
  if (!cfg || typeof cfg !== "object" || !cfg.apiUrl) {
    throw new Error(
      "Configuração ausente: o arquivo config.json não existe ou não tem apiUrl. " +
        "Ele é gerado pelo deploy do CDK. Para testes locais, copie " +
        "config.example.json para config.json e preencha os valores."
    );
  }

  return {
    apiUrl: String(cfg.apiUrl).replace(/\/+$/, ""),
    region: cfg.region || null,
    clientId: cfg.clientId || null,
  };
}

export function loadConfig() {
  if (!configPromise) {
    configPromise = fetch("config.json", { cache: "no-store" })
      .then((resposta) => {
        if (!resposta.ok) throw new Error(`config.json: HTTP ${resposta.status}`);
        return resposta.json();
      })
      .then(validarConfig)
      .catch((erro) => {
        // Permite nova tentativa em vez de guardar a falha para sempre
        configPromise = null;
        console.error(erro);
        throw erro;
      });
  }

  return configPromise;
}
