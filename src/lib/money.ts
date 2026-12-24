/**
 * Integer paisa money helpers (1 BDT = 100 paisa).
 * All calculations use safe integer arithmetic to avoid floating-point errors.
 */

export function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer (got ${value})`);
  }
}

/**
 * Parses a decimal string or number (e.g. "224.89" or 224.89) into integer paisa (22489).
 * Uses string splitting so "224.89" never drifts via IEEE-754 multiplication.
 */
export function takaToPaisa(value: string | number): number {
  const raw = typeof value === 'number' ? value.toFixed(2) : value.trim().replace(/,/g, '');
  if (!raw) return 0;

  const isNegative = raw.startsWith('-');
  const unsigned = raw.replace(/^[+-]/, '');
  if (!/^\d+(\.\d*)?$/.test(unsigned)) {
    throw new Error(`Invalid BDT amount: "${value}"`);
  }

  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const padded = (fracPart + '000').slice(0, 3);
  const firstTwo = Number(padded.slice(0, 2));
  const thirdDigit = Number(padded[2]);
  const roundedFrac = thirdDigit >= 5 ? firstTwo + 1 : firstTwo;

  const total = Number(wholePart) * 100 + roundedFrac;
  return isNegative ? -total : total;
}

/**
 * Converts integer paisa (126730) to a plain decimal string ("1267.30").
 */
export function paisaToTakaString(paisa: number): string {
  assertSafeInteger(paisa, 'paisa');
  const isNegative = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const formatted = `${whole}.${String(frac).padStart(2, '0')}`;
  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Formats integer with South Asian / Bangladeshi grouping (e.g. 123456 -> "1,23,456").
 */
export function formatIndianGrouping(integerPart: string): string {
  if (integerPart.length <= 3) return integerPart;
  const lastThree = integerPart.slice(-3);
  const rest = integerPart.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

export interface FormatBdtOptions {
  showSymbol?: boolean;
  decimals?: boolean;
}

/**
 * Formats integer paisa as BDT currency string (e.g. "৳ 1,267.30" or "৳ 1,267").
 */
export function formatBdt(paisa: number, options: FormatBdtOptions = {}): string {
  assertSafeInteger(paisa, 'paisa');
  const { showSymbol = true, decimals = true } = options;
  const isNegative = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;

  const groupedWhole = formatIndianGrouping(String(whole));
  const numberStr = decimals ? `${groupedWhole}.${String(frac).padStart(2, '0')}` : groupedWhole;
  const prefix = `${isNegative ? '-' : ''}${showSymbol ? '৳ ' : ''}`;
  return `${prefix}${numberStr}`;
}

/**
 * Converts a percentage string or number (e.g. "4", "2.5") into integer basis points (400, 250).
 * 1% = 100 bps. Supports up to 2 decimal places of percent.
 */
export function percentToBps(value: string | number): number {
  const raw = typeof value === 'number' ? value.toFixed(2) : value.trim();
  if (!raw) return 0;
  if (!/^\d+(\.\d*)?$/.test(raw)) {
    throw new Error(`Invalid percent: "${value}"`);
  }
  const [wholePart = '0', fracPart = ''] = raw.split('.');
  const padded = (fracPart + '00').slice(0, 2);
  const bps = Number(wholePart) * 100 + Number(padded);
  if (bps < 0 || bps > 10000) {
    throw new Error(`Discount percent must be between 0 and 100 (got ${value})`);
  }
  return bps;
}

/**
 * Formats basis points back to a clean percent string (400 -> "4", 250 -> "2.5").
 */
export function bpsToPercentString(bps: number): string {
  assertSafeInteger(bps, 'bps');
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(2, '0').replace(/0+$/, '')}`;
}

/**
 * Rounds an amount in paisa to the nearest whole taka (multiple of 100 paisa).
 * Half-up rounding is used for positive totals (e.g. 126750 -> 126800, 126730 -> 126700).
 */
export function roundToWholeTakaPaisa(paisa: number): {
  roundedPaisa: number;
  roundingDiffPaisa: number;
} {
  assertSafeInteger(paisa, 'paisa');
  const isNegative = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const roundedWhole = frac >= 50 ? whole + 1 : whole;
  const roundedPaisa = (isNegative ? -1 : 1) * roundedWhole * 100;
  return {
    roundedPaisa,
    roundingDiffPaisa: roundedPaisa - paisa,
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o === 0 ? TENS[t] : `${TENS[t]} ${ONES[o]}`;
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

function integerToBangladeshiWords(num: number): string {
  if (num === 0) return 'Zero';

  const parts: string[] = [];
  const crore = Math.floor(num / 10_000_000);
  let rem = num % 10_000_000;
  if (crore > 0) {
    parts.push(`${integerToBangladeshiWords(crore)} Crore`);
  }

  const lakh = Math.floor(rem / 100_000);
  rem %= 100_000;
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(rem / 1_000);
  rem %= 1_000;
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  }

  if (rem > 0) {
    parts.push(threeDigitsToWords(rem));
  }

  return parts.join(' ').trim();
}

/**
 * Converts integer paisa to Bangladeshi BDT words (Crore / Lakh / Thousand / Hundred).
 * Example: 126700 -> "One Thousand Two Hundred Sixty Seven Taka Only"
 */
export function amountInWordsBdt(paisa: number): string {
  assertSafeInteger(paisa, 'paisa');
  const isNegative = paisa < 0;
  const abs = Math.abs(paisa);
  const taka = Math.floor(abs / 100);
  const remPaisa = abs % 100;

  const prefix = isNegative ? 'Minus ' : '';
  if (remPaisa === 0) {
    return `${prefix}${integerToBangladeshiWords(taka)} Taka Only`;
  }
  return `${prefix}${integerToBangladeshiWords(taka)} Taka and ${twoDigitsToWords(remPaisa)} Paisa Only`;
}
