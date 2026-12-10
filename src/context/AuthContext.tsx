// Auth Context for managing Firebase Email Authentication & Firestore user/branch state
'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { User as FirebaseUser, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { clearAllLocalCaches, fetchCollection, invalidateCollectionCache } from '@/lib/firestore-helpers';
import { Branch, User } from '@/types';

interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  dataReady: boolean;
  firestoreError: string | null;
  branches: Branch[];
  branchId: string | null;
  setBranchId: (branchId: string) => void;
  refreshBranches: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function convertTimestamp(value: unknown): Date {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return new Date(value);
  }
  return new Date();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataReady, setDataReady] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string | null>(null);

  const loadBranches = useCallback(async (allowedBranchIds?: string[]) => {
    try {
      const fetched = await fetchCollection<Branch>('branches');
      const activeBranches = fetched.filter((b) => b.isActive !== false);
      setBranches(activeBranches);

      const savedBranch = typeof window !== 'undefined' ? localStorage.getItem('selectedBranchId') : null;
      const candidateIds = activeBranches.map((b) => b.id);
      if (savedBranch && candidateIds.includes(savedBranch)) {
        setBranchId(savedBranch);
      } else if (allowedBranchIds && allowedBranchIds.length > 0 && candidateIds.includes(allowedBranchIds[0])) {
        setBranchId(allowedBranchIds[0]);
      } else if (activeBranches.length > 0) {
        setBranchId(activeBranches[0].id);
      }
    } catch {
      // Ignore transient branch load error
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        setLoading(true);
        setDataReady(false);
        setFirestoreError(null);
        setFirebaseUser(fbUser);

        let resolvedUser: User = {
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Owner',
          role: 'owner',
          branchIds: ['branch_1'],
          isActive: true,
          createdAt: new Date(),
        };

        try {
          const userRef = doc(db, 'users', fbUser.uid);
          const userDoc = await getDoc(userRef);

          if (userDoc.exists()) {
            const userData = userDoc.data();
            resolvedUser = {
              uid: fbUser.uid,
              email: userData.email || fbUser.email || '',
              displayName: userData.displayName || fbUser.displayName || fbUser.email?.split('@')[0] || 'Owner',
              role: userData.role || 'owner',
              branchIds: Array.isArray(userData.branchIds) && userData.branchIds.length > 0
                ? userData.branchIds
                : ['branch_1'],
              isActive: userData.isActive !== false,
              createdAt: convertTimestamp(userData.createdAt),
              updatedAt: userData.updatedAt ? convertTimestamp(userData.updatedAt) : undefined,
            };

            const pingKey = `erp_login_ping_${fbUser.uid}`;
            const alreadyPinged = typeof window !== 'undefined' && sessionStorage.getItem(pingKey) === '1';
            if (!alreadyPinged) {
              await setDoc(
                userRef,
                {
                  lastLoginAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              );
              if (typeof window !== 'undefined') sessionStorage.setItem(pingKey, '1');
            }
          } else {
            // Check if a pre-configured user document exists matching this email
            let preExistingData: Record<string, unknown> | null = null;
            if (fbUser.email) {
              const emailQuery = query(collection(db, 'users'), where('email', '==', fbUser.email));
              const emailSnap = await getDocs(emailQuery);
              if (!emailSnap.empty) {
                preExistingData = emailSnap.docs[0].data();
              }
            }

            resolvedUser = {
              uid: fbUser.uid,
              email: fbUser.email || '',
              displayName:
                (preExistingData?.displayName as string) ||
                fbUser.displayName ||
                fbUser.email?.split('@')[0] ||
                'Owner',
              role: (preExistingData?.role as User['role']) || 'owner',
              branchIds:
                Array.isArray(preExistingData?.branchIds) && (preExistingData.branchIds as string[]).length > 0
                  ? (preExistingData.branchIds as string[])
                  : ['branch_1'],
              isActive: preExistingData?.isActive !== false,
              createdAt: new Date(),
            };

            await setDoc(
              userRef,
              {
                uid: resolvedUser.uid,
                email: resolvedUser.email,
                displayName: resolvedUser.displayName,
                role: resolvedUser.role,
                branchIds: resolvedUser.branchIds,
                isActive: resolvedUser.isActive,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                lastLoginAt: serverTimestamp(),
              },
              { merge: true }
            );
          }

          setUser(resolvedUser);

          await loadBranches(resolvedUser.branchIds);
          setDataReady(true);
        } catch (error: unknown) {
          const errMessage =
            error instanceof Error ? error.message : 'Failed to load store data.';
          setFirestoreError(errMessage);
          setUser(resolvedUser);
          setDataReady(true);
        } finally {
          setLoading(false);
        }
      } else {
        void clearAllLocalCaches();
        setUser(null);
        setFirebaseUser(null);
        setBranches([]);
        setBranchId(null);
        setDataReady(false);
        setFirestoreError(null);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [loadBranches]);

  const logout = async () => {
    if (user?.uid && typeof window !== 'undefined') {
      sessionStorage.removeItem(`erp_login_ping_${user.uid}`);
    }
    await clearAllLocalCaches();
    await signOut(auth);
    localStorage.removeItem('selectedBranchId');
  };

  const handleSetBranchId = (newBranchId: string) => {
    setBranchId(newBranchId);
    localStorage.setItem('selectedBranchId', newBranchId);
  };

  const refreshBranches = useCallback(async () => {
    await loadBranches(user?.branchIds);
  }, [loadBranches, user?.branchIds]);

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        loading,
        dataReady,
        firestoreError,
        branches,
        branchId,
        setBranchId: handleSetBranchId,
        refreshBranches,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
