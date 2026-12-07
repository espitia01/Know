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
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  startGuestTrial: () => Promise<void>;
  upgradeGuestWithGoogle: () => Promise<void>;
  upgradeGuestWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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

  const signInWithGoogle = async () => {
    const { auth } = getFirebaseClient();
    await signInWithPopup(auth, new GoogleAuthProvider());
    await refreshMe();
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

  const upgradeGuestWithGoogle = async () => {
    const { auth } = getFirebaseClient();
    if (!auth.currentUser) {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } else if (auth.currentUser.isAnonymous) {
      await linkWithPopup(auth.currentUser, new GoogleAuthProvider());
      await auth.currentUser.getIdToken(true);
      await apiFetch("/api/v1/me/claim-trial", { method: "POST" });
    }
    await refreshMe();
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
