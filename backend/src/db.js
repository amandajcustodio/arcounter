const fs = require('node:fs');

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS itens (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome        TEXT    NOT NULL,
    categoria   TEXT    NOT NULL,
    valor_venda INTEGER NOT NULL CHECK (valor_venda >= 0),
    foto        TEXT
  );

  CREATE TABLE IF NOT EXISTS ordens (
    id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    data_criacao  TEXT NOT NULL,
    data_prevista TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ordem_itens (
    id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ordem_id   INTEGER NOT NULL REFERENCES ordens(id) ON DELETE CASCADE,
    item_id    INTEGER NOT NULL REFERENCES itens(id)  ON DELETE RESTRICT,
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    UNIQUE (ordem_id, item_id)
  );

  -- A quantidade entregue nunca é gravada à parte: é sempre a soma deste histórico.
  CREATE TABLE IF NOT EXISTS entregas (
    id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ordem_item_id INTEGER NOT NULL REFERENCES ordem_itens(id) ON DELETE CASCADE,
    quantidade    INTEGER NOT NULL CHECK (quantidade > 0),
    data          TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_entregas_ordem_item ON entregas (ordem_item_id);
`;

/*
 * Os dois bancos oferecem a mesma interface:
 *   consultar(sql, params) -> linhas
 *   transacao(fn)          -> fn recebe um "consultar" que roda dentro da transação
 */

/** Postgres na nuvem (Neon). */
async function abrirPostgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 5 });
  // Uma conexão ociosa derrubada pelo servidor não pode encerrar o processo.
  pool.on('error', (erro) => console.error('Conexão com o banco encerrada:', erro.message));

  const db = {
    consultar: async (sql, params) => (await pool.query(sql, params)).rows,
    async transacao(fn) {
      const cliente = await pool.connect();
      try {
        await cliente.query('BEGIN');
        const resultado = await fn(async (sql, params) => (await cliente.query(sql, params)).rows);
        await cliente.query('COMMIT');
        return resultado;
      } catch (erro) {
        await cliente.query('ROLLBACK').catch(() => {});
        throw erro;
      } finally {
        cliente.release();
      }
    },
    fechar: () => pool.end(),
  };

  // A trava evita que duas instâncias criem as tabelas ao mesmo tempo.
  await db.transacao(async (consultar) => {
    await consultar('SELECT pg_advisory_xact_lock(727201)');
    await consultar(ESQUEMA);
  });
  return db;
}

/** Postgres embutido, gravado em uma pasta. Sem pasta, fica só na memória. */
async function abrirLocal(pasta) {
  const { PGlite } = require('@electric-sql/pglite');
  if (pasta) fs.mkdirSync(pasta, { recursive: true });
  const pg = await PGlite.create(pasta);
  await pg.exec(ESQUEMA);
  return {
    consultar: async (sql, params) => (await pg.query(sql, params)).rows,
    transacao: (fn) => pg.transaction((tx) => fn(async (sql, params) => (await tx.query(sql, params)).rows)),
    fechar: () => pg.close(),
  };
}

module.exports = { abrirPostgres, abrirLocal };
