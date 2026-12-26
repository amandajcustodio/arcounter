const MAXIMO = 1_000_000_000; // cabe no INTEGER do Postgres

class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function texto(valor, campo) {
  const limpo = typeof valor === 'string' ? valor.replaceAll('\0', '').trim() : '';
  if (!limpo) throw new ErroHttp(400, `Informe ${campo}.`);
  if (limpo.length > 100) throw new ErroHttp(400, `Use no máximo 100 caracteres para ${campo}.`);
  return limpo;
}

function inteiro(valor, campo, minimo) {
  // Formulários multipart enviam números como texto.
  const numero = typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : valor;
  if (!Number.isInteger(numero) || numero < minimo) {
    throw new ErroHttp(400, `Informe ${campo}: um número inteiro a partir de ${minimo}.`);
  }
  if (numero > MAXIMO) throw new ErroHttp(400, `Número grande demais para ${campo}.`);
  return numero;
}

/** Identificador que veio no endereço; fora do formato, não existe. */
function idDaRota(valor) {
  if (!/^\d{1,9}$/.test(valor)) throw new ErroHttp(404, 'Registro não encontrado.');
  return Number(valor);
}

function dia(valor, campo) {
  const valido =
    typeof valor === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    !Number.isNaN(Date.parse(valor)) &&
    new Date(valor).toISOString().startsWith(valor);
  if (!valido) throw new ErroHttp(400, `Informe ${campo} com uma data válida.`);
  return valor;
}

function momento(valor, campo) {
  const data = new Date(typeof valor === 'string' ? valor : NaN);
  if (Number.isNaN(data.getTime())) throw new ErroHttp(400, `Informe ${campo} com uma data válida.`);
  return data.toISOString();
}

module.exports = { ErroHttp, texto, inteiro, idDaRota, dia, momento };
