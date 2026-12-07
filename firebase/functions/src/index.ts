import { initializeApp, getApps } from "firebase-admin/app";
import { onPaperQueued } from "./ingestPaper";
import { cleanupExpiredTrials } from "./cleanupTrials";

if (getApps().length === 0) {
  initializeApp();
}

export { onPaperQueued, cleanupExpiredTrials };
