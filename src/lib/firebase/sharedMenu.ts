"use client";

import { collection, onSnapshot, type DocumentData, type FirestoreError, type QuerySnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { FIRESTORE_QUOTA_RETRY_SECONDS, isFirestoreQuotaError } from "@/lib/firebase/errors";

type Snapshot = QuerySnapshot<DocumentData>;
type Listener = { next: (snapshot: Snapshot) => void; error: (error: FirestoreError) => void };
const listeners = new Set<Listener>();
let unsubscribe: (() => void) | null = null;
let lastServerSnapshot: Snapshot | null = null;
let failure: FirestoreError | null = null;
let retryAt = 0;
let cleanup: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
let awaitingServerConfirmation = false;

function stop() {
  generation++;
  unsubscribe?.();
  unsubscribe = null;
  lastServerSnapshot = null;
  awaitingServerConfirmation = false;
}

function start() {
  if (!listeners.size || unsubscribe || Date.now() < retryAt) return;
  failure = null;
  const attempt = ++generation;
  unsubscribe = onSnapshot(collection(db, "menuItems"), { includeMetadataChanges: true }, snapshot => {
    if (attempt !== generation) return;
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) { awaitingServerConfirmation = true; return; }
    // Metadata-only callbacks after the confirmed snapshot add no new menu data.
    if (lastServerSnapshot && !awaitingServerConfirmation && snapshot.docChanges().length === 0) return;
    awaitingServerConfirmation = false;
    lastServerSnapshot = snapshot;
    retryAt = 0;
    for (const listener of listeners) listener.next(snapshot);
  }, error => {
    if (attempt !== generation) return;
    failure = error;
    retryAt = Date.now() + (isFirestoreQuotaError(error) ? FIRESTORE_QUOTA_RETRY_SECONDS * 1000 : 30_000);
    stop();
    for (const listener of listeners) listener.error(error);
  });
}

export function subscribeToLiveMenu(next: Listener["next"], error: Listener["error"]) {
  if (cleanup) clearTimeout(cleanup);
  const listener = {next,error};
  listeners.add(listener);
  if (lastServerSnapshot) {
    const snapshot = lastServerSnapshot;
    queueMicrotask(() => { if (listeners.has(listener) && lastServerSnapshot === snapshot) listener.next(snapshot); });
  } else if (failure && Date.now() < retryAt) {
    const current = failure;
    queueMicrotask(() => { if (listeners.has(listener) && failure === current) listener.error(current); });
  }
  start();
  return () => {
    listeners.delete(listener);
    // Avoid tearing down and re-reading the entire menu during route transitions.
    if (!listeners.size) cleanup = setTimeout(() => { if (!listeners.size) stop(); }, 15_000);
  };
}

// Called by explicit Retry/visibility recovery, never opens a duplicate listener.
export function retryLiveMenu() { start(); }
