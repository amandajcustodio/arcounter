/*
 * Uma arma com attachments é marcada peça por peça: a arma (com os upgrades dela) e cada attachment.
 * Uma unidade só está concluída quando todas as peças dela estão. "concluidos" guarda essas unidades completas;
 * "partes_feitas" guarda quantas de cada peça já foram feitas. Uma peça sem registro vale o mesmo que "concluidos".
 */
const ARMA = 'arma';

/** Quantas de cada peça estão feitas: { arma: 2, [itemId do attachment]: 1 }. */
function lerFeitos({ concluidos, partesFeitas, attachments }) {
  const chaves = [ARMA, ...attachments.map((a) => String(a.itemId))];
  return Object.fromEntries(chaves.map((c) => [c, partesFeitas[c] ?? concluidos]));
}

/** Depois de trocar attachments: o que continua mantém a contagem; um novo só está feito no que já foi entregue. */
function trocarAttachments(feitos, attachments, entregue) {
  return Object.fromEntries([
    [ARMA, feitos[ARMA]],
    ...attachments.map((a) => [String(a.itemId), feitos[a.itemId] ?? entregue]),
  ]);
}

/** Valores para gravar na linha: unidades completas e a contagem de cada peça. */
function paraGravar(feitos) {
  const quantidades = Object.values(feitos);
  return [Math.min(...quantidades), JSON.stringify(quantidades.length > 1 ? feitos : {})];
}

module.exports = { ARMA, lerFeitos, trocarAttachments, paraGravar };
