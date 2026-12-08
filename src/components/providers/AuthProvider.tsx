"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch } from "@/lib/client/api";
import type { BillingInterval, EffectiveTier, PlanTier, TierDefinition } from "@/lib/billing/tiers";
import type { UserPreferences } from "@/lib/server/auth";

const GWS_TOKEN_KEY = "know-gws-drive-token:v1";
const GWS_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

export function saveGoogleWorkspaceToken(accessToken: string): void {
  try {
    const payload = JSON.stringify({
      token: accessToken,
      expiresAt: Date.now() + 50 * 60 * 1000,
    });
    window.sessionStorage.setItem(GWS_TOKEN_KEY, payload);
  } catch {
    // ignore storage errors
  }
}

export function getCachedGoogleWorkspaceToken(): string | null {
  try {
    const raw = window.sessionStorage.getItem(GWS_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number };
    if (parsed.token && typeof parsed.expiresAt === "number" && parsed.expiresAt > Date.now()) {
      return parsed.token;
    }
    window.sessionStorage.removeItem(GWS_TOKEN_KEY);
    return null;
  } catch {
    return null;
  }
}

export function clearGoogleWorkspaceToken(): void {
  try {
    window.sessionStorage.removeItem(GWS_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export interface MePayload {
  user: {
    uid: string;
    email: string | null;
    displayName: string | null;
    isAnonymous: boolean;
    tier: EffectiveTier;
    planTier: PlanTier;
    billingInterval: BillingInterval | null;
    subscriptionStatus: string | null;
    currentPeriodEnd: number | null;
    cancelAtPeriodEnd: boolean;
    hasBillingAccount: boolean;
    preferences: UserPreferences;
  };
  limits: TierDefinition;
  usage: {
    date: string;
    totalCalls: number;
    fastCalls: number;
    balancedCalls: number;
    deepCalls: number;
    paperCount: number;
  };
}

interface AuthContextValue {
  firebaseUser: User | null;
  me: MePayload | null;
  loading: boolean;
  refreshMe: () => Promise<void>;
  signInWithGoogle: (opts?: { includeWorkspaceDrive?: boolean }) => Promise<string | null>;
  connectGoogleWorkspace: () => Promise<string>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  startGuestTrial: () => Promise<void>;
  upgradeGuestWithGoogle: (opts?: { includeWorkspaceDrive?: boolean }) => Promise<string | null>;
  upgradeGuestWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function buildGoogleProvider(includeWorkspaceDrive: boolean): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  if (includeWorkspaceDrive) {
    provider.addScope(GWS_SCOPE);
  }
  return provider;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [me, setMe] = useState<MePayload | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const { auth } = getFirebaseClient();
    if (!auth.currentUser) {
      setMe(null);
      return;
    }
    try {
      const data = await apiFetch<MePayload>("/api/v1/me");
      setMe(data);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    const { auth } = getFirebaseClient();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await refreshMe();
      } else {
        setMe(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshMe]);

  const signInWithGoogle = async (opts?: { includeWorkspaceDrive?: boolean }) => {
    const { auth } = getFirebaseClient();
    const includeDrive = Boolean(opts?.includeWorkspaceDrive);
    const result = await signInWithPopup(auth, buildGoogleProvider(includeDrive));
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (includeDrive && cred?.accessToken) {
      saveGoogleWorkspaceToken(cred.accessToken);
    }
    await refreshMe();
    return cred?.accessToken ?? null;
  };

  const connectGoogleWorkspace = async (): Promise<string> => {
    const { auth } = getFirebaseClient();
    const provider = buildGoogleProvider(true);
    const current = auth.currentUser;
    let result;
    if (current && !current.isAnonymous && current.providerData.some((p) => p.providerId === "google.com")) {
      result = await reauthenticateWithPopup(current, provider);
    } else if (current && current.isAnonymous) {
      result = await linkWithPopup(current, provider);
      await current.getIdToken(true);
      await apiFetch("/api/v1/me/claim-trial", { method: "POST" });
      await refreshMe();
    } else {
      result = await signInWithPopup(auth, provider);
      await refreshMe();
    }
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (!cred?.accessToken) {
      throw new Error("Could not obtain Google Workspace access token. Please allow Drive read access.");
    }
    saveGoogleWorkspaceToken(cred.accessToken);
    return cred.accessToken;
  };

  const signInWithEmail = async (email: string, password: string) => {
    const { auth } = getFirebaseClient();
    await signInWithEmailAndPassword(auth, email, password);
    await refreshMe();
  };

  const signUpWithEmail = async (email: string, password: string) => {
    const { auth } = getFirebaseClient();
    await createUserWithEmailAndPassword(auth, email, password);
    await refreshMe();
  };

  const startGuestTrial = async () => {
    const { auth } = getFirebaseClient();
    if (!auth.currentUser) {
      await signInAnonymously(auth);
    }
    await refreshMe();
  };

  const upgradeGuestWithGoogle = async (opts?: { includeWorkspaceDrive?: boolean }) => {
    const { auth } = getFirebaseClient();
    const includeDrive = Boolean(opts?.includeWorkspaceDrive);
    const provider = buildGoogleProvider(includeDrive);
    let accessToken: string | null = null;
    if (!auth.currentUser) {
      const res = await signInWithPopup(auth, provider);
      accessToken = GoogleAuthProvider.credentialFromResult(res)?.accessToken ?? null;
    } else if (auth.currentUser.isAnonymous) {
      const res = await linkWithPopup(auth.currentUser, provider);
      accessToken = GoogleAuthProvider.credentialFromResult(res)?.accessToken ?? null;
      await auth.currentUser.getIdToken(true);
      await apiFetch("/api/v1/me/claim-trial", { method: "POST" });
    }
    if (includeDrive && accessToken) {
      saveGoogleWorkspaceToken(accessToken);
    }
    await refreshMe();
    return accessToken;
  };

  const upgradeGuestWithEmail = async (email: string, password: string) => {
    const { auth } = getFirebaseClient();
    if (!auth.currentUser) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else if (auth.currentUser.isAnonymous) {
      const cred = EmailAuthProvider.credential(email, password);
      await linkWithCredential(auth.currentUser, cred);
      await auth.currentUser.getIdToken(true);
      await apiFetch("/api/v1/me/claim-trial", { method: "POST" });
    }
    await refreshMe();
  };

  const signOut = async () => {
    const { auth } = getFirebaseClient();
    clearGoogleWorkspaceToken();
    await firebaseSignOut(auth);
    setMe(null);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        me,
        loading,
        refreshMe,
        signInWithGoogle,
        connectGoogleWorkspace,
        signInWithEmail,
        signUpWithEmail,
        startGuestTrial,
        upgradeGuestWithGoogle,
        upgradeGuestWithEmail,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
