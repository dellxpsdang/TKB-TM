import {
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { auth, googleProvider, db, handleFirestoreError, OperationType } from './config';
import type { AppDatabase } from '../db/storage';
import type { UserRole } from '../types';

export interface CloudDatabaseSummary {
  id: string;
  ownerId: string;
  schoolName: string;
  schoolYear: string;
  semester: number;
  version: string;
  updatedAt: string;
  createdAt: string;
}

export const PRIMARY_DATABASE_ID = 'default_school_db';

export interface CloudUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  createdAt: string;
  updatedAt?: string;
  localRoleCredentials?: Partial<Record<'ADMIN' | 'VIEWER', { salt: string; hash: string }>>;
}

export class FirebaseService {
  private static instance: FirebaseService;
  private currentUser: FirebaseUser | null = null;
  private authListeners: Set<(user: FirebaseUser | null) => void> = new Set();
  private isInitialized = false;

  private constructor() {
    onAuthStateChanged(auth, async (user) => {
      this.currentUser = user;
      this.isInitialized = true;
      if (user) {
        await this.syncUserProfile(user);
      }
      this.notifyAuthListeners();
    });
  }

  public static getInstance(): FirebaseService {
    if (!FirebaseService.instance) {
      FirebaseService.instance = new FirebaseService();
    }
    return FirebaseService.instance;
  }

  public subscribeAuth(listener: (user: FirebaseUser | null) => void): () => void {
    this.authListeners.add(listener);
    if (this.isInitialized) {
      listener(this.currentUser);
    }
    return () => this.authListeners.delete(listener);
  }

  private notifyAuthListeners() {
    this.authListeners.forEach((fn) => fn(this.currentUser));
  }

  public getCurrentUser(): FirebaseUser | null {
    return this.currentUser;
  }

  public async getLocalRoleCredentials(): Promise<CloudUserProfile['localRoleCredentials'] | null> {
    if (!this.currentUser) throw new Error('Cần đăng nhập Google để đọc thông tin tài khoản.');
    try {
      const profile = await getDoc(doc(db, 'users', this.currentUser.uid));
      return profile.exists() ? profile.data().localRoleCredentials || null : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${this.currentUser.uid}`);
      return null;
    }
  }

  public async setLocalRoleCredentials(credentials: NonNullable<CloudUserProfile['localRoleCredentials']>): Promise<void> {
    if (!this.currentUser) throw new Error('Cần đăng nhập Google để lưu thông tin tài khoản.');
    try {
      await setDoc(doc(db, 'users', this.currentUser.uid), {
        uid: this.currentUser.uid,
        email: this.currentUser.email || 'unknown@domain.com',
        displayName: this.currentUser.displayName || 'Người dùng',
        localRoleCredentials: credentials,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${this.currentUser.uid}`);
    }
  }

  public async loginWithGoogle(): Promise<FirebaseUser | null> {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      this.currentUser = result.user;
      await this.syncUserProfile(result.user);
      return result.user;
    } catch (error) {
      console.error('Login error:', error);
      throw error;
    }
  }

  public async logout(): Promise<void> {
    try {
      await fbSignOut(auth);
      this.currentUser = null;
    } catch (error) {
      console.error('Logout error:', error);
      throw error;
    }
  }

  private async syncUserProfile(user: FirebaseUser): Promise<void> {
    if (!user.uid) return;
    const userDocPath = `users/${user.uid}`;
    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        const newProfile: CloudUserProfile = {
          uid: user.uid,
          email: user.email || 'unknown@domain.com',
          displayName: user.displayName || 'Người dùng',
          photoURL: user.photoURL || '',
          role: 'ADMIN',
          createdAt: new Date().toISOString(),
        };
        await setDoc(userRef, newProfile);
      }
    } catch (error) {
      console.warn('Sync user profile notice (will proceed with local cache):', error);
    }
  }

  public async saveDatabaseToCloud(databaseId: string, data: AppDatabase): Promise<boolean> {
    if (!this.currentUser) {
      throw new Error('Vui lòng đăng nhập Firebase trước khi lưu lên đám mây.');
    }

    const sanitizedDbId = databaseId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
    const docPath = `databases/${sanitizedDbId}`;

    try {
      const jsonPayload = JSON.stringify(data);
      if (new TextEncoder().encode(jsonPayload).byteLength > 900_000) {
        throw new Error('Dữ liệu vượt giới hạn an toàn của một document Firestore. Cần chuyển sang mô hình lưu theo collection trước khi tiếp tục.');
      }
      const docRef = doc(db, 'databases', sanitizedDbId);
      const existingSnap = await getDoc(docRef);

      const payload = {
        id: sanitizedDbId,
        ownerId: this.currentUser.uid,
        schoolName: (data.schoolSettings?.school_name || 'Trường THCS').slice(0, 200),
        schoolYear: (data.schoolSettings?.school_year || '2026-2027').slice(0, 50),
        semester: data.schoolSettings?.semester || 1,
        data: jsonPayload,
        version: (data.timetableVersions?.[0]?.version_code || 'V1.0').slice(0, 50),
        updatedAt: new Date().toISOString(),
        createdAt: existingSnap.exists() ? (existingSnap.data()?.createdAt || new Date().toISOString()) : new Date().toISOString(),
      };

      await setDoc(docRef, payload);
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
      return false;
    }
  }

  public async loadDatabaseFromCloud(databaseId: string): Promise<AppDatabase | null> {
    if (!this.currentUser) {
      throw new Error('Vui lòng đăng nhập Firebase để tải dữ liệu đám mây.');
    }

    const sanitizedDbId = databaseId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
    const docPath = `databases/${sanitizedDbId}`;

    try {
      const docRef = doc(db, 'databases', sanitizedDbId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const dataDoc = snap.data();
        if (dataDoc && dataDoc.data) {
          return JSON.parse(dataDoc.data) as AppDatabase;
        }
      }
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
      return null;
    }
  }

  /** Listen for cloud edits so other open browsers receive the newest database. */
  public subscribeToDatabase(
    databaseId: string,
    onUpdate: (data: AppDatabase) => void,
    onError: (error: Error) => void,
  ): () => void {
    if (!this.currentUser) throw new Error('Vui lòng đăng nhập Firebase để đồng bộ dữ liệu.');

    const sanitizedDbId = databaseId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
    const docRef = doc(db, 'databases', sanitizedDbId);
    return onSnapshot(docRef, { includeMetadataChanges: true }, (snap) => {
      if (!snap.exists() || snap.metadata.fromCache) return;
      try {
        const serialized = snap.data()?.data;
        if (typeof serialized !== 'string') return;
        onUpdate(JSON.parse(serialized) as AppDatabase);
      } catch (error) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    }, (error) => onError(error));
  }

  public async listUserCloudDatabases(): Promise<CloudDatabaseSummary[]> {
    if (!this.currentUser) return [];

    const collectionPath = 'databases';
    try {
      const q = query(
        collection(db, collectionPath),
        where('ownerId', '==', this.currentUser.uid)
      );
      const querySnap = await getDocs(q);
      const results: CloudDatabaseSummary[] = [];

      querySnap.forEach((docSnap) => {
        const d = docSnap.data();
        results.push({
          id: docSnap.id,
          ownerId: d.ownerId,
          schoolName: d.schoolName || 'Trường THCS',
          schoolYear: d.schoolYear || '2026-2027',
          semester: d.semester || 1,
          version: d.version || 'V1.0',
          updatedAt: d.updatedAt || '',
          createdAt: d.createdAt || '',
        });
      });

      return results;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
      return [];
    }
  }

  public async deleteCloudDatabase(databaseId: string): Promise<boolean> {
    if (!this.currentUser) {
      throw new Error('Vui lòng đăng nhập để xóa CSDL đám mây.');
    }

    const sanitizedDbId = databaseId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
    const docPath = `databases/${sanitizedDbId}`;

    try {
      await deleteDoc(doc(db, 'databases', sanitizedDbId));
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
      return false;
    }
  }
}

export const firebaseService = FirebaseService.getInstance();
