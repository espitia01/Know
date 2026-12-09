import { beforeAll, describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { getAdminDb } from "@/lib/firebase/admin";
import { processStripeWebhookEvent } from "@/lib/server/stripe";
import {
  enforceUserRateLimit,
  getDailyUsage,
  releaseQuota,
  reserveQuota,
} from "@/lib/server/quota";
import { runPaperIngestion } from "@/lib/server/ingest";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";

beforeAll(() => {
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
  process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  process.env.FIREBASE_AUTH_EMULATOR_HOST =
    process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  process.env.FIREBASE_STORAGE_EMULATOR_HOST =
    process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199";
  process.env.STRIPE_PRICE_SCHOLAR_MONTHLY = "price_scholar_m";
  process.env.STRIPE_PRICE_RESEARCHER_ANNUAL = "price_researcher_y";
});

describe("Stripe Webhook Lifecycle, Concurrency & Out-of-Order Safety (Firebase Emulator)", () => {
  it("handles checkout -> concurrent duplicate race -> upgrade -> payment failed -> payment recovered -> cancellation -> stale out-of-order rejection", async () => {
    const db = getAdminDb();
    const uid = `user_billing_${Date.now()}`;
    const customerId = `cus_${Date.now()}`;
    const baseTs = Math.floor(Date.now() / 1000);

    await db.collection("users").doc(uid).set({
      uid,
      email: "researcher@example.edu",
      tier: "free",
      stripeCustomerId: customerId,
    });

    // 1. Fire 5 CONCURRENT identical checkout.session.completed webhooks (Stripe retry storm)
    const checkoutEvent = {
      id: `evt_checkout_race_${Date.now()}`,
      created: baseTs + 10,
      type: "checkout.session.completed",
      data: {
        object: {
          customer: customerId,
          subscription: "sub_123",
          client_reference_id: uid,
          metadata: { firebaseUid: uid, tier: "scholar", interval: "month" },
        },
      },
    } as unknown as Stripe.Event;

    const raceResults = await Promise.all(
      Array.from({ length: 5 }, () => processStripeWebhookEvent(checkoutEvent))
    );
    expect(raceResults.filter((r) => !r.duplicate && r.handled)).toHaveLength(1);
    expect(raceResults.filter((r) => r.duplicate)).toHaveLength(4);

    let userData = (await db.collection("users").doc(uid).get()).data();
    expect(userData?.tier).toBe("scholar");
    expect(userData?.billingInterval).toBe("month");
    expect(userData?.subscriptionStatus).toBe("active");

    // 2. Upgrade to Researcher Annual via Customer Portal webhook
    const upgradeEvent = {
      id: `evt_upgrade_${Date.now()}`,
      created: baseTs + 20,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          current_period_end: 1900000000,
          metadata: { firebaseUid: uid },
          items: {
            data: [{ price: { id: "price_researcher_y", recurring: { interval: "year" } } }],
          },
        },
      },
    } as unknown as Stripe.Event;

    await processStripeWebhookEvent(upgradeEvent);
    userData = (await db.collection("users").doc(uid).get()).data();
    expect(userData?.tier).toBe("researcher");
    expect(userData?.billingInterval).toBe("year");
    expect(userData?.currentPeriodEnd).toBe(1900000000);

    // 3. Payment failed -> past_due, then invoice.payment_succeeded -> recovers to active
    await processStripeWebhookEvent({
      id: `evt_inv_fail_${Date.now()}`,
      created: baseTs + 25,
      type: "invoice.payment_failed",
      data: { object: { customer: customerId } },
    } as unknown as Stripe.Event);
    userData = (await db.collection("users").doc(uid).get()).data();
    expect(userData?.subscriptionStatus).toBe("past_due");

    await processStripeWebhookEvent({
      id: `evt_inv_ok_${Date.now()}`,
      created: baseTs + 26,
      type: "invoice.payment_succeeded",
      data: { object: { customer: customerId } },
    } as unknown as Stripe.Event);
    userData = (await db.collection("users").doc(uid).get()).data();
    expect(userData?.subscriptionStatus).toBe("active");

    // 4. Subscription deleted -> downgrade back to free
    const deleteEvent = {
      id: `evt_delete_${Date.now()}`,
      created: baseTs + 40,
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_123",
          customer: customerId,
          status: "canceled",
          metadata: { firebaseUid: uid },
        },
      },
    } as unknown as Stripe.Event;

    await processStripeWebhookEvent(deleteEvent);
    userData = (await db.collection("users").doc(uid).get()).data();
    expect(userData?.tier).toBe("free");
    expect(userData?.subscriptionStatus).toBe("canceled");
    expect(userData?.stripeSubscriptionId).toBeNull();

    // 5. Out-of-order delayed event (created earlier than deletion!) MUST NOT resurrect subscription
    const staleEvent = {
      id: `evt_stale_${Date.now()}`,
      created: baseTs + 30,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          metadata: { firebaseUid: uid },
          items: {
            data: [{ price: { id: "price_researcher_y", recurring: { interval: "year" } } }],
          },
        },
      },
    } as unknown as Stripe.Event;

    const staleRes = await processStripeWebhookEvent(staleEvent);
    expect(staleRes.staleSkipped).toBe(true);
    userData = (await db.collection("users").doc(uid).get()).data();
    expect(userData?.tier).toBe("free");
    expect(userData?.subscriptionStatus).toBe("canceled");
  });
});

describe("Atomic Quota Reservation & Rate-Limit Concurrency (Firebase Emulator)", () => {
  it("enforces exact cap under parallel burst traffic and refunds on releaseQuota", async () => {
    const uid = `user_quota_${Date.now()}`;
    const dateKey = "2026-12-07";

    // Trial tier has a hard cap of 5 fast calls/day. Fire 12 parallel requests.
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () =>
        reserveQuota({
          uid,
          tier: "trial",
          capability: "fast",
          feature: "qa",
          dateKey,
        })
      )
    );

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(succeeded).toHaveLength(5);
    expect(rejected).toHaveLength(7);

    let usage = await getDailyUsage(uid, dateKey);
    expect(usage.totalCalls).toBe(5);
    expect(usage.fastCalls).toBe(5);

    // Refund 1 reservation (simulating upstream LLM error)
    const firstReservation = (
      succeeded[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof reserveQuota>>>
    ).value;
    await releaseQuota(firstReservation);

    usage = await getDailyUsage(uid, dateKey);
    expect(usage.totalCalls).toBe(4);
    expect(usage.fastCalls).toBe(4);
  });

  it("enforces exact per-user rate limit under 15 parallel requests", async () => {
    const uid = `user_rl_${Date.now()}`;
    const results = await Promise.allSettled(
      Array.from({ length: 15 }, () =>
        enforceUserRateLimit({
          uid,
          bucket: "test_checkout",
          maxPerWindow: 6,
          windowMs: 60_000,
        })
      )
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(6);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(9);
  });
});

describe("Paper Ingestion Pipeline & AST Hydration (Firebase Emulator)", () => {
  it("persists PaperAST, cropped figure PNG, and section chunks to Storage + Firestore", async () => {
    const db = getAdminDb();
    const uid = `user_ingest_${Date.now()}`;
    const paperId = `pap_test_${Date.now()}`;
    const pdfPath = `users/${uid}/papers/${paperId}/source.pdf`;

    await db.collection("papers").doc(paperId).set({
      uid,
      isTrial: false,
      expiresAt: null,
      title: "Mock Paper",
      authors: [],
      venue: null,
      year: null,
      doi: null,
      abstract: null,
      bibtex: "",
      pageCount: 2,
      tokenCount: 0,
      status: "queued",
      statusMessage: "Queued",
      error: null,
      pdfStoragePath: pdfPath,
      astStoragePath: null,
      markdownStoragePath: null,
      tags: [],
      folder: null,
      readingState: { mode: "markdown", page: 1, scrollRatio: 0 },
      stats: { sectionCount: 0, figureCount: 0, equationCount: 0, tableCount: 0 },
    });

    await runPaperIngestion({
      paperId,
      uid,
      pdfStoragePath: pdfPath,
      fallbackTitle: "Mock Paper",
      skipEnrichment: true,
      skipEmbeddings: true,
      overrideDatalabOutput: {
        page_count: 3,
        markdown: `# Quantum Error Correction Primer\n\n## 1 Stabilizers\n\n$$H = -\\sum_i S_i \\tag{1}$$\n\n![Lattice](lat.png)\nFigure 1: Surface code lattice.\n`,
        images: {
          "lat.png":
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        },
      },
    });

    const paper = await loadOwnedPaper(paperId, uid);
    expect(paper.status).toBe("ready");
    expect(paper.title).toBe("Quantum Error Correction Primer");
    expect(paper.stats.equationCount).toBe(1);
    expect(paper.stats.figureCount).toBe(1);

    const ast = await loadPaperAst(paper);
    expect(ast.equations[0].label).toBe("Eq. (1)");
    expect(ast.figures[0].storagePath).toContain("figures/fig-1.png");

    const chunksSnap = await db.collection("papers").doc(paperId).collection("chunks").get();
    expect(chunksSnap.size).toBeGreaterThan(0);
  });
});
