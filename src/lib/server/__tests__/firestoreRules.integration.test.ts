import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rules = fs.readFileSync(
    path.resolve(process.cwd(), "firebase/firestore.rules"),
    "utf8"
  );
  testEnv = await initializeTestEnvironment({
    projectId: "demo-know-rules",
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/alice"), { uid: "alice", tier: "free" });
    await setDoc(doc(db, "users/alice/usage/2026-12-07"), { totalCalls: 2 });
    await setDoc(doc(db, "papers/pap_alice"), {
      uid: "alice",
      title: "Alice Paper",
      status: "ready",
    });
    await setDoc(doc(db, "workspaces/ws_alice"), {
      uid: "alice",
      name: "Diffusion Review",
      paperIds: ["pap_alice"],
    });
    await setDoc(doc(db, "stripeEvents/evt_1"), { type: "checkout.session.completed" });
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

describe("Firestore Security Rules", () => {
  it("allows owners to read their own profile, usage, papers, and workspaces", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(getDoc(doc(aliceDb, "users/alice")));
    await assertSucceeds(getDoc(doc(aliceDb, "users/alice/usage/2026-12-07")));
    await assertSucceeds(getDoc(doc(aliceDb, "papers/pap_alice")));
    await assertSucceeds(getDoc(doc(aliceDb, "workspaces/ws_alice")));
  });

  it("blocks cross-user reads and unauthenticated access", async () => {
    const bobDb = testEnv.authenticatedContext("bob").firestore();
    const anonDb = testEnv.unauthenticatedContext().firestore();

    await assertFails(getDoc(doc(bobDb, "users/alice")));
    await assertFails(getDoc(doc(bobDb, "papers/pap_alice")));
    await assertFails(getDoc(doc(bobDb, "workspaces/ws_alice")));
    await assertFails(getDoc(doc(anonDb, "papers/pap_alice")));
    await assertFails(getDoc(doc(bobDb, "stripeEvents/evt_1")));
  });

  it("blocks clients from self-upgrading tier, forging quotas, or tampering with paper/workspace docs", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").firestore();

    await assertFails(updateDoc(doc(aliceDb, "users/alice"), { tier: "researcher" }));
    await assertFails(
      setDoc(doc(aliceDb, "users/alice/usage/2026-12-07"), { totalCalls: 0 })
    );
    await assertFails(updateDoc(doc(aliceDb, "papers/pap_alice"), { status: "ready" }));
    await assertFails(updateDoc(doc(aliceDb, "workspaces/ws_alice"), { name: "Hacked" }));
    await assertFails(setDoc(doc(aliceDb, "stripeEvents/evt_forged"), { type: "fake" }));
  });
});
