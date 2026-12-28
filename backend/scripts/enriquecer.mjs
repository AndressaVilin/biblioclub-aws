// Enriquecimento do catálogo com Amazon Bedrock, com revisão humana no meio.
//   node scripts/enriquecer.mjs gerar      cria backend/enriquecimento.json
//   (abra o arquivo, confira e corrija)
//   node scripts/enriquecer.mjs publicar   grava no DynamoDB
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  BedrockRuntimeClient,
  ConverseCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const REGIAO = "us-east-1";
const TABELA = "BiblioclubProducts";
const MODELO = "us.amazon.nova-2-lite-v1:0";
const ARQUIVO = new URL("../enriquecimento.json", import.meta.url);

export const PROMPT = `Você enriquece o catálogo de uma livraria. Receberá a ficha de um livro.
Responda somente com um objeto JSON, sem texto antes ou depois, neste formato:
{"origemAutor": "país (gentílicos)", "temas": ["..."], "palavrasChave": ["..."], "publicoIndicado": "...", "descricaoCurta": "..."}

Regras:
- Escreva em português do Brasil.
- origemAutor: país de origem do autor, seguido dos gentílicos entre parênteses. Exemplo: "Reino Unido (britânico, inglês)".
- temas: de 3 a 5 assuntos centrais DESTA obra, específicos e presentes na sinopse ou na obra. Não use termos genéricos como "sociedade", "vida", "cultura", "humanidade" ou "reflexão" sozinhos.
- palavrasChave: de 5 a 8, como um cliente digitaria na busca (nomes de personagens, lugares, subgênero, tema). Não repita os temas.
- Cada tema e palavra-chave precisa ter relação direta com este livro. Se não tiver certeza, deixe de fora. Nunca invente.
- descricaoCurta: uma frase de até 160 caracteres, sem adjetivos vazios e sem revelar o final.
- Use a ficha e apenas fatos amplamente conhecidos sobre a obra. Na dúvida, use "" ou [].
- Não informe preço, estoque, editora, ano, páginas ou ISBN.

Exemplo de ficha: {"titulo": "O Alienista", "autor": "Machado de Assis", "categoria": "Romance", "sinopse": "Um médico funda um hospício e passa a internar a cidade inteira."}
Exemplo de resposta: {"origemAutor": "Brasil (brasileiro)", "temas": ["loucura", "ciência e poder", "sátira social"], "palavrasChave": ["Itaguaí", "Simão Bacamarte", "hospício", "clássico brasileiro", "realismo"], "publicoIndicado": "leitores de clássicos e estudantes de literatura", "descricaoCurta": "Um médico transforma Itaguaí em hospício e acaba questionando quem é são."}`;

// Aceita só os campos esperados, nos tipos esperados
export function validar(dados) {
  const texto = (v) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
  const lista = (v) =>
    Array.isArray(v) ? v.map(texto).filter(Boolean).slice(0, 8) : [];
  return {
    origemAutor: texto(dados?.origemAutor),
    temas: lista(dados?.temas),
    palavrasChave: lista(dados?.palavrasChave),
    publicoIndicado: texto(dados?.publicoIndicado),
    descricaoCurta: texto(dados?.descricaoCurta),
  };
}

// Termos que não ajudam a busca: sozinhos servem para qualquer livro.
const GENERICOS = new Set([
  "sociedade", "cultura", "civilização", "vida", "humanidade", "reflexão",
  "clássico", "ficção", "romance", "futuro", "livros", "história", "relacionamentos",
]);

const semAcento = (s) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Aponta itens que merecem conferência humana. Não bloqueia nada: o resultado vai
// para o campo "revisar" do JSON e é ignorado na hora de publicar.
//  - termo genérico sozinho ("sociedade", "cultura"...)
//  - tema sem nenhuma palavra em comum com título, autor, categoria ou sinopse
//    (compara o começo das palavras, então "física" casa com "físicos")
export function avisos(ficha, p) {
  const base = semAcento([p.titulo, p.autor, p.categoriaNome || p.categoria, p.sinopse].join(" "));
  const raizes = new Set(base.split(/[^a-z0-9]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 5)));
  const saida = [];
  for (const t of ficha.temas) {
    if (GENERICOS.has(semAcento(t))) saida.push(`tema genérico: "${t}"`);
    else if (!semAcento(t).split(/[^a-z0-9]+/).some((w) => w.length >= 4 && raizes.has(w.slice(0, 5))))
      saida.push(`tema sem relação com a sinopse: "${t}"`);
  }
  for (const k of ficha.palavrasChave) {
    if (GENERICOS.has(semAcento(k))) saida.push(`palavra-chave genérica: "${k}"`);
  }
  if (!/\(.+\)/.test(ficha.origemAutor)) saida.push("origemAutor sem gentílico, ex.: \"Reino Unido (britânico, inglês)\"");
  return saida;
}

export async function gerarFicha(bedrock, p) {
  const r = await bedrock.send(
    new ConverseCommand({
      modelId: MODELO,
      system: [{ text: PROMPT }],
      messages: [
        {
          role: "user",
          content: [
            {
              text: JSON.stringify({
                titulo: p.titulo,
                autor: p.autor,
                categoria: p.categoriaNome || p.categoria,
                sinopse: p.sinopse,
              }),
            },
          ],
        },
      ],
      inferenceConfig: { maxTokens: 600, temperature: 0 },
    })
  );
  const saida = r.output.message.content.map((c) => c.text || "").join("");
  const json = saida.slice(saida.indexOf("{"), saida.lastIndexOf("}") + 1);
  return validar(JSON.parse(json));
}

async function principal(acao) {
  const banco = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGIAO }));

  if (acao === "gerar") {
    const bedrock = new BedrockRuntimeClient({ region: REGIAO });
    const produtos = [];
    let ExclusiveStartKey;
    do {
      const r = await banco.send(new ScanCommand({ TableName: TABELA, ExclusiveStartKey }));
      produtos.push(...r.Items);
      ExclusiveStartKey = r.LastEvaluatedKey;
    } while (ExclusiveStartKey);

    const fichas = [];
    for (const p of produtos) {
      try {
        const enriquecimento = await gerarFicha(bedrock, p);
        const revisar = avisos(enriquecimento, p);
        fichas.push({ id: p.id, titulo: p.titulo, enriquecimento, ...(revisar.length ? { revisar } : {}) });
        console.log(`ok: ${p.titulo}${revisar.length ? `  (conferir: ${revisar.length})` : ""}`);
      } catch (erro) {
        console.error(`FALHOU: ${p.titulo}: ${erro.message}`);
      }
    }
    // "wx": não sobrescreve um arquivo que você já revisou
    await writeFile(ARQUIVO, JSON.stringify(fichas, null, 2), { flag: "wx" });
    console.log(`\n${fichas.length} fichas em backend/enriquecimento.json. Revise antes de publicar.`);
    console.log("Itens com o campo \"revisar\" têm algo suspeito: corrija e apague o campo.");
  } else if (acao === "publicar") {
    const fichas = JSON.parse(await readFile(ARQUIVO, "utf-8"));
    for (const f of fichas) {
      await banco.send(
        new UpdateCommand({
          TableName: TABELA,
          Key: { id: f.id },
          UpdateExpression: "SET enriquecimento = :e",
          ConditionExpression: "attribute_exists(id)",
          ExpressionAttributeValues: { ":e": validar(f.enriquecimento) },
        })
      );
      console.log(`gravado: ${f.titulo}`);
    }
  } else {
    console.error("Use: node scripts/enriquecer.mjs gerar | publicar");
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await principal(process.argv[2]);
}
