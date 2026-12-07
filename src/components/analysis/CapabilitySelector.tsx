"use client";

import { Lock } from "lucide-react";
import { isCapabilityAllowed, type Capability, type EffectiveTier } from "@/lib/billing/tiers";

interface CapabilitySelectorProps {
  tier: EffectiveTier;
  value: Capability;
  onChange: (next: Capability) => void;
}

const OPTIONS: Array<{ id: Capability; label: string }> = [
  { id: "fast", label: "Fast" },
  { id: "balanced", label: "Balanced" },
  { id: "deep", label: "Deep" },
];

export function CapabilitySelector({ tier, value, onChange }: CapabilitySelectorProps) {
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
      {OPTIONS.map((opt) => {
        const allowed = isCapabilityAllowed(tier, opt.id);
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={!allowed}
            onClick={() => allowed && onChange(opt.id)}
            title={allowed ? `Use ${opt.label} reasoning` : `Upgrade plan to unlock ${opt.label}`}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
              active
                ? "bg-surface text-foreground shadow-2xs"
                : allowed
                  ? "text-muted-foreground hover:text-foreground"
                  : "cursor-not-allowed text-muted-foreground/50"
            }`}
          >
            {opt.label}
            {!allowed && <Lock className="h-3 w-3" />}
          </button>
        );
      })}
    </div>
  );
}
