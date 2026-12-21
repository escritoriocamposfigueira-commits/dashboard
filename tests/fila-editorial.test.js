"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { escolherEditorial, motivoBloqueio } = require("../scripts/fila-editorial");
const { resolverVideoCaptacao } = require("../scripts/publicar-servidor");

const ROOT = path.resolve(__dirname, "..");
const ler = (a) => JSON.parse(fs.readFileSync(path.join(ROOT, a), "utf8"));
const regras = { hora_inicio_brt: 11, hora_fim_brt: 21, maximo_videos_por_dia: 1, maximo_imoveis_por_semana: 2, exigir_aprovacao: true };
const item = (id, extra = {}) => ({
  id, finalidade: "ensino", aprovado: true, arquivo_video: `public/${id}.mp4`, url_video: `https://x.com/${id}.mp4`,
  titulo_youtube: `Título ${id}`, legenda: `Legenda ${id}`, descricao_youtube: `Descrição ${id}`, ...extra,
});
const saiu = (data, extra = {}) => ({ codigo: "x", data, ig_reel: "✅ 1", ...extra });
const terca15h = new Date("2026-12-22T18:00:00Z");

test("sem aprovação nada é publicado", () => {
  const plano = escolherEditorial([item("a", { aprovado: false })], {}, regras, terca15h);
  assert.equal(plano.tipo, "noop");
  assert.match(plano.motivo, /aguardando aprovação/);
});

test("nunca publica de madrugada, mesmo com execução atrasada", () => {
  for (const hora of ["03:00", "08:00", "13:59"]) {
    assert.equal(escolherEditorial([item("a")], {}, regras, new Date(`2026-12-22T${hora}:00Z`)).tipo, "noop");
  }
  assert.equal(escolherEditorial([item("a")], {}, regras, new Date("2026-12-23T00:00:00Z")).tipo, "noop");
  assert.equal(escolherEditorial([item("a")], {}, regras, new Date("2026-12-22T14:00:00Z")).codigo, "a");
});

test("um vídeo por dia, contado no dia de Brasília", () => {
  const estado = { publicados: [saiu("2026-12-22T14:10:00Z")] };
  assert.equal(escolherEditorial([item("a")], estado, regras, terca15h).tipo, "noop");
  const ontemNoite = { publicados: [saiu("2026-12-22T01:00:00Z")] };
  assert.equal(escolherEditorial([item("a")], ontemNoite, regras, terca15h).codigo, "a");
});

test("arquivo, título ou legenda repetidos são bloqueados", () => {
  const novo = item("b");
  const ontem = "2026-12-01T18:00:00Z";
  assert.match(motivoBloqueio(novo, { publicados: [saiu(ontem, { arquivo_video: novo.arquivo_video })] }, regras), /vídeo já/);
  assert.match(motivoBloqueio(novo, { publicados: [saiu(ontem, { titulo: "TITULO  b!" })] }, regras), /título já/);
  assert.match(motivoBloqueio(novo, { publicados: [saiu(ontem, { legenda: "legenda b #mogi" })] }, regras), /legenda já/);
  assert.equal(motivoBloqueio(novo, { publicados: [] }, regras), null);
});

test("no máximo dois imóveis por semana; o ensino passa na frente", () => {
  const estado = { publicados: [
    saiu("2026-12-21T18:00:00Z", { finalidade_video: "venda" }),
    saiu("2026-12-22T18:00:00Z", { finalidade_video: "locacao" }),
  ] };
  const fila = [item("casa", { finalidade: "venda" }), item("dica")];
  assert.equal(escolherEditorial(fila, estado, regras, new Date("2026-12-23T18:00:00Z")).codigo, "dica");
  assert.equal(escolherEditorial(fila, estado, regras, new Date("2026-12-28T18:00:00Z")).codigo, "casa");
});

test("publicação incompleta retoma o mesmo vídeo", () => {
  const estado = { retryPublicacao: { codigo: "b", tipo: "editorial" }, publicados: [] };
  assert.equal(escolherEditorial([item("a"), item("b")], estado, regras, terca15h).codigo, "b");
});

test("fila real: campos completos, vídeo existente, sem repetição e CRECI em toda legenda", () => {
  const fila = ler("src/content/fila-editorial.json");
  const estado = ler("controle/estado-publicacao.json");
  const reais = ler("config/regras-publicacao.json");
  for (const campo of ["id", "arquivo_video", "titulo_youtube", "legenda"]) {
    assert.equal(new Set(fila.map((i) => i[campo])).size, fila.length, campo);
  }
  for (const i of fila) {
    assert.ok(i.titulo_youtube.length <= 100, i.id);
    assert.match(i.legenda, /CRECI 043\.649-J/);
    assert.ok(resolverVideoCaptacao(ROOT, i).videoPath);
    const publicado = estado.publicados.some((p) => p.codigo === i.id);
    if (!publicado) assert.equal(motivoBloqueio({ ...i, aprovado: true }, estado, reais), null, i.id);
  }
});
