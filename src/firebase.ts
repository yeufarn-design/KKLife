import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User, setPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, getDocFromServer } from 'firebase/firestore';

// Firebase configuration from environment variables (Information Isolation)
// The configuration is injected by AI Studio at runtime.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
};

// Check for missing environment variables or placeholders
const isPlaceholder = (val: string | undefined) => 
  !val || 
  val === 'YOUR_API_KEY' || 
  val === 'MY_FIREBASE_API_KEY' || 
  val === 'AIzaSy...' || // Common prefix for placeholders
  val.includes('TODO') ||
  val.length < 10; // Real keys are usually longer

export const isConfigMissing = isPlaceholder(firebaseConfig.apiKey) || isPlaceholder(firebaseConfig.projectId);

if (isConfigMissing) {
  console.warn("Firebase configuration is missing in environment variables. Cloud sync is disabled.");
}

// Initialize Firebase SDK
export const app = !isConfigMissing ? initializeApp(firebaseConfig) : null;
export const db = app ? getFirestore(app, firebaseConfig.firestoreDatabaseId) : null as any;
export const auth = app ? getAuth(app) : null as any;

// Set persistence to local to help with session loss on some mobile browsers
if (app && auth) {
  setPersistence(auth, browserLocalPersistence).catch(err => console.error('Persistence error:', err));
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Auth functions
export const loginWithGoogle = () => {
  if (isConfigMissing) {
    throw new Error('Firebase configuration is missing. Please check your environment variables.');
  }
  return signInWithPopup(auth, googleProvider);
};
export const logout = () => signOut(auth);

// Test connection
async function testConnection() {
  if (isConfigMissing || !app) return; 
  try {
    // Use a timeout for the connection test to avoid long hangs
    const testPromise = getDocFromServer(doc(db, 'test', 'connection'));
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000));
    
    await Promise.race([testPromise, timeoutPromise]);
  } catch (error: any) {
    if (error.message === 'timeout' || (error instanceof Error && error.message.includes('the client is offline'))) {
      console.warn("Firebase is offline or configuration is incorrect. Switching to local mode.");
    } else {
      // Ignore other errors during connection test
    }
  }
}
testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export { onAuthStateChanged };
export type { User };
