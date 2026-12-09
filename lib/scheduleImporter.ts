import { TaskPriority, TaskStatus } from './types';

export type ScheduleDateMode = 'sequential' | 'weekdays' | 'detected';

export type DetectedScheduleFormat = 'day_blocks' | 'table' | 'list';

export interface ImportedTaskDraft {
  id: string;
  included: boolean;
  dayLabel: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD
  priority: TaskPriority;
  status: TaskStatus;
  assignedTo: string;
  durationLabel?: string;
  modulesLabel?: string;
  detectedDate?: string;
}

export interface ParseScheduleOptions {
  startDate: string; // YYYY-MM-DD
  dateMode: ScheduleDateMode;
  defaultPriority: TaskPriority;
  defaultStatus: TaskStatus;
  defaultAssignedTo: string;
  referenceYear?: number;
}

export interface ParseScheduleResult {
  format: DetectedScheduleFormat;
  drafts: ImportedTaskDraft[];
  warnings: string[];
}

const SPANISH_MONTHS: Record<string, number> = {
  ene: 1,
  enero: 1,
  feb: 2,
  febrero: 2,
  mar: 3,
  marzo: 3,
  abr: 4,
  abril: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  jul: 7,
  julio: 7,
  ago: 8,
  agosto: 8,
  sep: 9,
  sept: 9,
  septiembre: 9,
  oct: 10,
  octubre: 10,
  nov: 11,
  noviembre: 11,
  dic: 12,
  diciembre: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateParts(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Adds days to a YYYY-MM-DD date key safely at local noon to avoid DST/UTC shifts.
 * If weekdaysOnly is true, Saturday (6) and Sunday (0) are skipped.
 */
export function addDaysToDateKey(
  dateKey: string,
  daysOffset: number,
  weekdaysOnly: boolean = false
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)
    : new Date();

  if (isNaN(base.getTime())) {
    const now = new Date();
    return formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  if (!weekdaysOnly) {
    base.setDate(base.getDate() + daysOffset);
    return formatDateParts(base.getFullYear(), base.getMonth() + 1, base.getDate());
  }

  // Ensure start day itself lands on a weekday if starting on Sat/Sun
  while (base.getDay() === 0 || base.getDay() === 6) {
    base.setDate(base.getDate() + 1);
  }

  let remaining = Math.max(0, daysOffset);
  while (remaining > 0) {
    base.setDate(base.getDate() + 1);
    const dow = base.getDay();
    if (dow !== 0 && dow !== 6) {
      remaining--;
    }
  }

  return formatDateParts(base.getFullYear(), base.getMonth() + 1, base.getDate());
}

/**
 * Attempts to parse ISO, DD/MM/YYYY, or Spanish month strings like "Mié 9 dic" / "14 dic".
 */
export function tryParseSpanishOrIsoDate(raw: string, referenceYear: number): string | null {
  if (!raw) return null;
  const clean = raw.trim();

  // YYYY-MM-DD
  const isoMatch = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(clean);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return formatDateParts(y, m, d);
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(clean);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return formatDateParts(y, m, d);
    }
  }

  // Spanish "Mié 9 dic" or "9 de diciembre"
  const esMatch =
    /(?:(?:lun|mar|mié|mie|jue|vie|sáb|sab|dom)[a-záéíóú]*\.?\s*)?(\d{1,2})\s+(?:de\s+)?(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\b/i.exec(
      clean
    );
  if (esMatch) {
    const d = Number(esMatch[1]);
    const monthKey = esMatch[2].toLowerCase();
    const m = SPANISH_MONTHS[monthKey];
    if (m && d >= 1 && d <= 31) {
      return formatDateParts(referenceYear, m, d);
    }
  }

  return null;
}

function resolveScheduledDate(
  index: number,
  detectedDate: string | null,
  options: ParseScheduleOptions
): string {
  if (options.dateMode === 'detected' && detectedDate) {
    return detectedDate;
  }
  return addDaysToDateKey(options.startDate, index, options.dateMode === 'weekdays');
}

function buildDescription(parts: {
  modules?: string;
  duration?: string;
  focus?: string;
}): string {
  const meta: string[] = [];
  if (parts.modules) meta.push(`Módulos: ${parts.modules}`);
  if (parts.duration) meta.push(`Duración: ${parts.duration}`);
  const lines: string[] = [];
  if (meta.length > 0) lines.push(meta.join(' · '));
  if (parts.focus) lines.push(parts.focus);
  return lines.join('\n').trim();
}

function buildCleanTitle(dayLabel: string, modules: string | undefined, focus: string): string {
  const cleanFocus = focus.replace(/\s+/g, ' ').trim();
  const shortFocus =
    cleanFocus.length > 90 ? `${cleanFocus.slice(0, 87).trim()}...` : cleanFocus;

  if (dayLabel && modules && shortFocus) {
    return `${dayLabel} (Mód. ${modules}): ${shortFocus}`;
  }
  if (dayLabel && shortFocus) {
    return `${dayLabel}: ${shortFocus}`;
  }
  if (shortFocus) return shortFocus;
  return dayLabel || 'Tarea programada';
}

/**
 * Parses concatenated or multiline "Día N ..." blocks.
 * Handles glued columns like "Día 1Mié 9 dic011h 30mFundamentos..."
 */
function parseDayBlocks(rawText: string, options: ParseScheduleOptions): ImportedTaskDraft[] {
  const refYear =
    options.referenceYear || Number(options.startDate.slice(0, 4)) || new Date().getFullYear();

  // Match "Día <number>" (prefer capitalized "Día" if multiple exist to avoid matching prose like "al día 2")
  const strictRegex = /Día\s*(\d+)/g;
  let matches = Array.from(rawText.matchAll(strictRegex));
  if (matches.length < 2) {
    matches = Array.from(rawText.matchAll(/D[ií]a\s*(\d+)/gi));
  }
  if (matches.length === 0) return [];

  const drafts: ImportedTaskDraft[] = [];

  for (let i = 0; i < matches.length; i++) {
    const currentMatch = matches[i];
    const dayNum = currentMatch[1];
    const startIdx = (currentMatch.index ?? 0) + currentMatch[0].length;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    let body = rawText.slice(startIdx, endIdx).trim();

    if (!body) continue;

    // 1. Extract leading date if present
    let detectedDate: string | null = null;
    const leadingDateRegex =
      /^(?:(?:lun|mar|mié|mie|jue|vie|sáb|sab|dom)[a-záéíóú]*\.?\s*)?(?:(\d{4}-\d{2}-\d{2})|(\d{1,2}[/-]\d{1,2}[/-]\d{4})|(\d{1,2}\s+(?:de\s+)?(?:ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)))\s*/i;
    const dateMatch = leadingDateRegex.exec(body);
    if (dateMatch) {
      detectedDate = tryParseSpanishOrIsoDate(dateMatch[0], refYear);
      body = body.slice(dateMatch[0].length).trim();
    }

    // 2. Extract duration (supports glued 2-digit module + 1-digit hour like "011h 30m", "052h 00m", "(Parte 1)2h 00m")
    let durationLabel: string | undefined;
    let modulesLabel: string | undefined;
    let focus = body;

    // Look for duration pattern: either preceded by non-digit/whitespace or glued after 2-digit module
    const durationRegex = /(?:^|[\s),]|(\d{2}))(\d{1,2}\s*h(?:\s*\d{1,2}\s*m)?|\d{1,3}\s*m(?:in)?)/i;
    const durMatch = durationRegex.exec(body);
    if (durMatch && durMatch.index !== undefined) {
      const gluedPrefix = durMatch[1] || '';
      const durStart = durMatch.index + (durMatch[0].indexOf(durMatch[2]));
      const durEnd = durMatch.index + durMatch[0].length;

      // If gluedPrefix exists, it belongs to modulesLabel; if preceded by whitespace/paren, include up to durStart
      const rawModules = body.slice(0, durStart).replace(/^[\t|;,]+|[\t|;,]+$/g, '').trim();
      if (rawModules) {
        modulesLabel = rawModules;
      } else if (gluedPrefix) {
        modulesLabel = gluedPrefix;
      }

      durationLabel = durMatch[2].replace(/\s+/g, ' ').trim();
      focus = body.slice(durEnd).replace(/^[\t|;,:\-–]+/, '').trim();
    } else {
      // Fallback: check tab/pipe separation if no duration found
      const cols = body.split(/\t|\s*\|\s*/).map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 2) {
        modulesLabel = cols[0];
        focus = cols.slice(1).join(' — ');
      }
    }

    const dayLabel = `Día ${dayNum}`;
    const dueDate = resolveScheduledDate(drafts.length, detectedDate, options);
    const title = buildCleanTitle(dayLabel, modulesLabel, focus);
    const description = buildDescription({
      modules: modulesLabel,
      duration: durationLabel,
      focus,
    });

    drafts.push({
      id: `draft-${drafts.length + 1}`,
      included: true,
      dayLabel,
      title,
      description,
      dueDate,
      priority: options.defaultPriority,
      status: options.defaultStatus,
      assignedTo: options.defaultAssignedTo,
      durationLabel,
      modulesLabel,
      detectedDate: detectedDate || undefined,
    });
  }

  return drafts;
}

/**
 * Parses Markdown pipe tables, TSV (Excel/Sheets), or CSV/semicolon tables.
 */
function parseStructuredTable(rawText: string, options: ParseScheduleOptions): ImportedTaskDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return [];

  const isMarkdown = lines.filter((l) => l.includes('|')).length >= 2;
  const isTsv = !isMarkdown && lines.filter((l) => l.includes('\t')).length >= 2;
  const delimiter = isMarkdown ? '|' : isTsv ? '\t' : lines.some((l) => l.includes(';')) ? ';' : ',';

  if (!isMarkdown && !isTsv && !lines.every((l) => l.includes(delimiter))) {
    return [];
  }

  const splitRow = (line: string): string[] => {
    if (isMarkdown) {
      return line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    }
    return line.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  };

  const rows = lines
    .filter((l) => !(isMarkdown && /^[\s|:-]+$/.test(l)))
    .map(splitRow)
    .filter((cols) => cols.some((c) => c.length > 0));

  if (rows.length === 0) return [];

  const refYear =
    options.referenceYear || Number(options.startDate.slice(0, 4)) || new Date().getFullYear();

  // Detect if first row is a header
  const firstRowJoined = rows[0].join(' ').toLowerCase();
  const hasHeader =
    /(día|dia|day|fecha|date|módulo|modulo|module|duración|duracion|enfoque|tarea|title|descripción|descripcion)/.test(
      firstRowJoined
    );

  const headers = hasHeader ? rows[0].map((h) => h.toLowerCase()) : [];
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const findCol = (patterns: RegExp[]): number => {
    if (!hasHeader) return -1;
    return headers.findIndex((h) => patterns.some((p) => p.test(h)));
  };

  const colDay = findCol([/d[ií]a|day/]);
  const colDate = findCol([/fecha|date/]);
  const colModules = findCol([/m[oó]dulo|module|tema|bloque/]);
  const colDuration = findCol([/duraci[oó]n|duration|tiempo|horas/]);
  const colFocus = findCol([/enfoque|tarea|task|t[ií]tulo|title|descripci[oó]n|description|actividad/]);

  const drafts: ImportedTaskDraft[] = [];

  for (const cols of dataRows) {
    if (cols.every((c) => !c)) continue;

    let dayLabel = colDay >= 0 ? cols[colDay] || '' : '';
    let dateRaw = colDate >= 0 ? cols[colDate] || '' : '';
    let modulesLabel = colModules >= 0 ? cols[colModules] || '' : '';
    let durationLabel = colDuration >= 0 ? cols[colDuration] || '' : '';
    let focus = colFocus >= 0 ? cols[colFocus] || '' : '';

    // Fallback mapping when headers weren't explicit
    if (!hasHeader || (colFocus < 0 && cols.length >= 2)) {
      if (cols.length >= 5) {
        dayLabel = dayLabel || cols[0];
        dateRaw = dateRaw || cols[1];
        modulesLabel = modulesLabel || cols[2];
        durationLabel = durationLabel || cols[3];
        focus = focus || cols.slice(4).join(' — ');
      } else if (cols.length === 4) {
        dayLabel = dayLabel || cols[0];
        dateRaw = dateRaw || cols[1];
        durationLabel = durationLabel || cols[2];
        focus = focus || cols[3];
      } else if (cols.length === 3) {
        dayLabel = dayLabel || cols[0];
        dateRaw = dateRaw || cols[1];
        focus = focus || cols[2];
      } else if (cols.length === 2) {
        const maybeDate = tryParseSpanishOrIsoDate(cols[0], refYear);
        if (maybeDate) {
          dateRaw = cols[0];
          focus = cols[1];
        } else {
          dayLabel = cols[0];
          focus = cols[1];
        }
      } else {
        focus = cols[0];
      }
    }

    const detectedDate = tryParseSpanishOrIsoDate(dateRaw, refYear);
    const effectiveDayLabel = dayLabel || `Día ${drafts.length + 1}`;
    const dueDate = resolveScheduledDate(drafts.length, detectedDate, options);
    const title = buildCleanTitle(effectiveDayLabel, modulesLabel || undefined, focus);
    const description = buildDescription({
      modules: modulesLabel || undefined,
      duration: durationLabel || undefined,
      focus,
    });

    drafts.push({
      id: `draft-${drafts.length + 1}`,
      included: true,
      dayLabel: effectiveDayLabel,
      title,
      description,
      dueDate,
      priority: options.defaultPriority,
      status: options.defaultStatus,
      assignedTo: options.defaultAssignedTo,
      durationLabel: durationLabel || undefined,
      modulesLabel: modulesLabel || undefined,
      detectedDate: detectedDate || undefined,
    });
  }

  return drafts;
}

/**
 * Fallback parser: one task per non-empty line (supports bullets and numbered lists).
 */
function parseLineList(rawText: string, options: ParseScheduleOptions): ImportedTaskDraft[] {
  const refYear =
    options.referenceYear || Number(options.startDate.slice(0, 4)) || new Date().getFullYear();

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^cronograma\b/i.test(l));

  return lines.map((line, index) => {
    const cleaned = line.replace(/^([-*•]|\d+[.)])\s+/, '').trim();
    const detectedDate = tryParseSpanishOrIsoDate(cleaned, refYear);
    const dueDate = resolveScheduledDate(index, detectedDate, options);
    const dayLabel = `Día ${index + 1}`;

    return {
      id: `draft-${index + 1}`,
      included: true,
      dayLabel,
      title: cleaned.length > 100 ? `${cleaned.slice(0, 97).trim()}...` : cleaned,
      description: cleaned,
      dueDate,
      priority: options.defaultPriority,
      status: options.defaultStatus,
      assignedTo: options.defaultAssignedTo,
      detectedDate: detectedDate || undefined,
    };
  });
}

export function parseScheduleText(
  rawText: string,
  options: ParseScheduleOptions
): ParseScheduleResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { format: 'list', drafts: [], warnings: ['Pega un cronograma o lista de tareas para analizar.'] };
  }

  const warnings: string[] = [];

  // 1. Check structured table (Markdown pipes or TSV) first if multiline
  const lineCount = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
  if (lineCount >= 2) {
    const tableDrafts = parseStructuredTable(trimmed, options);
    if (tableDrafts.length > 0) {
      return { format: 'table', drafts: tableDrafts, warnings };
    }
  }

  // 2. Check "Día N" blocks (works for both concatenated single-line paste and multiline blocks)
  const dayBlockDrafts = parseDayBlocks(trimmed, options);
  if (dayBlockDrafts.length > 0) {
    return { format: 'day_blocks', drafts: dayBlockDrafts, warnings };
  }

  // 3. Fallback: simple line list
  const listDrafts = parseLineList(trimmed, options);
  if (listDrafts.length === 1 && listDrafts[0].title.length > 120) {
    warnings.push(
      'Se detectó una sola línea larga. Si pegaste una tabla sin saltos de línea, asegúrate de que cada bloque comience con "Día 1", "Día 2", etc.'
    );
  }
  return { format: 'list', drafts: listDrafts, warnings };
}
