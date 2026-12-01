# Chatterbox: Project Plan

A community chat app modelled on the classic (2014–2017 era) gitter.im: a three-pane layout with a left room list, a central message stream, and a right-hand room info/member panel. The visual reference is [tylercrosse/gitter-clone](https://github.com/tylercrosse/gitter-clone), not the current Matrix-based Gitter. The product name is **Chatterbox**; no Gitter branding or assets are used.

**Stack**

| Layer | Choice |
|---|---|
| Frontend | Angular (latest stable, standalone components, signals, SCSS) |
| Backend | Azure Functions v4 (Node.js 22 + TypeScript, `@azure/functions` v4 programming model) |
| Database | Azure Cosmos DB for NoSQL, **serverless** capacity mode (`@azure/cosmos` SDK) |
| Real-time | Azure SignalR Service, **Serverless** mode, wired through Functions bindings |
| Auth | GitHub OAuth via Azure Static Web Apps built-in auth |
| Hosting | Static Web Apps (Angular) + Functions Flex Consumption (linked backend) |
| IaC / CI | Bicep + Azure Developer CLI (`azd`) + GitHub Actions |

### Reference project and how it maps to Angular

The reference, [tylercrosse/gitter-clone](https://github.com/tylercrosse/gitter-clone), is a React + Redux + Express + MongoDB + socket.io portfolio app. We reuse its **feature scope and look**, not its code or stack. Chatterbox is built in **Angular** end to end on the frontend.

| Reference (React era) | Chatterbox (Angular / Azure) |
|---|---|
| React components + react-router | Angular standalone components + Angular Router (lazy routes) |
| Redux + reselect (flat, normalized state) | Signals-based stores with `computed()` selectors; keep the same normalized, dictionary-by-id state shape |
| Webpack 2 + Babel + Sass | Angular CLI (esbuild) + SCSS |
| Express controllers + Mongoose models | Azure Functions HTTP triggers + `@azure/cosmos` repositories |
| socket.io rooms | Azure SignalR Service groups (`room:{roomId}`) |
| MongoDB | Cosmos DB serverless |
| Jest + Enzyme + SuperTest | Vitest/Angular test runner + Testing Library, Vitest for API, Playwright E2E |
| Markdown + syntax highlighting | `marked` + `highlight.js` + `DOMPurify` |
| Messages grouped into bursts | Consecutive-message grouping in the message list component |
| Create channels, load previous messages | Create-room dialog, cursor-paginated history with infinite scroll |

Its stated major features (Markdown with highlighting, burst grouping, creating channels, loading history, real-time broadcast to a channel) are all covered by the MVP below. Its layout and styling details were not reviewed from source, so the Phase 0 screenshot capture is the source of truth for the visual design.

---

## 1. Goals and non-goals

### Goals (MVP)
1. Sign in with GitHub; profile (avatar, username) is taken from GitHub.
2. Create, browse, join and leave public rooms; rooms can be grouped under a "community" (an org-like namespace, e.g. `angular/core`).
3. Real-time messaging with Markdown, code blocks with syntax highlighting, emoji, `@mentions`, and basic link previews.
4. Infinite-scroll history, unread counts, and mention badges.
5. Classic look and feel: dark-teal left sidebar, white message pane, compact message rows, right-hand panel.
6. Near-zero cost when idle (serverless everywhere).

### Non-goals (post-MVP)
Private rooms and DMs, threads, file uploads, Matrix federation, mobile apps, voice/video, moderation tooling beyond basics, full-text search across all history.

---

## 2. Architecture

```
 Browser (Angular SPA)
   │  HTTPS (REST)                    │  WebSocket
   ▼                                  ▼
 Static Web Apps ──(linked backend)──► Azure Functions (HTTP triggers)
   │  (GitHub auth, x-ms-client-principal)     │            │
   │                                           │            └─► Azure SignalR Service (serverless)
   │                                           ▼                      ▲
   │                                   Cosmos DB (serverless)         │
   │                                           │ change feed          │
   │                                           └─► Functions (Cosmos trigger) ─► unread counters,
   │                                                                              notifications, mention fan-out
   └──────────────────────────── negotiate ──────────────────────────┘
```

### Key design decisions

- **Send path:** `POST /api/rooms/{roomId}/messages` validates, writes to Cosmos, and emits to SignalR through the **SignalR output binding** in the same invocation. This keeps latency low and avoids waiting on the change feed for the hot path.
- **Change feed trigger** (Cosmos DB trigger with a `leases` container) handles derived data only: unread counters, mention records, activity timestamps, and later search indexing. It is idempotent and safe to replay.
- **SignalR groups** map 1:1 to rooms (`room:{roomId}`) plus a per-user group (`user:{userId}`) for unread/mention badge updates. Join/leave manage group membership via the SignalR output binding.
- **Auth:** Static Web Apps handles the GitHub OAuth flow. Functions read the `x-ms-client-principal` header and trust it only when the request arrives through the SWA linked backend (lock the Function App down to SWA via access restrictions). A shared helper decodes the principal and upserts the user on first call.
- **No in-memory state** in Functions. All state is in Cosmos; fan-out is SignalR's job.
- **Managed identity** for Cosmos (RBAC data-plane roles) and Key Vault. No account keys in app settings, except the SignalR connection string, stored as a Key Vault reference.

> **Note on SWA tier:** a linked (bring-your-own) Functions backend requires the SWA **Standard** plan (about $9/month). Fallback for $0: SWA Free for the frontend, Functions on its own domain with CORS enabled, and a token-based auth flow handled in Functions. This plan assumes Standard.

---

## 3. Cosmos DB design (serverless)

Serverless constraints to design around: single region, 1 TB per container, up to 5,000 RU/s burst per container, no shared database throughput, no multi-region writes. Cost is purely per-RU consumed plus storage, so the design is about cheap point reads and single-partition queries.

Database: `chatterbox`

| Container | Partition key | Contents | Notes |
|---|---|---|---|
| `users` | `/id` | `{ id (githubId), username, displayName, avatarUrl, createdAt, lastSeenAt }` | Point reads by id. Username lookup via a small query (cross-partition is acceptable at this volume). |
| `rooms` | `/communityId` | `{ id, communityId, name, slug, topic, isPublic, memberCount, createdBy, createdAt, lastMessageAt }` | Rooms of one community share a partition, so the sidebar and "browse community" queries are single-partition. |
| `communities` | `/id` | `{ id, slug, name, avatarUrl, ownerId }` | Small and rarely written. |
| `messages` | `/roomId` | `{ id (ULID), roomId, userId, text, mentions[], editedAt?, deleted?, createdAt }` | **ULID ids** sort chronologically; history is `ORDER BY c.id DESC` with `c.id < @cursor`. One partition per room is fine up to the 20 GB logical-partition limit. Revisit with a synthetic key `roomId_YYYYMM` for very hot rooms. |
| `memberships` | `/userId` | `{ id: roomId, userId, roomId, role, lastReadMessageId, unreadCount, mentionCount, joinedAt }` | One query by `userId` gives the whole sidebar. Room-member lookup uses a cross-partition query now, or a `roomMembers` container later. |
| `leases` | `/id` | Change feed processor state | Required by the Cosmos trigger. |

**Indexing policy:** exclude `/text/?` from indexing on `messages` to cut write RU. Keep `/roomId`, `/createdAt`, `/userId`. Add a composite index `(roomId ASC, id DESC)` if query plans show it helping.

**Local dev:** Cosmos DB emulator (Docker, Linux emulator) with the same containers created by a seed script.

---

## 4. API surface (Azure Functions HTTP triggers)

All routes are prefixed `/api`. Validation uses `zod`. Errors follow RFC 7807 (`application/problem+json`).

| Method | Route | Purpose |
|---|---|---|
| GET | `/me` | Current user; upserts from the SWA principal on first call. |
| GET | `/me/rooms` | Sidebar: memberships joined with room info, plus unread/mention counts. |
| GET | `/communities` | Browse or search communities. |
| POST | `/communities` | Create a community. |
| GET | `/rooms?communityId=&q=` | Browse and search public rooms. |
| POST | `/rooms` | Create a room. |
| GET | `/rooms/{roomId}` | Room details. |
| POST | `/rooms/{roomId}/join` | Join (membership upsert, add to SignalR group). |
| POST | `/rooms/{roomId}/leave` | Leave. |
| GET | `/rooms/{roomId}/members` | Member list for the right panel. |
| GET | `/rooms/{roomId}/messages?before=&limit=` | History (cursor pagination). |
| POST | `/rooms/{roomId}/messages` | Send message, then SignalR fan-out. |
| PATCH | `/rooms/{roomId}/messages/{id}` | Edit own message. |
| DELETE | `/rooms/{roomId}/messages/{id}` | Soft-delete own message (or as mod). |
| POST | `/rooms/{roomId}/read` | Mark read up to a message id (resets unread counter). |
| POST | `/signalr/negotiate` | Returns SignalR connection info (SignalR input binding, `userId` from the principal). |

**SignalR events (server to client):** `message.created`, `message.updated`, `message.deleted`, `room.updated`, `unread.updated`, `presence.changed` (post-MVP).

**Non-HTTP functions**
- `onMessagesChanged`: Cosmos change feed trigger on `messages`; increments unread counts for other members and records mentions.
- `onMembershipChanged`: updates `rooms.memberCount`.
- (Later) timer trigger for housekeeping.

**Cross-cutting:** per-user rate limiting, a message size limit (4 KB), output sanitisation (DOMPurify on the client), and structured logging to Application Insights with an operation id per request.

---

## 5. Frontend (Angular)

### Repository layout

```
chatterbox/
├─ PLAN.md
├─ azure.yaml                 # azd definition
├─ infra/                     # Bicep modules
├─ web/                       # Angular app
│  └─ src/app/
│     ├─ core/                # auth, api client, signalr service, interceptors, error handling
│     ├─ shared/              # avatar, markdown pipe, relative-time pipe, icons, directives
│     ├─ layout/              # three-pane shell (sidebar | main | right panel)
│     ├─ features/
│     │  ├─ rooms/            # room list, explore, create-room dialog
│     │  ├─ chat/             # message list, composer, message item
│     │  ├─ room-info/        # members, topic, room settings
│     │  └─ landing/          # logged-out landing page
│     └─ app.routes.ts
├─ api/                       # Azure Functions (TypeScript)
│  └─ src/{functions,lib,models}/
├─ docs/design/               # reference screenshots and design tokens
└─ .github/workflows/
```

### Angular approach
- Standalone components, lazy routes, `ChangeDetectionStrategy.OnPush` everywhere.
- **Signals** for state: a `ChatStore` per active room (messages, loading state, cursor) and a `RoomsStore` for the sidebar. Use `httpResource` / `resource` for simple reads; plain services plus signals for streaming.
- `SignalRService` wraps `@microsoft/signalr`: connects after login, auto-reconnects with backoff, re-fetches missed messages (`?after=lastSeenId`) on reconnect, and exposes per-event signals or observables.
- **Optimistic send:** insert a pending message with a client-generated ULID, confirm on the server echo (idempotent by id), and mark failed with a retry button on error.
- **Virtual scrolling** via `@angular/cdk/scrolling`, with "stick to bottom unless the user scrolled up" behaviour and a "jump to latest" pill.
- Markdown: `marked` + `highlight.js` (lazy-loaded languages) + `DOMPurify`. Emoji shortcodes via a lightweight map or `emoji-mart`. `@mention` autocomplete in the composer.
- Routes: `/` (landing or redirect), `/explore`, `/:community`, `/:community/:room`.
- Accessibility: keyboard navigation between panes, ARIA live region for new messages, focus management on room switch, good contrast on the dark sidebar.
- Styling: SCSS with design tokens as CSS custom properties. No heavy UI framework; Angular CDK for overlays, a11y, and virtual scroll.

### Visual targets (classic look)
- Left sidebar: dark teal/charcoal, community and room list with unread badges (grey for unread, orange for mentions), filter box at top, "Add room" at the bottom.
- Center: header with room name, topic, and right-panel toggle; compact message rows with small avatar, bold username, muted timestamp, and consecutive-message grouping; composer pinned at the bottom with a Markdown hint.
- Right panel: room topic, member avatars, links, "Leave room".
- Capture reference screenshots into `docs/design/` before building the shell, then record exact colors, spacing, and fonts as tokens.

---

## 6. Implementation phases

Each phase ends in something demoable and deployable.

### Phase 0: Foundations (about 2–3 days)
- Initialise the repo structure above; `.gitignore`, EditorConfig, ESLint/Prettier, lint-staged.
- `ng new web` (standalone, SCSS, routing); `func init api --typescript` (v4 model).
- Docker Compose for local dev: Cosmos emulator and Azurite. SignalR runs against a dev Azure SignalR instance (Free tier).
- Bicep modules: Resource Group, Cosmos account (serverless), SignalR (Free, Serverless mode), Function App (Flex Consumption) with a managed identity, Storage, Key Vault, Application Insights and Log Analytics, Static Web App with linked backend. `azd up` provisions everything.
- GitHub Actions: PR build and test, deploy on `main` to a `dev` environment.
- **Exit:** a hello-world page served by SWA calls `/api/health` and gets a response from Functions.

### Phase 1: Auth and users (about 2–3 days)
- Configure the SWA GitHub provider and `staticwebapp.config.json` routes (`/api/*` requires `authenticated`).
- `principal.ts` helper and `GET /me` upsert. Angular `AuthService` (signal-based `currentUser`), route guards, landing page with "Sign in with GitHub", avatar menu with logout.
- **Exit:** log in and out; user doc visible in Cosmos.

### Phase 2: Rooms and communities (about 3–4 days)
- Cosmos repositories with typed models and a small data-access layer (`lib/cosmos.ts`, managed identity credentials, singleton client).
- Endpoints for communities and rooms (create, list, get, join, leave, members). Slug uniqueness enforced by using the slug as the document id within the partition (409 on conflict).
- Angular shell: three-pane layout, sidebar from `/me/rooms`, Explore page with search, Create Room dialog.
- **Exit:** create a community and room, join from a second account, see it in the sidebar.

### Phase 3: Messaging and real-time (about 5–6 days)
- `POST/GET messages` with ULIDs and cursor pagination; SignalR negotiate and output bindings; group join/leave tied to membership.
- Angular `ChatStore`, `SignalRService`, message list with virtual scroll, composer, optimistic sends, reconnect and gap-fill.
- Markdown rendering, code highlighting, message grouping, date separators.
- **Exit:** two browsers chat in real time; reload shows history; offline then reconnect fills in missed messages.

### Phase 4: Unread, mentions, edit/delete (about 3–4 days)
- Change feed function for unread and mention counters; `POST /read`; `unread.updated` to the per-user SignalR group.
- `@mention` parsing (server-authoritative) and autocomplete; sidebar badges; browser tab title count.
- Edit and delete (own messages) with `message.updated` and `message.deleted` events.
- **Exit:** badges update live and clear when a room is read.

### Phase 5: Polish to match the classic look (about 3–5 days)
- Pixel-level pass on tokens, typography, spacing, and the right-hand panel; empty states; skeleton loaders.
- Emoji picker, link unfurling (server-side fetch with SSRF protection, cached in Cosmos), keyboard shortcuts (`Ctrl+K` room switcher, `Esc`, `↑` to edit last message).
- Responsive layout (collapsible panes on narrow screens).
- **Exit:** side-by-side visual comparison with the reference passes review.

### Phase 6: Hardening and launch (about 3–4 days)
- Rate limiting, input validation audit, CSP headers via SWA config, dependency audit, basic report flow, per-room moderator role (delete others' messages, kick).
- Observability: Application Insights dashboards and alerts (5xx rate, RU consumption, SignalR connections); budget alert in Cost Management.
- Load test with Azure Load Testing or k6 (target: 500 concurrent connections, 50 msgs/s across rooms); tune indexing from measured RU charges.
- Production environment, custom domain, and a runbook in `docs/`.
- **Exit:** production deployment with monitoring and a documented rollback.

**Rough total:** 4–6 weeks of focused solo work for the MVP.

---

## 7. Testing strategy

| Level | Tooling | Scope |
|---|---|---|
| API unit | Vitest | Handlers with mocked repositories, validation, principal parsing, mention parsing |
| API integration | Vitest + Cosmos emulator (CI service container) | Repositories, pagination, change feed logic |
| Frontend unit | Angular default test runner + Testing Library | Stores, pipes, components |
| E2E | Playwright | Login stub, create room, two-context real-time chat, reconnect, unread badges |
| Visual regression | Playwright screenshots | Main shell states, to protect the classic look |
| Load | k6 or Azure Load Testing | Phase 6 |

E2E in CI uses a test-only auth bypass (principal header injected via SWA CLI emulation) that never exists in deployed environments.

---

## 8. CI/CD and environments

- **Environments:** `dev` (auto-deploy from `main`), `prod` (manual approval). PR previews use SWA staging slots (frontend only; API points at `dev`).
- **Pipeline:** lint, test, build (`web` and `api`), `azd provision` on infra changes, `azd deploy`. GitHub-to-Azure uses OIDC federated credentials, with no stored secrets.
- **Config:** app settings come from Bicep outputs; secrets live in Key Vault and are referenced from app settings.

---

## 9. Security checklist
- Function App reachable only via SWA; HTTP triggers use `authLevel: 'anonymous'` behind SWA auth, and every handler still asserts the principal.
- Authorisation checks on every room operation (membership to read or send; ownership for edit/delete).
- Output sanitisation (DOMPurify), strict CSP, `rel="noopener noreferrer"` on links.
- SSRF-safe link unfurling (block private IP ranges, size and time limits).
- Cosmos and Key Vault via managed identity; least-privilege RBAC.
- Message and room name length limits; spam throttling post-MVP.
- User deletion path (anonymise messages, delete user and memberships).

---

## 10. Cost expectations (dev and low-traffic prod, approximate)

| Service | Plan | Est. monthly |
|---|---|---|
| Static Web Apps | Standard (needed for linked backend) | about $9 |
| Functions | Flex Consumption (scale-to-zero, free grant) | $0–5 |
| Cosmos DB | Serverless (per-RU and storage) | $1–10 |
| SignalR Service | Free tier for dev; Standard (about $49/unit) for prod | $0 / $49 |
| App Insights and Log Analytics | Pay-as-you-go with a daily cap | $0–5 |
| Key Vault, Storage | Negligible | <$2 |

SignalR is the main fixed production cost. Alternative: Azure Web PubSub (similar serverless model).

---

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Cosmos serverless 5,000 RU/s burst limit, single region | Keep queries single-partition; monitor 429s; move to autoscale provisioned throughput if load demands (data model unchanged). |
| Hot rooms exceeding the 20 GB logical-partition limit | Synthetic partition key `roomId_YYYYMM`, or archive old messages. Not an MVP concern. |
| SignalR free-tier limits in development | Use the Free SKU for dev only; document workarounds. |
| Functions cold starts hurt send latency | Flex Consumption with always-ready instances = 1 in prod for messaging functions. |
| Change feed lag delays unread counts | Acceptable (typically sub-second); the send path doesn't depend on it. |
| Reproducing the classic look | Collect reference screenshots up front and encode tokens early. |
| Unread counters drifting (non-atomic updates) | Use Cosmos patch `incr` and periodic reconciliation from `lastReadMessageId`. |

---

## 12. Open questions for the owner
1. Is GitHub-only login acceptable for the MVP, or should Microsoft/Google also be offered?
2. Is Standard-tier SWA (about $9/month) acceptable, or use the free-tier fallback with a custom auth flow?
3. Should communities map to GitHub orgs (auto-created and verified on login), or be free-form for now?
4. Any hard requirement for private rooms or DMs in the MVP?
5. Target scale at launch (concurrent users), which decides the SignalR SKU and load-test targets.

---

## 13. Immediate next steps
1. Confirm the open questions above (defaults: GitHub-only, SWA Standard, free-form communities, no private rooms).
2. Phase 0: scaffold `web/`, `api/`, `infra/`, and the local dev environment.
3. Collect reference screenshots of the classic design into `docs/design/`.
