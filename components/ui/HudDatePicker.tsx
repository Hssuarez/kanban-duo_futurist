'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { getBogotaDayKey, formatBogotaDate } from '@/lib/dateUtils';

interface HudDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (newDateKey: string) => void;
  className?: string;
  compact?: boolean;
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAYS = ['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'];

function parseKey(dateKey: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || '').trim());
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
      day: Number(match[3]),
    };
  }
  const today = getBogotaDayKey(new Date().toISOString()).split('-').map(Number);
  return {
    year: today[0],
    month: today[1] - 1,
    day: today[2],
  };
}

function toKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const HudDatePicker: React.FC<HudDatePickerProps> = ({
  value,
  onChange,
  className = '',
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const todayKey = useMemo(() => getBogotaDayKey(new Date().toISOString()), []);
  const parsedValue = useMemo(() => parseKey(value), [value]);

  const [viewYear, setViewYear] = useState<number>(parsedValue.year);
  const [viewMonth, setViewMonth] = useState<number>(parsedValue.month);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setViewYear(parsedValue.year);
      setViewMonth(parsedValue.month);
    }
  }, [isOpen, parsedValue.year, parsedValue.month]);

  const updatePosition = () => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popoverWidth = 264;
    const popoverHeight = 295;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= popoverHeight || spaceBelow >= rect.top
        ? Math.min(rect.bottom + 6, window.innerHeight - popoverHeight - 8)
        : Math.max(8, rect.top - popoverHeight - 6);
    const left = Math.max(
      8,
      Math.min(rect.left, window.innerWidth - popoverWidth - 8)
    );
    setCoords({ top, left });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [isOpen]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1, 12, 0, 0);
    const firstDayIndex = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const totalDays = new Date(viewYear, viewMonth + 1, 0, 12, 0, 0).getDate();

    const prevMonthLast = new Date(viewYear, viewMonth, 0, 12, 0, 0);
    const prevDaysCount = prevMonthLast.getDate();
    const prevY = prevMonthLast.getFullYear();
    const prevM = prevMonthLast.getMonth();

    const cells: { key: string; day: number; inMonth: boolean }[] = [];

    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = prevDaysCount - i;
      cells.push({ key: toKey(prevY, prevM, d), day: d, inMonth: false });
    }

    for (let d = 1; d <= totalDays; d++) {
      cells.push({ key: toKey(viewYear, viewMonth, d), day: d, inMonth: true });
    }

    const totalCells = cells.length <= 35 ? 35 : 42;
    const remaining = totalCells - cells.length;
    const nextMonthFirst = new Date(viewYear, viewMonth + 1, 1, 12, 0, 0);
    const nextY = nextMonthFirst.getFullYear();
    const nextM = nextMonthFirst.getMonth();

    for (let d = 1; d <= remaining; d++) {
      cells.push({ key: toKey(nextY, nextM, d), day: d, inMonth: false });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 hover:border-cyan-500/60 focus:border-cyan-400 rounded-lg text-white transition-colors cursor-pointer ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-2 text-xs'
        } ${isOpen ? 'border-cyan-400 ring-1 ring-cyan-500/25' : ''} ${className}`}
      >
        <span className="font-mono truncate">
          {value ? formatBogotaDate(value) : 'Seleccionar fecha'}
        </span>
        <CalendarIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
      </button>

      {isOpen &&
        mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[120] w-[264px] rounded-xl bg-[#070c18] border border-cyan-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.95),0_0_25px_rgba(6,182,212,0.18)] p-3 text-zinc-100 animate-modal-enter font-sans select-none"
          >
            {/* Header Month Navigation */}
            <div className="flex items-center justify-between mb-2.5">
              <button
                type="button"
                onClick={goPrevMonth}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Mes anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="text-xs font-semibold text-white">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>

              <button
                type="button"
                onClick={goNextMonth}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Mes siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Headers */}
            <div className="grid grid-cols-7 gap-1 mb-1 text-center">
              {WEEKDAYS.map((wd) => (
                <span key={wd} className="text-[10px] font-mono text-zinc-500 font-semibold py-0.5">
                  {wd}
                </span>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((cell) => {
                const isSelected = cell.key === value;
                const isToday = cell.key === todayKey;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => {
                      onChange(cell.key);
                      setIsOpen(false);
                    }}
                    className={`h-7 rounded-lg text-[11px] font-mono transition-all cursor-pointer flex items-center justify-center ${
                      isSelected
                        ? 'bg-cyan-400 text-zinc-950 font-bold shadow-[0_0_10px_rgba(6,182,212,0.5)]'
                        : isToday
                        ? 'bg-cyan-950/70 text-cyan-300 border border-cyan-500/50 font-semibold'
                        : cell.inMonth
                        ? 'text-zinc-200 hover:bg-zinc-800'
                        : 'text-zinc-600 hover:bg-zinc-900'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer Quick Today */}
            <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  onChange(todayKey);
                  setIsOpen(false);
                }}
                className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                Hoy ({formatBogotaDate(todayKey)})
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
