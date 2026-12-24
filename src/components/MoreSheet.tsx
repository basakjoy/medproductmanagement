import { Pill, Wallet, BarChart3, Settings, X } from 'lucide-react';
import type { ScreenId } from '../types/nav';

interface MoreSheetProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (screen: ScreenId) => void;
}

const ITEMS: Array<{
  id: ScreenId;
  label: string;
  desc: string;
  icon: typeof Pill;
  color: string;
}> = [
  {
    id: 'medicines',
    label: 'Medicines',
    desc: 'Stock, batch & expiry',
    icon: Pill,
    color: 'bg-teal-50 text-teal-700',
  },
  {
    id: 'dues',
    label: 'Dues',
    desc: 'Collect shop payments',
    icon: Wallet,
    color: 'bg-amber-50 text-amber-700',
  },
  {
    id: 'reports',
    label: 'Reports',
    desc: 'Daily & monthly sales',
    icon: BarChart3,
    color: 'bg-sky-50 text-sky-700',
  },
  {
    id: 'settings',
    label: 'Settings',
    desc: 'Company, backup & PIN',
    icon: Settings,
    color: 'bg-slate-100 text-slate-700',
  },
];

export function MoreSheet({ open, onClose, onNavigate }: MoreSheetProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-slate-900/40 backdrop-blur-[1px]">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Close menu"
        onClick={onClose}
      />
      <div
        className="relative z-10 mx-auto w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-xl"
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">More options</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 active:bg-slate-200"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onClose();
                }}
                className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm active:scale-[0.99] active:bg-slate-50"
              >
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${item.color}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <div>
                  <div className="text-base font-semibold text-slate-900">{item.label}</div>
                  <div className="text-xs text-slate-500">{item.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
