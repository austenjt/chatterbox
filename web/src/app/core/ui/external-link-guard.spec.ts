import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MarkdownPipe } from '../../features/chat/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExternalLinkGuard, LinkConfirm } from './external-link-guard';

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

  it('asks before a posted link opens, and opens it only when confirmed', async () => {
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
    await Promise.resolve();
    expect(opened).toHaveBeenCalledWith('https://a.example/page', '_blank', 'noopener,noreferrer');
    link.remove();
  });

  it('does not open when cancelled', async () => {
    const { fixture, link, opened, element, dialog } = setup();
    link.click();
    fixture.detectChanges();
    [...element.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!.click();
    dialog.dispatchEvent(new Event('close'));
    await Promise.resolve();
    expect(dialog.open).toBe(false);
    expect(opened).not.toHaveBeenCalled();
    link.remove();
  });

  it('guards links in a message as Angular renders it', () => {
    @Component({
      imports: [MarkdownPipe, ExternalLinkGuard],
      template: '<div class="markdown" [innerHTML]="text | markdown"></div><app-external-link-guard />',
    })
    class Host {
      text = 'see https://b.example/x';
    }
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    element.querySelector('.markdown a')!.dispatchEvent(click);
    fixture.detectChanges();
    expect(click.defaultPrevented).toBe(true);
    expect(element.querySelector('dialog')!.open).toBe(true);
    expect(opened).not.toHaveBeenCalled();
  });

  it('asks before a file opens in a new window', async () => {
    const { fixture, element, link } = setup();
    link.remove();
    const confirm = TestBed.inject(LinkConfirm);
    const answer = confirm.ask({ file: 'report.pdf' });
    fixture.detectChanges();
    expect(element.querySelector('dialog')!.open).toBe(true);
    expect(element.textContent).toContain('report.pdf');
    [...element.querySelectorAll('button')].find((b) => b.textContent === 'Open file')!.click();
    expect(await answer).toBe(true);
  });
});
