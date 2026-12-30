/*
 * Uma arma é marcada peça por peça: a arma, cada amplificação (upgrade) e cada attachment.
 * Uma unidade só está concluída quando todas as peças dela estão. "concluidos" guarda essas unidades completas;
 * "partes_feitas" guarda quantas de cada peça já foram feitas. Uma peça sem registro vale o mesmo que "concluidos".
 */
const ARMA = 'arma';

/** Quantas de cada peça estão feitas: { arma: 2, [id do upgrade]: 2, [itemId do attachment]: 1 }. */
function lerFeitos({ concluidos, partesFeitas, attachments, upgrades }) {
  const arma = partesFeitas[ARMA] ?? concluidos;
  return Object.fromEntries([
    [ARMA, arma],
    // Antes de serem marcados separados, os upgrades seguiam a arma.
    ...upgrades.map((u) => [u.id, partesFeitas[u.id] ?? arma]),
    ...attachments.map((a) => [String(a.itemId), partesFeitas[a.itemId] ?? concluidos]),
  ]);
}

/** Depois de trocar attachments ou upgrades: o que continua mantém a contagem; um novo só está feito no que já foi entregue. */
function trocarPecas(feitos, { attachments, upgrades }, entregue) {
  return Object.fromEntries([
    [ARMA, feitos[ARMA]],
    ...upgrades.map((u) => [u.id, feitos[u.id] ?? entregue]),
    ...attachments.map((a) => [String(a.itemId), feitos[a.itemId] ?? entregue]),
  ]);
}

/** Valores para gravar na linha: unidades completas e a contagem de cada peça. */
function paraGravar(feitos) {
  const quantidades = Object.values(feitos);
  return [Math.min(...quantidades), JSON.stringify(quantidades.length > 1 ? feitos : {})];
}

/**
 * Guarda em que dia as unidades ficaram completas. A soma de "fabricacoes" é sempre igual a "concluidos":
 * desmarcar tira dos registros mais novos, para corrigir um engano de hoje sem mexer no que foi feito antes.
 */
async function datarFabricacao(consultar, linhaId, antes, depois, dia) {
  if (depois > antes) {
    await consultar('INSERT INTO fabricacoes (ordem_item_id, quantidade, dia) VALUES ($1, $2, $3)', [linhaId, depois - antes, dia]);
    return;
  }
  let tirar = antes - depois;
  if (!tirar) return;
  const registros = await consultar('SELECT id, quantidade FROM fabricacoes WHERE ordem_item_id = $1 ORDER BY id DESC', [linhaId]);
  for (const { id, quantidade } of registros) {
    if (!tirar) return;
    if (quantidade <= tirar) await consultar('DELETE FROM fabricacoes WHERE id = $1', [id]);
    else await consultar('UPDATE fabricacoes SET quantidade = quantidade - $1 WHERE id = $2', [tirar, id]);
    tirar -= Math.min(quantidade, tirar);
  }
}

module.exports = { ARMA, lerFeitos, trocarPecas, paraGravar, datarFabricacao };
