// Entrada da API no Vercel. No computador, use backend/src/server.js.
const { criarApp } = require('../backend/src/app');
const { abrirPostgres } = require('../backend/src/db');
const { fotosNoVercelBlob } = require('../backend/src/fotos');
const { prepararCatalogo } = require('../backend/src/catalogo');

let appPronto;

async function preparar() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não configurada: conecte o banco Neon ao projeto no Vercel.');
  const db = await abrirPostgres(url);
  await prepararCatalogo(db);
  return criarApp({ db, fotos: fotosNoVercelBlob() });
}

module.exports = async (req, res) => {
  try {
    appPronto ??= preparar();
    const app = await appPronto;
    app(req, res);
  } catch (erro) {
    appPronto = undefined; // tenta de novo na próxima requisição
    console.error(erro);
    res.status(503).json({ erro: 'O banco de dados não está disponível. Tente de novo em instantes.' });
  }
};
