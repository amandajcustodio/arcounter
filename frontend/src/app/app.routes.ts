import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { exigirLogin } from './acesso/sessao';
import { ItensPagina } from './itens/itens';
import { NovaOrdemPagina } from './ordens/nova-ordem';
import { OrdemPagina } from './ordens/ordem';
import { OrdensPagina } from './ordens/ordens';

export const routes: Routes = [
  {
    path: 'entrar',
    title: 'Entrar · ARCounter',
    loadComponent: () => import('./acesso/entrar').then((m) => m.EntrarPagina),
  },
  // Tudo o mais só abre com login.
  {
    path: '',
    canActivateChild: [exigirLogin],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'painel' },
      {
        path: 'painel',
        title: 'Dashboard · ARCounter',
        loadComponent: () => import('./painel/painel').then((m) => m.PainelPagina),
      },
      { path: 'ordens', component: OrdensPagina, title: 'Ordens · ARCounter' },
      { path: 'ordens/nova', component: NovaOrdemPagina, title: 'Nova ordem · ARCounter' },
      { path: 'ordens/:id', component: OrdemPagina, title: 'Ordem de serviço · ARCounter' },
      {
        path: 'clientes',
        title: 'Clientes · ARCounter',
        loadComponent: () => import('./clientes/clientes').then((m) => m.ClientesPagina),
      },
      {
        path: 'clientes/:id',
        title: 'Cliente · ARCounter',
        loadComponent: () => import('./clientes/cliente').then((m) => m.ClientePagina),
      },
      {
        path: 'contas',
        title: 'Contas do jogo · ARCounter',
        loadComponent: () => import('./contas/contas').then((m) => m.ContasPagina),
      },
      {
        path: 'acesso',
        title: 'Acesso · ARCounter',
        loadComponent: () => import('./acesso/acesso').then((m) => m.AcessoPagina),
      },
      { path: 'itens', component: ItensPagina, title: 'Catálogo · ARCounter' },
      // Os attachments agora são uma aba do catálogo.
      { path: 'attachments', redirectTo: () => inject(Router).parseUrl('/itens?aba=attachments') },
      { path: '**', redirectTo: 'ordens' },
    ],
  },
];
