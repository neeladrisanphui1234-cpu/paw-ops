import type { RosterTask, TaskStatus } from '../types';

export function formatRelativeTime(isoString?: string | null): string {
  if (!isoString) return 'Just now';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatClockTime(isoString?: string | null): string {
  if (!isoString) return '';
  return new Date(isoString).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatEventStamp(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const today = getLocalDateString();
  const eventDay = getLocalDateString(d);
  const timeStr = formatClockTime(isoString);
  if (eventDay === today) return timeStr;
  const dateLabel = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateLabel}, ${timeStr}`;
}

export function getTaskStatus(task: RosterTask): TaskStatus {
  if (task.completed) return 'Completed';
  const dueMs = new Date(task.dueIso || `${task.date}T${task.dueTime}:00`).getTime();
  const diffMins = (dueMs - Date.now()) / 60000;
  if (diffMins < 0) return 'Overdue';
  if (diffMins <= 60) return 'Due Soon';
  return 'Upcoming';
}
