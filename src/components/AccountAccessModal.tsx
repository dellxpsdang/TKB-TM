import React, { useState } from 'react';
import { KeyRound, ShieldCheck, Eye } from 'lucide-react';
import { UserRole } from '../types';
import { localAuth } from '../auth/localAuth';

type SupportedRole = Extract<UserRole, 'ADMIN' | 'VIEWER'>;

interface AccountAccessModalProps {
  mode: 'login' | 'change-password';
  currentRole?: SupportedRole;
  onAuthenticated?: (role: SupportedRole) => void;
  onClose?: () => void;
}

export const AccountAccessModal: React.FC<AccountAccessModalProps> = ({
  mode,
  currentRole,
  onAuthenticated,
  onClose,
}) => {
  const [role, setRole] = useState<SupportedRole>(currentRole || 'ADMIN');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const valid = await localAuth.authenticate(role, password);
        if (!valid) {
          setMessage('Mật khẩu không đúng.');
          return;
        }
        onAuthenticated?.(role);
        return;
      }

      if (newPassword.length < 6) {
        setMessage('Mật khẩu mới cần có ít nhất 6 ký tự.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setMessage('Mật khẩu xác nhận chưa khớp.');
        return;
      }
      const changed = await localAuth.changePassword(currentRole!, password, newPassword);
      if (!changed) {
        setMessage('Mật khẩu hiện tại không đúng.');
        return;
      }
      setMessage('Đã đổi mật khẩu.');
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setMessage('Không thể xác thực hoặc lưu thông tin tài khoản trên Firestore.');
    } finally {
      setBusy(false);
    }
  };

  const isLogin = mode === 'login';
  const RoleIcon = role === 'ADMIN' ? ShieldCheck : Eye;

  return (
    <div className={`${isLogin ? 'fixed inset-0 z-[100] grid place-items-center bg-slate-950/75 p-4' : 'fixed inset-0 z-[100] grid place-items-center bg-slate-950/60 p-4'}`}>
      <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><RoleIcon className="h-5 w-5" /></div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{isLogin ? 'Đăng nhập hệ thống' : 'Đổi mật khẩu'}</h2>
            <p className="text-sm text-slate-500">{isLogin ? 'Chọn tài khoản để tiếp tục.' : `Tài khoản ${currentRole === 'ADMIN' ? 'Admin' : 'Xem/In'}`}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isLogin && (
            <label className="block text-sm font-medium text-slate-700">
              Tài khoản
              <select value={role} onChange={(event) => setRole(event.target.value as SupportedRole)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">
                <option value="ADMIN">Admin — quản lý và chỉnh sửa</option>
                <option value="VIEWER">Xem/In — chỉ xem, xuất và in</option>
              </select>
            </label>
          )}

          <label className="block text-sm font-medium text-slate-700">
            {isLogin ? 'Mật khẩu' : 'Mật khẩu hiện tại'}
            <input autoFocus type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isLogin ? 'current-password' : 'current-password'} required className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
          </label>

          {!isLogin && <>
            <label className="block text-sm font-medium text-slate-700">
              Mật khẩu mới
              <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={6} required className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Nhập lại mật khẩu mới
              <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={6} required className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
            </label>
          </>}

          {isLogin && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Nếu đăng nhập lần đầu, mật khẩu mặc định cho cả hai tài khoản là <strong>123456</strong>. Có thể đổi mật khẩu sau khi đăng nhập.</p>}
          {message && <p role="status" className={`text-sm ${message.startsWith('Đã đổi') ? 'text-emerald-700' : 'text-red-600'}`}>{message}</p>}

          <div className="flex justify-end gap-2 pt-1">
            {!isLogin && <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Đóng</button>}
            <button disabled={busy} type="submit" className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
              <KeyRound className="h-4 w-4" />{busy ? 'Đang xử lý…' : isLogin ? 'Đăng nhập' : 'Lưu mật khẩu'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
