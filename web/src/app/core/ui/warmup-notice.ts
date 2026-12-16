import { Component, inject } from '@angular/core';
import { ApiActivity } from './api-activity';

/** Floats over every page while an API call is slow, which is usually the server starting up. */
@Component({
  selector: 'app-warmup-notice',
  template: `
    <div role="status" aria-live="polite">
      @if (activity.slow()) {
        <p class="notice"><span class="spinner" aria-hidden="true"></span>Please wait while the app warms up.</p>
      }
    </div>
  `,
  styles: `
    .notice {
      position: fixed;
      left: 50%;
      bottom: 1.5rem;
      transform: translateX(-50%);
      z-index: 1000;
      display: flex;
      align-items: center;
      gap: 0.6rem;
      margin: 0;
      padding: 0.7rem 1.1rem;
      border: 1px solid var(--cb-border);
      border-radius: 999px;
      background: var(--cb-bg);
      color: var(--cb-text);
      box-shadow: 0 4px 16px rgb(0 0 0 / 18%);
      font-size: 0.95rem;
      white-space: nowrap;
      animation: rise 0.2s ease-out;
    }
    .spinner {
      width: 1rem;
      height: 1rem;
      border: 2px solid var(--cb-border);
      border-top-color: var(--cb-accent);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    @keyframes rise {
      from { opacity: 0; transform: translate(-50%, 0.5rem); }
    }
    @media (prefers-reduced-motion: reduce) {
      .notice, .spinner { animation: none; }
    }
  `,
})
export class WarmupNotice {
  protected readonly activity = inject(ApiActivity);
}
