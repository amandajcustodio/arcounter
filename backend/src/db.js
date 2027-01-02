/*
 * Cada usuário tem uma área só dele no banco (um "schema" do Postgres, dados_<id>), com todas as tabelas de ESQUEMA e MIGRACOES.
 * As consultas de uma área não enxergam as outras, então nenhuma precisa filtrar por usuário.
 * Só o login fica fora das áreas, em "public".
 */
const fs = require('node:fs');

/** Explicado em acesso.js. Horários em milissegundos. Estas tabelas não entram nos backups que dá para baixar. */
const ESQUEMA_ACESSO = `
  -- Sem senha, a pessoa ainda não usou o link; sem segredo, ainda não ligou o app de autenticação.
  CREATE TABLE IF NOT EXISTS usuarios (
    id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE,
    administrador BOOLEAN NOT NULL,
    senha         TEXT,
    segredo       TEXT,
    ultimo_passo  BIGINT  NOT NULL DEFAULT 0,
    recuperacao   JSONB   NOT NULL DEFAULT '[]',
    criado_em     TEXT    NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessoes (
    chave          TEXT    PRIMARY KEY,
    usuario_id     INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira_em      BIGINT  NOT NULL,
    confirmada_ate BIGINT  NOT NULL
  );
  CREATE TABLE IF NOT EXISTS convites (
    chave      TEXT    PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira_em  BIGINT  NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tentativas (id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, chave TEXT NOT NULL, em BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_tentativas_chave ON tentativas (chave);
`;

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
 * Alterações feitas depois da primeira versão. Cada uma roda uma única vez por área.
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
  '8-contas': `
    CREATE TABLE contas (
      id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      nome       TEXT NOT NULL,
      plataforma TEXT NOT NULL,
      email      TEXT NOT NULL DEFAULT ''
    );
    -- Em que conta do jogo está guardado cada item da ordem.
    CREATE TABLE ordem_item_contas (
      ordem_item_id INTEGER NOT NULL REFERENCES ordem_itens(id) ON DELETE CASCADE,
      conta_id      INTEGER NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
      quantidade    INTEGER NOT NULL CHECK (quantidade > 0),
      PRIMARY KEY (ordem_item_id, conta_id)
    );
    CREATE INDEX idx_ordem_item_contas_conta ON ordem_item_contas (conta_id);
  `,
  // Pedido uma vez só: as ordens que existem passam a contar de 1, na mesma sequência, e a próxima continua daí.
  // Os números passam pelo negativo para nunca haver dois iguais no caminho.
  '9-ordens-a-partir-de-1': `
    ALTER TABLE ordem_itens DROP CONSTRAINT ordem_itens_ordem_id_fkey;
    ALTER TABLE ordens ALTER COLUMN id SET GENERATED BY DEFAULT;
    UPDATE ordem_itens oi SET ordem_id = -n.novo
      FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS novo FROM ordens) n WHERE n.id = oi.ordem_id;
    UPDATE ordens o SET id = -n.novo FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS novo FROM ordens) n WHERE n.id = o.id;
    UPDATE ordens SET id = -id;
    UPDATE ordem_itens SET ordem_id = -ordem_id;
    ALTER TABLE ordens ALTER COLUMN id SET GENERATED ALWAYS;
    ALTER TABLE ordem_itens ADD CONSTRAINT ordem_itens_ordem_id_fkey FOREIGN KEY (ordem_id) REFERENCES ordens(id) ON DELETE CASCADE;
    SELECT setval(pg_get_serial_sequence('ordens', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM ordens), false);
  `,
  // Explicado em historico.js. "em" é data e hora em ISO; nos lançamentos anteriores ao histórico, só o dia, que é o que se sabe.
  '10-historico': `
    CREATE TABLE historico (
      id       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      ordem_id INTEGER NOT NULL REFERENCES ordens(id) ON DELETE CASCADE,
      tipo     TEXT    NOT NULL,
      texto    TEXT    NOT NULL,
      -- Sem referência: a linha pode sair da ordem, e o histórico dela fica.
      linha_id INTEGER,
      parte    TEXT,
      de       INTEGER,
      em       TEXT    NOT NULL
    );
    CREATE INDEX idx_historico_ordem ON historico (ordem_id);
    CREATE INDEX idx_historico_linha ON historico (linha_id);
    INSERT INTO historico (ordem_id, tipo, texto, linha_id, em)
      SELECT ordem_id, tipo, texto, linha_id, em FROM (
        SELECT oi.ordem_id, 'lancamento' AS tipo, 'Lançou ' || oi.quantidade || 'x ' || i.nome AS texto, oi.id AS linha_id, oi.lancado_em AS em
        FROM ordem_itens oi JOIN itens i ON i.id = oi.item_id
        UNION ALL
        SELECT oi.ordem_id, 'entrega', 'Entregou ' || e.quantidade || 'x ' || i.nome, oi.id, e.data
        FROM entregas e JOIN ordem_itens oi ON oi.id = e.ordem_item_id JOIN itens i ON i.id = oi.item_id
      ) antigos ORDER BY em, linha_id;
  `,
  // Escolhas de aparência do usuário, como o arranjo do dashboard.
  '11-preferencias': 'CREATE TABLE preferencias (chave TEXT PRIMARY KEY, valor JSONB NOT NULL);',
  // Explicado em conclusao.js. Do que já estava fabricado não se sabe o dia, e ele fica vazio em vez de virar um palpite.
  '12-fabricacoes': `
    CREATE TABLE fabricacoes (
      id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      ordem_item_id INTEGER NOT NULL REFERENCES ordem_itens(id) ON DELETE CASCADE,
      quantidade    INTEGER NOT NULL CHECK (quantidade > 0),
      dia           TEXT
    );
    CREATE INDEX idx_fabricacoes_ordem_item ON fabricacoes (ordem_item_id);
    INSERT INTO fabricacoes (ordem_item_id, quantidade) SELECT id, concluidos FROM ordem_itens WHERE concluidos > 0 ORDER BY id;
  `,
  // De que conta saiu cada entrega; vazio nas anteriores e no que não estava em conta nenhuma.
  // "Lançou" passou a ser o que foi fabricado, então a entrada do item na ordem ganha outro nome no histórico.
  '13-entregas-por-conta': `
    ALTER TABLE entregas ADD COLUMN conta_id INTEGER REFERENCES contas(id) ON DELETE SET NULL;
    CREATE INDEX idx_entregas_conta ON entregas (conta_id);
    UPDATE historico SET texto = 'Adicionou' || substr(texto, 7) || ' à ordem' WHERE tipo = 'lancamento' AND texto LIKE 'Lançou %';
  `,
  // nick_exibido é um dos nicks; vazio, o cliente aparece pelo nome.
  '14-nicks-do-cliente': `
    ALTER TABLE clientes
      ADD COLUMN nicks        JSONB NOT NULL DEFAULT '[]',
      ADD COLUMN nick_exibido TEXT  NOT NULL DEFAULT '';
  `,
  // Com um nick exibido: verdadeiro mostra "Nome - Nick"; falso, só o nick.
  '15-nome-e-nick-juntos': 'ALTER TABLE clientes ADD COLUMN nick_com_nome BOOLEAN NOT NULL DEFAULT FALSE;',
  // O que o cliente já pagou da ordem, em centavos. Não depende das entregas: pode vir antes ou depois delas.
  '16-pagamentos': `
    CREATE TABLE pagamentos (
      id       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      ordem_id INTEGER NOT NULL REFERENCES ordens(id) ON DELETE CASCADE,
      valor    BIGINT  NOT NULL CHECK (valor > 0),
      data     TEXT    NOT NULL
    );
    CREATE INDEX idx_pagamentos_ordem ON pagamentos (ordem_id);
  `,
  // Todo valor em dinheiro aceita frações de centavo: R$ 0,416 são 41.6 centavos.
  '17-valores-com-mais-casas': `
    ALTER TABLE itens ALTER COLUMN valor_venda TYPE NUMERIC(14, 2);
    ALTER TABLE ordem_itens ALTER COLUMN valor_base TYPE NUMERIC(14, 2);
    ALTER TABLE valores_upgrades ALTER COLUMN valor TYPE NUMERIC(14, 2);
    ALTER TABLE pagamentos ALTER COLUMN valor TYPE NUMERIC(14, 2);
  `,
  // Para achar as ordens em que um item entrou, sozinho ou encaixado em uma arma.
  '18-compradores-por-item': `
    CREATE INDEX idx_ordem_itens_item ON ordem_itens (item_id);
    CREATE INDEX idx_ordem_itens_attachments ON ordem_itens USING GIN (attachments jsonb_path_ops);
  `,
};

/** Todas as tabelas de uma área. */
const TABELAS = [
  'itens', 'valores_upgrades', 'catalogo', 'itens_importados', 'clientes', 'ordens', 'ordem_itens', 'entregas', 'contas',
  'ordem_item_contas', 'historico', 'preferencias', 'fabricacoes', 'pagamentos', 'backups', 'migracoes',
];

const nomeDaArea = (usuarioId) => {
  if (!Number.isSafeInteger(usuarioId) || usuarioId < 1) throw new Error('Usuário inválido.');
  return `dados_${usuarioId}`;
};

/** Impede que duas instâncias criem, migrem ou apaguem áreas ao mesmo tempo. Vale até o fim da transação. */
const travarAreas = (consultar) => consultar('SELECT pg_advisory_xact_lock(727201)');

/** Antes do login havia um cadastro só, em "public". Ele passa inteiro, sem cópia, para o primeiro usuário. */
async function herdarDados(consultar, usuarioId) {
  const antigas = (await consultar("SELECT tablename AS nome FROM pg_tables WHERE schemaname = 'public'")).filter((t) => TABELAS.includes(t.nome));
  if (!antigas.length) return;
  await consultar(`CREATE SCHEMA ${nomeDaArea(usuarioId)}`);
  for (const { nome } of antigas) await consultar(`ALTER TABLE public.${nome} SET SCHEMA ${nomeDaArea(usuarioId)}`);
}

const apagarArea = (consultar, usuarioId) => consultar(`DROP SCHEMA IF EXISTS ${nomeDaArea(usuarioId)} CASCADE`);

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
 *   transacao(fn)          -> fn recebe um "consultar" que roda dentro da transação e um "executar", que aceita vários comandos
 *   area(usuarioId)        -> "consultar" e "transacao" que só enxergam os dados desse usuário; cria e migra a área, se preciso
 */
async function montar({ consultar, transacao, fechar }) {
  await transacao(async (consultar, executar) => {
    await travarAreas(consultar);
    await executar(ESQUEMA_ACESSO);
  });
  return {
    consultar,
    transacao,
    fechar,
    async area(usuarioId) {
      const nome = nomeDaArea(usuarioId);
      // LOCAL: a troca acaba com a transação, e a conexão volta limpa para o próximo pedido.
      const inicio = `SET LOCAL search_path TO ${nome}`;
      await transacao(async (consultar, executar) => {
        await travarAreas(consultar);
        const [usuario] = await consultar('SELECT id FROM usuarios WHERE id = $1', [usuarioId]);
        if (!usuario) throw new Error('Este usuário não existe mais.');
        await executar(`CREATE SCHEMA IF NOT EXISTS ${nome}; ${inicio}`);
        await migrar(consultar, executar);
      });
      return {
        consultar: (sql, params) => transacao((consultar) => consultar(sql, params), inicio),
        transacao: (fn) => transacao(fn, inicio),
      };
    },
  };
}

/** Postgres na nuvem (Neon). */
async function abrirPostgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 5 });
  // Uma conexão ociosa derrubada pelo servidor não pode encerrar o processo.
  pool.on('error', (erro) => console.error('Conexão com o banco encerrada:', erro.message));

  return montar({
    consultar: async (sql, params) => (await pool.query(sql, params)).rows,
    async transacao(fn, inicio = '') {
      const cliente = await pool.connect();
      try {
        await cliente.query(`BEGIN; ${inicio}`);
        const consultar = async (sql, params) => (await cliente.query(sql, params)).rows;
        const resultado = await fn(consultar, (sql) => cliente.query(sql));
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
  });
}

/** Postgres embutido, gravado em uma pasta. Sem pasta, fica só na memória. */
async function abrirLocal(pasta) {
  const { PGlite } = require('@electric-sql/pglite');
  if (pasta) fs.mkdirSync(pasta, { recursive: true });
  const pg = await PGlite.create(pasta);
  return montar({
    consultar: async (sql, params) => (await pg.query(sql, params)).rows,
    transacao: (fn, inicio) =>
      pg.transaction(async (tx) => {
        if (inicio) await tx.exec(inicio);
        return fn(async (sql, params) => (await tx.query(sql, params)).rows, (sql) => tx.exec(sql));
      }),
    fechar: () => pg.close(),
  });
}

module.exports = { abrirPostgres, abrirLocal, travarAreas, herdarDados, apagarArea };
