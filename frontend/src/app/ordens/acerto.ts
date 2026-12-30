import { reais } from '../comum/reais';
import { ResumoOrdem } from '../modelos';

/** O que está desencontrado entre as entregas e os pagamentos, e ao lado de qual dos dois isso aparece. */
export function acerto({ valorTotal, valorEntregue, valorPago }: ResumoOrdem): { em: 'entregue' | 'pago'; texto: string } | null {
  if (valorPago > valorTotal) return { em: 'pago', texto: `${reais(valorPago - valorTotal)} pago a mais` };
  if (valorEntregue > valorPago) return { em: 'pago', texto: `${reais(valorEntregue - valorPago)} entregue sem pagar` };
  if (valorPago > valorEntregue) return { em: 'entregue', texto: `${reais(valorPago - valorEntregue)} pago sem entregar` };
  return null;
}
