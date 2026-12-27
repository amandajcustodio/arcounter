import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Backup, Catalogo, Cliente, Item, NovaLinha, Ordem, Painel, Parte, Status } from './modelos';

type Datas = Pick<Ordem, 'dataCriacao' | 'dataPrevista'>;

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  listarItens = () => this.get<Item[]>('/itens');
  criarItem = (dados: FormData) => this.post<Item>('/itens', dados);
  editarItem = (id: number, dados: FormData) => this.put<Item>(`/itens/${id}`, dados);
  /** Só o preço; o resto do cadastro fica como está. */
  editarPreco = (id: number, valorVenda: number) => this.put<Item>(`/itens/${id}`, { valorVenda });
  excluirItem = (id: number) => this.delete<void>(`/itens/${id}`);

  ocultarItens = (ids: number[], oculto: boolean) => this.put<Item[]>('/itens/ocultos', { ids, oculto });

  listarBackups = () => this.get<Backup[]>('/backups');
  criarBackup = () => this.post<Backup[]>('/backups', {});
  restaurarBackup = (id: number, manterPrecos: boolean) => this.post<{ removidos: number }>(`/backups/${id}/restaurar`, { manterPrecos });

  materiaisDoItem = (id: number) => this.get<Parte[]>(`/itens/${id}/materiais`);

  catalogo = () => this.get<Catalogo>('/catalogo');
  sincronizar = () =>
    this.post<{ novos: number; total: number; catalogo: Catalogo }>('/catalogo/sincronizar', {});
  editarUpgrade = (arma: string, upgrade: string, valor: number) =>
    this.put<Catalogo>('/catalogo/upgrades', { arma, upgrade, valor });

  listarClientes = () => this.get<Cliente[]>('/clientes');
  buscarCliente = (id: number | string) => this.get<Cliente>(`/clientes/${id}`);
  criarCliente = (dados: Omit<Cliente, 'id'>) => this.post<Cliente>('/clientes', dados);
  editarCliente = (id: number, dados: Omit<Cliente, 'id'>) => this.put<Cliente>(`/clientes/${id}`, dados);
  excluirCliente = (id: number) => this.delete<void>(`/clientes/${id}`);

  painel = (inicio: string, fim: string) => this.get<Painel>(`/painel?inicio=${inicio}&fim=${fim}`);

  listarOrdens = () => this.get<Ordem[]>('/ordens');
  buscarOrdem = (id: number | string) => this.get<Ordem>(`/ordens/${id}`);
  criarOrdem = (dados: Datas & { itens: NovaLinha[]; clienteId: number | null; observacoes: string }) => this.post<Ordem>('/ordens', dados);
  editarOrdem = (id: number, datas: Datas) => this.put<Ordem>(`/ordens/${id}`, datas);
  mudarObservacoes = (id: number, observacoes: string) => this.put<Ordem>(`/ordens/${id}/observacoes`, { observacoes });
  mudarCliente = (id: number, clienteId: number | null) => this.put<Ordem>(`/ordens/${id}/cliente`, { clienteId });
  mudarStatus = (id: number, status: Status) => this.put<Ordem>(`/ordens/${id}/status`, { status });
  excluirOrdem = (id: number) => this.delete<void>(`/ordens/${id}`);

  adicionarLinha = (ordemId: number, linha: NovaLinha) =>
    this.post<Ordem>(`/ordens/${ordemId}/itens`, linha);
  editarLinha = (id: number, dados: Partial<NovaLinha> & { atualizarValores?: true }) =>
    this.put<Ordem>(`/ordem-itens/${id}`, dados);
  /** Com "parte", marca só a arma ou só um attachment. */
  concluir = (id: number, concluidos: number, parte?: string | number) =>
    this.put<Ordem>(`/ordem-itens/${id}/concluidos`, { concluidos, parte });
  excluirLinha = (id: number) => this.delete<Ordem>(`/ordem-itens/${id}`);

  entregar = (linhaId: number, quantidade: number) =>
    this.post<Ordem>(`/ordem-itens/${linhaId}/entregas`, { quantidade });
  editarEntrega = (id: number, quantidade: number, data: string) =>
    this.put<Ordem>(`/entregas/${id}`, { quantidade, data });
  excluirEntrega = (id: number) => this.delete<Ordem>(`/entregas/${id}`);

  private get<T>(rota: string) {
    return firstValueFrom(this.http.get<T>(`/api${rota}`));
  }
  private post<T>(rota: string, corpo: unknown) {
    return firstValueFrom(this.http.post<T>(`/api${rota}`, corpo));
  }
  private put<T>(rota: string, corpo: unknown) {
    return firstValueFrom(this.http.put<T>(`/api${rota}`, corpo));
  }
  private delete<T>(rota: string) {
    return firstValueFrom(this.http.delete<T>(`/api${rota}`));
  }
}
