# Afflu Beta – Project Context for AI Agents

Read this before doing any work in this repo. It explains what the client wants, what already exists, what is missing, and where reusable code lives. Expo-specific coding rules are in [AGENTS.md](AGENTS.md).

Last updated: 2026-12-01.

## 1. The job in one paragraph

Afflu (the client) built this Expo + Supabase app in-house and hired us to **complete it, not rebuild it**. The goal is a functional **web** Beta for a second pilot with real brands, ideally in **1–2 weeks**. Speed and reuse of existing code are the client's top priorities. Native iOS/Android releases are **out of scope** for now.

## 2. Hard constraints

- **Do not rebuild or restructure** working features. Extend what exists.
- **Web is the pilot target.** Code must keep working on native too (do not break it), but verify on web first.
- **Do not commit secrets.** `.env.local` holds `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable key, client-safe). Any secret key (Supabase service role, Awin API token) belongs only in Supabase Edge Function secrets.
- **Do not change the live Supabase database** (schema, RLS, functions) without the user's explicit approval. It is the client's production-like project and the backend is not in this repo.
- Automated creator payouts are **not** required.
- Fixed-fee collaborations (Workstream G) are **deferred**. Do not build them unless asked.

## 3. Product summary

Afflu is a creator marketing platform with three collaboration types:

1. **Product gifting:** brand publishes a campaign → creator applies → brand accepts → brand ships → creator confirms receipt → creator submits published content link.
2. **Affiliate marketing:** creator gets a tracking link → clicks and sales are attributed → creator earns commission (CPA, percentage or fixed).
3. **Fixed-fee collaborations:** deferred.

Roles (`profiles.role`): `creator`, `brand`, `admin`. Admin currently has no UI.

## 4. Codebase facts

| Item | Detail |
| --- | --- |
| Stack | Expo SDK 58, Expo Router, React 19.3, React Native 0.88, React Native Web, TypeScript, `@supabase/supabase-js` |
| Size | ~2,500 lines |
| Routing | Only one real route: `src/app/index.tsx` (auth gate → `CreatorWorkspace` or `BrandWorkspace` by role). `src/app/login.tsx` redirects to `/` |
| Data layer | `src/lib/afflu-data.ts` (types, row mappers, queries), `src/lib/supabase.ts` (client), `src/lib/timed-fetch.ts` (20 s timeout) |
| Screens | `src/screens/`: `AffluAuthScreen`, `CreatorWorkspace` (tabs: discover, activations, earnings, profile), `CreatorProfileEditor`, `BrandWorkspace`, `BrandCampaignManager`, `ApplicantProfile`, `FulfillmentPanel` |
| Styling | Inline `StyleSheet` per screen, black/white minimal look. Match it |
| Template leftovers (unused) | `src/app/explore.tsx`, `src/components/app-tabs*`, `animated-icon*`, `web-badge`, `hint-row`, `collapsible`, React logo images, `scripts/reset-project.js` |
| Web output | `app.json` → `web.output: "server"`. Consider `"static"` or `"single"` for simple Vercel/Netlify hosting |
| Git | Delivered as a zip with no history. `afflu-backups/` holds the client's manual snapshots (v05–v08). Do not delete them |
| Dependencies | `node_modules` came from a Mac. Reinstall with `npm install` before running |

Commands: `npx expo start --web`, `npx tsc --noEmit`, `npx expo lint`. Run typecheck and lint before calling a task done.

## 5. Supabase objects the frontend uses

| Object | Type | Used by |
| --- | --- | --- |
| `profiles` (`id, role, full_name`) | table | auth gate, profile editor |
| `creators` (`id, user_id, instagram_handle, tiktok_handle, category, followers_instagram, followers_tiktok, bio, country_code, city`) | table | creator account, profile, applicant view |
| `brands` (`id, name, owner_id`) | table | brand workspace |
| `campaigns` (`id, brand_id, title, description, product_name, product_image_url, product_value, gift_quantity, cpa_type, cpa_value, brief, requirements, application_deadline, publication_deadline, status`) | table | marketplace, brand workspace |
| `applications` (`id, campaign_id, creator_id, status, applied_at, reviewed_at`), unique on creator + campaign | table | apply, activations, review |
| `fulfillment_progress` (`stage`, `content_url`, …) | table/view | gifting panel |
| `review_brand_application` | RPC | brand accept/reject |
| `manage_brand_campaign` | RPC | campaign draft/edit/publish/close |
| `advance_gift_activation` | RPC | shipped → received → content |

**Not in this repo, exist only in Supabase (per the client's brief, not yet verified by us):**
- Edge Function `afflu-redirect` (public click redirect with click ID generation and destination validation).
- Tables/functions for tracking links, clicks, affiliate networks, affiliate programs, program ↔ campaign mapping, allowed network hostnames, click-reference parameters, network conversion inbox, conversions (pending/approved/rejected/refunded), and a **test-only** commission calculator.
- Merchant-domain verification and synthetic order processing functions.
- Current real-network status: **0** networks configured, **0** real conversions.

Before building anything that touches tracking, conversions or commissions, **inspect the real schema first** (Supabase dashboard, `supabase db dump`, or ask the user for an export). Do not guess table or column names.

## 6. What the client requires (from the "Afflu Beta" technical brief)

| ID | Workstream | Priority | Phase |
| --- | --- | --- | --- |
| A | Technical review: confirm what works, list blockers, produce a backlog | Critical | 1 |
| B | Creator affiliate link UI: show programs for accepted campaigns, get/generate the creator's tracking link, copy/share, link status | Critical | 1 |
| C | Awin integration: link generation, conversion sync, click-ref mapping, dedupe, status updates, reconciliation | Critical, depends on Awin access | 2 |
| D | Creator earnings dashboard (replace the "Coming next" placeholder in `CreatorWorkspace.renderEarnings`): clicks, conversions, sales value, estimated/approved commissions, rejected/refunded, per campaign | High | 1 |
| E | Brand performance dashboard: per campaign and per creator clicks, conversions, sales, commission metrics, simple comparisons | High | 1 |
| F | Real commission accounting: commissions sourced from network data, pending/approved/reversed, traceable, no double counting | High | 2 |
| G | Fixed-fee collaborations | Scope-dependent | Deferred |
| H | QA, security (RLS) review, web deployment, monitoring, docs | Critical | 1 |

### Beta acceptance journey (must work end to end with real accounts)

1. Creator registers or logs in.
2. Brand creates and publishes a campaign.
3. Creator discovers it and applies.
4. Brand accepts the creator.
5. Creator sees the gifting workflow.
6. Creator obtains a valid affiliate tracking link.
7. A click is attributed to that creator.
8. A network-reported conversion matches the correct click and creator.
9. Conversion and commission statuses are accurate.
10. Creator sees earnings; brand sees campaign performance.

## 7. Gap analysis

| Feature | In code? | Work needed | Phase |
| --- | --- | --- | --- |
| Creator auth and roles | Yes | QA, edge cases | 1 |
| Brand accounts | Login yes; sign-up only creates creators | Decide brand provisioning (manual or flow) | 1 |
| Marketplace, applications, review | Yes | QA, permission checks | 1 |
| Campaign manager | Yes (form shows raw field keys as placeholders) | Proper labels; add affiliate program selection | 1 |
| Creator profile | Yes | Validation | 1 |
| Gifting workflow | Yes | QA of status transitions | 1 |
| Click tracking | Backend only (unverified) | Connect to UI | 1 |
| Affiliate link UI | No | Build | 1 |
| Creator earnings dashboard | Placeholder | Build | 1 |
| Brand performance dashboard | No | Build | 1 |
| Admin UI | No ("Unsupported account" screen) | Not in scope unless asked | – |
| Awin integration | No | Build after API access confirmed | 2 |
| Real conversions and commissions | Synthetic only | Build | 2 |
| Web deployment | Local only | Hosting + env config | 1 |

## 8. Reference: the Afflu web app (reusable code)

We previously built a **separate** Afflu product for the same client: `C:\Users\Abdul Rehman\Desktop\afflu-web-app` (Next.js + Prisma + NextAuth + next-intl EN/IT). It is an influencer affiliate tool: influencers pick brands imported from affiliate networks, get approved, and generate deeplinks; an admin panel manages users, brands, partnerships and legal docs. It has **no** brand accounts, gifting or earnings dashboards. Its database is separate from Supabase.

**Treat it as read-only reference. Never edit or commit to it from this task.**

Useful files to port (rewrite for Deno/Supabase Edge Functions or the Expo client as appropriate):

| File in afflu-web-app | What it does |
| --- | --- |
| `lib/affiliateNetworks/awin.ts` | Builds Awin deeplinks without an API call: `https://www.awin1.com/cread.php?awinmid={advertiserId}&awinaffid={publisherId}&clickref={subId}&ued={encodedUrl}`. The `clickref` is how a per-creator click ID can be passed to Awin for attribution |
| `lib/affiliateNetworks/{cj,rakuten,tradedoubler,partnerize}.ts`, `index.ts` | Deeplink builders for other networks, plus a dispatcher `generateDeeplink` |
| `lib/urlUtils.ts` (`cleanUrl`) + `UrlStripParam` Prisma model | Strips tracking params from merchant URLs before building deeplinks |
| `actions/deeplinkActions.ts` (`createDeeplink`) | End-to-end deeplink creation flow |
| `actions/credentialActions.ts` | Per-account network credential storage (publisher ID, API key) |
| `app/admin/*` | Admin UI patterns if an admin screen is ever needed |

The web app does **not** import conversions or calculate commissions, so Workstreams C (sync part) and F are new work.

## 9. Open questions (pending with the client)

- Supabase project access (or schema + functions + Edge Functions export). **Blocks** Workstreams B–F.
- Test brand and creator accounts.
- Hosting and domain for the web pilot.
- Awin API token, permissions and approved programs (publisher-side access only so far).
- How brand accounts are created during the pilot.
- Whether this app replaces the web app or runs beside it, and whether accounts should be shared.

## 10. Suggested first steps for an agent

1. `npm install`, then `npx expo start --web`; confirm the app loads and the auth gate renders.
2. Run `npx tsc --noEmit` and `npx expo lint`; record existing errors before changing anything.
3. If Supabase access is available, document the real tracking/conversion schema in a new `docs/supabase-schema.md` before writing features.
4. Start with Workstream B (affiliate link UI) inside the creator's accepted activation, then D and E.
