# Know (v2)

Interactive academic paper reader powered by **Next.js 15**, **Firebase** (App Hosting, Auth, Firestore + Vector Search, Storage, Cloud Functions v2), **Stripe**, **Datalab Marker OCR**, and **Alibaba Cloud Model Studio (`@ai-sdk/alibaba`)**.

> Note: The original v1 codebase (Next.js + Python FastAPI + Clerk + Supabase + Upstash) is preserved in git history under tag `v1-legacy`.

## Architecture

```
Browser (Next.js 15 / React 19)
  ├─► Firebase Auth (Google, Email/Password, Anonymous Trial + linkWithCredential)
  ├─► Cloud Firestore (real-time onSnapshot OCR progress, atomic quotas, native Vector Search)
  ├─► Firebase Storage (PDFs, cropped figure PNGs, PaperAST JSON, clean Markdown)
  └─► Next.js /api/v1/* (Firebase App Hosting)
        ├─► Stripe (Monthly & Annual Checkout, Customer Portal, idempotent webhook)
        ├─► Context Engine (Full-Paper Qwen Context Cache + Anchor Cross-Ref Resolver + Vector RAG)
        └─► Alibaba Cloud Model Studio (@ai-sdk/alibaba: Qwen Flash/Plus/Max, Vision, text-embedding-v4)

Cloud Functions v2 (firebase/functions)
  ├─► onPaperQueued        (Datalab Marker fast-mode OCR -> PaperAST -> figures -> vector indexing)
  └─► cleanupExpiredTrials (hourly cleanup of 24h anonymous trial papers & rate-limit keys)
```

## Unified API Surface (`/api/v1/*`)

| Route | Purpose |
|---|---|
| `GET /api/v1/health` | Service, Firebase, and model configuration check |
| `GET /api/v1/me` | Profile, effective tier, plan limits, daily usage |
| `PATCH /api/v1/me/preferences` | Update reader & default capability preferences |
| `POST /api/v1/me/claim-trial` | Finalize guest trial upgrade after `linkWithCredential` |
| `POST /api/v1/billing/checkout` | Create Monthly/Annual Stripe Checkout Session |
| `POST /api/v1/billing/portal` | Create Stripe Customer Portal session |
| `POST /api/v1/webhooks/stripe` | Signature-verified, idempotent Stripe webhook |
| `GET /api/v1/papers` | List user's papers |
| `POST /api/v1/papers/upload-url` | Enforce paper/page/trial caps & return signed Storage upload URL |
| `POST /api/v1/papers/[id]/ingest` | Validate PDF page count & queue Cloud Function OCR worker |
| `GET/PATCH/DELETE /api/v1/papers/[id]` | Load workspace (AST + signed URLs), update metadata, cascade delete |
| `GET/POST /api/v1/papers/[id]/notes` & `PATCH/DELETE .../[noteId]` | Study notes CRUD |
| `GET/POST /api/v1/papers/[id]/highlights` & `DELETE .../[highlightId]` | Reader highlights CRUD |
| `GET/DELETE /api/v1/papers/[id]/threads/[threadId]` | Load or remove saved conversation thread |
| `POST /api/v1/papers/[id]/stream/selection` | Streaming `explain`, `derive`, `skipped_steps`, `follow_up` |
| `POST /api/v1/papers/[id]/stream/analyze` | Streaming `summary`, `pre_reading`, `assumptions` |
| `POST /api/v1/papers/[id]/stream/qa` | Streaming grounded single-paper Q&A |
| `POST /api/v1/papers/[id]/stream/figure` | Lazy cached multimodal Vision Q&A on extracted figures |

## Local Development (Firebase Emulators)

```bash
cp .env.example .env.local
npm install
npm --prefix firebase/functions install

# Terminal 1: Start Firebase Emulators (Auth, Firestore, Storage, Functions)
npm run emulators

# Terminal 2: Start Next.js dev server
npm run dev
```

Open <http://localhost:3000>.

## Testing & Verification

```bash
npm run typecheck
npm run lint
npm run build
npm run functions:build
npm run test:unit
npm run emulators:test
```

For live Stripe CLI testing and production Firebase App Hosting deployment, see [docs/LIVE_SETUP.md](./docs/LIVE_SETUP.md).
