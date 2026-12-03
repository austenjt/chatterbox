import { Component, inject, input, linkedSignal, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChatApi, RoomDetails, RoomSettings, errorText } from '../../core/api/chat.api';

/** For the owner: whether the room is listed publicly, and who may still join it. */
@Component({
  selector: 'app-room-settings',
  template: `
    <h2>Access</h2>
    <label>
      <input type="checkbox" name="isPublic" [checked]="room().isPublic" [disabled]="busy()" (change)="toggle('isPublic', $event)" />
      Public: listed in Explore
    </label>
    <label>
      <input type="checkbox" name="acceptsMembers" [checked]="room().acceptsMembers" [disabled]="busy()" (change)="toggle('acceptsMembers', $event)" />
      Accepting new members
    </label>
    <form (submit)="saveLimit($event)">
      <label for="max-members">Maximum members</label>
      <input
        id="max-members"
        inputmode="numeric"
        placeholder="No limit"
        [value]="limit()"
        (input)="limit.set($any($event.target).value)"
      />
      <button type="submit" class="btn secondary" [disabled]="busy()">Set</button>
    </form>
    <small>Members always keep their access. A room that is not public can still be joined by link, unless you stop new members or it is full.</small>
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
  `,
  styles: `
    :host { display: grid; gap: .5rem; font-size: .9rem; }
    h2 { margin-bottom: 0; font-size: .75rem; letter-spacing: .08em; text-transform: uppercase; color: var(--cb-muted); }
    label { display: flex; gap: .5rem; align-items: baseline; }
    form { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    form label { flex-basis: 100%; }
    #max-members { width: 6rem; font: inherit; padding: .4rem .5rem; border: 1px solid var(--cb-input-border); border-radius: 4px; background: var(--cb-bg); color: var(--cb-text); }
    small { color: var(--cb-muted); }
    .error { margin: 0; }
  `,
})
export class RoomSettingsPanel {
  readonly room = input.required<RoomDetails>();
  /** The room as saved. */
  readonly saved = output<RoomDetails>();

  private readonly chat = inject(ChatApi);
  protected readonly busy = signal(false);
  /** The limit as typed; follows the saved limit when that changes, not every update to the room. */
  protected readonly limit = linkedSignal({
    source: () => `${this.room().id}:${this.room().maxMembers ?? ''}`,
    computation: (saved) => saved.slice(saved.indexOf(':') + 1),
  });
  protected readonly error = linkedSignal<string, string | null>({ source: () => this.room().id, computation: () => null });

  protected async toggle(setting: 'isPublic' | 'acceptsMembers', event: Event) {
    const box = event.target as HTMLInputElement;
    const before = this.room()[setting];
    if (!(await this.save({ [setting]: box.checked }))) box.checked = before;
  }

  protected async saveLimit(event: Event) {
    event.preventDefault();
    const typed = this.limit().trim();
    if (typed && !(/^\d+$/.test(typed) && +typed >= 1 && +typed <= 10_000)) {
      this.error.set('Enter a number from 1 to 10000, or leave it empty for no limit.');
      return;
    }
    await this.save({ maxMembers: typed ? +typed : null });
  }

  private async save(settings: RoomSettings) {
    if (this.busy()) return false;
    const id = this.room().id;
    this.busy.set(true);
    this.error.set(null);
    try {
      const room = await firstValueFrom(this.chat.changeRoom(id, settings));
      // The person may have moved to another room while this was saving.
      if (id === this.room().id) this.saved.emit(room);
      return true;
    } catch (err) {
      this.error.set(errorText(err));
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
