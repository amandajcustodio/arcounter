import { Pipe, PipeTransform } from '@angular/core';

const FORMATO = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 4 });

/** Tira o erro das contas com frações de centavo: 0.1 + 0.2 vira 0.3. */
export const exato = (centavos: number) => Number(centavos.toFixed(2));

export const reais = (centavos: number) => FORMATO.format(centavos / 100);

/** Centavos -> "R$ 150,50" ou, com mais casas, "R$ 0,416". */
@Pipe({ name: 'reais' })
export class ReaisPipe implements PipeTransform {
  transform = reais;
}

/** Centavos -> "150,50", para os campos de digitação. */
export const paraCampo = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** "1.500,50", "150,5" ou "150.50" -> centavos, com até 4 casas decimais. Devolve null quando não é um valor. */
export function lerReais(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '');
  let numero: string;
  // Ponto com três casas depois é milhar ("1.500"), menos quando começa com zero ("0.416").
  if (/^([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d{0,4})?$/.test(limpo)) numero = limpo.replaceAll('.', '').replace(',', '.');
  else if (/^\d+\.\d{1,4}$/.test(limpo)) numero = limpo;
  else return null;
  return exato(Number(numero) * 100);
}
