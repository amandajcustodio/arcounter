/*
 * Login com senha e app de autenticação. A sessão fica em um cookie que o JavaScript da página não lê;
 * no banco só existem os resumos (hash) da senha, da sessão, dos convites e dos códigos de recuperação.
 *
 * Todo usuário nasce sem senha e recebe um link (convite). Com ele, escolhe a senha e já entra, mas só vê os dados depois de
 * ligar o app de autenticação. Quem perde o app e os códigos recebe outro link e continua com os mesmos dados. O primeiro usuário é o administrador: só ele cria e exclui os outros, mas não vê os dados deles.
 */
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const express = require('express');
const qrcode = require('qrcode-generator');
const { ErroHttp, idDaRota, texto, email: lerEmail } = require('./validacao');
const { novoSegredo, segredoValido, conferirCodigo } = require('./totp');
const { travarAreas, herdarDados, apagarArea } = require('./db');

const scrypt = promisify(crypto.scrypt);
const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
const DURACAO_SESSAO = 30 * DIA;
const DURACAO_CONVITE = 7 * DIA;
/** Depois de entrar ou confirmar a identidade, por quanto tempo dá para mexer nos acessos. */
const DURACAO_CONFIRMACAO = 10 * MINUTO;
const JANELA_TENTATIVAS = 15 * MINUTO;
const TENTATIVAS_POR_IP = 10;
/** Bem mais alto, para um estranho não conseguir trancar a conta dos outros facilmente. */
const TENTATIVAS_POR_USUARIO = 100;

const resumir = (texto) => crypto.createHash('sha256').update(texto).digest('hex');
const chaveAleatoria = () => crypto.randomBytes(32).toString('base64url');

const CUSTO = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
async function resumirSenha(senha, sal = crypto.randomBytes(16).toString('hex')) {
  return `${sal}:${(await scrypt(senha.normalize('NFC'), sal, 32, CUSTO)).toString('hex')}`;
}
/** Sem usuário, faz a mesma conta, para o tempo de resposta não revelar quais usuários existem. */
async function senhaCerta(senha, gravada) {
  const [sal, esperado] = (gravada ?? `${'0'.repeat(32)}:${'0'.repeat(64)}`).split(':');
  const [, obtido] = (await resumirSenha(senha, sal)).split(':');
  return crypto.timingSafeEqual(Buffer.from(obtido, 'hex'), Buffer.from(esperado, 'hex')) && !!gravada;
}

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const novosCodigos = () =>
  Array.from({ length: 8 }, () => Array.from(crypto.randomBytes(12), (b) => LETRAS[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-'));
const resumosDosCodigos = (codigos) => JSON.stringify(codigos.map((c) => resumir(c.replaceAll('-', ''))));

const textoCurto = (valor) => (typeof valor === 'string' && valor.length <= 200 ? valor : '');

const normalizar = (email) => textoCurto(email).trim().toLowerCase();

function validarUsuario({ nome, email } = {}) {
  const pessoa = { nome: texto(nome, 'o nome'), email: normalizar(lerEmail(email)) };
  if (!pessoa.email) throw new ErroHttp(400, 'Informe o e-mail.');
  return pessoa;
}

/** Cria o usuário, ainda sem senha. O primeiro é o administrador e fica com os dados de antes do login. */
async function criarUsuario(consultar, dados) {
  const { nome, email } = validarUsuario(dados);
  await travarAreas(consultar);
  const emails = (await consultar('SELECT email FROM usuarios')).map((u) => u.email);
  if (emails.includes(email)) throw new ErroHttp(400, 'Já existe um usuário com este e-mail.');
  const [{ id }] = await consultar('INSERT INTO usuarios (nome, email, administrador, criado_em) VALUES ($1, $2, $3, $4) RETURNING id', [
    nome, email, !emails.length, new Date().toISOString(),
  ]);
  if (!emails.length) await herdarDados(consultar, id);
  return id;
}

/** Link de ativação. Um novo cancela o anterior; a senha e o app atuais continuam valendo até ele ser usado. */
async function criarConvite(consultar, usuarioId) {
  const convite = chaveAleatoria();
  await consultar('DELETE FROM convites WHERE usuario_id = $1', [usuarioId]);
  await consultar('INSERT INTO convites (chave, usuario_id, expira_em) VALUES ($1, $2, $3)', [resumir(convite), usuarioId, Date.now() + DURACAO_CONVITE]);
  return convite;
}

function validarSenha(valor, email) {
  if (typeof valor !== 'string' || valor.length < 10) throw new ErroHttp(400, 'A senha precisa ter pelo menos 10 caracteres.');
  if (valor.length > 200) throw new ErroHttp(400, 'Use no máximo 200 caracteres na senha.');
  const [inicio] = email.split('@');
  if (inicio.length > 3 && valor.toLowerCase().includes(inicio)) throw new ErroHttp(400, 'A senha não pode conter o seu e-mail.');
  return valor;
}

function dadosDoAutenticador(email) {
  const segredo = novoSegredo();
  const uri = `otpauth://totp/ARCounter:${encodeURIComponent(email)}?secret=${segredo}&issuer=ARCounter`;
  const qr = qrcode(0, 'M');
  qr.addData(uri);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  return { segredo, uri, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
}

/** Confere o primeiro código do app novo e devolve o passo dele, para não ser aceito outra vez. */
function conferirNovo(segredo, codigo) {
  if (!segredoValido(segredo)) throw new ErroHttp(400, 'Recomece a configuração do app de autenticação.');
  const limpo = textoCurto(codigo).replace(/\s/g, '');
  const passo = /^\d{6}$/.test(limpo) ? conferirCodigo(segredo, limpo) : null;
  if (passo === null) throw new ErroHttp(400, 'Código incorreto. Confira se a hora do celular está certa e use o código que aparece agora.');
  return passo;
}

/**
 * "primeiroPelaTela" deixa qualquer um criar o primeiro usuário: só para o uso no próprio computador.
 * Sem "enviarEmail", os links aparecem na tela do administrador, para ele mesmo mandar.
 */
function criarAcesso(db, { primeiroPelaTela = false, cookieSeguro = true, ipDe = (req) => req.socket.remoteAddress, fotos, enviarEmail = null } = {}) {
  const NOME_COOKIE = cookieSeguro ? '__Host-arcounter' : 'arcounter';
  const opcoesCookie = { httpOnly: true, secure: cookieSeguro, sameSite: 'strict', path: '/' };

  const lerCookie = (req) =>
    (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${NOME_COOKIE}=`))?.slice(NOME_COOKIE.length + 1);

  const lerSessao = async (req) => {
    const chave = lerCookie(req);
    if (!chave) return null;
    const agora = Date.now();
    const [sessao] = await db.consultar(
      `SELECT s.chave, u.id, u.nome, u.email, u.administrador, u.segredo IS NOT NULL AS completa, s.confirmada_ate > $2 AS confirmada
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.chave = $1 AND s.expira_em > $2`,
      [resumir(chave), agora],
    );
    return sessao ?? null;
  };

  const abrirSessao = async (consultar, res, usuarioId) => {
    const chave = chaveAleatoria();
    const agora = Date.now();
    await consultar('DELETE FROM sessoes WHERE expira_em <= $1', [agora]);
    await consultar('INSERT INTO sessoes (chave, usuario_id, expira_em, confirmada_ate) VALUES ($1, $2, $3, $4)', [
      resumir(chave), usuarioId, agora + DURACAO_SESSAO, agora + DURACAO_CONFIRMACAO,
    ]);
    res.cookie(NOME_COOKIE, chave, { ...opcoesCookie, maxAge: DURACAO_SESSAO });
  };

  /** Conta a tentativa antes de conferir, para várias ao mesmo tempo não escaparem. Dando certo, "liberar" zera. */
  const contarTentativa = async (req, email) => {
    const agora = Date.now();
    await db.consultar('DELETE FROM tentativas WHERE em <= $1', [agora - JANELA_TENTATIVAS]);
    const chaves = [[`ip:${ipDe(req)}`, TENTATIVAS_POR_IP]];
    if (email) chaves.push([`usuario:${resumir(email)}`, TENTATIVAS_POR_USUARIO]);
    for (const [chave, maximo] of chaves) {
      const [{ id }] = await db.consultar('INSERT INTO tentativas (chave, em) VALUES ($1, $2) RETURNING id', [chave, agora]);
      const [{ total }] = await db.consultar('SELECT COUNT(*)::int AS total FROM tentativas WHERE chave = $1', [chave]);
      if (total > maximo) {
        await db.consultar('DELETE FROM tentativas WHERE id = $1', [id]);
        throw new ErroHttp(429, 'Muitas tentativas. Espere 15 minutos e tente de novo.');
      }
    }
    return () => db.consultar('DELETE FROM tentativas WHERE chave IN (SELECT jsonb_array_elements_text($1::jsonb))', [JSON.stringify(chaves.map(([c]) => c))]);
  };

  /** Cada código, do app ou de recuperação, só vale uma vez. */
  const gastarCodigo = async (usuario, codigo) => {
    const limpo = textoCurto(codigo).replace(/[\s-]/g, '').toUpperCase();
    if (/^\d{6}$/.test(limpo)) {
      const passo = conferirCodigo(usuario.segredo, limpo);
      if (passo === null) return false;
      return (await db.consultar('UPDATE usuarios SET ultimo_passo = $1 WHERE id = $2 AND ultimo_passo < $1 RETURNING id', [passo, usuario.id])).length > 0;
    }
    if (limpo.length !== 12) return false;
    return (
      await db.consultar('UPDATE usuarios SET recuperacao = recuperacao - $1::text WHERE id = $2 AND jsonb_exists(recuperacao, $1::text) RETURNING id', [
        resumir(limpo), usuario.id,
      ])
    ).length > 0;
  };

  /**
   * O erro é o mesmo para e-mail, senha ou código errado. Com a senha certa e nenhum código, devolve null: falta o código.
   * Quem ainda não ligou o app se identifica só com a senha.
   */
  const identificar = async (req, email, senha, codigo) => {
    const liberar = await contarTentativa(req, email);
    const [usuario] = await db.consultar('SELECT id, nome, email, senha, segredo FROM usuarios WHERE email = $1', [email]);
    const senhaConfere = await senhaCerta(textoCurto(senha), usuario?.senha);
    if (senhaConfere && usuario.segredo && !codigo) return null;
    if (!senhaConfere || (usuario.segredo && !(await gastarCodigo(usuario, codigo)))) {
      throw new ErroHttp(400, codigo
        ? 'E-mail, senha ou código incorreto. Cada código do app só vale uma vez: se já usou este, espere o próximo.'
        : 'E-mail ou senha incorretos.');
    }
    await liberar();
    return usuario;
  };

  const ninguemAtivou = async (consultar) => !(await consultar('SELECT 1 FROM usuarios WHERE senha IS NOT NULL LIMIT 1')).length;

  const lerConvite = async (consultar, valor) => {
    const [usuario] = await consultar(
      'SELECT u.id, u.nome, u.email FROM convites c JOIN usuarios u ON u.id = c.usuario_id WHERE c.chave = $1 AND c.expira_em > $2',
      [resumir(textoCurto(valor)), Date.now()],
    );
    if (!usuario) throw new ErroHttp(400, 'Este link não vale mais. Peça outro.');
    return usuario;
  };
  const conferirConvite = async (req) => {
    const liberar = await contarTentativa(req);
    const usuario = await lerConvite(db.consultar, req.body?.convite);
    await liberar();
    return usuario;
  };

  const exigirSessao = async (req, _res, next) => {
    req.sessao = await lerSessao(req);
    if (!req.sessao) throw new ErroHttp(401, 'Entre com a sua conta para continuar.');
    next();
  };
  /** Só com a senha, ainda não se vê nem se muda nada: falta ligar o app. */
  const exigirApp = (req, _res, next) => {
    if (!req.sessao.completa) throw new ErroHttp(403, 'Ligue o app de autenticação para continuar.');
    next();
  };
  const exigirConfirmacao = (req, _res, next) => {
    if (!req.sessao.confirmada) throw new ErroHttp(403, 'Confirme sua senha e um código antes de mudar os acessos.');
    next();
  };
  const exigirAdministrador = (req, _res, next) => {
    if (!req.sessao.administrador) throw new ErroHttp(403, 'Só o administrador pode mudar os outros usuários.');
    next();
  };

  const rotas = express.Router();

  // ---- Sem sessão ----
  rotas.get('/', async (req, res) => {
    const sessao = await lerSessao(req);
    const semNinguem = !sessao && (await ninguemAtivou(db.consultar));
    res.json({ nome: sessao?.nome ?? null, email: sessao?.email ?? null, faltaApp: !!sessao && !sessao.completa, primeiro: semNinguem && primeiroPelaTela, fechado: semNinguem && !primeiroPelaTela });
  });

  rotas.post('/entrar', async (req, res) => {
    const { email, senha, codigo } = req.body ?? {};
    const usuario = await identificar(req, normalizar(email), senha, codigo);
    if (!usuario) return res.json({ pedeCodigo: true });
    await abrirSessao(db.consultar, res, usuario.id);
    res.json({ nome: usuario.nome, email: usuario.email, faltaApp: !usuario.segredo });
  });

  rotas.post('/sair', async (req, res) => {
    const chave = lerCookie(req);
    if (chave) await db.consultar('DELETE FROM sessoes WHERE chave = $1', [resumir(chave)]);
    res.clearCookie(NOME_COOKIE, opcoesCookie).status(204).end();
  });

  /** Enquanto ninguém tiver ativado o acesso, dá para recomeçar com outros dados. */
  rotas.post('/primeiro', async (req, res) => {
    if (!primeiroPelaTela) throw new ErroHttp(403, 'O primeiro usuário é criado pelo servidor.');
    const convite = await db.transacao(async (consultar) => {
      await travarAreas(consultar);
      if (!(await ninguemAtivou(consultar))) throw new ErroHttp(400, 'Já existe um usuário. Peça um link a ele.');
      const [pendente] = await consultar('SELECT id FROM usuarios WHERE administrador');
      if (!pendente) return criarConvite(consultar, await criarUsuario(consultar, req.body));
      const { nome, email } = validarUsuario(req.body);
      await consultar('UPDATE usuarios SET nome = $1, email = $2 WHERE id = $3', [nome, email, pendente.id]);
      return criarConvite(consultar, pendente.id);
    });
    res.status(201).json({ convite });
  });

  /** De quem é o link. */
  rotas.post('/convite', async (req, res) => {
    const { nome, email } = await conferirConvite(req);
    res.json({ nome, email });
  });

  /** Grava a senha, gasta o link e já entra. O app antigo, os códigos e as outras sessões deixam de valer. */
  rotas.post('/ativar', async (req, res) => {
    const { convite, senha } = req.body ?? {};
    const { nome, email } = await conferirConvite(req);
    const senhaGravada = await resumirSenha(validarSenha(senha, email));
    await db.transacao(async (consultar) => {
      const [usado] = await consultar('DELETE FROM convites WHERE chave = $1 RETURNING usuario_id AS id', [resumir(convite)]);
      // Usado duas vezes ao mesmo tempo, só uma vale.
      if (!usado) throw new ErroHttp(400, 'Este link não vale mais. Peça outro.');
      await consultar("UPDATE usuarios SET senha = $1, segredo = NULL, ultimo_passo = 0, recuperacao = '[]' WHERE id = $2", [senhaGravada, usado.id]);
      await consultar('DELETE FROM sessoes WHERE usuario_id = $1', [usado.id]);
      await abrirSessao(consultar, res, usado.id);
    });
    res.status(201).json({ nome, email, faltaApp: true });
  });

  // ---- Com sessão ----
  rotas.use(exigirSessao);

  /** Trocar a senha ou o app encerra as outras sessões da conta. */
  const encerrarOutras = (consultar, { id, chave }) => consultar('DELETE FROM sessoes WHERE usuario_id = $1 AND chave <> $2', [id, chave]);

  /** Quem está ligando o primeiro app acabou de provar quem é, com o link ou a senha, e ainda não tem o que confirmar. */
  const confirmarSeTemApp = (req, res, next) => (req.sessao.completa ? exigirConfirmacao(req, res, next) : next());

  rotas.post('/autenticador/preparar', confirmarSeTemApp, (req, res) => {
    res.json(dadosDoAutenticador(req.sessao.email));
  });

  /** Liga ou troca o app e os códigos de recuperação; os antigos deixam de valer. */
  rotas.put('/autenticador', confirmarSeTemApp, async (req, res) => {
    const { segredo, codigo } = req.body ?? {};
    const passo = conferirNovo(segredo, codigo);
    const codigos = novosCodigos();
    await db.transacao(async (consultar) => {
      await consultar('UPDATE usuarios SET segredo = $1, ultimo_passo = $2, recuperacao = $3 WHERE id = $4', [
        segredo, passo, resumosDosCodigos(codigos), req.sessao.id,
      ]);
      await encerrarOutras(consultar, req.sessao);
    });
    res.json({ codigos });
  });

  rotas.use(exigirApp);

  /** Só o administrador vê quem mais existe. */
  const verConta = async ({ id, chave, administrador }) => {
    const [conta] = await db.consultar(
      `SELECT u.nome, u.email, u.administrador, jsonb_array_length(u.recuperacao) AS "codigosRestantes", s.confirmada_ate > $2 AS confirmada
       FROM usuarios u JOIN sessoes s ON s.usuario_id = u.id WHERE s.chave = $1`,
      [chave, Date.now()],
    );
    const usuarios = administrador
      ? await db.consultar('SELECT id, nome, email, criado_em AS "criadoEm", segredo IS NOT NULL AS ativo, id = $1 AS voce FROM usuarios ORDER BY id', [id])
      : [];
    return { ...conta, usuarios };
  };

  rotas.get('/conta', async (req, res) => {
    res.json(await verConta(req.sessao));
  });

  rotas.post('/confirmar', async (req, res) => {
    if (!(await identificar(req, req.sessao.email, req.body?.senha, req.body?.codigo))) throw new ErroHttp(400, 'Informe também o código.');
    await db.consultar('UPDATE sessoes SET confirmada_ate = $1 WHERE chave = $2', [Date.now() + DURACAO_CONFIRMACAO, req.sessao.chave]);
    res.json(await verConta(req.sessao));
  });

  rotas.use(exigirConfirmacao);

  rotas.put('/senha', async (req, res) => {
    const senha = await resumirSenha(validarSenha(req.body?.senha, req.sessao.email));
    await db.transacao(async (consultar) => {
      await consultar('UPDATE usuarios SET senha = $1 WHERE id = $2', [senha, req.sessao.id]);
      await encerrarOutras(consultar, req.sessao);
    });
    res.status(204).end();
  });

  rotas.use(exigirAdministrador);

  const outroUsuario = (req) => {
    const id = idDaRota(req.params.id);
    if (id === req.sessao.id) throw new ErroHttp(400, 'Isto não pode ser feito com o seu próprio usuário.');
    return id;
  };

  /** Manda o link por e-mail. Se não der, devolve o convite para o administrador mandar de outro jeito. */
  const entregar = async (req, { nome, email }, convite) => {
    try {
      if (!enviarEmail) return { convite };
      await enviarEmail({ nome, email, link: `${cookieSeguro ? 'https' : 'http'}://${req.get('host')}/entrar#convite=${convite}` });
      return { enviadoPara: email };
    } catch (erro) {
      console.error('Envio do e-mail:', erro.message);
      return { convite };
    }
  };

  rotas.post('/usuarios', async (req, res) => {
    const pessoa = validarUsuario(req.body);
    const convite = await db.transacao(async (consultar) => criarConvite(consultar, await criarUsuario(consultar, pessoa)));
    res.status(201).json({ ...(await entregar(req, pessoa, convite)), conta: await verConta(req.sessao) });
  });

  /** Para quem ainda não ativou ou perdeu o app e os códigos. */
  rotas.post('/usuarios/:id/convite', async (req, res) => {
    const id = outroUsuario(req);
    const { usuario, convite } = await db.transacao(async (consultar) => {
      const [usuario] = await consultar('SELECT nome, email FROM usuarios WHERE id = $1 FOR UPDATE', [id]);
      if (!usuario) throw new ErroHttp(404, 'Este usuário não existe mais.');
      return { usuario, convite: await criarConvite(consultar, id) };
    });
    res.status(201).json(await entregar(req, usuario, convite));
  });

  /** Apaga também tudo o que é dele: ordens, clientes, contas, catálogo, backups e fotos. */
  rotas.delete('/usuarios/:id', async (req, res) => {
    const id = outroUsuario(req);
    const area = await db.area(id).catch(() => null);
    const enviadas = area ? await area.consultar('SELECT foto FROM itens WHERE foto IS NOT NULL') : [];
    await db.transacao(async (consultar) => {
      await travarAreas(consultar);
      const [excluido] = await consultar('DELETE FROM usuarios WHERE id = $1 RETURNING id', [id]);
      if (!excluido) throw new ErroHttp(404, 'Este usuário não existe mais.');
      await apagarArea(consultar, id);
    });
    for (const { foto } of enviadas) {
      await Promise.resolve(fotos.apagar(foto)).catch((erro) => console.error('Não foi possível apagar a foto', foto, erro));
    }
    res.json(await verConta(req.sessao));
  });

  return { rotas, exigirEntrada: [exigirSessao, exigirApp] };
}

module.exports = { criarAcesso, criarUsuario, criarConvite };
