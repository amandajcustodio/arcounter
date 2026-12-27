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

  CREATE TABLE IF NOT EXISTS migracoes (nome TEXT PRIMARY KEY);
`;

/*
 * Alterações feitas depois da primeira versão. Cada uma roda uma única vez por banco.
 * Os valores passam a ser guardados em centavos (BIGINT).
 */
const MIGRACOES = {
  '2-arc-raiders': `
    ALTER TABLE itens
      ALTER COLUMN valor_venda TYPE BIGINT,
      ADD COLUMN subcategoria    TEXT,
      ADD COLUMN descricao       TEXT  NOT NULL DEFAULT '',
      ADD COLUMN enquadramento   JSONB,
      ADD COLUMN composicao      JSONB NOT NULL DEFAULT '[]',
      ADD COLUMN rendimento      INTEGER NOT NULL DEFAULT 1 CHECK (rendimento > 0),
      -- Armas: identificador da arma no catálogo e configuração padrão.
      ADD COLUMN arma            TEXT,
      ADD COLUMN nivel           INTEGER CHECK (nivel BETWEEN 1 AND 5),
      ADD COLUMN attachments     JSONB NOT NULL DEFAULT '[]',
      ADD COLUMN upgrades        JSONB NOT NULL DEFAULT '[]',
      -- Attachments: encaixe e armas compatíveis.
      ADD COLUMN slot            TEXT,
      ADD COLUMN armas           JSONB,
      -- Origem no jogo. Campos editados pelo usuário não são trocados pela sincronização.
      ADD COLUMN jogo_id         TEXT UNIQUE,
      ADD COLUMN nome_pt         TEXT,
      ADD COLUMN raridade        TEXT,
      ADD COLUMN valor_jogo      INTEGER,
      ADD COLUMN imagem_jogo     TEXT,
      ADD COLUMN campos_editados JSONB NOT NULL DEFAULT '[]';
    UPDATE itens SET
      valor_venda  = valor_venda * 100,
      subcategoria = CASE WHEN lower(categoria) IN ('arma', 'armas', 'moeda', 'moedas', 'item', 'itens') THEN NULL ELSE categoria END,
      categoria    = CASE WHEN lower(categoria) IN ('arma', 'armas') THEN 'Armas'
                          WHEN lower(categoria) IN ('moeda', 'moedas') THEN 'Moeda' ELSE 'Itens' END;

    ALTER TABLE ordens
      ADD COLUMN status        TEXT    NOT NULL DEFAULT 'pendente'
        CHECK (status IN ('pendente', 'em_andamento', 'pausada', 'concluida', 'cancelada')),
      ADD COLUMN status_manual BOOLEAN NOT NULL DEFAULT FALSE;

    -- O mesmo item pode aparecer várias vezes, com configurações diferentes.
    ALTER TABLE ordem_itens DROP CONSTRAINT IF EXISTS ordem_itens_ordem_id_item_id_key;
    ALTER TABLE ordem_itens
      ADD COLUMN valor_base  BIGINT  NOT NULL DEFAULT 0 CHECK (valor_base >= 0),
      ADD COLUMN attachments JSONB   NOT NULL DEFAULT '[]',
      ADD COLUMN upgrades    JSONB   NOT NULL DEFAULT '[]',
      ADD COLUMN observacao  TEXT    NOT NULL DEFAULT '',
      ADD COLUMN concluidos  INTEGER NOT NULL DEFAULT 0 CHECK (concluidos >= 0),
      ADD COLUMN lancado_em  TEXT    NOT NULL DEFAULT '',
      -- Cópia do cadastro, gravada quando a ordem é encerrada.
      ADD COLUMN registro    JSONB;
    CREATE INDEX idx_ordem_itens_ordem ON ordem_itens (ordem_id);
    -- O que já foi entregue também já foi fabricado.
    UPDATE ordem_itens oi SET
      valor_base = i.valor_venda,
      lancado_em = o.data_criacao,
      concluidos = COALESCE((SELECT SUM(e.quantidade) FROM entregas e WHERE e.ordem_item_id = oi.id), 0)
    FROM itens i, ordens o WHERE i.id = oi.item_id AND o.id = oi.ordem_id;
    UPDATE ordens o SET status = CASE WHEN t.feito >= t.total THEN 'concluida' ELSE 'em_andamento' END
    FROM (SELECT ordem_id, SUM(concluidos) AS feito, SUM(quantidade) AS total FROM ordem_itens GROUP BY ordem_id) t
    WHERE t.ordem_id = o.id AND t.feito > 0;

    -- Upgrades não são itens no jogo, então o valor de cada um fica aqui.
    CREATE TABLE valores_upgrades (
      arma    TEXT   NOT NULL,
      upgrade TEXT   NOT NULL,
      valor   BIGINT NOT NULL CHECK (valor >= 0),
      PRIMARY KEY (arma, upgrade)
    );
    CREATE TABLE catalogo (
      id              INTEGER PRIMARY KEY CHECK (id = 1),
      dados           JSONB NOT NULL,
      sincronizado_em TEXT  NOT NULL
    );
    -- Todo item do jogo que já entrou no cadastro; assim, um item excluído não volta sozinho.
    CREATE TABLE itens_importados (jogo_id TEXT PRIMARY KEY);
  `,
  // "nome" passou a ser o nome em português; nome_pt deixou de ser usada.
  '3-nomes-em-portugues': 'ALTER TABLE itens ADD COLUMN nome_en TEXT;',
  '4-ocultos-e-backups': `
    ALTER TABLE itens ADD COLUMN oculto BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE backups (
      id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      criado_em TEXT    NOT NULL,
      motivo    TEXT    NOT NULL,
      itens     INTEGER NOT NULL,
      dados     JSONB   NOT NULL
    );
  `,
  '5-clientes': `
    CREATE TABLE clientes (
      id      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      nome    TEXT NOT NULL,
      contato TEXT NOT NULL DEFAULT '',
      origem  TEXT NOT NULL DEFAULT ''
    );
    ALTER TABLE ordens ADD COLUMN cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL;
    CREATE INDEX idx_ordens_cliente ON ordens (cliente_id);
  `,
  '6-observacoes-avaliacao-e-pecas': `
    ALTER TABLE ordens ADD COLUMN observacoes TEXT NOT NULL DEFAULT '';
    ALTER TABLE clientes
      ADD COLUMN observacoes     TEXT NOT NULL DEFAULT '',
      -- De meia em meia estrela; sem nota, o cliente não foi avaliado.
      ADD COLUMN nota            REAL CHECK (nota BETWEEN 0.5 AND 5),
      ADD COLUMN comentario_nota TEXT NOT NULL DEFAULT '';
    -- Explicado em conclusao.js.
    ALTER TABLE ordem_itens ADD COLUMN partes_feitas JSONB NOT NULL DEFAULT '{}';
  `,
};

/** "executar" aceita vários comandos de uma vez; "consultar" devolve as linhas. */
async function migrar(consultar, executar) {
  await executar(ESQUEMA);
  const feitas = new Set((await consultar('SELECT nome FROM migracoes')).map((m) => m.nome));
  for (const [nome, sql] of Object.entries(MIGRACOES)) {
    if (feitas.has(nome)) continue;
    await executar(sql);
    await consultar('INSERT INTO migracoes (nome) VALUES ($1)', [nome]);
  }
}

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
    await migrar(consultar, consultar);
  });
  return db;
}

/** Postgres embutido, gravado em uma pasta. Sem pasta, fica só na memória. */
async function abrirLocal(pasta) {
  const { PGlite } = require('@electric-sql/pglite');
  if (pasta) fs.mkdirSync(pasta, { recursive: true });
  const pg = await PGlite.create(pasta);
  await pg.transaction((tx) => migrar(async (sql, params) => (await tx.query(sql, params)).rows, (sql) => tx.exec(sql)));
  return {
    consultar: async (sql, params) => (await pg.query(sql, params)).rows,
    transacao: (fn) => pg.transaction((tx) => fn(async (sql, params) => (await tx.query(sql, params)).rows)),
    fechar: () => pg.close(),
  };
}

module.exports = { abrirPostgres, abrirLocal };
