import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-welcome',
  imports: [RouterLink],
  template: `
    <div class="pane-body">
      <h1>Welcome to Chatterbox</h1>
      <p>Pick a room on the left, <a routerLink="/explore">explore public rooms</a>, or add your own.</p>
    </div>
  `,
})
export class Welcome {}
