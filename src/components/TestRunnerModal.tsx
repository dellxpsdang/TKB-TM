import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { SchedulingTestSuite, TestResult } from '../tests/schedulingTests';

interface TestRunnerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TestRunnerModal: React.FC<TestRunnerModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState<TestResult[]>(() => SchedulingTestSuite.runAllTests());

  const handleRunTests = () => {
    setIsRunning(true);
    setTimeout(() => {
      const res = SchedulingTestSuite.runAllTests();
      setResults(res);
      setIsRunning(false);
    }, 400);
  };

  const passedCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 bg-gradient-to-r from-purple-900 to-indigo-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/30 flex items-center justify-center border border-purple-400/30">
              <ShieldCheck className="w-5 h-5 text-purple-300" />
            </div>
            <div>
              <h2 className="text-base font-bold">BỘ 12 BÀI KIỂM THỬ THUẬT TOÁN (AUTOMATED TEST SUITE)</h2>
              <p className="text-xs text-purple-200">
                Xác thực các ràng buộc cứng (Hard constraints) và ràng buộc mềm (Soft constraints)
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-purple-200 hover:text-white hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Status Banner */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl font-black text-slate-900">
                {passedCount} / {totalCount}
              </span>
              <div>
                <p className="font-bold text-slate-800">
                  {passedCount === totalCount ? '🎉 Toàn bộ 12 Test Cases ĐỀU ĐẠT CHUẨN!' : 'Có bài test không đạt'}
                </p>
                <p className="text-slate-500 text-[11px]">Bao gồm kiểm tra phòng, giáo viên, tuần chẵn/lẻ, tiết đôi, khóa cứng</p>
              </div>
            </div>
            <button
              onClick={handleRunTests}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 cursor-pointer shadow-sm"
            >
              <RotateCcw className={`w-4 h-4 ${isRunning ? 'animate-spin' : ''}`} />
              <span>Chạy lại tất cả</span>
            </button>
          </div>

          {/* Test items */}
          <div className="space-y-2.5">
            {results.map((t) => (
              <div
                key={t.id}
                className={`p-3.5 rounded-xl border flex items-start gap-3 transition-all ${
                  t.passed
                    ? 'bg-emerald-50/50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50/50 border-red-200 text-red-950'
                }`}
              >
                {t.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-xs">{t.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black ${
                        t.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {t.passed ? 'PASSED' : 'FAILED'}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1 font-medium">{t.message}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
