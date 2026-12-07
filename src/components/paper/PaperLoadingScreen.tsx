"use client";

import { OwlSpinner } from "@/components/ui/OwlSpinner";

interface PaperLoadingScreenProps {
  title?: string;
  subtitle?: string;
  detail?: string;
}

export function PaperLoadingScreen({
  title = "Opening paper",
  subtitle = "Loading PDF and analysis…",
  detail,
}: PaperLoadingScreenProps) {
  return (
    <div className="flex flex-1 items-center justify-center bg-background px-6 py-16 text-foreground">
      <div className="mx-auto w-full max-w-sm text-center">
        <div className="mx-auto mb-5 text-foreground/75">
          <OwlSpinner size={28} label={title} />
        </div>
        <p className="text-sm font-medium tracking-tight text-foreground">{title}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
        {detail ? (
          <p className="mt-1 text-[11px] text-muted-foreground/80">{detail}</p>
        ) : null}
      </div>
    </div>
  );
}
