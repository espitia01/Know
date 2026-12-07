"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import {
  applyBackgroundState,
  backgroundStorageKey,
  readBackgroundCache,
} from "@/lib/backgroundImage";

export function BackgroundImageProvider() {
  const { firebaseUser, loading } = useAuth();
  const { resolvedTheme } = useTheme();
  const userId = firebaseUser?.uid ?? null;

  useEffect(() => {
    if (loading) return;
    applyBackgroundState(readBackgroundCache(userId), resolvedTheme === "dark");
  }, [loading, userId, resolvedTheme]);

  useEffect(() => {
    if (loading || !userId) return;
    const key = backgroundStorageKey(userId);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return;
      applyBackgroundState(readBackgroundCache(userId), resolvedTheme === "dark");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [loading, userId, resolvedTheme]);

  return null;
}
