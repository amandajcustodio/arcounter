const { ErroHttp } = require('./validacao');
const { NIVEL_AMPLIFICADA } = require('./catalogo');

const NOMES_ENCAIXES = {
  Muzzle: 'boca',
  'Shotgun-Muzzle': 'boca de escopeta',
  Underbarrel: 'acoplamento inferior',
  'Light-Mag': 'carregador leve',
  'Medium-Mag': 'carregador médio',
  'Shotgun-Mag': 'carregador de escopeta',
  Stock: 'coronha',
};

/** "Il Toro" + nível, sem repetir um nível que já esteja no nome. */
function nomeComNivel(nome, nivel, arma) {
  const base = nome.replace(/\s+([1-5]|IV|V|I{1,3}|Amplificad[ao])$/i, '').trim() || nome;
  if (nivel === NIVEL_AMPLIFICADA) return `${base} Amplificada`;
  return arma?.nivelUnico ? base : `${base} ${nivel}`;
}

/**
 * Confere uma configuração com as regras de ARC Raiders e devolve os attachments e upgrades escolhidos.
 * "attachments" são ids de itens do cadastro; "upgrades" são ids do catálogo.
 */
async function validarConfiguracao(consultar, catalogo, item, attachments, upgrades) {
  if (!attachments.length && !upgrades.length) return { attachments: [], upgrades: [] };
  if (item.categoria !== 'Armas') throw new ErroHttp(400, 'Só armas podem ter attachments e upgrades.');
  const arma = catalogo.armas.find((a) => a.id === item.arma);
  if (!arma) {
    throw new ErroHttp(400, 'As fontes não informam os attachments e upgrades desta arma. Ligue-a a uma arma de ARC Raiders.');
  }

  if (upgrades.length && item.nivel !== NIVEL_AMPLIFICADA) {
    throw new ErroHttp(400, 'Somente armas Amplificadas podem ter upgrades.');
  }
  if (new Set(upgrades).size !== upgrades.length) throw new ErroHttp(400, 'Há um upgrade repetido.');
  const escolhidos = upgrades.map((id) => {
    const upgrade = arma.upgrades.find((u) => u.id === id);
    if (!upgrade) throw new ErroHttp(400, `Há um upgrade que não existe para ${arma.nome}.`);
    return upgrade;
  });
  const nomeUpgrade = (id) => arma.upgrades.find((u) => u.id === id)?.nome ?? id;
  for (const u of escolhidos) {
    const falta = u.requer.find((r) => !upgrades.includes(r));
    if (falta) throw new ErroHttp(400, `"${u.nome}" exige "${nomeUpgrade(falta)}".`);
    const conflito = u.conflita.find((c) => upgrades.includes(c));
    if (conflito) throw new ErroHttp(400, `"${u.nome}" não pode ser usado com "${nomeUpgrade(conflito)}".`);
  }

  if (attachments.some((id) => !Number.isInteger(id))) throw new ErroHttp(400, 'Confira os attachments.');
  if (attachments.length > arma.slots.length) {
    throw new ErroHttp(400, `${arma.nome} aceita no máximo ${arma.slots.length} attachment(s).`);
  }
  const itens = attachments.length
    ? await consultar(
        `SELECT id, nome, slot, armas, valor_venda::float8 AS valor FROM itens
         WHERE id IN (SELECT jsonb_array_elements_text($1::jsonb)::int)`,
        [JSON.stringify(attachments)],
      )
    : [];
  const ocupados = new Set();
  const encaixados = attachments.map((id) => {
    const a = itens.find((i) => i.id === id);
    if (!a) throw new ErroHttp(400, 'Um dos attachments não existe mais.');
    if (!arma.slots.includes(a.slot) || !a.armas?.includes(arma.id)) {
      throw new ErroHttp(400, `"${a.nome}" não é compatível com ${arma.nome}.`);
    }
    if (ocupados.has(a.slot)) throw new ErroHttp(400, `Só cabe um attachment de ${NOMES_ENCAIXES[a.slot]}.`);
    const bloqueio = escolhidos.find((u) => u.bloqueia.includes(a.slot));
    if (bloqueio) throw new ErroHttp(400, `O upgrade "${bloqueio.nome}" impede usar "${a.nome}".`);
    ocupados.add(a.slot);
    return a;
  });

  return {
    attachments: encaixados.map(({ id, nome, slot, valor }) => ({ itemId: id, nome, slot, valor })),
    upgrades: escolhidos.map(({ id, nome, valor }) => ({ id, nome, valor: valor ?? 0 })),
  };
}

module.exports = { NOMES_ENCAIXES, nomeComNivel, validarConfiguracao };
