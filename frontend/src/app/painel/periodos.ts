import { diaLocal } from '../modelos';

export type Agrupamento = 'dia' | 'semana' | 'mes';
export interface Ponto {
  /** Primeiro dia do grupo, AAAA-MM-DD. */
  inicio: string;
  rotulo: string;
  curto: string;
  quantidade: number;
  valor: number;
}

// Datas sem horário são tratadas em UTC, para o horário de verão não mudar o dia.
const ler = (dia: string) => new Date(`${dia}T00:00:00Z`);
const gravar = (data: Date) => data.toISOString().slice(0, 10);
const br = (dia: string) => dia.split('-').reverse().join('/');

export function somarDias(dia: string, n: number) {
  const data = ler(dia);
  data.setUTCDate(data.getUTCDate() + n);
  return gravar(data);
}

/** A semana começa na segunda-feira. */
export const inicioDaSemana = (dia: string) => somarDias(dia, -((ler(dia).getUTCDay() + 6) % 7));
const inicioDoMes = (dia: string) => `${dia.slice(0, 7)}-01`;
const mesSeguinte = (dia: string) => inicioDoMes(somarDias(inicioDoMes(dia), 31));

export const PERIODOS = {
  hoje: () => [diaLocal(), diaLocal()],
  semana: () => [inicioDaSemana(diaLocal()), somarDias(inicioDaSemana(diaLocal()), 6)],
  mes: () => [inicioDoMes(diaLocal()), somarDias(mesSeguinte(diaLocal()), -1)],
};

const GRUPOS: Record<Agrupamento, { inicio: (d: string) => string; proximo: (d: string) => string }> = {
  dia: { inicio: (d) => d, proximo: (d) => somarDias(d, 1) },
  semana: { inicio: inicioDaSemana, proximo: (d) => somarDias(d, 7) },
  mes: { inicio: inicioDoMes, proximo: mesSeguinte },
};

export const diasEntre = (inicio: string, fim: string) => Math.round((+ler(fim) - +ler(inicio)) / 86_400_000) + 1;

/** Soma os dias em grupos e inclui os grupos sem lançamento, para o tempo não ficar com buracos. */
export function agrupar(
  serie: { dia: string; quantidade: number; valor: number }[], inicio: string, fim: string, por: Agrupamento,
): Ponto[] {
  const grupo = GRUPOS[por];
  const pontos = new Map<string, Ponto>();
  for (let d = grupo.inicio(inicio); d <= fim; d = grupo.proximo(d)) {
    const [ano, mes, dia] = d.split('-');
    const nomeMes = ler(d).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '');
    pontos.set(d, {
      inicio: d,
      rotulo: por === 'dia' ? br(d) : por === 'semana' ? `${br(d)} a ${br(somarDias(d, 6))}` : `${nomeMes} de ${ano}`,
      curto: por === 'mes' ? `${nomeMes}/${ano.slice(2)}` : `${dia}/${mes}`,
      quantidade: 0,
      valor: 0,
    });
  }
  for (const s of serie) {
    const ponto = pontos.get(grupo.inicio(s.dia));
    if (!ponto) continue;
    ponto.quantidade += s.quantidade;
    ponto.valor += s.valor;
  }
  return [...pontos.values()];
}
