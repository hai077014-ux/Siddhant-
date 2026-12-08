import { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, MessageCircle, Phone } from 'lucide-react';
import type { FacultyDirectoryResponse, FacultyProfileItem } from '../types';
import { apiRequest } from '../utils/api';
import {
  buildTelHref,
  buildWhatsAppHref,
  formatFacultyPhone,
  getInitials,
} from '../utils/faculty';

interface StudentFacultySectionProps {
  token: string;
  instituteName: string;
}

function FacultyAvatar({
  photoUrl,
  name,
  variant,
}: {
  photoUrl: string | null;
  name: string;
  variant: 'director' | 'teacher';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={
          variant === 'director'
            ? 'w-full h-full object-cover object-top bg-black'
            : 'w-full h-full object-cover object-top bg-slate-950'
        }
      />
    );
  }

  return (
    <div
      className={
        variant === 'director'
          ? 'w-full h-full min-h-[240px] bg-gradient-to-br from-[#0A1328] via-[#102042] to-[#060B18] flex flex-col items-center justify-center gap-2 text-sky-200'
          : 'w-full h-full bg-gradient-to-br from-slate-900 via-[#0E1A36] to-slate-950 flex items-center justify-center text-sky-200'
      }
    >
      <span
        className={
          variant === 'director'
            ? 'font-display text-4xl font-extrabold tracking-tight'
            : 'font-display text-2xl font-extrabold tracking-tight'
        }
      >
        {getInitials(name)}
      </span>
      {variant === 'director' && (
        <span className="text-xs font-medium text-slate-400">Director Photograph</span>
      )}
    </div>
  );
}

function TeacherProfileCard({
  teacher,
  instituteName,
}: {
  teacher: FacultyProfileItem;
  instituteName: string;
}) {
  const formattedPhone = formatFacultyPhone(teacher.mobileNumber);
  const telHref = buildTelHref(teacher.mobileNumber);
  const waHref = buildWhatsAppHref(
    teacher.mobileNumber,
    `Namaste ${teacher.fullName}, I am a student/parent from ${instituteName}.`
  );

  return (
    <article
      data-testid={`teacher-card-${teacher.id}`}
      className="bg-white dark:bg-[#0D1324] border border-slate-200/90 dark:border-white/[0.09] rounded-2xl overflow-hidden flex flex-col transition-colors hover:border-sky-400/60"
    >
      <div className="relative aspect-[4/3] w-full bg-slate-950 overflow-hidden border-b border-slate-200/70 dark:border-white/[0.07]">
        <FacultyAvatar photoUrl={teacher.photoUrl} name={teacher.fullName} variant="teacher" />
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <h4 className="font-display text-lg font-extrabold text-slate-950 dark:text-white tracking-tight leading-snug">
            {teacher.fullName}
          </h4>

          <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
            {teacher.designation}
          </p>

          {teacher.subject && (
            <p className="text-sm text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 pt-0.5">
              <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>{teacher.subject}</span>
            </p>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num pt-1">
            {formattedPhone}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100 dark:border-white/[0.07]">
          <a
            href={telHref}
            aria-label={`Call ${teacher.fullName}`}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 dark:bg-sky-500 hover:bg-slate-800 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Call</span>
          </a>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`WhatsApp ${teacher.fullName}`}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>
    </article>
  );
}

export function StudentFacultySection({ token, instituteName }: StudentFacultySectionProps) {
  const [directory, setDirectory] = useState<FacultyDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<FacultyDirectoryResponse>('/api/parent/faculty', { token })
      .then((data) => {
        if (active) setDirectory(data);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Unable to load faculty profiles right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const director = directory?.director ?? null;
  const teachers = directory?.teachers ?? [];

  if (!loading && !error && !director && teachers.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Director and Faculty Directory"
      data-testid="student-faculty-section"
      className="pt-6 border-t border-slate-200/90 dark:border-white/[0.08] space-y-6"
    >
      {loading && (
        <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-6 animate-pulse space-y-4">
          <div className="h-4 w-36 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5">
            <div className="h-56 bg-slate-200 dark:bg-slate-800 rounded-xl" />
            <div className="space-y-3 py-2">
              <div className="h-6 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-16 w-full bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-sm text-amber-800 dark:text-amber-200">
          {error}
        </div>
      )}

      {/* A. DIRECTOR PROFILE */}
      {!loading && director && (
        <div
          data-testid="director-profile-card"
          className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated"
        >
          <div className="h-[2px] bg-gradient-to-r from-amber-400 via-sky-400 to-emerald-400" />
          <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] items-stretch">
            {/* Large Director Photograph */}
            <div className="relative bg-black min-h-[280px] sm:min-h-[320px] md:min-h-full overflow-hidden border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-white/[0.08]">
              <FacultyAvatar
                photoUrl={director.photoUrl}
                name={director.fullName}
                variant="director"
              />
            </div>

            {/* Director Details & Direct Contact Actions */}
            <div className="p-5 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  <span>{director.designation}</span>
                  <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">{instituteName}</span>
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white tracking-tight text-balance">
                  {director.fullName}
                </h2>

                <p className="text-sm font-mono-num font-semibold text-sky-700 dark:text-sky-300">
                  {formatFacultyPhone(director.mobileNumber)}
                </p>

                {director.shortIntro && (
                  <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {director.shortIntro}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-4 border-t border-slate-200/80 dark:border-white/[0.08]">
                <a
                  href={buildTelHref(director.mobileNumber)}
                  aria-label={`Call Director ${director.fullName}`}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-slate-950 dark:bg-sky-500 hover:bg-slate-800 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                >
                  <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Call Director</span>
                </a>
                <a
                  href={buildWhatsAppHref(
                    director.mobileNumber,
                    `Namaste ${director.fullName}, I am contacting from ${instituteName} Student Dashboard.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`WhatsApp Director ${director.fullName}`}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>WhatsApp Director</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* B. TEACHERS SECTION — OUR EXPERT FACULTY */}
      {!loading && (
        <div
          data-testid="expert-faculty-section"
          className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 sm:p-6 card-elevated space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sky-700 dark:text-sky-300">
                <GraduationCap className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                  OUR EXPERT FACULTY
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Dedicated teachers guiding every batch with conceptual clarity and personal support.
              </p>
            </div>
            {teachers.length > 0 && (
              <p className="text-xs font-mono-num font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {teachers.length} {teachers.length === 1 ? 'Teacher' : 'Teachers'}
              </p>
            )}
          </div>

          {teachers.length === 0 ? (
            <div className="py-8 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Faculty profiles will appear here soon.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Institute administration can add and activate teacher profiles anytime from the Admin Dashboard.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {teachers.map((teacher) => (
                <TeacherProfileCard
                  key={teacher.id}
                  teacher={teacher}
                  instituteName={instituteName}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
