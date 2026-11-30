import React, { useState } from 'react';
import {
  Settings,
  Sliders,
  Save,
  RotateCcw,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';
import { SchoolSettings, SchedulingConfig, DAYS_OF_WEEK, DAY_NAMES } from '../types';
import { StorageService } from '../db/storage';

interface SchoolSettingsViewProps {
  storage: StorageService;
}

export const SchoolSettingsView: React.FC<SchoolSettingsViewProps> = ({ storage }) => {
  const db = storage.getDB();
  const [settings, setSettings] = useState<SchoolSettings>({ ...db.schoolSettings });
  const [config, setConfig] = useState<SchedulingConfig>({ ...db.schedulingConfig });
  const [isSaved, setIsSaved] = useState(false);

  const handleSaveAll = (e: React.FormEvent) => {
    e.preventDefault();
    storage.updateSchoolSettings(settings);
    storage.updateSchedulingConfig(config);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handleResetWeights = () => {
    setConfig({
      ...config,
      weight_reduce_full_day: 100,
      weight_reduce_teacher_gaps: 90,
      weight_reduce_isolated_periods: 80,
      weight_distribute_evenly: 70,
      weight_max_consecutive_periods: 60,
      weight_prefer_session: 50,
      weight_prefer_double_period: 40,
      minimum_afternoon_periods: 2,
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600" />
            <span>CẤU HÌNH TRƯỜNG HỌC & TRỌNG SỐ TỐI ƯU HÓA TKB</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Thiết lập thông tin năm học, số tiết/buổi, số tiết chiều tối thiểu và trọng số các ràng buộc mềm
          </p>
        </div>

        {isSaved && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold animate-in fade-in">
            <CheckCircle2 className="w-4 h-4" />
            <span>Đã lưu thành công!</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSaveAll} className="space-y-6">
        {/* School Info Box */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider border-b border-slate-200 pb-3">
            1. THÔNG TIN TRƯỜNG VÀ QUY MÔ HỌC KỲ
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tên trường học:</label>
              <input
                type="text"
                value={settings.school_name}
                onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Mã trường (School Code):</label>
              <input
                type="text"
                value={settings.school_code}
                onChange={(e) => setSettings({ ...settings, school_code: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Năm học:</label>
              <input
                type="text"
                value={settings.school_year}
                onChange={(e) => setSettings({ ...settings, school_year: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Học kỳ:</label>
              <select
                value={settings.semester}
                onChange={(e) => setSettings({ ...settings, semester: Number(e.target.value) })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold"
              >
                <option value={1}>Học kỳ 1</option>
                <option value={2}>Học kỳ 2</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Số tiết sáng tối đa:</label>
              <input
                type="number"
                min={1}
                max={5}
                value={settings.morning_periods}
                onChange={(e) => setSettings({ ...settings, morning_periods: Number(e.target.value) })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold"
              />
              <p className="text-[10px] text-slate-400 mt-1">Mặc định THCS: 5 tiết</p>
            </div>

            <div className="sm:col-span-3 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
              <h4 className="font-bold text-slate-800 mb-1">Số tiết buổi sáng theo ngày</h4>
              <p className="text-[10px] text-slate-500 mb-3">Thiết lập số tiết tối đa buổi sáng riêng cho từng ngày trong tuần.</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {DAYS_OF_WEEK.map((day) => (
                  <label key={day} className="block">
                    <span className="block font-bold text-slate-700 mb-1">{DAY_NAMES[day]}</span>
                    <input type="number" min={0} max={5}
                      value={settings.morning_periods_by_day?.[day] ?? settings.morning_periods}
                      onChange={(e) => setSettings({ ...settings, morning_periods_by_day: {
                        ...settings.morning_periods_by_day,
                        [day]: Math.max(0, Math.min(5, Number(e.target.value))),
                      } })}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-bold" />
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Số tiết chiều tối đa:</label>
              <input
                type="number"
                min={0}
                max={4}
                value={settings.afternoon_periods}
                onChange={(e) => setSettings({ ...settings, afternoon_periods: Number(e.target.value) })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold"
              />
              <p className="text-[10px] text-slate-400 mt-1">Mặc định THCS: 4 tiết</p>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Số tiết chiều tối thiểu khi có lịch (minimum_afternoon_periods):</label>
              <select
                value={settings.minimum_afternoon_periods}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings({ ...settings, minimum_afternoon_periods: val });
                  setConfig({ ...config, minimum_afternoon_periods: val });
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-bold text-blue-700"
              >
                <option value={0}>0 (Không yêu cầu gom)</option>
                <option value={1}>1 tiết</option>
                <option value={2}>2 tiết (Khuyến nghị)</option>
                <option value={3}>3 tiết</option>
                <option value={4}>4 tiết</option>
              </select>
              <p className="text-[10px] text-slate-400 mt-1">Tránh học sinh chỉ đi học chiều 1 tiết</p>
            </div>
          </div>
        </div>

        {/* Soft Constraint Weights (Step 35 in Requirements) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                2. CẤU HÌNH TRỌNG SỐ RÀNG BUỘC MỀM (SOFT CONSTRAINTS WEIGHTS)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Quy định mức độ ưu tiên của thuật toán khi tìm phương án tối ưu (Thang điểm 0 - 100)
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetWeights}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800"
            >
              Đặt lại mặc định
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {/* Weight 1 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>1. Giảm số ngày học cả ngày (Gom môn chiều):</span>
                <span className="text-blue-600 text-sm">{config.weight_reduce_full_day}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_reduce_full_day}
                onChange={(e) => setConfig({ ...config, weight_reduce_full_day: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Weight 2 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>2. Giảm tiết trống của Giáo viên (Window Gaps):</span>
                <span className="text-blue-600 text-sm">{config.weight_reduce_teacher_gaps}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_reduce_teacher_gaps}
                onChange={(e) => setConfig({ ...config, weight_reduce_teacher_gaps: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Weight 3 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>3. Giảm tiết rời / đơn lẻ cho Giáo viên (1 tiết/buổi):</span>
                <span className="text-blue-600 text-sm">{config.weight_reduce_isolated_periods}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_reduce_isolated_periods}
                onChange={(e) => setConfig({ ...config, weight_reduce_isolated_periods: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Weight 4 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>4. Phân bố môn học đều trong tuần:</span>
                <span className="text-blue-600 text-sm">{config.weight_distribute_evenly}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_distribute_evenly}
                onChange={(e) => setConfig({ ...config, weight_distribute_evenly: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Weight 5 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>5. Hạn chế dạy quá nhiều tiết liên tiếp (&gt;4 tiết):</span>
                <span className="text-blue-600 text-sm">{config.weight_max_consecutive_periods}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_max_consecutive_periods}
                onChange={(e) => setConfig({ ...config, weight_max_consecutive_periods: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Weight 6 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>6. Ưu tiên buổi học mong muốn (preferred_session):</span>
                <span className="text-blue-600 text-sm">{config.weight_prefer_session}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_prefer_session}
                onChange={(e) => setConfig({ ...config, weight_prefer_session: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Weight 7 */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>7. Ưu tiên tiết đôi cho môn có ≥ 4 tiết/tuần:</span>
                <span className="text-blue-600 text-sm">{config.weight_prefer_double_period}</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={config.weight_prefer_double_period}
                onChange={(e) => setConfig({ ...config, weight_prefer_double_period: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-extrabold text-xs text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/30 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>LƯU TOÀN BỘ CẤU HÌNH</span>
          </button>
        </div>
      </form>
    </div>
  );
};
