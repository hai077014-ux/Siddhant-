import crypto from 'node:crypto';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { cloudStorageFiles, cloudStorageQuota } from '../db/schema.ts';
import { firebaseServerConfig } from '../lib/firebase-admin.ts';
import {
  MAX_CLOUD_STORAGE_BYTES,
  RESERVATION_TTL_MS,
  STORAGE_LIMIT_REACHED_MESSAGE,
  buildCloudStoragePath,
  computeStorageSummary,
  validateFileForUpload,
  type CloudStorageSummaryStats,
} from '../utils/cloudStorage.ts';
import { logAudit } from './services.ts';

export class CloudStorageError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function generateCloudFileId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(6).toString('hex');
  return `cf_${datePart}_${rand}`;
}

function isValidSafeDownloadUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function ensureAndLockQuotaRow(tx: any) {
  await tx
    .insert(cloudStorageQuota)
    .values({
      id: 1,
      maxBytes: MAX_CLOUD_STORAGE_BYTES,
      usedBytes: 0,
      reservedBytes: 0,
    })
    .onConflictDoNothing({ target: cloudStorageQuota.id });

  // Acquire exclusive row lock on quota singleton (id=1) so simultaneous uploads
  // across multiple users strictly serialize quota checks and never exceed 10GB.
  await tx.execute(sql`SELECT id FROM cloud_storage_quota WHERE id = 1 FOR UPDATE`);

  // Release any expired stale reservations (> 15 min) that never completed upload
  const cutoff = new Date(Date.now() - RESERVATION_TTL_MS);
  await tx
    .update(cloudStorageFiles)
    .set({ status: 'aborted' })
    .where(and(eq(cloudStorageFiles.status, 'reserved'), lt(cloudStorageFiles.createdAt, cutoff)));
}

async function recalculateAndPersistQuota(tx: any): Promise<CloudStorageSummaryStats> {
  const activeRows = await tx
    .select({
      fileId: cloudStorageFiles.fileId,
      sizeBytes: cloudStorageFiles.sizeBytes,
      status: cloudStorageFiles.status,
    })
    .from(cloudStorageFiles)
    .where(sql`${cloudStorageFiles.status} IN ('committed', 'reserved')`);

  const committedFiles: Array<{ fileId: string; sizeBytes: number }> = [];
  let activeReservedBytes = 0;

  for (const row of activeRows) {
    const size = Number(row.sizeBytes) || 0;
    if (row.status === 'committed') {
      committedFiles.push({ fileId: row.fileId, sizeBytes: size });
    } else if (row.status === 'reserved') {
      activeReservedBytes += Math.max(0, size);
    }
  }

  const summary = computeStorageSummary({
    committedFiles,
    activeReservedBytes,
    maxCapacityBytes: MAX_CLOUD_STORAGE_BYTES,
  });

  await tx
    .update(cloudStorageQuota)
    .set({
      maxBytes: MAX_CLOUD_STORAGE_BYTES,
      usedBytes: summary.usedBytes,
      reservedBytes: summary.reservedBytes,
      updatedAt: new Date(),
    })
    .where(eq(cloudStorageQuota.id, 1));

  return summary;
}

export async function getCloudStorageSummaryAndFiles() {
  return db.transaction(async (tx) => {
    await ensureAndLockQuotaRow(tx);
    const summary = await recalculateAndPersistQuota(tx);

    const files = await tx
      .select()
      .from(cloudStorageFiles)
      .where(eq(cloudStorageFiles.status, 'committed'))
      .orderBy(desc(cloudStorageFiles.createdAt));

    return {
      summary,
      files: files.map((f) => ({
        id: f.id,
        fileId: f.fileId,
        fileName: f.fileName,
        mimeType: f.mimeType,
        category: f.category as 'image' | 'pdf' | 'document',
        sizeBytes: Number(f.sizeBytes),
        storagePath: f.storagePath,
        downloadUrl: f.downloadUrl,
        storageProvider: f.storageProvider,
        status: f.status as 'reserved' | 'committed' | 'deleted' | 'aborted',
        uploadedByUid: f.uploadedByUid,
        uploadedByEmail: f.uploadedByEmail,
        uploadedByName: f.uploadedByName,
        uploadedByRole: f.uploadedByRole,
        visibility: f.visibility as 'private' | 'authorized',
        firestoreSynced: f.firestoreSynced,
        createdAt: f.createdAt.toISOString(),
        committedAt: f.committedAt ? f.committedAt.toISOString() : null,
      })),
      firebase: firebaseServerConfig,
    };
  });
}

export async function reserveCloudStorageSlotTx(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByUid: string;
  uploadedByEmail: string;
  uploadedByName: string;
  uploadedByRole: string;
  visibility?: 'private' | 'authorized';
}) {
  return db.transaction(async (tx) => {
    await ensureAndLockQuotaRow(tx);
    const currentSummary = await recalculateAndPersistQuota(tx);

    const validation = validateFileForUpload({
      fileName: params.fileName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      currentEffectiveUsedBytes: currentSummary.effectiveUsedBytes,
      maxCapacityBytes: MAX_CLOUD_STORAGE_BYTES,
    });

    if (!validation.ok || !validation.sanitizedFileName || !validation.category || !validation.normalizedMimeType) {
      const status = validation.code === 'STORAGE_LIMIT_REACHED' ? 400 : 400;
      throw new CloudStorageError(
        status,
        validation.code || 'VALIDATION_FAILED',
        validation.error || STORAGE_LIMIT_REACHED_MESSAGE
      );
    }

    const fileId = generateCloudFileId();
    const storagePath = buildCloudStoragePath(fileId, validation.sanitizedFileName);

    await tx.insert(cloudStorageFiles).values({
      fileId,
      fileName: validation.sanitizedFileName,
      mimeType: validation.normalizedMimeType,
      category: validation.category,
      sizeBytes: params.sizeBytes,
      storagePath,
      downloadUrl: null,
      storageProvider: 'firebase_storage',
      status: 'reserved',
      uploadedByUid: params.uploadedByUid.slice(0, 128),
      uploadedByEmail: params.uploadedByEmail.slice(0, 180),
      uploadedByName: (params.uploadedByName || 'Admin').slice(0, 120),
      uploadedByRole: params.uploadedByRole || 'owner',
      visibility: params.visibility === 'authorized' ? 'authorized' : 'private',
      firestoreSynced: false,
    });

    const updatedSummary = await recalculateAndPersistQuota(tx);

    return {
      fileId,
      storagePath,
      sanitizedFileName: validation.sanitizedFileName,
      normalizedMimeType: validation.normalizedMimeType,
      category: validation.category,
      sizeBytes: params.sizeBytes,
      summary: updatedSummary,
    };
  });
}

export async function commitCloudStorageUploadTx(params: {
  fileId: string;
  downloadUrl: string;
  actualSizeBytes?: number;
  firestoreSynced?: boolean;
  actor: string;
}) {
  if (!isValidSafeDownloadUrl(params.downloadUrl)) {
    throw new CloudStorageError(400, 'INVALID_DOWNLOAD_URL', 'A valid HTTPS cloud download URL is required.');
  }

  return db.transaction(async (tx) => {
    await ensureAndLockQuotaRow(tx);

    const [existing] = await tx
      .select()
      .from(cloudStorageFiles)
      .where(eq(cloudStorageFiles.fileId, params.fileId))
      .limit(1);

    if (!existing) {
      throw new CloudStorageError(404, 'FILE_NOT_FOUND', 'Upload reservation not found.');
    }

    // Idempotent guard: never double-count an already committed upload
    if (existing.status === 'committed') {
      const summary = await recalculateAndPersistQuota(tx);
      return {
        file: {
          ...existing,
          sizeBytes: Number(existing.sizeBytes),
          createdAt: existing.createdAt.toISOString(),
          committedAt: existing.committedAt ? existing.committedAt.toISOString() : null,
        },
        summary,
        duplicateCommitIgnored: true,
      };
    }

    if (existing.status !== 'reserved') {
      throw new CloudStorageError(
        409,
        'RESERVATION_INVALID',
        `Upload reservation is no longer active (current status: ${existing.status}).`
      );
    }

    const finalSizeBytes =
      typeof params.actualSizeBytes === 'number' &&
      Number.isSafeInteger(params.actualSizeBytes) &&
      params.actualSizeBytes > 0
        ? params.actualSizeBytes
        : Number(existing.sizeBytes);

    // Re-verify exact 10GB cap using actual uploaded bytes (defends against mismatched client size claims)
    const currentSummary = await recalculateAndPersistQuota(tx);
    const otherActiveBytes = Math.max(0, currentSummary.effectiveUsedBytes - Number(existing.sizeBytes));
    if (otherActiveBytes + finalSizeBytes > MAX_CLOUD_STORAGE_BYTES) {
      await tx
        .update(cloudStorageFiles)
        .set({ status: 'aborted' })
        .where(eq(cloudStorageFiles.fileId, params.fileId));
      await recalculateAndPersistQuota(tx);
      throw new CloudStorageError(400, 'STORAGE_LIMIT_REACHED', STORAGE_LIMIT_REACHED_MESSAGE);
    }

    const committedAt = new Date();
    const [updated] = await tx
      .update(cloudStorageFiles)
      .set({
        sizeBytes: finalSizeBytes,
        downloadUrl: params.downloadUrl,
        status: 'committed',
        firestoreSynced: Boolean(params.firestoreSynced),
        committedAt,
      })
      .where(eq(cloudStorageFiles.fileId, params.fileId))
      .returning();

    const summary = await recalculateAndPersistQuota(tx);

    await logAudit({
      actor: params.actor,
      role: 'owner',
      action: 'CLOUD_STORAGE_UPLOAD',
      entityType: 'cloud_storage_file',
      entityId: params.fileId,
      details: `Uploaded "${updated.fileName}" (${finalSizeBytes} bytes) to Firebase Cloud Storage`,
    });

    return {
      file: {
        ...updated,
        sizeBytes: Number(updated.sizeBytes),
        createdAt: updated.createdAt.toISOString(),
        committedAt: updated.committedAt ? updated.committedAt.toISOString() : null,
      },
      summary,
      duplicateCommitIgnored: false,
    };
  });
}

export async function abortCloudStorageReservationTx(params: { fileId: string }) {
  return db.transaction(async (tx) => {
    await ensureAndLockQuotaRow(tx);

    const [existing] = await tx
      .select()
      .from(cloudStorageFiles)
      .where(eq(cloudStorageFiles.fileId, params.fileId))
      .limit(1);

    if (existing && existing.status === 'reserved') {
      await tx
        .update(cloudStorageFiles)
        .set({ status: 'aborted' })
        .where(eq(cloudStorageFiles.fileId, params.fileId));
    }

    const summary = await recalculateAndPersistQuota(tx);
    return { ok: true, summary };
  });
}

export async function deleteCloudStorageFileTx(params: { fileId: string; actor: string }) {
  return db.transaction(async (tx) => {
    await ensureAndLockQuotaRow(tx);

    const [existing] = await tx
      .select()
      .from(cloudStorageFiles)
      .where(eq(cloudStorageFiles.fileId, params.fileId))
      .limit(1);

    if (!existing) {
      throw new CloudStorageError(404, 'FILE_NOT_FOUND', 'Cloud file record not found.');
    }

    // Prevent double-deletion subtraction errors
    if (existing.status === 'deleted') {
      const summary = await recalculateAndPersistQuota(tx);
      return {
        ok: true,
        alreadyDeleted: true,
        deletedFileId: existing.fileId,
        storagePath: existing.storagePath,
        freedBytes: 0,
        summary,
      };
    }

    const freedBytes = existing.status === 'committed' ? Number(existing.sizeBytes) : 0;

    await tx
      .update(cloudStorageFiles)
      .set({
        status: 'deleted',
        deletedAt: new Date(),
      })
      .where(eq(cloudStorageFiles.fileId, params.fileId));

    const summary = await recalculateAndPersistQuota(tx);

    await logAudit({
      actor: params.actor,
      role: 'owner',
      action: 'CLOUD_STORAGE_DELETE',
      entityType: 'cloud_storage_file',
      entityId: params.fileId,
      details: `Deleted "${existing.fileName}" (${freedBytes} bytes freed)`,
    });

    return {
      ok: true,
      alreadyDeleted: false,
      deletedFileId: existing.fileId,
      storagePath: existing.storagePath,
      freedBytes,
      summary,
    };
  });
}
