"use client";

import { useState } from "react";
import { CloudDownload, Loader2 } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/client/api";

interface GoogleDriveImportButtonProps {
  onImported: (paperId: string) => void;
  onError: (msg: string) => void;
}

declare global {
  interface Window {
    gapi?: {
      load: (name: string, cb: () => void) => void;
    };
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: () => void };
        };
      };
      picker?: {
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setDeveloperKey: (key: string) => unknown;
          setCallback: (cb: (data: {
            action?: string;
            docs?: Array<{ id?: string; name?: string }>;
          }) => void) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
        DocsView: new () => {
          setMimeTypes: (mime: string) => unknown;
        };
        Action: { PICKED: string };
      };
    };
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed loading ${src}`));
    document.head.appendChild(s);
  });
}

export function GoogleDriveImportButton({
  onImported,
  onError,
}: GoogleDriveImportButtonProps) {
  const [busy, setBusy] = useState(false);

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID;
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_API_KEY;

  if (!clientId || !apiKey) {
    return null;
  }

  const openPicker = async () => {
    setBusy(true);
    try {
      await Promise.all([
        loadScript("https://apis.google.com/js/api.js"),
        loadScript("https://accounts.google.com/gsi/client"),
      ]);

      await new Promise<void>((resolve) => {
        window.gapi?.load("picker", () => resolve());
      });

      const tokenClient = window.google?.accounts?.oauth2?.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.readonly",
        callback: (tokenResp) => {
          if (tokenResp.error || !tokenResp.access_token) {
            setBusy(false);
            onError("Google Drive authorization was canceled.");
            return;
          }
          const accessToken = tokenResp.access_token;
          const pickerNs = window.google?.picker;
          if (!pickerNs) {
            setBusy(false);
            onError("Google Picker failed to load.");
            return;
          }

          const view = new pickerNs.DocsView().setMimeTypes("application/pdf");
          const builder = new pickerNs.PickerBuilder();
          builder.addView(view);
          builder.setOAuthToken(accessToken);
          builder.setDeveloperKey(apiKey);
          builder.setCallback(async (data) => {
            if (data.action !== pickerNs.Action.PICKED || !data.docs?.[0]?.id) {
              setBusy(false);
              return;
            }
            const picked = data.docs[0];
            try {
              const res = await apiFetch<{ paperId: string }>("/api/v1/papers/import-drive", {
                method: "POST",
                body: JSON.stringify({
                  fileId: picked.id,
                  accessToken,
                  filename: picked.name || "Google Drive Paper.pdf",
                }),
              });
              onImported(res.paperId);
            } catch (err) {
              onError(
                err instanceof ClientApiError
                  ? err.message
                  : "Failed to import PDF from Google Drive."
              );
            } finally {
              setBusy(false);
            }
          });
          builder.build().setVisible(true);
        },
      });

      tokenClient?.requestAccessToken();
    } catch (err) {
      setBusy(false);
      onError(err instanceof Error ? err.message : "Could not open Google Drive Picker.");
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void openPicker()}
      className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <CloudDownload className="h-4 w-4" />
      )}
      Import from Drive
    </button>
  );
}
