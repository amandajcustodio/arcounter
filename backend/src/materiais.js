/*
 * Cálculo de materiais. Cada linha da ordem tem "partes" (o item, seus attachments e upgrades);
 * cada parte rende uma quantidade por fabricação e lista o que ela gasta.
 */

/** Itens com o que é preciso para montar receitas. */
async function carregarReceitas(consultar) {
  const itens = await consultar(
    `SELECT id, nome, categoria, composicao, rendimento, COALESCE(foto, imagem_jogo) AS foto, enquadramento FROM itens`,
  );
  return new Map(itens.map((i) => [i.id, i]));
}

const somar = (mapa, material, quantidade) => {
  const chave = material.itemId ?? material.nome;
  const atual = mapa.get(chave);
  if (atual) atual.quantidade += quantidade;
  else mapa.set(chave, { ...material, quantidade });
};

/**
 * Materiais de uma fabricação do item. Uma arma de nível anterior é aberta nos materiais dela,
 * porque também precisa ser fabricada; os demais materiais ficam como estão na receita.
 */
function abrirReceita(receitas, composicao, caminho, vezes = 1, mapa = new Map()) {
  for (const m of composicao) {
    const item = receitas.get(m.itemId);
    if (item?.categoria === 'Armas' && item.composicao.length && !caminho.includes(item.id)) {
      abrirReceita(receitas, item.composicao, [...caminho, item.id], vezes * m.quantidade, mapa);
    } else {
      const { nome = m.nome, foto = null, enquadramento = null } = item ?? {};
      somar(mapa, { itemId: item?.id ?? null, nome, foto, enquadramento }, vezes * m.quantidade);
    }
  }
  return mapa;
}

function montarPartes(receitas, catalogo, linha) {
  const item = receitas.get(linha.itemId);
  const parte = (tipo, nome, composicao, rendimento, caminho) => ({
    tipo,
    nome,
    rendimento,
    materiais: [...abrirReceita(receitas, composicao, caminho).values()],
  });
  const arma = catalogo.armas.find((a) => a.id === linha.arma);
  return [
    parte('item', item.nome, item.composicao, item.rendimento, [item.id]),
    ...linha.attachments.map((a) => {
      const cadastro = receitas.get(a.itemId);
      return cadastro?.composicao.length
        ? parte('attachment', cadastro.nome, cadastro.composicao, cadastro.rendimento, [cadastro.id])
        : // Sem receita conhecida, o próprio attachment é o que falta conseguir.
          parte('attachment', a.nome, [{ itemId: a.itemId, nome: a.nome, quantidade: 1 }], 1, []);
    }),
    ...linha.upgrades.map((u) =>
      parte('upgrade', u.nome, arma?.upgrades.find((x) => x.id === u.id)?.materiais ?? [], 1, []),
    ),
  ];
}

/** Materiais para fabricar "quantidade" unidades, em fabricações inteiras. */
function materiaisPara(partes, quantidade, mapa = new Map()) {
  for (const { rendimento, materiais } of partes) {
    const vezes = Math.ceil(quantidade / rendimento);
    if (vezes) for (const { quantidade: porVez, ...m } of materiais) somar(mapa, m, porVez * vezes);
  }
  return mapa;
}

/** Unidades já feitas da parte: a do attachment é só dele; o item e os upgrades seguem o item. */
const feitosDaParte = (linha, indice) => linha.attachments[indice - 1]?.concluidos ?? linha.itemConcluidos;

/** Junta as linhas: total original, quanto as concluídas já abateram e o que falta. */
function consolidar(linhas) {
  const total = new Map();
  const restante = new Map();
  for (const l of linhas) {
    materiaisPara(l.partes, l.quantidade, total);
    // As partes vêm na ordem de montarPartes: item, attachments e upgrades.
    l.partes.forEach((p, i) => materiaisPara([p], l.quantidade - feitosDaParte(l, i), restante));
  }
  return [...total].map(([chave, { quantidade, ...m }]) => {
    const falta = restante.get(chave)?.quantidade ?? 0;
    return { ...m, total: quantidade, abatido: quantidade - falta, restante: falta };
  });
}

module.exports = { carregarReceitas, montarPartes, abrirReceita, consolidar };
