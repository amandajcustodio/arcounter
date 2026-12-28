/* Códigos de 6 dígitos dos apps de autenticação (RFC 6238: SHA-1, 30 segundos). */
const crypto = require('node:crypto');

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASSO = 30_000;

function paraBase32(bytes) {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{1,5}/g).map((b) => ALFABETO[parseInt(b.padEnd(5, '0'), 2)]).join('');
}

function deBase32(texto) {
  const bits = [...texto].map((c) => ALFABETO.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
}

const novoSegredo = () => paraBase32(crypto.randomBytes(20));
const segredoValido = (texto) => typeof texto === 'string' && /^[A-Z2-7]{32}$/.test(texto);

function codigoDoPasso(segredo, passo) {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const resumo = crypto.createHmac('sha1', deBase32(segredo)).update(contador).digest();
  const inicio = resumo.at(-1) & 0xf;
  return String((resumo.readUInt32BE(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const passoAtual = (agora = Date.now()) => Math.floor(agora / PASSO);

/** Passo em que o código vale, ou null. Aceita um passo antes e um depois, para relógios um pouco fora de hora. */
function conferirCodigo(segredo, codigo, agora = Date.now()) {
  const atual = passoAtual(agora);
  return [atual, atual - 1, atual + 1].find((p) => crypto.timingSafeEqual(Buffer.from(codigoDoPasso(segredo, p)), Buffer.from(codigo))) ?? null;
}

module.exports = { novoSegredo, segredoValido, codigoDoPasso, passoAtual, conferirCodigo };
