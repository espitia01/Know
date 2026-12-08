"use client";

import { useCallback, useEffect, useState } from "react";
import { Tooltip } from "@/components/ui/Tooltip";

interface FullscreenToggleProps {
  className?: string;
  onChange?: (isFullscreen: boolean) => void;
}

export function FullscreenToggle({ className = "", onChange }: FullscreenToggleProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => {
      const active = !!document.fullscreenElement;
      setIsFullscreen(active);
      onChange?.(active);
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [onChange]);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const label = isFullscreen ? "Exit fullscreen (Esc)" : "Enter fullscreen";

  return (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={toggle}
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/50 bg-background text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground ring-focus ${className}`}
        aria-label={label}
        aria-pressed={isFullscreen}
      >
        {isFullscreen ? (
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M15 9V4.5M15 9h4.5M9 15v4.5M9 15H4.5M15 15v4.5M15 15h4.5" />
          </svg>
        ) : (
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 8.25V4.5h3.75M19.5 8.25V4.5h-3.75M4.5 15.75v3.75h3.75M19.5 15.75v3.75h-3.75" />
          </svg>
        )}
      </button>
    </Tooltip>
  );
}
