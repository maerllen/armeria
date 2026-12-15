import {
  AcademyCourse,
  EquipeProfessoresCursoFormacao,
  TurmaCftp
} from '../types';
import { storage } from '../services/storage';

const normalizeDateIsoLocal = (raw?: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  const dashBrMatch = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dashBrMatch) return `${dashBrMatch[3]}-${dashBrMatch[2]}-${dashBrMatch[1]}`;
  return '';
};

const canonicalTurmaKeyLocal = (raw?: string): string => {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/^TURMA\s+/, '')
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  const m = cleaned.match(/^([A-Z]+)0*(\d+)([A-Z]*)$/);
  if (m) return `${m[1]}${parseInt(m[2], 10)}${m[3]}`;
  return cleaned;
};

interface CourseTurmaPeriodMeta {
  id: string;
  startIso: string;
  endIso: string;
  startYM: string;
  endYM: string;
  createdAt: string;
  turmaKeys: Set<string>;
}

const getCourseEffectiveDates = (course: AcademyCourse): { startIso: string; endIso: string } => {
  const allDates: string[] = [];

  const s = normalizeDateIsoLocal(course.startDate);
  const e = normalizeDateIsoLocal(course.endDate);
  if (s) allDates.push(s);
  if (e) allDates.push(e);

  if (Array.isArray(course.dates)) {
    for (const d of course.dates) {
      const iso = normalizeDateIsoLocal(d);
      if (iso) allDates.push(iso);
    }
  }

  if (Array.isArray(course.moduleSchedule)) {
    for (const row of course.moduleSchedule) {
      const iso = normalizeDateIsoLocal(row?.data);
      if (iso) allDates.push(iso);
    }
  }

  allDates.sort();
  let startIso = s || allDates[0] || normalizeDateIsoLocal(course.createdAt);
  let endIso = e || allDates[allDates.length - 1] || startIso;
  if (startIso && endIso && endIso < startIso) {
    const tmp = startIso;
    startIso = endIso;
    endIso = tmp;
  }
  return { startIso, endIso };
};

/**
 * Builds a display-only suffix map (`${cursoId}|${canonicalTurmaKey}` -> 'A' | 'B' | ...)
 * for CFTP courses that overlap in period (at least sharing the same calendar month,
 * e.g. one ending in the same month another begins) and share the same turma nomenclature.
 *
 * The earlier-started (or earlier-created) course keeps the original turma name (e.g. `DL01`),
 * and the later-started/created overlapping course receives the suffix `A` (e.g. `DL01A`)
 * strictly for UI display.
 */
export const buildCftpTurmaDisplaySuffixMap = (
  courses: AcademyCourse[],
  extraTurmasCftp?: TurmaCftp[],
  extraEquipesCftp?: EquipeProfessoresCursoFormacao[]
): Map<string, string> => {
  const suffixMap = new Map<string, string>();
  const formacaoCourses = (courses || []).filter((c) => !c.type || c.type === 'Formação');
  if (formacaoCourses.length < 2) return suffixMap;

  const extraTurmasByCourse = new Map<string, Set<string>>();
  const registerExtra = (cursoId?: string, turma?: string) => {
    if (!cursoId || !turma) return;
    const tk = canonicalTurmaKeyLocal(turma);
    if (!tk) return;
    let set = extraTurmasByCourse.get(cursoId);
    if (!set) {
      set = new Set();
      extraTurmasByCourse.set(cursoId, set);
    }
    set.add(tk);
  };

  for (const t of extraTurmasCftp || []) {
    registerExtra(t.cursoId, t.turma);
  }
  for (const eq of extraEquipesCftp || []) {
    for (const t of eq.turmas || []) registerExtra(eq.cursoId, t);
    for (const a of eq.escalaAulas || []) registerExtra(eq.cursoId, a.turma);
  }

  const metas: CourseTurmaPeriodMeta[] = formacaoCourses.map((c) => {
    const { startIso, endIso } = getCourseEffectiveDates(c);
    const turmaKeys = new Set<string>(extraTurmasByCourse.get(c.id) || []);

    if (Array.isArray(c.moduleSchedule)) {
      for (const row of c.moduleSchedule) {
        const tk = canonicalTurmaKeyLocal(row?.turma);
        if (tk) turmaKeys.add(tk);
      }
    }

    return {
      id: c.id,
      startIso,
      endIso,
      startYM: startIso ? startIso.slice(0, 7) : '',
      endYM: endIso ? endIso.slice(0, 7) : '',
      createdAt: String(c.createdAt || ''),
      turmaKeys
    };
  });

  // Sort chronologically: earliest started first; tie-breaker: earliest created first; then id
  metas.sort((a, b) => {
    const aHasStart = Boolean(a.startIso);
    const bHasStart = Boolean(b.startIso);
    if (aHasStart !== bHasStart) return aHasStart ? -1 : 1;
    if (a.startIso !== b.startIso) return a.startIso.localeCompare(b.startIso);
    const aHasCreated = Boolean(a.createdAt);
    const bHasCreated = Boolean(b.createdAt);
    if (aHasCreated !== bHasCreated) return aHasCreated ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
    return a.id.localeCompare(b.id);
  });

  const overlapsByMonth = (a: CourseTurmaPeriodMeta, b: CourseTurmaPeriodMeta): boolean => {
    if (!a.startYM || !a.endYM || !b.startYM || !b.endYM) return false;
    return a.startYM <= b.endYM && b.startYM <= a.endYM;
  };

  // For each course in chronological order and each of its turmas:
  // If any earlier overlapping course has the same turma nomenclature, assign the first available
  // letter suffix ('A', 'B', 'C'...) not already used by those overlapping earlier courses.
  for (let i = 0; i < metas.length; i++) {
    const cur = metas[i];
    for (const tk of cur.turmaKeys) {
      let hasEarlierOverlap = false;
      const usedLetters = new Set<string>();

      for (let j = 0; j < i; j++) {
        const prev = metas[j];
        if (!prev.turmaKeys.has(tk)) continue;
        if (!overlapsByMonth(prev, cur)) continue;
        hasEarlierOverlap = true;
        const prevSuffix = suffixMap.get(`${prev.id}|${tk}`) || '';
        if (prevSuffix) usedLetters.add(prevSuffix);
      }

      if (hasEarlierOverlap) {
        let code = 65; // 'A'
        while (usedLetters.has(String.fromCharCode(code)) && code < 90) {
          code += 1;
        }
        suffixMap.set(`${cur.id}|${tk}`, String.fromCharCode(code));
      }
    }
  }

  return suffixMap;
};

// Lightweight cache for global calls via storage
let cachedSignature = '';
let cachedSuffixMap: Map<string, string> = new Map();

export const getGlobalCftpTurmaDisplaySuffixMap = (
  coursesOverride?: AcademyCourse[]
): Map<string, string> => {
  const courses = coursesOverride && coursesOverride.length > 0 ? coursesOverride : storage.getAcademyCourses();
  const turmasCftp = storage.getTurmasCftp();
  const equipesCftp = storage.getEquipesProfessoresCftp();

  const sig = `${courses.length}:${courses.map((c) => `${c.id}|${c.startDate || ''}|${c.endDate || ''}|${c.moduleSchedule?.length || 0}`).join(',')}|T:${turmasCftp.length}|E:${equipesCftp.length}`;
  if (sig === cachedSignature) {
    return cachedSuffixMap;
  }

  cachedSuffixMap = buildCftpTurmaDisplaySuffixMap(courses, turmasCftp, equipesCftp);
  cachedSignature = sig;
  return cachedSuffixMap;
};

/**
 * Formats a CFTP turma label strictly for display in the UI.
 * Appends `A` (e.g. `DL01` -> `DL01A`) when another earlier-started/created CFTP module
 * overlaps in period (same calendar month or longer) and uses the same turma nomenclature.
 *
 * NEVER use this value to persist to the database or to compare/filter canonical turma keys!
 */
export const formatCftpTurmaDisplay = (
  rawTurma: string | undefined | null,
  cursoId?: string | null,
  options?: {
    courses?: AcademyCourse[];
    suffixMap?: Map<string, string>;
  }
): string => {
  const trimmed = String(rawTurma || '').trim();
  if (!trimmed || !cursoId) return trimmed;

  const tk = canonicalTurmaKeyLocal(trimmed);
  if (!tk) return trimmed;

  const map = options?.suffixMap || getGlobalCftpTurmaDisplaySuffixMap(options?.courses);
  const suffix = map.get(`${cursoId}|${tk}`) || '';
  if (!suffix) return trimmed;

  return `${trimmed}${suffix}`;
};
