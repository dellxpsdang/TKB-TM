import React, { useState } from 'react';
import {
  DoorOpen,
  Plus,
  Edit2,
  Trash2,
  Search,
} from 'lucide-react';
import { Room, RoomType } from '../types';
import { StorageService } from '../db/storage';

interface RoomManagementViewProps {
  storage: StorageService;
}

export const RoomManagementView: React.FC<RoomManagementViewProps> = ({ storage }) => {
  const db = storage.getDB();
  const rooms = db.rooms;

  const [searchTerm, setSearchTerm] = useState('');
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('STANDARD');
  const [capacity, setCapacity] = useState<number>(45);
  const [isSpecialized, setIsSpecialized] = useState<boolean>(false);

  const filteredRooms = rooms.filter(
    (r) =>
      r.room_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.room_code.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const openAddModal = () => {
    setEditingRoom(null);
    setCode('');
    setName('');
    setRoomType('STANDARD');
    setCapacity(45);
    setIsSpecialized(false);
    setIsModalOpen(true);
  };

  const openEditModal = (r: Room) => {
    setEditingRoom(r);
    setCode(r.room_code);
    setName(r.room_name);
    setRoomType(r.room_type);
    setCapacity(r.capacity);
    setIsSpecialized(r.is_specialized);
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || !name) return;

    const roomItem: Room = {
      id: editingRoom ? editingRoom.id : `room-${code.toLowerCase().replace(/\s+/g, '')}`,
      room_code: code.toUpperCase(),
      room_name: name,
      room_type: roomType,
      capacity,
      is_specialized: isSpecialized || roomType !== 'STANDARD',
      active: true,
      created_at: editingRoom ? editingRoom.created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    storage.saveRoom(roomItem);
    setIsModalOpen(false);
  };

  const handleDelete = (id: string) => {
    if (confirm('Bạn có chắc chắn muốn xóa phòng học này?')) {
      storage.deleteRoom(id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <DoorOpen className="w-5 h-5 text-emerald-600" />
            <span>QUẢN LÝ PHÒNG HỌC & PHÒNG BỘ MÔN</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản lý phòng tiêu chuẩn, phòng máy vi tính Tin học (PM01, PM02), Sân GDTC, Phòng thí nghiệm KHTN
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Thêm Phòng Mới</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
          <div className="relative w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm kiếm mã phòng, tên phòng..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <span className="text-xs text-slate-500 font-medium">Hiển thị {filteredRooms.length} phòng</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200 uppercase text-[11px]">
              <tr>
                <th className="p-3.5">Mã Phòng</th>
                <th className="p-3.5">Tên Phòng Học</th>
                <th className="p-3.5">Loại Phòng</th>
                <th className="p-3.5">Phòng Chuyên Dụng</th>
                <th className="p-3.5 text-center">Sức Chứa (HS)</th>
                <th className="p-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filteredRooms.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3.5 font-bold text-emerald-600 text-sm">{r.room_code}</td>
                  <td className="p-3.5 text-slate-900 font-semibold">{r.room_name}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-800">
                      {r.room_type}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        r.is_specialized ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {r.is_specialized ? 'Chuyên dụng' : 'Tiêu chuẩn'}
                    </span>
                  </td>
                  <td className="p-3.5 text-center font-bold text-slate-700">{r.capacity} chỗ</td>
                  <td className="p-3.5 text-right space-x-1">
                    <button
                      onClick={() => openEditModal(r)}
                      className="p-1 text-slate-600 hover:text-emerald-600 rounded-md hover:bg-slate-100"
                      title="Chỉnh sửa"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(r.id)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-slate-100"
                      title="Xóa"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in">
            <h3 className="text-base font-bold text-slate-900 mb-4">
              {editingRoom ? 'CẬP NHẬT PHÒNG HỌC' : 'THÊM PHÒNG HỌC MỚI'}
            </h3>
            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã phòng (VD: PH01, PM01, SAN_GDTC):</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold uppercase"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên phòng học:</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Loại phòng:</label>
                <select
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value as RoomType)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                >
                  <option value="STANDARD">Phòng học lớp tiêu chuẩn (STANDARD)</option>
                  <option value="PM_TIN">Phòng máy vi tính Tin học (PM_TIN)</option>
                  <option value="SAN_GDTC">Sân tập Thể dục Thể thao (SAN_GDTC)</option>
                  <option value="LAB_KHTN">Phòng thí nghiệm KHTN (LAB_KHTN)</option>
                  <option value="HOITRUONG">Hội trường đa năng (HOITRUONG)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Sức chứa tối đa (học sinh):</label>
                <input
                  type="number"
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSpecialized || roomType !== 'STANDARD'}
                    onChange={(e) => setIsSpecialized(e.target.checked)}
                    className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                  />
                  <span>Phòng chuyên dụng (kiểm tra xung đột phòng khi xếp TKB)</span>
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg font-bold text-white bg-emerald-600 hover:bg-emerald-700"
                >
                  Lưu Phòng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
