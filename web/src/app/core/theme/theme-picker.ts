import { Component, inject } from '@angular/core';
import { THEMES, ThemeService } from './theme.service';

@Component({
  selector: 'app-theme-picker',
  template: `
    <div role="radiogroup" aria-label="Colour scheme">
      @for (t of themes; track t.id) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="service.theme() === t.id"
          [attr.aria-label]="t.name"
          [title]="t.name"
          [style.background]="t.swatch"
          (click)="service.choose(t.id)"
        ></button>
      }
    </div>
  `,
  styles: `
    div { display: flex; gap: .5rem; }
    button { width: 20px; height: 20px; border-radius: 50%; border: 2px solid var(--cb-sidebar-muted); cursor: pointer; padding: 0; }
    button[aria-checked='true'] { border-color: var(--cb-sidebar-strong); box-shadow: 0 0 0 2px var(--cb-sidebar-strong); }
  `,
})
export class ThemePicker {
  protected readonly service = inject(ThemeService);
  protected readonly themes = THEMES;
}
