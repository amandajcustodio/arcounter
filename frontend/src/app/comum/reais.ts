import { Pipe, PipeTransform } from '@angular/core';

const FORMATO = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const reais = (centavos: number) => FORMATO.format(centavos / 100);

/** Centavos -> "R$ 150,50" */
@Pipe({ name: 'reais' })
export class ReaisPipe implements PipeTransform {
  transform = reais;
}

/** Centavos -> "150,50", para os campos de digitação. */
export const paraCampo = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1.500,50", "150,5" ou "150.50" -> centavos. Devolve null quando não é um valor. */
export function lerReais(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '');
  let numero: string;
  if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d{0,2})?$/.test(limpo)) numero = limpo.replaceAll('.', '').replace(',', '.');
  else if (/^\d+\.\d{1,2}$/.test(limpo)) numero = limpo;
  else return null;
  return Math.round(Number(numero) * 100);
}
