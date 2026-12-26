const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const EXTENSOES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

/*
 * As duas opções oferecem a mesma interface:
 *   salvar(arquivo) -> endereço da foto, que é o que fica no banco
 *   apagar(endereco)
 */

function fotosNaPasta(pasta) {
  return {
    async salvar(arquivo) {
      const nome = randomUUID() + EXTENSOES[arquivo.mimetype];
      await fs.mkdir(pasta, { recursive: true });
      await fs.writeFile(path.join(pasta, nome), arquivo.buffer);
      return `/uploads/${nome}`;
    },
    apagar: (endereco) => fs.rm(path.join(pasta, path.basename(endereco)), { force: true }),
  };
}

function fotosNoVercelBlob() {
  const { put, del } = require('@vercel/blob');
  return {
    async salvar(arquivo) {
      const nome = `itens/${randomUUID()}${EXTENSOES[arquivo.mimetype]}`;
      const { url } = await put(nome, arquivo.buffer, { access: 'public', contentType: arquivo.mimetype });
      return url;
    },
    apagar: (endereco) => del(endereco),
  };
}

module.exports = { EXTENSOES, fotosNaPasta, fotosNoVercelBlob };
