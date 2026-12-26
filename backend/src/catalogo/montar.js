const { FONTES } = require('./fontes');

const TIPOS = {
  'Assault Rifle': 'Fuzil de assalto',
  'Battle Rifle': 'Fuzil de batalha',
  'Hand Cannon': 'Canhão de mão',
  Pistol: 'Pistola',
  SMG: 'Submetralhadora',
  LMG: 'Metralhadora leve',
  Shotgun: 'Escopeta',
  'Sniper Rifle': 'Fuzil de precisão',
  Special: 'Especial',
  Modification: 'Attachment',
  Ammunition: 'Munição',
  Augment: 'Aperfeiçoamento',
  Shield: 'Escudo',
  'Quick Use': 'Uso rápido',
  'Basic Material': 'Material básico',
  'Refined Material': 'Material refinado',
  'Topside Material': 'Material da superfície',
  Material: 'Material',
  Recyclable: 'Reciclável',
  Nature: 'Natureza',
  Trinket: 'Bugiganga',
  Key: 'Chave',
  Blueprint: 'Projeto (blueprint)',
  Design: 'Projeto de mobília',
  Research: 'Pesquisa',
  'Research Item': 'Item de pesquisa',
  'Quest Item': 'Item de missão',
  Furniture: 'Mobília',
  'Outpost Room': 'Cômodo do posto',
  Stencil: 'Estampa',
  Outfits: 'Traje',
  Cosmetic: 'Cosmético',
  Misc: 'Diversos',
};
const ENCAIXES = ['Muzzle', 'Shotgun-Muzzle', 'Underbarrel', 'Light-Mag', 'Medium-Mag', 'Shotgun-Mag', 'Stock'];
const ROMANOS = ['i', 'ii', 'iii', 'iv'];

const chave = (nome) => nome.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const slug = (nome) => nome.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const limpar = (texto) => (texto ?? '').replaceAll('\0', '').trim();

/** Regras dos upgrades de cada arma, na página "Amplified Weapons" da wiki. */
function lerUpgrades(wikitexto) {
  const porArma = new Map();
  for (const bloco of wikitexto.split('<div id="').slice(1)) {
    const arma = bloco.slice(0, bloco.indexOf('"'));
    const partes = bloco.split(/^! style="[^"]*border-left: 4px[^"]*" \| /m).slice(1);
    const nomes = partes.map((p) => p.split('\n')[0].trim());
    const upgrades = partes.map((parte, i) => {
      const campo = (nome) => parte.match(new RegExp(`'''${nome}:''' (.*?)(?:<br|\\n)`))?.[1] ?? '';
      const lista = (nome) => campo(nome).split(',').map((s) => s.trim()).filter(Boolean);
      const conflitos = lista('Conflicts');
      return {
        id: slug(nomes[i]),
        nome: nomes[i],
        descricao: limpar(parte.match(/\|-\n\| (.*)/)?.[1]),
        efeitos: [...parte.matchAll(/^\* (.*)$/gm)].map((m) => limpar(m[1])),
        pesquisa: campo('Research').match(/\|([^\]]+)\]\]/)?.[1] ?? null,
        materiais: [...campo('Materials').matchAll(/(\d+) \[\[([^\]|]+)/g)].map((m) => ({
          nome: m[2],
          quantidade: Number(m[1]),
        })),
        requer: lista('Requires').map(slug),
        conflita: conflitos.filter((c) => !/ Mod$/.test(c)).map(slug),
        // "Magazine Mod" e "Stock Mod": o upgrade impede usar um attachment nesse encaixe.
        bloqueia: conflitos.filter((c) => / Mod$/.test(c)).map((c) => c.replace(/ Mod$/, '')),
      };
    });
    porArma.set(chave(arma), upgrades);
  }
  return porArma;
}

/** Encaixes de cada arma na página "Weapons" da wiki; serve para conferir o ArcTracker. */
function lerEncaixes(wikitexto) {
  const porArma = new Map();
  for (const linha of wikitexto.split(/^\|-/m)) {
    const nome = linha.match(/\{\{ILink\|([^|]+)\|\|160/)?.[1];
    if (nome) porArma.set(chave(nome), [...linha.matchAll(/\{\{Icon\|Mods ([^}]+)\}\}/g)].map((m) => m[1]).sort());
  }
  return porArma;
}

function montarCatalogo({ metaforge, arctracker, amplificadas, armasWiki, mods, moedas }) {
  const avisos = [];
  const rastreados = new Map(arctracker.map((x) => [x.id, x]));
  const encaixeDoMod = new Map(mods.map((m) => [chave(m.page), m.slot]));
  const funcaoDoMod = new Map(
    mods.map((m) => [chave(m.page), m.function.split('@').map((s) => s.trim()).filter(Boolean).join('; ')]),
  );
  const nomesMoedas = new Map(moedas.map((m) => [chave(m.nome), m]));

  // ---- Armas ----
  const armasRastreadas = arctracker.filter((x) => x.isWeapon);
  const familias = new Map();
  for (const x of armasRastreadas) {
    if (x.id.includes('_amplified')) continue;
    const nivel = ROMANOS.findIndex((r) => x.id.endsWith(`_${r}`)) + 1;
    const base = nivel ? x.id.replace(/_[iv]+$/, '') : x.id;
    if (!familias.has(base)) familias.set(base, []);
    familias.get(base).push({ nivel: nivel || 1, x });
  }
  const upgradesWiki = lerUpgrades(amplificadas);
  const encaixesWiki = lerEncaixes(armasWiki);

  // ---- Identificadores: o nome liga as duas bases ----
  const deMetaforge = new Map();
  for (const m of metaforge) if (!deMetaforge.has(chave(m.name))) deMetaforge.set(chave(m.name), m);
  const imagemDaArma = (nome) => (deMetaforge.get(chave(nome)) ?? deMetaforge.get(chave(`${nome} Rifle`)))?.icon;

  const idPorChave = new Map();
  const itens = [];
  const incluir = (item) => {
    itens.push(item);
    const k = chave(item.nome);
    if (!idPorChave.has(k)) idPorChave.set(k, item.jogoId);
  };

  const rastreadoPorChave = new Map(arctracker.filter((x) => !x.isWeapon).map((x) => [chave(x.name.en), x]));
  // Os três sapatos já vêm do MetaForge; no ArcTracker o nome traz a cor, então não há como ligar pelo nome.
  const usados = new Set(['footballshoesgreen', 'footballshoesred', 'footballshoessilver']);
  const comporItem = (m, x) => {
    const nome = limpar(m?.name ?? x.name.en);
    const moeda = nomesMoedas.get(chave(nome));
    const tipo = m?.item_type ?? x.type;
    const ehAttachment = tipo === 'Modification';
    const detalhe = ['Cosmetic', 'Furniture'].includes(tipo) && m?.subcategory;
    return {
      jogoId: m?.id ?? `at-${x.id}`,
      nome,
      nomePt: limpar(x?.name['pt-BR']) || null,
      categoria: moeda ? 'Moeda' : 'Itens',
      subcategoria: moeda ? null : (TIPOS[tipo] ?? tipo) + (detalhe ? `: ${detalhe}` : ''),
      raridade: m?.rarity || x?.rarity || null,
      descricao: limpar((ehAttachment && funcaoDoMod.get(chave(nome))) || x?.description?.['pt-BR'] || m?.description),
      valorJogo: x?.value ?? m?.value ?? null,
      imagem: m?.icon ?? x?.imageFilename ?? moeda?.imagem ?? null,
      rendimento: x?.craftQuantity ?? 1,
      slot: ehAttachment ? (encaixeDoMod.get(chave(nome)) ?? null) : null,
      receita: x?.recipe
        ? Object.entries(x.recipe).map(([id, quantidade]) => ({ nome: rastreados.get(id)?.name.en ?? id, quantidade }))
        : (m?.components ?? [])
            // O projeto é aprendido uma vez; não é gasto a cada fabricação.
            .filter((c) => c.component.item_type !== 'Blueprint')
            .map((c) => ({ nome: c.component.name, quantidade: c.quantity })),
    };
  };
  for (const m of metaforge) {
    if (m.item_type === 'Weapon' || /^Deprecated /.test(m.name)) continue;
    const x = rastreadoPorChave.get(chave(m.name));
    incluir(comporItem(m, x));
  }
  for (const x of arctracker) {
    const k = chave(x.name.en);
    // O mesmo estêncil se chama "Bulwark" em uma base e "Bulwark Stencil" na outra.
    if (x.isWeapon || usados.has(chave(x.id)) || idPorChave.has(k) || idPorChave.has(`${k}stencil`)) continue;
    if (/unknown/i.test(x.id) || /^Deprecated /.test(x.name.en)) continue;
    incluir(comporItem(null, x));
  }
  for (const m of moedas) {
    if (idPorChave.has(chave(m.nome))) continue;
    incluir({
      jogoId: `moeda-${slug(m.nome)}`, nome: m.nome, nomePt: null, categoria: 'Moeda', subcategoria: null, raridade: null,
      descricao: '', valorJogo: null, imagem: m.imagem, rendimento: 1, slot: null, receita: [],
    });
  }

  // ---- Armas: um item por nível ----
  const armas = [];
  const armasDoAttachment = new Map();
  for (const [base, niveis] of familias) {
    niveis.sort((a, b) => a.nivel - b.nivel);
    const id = slug(base.replaceAll('_', '-'));
    const nome = niveis[0].x.name.en.replace(/ I$/, '');
    const unica = niveis.length === 1;
    const amplificada = rastreados.get(`${base}_amplified`);
    const { modSlots } = niveis[0].x;

    const slots = [];
    for (const compativeis of Object.values(modSlots ?? {})) {
      const nomes = compativeis.map((a) => rastreados.get(a)?.name.en ?? a);
      const slot = encaixeDoMod.get(chave(nomes[0] ?? ''));
      if (!slot) {
        avisos.push(`${nome}: encaixe de attachment não identificado.`);
        continue;
      }
      slots.push(slot);
      for (const n of nomes) {
        if (!armasDoAttachment.has(chave(n))) armasDoAttachment.set(chave(n), []);
        armasDoAttachment.get(chave(n)).push(id);
      }
    }
    slots.sort((a, b) => ENCAIXES.indexOf(a) - ENCAIXES.indexOf(b));
    const naWiki = encaixesWiki.get(chave(nome));
    if (naWiki && naWiki.join() !== [...slots].sort().join()) {
      avisos.push(`${nome}: as fontes divergem nos encaixes (ArcTracker: ${slots.join(', ') || 'nenhum'}; wiki: ${naWiki.join(', ') || 'nenhum'}).`);
    }
    if (!modSlots && !naWiki) avisos.push(`${nome}: nenhuma fonte informa encaixes de attachment.`);

    const upgrades = amplificada ? (upgradesWiki.get(chave(nome)) ?? []) : [];
    if (amplificada && !upgrades.length) avisos.push(`${nome} Amplificada: nenhuma fonte informa os upgrades.`);
    armas.push({
      id,
      nome,
      tipo: TIPOS[niveis[0].x.type] ?? niveis[0].x.type,
      niveis: [...niveis.map((n) => n.nivel), ...(amplificada ? [5] : [])],
      // Algumas armas não têm níveis I a IV no jogo; o nome delas fica sem número.
      nivelUnico: unica,
      slots,
      upgrades: upgrades.map((u) => ({ ...u, bloqueia: slots.filter((s) => u.bloqueia.some((b) => s.endsWith(b === 'Magazine' ? 'Mag' : b))) })),
    });

    const nomeDoNivel = (n) => (n === 5 ? `${nome} Amplificada` : unica ? nome : `${nome} ${n}`);
    let anterior = null;
    for (const { nivel, x } of [...niveis, ...(amplificada ? [{ nivel: 5, x: amplificada }] : [])]) {
      const custo = Object.entries((anterior ? x.upgradeCost : x.recipe) ?? {});
      // Desde a versão 2.0, o custo de melhoria também aparece no nível anterior.
      const melhoria = anterior && !custo.length ? Object.entries(anterior.x.upgrades?.[0]?.cost ?? {}) : [];
      const receita = [...custo, ...melhoria].map(([i, quantidade]) => ({ nome: rastreados.get(i)?.name.en ?? i, quantidade }));
      if (anterior && receita.length) receita.unshift({ nome: nomeDoNivel(anterior.nivel), quantidade: 1 });
      if (!receita.length) avisos.push(`${nomeDoNivel(nivel)}: receita não informada pelas fontes.`);
      incluir({
        jogoId: `arma-${id}-${nivel}`,
        nome: nomeDoNivel(nivel),
        nomePt: limpar(x.name['pt-BR']) || null,
        categoria: 'Armas',
        subcategoria: TIPOS[x.type] ?? x.type,
        raridade: x.rarity ?? null,
        descricao: limpar((nivel === 5 ? niveis[0].x : x).description?.['pt-BR']),
        valorJogo: x.value ?? null,
        imagem: imagemDaArma(x.name.en) ?? imagemDaArma(x.name.en.replace(/ I$/, '')) ?? x.imageFilename ?? null,
        rendimento: 1,
        arma: id,
        nivel,
        slot: null,
        receita,
      });
      anterior = { nivel, x };
    }
  }

  // ---- Liga receitas e compatibilidades pelos identificadores ----
  const ligar = (lista, dono) =>
    lista.map(({ nome, quantidade }) => {
      const jogoId = idPorChave.get(chave(nome)) ?? null;
      if (!jogoId) avisos.push(`${dono}: o material "${nome}" não está na lista de itens das fontes.`);
      return { jogoId, nome, quantidade };
    });
  for (const item of itens) {
    item.composicao = ligar(item.receita, item.nome);
    delete item.receita;
    item.armas = item.subcategoria === 'Attachment' ? (armasDoAttachment.get(chave(item.nome)) ?? []) : null;
    item.arma ??= null;
    item.nivel ??= null;
  }
  for (const arma of armas) for (const u of arma.upgrades) u.materiais = ligar(u.materiais, `${arma.nome}, ${u.nome}`);

  armas.sort((a, b) => a.nome.localeCompare(b.nome));
  itens.sort((a, b) => a.jogoId.localeCompare(b.jogoId));
  // Uma resposta incompleta de alguma fonte não pode virar catálogo.
  if (armas.length < 15 || itens.length < 500 || !armas.some((a) => a.upgrades.length)) {
    throw new Error('As fontes devolveram dados incompletos.');
  }
  return { geradoEm: new Date().toISOString(), fontes: FONTES, avisos: [...new Set(avisos)], armas, itens };
}

module.exports = { montarCatalogo, slug };
