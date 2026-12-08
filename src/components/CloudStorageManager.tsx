import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileImage,
  FileText,
  HardDrive,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { auth, firebaseProjectConfig, googleAuthProvider } from '../lib/firebase';
import {
  deleteFileFromFirebaseCloudStorage,
  FirebaseStorageSetupError,
  uploadFileToFirebaseCloudStorage,
  type CloudUploadProgress,
} from '../lib/cloudStorageClient';
import type { CloudStorageFileItem, CloudStorageSummaryResponse } from '../types';
import { apiRequest } from '../utils/api';
import {
  CLOUD_STORAGE_FILE_ACCEPT,
  formatStorageBytes,
  MAX_CLOUD_STORAGE_BYTES,
  STORAGE_LIMIT_REACHED_MESSAGE,
  validateFileForUpload,
} from '../utils/cloudStorage';
import { downloadRemoteDocument } from '../utils/exporters';

interface CloudStorageManagerProps {
  token: string;
  ownerUsername: string;
  instituteName?: string;
  onFlash: (type: 'success' | 'error', text: string) => void;
}

const STORAGE_RULES_SNIPPET = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if false;
    }
    function isVerifiedAdmin() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email == 'hai077014@gmail.com';
    }
    function isAllowedContentType() {
      return request.resource.contentType != null && (
        request.resource.contentType.matches('image/(jpeg|png|webp|gif)') ||
        request.resource.contentType == 'application/pdf' ||
        request.resource.contentType == 'text/plain' ||
        request.resource.contentType == 'text/csv' ||
        request.resource.contentType == 'application/msword' ||
        request.resource.contentType == 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        request.resource.contentType == 'application/vnd.ms-excel' ||
        request.resource.contentType == 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
        request.resource.contentType == 'application/vnd.ms-powerpoint' ||
        request.resource.contentType == 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );
    }
    match /cloud-storage/{fileId}/{fileName} {
      allow read: if isVerifiedAdmin();
      allow create: if isVerifiedAdmin()
        && fileId.matches('^[a-zA-Z0-9_\\\\-]{6,64}$')
        && fileName.size() >= 1 && fileName.size() <= 200
        && request.resource.size > 0
        && request.resource.size <= 524288000
        && isAllowedContentType();
      allow update: if false;
      allow delete: if isVerifiedAdmin();
    }
  }
}`;

function formatDateTimeIST(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

function getFileCategoryIcon(category: CloudStorageFileItem['category']) {
  if (category === 'image') return FileImage;
  if (category === 'pdf') return FileText;
  return File;
}

export function CloudStorageManager({
  token,
  ownerUsername,
  instituteName,
  onFlash,
}: CloudStorageManagerProps) {
  const [data, setData] = useState<CloudStorageSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [authBusy, setAuthBusy] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadProgress, setUploadProgress] = useState<CloudUploadProgress | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'image' | 'pdf' | 'document'>('all');
  const [previewFile, setPreviewFile] = useState<CloudStorageFileItem | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<CloudStorageFileItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsubscribe();
  }, []);

  const loadStorage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<CloudStorageSummaryResponse>('/api/owner/storage/summary', {
        token,
      });
      setData(res);
    } catch (err: any) {
      onFlash('error', err?.message || 'Failed to load cloud storage details.');
    } finally {
      setLoading(false);
    }
  }, [token, onFlash]);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  async function handleGoogleSignIn() {
    setAuthBusy(true);
    setUploadStatus(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      setFirebaseUser(result.user);
      onFlash('success', `Connected Firebase account: ${result.user.email || result.user.displayName}`);
    } catch (err: any) {
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'Google sign-in popup was closed before completing.'
          : err?.message || 'Could not sign in with Google for Firebase Cloud Storage.';
      onFlash('error', msg);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleGoogleSignOut() {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setFirebaseUser(null);
    } catch (err: any) {
      onFlash('error', err?.message || 'Sign-out failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function processFileUpload(file: File) {
    if (uploading) return;
    setUploadStatus(null);

    const currentEffectiveUsed = data?.summary.effectiveUsedBytes ?? 0;
    const precheck = validateFileForUpload({
      fileName: file.name,
      mimeType: file.type || '',
      sizeBytes: file.size,
      currentEffectiveUsedBytes: currentEffectiveUsed,
      maxCapacityBytes: MAX_CLOUD_STORAGE_BYTES,
    });

    if (!precheck.ok) {
      const errMsg = precheck.error || STORAGE_LIMIT_REACHED_MESSAGE;
      setUploadStatus({ type: 'error', message: errMsg });
      onFlash('error', errMsg);
      return;
    }

    setUploading(true);
    setUploadFileName(file.name);
    setUploadProgress({
      percent: 2,
      bytesTransferred: 0,
      totalBytes: file.size,
      stage: 'reserving',
    });

    try {
      const result = await uploadFileToFirebaseCloudStorage({
        file,
        token,
        visibility: 'private',
        onProgress: (p) => setUploadProgress(p),
      });

      const msg = `"${result.file.fileName}" (${formatStorageBytes(result.file.sizeBytes)}) uploaded securely to Firebase Cloud Storage.`;
      setUploadStatus({ type: 'success', message: msg });
      onFlash('success', msg);
      await loadStorage();
    } catch (err: any) {
      const errMsg = err?.message || 'Cloud upload failed.';
      setUploadStatus({ type: 'error', message: errMsg });
      onFlash('error', errMsg);
      if (err instanceof FirebaseStorageSetupError && err.needsSetup) {
        setShowSetupGuide(true);
      }
      await loadStorage();
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processFileUpload(file);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFileUpload(file);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteFile) return;
    const target = confirmDeleteFile;
    setDeletingFileId(target.fileId);
    setConfirmDeleteFile(null);
    setUploadStatus(null);
    try {
      await deleteFileFromFirebaseCloudStorage({ file: target, token });
      const msg = `Deleted "${target.fileName}" and freed ${formatStorageBytes(target.sizeBytes)} of cloud storage.`;
      setUploadStatus({ type: 'success', message: msg });
      onFlash('success', msg);
      if (previewFile?.fileId === target.fileId) {
        setPreviewFile(null);
      }
      await loadStorage();
    } catch (err: any) {
      const msg = err?.message || 'Failed to delete file.';
      setUploadStatus({ type: 'error', message: msg });
      onFlash('error', msg);
      if (err instanceof FirebaseStorageSetupError && err.needsSetup) {
        setShowSetupGuide(true);
      }
    } finally {
      setDeletingFileId(null);
    }
  }

  async function handleCopyStorageRules() {
    try {
      await navigator.clipboard.writeText(STORAGE_RULES_SNIPPET);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 2500);
    } catch {
      onFlash('error', 'Could not copy automatically. Please copy from storage.rules.');
    }
  }

  const summary = data?.summary ?? {
    totalCapacityBytes: MAX_CLOUD_STORAGE_BYTES,
    usedBytes: 0,
    reservedBytes: 0,
    effectiveUsedBytes: 0,
    availableBytes: MAX_CLOUD_STORAGE_BYTES,
    usagePercent: 0,
    fileCount: 0,
    isLimitReached: false,
  };

  const files = data?.files ?? [];
  const filteredFiles = files.filter((f) => {
    if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      f.fileName.toLowerCase().includes(q) ||
      f.uploadedByEmail.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q)
    );
  });

  const progressBarTone =
    summary.usagePercent >= 90
      ? 'bg-rose-500'
      : summary.usagePercent >= 75
        ? 'bg-amber-500'
        : 'bg-sky-500';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <Cloud className="w-6 h-6 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>Cloud Storage Management</span>
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            10 GB shared Firebase Cloud Storage with Firestore metadata and backend quota enforcement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSetupGuide((prev) => !prev)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Info className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Firebase Setup Guide</span>
          </button>
          <button
            type="button"
            onClick={() => void loadStorage()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Storage Capacity KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Storage Capacity
            </span>
            <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {formatStorageBytes(summary.totalCapacityBytes)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Shared across all authorized users ({summary.totalCapacityBytes.toLocaleString('en-IN')} bytes)
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Used Storage
            </span>
            <UploadCloud className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {formatStorageBytes(summary.usedBytes)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summary.fileCount} {summary.fileCount === 1 ? 'file' : 'files'} stored · {summary.usagePercent}% used
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Available Storage
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p
            className={`mt-2 font-mono-num text-2xl sm:text-3xl font-extrabold ${
              summary.isLimitReached
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatStorageBytes(summary.availableBytes)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summary.isLimitReached
              ? '10 GB limit reached — delete files to free space'
              : 'Ready for images, PDFs & institute documents'}
          </p>
        </div>
      </div>

      {/* Storage Usage Progress Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-bold text-slate-900 dark:text-white">Storage Usage Progress</span>
          <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200">
            {formatStorageBytes(summary.usedBytes)} / {formatStorageBytes(summary.totalCapacityBytes)} ({summary.usagePercent}%)
          </span>
        </div>
        <div
          className="w-full h-3.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
          role="progressbar"
          aria-label="Cloud storage usage"
          aria-valuenow={Math.round(summary.usagePercent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${progressBarTone}`}
            style={{ width: `${Math.max(summary.usedBytes > 0 ? 1 : 0, Math.min(100, summary.usagePercent))}%` }}
          />
        </div>
        {summary.isLimitReached && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{STORAGE_LIMIT_REACHED_MESSAGE}</span>
          </div>
        )}
      </div>

      {/* Firebase Auth Authorization Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Firebase Cloud Authorization ({ownerUsername})
            </p>
            {firebaseUser ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5 font-medium">
                Signed in as <span className="font-bold">{firebaseUser.email}</span> · Firebase Auth verified for secure cloud uploads &amp; Firestore sync.
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Sign in with your verified Google Admin account to authenticate directly with Firebase Cloud Storage and Firestore security rules.
              </p>
            )}
          </div>
        </div>
        <div className="shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => void handleGoogleSignOut()}
              disabled={authBusy}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-4 h-4" />
              <span>Disconnect Google</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={authBusy}
              className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>Sign in with Google for Cloud Storage</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Firebase Cloud Storage Setup Guide */}
      {showSetupGuide && (
        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-500/35 p-5 space-y-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-amber-950 dark:text-amber-200">
                One-Time Firebase Cloud Storage Activation Steps
              </h3>
              <p className="text-xs text-amber-900/80 dark:text-amber-300/80 mt-0.5">
                Firestore Database (<code className="font-mono">{firebaseProjectConfig.firestoreDatabaseId}</code>) and Firestore Security Rules are already provisioned and deployed on project <code className="font-mono font-bold">{firebaseProjectConfig.projectId}</code>. To activate cloud file uploads on bucket <code className="font-mono font-bold">{firebaseProjectConfig.storageBucket}</code>:
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSetupGuide(false)}
              aria-label="Close setup guide"
              className="p-1 text-amber-900 dark:text-amber-200 hover:opacity-75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            <li>
              Open Firebase Console for project{' '}
              <a
                href={`https://console.firebase.google.com/project/${firebaseProjectConfig.projectId}/storage`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-bold text-sky-700 dark:text-sky-300"
              >
                {firebaseProjectConfig.projectId} → Build → Storage
              </a>
              .
            </li>
            <li>
              Upgrade the project to the <strong>Blaze (pay-as-you-go)</strong> billing plan (Firebase requires Blaze to create Cloud Storage buckets; includes free daily allowance) and click <strong>Get Started</strong> to create the default bucket.
            </li>
            <li>
              Open the <strong>Rules</strong> tab inside Firebase Storage, paste the hardened security rules from <code className="font-mono">storage.rules</code> below, and click <strong>Publish</strong>.
            </li>
          </ol>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
              storage.rules (Admin-only, verified email, images/PDF/documents only)
            </span>
            <button
              type="button"
              onClick={() => void handleCopyStorageRules()}
              className="px-3 py-1.5 rounded-lg bg-amber-900 dark:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedRules ? 'Copied!' : 'Copy storage.rules'}</span>
            </button>
          </div>
          <pre className="p-3 rounded-xl bg-slate-950 text-slate-200 text-[11px] overflow-x-auto max-h-44 font-mono">
            {STORAGE_RULES_SNIPPET}
          </pre>
        </div>
      )}

      {/* File Upload Dropzone + Progress Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Upload Files to Firebase Cloud Storage
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Supported: Images (JPG, PNG, WebP, GIF), PDFs, Word, Excel, PowerPoint, TXT, CSV · Max 500 MB per file · Strictly capped at 10 GB total.
            </p>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading && !summary.isLimitReached) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            summary.isLimitReached
              ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/50 dark:bg-rose-500/5'
              : dragActive
                ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/10'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-sky-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={CLOUD_STORAGE_FILE_ACCEPT}
            onChange={handleFileInputChange}
            disabled={uploading || summary.isLimitReached}
            className="hidden"
            id="cloud-storage-file-input"
          />

          <UploadCloud className="w-10 h-10 mx-auto text-sky-600 dark:text-sky-400 mb-3" aria-hidden="true" />

          {summary.isLimitReached ? (
            <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
              {STORAGE_LIMIT_REACHED_MESSAGE}
            </p>
          ) : (
            <>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Drag and drop a file here, or choose from your device
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Available cloud space: <span className="font-mono-num font-bold">{formatStorageBytes(summary.availableBytes)}</span>
              </p>
              <div className="mt-4">
                <button
                  type="button"
                  disabled={uploading || summary.isLimitReached}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                  <span>{uploading ? 'Uploading to Cloud...' : 'Select File to Upload'}</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Live File Upload Progress Bar */}
        {uploading && uploadProgress && (
          <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-sky-900 dark:text-sky-200">
              <span className="truncate">
                {uploadProgress.stage === 'reserving' && `Checking 10 GB quota for ${uploadFileName}...`}
                {uploadProgress.stage === 'uploading' && `Uploading ${uploadFileName} to Firebase Cloud Storage...`}
                {uploadProgress.stage === 'syncing' && `Saving Firestore metadata & updating storage usage...`}
                {uploadProgress.stage === 'done' && `Upload complete!`}
              </span>
              <span className="font-mono-num shrink-0">{uploadProgress.percent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-600 dark:bg-sky-400 transition-all duration-150"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
            <p className="text-[11px] font-mono-num text-sky-800/80 dark:text-sky-300/80">
              {formatStorageBytes(uploadProgress.bytesTransferred)} / {formatStorageBytes(uploadProgress.totalBytes)}
            </p>
          </div>
        )}

        {/* Upload Success / Failure Message */}
        {uploadStatus && (
          <div
            className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-start gap-2.5 ${
              uploadStatus.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
            }`}
          >
            {uploadStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{uploadStatus.message}</span>
          </div>
        )}
      </div>

      {/* Uploaded Files Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-white/[0.08] overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Uploaded Cloud Files ({filteredFiles.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              View, download, or permanently delete files stored in Firebase Cloud Storage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search file name..."
                className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-48 sm:w-56"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | 'image' | 'pdf' | 'document')}
              aria-label="Filter files by category"
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm font-semibold"
            >
              <option value="all">All Types</option>
              <option value="image">Images</option>
              <option value="pdf">PDF Documents</option>
              <option value="document">Other Documents</option>
            </select>
          </div>
        </div>

        {loading && !data ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading cloud storage records...
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Cloud className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              {files.length === 0 ? 'No cloud files uploaded yet' : 'No matching files found'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {files.length === 0
                ? 'Upload photos, PDF notes, fee circulars, or institute documents above.'
                : 'Try adjusting your search query or file type filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Uploaded File Name</th>
                  <th className="py-3 px-4">File Size</th>
                  <th className="py-3 px-4">Upload Date &amp; Time</th>
                  <th className="py-3 px-4">Uploaded By</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-sm">
                {filteredFiles.map((file) => {
                  const Icon = getFileCategoryIcon(file.category);
                  const isDeleting = deletingFileId === file.fileId;
                  return (
                    <tr
                      key={file.fileId}
                      className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate max-w-xs sm:max-w-sm">
                              {file.fileName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase font-semibold">
                              {file.category} · {file.mimeType}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono-num font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatStorageBytes(file.sizeBytes)}
                      </td>
                      <td className="py-3.5 px-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateTimeIST(file.committedAt || file.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                        {file.uploadedByEmail}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewFile(file)}
                            aria-label={`View ${file.fileName}`}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer"
                            title="View file"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {file.downloadUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void downloadRemoteDocument({
                                  url: file.downloadUrl!,
                                  originalFileName: file.fileName,
                                  instituteName,
                                })
                              }
                              aria-label={`Download ${file.fileName}`}
                              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
                              title="Download file"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteFile(file)}
                            aria-label={`Delete ${file.fileName}`}
                            className="p-2 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer disabled:opacity-50"
                            title="Delete file"
                          >
                            {isDeleting ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* File Preview Modal */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-bold text-slate-900 dark:text-white truncate">{previewFile.fileName}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {formatStorageBytes(previewFile.sizeBytes)} · Uploaded {formatDateTimeIST(previewFile.committedAt || previewFile.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewFile.downloadUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadRemoteDocument({
                        url: previewFile.downloadUrl!,
                        originalFileName: previewFile.fileName,
                        instituteName,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                )}
                {previewFile.downloadUrl && (
                  <a
                    href={previewFile.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Original</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  aria-label="Close file preview"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-slate-50 dark:bg-slate-950 flex items-center justify-center min-h-[300px]">
              {previewFile.category === 'image' && previewFile.downloadUrl ? (
                <img
                  src={previewFile.downloadUrl}
                  alt={previewFile.fileName}
                  className="max-w-full max-h-[68vh] rounded-xl object-contain shadow-sm"
                />
              ) : previewFile.category === 'pdf' && previewFile.downloadUrl ? (
                <iframe
                  src={previewFile.downloadUrl}
                  title={previewFile.fileName}
                  className="w-full h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                />
              ) : (
                <div className="text-center space-y-3 p-6">
                  <FileText className="w-12 h-12 mx-auto text-sky-500" />
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    Direct browser preview is not available for this document format.
                  </p>
                  {previewFile.downloadUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void downloadRemoteDocument({
                          url: previewFile.downloadUrl!,
                          originalFileName: previewFile.fileName,
                          instituteName,
                        })
                      }
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download {previewFile.fileName}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white">Delete Cloud File?</h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                  This permanently deletes <span className="font-bold">{confirmDeleteFile.fileName}</span> ({formatStorageBytes(confirmDeleteFile.sizeBytes)}) from Firebase Cloud Storage and immediately frees that space in your 10 GB quota.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
