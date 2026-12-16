import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/theme/theme.service';
import { ExternalLinkGuard } from './core/ui/external-link-guard';
import { WarmupNotice } from './core/ui/warmup-notice';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, WarmupNotice, ExternalLinkGuard],
  template: '<router-outlet /><app-warmup-notice /><app-external-link-guard />',
})
export class App {
  constructor() {
    inject(ThemeService); // applies the saved colour scheme on every page
  }
}
