/*
 * Baixa os dados de ARC Raiders. A Embark não oferece uma API pública; estas são as bases da comunidade:
 *   MetaForge   lista completa de itens e imagens do jogo (exige crédito visível no site)
 *   ArcTracker  receitas, attachments compatíveis com cada arma e nomes em português
 *   Wiki        upgrades das armas amplificadas, encaixes e moedas
 */
const FONTES = [
  { nome: 'MetaForge', url: 'https://metaforge.app/arc-raiders' },
  { nome: 'ArcTracker', url: 'https://arctracker.io' },
  { nome: 'ARC Raiders Wiki', url: 'https://arcraiders.wiki' },
];

const METAFORGE = 'https://metaforge.app/api/arc-raiders/items?includeComponents=true&limit=100&page=';
const ARCTRACKER = 'https://arctracker.io/api/items';
const WIKI = 'https://arcraiders.wiki/w/api.php?format=json&formatversion=2&';

async function baixarJson(url) {
  const resposta = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; catalog-sync/1.0)' },
    signal: AbortSignal.timeout(40_000),
  });
  if (!resposta.ok) throw new Error(`${new URL(url).host} respondeu ${resposta.status}`);
  return resposta.json();
}

/** Busca todas as páginas, poucas por vez. O limite do MetaForge é de 20 requisições por minuto. */
async function baixarMetaforge() {
  const primeira = await baixarJson(METAFORGE + 1);
  const itens = [...primeira.data];
  const paginas = Array.from({ length: primeira.pagination.totalPages - 1 }, (_, i) => i + 2);
  while (paginas.length) {
    const respostas = await Promise.all(paginas.splice(0, 5).map((p) => baixarJson(METAFORGE + p)));
    respostas.forEach((r) => itens.push(...r.data));
  }
  return itens;
}

const paginaWiki = async (titulo) =>
  (await baixarJson(`${WIKI}action=parse&prop=wikitext&page=${titulo}`)).parse.wikitext;

async function baixarMoedas() {
  const nomes = [...(await paginaWiki('Currency')).matchAll(/\{\{ILink\|([^|}]+)\|img=([^|}]+)/g)];
  const titulos = nomes.map(([, , icone]) => `File:${icone}.png`).join('|');
  const { query } = await baixarJson(`${WIKI}action=query&prop=imageinfo&iiprop=url&titles=${encodeURIComponent(titulos)}`);
  const imagens = new Map(query.pages.map((p) => [p.title, p.imageinfo?.[0]?.url ?? null]));
  return nomes.map(([, nome, icone]) => ({ nome, imagem: imagens.get(`File:${icone}.png`) ?? null }));
}

async function baixarFontes() {
  const [metaforge, arctracker, amplificadas, armasWiki, mods, moedas] = await Promise.all([
    baixarMetaforge(),
    baixarJson(ARCTRACKER).then((r) => r.items),
    paginaWiki('Amplified_Weapons'),
    paginaWiki('Weapons'),
    baixarJson(`${WIKI}action=cargoquery&limit=500&tables=weaponMods&fields=_pageName=page,slot,function`).then((r) =>
      r.cargoquery.map((c) => c.title),
    ),
    baixarMoedas(),
  ]);
  return { metaforge, arctracker, amplificadas, armasWiki, mods, moedas };
}

module.exports = { FONTES, baixarFontes };
