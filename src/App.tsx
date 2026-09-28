import React, { useState, useEffect, useMemo } from 'react';
import { StorageService, storage } from './db/storage';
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
import { TestRunnerModal } from './components/TestRunnerModal';
import { ExportModal } from './components/ExportModal';
import { FirebaseModal } from './components/FirebaseModal';
import { testConnection } from './firebase/config';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [currentRole, setCurrentRole] = useState<UserRole>('ADMIN');
  const [versionNonce, setVersionNonce] = useState<number>(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Modals state
  const [isAutoSchedulerOpen, setIsAutoSchedulerOpen] = useState(false);
  const [isTestRunnerOpen, setIsTestRunnerOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isFirebaseModalOpen, setIsFirebaseModalOpen] = useState(false);
  const [importModalType, setImportModalType] = useState<any | null>(null);

  // Initialize engine once (storage is a singleton)
  const engine = useMemo(() => new SchedulingEngine(storage), []);

  // Test Firebase connection
  useEffect(() => {
    testConnection();
  }, []);

  // Subscribe to storage changes
  useEffect(() => {
    const unsubscribe = storage.subscribe(() => {
      setVersionNonce((n) => n + 1);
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

  const handleOpenImport = (type: any) => {
    setImportModalType(type);
  };

  const handleTabChange = (tab: NavTab) => {
    if (tab === 'auto_scheduler') {
      setIsAutoSchedulerOpen(true);
    } else {
      setActiveTab(tab);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Top Navbar */}
      <Navbar
        currentRole={currentRole}
        onRoleChange={(role) => {
          setCurrentRole(role);
          storage.setUserRole(role);
        }}
        onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
        onOpenTestRunner={() => setIsTestRunnerOpen(true)}
        onOpenExport={() => setIsExportModalOpen(true)}
        onOpenFirebase={() => setIsFirebaseModalOpen(true)}
        onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        storage={storage}
      />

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
        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 overflow-y-auto max-w-7xl mx-auto w-full">
          {activeTab === 'dashboard' && (
            <DashboardView
              storage={storage}
              onNavigate={(tab) => handleTabChange(tab)}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
              onOpenTestRunner={() => setIsTestRunnerOpen(true)}
              diagnostics={diagnostics}
            />
          )}

          {activeTab === 'master_timetable' && (
            <MasterTimetableView
              storage={storage}
              engine={engine}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
            />
          )}

          {activeTab === 'class_timetable' && (
            <TimetableEditor
              storage={storage}
              engine={engine}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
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
            <TeacherAvailabilityView storage={storage} />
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
              onNavigate={(tab) => setActiveTab(tab)}
              onOpenAutoScheduler={() => setIsAutoSchedulerOpen(true)}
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
        isOpen={isAutoSchedulerOpen}
        onClose={() => setIsAutoSchedulerOpen(false)}
        storage={storage}
        engine={engine}
        onSuccess={() => {
          setActiveTab('class_timetable');
        }}
      />

      <ExcelImportModal
        isOpen={importModalType !== null}
        onClose={() => setImportModalType(null)}
        importType={importModalType || 'CLASSES'}
        storage={storage}
        onSuccess={() => {
          setVersionNonce((n) => n + 1);
        }}
      />

      <TestRunnerModal
        isOpen={isTestRunnerOpen}
        onClose={() => setIsTestRunnerOpen(false)}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        storage={storage}
      />

      <FirebaseModal
        isOpen={isFirebaseModalOpen}
        onClose={() => setIsFirebaseModalOpen(false)}
        storage={storage}
        onDatabaseLoaded={() => {
          setVersionNonce((n) => n + 1);
        }}
      />
    </div>
  );
}
