import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  GraduationCap,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { FacultyDirectoryResponse, FacultyProfileItem } from '../types';
import { apiRequest } from '../utils/api';
import { BRAND_LOGO_URL } from '../utils/brand';
import {
  buildTelHref,
  buildWhatsAppHref,
  formatFacultyPhone,
  getInitials,
  validateDirectorInput,
  validateTeacherInput,
} from '../utils/faculty';

interface AdminFacultyManagerProps {
  token: string;
  onFlash: (type: 'success' | 'error', text: string) => void;
}

function readImageAsDataUrl(
  file: File,
  onSuccess: (dataUrl: string) => void,
  onError: (msg: string) => void
) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    onError('Please upload a PNG, JPG, or WebP photograph.');
    return;
  }
  if (file.size > 1_400_000) {
    onError('Photograph must be smaller than 1.4 MB.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      onSuccess(reader.result);
    }
  };
  reader.onerror = () => onError('Could not read the selected image file.');
  reader.readAsDataURL(file);
}

export function AdminFacultyManager({ token, onFlash }: AdminFacultyManagerProps) {
  const [loading, setLoading] = useState(true);
  const [teachers, setTeachers] = useState<FacultyProfileItem[]>([]);

  // Director editor form state
  const [dirName, setDirName] = useState('');
  const [dirDesignation, setDirDesignation] = useState('Founder & Director');
  const [dirMobile, setDirMobile] = useState('');
  const [dirIntro, setDirIntro] = useState('');
  const [dirPhotoUrl, setDirPhotoUrl] = useState<string | null>(null);
  const [dirIsActive, setDirIsActive] = useState(true);
  const [savingDirector, setSavingDirector] = useState(false);

  // Teacher search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Teacher add/edit modal state
  const [showTeacherModal, setShowTeacherModal] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<FacultyProfileItem | null>(null);
  const [tName, setTName] = useState('');
  const [tDesignation, setTDesignation] = useState('');
  const [tSubject, setTSubject] = useState('');
  const [tMobile, setTMobile] = useState('');
  const [tOrder, setTOrder] = useState('0');
  const [tPhotoUrl, setTPhotoUrl] = useState<string | null>(null);
  const [tIsActive, setTIsActive] = useState(true);
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Inline safe delete confirmation + busy toggles
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyTeacherId, setBusyTeacherId] = useState<number | null>(null);

  const loadFaculty = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<FacultyDirectoryResponse>('/api/owner/faculty', { token });
      if (data.director) {
        setDirName(data.director.fullName);
        setDirDesignation(data.director.designation || 'Founder & Director');
        setDirMobile(data.director.mobileNumber);
        setDirIntro(data.director.shortIntro || '');
        setDirPhotoUrl(data.director.photoUrl);
        setDirIsActive(data.director.isActive);
      }
      setTeachers(data.teachers || []);
    } catch (err: any) {
      onFlash('error', err?.message || 'Failed to load Director & Teachers profiles.');
    } finally {
      setLoading(false);
    }
  }, [token, onFlash]);

  useEffect(() => {
    loadFaculty();
  }, [loadFaculty]);

  function handleDirectorPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    readImageAsDataUrl(
      file,
      (url) => setDirPhotoUrl(url),
      (msg) => onFlash('error', msg)
    );
    e.target.value = '';
  }

  async function handleSaveDirector(e: FormEvent) {
    e.preventDefault();
    const validation = validateDirectorInput({
      fullName: dirName,
      designation: dirDesignation,
      mobileNumber: dirMobile,
      shortIntro: dirIntro,
      photoUrl: dirPhotoUrl,
      isActive: dirIsActive,
    });
    if (!validation.ok) {
      onFlash('error', validation.error);
      return;
    }

    setSavingDirector(true);
    try {
      const res = await apiRequest<{ director: FacultyProfileItem }>('/api/owner/faculty/director', {
        method: 'PUT',
        token,
        body: validation.data,
      });
      setDirName(res.director.fullName);
      setDirDesignation(res.director.designation);
      setDirMobile(res.director.mobileNumber);
      setDirIntro(res.director.shortIntro || '');
      setDirPhotoUrl(res.director.photoUrl);
      setDirIsActive(res.director.isActive);
      onFlash('success', 'Director profile updated and synced to Student Dashboard.');
    } catch (err: any) {
      onFlash('error', err?.message || 'Could not update Director profile.');
    } finally {
      setSavingDirector(false);
    }
  }

  function openAddTeacherModal() {
    setEditingTeacher(null);
    setTName('');
    setTDesignation('Senior Mathematics Faculty');
    setTSubject('');
    setTMobile('');
    setTOrder(String(teachers.length + 1));
    setTPhotoUrl(null);
    setTIsActive(true);
    setModalError(null);
    setShowTeacherModal(true);
  }

  function openEditTeacherModal(teacher: FacultyProfileItem) {
    setEditingTeacher(teacher);
    setTName(teacher.fullName);
    setTDesignation(teacher.designation);
    setTSubject(teacher.subject || '');
    setTMobile(teacher.mobileNumber);
    setTOrder(String(teacher.displayOrder ?? 0));
    setTPhotoUrl(teacher.photoUrl);
    setTIsActive(teacher.isActive);
    setModalError(null);
    setShowTeacherModal(true);
  }

  function handleTeacherPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    readImageAsDataUrl(
      file,
      (url) => {
        setTPhotoUrl(url);
        setModalError(null);
      },
      (msg) => setModalError(msg)
    );
    e.target.value = '';
  }

  async function handleSaveTeacher(e: FormEvent) {
    e.preventDefault();
    setModalError(null);
    const validation = validateTeacherInput({
      fullName: tName,
      designation: tDesignation,
      subject: tSubject,
      mobileNumber: tMobile,
      photoUrl: tPhotoUrl,
      isActive: tIsActive,
      displayOrder: tOrder,
    });

    if (!validation.ok) {
      setModalError(validation.error);
      return;
    }

    setSavingTeacher(true);
    try {
      if (editingTeacher) {
        await apiRequest<{ teacher: FacultyProfileItem }>(
          `/api/owner/faculty/teachers/${editingTeacher.id}`,
          {
            method: 'PUT',
            token,
            body: validation.data,
          }
        );
        onFlash('success', `Updated teacher profile for ${validation.data.fullName}.`);
      } else {
        await apiRequest<{ teacher: FacultyProfileItem }>('/api/owner/faculty/teachers', {
          method: 'POST',
          token,
          body: validation.data,
        });
        onFlash('success', `Added ${validation.data.fullName} to Our Expert Faculty.`);
      }
      setShowTeacherModal(false);
      await loadFaculty();
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save teacher profile.');
    } finally {
      setSavingTeacher(false);
    }
  }

  async function handleToggleTeacherStatus(teacher: FacultyProfileItem) {
    setBusyTeacherId(teacher.id);
    try {
      const nextActive = !teacher.isActive;
      const res = await apiRequest<{ teacher: FacultyProfileItem }>(
        `/api/owner/faculty/teachers/${teacher.id}/status`,
        {
          method: 'PUT',
          token,
          body: { isActive: nextActive },
        }
      );
      setTeachers((prev) => prev.map((t) => (t.id === teacher.id ? res.teacher : t)));
      onFlash(
        'success',
        `${teacher.fullName} is now ${nextActive ? 'Active (visible to students)' : 'Inactive (hidden from students)'}.`
      );
    } catch (err: any) {
      onFlash('error', err?.message || 'Could not change teacher status.');
    } finally {
      setBusyTeacherId(null);
    }
  }

  async function handleDeleteTeacher(teacher: FacultyProfileItem) {
    setBusyTeacherId(teacher.id);
    try {
      await apiRequest(`/api/owner/faculty/teachers/${teacher.id}`, {
        method: 'DELETE',
        token,
      });
      setTeachers((prev) => prev.filter((t) => t.id !== teacher.id));
      setConfirmDeleteId(null);
      onFlash('success', `Deleted teacher profile: ${teacher.fullName}.`);
    } catch (err: any) {
      onFlash('error', err?.message || 'Could not delete teacher profile.');
    } finally {
      setBusyTeacherId(null);
    }
  }

  const activeTeachersCount = teachers.filter((t) => t.isActive).length;
  const inactiveTeachersCount = teachers.length - activeTeachersCount;

  const filteredTeachers = teachers.filter((t) => {
    if (statusFilter === 'active' && !t.isActive) return false;
    if (statusFilter === 'inactive' && t.isActive) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.fullName.toLowerCase().includes(q) ||
      t.designation.toLowerCase().includes(q) ||
      (t.subject || '').toLowerCase().includes(q) ||
      t.mobileNumber.includes(q)
    );
  });

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading Director & Teachers directory...
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="admin-faculty-manager">
      {/* A. DIRECTOR PROFILE MANAGEMENT */}
      <form
        onSubmit={handleSaveDirector}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>Director Profile Management</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Displayed prominently at the bottom of the Student Dashboard with Call & WhatsApp buttons.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setDirIsActive((v) => !v)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              dirIsActive
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {dirIsActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{dirIsActive ? 'Active (Visible)' : 'Inactive (Hidden)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-6">
          {/* Director Photograph Upload Column */}
          <div className="space-y-3">
            <div className="w-full max-w-[220px] aspect-[4/5] rounded-2xl overflow-hidden bg-black border border-slate-200 dark:border-slate-700 flex items-center justify-center">
              {dirPhotoUrl ? (
                <img
                  src={dirPhotoUrl}
                  alt={dirName || 'Director Photograph'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="text-center text-sky-200 p-4">
                  <div className="font-display text-3xl font-extrabold">{getInitials(dirName)}</div>
                  <p className="text-xs text-slate-400 mt-1">No photo uploaded</p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 max-w-[220px]">
              <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-950 dark:bg-sky-500 hover:bg-slate-800 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Upload / Change Photo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleDirectorPhotoChange}
                  className="sr-only"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDirPhotoUrl(BRAND_LOGO_URL)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Use Logo
                </button>
                <button
                  type="button"
                  onClick={() => setDirPhotoUrl(null)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>

          {/* Director Details Form Fields */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="dir-fullname" className="block text-xs font-bold mb-1">
                  Director Full Name *
                </label>
                <input
                  id="dir-fullname"
                  type="text"
                  required
                  value={dirName}
                  onChange={(e) => setDirName(e.target.value)}
                  placeholder="e.g., Siddhant Kumar"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="dir-designation" className="block text-xs font-bold mb-1">
                  Designation *
                </label>
                <input
                  id="dir-designation"
                  type="text"
                  required
                  value={dirDesignation}
                  onChange={(e) => setDirDesignation(e.target.value)}
                  placeholder="Founder & Director"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="sm:max-w-sm">
              <label htmlFor="dir-mobile" className="block text-xs font-bold mb-1">
                Mobile Number (Call & WhatsApp) *
              </label>
              <input
                id="dir-mobile"
                type="tel"
                required
                value={dirMobile}
                onChange={(e) => setDirMobile(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="dir-intro" className="block text-xs font-bold">
                  Short Introduction
                </label>
                <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  {dirIntro.length} / 600
                </span>
              </div>
              <textarea
                id="dir-intro"
                rows={4}
                maxLength={600}
                value={dirIntro}
                onChange={(e) => setDirIntro(e.target.value)}
                placeholder="Write a brief message or introduction from the Founder & Director..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Preview contact:{' '}
                <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                  {formatFacultyPhone(dirMobile || '9876543210')}
                </span>
              </div>
              <button
                type="submit"
                disabled={savingDirector}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{savingDirector ? 'Saving...' : 'Save Director Profile'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* B. EXPERT FACULTY (TEACHERS) MANAGEMENT */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-amber-500 shrink-0" aria-hidden="true" />
              <span>Manage Teachers (OUR EXPERT FACULTY)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
              Total: {teachers.length} · Active: {activeTeachersCount} · Inactive: {inactiveTeachersCount} · Unlimited teachers supported
            </p>
          </div>

          <button
            type="button"
            onClick={openAddTeacherModal}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-950 dark:bg-sky-500 hover:bg-slate-800 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add New Teacher</span>
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search teacher name, subject, designation, mobile..."
              className="w-full pl-9 pr-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start">
            {(
              [
                ['all', `All (${teachers.length})`],
                ['active', `Active (${activeTeachersCount})`],
                ['inactive', `Inactive (${inactiveTeachersCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === key
                    ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredTeachers.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl space-y-3">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {teachers.length === 0
                ? 'No teacher profiles added yet.'
                : 'No teachers match the current search or filter.'}
            </p>
            {teachers.length === 0 && (
              <button
                type="button"
                onClick={openAddTeacherModal}
                className="px-4 py-2 rounded-xl bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add First Teacher</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredTeachers.map((teacher) => {
              const isBusy = busyTeacherId === teacher.id;
              return (
                <div
                  key={teacher.id}
                  data-testid={`admin-teacher-card-${teacher.id}`}
                  className={`border rounded-2xl overflow-hidden flex flex-col transition-colors ${
                    teacher.isActive
                      ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60'
                      : 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-950/30 opacity-85'
                  }`}
                >
                  <div className="p-4 flex items-start gap-3.5">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                      {teacher.photoUrl ? (
                        <img
                          src={teacher.photoUrl}
                          alt={teacher.fullName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <span className="font-display text-lg font-extrabold text-sky-200">
                          {getInitials(teacher.fullName)}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-extrabold text-slate-950 dark:text-white truncate">
                          {teacher.fullName}
                        </h3>
                        <span
                          className={`text-[11px] font-bold shrink-0 ${
                            teacher.isActive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {teacher.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-sky-700 dark:text-sky-300 truncate">
                        {teacher.designation}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 truncate">
                        <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                        <span className="truncate">{teacher.subject || 'General'}</span>
                      </p>
                      <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                        {formatFacultyPhone(teacher.mobileNumber)} · Order #{teacher.displayOrder}
                      </p>
                    </div>
                  </div>

                  {/* Quick contact preview + Admin action buttons */}
                  <div className="mt-auto px-4 py-3 bg-slate-50/80 dark:bg-slate-900/80 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <a
                          href={buildTelHref(teacher.mobileNumber)}
                          aria-label={`Call ${teacher.fullName}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={buildWhatsAppHref(teacher.mobileNumber)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`WhatsApp ${teacher.fullName}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 hover:border-emerald-500 transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleTeacherStatus(teacher)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {teacher.isActive ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditTeacherModal(teacher)}
                          aria-label={`Edit ${teacher.fullName}`}
                          className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(teacher.id)}
                          aria-label={`Delete ${teacher.fullName}`}
                          className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {confirmDeleteId === teacher.id && (
                      <div className="pt-2 border-t border-rose-200 dark:border-rose-900/60 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-rose-700 dark:text-rose-300">
                          Delete {teacher.fullName}?
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteTeacher(teacher)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ADD / EDIT TEACHER MODAL */}
      {showTeacherModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-950 text-white flex items-center justify-between">
              <h3 id="teacher-modal-title" className="font-display text-base font-extrabold">
                {editingTeacher ? `Edit Teacher: ${editingTeacher.fullName}` : 'Add New Teacher'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTeacherModal(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTeacher} className="p-5 space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-300"
                >
                  {modalError}
                </div>
              )}

              {/* Teacher Photograph Upload */}
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                  {tPhotoUrl ? (
                    <img
                      src={tPhotoUrl}
                      alt={tName || 'Teacher preview'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span className="font-display text-xl font-extrabold text-sky-200">
                      {getInitials(tName || 'T')}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="px-3.5 py-2 rounded-xl bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{tPhotoUrl ? 'Change Photograph' : 'Upload Photograph'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleTeacherPhotoChange}
                      className="sr-only"
                    />
                  </label>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>PNG, JPG, or WebP (max 1.4 MB)</span>
                    {tPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setTPhotoUrl(null)}
                        className="text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="teacher-name" className="block text-xs font-bold mb-1">
                    Full Name *
                  </label>
                  <input
                    id="teacher-name"
                    type="text"
                    required
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                    placeholder="e.g., Prof. Rajeev Sharma"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label htmlFor="teacher-designation" className="block text-xs font-bold mb-1">
                    Designation *
                  </label>
                  <input
                    id="teacher-designation"
                    type="text"
                    required
                    value={tDesignation}
                    onChange={(e) => setTDesignation(e.target.value)}
                    placeholder="e.g., Senior Faculty"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="teacher-subject" className="block text-xs font-bold mb-1">
                    Subject *
                  </label>
                  <input
                    id="teacher-subject"
                    type="text"
                    required
                    value={tSubject}
                    onChange={(e) => setTSubject(e.target.value)}
                    placeholder="e.g., Mathematics (Class 11-12)"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label htmlFor="teacher-mobile" className="block text-xs font-bold mb-1">
                    Mobile Number *
                  </label>
                  <input
                    id="teacher-mobile"
                    type="tel"
                    required
                    value={tMobile}
                    onChange={(e) => setTMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
                <div>
                  <label htmlFor="teacher-order" className="block text-xs font-bold mb-1">
                    Display Order
                  </label>
                  <input
                    id="teacher-order"
                    type="number"
                    min={0}
                    max={9999}
                    value={tOrder}
                    onChange={(e) => setTOrder(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <label className="flex items-center gap-2.5 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tIsActive}
                    onChange={(e) => setTIsActive(e.target.checked)}
                    className="w-4 h-4 rounded accent-sky-600"
                  />
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Active (Visible on Student Dashboard)
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowTeacherModal(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTeacher}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {savingTeacher
                    ? 'Saving...'
                    : editingTeacher
                    ? 'Save Changes'
                    : 'Add Teacher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
