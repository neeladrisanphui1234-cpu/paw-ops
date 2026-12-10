import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Plus,
  User,
  Calendar,
  CheckCircle2,
  GitBranch,
  Camera,
  Pencil,
  UserPlus,
  ShieldCheck,
  CalendarPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { EmployeeCard, EmployeeStatus, TaskStatus } from '../../types';
import { compressImageFile } from '../../utils/imageUtils';
import { formatEventStamp, getLocalDateString, getTaskStatus } from '../../utils/timeUtils';
import BottomSheet from '../ui/BottomSheet';
import SkeletonCard from '../ui/SkeletonCard';
import DailyCheckInCard from './DailyCheckInCard';
import EmployeeEditorSheet, { EMPLOYEE_STATUSES } from './EmployeeEditorSheet';
import GoogleCalendarCard, { type CalendarEventDraft } from './GoogleCalendarCard';

const STATUS_STYLE: Record<TaskStatus, string> = {
  Upcoming: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  'Due Soon': 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  Overdue: 'bg-red-500/15 text-red-600 dark:text-red-400',
  Completed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
};

const EMP_STATUS_SIGN: Record<EmployeeStatus, { badge: string; dot: string }> = {
  'On Duty': {
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  'On Break': {
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  'Off Shift': {
    badge: 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dot: 'bg-slate-400',
  },
  'On Leave': {
    badge: 'bg-red-500/15 text-red-600 dark:text-red-400',
    dot: 'bg-red-500',
  },
};

interface RosterTabProps {
  addTaskOpen: boolean;
  setAddTaskOpen: (open: boolean) => void;
}

export default function RosterTab({ addTaskOpen, setAddTaskOpen }: RosterTabProps) {
  const {
    data,
    loading,
    staffName,
    staffOptions,
    isAdmin,
    toggleTaskDone,
    addRosterTask,
    updateEmployee,
    addToast,
  } = useApp();

  const [filter, setFilter] = useState<'All Staff' | 'My Tasks'>('All Staff');
  const [title, setTitle] = useState('');
  const [assignedTo, setAssignedTo] = useState(staffName);
  const [date, setDate] = useState(() => getLocalDateString());
  const [dueTime, setDueTime] = useState('18:00');
  const [submitting, setSubmitting] = useState(false);

  const [employeeSheetOpen, setEmployeeSheetOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeCard | null>(null);
  const [calendarDraft, setCalendarDraft] = useState<CalendarEventDraft | null>(null);
  const [brokenPhotoUrls, setBrokenPhotoUrls] = useState<Record<string, boolean>>({});
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPhotoTargetId, setQuickPhotoTargetId] = useState<string | null>(null);

  const sortedEmployees = useMemo(() => {
    const list = [...(data?.employees || [])];
    return list.sort((a, b) =>
      a.hierarchyTier !== b.hierarchyTier
        ? a.hierarchyTier - b.hierarchyTier
        : a.name.localeCompare(b.name)
    );
  }, [data?.employees]);

  const tasks = (data?.roster || []).filter((task) => {
    if (filter === 'All Staff') return true;
    const assigned = task.assignedTo.toLowerCase();
    const active = staffName.toLowerCase();
    return assigned === active || assigned.split(' ')[0] === active.split(' ')[0];
  });

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    const ok = await addRosterTask({
      title: title.trim(),
      assignedTo,
      date,
      dueTime,
    });
    setSubmitting(false);
    if (ok) {
      setTitle('');
      setAddTaskOpen(false);
    }
  };

  const handleQuickPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !quickPhotoTargetId) return;
    try {
      const dataUrl = await compressImageFile(file, 360, 0.72);
      await updateEmployee(quickPhotoTargetId, { photoUrl: dataUrl });
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not update photo', 'error');
    } finally {
      setQuickPhotoTargetId(null);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Daily Staff Check-In & Shift Note */}
      <DailyCheckInCard />

      {/* 1b. Google Calendar Schedule & Event Sync */}
      <GoogleCalendarCard
        externalDraft={calendarDraft}
        onClearExternalDraft={() => setCalendarDraft(null)}
      />

      {/* 2. Team Hierarchy & Live Status Cards */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Team Hierarchy &amp; Status Signs
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Organize floor roles by tier, upload staff photos, and update live shift status signs.
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingEmployee(null);
                setEmployeeSheetOpen(true);
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold whitespace-nowrap spring-press"
            >
              <UserPlus className="w-4 h-4" />
              Add Employee
            </button>
          )}
        </div>

        <input
          ref={quickPhotoInputRef}
          type="file"
          accept="image/*"
          onChange={handleQuickPhotoChange}
          className="hidden"
        />

        {sortedEmployees.length === 0 ? (
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-8 text-center border border-slate-200/80 dark:border-slate-800 space-y-2">
            <User className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              No employee cards yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add your first staff member to configure hierarchy tiers and status signs.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sortedEmployees.map((emp) => {
              const sign = EMP_STATUS_SIGN[emp.status] || EMP_STATUS_SIGN['Off Shift'];
              const initials = emp.name
                .split(' ')
                .map((part) => part[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();

              return (
                <article
                  key={emp.id}
                  className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    {/* Photo Avatar with 1-Tap Retake/Upload */}
                    <div className="relative shrink-0">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                        {emp.photoUrl && !brokenPhotoUrls[emp.photoUrl] ? (
                          <img
                            src={emp.photoUrl}
                            alt={emp.name}
                            onError={() =>
                              setBrokenPhotoUrls((prev) => ({ ...prev, [emp.photoUrl]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-base font-extrabold text-slate-500 dark:text-slate-300">
                            {initials}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickPhotoTargetId(emp.id);
                          quickPhotoInputRef.current?.click();
                        }}
                        aria-label={`Update photo for ${emp.name}`}
                        className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#FC8019] flex items-center justify-center shadow-xs spring-press"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FC8019]/12 text-[#FC8019] text-[11px] font-bold whitespace-nowrap">
                          <span className="font-mono">T{emp.hierarchyTier}</span>
                          <span>·</span>
                          <span>{emp.hierarchyLabel}</span>
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmployee(emp);
                            setEmployeeSheetOpen(true);
                          }}
                          aria-label={`Edit ${emp.name}`}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center spring-press"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {emp.name}
                      </h3>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                        {emp.roleTitle}
                      </p>

                      {emp.reportsTo && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 pt-0.5">
                          <GitBranch className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">Reports to {emp.reportsTo}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Live Status Sign Row */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold ${sign.badge}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${sign.dot}`} aria-hidden="true" />
                        {emp.status}
                      </span>
                      {emp.statusNote && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                          {emp.statusNote}
                        </p>
                      )}
                    </div>

                    <select
                      value={emp.status}
                      aria-label={`Change status sign for ${emp.name}`}
                      onChange={(e) =>
                        updateEmployee(emp.id, { status: e.target.value as EmployeeStatus })
                      }
                      className="min-h-[36px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
                    >
                      {EMPLOYEE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Scheduled Staff Tasks */}
      <section className="space-y-3.5 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Scheduled Shift Tasks
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Track scheduled feedings, carrier sanitation, and retail shelf duties.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
              {(['All Staff', 'My Tasks'] as const).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setFilter(chip)}
                  className={`min-h-[34px] px-3.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors spring-press ${
                    filter === chip
                      ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setAssignedTo(staffName);
                  setAddTaskOpen(true);
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap spring-press"
              >
                <Plus className="w-4 h-4" />
                Assign Task
              </button>
            )}
          </div>
        </div>

        {tasks.length === 0 ? (
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-8 text-center border border-slate-200/80 dark:border-slate-800 space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              No tasks assigned under &ldquo;{filter}&rdquo;
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch to All Staff or unlock Manager Mode to assign new shift tasks.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tasks.map((task) => {
              const status = getTaskStatus(task);
              return (
                <div
                  key={task.id}
                  className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none flex items-center justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${STATUS_STYLE[status]}`}
                      >
                        {status}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        {task.assignedTo}
                      </span>
                    </div>

                    <h3
                      className={`text-sm font-bold leading-snug ${
                        task.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {task.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {task.date}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {task.dueTime}
                      </span>
                      {task.completed && (task.occurredAt || task.completedAt) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Done {formatEventStamp(task.occurredAt || task.completedAt || '')}
                          </span>
                        </>
                      )}
                      {task.completed && task.loggedByManager && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-sans text-[10px] font-bold">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          Logged by Manager
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarDraft({
                          summary: `PawOps Shift Task: ${task.title}`,
                          date: task.date,
                          startTime: task.dueTime || '18:00',
                          durationMins: 45,
                          location: 'PawOps Cat Boarding & Retail Floor',
                          attendeeEmail: '',
                          description: `Assigned to ${task.assignedTo} · Task ID ${task.id}`,
                        })
                      }
                      aria-label={`Sync ${task.title} to Google Calendar`}
                      className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#FC8019] hover:text-[#FC8019] whitespace-nowrap spring-press"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Add to Cal
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleTaskDone(task.id)}
                      className={`min-h-[44px] shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap spring-press ${
                        task.completed
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      {task.completed ? 'Completed' : 'Mark Done'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals / Bottom Sheets */}
      <EmployeeEditorSheet
        open={employeeSheetOpen}
        onClose={() => setEmployeeSheetOpen(false)}
        employee={editingEmployee}
        existingEmployees={sortedEmployees}
      />

      <BottomSheet
        open={addTaskOpen}
        onClose={() => setAddTaskOpen(false)}
        title="Assign Roster Task"
        subtitle="Manager action · Creates a scheduled staff task"
      >
        <form onSubmit={handleCreateTask} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Task Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Deep clean Suite 3 litter tray before arrival"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Assign To
              </label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                {staffOptions.map((member) => (
                  <option key={member} value={member}>
                    {member}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Due Time
              </label>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-sm font-bold spring-press disabled:opacity-60"
          >
            {submitting ? 'Assigning Task...' : 'Assign Task'}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
