// Atualiza a cópia do catálogo que acompanha o sistema: npm run catalogo
const fs = require('node:fs');
const path = require('node:path');
const { baixarFontes } = require('../src/catalogo/fontes');
const { montarCatalogo } = require('../src/catalogo/montar');

(async () => {
  const { itens, ...resto } = montarCatalogo(await baixarFontes());
  const linhas = itens.map((i) => JSON.stringify(i)).join(',\n');
  const cabeca = JSON.stringify(resto, null, 1).slice(0, -2);
  fs.writeFileSync(path.join(__dirname, '../src/catalogo/arc-raiders.json'), `${cabeca},\n "itens": [\n${linhas}\n]}\n`);
  console.log(`${itens.length} itens e ${resto.armas.length} armas.`);
  resto.avisos.forEach((a) => console.log('-', a));
})().catch((erro) => {
  console.error('Não foi possível atualizar o catálogo:', erro.message);
  process.exit(1);
});
