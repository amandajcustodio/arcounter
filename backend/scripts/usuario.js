// Cria um usuário, ou refaz o link de quem já existe com esse e-mail, e mostra o link para criar a senha.
//   npm run usuario -- "Nome da Pessoa" email@exemplo.com [endereço do site]
// Com DATABASE_URL, usa o banco do site; sem ela, o deste computador (pare o servidor antes).
const path = require('node:path');
const { abrirLocal, abrirPostgres } = require('../src/db');
const { criarUsuario, criarConvite } = require('../src/acesso');
const { prepararCatalogo } = require('../src/catalogo');

async function executar() {
  const [nome, email = '', site = 'http://localhost:3000'] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  const pastaDados = process.env.ARCOUNTER_DADOS || path.join(__dirname, '../data');
  const db = url ? await abrirPostgres(url) : await abrirLocal(path.join(pastaDados, 'banco'));
  try {
    const { id, convite } = await db.transacao(async (consultar) => {
      const [existente] = await consultar('SELECT id FROM usuarios WHERE email = $1', [email.trim().toLowerCase()]);
      const id = existente?.id ?? (await criarUsuario(consultar, { nome, email }));
      return { id, convite: await criarConvite(consultar, id) };
    });
    const area = await db.area(id);
    await prepararCatalogo(area);
    const [u] = await db.consultar('SELECT nome, email, administrador FROM usuarios WHERE id = $1', [id]);
    const [t] = await area.consultar('SELECT (SELECT COUNT(*)::int FROM ordens) AS ordens, (SELECT COUNT(*)::int FROM clientes) AS clientes, (SELECT COUNT(*)::int FROM itens) AS itens');
    console.log(`${u.nome} (${u.email}${u.administrador ? ', administrador' : ''})`);
    console.log(`Ordens: ${t.ordens}. Clientes: ${t.clientes}. Itens no catálogo: ${t.itens}.`);
    console.log(`Link para criar a senha, válido por 7 dias e uma única vez:\n${site}/entrar#convite=${convite}`);
  } finally {
    await db.fechar();
  }
}

executar().catch((erro) => {
  console.error('Não deu certo:', erro.message);
  process.exitCode = 1;
});
