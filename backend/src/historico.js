/*
 * O que aconteceu com os itens de cada ordem, na sequência. É só um registro: nenhum número da ordem é calculado a partir dele.
 * O nome do item vai no próprio texto, para o histórico continuar legível depois que o item sai da ordem.
 */

/** Cliques seguidos em − e + dentro deste tempo viram uma linha só. */
const JUNTAR_MS = 10 * 60 * 1000;

const ROTULO_STATUS = { pendente: 'Pendente', em_andamento: 'Em andamento', pausada: 'Pausada', concluida: 'Concluída', cancelada: 'Cancelada' };

const registrar = (consultar, ordemId, tipo, texto, { linhaId = null, parte = null, de = null } = {}) =>
  consultar('INSERT INTO historico (ordem_id, tipo, texto, linha_id, parte, de, em) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    ordemId, tipo, texto, linhaId, parte, de, new Date().toISOString(),
  ]);

/** O nome da arma ou, para uma peça dela, o da peça com o da arma. */
function nomeDaPeca(linha, parte) {
  const peca = linha.attachments.find((a) => String(a.itemId) === parte) ?? linha.upgrades.find((u) => u.id === parte);
  return peca ? `${peca.nome} (${linha.nome})` : linha.nome;
}

/** "parte" é "arma" (o próprio item) ou o id de um attachment ou upgrade. */
async function registrarFabricacao(consultar, linha, parte, antes, depois) {
  if (antes === depois) return;
  const nome = nomeDaPeca(linha, parte);
  const texto = (de) => `Fabricados de ${nome}: ${de} → ${depois}, de ${linha.quantidade}`;
  // Outra ação no mesmo item encerra a sequência de cliques; a marcação de outra peça, não.
  const [ultimo] = await consultar(
    `SELECT id, tipo, de, em FROM historico WHERE linha_id = $1 AND (tipo <> 'fabricacao' OR parte = $2) ORDER BY id DESC LIMIT 1`,
    [linha.id, parte],
  );
  const continua = ultimo?.tipo === 'fabricacao' && Date.now() - Date.parse(ultimo.em) < JUNTAR_MS;
  if (!continua) {
    await registrar(consultar, linha.ordemId, 'fabricacao', texto(antes), { linhaId: linha.id, parte, de: antes });
  } else if (ultimo.de === depois) {
    // Voltou ao que era: não houve mudança para contar.
    await consultar('DELETE FROM historico WHERE id = $1', [ultimo.id]);
  } else {
    await consultar('UPDATE historico SET texto = $1, em = $2 WHERE id = $3', [texto(ultimo.de), new Date().toISOString(), ultimo.id]);
  }
}

/** O que mudou em um item da ordem, comparando a linha antes e depois. */
function descreverEdicao(antes, depois) {
  const chaves = (l) => JSON.stringify([l.attachments.map((a) => a.itemId).sort(), l.upgrades.map((u) => u.id).sort()]);
  const valor = (l) => [...l.attachments, ...l.upgrades].reduce((soma, x) => soma + x.valor, l.valorBase).toFixed(2);
  const configuracao = chaves(antes) !== chaves(depois);
  return [
    antes.quantidade !== depois.quantidade && `quantidade ${antes.quantidade} → ${depois.quantidade}`,
    configuracao && 'attachments e upgrades',
    // Trocar um attachment já muda o valor; só conta como preço o que mudou sem isso.
    (configuracao ? antes.valorBase !== depois.valorBase : valor(antes) !== valor(depois)) && 'preço',
    antes.observacao !== depois.observacao && 'observação',
  ].filter(Boolean).join(', ');
}

const listarHistorico = (consultar, ordemId) =>
  consultar('SELECT id, tipo, texto, em FROM historico WHERE ordem_id = $1 ORDER BY em DESC, id DESC', [ordemId]);

module.exports = { ROTULO_STATUS, nomeDaPeca, registrar, registrarFabricacao, descreverEdicao, listarHistorico };
