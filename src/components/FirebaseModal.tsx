import React, { useState, useEffect } from 'react';
import {
  Cloud,
  CloudUpload,
  CloudDownload,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Database,
  LogIn,
  LogOut,
  RefreshCw,
  HardDrive,
} from 'lucide-react';
import { firebaseService, CloudDatabaseSummary } from '../firebase/firebaseService';
import { StorageService } from '../db/storage';
import { User as FirebaseUser } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

interface FirebaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  storage: StorageService;
  onDatabaseLoaded: () => void;
}

export const FirebaseModal: React.FC<FirebaseModalProps> = ({
  isOpen,
  onClose,
  storage,
  onDatabaseLoaded,
}) => {
  const [user, setUser] = useState<FirebaseUser | null>(firebaseService.getCurrentUser());
  const [cloudDbs, setCloudDbs] = useState<CloudDatabaseSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [dbNameInput, setDbNameInput] = useState('');

  useEffect(() => {
    const unsub = firebaseService.subscribeAuth((u) => {
      setUser(u);
      if (u) {
        loadCloudList();
      } else {
        setCloudDbs([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (isOpen && user) {
      loadCloudList();
      const school = storage.getSchoolSettings();
      setDbNameInput(`tkb_${school.school_code || 'thcs'}_${school.school_year || '2026'}_hk${school.semester || 1}`);
    }
  }, [isOpen, user]);

  const loadCloudList = async () => {
    setLoading(true);
    try {
      const list = await firebaseService.listUserCloudDatabases();
      setCloudDbs(list);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    setActionMessage(null);
    try {
      await firebaseService.loginWithGoogle();
      setActionMessage({ type: 'success', text: 'Đăng nhập Google thành công qua Firebase!' });
    } catch (err: any) {
      setActionMessage({ type: 'error', text: `Lỗi đăng nhập: ${err.message || 'Không thể đăng nhập'}` });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await firebaseService.logout();
      setActionMessage({ type: 'success', text: 'Đã đăng xuất khỏi Firebase.' });
    } catch (err: any) {
      setActionMessage({ type: 'error', text: `Lỗi đăng xuất: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToCloud = async () => {
    if (!user) {
      setActionMessage({ type: 'error', text: 'Vui lòng đăng nhập Google trước khi lưu lên đám mây.' });
      return;
    }

    const dbId = dbNameInput.trim() || 'default_school_db';
    setLoading(true);
    setActionMessage(null);
    try {
      const currentFullDb = storage.getFullDatabase();
      const ok = await firebaseService.saveDatabaseToCloud(dbId, currentFullDb);
      if (ok) {
        setActionMessage({ type: 'success', text: `Đã lưu thành công CSDL lên Firebase Firestore [${dbId}]!` });
        await loadCloudList();
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: `Lỗi lưu đám mây: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  const handleLoadFromCloud = async (dbId: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn tải CSDL [${dbId}] từ Firebase về ứng dụng? Dữ liệu hiện tại sẽ được ghi đè bằng bản sao trên đám mây.`)) {
      return;
    }

    setLoading(true);
    setActionMessage(null);
    try {
      const cloudData = await firebaseService.loadDatabaseFromCloud(dbId);
      if (cloudData) {
        storage.restoreDatabase(cloudData);
        onDatabaseLoaded();
        setActionMessage({ type: 'success', text: `Đã tải và khôi phục thành công dữ liệu từ Firebase [${dbId}]!` });
      } else {
        setActionMessage({ type: 'error', text: 'Không tìm thấy dữ liệu trên đám mây.' });
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: `Lỗi tải CSDL: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCloud = async (dbId: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn XÓA bản lưu [${dbId}] trên Firebase Firestore?`)) {
      return;
    }

    setLoading(true);
    setActionMessage(null);
    try {
      await firebaseService.deleteCloudDatabase(dbId);
      setActionMessage({ type: 'success', text: `Đã xóa thành công bản lưu [${dbId}] trên đám mây.` });
      await loadCloudList();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: `Lỗi xóa CSDL: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-md shadow-orange-500/20">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                Đồng bộ & Lưu trữ Đám mây Firebase
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                  Firestore Live
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Lưu trữ và đồng bộ dữ liệu thời khóa biểu an toàn trên Google Firebase Cloud
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-sm text-slate-700">
          {/* Action Message Banner */}
          {actionMessage && (
            <div
              className={`p-3 rounded-xl flex items-center gap-2 text-xs sm:text-sm font-medium ${
                actionMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {actionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </div>
          )}

          {/* Firebase Project Info Card */}
          <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-amber-600" />
                <span className="font-semibold text-slate-800 text-xs sm:text-sm">
                  Firebase Project: <code className="text-amber-700 font-mono">{firebaseConfig.projectId}</code>
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Database: <span className="font-mono">{firebaseConfig.firestoreDatabaseId || '(default)'}</span>
              </p>
            </div>

            {/* Auth status / Login button */}
            <div>
              {user ? (
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <p className="font-medium text-xs text-slate-800 truncate max-w-[140px]">
                      {user.displayName || user.email}
                    </p>
                    <span className="text-[10px] text-emerald-600 font-semibold flex items-center justify-end gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                      Đã kết nối
                    </span>
                  </div>
                  <button
                    onClick={handleLogout}
                    disabled={loading}
                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    title="Đăng xuất"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleLogin}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs rounded-lg border border-slate-300 shadow-2xs transition-all cursor-pointer"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin text-amber-600" /> : <LogIn className="w-4 h-4 text-amber-600" />}
                  <span>Đăng nhập Google</span>
                </button>
              )}
            </div>
          </div>

          {/* Section: Save Current DB to Cloud */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <CloudUpload className="w-4 h-4 text-blue-600" />
              Lưu CSDL hiện tại lên Firebase Cloud
            </h3>
            <p className="text-xs text-slate-500">
              Sao lưu toàn bộ thiết lập trường, giáo viên, môn học, phân công và các phiên bản TKB lên đám mây.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={dbNameInput}
                onChange={(e) => setDbNameInput(e.target.value)}
                placeholder="Nhập mã định danh CSDL (vd: tkb_thcs_2026_hk1)"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
              />
              <button
                onClick={handleSaveToCloud}
                disabled={loading || !user}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 disabled:opacity-50 text-white font-medium text-xs rounded-lg shadow-xs shadow-orange-500/20 transition-all cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
                <span>Lưu lên Firebase</span>
              </button>
            </div>
            {!user && (
              <p className="text-[11px] text-amber-600">
                * Cần bấm <strong>Đăng nhập Google</strong> phía trên để kích hoạt quyền lưu đám mây.
              </p>
            )}
          </div>

          {/* Section: Saved Databases on Cloud */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-emerald-600" />
                Danh sách bản lưu trên Đám mây ({cloudDbs.length})
              </h3>
              <button
                onClick={loadCloudList}
                disabled={loading || !user}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-xs flex items-center gap-1"
                title="Làm mới danh sách"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {loading && cloudDbs.length === 0 ? (
              <div className="py-8 flex flex-col items-center justify-center text-slate-400 gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
                <span className="text-xs">Đang tải danh sách từ Firebase...</span>
              </div>
            ) : cloudDbs.length === 0 ? (
              <div className="py-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-lg text-xs">
                {user ? 'Chưa có bản sao lưu nào trên đám mây. Hãy đặt tên và bấm "Lưu lên Firebase".' : 'Vui lòng đăng nhập Google để xem danh sách sao lưu đám mây của bạn.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                {cloudDbs.map((dbSummary) => (
                  <div key={dbSummary.id} className="p-3 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-xs truncate">{dbSummary.id}</span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-100 text-slate-600 font-mono">
                          {dbSummary.version}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {dbSummary.schoolName} • Năm học {dbSummary.schoolYear} (HK{dbSummary.semester})
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Cập nhật: {new Date(dbSummary.updatedAt).toLocaleString('vi-VN')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleLoadFromCloud(dbSummary.id)}
                        disabled={loading}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
                        title="Tải CSDL này về máy"
                      >
                        <CloudDownload className="w-3.5 h-3.5" />
                        <span>Khôi phục</span>
                      </button>
                      <button
                        onClick={() => handleDeleteCloud(dbSummary.id)}
                        disabled={loading}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        title="Xóa bản lưu này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Hệ thống cơ sở dữ liệu Firebase Cloud sẵn sàng</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-medium rounded-lg transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
