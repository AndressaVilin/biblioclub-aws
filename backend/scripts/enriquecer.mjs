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
{"origemAutor": "país", "temas": ["..."], "palavrasChave": ["..."], "publicoIndicado": "...", "descricaoCurta": "..."}

Regras:
- Escreva em português do Brasil.
- temas: de 3 a 5. palavrasChave: de 5 a 8, como um cliente digitaria na busca.
- descricaoCurta: uma frase de até 160 caracteres, sem adjetivos vazios e sem revelar o final.
- Use a ficha e apenas fatos amplamente conhecidos sobre a obra. Na dúvida, use "" ou [].
- Não informe preço, estoque, editora, ano, páginas ou ISBN.`;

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
      inferenceConfig: { maxTokens: 600, temperature: 0.2 },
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
        fichas.push({ id: p.id, titulo: p.titulo, enriquecimento: await gerarFicha(bedrock, p) });
        console.log(`ok: ${p.titulo}`);
      } catch (erro) {
        console.error(`FALHOU: ${p.titulo}: ${erro.message}`);
      }
    }
    // "wx": não sobrescreve um arquivo que você já revisou
    await writeFile(ARQUIVO, JSON.stringify(fichas, null, 2), { flag: "wx" });
    console.log(`\n${fichas.length} fichas em backend/enriquecimento.json. Revise antes de publicar.`);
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
