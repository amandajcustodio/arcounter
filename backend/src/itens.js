const express = require('express');
const multer = require('multer');
const { EXTENSOES } = require('./fotos');
const { ErroHttp, texto, inteiro, idDaRota } = require('./validacao');

const COLUNAS = 'id, nome, categoria, valor_venda AS "valorVenda", foto';

function rotasItens(db, fotos) {
  const rotas = express.Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    // O Vercel recusa requisições acima de 4,5 MB.
    limits: { fileSize: 4 * 1024 * 1024 },
    fileFilter: (_req, arquivo, cb) =>
      EXTENSOES[arquivo.mimetype]
        ? cb(null, true)
        : cb(new ErroHttp(400, 'A foto precisa ser JPG, PNG, WEBP ou GIF.')),
  }).single('foto');

  const buscar = async (id) => {
    const [item] = await db.consultar(`SELECT ${COLUNAS} FROM itens WHERE id = $1`, [idDaRota(id)]);
    if (!item) throw new ErroHttp(404, 'Item não encontrado.');
    return item;
  };

  const validar = (corpo = {}) => [
    texto(corpo.nome, 'o nome do item'),
    texto(corpo.categoria, 'a categoria'),
    inteiro(corpo.valorVenda, 'o valor de venda', 0),
  ];

  /** Uma foto que sobra no armazenamento não deve desfazer o que já foi salvo. */
  const apagarFoto = async (endereco) => {
    if (!endereco) return;
    try {
      await fotos.apagar(endereco);
    } catch (erro) {
      console.error('Não foi possível apagar a foto', endereco, erro);
    }
  };

  rotas.get('/', async (_req, res) => {
    res.json(await db.consultar(`SELECT ${COLUNAS} FROM itens ORDER BY lower(nome), id`));
  });

  rotas.get('/:id', async (req, res) => {
    res.json(await buscar(req.params.id));
  });

  rotas.post('/', upload, async (req, res) => {
    const dados = validar(req.body);
    const foto = req.file ? await fotos.salvar(req.file) : null;
    const [item] = await db.consultar(
      `INSERT INTO itens (nome, categoria, valor_venda, foto) VALUES ($1, $2, $3, $4) RETURNING ${COLUNAS}`,
      [...dados, foto],
    );
    res.status(201).json(item);
  });

  rotas.put('/:id', upload, async (req, res) => {
    const atual = await buscar(req.params.id);
    const dados = validar(req.body);
    let foto = atual.foto;
    if (req.file) foto = await fotos.salvar(req.file);
    else if (req.body.removerFoto === 'true') foto = null;

    const [item] = await db.consultar(
      `UPDATE itens SET nome = $1, categoria = $2, valor_venda = $3, foto = $4 WHERE id = $5 RETURNING ${COLUNAS}`,
      [...dados, foto, atual.id],
    );
    if (!item) throw new ErroHttp(404, 'Item não encontrado.');
    if (foto !== atual.foto) await apagarFoto(atual.foto);
    res.json(item);
  });

  rotas.delete('/:id', async (req, res) => {
    const item = await buscar(req.params.id);
    const [{ total }] = await db.consultar(
      'SELECT COUNT(*)::int AS total FROM ordem_itens WHERE item_id = $1',
      [item.id],
    );
    if (total > 0) {
      throw new ErroHttp(
        409,
        `"${item.nome}" está em ${total} ordem(ns) de serviço. Remova-o das ordens antes de excluir.`,
      );
    }
    await db.consultar('DELETE FROM itens WHERE id = $1', [item.id]);
    await apagarFoto(item.foto);
    res.status(204).end();
  });

  return rotas;
}

module.exports = { rotasItens };
