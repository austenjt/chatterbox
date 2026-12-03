import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { THEMES, ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => localStorage.clear());

  it('offers five schemes including dark, and remembers the choice', () => {
    expect(THEMES).toHaveLength(5);
    expect(THEMES.map((t) => t.id)).toContain('dark');
    TestBed.inject(ThemeService).choose('forest');
    expect(document.documentElement.dataset['theme']).toBe('forest');
    TestBed.resetTestingModule();
    expect(TestBed.inject(ThemeService).theme()).toBe('forest');
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('chatterbox.theme', 'plaid');
    expect(THEMES.map((t) => t.id)).toContain(TestBed.inject(ThemeService).theme());
  });
});
