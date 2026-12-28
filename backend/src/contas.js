const express = require('express');
const { ErroHttp, idDaRota, texto, email } = require('./validacao');

const validar = (corpo = {}) => [texto(corpo.nome, 'o nome'), texto(corpo.plataforma, 'a plataforma'), email(corpo.email)];

/** Contas do jogo usadas para farmar. Quanto de cada item da ordem está em cada uma fica em ordem_item_contas. */
function rotasContas(db) {
  const rotas = express.Router();
  const encontrada = ([conta]) => {
    if (!conta) throw new ErroHttp(404, 'Conta não encontrada.');
    return conta;
  };

  rotas.get('/', async (_req, res) => {
    const contas = await db.consultar('SELECT id, nome, plataforma, email FROM contas ORDER BY id');
    res.json(contas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
  });

  rotas.post('/', async (req, res) => {
    const [conta] = await db.consultar(
      'INSERT INTO contas (nome, plataforma, email) VALUES ($1, $2, $3) RETURNING id, nome, plataforma, email',
      validar(req.body),
    );
    res.status(201).json(conta);
  });

  rotas.put('/:id', async (req, res) => {
    const id = idDaRota(req.params.id);
    res.json(
      encontrada(
        await db.consultar('UPDATE contas SET nome = $1, plataforma = $2, email = $3 WHERE id = $4 RETURNING id, nome, plataforma, email', [
          ...validar(req.body), id,
        ]),
      ),
    );
  });

  /** As ordens continuam; os itens só deixam de mostrar que estavam nesta conta. */
  rotas.delete('/:id', async (req, res) => {
    encontrada(await db.consultar('DELETE FROM contas WHERE id = $1 RETURNING id', [idDaRota(req.params.id)]));
    res.status(204).end();
  });

  return rotas;
}

module.exports = { rotasContas };
