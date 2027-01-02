const express = require('express');
const multer = require('multer');
const { EXTENSOES } = require('./fotos');
const { CATEGORIAS, NIVEL_AMPLIFICADA, catalogoComValores } = require('./catalogo');
const { EXIBICAO } = require('./clientes');
const { NOMES_ENCAIXES, nomeComNivel, validarConfiguracao } = require('./armas');
const { carregarReceitas, montarPartes } = require('./materiais');
const { ErroHttp, texto, textoLivre, inteiro, centavos, lista, idDaRota } = require('./validacao');

// "foto" é a que aparece na tela: a enviada pelo usuário ou, na falta dela, a do jogo.
const COLUNAS = `id, nome, nome_en AS "nomeEn", categoria, subcategoria, descricao, raridade,
  valor_venda::float8 AS "valorVenda", valor_jogo AS "valorJogo",
  COALESCE(foto, imagem_jogo) AS foto, foto IS NOT NULL AS "fotoPropria", enquadramento,
  composicao, rendimento, arma, nivel, attachments, upgrades, slot, armas, jogo_id AS "jogoId", oculto`;

/** Campo do formulário -> coluna. Também é a lista do que a sincronização respeita quando editado. */
const EDITAVEIS = {
  nome: 'nome',
  categoria: 'categoria',
  subcategoria: 'subcategoria',
  descricao: 'descricao',
  valorVenda: 'valor_venda',
  enquadramento: 'enquadramento',
  composicao: 'composicao',
  rendimento: 'rendimento',
  arma: 'arma',
  nivel: 'nivel',
  attachments: 'attachments',
  upgrades: 'upgrades',
  slot: 'slot',
  armas: 'armas',
};
const EM_JSON = new Set(['enquadramento', 'composicao', 'attachments', 'upgrades', 'armas']);

const VAZIO = {
  subcategoria: null, descricao: '', enquadramento: null, composicao: [], rendimento: 1,
  arma: null, nivel: null, attachments: [], upgrades: [], slot: null, armas: null,
};

/** O JSONB não guarda a ordem das chaves, então a comparação também não pode depender dela. */
const canonico = (v) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );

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

  /** Posição e zoom da imagem no quadrado, em porcentagem do lado. */
  const validarEnquadramento = (valor) => {
    let e = valor;
    if (typeof valor === 'string') {
      try {
        e = JSON.parse(valor || 'null');
      } catch {
        e = {};
      }
    }
    if (e === null) return null;
    const { zoom, x, y } = e;
    if (![zoom, x, y].every(Number.isFinite) || zoom < 1 || zoom > 5 || Math.abs(x) > 250 || Math.abs(y) > 250) {
      throw new ErroHttp(400, 'Confira o enquadramento da imagem.');
    }
    return { zoom, x, y };
  };

  const validarComposicao = async (valor, idDoItem) => {
    const materiais = lista(valor, 'os materiais');
    const existentes = new Map((await db.consultar('SELECT id, nome FROM itens')).map((i) => [i.id, i.nome]));
    const vistos = new Set();
    return materiais.map((m) => {
      const quantidade = inteiro(m?.quantidade, 'a quantidade de cada material', 1);
      const itemId = m.itemId ?? null;
      if (itemId === null) return { itemId, nome: texto(m.nome, 'o nome do material'), quantidade };
      if (!existentes.has(itemId)) throw new ErroHttp(400, 'Um dos materiais não existe mais no cadastro.');
      if (itemId === idDoItem) throw new ErroHttp(400, 'Um item não pode ser material dele mesmo.');
      if (vistos.has(itemId)) throw new ErroHttp(400, `O material "${existentes.get(itemId)}" está repetido.`);
      vistos.add(itemId);
      return { itemId, nome: existentes.get(itemId), quantidade };
    });
  };

  /** Campos que não vieram ficam como estão. */
  const validar = async (corpo = {}, atual = VAZIO) => {
    const valor = (campo) => (corpo[campo] === undefined ? atual[campo] : corpo[campo]);
    const dados = {
      nome: texto(valor('nome'), 'o nome do item'),
      categoria: texto(valor('categoria'), 'a categoria'),
      subcategoria: textoLivre(valor('subcategoria'), 'a subcategoria', 100) || null,
      descricao: textoLivre(valor('descricao'), 'a descrição'),
      valorVenda: centavos(valor('valorVenda'), 'o valor'),
      enquadramento: validarEnquadramento(valor('enquadramento')),
      composicao: corpo.composicao === undefined ? atual.composicao : await validarComposicao(corpo.composicao, atual.id),
      rendimento: inteiro(valor('rendimento'), 'quantas unidades cada fabricação rende', 1),
      arma: null, nivel: null, attachments: [], upgrades: [], slot: null, armas: null,
    };
    if (!CATEGORIAS.includes(dados.categoria)) {
      throw new ErroHttp(400, `A categoria precisa ser ${CATEGORIAS.slice(0, -1).join(', ')} ou ${CATEGORIAS.at(-1)}.`);
    }
    const catalogo = await catalogoComValores(db.consultar);

    if (dados.categoria === 'Armas') {
      dados.arma = textoLivre(valor('arma'), 'a arma', 100) || null;
      const arma = catalogo.armas.find((a) => a.id === dados.arma);
      if (dados.arma && !arma) throw new ErroHttp(400, 'Esta arma não está no catálogo de ARC Raiders.');
      dados.nivel = inteiro(valor('nivel'), 'o nível da arma', 1);
      if (dados.nivel > NIVEL_AMPLIFICADA) throw new ErroHttp(400, 'O nível da arma vai de 1 a 4, ou Amplificada.');
      if (arma && !arma.niveis.includes(dados.nivel)) {
        const nivel = dados.nivel === NIVEL_AMPLIFICADA ? 'versão Amplificada' : `nível ${dados.nivel}`;
        throw new ErroHttp(400, `${arma.nome} não tem ${nivel} em ARC Raiders.`);
      }
      dados.nome = texto(nomeComNivel(dados.nome, dados.nivel, arma), 'o nome do item');
      const config = await validarConfiguracao(
        db.consultar,
        catalogo,
        dados,
        lista(valor('attachments'), 'os attachments'),
        lista(valor('upgrades'), 'os upgrades'),
      );
      dados.attachments = config.attachments.map((a) => a.itemId);
      dados.upgrades = config.upgrades.map((u) => u.id);
    } else if (textoLivre(valor('slot'), 'o encaixe', 100)) {
      dados.slot = valor('slot');
      if (!NOMES_ENCAIXES[dados.slot]) throw new ErroHttp(400, 'Escolha um encaixe de attachment válido.');
      dados.armas = [...new Set(lista(valor('armas') ?? [], 'as armas compatíveis'))];
      for (const id of dados.armas) {
        const arma = catalogo.armas.find((a) => a.id === id);
        if (!arma) throw new ErroHttp(400, 'Há uma arma compatível que não existe no catálogo.');
        if (!arma.slots.includes(dados.slot)) {
          throw new ErroHttp(400, `${arma.nome} não tem encaixe de ${NOMES_ENCAIXES[dados.slot]}.`);
        }
      }
    }
    return dados;
  };

  const parametros = (dados) =>
    Object.keys(EDITAVEIS).map((campo) =>
      EM_JSON.has(campo) && dados[campo] !== null ? JSON.stringify(dados[campo]) : dados[campo],
    );

  /** Uma arma cadastrada à mão usa a imagem e os dados do jogo daquele nível. */
  const ligarAoJogo = async (item) => {
    if (item.jogoId || item.categoria !== 'Armas') return item;
    const [atualizado] = await db.consultar(
      `UPDATE itens SET (imagem_jogo, raridade, valor_jogo, nome_en) =
         (SELECT j.imagem_jogo, j.raridade, j.valor_jogo, j.nome_en FROM itens j WHERE j.jogo_id = $1)
       WHERE id = $2 RETURNING ${COLUNAS}`,
      [`arma-${item.arma}-${item.nivel}`, item.id],
    );
    return atualizado;
  };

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

  /** Materiais do item, já com os níveis anteriores, attachments e upgrades da configuração dele. */
  rotas.get('/:id/materiais', async (req, res) => {
    const item = await buscar(req.params.id);
    const [catalogo, receitas] = await Promise.all([catalogoComValores(db.consultar), carregarReceitas(db.consultar)]);
    const arma = catalogo.armas.find((a) => a.id === item.arma);
    const linha = {
      itemId: item.id,
      arma: item.arma,
      attachments: item.attachments.map((id) => ({ itemId: id, nome: receitas.get(id)?.nome ?? 'Attachment excluído' })),
      upgrades: item.upgrades.map((id) => ({ id, nome: arma?.upgrades.find((u) => u.id === id)?.nome ?? id })),
    };
    res.json(montarPartes(receitas, catalogo, linha));
  });

  /**
   * Quem já comprou o item, da compra mais recente para a mais antiga. Uma arma vale por todos os níveis dela, e um
   * attachment conta também quando foi encaixado em uma arma. Ordens canceladas não são compras.
   */
  rotas.get('/:id/compradores', async (req, res) => {
    const item = await buscar(req.params.id);
    const compras = await db.consultar(
      `SELECT c.id, c.nome, o.id AS "ordemId", o.data_criacao AS data, oi.quantidade, i.nome AS item
       FROM ordem_itens oi
       JOIN ordens o ON o.id = oi.ordem_id
       JOIN itens i ON i.id = oi.item_id
       LEFT JOIN (SELECT id, ${EXIBICAO} AS nome FROM clientes) c ON c.id = o.cliente_id
       WHERE o.status <> 'cancelada'
         AND (oi.item_id IN (SELECT id FROM itens WHERE id = $1 OR (categoria = 'Armas' AND arma = $2)) OR oi.attachments @> $3::jsonb)
       ORDER BY o.data_criacao DESC, o.id DESC, i.nivel, i.nome`,
      [item.id, item.categoria === 'Armas' ? item.arma : null, JSON.stringify([{ itemId: item.id }])],
    );
    const somar = (linhas) => linhas.reduce((soma, l) => soma + l.quantidade, 0);
    const porCliente = Map.groupBy(compras, (l) => l.id);
    const semCliente = porCliente.get(null) ?? [];
    porCliente.delete(null);
    res.json({
      clientes: [...porCliente].map(([id, linhas]) => ({
        id,
        nome: linhas[0].nome,
        quantidade: somar(linhas),
        ordens: new Set(linhas.map((l) => l.ordemId)).size,
        ultimaCompra: linhas[0].data,
        // Os níveis comprados da arma, ou as armas em que o attachment foi encaixado.
        itens: [...Map.groupBy(linhas, (l) => l.item)].map(([nome, doItem]) => ({ nome, quantidade: somar(doItem) })),
      })),
      semCliente: somar(semCliente),
    });
  });

  rotas.post('/', upload, async (req, res) => {
    const dados = await validar(req.body);
    const foto = req.file ? await fotos.salvar(req.file) : null;
    const colunas = Object.values(EDITAVEIS);
    const [item] = await db.consultar(
      `INSERT INTO itens (${colunas.join(', ')}, foto)
       VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')}, $${colunas.length + 1}) RETURNING ${COLUNAS}`,
      [...parametros(dados), foto],
    );
    res.status(201).json(await ligarAoJogo(item));
  });

  /** Ocultar vale para a ficha inteira: uma arma vai com todos os níveis. */
  rotas.put('/ocultos', async (req, res) => {
    const ids = lista(req.body?.ids, 'os itens');
    const { oculto } = req.body;
    if (!ids.length || !ids.every(Number.isInteger) || typeof oculto !== 'boolean') throw new ErroHttp(400, 'Confira os itens.');
    res.json(
      await db.consultar(
        `UPDATE itens SET oculto = $1 WHERE id IN (SELECT jsonb_array_elements_text($2::jsonb)::int) RETURNING ${COLUNAS}`,
        [oculto, JSON.stringify(ids)],
      ),
    );
  });

  rotas.put('/:id', upload, async (req, res) => {
    const atual = await buscar(req.params.id);
    const dados = await validar(req.body, atual);
    const fotoAtual = atual.fotoPropria ? atual.foto : null;
    let foto = fotoAtual;
    if (req.file) foto = await fotos.salvar(req.file);
    else if (req.body?.removerFoto === 'true') foto = null;

    const editados = Object.keys(EDITAVEIS).filter((c) => canonico(dados[c]) !== canonico(atual[c]));
    const colunas = Object.values(EDITAVEIS);
    const n = colunas.length;
    const [item] = await db.consultar(
      `UPDATE itens SET ${colunas.map((c, i) => `${c} = $${i + 1}`).join(', ')}, foto = $${n + 1},
         campos_editados = (SELECT COALESCE(jsonb_agg(DISTINCT c), '[]') FROM jsonb_array_elements(campos_editados || $${n + 2}::jsonb) c)
       WHERE id = $${n + 3} RETURNING ${COLUNAS}`,
      [...parametros(dados), foto, JSON.stringify(editados), atual.id],
    );
    if (!item) throw new ErroHttp(404, 'Item não encontrado.');
    if (foto !== fotoAtual) await apagarFoto(fotoAtual);
    res.json(await ligarAoJogo(item));
  });

  rotas.delete('/:id', async (req, res) => {
    const item = await buscar(req.params.id);
    const [uso] = await db.consultar(
      `SELECT
         (SELECT COUNT(DISTINCT ordem_id)::int FROM ordem_itens WHERE item_id = $1 OR attachments @> $2::jsonb) AS ordens,
         (SELECT COUNT(*)::int FROM itens WHERE composicao @> $2::jsonb) AS receitas,
         (SELECT COUNT(*)::int FROM itens WHERE attachments @> $3::jsonb) AS armas`,
      [item.id, JSON.stringify([{ itemId: item.id }]), JSON.stringify([item.id])],
    );
    if (uso.ordens > 0) {
      throw new ErroHttp(
        409,
        `"${item.nome}" está em ${uso.ordens} ordem(ns) de serviço. Remova-o das ordens antes de excluir.`,
      );
    }
    if (uso.receitas > 0) throw new ErroHttp(409, `"${item.nome}" é material de ${uso.receitas} item(ns) do cadastro.`);
    if (uso.armas > 0) throw new ErroHttp(409, `"${item.nome}" está na configuração de ${uso.armas} arma(s) do cadastro.`);
    await db.consultar('DELETE FROM itens WHERE id = $1', [item.id]);
    if (item.fotoPropria) await apagarFoto(item.foto);
    res.status(204).end();
  });

  return rotas;
}

module.exports = { rotasItens };
