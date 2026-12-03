import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { Logo } from '../../shared/logo';
import { LandingDetails } from './landing-details';
import { LandingPreview } from './landing-preview';

/** The page a signed-out visitor sees. It keeps its own colours, whichever scheme is chosen in the app. */
@Component({
  selector: 'app-landing',
  imports: [Logo, LandingDetails, LandingPreview],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class Landing {
  protected readonly auth = inject(AuthService);

  protected show(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }
}
