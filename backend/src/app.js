const express = require('express');
const multer = require('multer');
const { rotasItens } = require('./itens');
const { rotasOrdens } = require('./ordens');
const { rotasClientes } = require('./clientes');
const { rotasCatalogo } = require('./catalogo');
const { rotasBackups } = require('./backups');
const { rotasPainel } = require('./painel');
const { ErroHttp } = require('./validacao');

/** Monta a API. "servirArquivos" recebe o app para incluir fotos e site no uso local. */
function criarApp({ db, fotos, servirArquivos, catalogo }) {
  const app = express();

  app.use(express.json());
  app.use('/api/itens', rotasItens(db, fotos));
  app.use('/api/catalogo', rotasCatalogo(db, catalogo));
  app.use('/api/backups', rotasBackups(db));
  app.use('/api/clientes', rotasClientes(db));
  app.use('/api/painel', rotasPainel(db));
  app.use('/api', rotasOrdens(db));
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
