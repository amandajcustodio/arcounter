const express = require('express');
const { catalogoComValores } = require('./catalogo');
const { validarConfiguracao } = require('./armas');
const { carregarReceitas, montarPartes, consolidar } = require('./materiais');
const { ErroHttp, inteiro, centavos, lista, textoLivre, idDaRota, dia, momento } = require('./validacao');

const STATUS = ['pendente', 'em_andamento', 'pausada', 'concluida', 'cancelada'];
const ENCERRADAS = ['concluida', 'cancelada'];

/** Dia de hoje no Brasil; no Vercel o relógio do servidor está em UTC. */
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/**
 * Status depois de uma mudança no andamento. Pausada, Cancelada e uma Concluída
 * escolhida à mão são decisões do usuário e não mudam sozinhas.
 */
function proximoStatus({ status, manual }, feito, total) {
  if (status === 'pausada' || status === 'cancelada' || (status === 'concluida' && manual)) return status;
  if (total > 0 && feito >= total) return 'concluida';
  if (status === 'concluida') return feito > 0 ? 'em_andamento' : 'pendente';
  return status === 'pendente' && feito > 0 ? 'em_andamento' : status;
}

/** Carrega as ordens com os valores calculados. Sem id, traz todas. */
async function carregarOrdens(consultar, id = null) {
  const [ordens, linhas, entregas] = await Promise.all([
    consultar(
      `SELECT id, data_criacao AS "dataCriacao", data_prevista AS "dataPrevista", status, status_manual AS "statusManual"
       FROM ordens WHERE $1::int IS NULL OR id = $1 ORDER BY data_criacao DESC, id DESC`,
      [id],
    ),
    consultar(
      `SELECT oi.id, oi.ordem_id AS "ordemId", oi.item_id AS "itemId", i.nome, i.categoria, i.subcategoria, i.arma, i.nivel,
              COALESCE(i.foto, i.imagem_jogo) AS foto, i.enquadramento, i.valor_venda::float8 AS "valorCadastro",
              oi.valor_base::float8 AS "valorBase", oi.attachments, oi.upgrades, oi.observacao,
              oi.quantidade, oi.concluidos, oi.lancado_em AS "lancadoEm", oi.registro
       FROM ordem_itens oi JOIN itens i ON i.id = oi.item_id
       WHERE $1::int IS NULL OR oi.ordem_id = $1 ORDER BY oi.id`,
      [id],
    ),
    consultar(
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
    itens: (linhasPorOrdem.get(ordem.id) ?? []).map(({ ordemId, registro, ...linha }) => {
      const historico = (entregasPorLinha.get(linha.id) ?? []).map(({ linhaId, ...e }) => e);
      const entregue = historico.reduce((soma, e) => soma + e.quantidade, 0);
      const extras = [...linha.attachments, ...linha.upgrades].reduce((soma, x) => soma + x.valor, 0);
      const valorUnitario = linha.valorBase + extras;
      return {
        ...linha,
        // Ordem encerrada: vale o que estava no cadastro quando ela foi encerrada.
        ...registro,
        valorUnitario,
        valorTotal: valorUnitario * linha.quantidade,
        valorConcluido: valorUnitario * linha.concluidos,
        entregue,
        restante: linha.quantidade - entregue,
        entregas: historico,
      };
    }),
  }));
}

/** Toda alteração devolve a ordem completa e recalculada, para a tela se atualizar na hora. */
function rotasOrdens(db) {
  const rotas = express.Router();

  const buscarOrdem = async (id) => {
    const [ordem] = await carregarOrdens(db.consultar, idDaRota(String(id)));
    if (!ordem) throw new ErroHttp(404, 'Ordem de serviço não encontrada.');
    await incluirPartes(db.consultar, ordem);
    ordem.itens.forEach((l) => (l.materiais = consolidar([l])));
    return { ...ordem, materiais: consolidar(ordem.itens) };
  };

  /** Receita de cada linha. As de ordens encerradas já vêm do registro. */
  const incluirPartes = async (consultar, ordem) => {
    const abertas = ordem.itens.filter((l) => !l.partes);
    if (!abertas.length) return;
    const catalogo = await catalogoComValores(consultar);
    const receitas = await carregarReceitas(consultar);
    abertas.forEach((l) => (l.partes = montarPartes(receitas, catalogo, l)));
  };

  const existe = async (id) => {
    const [ordem] = await db.consultar('SELECT id FROM ordens WHERE id = $1', [idDaRota(id)]);
    if (!ordem) throw new ErroHttp(404, 'Ordem de serviço não encontrada.');
    return ordem.id;
  };

  /**
   * Trava a ordem até o fim da transação. Toda mudança começa por aqui,
   * para que duas ao mesmo tempo não gravem um status ou uma soma errados.
   */
  const travarOrdem = (consultar, id) =>
    consultar('SELECT status, status_manual AS manual FROM ordens WHERE id = $1 FOR UPDATE', [id]).then(([o]) => {
      if (!o) throw new ErroHttp(404, 'Ordem de serviço não encontrada.');
      return o;
    });

  const gravarStatus = async (consultar, id, anterior, status, manual) => {
    await consultar('UPDATE ordens SET status = $1, status_manual = $2 WHERE id = $3', [status, manual, id]);
    if (!ENCERRADAS.includes(status)) {
      if (ENCERRADAS.includes(anterior)) await consultar('UPDATE ordem_itens SET registro = NULL WHERE ordem_id = $1', [id]);
      return;
    }
    const [ordem] = await carregarOrdens(consultar, id);
    await incluirPartes(consultar, ordem);
    for (const { id: linhaId, nome, categoria, subcategoria, nivel, partes } of ordem.itens) {
      await consultar('UPDATE ordem_itens SET registro = $1 WHERE id = $2 AND registro IS NULL', [
        JSON.stringify({ nome, categoria, subcategoria, nivel, partes }),
        linhaId,
      ]);
    }
  };

  /** Chamado depois de cada mudança nos itens ou no que já foi concluído. */
  const atualizarStatus = async (consultar, id, ordem) => {
    const [{ feito, total }] = await consultar(
      `SELECT COALESCE(SUM(concluidos), 0)::float8 AS feito, COALESCE(SUM(quantidade), 0)::float8 AS total
       FROM ordem_itens WHERE ordem_id = $1`,
      [id],
    );
    const status = proximoStatus(ordem, feito, total);
    const manual = status === ordem.status && ordem.manual;
    if (status !== ordem.status || ENCERRADAS.includes(status)) {
      await gravarStatus(consultar, id, ordem.status, status, manual);
    }
  };

  /** Trava a ordem da linha e só então lê a linha, já com o total entregue. */
  const travarLinha = async (consultar, id) => {
    const [dona] = await consultar('SELECT ordem_id AS "ordemId" FROM ordem_itens WHERE id = $1', [id]);
    if (!dona) throw new ErroHttp(404, 'Item da ordem não encontrado.');
    const ordem = await travarOrdem(consultar, dona.ordemId);
    const [linha] = await consultar(
      `SELECT oi.id, oi.ordem_id AS "ordemId", oi.quantidade, oi.concluidos, oi.valor_base::float8 AS "valorBase",
              oi.attachments, oi.upgrades, oi.observacao,
              i.categoria, i.arma, i.nivel, i.valor_venda::float8 AS "valorCadastro"
       FROM ordem_itens oi JOIN itens i ON i.id = oi.item_id WHERE oi.id = $1`,
      [id],
    );
    if (!linha) throw new ErroHttp(404, 'Item da ordem não encontrado.');
    const [{ entregue }] = await consultar(
      'SELECT COALESCE(SUM(quantidade), 0)::int AS entregue FROM entregas WHERE ordem_item_id = $1',
      [id],
    );
    return { ...linha, entregue, ordem };
  };

  const validarDatas = (corpo = {}) => {
    const criacao = dia(corpo.dataCriacao, 'a data de criação');
    const prevista = dia(corpo.dataPrevista, 'a data prevista');
    if (prevista < criacao) {
      throw new ErroHttp(400, 'A data prevista não pode ser anterior à data de criação.');
    }
    return [criacao, prevista];
  };

  /** O valor é o do cadastro neste momento, a não ser que a tela mande outro. */
  const inserirLinha = async (consultar, ordemId, corpo, dia) => {
    const itemId = inteiro(corpo?.itemId, 'o item', 1);
    const quantidade = inteiro(corpo?.quantidade, 'a quantidade', 1);
    const [item] = await consultar(
      'SELECT categoria, arma, nivel, attachments, upgrades, valor_venda::float8 AS valor FROM itens WHERE id = $1',
      [itemId],
    );
    if (!item) throw new ErroHttp(400, 'O item escolhido não existe mais.');
    const { attachments, upgrades } = await validarConfiguracao(
      consultar,
      await catalogoComValores(consultar),
      item,
      lista(corpo.attachments ?? item.attachments, 'os attachments'),
      lista(corpo.upgrades ?? item.upgrades, 'os upgrades'),
    );
    await consultar(
      `INSERT INTO ordem_itens (ordem_id, item_id, quantidade, valor_base, attachments, upgrades, observacao, lancado_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        ordemId,
        itemId,
        quantidade,
        corpo.valorBase === undefined ? item.valor : centavos(corpo.valorBase, 'o valor'),
        JSON.stringify(attachments),
        JSON.stringify(upgrades),
        textoLivre(corpo.observacao, 'a observação', 500),
        dia,
      ],
    );
  };

  // ---- Ordens ----
  rotas.get('/ordens', async (_req, res) => {
    res.json(await carregarOrdens(db.consultar));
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
    if (itens.length > 500) throw new ErroHttp(400, 'Uma ordem pode ter no máximo 500 linhas de itens.');
    const id = await db.transacao(async (consultar) => {
      const [ordem] = await consultar(
        'INSERT INTO ordens (data_criacao, data_prevista) VALUES ($1, $2) RETURNING id',
        datas,
      );
      for (const item of itens) await inserirLinha(consultar, ordem.id, item, datas[0]);
      return ordem.id;
    });
    res.status(201).json(await buscarOrdem(id));
  });

  rotas.put('/ordens/:id', async (req, res) => {
    const id = await existe(req.params.id);
    await db.consultar('UPDATE ordens SET data_criacao = $1, data_prevista = $2 WHERE id = $3', [
      ...validarDatas(req.body),
      id,
    ]);
    res.json(await buscarOrdem(id));
  });

  rotas.put('/ordens/:id/status', async (req, res) => {
    const id = await existe(req.params.id);
    const { status } = req.body ?? {};
    if (!STATUS.includes(status)) throw new ErroHttp(400, 'Escolha um status válido.');
    await db.transacao(async (consultar) => {
      const ordem = await travarOrdem(consultar, id);
      await gravarStatus(consultar, id, ordem.status, status, true);
    });
    res.json(await buscarOrdem(id));
  });

  rotas.delete('/ordens/:id', async (req, res) => {
    const id = await existe(req.params.id);
    await db.consultar('DELETE FROM ordens WHERE id = $1', [id]);
    res.status(204).end();
  });

  // ---- Itens da ordem ----
  rotas.post('/ordens/:id/itens', async (req, res) => {
    const id = await existe(req.params.id);
    await db.transacao(async (consultar) => {
      const ordem = await travarOrdem(consultar, id);
      await inserirLinha(consultar, id, req.body, hoje());
      await atualizarStatus(consultar, id, ordem);
    });
    res.status(201).json(await buscarOrdem(id));
  });

  /** Altera só o que vier: quantidade, configuração, valor e observação. */
  rotas.put('/ordem-itens/:id', async (req, res) => {
    const corpo = req.body ?? {};
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      const quantidade = corpo.quantidade === undefined ? linha.quantidade : inteiro(corpo.quantidade, 'a quantidade', 1);
      if (quantidade < linha.entregue) {
        throw new ErroHttp(400, `Já foram entregues ${linha.entregue}. A quantidade não pode ser menor que isso.`);
      }
      if (quantidade < linha.concluidos) {
        throw new ErroHttp(400, `Já foram concluídos ${linha.concluidos}. A quantidade não pode ser menor que isso.`);
      }

      let { attachments, upgrades } = linha;
      if (corpo.attachments !== undefined || corpo.upgrades !== undefined || corpo.atualizarValores === true) {
        const nova = await validarConfiguracao(
          consultar,
          await catalogoComValores(consultar),
          linha,
          lista(corpo.attachments ?? attachments.map((x) => x.itemId), 'os attachments'),
          lista(corpo.upgrades ?? upgrades.map((x) => x.id), 'os upgrades'),
        );
        // O que já estava na linha mantém o valor da época, a não ser que se peça o atual.
        const manter = (novos, antigos, chave) =>
          corpo.atualizarValores === true ? novos : novos.map((n) => antigos.find((x) => x[chave] === n[chave]) ?? n);
        attachments = manter(nova.attachments, attachments, 'itemId');
        upgrades = manter(nova.upgrades, upgrades, 'id');
      }
      let { valorBase } = linha;
      if (corpo.valorBase !== undefined) valorBase = centavos(corpo.valorBase, 'o valor');
      else if (corpo.atualizarValores === true) valorBase = linha.valorCadastro;
      const observacao =
        corpo.observacao === undefined ? linha.observacao : textoLivre(corpo.observacao, 'a observação', 500);

      await consultar(
        `UPDATE ordem_itens SET quantidade = $1, valor_base = $2, attachments = $3, upgrades = $4, observacao = $5,
           registro = NULL WHERE id = $6`,
        [quantidade, valorBase, JSON.stringify(attachments), JSON.stringify(upgrades), observacao, linha.id],
      );
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  /** Quantas unidades do item já foram fabricadas. */
  rotas.put('/ordem-itens/:id/concluidos', async (req, res) => {
    const concluidos = inteiro(req.body?.concluidos, 'a quantidade concluída', 0);
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      if (concluidos > linha.quantidade) {
        throw new ErroHttp(400, `Foram pedidos ${linha.quantidade}. Não dá para concluir mais do que isso.`);
      }
      if (concluidos < linha.entregue) {
        throw new ErroHttp(400, `Já foram entregues ${linha.entregue}. Exclua a entrega antes de desmarcar.`);
      }
      await consultar('UPDATE ordem_itens SET concluidos = $1 WHERE id = $2', [concluidos, linha.id]);
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  rotas.delete('/ordem-itens/:id', async (req, res) => {
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      await consultar('DELETE FROM ordem_itens WHERE id = $1', [linha.id]);
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  /** O que foi entregue também conta como concluído. */
  const acompanharEntrega = async (consultar, linha) => {
    await consultar(
      `UPDATE ordem_itens SET concluidos = GREATEST(concluidos,
         (SELECT COALESCE(SUM(quantidade), 0) FROM entregas WHERE ordem_item_id = $1)) WHERE id = $1`,
      [linha.id],
    );
    await atualizarStatus(consultar, linha.ordemId, linha.ordem);
  };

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
      await acompanharEntrega(consultar, linha);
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
      await acompanharEntrega(consultar, linha);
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

module.exports = { STATUS, rotasOrdens, carregarOrdens };
