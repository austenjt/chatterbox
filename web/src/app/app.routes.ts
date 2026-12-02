import { Routes } from '@angular/router';
import { signedIn, signedOut } from './core/auth/auth.guard';

const landing = () => import('./features/landing/landing').then((m) => m.Landing);

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [signedOut], loadComponent: landing },
  { path: 'auth-callback', canActivate: [signedOut], loadComponent: landing },
  { path: 'home', canActivate: [signedIn], loadComponent: () => import('./features/home/home').then((m) => m.Home) },
  { path: '**', redirectTo: '' },
];
