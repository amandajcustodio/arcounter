// Servidor para uso no próprio computador. No Vercel, a entrada é /api/index.js.
const path = require('node:path');
const express = require('express');
const { criarApp } = require('./app');
const { abrirLocal } = require('./db');
const { criarEnvio } = require('./email');
const { fotosNaPasta } = require('./fotos');

const PASTA_SITE = path.join(__dirname, '../../frontend/dist/frontend/browser');

/** "rotasExtras" recebe o app e o banco; só o ambiente de teste (scripts/teste.js) usa. */
async function iniciar({ pastaDados, porta, enviarEmail = null, rotasExtras }) {
  const pastaUploads = path.join(pastaDados, 'uploads');
  const db = await abrirLocal(path.join(pastaDados, 'banco'));
  const app = criarApp({
    db,
    // Este servidor só responde ao próprio computador: o primeiro usuário é criado pela tela, e não há https.
    acesso: { primeiroPelaTela: true, cookieSeguro: false, enviarEmail },
    fotos: fotosNaPasta(pastaUploads),
    servirArquivos(app) {
      rotasExtras?.(app, db);
      app.use('/uploads', express.static(pastaUploads, { fallthrough: false }));
      app.use(express.static(PASTA_SITE));
      // Qualquer outra rota é resolvida pelo Angular.
      app.get('/{*rota}', (_req, res) => res.sendFile('index.html', { root: PASTA_SITE }));
    },
  });

  // Só aceita conexões deste computador.
  const servidor = await new Promise((pronto) => {
    const s = app.listen(porta, '127.0.0.1', (erro) => {
      if (erro) {
        console.error(erro.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso.` : erro);
        process.exit(1);
      }
      pronto(s);
    });
  });

  const encerrar = () => {
    servidor.close();
    servidor.closeAllConnections();
    db.fechar().finally(() => process.exit(0));
  };
  process.once('SIGINT', encerrar);
  process.once('SIGTERM', encerrar);
}

if (require.main === module) {
  const porta = Number(process.env.PORT) || 3000;
  iniciar({ pastaDados: process.env.ARCOUNTER_DADOS || path.join(__dirname, '../data'), porta, enviarEmail: criarEnvio() })
    .then(() => console.log(`ARCounter em http://localhost:${porta}`))
    .catch((erro) => {
      console.error('Não foi possível iniciar:', erro);
      process.exit(1);
    });
}

module.exports = { iniciar };
