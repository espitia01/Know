#!/usr/bin/env bash
set -euo pipefail

# Local end-to-end Stripe billing smoke test using Stripe CLI.
# Prerequisites:
#   1. Firebase Emulators running: npm run emulators
#   2. Next.js dev server running: npm run dev
#   3. Stripe CLI logged in: stripe login
#   4. In another terminal:
#      stripe listen --forward-to http://localhost:3000/api/v1/webhooks/stripe
#      (Copy the printed whsec_... into .env.local as STRIPE_WEBHOOK_SECRET)

if ! command -v stripe >/dev/null 2>&1; then
  echo "Error: Stripe CLI is not installed. See https://docs.stripe.com/stripe-cli"
  exit 1
fi

echo "==> Triggering checkout.session.completed..."
stripe trigger checkout.session.completed

echo "==> Triggering customer.subscription.updated..."
stripe trigger customer.subscription.updated

echo "==> Triggering invoice.payment_failed..."
stripe trigger invoice.payment_failed

echo "==> Triggering customer.subscription.deleted..."
stripe trigger customer.subscription.deleted

echo "==> Done! Inspect Firestore Emulator UI at http://127.0.0.1:4000/firestore"
