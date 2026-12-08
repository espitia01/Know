import { FieldValue } from "firebase-admin/firestore";
import { nanoid } from "nanoid";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ContentBlock, CitationRef } from "@/lib/server/ai/schemas";

export interface ThreadMessage {
  id: string;
  role: "user" | "assistant";
  text?: string;
  blocks?: ContentBlock[];
  citations?: CitationRef[];
  createdAt?: unknown;
}

export interface ThreadHistory {
  threadId: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}

const MAX_RECENT_MESSAGES = 8;

function flattenBlocksToText(blocks: ContentBlock[] | undefined, fallbackText?: string): string {
  if (!blocks || blocks.length === 0) return fallbackText || "";
  return blocks
    .map((b) => {
      switch (b.type) {
        case "prose":
        case "heading":
        case "quote":
          return b.text;
        case "math":
          return b.display ? `$$${b.tex}$$` : `$${b.tex}$`;
        case "code":
          return `\`\`\`${b.language}\n${b.code}\n\`\`\``;
        case "list":
          return b.items.map((item) => `- ${item}`).join("\n");
        case "callout":
          return `[${b.variant}: ${b.title}] ${b.text}`;
        case "citation":
          return `[${b.label}]`;
      }
    })
    .join("\n")
    .slice(0, 2400);
}

export async function ensureThread(params: {
  paperId: string;
  uid: string;
  threadId?: string;
  kind: "selection" | "qa" | "figure";
  title: string;
  anchor?: Record<string, unknown>;
}): Promise<ThreadHistory> {
  const db = getAdminDb();
  const threadsRef = db.collection("papers").doc(params.paperId).collection("threads");

  const safeThreadId =
    params.threadId && /^[a-zA-Z0-9_-]{3,64}$/.test(params.threadId)
      ? params.threadId
      : undefined;

  if (safeThreadId) {
    const docRef = threadsRef.doc(safeThreadId);
    const snap = await docRef.get();
    if (snap.exists && snap.data()?.uid === params.uid) {
      const msgSnap = await docRef
        .collection("messages")
        .orderBy("createdAt", "desc")
        .limit(MAX_RECENT_MESSAGES)
        .get();

      const messages = msgSnap.docs
        .reverse()
        .map((d) => {
          const m = d.data() as ThreadMessage;
          return {
            role: m.role,
            content:
              m.role === "user"
                ? m.text || ""
                : flattenBlocksToText(m.blocks, m.text),
          };
        })
        .filter((m) => m.content.trim().length > 0);

      return { threadId: safeThreadId, messages };
    }
  }

  const newId = `thr_${nanoid(12)}`;
  await threadsRef.doc(newId).set({
    uid: params.uid,
    kind: params.kind,
    title: params.title.slice(0, 140),
    anchor: params.anchor ?? null,
    messageCount: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return { threadId: newId, messages: [] };
}

export async function appendThreadTurn(params: {
  paperId: string;
  threadId: string;
  userText: string;
  assistantBlocks: ContentBlock[];
  citations: CitationRef[];
  title?: string;
  capability: string;
  model: string;
}): Promise<void> {
  const db = getAdminDb();
  const threadRef = db
    .collection("papers")
    .doc(params.paperId)
    .collection("threads")
    .doc(params.threadId);
  const messagesRef = threadRef.collection("messages");
  const now = Date.now();

  const batch = db.batch();
  batch.set(messagesRef.doc(`msg_${now}_u_${nanoid(5)}`), {
    role: "user",
    text: params.userText,
    createdAt: now,
  });
  batch.set(messagesRef.doc(`msg_${now + 1}_a_${nanoid(5)}`), {
    role: "assistant",
    title: params.title ?? null,
    blocks: params.assistantBlocks,
    citations: params.citations,
    capability: params.capability,
    model: params.model,
    createdAt: now + 1,
  });
  batch.update(threadRef, {
    messageCount: FieldValue.increment(2),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();
}
