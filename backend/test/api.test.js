const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { criarApp } = require('../src/app');
const { abrirLocal, abrirPostgres } = require('../src/db');
const { fotosNaPasta } = require('../src/fotos');

// Com TESTE_DATABASE_URL, este arquivo roda em um Postgres de verdade. As tabelas são esvaziadas a cada teste!
const URL_TESTE = process.env.TESTE_DATABASE_URL;

let pasta, db, servidor, base;

before(async () => {
  db = URL_TESTE ? await abrirPostgres(URL_TESTE) : await abrirLocal();
});
after(() => db.fechar());

beforeEach(async () => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'arcounter-'));
  await db.consultar('TRUNCATE clientes, itens, ordens, ordem_itens, entregas, catalogo, itens_importados, valores_upgrades');
  const app = criarApp({
    db,
    fotos: fotosNaPasta(pasta),
    servirArquivos: (app) => app.use('/uploads', express.static(pasta)),
  });
  servidor = app.listen(0, '127.0.0.1');
  await new Promise((ok) => servidor.once('listening', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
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
    headers: corpo && !form ? { 'Content-Type': 'application/json' } : {},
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
  for (const ruim of [{ nome: ' ' }, { categoria: '' }, { valorVenda: '' }, { valorVenda: -1 }, { valorVenda: 1.5 }]) {
    assert.equal((await api('POST', '/itens', formItem({ ...ok, ...ruim }))).status, 400, JSON.stringify(ruim));
  }
  assert.equal((await api('POST', '/itens', formItem(ok, '<html>', 'text/html'))).status, 400);
  assert.equal((await api('POST', '/itens', formItem(ok, Buffer.alloc(6 * 1024 * 1024)))).status, 400);
  assert.deepEqual(fs.readdirSync(pasta), []);
});

test('entrega parcial: de 10 armas, entregar 1 deixa 9, e fica no histórico', async () => {
  const { linha } = await criarOrdem(10);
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
  assert.equal((await api('POST', rota, { quantidade: 4 })).status, 400);
  assert.equal((await api('POST', rota, { quantidade: 0 })).status, 400);
  assert.equal((await api('POST', rota, { quantidade: 3 })).corpo.itens[0].restante, 0);
  assert.equal((await api('POST', rota, { quantidade: 1 })).status, 400);
});

test('editar e excluir entregas recalcula o que falta', async () => {
  const { linha } = await criarOrdem(10);
  const { corpo } = await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 4 });
  const entrega = corpo.itens[0].entregas[0];
  const rota = `/entregas/${entrega.id}`;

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

  await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 4 });
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 3 })).status, 400);
  assert.equal((await api('PUT', `/ordem-itens/${linha.id}`, { quantidade: 6 })).corpo.itens[0].restante, 2);

  assert.equal((await api('DELETE', `/itens/${item.id}`)).status, 409);
  assert.equal((await api('DELETE', `/ordem-itens/${linha.id}`)).corpo.itens.length, 1);
  assert.equal((await api('DELETE', `/itens/${item.id}`)).status, 204);

  assert.equal((await api('DELETE', rota)).status, 204);
  assert.deepEqual((await api('GET', '/ordens')).corpo, []);
  assert.equal((await db.consultar('SELECT * FROM entregas')).length, 0);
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
  const vazios = { observacoes: '', nota: null, comentarioNota: '' };
  assert.deepEqual(zeca, { id: zeca.id, ...dados, ...vazios });
  const { corpo: ana } = await api('POST', '/clientes', { nome: ' Ána ' });
  assert.deepEqual(ana, { id: ana.id, nome: 'Ána', contato: '', origem: '', ...vazios });
  assert.deepEqual((await api('GET', '/clientes')).corpo.map((c) => c.nome), ['Ána', 'Zeca']);
  assert.equal((await api('POST', '/clientes', { nome: ' ' })).status, 400);
  assert.equal((await api('PUT', '/clientes/999999', dados)).status, 404);

  const { item, ordem } = await criarOrdem(2);
  assert.equal(ordem.cliente, null);
  const itens = [{ itemId: item.id, quantidade: 1 }];
  const nova = await api('POST', '/ordens', { ...DATAS, itens, clienteId: zeca.id });
  assert.deepEqual(nova.corpo.cliente, { id: zeca.id, nome: 'Zeca' });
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

test('observações na ordem e no cliente, e avaliação de meia em meia estrela', async () => {
  const dados = { nome: 'Zeca', contato: '', origem: '', observacoes: 'Paga por Pix\nSó à noite', nota: 4.5, comentarioNota: 'Ótimo' };
  const { corpo: zeca } = await api('POST', '/clientes', dados);
  assert.deepEqual(zeca, { id: zeca.id, ...dados });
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
