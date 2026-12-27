const express = require('express');
const { guardarBackup } = require('../backups');
const { ErroHttp, centavos, texto } = require('../validacao');
const { VERSAO_TRADUCAO, traduzirCatalogo, traduzirGravados } = require('./traduzir');

const CATEGORIAS = ['Moeda', 'Itens', 'Armas'];
const NIVEL_AMPLIFICADA = 5;
const INTERVALO_MINIMO = 2 * 60 * 1000; // respeita o limite de requisições das fontes

/** Regras das armas (encaixes, níveis e upgrades) da última sincronização. */
async function lerCatalogo(consultar) {
  const [linha] = await consultar('SELECT dados, sincronizado_em AS "sincronizadoEm" FROM catalogo WHERE id = 1');
  return linha ? { ...linha.dados, sincronizadoEm: linha.sincronizadoEm } : { fontes: [], avisos: [], armas: [], sincronizadoEm: null };
}

/**
 * Leva o catálogo para o cadastro: inclui o que é novo e atualiza o que já existe,
 * sem tocar nos campos que o usuário editou nem trazer de volta o que ele excluiu ou ocultou.
 * Na mesma transação, antes de tudo, guarda um backup: sem ele, nada é alterado.
 */
async function importarCatalogo(db, original, motivo = 'Antes de buscar novidades') {
  const { itens, ...regras } = traduzirCatalogo(original);
  return db.transacao(async (consultar) => {
    await consultar('LOCK TABLE itens_importados IN EXCLUSIVE MODE');
    await guardarBackup(consultar, motivo);
    const { traducao } = await lerCatalogo(consultar);
    const importados = new Set((await consultar('SELECT jogo_id FROM itens_importados')).map((i) => i.jogo_id));
    const novos = itens.filter((i) => !importados.has(i.jogoId));

    // Um item que já tinha sido cadastrado à mão com o mesmo nome é ligado ao do jogo, sem duplicar.
    const manuais = await consultar('SELECT id, lower(nome) AS nome FROM itens WHERE jogo_id IS NULL ORDER BY id');
    const porNome = new Map(manuais.map((m) => [m.nome, m.id]).reverse());
    for (const novo of novos) {
      const nome = [novo.nome, novo.nomeEn].find((n) => n && porNome.has(n.toLowerCase()))?.toLowerCase();
      if (!nome) continue;
      await consultar(
        `UPDATE itens SET jogo_id = $1, campos_editados = campos_editados || '["nome","categoria","subcategoria","descricao"]'::jsonb WHERE id = $2`,
        [novo.jogoId, porNome.get(nome)],
      );
      porNome.delete(nome);
    }

    const COLUNAS = `"jogoId" text, nome text, "nomeEn" text, categoria text, subcategoria text, raridade text,
      descricao text, "valorJogo" int, imagem text, rendimento int, arma text, nivel int, slot text, armas jsonb`;
    const manter = (campo, coluna, novo) =>
      `${coluna} = CASE WHEN i.campos_editados @> '["${campo}"]' THEN i.${coluna} ELSE c.${novo ?? coluna} END`;
    await consultar(
      `UPDATE itens i SET nome_en = c."nomeEn", raridade = c.raridade, valor_jogo = c."valorJogo", imagem_jogo = c.imagem,
         ${manter('nome', 'nome')}, ${manter('categoria', 'categoria')}, ${manter('subcategoria', 'subcategoria')},
         ${manter('descricao', 'descricao')}, ${manter('rendimento', 'rendimento')}, ${manter('arma', 'arma')},
         ${manter('nivel', 'nivel')}, ${manter('slot', 'slot')}, ${manter('armas', 'armas')}
       FROM jsonb_to_recordset($1::jsonb) AS c(${COLUNAS}) WHERE i.jogo_id = c."jogoId"`,
      [JSON.stringify(itens)],
    );
    // O valor em reais não existe no jogo: fica zerado até o usuário definir.
    await consultar(
      `INSERT INTO itens (jogo_id, nome, nome_en, categoria, subcategoria, raridade, descricao, valor_jogo, imagem_jogo,
                          rendimento, arma, nivel, slot, armas, valor_venda)
       SELECT c."jogoId", c.nome, c."nomeEn", c.categoria, c.subcategoria, c.raridade, c.descricao, c."valorJogo", c.imagem,
              c.rendimento, c.arma, c.nivel, c.slot, c.armas, 0
       FROM jsonb_to_recordset($1::jsonb) AS c(${COLUNAS}) ON CONFLICT (jogo_id) DO NOTHING`,
      [JSON.stringify(novos)],
    );
    await consultar(
      `INSERT INTO itens_importados SELECT jsonb_array_elements_text($1::jsonb) ON CONFLICT DO NOTHING`,
      [JSON.stringify(novos.map((i) => i.jogoId))],
    );

    // Um nível novo de uma arma que está oculta também entra oculto.
    await consultar(
      `UPDATE itens i SET oculto = TRUE
       WHERE i.jogo_id IN (SELECT jsonb_array_elements_text($1::jsonb))
         AND (SELECT bool_and(j.oculto) FROM itens j
              WHERE j.arma = i.arma AND j.jogo_id IS NOT NULL AND j.jogo_id NOT IN (SELECT jsonb_array_elements_text($1::jsonb)))`,
      [JSON.stringify(novos.map((i) => i.jogoId))],
    );

    // As receitas só podem ser ligadas depois que todos os itens existem.
    const ids = new Map(
      (await consultar('SELECT id, jogo_id FROM itens WHERE jogo_id IS NOT NULL')).map((i) => [i.jogo_id, i.id]),
    );
    const ligar = (lista) => lista.map((m) => ({ itemId: ids.get(m.jogoId) ?? null, nome: m.nome, quantidade: m.quantidade }));
    await consultar(
      `UPDATE itens i SET composicao = c.composicao
       FROM jsonb_to_recordset($1::jsonb) AS c("jogoId" text, composicao jsonb)
       WHERE i.jogo_id = c."jogoId" AND NOT i.campos_editados @> '["composicao"]'`,
      [JSON.stringify(itens.map((i) => ({ jogoId: i.jogoId, composicao: ligar(i.composicao) })))],
    );

    if (traducao !== VERSAO_TRADUCAO) await traduzirGravados(consultar, { itens, ...regras }, original.itens);

    const dados = {
      ...regras,
      armas: regras.armas.map((a) => ({ ...a, upgrades: a.upgrades.map((u) => ({ ...u, materiais: ligar(u.materiais) })) })),
    };
    await consultar(
      `INSERT INTO catalogo (id, dados, sincronizado_em) VALUES (1, $1::jsonb, $2)
       ON CONFLICT (id) DO UPDATE SET dados = excluded.dados, sincronizado_em = excluded.sincronizado_em`,
      [JSON.stringify(dados), regras.geradoEm],
    );
    return { novos: novos.length, total: itens.length };
  });
}

/** No primeiro uso, ou quando a tradução muda, preenche o cadastro com a cópia que acompanha o sistema. */
async function prepararCatalogo(db) {
  const { traducao } = await lerCatalogo(db.consultar);
  if (traducao !== VERSAO_TRADUCAO) await importarCatalogo(db, require('./arc-raiders.json'), 'Antes de uma atualização do sistema');
}

/** Catálogo com o valor em reais de cada upgrade. */
async function catalogoComValores(consultar) {
  const [catalogo, valores] = await Promise.all([
    lerCatalogo(consultar),
    consultar('SELECT arma, upgrade, valor::float8 AS valor FROM valores_upgrades'),
  ]);
  const porUpgrade = new Map(valores.map((v) => [`${v.arma}/${v.upgrade}`, v.valor]));
  return {
    ...catalogo,
    armas: catalogo.armas.toSorted((a, b) => a.nome.localeCompare(b.nome)).map((a) => ({
      ...a,
      upgrades: a.upgrades.map((u) => ({ ...u, valor: porUpgrade.get(`${a.id}/${u.id}`) ?? 0 })),
    })),
  };
}

function rotasCatalogo(db, { baixar } = {}) {
  const rotas = express.Router();
  let emAndamento = false;

  rotas.get('/', async (_req, res) => {
    res.json(await catalogoComValores(db.consultar));
  });

  rotas.post('/sincronizar', async (_req, res) => {
    const { sincronizadoEm } = await lerCatalogo(db.consultar);
    if (emAndamento || Date.now() - Date.parse(sincronizadoEm ?? 0) < INTERVALO_MINIMO) {
      throw new ErroHttp(429, 'A sincronização acabou de ser feita. Aguarde dois minutos para repetir.');
    }
    emAndamento = true;
    try {
      let catalogo;
      try {
        const { baixarFontes } = require('./fontes');
        const { montarCatalogo } = require('./montar');
        catalogo = montarCatalogo(await (baixar ?? baixarFontes)());
      } catch (erro) {
        console.error('Sincronização:', erro);
        throw new ErroHttp(502, 'As fontes de ARC Raiders não responderam. O cadastro atual foi mantido.');
      }
      const resultado = await importarCatalogo(db, catalogo);
      res.json({ ...resultado, catalogo: await catalogoComValores(db.consultar) });
    } finally {
      emAndamento = false;
    }
  });

  rotas.put('/upgrades', async (req, res) => {
    const arma = texto(req.body?.arma, 'a arma');
    const upgrade = texto(req.body?.upgrade, 'o upgrade');
    const valor = centavos(req.body?.valor, 'o valor do upgrade');
    const catalogo = await lerCatalogo(db.consultar);
    if (!catalogo.armas.find((a) => a.id === arma)?.upgrades.some((u) => u.id === upgrade)) {
      throw new ErroHttp(404, 'Este upgrade não existe para essa arma.');
    }
    await db.consultar(
      `INSERT INTO valores_upgrades VALUES ($1, $2, $3) ON CONFLICT (arma, upgrade) DO UPDATE SET valor = excluded.valor`,
      [arma, upgrade, valor],
    );
    res.json(await catalogoComValores(db.consultar));
  });

  return rotas;
}

module.exports = { CATEGORIAS, NIVEL_AMPLIFICADA, importarCatalogo, prepararCatalogo, catalogoComValores, lerCatalogo, rotasCatalogo };
