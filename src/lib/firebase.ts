import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity probe
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function syncFirebaseUserProfile(uid: string, displayName: string, role: 'client' | 'realtor' = 'client') {
  const safeName = (displayName || 'BrokersAdda.in Member').trim().slice(0, 120);
  const path = `users/${uid}`;
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        displayName: safeName,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    // Non-fatal if already exists with immutable createdAt; retry allowed update fields
    try {
      await setDoc(
        doc(db, 'users', uid),
        {
          displayName: safeName,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (updateErr) {
      handleFirestoreError(updateErr, OperationType.WRITE, path);
    }
  }
}

export async function fetchSavedListingsForUser(uid: string): Promise<string[]> {
  const path = `users/${uid}/saved_listings`;
  try {
    const q = query(collection(db, 'users', uid, 'saved_listings'), where('userId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveListingBookmark(
  uid: string,
  listing: { id: string; title: string; cityName: string; categoryName: string }
) {
  const path = `users/${uid}/saved_listings/${listing.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'saved_listings', listing.id), {
      userId: uid,
      listingId: listing.id.slice(0, 128),
      title: listing.title.slice(0, 180),
      cityName: listing.cityName.slice(0, 80),
      categoryName: listing.categoryName.slice(0, 80),
      savedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeListingBookmark(uid: string, listingId: string) {
  const path = `users/${uid}/saved_listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'saved_listings', listingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
