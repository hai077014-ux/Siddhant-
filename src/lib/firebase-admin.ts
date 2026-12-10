import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

let resolvedAdminAuth: Auth | null = null;
try {
  if (!getApps().length) {
    initializeApp({
      projectId: firebaseConfig.projectId,
    });
  }
  resolvedAdminAuth = getAuth();
} catch (err) {
  console.warn('Firebase Admin Auth unavailable at startup:', err);
}

export const adminAuth = resolvedAdminAuth;
export const firebaseServerConfig = {
  projectId: firebaseConfig.projectId,
  storageBucket: firebaseConfig.storageBucket,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
};
