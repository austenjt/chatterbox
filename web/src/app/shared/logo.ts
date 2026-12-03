import { Component, input } from '@angular/core';

/** The ChatterBox cube: three visible faces, each with its own emoji. Mirrors public/favicon.svg. */
@Component({
  selector: 'app-logo',
  template: `
<svg [attr.width]="size()" [attr.height]="size()" aria-hidden="true" viewBox="0 0 100 100" font-family="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif" text-anchor="middle">
  <g stroke="#fff" stroke-width="2" stroke-linejoin="round">
    <path fill="#ffd66b" d="M50 4 90 27 50 50 10 27Z"/>
    <path fill="#4fb7a8" d="M10 27 50 50 50 96 10 73Z"/>
    <path fill="#c4507c" d="M50 50 90 27 90 73 50 96Z"/>
  </g>
  <text transform="matrix(1 -.575 1 .575 10 27)" x="20" y="29" font-size="26">💬</text>
  <text transform="matrix(1 .575 0 1 10 27)" x="20" y="32" font-size="26">😄</text>
  <text transform="matrix(1 -.575 0 1 50 50)" x="20" y="32" font-size="26">🚀</text>
</svg>
  `,
  styles: ':host { display: inline-flex; flex: none; }',
})
export class Logo {
  readonly size = input(32);
}
