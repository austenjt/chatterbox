# ChatterBox: Project Plan

A community chat app with a three-pane layout: a left room list, a central message stream, and a right-hand room info/member panel. Its design notes are in [docs/design/](docs/design/README.md). The product name is **ChatterBox**, with its own branding.

**Audience:** friends or a small group of known users.

**Status (2026-12-02):** in production at https://chatterbox.im; deployment is described in [deployment and configuration](docs/deployment.md) and operations in the [runbook](docs/runbook.md). Finished work has been removed from this plan; see [README.md](README.md) for how to run and deploy what exists.

**Stack**

| Layer | Choice |
|---|---|
| Frontend | Angular (latest stable, standalone components, signals, SCSS) |
| Backend | Azure Functions v4 (Node.js 22 + TypeScript, `@azure/functions` v4 programming model) |
| Database | Azure Cosmos DB for NoSQL, **serverless** capacity mode (`@azure/cosmos` SDK) |
| Real-time | Azure SignalR Service, **Serverless** mode, wired through Functions bindings |
| Auth | Microsoft Entra External ID (`chatterboxim` tenant), email + password; MSAL in Angular, JWT validation in Functions |
| Hosting | Static Web Apps Free (Angular) + Functions Flex Consumption (called directly, with CORS) |
| IaC / CI | Bicep + Azure CLI deploy scripts + GitHub Actions (build and test) |

## 1. Goals and non-goals

### Goals (MVP)
1. Near-zero cost when idle (serverless everywhere).

### Non-goals (post-MVP)
Invitations (a room that is not public is unlisted, and its link is the invitation; communities are always public), DMs, threads, more than one file per message, Matrix federation, mobile apps, voice/video, moderation tooling beyond basics, full-text search across all history.

---

## 2. Architecture

```
 Browser (Angular SPA, served by Static Web Apps)
   │  sign-in ───────────────► Entra External ID
   │  HTTPS + bearer token                    WebSocket
   ▼                                              ▼
 Azure Functions (HTTP triggers) ──────► Azure SignalR Service (serverless)
   │                                              ▲
   ▼                                              │
 Cosmos DB (serverless) ── change feed ──► Functions (unread counters, mentions)
```

### Key design decisions

- **Send path:** `POST /api/rooms/{roomId}/messages` validates, writes to Cosmos, and emits to SignalR through the **SignalR output binding** in the same invocation. This keeps latency low and avoids waiting on the change feed for the hot path.
- **Change feed trigger** (Cosmos DB trigger with a `leases` container) handles derived data only: unread counters, mention records, activity timestamps, and later search indexing. It is idempotent and safe to replay.
- **SignalR groups** map 1:1 to rooms (`room:{roomId}`) and per-user updates (unread and mention badges) are addressed by SignalR user id. Join/leave manage group membership via the SignalR output binding.
- **Auth:** Angular signs users in against Entra External ID with `@azure/msal-browser` (redirect flow, PKCE) and sends a bearer token to the Function App. Every protected handler validates signature, issuer, audience and the `access_as_user` scope. The user record is keyed by the token's `oid` claim and created on first `GET /api/me`.
- **No in-memory state** in Functions. All state is in Cosmos; fan-out is SignalR's job.
- **Managed identity** for Cosmos (RBAC data-plane roles), Storage and SignalR. No account keys in app settings.

> **Hosting note:** the SPA calls the Function App directly (a linked backend would take over the `Authorization` header), so SWA **Free** is enough.

---

## 3. Cosmos DB design (serverless)

Serverless constraints to design around: single region, 1 TB per container, up to 5,000 RU/s burst per container, no shared database throughput, no multi-region writes. Cost is purely per-RU consumed plus storage, so the design is about cheap point reads and single-partition queries.

Database: `chatterbox`

| Container | Partition key | Contents | Notes |
|---|---|---|---|
| `users` | `/id` | `{ id (Entra oid), username, displayName, avatarUrl, createdAt, lastSeenAt }` | Point reads by id. Username lookup via a small query (cross-partition is acceptable at this volume). |
| `rooms` | `/communityId` | `{ id, communityId, name, slug, topic, isPublic, acceptsMembers, maxMembers, memberCount, createdBy, createdAt, lastMessageAt }` | Rooms of one community share a partition, so the sidebar and "browse community" queries are single-partition. |
| `communities` | `/id` | `{ id, slug, name, avatarUrl, ownerId }` | Small and rarely written. |
| `messages` | `/roomId` | `{ id (ULID), roomId, userId, text, mentions[], editedAt?, deleted?, createdAt }` | **ULID ids** sort chronologically; history is `ORDER BY c.id DESC` with `c.id < @cursor`. One partition per room is fine up to the 20 GB logical-partition limit. Revisit with a synthetic key `roomId_YYYYMM` for very hot rooms. |
| `memberships` | `/userId` | `{ id: roomId, userId, roomId, role, lastReadMessageId, unreadCount, mentionCount, joinedAt }` | One query by `userId` gives the whole sidebar. Room-member lookup uses a cross-partition query now, or a `roomMembers` container later. |
| `leases` | `/id` | Change feed processor state | Required by the Cosmos trigger. |
| `previews` | `/id` | Cached link previews | Items expire by TTL. |
| `limits` | `/id` | Per-user rate-limit counters | Items expire by TTL. |
| `bans` | `/roomId` | People removed from a room | Block rejoining until unblocked. |
| `reports` | `/roomId` | Open message reports | Removed when handled or the message is deleted. |
| `attachments` | `/roomId` | One record per chat file, and the room's `usage` total | Upload and removal change both in one transaction, so a room never passes its quota. Files themselves are in the blob container `attachments`. |

**Indexing policy:** exclude `/text/?` from indexing on `messages` to cut write RU. Keep `/roomId`, `/createdAt`, `/userId`. Add a composite index `(roomId ASC, id DESC)` if query plans show it helping.

**Local dev:** uses the serverless account `chatterboxim-cosmos` in resource group `chatterbox-rg`, authenticated with `az login` (no emulator).

---

## 4. API surface (Azure Functions HTTP triggers)

Only endpoints still to be built are listed. All routes are prefixed `/api`. Validation uses `zod`. Errors follow RFC 7807 (`application/problem+json`).

No MVP endpoints remain. Routes are prefixed `/api`, validation uses `zod`, and errors follow RFC 7807 (`application/problem+json`).

**SignalR events still to add (server to client):** `presence.changed` (post-MVP).

**Functions still to add:** none.

**Cross-cutting rules for new routes:** a per-user rate limit on anything that writes, validated input, and no unsanitised HTML.

---

## 5. Frontend (Angular)

### Angular approach
- Signals for state; plain services plus signals for streaming.
- **Virtual scrolling** via `@angular/cdk/scrolling` for long histories.
- Route still to add: `/:community`.
- Accessibility: keyboard navigation between panes, focus management on room switch, contrast checks in all five color schemes.
- Styling: SCSS with design tokens as CSS custom properties (see [docs/design/](docs/design/README.md)). No heavy UI framework.

---

## 6. Implementation phases

Phases 0 to 6 are built. What is left:

### Checks that need people
- Your review of the look: the landing page, all five colour schemes, wide and phone-sized screens.
- On a real phone: Return starts a new line and the Send button sends.
- Signed out, open a room link, sign in or sign up, and land in that room.
- With two real accounts on the live site: a room that is not public is missing from the other person's Explore until they join from its link; a full or closed room shows them why they cannot join; the owner leaves a room and the other person is sent home with a notice; the owner changes a topic and the other person sees it without reloading; a second person joins a room and sees it in the sidebar; real-time chat across two browsers including a network drop; unread badges appear and clear; moderator appointment, removal, unblocking and reports.

### Known bugs (review of 2026-12-02)
- Rooms over 200 members: the member list is cut off, and some people get no mentions or unread counts.
- A removed person gets no explanation.
- Role changes show live only to the person changed.
- Moderators are offered Delete on messages they may not delete.
- A message that failed to send cannot be discarded.
- Marking a room read has no rate limit.
- Explore stops at 50 rooms and the community list at 100, with no paging.
- A community's address (`/community`) is shown when creating it but is not a page.

### Ideas, not yet chosen
- A "Copy invite link" button; confirmation before leaving a room you could not rejoin; ownership transfer; deleting and renaming a room on purpose.
- Site admin tools; approval for sign-ups; changing a display name.
- Mention notifications, kept drafts, a badge for open reports, replies and reactions, search, sorting rooms by activity, who is online.
- Faster first load (an always-ready instance, which costs money); a higher create limit with the wait in minutes; a separate budget for local development.

### Improvements
- ESLint and lint-staged.
- Automatic deployment from GitHub (CI only builds and tests today).
- Message list virtualisation (`@angular/cdk/scrolling`): variable-height Markdown rows need care, and history is loaded 50 at a time.
- Edits and deletions made while disconnected are re-read only for the latest 50 loaded messages; older ones update on reload.
- Reports and the blocked list refresh when the room panel opens or you act in it, not live.
- Deleting a very large room happens within one request; if it fails partway, the room stays hidden until the hourly sweep finishes the job.
- Longer database backup retention (see the runbook).

### Later, if the site grows a lot
- A separate development environment.
- A large load test (500 connections), after moving SignalR off the Free tier.

---

## 7. Testing strategy

| Level | Tooling | Scope |
|---|---|---|
| API unit | Vitest | Handlers with mocked repositories, validation, principal parsing, mention parsing |
| API integration | Vitest + a dedicated test database in the serverless account | Repositories, pagination, change feed logic |
| Frontend unit | Angular default test runner + Testing Library | Stores, pipes, components |
| E2E | Playwright | Login stub, create room, two-context real-time chat, reconnect, unread badges |
| Visual regression | Playwright screenshots | Main shell states in each color scheme |
| Load | Small in-browser run (results in the runbook); k6 or Azure Load Testing if the site grows | 15 live connections |

E2E in CI stubs the auth service and token verification in a test-only configuration that never exists in deployed environments.

---

## 8. CI and environment

- **One environment:** production. A development environment waits until the site is much larger.
- **Pipeline:** GitHub Actions builds and tests; deployment is by the scripts in the [runbook](docs/runbook.md). Automating it should use OIDC federated credentials, with no stored secrets.

---

## 9. Security: still to do
- User deletion path (anonymise messages, delete user and memberships).
- Clear the remaining advisories in development-only tools when fixes appear.

---

## 10. Cost expectations (low traffic, approximate; budget alert at $10 a month)

| Service | Plan | Est. monthly |
|---|---|---|
| Static Web Apps | Free | $0 |
| Functions | Flex Consumption (scale-to-zero, free grant) | $0–5 |
| Cosmos DB | Serverless (per-RU and storage) | $1–10 |
| SignalR Service | Free tier (20 connections, 20k messages a day); Standard (about $49/unit) if outgrown | $0 / $49 |
| App Insights and Log Analytics | Removed 2026-12-16; refused by policy | $0 |
| Storage | Negligible | <$1 |

SignalR is the main fixed production cost. Alternative: Azure Web PubSub (similar serverless model).

---

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Cosmos serverless 5,000 RU/s burst limit, single region | Keep queries single-partition; monitor 429s; move to autoscale provisioned throughput if load demands (data model unchanged). |
| Hot rooms exceeding the 20 GB logical-partition limit | Synthetic partition key `roomId_YYYYMM`, or archive old messages. Not an MVP concern. |
| SignalR free-tier limits (20 connections) | An alert fires above 16; move to Standard if outgrown. |
| Functions cold starts hurt send latency | Not mitigated yet: an always-ready instance would help but costs money (see Ideas). |
| Change feed lag delays unread counts | Acceptable (a few seconds; the feed is polled every 2 s, and a scaled-to-zero app may take longer); the send path doesn't depend on it. |
| Unread counting cost grows with room size (recounted per member on each change) | Fine for a small group; counts stop at 100. Revisit with incremental counters for large rooms. |

---

## 12. Open questions for the owner
1. Add social sign-in (GitHub/Google) after the MVP?
2. Should communities map to GitHub orgs (auto-created and verified on login), or be free-form for now?
3. Any hard requirement for private rooms or DMs in the MVP?
4. How many people will be online at once? More than about 20 open connections needs a paid SignalR tier.
5. Redirect `www.chatterbox.im` to the apex? The two origins keep separate sign-in sessions.
