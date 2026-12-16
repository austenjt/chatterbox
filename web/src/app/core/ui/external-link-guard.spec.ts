import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExternalLinkGuard } from './external-link-guard';

describe('ExternalLinkGuard', () => {
  afterEach(() => vi.restoreAllMocks());

  const setup = () => {
    // Other specs may stub these too; these stubs track whether the dialog is open.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
    const fixture = TestBed.createComponent(ExternalLinkGuard);
    fixture.detectChanges();
    const link = document.createElement('a');
    link.href = 'https://a.example/page';
    link.target = '_blank';
    link.setAttribute('data-external', '');
    link.textContent = 'a link';
    document.body.append(link);
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, link, opened, element, dialog: element.querySelector('dialog')! };
  };

  it('asks before a posted link opens, and opens it only when confirmed', () => {
    const { fixture, link, opened, element, dialog } = setup();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    fixture.detectChanges();
    expect(click.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(true);
    expect(element.textContent).toContain('a.example');
    expect(opened).not.toHaveBeenCalled();

    [...element.querySelectorAll('button')].find((b) => b.textContent?.includes('legal'))!.click();
    fixture.detectChanges();
    expect(element.querySelector('.legal')?.textContent).toContain('not responsible');

    [...element.querySelectorAll('button')].find((b) => b.textContent === 'Open link')!.click();
    expect(opened).toHaveBeenCalledWith('https://a.example/page', '_blank', 'noopener,noreferrer');
    link.remove();
  });

  it('does not open when cancelled', () => {
    const { fixture, link, opened, element, dialog } = setup();
    link.click();
    fixture.detectChanges();
    [...element.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!.click();
    expect(dialog.open).toBe(false);
    expect(opened).not.toHaveBeenCalled();
    link.remove();
  });
});
