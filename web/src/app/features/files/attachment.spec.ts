import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AttachmentInfo } from '../../core/api/chat.api';
import { AttachmentView } from './attachment';

describe('AttachmentView', () => {
  const render = (file: AttachmentInfo) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(AttachmentView);
    fixture.componentRef.setInput('file', file);
    fixture.componentRef.setInput('roomId', 'a~b');
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  };
  const pdf = { id: '01', name: 'report.pdf', size: 2 * 1024 * 1024, contentType: 'application/pdf' };

  it('shows a download card with the time left', () => {
    const text = render({ ...pdf, expiresAt: new Date(Date.now() + 3 * 3_600_000 + 60_000).toISOString() });
    expect(text).toContain('report.pdf');
    expect(text).toContain('Download');
    expect(text).toContain('Open in browser');
    expect(text).toContain('Expires in 3 hours');
  });

  it('only downloads files the browser should not open', () => {
    const text = render({ ...pdf, name: 'all.zip', contentType: 'application/zip', expiresAt: new Date(Date.now() + 3_600_000 * 2).toISOString() });
    expect(text).toContain('Download');
    expect(text).not.toContain('Open in browser');
  });

  it('shows a placeholder once the file is removed', () => {
    const text = render({ ...pdf, expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(text).toContain('File removed: report.pdf (2.0 MB). Expired.');
    expect(text).not.toContain('Download');
  });

  it('says who removed it early', () => {
    const text = render({ ...pdf, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), removedAt: new Date().toISOString(), removedReason: 'sender' });
    expect(text).toContain('Removed by the sender.');
  });
});
