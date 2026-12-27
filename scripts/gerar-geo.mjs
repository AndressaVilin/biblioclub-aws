// Gera o conteúdo GEO a partir do catálogo real (GET /products).
// Uso: node scripts/gerar-geo.mjs https://SEU-SITE.cloudfront.net
import { mkdir, writeFile, rm } from "node:fs/promises";

const site = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(site)) {
  console.error("Informe o endereço do site. Ex.: node scripts/gerar-geo.mjs https://abc.cloudfront.net");
  process.exit(1);
}

const raiz = new URL("../", import.meta.url);
const gravar = async (caminho, conteudo) => {
  const destino = new URL(caminho, raiz);
  await mkdir(new URL("./", destino), { recursive: true });
  await writeFile(destino, conteudo);
};
const lerJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
};

const config = await lerJson(`${site}/config.json`);
const api = config.apiUrl.replace(/\/+$/, "");
const produtos = await lerJson(`${api}/products`);
if (!Array.isArray(produtos) || produtos.length === 0) throw new Error("Catálogo vazio.");

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reais = (v) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const arquivo = (p) => `livros/${encodeURIComponent(p.id)}.html`;

// Só entram atributos que existem na ficha do produto
function jsonLd(p) {
  const url = `${site}/${arquivo(p)}`;
  return {
    "@context": "https://schema.org",
    "@type": ["Product", "Book"],
    name: p.titulo,
    sku: String(p.id),
    author: { "@type": "Person", name: p.autor },
    ...(p.imagem ? { image: new URL(p.imagem, `${site}/`).href } : {}),
    ...(p.sinopse ? { description: p.sinopse } : {}),
    ...(p.categoria ? { category: p.categoriaNome || p.categoria } : {}),
    ...(p.enriquecimento?.temas?.length
      ? { keywords: [...p.enriquecimento.temas, ...(p.enriquecimento.palavrasChave || [])].join(", ") }
      : {}),
    offers: {
      "@type": "Offer",
      url,
      price: Number(p.preco).toFixed(2),
      priceCurrency: "BRL",
      ...(Number.isInteger(p.estoque)
        ? { availability: `https://schema.org/${p.estoque > 0 ? "InStock" : "OutOfStock"}` }
        : {}),
    },
  };
}

const pagina = (titulo, descricao, corpo, extra = "") => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${extra}<style>body{font-family:sans-serif;max-width:640px;margin:2rem auto;padding:0 1rem;background:#fdfbf7;color:#4a3b32}img{max-width:220px}a{color:#556b2f}</style>
</head>
<body>
${corpo}
</body>
</html>
`;

await rm(new URL("src/livros/", raiz), { recursive: true, force: true });

for (const p of produtos) {
  const ld = jsonLd(p);
  const dados = JSON.stringify(ld, null, 2).replace(/</g, "\\u003c");
  const disponivel = !Number.isInteger(p.estoque) ? "" : p.estoque > 0 ? "Em estoque" : "Esgotado";

  await gravar(
    `src/${arquivo(p)}`,
    pagina(
      `${p.titulo}, de ${p.autor} | BiblioClub`,
      String(p.sinopse || `${p.titulo}, de ${p.autor}`).slice(0, 160),
      `<p><a href="../index.html">BiblioClub</a> / <a href="index.html">Catálogo</a></p>
<h1>${esc(p.titulo)}</h1>
<p>Autor: ${esc(p.autor)}<br>Categoria: ${esc(p.categoriaNome || p.categoria)}</p>
${ld.image ? `<img src="${esc(ld.image)}" alt="Capa do livro ${esc(p.titulo)}">` : ""}
<p><strong>${reais(p.preco)}</strong> ${disponivel}</p>
${p.enriquecimento?.temas?.length ? `<p>Temas: ${esc(p.enriquecimento.temas.join(", "))}</p>` : ""}
<h2>Sinopse</h2>
<p>${esc(p.sinopse)}</p>
<p><a href="../produto.html?id=${encodeURIComponent(p.id)}">Comprar na loja</a></p>`,
      `<link rel="canonical" href="${esc(ld.offers.url)}">\n<script type="application/ld+json">\n${dados}\n</script>\n`
    )
  );
}

await gravar(
  "src/livros/index.html",
  pagina(
    "Catálogo de livros | BiblioClub",
    "Todos os livros à venda na BiblioClub, com autor e preço.",
    `<p><a href="../index.html">BiblioClub</a></p>
<h1>Catálogo de livros</h1>
<ul>
${produtos.map((p) => `<li><a href="${encodeURIComponent(p.id)}.html">${esc(p.titulo)}</a>, de ${esc(p.autor)}: ${reais(p.preco)}</li>`).join("\n")}
</ul>`
  )
);

// Entram os buscadores e assistentes que citam a loja; ficam fora os coletores de treino
const privadas = ["/carrinho.html", "/checkout.html", "/sucesso.html", "/login.html", "/meus-pedidos.html", "/acompanhamento.html"]
  .map((c) => `Disallow: ${c}`)
  .join("\n");
const agentes = (lista) => lista.map((a) => `User-agent: ${a}`).join("\n");

await gravar(
  "src/robots.txt",
  `# Busca e assistentes que respondem ao usuário: liberados
${agentes(["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "*"])}
${privadas}
Allow: /

# Coleta para treino de modelos: bloqueada
${agentes(["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"])}
Disallow: /

Sitemap: ${site}/sitemap.xml
`
);

await gravar(
  "src/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[`${site}/`, `${site}/livros/index.html`, ...produtos.map((p) => `${site}/${arquivo(p)}`)]
  .map((u) => `  <url><loc>${esc(u)}</loc></url>`)
  .join("\n")}
</urlset>
`
);

await gravar(
  "src/llms.txt",
  `# BiblioClub

> Livraria online. Preços em reais (BRL). Frete grátis a partir de R$ 150,00; abaixo disso, R$ 15,00. Projeto de estudo: o pagamento é demonstrativo.

## Catálogo

${produtos.map((p) => `- [${p.titulo}](${site}/${arquivo(p)}): ${p.autor}, ${reais(p.preco)}`).join("\n")}

## Dados

- [Catálogo em JSON](${api}/products)
- [Perfil UCP](${site}/.well-known/ucp)
`
);

// Perfil de descoberta. Não declara capacidades dev.ucp.* porque a API
// não segue os formatos de requisição e resposta do UCP.
await gravar(
  "src/.well-known/ucp",
  JSON.stringify(
    {
      ucp: {
        version: "2026-04-08",
        services: {
          "dev.ucp.shopping": [
            {
              version: "2026-04-08",
              spec: "https://ucp.dev/2026-04-08/specification/overview",
              transport: "rest",
              endpoint: api,
              schema: "https://ucp.dev/2026-04-08/services/shopping/rest.openapi.json",
            },
          ],
        },
        capabilities: {},
      },
      biblioclub_endpoints: [
        { method: "GET", path: "/products", auth: false, descricao: "Catálogo" },
        { method: "GET", path: "/search?q=", auth: false, descricao: "Busca semântica" },
        { method: "POST", path: "/orders", auth: true, descricao: "Criar pedido" },
        { method: "GET", path: "/orders/{orderId}", auth: true, descricao: "Consultar pedido" },
      ],
    },
    null,
    2
  ) + "\n"
);

console.log(`${produtos.length} páginas geradas.`);
