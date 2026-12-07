# Know v2 — Live Wiring & Deployment Runbook

This guide walks through connecting real **Firebase**, **Stripe**, **Datalab Marker**, and **Alibaba Cloud Model Studio** credentials once local emulator tests pass.

---

## 1. Firebase Project Setup (Single GCP Project)

1. Create a Firebase project and upgrade to the **Blaze** plan (required for Cloud Functions v2, Storage, and App Hosting).
2. Enable in the Firebase Console:
   - **Authentication**: Enable **Google**, **Email/Password**, and **Anonymous** providers.
   - **Cloud Firestore**: Create database in Native mode.
   - **Cloud Storage**: Enable default bucket.
   - **App Check**: Register web app with reCAPTCHA v3 (protects anonymous trial PDF uploads).
3. Deploy Firestore rules, Storage rules, vector indexes, and Cloud Functions:
   ```bash
   npx firebase login
   npx firebase use <your-project-id>
   npx firebase deploy --config firebase/firebase.json --only firestore:rules,firestore:indexes,storage
   ```
4. Set Cloud Function secrets and deploy functions:
   ```bash
   npx firebase functions:secrets:set DATALAB_API_KEY
   npx firebase functions:secrets:set ALIBABA_API_KEY
   npx firebase deploy --config firebase/firebase.json --only functions
   ```

---

## 2. Stripe Test Mode & Production Setup

1. In the **Stripe Dashboard**, create 2 Products with **Monthly** and **Annual** recurring prices:
   - **Scholar**: \$10/month (`STRIPE_PRICE_SCHOLAR_MONTHLY`) and \$96/year (`STRIPE_PRICE_SCHOLAR_ANNUAL`)
   - **Researcher**: \$20/month (`STRIPE_PRICE_RESEARCHER_MONTHLY`) and \$192/year (`STRIPE_PRICE_RESEARCHER_ANNUAL`)
2. Enable **Stripe Customer Portal** (Settings → Billing → Customer Portal):
   - Allow customers to switch between Scholar and Researcher (monthly/annual), update payment methods, view invoices, and cancel at period end.
3. Configure a **Stripe Webhook Endpoint** pointing to `https://<your-domain>/api/v1/webhooks/stripe` subscribing to:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`
4. **Local End-to-End Billing Verification (Stripe CLI)**:
   ```bash
   # Terminal 1: Firebase Emulators
   npm run emulators

   # Terminal 2: Next.js dev server (with Stripe test keys in .env.local)
   npm run dev

   # Terminal 3: Forward live test webhooks to local Next.js
   stripe listen --forward-to http://localhost:3000/api/v1/webhooks/stripe
   # Copy the printed whsec_... into .env.local as STRIPE_WEBHOOK_SECRET

   # Terminal 4: Fire lifecycle events
   chmod +x scripts/test-billing-cli.sh
   ./scripts/test-billing-cli.sh
   ```

---

## 3. Datalab Marker OCR & Alibaba Cloud Model Studio

1. **Datalab**: Create an API key at [datalab.to](https://www.datalab.to) and store it as `DATALAB_API_KEY`. Fast mode (`use_llm=false`) is enabled by default for optimal upload speed and cost.
2. **Alibaba Cloud Model Studio (International)**:
   - Create a Model Studio API key in the **Singapore or US international region** (`https://dashscope-intl.aliyuncs.com/compatible-mode/v1`).
   - Store as `ALIBABA_API_KEY`.
   - Default capability mapping (all env-overridable without code changes):
     - `MODEL_FAST=qwen3.8-flash`
     - `MODEL_BALANCED=qwen3.7-plus`
     - `MODEL_DEEP=qwen4-max`
     - `MODEL_VISION=qwen4-max`
     - `MODEL_EMBEDDING=text-embedding-v4`

---

## 4. Deploy Next.js via Firebase App Hosting

1. In Firebase Console → **App Hosting**, connect your GitHub repository (`espitia01/Know`, branch `main`, root directory `/`).
2. Store each secret referenced in `apphosting.yaml` using Firebase CLI:
   ```bash
   npx firebase apphosting:secrets:set STRIPE_SECRET_KEY
   npx firebase apphosting:secrets:set STRIPE_WEBHOOK_SECRET
   npx firebase apphosting:secrets:set STRIPE_PRICE_SCHOLAR_MONTHLY
   npx firebase apphosting:secrets:set STRIPE_PRICE_SCHOLAR_ANNUAL
   npx firebase apphosting:secrets:set STRIPE_PRICE_RESEARCHER_MONTHLY
   npx firebase apphosting:secrets:set STRIPE_PRICE_RESEARCHER_ANNUAL
   npx firebase apphosting:secrets:set DATALAB_API_KEY
   npx firebase apphosting:secrets:set ALIBABA_API_KEY
   ```
3. Push to `main` — Firebase App Hosting builds and deploys Next.js onto Cloud Run with automatic IAM/ADC credentials for Firestore, Auth, and Storage.
4. Smoke test:
   ```bash
   curl https://<your-domain>/api/v1/health
   ```
