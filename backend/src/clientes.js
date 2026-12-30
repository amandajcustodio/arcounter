const express = require('express');
const { ErroHttp, idDaRota, lista, texto, textoLivre } = require('./validacao');

/** Como o cliente aparece no sistema: pelo nome, pelo nick escolhido ou pelos dois ("Nome - Nick"). */
const EXIBICAO = "CASE WHEN nick_exibido = '' THEN nome WHEN nick_com_nome THEN nome || ' - ' || nick_exibido ELSE nick_exibido END";
const CAMPOS = `id, nome, nicks, nick_exibido AS "nickExibido", nick_com_nome AS "nickComNome", ${EXIBICAO} AS exibicao, contato, origem, observacoes, nota, comentario_nota AS "comentarioNota"`;

/** De meia em meia estrela, até 5. Sem nota, fica sem avaliação. */
function nota(valor) {
  if (valor === undefined || valor === null) return null;
  if (!Number.isInteger(valor * 2) || typeof valor !== 'number' || valor < 0.5 || valor > 5) {
    throw new ErroHttp(400, 'Escolha uma avaliação de meia a 5 estrelas.');
  }
  return valor;
}

/** Os nicks, sem vazios nem repetidos, qual deles aparece e se vem junto com o nome. */
function nicks(corpo) {
  const todos = lista(corpo.nicks ?? [], 'os nicks', 20).map((n) => textoLivre(n, 'cada nick', 100)).filter(Boolean);
  const unicos = [...new Set(todos)];
  const exibido = textoLivre(corpo.nickExibido, 'o nick exibido', 100);
  if (exibido && !unicos.includes(exibido)) throw new ErroHttp(400, 'O nick escolhido para aparecer não está na lista de nicks.');
  return [JSON.stringify(unicos), exibido, exibido !== '' && corpo.nickComNome === true];
}

const validar = (corpo = {}) => [
  texto(corpo.nome, 'o nome'),
  textoLivre(corpo.contato, 'o contato', 200),
  textoLivre(corpo.origem, 'a origem', 200),
  textoLivre(corpo.observacoes, 'as observações'),
  nota(corpo.nota),
  textoLivre(corpo.comentarioNota, 'o comentário da avaliação'),
  ...nicks(corpo),
];

/** Cadastro simples. O histórico de compras sai das ordens, que guardam de qual cliente são. */
function rotasClientes(db) {
  const rotas = express.Router();
  const encontrado = ([cliente]) => {
    if (!cliente) throw new ErroHttp(404, 'Cliente não encontrado.');
    return cliente;
  };

  rotas.get('/', async (_req, res) => {
    const clientes = await db.consultar(`SELECT ${CAMPOS} FROM clientes ORDER BY id`);
    res.json(clientes.sort((a, b) => a.exibicao.localeCompare(b.exibicao, 'pt-BR')));
  });

  rotas.get('/:id', async (req, res) => {
    res.json(encontrado(await db.consultar(`SELECT ${CAMPOS} FROM clientes WHERE id = $1`, [idDaRota(req.params.id)])));
  });

  rotas.post('/', async (req, res) => {
    const [cliente] = await db.consultar(
      `INSERT INTO clientes (nome, contato, origem, observacoes, nota, comentario_nota, nicks, nick_exibido, nick_com_nome)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${CAMPOS}`,
      validar(req.body),
    );
    res.status(201).json(cliente);
  });

  rotas.put('/:id', async (req, res) => {
    const id = idDaRota(req.params.id);
    res.json(
      encontrado(
        await db.consultar(
          `UPDATE clientes SET nome = $1, contato = $2, origem = $3, observacoes = $4, nota = $5, comentario_nota = $6,
             nicks = $7, nick_exibido = $8, nick_com_nome = $9 WHERE id = $10 RETURNING ${CAMPOS}`,
          [...validar(req.body), id],
        ),
      ),
    );
  });

  /** As ordens do cliente continuam, só que sem cliente. */
  rotas.delete('/:id', async (req, res) => {
    encontrado(await db.consultar('DELETE FROM clientes WHERE id = $1 RETURNING id', [idDaRota(req.params.id)]));
    res.status(204).end();
  });

  return rotas;
}

module.exports = { rotasClientes, EXIBICAO };
