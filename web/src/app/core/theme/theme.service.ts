import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export const THEMES = [
  { id: 'teal', name: 'Teal', swatch: '#1f6f78' },
  { id: 'berry', name: 'Berry', swatch: 'linear-gradient(135deg, #753a88, #cc2b5e)' },
  { id: 'forest', name: 'Forest', swatch: '#4f7a3a' },
  { id: 'sunset', name: 'Sunset', swatch: 'linear-gradient(135deg, #7a2d4d, #d9661f)' },
  { id: 'dark', name: 'Dark', swatch: '#1b1e22' },
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg, #0b1a2e, #0f7f8a)' },
  { id: 'nightshade', name: 'Nightshade', swatch: 'linear-gradient(135deg, #1a1523, #8c3fc4)' },
  { id: 'ember', name: 'Ember', swatch: 'linear-gradient(135deg, #1e1915, #b8501a)' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

const KEY = 'chatterbox.theme';

/** The chosen colour scheme, remembered on this device. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly theme = signal<ThemeId>(this.initial());

  constructor() {
    this.apply(this.theme());
  }

  choose(id: ThemeId) {
    this.theme.set(id);
    this.apply(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // Storage can be blocked; the choice then lasts for this visit.
    }
  }

  private apply(id: ThemeId) {
    this.document.documentElement.dataset['theme'] = id;
  }

  private initial(): ThemeId {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(KEY);
    } catch {
      // As above.
    }
    const known = THEMES.find((t) => t.id === stored);
    if (known) return known.id;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'teal';
  }
}
