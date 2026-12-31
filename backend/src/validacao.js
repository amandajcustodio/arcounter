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

/** Texto que pode ficar vazio. */
function textoLivre(valor, campo, maximo = 2000) {
  const limpo = typeof valor === 'string' ? valor.replaceAll('\0', '').trim() : '';
  if (limpo.length > maximo) throw new ErroHttp(400, `Use no máximo ${maximo} caracteres para ${campo}.`);
  return limpo;
}

/** Listas chegam prontas em JSON ou como texto, quando o formulário leva uma foto junto. */
function lista(valor, campo, maximo = 100) {
  let resultado = valor;
  if (typeof valor === 'string') {
    try {
      resultado = JSON.parse(valor);
    } catch {
      resultado = null;
    }
  }
  if (!Array.isArray(resultado) || resultado.length > maximo) throw new ErroHttp(400, `Confira ${campo}.`);
  return resultado;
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

/** Tira o erro das contas com frações de centavo: 0.1 + 0.2 vira 0.3. */
const exato = (valor) => Number(valor.toFixed(2));

/** Valores em dinheiro trafegam e são guardados em centavos, com até 2 casas: R$ 0,416 são 41.6. */
function centavos(valor, campo) {
  const numero = typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : valor;
  if (typeof numero !== 'number' || !Number.isFinite(numero) || numero < 0) throw new ErroHttp(400, `Informe ${campo} com um valor em reais válido.`);
  if (numero > MAXIMO) throw new ErroHttp(400, `Valor alto demais para ${campo}.`);
  if (exato(numero) !== numero) throw new ErroHttp(400, `Use no máximo 4 casas decimais para ${campo}.`);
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

/** Pode ficar vazio; quem exige um e-mail confere antes. */
function email(valor) {
  const limpo = textoLivre(valor, 'o e-mail', 200);
  if (limpo && !/^[^\s@]+@[^\s@]+$/.test(limpo)) throw new ErroHttp(400, 'Confira o e-mail.');
  return limpo;
}

module.exports = { ErroHttp, texto, email, inteiro, centavos, exato, idDaRota, dia, momento, textoLivre, lista };
