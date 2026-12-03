import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { BlockedPerson, ChatApi, Member, Report, Role, api, errorText } from '../../core/api/chat.api';
import { avatarColor } from '../../shared/avatar';

/** The room's members, and for its owner and moderators the tools to look after it. */
@Component({
  selector: 'app-room-people',
  templateUrl: './room-people.html',
  styleUrl: './room-people.scss',
})
export class RoomPeople {
  readonly roomId = input.required<string>();
  readonly count = input.required<number>();
  readonly members = input.required<Member[]>();
  readonly loading = input(false);
  readonly myRole = input.required<Role>();
  readonly myId = input.required<string>();
  /** Membership of the room changed. */
  readonly changed = output<void>();

  private readonly chat = inject(ChatApi);
  protected readonly color = avatarColor;
  protected readonly moderates = computed(() => this.myRole() !== 'member');
  protected readonly reports = httpResource<Report[]>(() => (this.moderates() ? api(`/rooms/${this.roomId()}/reports`) : undefined));
  protected readonly blocked = httpResource<BlockedPerson[]>(() => (this.moderates() ? api(`/rooms/${this.roomId()}/bans`) : undefined));
  /** The member awaiting confirmation of removal. */
  protected readonly removing = linkedSignal<string, string | null>({ source: this.roomId, computation: () => null });
  protected readonly error = linkedSignal<string, string | null>({ source: this.roomId, computation: () => null });
  protected readonly busy = signal(false);

  /** Owners act on everyone else, moderators on ordinary members. */
  protected canRemove(m: Member) {
    if (m.id === this.myId() || m.role === 'owner') return false;
    return this.myRole() === 'owner' || (this.myRole() === 'moderator' && m.role === 'member');
  }

  protected toggleModerator(m: Member) {
    return this.run(this.chat.setRole(this.roomId(), m.id, m.role === 'moderator' ? 'member' : 'moderator'));
  }

  protected kick(m: Member) {
    this.removing.set(null);
    return this.run(this.chat.kick(this.roomId(), m.id));
  }

  protected unblock(person: BlockedPerson) {
    return this.run(this.chat.unblock(this.roomId(), person.id));
  }

  protected deleteReported(report: Report) {
    return this.run(this.chat.remove(this.roomId(), report.messageId));
  }

  protected dismiss(report: Report) {
    return this.run(this.chat.dismissReport(this.roomId(), report.id));
  }

  private async run(request: Observable<unknown>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(request, { defaultValue: undefined });
      this.changed.emit();
      this.reports.reload();
      this.blocked.reload();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}
