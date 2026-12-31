const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { criarApp } = require('../src/app');
const { abrirLocal, abrirPostgres, apagarArea } = require('../src/db');
const { fotosNaPasta } = require('../src/fotos');
const { ACESSO, criarConta, areaDoUsuario } = require('./entrar');

// Com TESTE_DATABASE_URL, este arquivo roda em um Postgres de verdade. Os usuários e os dados deles são apagados a cada teste!
const URL_TESTE = process.env.TESTE_DATABASE_URL;

let pasta, db, servidor, base, cookie;

before(async () => {
  db = URL_TESTE ? await abrirPostgres(URL_TESTE) : await abrirLocal();
});
after(() => db.fechar());

beforeEach(async () => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'arcounter-'));
  // Cada teste cria um usuário, que começa com uma área vazia.
  for (const { id } of await db.consultar('SELECT id FROM usuarios')) await apagarArea(db.consultar, id);
  await db.consultar('TRUNCATE usuarios, sessoes, convites, tentativas');
  const app = criarApp({
    db,
    acesso: ACESSO,
    preparar: async () => {}, // aqui o catálogo do jogo só atrapalharia
    fotos: fotosNaPasta(pasta),
    servirArquivos: (app) => app.use('/uploads', express.static(pasta)),
  });
  servidor = app.listen(0, '127.0.0.1');
  await new Promise((ok) => servidor.once('listening', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
  ({ cookie } = await criarConta(`${base}/api`, 'teste'));
});

afterEach(async () => {
  servidor.closeAllConnections();
  await new Promise((ok) => servidor.close(ok));
  fs.rmSync(pasta, { recursive: true, force: true });
});

async function api(metodo, rota, corpo) {
  const form = corpo instanceof FormData;
  const res = await fetch(`${base}/api${rota}`, {
    method: metodo,
    headers: { cookie, ...(corpo && !form && { 'Content-Type': 'application/json' }) },
    body: form ? corpo : corpo && JSON.stringify(corpo),
  });
  return { status: res.status, corpo: res.status === 204 ? null : await res.json() };
}

function formItem(campos, foto, tipo = 'image/png') {
  const form = new FormData();
  Object.entries(campos).forEach(([k, v]) => form.append(k, String(v)));
  if (foto) form.append('foto', new Blob([foto], { type: tipo }), 'foto.png');
  return form;
}

const criarItem = async (nome = 'Ferro') =>
  (await api('POST', '/itens', formItem({ nome, categoria: 'Armas', nivel: 1, valorVenda: 500 }))).corpo;

const DATAS = { dataCriacao: '2026-01-05', dataPrevista: '2026-01-11' };

const criarOrdem = async (quantidade = 10) => {
  const item = await criarItem();
  const { corpo } = await api('POST', '/ordens', { ...DATAS, itens: [{ itemId: item.id, quantidade }] });
  return { item, ordem: corpo, linha: corpo.itens[0] };
};
/** Só dá para entregar o que já foi lançado. */
const lancarTudo = (linha, quantidade = linha.quantidade) => api('POST', `/ordem-itens/${linha.id}/lancamentos`, { quantidade });

test('CRUD de itens, incluindo troca e remoção da foto', async () => {
  const dados = { nome: 'Ferro', categoria: 'Armas', nivel: 1, valorVenda: 500 };
  const criado = await api('POST', '/itens', formItem(dados, 'a'));
  assert.equal(criado.status, 201);
  assert.equal((await fetch(base + criado.corpo.foto)).status, 200);
  const rota = `/itens/${criado.corpo.id}`;

  const semFotoNova = await api('PUT', rota, formItem({ ...dados, valorVenda: 700 }));
  assert.equal(semFotoNova.corpo.valorVenda, 700);
  assert.equal(semFotoNova.corpo.foto, criado.corpo.foto);

  const trocada = await api('PUT', rota, formItem(dados, 'b'));
  assert.deepEqual(fs.readdirSync(pasta), [path.basename(trocada.corpo.foto)]);

  const removida = await api('PUT', rota, formItem({ ...dados, removerFoto: true }));
  assert.equal(removida.corpo.foto, null);
  assert.deepEqual(fs.readdirSync(pasta), []);

  assert.equal((await api('DELETE', rota)).status, 204);
  assert.equal((await api('GET', rota)).status, 404);
  assert.deepEqual((await api('GET', '/itens')).corpo, []);
});

test('recusa item inválido e arquivo que não é imagem', async () => {
  const ok = { nome: 'X', categoria: 'Armas', nivel: 1, valorVenda: 1 };
  for (const ruim of [{ nome: ' ' }, { categoria: '' }, { valorVenda: '' }, { valorVenda: -1 }, { valorVenda: 1.555 }]) {
    assert.equal((await api('POST', '/itens', formItem({ ...ok, ...ruim }))).status, 400, JSON.stringify(ruim));
  }
  assert.equal((await api('POST', '/itens', formItem(ok, '<html>', 'text/html'))).status, 400);
  assert.equal((await api('POST', '/itens', formItem(ok, Buffer.alloc(6 * 1024 * 1024)))).status, 400);
  assert.deepEqual(fs.readdirSync(pasta), []);
});

test('entrega parcial: de 10 armas, entregar 1 deixa 9, e fica no histórico', async () => {
  const { linha } = await criarOrdem(10);
  await lancarTudo(linha);
  const { status, corpo } = await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 1 });
  assert.equal(status, 201);
  const [atual] = corpo.itens;
  assert.deepEqual([atual.quantidade, atual.entregue, atual.restante], [10, 1, 9]);
  assert.equal(atual.entregas.length, 1);
  assert.equal(atual.entregas[0].quantidade, 1);
});

test('não entrega mais do que falta', async () => {
  const { linha } = await criarOrdem(3);
  const rota = `/ordem-itens/${linha.id}/entregas`;
  const semLancar = await api('POST', rota, { quantidade: 1 });
  assert.equal(semLancar.status, 400);
  assert.match(semLancar.corpo.erro, /Lance antes de entregar/);
  await lancarTudo(linha, 2);
  assert.equal((await api('POST', rota, { quantidade: 3 })).status, 400, 'só 2 foram lançados');
  await lancarTudo(linha, 1);
  assert.equal((await api('POST', rota, { quantidade: 4 })).status, 400);
  assert.equal((await api('POST', rota, { quantidade: 0 })).status, 400);
  assert.equal((await api('POST', rota, { quantidade: 3 })).corpo.itens[0].restante, 0);
  assert.equal((await api('POST', rota, { quantidade: 1 })).status, 400);
});

test('editar e excluir entregas recalcula o que falta', async () => {
  const { linha } = await criarOrdem(10);
  await lancarTudo(linha, 9);
  const { corpo } = await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 4 });
  const entrega = corpo.itens[0].entregas[0];
  const rota = `/entregas/${entrega.id}`;

  assert.equal((await api('PUT', rota, { ...entrega, quantidade: 10 })).status, 400, 'só 9 foram lançados');
  await lancarTudo(linha, 1);
  assert.equal((await api('PUT', rota, { ...entrega, quantidade: 10 })).corpo.itens[0].restante, 0);
  assert.equal((await api('PUT', rota, { ...entrega, quantidade: 11 })).status, 400);
  assert.equal((await api('PUT', rota, { quantidade: 2, data: 'ontem' })).status, 400);

  const [final] = (await api('DELETE', rota)).corpo.itens;
  assert.deepEqual([final.entregue, final.restante, final.entregas.length], [0, 10, 0]);
});

test('ordem: edita datas, adiciona, altera e remove itens, e exclui', async () => {
  const { item, ordem, linha } = await criarOrdem(10);
  const outro = await criarItem('Bandagem');
  const rota = `/ordens/${ordem.id}`;

  assert.equal((await api('PUT', rota, { ...DATAS, dataPrevista: '2026-01-20' })).corpo.dataPrevista, '2026-01-20');
  assert.equal((await api('PUT', rota, { ...DATAS, dataPrevista: '2026-01-01' })).status, 400);
  assert.equal((await api('PUT', rota, { ...DATAS, dataPrevista: '2026-02-30' })).status, 400);

  assert.equal((await api('POST', `${rota}/itens`, { itemId: outro.id, quantidade: 5 })).corpo.itens.length, 2);
  const repetido = await api('POST', `${rota}/itens`, { itemId: item.id, quantidade: 5 });
  assert.equal(repetido.corpo.itens.length, 3);
  await api('DELETE', `/ordem-itens/${repetido.corpo.itens[2].id}`);

  await lancarTudo(linha, 4);
  assert.equal((await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 4 })).status, 201);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 3 })).status, 400);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 6 })).corpo.itens[0].restante, 2);

  assert.equal((await api('DELETE', `/itens/${item.id}`)).status, 409);
  assert.equal((await api('DELETE', `/ordem-itens/${linha.id}`)).corpo.itens.length, 1);
  assert.equal((await api('DELETE', `/itens/${item.id}`)).status, 204);

  assert.equal((await api('DELETE', rota)).status, 204);
  assert.deepEqual((await api('GET', '/ordens')).corpo, []);
  assert.equal((await (await areaDoUsuario(db)).consultar('SELECT * FROM entregas')).length, 0);
});

test('ordem com um item inválido não é gravada pela metade', async () => {
  const item = await criarItem();
  const itens = [{ itemId: item.id, quantidade: 1 }, { itemId: 999, quantidade: 1 }];
  assert.equal((await api('POST', '/ordens', { ...DATAS, itens })).status, 400);
  assert.equal((await api('POST', '/ordens', { ...DATAS, itens: [] })).status, 400);
  assert.deepEqual((await api('GET', '/ordens')).corpo, []);
});

test('entregas simultâneas não passam da quantidade pedida', async () => {
  const { linha, ordem } = await criarOrdem(3);
  await lancarTudo(linha);
  const respostas = await Promise.all(
    Array.from({ length: 8 }, () => api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 1 })),
  );
  assert.equal(respostas.filter((r) => r.status === 201).length, 3);
  assert.equal((await api('GET', `/ordens/${ordem.id}`)).corpo.itens[0].restante, 0);
});

test('endereço inválido devolve 404 e número grande demais devolve 400', async () => {
  for (const rota of ['/ordens/abc', '/ordens/99999999999', '/itens/abc', '/nada']) {
    assert.equal((await api('GET', rota)).status, 404, rota);
  }
  const { linha } = await criarOrdem(1);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 5e9 })).status, 400);
});

test('clientes: CRUD, ligação com a ordem e exclusão sem apagar as ordens', async () => {
  const dados = { nome: 'Zeca', contato: '11 99999-0000', origem: 'Discord' };
  const { status, corpo: zeca } = await api('POST', '/clientes', dados);
  assert.equal(status, 201);
  const vazios = { nicks: [], nickExibido: '', nickComNome: false, observacoes: '', nota: null, comentarioNota: '' };
  assert.deepEqual(zeca, { id: zeca.id, exibicao: 'Zeca', ...dados, ...vazios });
  const { corpo: ana } = await api('POST', '/clientes', { nome: ' Ána ' });
  assert.deepEqual(ana, { id: ana.id, exibicao: 'Ána', nome: 'Ána', contato: '', origem: '', ...vazios });
  assert.deepEqual((await api('GET', '/clientes')).corpo.map((c) => c.nome), ['Ána', 'Zeca']);
  assert.equal((await api('POST', '/clientes', { nome: ' ' })).status, 400);
  assert.equal((await api('PUT', '/clientes/999999', dados)).status, 404);

  const { item, ordem } = await criarOrdem(2);
  assert.equal(ordem.cliente, null);
  const itens = [{ itemId: item.id, quantidade: 1 }];
  const nova = await api('POST', '/ordens', { ...DATAS, itens, clienteId: zeca.id });
  assert.deepEqual(nova.corpo.cliente, { id: zeca.id, nome: 'Zeca', nomes: ['Zeca'] });
  assert.equal((await api('POST', '/ordens', { ...DATAS, itens, clienteId: 999999 })).status, 400);

  assert.equal((await api('PUT', `/ordens/${ordem.id}/cliente`, { clienteId: 999999 })).status, 400);
  assert.equal((await api('PUT', `/ordens/${ordem.id}/cliente`, { clienteId: zeca.id })).corpo.cliente.id, zeca.id);
  // Mudar as datas ou o status não mexe no cliente, e o nome novo aparece nas ordens.
  await api('PUT', `/ordens/${ordem.id}`, DATAS);
  await api('PUT', `/ordens/${ordem.id}/status`, { status: 'concluida' });
  assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, nome: 'José' })).corpo.nome, 'José');
  assert.deepEqual((await api('GET', '/ordens')).corpo.map((o) => o.cliente?.nome), ['José', 'José']);
  assert.equal((await api('PUT', `/ordens/${ordem.id}/cliente`, { clienteId: null })).corpo.cliente, null);

  assert.equal((await api('DELETE', `/clientes/${zeca.id}`)).status, 204);
  assert.equal((await api('GET', `/clientes/${zeca.id}`)).status, 404);
  const depois = (await api('GET', '/ordens')).corpo;
  assert.equal(depois.length, 2);
  assert.ok(depois.every((o) => o.cliente === null));
});

test('nicks do cliente: vários, e o escolhido aparece no lugar do nome', async () => {
  const dados = { nome: 'Zeca', nicks: [' Raider77 ', '', 'ZK', 'ZK'], nickExibido: 'ZK' };
  const { corpo: zeca } = await api('POST', '/clientes', dados);
  assert.deepEqual([zeca.nome, zeca.nicks, zeca.nickExibido, zeca.exibicao], ['Zeca', ['Raider77', 'ZK'], 'ZK', 'ZK']);
  await api('POST', '/clientes', { nome: 'Ana', nicks: ['Zz'], nickExibido: 'Zz' });
  assert.deepEqual((await api('GET', '/clientes')).corpo.map((c) => c.exibicao), ['ZK', 'Zz']);

  const item = await criarItem();
  const { corpo: ordem } = await api('POST', '/ordens', { ...DATAS, itens: [{ itemId: item.id, quantidade: 1 }], clienteId: zeca.id });
  assert.deepEqual(ordem.cliente, { id: zeca.id, nome: 'ZK', nomes: ['Zeca', 'Raider77', 'ZK'] });
  // Nome e nick juntos, com qualquer um dos nicks.
  for (const nick of ['ZK', 'Raider77']) {
    assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, nickExibido: nick, nickComNome: true })).corpo.exibicao, `Zeca - ${nick}`);
    assert.equal((await api('GET', `/ordens/${ordem.id}`)).corpo.cliente.nome, `Zeca - ${nick}`);
  }
  // Sem nick escolhido, não há o que juntar.
  assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, nickExibido: '', nickComNome: true })).corpo.nickComNome, false);
  // Voltar a aparecer pelo nome vale também nas ordens que já existem e no dashboard.
  assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, nickExibido: '' })).corpo.exibicao, 'Zeca');
  assert.equal((await api('GET', `/ordens/${ordem.id}`)).corpo.cliente.nome, 'Zeca');
  const { medidas } = (await api('GET', '/painel?inicio=2026-01-01&fim=2026-12-31')).corpo;
  assert.equal(medidas.ordensQuantidade.cliente[0].nome, 'Zeca');

  for (const ruim of [{ nickExibido: 'Outro' }, { nicks: 'x' }, { nicks: ['x'.repeat(101)] }, { nicks: Array(21).fill('x') }]) {
    assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, ...ruim })).status, 400, JSON.stringify(ruim));
  }
});

test('observações na ordem e no cliente, e avaliação de meia em meia estrela', async () => {
  const dados = { nome: 'Zeca', contato: '', origem: '', observacoes: 'Paga por Pix\nSó à noite', nota: 4.5, comentarioNota: 'Ótimo' };
  const { corpo: zeca } = await api('POST', '/clientes', dados);
  assert.deepEqual(zeca, { id: zeca.id, exibicao: 'Zeca', nicks: [], nickExibido: '', nickComNome: false, ...dados });
  for (const nota of [0, 0.3, 5.5, -1, '4', true]) {
    assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, nota })).status, 400, String(nota));
  }
  for (const nota of [0.5, 5, null]) {
    assert.equal((await api('PUT', `/clientes/${zeca.id}`, { ...dados, nota })).corpo.nota, nota);
  }

  const { item, ordem } = await criarOrdem(1);
  assert.equal(ordem.observacoes, '');
  const itens = [{ itemId: item.id, quantidade: 1 }];
  assert.equal((await api('POST', '/ordens', { ...DATAS, itens, observacoes: ' Urgente ' })).corpo.observacoes, 'Urgente');
  await api('PUT', `/ordens/${ordem.id}/observacoes`, { observacoes: 'Entregar no sábado' });
  // Mudar as datas não apaga a observação.
  assert.equal((await api('PUT', `/ordens/${ordem.id}`, DATAS)).corpo.observacoes, 'Entregar no sábado');
  assert.equal((await api('PUT', `/ordens/${ordem.id}/observacoes`, { observacoes: 'x'.repeat(2001) })).status, 400);
});

test('dashboard: o arranjo das linhas e blocos fica gravado para o usuário', async () => {
  assert.equal((await api('GET', '/painel/arranjo')).corpo, null);
  const numero = { dado: 'ordensValor', tipo: 'numero', por: '', ordem: '' };
  const linhas = [{ colunas: 4, blocos: [numero, numero] }, { colunas: 1, blocos: [] }];
  assert.equal((await api('PUT', '/painel/arranjo', { linhas })).status, 204);
  for (const ruim of [undefined, 'x', [null], [{ colunas: 7, blocos: [] }], [{ colunas: 0, blocos: [] }], [{ colunas: 2 }], [{ colunas: 2, blocos: [{ ...numero, dado: '<b>' }] }]]) {
    assert.equal((await api('PUT', '/painel/arranjo', { linhas: ruim })).status, 400, JSON.stringify(ruim));
  }
  assert.deepEqual((await api('GET', '/painel/arranjo')).corpo, linhas);
  await api('PUT', '/painel/arranjo', { linhas: [] });
  assert.deepEqual((await api('GET', '/painel/arranjo')).corpo, []);
});

test('dashboard: valor lançado, fabricado e entregue no período', async () => {
  const { linha } = await criarOrdem(10); // lançada em 2026-01-05
  const unidade = linha.valorUnitario;
  assert.ok(unidade > 0);
  const area = await areaDoUsuario(db);
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const ver = async (inicio, fim = inicio) => {
    const { medidas } = (await api('GET', `/painel?inicio=${inicio}&fim=${fim}`)).corpo;
    return ['lancados', 'fabricados', 'entregues'].map((m) => {
      const quantidade = medidas[`${m}Quantidade`].total;
      assert.equal(medidas[`${m}Valor`].total, quantidade * unidade);
      return quantidade;
    });
  };
  const fabricar = (concluidos) => api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos });

  await fabricar(4);
  await area.consultar("UPDATE fabricacoes SET dia = '2026-01-06'"); // como se fosse outro dia
  await fabricar(7);
  assert.deepEqual([await ver('2026-01-05'), await ver('2026-01-06'), await ver(hoje)], [[10, 0, 0], [0, 4, 0], [0, 3, 0]]);
  // Desmarcar tira primeiro do mais novo.
  await fabricar(3);
  assert.deepEqual([await ver('2026-01-06'), await ver(hoje)], [[0, 3, 0], [0, 0, 0]]);

  // 01:30 em UTC ainda é o dia anterior no Brasil.
  await fabricar(5);
  const { corpo } = await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 5 });
  assert.deepEqual(await ver(hoje), [0, 2, 5]);
  await api('PUT', `/entregas/${corpo.itens[0].entregas[0].id}`, { quantidade: 5, data: '2026-01-08T01:30:00.000Z' });
  assert.deepEqual([await ver('2026-01-07'), await ver('2026-01-08')], [[0, 0, 5], [0, 0, 0]]);
  assert.deepEqual(await ver('2026-01-05', hoje), [10, 5, 5]);

  await area.consultar('UPDATE fabricacoes SET dia = NULL');
  const { medidas, fabricadosSemDia } = (await api('GET', `/painel?inicio=2026-01-01&fim=${hoje}`)).corpo;
  assert.deepEqual([medidas.fabricadosValor.total, fabricadosSemDia], [0, { quantidade: 5, valor: 5 * unidade }]);
});

test('contas: CRUD e em quais cada item da ordem está guardado', async () => {
  const { corpo: pc } = await api('POST', '/contas', { nome: 'Principal', plataforma: 'Steam', email: 'a@b.com' });
  assert.deepEqual(pc, { id: pc.id, nome: 'Principal', plataforma: 'Steam', email: 'a@b.com' });
  const { corpo: ps } = await api('POST', '/contas', { nome: 'Farm 2', plataforma: 'PS5' });
  assert.equal(ps.email, '');
  for (const ruim of [{ nome: '', plataforma: 'PC' }, { nome: 'x', plataforma: ' ' }, { nome: 'x', plataforma: 'PC', email: 'sem arroba' }]) {
    assert.equal((await api('POST', '/contas', ruim)).status, 400);
  }
  assert.equal((await api('PUT', `/contas/${ps.id}`, { nome: 'Alternativa', plataforma: 'PS5' })).corpo.nome, 'Alternativa');
  assert.deepEqual((await api('GET', '/contas')).corpo.map((c) => c.nome), ['Alternativa', 'Principal']);

  const { linha, ordem } = await criarOrdem(10);
  assert.deepEqual(linha.contas, []);
  const guardar = (...contas) => api('PUT', `/ordem-itens/${linha.id}/contas`, { contas: contas.map(([contaId, quantidade]) => ({ contaId, quantidade })) });
  // Só dá para guardar o que já foi fabricado, e não dá para "desfabricar" o que está guardado.
  const fabricar = (concluidos) => api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos });
  assert.equal((await guardar([pc.id, 1])).status, 400);
  await fabricar(5);
  assert.equal((await guardar([pc.id, 5], [ps.id, 5])).status, 400);
  assert.equal((await guardar([pc.id, 3], [ps.id, 2])).status, 200);
  assert.equal((await fabricar(4)).status, 400);
  assert.equal((await fabricar(10)).status, 200);
  assert.deepEqual((await guardar([pc.id, 6], [ps.id, 4])).corpo.itens[0].contas, [
    { id: ps.id, nome: 'Alternativa', plataforma: 'PS5', quantidade: 4 },
    { id: pc.id, nome: 'Principal', plataforma: 'Steam', quantidade: 6 },
  ]);
  // Nada muda quando a lista é recusada.
  for (const ruim of [[[pc.id, 7], [ps.id, 4]], [[pc.id, 1], [pc.id, 1]], [[pc.id, 0]], [[pc.id, 1], [999999, 1]]]) {
    assert.equal((await guardar(...ruim)).status, 400, JSON.stringify(ruim));
  }
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 9 })).status, 400);
  assert.equal((await guardar([pc.id, 3], [ps.id, 2])).status, 200);
  assert.equal((await fabricar(9)).status, 200);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 9 })).status, 200);

  // Excluir uma conta não mexe na ordem nem no que está nas outras.
  assert.equal((await api('DELETE', `/contas/${pc.id}`)).status, 204);
  assert.deepEqual((await api('GET', `/ordens/${ordem.id}`)).corpo.itens[0].contas.map((c) => [c.id, c.quantidade]), [[ps.id, 2]]);
  assert.equal((await api('DELETE', `/ordem-itens/${linha.id}`)).status, 200);
  assert.equal((await api('GET', '/contas')).corpo.length, 1);
});

test('lançar em uma conta e entregar dela: o total lançado não diminui com as entregas', async () => {
  const conta = async (nome) => (await api('POST', '/contas', { nome, plataforma: 'PC' })).corpo.id;
  const [leo, lele] = [await conta('Leo'), await conta('Lele')];
  const { ordem, linha } = await criarOrdem(10);
  const lancar = (quantidade, contaId, extra) => api('POST', `/ordem-itens/${linha.id}/lancamentos`, { quantidade, contaId, ...extra });
  const entregar = (quantidade, contaId) => api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade, contaId });
  /** [lançados, entregues, em Leo, em Lele] */
  const estado = async () => {
    const [l] = (await api('GET', `/ordens/${ordem.id}`)).corpo.itens;
    const em = (id) => l.contas.find((c) => c.id === id)?.quantidade ?? 0;
    return [l.concluidos, l.entregue, em(leo), em(lele)];
  };

  assert.equal((await lancar(4, leo)).status, 201);
  assert.equal((await lancar(2, leo)).status, 201);
  assert.equal((await lancar(1, lele)).status, 201);
  assert.deepEqual(await estado(), [7, 0, 6, 1]);
  for (const ruim of [[4, leo], [0, leo], [1, 999999]]) assert.equal((await lancar(...ruim)).status, 400);

  const { corpo } = await entregar(5, leo);
  assert.equal(corpo.itens[0].entregas[0].conta, 'Leo');
  assert.deepEqual(await estado(), [7, 5, 1, 1]);
  // Não sai de uma conta mais do que ela tem, nem se guarda de novo o que já foi entregue.
  assert.equal((await entregar(2, leo)).status, 400);
  assert.equal((await entregar(4)).status, 400);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}/contas`, { contas: [{ contaId: leo, quantidade: 3 }] })).status, 400);
  assert.deepEqual(await estado(), [7, 5, 1, 1]);

  // Corrigir ou excluir a entrega devolve para a conta de onde ela saiu.
  const entrega = corpo.itens[0].entregas[0];
  const corrigir = (quantidade) => api('PUT', `/entregas/${entrega.id}`, { quantidade, data: entrega.data });
  await corrigir(3);
  assert.deepEqual(await estado(), [7, 3, 3, 1]);
  assert.equal((await corrigir(7)).status, 400);
  await api('DELETE', `/entregas/${entrega.id}`);
  assert.deepEqual(await estado(), [7, 0, 6, 1]);

  // Desfazer um lançamento errado sai do total e da conta.
  assert.equal((await lancar(2, lele, { tirar: true })).status, 400);
  assert.equal((await lancar(1, undefined, { tirar: true })).status, 400);
  assert.equal((await lancar(1, lele, { tirar: true })).status, 201);
  assert.deepEqual(await estado(), [6, 0, 6, 0]);

  // Sem conta, só sai o que está avulso: nem o que não foi lançado, nem o que está nas contas.
  assert.equal((await entregar(2)).status, 400);
  await lancar(2);
  assert.equal((await entregar(3)).status, 400);
  assert.equal((await entregar(2)).status, 201);
  assert.deepEqual(await estado(), [8, 2, 6, 0]);
  await lancar(2, lele);
  await entregar(6, leo);
  assert.equal((await entregar(2, lele)).corpo.status, 'concluida');
  assert.deepEqual(await estado(), [10, 10, 0, 0]);
  const { historico } = (await api('GET', `/ordens/${ordem.id}`)).corpo;
  const nome = linha.nome;
  for (const texto of [
    `Lançou 2x ${nome}, na conta Leo. Total lançado: 6 de 10`, `Entregou 5x ${nome}, da conta Leo`,
    `Tirou dos lançados 1x ${nome}, da conta Lele. Total lançado: 6 de 10`,
  ]) assert.ok(historico.some((h) => h.texto === texto), texto);

  // Excluída a conta, a entrega continua, só sem dizer de onde saiu.
  await api('DELETE', `/contas/${leo}`);
  assert.equal((await api('GET', `/ordens/${ordem.id}`)).corpo.itens[0].entregue, 10);
});

test('lançamentos simultâneos não passam da quantidade pedida', async () => {
  const { ordem, linha } = await criarOrdem(5);
  const respostas = await Promise.all(Array.from({ length: 8 }, () => api('POST', `/ordem-itens/${linha.id}/lancamentos`, { quantidade: 1 })));
  assert.equal(respostas.filter((r) => r.status === 201).length, 5);
  assert.equal((await api('GET', `/ordens/${ordem.id}`)).corpo.itens[0].concluidos, 5);
});

test('contas a mais do que o fabricado, de antes do limite: dá para fabricar mais e para corrigir', async () => {
  const { corpo: conta } = await api('POST', '/contas', { nome: 'Leo', plataforma: 'PC' });
  const { linha } = await criarOrdem(60);
  const fabricar = (concluidos) => api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos });
  await fabricar(10);
  await (await areaDoUsuario(db)).consultar('INSERT INTO ordem_item_contas VALUES ($1, $2, 20)', [linha.id, conta.id]);
  assert.equal((await fabricar(9)).status, 400);
  assert.equal((await fabricar(15)).status, 200);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}/contas`, { contas: [{ contaId: conta.id, quantidade: 15 }] })).status, 200);
});

test('histórico da ordem: registra o que acontece com os itens, do mais novo para o mais antigo', async () => {
  const { corpo: conta } = await api('POST', '/contas', { nome: 'Leo', plataforma: 'PC' });
  const { item, ordem, linha } = await criarOrdem(10);
  const { nome } = linha;
  const textos = async () => (await api('GET', `/ordens/${ordem.id}`)).corpo.historico.map((h) => h.texto);
  const fabricar = (concluidos) => api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos });
  assert.deepEqual(await textos(), [`Adicionou 10x ${nome} à ordem`]);

  // Cliques seguidos viram uma linha só, e desfazer não deixa rastro.
  for (const n of [1, 2, 3]) await fabricar(n);
  const fabricou = `Fabricados de ${nome}: 0 → 3, de 10`;
  assert.deepEqual((await textos()).toSorted(), [fabricou, `Adicionou 10x ${nome} à ordem`].toSorted());
  await fabricar(0);
  assert.ok(!(await textos()).some((t) => t.startsWith('Fabricados')));
  await fabricar(3);

  const contas = [{ contaId: conta.id, quantidade: 3 }];
  await api('PUT', `/ordem-itens/${linha.id}/contas`, { contas });
  await api('PUT', `/ordem-itens/${linha.id}/contas`, { contas }); // igual: nada a registrar
  await api('PUT', `/ordem-itens/${linha.id}/contas`, { contas: [] });
  await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 8, observacao: 'rápido' });
  await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 8 });
  const { corpo } = await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 2 });
  const [entrega] = corpo.itens[0].entregas;
  await api('PUT', `/entregas/${entrega.id}`, { quantidade: 1, data: entrega.data });
  await api('DELETE', `/entregas/${entrega.id}`);
  assert.equal((await fabricar(99)).status, 400); // recusado: nada a registrar
  await api('POST', `/ordens/${ordem.id}/itens`, { itemId: item.id, quantidade: 4 });
  await api('DELETE', `/ordem-itens/${linha.id}`);
  assert.deepEqual((await textos()).filter((t) => !t.startsWith('Status')), [
    `Removeu 8x ${nome} da ordem`,
    `Adicionou 4x ${nome} à ordem`,
    `Excluiu uma entrega de 1x ${nome}`,
    `Corrigiu uma entrega de ${nome}: 2x → 1x`,
    `Entregou 2x ${nome}`,
    `Editou ${nome}: quantidade 10 → 8, observação`,
    `Tirou ${nome} das contas`,
    `Guardou ${nome} em: 3x Leo`,
    fabricou,
    `Adicionou 10x ${nome} à ordem`,
  ]);
  assert.equal((await api('DELETE', `/ordens/${ordem.id}`)).status, 204);
});

test('pagamentos: parciais, até o total, com correção e exclusão', async () => {
  const { ordem, linha } = await criarOrdem(10); // 10 x R$ 5,00
  const rota = `/ordens/${ordem.id}/pagamentos`;
  assert.deepEqual([ordem.valorPago, ordem.pagamentos], [0, []]);
  for (const valor of [0, -1, 1.555, 'x', undefined, 5001]) assert.equal((await api('POST', rota, { valor })).status, 400, String(valor));

  // Dá para pagar antes de lançar e de entregar, e isso não muda o status.
  const { status, corpo } = await api('POST', rota, { valor: 2000 });
  assert.deepEqual([status, corpo.valorPago, corpo.itens[0].valorEntregue, corpo.status], [201, 2000, 0, 'em_andamento']);
  const [p] = corpo.pagamentos;
  assert.equal((await api('POST', rota, { valor: 3001 })).status, 400);
  assert.equal((await api('PUT', `/pagamentos/${p.id}`, { ...p, valor: 5001 })).status, 400);
  assert.equal((await api('PUT', `/pagamentos/${p.id}`, { valor: 1000, data: 'ontem' })).status, 400);
  assert.equal((await api('PUT', `/pagamentos/${p.id}`, { ...p, valor: 5000 })).corpo.valorPago, 5000);

  // A ordem ficou mais barata: o pago a mais continua registrado e pode diminuir.
  const barata = (await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 6 })).corpo;
  assert.equal(barata.valorPago, 5000);
  assert.equal((await api('PUT', `/pagamentos/${p.id}`, { ...p, valor: 4000 })).status, 200);
  assert.equal((await api('PUT', `/pagamentos/${p.id}`, { ...p, valor: 4001 })).status, 400);

  const final = (await api('DELETE', `/pagamentos/${p.id}`)).corpo;
  assert.deepEqual([final.valorPago, final.pagamentos], [0, []]);
  assert.equal((await api('DELETE', `/pagamentos/${p.id}`)).status, 404);
  assert.deepEqual(final.historico.filter((h) => h.tipo === 'pagamento').map((h) => h.texto), [
    'Excluiu um pagamento de R$ 40,00', 'Corrigiu um pagamento: R$ 50,00 → R$ 40,00', 'Corrigiu um pagamento: R$ 20,00 → R$ 50,00', 'Pagamento de R$ 20,00',
  ]);

  const simultaneos = await Promise.all(Array.from({ length: 5 }, () => api('POST', rota, { valor: 1500 })));
  assert.equal(simultaneos.filter((r) => r.status === 201).length, 2, 'não passa dos R$ 30,00');
  assert.equal((await api('DELETE', `/ordens/${ordem.id}`)).status, 204);
  assert.equal((await (await areaDoUsuario(db)).consultar('SELECT * FROM pagamentos')).length, 0);
});

test('valores com mais de 2 casas: preço, totais, pagamentos e dashboard, sem arredondar', async () => {
  const { corpo: item } = await api('POST', '/itens', { nome: 'Módulos de Êxodo', categoria: 'Itens', valorVenda: 41.6 });
  assert.equal(item.valorVenda, 41.6);
  assert.equal((await api('PUT', `/itens/${item.id}`, { valorVenda: 41.625 })).status, 400);
  const novaOrdem = async () => {
    const itens = [{ itemId: item.id, quantidade: 3 }];
    const { corpo } = await api('POST', '/ordens', { dataCriacao: '2031-07-01', dataPrevista: '2031-07-10', itens });
    return corpo;
  };
  const ordem = await novaOrdem();
  const [linha] = ordem.itens;
  assert.deepEqual([linha.valorBase, linha.valorUnitario, linha.valorTotal], [41.6, 41.6, 124.8]);
  await api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos: 3 });
  let atual;
  for (const esperado of [41.6, 83.2, 124.8]) {
    atual = (await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 1, pago: true })).corpo;
    assert.deepEqual([atual.itens[0].valorEntregue, atual.valorPago], [esperado, esperado]);
  }
  assert.equal(atual.situacao, 'entregue');
  assert.ok(atual.historico.some((h) => h.texto.startsWith('Pagamento de R$ 0,416,')));

  // R$ 1,248: dá para pagar uma parte com mais casas, o centavo cheio do que falta, e nada além disso.
  const outra = await novaOrdem();
  const pagar = (valor) => api('POST', `/ordens/${outra.id}/pagamentos`, { valor });
  assert.equal((await pagar(24.85)).corpo.valorPago, 24.85);
  assert.equal((await pagar(101)).status, 400);
  assert.equal((await pagar(100)).corpo.valorPago, 124.85);
  assert.equal((await pagar(0.01)).status, 400);
  const { medidas } = (await api('GET', '/painel?inicio=2031-07-01&fim=2031-07-01')).corpo;
  assert.deepEqual([medidas.ordensValor.total, medidas.ordensValor.item[0].total], [249.6, 249.6]);
});

test('entregar dando baixa no pagamento, e a ordem concluída e entregue aparece como Entregue', async () => {
  const { ordem, linha } = await criarOrdem(10);
  const entregar = async (quantidade, pago) => (await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade, pago })).corpo;
  const valores = (o) => [o.itens[0].valorEntregue, o.valorPago, o.status, o.situacao];

  await lancarTudo(linha, 6);
  assert.deepEqual(valores(await entregar(2, true)), [1000, 1000, 'em_andamento', 'em_andamento']);
  assert.deepEqual(valores(await entregar(3)), [2500, 1000, 'em_andamento', 'em_andamento']);
  const recusada = await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 5, pago: true });
  assert.equal(recusada.status, 400);
  assert.deepEqual(valores((await lancarTudo(linha, 4)).corpo), [2500, 1000, 'concluida', 'concluida'], 'recusada, não pagou nada');
  await api('POST', `/ordens/${ordem.id}/pagamentos`, { valor: 3000 });
  // Só falta pagar R$ 10,00, e a baixa para aí.
  const toda = await entregar(5, true);
  assert.deepEqual(valores(toda), [5000, 5000, 'concluida', 'entregue']);
  assert.equal((await api('GET', '/ordens')).corpo[0].situacao, 'entregue');
  const painel = (await api('GET', '/painel?inicio=2026-01-01&fim=2026-01-31')).corpo;
  assert.deepEqual(painel.medidas.ordensQuantidade.status, [{ id: 'entregue', nome: 'entregue', total: 1 }]);

  // Excluir a entrega tira de Entregue, e o pagamento continua.
  const menos = (await api('DELETE', `/entregas/${toda.itens[0].entregas[0].id}`)).corpo;
  assert.deepEqual(valores(menos), [2500, 5000, 'concluida', 'concluida']);
});
