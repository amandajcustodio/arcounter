const express = require('express');
const multer = require('multer');
const { criarAcesso } = require('./acesso');
const { rotasItens } = require('./itens');
const { rotasOrdens } = require('./ordens');
const { rotasClientes } = require('./clientes');
const { prepararCatalogo, rotasCatalogo } = require('./catalogo');
const { rotasBackups } = require('./backups');
const { rotasContas } = require('./contas');
const { rotasPainel } = require('./painel');
const { ErroHttp } = require('./validacao');

/**
 * Monta a API. "servirArquivos" recebe o app para incluir fotos e site no uso local.
 * "preparar" preenche a área de um usuário no primeiro acesso dele desde que o servidor subiu.
 */
function criarApp({ db, fotos, servirArquivos, catalogo, acesso, preparar = prepararCatalogo }) {
  const app = express();
  const { rotas: rotasAcesso, exigirEntrada } = criarAcesso(db, { ...acesso, fotos });

  /** As rotas de dados são montadas para cada usuário, sobre a área dele: nenhuma recebe o banco inteiro. */
  const montarRotas = async (usuarioId) => {
    const area = await db.area(usuarioId);
    await preparar(area);
    const rotas = express.Router();
    rotas.use('/itens', rotasItens(area, fotos));
    rotas.use('/catalogo', rotasCatalogo(area, catalogo));
    rotas.use('/backups', rotasBackups(area));
    rotas.use('/clientes', rotasClientes(area));
    rotas.use('/contas', rotasContas(area));
    rotas.use('/painel', rotasPainel(area));
    rotas.use(rotasOrdens(area));
    return rotas;
  };
  const porUsuario = new Map();
  const rotasDe = (usuarioId) => {
    if (!porUsuario.has(usuarioId)) {
      const rotas = montarRotas(usuarioId);
      porUsuario.set(usuarioId, rotas);
      rotas.catch(() => porUsuario.delete(usuarioId)); // tenta de novo na próxima requisição
    }
    return porUsuario.get(usuarioId);
  };

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json());
  app.use('/api/acesso', rotasAcesso);
  // Daqui para baixo, só com senha e app. Uma rota nova já nasce protegida.
  app.use('/api', exigirEntrada);
  app.use('/api', async (req, res, next) => (await rotasDe(req.sessao.id))(req, res, next));
  app.use('/api', () => {
    throw new ErroHttp(404, 'Endereço não encontrado.');
  });
  servirArquivos?.(app);

  app.use((erro, _req, res, _next) => {
    if (erro instanceof multer.MulterError) {
      const mensagem =
        erro.code === 'LIMIT_FILE_SIZE' ? 'A foto pode ter no máximo 4 MB.' : 'Não foi possível receber a foto.';
      return res.status(400).json({ erro: mensagem });
    }
    if (erro instanceof ErroHttp) return res.status(erro.status).json({ erro: erro.message });
    // Violação de chave estrangeira: outra pessoa mexeu no mesmo registro ao mesmo tempo.
    if (erro.code === '23503' || erro.code === '23001') {
      return res.status(409).json({ erro: 'Este registro foi alterado agora há pouco. Recarregue a página.' });
    }
    if (erro.status >= 400 && erro.status < 500) {
      return res.status(erro.status).json({ erro: 'Requisição inválida.' });
    }
    console.error(erro);
    res.status(500).json({ erro: 'Erro interno no servidor.' });
  });

  return app;
}

module.exports = { criarApp };
