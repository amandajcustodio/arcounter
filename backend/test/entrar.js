// Cria e ativa um usuário pela própria API e devolve o cookie da sessão. Sem convite, é o primeiro usuário.
const { codigoDoPasso, passoAtual } = require('../src/totp');

const ACESSO = { primeiroPelaTela: true, cookieSeguro: false };

async function criarConta(base, nome, convite) {
  let cookie;
  const chamar = async (metodo, rota, corpo) => {
    const res = await fetch(`${base}/acesso/${rota}`, {
      method: metodo, headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: JSON.stringify(corpo),
    });
    const lido = await res.json();
    if (!res.ok) throw new Error(lido.erro);
    cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
    return lido;
  };
  convite ??= (await chamar('POST', 'primeiro', { nome, email: `${nome}@teste.com` })).convite;
  const senha = 'uma senha bem longa';
  await chamar('POST', 'ativar', { convite, senha });
  const { segredo } = await chamar('POST', 'autenticador/preparar', {});
  const { codigos } = await chamar('PUT', 'autenticador', { segredo, codigo: codigoDoPasso(segredo, passoAtual()) });
  return { cookie, codigos, segredo, senha };
}

/** A área, no banco, do único usuário dos testes. */
async function areaDoUsuario(db) {
  const [{ id }] = await db.consultar('SELECT id FROM usuarios');
  return db.area(id);
}

module.exports = { ACESSO, criarConta, areaDoUsuario };
