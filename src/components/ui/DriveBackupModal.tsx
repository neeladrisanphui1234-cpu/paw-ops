import { useEffect, useState } from 'react';
import { FolderUp, CheckCircle2, ExternalLink, Loader2, LogIn, FileCode2, Download, Lock } from 'lucide-react';
import BottomSheet from './BottomSheet';
import { useApp } from '../../context/AppContext';
import {
  downloadAllCodeTxt,
  fetchSourceBundle,
  saveCodeAndLogicToDrive,
  WorkspaceTokenExpiredError,
  type DriveBackupResult,
} from '../../services/googleWorkspace';

interface DriveBackupModalProps {
  open: boolean;
  onClose: () => void;
}

export default function DriveBackupModal({ open, onClose }: DriveBackupModalProps) {
  const {
    data,
    isAdmin,
    adminToken,
    workspaceToken,
    signInWithGoogleAccount,
    invalidateWorkspaceToken,
    addToast,
  } = useApp();
  const [fileCount, setFileCount] = useState<number | null>(null);
  const [samplePaths, setSamplePaths] = useState<string[]>([]);
  const [includeLiveSnapshot, setIncludeLiveSnapshot] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloadingTxt, setDownloadingTxt] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; file: string } | null>(
    null
  );
  const [result, setResult] = useState<DriveBackupResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setError('');
    setProgress(null);
    if (!adminToken) {
      setFileCount(null);
      setSamplePaths([]);
      return;
    }
    fetchSourceBundle(adminToken)
      .then((bundle) => {
        setFileCount(bundle.fileCount);
        setSamplePaths(bundle.files.slice(0, 8).map((f) => f.path));
      })
      .catch(() => {
        setFileCount(null);
      });
  }, [open, adminToken]);

  const handleDownloadTxt = async () => {
    if (!adminToken) {
      setError('Unlock Manager PIN first to download the source code archive.');
      return;
    }
    setError('');
    setDownloadingTxt(true);
    try {
      await downloadAllCodeTxt(adminToken);
      addToast('Downloaded pawops-all-code-and-logic.txt');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingTxt(false);
    }
  };

  const handleConfirmUpload = async () => {
    if (!adminToken) {
      setError('Unlock Manager PIN first to export and back up source code.');
      return;
    }
    setError('');
    let token = workspaceToken;
    if (!token) {
      token = await signInWithGoogleAccount();
      if (!token) {
        setError('Google Drive permission is required to upload files.');
        return;
      }
    }

    setUploading(true);
    try {
      const backup = await saveCodeAndLogicToDrive(
        token,
        includeLiveSnapshot ? data : null,
        (done, total, file) => setProgress({ done, total, file }),
        adminToken
      );
      setResult(backup);
      addToast(`Saved ${backup.uploadedCount} files to Google Drive`);
    } catch (err) {
      if (err instanceof WorkspaceTokenExpiredError) {
        invalidateWorkspaceToken();
      }
      setError(err instanceof Error ? err.message : 'Google Drive backup failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Save Code & Logic to Google Drive"
      subtitle="Creates a dedicated PawOps backup folder in your Google Drive"
      maxWidth="max-w-lg"
    >
      {!isAdmin || !adminToken ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-4 flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#FC8019] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Manager PIN Required
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Unlock Manager Mode in the top navigation bar before downloading or backing up source code files.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
          >
            Close
          </button>
        </div>
      ) : result ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Backup saved to Google Drive
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Uploaded <span className="font-mono font-bold">{result.uploadedCount}</span> code,
                security rule, and logic files into folder{' '}
                <span className="font-bold">{result.folderName}</span>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={result.folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press"
            >
              <ExternalLink className="w-4 h-4" />
              Open Folder in Google Drive
            </a>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <FileCode2 className="w-4 h-4 text-[#FC8019]" />
                What will be created in your Google Drive
              </span>
              {fileCount !== null && (
                <span className="px-2 py-0.5 rounded-md bg-[#FC8019]/12 text-[#FC8019] text-[11px] font-mono font-bold">
                  {fileCount} source files + archive
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This creates a new folder containing all PawOps frontend components, backend logic (
              <span className="font-mono">server.ts</span>), Firestore security rules, and a single
              searchable <span className="font-mono">PAWOPS_ALL_CODE_AND_LOGIC.txt</span> archive.
            </p>
            {samplePaths.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {samplePaths.map((p) => (
                  <span
                    key={p}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-500 dark:text-slate-300"
                  >
                    {p}
                  </span>
                ))}
                {fileCount && fileCount > samplePaths.length && (
                  <span className="px-2 py-0.5 text-[10px] font-mono text-slate-400">
                    +{fileCount - samplePaths.length} more
                  </span>
                )}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeLiveSnapshot}
              onChange={(e) => setIncludeLiveSnapshot(e.target.checked)}
              className="w-4 h-4 rounded accent-[#FC8019]"
            />
            Also include live suites, inventory &amp; roster JSON snapshot
          </label>

          {!workspaceToken && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3">
              <span>Sign in with Google to authorize saving files to your Drive.</span>
              <button
                type="button"
                onClick={() => void signInWithGoogleAccount()}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-bold text-slate-800 dark:text-white spring-press"
              >
                <LogIn className="w-3.5 h-3.5 text-[#FC8019]" />
                Connect
              </button>
            </div>
          )}

          {uploading && progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
                <span className="truncate">{progress.file}</span>
                <span>
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#FC8019] transition-all"
                  style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading || downloadingTxt}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              disabled={uploading || downloadingTxt}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap spring-press disabled:opacity-60"
            >
              {downloadingTxt ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#FC8019]" />
              ) : (
                <Download className="w-4 h-4 text-[#FC8019]" />
              )}
              {downloadingTxt ? 'Downloading...' : 'Download .txt'}
            </button>
            <button
              type="button"
              onClick={handleConfirmUpload}
              disabled={uploading || downloadingTxt}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold whitespace-nowrap spring-press disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderUp className="w-4 h-4" />
              )}
              {uploading ? 'Uploading Code & Logic...' : 'Confirm & Save to Drive'}
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
