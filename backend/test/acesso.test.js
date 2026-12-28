const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { criarApp } = require('../src/app');
const { abrirLocal } = require('../src/db');
const { codigoDoPasso, conferirCodigo, passoAtual } = require('../src/totp');
const { criarEnvio, montarConvite } = require('../src/email');
const { criarUsuario, criarConvite } = require('../src/acesso');
const { criarConta } = require('./entrar');

let db, ip;
const servidores = [];
const apagadas = [];

/** Sobe a API com a configuração pedida e devolve uma função para chamá-la. */
async function subir(acesso) {
  const app = criarApp({ db, fotos: { salvar: async () => '/uploads/x.png', apagar: async (f) => apagadas.push(f) }, preparar: async () => {}, acesso: { cookieSeguro: false, ipDe: () => ip, ...acesso } });
  const servidor = app.listen(0, '127.0.0.1');
  servidores.push(servidor);
  await new Promise((ok) => servidor.once('listening', ok));
  const base = `http://127.0.0.1:${servidor.address().port}/api`;
  const api = async (metodo, rota, corpo, cookie) => {
    const res = await fetch(base + rota, {
      method: metodo,
      headers: { ...(cookie && { cookie }), ...(corpo && { 'Content-Type': 'application/json' }) },
      body: corpo && JSON.stringify(corpo),
    });
    const texto = await res.text();
    return { status: res.status, corpo: texto && JSON.parse(texto), setCookie: res.headers.getSetCookie()[0], cabecalhos: res.headers };
  };
  return { api, base };
}

before(async () => {
  db = await abrirLocal();
});
beforeEach(async () => {
  ip = '1.1.1.1';
  await db.consultar('TRUNCATE usuarios, sessoes, convites, tentativas');
});
after(async () => {
  for (const s of servidores) {
    s.closeAllConnections();
    s.close();
  }
  await db.fechar();
});

/** Código do próximo intervalo: ainda não usado e já aceito. */
const proximo = (segredo) => codigoDoPasso(segredo, passoAtual() + 1);
const sessaoDe = (r) => r.setCookie.split(';')[0];

test('códigos iguais aos exemplos da RFC 6238, com tolerância de um intervalo', () => {
  const segredo = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
  for (const [s, codigo] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) {
    assert.equal(conferirCodigo(segredo, codigo, s * 1000), Math.floor(s / 30));
    assert.notEqual(conferirCodigo(segredo, codigo, (s + 30) * 1000), null);
    assert.equal(conferirCodigo(segredo, codigo, (s + 90) * 1000), null);
  }
});

test('sem sessão, nenhum dado sai nem é alterado', async () => {
  const { api } = await subir({ primeiroPelaTela: true });
  for (const [metodo, rota] of [
    ['GET', '/itens'], ['GET', '/ordens'], ['GET', '/clientes'], ['GET', '/catalogo'], ['GET', '/backups'], ['GET', '/backups/1'],
    ['GET', '/painel'], ['DELETE', '/ordens/1'], ['DELETE', '/clientes/1'], ['POST', '/clientes'], ['POST', '/catalogo/sincronizar'],
    ['GET', '/ITENS'], ['GET', '//itens'], ['GET', '/rota-que-nao-existe'],
    ['GET', '/acesso/conta'], ['POST', '/acesso/usuarios/1/convite'], ['PUT', '/acesso/senha'], ['DELETE', '/acesso/usuarios/1'], ['POST', '/acesso/usuarios'],
  ]) {
    const r = await api(metodo, rota, metodo === 'POST' ? {} : undefined, 'arcounter=inventado');
    assert.equal(r.status, 401, `${metodo} ${rota}`);
  }
});

test('no site, o primeiro usuário não é criado pela tela, e a ativação exige link, senha boa e código do app', async () => {
  const site = await subir({});
  assert.deepEqual((await site.api('GET', '/acesso')).corpo, { nome: null, email: null, faltaApp: false, primeiro: false, fechado: true });
  await assert.rejects(criarConta(site.base, 'Intruso'), /criado pelo servidor/);

  const convite = await db.transacao(async (c) => criarConvite(c, await criarUsuario(c, { nome: 'Léo', email: 'Leo.Silva@Teste.com' })));
  const eu = { email: 'leo.silva@teste.com', senha: 'uma senha bem longa' };
  assert.equal((await site.api('POST', '/acesso/entrar', { ...eu, senha: '' })).status, 400, 'sem ativar, ninguém entra');
  assert.deepEqual((await site.api('POST', '/acesso/convite', { convite })).corpo, { nome: 'Léo', email: eu.email });
  for (const errado of ['errado', '', { a: 1 }]) assert.equal((await site.api('POST', '/acesso/convite', { convite: errado })).status, 400);
  const ativar = (senha = eu.senha) => site.api('POST', '/acesso/ativar', { convite, senha });
  assert.equal((await ativar('curta')).status, 400);
  assert.equal((await ativar('leo.silva 123')).status, 400);
  assert.equal((await site.api('GET', '/acesso')).corpo.fechado, true);
  const juntos = await Promise.all([ativar(), ativar()]);
  assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 400], 'o link só vale uma vez');

  // Só com a senha, dá para ligar o app e mais nada; e quem parou no meio continua entrando com a senha.
  const entrou = await site.api('POST', '/acesso/entrar', eu);
  assert.deepEqual(entrou.corpo, { nome: 'Léo', email: eu.email, faltaApp: true });
  for (const cookie of [sessaoDe(juntos.find((r) => r.status === 201)), sessaoDe(entrou)]) {
    assert.equal((await site.api('GET', '/acesso', undefined, cookie)).corpo.faltaApp, true);
    for (const [m, r] of [['GET', '/ordens'], ['GET', '/backups'], ['POST', '/clientes'], ['GET', '/acesso/conta'], ['PUT', '/acesso/senha'], ['POST', '/acesso/usuarios'], ['POST', '/acesso/confirmar']]) {
      assert.equal((await site.api(m, r, m === 'GET' ? undefined : {}, cookie)).status, 403, r);
    }
  }
  const cookie = sessaoDe(entrou);
  await db.consultar('UPDATE sessoes SET confirmada_ate = 0');
  const { segredo, qr, uri } = (await site.api('POST', '/acesso/autenticador/preparar', {}, cookie)).corpo;
  assert.match(qr, /^data:image\/svg\+xml;base64,/);
  assert.ok(uri.startsWith(`otpauth://totp/ARCounter:leo.silva%40teste.com?secret=${segredo}`));
  assert.equal((await site.api('PUT', '/acesso/autenticador', { segredo, codigo: '000000' }, cookie)).status, 400, 'sem um código certo não liga');
  const ligado = await site.api('PUT', '/acesso/autenticador', { segredo, codigo: codigoDoPasso(segredo, passoAtual()) }, cookie);
  assert.equal(ligado.corpo.codigos.length, 8);
  assert.equal((await site.api('GET', '/ordens', undefined, cookie)).status, 200);
  // Com o app ligado, só a senha não entra mais.
  const semCodigo = await site.api('POST', '/acesso/entrar', eu);
  assert.deepEqual([semCodigo.corpo, semCodigo.setCookie], [{ pedeCodigo: true }, undefined]);

  const local = await subir({ primeiroPelaTela: true });
  await assert.rejects(criarConta(local.base, 'Intruso'), /Já existe/);
});

test('entrar: exige senha e código, que só vale uma vez, e sair encerra a sessão', async () => {
  const { api, base } = await subir({ primeiroPelaTela: true });
  const { segredo, senha, codigos } = await criarConta(base, 'leo');
  const entrar = (corpo) => api('POST', '/acesso/entrar', { email: 'leo@teste.com', senha, ...corpo });
  const erros = [];
  for (const corpo of [
    { codigo: '000000' }, { senha: 'errada errada', codigo: proximo(segredo) }, { email: 'ninguem@teste.com', codigo: proximo(segredo) },
    { codigo: codigoDoPasso(segredo, passoAtual()) }, { senha: { a: 1 }, codigo: ['1'] },
  ]) {
    const r = await entrar(corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.equal(r.setCookie, undefined);
    erros.push(r.corpo.erro);
  }
  assert.equal(new Set(erros).size, 1, 'o erro não diz o que estava errado');

  const codigo = proximo(segredo);
  const juntos = await Promise.all([entrar({ codigo }), entrar({ email: ' LEO@teste.com ', codigo })]);
  assert.deepEqual(juntos.map((r) => r.status).sort(), [200, 400], 'o mesmo código não vale duas vezes');
  const certo = juntos.find((r) => r.status === 200);
  assert.match(certo.setCookie, /HttpOnly/i);
  assert.match(certo.setCookie, /SameSite=Strict/i);
  const cookie = sessaoDe(certo);
  const itens = await api('GET', '/itens', undefined, cookie);
  assert.equal(itens.status, 200);
  assert.equal(itens.cabecalhos.get('cache-control'), 'no-store');
  assert.equal((await api('GET', '/acesso', undefined, cookie)).corpo.nome, 'leo');

  // Código de recuperação: vale no lugar do app, uma única vez.
  assert.equal(codigos.length, 8);
  assert.equal((await entrar({ codigo: codigos[0].toLowerCase() })).status, 200);
  assert.equal((await entrar({ codigo: codigos[0] })).status, 400);
  assert.equal((await api('GET', '/acesso/conta', undefined, cookie)).corpo.codigosRestantes, 7);

  assert.equal((await api('POST', '/acesso/sair', undefined, cookie)).status, 204);
  assert.equal((await api('GET', '/itens', undefined, cookie)).status, 401);

  // Nada que sirva para entrar fica legível no banco, e uma sessão vencida não vale.
  const outra = sessaoDe(await entrar({ codigo: codigos[1] }));
  const gravado = JSON.stringify(await db.consultar('SELECT u.senha, u.recuperacao, s.chave FROM usuarios u JOIN sessoes s ON s.usuario_id = u.id'));
  for (const segredoAberto of [senha, codigos[2], codigos[2].replaceAll('-', ''), outra.split('=')[1]]) assert.ok(!gravado.includes(segredoAberto));
  await db.consultar('UPDATE sessoes SET expira_em = $1', [Date.now() - 1]);
  assert.equal((await api('GET', '/itens', undefined, outra)).status, 401);
});

test('no site, o cookie só trafega por https', async () => {
  const { api } = await subir({ primeiroPelaTela: true, cookieSeguro: true });
  const { convite } = (await api('POST', '/acesso/primeiro', { nome: 'leo', email: 'leo@teste.com' })).corpo;
  const r = await api('POST', '/acesso/ativar', { convite, senha: 'uma senha bem longa' });
  const { segredo } = (await api('POST', '/acesso/autenticador/preparar', {}, sessaoDe(r))).corpo;
  await api('PUT', '/acesso/autenticador', { segredo, codigo: proximo(segredo) }, sessaoDe(r));
  assert.match(r.setCookie, /^__Host-arcounter=.*Path=\/.*Secure/i);
  assert.equal((await api('GET', '/clientes', undefined, sessaoDe(r))).status, 200);
});

test('muitas tentativas bloqueiam aquele endereço, sem trancar quem está em outro', async () => {
  const { api, base } = await subir({ primeiroPelaTela: true });
  const { senha, codigos } = await criarConta(base, 'leo');
  const entrar = (codigo) => api('POST', '/acesso/entrar', { email: 'leo@teste.com', senha, codigo });
  const juntas = await Promise.all(Array.from({ length: 14 }, () => entrar('000000')));
  assert.deepEqual([400, 429].map((s) => juntas.filter((r) => r.status === s).length), [10, 4]);
  assert.equal((await entrar(codigos[0])).status, 429, 'nem com o código certo');
  ip = '2.2.2.2';
  assert.equal((await entrar(codigos[0])).status, 200);
  ip = '1.1.1.1';
  await db.consultar('UPDATE tentativas SET em = em - $1', [16 * 60_000]);
  assert.equal((await entrar(codigos[1])).status, 200, 'passados 15 minutos, libera');
});

test('usuários: link de uso único, confirmação, troca de senha e de app', async () => {
  const { api, base } = await subir({ primeiroPelaTela: true });
  const leo = await criarConta(base, 'leo');
  const novo = (nome) => api('POST', '/acesso/usuarios', { nome, email: `${nome}@teste.com` }, leo.cookie).then((r) => r.corpo.convite);
  const convite = await novo('ana');
  const ana = await criarConta(base, 'ana', convite);
  await assert.rejects(criarConta(base, 'ana', convite), /não vale mais/);
  const vencido = await novo('bia');
  await db.consultar('UPDATE convites SET expira_em = $1', [Date.now() - 1]);
  await assert.rejects(criarConta(base, 'bia', vencido), /não vale mais/);

  // Com o envio configurado, o link vai por e-mail e não aparece; se o envio falhar, aparece.
  const enviados = [];
  const comEmail = await subir({ enviarEmail: async (m) => { if (m.nome === 'falha') throw new Error('fora do ar'); enviados.push(m); } });
  const erroNoConsole = console.error;
  console.error = () => {};
  const criar = async (nome) => (await comEmail.api('POST', '/acesso/usuarios', { nome, email: `${nome}@teste.com` }, leo.cookie)).corpo;
  const [enviado, falhou] = [await criar('caio'), await criar('falha')];
  console.error = erroNoConsole;
  assert.deepEqual([enviado.enviadoPara, enviado.convite, falhou.enviadoPara], ['caio@teste.com', undefined, undefined]);
  assert.ok(falhou.convite);
  const doCaio = enviados[0].link.match(/^http:\/\/127\.0\.0\.1:\d+\/entrar#convite=(.+)$/)[1];
  assert.equal((await api('POST', '/acesso/convite', { convite: doCaio })).corpo.email, 'caio@teste.com');
  await db.consultar("DELETE FROM usuarios WHERE nome IN ('caio', 'falha')");
  const { html, text } = montarConvite({ nome: '<b>Ana</b>', email: 'a@b', link: enviados[0].link });
  assert.ok(!html.includes('<b>Ana') && html.includes(enviados[0].link) && text.includes(enviados[0].link));
  assert.equal(criarEnvio({}), null);
  assert.equal((await api('POST', '/acesso/usuarios', { nome: 'x', email: 'ANA@teste.com' }, leo.cookie)).status, 400, 'e-mail repetido');

  // Só o administrador vê e muda os outros.
  const daAna = (await api('GET', '/acesso/conta', undefined, ana.cookie)).corpo;
  assert.deepEqual([daAna.administrador, daAna.usuarios], [false, []]);
  for (const [m, r] of [['POST', '/usuarios'], ['POST', '/usuarios/1/convite'], ['DELETE', '/usuarios/1']]) {
    assert.equal((await api(m, `/acesso${r}`, m === 'POST' ? { nome: 'caio' } : undefined, ana.cookie)).status, 403, r);
  }

  // Passados os 10 minutos, mexer nas contas pede senha e código de novo; o resto do sistema, não.
  await db.consultar('UPDATE sessoes SET confirmada_ate = 0');
  for (const [m, r] of [['POST', '/usuarios'], ['PUT', '/senha'], ['PUT', '/autenticador'], ['POST', '/autenticador/preparar'], ['DELETE', '/usuarios/1']]) {
    assert.equal((await api(m, `/acesso${r}`, m === 'DELETE' ? undefined : {}, leo.cookie)).status, 403, r);
  }
  assert.equal((await api('GET', '/itens', undefined, leo.cookie)).status, 200);
  assert.equal((await api('POST', '/acesso/confirmar', { senha: 'errada errada', codigo: leo.codigos[0] }, leo.cookie)).status, 400);
  const conta = (await api('POST', '/acesso/confirmar', { senha: leo.senha, codigo: leo.codigos[0] }, leo.cookie)).corpo;
  assert.equal(conta.confirmada, true);
  assert.deepEqual(conta.usuarios.map((u) => [u.email, u.voce, u.ativo]), [['leo@teste.com', true, true], ['ana@teste.com', false, true], ['bia@teste.com', false, false]]);

  // Trocar a senha derruba as outras sessões da conta, mas não a atual nem as de outras pessoas.
  const outroPc = sessaoDe(await api('POST', '/acesso/entrar', { email: 'leo@teste.com', senha: leo.senha, codigo: leo.codigos[1] }));
  assert.equal((await api('PUT', '/acesso/senha', { senha: 'outra senha bem longa' }, leo.cookie)).status, 204);
  assert.equal((await api('GET', '/itens', undefined, outroPc)).status, 401);
  assert.equal((await api('GET', '/itens', undefined, leo.cookie)).status, 200);
  assert.equal((await api('GET', '/itens', undefined, ana.cookie)).status, 200);

  // Trocar o app: o antigo e os códigos antigos param de valer.
  const { segredo } = (await api('POST', '/acesso/autenticador/preparar', {}, leo.cookie)).corpo;
  assert.equal((await api('PUT', '/acesso/autenticador', { segredo, codigo: '000000' }, leo.cookie)).status, 400);
  const novos = (await api('PUT', '/acesso/autenticador', { segredo, codigo: codigoDoPasso(segredo, passoAtual()) }, leo.cookie)).corpo.codigos;
  const entrar = (codigo) => api('POST', '/acesso/entrar', { email: 'leo@teste.com', senha: 'outra senha bem longa', codigo });
  assert.equal((await entrar(proximo(leo.segredo))).status, 400);
  assert.equal((await entrar(leo.codigos[2])).status, 400);
  assert.equal((await entrar(proximo(segredo))).status, 200);
  assert.equal((await entrar(novos[0])).status, 200);
});

test('cada usuário só vê e muda os próprios dados', async () => {
  const { api, base } = await subir({ primeiroPelaTela: true });
  const leo = await criarConta(base, 'leo');
  const convidar = async (nome) => (await api('POST', '/acesso/usuarios', { nome, email: `${nome}@teste.com` }, leo.cookie)).corpo;
  const ana = await criarConta(base, 'ana', (await convidar('ana')).convite);
  const datas = { dataCriacao: '2026-03-02', dataPrevista: '2026-03-09' };
  const criar = async (cookie, nome) => {
    const item = (await api('POST', '/itens', { nome, categoria: 'Itens', valorVenda: 100 }, cookie)).corpo;
    const cliente = (await api('POST', '/clientes', { nome }, cookie)).corpo;
    const conta = (await api('POST', '/contas', { nome, plataforma: 'PC' }, cookie)).corpo;
    const ordem = await api('POST', '/ordens', { ...datas, clienteId: cliente.id, itens: [{ itemId: item.id, quantidade: 3 }] }, cookie);
    assert.equal(ordem.status, 201, JSON.stringify(ordem.corpo));
    return { item, cliente, conta, ordem: ordem.corpo };
  };
  // Tudo ao mesmo tempo, para as conexões se misturarem.
  const [doLeo, daAna] = await Promise.all([criar(leo.cookie, 'do leo'), criar(ana.cookie, 'da ana')]);
  assert.deepEqual([doLeo.ordem.id, daAna.ordem.id], [1, 1], 'cada um tem as ordens numeradas a partir de 1');

  const rotas = ['/itens', '/clientes', '/contas', '/ordens', '/ordens/1', '/itens/1', '/clientes/1', '/painel?inicio=2026-01-01&fim=2026-12-31'];
  const ver = async (cookie) => JSON.stringify(await Promise.all(rotas.map(async (r) => (await api('GET', r, undefined, cookie)).corpo)));
  const [vistoLeo, vistoAna] = await Promise.all([ver(leo.cookie), ver(ana.cookie)]);
  assert.ok(vistoLeo.includes('do leo') && !vistoLeo.includes('da ana'));
  assert.ok(vistoAna.includes('da ana') && !vistoAna.includes('do leo'));

  // O que não existe para a Ana é 404, mesmo existindo para o Leo.
  const extra = (await api('POST', '/clientes', { nome: 'segundo do leo' }, leo.cookie)).corpo;
  assert.equal((await api('GET', `/clientes/${extra.id}`, undefined, ana.cookie)).status, 404);
  assert.equal((await api('DELETE', `/clientes/${extra.id}`, undefined, ana.cookie)).status, 404);
  assert.equal((await api('POST', '/backups', {}, ana.cookie)).status, 201);
  assert.deepEqual((await api('GET', '/backups', undefined, leo.cookie)).corpo, []);
  assert.ok(!JSON.stringify((await api('GET', '/backups/1', undefined, ana.cookie)).corpo).includes('do leo'));
  assert.equal((await api('DELETE', '/ordens/1', undefined, ana.cookie)).status, 204);
  assert.equal((await api('GET', '/ordens/1', undefined, leo.cookie)).status, 200);

  // Quem perde o app recebe outro link e continua com os dados; o acesso antigo só cai quando o link é usado.
  const [, { id: idAna }] = (await api('GET', '/acesso/conta', undefined, leo.cookie)).corpo.usuarios;
  const { convite } = (await api('POST', `/acesso/usuarios/${idAna}/convite`, {}, leo.cookie)).corpo;
  assert.equal((await api('GET', '/itens', undefined, ana.cookie)).status, 200);
  const denovo = await criarConta(base, 'ana', convite);
  assert.equal((await api('GET', '/itens', undefined, ana.cookie)).status, 401);
  assert.equal((await api('GET', '/clientes/1', undefined, denovo.cookie)).corpo.nome, 'da ana');

  // Excluir apaga a área e as fotos daquele usuário, e só dele.
  await (await db.area(idAna)).consultar("UPDATE itens SET foto = '/uploads/ana.png' WHERE id = 1");
  const [{ id: idLeo }] = (await api('GET', '/acesso/conta', undefined, leo.cookie)).corpo.usuarios;
  assert.equal((await api('DELETE', `/acesso/usuarios/${idLeo}`, undefined, leo.cookie)).status, 400);
  assert.equal((await api('DELETE', `/acesso/usuarios/${idAna}`, undefined, leo.cookie)).status, 200);
  assert.deepEqual(apagadas, ['/uploads/ana.png']);
  assert.equal((await api('GET', '/itens', undefined, denovo.cookie)).status, 401);
  assert.deepEqual(await db.consultar("SELECT nspname FROM pg_namespace WHERE nspname = $1", [`dados_${idAna}`]), []);
  await assert.rejects(db.area(idAna), /não existe mais/);
  assert.equal(await ver(leo.cookie), vistoLeo.replace(/(\{"id":1,"nome":"do leo","contato"[^}]*\})/, (c) => `${c},${JSON.stringify(extra)}`));
});
