# ChatterBox design notes

## Logo
An isometric cube showing three faces, each with a different emoji: 💬 on top, 😄 on the left, 🚀 on the right.
Source: `web/public/favicon.svg` (the app draws the same shapes in `web/src/app/shared/logo.ts`).
The emoji come from the viewer's system font, so they look slightly different on each platform.

## Colour schemes
Teal (default), Berry, Forest, Sunset and Dark. A first visit uses Dark if the system asks for it.
Each scheme is one block of CSS tokens in `web/src/themes.scss`; components use only those tokens.

## Layout and type
- Three panes: room list (260 px), messages, room information (250 px). On narrow screens the side panes slide over.
- Source Sans 3 (300, 400, 600), self-hosted.
- Pane headers are at least 60 px with a light-weight title.
- Messages: 32 px square avatar with 4 px corners, name in semibold, time muted, bursts grouped.
- Code blocks sit on a warm tinted panel with a thin border and 6 px corners.
