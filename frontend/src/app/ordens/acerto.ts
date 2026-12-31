import { exato, reais } from '../comum/reais';
import { ResumoOrdem } from '../modelos';

/** O que está desencontrado entre as entregas e os pagamentos, e ao lado de qual dos dois isso aparece. Menos de 1 centavo não conta. */
export function acerto({ valorTotal, valorEntregue, valorPago }: ResumoOrdem): { em: 'entregue' | 'pago'; texto: string } | null {
  if (exato(valorPago - valorTotal) >= 1) return { em: 'pago', texto: `${reais(valorPago - valorTotal)} pago a mais` };
  if (exato(valorEntregue - valorPago) >= 1) return { em: 'pago', texto: `${reais(valorEntregue - valorPago)} entregue sem pagar` };
  if (exato(valorPago - valorEntregue) >= 1) return { em: 'entregue', texto: `${reais(valorPago - valorEntregue)} pago sem entregar` };
  return null;
}
