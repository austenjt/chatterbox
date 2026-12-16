import { Injectable, signal } from '@angular/core';

/** One shared clock for countdowns, ticking every 15 seconds, so each badge needs no timer of its own. */
@Injectable({ providedIn: 'root' })
export class Clock {
  private readonly time = signal(Date.now());
  readonly now = this.time.asReadonly();

  constructor() {
    setInterval(() => this.time.set(Date.now()), 15_000);
  }
}
