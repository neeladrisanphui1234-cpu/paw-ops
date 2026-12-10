import { clearCachedWorkspaceToken } from '../firebase';
import type { PawOpsState } from '../types';

export class WorkspaceTokenExpiredError extends Error {
  constructor(message = 'Google session expired. Please reconnect your Google account and try again.') {
    super(message);
    this.name = 'WorkspaceTokenExpiredError';
  }
}

export interface SourceBundleFile {
  path: string;
  content: string;
  mimeType: string;
}

export interface SourceBundleResponse {
  projectName: string;
  exportedAt: string;
  fileCount: number;
  files: SourceBundleFile[];
}

export interface DriveBackupResult {
  folderId: string;
  folderName: string;
  folderUrl: string;
  uploadedCount: number;
}

function makeMimeBoundary(prefix: string): string {
  const suffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${suffix}`;
}

function wrapBase64Lines(b64: string): string {
  return b64.match(/.{1,76}/g)?.join('\r\n') || '';
}

async function uploadMultipartFileToDrive(
  accessToken: string,
  metadata: Record<string, unknown>,
  content: string,
  mimeType: string
): Promise<{ id: string; name: string }> {
  const boundary = makeMimeBoundary('pawops_drive');
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (res.status === 401) {
    clearCachedWorkspaceToken();
    throw new WorkspaceTokenExpiredError();
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Drive upload failed (${res.status}): ${text.slice(0, 180)}`);
  }

  return (await res.json()) as { id: string; name: string };
}

export async function fetchSourceBundle(adminToken?: string | null): Promise<SourceBundleResponse> {
  const headers: Record<string, string> = {};
  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
  }
  const res = await fetch('/api/export/source-bundle', { headers });
  const json = (await res.json()) as SourceBundleResponse & { error?: string };
  if (!res.ok || !Array.isArray(json.files)) {
    throw new Error(json.error || 'Manager PIN required to export source code bundle.');
  }
  return json;
}

export async function downloadAllCodeTxt(adminToken: string): Promise<void> {
  const res = await fetch('/api/export/all-code.txt', {
    headers: {
      Authorization: `Bearer ${adminToken}`,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text.slice(0, 160) || 'Manager PIN required to download source archive.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'pawops-all-code-and-logic.txt';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveCodeAndLogicToDrive(
  accessToken: string,
  stateSnapshot: PawOpsState | null,
  onProgress?: (completed: number, total: number, currentFile: string) => void,
  adminToken?: string | null
): Promise<DriveBackupResult> {
  const bundle = await fetchSourceBundle(adminToken);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const folderName = `PawOps Code & Logic Backup (${stamp})`;

  const folderRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (folderRes.status === 401) {
    clearCachedWorkspaceToken();
    throw new WorkspaceTokenExpiredError();
  }

  if (!folderRes.ok) {
    const errText = await folderRes.text();
    throw new Error(`Could not create Google Drive folder (${folderRes.status}): ${errText.slice(0, 180)}`);
  }

  const folder = (await folderRes.json()) as { id: string; name: string; webViewLink?: string };

  const combinedArchive = bundle.files
    .map((f) => `${'='.repeat(64)}\nFILE: ${f.path}\n${'='.repeat(64)}\n${f.content}\n`)
    .join('\n');

  const filesToUpload: Array<{ name: string; content: string; mimeType: string }> = [
    {
      name: 'PAWOPS_ALL_CODE_AND_LOGIC.txt',
      content: combinedArchive,
      mimeType: 'text/plain',
    },
    ...bundle.files.map((f) => ({
      name: f.path.replace(/\//g, '__'),
      content: f.content,
      mimeType: f.mimeType,
    })),
  ];

  if (stateSnapshot) {
    filesToUpload.push({
      name: `pawops-operations-snapshot-${stamp}.json`,
      content: JSON.stringify(stateSnapshot, null, 2),
      mimeType: 'application/json',
    });
  }

  const total = filesToUpload.length;
  let uploadedCount = 0;

  try {
    // Upload in modest batches of 3 to avoid saturating browser connections
    for (let i = 0; i < filesToUpload.length; i += 3) {
      const chunk = filesToUpload.slice(i, i + 3);
      await Promise.all(
        chunk.map(async (item) => {
          await uploadMultipartFileToDrive(
            accessToken,
            {
              name: item.name,
              parents: [folder.id],
            },
            item.content,
            item.mimeType
          );
          uploadedCount += 1;
          onProgress?.(uploadedCount, total, item.name);
        })
      );
    }
  } catch (err) {
    // Clean up empty/partial Drive backup folder on batch failure
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folder.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }).catch(() => {});
    throw err;
  }

  return {
    folderId: folder.id,
    folderName,
    folderUrl: folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`,
    uploadedCount,
  };
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

function toBase64Url(str: string): string {
  return toBase64Utf8(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const STRICT_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function sendGmailMessage(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    inlineImageDataUrl?: string;
    attachmentFilename?: string;
  }
): Promise<{ id: string }> {
  const cleanTo = params.to.replace(/[\r\n]+/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  if (!cleanTo || !STRICT_EMAIL_RE.test(cleanTo)) {
    throw new Error('A valid recipient email address is required.');
  }

  const encodedSubject = `=?UTF-8?B?${toBase64Utf8(cleanSubject || 'PawOps Update')}?=`;
  const encodedTextBody = wrapBase64Lines(toBase64Utf8(params.body || ''));

  const imageMatch =
    params.inlineImageDataUrl &&
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
      params.inlineImageDataUrl.trim()
    );

  let rawMime: string;
  if (imageMatch) {
    const boundary = makeMimeBoundary('pawops_mail');
    const mimeType = imageMatch[1];
    const base64Body = wrapBase64Lines(imageMatch[2]);
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    const rawFilename = params.attachmentFilename || `pawops-suite-photo.${ext}`;
    const safeFilename = rawFilename.replace(/[\r\n"\\/;]+/g, '_').slice(0, 100) || `pawops-suite-photo.${ext}`;

    rawMime = [
      `To: ${cleanTo}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      encodedTextBody,
      '',
      `--${boundary}`,
      `Content-Type: ${mimeType}; name="${safeFilename}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${safeFilename}"`,
      '',
      base64Body,
      '',
      `--${boundary}--`,
    ].join('\r\n');
  } else {
    rawMime = [
      `To: ${cleanTo}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      encodedTextBody,
    ].join('\r\n');
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: toBase64Url(rawMime),
    }),
  });

  if (res.status === 401) {
    clearCachedWorkspaceToken();
    throw new WorkspaceTokenExpiredError();
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  return (await res.json()) as { id: string };
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start?: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end?: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 12
): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    timeMin: new Date().toISOString(),
    maxResults: String(Math.max(1, Math.min(50, maxResults))),
    singleEvents: 'true',
    orderBy: 'startTime',
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    clearCachedWorkspaceToken();
    throw new WorkspaceTokenExpiredError();
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Calendar read failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const json = (await res.json()) as { items?: CalendarEventItem[] };
  return Array.isArray(json.items) ? json.items : [];
}

export async function createCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    description?: string;
    location?: string;
    startIso: string;
    endIso: string;
    attendeeEmail?: string;
  }
): Promise<CalendarEventItem> {
  const summary = params.summary.trim().slice(0, 200);
  if (!summary) {
    throw new Error('Event title is required.');
  }

  const startMs = Date.parse(params.startIso);
  const endMs = Date.parse(params.endIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new Error('Event end time must be after the start time.');
  }

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const body: Record<string, unknown> = {
    summary,
    description: (params.description || '').trim().slice(0, 2000),
    location: (params.location || '').trim().slice(0, 200),
    start: { dateTime: new Date(startMs).toISOString(), timeZone },
    end: { dateTime: new Date(endMs).toISOString(), timeZone },
  };

  const cleanAttendee = (params.attendeeEmail || '').replace(/[\r\n]+/g, '').trim();
  if (cleanAttendee) {
    if (!STRICT_EMAIL_RE.test(cleanAttendee)) {
      throw new Error('Invalid attendee email address.');
    }
    body.attendees = [{ email: cleanAttendee }];
  }

  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 401) {
    clearCachedWorkspaceToken();
    throw new WorkspaceTokenExpiredError();
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Could not create Calendar event (${res.status}): ${errText.slice(0, 180)}`);
  }

  return (await res.json()) as CalendarEventItem;
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  const cleanId = eventId.trim();
  if (!cleanId) {
    throw new Error('Calendar event ID is required.');
  }

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(cleanId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    clearCachedWorkspaceToken();
    throw new WorkspaceTokenExpiredError();
  }

  if (!res.ok && res.status !== 204) {
    const errText = await res.text();
    throw new Error(`Could not delete Calendar event (${res.status}): ${errText.slice(0, 180)}`);
  }
}

