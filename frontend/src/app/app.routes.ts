import { Routes } from '@angular/router';
import { ItensPagina } from './itens/itens';
import { NovaOrdemPagina } from './ordens/nova-ordem';
import { OrdemPagina } from './ordens/ordem';
import { OrdensPagina } from './ordens/ordens';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'ordens' },
  { path: 'ordens', component: OrdensPagina, title: 'Ordens · ARCounter' },
  { path: 'ordens/nova', component: NovaOrdemPagina, title: 'Nova ordem · ARCounter' },
  { path: 'ordens/:id', component: OrdemPagina, title: 'Ordem de serviço · ARCounter' },
  { path: 'itens', component: ItensPagina, title: 'Itens · ARCounter' },
  { path: '**', redirectTo: 'ordens' },
];
