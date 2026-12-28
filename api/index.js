// Entrada da API no Vercel. No computador, use backend/src/server.js.
const { criarApp } = require('../backend/src/app');
const { abrirPostgres } = require('../backend/src/db');
const { criarEnvio } = require('../backend/src/email');
const { fotosNoVercelBlob } = require('../backend/src/fotos');

let appPronto;

async function preparar() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não configurada: conecte o banco Neon ao projeto no Vercel.');
  const db = await abrirPostgres(url);
  return criarApp({
    db,
    fotos: fotosNoVercelBlob(),
    // O x-real-ip é escrito pelo Vercel; quem acessa não consegue trocar.
    acesso: { ipDe: (req) => req.headers['x-real-ip'], enviarEmail: criarEnvio() },
  });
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
