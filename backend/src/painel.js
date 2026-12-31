const express = require('express');
const { carregarOrdens, diaNoBrasil } = require('./ordens');
const { ErroHttp, dia, exato, inteiro, lista } = require('./validacao');

const somar = (registros) => exato(registros.reduce((s, r) => s + r.total, 0));

/** Soma os registros por grupo. "grupo" devolve { id, nome }. */
function dividir(registros, grupo) {
  const grupos = new Map();
  for (const r of registros) {
    const { id, nome } = grupo(r);
    const g = grupos.get(id) ?? { id, nome, total: 0 };
    g.total = exato(g.total + r.total);
    grupos.set(id, g);
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Um dado do dashboard: o total e as divisões que os gráficos usam. Cada registro é { dia, ordem, linha, total }. */
function medir(todos) {
  const registros = todos.filter((r) => r.total);
  return {
    total: somar(registros),
    tempo: dividir(registros, (r) => ({ id: r.dia, nome: r.dia }))
      .map((g) => ({ dia: g.id, total: g.total }))
      .sort((a, b) => a.dia.localeCompare(b.dia)),
    status: dividir(registros, (r) => ({ id: r.ordem.situacao, nome: r.ordem.situacao })),
    cliente: dividir(registros, ({ ordem: { cliente } }) => (cliente ? { id: String(cliente.id), nome: cliente.nome } : { id: '', nome: 'Sem cliente' })),
    item: dividir(registros.filter((r) => r.linha), ({ linha }) => ({ id: String(linha.itemId), nome: linha.nome })),
  };
}

/**
 * Números do dashboard. O período vale para o dia em que os itens foram lançados, fabricados e entregues; nos dados
 * sobre as ordens, para a criação delas.
 */
function rotasPainel(db) {
  const rotas = express.Router();

  rotas.get('/', async (req, res) => {
    const inicio = dia(req.query.inicio, 'a data inicial');
    const fim = dia(req.query.fim, 'a data final');
    if (fim < inicio) throw new ErroHttp(400, 'A data final não pode ser anterior à data inicial.');
    const noPeriodo = (r) => r.dia !== null && r.dia >= inicio && r.dia <= fim;
    const [todas, datas] = await Promise.all([
      carregarOrdens(db.consultar),
      db.consultar('SELECT ordem_item_id AS "linhaId", quantidade, dia FROM fabricacoes'),
    ]);
    const linhas = todas.flatMap((ordem) => ordem.itens.map((linha) => ({ ordem, linha })));
    const porId = new Map(linhas.map((l) => [l.linha.id, l]));

    // O que aconteceu com os itens, com o valor que cada um tem na ordem.
    const lancados = linhas.map((l) => ({ ...l, dia: l.linha.lancadoEm, quantidade: l.linha.quantidade })).filter(noPeriodo);
    const fabricacoes = datas.filter((f) => porId.has(f.linhaId)).map((f) => ({ ...porId.get(f.linhaId), dia: f.dia, quantidade: f.quantidade }));
    const fabricados = fabricacoes.filter(noPeriodo);
    const entregues = linhas
      .flatMap((l) => l.linha.entregas.map((e) => ({ ...l, dia: diaNoBrasil(e.data), quantidade: e.quantidade })))
      .filter(noPeriodo);
    const quantidade = (registros) => registros.map((r) => ({ ...r, total: r.quantidade }));
    const valor = (registros) => registros.map((r) => ({ ...r, total: r.quantidade * r.linha.valorUnitario }));

    // Como estão agora as ordens criadas no período. Uma cancelada não tem mais nada a fabricar nem a receber.
    const ordens = todas.map((ordem) => ({ ordem, dia: ordem.dataCriacao, total: 1 })).filter(noPeriodo);
    const nasOrdens = (fn, aceita = () => true) =>
      ordens.filter((o) => aceita(o.ordem.status)).flatMap((o) => o.ordem.itens.map((linha) => ({ ...o, linha, total: fn(linha) })));
    const valida = (status) => status !== 'cancelada';
    // Do que foi fabricado antes de o sistema guardar o dia, não dá para saber o período.
    const semDia = fabricacoes.filter((f) => f.dia === null);

    res.json({
      inicio,
      fim,
      medidas: {
        lancadosValor: medir(valor(lancados)),
        lancadosQuantidade: medir(quantidade(lancados)),
        fabricadosValor: medir(valor(fabricados)),
        fabricadosQuantidade: medir(quantidade(fabricados)),
        entreguesValor: medir(valor(entregues)),
        entreguesQuantidade: medir(quantidade(entregues)),
        ordensQuantidade: medir(ordens),
        ordensValor: medir(nasOrdens((l) => l.valorTotal)),
        ordensValorValidas: medir(nasOrdens((l) => l.valorTotal, valida)),
        ordensAtingido: medir(nasOrdens((l) => l.valorConcluido, valida)),
        ordensRestante: medir(nasOrdens((l) => l.valorTotal - l.valorConcluido, (status) => status === 'em_andamento')),
        ordensConcluidos: medir(nasOrdens((l) => l.concluidos, valida)),
        ordensPendentes: medir(nasOrdens((l) => l.quantidade - l.concluidos, valida)),
      },
      fabricadosSemDia: { quantidade: somar(quantidade(semDia)), valor: somar(valor(semDia)) },
    });
  });

  /** Linhas e blocos do dashboard, como o usuário montou; null se ele nunca mexeu. A tela confere o que ainda existe. */
  rotas.get('/arranjo', async (_req, res) => {
    const [gravado] = await db.consultar("SELECT valor FROM preferencias WHERE chave = 'painel'");
    res.json(gravado?.valor ?? null);
  });

  rotas.put('/arranjo', async (req, res) => {
    const escolha = (texto) => {
      if (typeof texto !== 'string' || !/^[a-zA-Z]{0,30}$/.test(texto)) throw new ErroHttp(400, 'Escolha um arranjo válido para o dashboard.');
      return texto;
    };
    const linhas = lista(req.body?.linhas, 'as linhas', 30).map((l) => {
      const colunas = inteiro(l?.colunas, 'a quantidade de colunas', 1);
      if (colunas > 6) throw new ErroHttp(400, 'Uma linha pode ter no máximo 6 colunas.');
      const blocos = lista(l.blocos, 'os blocos', 30).map((b) => ({
        dado: escolha(b?.dado), tipo: escolha(b?.tipo), por: escolha(b?.por), ordem: escolha(b?.ordem),
      }));
      return { colunas, blocos };
    });
    await db.consultar(
      "INSERT INTO preferencias (chave, valor) VALUES ('painel', $1) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor",
      [JSON.stringify(linhas)],
    );
    res.status(204).end();
  });

  return rotas;
}

module.exports = { rotasPainel };
