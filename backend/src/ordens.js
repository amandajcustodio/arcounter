const express = require('express');
const { catalogoComValores } = require('./catalogo');
const { validarConfiguracao } = require('./armas');
const { carregarReceitas, montarPartes, consolidar } = require('./materiais');
const { ARMA, lerFeitos, trocarPecas, paraGravar, datarFabricacao } = require('./conclusao');
const { ROTULO_STATUS, nomeDaPeca, registrar, registrarFabricacao, descreverEdicao, listarHistorico } = require('./historico');
const { EXIBICAO } = require('./clientes');
const { ErroHttp, inteiro, centavos, exato, lista, textoLivre, idDaRota, dia, momento } = require('./validacao');

const STATUS = ['pendente', 'em_andamento', 'pausada', 'concluida', 'cancelada'];
const ENCERRADAS = ['concluida', 'cancelada'];

/** Dia no Brasil, AAAA-MM-DD; no Vercel o relógio do servidor está em UTC. */
const formatoDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
const diaNoBrasil = (data) => formatoDia.format(new Date(data));
const hoje = () => diaNoBrasil(Date.now());

/** Centavos -> "R$ 150,50" ou "R$ 0,416", para o histórico e os avisos. */
const formatoReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 4 });
const emReais = (valor) => formatoReais.format(valor / 100).replace(/\s/g, ' ');

/** Preço de uma unidade, com os attachments e upgrades. */
const precoUnitario = (linha) => exato([...linha.attachments, ...linha.upgrades].reduce((soma, x) => soma + x.valor, linha.valorBase));

/**
 * Status depois de uma mudança no andamento. Pausada, Cancelada e uma Concluída
 * escolhida à mão são decisões do usuário e não mudam sozinhas.
 */
function proximoStatus({ status, manual }, completa, iniciada) {
  if (status === 'pausada' || status === 'cancelada' || (status === 'concluida' && manual)) return status;
  if (completa) return 'concluida';
  if (status === 'concluida') return 'em_andamento';
  return status === 'pendente' && iniciada ? 'em_andamento' : status;
}

/** Carrega as ordens com os valores calculados. Sem id, traz todas. */
async function carregarOrdens(consultar, id = null) {
  const [ordens, linhas, entregas, guardados, pagamentos] = await Promise.all([
    consultar(
      `SELECT o.id, o.data_criacao AS "dataCriacao", o.data_prevista AS "dataPrevista", o.status, o.status_manual AS "statusManual", o.observacoes,
              CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id', c.id, 'nome', c.exibicao, 'nomes', jsonb_build_array(c.nome) || c.nicks) END AS cliente
       FROM ordens o LEFT JOIN (SELECT id, nome, nicks, ${EXIBICAO} AS exibicao FROM clientes) c ON c.id = o.cliente_id
       WHERE $1::int IS NULL OR o.id = $1 ORDER BY o.data_criacao DESC, o.id DESC`,
      [id],
    ),
    consultar(
      `SELECT oi.id, oi.ordem_id AS "ordemId", oi.item_id AS "itemId", i.nome, i.categoria, i.subcategoria, i.arma, i.nivel,
              COALESCE(i.foto, i.imagem_jogo) AS foto, i.enquadramento, i.valor_venda::float8 AS "valorCadastro",
              oi.valor_base::float8 AS "valorBase", oi.attachments, oi.upgrades, oi.observacao,
              oi.quantidade, oi.concluidos, oi.partes_feitas AS "partesFeitas", oi.lancado_em AS "lancadoEm", oi.registro
       FROM ordem_itens oi JOIN itens i ON i.id = oi.item_id
       WHERE $1::int IS NULL OR oi.ordem_id = $1 ORDER BY oi.id`,
      [id],
    ),
    consultar(
      `SELECT e.id, e.ordem_item_id AS "linhaId", e.quantidade, e.data, c.nome AS conta
       FROM entregas e JOIN ordem_itens oi ON oi.id = e.ordem_item_id LEFT JOIN contas c ON c.id = e.conta_id
       WHERE $1::int IS NULL OR oi.ordem_id = $1 ORDER BY e.data DESC, e.id DESC`,
      [id],
    ),
    consultar(
      `SELECT g.ordem_item_id AS "linhaId", c.id, c.nome, c.plataforma, g.quantidade
       FROM ordem_item_contas g JOIN contas c ON c.id = g.conta_id JOIN ordem_itens oi ON oi.id = g.ordem_item_id
       WHERE $1::int IS NULL OR oi.ordem_id = $1 ORDER BY lower(c.nome), c.id`,
      [id],
    ),
    consultar(
      `SELECT id, ordem_id AS "ordemId", valor::float8 AS valor, data FROM pagamentos
       WHERE $1::int IS NULL OR ordem_id = $1 ORDER BY data DESC, id DESC`,
      [id],
    ),
  ]);
  const pagamentosPorOrdem = Map.groupBy(pagamentos, (p) => p.ordemId);
  const entregasPorLinha = Map.groupBy(entregas, (e) => e.linhaId);
  const guardadosPorLinha = Map.groupBy(guardados, (g) => g.linhaId);
  const linhasPorOrdem = Map.groupBy(linhas, (l) => l.ordemId);

  return ordens.map((ordem) => {
    const itens = (linhasPorOrdem.get(ordem.id) ?? []).map(({ ordemId, registro, partesFeitas, ...linha }) => {
      const feitos = lerFeitos({ ...linha, partesFeitas });
      const historico = (entregasPorLinha.get(linha.id) ?? []).map(({ linhaId, ...e }) => e);
      const entregue = historico.reduce((soma, e) => soma + e.quantidade, 0);
      const valorUnitario = precoUnitario(linha);
      return {
        ...linha,
        // Ordem encerrada: vale o que estava no cadastro quando ela foi encerrada.
        ...registro,
        // "concluidos" são as unidades completas; aqui, a arma sozinha e cada peça dela.
        itemConcluidos: feitos[ARMA],
        attachments: linha.attachments.map((a) => ({ ...a, concluidos: feitos[a.itemId] })),
        upgrades: linha.upgrades.map((u) => ({ ...u, concluidos: feitos[u.id] })),
        valorUnitario,
        valorTotal: exato(valorUnitario * linha.quantidade),
        valorConcluido: exato(valorUnitario * linha.concluidos),
        valorEntregue: exato(valorUnitario * entregue),
        entregue,
        restante: linha.quantidade - entregue,
        entregas: historico,
        // O que está nas contas agora: o lançado em cada uma, menos o que saiu dela nas entregas.
        contas: (guardadosPorLinha.get(linha.id) ?? []).map(({ linhaId, ...c }) => c),
      };
    });
    const pagos = (pagamentosPorOrdem.get(ordem.id) ?? []).map(({ ordemId, ...p }) => p);
    return {
      ...ordem,
      // O status, menos na concluída que já foi toda entregue: ela aparece como "entregue", e volta sozinha se uma entrega for excluída.
      situacao: ordem.status === 'concluida' && itens.length && itens.every((l) => l.restante <= 0) ? 'entregue' : ordem.status,
      itens,
      pagamentos: pagos,
      valorPago: exato(pagos.reduce((soma, p) => soma + p.valor, 0)),
    };
  });
}

/** Toda alteração devolve a ordem completa e recalculada, para a tela se atualizar na hora. */
function rotasOrdens(db) {
  const rotas = express.Router();

  const buscarOrdem = async (id) => {
    const [ordem] = await carregarOrdens(db.consultar, idDaRota(String(id)));
    if (!ordem) throw new ErroHttp(404, 'Ordem de serviço não encontrada.');
    await incluirPartes(db.consultar, ordem);
    ordem.itens.forEach((l) => (l.materiais = consolidar([l])));
    return { ...ordem, materiais: consolidar(ordem.itens), historico: await listarHistorico(db.consultar, ordem.id) };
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
    if (status !== anterior) await registrar(consultar, id, 'status', `Status: ${ROTULO_STATUS[anterior]} → ${ROTULO_STATUS[status]}`);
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
    const linhas = await consultar(
      'SELECT quantidade, concluidos, partes_feitas AS "partesFeitas", attachments, upgrades FROM ordem_itens WHERE ordem_id = $1',
      [id],
    );
    const completa = linhas.length > 0 && linhas.every((l) => l.concluidos >= l.quantidade);
    const iniciada = linhas.some((l) => Object.values(lerFeitos(l)).some((n) => n > 0));
    const status = proximoStatus(ordem, completa, iniciada);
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
      `SELECT oi.id, oi.ordem_id AS "ordemId", oi.quantidade, oi.concluidos,
              oi.partes_feitas AS "partesFeitas", oi.valor_base::float8 AS "valorBase",
              oi.attachments, oi.upgrades, oi.observacao,
              i.nome, i.categoria, i.arma, i.nivel, i.valor_venda::float8 AS "valorCadastro"
       FROM ordem_itens oi JOIN itens i ON i.id = oi.item_id WHERE oi.id = $1`,
      [id],
    );
    if (!linha) throw new ErroHttp(404, 'Item da ordem não encontrado.');
    const [{ entregue }] = await consultar(
      'SELECT COALESCE(SUM(quantidade), 0)::int AS entregue FROM entregas WHERE ordem_item_id = $1',
      [id],
    );
    const [{ guardado }] = await consultar(
      'SELECT COALESCE(SUM(quantidade), 0)::int AS guardado FROM ordem_item_contas WHERE ordem_item_id = $1',
      [id],
    );
    return { ...linha, entregue, guardado, ordem };
  };

  const validarDatas = (corpo = {}) => {
    const criacao = dia(corpo.dataCriacao, 'a data de criação');
    const prevista = dia(corpo.dataPrevista, 'a data prevista');
    if (prevista < criacao) {
      throw new ErroHttp(400, 'A data prevista não pode ser anterior à data de criação.');
    }
    return [criacao, prevista];
  };

  /** Uma ordem pode não ter cliente. */
  const validarCliente = async (consultar, valor) => {
    if (valor === undefined || valor === null) return null;
    const id = inteiro(valor, 'o cliente', 1);
    const [cliente] = await consultar('SELECT id FROM clientes WHERE id = $1', [id]);
    if (!cliente) throw new ErroHttp(400, 'O cliente escolhido não existe mais.');
    return id;
  };

  /** O valor é o do cadastro neste momento, a não ser que a tela mande outro. */
  const inserirLinha = async (consultar, ordemId, corpo, dia) => {
    const itemId = inteiro(corpo?.itemId, 'o item', 1);
    const quantidade = inteiro(corpo?.quantidade, 'a quantidade', 1);
    const [item] = await consultar(
      'SELECT nome, categoria, arma, nivel, attachments, upgrades, valor_venda::float8 AS valor FROM itens WHERE id = $1',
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
    const [linha] = await consultar(
      `INSERT INTO ordem_itens (ordem_id, item_id, quantidade, valor_base, attachments, upgrades, observacao, lancado_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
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
    await registrar(consultar, ordemId, 'lancamento', `Adicionou ${quantidade}x ${item.nome} à ordem`, { linhaId: linha.id });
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
    const observacoes = textoLivre(req.body.observacoes, 'as observações');
    if (!Array.isArray(itens) || itens.length === 0) {
      throw new ErroHttp(400, 'Adicione pelo menos um item à ordem.');
    }
    if (itens.length > 500) throw new ErroHttp(400, 'Uma ordem pode ter no máximo 500 linhas de itens.');
    const id = await db.transacao(async (consultar) => {
      const [ordem] = await consultar(
        "INSERT INTO ordens (data_criacao, data_prevista, cliente_id, observacoes, status) VALUES ($1, $2, $3, $4, 'em_andamento') RETURNING id",
        [...datas, await validarCliente(consultar, req.body.clienteId), observacoes],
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

  rotas.put('/ordens/:id/observacoes', async (req, res) => {
    const id = await existe(req.params.id);
    await db.consultar('UPDATE ordens SET observacoes = $1 WHERE id = $2', [textoLivre(req.body?.observacoes, 'as observações'), id]);
    res.json(await buscarOrdem(id));
  });

  rotas.put('/ordens/:id/cliente', async (req, res) => {
    const id = await existe(req.params.id);
    const clienteId = await validarCliente(db.consultar, req.body?.clienteId);
    await db.consultar('UPDATE ordens SET cliente_id = $1 WHERE id = $2', [clienteId, id]);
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
      if (quantidade < linha.entregue + linha.guardado) {
        throw new ErroHttp(400, `Há ${linha.guardado} guardados nas contas. Mude isso antes de diminuir a quantidade.`);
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
      const feitos = trocarPecas(lerFeitos(linha), { attachments, upgrades }, linha.entregue);
      const prontos = Math.max(...Object.values(feitos));
      if (quantidade < prontos) {
        throw new ErroHttp(400, `Já foram concluídos ${prontos}. A quantidade não pode ser menor que isso.`);
      }
      let { valorBase } = linha;
      if (corpo.valorBase !== undefined) valorBase = centavos(corpo.valorBase, 'o valor');
      else if (corpo.atualizarValores === true) valorBase = linha.valorCadastro;
      const observacao =
        corpo.observacao === undefined ? linha.observacao : textoLivre(corpo.observacao, 'a observação', 500);

      await consultar(
        `UPDATE ordem_itens SET quantidade = $1, valor_base = $2, attachments = $3, upgrades = $4, observacao = $5,
           concluidos = $6, partes_feitas = $7, registro = NULL WHERE id = $8`,
        [quantidade, valorBase, JSON.stringify(attachments), JSON.stringify(upgrades), observacao, ...paraGravar(feitos), linha.id],
      );
      await datarFabricacao(consultar, linha.id, linha.concluidos, paraGravar(feitos)[0], hoje());
      const mudou = descreverEdicao(linha, { quantidade, valorBase, attachments, upgrades, observacao });
      if (mudou) await registrar(consultar, linha.ordemId, 'edicao', `Editou ${linha.nome}: ${mudou}`, { linhaId: linha.id });
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  const gravarFeitos = async (consultar, linha, feitos) => {
    const [concluidos, partes] = paraGravar(feitos);
    await consultar('UPDATE ordem_itens SET concluidos = $1, partes_feitas = $2 WHERE id = $3', [concluidos, partes, linha.id]);
    await datarFabricacao(consultar, linha.id, linha.concluidos, concluidos, hoje());
  };

  /** Quantas unidades já foram fabricadas. Com "parte" ("arma" ou o id do attachment ou upgrade), só daquela peça; sem, de todas. */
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
      const feitos = lerFeitos(linha);
      const partes = req.body.parte === undefined ? Object.keys(feitos) : [String(req.body.parte)];
      if (!partes.every((p) => Object.hasOwn(feitos, p))) {
        throw new ErroHttp(400, 'Esta peça não está mais na arma. Recarregue a página.');
      }
      const antes = { ...feitos };
      for (const parte of partes) feitos[parte] = concluidos;
      // Só barra a diminuição: quem já tem contas a mais precisa poder aumentar o que fabricou.
      if (feitos[ARMA] < antes[ARMA] && feitos[ARMA] < linha.entregue + linha.guardado) {
        throw new ErroHttp(400, `Há ${linha.guardado} guardados nas contas. Mude isso antes de diminuir os fabricados.`);
      }
      await gravarFeitos(consultar, linha, feitos);
      for (const parte of partes) await registrarFabricacao(consultar, linha, parte, antes[parte], concluidos);
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  const contaEscolhida = (valor) => (valor === undefined || valor === null ? null : inteiro(valor, 'a conta', 1));

  /** Fabricados que não foram entregues nem estão em conta nenhuma. */
  const semConta = (linha) => Math.max(0, lerFeitos(linha)[ARMA] - linha.entregue - linha.guardado);

  /** Soma (ou tira, se negativo) no que o item tem em uma conta. Devolve o nome da conta. */
  const mudarConta = async (consultar, linha, contaId, diferenca) => {
    const [conta] = await consultar(
      `SELECT c.nome, COALESCE(g.quantidade, 0) AS tem FROM contas c
       LEFT JOIN ordem_item_contas g ON g.conta_id = c.id AND g.ordem_item_id = $1 WHERE c.id = $2`,
      [linha.id, contaId],
    );
    if (!conta) throw new ErroHttp(400, 'A conta escolhida não existe mais. Recarregue a página.');
    const fica = conta.tem + diferenca;
    if (fica < 0) throw new ErroHttp(400, `A conta ${conta.nome} tem só ${conta.tem} de ${linha.nome}.`);
    if (fica === 0) await consultar('DELETE FROM ordem_item_contas WHERE ordem_item_id = $1 AND conta_id = $2', [linha.id, contaId]);
    else {
      await consultar(
        `INSERT INTO ordem_item_contas (ordem_item_id, conta_id, quantidade) VALUES ($1, $2, $3)
         ON CONFLICT (ordem_item_id, conta_id) DO UPDATE SET quantidade = EXCLUDED.quantidade`,
        [linha.id, contaId, fica],
      );
    }
    return conta.nome;
  };

  /**
   * Lança o que foi fabricado, direto em uma conta (sem conta, fica avulso). Com "tirar", desfaz um lançamento errado.
   * Com "parte" ("arma" ou o id do attachment ou upgrade), só daquela peça; sem, de todas. As contas guardam só a arma.
   */
  rotas.post('/ordem-itens/:id/lancamentos', async (req, res) => {
    const quantidade = inteiro(req.body?.quantidade, 'a quantidade', 1);
    const contaId = contaEscolhida(req.body.contaId);
    const tirar = req.body.tirar === true;
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      const feitos = lerFeitos(linha);
      const partes = req.body.parte === undefined ? Object.keys(feitos) : [String(req.body.parte)];
      if (!partes.every((p) => Object.hasOwn(feitos, p))) {
        throw new ErroHttp(400, 'Esta peça não está mais na arma. Recarregue a página.');
      }
      const comArma = partes.includes(ARMA);
      if (contaId !== null && !comArma) throw new ErroHttp(400, 'Só a arma fica em uma conta, não as peças dela.');
      const maximo = Math.max(0, Math.min(...partes.map((p) => (tirar ? feitos[p] - linha.entregue : linha.quantidade - feitos[p]))));
      if (quantidade > maximo) {
        throw new ErroHttp(400, tirar ? `Dá para tirar no máximo ${maximo}: o resto não foi lançado ou já foi entregue.` : `Só falta lançar ${maximo}.`);
      }
      if (tirar && comArma && contaId === null && quantidade > semConta(linha)) {
        throw new ErroHttp(400, `Só ${semConta(linha)} estão sem conta. Escolha de qual conta tirar.`);
      }
      const diferenca = tirar ? -quantidade : quantidade;
      const conta = contaId === null ? '' : await mudarConta(consultar, linha, contaId, diferenca);
      for (const p of partes) feitos[p] += diferenca;
      await gravarFeitos(consultar, linha, feitos);

      const soUma = partes.length === 1 && Object.keys(feitos).length > 1;
      const nome = soUma ? nomeDaPeca(linha, partes[0]) + (comArma ? ', só a arma' : '') : linha.nome;
      const total = Math.min(...partes.map((p) => feitos[p]));
      const texto = `${tirar ? 'Tirou dos lançados' : 'Lançou'} ${quantidade}x ${nome}${conta && `, ${tirar ? 'da' : 'na'} conta ${conta}`}. Total lançado: ${total} de ${linha.quantidade}`;
      await registrar(consultar, linha.ordemId, 'producao', texto, { linhaId: linha.id });
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.status(201).json(await buscarOrdem(ordemId));
  });

  /** Ex.: "6x Principal, 4x Farm 2". Vazio se nada está guardado. */
  const descreverContas = async (consultar, linhaId) =>
    (
      await consultar(
        `SELECT c.nome, g.quantidade FROM ordem_item_contas g JOIN contas c ON c.id = g.conta_id
         WHERE g.ordem_item_id = $1 ORDER BY lower(c.nome), c.id`,
        [linhaId],
      )
    ).map((c) => `${c.quantidade}x ${c.nome}`).join(', ');

  /**
   * Em que contas do jogo o item está. A lista enviada substitui a anterior; o que não está em conta nenhuma fica de fora.
   * Só dá para guardar o que já foi lançado e ainda não foi entregue. Em uma arma, vale a arma, mesmo que faltem attachments.
   */
  rotas.put('/ordem-itens/:id/contas', async (req, res) => {
    const contas = lista(req.body?.contas, 'as contas', 500).map((c) => ({
      contaId: inteiro(c?.contaId, 'a conta', 1),
      quantidade: inteiro(c?.quantidade, 'a quantidade em cada conta', 1),
    }));
    if (new Set(contas.map((c) => c.contaId)).size < contas.length) throw new ErroHttp(400, 'Cada conta só pode aparecer uma vez.');
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      const total = contas.reduce((soma, c) => soma + c.quantidade, 0);
      const disponiveis = lerFeitos(linha)[ARMA] - linha.entregue;
      if (total > disponiveis) {
        throw new ErroHttp(400, `A soma das contas (${total}) passa do que foi lançado e ainda não foi entregue (${disponiveis}).`);
      }
      const antes = await descreverContas(consultar, linha.id);
      await consultar('DELETE FROM ordem_item_contas WHERE ordem_item_id = $1', [linha.id]);
      const gravadas = await consultar(
        `INSERT INTO ordem_item_contas (ordem_item_id, conta_id, quantidade)
         SELECT $1, c.id, n.quantidade FROM jsonb_to_recordset($2::jsonb) AS n("contaId" int, quantidade int)
         JOIN contas c ON c.id = n."contaId" RETURNING conta_id`,
        [linha.id, JSON.stringify(contas)],
      );
      if (gravadas.length < contas.length) throw new ErroHttp(400, 'Uma das contas não existe mais. Recarregue a página.');
      const depois = await descreverContas(consultar, linha.id);
      if (antes !== depois) {
        const texto = depois ? `Guardou ${linha.nome} em: ${depois}` : `Tirou ${linha.nome} das contas`;
        await registrar(consultar, linha.ordemId, 'contas', texto, { linhaId: linha.id });
      }
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  rotas.delete('/ordem-itens/:id', async (req, res) => {
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      await consultar('DELETE FROM ordem_itens WHERE id = $1', [linha.id]);
      await registrar(consultar, linha.ordemId, 'remocao', `Removeu ${linha.quantidade}x ${linha.nome} da ordem`, { linhaId: linha.id });
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  /**
   * Tira a entrega da conta de onde ela saiu; o total lançado não muda. Negativo devolve.
   * Só sai o que já está completo, e sem conta, só o que está avulso.
   */
  const tirarDaConta = async (consultar, linha, contaId, quantidade) => {
    const prontos = Math.max(0, linha.concluidos - linha.entregue);
    if (quantidade > prontos) {
      throw new ErroHttp(400, `Só dá para entregar o que já foi lançado por completo, e agora há ${prontos} de ${linha.nome}. Lance antes de entregar.`);
    }
    if (contaId !== null) return mudarConta(consultar, linha, contaId, -quantidade);
    if (quantidade > semConta(linha)) {
      throw new ErroHttp(400, `Há ${linha.guardado} guardados nas contas e ${semConta(linha)} sem conta. Escolha de qual conta a entrega vai sair.`);
    }
    return '';
  };

  /** O que ainda falta pagar da ordem; negativo se foi pago a mais. */
  const faltaPagar = async (consultar, ordemId) => {
    const [ordem] = await carregarOrdens(consultar, ordemId);
    return exato(ordem.itens.reduce((soma, l) => soma + l.valorTotal, 0) - ordem.valorPago);
  };

  const registrarPagamento = async (consultar, ordemId, valor, detalhe = '') => {
    await consultar('INSERT INTO pagamentos (ordem_id, valor, data) VALUES ($1, $2, $3)', [ordemId, valor, new Date().toISOString()]);
    await registrar(consultar, ordemId, 'pagamento', `Pagamento de ${emReais(valor)}${detalhe}`);
  };

  // ---- Entregas (histórico) ----
  /** Com "pago", dá baixa também no valor do que foi entregue, até o que ainda falta pagar da ordem. */
  rotas.post('/ordem-itens/:id/entregas', async (req, res) => {
    const quantidade = inteiro(req.body?.quantidade, 'a quantidade entregue', 1);
    const contaId = contaEscolhida(req.body.contaId);
    const ordemId = await db.transacao(async (consultar) => {
      const linha = await travarLinha(consultar, idDaRota(req.params.id));
      const restante = linha.quantidade - linha.entregue;
      if (restante === 0) throw new ErroHttp(400, 'Este item já foi totalmente entregue.');
      if (quantidade > restante) {
        throw new ErroHttp(400, `Quantidade maior do que falta entregar (${restante}).`);
      }
      const conta = await tirarDaConta(consultar, linha, contaId, quantidade);
      await consultar('INSERT INTO entregas (ordem_item_id, quantidade, data, conta_id) VALUES ($1, $2, $3, $4)', [
        linha.id,
        quantidade,
        new Date().toISOString(),
        contaId,
      ]);
      await registrar(consultar, linha.ordemId, 'entrega', `Entregou ${quantidade}x ${linha.nome}${conta && `, da conta ${conta}`}`, { linhaId: linha.id });
      if (req.body.pago === true) {
        const valor = Math.min(exato(precoUnitario(linha) * quantidade), await faltaPagar(consultar, linha.ordemId));
        if (valor > 0) await registrarPagamento(consultar, linha.ordemId, valor, `, junto com a entrega de ${quantidade}x ${linha.nome}`);
      }
      await atualizarStatus(consultar, linha.ordemId, linha.ordem);
      return linha.ordemId;
    });
    res.status(201).json(await buscarOrdem(ordemId));
  });

  /** Descobre a linha da entrega, trava a linha e só então relê a entrega. */
  const travarEntrega = async (consultar, id) => {
    const [dona] = await consultar('SELECT ordem_item_id AS "linhaId" FROM entregas WHERE id = $1', [id]);
    if (!dona) throw new ErroHttp(404, 'Entrega não encontrada.');
    const linha = await travarLinha(consultar, dona.linhaId);
    const [entrega] = await consultar('SELECT id, quantidade, data, conta_id AS "contaId" FROM entregas WHERE id = $1', [id]);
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
      const diferenca = quantidade - entrega.quantidade;
      if (diferenca) await tirarDaConta(consultar, linha, entrega.contaId, diferenca);
      await consultar('UPDATE entregas SET quantidade = $1, data = $2 WHERE id = $3', [quantidade, data, entrega.id]);
      const mudou = [entrega.quantidade !== quantidade && `${entrega.quantidade}x → ${quantidade}x`, entrega.data !== data && 'data'].filter(Boolean);
      if (mudou.length) {
        await registrar(consultar, linha.ordemId, 'entrega', `Corrigiu uma entrega de ${linha.nome}: ${mudou.join(', ')}`, { linhaId: linha.id });
      }
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  rotas.delete('/entregas/:id', async (req, res) => {
    const ordemId = await db.transacao(async (consultar) => {
      const { linha, entrega } = await travarEntrega(consultar, idDaRota(req.params.id));
      await tirarDaConta(consultar, linha, entrega.contaId, -entrega.quantidade);
      await consultar('DELETE FROM entregas WHERE id = $1', [entrega.id]);
      await registrar(consultar, linha.ordemId, 'entrega', `Excluiu uma entrega de ${entrega.quantidade}x ${linha.nome}`, { linhaId: linha.id });
      return linha.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  // ---- Pagamentos ----
  /** O valor é o que está sendo pago agora: uma parte ou tudo o que falta. */
  const valorPago = (corpo) => {
    const valor = centavos(corpo?.valor, 'o valor pago');
    if (!valor) throw new ErroHttp(400, 'Informe um valor pago maior que zero.');
    return valor;
  };
  /** Se o que falta tem fração de centavo, dá para pagar o centavo cheio: ninguém transfere R$ 55,328. */
  const recusarExcesso = (valor, falta) => {
    if (valor > Math.ceil(falta)) throw new ErroHttp(400, falta > 0 ? `Falta pagar só ${emReais(falta)} desta ordem.` : 'Não falta pagar nada desta ordem. Confira os preços dos itens.');
  };

  rotas.post('/ordens/:id/pagamentos', async (req, res) => {
    const id = await existe(req.params.id);
    const valor = valorPago(req.body);
    await db.transacao(async (consultar) => {
      await travarOrdem(consultar, id);
      recusarExcesso(valor, await faltaPagar(consultar, id));
      await registrarPagamento(consultar, id, valor);
    });
    res.status(201).json(await buscarOrdem(id));
  });

  /** Descobre a ordem do pagamento, trava a ordem e só então relê o pagamento. */
  const travarPagamento = async (consultar, id) => {
    const ler = () => consultar('SELECT id, ordem_id AS "ordemId", valor::float8 AS valor, data FROM pagamentos WHERE id = $1', [id]);
    const [dono] = await ler();
    if (dono) await travarOrdem(consultar, dono.ordemId);
    const [pagamento] = dono ? await ler() : [];
    if (!pagamento) throw new ErroHttp(404, 'Pagamento não encontrado.');
    return pagamento;
  };

  rotas.put('/pagamentos/:id', async (req, res) => {
    const valor = valorPago(req.body);
    const data = momento(req.body.data, 'a data do pagamento');
    const ordemId = await db.transacao(async (consultar) => {
      const p = await travarPagamento(consultar, idDaRota(req.params.id));
      // Só barra o aumento: se a ordem ficou mais barata, um pagamento a mais precisa poder diminuir.
      if (valor > p.valor) recusarExcesso(valor, p.valor + (await faltaPagar(consultar, p.ordemId)));
      await consultar('UPDATE pagamentos SET valor = $1, data = $2 WHERE id = $3', [valor, data, p.id]);
      const mudou = [p.valor !== valor && `${emReais(p.valor)} → ${emReais(valor)}`, p.data !== data && 'data'].filter(Boolean);
      if (mudou.length) await registrar(consultar, p.ordemId, 'pagamento', `Corrigiu um pagamento: ${mudou.join(', ')}`);
      return p.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  rotas.delete('/pagamentos/:id', async (req, res) => {
    const ordemId = await db.transacao(async (consultar) => {
      const p = await travarPagamento(consultar, idDaRota(req.params.id));
      await consultar('DELETE FROM pagamentos WHERE id = $1', [p.id]);
      await registrar(consultar, p.ordemId, 'pagamento', `Excluiu um pagamento de ${emReais(p.valor)}`);
      return p.ordemId;
    });
    res.json(await buscarOrdem(ordemId));
  });

  return rotas;
}

module.exports = { STATUS, rotasOrdens, carregarOrdens, diaNoBrasil };
