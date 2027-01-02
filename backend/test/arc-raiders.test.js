// Regras do jogo, com o catálogo real que acompanha o sistema. O banco é criado uma vez para o arquivo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarApp } = require('../src/app');
const { abrirLocal } = require('../src/db');
const { ACESSO, criarConta, areaDoUsuario } = require('./entrar');
const { criarUsuario } = require('../src/acesso');
const { prepararCatalogo, importarCatalogo } = require('../src/catalogo');
const catalogo = require('../src/catalogo/arc-raiders.json');

let db, area, servidor, base, itens, cookie;

before(async () => {
  db = await abrirLocal();
  const fotos = { salvar: async () => '/uploads/x.png', apagar: async () => {} };
  const app = criarApp({ db, fotos, acesso: ACESSO, catalogo: { baixar: async () => { throw new Error('fora do ar'); } } });
  servidor = app.listen(0, '127.0.0.1');
  await new Promise((ok) => servidor.once('listening', ok));
  base = `http://127.0.0.1:${servidor.address().port}/api`;
  ({ cookie } = await criarConta(base, 'teste'));
  area = await areaDoUsuario(db);
  itens = (await api('GET', '/itens')).corpo;
});
after(async () => {
  servidor.closeAllConnections();
  await new Promise((ok) => servidor.close(ok));
  await db.fechar();
});

async function api(metodo, rota, corpo) {
  const res = await fetch(base + rota, {
    method: metodo,
    headers: { cookie, ...(corpo && { 'Content-Type': 'application/json' }) },
    body: corpo && JSON.stringify(corpo),
  });
  return { status: res.status, corpo: res.status === 204 ? null : await res.json() };
}
const achar = (nome) => {
  const item = itens.find((i) => (i.nomeEn ?? i.nome) === nome);
  assert.ok(item, nome);
  return item;
};
const id = (nome) => achar(nome).id;
const DATAS = { dataCriacao: '2026-03-02', dataPrevista: '2026-03-09' };
const novaOrdem = async (linhas, datas = DATAS) => {
  const r = await api('POST', '/ordens', { ...datas, itens: linhas });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo;
};
const recusa = async (promessa, trecho) => {
  const { status, corpo } = await promessa;
  assert.equal(status, 400, JSON.stringify(corpo));
  assert.match(corpo.erro, trecho);
};

test('catálogo: categorias, níveis, nomes, imagens e nada solto', () => {
  assert.equal(itens.length, catalogo.itens.length);
  assert.deepEqual([...new Set(itens.map((i) => i.categoria))].sort(), ['Armas', 'Itens', 'Moeda']);
  assert.deepEqual(
    itens.filter((i) => i.arma === 'il-toro').map((i) => i.nome),
    ['Il Toro 1', 'Il Toro 2', 'Il Toro 3', 'Il Toro 4', 'Il Toro Amplificada'],
  );
  assert.ok(achar('Coins').categoria === 'Moeda');
  // Nome oficial, tradução própria e nível depois do nome.
  assert.deepEqual(['Showstopper', 'Bucket (Backpack Attachment)', 'Hairpin 2'].map((n) => achar(n).nome), [
    'Para-tudo', 'Balde (Acessório de Mochila)', 'Grampo de Cabelo 2',
  ]);
  assert.deepEqual(itens.filter((i) => !i.foto), []);
  assert.deepEqual(itens.flatMap((i) => i.composicao).filter((m) => !m.itemId), []);
  assert.ok(itens.every((i) => i.valorVenda === 0), 'o valor em reais não é inventado');
});

test('attachments: limite, compatibilidade e um por encaixe', async () => {
  const por = (arma, nomes) => api('POST', '/ordens', { ...DATAS, itens: [{ itemId: id(arma), quantidade: 1, attachments: nomes.map(id) }] });
  const cheio = await por('Il Toro 1', ['Shotgun Choke I', 'Vertical Grip I', 'Extended Shotgun Mag I', 'Padded Stock']);
  assert.equal(cheio.corpo.itens[0].attachments.length, 4);
  await recusa(por('Hairpin 1', ['Extended Light Mag I', 'Extended Light Mag II']), /no máximo 1/);
  await recusa(por('Il Toro 1', ['Compensator I']), /não é compatível/);
  await recusa(por('Il Toro 1', ['Vertical Grip I', 'Angled Grip I']), /Só cabe um/);
  await recusa(por('Jupiter', ['Padded Stock']), /no máximo 0/);
  await recusa(por('Metal Parts', ['Padded Stock']), /Só armas/);
});

test('upgrades: só na Amplificada, com pré-requisitos, conflitos e encaixes bloqueados', async () => {
  const por = (arma, upgrades, attachments = []) =>
    api('POST', '/ordens', { ...DATAS, itens: [{ itemId: id(arma), quantidade: 1, upgrades, attachments: attachments.map(id) }] });
  assert.equal((await por('Il Toro Amplificada', ['more-reload', 'slug-rounds'])).status, 201);
  assert.equal((await por('Aphelion Amplificada', ['bigger-mag', 'charged-burst', 'increased-burst', 'incendiary-rounds'])).status, 201);
  await recusa(por('Il Toro 4', ['slug-rounds']), /Somente armas Amplificadas/);
  await recusa(por('Il Toro Amplificada', ['drum-mag']), /não existe para/);
  await recusa(por('Il Toro Amplificada', ['slug-rounds', 'slug-rounds']), /repetido/);
  await recusa(por('Rattler Amplificada', ['drum-mag']), /exige "Recarga Maior"/);
  await recusa(por('Kettle Amplificada', ['x-rounds', 'full-auto']), /não pode ser usado com/);
  await recusa(por('Kettle Amplificada', ['x-rounds'], ['Extended Light Mag I']), /impede usar/);
});

test('cadastro de arma: nível no nome, níveis que existem e edição preservada na sincronização', async () => {
  const nova = { nome: 'Toro especial', categoria: 'Armas', arma: 'il-toro', nivel: 5, valorVenda: 15050 };
  const criada = (await api('POST', '/itens', nova)).corpo;
  assert.equal(criada.nome, 'Toro especial Amplificada');
  assert.equal(criada.valorVenda, 15050);
  assert.equal((await api('PUT', `/itens/${criada.id}`, { nivel: 3 })).corpo.nome, 'Toro especial 3');
  await recusa(api('POST', '/itens', { ...nova, arma: 'jupiter', nivel: 3 }), /não tem nível 3/);
  await recusa(api('POST', '/itens', { ...nova, arma: 'ferro' }), /não tem versão Amplificada/);
  await recusa(api('POST', '/itens', { ...nova, categoria: 'Outra' }), /categoria/);

  const ferro = achar('Ferro 1');
  const excluido = achar('Abyss (Outfit)');
  assert.equal((await api('DELETE', `/itens/${excluido.id}`)).status, 204);
  await api('PUT', `/itens/${ferro.id}`, { descricao: 'Minha descrição', valorVenda: 990 });
  const alterado = structuredClone(catalogo);
  Object.assign(alterado.itens.find((i) => i.nome === 'Ferro 1'), { descricao: 'Do jogo', raridade: 'Nova' });
  await importarCatalogo(area, alterado);
  const depois = (await api('GET', `/itens/${ferro.id}`)).corpo;
  assert.deepEqual([depois.descricao, depois.valorVenda, depois.raridade], ['Minha descrição', 990, 'Nova']);
  assert.equal((await api('GET', `/itens/${excluido.id}`)).status, 404, 'item excluído não volta');
  assert.equal((await api('GET', '/itens')).corpo.length, itens.length, 'nada duplicado');
  await importarCatalogo(area, catalogo);
});

test('materiais: soma os níveis anteriores, attachments e upgrades', async () => {
  const ordem = await novaOrdem([
    { itemId: id('Il Toro Amplificada'), quantidade: 2, upgrades: ['more-reload'], attachments: [id('Vertical Grip II')] },
  ]);
  const total = Object.fromEntries(ordem.materiais.map((m) => [m.nome, m.total]));
  // Níveis 1 a 4: 5+3+4+4 Mechanical Components, 6+1 Simple, 1+1 Heavy; attachment: 2 Mechanical e 3 Duct Tape.
  assert.deepEqual(total, {
    [achar('Mechanical Components').nome]: 36,
    [achar('Simple Gun Parts').nome]: 14,
    [achar('Heavy Gun Parts').nome]: 4,
    [achar('Amplification Module MK. II').nome]: 2,
    [achar('Duct Tape').nome]: 6,
    [achar('Propellant Valve Assembly').nome]: 4,
  });
});

test('materiais restantes: 8, abate 3, restam 5; e munição é feita em lotes', async () => {
  const criar = async (nome, quantidade) =>
    (await api('POST', '/itens', { nome, categoria: 'Itens', valorVenda: 100, composicao: [{ itemId: id('Wires'), quantidade }] })).corpo.id;
  const a = await criar('Item A', 3);
  const b = await criar('Item B', 2);
  let ordem = await novaOrdem([{ itemId: a, quantidade: 2 }, { itemId: b, quantidade: 1 }]);
  ordem = (await api('PUT', `/ordem-itens/${ordem.itens[0].id}/concluidos`, { concluidos: 1 })).corpo;
  const [fios] = ordem.materiais;
  assert.deepEqual([fios.total, fios.abatido, fios.restante], [8, 3, 5]);

  const municao = await novaOrdem([{ itemId: id('Light Ammo'), quantidade: 30 }]); // cada fabricação rende 25
  assert.equal(municao.materiais.find((m) => m.nome === achar('Metal Parts').nome).total, 6);
});

test('valores: congelados na ordem, recalculados com quantidade e configuração', async () => {
  const arma = id('Kettle 1');
  await api('PUT', `/itens/${arma}`, { valorVenda: 15050 });
  await api('PUT', `/itens/${id('Compensator I')}`, { valorVenda: 1000 });
  let ordem = await novaOrdem([{ itemId: arma, quantidade: 1 }, { itemId: arma, quantidade: 3, attachments: [id('Compensator I')] }]);
  const [l1, l2] = ordem.itens;
  assert.deepEqual([l1.valorTotal, l2.valorUnitario, l2.valorTotal], [15050, 16050, 48150]);

  await api('PUT', `/itens/${arma}`, { valorVenda: 20000 });
  ordem = (await api('PUT', `/ordem-itens/${l1.id}`, { quantidade: 2 })).corpo;
  assert.equal(ordem.itens[0].valorTotal, 30100, 'o cadastro não muda uma ordem existente');
  ordem = (await api('PUT', `/ordem-itens/${l1.id}`, { atualizarValores: true })).corpo;
  assert.equal(ordem.itens[0].valorTotal, 40000);
  ordem = (await api('PUT', `/ordem-itens/${l2.id}`, { attachments: [], observacao: 'sem mira' })).corpo;
  assert.deepEqual([ordem.itens[1].valorTotal, ordem.itens[1].observacao], [45150, 'sem mira']);

  const comUpgrade = await api('PUT', '/catalogo/upgrades', { arma: 'il-toro', upgrade: 'slug-rounds', valor: 3000 });
  assert.equal(comUpgrade.status, 200);
  const outra = await novaOrdem([{ itemId: id('Il Toro Amplificada'), quantidade: 1, upgrades: ['slug-rounds'] }]);
  assert.equal(outra.itens[0].valorUnitario, 3000);
});

test('status automático respeita o que foi definido à mão', async () => {
  let ordem = await novaOrdem([{ itemId: id('Wires'), quantidade: 2 }]);
  const linha = ordem.itens[0].id;
  const concluir = async (n) => (await api('PUT', `/ordem-itens/${linha}/concluidos`, { concluidos: n })).corpo.status;
  const definir = (status) => api('PUT', `/ordens/${ordem.id}/status`, { status });

  assert.equal(ordem.status, 'em_andamento', 'a ordem nova já começa em andamento');
  assert.equal(await concluir(1), 'em_andamento');
  assert.equal(await concluir(2), 'concluida');
  assert.equal(await concluir(1), 'em_andamento');
  await definir('pausada');
  assert.equal(await concluir(2), 'pausada');
  await definir('cancelada');
  assert.equal(await concluir(0), 'cancelada');
  await definir('concluida');
  assert.equal(await concluir(1), 'concluida');
  assert.equal((await definir('qualquer')).status, 400);
  assert.equal((await api('PUT', `/ordem-itens/${linha}/concluidos`, { concluidos: 3 })).status, 400);
});

test('só se entrega o que foi concluído, e o que foi entregue não pode ser desmarcado', async () => {
  const { itens: [linha] } = await novaOrdem([{ itemId: id('Wires'), quantidade: 3 }]);
  await recusa(api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 2 }), /Lance antes de entregar/);
  await api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos: 2 });
  const entregue = (await api('POST', `/ordem-itens/${linha.id}/entregas`, { quantidade: 2 })).corpo;
  assert.deepEqual([entregue.itens[0].concluidos, entregue.status], [2, 'em_andamento']);
  await recusa(api('PUT', `/ordem-itens/${linha.id}/concluidos`, { concluidos: 1 }), /entregues 2/);
});

test('ordem encerrada guarda o cadastro da época; reaberta, volta a acompanhar', async () => {
  const { id: item } = (await api('POST', '/itens', {
    nome: 'Nome antigo', categoria: 'Itens', valorVenda: 100, composicao: [{ itemId: id('Wires'), quantidade: 1 }],
  })).corpo;
  const ordem = await novaOrdem([{ itemId: item, quantidade: 1 }]);
  await api('PUT', `/ordem-itens/${ordem.itens[0].id}/concluidos`, { concluidos: 1 });
  await api('PUT', `/itens/${item}`, { nome: 'Nome novo', composicao: [{ itemId: id('Oil'), quantidade: 9 }] });
  const fechada = (await api('GET', `/ordens/${ordem.id}`)).corpo;
  assert.deepEqual([fechada.itens[0].nome, fechada.materiais[0].nome], ['Nome antigo', achar('Wires').nome]);
  const reaberta = (await api('PUT', `/ordens/${ordem.id}/status`, { status: 'em_andamento' })).corpo;
  assert.deepEqual([reaberta.itens[0].nome, reaberta.materiais[0].total], ['Nome novo', 9]);
});

test('dashboard: 6 de 10 itens, valor pelos itens concluídos e filtro de período', async () => {
  const novo = async (nome, valorVenda) => (await api('POST', '/itens', { nome, categoria: 'Itens', valorVenda })).corpo.id;
  const caro = await novo('Caro', 10000);
  const barato = await novo('Barato', 1000);
  const datas = { dataCriacao: '2025-05-10', dataPrevista: '2025-05-20' };
  const ordem = await novaOrdem([{ itemId: caro, quantidade: 4 }, { itemId: barato, quantidade: 6 }], datas);
  await api('PUT', `/ordem-itens/${ordem.itens[1].id}/concluidos`, { concluidos: 6 });
  const cancelada = await novaOrdem([{ itemId: barato, quantidade: 1 }], { ...datas, dataCriacao: '2025-05-11' });
  await api('PUT', `/ordens/${cancelada.id}/status`, { status: 'cancelada' });

  const { corpo } = await api('GET', '/painel?inicio=2025-05-01&fim=2025-05-31');
  const m = corpo.medidas;
  assert.deepEqual([m.lancadosQuantidade.total, m.lancadosValor.total], [11, 47000]);
  assert.deepEqual(m.lancadosQuantidade.tempo, [{ dia: '2025-05-10', total: 10 }, { dia: '2025-05-11', total: 1 }]);
  assert.deepEqual(m.lancadosValor.item.map((g) => [g.nome, g.total]), [['Caro', 40000], ['Barato', 7000]]);
  assert.deepEqual(m.lancadosValor.cliente, [{ id: '', nome: 'Sem cliente', total: 47000 }]);
  assert.deepEqual(m.ordensQuantidade.status.map((g) => [g.id, g.total]).sort(), [['cancelada', 1], ['em_andamento', 1]]);
  assert.deepEqual([m.ordensValor.total, m.ordensValorValidas.total], [47000, 46000]);
  assert.equal(m.ordensAtingido.total, 6000);
  assert.equal(m.ordensRestante.total, 40000);
  assert.deepEqual([m.ordensConcluidos.total, m.ordensPendentes.total], [6, 4]);
  assert.equal((await api('GET', '/painel?inicio=2025-06-01&fim=2025-06-30')).corpo.medidas.ordensQuantidade.total, 0);
  assert.equal((await api('GET', '/painel?inicio=2025-06-01&fim=2025-05-30')).status, 400);
});

test('item usado em receita não é excluído, e material não pode ser ele mesmo', async () => {
  const wires = id('Wires');
  assert.equal((await api('DELETE', `/itens/${id('Queen Reactor')}`)).status, 409);
  await recusa(api('PUT', `/itens/${wires}`, { composicao: [{ itemId: wires, quantidade: 1 }] }), /dele mesmo/);
});

test('ocultos: a sincronização não mostra de novo, e um nível novo de arma oculta entra oculto', async () => {
  const ferros = itens.filter((i) => i.arma === 'ferro' && i.jogoId);
  const r = await api('PUT', '/itens/ocultos', { ids: ferros.map((i) => i.id), oculto: true });
  assert.deepEqual([r.status, r.corpo.length, r.corpo.every((i) => i.oculto)], [200, ferros.length, true]);
  const alterado = structuredClone(catalogo);
  const novo = (jogoId, nome, arma) => ({ ...alterado.itens.find((i) => i.jogoId === `arma-${arma}-1`), jogoId, nome, nomeEn: nome, nomePt: null, composicao: [] });
  alterado.itens.push(novo('arma-ferro-9', 'Ferro teste', 'ferro'), novo('arma-kettle-9', 'Kettle teste', 'kettle'));
  await importarCatalogo(area, alterado);
  const ocultos = (await api('GET', '/itens')).corpo.filter((i) => i.oculto);
  assert.deepEqual(ocultos.map((i) => i.jogoId).sort(), [...ferros.map((i) => i.jogoId), 'arma-ferro-9'].sort());
  await recusa(api('PUT', '/itens/ocultos', { ids: ['x'], oculto: true }), /Confira/);
  await api('PUT', '/itens/ocultos', { ids: ocultos.map((i) => i.id), oculto: false });
  await area.consultar(`DELETE FROM itens WHERE jogo_id IN ('arma-ferro-9', 'arma-kettle-9')`);
});

test('backup: feito antes de sincronizar, e voltar a ele desfaz o catálogo sem mexer nas ordens', async () => {
  const oleo = id('Oil');
  await api('PUT', `/itens/${oleo}`, { valorVenda: 777 });
  const original = (await api('GET', '/itens')).corpo;
  const alterado = structuredClone(catalogo);
  const modelo = alterado.itens.find((i) => i.nome === 'Wires');
  const novo = (jogoId, composicao = []) => ({ ...modelo, jogoId, nome: jogoId, nomeEn: jogoId, nomePt: null, composicao });
  alterado.itens.find((i) => i.nome === 'Oil').raridade = 'Quebrada';
  alterado.itens.push(novo('material-novo'), novo('usado', [{ jogoId: 'material-novo', nome: 'material-novo', quantidade: 2 }]), novo('sem-uso'));
  await importarCatalogo(area, alterado);
  const [{ id: backup, motivo }] = (await api('GET', '/backups')).corpo;
  assert.equal(motivo, 'Antes de buscar novidades');

  const agora = (await api('GET', '/itens')).corpo;
  const por = (jogoId) => agora.find((i) => i.jogoId === jogoId);
  const meu = (await api('POST', '/itens', { nome: 'Cadastrado depois', categoria: 'Itens', valorVenda: 5 })).corpo;
  const ordem = await novaOrdem([{ itemId: por('usado').id, quantidade: 3 }, { itemId: oleo, quantidade: 1 }]);
  await api('PUT', `/itens/${oleo}`, { valorVenda: 1 });
  const semUso = original.find((i) => i.nomeEn === 'Abyss (Outfit)') ?? original.find((i) => i.subcategoria?.startsWith('Cosmético'));
  assert.equal((await api('DELETE', `/itens/${semUso.id}`)).status, 204);

  const volta = await api('POST', `/backups/${backup}/restaurar`);
  assert.deepEqual([volta.status, volta.corpo], [200, { removidos: 1 }]);
  const depois = (await api('GET', '/itens')).corpo;
  const extras = [por('usado').id, por('material-novo').id, meu.id];
  assert.deepEqual(depois.filter((i) => !extras.includes(i.id)), original);
  assert.equal(depois.length, original.length + extras.length);
  assert.deepEqual((await api('GET', `/ordens/${ordem.id}`)).corpo.itens.map((l) => [l.nome, l.valorBase]), ordem.itens.map((l) => [l.nome, l.valorBase]));

  // Voltar também é desfeito, e o que saiu entra de novo na próxima sincronização.
  assert.equal((await api('GET', '/backups')).corpo[0].motivo, 'Antes de voltar a um backup');
  await importarCatalogo(area, alterado);
  assert.ok((await api('GET', '/itens')).corpo.some((i) => i.jogoId === 'sem-uso'));
  const maisNovo = (await api('GET', '/backups')).corpo.find((b) => b.motivo === 'Antes de voltar a um backup');
  assert.equal((await api('POST', `/backups/${maisNovo.id}/restaurar`)).status, 200);
  assert.equal((await api('GET', `/itens/${oleo}`)).corpo.valorVenda, 1);
});

test('backup: voltar mantendo preços e ocultos desfaz só o resto', async () => {
  const [oleo, fios, traje] = [id('Oil'), id('Wires'), itens.findLast((i) => i.subcategoria?.startsWith('Cosmético')).id];
  const upgrade = (valor) => api('PUT', '/catalogo/upgrades', { arma: 'il-toro', upgrade: 'slug-rounds', valor });
  const valorUpgrade = async () => (await api('GET', '/catalogo')).corpo.armas.find((a) => a.id === 'il-toro').upgrades.find((u) => u.id === 'slug-rounds').valor;
  const ver = async (i) => { const { valorVenda, oculto, descricao } = (await api('GET', `/itens/${i}`)).corpo; return [valorVenda, oculto, descricao]; };
  await api('PUT', `/itens/${oleo}`, { valorVenda: 100, descricao: 'antes' });
  await api('PUT', `/itens/${traje}`, { valorVenda: 300 });
  await upgrade(10);
  const [{ id: backup }] = (await api('POST', '/backups')).corpo;

  await api('PUT', `/itens/${oleo}`, { valorVenda: 200, descricao: 'depois' });
  await api('PUT', '/itens/ocultos', { ids: [oleo, fios], oculto: true });
  await upgrade(20);
  assert.equal((await api('DELETE', `/itens/${traje}`)).status, 204);

  assert.equal((await api('POST', `/backups/${backup}/restaurar`, { manterPrecos: true })).status, 200);
  assert.deepEqual(await ver(oleo), [200, true, 'antes']);
  assert.equal((await ver(fios))[1], true);
  assert.equal((await ver(traje))[0], 300, 'item excluído volta com o preço do backup');
  assert.equal(await valorUpgrade(), 20);

  assert.equal((await api('POST', `/backups/${backup}/restaurar`, { manterPrecos: false })).status, 200);
  assert.deepEqual(await ver(oleo), [100, false, 'antes']);
  assert.equal(await valorUpgrade(), 10);
});

test('backup: guarda só os 10 últimos, não apaga o que está sendo usado e dá para baixar', async () => {
  for (let n = 0; n < 11; n++) assert.equal((await api('POST', '/backups')).status, 201);
  const lista = (await api('GET', '/backups')).corpo;
  assert.equal(lista.length, 10);
  assert.equal((await api('POST', `/backups/${lista.at(-1).id}/restaurar`)).status, 200);
  const arquivo = (await api('GET', `/backups/${lista.at(-1).id}`)).corpo;
  assert.equal(arquivo.dados.itens.length, lista.at(-1).itens);
  assert.ok(arquivo.dados.ordens.length);
  assert.equal((await api('GET', '/backups/999999')).status, 404);
});

test('fontes fora do ar: o cadastro continua como está', async () => {
  const antes = (await api('GET', '/itens')).corpo.length;
  await area.consultar(`UPDATE catalogo SET sincronizado_em = '2020-01-01T00:00:00.000Z'`);
  const erro = console.error;
  console.error = () => {};
  assert.equal((await api('POST', '/catalogo/sincronizar')).status, 502);
  console.error = erro;
  assert.equal((await api('GET', '/itens')).corpo.length, antes);
});

test('nomes em inglês já gravados são traduzidos, sem tocar em valores nem no que foi editado', async () => {
  const ordem = await novaOrdem([
    { itemId: id('Canto Amplificada'), quantidade: 2, upgrades: ['sprint-shooting'], attachments: [id('Compensator I')], valorBase: 450 },
  ]);
  const linha = ordem.itens[0].id;
  await api('PUT', `/ordens/${ordem.id}/status`, { status: 'concluida' });
  const certo = (await api('GET', `/ordens/${ordem.id}`)).corpo;
  const meu = id('Oil');
  await api('PUT', `/itens/${meu}`, { nome: 'Meu óleo' });

  // Volta o banco ao que era antes da tradução.
  await area.consultar(`UPDATE itens SET nome = nome_en WHERE jogo_id IS NOT NULL AND id <> $1`, [meu]);
  await area.consultar(`UPDATE catalogo SET dados = dados - 'traducao'`);
  const [gravada] = await area.consultar('SELECT attachments, upgrades, registro FROM ordem_itens WHERE id = $1', [linha]);
  const ingles = JSON.stringify(gravada)
    .replaceAll(achar('Compensator I').nome, 'Compensator I')
    .replaceAll('Tiro em Corrida', 'Sprint Shooting')
    .replaceAll(achar('Magnet').nome, 'Magnet');
  assert.notEqual(ingles, JSON.stringify(gravada));
  const { attachments, upgrades, registro } = JSON.parse(ingles);
  await area.consultar('UPDATE ordem_itens SET attachments = $1, upgrades = $2, registro = $3 WHERE id = $4', [
    ...[attachments, upgrades, registro].map((x) => JSON.stringify(x)), linha,
  ]);

  await prepararCatalogo(area);
  assert.deepEqual((await api('GET', `/ordens/${ordem.id}`)).corpo, certo);
  assert.equal((await api('GET', `/itens/${id('Showstopper')}`)).corpo.nome, 'Para-tudo');
  assert.equal((await api('GET', `/itens/${meu}`)).corpo.nome, 'Meu óleo');
});

test('banco da primeira versão é migrado sem perder valores, entregas ou datas', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'arcounter-v1-'));
  const { PGlite } = require('@electric-sql/pglite');
  const antigo = await PGlite.create(pasta);
  await antigo.exec(`
    CREATE TABLE itens (id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, nome TEXT NOT NULL, categoria TEXT NOT NULL,
      valor_venda INTEGER NOT NULL CHECK (valor_venda >= 0), foto TEXT);
    CREATE TABLE ordens (id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, data_criacao TEXT NOT NULL, data_prevista TEXT NOT NULL);
    CREATE TABLE ordem_itens (id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ordem_id INTEGER NOT NULL REFERENCES ordens(id) ON DELETE CASCADE,
      item_id INTEGER NOT NULL REFERENCES itens(id) ON DELETE RESTRICT, quantidade INTEGER NOT NULL CHECK (quantidade > 0), UNIQUE (ordem_id, item_id));
    CREATE TABLE entregas (id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ordem_item_id INTEGER NOT NULL REFERENCES ordem_itens(id) ON DELETE CASCADE,
      quantidade INTEGER NOT NULL CHECK (quantidade > 0), data TEXT NOT NULL);
    INSERT INTO itens (nome, categoria, valor_venda, foto) VALUES ('Ferro', 'Arma', 1000000000, '/uploads/a.png'), ('wires', 'Material', 7, NULL);
    INSERT INTO ordens (id, data_criacao, data_prevista) OVERRIDING SYSTEM VALUE VALUES (5, '2026-01-06', '2026-01-12'), (2, '2026-01-05', '2026-01-11');
    INSERT INTO ordem_itens (ordem_id, item_id, quantidade) VALUES (2, 1, 10), (5, 2, 2);
    INSERT INTO entregas (ordem_item_id, quantidade, data) VALUES (1, 4, '2026-01-07T10:00:00.000Z'), (2, 2, '2026-01-07T10:00:00.000Z');
  `);
  await antigo.close();
  // O primeiro usuário recebe o que já existia; o segundo começa do zero.
  let banco = await abrirLocal(pasta);
  const [primeiro, segundo] = [await banco.transacao((c) => criarUsuario(c, { nome: 'Léo', email: 'Leo@Teste.com' })), await banco.transacao((c) => criarUsuario(c, { nome: 'Léo', email: 'leo2@teste.com' }))];
  await prepararCatalogo(await banco.area(primeiro));
  assert.deepEqual(await (await banco.area(segundo)).consultar('SELECT id FROM ordens UNION ALL SELECT id FROM itens'), []);
  assert.deepEqual(await banco.consultar('SELECT email, administrador FROM usuarios ORDER BY id'), [
    { email: 'leo@teste.com', administrador: true }, { email: 'leo2@teste.com', administrador: false },
  ]);
  assert.deepEqual((await banco.consultar("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")).map((x) => x.t), ['convites', 'sessoes', 'tentativas', 'usuarios']);
  await banco.fechar();
  banco = await abrirLocal(pasta); // abrir de novo não pode migrar outra vez
  const migrado = await banco.area(primeiro);
  const linhas = await migrado.consultar('SELECT id, nome, categoria, subcategoria, valor_venda::float8 AS v, foto, jogo_id FROM itens WHERE id < 3 ORDER BY id');
  assert.deepEqual(linhas, [
    { id: 1, nome: 'Ferro', categoria: 'Armas', subcategoria: null, v: 100000000000, foto: '/uploads/a.png', jogo_id: null },
    { id: 2, nome: 'wires', categoria: 'Itens', subcategoria: 'Material', v: 700, foto: null, jogo_id: 'wires-recipe' },
  ]);
  assert.deepEqual(await migrado.consultar('SELECT concluidos, lancado_em, valor_base::float8 AS v FROM ordem_itens ORDER BY id'), [
    { concluidos: 4, lancado_em: '2026-01-05', v: 100000000000 },
    { concluidos: 2, lancado_em: '2026-01-06', v: 700 },
  ]);
  assert.deepEqual((await migrado.consultar('SELECT status FROM ordens ORDER BY id')).map((o) => o.status), ['em_andamento', 'concluida']);
  // O histórico começa com o que já se sabia: lançamentos (só o dia) e entregas.
  assert.deepEqual(await migrado.consultar('SELECT ordem_id AS ordem, tipo, em FROM historico ORDER BY ordem_id, id'), [
    { ordem: 1, tipo: 'lancamento', em: '2026-01-05' },
    { ordem: 1, tipo: 'entrega', em: '2026-01-07T10:00:00.000Z' },
    { ordem: 2, tipo: 'lancamento', em: '2026-01-06' },
    { ordem: 2, tipo: 'entrega', em: '2026-01-07T10:00:00.000Z' },
  ]);
  // Do que já estava fabricado não se sabe o dia.
  assert.deepEqual(await migrado.consultar('SELECT quantidade, dia FROM fabricacoes ORDER BY ordem_item_id'), [{ quantidade: 4, dia: null }, { quantidade: 2, dia: null }]);
  // As ordens 2 e 5 viram 1 e 2, com os itens certos, e a próxima é a 3.
  assert.deepEqual(await migrado.consultar('SELECT o.id, o.data_criacao AS dia, oi.item_id AS item FROM ordens o JOIN ordem_itens oi ON oi.ordem_id = o.id ORDER BY o.id'), [
    { id: 1, dia: '2026-01-05', item: 1 },
    { id: 2, dia: '2026-01-06', item: 2 },
  ]);
  assert.deepEqual(await migrado.consultar("INSERT INTO ordens (data_criacao, data_prevista) VALUES ('2026-01-07', '2026-01-08') RETURNING id"), [{ id: 3 }]);
  await assert.rejects(migrado.consultar('INSERT INTO ordem_itens (ordem_id, item_id, quantidade) VALUES (99, 1, 1)'), /foreign key/);
  await banco.fechar();
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('arma amplificada: cada amplificação é lançada separada, e as já lançadas antes disso continuam valendo', async () => {
  const grip = id('Vertical Grip II');
  let ordem = await novaOrdem([{ itemId: id('Il Toro Amplificada'), quantidade: 2, upgrades: ['more-reload'], attachments: [grip] }]);
  const linhaId = ordem.itens[0].id;
  const lancar = async (parte, quantidade = 2) => (ordem = (await api('POST', `/ordem-itens/${linhaId}/lancamentos`, { quantidade, parte })).corpo);
  const estado = () => {
    const [l] = ordem.itens;
    return [l.itemConcluidos, l.upgrades[0]?.concluidos, l.attachments[0].concluidos, l.concluidos, ordem.status];
  };
  const falta = (nome) => ordem.materiais.find((m) => m.nome === achar(nome).nome).restante;

  await lancar('arma');
  await lancar(grip);
  assert.deepEqual(estado(), [2, 0, 2, 0, 'em_andamento'], 'sem a amplificação, a arma não está completa');
  assert.equal(falta('Propellant Valve Assembly'), 4);
  await lancar('more-reload', 1);
  assert.deepEqual([...estado(), falta('Propellant Valve Assembly')], [2, 1, 2, 1, 'em_andamento', 2]);
  await lancar('more-reload', 1);
  assert.deepEqual([...estado(), falta('Propellant Valve Assembly')], [2, 2, 2, 2, 'concluida', 0]);
  assert.match(ordem.historico.find((h) => h.tipo === 'producao').texto, /\(.*Amplificada\)\. Total lançado: 2 de 2/);

  // Trocar a amplificação reabre a arma: a nova ainda não foi lançada.
  ordem = (await api('PUT', `/ordem-itens/${linhaId}`, { upgrades: ['slug-rounds'] })).corpo;
  assert.deepEqual(estado(), [2, 0, 2, 0, 'em_andamento']);

  // Linhas de antes da separação não têm a contagem da amplificação, que seguia a arma.
  await area.consultar(`UPDATE ordem_itens SET concluidos = 1, partes_feitas = $1 WHERE id = $2`, [JSON.stringify({ arma: 2, [grip]: 1 }), linhaId]);
  ordem = (await api('GET', `/ordens/${ordem.id}`)).corpo;
  assert.deepEqual(estado().slice(0, 4), [2, 2, 1, 1]);
});

test('arma e attachments são concluídos separados, e a unidade só fica pronta com todos', async () => {
  const [cano, coronha] = [id('Shotgun Choke I'), id('Padded Stock')];
  let ordem = await novaOrdem([{ itemId: id('Il Toro 1'), quantidade: 2, valorBase: 1000, attachments: [cano, coronha] }]);
  const linhaId = ordem.itens[0].id;
  const marcar = async (concluidos, parte) => {
    const r = await api('PUT', `/ordem-itens/${linhaId}/concluidos`, { concluidos, parte });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    ordem = r.corpo;
  };
  const estado = () => {
    const [l] = ordem.itens;
    return [l.itemConcluidos, ...l.attachments.map((a) => a.concluidos), l.concluidos, ordem.status];
  };
  const falta = () => ordem.materiais.reduce((s, m) => s + m.restante, 0);
  assert.deepEqual(estado(), [0, 0, 0, 0, 'em_andamento']);
  const tudo = falta();

  await marcar(2, 'arma');
  assert.deepEqual(estado(), [2, 0, 0, 0, 'em_andamento'], 'só a arma pronta não conclui a unidade');
  assert.equal(ordem.itens[0].valorConcluido, 0);
  const semArma = falta();
  assert.ok(semArma > 0 && semArma < tudo, 'os materiais da arma saem, os dos attachments ficam');
  const [a, b] = ordem.itens[0].attachments.map((x) => x.itemId);
  await marcar(2, a);
  await marcar(1, b);
  assert.deepEqual(estado(), [2, 2, 1, 1, 'em_andamento']);
  await marcar(2, b);
  assert.deepEqual(estado(), [2, 2, 2, 2, 'concluida']);
  assert.equal(falta(), 0);
  await marcar(0, b);
  assert.deepEqual(estado(), [2, 2, 0, 0, 'em_andamento']);

  await recusa(api('PUT', `/ordem-itens/${linhaId}/concluidos`, { concluidos: 1, parte: 999999 }), /não está mais/);
  await recusa(api('PUT', `/ordem-itens/${linhaId}/concluidos`, { concluidos: 3, parte: 'arma' }), /pedidos 2/);
  await recusa(api('PUT', `/ordem-itens/${linhaId}`, { quantidade: 1 }), /concluídos 2/);

  // Sem todas as peças, a arma não sai; entregue, nenhuma peça volta abaixo disso.
  await recusa(api('POST', `/ordem-itens/${linhaId}/entregas`, { quantidade: 1 }), /agora há 0/);
  await marcar(1, b);
  ordem = (await api('POST', `/ordem-itens/${linhaId}/entregas`, { quantidade: 1 })).corpo;
  assert.deepEqual(estado(), [2, 2, 1, 1, 'em_andamento']);
  await recusa(api('PUT', `/ordem-itens/${linhaId}/concluidos`, { concluidos: 0, parte: b }), /entregues 1/);

  // Tirar o attachment que faltava conclui a arma; colocar de volta reabre, menos no que já foi entregue.
  ordem = (await api('PUT', `/ordem-itens/${linhaId}`, { attachments: [a] })).corpo;
  assert.deepEqual(estado(), [2, 2, 2, 'concluida']);
  ordem = (await api('PUT', `/ordem-itens/${linhaId}`, { attachments: [a, b] })).corpo;
  assert.deepEqual(ordem.itens[0].attachments.map((x) => x.concluidos).sort(), [1, 2]);
  assert.deepEqual([ordem.itens[0].concluidos, ordem.status], [1, 'em_andamento']);

  // Lançar: a peça que falta, sem conta; a arma, em uma conta; ou tudo junto.
  const conta = (await api('POST', '/contas', { nome: 'Leo', plataforma: 'PC' })).corpo.id;
  const lancar = (corpo) => api('POST', `/ordem-itens/${linhaId}/lancamentos`, corpo);
  await recusa(lancar({ quantidade: 1 }), /falta lançar 0/);
  await recusa(lancar({ quantidade: 1, parte: b, contaId: conta }), /Só a arma/);
  ordem = (await lancar({ quantidade: 1, parte: b })).corpo;
  assert.deepEqual([ordem.itens[0].concluidos, ordem.status], [2, 'concluida']);
  ordem = (await lancar({ quantidade: 1, tirar: true })).corpo;
  assert.deepEqual(estado(), [1, 1, 1, 1, 'em_andamento']);
  await recusa(lancar({ quantidade: 1, tirar: true }), /no máximo 0/);
  ordem = (await lancar({ quantidade: 1, contaId: conta })).corpo;
  assert.deepEqual([...estado(), ordem.itens[0].contas[0].quantidade], [2, 2, 2, 2, 'concluida', 1]);

  // Sem "parte", marca a arma inteira.
  await marcar(2);
  assert.deepEqual(estado(), [2, 2, 2, 2, 'concluida']);
  // Sem attachments, tudo segue como antes.
  ordem = (await api('PUT', `/ordem-itens/${linhaId}`, { attachments: [] })).corpo;
  assert.deepEqual(estado(), [2, 2, 'concluida']);
});

test('compradores do item: todos os níveis da arma, attachments encaixados, sem canceladas', async () => {
  const cliente = async (nome, extra = {}) => (await api('POST', '/clientes', { nome, ...extra })).corpo;
  const ana = await cliente('Ana');
  const bia = await cliente('Bia', { nicks: ['BiaGG'], nickExibido: 'BiaGG', nickComNome: true });
  const caio = await cliente('Caio');
  const comprar = (clienteId, dataCriacao, linhas) => novaOrdem(linhas, { dataCriacao, dataPrevista: '2026-06-30', clienteId });
  const compradores = async (nome) => (await api('GET', `/itens/${id(nome)}/compradores`)).corpo;
  const antes = { arma: (await compradores('Kettle 1')).semCliente, peca: (await compradores('Compensator II')).semCliente };

  await comprar(ana.id, '2026-05-01', [
    { itemId: id('Kettle 1'), quantidade: 2 },
    { itemId: id('Kettle 4'), quantidade: 1, attachments: [id('Compensator II')] },
  ]);
  await comprar(ana.id, '2026-05-03', [{ itemId: id('Kettle 1'), quantidade: 3 }]);
  await comprar(bia.id, '2026-05-10', [{ itemId: id('Kettle 4'), quantidade: 1 }, { itemId: id('Compensator II'), quantidade: 4 }]);
  await comprar(null, '2026-05-11', [{ itemId: id('Kettle 1'), quantidade: 5 }]);
  const cancelada = await comprar(caio.id, '2026-05-12', [{ itemId: id('Kettle 1'), quantidade: 9 }]);
  await api('PUT', `/ordens/${cancelada.id}/status`, { status: 'cancelada' });

  const [k1, k4, comp] = ['Kettle 1', 'Kettle 4', 'Compensator II'].map((n) => achar(n).nome);
  const daArma = await compradores('Kettle 1');
  assert.deepEqual(daArma.clientes, [
    { id: bia.id, nome: 'Bia - BiaGG', quantidade: 1, ordens: 1, ultimaCompra: '2026-05-10', itens: [{ nome: k4, quantidade: 1 }] },
    { id: ana.id, nome: 'Ana', quantidade: 6, ordens: 2, ultimaCompra: '2026-05-03', itens: [{ nome: k1, quantidade: 5 }, { nome: k4, quantidade: 1 }] },
  ]);
  assert.equal(daArma.semCliente - antes.arma, 5);
  assert.deepEqual(await compradores('Kettle 4'), daArma, 'qualquer nível mostra a arma inteira');
  const daPeca = await compradores('Compensator II');
  assert.deepEqual(daPeca.clientes.map((c) => [c.nome, c.quantidade, c.itens]), [
    ['Bia - BiaGG', 4, [{ nome: comp, quantidade: 4 }]],
    ['Ana', 1, [{ nome: k4, quantidade: 1 }]],
  ]);
  assert.equal(daPeca.semCliente, antes.peca);

  // Item sem compras, item que não existe, e cliente excluído, que vira "sem cliente".
  assert.deepEqual(await compradores('Coins'), { clientes: [], semCliente: 0 });
  assert.equal((await api('GET', '/itens/999999/compradores')).status, 404);
  await api('DELETE', `/clientes/${bia.id}`);
  const depois = await compradores('Kettle 1');
  assert.deepEqual([depois.clientes.map((c) => c.nome), depois.semCliente - daArma.semCliente], [['Ana'], 1]);
});
