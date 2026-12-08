import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  auth,
  firebaseStorage,
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { apiRequest } from '../utils/api';
import { MAX_CLOUD_STORAGE_BYTES } from '../utils/cloudStorage';
import type {
  CloudStorageFileItem,
  CloudStorageReserveResponse,
  CloudStorageSummaryResponse,
} from '../types';

export interface CloudUploadProgress {
  percent: number;
  bytesTransferred: number;
  totalBytes: number;
  stage: 'reserving' | 'uploading' | 'syncing' | 'done';
}

export class FirebaseStorageSetupError extends Error {
  code: string;
  needsSetup: boolean;

  constructor(code: string, message: string, needsSetup = false) {
    super(message);
    this.code = code;
    this.needsSetup = needsSetup;
  }
}

export async function uploadFileToFirebaseCloudStorage(params: {
  file: File;
  token: string;
  visibility?: 'private' | 'authorized';
  onProgress?: (progress: CloudUploadProgress) => void;
}): Promise<{ file: CloudStorageFileItem; summary: CloudStorageSummaryResponse['summary'] }> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser || !firebaseUser.emailVerified) {
    throw new FirebaseStorageSetupError(
      'AUTH_REQUIRED',
      'Please sign in with your verified Google Admin account above before uploading to Firebase Cloud Storage.',
      false
    );
  }

  params.onProgress?.({
    percent: 2,
    bytesTransferred: 0,
    totalBytes: params.file.size,
    stage: 'reserving',
  });

  // Step 1: Atomic backend 10GB quota reservation (prevents concurrent over-quota uploads)
  const reservation = await apiRequest<CloudStorageReserveResponse>('/api/owner/storage/reserve', {
    method: 'POST',
    token: params.token,
    body: {
      fileName: params.file.name,
      mimeType: params.file.type || '',
      sizeBytes: params.file.size,
      uploadedByUid: firebaseUser.uid,
      uploadedByEmail: firebaseUser.email || '',
      uploadedByName: firebaseUser.displayName || 'Admin',
      visibility: params.visibility || 'private',
    },
  });

  // Step 2: Upload binary directly to Firebase Cloud Storage with real-time progress bar
  const storageRef = ref(firebaseStorage, reservation.storagePath);
  let downloadUrl: string;
  let actualSizeBytes = params.file.size;

  try {
    const uploadResult = await new Promise<{ downloadUrl: string; sizeBytes: number }>(
      (resolve, reject) => {
        const uploadTask = uploadBytesResumable(storageRef, params.file, {
          contentType: reservation.normalizedMimeType,
          customMetadata: {
            fileId: reservation.fileId,
            uploadedByUid: firebaseUser.uid,
          },
        });

        uploadTask.on(
          'state_changed',
          (snapshot) => {
            const pct =
              snapshot.totalBytes > 0
                ? Math.min(95, Math.max(5, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 90) + 5))
                : 10;
            params.onProgress?.({
              percent: pct,
              bytesTransferred: snapshot.bytesTransferred,
              totalBytes: snapshot.totalBytes,
              stage: 'uploading',
            });
          },
          (err: any) => {
            reject(err);
          },
          async () => {
            try {
              const url = await getDownloadURL(uploadTask.snapshot.ref);
              resolve({
                downloadUrl: url,
                sizeBytes: uploadTask.snapshot.metadata.size || params.file.size,
              });
            } catch (urlErr) {
              reject(urlErr);
            }
          }
        );
      }
    );

    downloadUrl = uploadResult.downloadUrl;
    actualSizeBytes = uploadResult.sizeBytes;
  } catch (storageErr: any) {
    // Immediately release reserved backend quota so failed uploads never leak storage
    try {
      await apiRequest(`/api/owner/storage/files/${encodeURIComponent(reservation.fileId)}/abort`, {
        method: 'POST',
        token: params.token,
      });
    } catch {
      // Ignore secondary abort failure; TTL auto-releases reservation
    }

    const code = String(storageErr?.code || '');
    const msg = String(storageErr?.message || '');
    if (
      code === 'storage/bucket-not-found' ||
      code === 'storage/project-not-found' ||
      code === 'storage/unknown' ||
      msg.includes('404') ||
      msg.includes('Not Found')
    ) {
      throw new FirebaseStorageSetupError(
        'STORAGE_BUCKET_NOT_INITIALIZED',
        'Firebase Cloud Storage bucket is not activated yet on your Firebase project. Please complete the one-time Firebase Console Storage activation steps shown below.',
        true
      );
    }
    if (code === 'storage/unauthorized') {
      throw new FirebaseStorageSetupError(
        'STORAGE_UNAUTHORIZED',
        'Firebase Cloud Storage denied the upload. Ensure you signed in with the authorized admin Google account and published storage.rules in Firebase Console.',
        true
      );
    }
    throw new FirebaseStorageSetupError(
      code || 'STORAGE_UPLOAD_FAILED',
      storageErr?.message || 'Cloud upload failed. Reserved storage was automatically released.',
      false
    );
  }

  // Step 3: Commit in backend atomic ledger (verifies exact actual uploaded bytes <= 10GB)
  params.onProgress?.({
    percent: 96,
    bytesTransferred: actualSizeBytes,
    totalBytes: actualSizeBytes,
    stage: 'syncing',
  });

  let firestoreSynced = false;
  let committedResult: { file: CloudStorageFileItem; summary: CloudStorageSummaryResponse['summary'] };

  try {
    committedResult = await apiRequest<{
      file: CloudStorageFileItem;
      summary: CloudStorageSummaryResponse['summary'];
    }>(`/api/owner/storage/files/${encodeURIComponent(reservation.fileId)}/commit`, {
      method: 'POST',
      token: params.token,
      body: {
        downloadUrl,
        actualSizeBytes,
        firestoreSynced: false,
      },
    });
  } catch (commitErr) {
    // If backend rejected commit (e.g. actual uploaded bytes exceeded 10GB), remove orphaned cloud object
    try {
      await deleteObject(storageRef);
    } catch {
      // Best-effort cleanup
    }
    throw commitErr;
  }

  // Step 4: Atomically write file metadata + global storage_stats into Firestore
  try {
    const batch = writeBatch(firestoreDb);
    const fileDocRef = doc(firestoreDb, 'cloud_files', reservation.fileId);
    const statsDocRef = doc(firestoreDb, 'storage_stats', 'global');

    batch.set(statsDocRef, {
      totalCapacityBytes: MAX_CLOUD_STORAGE_BYTES,
      usedBytes: committedResult.summary.usedBytes,
      fileCount: committedResult.summary.fileCount,
      updatedByUid: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });

    batch.set(fileDocRef, {
      fileId: reservation.fileId,
      fileName: reservation.sanitizedFileName,
      mimeType: reservation.normalizedMimeType,
      category: reservation.category,
      sizeBytes: actualSizeBytes,
      storagePath: reservation.storagePath,
      downloadUrl,
      uploadedByUid: firebaseUser.uid,
      uploadedByEmail: firebaseUser.email || '',
      uploadedByName: (firebaseUser.displayName || 'Admin').slice(0, 120),
      visibility: params.visibility || 'private',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    firestoreSynced = true;
  } catch (fsErr) {
    // Report structured FirestoreErrorInfo per skill without breaking committed storage integrity
    try {
      handleFirestoreError(fsErr, OperationType.WRITE, `cloud_files/${reservation.fileId}`);
    } catch (loggedErr) {
      console.warn('Firestore metadata sync warning:', loggedErr);
    }
  }

  params.onProgress?.({
    percent: 100,
    bytesTransferred: actualSizeBytes,
    totalBytes: actualSizeBytes,
    stage: 'done',
  });

  return {
    file: { ...committedResult.file, firestoreSynced },
    summary: committedResult.summary,
  };
}

export async function deleteFileFromFirebaseCloudStorage(params: {
  file: CloudStorageFileItem;
  token: string;
}): Promise<{ summary: CloudStorageSummaryResponse['summary'] }> {
  const firebaseUser = auth.currentUser;

  // Step 1: Delete actual file binary from Firebase Cloud Storage
  if (params.file.storagePath) {
    try {
      await deleteObject(ref(firebaseStorage, params.file.storagePath));
    } catch (err: any) {
      const code = String(err?.code || '');
      // Proceed if object was already absent in bucket; otherwise surface authorization error
      if (code && code !== 'storage/object-not-found' && code !== 'storage/bucket-not-found') {
        throw new FirebaseStorageSetupError(
          code,
          err?.message || 'Could not delete object from Firebase Cloud Storage. Check Google sign-in and Storage rules.',
          code === 'storage/unauthorized'
        );
      }
    }
  }

  // Step 2: Atomically mark deleted in backend & recompute exact remaining storage
  const backendRes = await apiRequest<{
    ok: true;
    summary: CloudStorageSummaryResponse['summary'];
  }>(`/api/owner/storage/files/${encodeURIComponent(params.file.fileId)}`, {
    method: 'DELETE',
    token: params.token,
  });

  // Step 3: Remove Firestore metadata doc & sync storage_stats/global atomically
  if (firebaseUser && firebaseUser.emailVerified) {
    try {
      const batch = writeBatch(firestoreDb);
      batch.delete(doc(firestoreDb, 'cloud_files', params.file.fileId));
      batch.set(doc(firestoreDb, 'storage_stats', 'global'), {
        totalCapacityBytes: MAX_CLOUD_STORAGE_BYTES,
        usedBytes: backendRes.summary.usedBytes,
        fileCount: backendRes.summary.fileCount,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (fsErr) {
      try {
        handleFirestoreError(fsErr, OperationType.DELETE, `cloud_files/${params.file.fileId}`);
      } catch (loggedErr) {
        console.warn('Firestore delete sync warning:', loggedErr);
      }
    }
  }

  return { summary: backendRes.summary };
}
