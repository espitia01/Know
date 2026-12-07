"use client";

import { useState } from "react";
import { Calculator, Eye, HelpCircle, Lock } from "lucide-react";
import { apiStream, ClientApiError } from "@/lib/client/api";
import { hasFeature, type Capability, type EffectiveTier } from "@/lib/billing/tiers";
import type { PaperAST } from "@/lib/paper/schema";
import type { CitationRef, DerivationExercise } from "@/lib/server/ai/schemas";
import { RichContent } from "@/components/analysis/RichContent";

interface PracticePanelProps {
  paperId: string;
  ast: PaperAST;
  tier: EffectiveTier;
  capability: Capability;
  initialExercise?: DerivationExercise | null;
  onNavigateCitation: (citation: CitationRef) => void;
  onRefreshUsage: () => Promise<void>;
}

export function PracticePanel({
  paperId,
  ast,
  tier,
  capability,
  initialExercise,
  onNavigateCitation,
  onRefreshUsage,
}: PracticePanelProps) {
  const [difficulty, setDifficulty] = useState<"guided" | "standard" | "rigorous">("standard");
  const [equationId, setEquationId] = useState<string>(ast.equations[0]?.id ?? "");
  const [topic, setTopic] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [exercise, setExercise] = useState<Partial<DerivationExercise> | null>(
    initialExercise ?? null
  );
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [revealedSolutions, setRevealedSolutions] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const unlocked = hasFeature(tier, "derivation");

  const generateExercise = async () => {
    setStreaming(true);
    setError(null);
    setRevealedHints({});
    setRevealedSolutions({});
    setExercise({});
    try {
      await apiStream<Partial<DerivationExercise>, DerivationExercise>(
        `/api/v1/papers/${paperId}/stream/exercise`,
        {
          difficulty,
          equationId: equationId || undefined,
          topic: topic.trim() || undefined,
          capability: capability === "fast" ? "balanced" : capability,
        },
        {
          onPartial: (p) => setExercise(p),
          onFinal: (f) => setExercise(f.output),
          onError: (err) => setError(err.message),
        }
      );
      await onRefreshUsage();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Could not generate exercise.");
    } finally {
      setStreaming(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
        <Lock className="mb-1.5 h-4 w-4" />
        Interactive Derivation Exercises are available on Scholar and Researcher plans.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Calculator className="h-4 w-4" /> Derivation Practice
          </h3>
          <div className="inline-flex rounded-md border border-border bg-muted/50 p-0.5">
            {(["guided", "standard", "rigorous"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setDifficulty(lvl)}
                className={`rounded px-2 py-0.5 capitalize ${
                  difficulty === lvl ? "bg-surface font-medium text-foreground" : "text-muted-foreground"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {ast.equations.length > 0 && (
          <select
            value={equationId}
            onChange={(e) => setEquationId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
          >
            <option value="">Auto-pick key equation</option>
            {ast.equations.slice(0, 20).map((eq) => (
              <option key={eq.id} value={eq.id}>
                {eq.label} (p.{eq.page})
              </option>
            ))}
          </select>
        )}

        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Optional custom focus (e.g., derive the ELBO gradient)…"
          className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-ring"
        />

        <button
          type="button"
          disabled={streaming}
          onClick={() => void generateExercise()}
          className="w-full rounded-lg bg-primary py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
        >
          {streaming ? "Building derivation steps…" : "Generate Interactive Exercise"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {exercise && (exercise.title || exercise.goal) && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-4">
            <h4 className="text-sm font-semibold">{exercise.title}</h4>
            {exercise.goal && <p className="mt-1 text-xs text-muted-foreground">{exercise.goal}</p>}
            {exercise.startingPoint && (
              <div className="mt-3 border-t border-border pt-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Starting Point
                </div>
                <RichContent
                  blocks={exercise.startingPoint}
                  onNavigateCitation={onNavigateCitation}
                />
              </div>
            )}
          </div>

          {exercise.steps?.map((step, idx) => {
            if (!step) return null;
            const n = step.stepNumber ?? idx + 1;
            const showHint = Boolean(revealedHints[n]);
            const showSol = Boolean(revealedSolutions[n]);
            return (
              <div key={n} className="space-y-2.5 rounded-xl border border-border bg-surface p-4 text-xs">
                <div className="font-semibold">
                  Step {n}: <span className="font-normal text-foreground">{step.prompt}</span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRevealedHints((p) => ({ ...p, [n]: !p[n] }))}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] hover:bg-accent"
                  >
                    <HelpCircle className="h-3 w-3" />
                    {showHint ? "Hide Hint" : "Show Hint"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealedSolutions((p) => ({ ...p, [n]: !p[n] }))}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium hover:bg-accent"
                  >
                    <Eye className="h-3 w-3" />
                    {showSol ? "Hide Solution" : "Reveal Solution"}
                  </button>
                </div>

                {showHint && step.hint && (
                  <div className="rounded-lg border border-border bg-muted/40 p-2.5 text-muted-foreground">
                    <strong>Hint:</strong> {step.hint}
                  </div>
                )}

                {showSol && step.solutionBlocks && (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <RichContent
                      blocks={step.solutionBlocks}
                      onNavigateCitation={onNavigateCitation}
                    />
                  </div>
                )}
              </div>
            );
          })}

          {exercise.takeaway && (
            <div className="rounded-xl border border-success/30 bg-success/5 p-3.5 text-xs">
              <strong>Takeaway:</strong> {exercise.takeaway}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
