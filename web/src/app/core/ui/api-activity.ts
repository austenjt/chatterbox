import { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { defer, finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

/** A call to our API that takes longer than this is probably waiting for the API or database to wake up. */
export const SLOW_AFTER_MS = 2500;

/** Whether any API call is taking a long time. */
@Injectable({ providedIn: 'root' })
export class ApiActivity {
  private readonly slowCalls = signal(0);
  readonly slow = computed(() => this.slowCalls() > 0);

  /** Call when a request starts; call the returned function when it ends. */
  started(): () => void {
    let slow = false;
    const timer = setTimeout(() => {
      slow = true;
      this.slowCalls.update((n) => n + 1);
    }, SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      if (slow) this.slowCalls.update((n) => n - 1);
    };
  }
}

/** Times our own API calls only. Uploads are left out: they are slow because of their size and show their own progress. */
export const apiActivityInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(`${environment.apiBaseUrl}/`) || req.reportProgress) return next(req);
  const activity = inject(ApiActivity);
  return defer(() => {
    const done = activity.started();
    return next(req).pipe(finalize(done));
  });
};
