const express = require('express');
const { ErroHttp, inteiro, idDaRota, dia, momento } = require('./validacao');

/** Toda alteração devolve a ordem completa e recalculada, para a tela se atualizar na hora. */
function rotasOrdens(db) {
  const rotas = express.Router();

  /** Carrega uma ordem, ou todas quando não há id. */
  const carregar = async (id = null) => {
    const [ordens, linhas, entregas] = await Promise.all([
      db.consultar(
        `SELECT id, data_criacao AS "dataCriacao", data_prevista AS "dataPrevista"
         FROM ordens WHERE $1::int IS NULL OR id = $1 ORDER BY data_criacao DESC, id DESC`,
        [id],
      ),
      db.consultar(
        `SELECT oi.id, oi.ordem_id AS "ordemId", oi.item_id AS "itemId", i.nome, i.categoria, i.foto,
                i.valor_venda AS "valorVenda", oi.quantidade
         FROM ordem_itens oi JOIN itens i ON i.id = oi.item_id
         WHERE $1::int IS NULL OR oi.ordem_id = $1 ORDER BY oi.id`,
        [id],
      ),
      db.consultar(
        `SELECT e.id, e.ordem_item_id AS "linhaId", e.quantidade, e.data
         FROM entregas e JOIN ordem_itens oi ON oi.id = e.ordem_item_id
         WHERE $1::int IS NULL OR oi.ordem_id = $1 ORDER BY e.data DESC, e.id DESC`,
        [id],
      ),
    ]);
    const entregasPorLinha = Map.groupBy(entregas, (e) => e.linhaId);
    const linhasPorOrdem = Map.groupBy(linhas, (l) => l.ordemId);

    return ordens.map((ordem) => ({
      ...ordem,
      itens: (linhasPorOrdem.get(ordem.id) ?? []).map(({ ordemId, ...linha }) => {
        const historico = (entregasPorLinha.get(linha.id) ?? []).map(({ linhaId, ...e }) => e);
        const entregue = historico.reduce((soma, e) => soma + e.quantidade, 0);
        return { ...linha, entregue, restante: linha.quantidade - entregue, entregas: historico };
      }),
    }));
  };

  const buscarOrdem = async (id) => {
    const [ordem] = await carregar(idDaRota(String(id)));
    if (!ordem) throw new ErroHttp(404, 'Ordem de serviço não encontrada.');
    return ordem;
  };

  /**
   * Busca e trava a linha até o fim da transação, para que duas pessoas
   * entregando ao mesmo tempo não passem da quantidade pedida.
   */
  const travarLinha = async (consultar, id) => {
    const [linha] = await consultar(
      'SELECT id, ordem_id AS "ordemId", quantidade FROM ordem_itens WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!linha) throw new ErroHttp(404, 'Item da ordem não encontrado.');
    const [{ entregue }] = await consultar(
      'SELECT COALESCE(SUM(quantidade), 0)::int AS entregue FROM entregas WHERE ordem_item_id = $1',
      [id],
    );
    return { ...linha, entregue };
  };

  const validarDatas = (corpo = {}) => {
    const criacao = dia(corpo.dataCriacao, 'a data de criação');
    const prevista = dia(corpo.dataPrevista, 'a data prevista');
    if (prevista < criacao) {
      throw new ErroHttp(400, 'A data prevista não pode ser anterior à data de criação.');
    }
    return [criacao, prevista];
  };

  const inserirLinha = async (consultar, ordemId, corpo) => {
    const itemId = inteiro(corpo?.itemId, 'o item', 1);
    const quantidade = inteiro(corpo?.quantidade, 'a quantidade', 1);
    const [item] = await consultar('SELECT nome FROM itens WHERE id = $1', [itemId]);
    if (!item) throw new ErroHttp(400, 'O item escolhido não existe mais.');
    const inseridas = await consultar(
      `INSERT INTO ordem_itens (ordem_id, item_id, quantidade) VALUES ($1, $2, $3)
       ON CONFLICT (ordem_id, item_id) DO NOTHING RETURNING id`,
      [ordemId, itemId, quantidade],
    );
    if (!inseridas.length) {
      throw new ErroHttp(409, `"${item.nome}" já está nesta ordem. Altere a quantidade dele.`);
    }
  };

  // ---- Ordens ----
  rotas.get('/ordens', async (_req, res) => {
    res.json(await carregar());
  });

  rotas.get('/ordens/:id', async (req, res) => {
    res.json(await buscarOrdem(req.params.id));
  });

  rotas.post('/ordens', async (req, res) => {
    const datas = validarDatas(req.body);
    const { itens } = req.body;
    if (!Array.isArray(itens) || itens.length === 0) {
      throw new ErroHttp(400, 'Adicione pelo menos um item à ordem.');
    }
    const id = await db.transacao(async (consultar) => {
      const [ordem] = await consultar(
        'INSERT INTO ordens (data_criacao, data_prevista) VALUES ($1, $2) RETURNING id',
        datas,
      );
      for (const item of itens) await inserirLinha(consultar, ordem.id, item);
      return ordem.id;
    });
    res.status(201).json(await buscarOrdem(id));
  });

  rotas.put('/ordens/:id', async (req, res) => {
    const { id } = await buscarOrdem(req.params.id);
    await db.consultar('UPDATE ordens SET data_criacao = $1, data_prevista = $2 WHERE id = $3', [
      ...validarDatas(req.body),
      id,
    ]);
    res.json(await buscarOrdem(id));
  });

  rotas.delete('/ordens/:id', async (req, res) => {
    const { id } = await buscarOrdem(req.params.id);
    await db.consultar('DELETE FROM ordens WHERE id = $1', [id]);
    res.status(204).end();
  });

  // ---- Itens da ordem ----
  rotas.post('/ordens/:id/itens', async (req, res) => {
    const { id } = await buscarOrdem(req.params.id);
    await inserirLinha(db.consultar, id, req.body);
    res.status(201).json(await buscarOrdem(id));
  });

  rotas.put('/ordem-itens/:id', async (req, res) => {
    const quantidade = inteiro(req.body?.quantidade, 'a quantidade', 1);
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      if (quantidade < linha.entregue) {
        throw new ErroHttp(400, `Já foram entregues ${linha.entregue}. A quantidade não pode ser menor que isso.`);
      }
      await consultar('UPDATE ordem_itens SET quantidade = $1 WHERE id = $2', [quantidade, linha.id]);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  rotas.delete('/ordem-itens/:id', async (req, res) => {
    const [linha] = await db.consultar('DELETE FROM ordem_itens WHERE id = $1 RETURNING ordem_id AS "ordemId"', [
      idDaRota(req.params.id),
    ]);
    if (!linha) throw new ErroHttp(404, 'Item da ordem não encontrado.');
    res.json(await buscarOrdem(linha.ordemId));
  });

  // ---- Entregas (histórico) ----
  rotas.post('/ordem-itens/:id/entregas', async (req, res) => {
    const quantidade = inteiro(req.body?.quantidade, 'a quantidade entregue', 1);
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      const restante = linha.quantidade - linha.entregue;
      if (restante === 0) throw new ErroHttp(400, 'Este item já foi totalmente entregue.');
      if (quantidade > restante) {
        throw new ErroHttp(400, `Quantidade maior do que falta entregar (${restante}).`);
      }
      await consultar('INSERT INTO entregas (ordem_item_id, quantidade, data) VALUES ($1, $2, $3)', [
        linha.id,
        quantidade,
        new Date().toISOString(),
      ]);
      return linha.ordemId;
    });
    res.status(201).json(await buscarOrdem(ordemId));
  });

  /** Descobre a linha da entrega, trava a linha e só então relê a entrega. */
  const travarEntrega = async (consultar, id) => {
    const [dona] = await consultar('SELECT ordem_item_id AS "linhaId" FROM entregas WHERE id = $1', [id]);
    if (!dona) throw new ErroHttp(404, 'Entrega não encontrada.');
    const linha = await travarLinha(consultar, dona.linhaId);
    const [entrega] = await consultar('SELECT id, quantidade FROM entregas WHERE id = $1', [id]);
    if (!entrega) throw new ErroHttp(404, 'Entrega não encontrada.');
    return { linha, entrega };
  };

  rotas.put('/entregas/:id', async (req, res) => {
    const quantidade = inteiro(req.body?.quantidade, 'a quantidade entregue', 1);
    const data = momento(req.body?.data, 'a data da entrega');
    const ordemId = await db.transacao(async (consultar) => {
      const { linha, entrega } = await travarEntrega(consultar, idDaRota(req.params.id));
      const maximo = linha.quantidade - linha.entregue + entrega.quantidade;
      if (quantidade > maximo) {
        throw new ErroHttp(400, `Esta entrega pode ter no máximo ${maximo}.`);
      }
      await consultar('UPDATE entregas SET quantidade = $1, data = $2 WHERE id = $3', [quantidade, data, entrega.id]);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  rotas.delete('/entregas/:id', async (req, res) => {
    const ordemId = await db.transacao(async (consultar) => {
      const { linha, entrega } = await travarEntrega(consultar, idDaRota(req.params.id));
      await consultar('DELETE FROM entregas WHERE id = $1', [entrega.id]);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  return rotas;
}

module.exports = { rotasOrdens };
