import { useEffect, useMemo, useRef, useState } from 'react';
import {
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  differenceInMonths,
  differenceInSeconds,
  differenceInWeeks,
  format,
  intervalToDuration,
  isAfter,
  isBefore,
  isSameDay,
  startOfDay,
} from 'date-fns';
import { Calculator, Check, ChevronDown, Copy, RotateCcw } from 'lucide-react';

interface SelectOption {
  value: string;
  label: string;
  /** Lowercase searchable tokens for incremental keyboard type-ahead */
  tokens: string[];
}

interface TypeAheadSelectProps {
  id: string;
  ariaLabel: string;
  placeholder: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  noTranslateOptions?: boolean;
  /** Restrict type-ahead to digits 0-9 (e.g., Year / Day selectors) */
  numericOnly?: boolean;
  /** Roll over buffer cleanly once full length is reached (e.g., 4 for Year, 2 for Day) */
  maxBufferLength?: number;
}

const TYPE_AHEAD_RESET_MS = 750;

function extractTypedChar(
  e: KeyboardEvent | React.KeyboardEvent,
  numericOnly: boolean
): string | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;

  // Support both top-row digits and Numpad keys reliably
  if (/^Digit[0-9]$/.test(e.code)) {
    return e.code.slice(5);
  }
  if (/^Numpad[0-9]$/.test(e.code)) {
    return e.code.slice(6);
  }
  if (e.key.length === 1) {
    if (numericOnly) {
      return /^[0-9]$/.test(e.key) ? e.key : null;
    }
    return /^[a-z0-9]$/i.test(e.key) ? e.key.toLowerCase() : null;
  }
  return null;
}

/**
 * Clean dropdown select with full multi-digit/multi-character keyboard type-ahead
 * (750ms window: typing "1981" or "2015" jumps & scrolls directly to that exact year)
 * without adding any visible search bar clutter.
 */
function TypeAheadSelect({
  id,
  ariaLabel,
  placeholder,
  value,
  options,
  onChange,
  noTranslateOptions = false,
  numericOnly = false,
  maxBufferLength,
}: TypeAheadSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const bufferRef = useRef<string>('');
  const timerRef = useRef<number | null>(null);

  // Keep latest values in refs so open-state window keydown handler is never stale
  const latestRef = useRef({
    open,
    value,
    options,
    onChange,
    numericOnly,
    maxBufferLength,
  });
  latestRef.current = {
    open,
    value,
    options,
    onChange,
    numericOnly,
    maxBufferLength,
  };

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  // Scroll the selected option cleanly into the center of the dropdown list (never jolts page scroll)
  const scrollOptionIntoListView = (targetValue: string) => {
    const listEl = listRef.current;
    if (!listEl) return;
    const itemEl = listEl.querySelector<HTMLElement>(
      `[data-opt-val="${CSS.escape(targetValue)}"]`
    );
    if (!itemEl) return;
    const listRect = listEl.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();
    const relativeTop = itemRect.top - listRect.top + listEl.scrollTop;
    const centeredTop =
      relativeTop - listEl.clientHeight / 2 + itemRect.height / 2;
    listEl.scrollTop = Math.max(0, centeredTop);
  };

  useEffect(() => {
    if (open && value) {
      window.requestAnimationFrame(() => scrollOptionIntoListView(value));
    }
  }, [open, value]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        bufferRef.current = '';
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  // Clear pending type-ahead timeout on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const resetBufferLater = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      bufferRef.current = '';
      timerRef.current = null;
    }, TYPE_AHEAD_RESET_MS);
  };

  const findBestMatch = (opts: SelectOption[], query: string): SelectOption | undefined => {
    if (!query) return undefined;
    const q = query.toLowerCase();
    // 1. Exact match first (e.g., "1981" -> 1981, "2015" -> 2015)
    const exact = opts.find((opt) => opt.tokens.some((t) => t === q));
    if (exact) return exact;
    // 2. Closest option starting with typed prefix (e.g., "198" -> 1989, "201" -> 2019)
    return opts.find((opt) => opt.tokens.some((t) => t.startsWith(q)));
  };

  const processKeyEvent = (e: KeyboardEvent | React.KeyboardEvent) => {
    const {
      open: isOpen,
      value: curVal,
      options: curOpts,
      onChange: emitChange,
      numericOnly: digitsOnly,
      maxBufferLength: maxLen,
    } = latestRef.current;

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setOpen(false);
      }
      bufferRef.current = '';
      return;
    }

    if (e.key === 'Tab') {
      if (isOpen) {
        setOpen(false);
      }
      bufferRef.current = '';
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      bufferRef.current = '';
      setOpen((prev) => !prev);
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (curOpts.length === 0) return;
      bufferRef.current = '';
      const currentIdx = curOpts.findIndex((o) => o.value === curVal);
      const nextIdx =
        e.key === 'ArrowDown'
          ? currentIdx < 0
            ? 0
            : Math.min(curOpts.length - 1, currentIdx + 1)
          : currentIdx < 0
            ? 0
            : Math.max(0, currentIdx - 1);
      const nextOpt = curOpts[nextIdx];
      if (nextOpt) {
        emitChange(nextOpt.value);
        if (isOpen) {
          window.requestAnimationFrame(() => scrollOptionIntoListView(nextOpt.value));
        }
      }
      return;
    }

    if (e.key === 'Home' && curOpts.length > 0) {
      e.preventDefault();
      bufferRef.current = '';
      emitChange(curOpts[0].value);
      return;
    }

    if (e.key === 'End' && curOpts.length > 0) {
      e.preventDefault();
      bufferRef.current = '';
      emitChange(curOpts[curOpts.length - 1].value);
      return;
    }

    if (e.key === 'Backspace' && bufferRef.current.length > 0) {
      e.preventDefault();
      bufferRef.current = bufferRef.current.slice(0, -1);
      resetBufferLater();
      const matched = findBestMatch(curOpts, bufferRef.current);
      if (matched) {
        emitChange(matched.value);
        if (isOpen) {
          window.requestAnimationFrame(() => scrollOptionIntoListView(matched.value));
        }
      }
      return;
    }

    const ch = extractTypedChar(e, digitsOnly);
    if (!ch) return;

    // Prevent browser's default single-digit jump from interrupting multi-digit typing
    e.preventDefault();
    e.stopPropagation();

    // If a complete sequence (e.g., 4-digit year "1981") was already typed, start fresh on the next digit
    let nextBuffer =
      maxLen && bufferRef.current.length >= maxLen
        ? ch
        : bufferRef.current + ch;

    let matched = findBestMatch(curOpts, nextBuffer);

    // If extended sequence has no match (e.g., typo), gracefully try starting fresh with the new digit
    if (!matched && nextBuffer.length > 1) {
      const freshMatch = findBestMatch(curOpts, ch);
      if (freshMatch) {
        nextBuffer = ch;
        matched = freshMatch;
      }
    }

    bufferRef.current = nextBuffer;
    resetBufferLater();

    if (matched) {
      emitChange(matched.value);
      if (isOpen) {
        window.requestAnimationFrame(() => scrollOptionIntoListView(matched!.value));
      }
    }
  };

  // Capture typing anywhere while this dropdown is open (handles Safari/macOS button focus & scrollbar interaction)
  useEffect(() => {
    if (!open) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      processKeyEvent(e);
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [open]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    // When open, the capturing window listener handles the key once so we never double-append digits
    if (open) return;
    processKeyEvent(e);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          triggerRef.current?.focus();
          bufferRef.current = '';
          setOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`flex h-11 w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border bg-[#222222] px-3 text-left text-sm transition-colors focus:border-[#6366F1] focus:outline-none ${
          open ? 'border-[#6366F1]' : 'border-[#3D3D3D] hover:border-[#525252]'
        } ${selectedOption ? 'text-white' : 'text-[#888888]'}`}
      >
        <span
          data-no-translate={noTranslateOptions ? 'true' : undefined}
          className="truncate"
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#888888] transition-transform duration-150 ${
            open ? 'rotate-180 text-white' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-60 overflow-y-auto rounded-lg border border-[#3D3D3D] bg-[#1F1F23] py-1 shadow-2xl"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-opt-val={opt.value}
                data-no-translate={noTranslateOptions ? 'true' : undefined}
                onMouseDown={(e) => {
                  // Prevent blur before click completes
                  e.preventDefault();
                }}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  bufferRef.current = '';
                }}
                className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-sm transition-colors ${
                  isSelected
                    ? 'bg-[#6366F1] font-medium text-white'
                    : 'text-[#D4D4D4] hover:bg-[#2E2E34] hover:text-white'
                }`}
              >
                <span>{opt.label}</span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// DATE OPTIONS & HELPERS
// ============================================================================

const MONTH_OPTIONS: SelectOption[] = [
  { value: '1', label: 'January', tokens: ['january', 'jan', '1', '01'] },
  { value: '2', label: 'February', tokens: ['february', 'feb', '2', '02'] },
  { value: '3', label: 'March', tokens: ['march', 'mar', '3', '03'] },
  { value: '4', label: 'April', tokens: ['april', 'apr', '4', '04'] },
  { value: '5', label: 'May', tokens: ['may', '5', '05'] },
  { value: '6', label: 'June', tokens: ['june', 'jun', '6', '06'] },
  { value: '7', label: 'July', tokens: ['july', 'jul', '7', '07'] },
  { value: '8', label: 'August', tokens: ['august', 'aug', '8', '08'] },
  { value: '9', label: 'September', tokens: ['september', 'sep', 'sept', '9', '09'] },
  { value: '10', label: 'October', tokens: ['october', 'oct', '10'] },
  { value: '11', label: 'November', tokens: ['november', 'nov', '11'] },
  { value: '12', label: 'December', tokens: ['december', 'dec', '12'] },
];

function getDaysInMonth(year: number, month: number): number {
  if (!month) return 31;
  const safeYear = year || 2024; // default leap year when year not yet picked so Feb 29 stays selectable
  return new Date(safeYear, month, 0).getDate();
}

function buildDayOptions(yearStr: string, monthStr: string): SelectOption[] {
  const maxDay = getDaysInMonth(Number(yearStr) || 0, Number(monthStr) || 0);
  return Array.from({ length: maxDay }, (_, i) => {
    const d = i + 1;
    const str = String(d);
    const padded = str.padStart(2, '0');
    return {
      value: str,
      label: padded,
      tokens: d < 10 ? [str, padded] : [str],
    };
  });
}

function buildYearOptions(maxYear: number, minYear = 1900): SelectOption[] {
  const opts: SelectOption[] = [];
  for (let y = maxYear; y >= minYear; y--) {
    const str = String(y);
    opts.push({
      value: str,
      label: str,
      tokens: [str],
    });
  }
  return opts;
}

interface DateParts {
  day: string;
  month: string;
  year: string;
}

function getTodayParts(): DateParts {
  const now = new Date();
  return {
    day: String(now.getDate()),
    month: String(now.getMonth() + 1),
    year: String(now.getFullYear()),
  };
}

function partsToDate(parts: DateParts): Date | null {
  if (!parts.day || !parts.month || !parts.year) return null;
  const y = Number(parts.year);
  const m = Number(parts.month);
  const d = Number(parts.day);
  if (!y || !m || !d) return null;
  const maxDay = getDaysInMonth(y, m);
  return startOfDay(new Date(y, m - 1, Math.min(d, maxDay)));
}

function getBirthdayInYear(dob: Date, year: number): Date {
  const month = dob.getMonth();
  const day = dob.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return startOfDay(new Date(year, month, Math.min(day, lastDay)));
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

interface AgeCalculationResult {
  years: number;
  months: number;
  days: number;
  totalMonths: number;
  totalWeeks: number;
  totalDays: number;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
  isLiveClock: boolean;
  nextBirthdayMonths: number;
  nextBirthdayDays: number;
  isBirthdayToday: boolean;
  dobFormatted: string;
  targetFormatted: string;
  headline: string;
  copyText: string;
}

export function AgeCalculatorWorkspace() {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const dobYearOptions = useMemo(() => buildYearOptions(currentYear, 1900), [currentYear]);
  const targetYearOptions = useMemo(
    () => buildYearOptions(currentYear + 50, 1900),
    [currentYear]
  );

  const [dobParts, setDobParts] = useState<DateParts>({
    day: '',
    month: '',
    year: '',
  });
  const [targetParts, setTargetParts] = useState<DateParts>(() => getTodayParts());
  const [submittedIncomplete, setSubmittedIncomplete] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());
  const copyTimerRef = useRef<number | null>(null);

  const isTargetToday = useMemo(() => {
    const parsedTarget = partsToDate(targetParts);
    if (!parsedTarget) return false;
    return isSameDay(parsedTarget, startOfDay(new Date()));
  }, [targetParts]);

  const hasCompleteDob = Boolean(dobParts.day && dobParts.month && dobParts.year);

  // Tick every 1 second only when visible, a birth date is selected, and target date is Today
  useEffect(() => {
    if (!hasCompleteDob || !isTargetToday) return;

    let intervalId: number | null = null;

    const startTicker = () => {
      if (intervalId !== null) return;
      setLiveNow(new Date());
      intervalId = window.setInterval(() => {
        setLiveNow(new Date());
      }, 1000);
    };

    const stopTicker = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopTicker();
      } else {
        startTicker();
      }
    };

    if (!document.hidden) {
      startTicker();
    }
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stopTicker();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [hasCompleteDob, isTargetToday]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const dobDayOptions = useMemo(
    () => buildDayOptions(dobParts.year, dobParts.month),
    [dobParts.year, dobParts.month]
  );
  const targetDayOptions = useMemo(
    () => buildDayOptions(targetParts.year, targetParts.month),
    [targetParts.year, targetParts.month]
  );

  const updateDobPart = (field: keyof DateParts, val: string) => {
    setDobParts((prev) => {
      const next = { ...prev, [field]: val };
      if (next.day && next.month) {
        const maxDay = getDaysInMonth(Number(next.year) || 0, Number(next.month));
        if (Number(next.day) > maxDay) {
          next.day = String(maxDay);
        }
      }
      return next;
    });
    setSubmittedIncomplete(false);
    setCopied(false);
  };

  const updateTargetPart = (field: keyof DateParts, val: string) => {
    setTargetParts((prev) => {
      const next = { ...prev, [field]: val };
      if (next.day && next.month) {
        const maxDay = getDaysInMonth(Number(next.year) || 0, Number(next.month));
        if (Number(next.day) > maxDay) {
          next.day = String(maxDay);
        }
      }
      return next;
    });
    setCopied(false);
  };

  const calculation = useMemo<{
    result: AgeCalculationResult | null;
    error: string | null;
  }>(() => {
    const dobComplete = Boolean(dobParts.day && dobParts.month && dobParts.year);
    const targetComplete = Boolean(
      targetParts.day && targetParts.month && targetParts.year
    );

    if (!dobComplete) {
      return {
        result: null,
        error: submittedIncomplete
          ? 'Please select Day, Month, and Year for your Date of Birth.'
          : null,
      };
    }

    if (!targetComplete) {
      return {
        result: null,
        error: 'Please select a complete target date.',
      };
    }

    const dob = partsToDate(dobParts);
    const target = partsToDate(targetParts);
    const today = startOfDay(new Date());

    if (!dob || !target) {
      return { result: null, error: 'Please select valid dates.' };
    }
    if (isAfter(dob, today)) {
      return {
        result: null,
        error: 'Date of Birth cannot be in the future. Please choose a valid birth date.',
      };
    }
    if (isAfter(dob, target)) {
      return {
        result: null,
        error:
          'Date of Birth cannot be after the "Age at the Date of" date. Please adjust either date.',
      };
    }

    const duration = intervalToDuration({ start: dob, end: target });
    const years = duration.years ?? 0;
    const months = duration.months ?? 0;
    const days = duration.days ?? 0;

    const totalMonths = differenceInMonths(target, dob);
    const totalWeeks = differenceInWeeks(target, dob);
    const totalDays = differenceInDays(target, dob);

    const exactEnd = isTargetToday ? liveNow : target;
    const totalHours = Math.max(0, differenceInHours(exactEnd, dob));
    const totalMinutes = Math.max(0, differenceInMinutes(exactEnd, dob));
    const totalSeconds = Math.max(0, differenceInSeconds(exactEnd, dob));

    let nextBirthday = getBirthdayInYear(dob, target.getFullYear());
    const isBirthdayToday = isSameDay(nextBirthday, target);
    if (!isBirthdayToday && isBefore(nextBirthday, target)) {
      nextBirthday = getBirthdayInYear(dob, target.getFullYear() + 1);
    }

    const nextDur = isBirthdayToday
      ? { months: 0, days: 0 }
      : intervalToDuration({ start: target, end: nextBirthday });

    const nextBirthdayMonths = nextDur.months ?? 0;
    const nextBirthdayDays = nextDur.days ?? 0;

    const dobFormatted = format(dob, 'MMM d, yyyy');
    const targetFormatted = format(target, 'MMM d, yyyy');
    const headline = `${pluralize(years, 'Year', 'Years')}, ${pluralize(
      months,
      'Month',
      'Months'
    )}, ${pluralize(days, 'Day', 'Days')}`;

    const nextBdayText = isBirthdayToday
      ? 'Today'
      : `${pluralize(nextBirthdayMonths, 'Month', 'Months')}, ${pluralize(
          nextBirthdayDays,
          'Day',
          'Days'
        )}`;

    const copyText = `Age: ${headline} (DOB: ${dobFormatted} · As of: ${targetFormatted}) | Total: ${totalMonths.toLocaleString()} months, ${totalWeeks.toLocaleString()} weeks, ${totalDays.toLocaleString()} days, ${totalHours.toLocaleString()} hours, ${totalMinutes.toLocaleString()} minutes, ${totalSeconds.toLocaleString()} seconds | Next Birthday: ${nextBdayText}`;

    return {
      error: null,
      result: {
        years,
        months,
        days,
        totalMonths,
        totalWeeks,
        totalDays,
        totalHours,
        totalMinutes,
        totalSeconds,
        isLiveClock: isTargetToday,
        nextBirthdayMonths,
        nextBirthdayDays,
        isBirthdayToday,
        dobFormatted,
        targetFormatted,
        headline,
        copyText,
      },
    };
  }, [dobParts, targetParts, submittedIncomplete, isTargetToday, liveNow]);

  const handleCalculateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dobParts.day || !dobParts.month || !dobParts.year) {
      setSubmittedIncomplete(true);
      return;
    }
    setSubmittedIncomplete(false);
  };

  const handleReset = () => {
    setDobParts({ day: '', month: '', year: '' });
    setTargetParts(getTodayParts());
    setSubmittedIncomplete(false);
    setCopied(false);
  };

  const handleCopy = async () => {
    if (!calculation.result) return;
    try {
      await navigator.clipboard.writeText(calculation.result.copyText);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-6">
      {/* Simple, Uncluttered Day / Month / Year Pickers with Keyboard Type-Ahead */}
      <form onSubmit={handleCalculateSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Date of Birth */}
          <div>
            <label
              htmlFor="age-dob-day"
              className="block text-sm font-medium text-white"
            >
              Date of Birth
            </label>
            <div className="mt-2 grid grid-cols-[0.82fr_1.35fr_1fr] gap-2">
              <TypeAheadSelect
                id="age-dob-day"
                ariaLabel="Date of Birth Day"
                placeholder="Day"
                value={dobParts.day}
                options={dobDayOptions}
                onChange={(val) => updateDobPart('day', val)}
                noTranslateOptions
                numericOnly
                maxBufferLength={2}
              />
              <TypeAheadSelect
                id="age-dob-month"
                ariaLabel="Date of Birth Month"
                placeholder="Month"
                value={dobParts.month}
                options={MONTH_OPTIONS}
                onChange={(val) => updateDobPart('month', val)}
              />
              <TypeAheadSelect
                id="age-dob-year"
                ariaLabel="Date of Birth Year"
                placeholder="Year"
                value={dobParts.year}
                options={dobYearOptions}
                onChange={(val) => updateDobPart('year', val)}
                noTranslateOptions
                numericOnly
                maxBufferLength={4}
              />
            </div>
          </div>

          {/* Age at the Date of */}
          <div>
            <label
              htmlFor="age-target-day"
              className="block text-sm font-medium text-white"
            >
              Age at the Date of
            </label>
            <div className="mt-2 grid grid-cols-[0.82fr_1.35fr_1fr] gap-2">
              <TypeAheadSelect
                id="age-target-day"
                ariaLabel="Target Date Day"
                placeholder="Day"
                value={targetParts.day}
                options={targetDayOptions}
                onChange={(val) => updateTargetPart('day', val)}
                noTranslateOptions
                numericOnly
                maxBufferLength={2}
              />
              <TypeAheadSelect
                id="age-target-month"
                ariaLabel="Target Date Month"
                placeholder="Month"
                value={targetParts.month}
                options={MONTH_OPTIONS}
                onChange={(val) => updateTargetPart('month', val)}
              />
              <TypeAheadSelect
                id="age-target-year"
                ariaLabel="Target Date Year"
                placeholder="Year"
                value={targetParts.year}
                options={targetYearOptions}
                onChange={(val) => updateTargetPart('year', val)}
                noTranslateOptions
                numericOnly
                maxBufferLength={4}
              />
            </div>
          </div>
        </div>

        {/* Clean Action Row */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5]"
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            <span>Calculate Age</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222222] px-4 py-2.5 text-sm font-medium text-[#D4D4D4] transition-colors hover:bg-[#323232] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {/* Polite Inline Validation Message */}
        {calculation.error && (
          <p role="alert" className="text-sm text-amber-300">
            {calculation.error}
          </p>
        )}
      </form>

      {/* Clean & Clear Result Display */}
      {calculation.result && (
        <div className="border-t border-[#3D3D3D] pt-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#A3A3A3]">
                Exact Age
              </p>
              <p
                data-no-translate="true"
                className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-4xl"
              >
                {calculation.result.headline}
              </p>
              <p className="mt-2 text-xs text-[#A3A3A3]">
                From{' '}
                <span className="text-[#D4D4D4]">
                  {calculation.result.dobFormatted}
                </span>{' '}
                to{' '}
                <span className="text-[#D4D4D4]">
                  {calculation.result.targetFormatted}
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                copied
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#3D3D3D] bg-[#222222] text-white hover:border-[#6366F1] hover:bg-[#323232]'
              }`}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied!' : 'Copy Result'}</span>
            </button>
          </div>

          {/* Simple Summary Row */}
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#343434] pt-5 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-[#A3A3A3]">Total Months</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-white">
                {calculation.result.totalMonths.toLocaleString()}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#A3A3A3]">Total Weeks</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-white">
                {calculation.result.totalWeeks.toLocaleString()}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#A3A3A3]">Total Days</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-white">
                {calculation.result.totalDays.toLocaleString()}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#A3A3A3]">Next Birthday</dt>
              <dd className="mt-1 text-base font-semibold text-[#C084FC]">
                {calculation.result.isBirthdayToday
                  ? 'Today!'
                  : `${pluralize(
                      calculation.result.nextBirthdayMonths,
                      'month',
                      'months'
                    )}, ${pluralize(
                      calculation.result.nextBirthdayDays,
                      'day',
                      'days'
                    )}`}
              </dd>
            </div>
          </dl>

          {/* Compact Hours, Minutes & Live Seconds Row */}
          <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-[#343434] pt-5 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-[#A3A3A3]">Total Hours</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                {calculation.result.totalHours.toLocaleString()}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#A3A3A3]">Total Minutes</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                {calculation.result.totalMinutes.toLocaleString()}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#A3A3A3]">Total Seconds</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                {calculation.result.totalSeconds.toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
