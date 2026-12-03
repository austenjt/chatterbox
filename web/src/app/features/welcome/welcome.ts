import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../shared/logo';

@Component({
  selector: 'app-welcome',
  imports: [RouterLink, Logo],
  template: `
    <div class="pane-body">
      <app-logo [size]="96" />
      <h1>Welcome to Chatterbox</h1>
      <p>Pick a room on the left, <a routerLink="/explore">explore public rooms</a>, or add your own.</p>
    </div>
  `,
  styles: `
    .pane-body { display: grid; place-content: center; justify-items: center; text-align: center; }
    h1 { font-weight: 300; font-size: 2rem; margin: .5rem 0 0; }
  `,
})
export class Welcome {}
