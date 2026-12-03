import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { THEMES } from '../../core/theme/theme.service';

/** The rest of the landing page, below the opening screen. */
@Component({
  selector: 'app-landing-details',
  templateUrl: './landing-details.html',
  styleUrl: './landing-details.scss',
})
export class LandingDetails {
  protected readonly auth = inject(AuthService);
  protected readonly themes = THEMES;
  protected readonly features = [
    { icon: '⚡', title: 'Live conversation', text: 'Messages arrive as they are sent, and you can edit or delete your own.' },
    { icon: '🔔', title: 'Mentions and unread counts', text: 'Type @ to call someone in, and see at a glance which rooms are waiting for you.' },
    { icon: '🔗', title: 'Link previews', text: 'Shared web pages show their title and summary under the message.' },
    { icon: '🚪', title: 'You decide who gets in', text: 'List a room publicly or share it by link only, close it to newcomers, or cap its size.' },
    { icon: '🛡️', title: 'Moderation built in', text: 'Appoint moderators, handle reports, and remove and block people who spoil things.' },
    { icon: '📱', title: 'Computer or phone', text: 'It runs in your web browser, with a layout that adapts to small screens.' },
  ];
  protected readonly steps = [
    { title: 'Sign up', text: 'Use your email address and choose a password.' },
    { title: 'Find or found a room', text: 'Explore public rooms, or add a community and open your first room.' },
    { title: 'Invite your people', text: 'Send them a room’s address. After signing in, they arrive at that room and can join.' },
  ];
}
