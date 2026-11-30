import React, { useState, useEffect, useMemo } from 'react';
import { storage, LEGACY_STORAGE_KEY } from './db/storage';
import type { AppDatabase } from './db/storage';
import { SchedulingEngine } from './engine/SchedulingEngine';
import { DiagnosticService } from './engine/DiagnosticService';
import { UserRole, DiagnosticItem } from './types';
import { Navbar } from './components/Navbar';
import { Sidebar, NavTab } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { DashboardView } from './components/DashboardView';
import { MasterTimetableView } from './components/MasterTimetableView';
import { TimetableEditor } from './components/TimetableEditor';
import { TeacherTimetableView } from './components/TeacherTimetableView';
import { ClassManagementView } from './components/ClassManagementView';
import { TeacherManagementView } from './components/TeacherManagementView';
import { SubjectManagementView } from './components/SubjectManagementView';
import { RoomManagementView } from './components/RoomManagementView';
import { AssignmentManagementView } from './components/AssignmentManagementView';
import { TeacherAvailabilityView } from './components/TeacherAvailabilityView';
import { TeachingRequirementsView } from './components/TeachingRequirementsView';
import { FixedPeriodsView } from './components/FixedPeriodsView';
import { DiagnosticView } from './components/DiagnosticView';
import { VersionManagerView } from './components/VersionManagerView';
import { SchoolSettingsView } from './components/SchoolSettingsView';
import { AcademicWeeksView } from './components/AcademicWeeksView';
import { AutoSchedulerModal } from './components/AutoSchedulerModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { ExportModal } from './components/ExportModal';
import { FirebaseModal } from './components/FirebaseModal';
import { AccountAccessModal } from './components/AccountAccessModal';
import { BackupModal } from './components/BackupModal';
import { firebaseService, PRIMARY_DATABASE_ID } from './firebase/firebaseService';
import type { User as FirebaseUser } from 'firebase/auth';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [currentRole, setCurrentRole] = useState<Extract<UserRole, 'ADMIN' | 'VIEWER'> | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(firebaseService.getCurrentUser());
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [cloudLoadState, setCloudLoadState] = useState<'checking' | 'loading' | 'ready' | 'syncing' | 'offline' | 'error'>('checking');
  const [cloudReloadNonce, setCloudReloadNonce] = useState(0);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [versionNonce, setVersionNonce] = useState<number>(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Modals state
  const [isAutoSchedulerOpen, setIsAutoSchedulerOpen] = useState(false);
  const [focusedTeacherId, setFocusedTeacherId] = useState<string>();
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isFirebaseModalOpen, setIsFirebaseModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [importModalType, setImportModalType] = useState<any | null>(null);

  // Initialize engine once (storage is a singleton)
  const engine = useMemo(() => new SchedulingEngine(storage), []);

  useEffect(() => {
    return firebaseService.subscribeAuth((user) => {
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!firebaseAuthReady) return;
    if (!firebaseUser) {
      storage.setDatabaseWriter(null);
      setCloudLoadState('offline');
      return;
    }

    let cancelled = false;
    let unsubscribeCloud: (() => void) | null = null;
    storage.setDatabaseWriter(null);
    setDatabaseError(null);
    setCloudLoadState('loading');

    const connectDatabase = async () => {
      try {
        const cloudDatabase = await firebaseService.loadDatabaseFromCloud(PRIMARY_DATABASE_ID);
        if (cancelled) return;

        if (cloudDatabase) {
          storage.initializeDatabase(cloudDatabase);
        } else {
          let legacyDatabase: AppDatabase | null = null;
          try {
            const legacyJson = localStorage.getItem(LEGACY_STORAGE_KEY);
            if (legacyJson) {
              const parsed = JSON.parse(legacyJson) as Partial<AppDatabase>;
              if (parsed.schoolSettings && Array.isArray(parsed.classes) && Array.isArray(parsed.teachers)) {
                legacyDatabase = parsed as AppDatabase;
              }
            }
          } catch (error) {
            console.warn('Could not read legacy browser data for one-time migration:', error);
          }
          if (legacyDatabase) storage.initializeDatabase(legacyDatabase);
          const initialDatabase = storage.getFullDatabase();
          const saved = await firebaseService.saveDatabaseToCloud(PRIMARY_DATABASE_ID, initialDatabase);
          if (!saved) throw new Error('Không thể khởi tạo cơ sở dữ liệu trên Firestore.');
          const verifiedDatabase = await firebaseService.loadDatabaseFromCloud(PRIMARY_DATABASE_ID);
          if (!verifiedDatabase) throw new Error('Chưa tải xác nhận được dữ liệu vừa khởi tạo từ Firebase.');
          storage.initializeDatabase(verifiedDatabase);
          try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch { /* Migration is complete in Firestore. */ }
        }

        storage.setDatabaseWriter(async (data) => {
          const saved = await firebaseService.saveDatabaseToCloud(PRIMARY_DATABASE_ID, data);
          if (!saved) throw new Error('Firestore không xác nhận lưu dữ liệu.');
        });
        unsubscribeCloud = firebaseService.subscribeToDatabase(
          PRIMARY_DATABASE_ID,
          (latestDatabase) => {
            if (!cancelled && !storage.hasPendingCloudSync()) {
              storage.initializeDatabase(latestDatabase);
              setDatabaseError(null);
            }
          },
          (error) => {
            if (!cancelled) setDatabaseError(error.message);
          },
        );
        setCloudLoadState(storage.hasPendingCloudSync() ? 'syncing' : 'ready');
      } catch (error) {
        if (!cancelled) {
          storage.setDatabaseWriter(null);
          setDatabaseError(error instanceof Error ? error.message : String(error));
          setCloudLoadState('error');
        }
      }
    };

    void connectDatabase();
    return () => {
      cancelled = true;
      unsubscribeCloud?.();
    };
  }, [firebaseUser?.uid, firebaseAuthReady, cloudReloadNonce]);

  // Subscribe to storage changes
  useEffect(() => {
    const unsubscribe = storage.subscribe(() => {
      setVersionNonce((n) => n + 1);
      setCloudLoadState((state) => state === 'syncing' && !storage.hasPendingCloudSync() && !storage.getPersistenceError() ? 'ready' : state);
    });
    return () => unsubscribe();
  }, []);

  // Diagnostics check
  const diagnostics: DiagnosticItem[] = useMemo(() => {
    return DiagnosticService.runPreFlightCheck(storage);
  }, [versionNonce]);

  const conflicts = useMemo(() => {
    const entries = storage.getTimetableEntries();
    return engine.detectConflicts(entries);
  }, [engine, versionNonce]);

  const errorCount = diagnostics.filter((d) => d.level === 'ERROR').length;
  const cloudEntryBlocked = currentRole === 'ADMIN' && (
    !firebaseUser || cloudLoadState !== 'ready' || storage.hasPendingCloudSync() || Boolean(storage.getPersistenceError())
  );

  const handleOpenImport = (type: any) => {
    if (currentRole !== 'ADMIN') return;
    setImportModalType(type);
  };

  const handleTabChange = (tab: NavTab) => {
    if (currentRole === 'VIEWER' && !['master_timetable', 'class_timetable', 'teacher_timetable', 'diagnostics'].includes(tab)) return;
    if (tab !== 'teacher_availability') setFocusedTeacherId(undefined);
    if (tab === 'auto_scheduler') {
      if (currentRole !== 'ADMIN') return;
      setIsAutoSchedulerOpen(true);
    } else {
      setActiveTab(tab);
    }
  };

  const handleLogout = () => {
    storage.setUserRole('VIEWER');
    setCurrentRole(null);
    setActiveTab('dashboard');
    setIsAutoSchedulerOpen(false);
    setIsExportModalOpen(false);
    setIsFirebaseModalOpen(false);
    setIsBackupModalOpen(false);
    setIsAccountModalOpen(false);
  };

  if (!currentRole) {
    return <>
      {databaseError && <div role="status" className="fixed bottom-3 left-3 right-3 z-[110] mx-auto max-w-xl rounded-lg bg-amber-50 p-3 text-center text-xs text-amber-900 shadow">Đang dùng dữ liệu đã lưu trên máy; Firestore chưa kết nối: {databaseError}</div>}
      <AccountAccessModal mode="login" onAuthenticated={(role) => {
      storage.setUserRole(role);
      setCurrentRole(role);
      setActiveTab(role === 'ADMIN' ? 'dashboard' : 'master_timetable');
      }} />
    </>;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Top Navbar */}
      <Navbar
        currentRole={currentRole}
        onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
        onOpenExport={() => setIsExportModalOpen(true)}
        onOpenFirebase={() => setIsFirebaseModalOpen(true)}
        onOpenBackup={() => setIsBackupModalOpen(true)}
        onOpenAccount={() => setIsAccountModalOpen(true)}
        onLogout={handleLogout}
        onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        storage={storage}
      />

      {!firebaseUser && window.location.hostname === 'localhost' && window.location.port && window.location.port !== '3000' && (
        <div role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-semibold text-amber-950">
          Bạn đang mở ứng dụng ở cổng {window.location.port}; dữ liệu lưu trên trình duyệt không dùng chung giữa các cổng. Dữ liệu cũ vẫn ở cổng 3000.{' '}
          <a className="underline font-black" href="http://localhost:3000/">Quay lại ứng dụng có dữ liệu cũ</a>
        </div>
      )}
      {!firebaseUser && <div className="border-b border-blue-100 bg-blue-50 px-4 py-2 text-center text-xs font-semibold text-blue-900">Đang hoạt động bằng cơ sở dữ liệu đã lưu trên thiết bị này. Kết nối Firebase trong mục Đám mây để đồng bộ giữa các thiết bị.</div>}
      {(storage.getPersistenceError() || databaseError) && <div role="alert" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-semibold text-amber-900">Dữ liệu vẫn lưu trên máy này; Firestore chưa đồng bộ: {storage.getPersistenceError() || databaseError}</div>}

      {cloudEntryBlocked && <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
          <h2 className="text-lg font-black text-slate-900">Cần tải và đồng bộ Firebase trước khi nhập</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {cloudLoadState === 'checking' || cloudLoadState === 'loading' ? 'Đang tải dữ liệu mới nhất từ Firebase. Chưa thể nhập hoặc sửa dữ liệu.'
              : cloudLoadState === 'syncing' || storage.hasPendingCloudSync() ? 'Có dữ liệu đang chờ Firebase nhận. Ứng dụng sẽ tự đồng bộ lại rồi mới cho phép nhập tiếp.'
                : storage.getPersistenceError() || databaseError || (!firebaseUser ? 'Hãy kết nối tài khoản Google Firebase để lấy dữ liệu dùng chung giữa các trình duyệt.' : 'Không tải được dữ liệu Firebase. Hãy thử kết nối lại trước khi nhập.')}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {!firebaseUser && <button type="button" onClick={() => setIsFirebaseModalOpen(true)} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">Kết nối Firebase</button>}
            {firebaseUser && cloudLoadState !== 'syncing' && <button type="button" onClick={() => setCloudReloadNonce((nonce) => nonce + 1)} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">Tải lại dữ liệu Firebase</button>}
            <button type="button" onClick={() => setIsFirebaseModalOpen(true)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Mở cài đặt đồng bộ</button>
          </div>
        </section>
      </div>}

      {/* Main Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar (Desktop + Mobile Drawer) */}
        <Sidebar
          activeTab={activeTab}
          onTabChange={handleTabChange}
          currentRole={currentRole}
          conflictCount={conflicts.length}
          diagnosticErrorCount={errorCount}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        {/* Content Area */}
        <main className="min-w-0 flex-1 p-3 sm:p-6 lg:p-8 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8 overflow-y-auto max-w-7xl mx-auto w-full">
          {activeTab === 'dashboard' && (
            <DashboardView
              storage={storage}
              onNavigate={(tab, item) => {
                if (tab === 'teacher_availability' && item?.affectedEntity?.type === 'TEACHER') {
                  setFocusedTeacherId(item.affectedEntity.id);
                }
                handleTabChange(tab);
              }}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
              diagnostics={diagnostics}
            />
          )}

          {activeTab === 'master_timetable' && (
            <MasterTimetableView
              storage={storage}
              engine={engine}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
              readOnly={currentRole === 'VIEWER'}
            />
          )}

          {activeTab === 'class_timetable' && (
            <TimetableEditor
              storage={storage}
              engine={engine}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
              readOnly={currentRole === 'VIEWER'}
            />
          )}

          {activeTab === 'teacher_timetable' && (
            <TeacherTimetableView storage={storage} />
          )}

          {activeTab === 'classes' && (
            <ClassManagementView storage={storage} onOpenImport={handleOpenImport} />
          )}

          {activeTab === 'teachers' && (
            <TeacherManagementView
              storage={storage}
              onOpenImport={handleOpenImport}
              onNavigateToAvailability={() => setActiveTab('teacher_availability')}
            />
          )}

          {activeTab === 'subjects' && (
            <SubjectManagementView storage={storage} onOpenImport={handleOpenImport} />
          )}

          {activeTab === 'rooms' && (
            <RoomManagementView storage={storage} />
          )}

          {activeTab === 'assignments' && (
            <AssignmentManagementView storage={storage} onOpenImport={handleOpenImport} />
          )}

          {activeTab === 'teacher_availability' && (
            <TeacherAvailabilityView storage={storage} initialTeacherId={focusedTeacherId} />
          )}

          {activeTab === 'teaching_requirements' && (
            <TeachingRequirementsView storage={storage} />
          )}

          {activeTab === 'fixed_periods' && (
            <FixedPeriodsView storage={storage} />
          )}

          {activeTab === 'diagnostics' && (
            <DiagnosticView
              storage={storage}
              onNavigate={(tab, item) => {
                if (tab === 'teacher_availability' && item?.affectedEntity?.type === 'TEACHER') {
                  setFocusedTeacherId(item.affectedEntity.id);
                }
                handleTabChange(tab);
              }}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
              readOnly={currentRole === 'VIEWER'}
            />
          )}

          {activeTab === 'versions' && (
            <VersionManagerView
              storage={storage}
              onNavigateToTimetable={() => setActiveTab('class_timetable')}
              onOpenFirebase={() => setIsFirebaseModalOpen(true)}
            />
          )}

          {activeTab === 'settings' && (
            <SchoolSettingsView storage={storage} />
          )}

          {activeTab === 'academic_weeks' && (
            <AcademicWeeksView
              storage={storage}
              onNavigateToFixedPeriods={() => setActiveTab('fixed_periods')}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <BottomNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
        currentRole={currentRole}
        conflictCount={conflicts.length}
        diagnosticErrorCount={errorCount}
      />

      {/* Modals */}
      <AutoSchedulerModal
        isOpen={currentRole === 'ADMIN' && isAutoSchedulerOpen}
        onClose={() => setIsAutoSchedulerOpen(false)}
        storage={storage}
        engine={engine}
        onSuccess={() => {
          setActiveTab('class_timetable');
        }}
      />

      <ExcelImportModal
        isOpen={currentRole === 'ADMIN' && importModalType !== null}
        onClose={() => setImportModalType(null)}
        importType={importModalType || 'CLASSES'}
        storage={storage}
        onSuccess={() => {
          setVersionNonce((n) => n + 1);
        }}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        storage={storage}
      />

      <FirebaseModal
        isOpen={currentRole === 'ADMIN' && isFirebaseModalOpen}
        onClose={() => setIsFirebaseModalOpen(false)}
        storage={storage}
        onDatabaseLoaded={() => {
          setVersionNonce((n) => n + 1);
        }}
      />

      {isBackupModalOpen && currentRole === 'ADMIN' && <BackupModal
        storage={storage}
        onClose={() => setIsBackupModalOpen(false)}
        onRestored={() => setVersionNonce((n) => n + 1)}
      />}

      {isAccountModalOpen && <AccountAccessModal
        mode="change-password"
        currentRole={currentRole}
        onClose={() => setIsAccountModalOpen(false)}
      />}
    </div>
  );
}
