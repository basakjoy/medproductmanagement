import { AlertTriangle, Download } from 'lucide-react';

interface BackupBannerProps {
  lastBackupAt: string | null;
  busy: boolean;
  onBackupNow: () => void;
}

export function BackupBanner({ lastBackupAt, busy, onBackupNow }: BackupBannerProps) {
  const text = lastBackupAt
    ? `No backup since ${new Date(lastBackupAt).toLocaleDateString('en-GB')}. Save a copy to stay safe.`
    : 'You have not backed up your data yet. Save a copy to stay safe.';

  return (
    <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 shadow-sm">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <p className="text-xs font-medium leading-snug">{text}</p>
      </div>
      <button
        type="button"
        onClick={onBackupNow}
        disabled={busy}
        className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white active:bg-amber-700 disabled:opacity-60"
      >
        <Download className="h-3.5 w-3.5" />
        {busy ? 'Saving...' : 'Backup'}
      </button>
    </div>
  );
}
