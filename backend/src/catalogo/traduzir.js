/*
 * Deixa o catálogo em português. A preferência é do nome oficial (ArcTracker);
 * traducoes.json cobre o que as fontes só têm em inglês. O que não estiver em nenhum fica como veio.
 */
const T = require('./traducoes.json');

/** Mude quando traducoes.json ou as regras daqui mudarem: o cadastro é traduzido de novo no próximo início. */
const VERSAO_TRADUCAO = 1;

const buscar = (mapa, texto) => (Object.hasOwn(mapa, texto) ? mapa[texto] : null);

/** "Bucket (Backpack Charm)" -> "Balde (Pingente de Mochila)". */
function traduzirNome(nome) {
  const [, base, tipo] = nome.match(/^(.+) \(([^)]+)\)$/) ?? [];
  if (!buscar(T.tipos, tipo)) return buscar(T.nomes, nome) ?? nome;
  return `${buscar(T.nomes, base) ?? base.replace(/^Face (?=\d+$)/, 'Rosto ')} (${T.tipos[tipo]})`;
}

/** "20% Reduced Vertical Recoil" -> "-20% de recuo vertical". */
function traduzirEfeito(efeito) {
  const [, numero, unidade, sentido, atributo] =
    efeito.match(/^([+-]?[\d.]+)(%|\/s|s)? ?(Reduced |Increased )?(.+)$/) ?? [];
  let nome = buscar(T.atributos, atributo);
  if (!nome) return efeito;
  const sinal = sentido ? (sentido === 'Reduced ' ? '-' : '+') : '';
  if (numero === '+1') nome = nome.replace('balas recarregadas', 'bala recarregada');
  const ligacao = /^(projéteis|cartucho|balas?)/.test(nome) ? '' : 'de ';
  return `${sinal}${numero.replace('.', ',')}${unidade ?? ''} ${ligacao}${nome}`;
}

const traduzirDescricao = (texto) => buscar(T.descricoes, texto) ?? texto.split('; ').map(traduzirEfeito).join('; ');
const traduzirSubcategoria = (s) => s?.replace(/: (.+)$/, (tudo, tipo) => (buscar(T.tipos, tipo) ? `: ${T.tipos[tipo]}` : tudo)) ?? null;

function traduzirCatalogo({ itens, armas, ...resto }) {
  // O nível entra depois do nome, como no resto do sistema: "Grampo de Cabelo 2".
  const nomeDaArma = new Map();
  for (const a of armas) {
    const primeiro = itens.find((i) => i.arma === a.id && i.nivel === a.niveis[0]);
    nomeDaArma.set(a.id, primeiro?.nomePt?.replace(/ I$/, '') ?? a.nome);
  }
  const ingles = new Map(armas.map((a) => [a.id, a.nome]));
  const nomes = new Map(
    itens.map((i) => [
      i.jogoId,
      i.arma ? i.nome.replace(ingles.get(i.arma), () => nomeDaArma.get(i.arma)) : (i.nomePt ?? traduzirNome(i.nome)),
    ]),
  );
  const materiais = (lista) => lista.map((m) => ({ ...m, nome: nomes.get(m.jogoId) ?? traduzirNome(m.nome) }));

  return {
    ...resto,
    traducao: VERSAO_TRADUCAO,
    armas: armas.map((a) => ({
      ...a,
      nome: nomeDaArma.get(a.id),
      upgrades: a.upgrades.map((u) => ({
        ...u,
        nome: buscar(T.upgrades, u.nome) ?? u.nome,
        nomeEn: u.nome,
        descricao: traduzirDescricao(u.descricao),
        efeitos: u.efeitos.map(traduzirEfeito),
        pesquisa: u.pesquisa && (buscar(T.pesquisas, u.pesquisa) ?? u.pesquisa),
        materiais: materiais(u.materiais),
      })),
    })),
    itens: itens.map(({ nomePt, ...i }) => ({
      ...i,
      nome: nomes.get(i.jogoId),
      nomeEn: i.nome,
      subcategoria: traduzirSubcategoria(i.subcategoria),
      descricao: traduzirDescricao(i.descricao),
      composicao: materiais(i.composicao),
    })),
  };
}

/**
 * As ordens guardam uma cópia dos nomes. Troca os que ainda estão em inglês,
 * também nas encerradas e nas receitas editadas; valores e quantidades não mudam.
 */
async function traduzirGravados(consultar, { itens, armas }, originais) {
  const nomes = new Map(armas.flatMap((a) => a.upgrades).map((u) => [u.nomeEn, u.nome]));
  for (const i of itens) nomes.set(i.nomeEn, i.nome);
  const subcategorias = new Map(originais.map((o, n) => [o.subcategoria, itens[n].subcategoria]));
  const trocar = (v) => {
    if (Array.isArray(v)) return v.map(trocar);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        k === 'nome' ? (nomes.get(x) ?? x) : k === 'subcategoria' ? (subcategorias.get(x) ?? x) : trocar(x),
      ]),
    );
  };
  const atualizar = async (tabela, colunas) => {
    for (const { id, ...linha } of await consultar(`SELECT id, ${colunas.join(', ')} FROM ${tabela}`)) {
      const nova = trocar(linha);
      if (JSON.stringify(nova) === JSON.stringify(linha)) continue;
      await consultar(
        `UPDATE ${tabela} SET ${colunas.map((c, n) => `${c} = $${n + 1}`).join(', ')} WHERE id = $${colunas.length + 1}`,
        [...colunas.map((c) => (nova[c] === null ? null : JSON.stringify(nova[c]))), id],
      );
    }
  };
  await atualizar('ordem_itens', ['attachments', 'upgrades', 'registro']);
  await atualizar('itens', ['composicao']);
}

module.exports = { VERSAO_TRADUCAO, traduzirCatalogo, traduzirGravados };
