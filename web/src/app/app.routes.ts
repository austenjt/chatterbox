import { Routes } from '@angular/router';
import { signedIn, signedOut } from './core/auth/auth.guard';

const landing = () => import('./features/landing/landing').then((m) => m.Landing);

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [signedOut], loadComponent: landing },
  { path: 'auth-callback', canActivate: [signedOut], loadComponent: landing },
  {
    path: '',
    canActivate: [signedIn],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: 'home', loadComponent: () => import('./features/welcome/welcome').then((m) => m.Welcome) },
      { path: 'explore', loadComponent: () => import('./features/explore/explore').then((m) => m.Explore) },
      { path: ':community/:room', loadComponent: () => import('./features/room/room-page').then((m) => m.RoomPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
