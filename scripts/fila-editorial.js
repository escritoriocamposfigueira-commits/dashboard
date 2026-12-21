"use strict";

// Regras de publicação aprovadas pelo Henrique em 21/12/2026.
// Funções puras: recebem estado, fila e regras, e não alteram nada.

const FUSO_BRT_MS = 3 * 3600 * 1000;

function dataBrt(data) {
  return new Date(new Date(data).getTime() - FUSO_BRT_MS);
}

function diaBrt(data) {
  return dataBrt(data).toISOString().slice(0, 10);
}

function segundaDaSemana(data) {
  const d = dataBrt(data);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function teveSucesso(registro) {
  return Object.values(registro || {}).some((v) => typeof v === "string" && v.startsWith("✅"));
}

function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/#\w+/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

function ehImovel(registro) {
  return ["venda", "locacao"].includes(registro?.finalidade_video || registro?.finalidade);
}

// Devolve o motivo do bloqueio, ou null quando o item pode ir ao ar.
function motivoBloqueio(item, estado, regras) {
  if (regras.exigir_aprovacao && item.aprovado !== true) return "aguardando aprovação";
  for (const campo of ["id", "finalidade", "arquivo_video", "url_video", "legenda", "titulo_youtube", "descricao_youtube"]) {
    if (!String(item[campo] || "").trim()) return `campo obrigatório ausente: ${campo}`;
  }
  const publicados = (estado.publicados || []).filter(teveSucesso);
  if (publicados.some((p) => p.arquivo_video === item.arquivo_video)) return "vídeo já publicado";
  const titulo = normalizarTexto(item.titulo_youtube);
  if (publicados.some((p) => p.titulo && normalizarTexto(p.titulo) === titulo)) return "título já publicado";
  const legenda = normalizarTexto(item.legenda);
  if (publicados.some((p) => p.legenda && normalizarTexto(p.legenda) === legenda)) return "legenda já publicada";
  return null;
}

function escolherEditorial(fila, estado, regras, agora = new Date()) {
  const noop = (motivo) => ({ codigo: null, tipo: "noop", motivo });
  const hora = dataBrt(agora).getUTCHours();
  if (hora < regras.hora_inicio_brt || hora >= regras.hora_fim_brt) {
    return noop(`fora do horário (${regras.hora_inicio_brt}h às ${regras.hora_fim_brt}h)`);
  }

  // Publicação incompleta continua com o mesmo vídeo, só nos canais que faltam.
  const pendente = estado.retryPublicacao;
  if (pendente?.tipo === "editorial") {
    const item = fila.find((i) => i.id === pendente.codigo);
    if (item && !(regras.exigir_aprovacao && item.aprovado !== true)) {
      return { codigo: item.id, tipo: "editorial", item, vendaIdx: null };
    }
  }

  const publicados = (estado.publicados || []).filter(teveSucesso);
  const hoje = diaBrt(agora);
  if (publicados.filter((p) => diaBrt(p.data) === hoje).length >= regras.maximo_videos_por_dia) {
    return noop("limite de vídeos do dia já atingido");
  }
  const semana = segundaDaSemana(agora);
  const imoveisNaSemana = publicados.filter((p) => ehImovel(p) && segundaDaSemana(p.data) === semana).length;

  const motivos = [];
  for (const item of fila) {
    const motivo = motivoBloqueio(item, estado, regras)
      || (ehImovel(item) && imoveisNaSemana >= regras.maximo_imoveis_por_semana ? "limite semanal de imóveis" : null);
    if (!motivo) return { codigo: item.id, tipo: "editorial", item, vendaIdx: null };
    motivos.push(`${item.id}: ${motivo}`);
  }
  return noop(`nenhum vídeo novo liberado (${motivos.join("; ") || "fila vazia"})`);
}

module.exports = { diaBrt, escolherEditorial, motivoBloqueio, normalizarTexto, segundaDaSemana };
