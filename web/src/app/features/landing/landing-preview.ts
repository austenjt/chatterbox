import { Component } from '@angular/core';

/** A drawing of a room, for decoration: made-up people, no real data. */
@Component({
  selector: 'app-landing-preview',
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="bar"><i></i><i></i><i></i><b>garden-club/weekend-plans</b></div>
    @for (m of messages; track m.text) {
      <div class="message">
        <span class="face" [style.background]="m.color">{{ m.name[0] }}</span>
        <div>
          <strong>{{ m.name }}</strong>
          <p [class.mention]="m.mention">{{ m.text }}</p>
          @if (m.code) {
            <code>{{ m.code }}</code>
          }
        </div>
      </div>
    }
    <div class="box">Write a message<span>Send</span></div>
  `,
  styles: `
    :host { display: block; overflow: hidden; border-radius: 12px; background: #fff; color: #2b2740; text-align: left; box-shadow: 0 30px 70px #0007; }
    .bar { display: flex; align-items: center; gap: .4rem; padding: .75rem 1rem; background: #f1eef8; }
    i { width: .65rem; height: .65rem; border-radius: 50%; background: #cfc8e0; }
    b { margin-left: .6rem; font-weight: 600; }
    .message { display: flex; gap: .75rem; padding: .85rem 1.1rem 0; }
    .face { display: grid; place-content: center; flex: none; width: 34px; height: 34px; border-radius: 6px; color: #fff; font-weight: 600; }
    p { margin: .1rem 0 0; }
    .mention { padding: .1rem .5rem; border-radius: 4px; background: #fff1c7; }
    code { display: inline-block; margin-top: .35rem; padding: .35rem .6rem; border-radius: 6px; background: #1f1d36; color: #9fe8d8; font-size: .85rem; }
    .box { display: flex; justify-content: space-between; align-items: center; margin: 1.1rem; padding: .4rem .4rem .4rem .8rem; border: 1px solid #d9d4e8; border-radius: 6px; color: #8a85a0; }
    .box span { padding: .3rem .9rem; border-radius: 4px; background: #45246f; color: #fff; }
  `,
})
export class LandingPreview {
  protected readonly messages = [
    { name: 'Priya', color: '#8d347c', text: 'Who is bringing seedlings on Saturday? 🌱', code: '', mention: false },
    { name: 'Sam', color: '#2f8f80', text: 'Me! I have far too many tomatoes. 🍅', code: '', mention: false },
    { name: 'Noor', color: '#c4663c', text: '@sam save me two. Here is my planting reminder:', code: 'water(beds, { every: "2 days" })', mention: true },
  ];
}
