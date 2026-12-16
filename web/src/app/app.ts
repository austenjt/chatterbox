import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/theme/theme.service';
import { WarmupNotice } from './core/ui/warmup-notice';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, WarmupNotice],
  template: '<router-outlet /><app-warmup-notice />',
})
export class App {
  constructor() {
    inject(ThemeService); // applies the saved colour scheme on every page
  }
}
