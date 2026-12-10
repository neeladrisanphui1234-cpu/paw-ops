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

export function formatClockTime(isoString?: string | null): string {
  if (!isoString) return '';
  return new Date(isoString).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTaskStatus(task: RosterTask): TaskStatus {
  if (task.completed) return 'Completed';
  const dueMs = new Date(task.dueIso || `${task.date}T${task.dueTime}:00`).getTime();
  const diffMins = (dueMs - Date.now()) / 60000;
  if (diffMins < 0) return 'Overdue';
  if (diffMins <= 60) return 'Due Soon';
  return 'Upcoming';
}
