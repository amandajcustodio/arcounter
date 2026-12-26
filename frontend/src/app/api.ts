import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Item, NovaLinha, Ordem } from './modelos';

type Datas = Pick<Ordem, 'dataCriacao' | 'dataPrevista'>;

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  listarItens = () => this.get<Item[]>('/itens');
  criarItem = (dados: FormData) => this.post<Item>('/itens', dados);
  editarItem = (id: number, dados: FormData) => this.put<Item>(`/itens/${id}`, dados);
  excluirItem = (id: number) => this.delete<void>(`/itens/${id}`);

  listarOrdens = () => this.get<Ordem[]>('/ordens');
  buscarOrdem = (id: number | string) => this.get<Ordem>(`/ordens/${id}`);
  criarOrdem = (dados: Datas & { itens: NovaLinha[] }) => this.post<Ordem>('/ordens', dados);
  editarOrdem = (id: number, datas: Datas) => this.put<Ordem>(`/ordens/${id}`, datas);
  excluirOrdem = (id: number) => this.delete<void>(`/ordens/${id}`);

  adicionarLinha = (ordemId: number, linha: NovaLinha) =>
    this.post<Ordem>(`/ordens/${ordemId}/itens`, linha);
  editarLinha = (id: number, quantidade: number) =>
    this.put<Ordem>(`/ordem-itens/${id}`, { quantidade });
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
