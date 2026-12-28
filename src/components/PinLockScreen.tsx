import { useState } from 'react';
import { Delete } from 'lucide-react';
import { verifyPin } from '../lib/storageSafety';

interface PinLockScreenProps {
  pinHash: string;
  onUnlock: () => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export function PinLockScreen({ pinHash, onUnlock }: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  async function handleDigit(digit: string) {
    if (checking || pin.length >= 4) return;
    setError('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      setChecking(true);
      const ok = await verifyPin(next, pinHash);
      setChecking(false);
      if (ok) {
        onUnlock();
      } else {
        setError('Wrong PIN. Please try again.');
        setPin('');
      }
    }
  }

  function handleDelete() {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-teal-800 px-6 py-8 text-white">
      <div className="w-full max-w-xs text-center">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-2xl bg-white p-2">
          <img
            src="/inter-agro-logo.jpg"
            alt="Inter Agro BD Ltd."
            className="h-full w-full object-contain"
          />
        </div>
        <h1 className="text-2xl font-bold">Enter PIN</h1>
        <p className="mt-1 text-sm text-teal-100">MedSlip SMO Invoice is locked</p>

        <div className="mt-6 flex items-center justify-center gap-4" aria-label={`Entered ${pin.length} of 4 digits`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-4 w-4 rounded-full border-2 transition-colors ${
                i < pin.length ? 'border-white bg-white' : 'border-teal-300 bg-transparent'
              }`}
            />
          ))}
        </div>

        <p className="mt-3 min-h-[20px] text-sm font-medium text-amber-200">{error}</p>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {KEYS.map((key, idx) => {
            if (key === '') return <div key={idx} />;
            if (key === 'del') {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={handleDelete}
                  className="flex h-16 items-center justify-center rounded-2xl bg-white/10 text-white active:bg-white/25"
                  aria-label="Delete digit"
                >
                  <Delete className="h-6 w-6" />
                </button>
              );
            }
            return (
              <button
                key={idx}
                type="button"
                onClick={() => void handleDigit(key)}
                disabled={checking}
                className="flex h-16 items-center justify-center rounded-2xl bg-white/15 text-2xl font-semibold text-white active:bg-white/30 disabled:opacity-50"
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
