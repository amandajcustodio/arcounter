const express = require('express');
const { STATUS, carregarOrdens } = require('./ordens');
const { ErroHttp, dia } = require('./validacao');

/** Números do dashboard. O período vale para o dia do lançamento dos itens e para a criação das ordens. */
function rotasPainel(db) {
  const rotas = express.Router();

  rotas.get('/', async (req, res) => {
    const inicio = dia(req.query.inicio, 'a data inicial');
    const fim = dia(req.query.fim, 'a data final');
    if (fim < inicio) throw new ErroHttp(400, 'A data final não pode ser anterior à data inicial.');
    const noPeriodo = (d) => d >= inicio && d <= fim;
    const todas = await carregarOrdens(db.consultar);

    const dias = new Map();
    for (const l of todas.flatMap((o) => o.itens).filter((l) => noPeriodo(l.lancadoEm))) {
      const d = dias.get(l.lancadoEm) ?? { dia: l.lancadoEm, quantidade: 0, valor: 0 };
      d.quantidade += l.quantidade;
      d.valor += l.valorTotal;
      dias.set(l.lancadoEm, d);
    }
    const serie = [...dias.values()].sort((a, b) => a.dia.localeCompare(b.dia));

    const ordens = todas.filter((o) => noPeriodo(o.dataCriacao));
    // Uma ordem cancelada não tem mais nada a fabricar nem a receber.
    const validas = ordens.filter((o) => o.status !== 'cancelada');
    const somar = (lista, fn) => lista.flatMap((o) => o.itens).reduce((s, l) => s + fn(l), 0);

    res.json({
      inicio,
      fim,
      lancados: {
        quantidade: serie.reduce((s, d) => s + d.quantidade, 0),
        valor: serie.reduce((s, d) => s + d.valor, 0),
        serie,
      },
      ordens: {
        total: ordens.length,
        porStatus: Object.fromEntries(STATUS.map((s) => [s, ordens.filter((o) => o.status === s).length])),
        valorTotal: somar(ordens, (l) => l.valorTotal),
        valorValidas: somar(validas, (l) => l.valorTotal),
        valorAtingido: somar(validas, (l) => l.valorConcluido),
        valorRestanteAndamento: somar(
          ordens.filter((o) => o.status === 'em_andamento'),
          (l) => l.valorTotal - l.valorConcluido,
        ),
        itensConcluidos: somar(validas, (l) => l.concluidos),
        itensPendentes: somar(validas, (l) => l.quantidade - l.concluidos),
      },
    });
  });

  return rotas;
}

module.exports = { rotasPainel };
