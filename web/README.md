# ChatterBox web app

The Angular front end. Setup for the whole project is in the [main README](../README.md); build settings, hosting and release are in [deployment and configuration](../docs/deployment.md).

Run these in `web/`:

| Task | Command |
|---|---|
| Install | `npm ci` |
| Develop at http://localhost:4200 (needs the API on :7071) | `npx ng serve` |
| Test | `npx ng test --watch=false` |
| Production build, into `dist/web/browser` | `npx ng build` |
