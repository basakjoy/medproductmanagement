import { Home, Store, Plus, FileText, Menu } from 'lucide-react';
import type { ScreenId } from '../types/nav';

interface BottomNavProps {
  active: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  onOpenMore: () => void;
}

export function BottomNav({ active, onNavigate, onOpenMore }: BottomNavProps) {
  const isMoreActive = ['medicines', 'dues', 'reports', 'settings'].includes(active);

  const itemClass = (selected: boolean) =>
    `flex flex-1 flex-col items-center justify-center gap-0.5 py-2 min-h-[58px] text-[11px] font-medium transition-colors ${
      selected ? 'text-teal-700' : 'text-slate-500 active:bg-slate-100'
    }`;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Main navigation"
    >
      <div className="mx-auto flex max-w-lg items-center justify-around px-1">
        <button type="button" onClick={() => onNavigate('home')} className={itemClass(active === 'home')}>
          <Home className="h-5 w-5" />
          <span>Home</span>
        </button>

        <button type="button" onClick={() => onNavigate('shops')} className={itemClass(active === 'shops')}>
          <Store className="h-5 w-5" />
          <span>Shops</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('new-invoice')}
          className="flex flex-1 flex-col items-center justify-center py-1"
          aria-label="New invoice"
        >
          <span
            className={`flex h-12 w-12 items-center justify-center rounded-full text-white shadow-md transition-transform active:scale-95 ${
              active === 'new-invoice' ? 'bg-teal-800' : 'bg-teal-700'
            }`}
          >
            <Plus className="h-6 w-6 stroke-[2.5]" />
          </span>
          <span className="mt-0.5 text-[11px] font-semibold text-teal-800">New</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('invoices')}
          className={itemClass(active === 'invoices')}
        >
          <FileText className="h-5 w-5" />
          <span>Invoices</span>
        </button>

        <button type="button" onClick={onOpenMore} className={itemClass(isMoreActive)}>
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}
