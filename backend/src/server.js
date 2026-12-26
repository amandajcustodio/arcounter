// Servidor para uso no próprio computador. No Vercel, a entrada é /api/index.js.
const path = require('node:path');
const express = require('express');
const { criarApp } = require('./app');
const { abrirLocal } = require('./db');
const { fotosNaPasta } = require('./fotos');
const { prepararCatalogo } = require('./catalogo');

const PASTA_SITE = path.join(__dirname, '../../frontend/dist/frontend/browser');
const pastaDados = process.env.ARCOUNTER_DADOS || path.join(__dirname, '../data');
const pastaUploads = path.join(pastaDados, 'uploads');
const porta = Number(process.env.PORT) || 3000;

async function iniciar() {
  const db = await abrirLocal(path.join(pastaDados, 'banco'));
  await prepararCatalogo(db);
  const app = criarApp({
    db,
    fotos: fotosNaPasta(pastaUploads),
    servirArquivos(app) {
      app.use('/uploads', express.static(pastaUploads, { fallthrough: false }));
      app.use(express.static(PASTA_SITE));
      // Qualquer outra rota é resolvida pelo Angular.
      app.get('/{*rota}', (_req, res) => res.sendFile('index.html', { root: PASTA_SITE }));
    },
  });

  // Só aceita conexões deste computador, porque o sistema não tem login.
  const servidor = app.listen(porta, '127.0.0.1', (erro) => {
    if (erro) {
      console.error(erro.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso.` : erro);
      process.exit(1);
    }
    console.log(`ARCounter em http://localhost:${porta}`);
  });

  const encerrar = () => {
    servidor.close();
    servidor.closeAllConnections();
    db.fechar().finally(() => process.exit(0));
  };
  process.once('SIGINT', encerrar);
  process.once('SIGTERM', encerrar);
}

iniciar().catch((erro) => {
  console.error('Não foi possível iniciar:', erro);
  process.exit(1);
});
