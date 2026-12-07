"use client";

import { getFirebaseClient, getOptionalAppCheckToken } from "@/lib/firebase/client";

export class ClientApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code = "api_error",
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ClientApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function buildAuthHeaders(extra?: HeadersInit): Promise<Headers> {
  const headers = new Headers(extra);
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.set("Authorization", `Bearer ${token}`);
  }
  const appCheck = await getOptionalAppCheckToken();
  if (appCheck) {
    headers.set("X-Firebase-AppCheck", appCheck);
  }
  return headers;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = await buildAuthHeaders(init.headers);
  if (init.body && !headers.has("Content-Type") && typeof init.body === "string") {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = (payload as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }).error;
    throw new ClientApiError(
      errObj?.message || `Request failed (${res.status})`,
      res.status,
      errObj?.code || "request_failed",
      errObj?.details
    );
  }
  return payload as T;
}

export interface SseStreamCallbacks<TPartial, TFinal> {
  onMeta?: (meta: Record<string, unknown>) => void;
  onPartial?: (partial: TPartial) => void;
  onFinal?: (finalEvent: { output: TFinal; model: string; [key: string]: unknown }) => void;
  onError?: (err: { code: string; message: string }) => void;
  signal?: AbortSignal;
}

export async function apiStream<TPartial, TFinal>(
  path: string,
  body: unknown,
  callbacks: SseStreamCallbacks<TPartial, TFinal>
): Promise<void> {
  const headers = await buildAuthHeaders({ "Content-Type": "application/json" });
  const res = await fetch(path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: callbacks.signal,
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const errObj = (payload as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }).error;
    throw new ClientApiError(
      errObj?.message || `Stream request failed (${res.status})`,
      res.status,
      errObj?.code || "stream_failed",
      errObj?.details
    );
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new ClientApiError("Empty stream body", 500, "empty_stream");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const rawEvent = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);
      if (!rawEvent) continue;

      let eventType = "message";
      const dataLines: string[] = [];
      for (const line of rawEvent.split("\n")) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) continue;

      try {
        const parsed = JSON.parse(dataLines.join("\n"));
        if (eventType === "meta") callbacks.onMeta?.(parsed);
        else if (eventType === "partial") callbacks.onPartial?.(parsed as TPartial);
        else if (eventType === "final") callbacks.onFinal?.(parsed);
        else if (eventType === "error") callbacks.onError?.(parsed);
      } catch {
        // Ignore malformed SSE chunks
      }
    }
  }
}
