"use strict";

// Etapa leve do workflow: diz se há vídeo para publicar agora. Não publica nada.
const fs = require("fs");
const path = require("path");
const { escolherEditorial } = require("./fila-editorial");

const ler = (arquivo) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", arquivo), "utf8"));
const tipo = process.env.PUBLICACAO_TIPO || "editorial";
let publicar = true;
if (tipo === "editorial") {
  const plano = escolherEditorial(
    ler("src/content/fila-editorial.json"),
    ler("controle/estado-publicacao.json"),
    ler("config/regras-publicacao.json"),
  );
  publicar = plano.tipo === "editorial";
  console.log(publicar ? `Próximo vídeo: ${plano.codigo}` : `Nada a publicar agora: ${plano.motivo}`);
}
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `publicar=${publicar}\n`);
