import { isTransientSmsFailure } from '../utils/admissionPerformance.ts';
import { sendAutomaticAdmissionSms } from './smsService.ts';

interface PendingJobTracker {
  activeCount: number;
  idleResolvers: Array<() => void>;
}

const tracker: PendingJobTracker = {
  activeCount: 0,
  idleResolvers: [],
};

// Prevents duplicate concurrent jobs for the exact same dedupe key in memory
const inFlightKeys = new Set<string>();

function onJobStart() {
  tracker.activeCount += 1;
}

function onJobEnd() {
  tracker.activeCount = Math.max(0, tracker.activeCount - 1);
  if (tracker.activeCount === 0 && tracker.idleResolvers.length > 0) {
    const resolvers = tracker.idleResolvers.splice(0, tracker.idleResolvers.length);
    for (const resolve of resolvers) resolve();
  }
}

/**
 * Resolves once all currently queued server-side background jobs have completed.
 * Used by integration tests and graceful shutdown hooks.
 */
export function waitForIdleBackgroundJobs(timeoutMs = 15_000): Promise<void> {
  if (tracker.activeCount === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(), timeoutMs);
    tracker.idleResolvers.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export function getBackgroundQueueStats() {
  return {
    activeJobs: tracker.activeCount,
    inFlightKeysCount: inFlightKeys.size,
  };
}

/**
 * Enqueues a generic server-side background task off the HTTP response critical path.
 * Survives even when the client closes the modal or disconnects immediately after HTTP 201.
 */
export function enqueueBackgroundTask(label: string, task: () => Promise<void>): void {
  onJobStart();
  setImmediate(() => {
    void (async () => {
      try {
        await task();
      } catch (err) {
        console.error(`[BackgroundQueue] Task "${label}" failed:`, err);
      } finally {
        onJobEnd();
      }
    })();
  });
}

/**
 * Reliable server-side background job for Automatic Admission SMS.
 * - Executes completely asynchronously after the student record is committed to PostgreSQL.
 * - Deduplicates both in-memory (`inFlightKeys`) and in PostgreSQL (`dedupeKey`).
 * - Safely retries transient network/5xx errors with exponential backoff (never retries permanent 4xx/config errors).
 */
export function enqueueAdmissionSmsJob(params: {
  student: {
    id: number;
    studentCode: string;
    studentName: string;
    className: string;
    parentMobile: string;
    preferredLanguage: string;
    callConsent: boolean;
  };
  stage?: 'received' | 'confirmed';
  retryDelaysMs?: number[];
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): { queued: boolean; dedupeKey: string } {
  const stage = params.stage || 'confirmed';
  const dedupeKey = `admission:${stage}:${params.student.studentCode.toUpperCase()}`;

  if (inFlightKeys.has(dedupeKey)) {
    return { queued: false, dedupeKey };
  }

  inFlightKeys.add(dedupeKey);
  onJobStart();

  const delays = params.retryDelaysMs ?? [2000, 6000];

  setImmediate(() => {
    void (async () => {
      try {
        for (let attemptIdx = 0; attemptIdx <= delays.length; attemptIdx += 1) {
          const result = await sendAutomaticAdmissionSms({
            student: params.student,
            stage,
            env: params.env,
            fetchImpl: params.fetchImpl,
          });

          if (result.skipped || result.reason === 'SENT') {
            return;
          }

          const errMsg = result.notification?.errorMessage;
          const canRetry = attemptIdx < delays.length && isTransientSmsFailure(errMsg);
          if (!canRetry) {
            return;
          }

          await new Promise((r) => setTimeout(r, delays[attemptIdx]));
        }
      } catch (err) {
        console.error(`[BackgroundQueue] Admission SMS job failed for ${params.student.studentCode}:`, err);
      } finally {
        inFlightKeys.delete(dedupeKey);
        onJobEnd();
      }
    })();
  });

  return { queued: true, dedupeKey };
}
