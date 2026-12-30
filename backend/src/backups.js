const express = require('express');
const { ErroHttp, idDaRota } = require('./validacao');

const GUARDADOS = 10;
const TABELAS = ['itens', 'valores_upgrades', 'catalogo', 'itens_importados', 'clientes', 'ordens', 'ordem_itens', 'entregas', 'contas', 'ordem_item_contas', 'historico', 'preferencias', 'fabricacoes', 'pagamentos'];
/** A foto antiga pode já ter sido apagada do armazenamento, então fica a atual, com o enquadramento dela. */
const FORA_DA_VOLTA = ['foto', 'enquadramento'];
/** O que é decisão do usuário, e não do jogo. */
const DO_USUARIO = ['valor_venda', 'oculto'];

/** Guarda uma cópia de tudo e descarta as mais velhas. Sem itens, não há o que guardar. */
async function guardarBackup(consultar, motivo, preservar = null) {
  const tabelas = TABELAS.map((t) => `'${t}', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]') FROM ${t} t)`);
  const [backup] = await consultar(
    `INSERT INTO backups (criado_em, motivo, itens, dados)
     SELECT $1, $2, (SELECT COUNT(*) FROM itens), jsonb_build_object(${tabelas.join(', ')})
     WHERE EXISTS (SELECT 1 FROM itens) RETURNING id`,
    [new Date().toISOString(), motivo],
  );
  await consultar(
    `DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT ${GUARDADOS}) AND id IS DISTINCT FROM $1::int`,
    [preservar],
  );
  return backup?.id ?? null;
}

/**
 * Volta o catálogo (itens, preços, ocultos e regras das armas) ao que era. As ordens não mudam:
 * o que entrou no catálogo depois sai, menos o que foi cadastrado à mão ou é usado em alguma ordem.
 * Com "manterPrecos", os preços e os ocultos de agora ficam; um item excluído que retorna traz os do backup.
 */
async function restaurarCatalogo(consultar, id, manterPrecos) {
  await consultar('LOCK TABLE itens_importados IN EXCLUSIVE MODE');
  const [backup] = await consultar('SELECT criado_em, dados FROM backups WHERE id = $1', [id]);
  if (!backup) throw new ErroHttp(404, 'Este backup não existe mais.');
  const { dados } = backup;
  await guardarBackup(consultar, 'Antes de voltar a um backup', id);

  const antigos = new Set(dados.itens.map((i) => i.id));
  const depois = (await consultar('SELECT id, jogo_id, composicao, attachments FROM itens')).filter((i) => !antigos.has(i.id));
  const emOrdens = new Set(
    (await consultar(
      `SELECT item_id AS id FROM ordem_itens
       UNION SELECT (a->>'itemId')::int FROM ordem_itens, jsonb_array_elements(attachments) a`,
    )).map((l) => l.id),
  );
  // O que fica leva junto os materiais e attachments de que depende.
  const porId = new Map(depois.map((i) => [i.id, i]));
  const ficam = new Set();
  const manter = (itemId) => {
    const item = porId.get(itemId);
    if (!item || ficam.has(itemId)) return;
    ficam.add(itemId);
    for (const m of item.composicao) manter(m.itemId);
    item.attachments.forEach(manter);
  };
  for (const i of depois) if (!i.jogo_id || emOrdens.has(i.id)) manter(i.id);
  const saem = depois.filter((i) => !ficam.has(i.id)).map((i) => i.id);
  await consultar('DELETE FROM itens WHERE id IN (SELECT jsonb_array_elements_text($1::jsonb)::int)', [JSON.stringify(saem)]);

  const itens = JSON.stringify(dados.itens);
  // Solta as ligações com o jogo antes de regravar, porque cada uma só pode existir em um item.
  await consultar(
    `UPDATE itens i SET jogo_id = NULL FROM jsonb_to_recordset($1::jsonb) AS b(id int, jogo_id text)
     WHERE i.id = b.id OR i.jogo_id = b.jogo_id`,
    [itens],
  );
  // Só as colunas que o backup tem, para um backup antigo continuar servindo se o banco ganhar outras.
  const colunas = Object.keys(dados.itens[0]).filter((c) => !FORA_DA_VOLTA.includes(c));
  const trocadas = colunas.filter((c) => c !== 'id' && !(manterPrecos && DO_USUARIO.includes(c)));
  await consultar(
    `INSERT INTO itens (${colunas.join(', ')}) OVERRIDING SYSTEM VALUE
     SELECT ${colunas.join(', ')} FROM jsonb_populate_recordset(NULL::itens, $1::jsonb)
     ON CONFLICT (id) DO UPDATE SET ${trocadas.map((c) => `${c} = excluded.${c}`).join(', ')}`,
    [itens],
  );
  for (const tabela of ['catalogo', 'itens_importados', ...(manterPrecos ? [] : ['valores_upgrades'])]) {
    await consultar(`DELETE FROM ${tabela}`);
    await consultar(`INSERT INTO ${tabela} SELECT * FROM jsonb_populate_recordset(NULL::${tabela}, $1::jsonb)`, [
      JSON.stringify(dados[tabela]),
    ]);
  }
  await consultar('INSERT INTO itens_importados SELECT jogo_id FROM itens WHERE jogo_id IS NOT NULL ON CONFLICT DO NOTHING');
  return { removidos: saem.length };
}

function rotasBackups(db) {
  const rotas = express.Router();
  const listar = () =>
    db.consultar('SELECT id, criado_em AS "criadoEm", motivo, itens FROM backups ORDER BY id DESC');

  rotas.get('/', async (_req, res) => {
    res.json(await listar());
  });

  /** O arquivo leva tudo, inclusive as ordens, para guardar fora do sistema. */
  rotas.get('/:id', async (req, res) => {
    const [backup] = await db.consultar('SELECT criado_em AS "criadoEm", dados FROM backups WHERE id = $1', [idDaRota(req.params.id)]);
    if (!backup) throw new ErroHttp(404, 'Este backup não existe mais.');
    res.attachment(`arcounter-backup-${backup.criadoEm.slice(0, 16).replace(/\D/g, '-')}.json`).json(backup);
  });

  rotas.post('/', async (_req, res) => {
    const id = await db.transacao((consultar) => guardarBackup(consultar, 'Feito por você'));
    if (!id) throw new ErroHttp(400, 'O catálogo está vazio: ainda não há o que guardar.');
    res.status(201).json(await listar());
  });

  rotas.post('/:id/restaurar', async (req, res) => {
    const id = idDaRota(req.params.id);
    res.json(await db.transacao((consultar) => restaurarCatalogo(consultar, id, req.body?.manterPrecos === true)));
  });

  return rotas;
}

module.exports = { guardarBackup, rotasBackups };
