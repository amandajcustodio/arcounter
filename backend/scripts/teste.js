// Ambiente de teste neste computador: banco separado, com um usuário pronto e dados de exemplo.
//   npm run teste   e depois abra http://127.0.0.1:3001/teste, que já entra sem pedir senha nem código.
const path = require('node:path');
const { iniciar } = require('../src/server');
const { codigoDoPasso, passoAtual } = require('../src/totp');

const PORTA = Number(process.env.PORT) || 3001;
// 127.0.0.1, e não localhost: assim o cookie não derruba a sessão de quem usa o sistema na porta 3000.
const SITE = `http://127.0.0.1:${PORTA}`;
const USUARIO = { nome: 'Teste', email: 'teste@exemplo.com' };
const SENHA = 'arcounter-local';

let cookie = '';
async function api(metodo, rota, corpo) {
  const res = await fetch(`${SITE}/api${rota}`, {
    method: metodo,
    headers: { cookie, ...(corpo && { 'Content-Type': 'application/json' }) },
    body: corpo && JSON.stringify(corpo),
  });
  cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
  const lido = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${metodo} ${rota}: ${lido.erro}`);
  return lido;
}

/** Entra pelo login de verdade, calculando o código que o app de autenticação mostraria. */
async function entrar(db) {
  // Cada código só vale uma vez; zerar deixa entrar de novo no mesmo meio minuto.
  const [{ segredo }] = await db.consultar('UPDATE usuarios SET ultimo_passo = 0 WHERE email = $1 RETURNING segredo', [USUARIO.email]);
  await api('POST', '/acesso/entrar', { email: USUARIO.email, senha: SENHA, codigo: codigoDoPasso(segredo, passoAtual()) });
  return cookie;
}

async function criarUsuario() {
  const { convite } = await api('POST', '/acesso/primeiro', USUARIO);
  await api('POST', '/acesso/ativar', { convite, senha: SENHA });
  const { segredo } = await api('POST', '/acesso/autenticador/preparar', {});
  await api('PUT', '/acesso/autenticador', { segredo, codigo: codigoDoPasso(segredo, passoAtual()) });
}

const diasAtras = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() - n * 86_400_000));

/** Ordens dos últimos 25 dias, com um pouco de tudo: clientes, contas, fabricados, entregues e cada status. */
async function criarExemplos(area) {
  const clientes = [];
  for (const [nome, nota] of [['Marina', 5], ['Zeca', 3.5], ['Clã do Norte', null]]) {
    clientes.push(await api('POST', '/clientes', { nome, contato: '', origem: 'Exemplo', observacoes: '', nota, comentarioNota: '' }));
  }
  const contas = [];
  for (const nome of ['Principal', 'Farm 2']) contas.push(await api('POST', '/contas', { nome, plataforma: 'PC' }));
  const itens = (await api('GET', '/itens')).filter((i) => i.categoria === 'Itens' && i.composicao.length);
  // [dias atrás, cliente, [[quantidade, valor em centavos, fabricados, entregues], ...], status escolhido à mão]
  const ordens = [
    [25, 0, [[20, 500, 20, 20], [4, 3000, 4, 4]]],
    [18, 1, [[30, 250, 30, 12]]],
    [12, 2, [[10, 1500, 6, 0], [60, 150, 10, 0]]],
    [9, 0, [[8, 2200, 3, 2]], 'pausada'],
    [6, null, [[15, 400, 0, 0]], 'cancelada'],
    [3, 1, [[12, 900, 5, 5], [2, 7500, 0, 0]]],
    [0, 2, [[40, 300, 0, 0]]],
  ];
  let n = 0;
  for (const [dias, cliente, linhas, status] of ordens) {
    const ordem = await api('POST', '/ordens', {
      dataCriacao: diasAtras(dias), dataPrevista: diasAtras(dias - 10), clienteId: clientes[cliente]?.id ?? null, observacoes: '',
      itens: linhas.map(([quantidade, valorBase]) => ({ itemId: itens[(n++ * 7) % itens.length].id, quantidade, valorBase })),
    });
    for (const [i, [, , fabricados, entregues]] of linhas.entries()) {
      const { id } = ordem.itens[i];
      const dia = Math.max(0, dias - 2 - i);
      if (fabricados) {
        await api('PUT', `/ordem-itens/${id}/concluidos`, { concluidos: fabricados });
        await area.consultar('UPDATE fabricacoes SET dia = $1 WHERE ordem_item_id = $2', [diasAtras(dia), id]);
      }
      if (entregues) {
        const { itens: atuais } = await api('POST', `/ordem-itens/${id}/entregas`, { quantidade: entregues });
        const [entrega] = atuais.find((l) => l.id === id).entregas;
        await api('PUT', `/entregas/${entrega.id}`, { quantidade: entregues, data: new Date(Date.now() - Math.max(0, dia - 1) * 86_400_000).toISOString() });
      }
      const sobra = fabricados - entregues;
      if (sobra > 0) await api('PUT', `/ordem-itens/${id}/contas`, { contas: [{ contaId: contas[i % 2].id, quantidade: sobra }] });
    }
    if (status) await api('PUT', `/ordens/${ordem.id}/status`, { status });
  }
}

async function executar() {
  let banco;
  await iniciar({
    pastaDados: path.join(__dirname, '../data/teste'),
    porta: PORTA,
    rotasExtras(app, db) {
      banco = db;
      app.get('/teste', async (_req, res) => {
        const [nome, valor] = (await entrar(db)).split('=');
        res.cookie(nome, valor, { httpOnly: true, sameSite: 'strict', path: '/' }).redirect('/');
      });
    },
  });
  const [existente] = await banco.consultar('SELECT id FROM usuarios WHERE segredo IS NOT NULL LIMIT 1');
  if (!existente) {
    await criarUsuario();
    const [{ id }] = await banco.consultar('SELECT id FROM usuarios');
    await criarExemplos(await banco.area(id));
  }
  console.log(`Ambiente de teste pronto: ${SITE}/teste`);
}

executar().catch((erro) => {
  console.error('Não foi possível iniciar o ambiente de teste:', erro.message);
  process.exit(1);
});
