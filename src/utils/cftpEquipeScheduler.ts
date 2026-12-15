import {
  AcademyCourse,
  CctCalendarioAula,
  CftpModuleScheduleRow,
  DesignacaoEquipeTurmaCftp,
  DisponibilidadeProfessorInteriorCftp,
  EquipeProfessoresCursoFormacao,
  EscalaAulaEquipeCftp,
  EscalaAulaMudancaCftp,
  GestaoCursosAulaSessao,
  GestaoCursosHoraAula,
  PeriodoDisponibilidadeInterior,
  PeriodoProf01EquipeCftp,
  TeacherLevel,
  TeacherSubject,
  User,
  canTeacherLevelAssumePost,
  getActiveFolhaHourLimits,
  getAnnualHourThresholds,
  getProfessorHorariosIndisponiveisForCourse,
  getProfessorPrefiroNaoTrabalharForSubject,
  getUserTeacherSubjects,
  isProfessorEffectivelyActiveForSubject,
  isProfessorWillingToExceedAnnualCap,
  isProfessorWillingToExceedMonthlyCap,
  normalizeTeacherLevel
} from '../types';
import {
  buildCftpTurmaDisplaySuffixMap,
  formatCftpTurmaDisplay
} from './cftpTurmaDisplay';

export const CFTP_MONTHLY_HOUR_LIMIT = 36;
export const CFTP_ANNUAL_HOUR_LIMIT = 240;
export const CFTP_ANNUAL_HOUR_WARN = 220;
export const CFTP_LESSON_HOURS = 2;

export const getCftpMonthlyHourLimit = (yearOrIso?: number | string | null): number =>
  getActiveFolhaHourLimits(yearOrIso).horasAulaMes;

export const getCftpAnnualHourLimit = (yearOrIso?: number | string | null): number =>
  getActiveFolhaHourLimits(yearOrIso).horasAulaAno;

export const getCftpAnnualHourWarn = (yearOrIso?: number | string | null): number =>
  getAnnualHourThresholds(getCftpAnnualHourLimit(yearOrIso)).nearWarningMin;

export interface CftpScheduleLessonItem {
  key: string;
  data: string; // YYYY-MM-DD
  mes: string; // YYYY-MM
  horario: string;
  slotKey: string;
  slotOrder: number;
  turma: string;
  sala: string;
  disciplina: string;
  horas: number;
}

export interface TurmaScheduleConflict {
  data: string;
  horario: string;
  turmas: string[];
}

export interface ProfessorEscalaResumo {
  professorId: string;
  nome: string;
  sigla: string;
  lotacao?: 'RMBH' | 'Interior';
  nivel: TeacherLevel;
  totalAulas: number;
  totalHoras: number;
  horasPorMes: Record<string, number>;
  picoMensalHoras: number;
  equipesParticipadas: string[];
  postosAssumidos: string[];
}

export interface CompletarEquipesResult {
  updatedTeams: EquipeProfessoresCursoFormacao[];
  teacherSummaries: ProfessorEscalaResumo[];
  warnings: string[];
  totalLessonsScheduled: number;
  totalMudancas: number;
  interiorAllocationsCount: number;
}

export interface AplicarInteriorResult {
  updatedTeams: EquipeProfessoresCursoFormacao[];
  teacherSummaries: ProfessorEscalaResumo[];
  warnings: string[];
  totalAllocations: number;
  totalReplacements: number;
}

const normalizeNoAccentUpper = (raw?: string): string =>
  String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

export const canonicalTurmaKey = (raw?: string): string => {
  const s = normalizeNoAccentUpper(raw).replace(/[^A-Z0-9]/g, '');
  if (!s) return '';
  const m = s.match(/^([A-Z]+)0*(\d+)([A-Z]*)$/);
  if (m) return `${m[1]}${parseInt(m[2], 10)}${m[3]}`;
  return s;
};

export const normalizeScheduleDateIso = (raw?: string): string => {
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

export const addDaysToIsoDate = (iso: string, days: number): string => {
  const clean = normalizeScheduleDateIso(iso);
  if (!clean) return '';
  const d = new Date(`${clean}T12:00:00Z`);
  if (isNaN(d.getTime())) return clean;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const normalizeHorarioSlot = (raw?: string): { label: string; slotKey: string; order: number } => {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return { label: 'Horário não informado', slotKey: 'slot_0', order: 99 };
  const match = cleaned.match(/(\d{1,2})\s*[:hH]?\s*(\d{2})?/);
  if (match) {
    const h = parseInt(match[1], 10);
    const m = match[2] ? parseInt(match[2], 10) : 0;
    const totalMin = h * 60 + m;
    const slotKey = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return { label: cleaned, slotKey, order: totalMin };
  }
  return { label: cleaned, slotKey: cleaned.toLowerCase().replace(/\s+/g, ''), order: 500 };
};

export interface CftpCourseTimeSlotOption {
  index: number;
  ordinalLabel: string;
  slotKey: string;
  horarioLabel: string;
  order: number;
}

const DEFAULT_CFTP_TIME_SLOTS: Array<{ slotKey: string; horarioLabel: string; order: number }> = [
  { slotKey: '08:00', horarioLabel: '08:00 às 09:40', order: 480 },
  { slotKey: '10:00', horarioLabel: '10:00 às 11:40', order: 600 },
  { slotKey: '14:00', horarioLabel: '14:00 às 15:40', order: 840 },
  { slotKey: '16:00', horarioLabel: '16:00 às 17:40', order: 960 }
];

/**
 * Extracts all distinct lesson time slots (1º, 2º, 3º, 4º, 5º...) defined in a CFTP course schedule.
 * When `materia` is provided and the course has an imported schedule, returns ONLY the time slots
 * in which that subject actually has lessons (preserving each slot's course-wide ordinal label).
 * Falls back to the 4 standard CFTP slots when no moduleSchedule has been imported yet.
 */
export const extractCftpCourseTimeSlots = (
  course: AcademyCourse | null | undefined,
  materia?: TeacherSubject
): CftpCourseTimeSlotOption[] => {
  const bySlot = new Map<string, { slotKey: string; horarioLabel: string; order: number }>();
  const subjectSlotKeys = new Set<string>();
  const hasSchedule = Boolean(course && Array.isArray(course.moduleSchedule) && course.moduleSchedule.length > 0);

  if (hasSchedule && course?.moduleSchedule) {
    for (const row of course.moduleSchedule) {
      const rawHorario = String(row?.horario || '').trim();
      if (!rawHorario) continue;
      const upperAll = normalizeNoAccentUpper(`${rawHorario} ${row?.disciplina || ''} ${row?.sigla || ''}`);
      if (upperAll.includes('ALMOCO') || upperAll.includes('INTERVALO')) continue;
      const norm = normalizeHorarioSlot(rawHorario);
      if (!norm.slotKey || norm.slotKey === 'slot_0') continue;
      const prev = bySlot.get(norm.slotKey);
      if (!prev || (rawHorario.length > prev.horarioLabel.length && rawHorario.length <= 30)) {
        bySlot.set(norm.slotKey, {
          slotKey: norm.slotKey,
          horarioLabel: norm.label,
          order: norm.order
        });
      }
      if (materia && rowMatchesSubject(row, materia)) {
        subjectSlotKeys.add(norm.slotKey);
      }
    }
  }

  const baseList =
    bySlot.size > 0
      ? Array.from(bySlot.values()).sort((a, b) => a.order - b.order || a.slotKey.localeCompare(b.slotKey))
      : DEFAULT_CFTP_TIME_SLOTS;

  const fullSlots: CftpCourseTimeSlotOption[] = baseList.map((s, idx) => ({
    index: idx + 1,
    ordinalLabel: `${idx + 1}º Horário`,
    slotKey: s.slotKey,
    horarioLabel: s.horarioLabel,
    order: s.order
  }));

  if (materia && hasSchedule && bySlot.size > 0) {
    return fullSlots.filter((s) => subjectSlotKeys.has(s.slotKey));
  }

  return fullSlots;
};

export const isProfessorUnavailableAtCftpSlot = (
  user: User | null | undefined,
  materia: TeacherSubject,
  cursoId: string | null | undefined,
  slotKey: string | null | undefined
): boolean => {
  if (!user || !cursoId || !slotKey) return false;
  const normSlot = normalizeHorarioSlot(slotKey).slotKey;
  if (!normSlot || normSlot === 'slot_0') return false;
  const blocked = getProfessorHorariosIndisponiveisForCourse(user, materia, cursoId);
  if (blocked.length === 0) return false;
  return blocked.some((b) => normalizeHorarioSlot(b).slotKey === normSlot);
};

export interface Prof01SlotConflictWarning {
  profId: string;
  profName: string;
  profSigla: string;
  blockedLabels: string[];
  conflictingLessons: Array<{
    data: string;
    horario: string;
    ordinalLabel: string;
    turma: string;
  }>;
}

/**
 * Checks whether any Professor 01 selected for a team has unavailable CFTP time slots
 * that collide with the scheduled lessons of the selected turmas (non-restrictive warning).
 */
export const detectProf01UnavailableSlotConflicts = (
  course: AcademyCourse | null | undefined,
  materia: TeacherSubject,
  prof01Slots: Array<{ prof01Id: string; prof01Nome?: string; dataInicio?: string; dataFim?: string }>,
  lessons: CftpScheduleLessonItem[],
  userById: Map<string, User>
): Prof01SlotConflictWarning[] => {
  if (!course || !lessons || lessons.length === 0 || !prof01Slots || prof01Slots.length === 0) {
    return [];
  }

  const courseSlots = extractCftpCourseTimeSlots(course);
  const slotInfoByKey = new Map<string, CftpCourseTimeSlotOption>();
  for (const s of courseSlots) {
    slotInfoByKey.set(s.slotKey, s);
  }

  const warningsByProf = new Map<string, Prof01SlotConflictWarning>();

  for (const slot of prof01Slots) {
    if (!slot.prof01Id) continue;
    const pUser = userById.get(slot.prof01Id);
    if (!pUser) continue;

    const rawBlocked = getProfessorHorariosIndisponiveisForCourse(pUser, materia, course.id);
    if (rawBlocked.length === 0) continue;

    const blockedSet = new Set(rawBlocked.map((b) => normalizeHorarioSlot(b).slotKey));
    const blockedLabels = Array.from(blockedSet).map((sk) => {
      const info = slotInfoByKey.get(sk);
      return info ? `${info.ordinalLabel} (${info.horarioLabel})` : sk;
    });

    const dStart = normalizeScheduleDateIso(slot.dataInicio);
    const dEnd = normalizeScheduleDateIso(slot.dataFim);

    const matchingLessons = lessons.filter((l) => {
      if (dStart && l.data < dStart) return false;
      if (dEnd && l.data > dEnd) return false;
      return blockedSet.has(l.slotKey);
    });

    if (matchingLessons.length === 0) continue;

    let entry = warningsByProf.get(pUser.id);
    if (!entry) {
      entry = {
        profId: pUser.id,
        profName: pUser.name || slot.prof01Nome || 'Professor 01',
        profSigla: getProfessorSiglaDisplay(pUser, slot.prof01Nome),
        blockedLabels,
        conflictingLessons: []
      };
      warningsByProf.set(pUser.id, entry);
    }

    const seenKeys = new Set(
      entry.conflictingLessons.map((c) => `${c.data}|${c.horario}|${c.turma}`)
    );
    for (const ml of matchingLessons) {
      const ck = `${ml.data}|${ml.horario}|${ml.turma}`;
      if (seenKeys.has(ck)) continue;
      seenKeys.add(ck);
      const sInfo = slotInfoByKey.get(ml.slotKey);
      entry.conflictingLessons.push({
        data: ml.data,
        horario: ml.horario,
        ordinalLabel: sInfo ? sInfo.ordinalLabel : ml.horario,
        turma: ml.turma
      });
    }
  }

  return Array.from(warningsByProf.values());
};

export const getProfessorSiglaDisplay = (u?: User | null, fallbackName?: string): string => {
  const explicit = String(u?.professorSigla || '').trim().toUpperCase();
  if (explicit) return explicit;
  const name = String(u?.name || fallbackName || '').trim();
  if (!name) return '—';
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 6).toUpperCase();
  return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 5)}`.toUpperCase();
};

const rowMatchesSubject = (row: CftpModuleScheduleRow, materia: TeacherSubject): boolean => {
  const sig = normalizeNoAccentUpper(row.sigla || '');
  const disc = normalizeNoAccentUpper(row.disciplina || '');
  const isDireito =
    disc.includes('DIREITO PENAL') ||
    disc.includes('DIREITO PROCESSUAL') ||
    disc.includes('DIREITO PUBLICO') ||
    disc.includes('DIREITO PRIVADO');

  if (sig) {
    if (materia === 'MEAF') {
      return sig === 'MEAF' || /\bMEAF\b/.test(sig) || sig === 'ARM';
    }
    if (materia === 'TAP') {
      return sig === 'TAP' || /\bTAP\b/.test(sig);
    }
    if (materia === 'DP') {
      return !isDireito && (sig === 'DP' || /\bDP\b/.test(sig) || sig.includes('DEFESA PESSOAL') || sig === 'DEF');
    }
    return false;
  }
  if (materia === 'MEAF') {
    return (
      disc.includes('MEAF') ||
      disc.includes('MANEJO E EMPREGO DE ARMAS') ||
      disc.includes('ARMAMENTO') ||
      disc.includes('TIRO')
    );
  }
  if (materia === 'TAP') {
    return (
      disc.includes('TAP') ||
      disc.includes('ABORDAGEM') ||
      disc.includes('ACOES POLICIAIS') ||
      disc.includes('TATICA')
    );
  }
  if (materia === 'DP') {
    return !isDireito && (/\bDP\b/.test(disc) || disc.includes('DEFESA PESSOAL'));
  }
  return false;
};

/**
 * Extracts chronological 2h/a lesson slots from a CFTP course schedule for a set of turmas & subject.
 */
export const extractTurmaLessonsFromCourse = (
  course: AcademyCourse | null | undefined,
  turmas: string[],
  materia: TeacherSubject
): CftpScheduleLessonItem[] => {
  if (!course || !Array.isArray(course.moduleSchedule) || course.moduleSchedule.length === 0) {
    return [];
  }
  const turmaKeyToLabel = new Map<string, string>();
  for (const t of turmas) {
    const k = canonicalTurmaKey(t);
    if (k && !turmaKeyToLabel.has(k)) {
      turmaKeyToLabel.set(k, t.trim());
    }
  }
  if (turmaKeyToLabel.size === 0) return [];

  const matchedSubjectRows: CftpModuleScheduleRow[] = [];
  const matchedAnyRows: CftpModuleScheduleRow[] = [];

  for (const row of course.moduleSchedule) {
    const rk = canonicalTurmaKey(row.turma);
    if (!rk || !turmaKeyToLabel.has(rk)) continue;
    matchedAnyRows.push(row);
    if (rowMatchesSubject(row, materia)) {
      matchedSubjectRows.push(row);
    }
  }

  const sourceRows = matchedSubjectRows.length > 0 ? matchedSubjectRows : matchedAnyRows;
  const dedup = new Map<string, CftpScheduleLessonItem>();

  for (const row of sourceRows) {
    const iso = normalizeScheduleDateIso(row.data);
    if (!iso) continue;
    const rk = canonicalTurmaKey(row.turma);
    const displayTurma = turmaKeyToLabel.get(rk) || String(row.turma || '').trim();
    const { label: horarioLabel, slotKey, order } = normalizeHorarioSlot(row.horario);
    const key = `${iso}|${slotKey}|${rk}`;
    if (dedup.has(key)) continue;
    dedup.set(key, {
      key,
      data: iso,
      mes: iso.slice(0, 7),
      horario: horarioLabel,
      slotKey,
      slotOrder: order,
      turma: displayTurma,
      sala: String(row.sala || '').trim(),
      disciplina: String(row.disciplina || row.sigla || materia).trim(),
      horas: CFTP_LESSON_HOURS
    });
  }

  return Array.from(dedup.values()).sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      a.slotOrder - b.slotOrder ||
      a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true })
  );
};

/**
 * Checks whether two or more selected turmas share the exact same (date, time slot) for the subject.
 * When `isAulaConjunta` is enabled by a manager, unlimited turmas are allowed on the same (date, time slot).
 */
export const detectTurmaScheduleConflicts = (
  course: AcademyCourse | null | undefined,
  turmas: string[],
  materia: TeacherSubject,
  isAulaConjunta = false
): TurmaScheduleConflict[] => {
  if (isAulaConjunta) return [];
  const lessons = extractTurmaLessonsFromCourse(course, turmas, materia);
  const bySlot = new Map<string, { data: string; horario: string; turmas: Set<string> }>();
  for (const l of lessons) {
    const k = `${l.data}|${l.slotKey}`;
    const existing = bySlot.get(k);
    if (!existing) {
      bySlot.set(k, { data: l.data, horario: l.horario, turmas: new Set([l.turma]) });
    } else {
      existing.turmas.add(l.turma);
    }
  }
  const conflicts: TurmaScheduleConflict[] = [];
  for (const entry of bySlot.values()) {
    if (entry.turmas.size > 1) {
      conflicts.push({
        data: entry.data,
        horario: entry.horario,
        turmas: Array.from(entry.turmas).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      });
    }
  }
  return conflicts.sort((a, b) => a.data.localeCompare(b.data) || a.horario.localeCompare(b.horario));
};

export const getEffectiveTeamTurmas = (
  team: EquipeProfessoresCursoFormacao,
  designacoes?: DesignacaoEquipeTurmaCftp[]
): string[] => {
  if (Array.isArray(team.turmas) && team.turmas.length > 0) {
    return Array.from(new Set(team.turmas.map((t) => String(t || '').trim()).filter(Boolean)));
  }
  if (Array.isArray(designacoes) && designacoes.length > 0) {
    const linked = designacoes
      .filter((d) => d.equipeId === team.id && d.cursoId === team.cursoId)
      .map((d) => String(d.turma || '').trim())
      .filter(Boolean);
    return Array.from(new Set(linked));
  }
  return [];
};

/**
 * Returns the effective Professor 01 date ranges for a team (supports multiple Prof 01 on different dates).
 */
export const getEffectiveTeamPeriodosProf01 = (
  team: EquipeProfessoresCursoFormacao,
  userById?: Map<string, User>
): PeriodoProf01EquipeCftp[] => {
  if (Array.isArray(team.periodosProf01) && team.periodosProf01.length > 0) {
    return team.periodosProf01
      .filter((p) => p && (p.prof01Nome || p.prof01Id) && p.dataInicio && p.dataFim)
      .map((p) => {
        const u = p.prof01Id && userById ? userById.get(p.prof01Id) : undefined;
        return {
          prof01Id: u?.id || p.prof01Id || '',
          prof01Nome: u?.name || p.prof01Nome || '',
          prof01Sigla: p.prof01Sigla || getProfessorSiglaDisplay(u, p.prof01Nome),
          dataInicio: normalizeScheduleDateIso(p.dataInicio),
          dataFim: normalizeScheduleDateIso(p.dataFim)
        };
      })
      .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio) || a.dataFim.localeCompare(b.dataFim));
  }
  if (team.equipe01 || team.equipe01Id) {
    const u = team.equipe01Id && userById ? userById.get(team.equipe01Id) : undefined;
    const nome = u?.name || String(team.equipe01 || '').trim();
    return [
      {
        prof01Id: u?.id || team.equipe01Id || '',
        prof01Nome: nome,
        prof01Sigla: getProfessorSiglaDisplay(u, nome),
        dataInicio: normalizeScheduleDateIso(team.data1),
        dataFim: normalizeScheduleDateIso(team.data2 || team.data1)
      }
    ];
  }
  return [];
};

/**
 * Resolves which Professor 01 is active for a given lesson date on a team.
 */
export const resolveProf01ForDate = (
  team: EquipeProfessoresCursoFormacao,
  isoDate: string,
  userById: Map<string, User>
): { id?: string; nome?: string; sigla?: string } => {
  const periodos = getEffectiveTeamPeriodosProf01(team, userById);
  if (periodos.length > 0 && isoDate) {
    const matched = periodos.find(
      (p) => (!p.dataInicio || isoDate >= p.dataInicio) && (!p.dataFim || isoDate <= p.dataFim)
    );
    if (matched) {
      const u = matched.prof01Id ? userById.get(matched.prof01Id) : undefined;
      const nome = u?.name || matched.prof01Nome;
      return {
        id: u?.id || matched.prof01Id || undefined,
        nome: nome || undefined,
        sigla: matched.prof01Sigla || getProfessorSiglaDisplay(u, nome)
      };
    }
    // If date falls outside explicit ranges, pick nearest range or primary Prof 01
    const fallback = periodos[0];
    const fu = fallback.prof01Id ? userById.get(fallback.prof01Id) : undefined;
    const fNome = fu?.name || fallback.prof01Nome;
    return {
      id: fu?.id || fallback.prof01Id || undefined,
      nome: fNome || undefined,
      sigla: fallback.prof01Sigla || getProfessorSiglaDisplay(fu, fNome)
    };
  }
  const u = team.equipe01Id ? userById.get(team.equipe01Id) : undefined;
  const resolvedName = u?.name || String(team.equipe01 || '').trim();
  if (!resolvedName && !team.equipe01Id) return { id: undefined, nome: undefined, sigla: undefined };
  return {
    id: u?.id || team.equipe01Id || undefined,
    nome: resolvedName || undefined,
    sigla: getProfessorSiglaDisplay(u, resolvedName)
  };
};

export const isDateInInteriorPeriods = (
  isoDate: string,
  periodos?: PeriodoDisponibilidadeInterior[]
): boolean => {
  if (!isoDate || !Array.isArray(periodos) || periodos.length === 0) return false;
  return periodos.some((p) => {
    const start = normalizeScheduleDateIso(p.dataInicio);
    const end = normalizeScheduleDateIso(p.dataFim || p.dataInicio);
    return Boolean(start && end && isoDate >= start && isoDate <= end);
  });
};

/**
 * Builds a team's per-lesson schedule (`escalaAulas`) based on its Prof 01 date ranges (`periodosProf01`)
 * and manually assigned Prof 02..04. Automatically records transitions between multiple Prof 01s in `mudancas`.
 */
export const buildManualTeamSchedule = (
  team: EquipeProfessoresCursoFormacao,
  course: AcademyCourse | null | undefined,
  teachersPool: User[],
  designacoes?: DesignacaoEquipeTurmaCftp[]
): EscalaAulaEquipeCftp[] => {
  const turmas = getEffectiveTeamTurmas(team, designacoes);
  const lessons = extractTurmaLessonsFromCourse(course, turmas, team.materia);
  if (lessons.length === 0) return [];

  const userById = new Map<string, User>();
  teachersPool.forEach((u) => userById.set(u.id, u));

  const resolveProf = (id?: string, name?: string) => {
    const u = id ? userById.get(id) : undefined;
    const resolvedName = u?.name || String(name || '').trim();
    if (!resolvedName && !id) return { id: undefined, nome: undefined, sigla: undefined };
    return {
      id: u?.id || id || undefined,
      nome: resolvedName || undefined,
      sigla: getProfessorSiglaDisplay(u, resolvedName)
    };
  };

  const p02 = resolveProf(team.equipe02Id, team.equipe02);
  const p03 = resolveProf(team.equipe03Id, team.equipe03);
  const has04 = (team.qtdProfessores || 3) >= 4 || Boolean(team.equipe04Id || team.equipe04);
  const p04 = has04 ? resolveProf(team.equipe04Id, team.equipe04) : { id: undefined, nome: undefined, sigla: undefined };

  let prevP01: { id?: string; nome?: string; sigla?: string } | null = null;

  return lessons.map((l) => {
    const p01 = resolveProf01ForDate(team, l.data, userById);
    const mudancas: EscalaAulaMudancaCftp[] = [];
    if (prevP01 && p01.nome && (prevP01.id || prevP01.nome) !== (p01.id || p01.nome)) {
      mudancas.push({
        posto: '01',
        anteriorId: prevP01.id,
        anteriorNome: prevP01.nome,
        anteriorSigla: prevP01.sigla || '—',
        novoId: p01.id || '',
        novoNome: p01.nome,
        novoSigla: p01.sigla || '—',
        motivo: 'Troca programada de Professor 01'
      });
    }
    if (p01.nome || p01.id) {
      prevP01 = p01;
    }

    const isJoint = Boolean(team.aulaConjunta);
    const jointGroupKey = isJoint ? `conj|${team.id}|${l.data}|${l.slotKey}` : undefined;

    return {
      key: l.key,
      data: l.data,
      horario: l.horario,
      turma: l.turma,
      sala: l.sala || undefined,
      disciplina: l.disciplina || undefined,
      horas: l.horas,
      prof01Id: p01.id,
      prof01Nome: p01.nome,
      prof01Sigla: p01.sigla,
      prof02Id: p02.id,
      prof02Nome: p02.nome,
      prof02Sigla: p02.sigla,
      prof03Id: p03.id,
      prof03Nome: p03.nome,
      prof03Sigla: p03.sigla,
      prof04Id: p04.id,
      prof04Nome: p04.nome,
      prof04Sigla: p04.sigla,
      aulaConjunta: isJoint || undefined,
      aulaConjuntaGrupo: jointGroupKey,
      mudancas
    };
  });
};

const getLocalTodayIso = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const buildMutualAvoidMap = (teachersPool: User[], materia: TeacherSubject): Map<string, Set<string>> => {
  const avoidMap = new Map<string, Set<string>>();
  const registerAvoid = (aId: string, bId: string) => {
    if (!aId || !bId || aId === bId) return;
    if (!avoidMap.has(aId)) avoidMap.set(aId, new Set());
    if (!avoidMap.has(bId)) avoidMap.set(bId, new Set());
    avoidMap.get(aId)!.add(bId);
    avoidMap.get(bId)!.add(aId);
  };

  for (const u of teachersPool) {
    const list = [...getProfessorPrefiroNaoTrabalharForSubject(u, materia)];
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(`pc_prefiro_nao_trabalhar_${u.id}`);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => list.push(String(id)));
        }
      }
    } catch {
      // ignore localStorage read issues
    }
    list.forEach((targetId) => registerAvoid(u.id, targetId));
  }
  return avoidMap;
};

const computeTeacherSummariesFromSchedules = (
  teams: EquipeProfessoresCursoFormacao[],
  userById: Map<string, User>
): ProfessorEscalaResumo[] => {
  const summaryMap = new Map<
    string,
    {
      professorId: string;
      fallbackName: string;
      fallbackSigla: string;
      totalAulas: number;
      totalHoras: number;
      horasPorMes: Record<string, number>;
      equipes: Set<string>;
      postos: Set<string>;
    }
  >();

  const jointCountedSlots = new Set<string>();
  for (const t of teams) {
    for (const a of t.escalaAulas || []) {
      const mes = (a.data || '').slice(0, 7);
      const hrs = Number(a.horas || CFTP_LESSON_HOURS);
      const isJoint = Boolean(a.aulaConjunta || t.aulaConjunta);
      const { slotKey } = normalizeHorarioSlot(a.horario);
      const jointGroup = a.aulaConjuntaGrupo || (isJoint ? `conj|${t.id}|${a.data}|${slotKey}` : '');
      const slots: Array<{ id?: string; nome?: string; sigla?: string; posto: string }> = [
        { id: a.prof01Id, nome: a.prof01Nome, sigla: a.prof01Sigla, posto: '01' },
        { id: a.prof02Id, nome: a.prof02Nome, sigla: a.prof02Sigla, posto: '02' },
        { id: a.prof03Id, nome: a.prof03Nome, sigla: a.prof03Sigla, posto: '03' },
        { id: a.prof04Id, nome: a.prof04Nome, sigla: a.prof04Sigla, posto: '04' }
      ];
      for (const s of slots) {
        const key = s.id || s.nome;
        if (!key) continue;
        // Em Aula Conjunta, várias turmas no mesmo dia/horário contam apenas 1 aula (2h) para cada docente
        if (isJoint && jointGroup) {
          const jDedup = `${key}|${jointGroup}`;
          if (jointCountedSlots.has(jDedup)) continue;
          jointCountedSlots.add(jDedup);
        }
        let entry = summaryMap.get(key);
        if (!entry) {
          entry = {
            professorId: s.id || key,
            fallbackName: s.nome || 'Professor',
            fallbackSigla: s.sigla || '',
            totalAulas: 0,
            totalHoras: 0,
            horasPorMes: {},
            equipes: new Set(),
            postos: new Set()
          };
          summaryMap.set(key, entry);
        }
        entry.totalAulas += 1;
        entry.totalHoras += hrs;
        if (mes) entry.horasPorMes[mes] = (entry.horasPorMes[mes] || 0) + hrs;
        entry.equipes.add(`${t.apelidoEquipe} (${t.materia})${isJoint ? ' [Conjunta]' : ''}`);
        entry.postos.add(s.posto);
      }
    }
  }

  return Array.from(summaryMap.values())
    .map((entry) => {
      const u = userById.get(entry.professorId);
      const monthValues = Object.values(entry.horasPorMes);
      const pico = monthValues.length > 0 ? Math.max(...monthValues) : 0;
      return {
        professorId: entry.professorId,
        nome: u?.name || entry.fallbackName,
        sigla: entry.fallbackSigla || getProfessorSiglaDisplay(u, entry.fallbackName),
        lotacao: u?.professorLotacao,
        nivel: normalizeTeacherLevel(u?.teacherLevel),
        totalAulas: entry.totalAulas,
        totalHoras: entry.totalHoras,
        horasPorMes: entry.horasPorMes,
        picoMensalHoras: pico,
        equipesParticipadas: Array.from(entry.equipes).sort(),
        postosAssumidos: Array.from(entry.postos).sort()
      };
    })
    .sort((a, b) => b.totalHoras - a.totalHoras || a.nome.localeCompare(b.nome, 'pt-BR'));
};

const buildPrimaryTeamMembersFromEscala = (
  team: EquipeProfessoresCursoFormacao,
  escalaAulas: EscalaAulaEquipeCftp[],
  turmas: string[],
  qtdProfs: number
): EquipeProfessoresCursoFormacao => {
  const pickPrimaryForPost = (posto: '02' | '03' | '04') => {
    const counts = new Map<string, { id: string; nome: string; count: number; firstIdx: number }>();
    escalaAulas.forEach((a, idx) => {
      const id = posto === '02' ? a.prof02Id : posto === '03' ? a.prof03Id : a.prof04Id;
      const nome = posto === '02' ? a.prof02Nome : posto === '03' ? a.prof03Nome : a.prof04Nome;
      if (!id || !nome) return;
      const prev = counts.get(id);
      if (!prev) counts.set(id, { id, nome, count: 1, firstIdx: idx });
      else prev.count += 1;
    });
    const sorted = Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || a.firstIdx - b.firstIdx
    );
    return sorted[0] || null;
  };

  const prim02 = pickPrimaryForPost('02');
  const prim03 = pickPrimaryForPost('03');
  const prim04 = qtdProfs >= 4 ? pickPrimaryForPost('04') : null;
  const dates = escalaAulas.map((a) => a.data).filter(Boolean).sort();

  return {
    ...team,
    turmas,
    qtdProfessores: qtdProfs,
    equipe02: prim02?.nome || team.equipe02 || undefined,
    equipe02Id: prim02?.id || team.equipe02Id || undefined,
    equipe03: prim03?.nome || team.equipe03 || undefined,
    equipe03Id: prim03?.id || team.equipe03Id || undefined,
    equipe04: qtdProfs >= 4 ? (prim04?.nome || team.equipe04 || undefined) : undefined,
    equipe04Id: qtdProfs >= 4 ? (prim04?.id || team.equipe04Id || undefined) : undefined,
    data1: dates[0] || team.data1,
    data2: dates[dates.length - 1] || team.data2,
    escalaAulas
  };
};

/**
 * Allocates Interior professors (with configured availability date ranges) into ALL compatible lessons
 * of a CFTP course during their available days as post 02, 03, or 04:
 * - NEVER replaces Professor 01
 * - Respects teacher numerical level (`canTeacherLevelAssumePost`)
 * - Prioritizes replacing professors who have the MOST monthly hours in that month
 * - Respects mutual `prefiroNaoTrabalharCom`, zero double-booking, ≤ 36h/mês, ≤ 240h/ano, and past taught lessons
 * - Records every substitution in `lesson.mudancas` (sigla, previous/new professor, reason)
 */
export const aplicarProfessoresInteriorNaEscala = (params: {
  course: AcademyCourse;
  teams: EquipeProfessoresCursoFormacao[];
  allSystemTeams: EquipeProfessoresCursoFormacao[];
  designacoes: DesignacaoEquipeTurmaCftp[];
  teachersPool: User[];
  horasAulaRecords: GestaoCursosHoraAula[];
  aulasSessoes: GestaoCursosAulaSessao[];
  interiorAvailabilities: DisponibilidadeProfessorInteriorCftp[];
  cctCalendarioAulas?: CctCalendarioAula[];
  subjectFilter?: TeacherSubject | 'ALL';
}): AplicarInteriorResult => {
  const {
    course,
    teams,
    allSystemTeams,
    designacoes,
    teachersPool,
    horasAulaRecords,
    aulasSessoes,
    interiorAvailabilities,
    cctCalendarioAulas = [],
    subjectFilter = 'ALL'
  } = params;

  const warnings: string[] = [];
  const todayIso = getLocalTodayIso();
  const userById = new Map<string, User>();
  teachersPool.forEach((u) => userById.set(u.id, u));

  const targetTeams = teams.filter(
    (t) => t.cursoId === course.id && (subjectFilter === 'ALL' || t.materia === subjectFilter)
  );
  const targetTeamIds = new Set(targetTeams.map((t) => t.id));

  const activeAvails = (interiorAvailabilities || []).filter(
    (a) =>
      a.cursoId === course.id &&
      Array.isArray(a.periodos) &&
      a.periodos.length > 0 &&
      (subjectFilter === 'ALL' || a.materia === subjectFilter)
  );

  // Clone working schedules for all target teams
  const workingTeams: EquipeProfessoresCursoFormacao[] = targetTeams.map((team) => {
    const turmas = getEffectiveTeamTurmas(team, designacoes);
    const baseEscala =
      Array.isArray(team.escalaAulas) && team.escalaAulas.length > 0
        ? team.escalaAulas.map((a) => ({
            ...a,
            mudancas: Array.isArray(a.mudancas) ? [...a.mudancas] : []
          }))
        : buildManualTeamSchedule(team, course, teachersPool, designacoes);

    // Ensure Prof 01 matches team.periodosProf01 on future lessons
    const refreshedEscala = baseEscala.map((a) => {
      const p01 = resolveProf01ForDate(team, a.data, userById);
      return {
        ...a,
        prof01Id: p01.id || a.prof01Id,
        prof01Nome: p01.nome || a.prof01Nome,
        prof01Sigla: p01.sigla || a.prof01Sigla
      };
    });

    return {
      ...team,
      turmas,
      qtdProfessores: (team.qtdProfessores || 3) >= 4 ? 4 : 3,
      escalaAulas: refreshedEscala
    };
  });

  if (activeAvails.length === 0 || workingTeams.length === 0) {
    return {
      updatedTeams: workingTeams,
      teacherSummaries: computeTeacherSummariesFromSchedules(workingTeams, userById),
      warnings,
      totalAllocations: 0,
      totalReplacements: 0
    };
  }

  // Global hour & busy tracking
  const monthlyHours = new Map<string, Map<string, number>>();
  const annualHours = new Map<string, Map<string, number>>();
  const busySlots = new Map<string, Set<string>>();
  const recordedLessonDedup = new Set<string>();

  const adjustHours = (profId: string, isoDate: string, delta: number) => {
    if (!profId || !isoDate || delta === 0) return;
    const mes = isoDate.slice(0, 7);
    const ano = isoDate.slice(0, 4);
    if (!monthlyHours.has(profId)) monthlyHours.set(profId, new Map());
    const mMap = monthlyHours.get(profId)!;
    mMap.set(mes, Math.max(0, (mMap.get(mes) || 0) + delta));

    if (!annualHours.has(profId)) annualHours.set(profId, new Map());
    const yMap = annualHours.get(profId)!;
    yMap.set(ano, Math.max(0, (yMap.get(ano) || 0) + delta));
  };

  const getMonthHours = (profId: string, mes: string): number =>
    monthlyHours.get(profId)?.get(mes) || 0;

  const getYearHours = (profId: string, ano: string): number => {
    const tracked = annualHours.get(profId)?.get(ano) || 0;
    const u = userById.get(profId);
    const curYear = String(new Date().getFullYear());
    if (ano === curYear && u && Number(u.horaAulaTotal || 0) > tracked) {
      return Number(u.horaAulaTotal || 0);
    }
    return tracked;
  };

  const markBusy = (profId: string, isoDate: string, slotKey: string) => {
    if (!profId || !isoDate || !slotKey) return;
    if (!busySlots.has(profId)) busySlots.set(profId, new Set());
    busySlots.get(profId)!.add(`${isoDate}|${slotKey}`);
  };

  const unmarkBusy = (profId: string, isoDate: string, slotKey: string) => {
    if (!profId || !isoDate || !slotKey) return;
    busySlots.get(profId)?.delete(`${isoDate}|${slotKey}`);
  };

  const isBusy = (profId: string, isoDate: string, slotKey: string): boolean =>
    Boolean(busySlots.get(profId)?.has(`${isoDate}|${slotKey}`));

  // 1) Already-taught hours
  for (const rec of horasAulaRecords) {
    if (!rec.professorId) continue;
    const hrs = Number(rec.horas || 0);
    if (hrs <= 0) continue;
    const iso = normalizeScheduleDateIso(rec.dataAula);
    if (iso) {
      adjustHours(rec.professorId, iso, hrs);
      recordedLessonDedup.add(`${rec.professorId}|${iso}|${canonicalTurmaKey(rec.turma)}`);
    } else if (rec.anoFolha && rec.mesFolha) {
      const mStr = `${rec.anoFolha}-${String(rec.mesFolha).padStart(2, '0')}`;
      adjustHours(rec.professorId, `${mStr}-01`, hrs);
    }
  }

  // 2) Taught/recorded sessions
  for (const s of aulasSessoes) {
    const iso = normalizeScheduleDateIso(s.dataAula);
    if (!iso) continue;
    const tKey = canonicalTurmaKey(s.turmaCodigo);
    const { slotKey } = normalizeHorarioSlot(s.horarioInicio || '');
    const profIdSet = new Set<string>();
    if (s.abertaPorUserId) profIdSet.add(s.abertaPorUserId);
    if (s.professoresConfirmados) {
      try {
        const parsed = JSON.parse(s.professoresConfirmados);
        if (Array.isArray(parsed)) {
          parsed.forEach((p: any) => {
            if (typeof p === 'string' && userById.has(p)) profIdSet.add(p);
            else if (p && typeof p === 'object' && (p.userId || p.id)) profIdSet.add(String(p.userId || p.id));
          });
        }
      } catch {
        const lower = String(s.professoresConfirmados).toLowerCase();
        teachersPool.forEach((u) => {
          if (u.name && lower.includes(u.name.toLowerCase())) profIdSet.add(u.id);
        });
      }
    }
    for (const pid of profIdSet) {
      if (slotKey && slotKey !== 'slot_0') markBusy(pid, iso, slotKey);
      const dedupKey = `${pid}|${iso}|${tKey}`;
      if (!recordedLessonDedup.has(dedupKey)) {
        recordedLessonDedup.add(dedupKey);
        if (!(s.cursoId === course.id && iso >= todayIso)) {
          adjustHours(pid, iso, CFTP_LESSON_HOURS);
        }
      }
    }
  }

  // 3) Other CFTP teams (todos os cursos, todos os módulos, todas as matérias)
  for (const otherTeam of allSystemTeams) {
    if (targetTeamIds.has(otherTeam.id)) continue;
    for (const item of otherTeam.escalaAulas || []) {
      const iso = normalizeScheduleDateIso(item.data);
      if (!iso) continue;
      const { slotKey } = normalizeHorarioSlot(item.horario);
      const tKey = canonicalTurmaKey(item.turma);
      const hrs = Number(item.horas || CFTP_LESSON_HOURS);
      const isJointOther = Boolean(item.aulaConjunta || otherTeam.aulaConjunta);
      const jointGrpOther = item.aulaConjuntaGrupo || (isJointOther ? `conj|${otherTeam.id}|${iso}|${slotKey}` : '');
      const pids = [item.prof01Id, item.prof02Id, item.prof03Id, item.prof04Id].filter(Boolean) as string[];
      for (const pid of pids) {
        markBusy(pid, iso, slotKey);
        const dedupKey = isJointOther && jointGrpOther ? `${pid}|${jointGrpOther}` : `${pid}|${iso}|${tKey}`;
        if (!recordedLessonDedup.has(dedupKey)) {
          recordedLessonDedup.add(dedupKey);
          adjustHours(pid, iso, hrs);
        }
      }
    }
  }

  // 3B) Calendário de Capacitação Continuada (CCT) — bloqueia conflito de horário e contabiliza horas
  for (const cct of cctCalendarioAulas || []) {
    if (cct.status === 'CANCELADA') continue;
    const iso = normalizeScheduleDateIso(cct.dataAula);
    if (!iso) continue;
    const slotKey = cct.slotKey || normalizeHorarioSlot(cct.horario).slotKey;
    const hrs = Number(cct.horas || CFTP_LESSON_HOURS);
    for (const pid of cct.professorIds || []) {
      if (!pid) continue;
      if (slotKey && slotKey !== 'slot_0') markBusy(pid, iso, slotKey);
      const dedupKey = cct.aulaConjunta && cct.aulaConjuntaGrupo
        ? `${pid}|cct|${cct.aulaConjuntaGrupo}`
        : `${pid}|cct|${cct.id}|${iso}|${slotKey}`;
      if (!recordedLessonDedup.has(dedupKey)) {
        recordedLessonDedup.add(dedupKey);
        adjustHours(pid, iso, hrs);
      }
    }
  }

  // 4) Current target teams' existing schedules
  for (const team of workingTeams) {
    for (const item of team.escalaAulas || []) {
      const iso = normalizeScheduleDateIso(item.data);
      if (!iso) continue;
      const { slotKey } = normalizeHorarioSlot(item.horario);
      const tKey = canonicalTurmaKey(item.turma);
      const hrs = Number(item.horas || CFTP_LESSON_HOURS);
      const isJoint = Boolean(item.aulaConjunta || team.aulaConjunta);
      const jointGrp = item.aulaConjuntaGrupo || (isJoint ? `conj|${team.id}|${iso}|${slotKey}` : '');
      const pids = [item.prof01Id, item.prof02Id, item.prof03Id, item.prof04Id].filter(Boolean) as string[];
      for (const pid of pids) {
        markBusy(pid, iso, slotKey);
        const dedupKey = isJoint && jointGrp ? `${pid}|${jointGrp}` : `${pid}|${iso}|${tKey}`;
        if (!recordedLessonDedup.has(dedupKey)) {
          recordedLessonDedup.add(dedupKey);
          adjustHours(pid, iso, hrs);
        }
      }
    }
  }

  let totalAllocations = 0;
  let totalReplacements = 0;

  // Group active availabilities by subject
  const subjectsWithInterior = Array.from(new Set(activeAvails.map((a) => a.materia)));

  for (const materia of subjectsWithInterior) {
    const subjTeams = workingTeams.filter((t) => t.materia === materia);
    if (subjTeams.length === 0) continue;

    const subjAvails = activeAvails.filter((a) => a.materia === materia);
    const avoidMap = buildMutualAvoidMap(teachersPool, materia);
    const hasAvoidConflict = (candId: string, otherIds: string[]): boolean => {
      const set = avoidMap.get(candId);
      if (!set) return false;
      return otherIds.some((oid) => set.has(oid));
    };

    // Track protected interior placements on each lesson so two Interior professors don't evict each other
    const protectedInteriorSlots = new Set<string>(); // `${team.id}|${aula.key}|${posto}`

    // Collect all lessons grouped by exact (data, slotKey) sorted chronologically
    interface SlotLessonRef {
      team: EquipeProfessoresCursoFormacao;
      aula: EscalaAulaEquipeCftp;
      slotKey: string;
      slotOrder: number;
    }

    const byTimeSlot = new Map<string, { data: string; slotKey: string; slotOrder: number; refs: SlotLessonRef[] }>();
    for (const team of subjTeams) {
      for (const aula of team.escalaAulas || []) {
        const iso = normalizeScheduleDateIso(aula.data);
        if (!iso) continue;
        // Do not alter past already-taught lessons
        if (iso < todayIso && (aula.prof02Id || aula.prof03Id || aula.prof04Id)) continue;
        const { slotKey, order } = normalizeHorarioSlot(aula.horario);
        const tsKey = `${iso}|${slotKey}`;
        let bucket = byTimeSlot.get(tsKey);
        if (!bucket) {
          bucket = { data: iso, slotKey, slotOrder: order, refs: [] };
          byTimeSlot.set(tsKey, bucket);
        }
        bucket.refs.push({ team, aula, slotKey, slotOrder: order });
      }
    }

    const sortedTimeSlots = Array.from(byTimeSlot.values()).sort(
      (a, b) => a.data.localeCompare(b.data) || a.slotOrder - b.slotOrder
    );

    const interiorAssignedCount = new Map<string, number>();

    for (const ts of sortedTimeSlots) {
      const { data: isoDate, slotKey, refs } = ts;
      const mes = isoDate.slice(0, 7);
      const ano = isoDate.slice(0, 4);

      // Find all Interior professors available on `isoDate` for this subject
      const availableProfsToday = subjAvails
        .filter((av) => isDateInInteriorPeriods(isoDate, av.periodos))
        .map((av) => {
          const u = userById.get(av.professorId);
          return u ? { avail: av, user: u } : null;
        })
        .filter((x): x is { avail: DisponibilidadeProfessorInteriorCftp; user: User } => Boolean(x))
        // Fair ordering among multiple Interior professors available on the same day
        .sort(
          (a, b) =>
            (interiorAssignedCount.get(a.user.id) || 0) - (interiorAssignedCount.get(b.user.id) || 0) ||
            getMonthHours(a.user.id, mes) - getMonthHours(b.user.id, mes) ||
            a.user.name.localeCompare(b.user.name, 'pt-BR')
        );

      for (const { user: intProf } of availableProfsToday) {
        if (!isProfessorEffectivelyActiveForSubject(intProf, materia, 'cftp')) continue;
        // Respect professor's unavailable CFTP time-slot restrictions (1º, 2º, 3º, 4º... horário)
        if (isProfessorUnavailableAtCftpSlot(intProf, materia, course.id, slotKey)) continue;
        // Zero double-booking at the same (date, slotKey)
        if (isBusy(intProf.id, isoDate, slotKey)) continue;

        const hrs = CFTP_LESSON_HOURS;
        const monthlyLimit = getCftpMonthlyHourLimit(ano);
        const annualLimit = getCftpAnnualHourLimit(ano);
        // Respect monthly and annual caps configured in Fechamento da Folha unless professor explicitly opted SIM
        const intWillingMonthly = isProfessorWillingToExceedMonthlyCap(intProf, materia);
        const intWillingAnnual = isProfessorWillingToExceedAnnualCap(intProf, materia);
        if (getMonthHours(intProf.id, mes) + hrs > monthlyLimit && !intWillingMonthly) continue;
        if (getYearHours(intProf.id, ano) + hrs > annualLimit && !intWillingAnnual) continue;

        const intLevel = normalizeTeacherLevel(intProf.teacherLevel);

        // Evaluate every compatible (lesson, post in ['02','03','04']) — NEVER post '01'!
        interface CandidateSlot {
          ref: SlotLessonRef;
          posto: '02' | '03' | '04';
          hasAvoid: boolean;
          isVacant: boolean;
          occupantId?: string;
          occupantNome?: string;
          occupantSigla?: string;
          occupantMonthHours: number;
          occupantYearHours: number;
          occupantIsProf01Level: boolean;
          postRank: number;
        }

        const candidates: CandidateSlot[] = [];

        for (const ref of refs) {
          const { team, aula } = ref;
          const alreadyInLesson = [aula.prof01Id, aula.prof02Id, aula.prof03Id, aula.prof04Id].includes(intProf.id);
          if (alreadyInLesson) continue;

          const qtd = (team.qtdProfessores || 3) >= 4 ? 4 : 3;
          const posts: Array<'02' | '03' | '04'> = qtd >= 4 ? ['02', '03', '04'] : ['02', '03'];

          for (const posto of posts) {
            // Respect numerical compatibility (01->02/03/04, 02->02/03/04, 03->03/04)
            if (!canTeacherLevelAssumePost(intLevel, posto)) continue;
            // Don't evict another Interior professor who was placed by availability on this lesson
            if (protectedInteriorSlots.has(`${team.id}|${aula.key}|${posto}`)) continue;

            const occId = posto === '02' ? aula.prof02Id : posto === '03' ? aula.prof03Id : aula.prof04Id;
            const occNome = posto === '02' ? aula.prof02Nome : posto === '03' ? aula.prof03Nome : aula.prof04Nome;
            const occSigla = posto === '02' ? aula.prof02Sigla : posto === '03' ? aula.prof03Sigla : aula.prof04Sigla;

            // Check mutual `prefiroNaoTrabalharCom` against remaining team members in this lesson
            // (If there is another conflict-free lesson in the same time slot, that one is strictly preferred;
            //  if ALL lessons in this time slot conflict, the preference is ignored so the Interior professor maximizes lessons!)
            const remainingIds = [
              aula.prof01Id,
              posto !== '02' ? aula.prof02Id : undefined,
              posto !== '03' ? aula.prof03Id : undefined,
              posto !== '04' ? aula.prof04Id : undefined
            ].filter(Boolean) as string[];

            const hasAvoid = hasAvoidConflict(intProf.id, remainingIds);

            const occMonthHrs = occId ? getMonthHours(occId, mes) : -1;
            const occYearHrs = occId ? getYearHours(occId, ano) : -1;
            const occIsProf01Level = Boolean(
              occId && normalizeTeacherLevel(userById.get(occId)?.teacherLevel) === '01'
            );
            // Prefer matching the professor's natural post tier when hours are tied
            const postRank =
              (intLevel === '02' && posto === '02') || (intLevel === '03' && posto === '03') ? 0 : 1;

            candidates.push({
              ref,
              posto,
              hasAvoid,
              isVacant: !occId,
              occupantId: occId,
              occupantNome: occNome,
              occupantSigla: occSigla,
              occupantMonthHours: occMonthHrs,
              occupantYearHours: occYearHrs,
              occupantIsProf01Level: occIsProf01Level,
              postRank
            });
          }
        }

        if (candidates.length === 0) continue;

        // Priority:
        // 1) Avoid `prefiroNaoTrabalharCom` whenever there is ANY conflict-free lesson/post in this time slot;
        //    if ALL options in this time slot have a conflict, still allocate (ignore restriction to maximize Interior lessons)
        // 2) Vacant compatible post first (fills open slot without displacing anyone)
        // 3) Among occupied posts, ALWAYS prioritize replacing the professor with the HIGHEST monthly hours!
        //    (tie-breakers: highest annual hours, freeing a Prof 01 occupying 02/03/04, natural post match, alphabetical)
        candidates.sort((a, b) => {
          if (a.hasAvoid !== b.hasAvoid) return a.hasAvoid ? 1 : -1;
          if (a.isVacant !== b.isVacant) return a.isVacant ? -1 : 1;
          if (!a.isVacant && !b.isVacant) {
            if (b.occupantMonthHours !== a.occupantMonthHours) {
              return b.occupantMonthHours - a.occupantMonthHours;
            }
            if (b.occupantYearHours !== a.occupantYearHours) {
              return b.occupantYearHours - a.occupantYearHours;
            }
            if (a.occupantIsProf01Level !== b.occupantIsProf01Level) {
              return a.occupantIsProf01Level ? -1 : 1;
            }
          }
          if (a.postRank !== b.postRank) return a.postRank - b.postRank;
          return (
            a.ref.team.apelidoEquipe.localeCompare(b.ref.team.apelidoEquipe, 'pt-BR') ||
            a.ref.aula.turma.localeCompare(b.ref.aula.turma, 'pt-BR', { numeric: true })
          );
        });

        const chosen = candidates[0];
        const { team, aula } = chosen.ref;
        const lessonHrs = Number(aula.horas || CFTP_LESSON_HOURS);
        const intSigla = getProfessorSiglaDisplay(intProf);

        // Release replaced professor's hours & busy slot
        if (chosen.occupantId) {
          adjustHours(chosen.occupantId, isoDate, -lessonHrs);
          unmarkBusy(chosen.occupantId, isoDate, slotKey);
          totalReplacements += 1;
        }

        // Assign Interior professor (propagando para todas as turmas irmãs caso seja "Aula conjunta")
        const targetGroup =
          aula.aulaConjunta || team.aulaConjunta
            ? aula.aulaConjuntaGrupo || `conj|${team.id}|${isoDate}|${slotKey}`
            : '';
        const siblingAulas = targetGroup
          ? refs
              .filter(
                (r) =>
                  r.team.id === team.id &&
                  (r.aula.aulaConjuntaGrupo || (r.team.aulaConjunta ? `conj|${r.team.id}|${isoDate}|${slotKey}` : '')) ===
                    targetGroup
              )
              .map((r) => r.aula)
          : [aula];

        const baseMotivo = chosen.occupantId
          ? `Prof. Interior (substituiu maior carga mensal: ${chosen.occupantMonthHours}h/mês)`
          : 'Prof. Interior disponível no período';
        const finalMotivo = chosen.hasAvoid
          ? `${baseMotivo} • preferência ignorada (única aula no horário)`
          : baseMotivo;

        for (const targetAula of siblingAulas) {
          if (chosen.posto === '02') {
            targetAula.prof02Id = intProf.id;
            targetAula.prof02Nome = intProf.name;
            targetAula.prof02Sigla = intSigla;
          } else if (chosen.posto === '03') {
            targetAula.prof03Id = intProf.id;
            targetAula.prof03Nome = intProf.name;
            targetAula.prof03Sigla = intSigla;
          } else {
            targetAula.prof04Id = intProf.id;
            targetAula.prof04Nome = intProf.name;
            targetAula.prof04Sigla = intSigla;
          }

          if (!Array.isArray(targetAula.mudancas)) targetAula.mudancas = [];
          targetAula.mudancas = targetAula.mudancas.filter((m) => m.posto !== chosen.posto);
          targetAula.mudancas.push({
            posto: chosen.posto,
            anteriorId: chosen.occupantId,
            anteriorNome: chosen.occupantNome,
            anteriorSigla:
              chosen.occupantSigla ||
              (chosen.occupantId
                ? getProfessorSiglaDisplay(userById.get(chosen.occupantId), chosen.occupantNome)
                : 'Vago'),
            novoId: intProf.id,
            novoNome: intProf.name,
            novoSigla: intSigla,
            motivo: finalMotivo
          });
          protectedInteriorSlots.add(`${team.id}|${targetAula.key}|${chosen.posto}`);
        }
        markBusy(intProf.id, isoDate, slotKey);
        adjustHours(intProf.id, isoDate, lessonHrs);
        interiorAssignedCount.set(intProf.id, (interiorAssignedCount.get(intProf.id) || 0) + 1);
        totalAllocations += 1;
      }
    }
  }

  const finalizedTeams = workingTeams.map((t) =>
    buildPrimaryTeamMembersFromEscala(
      t,
      t.escalaAulas || [],
      t.turmas || getEffectiveTeamTurmas(t, designacoes),
      (t.qtdProfessores || 3) >= 4 ? 4 : 3
    )
  );

  const teacherSummaries = computeTeacherSummariesFromSchedules(finalizedTeams, userById);

  return {
    updatedTeams: finalizedTeams,
    teacherSummaries,
    warnings,
    totalAllocations,
    totalReplacements
  };
};

/**
 * Automatically completes Professors 02, 03, and (when configured) 04 across all teams of a CFTP course
 * for a given subject (or all subjects present in `teams`), respecting:
 * - Multiple Professors 01 in different date ranges (`periodosProf01`) — never replaced!
 * - Active/available status for CFTP on that subject
 * - Portaria priority (if configured on the course)
 * - Teacher numerical level compatibility (`02`, `03`, `04`)
 * - Mutual `prefiroNaoTrabalharCom` restrictions
 * - Zero double-booking at the same (date, time slot)
 * - Compatibility with already-taught classes (`horasAulaRecords`, `aulasSessoes`, past `escalaAulas`)
 * - Monthly cap of 36h/mês (18 lessons of 2h/a) & annual cap of 240h/year
 * - Continuity: keeps professors in the same team as long as possible
 * - Fairness: balances total classes so eligible teachers give a similar number of classes
 * - Interior professors: scheduled strictly during their configured availability periods into ALL
 *   possible compatible lessons, prioritizing replacing professors with the highest monthly hours!
 * - Records every rotation in `lesson.mudancas` (sigla, previous/next professor, reason)
 */
export const completarEquipesCftp = (params: {
  course: AcademyCourse;
  teams: EquipeProfessoresCursoFormacao[];
  allSystemTeams: EquipeProfessoresCursoFormacao[];
  designacoes: DesignacaoEquipeTurmaCftp[];
  teachersPool: User[];
  horasAulaRecords: GestaoCursosHoraAula[];
  aulasSessoes: GestaoCursosAulaSessao[];
  interiorAvailabilities?: DisponibilidadeProfessorInteriorCftp[];
  cctCalendarioAulas?: CctCalendarioAula[];
  subjectFilter?: TeacherSubject | 'ALL';
}): CompletarEquipesResult => {
  const {
    course,
    teams,
    allSystemTeams,
    designacoes,
    teachersPool,
    horasAulaRecords,
    aulasSessoes,
    interiorAvailabilities = [],
    cctCalendarioAulas = [],
    subjectFilter = 'ALL'
  } = params;

  const warnings: string[] = [];
  const todayIso = getLocalTodayIso();
  const userById = new Map<string, User>();
  teachersPool.forEach((u) => userById.set(u.id, u));

  const targetTeams = teams.filter(
    (t) => t.cursoId === course.id && (subjectFilter === 'ALL' || t.materia === subjectFilter)
  );
  const targetTeamIds = new Set(targetTeams.map((t) => t.id));

  if (targetTeams.length === 0) {
    return {
      updatedTeams: [],
      teacherSummaries: [],
      warnings: ['Nenhuma equipe encontrada neste CFTP para completar.'],
      totalLessonsScheduled: 0,
      totalMudancas: 0,
      interiorAllocationsCount: 0
    };
  }

  const monthlyHours = new Map<string, Map<string, number>>();
  const annualHours = new Map<string, Map<string, number>>();
  // Global agenda de ocupação por professor: Map<profId, Map<isoDate|slotKey, { aulaConjunta, groupKey }>>
  // Regra estrita: um professor JAMAIS pode estar em 2 aulas distintas no mesmo dia/horário (qualquer CFTP, módulo,
  // matéria ou calendário CCT), com a ÚNICA exceção de ser a MESMA aula marcada como "Aula conjunta".
  const busySlots = new Map<string, Map<string, { aulaConjunta: boolean; groupKey: string }>>();
  const recordedLessonDedup = new Set<string>();

  const addHours = (profId: string, isoDate: string, hrs: number) => {
    if (!profId || !isoDate || hrs <= 0) return;
    const mes = isoDate.slice(0, 7);
    const ano = isoDate.slice(0, 4);
    if (!monthlyHours.has(profId)) monthlyHours.set(profId, new Map());
    const mMap = monthlyHours.get(profId)!;
    mMap.set(mes, (mMap.get(mes) || 0) + hrs);

    if (!annualHours.has(profId)) annualHours.set(profId, new Map());
    const yMap = annualHours.get(profId)!;
    yMap.set(ano, (yMap.get(ano) || 0) + hrs);
  };

  const getMonthHours = (profId: string, mes: string): number =>
    monthlyHours.get(profId)?.get(mes) || 0;

  const getYearHours = (profId: string, ano: string): number => {
    const tracked = annualHours.get(profId)?.get(ano) || 0;
    const u = userById.get(profId);
    const curYear = String(new Date().getFullYear());
    if (ano === curYear && u && Number(u.horaAulaTotal || 0) > tracked) {
      return Number(u.horaAulaTotal || 0);
    }
    return tracked;
  };

  const markBusy = (
    profId: string,
    isoDate: string,
    slotKey: string,
    opts?: { aulaConjunta?: boolean; groupKey?: string }
  ) => {
    if (!profId || !isoDate || !slotKey) return;
    if (!busySlots.has(profId)) busySlots.set(profId, new Map());
    const slotMap = busySlots.get(profId)!;
    const k = `${isoDate}|${slotKey}`;
    const existing = slotMap.get(k);
    if (!existing) {
      slotMap.set(k, {
        aulaConjunta: Boolean(opts?.aulaConjunta),
        groupKey: String(opts?.groupKey || '')
      });
    }
  };

  const isBusy = (
    profId: string,
    isoDate: string,
    slotKey: string,
    currentJointGroupKey?: string
  ): boolean => {
    const entry = busySlots.get(profId)?.get(`${isoDate}|${slotKey}`);
    if (!entry) return false;
    if (
      entry.aulaConjunta &&
      currentJointGroupKey &&
      entry.groupKey &&
      entry.groupKey === currentJointGroupKey
    ) {
      return false;
    }
    return true;
  };

  // 1) Already-taught hours
  for (const rec of horasAulaRecords) {
    if (!rec.professorId) continue;
    const hrs = Number(rec.horas || 0);
    if (hrs <= 0) continue;
    const iso = normalizeScheduleDateIso(rec.dataAula);
    if (iso) {
      addHours(rec.professorId, iso, hrs);
      const tKey = canonicalTurmaKey(rec.turma);
      recordedLessonDedup.add(`${rec.professorId}|${iso}|${tKey}`);
    } else if (rec.anoFolha && rec.mesFolha) {
      const mStr = `${rec.anoFolha}-${String(rec.mesFolha).padStart(2, '0')}`;
      addHours(rec.professorId, `${mStr}-01`, hrs);
    }
  }

  // 2) Taught/recorded sessions
  for (const s of aulasSessoes) {
    const iso = normalizeScheduleDateIso(s.dataAula);
    if (!iso) continue;
    const tKey = canonicalTurmaKey(s.turmaCodigo);
    const { slotKey } = normalizeHorarioSlot(s.horarioInicio || '');
    const profIdSet = new Set<string>();
    if (s.abertaPorUserId) profIdSet.add(s.abertaPorUserId);
    if (s.professoresConfirmados) {
      try {
        const parsed = JSON.parse(s.professoresConfirmados);
        if (Array.isArray(parsed)) {
          parsed.forEach((p: any) => {
            if (typeof p === 'string' && userById.has(p)) profIdSet.add(p);
            else if (p && typeof p === 'object' && (p.userId || p.id)) profIdSet.add(String(p.userId || p.id));
          });
        }
      } catch {
        const lower = String(s.professoresConfirmados).toLowerCase();
        teachersPool.forEach((u) => {
          if (u.name && lower.includes(u.name.toLowerCase())) profIdSet.add(u.id);
        });
      }
    }
    const hrs = CFTP_LESSON_HOURS;
    for (const pid of profIdSet) {
      if (slotKey && slotKey !== 'slot_0') markBusy(pid, iso, slotKey);
      const dedupKey = `${pid}|${iso}|${tKey}`;
      if (!recordedLessonDedup.has(dedupKey)) {
        recordedLessonDedup.add(dedupKey);
        if (!(s.cursoId === course.id && iso >= todayIso)) {
          addHours(pid, iso, hrs);
        }
      }
    }
  }

  // 3) Other CFTP teams (outros cursos, outros módulos, outras matérias MEAF/TAP/DP)
  for (const otherTeam of allSystemTeams) {
    if (targetTeamIds.has(otherTeam.id)) continue;
    if (!Array.isArray(otherTeam.escalaAulas) || otherTeam.escalaAulas.length === 0) continue;
    for (const item of otherTeam.escalaAulas) {
      const iso = normalizeScheduleDateIso(item.data);
      if (!iso) continue;
      const { slotKey } = normalizeHorarioSlot(item.horario);
      const tKey = canonicalTurmaKey(item.turma);
      const hrs = Number(item.horas || CFTP_LESSON_HOURS);
      const isJointOther = Boolean(item.aulaConjunta || otherTeam.aulaConjunta);
      const jointGrpOther = item.aulaConjuntaGrupo || (isJointOther ? `conj|${otherTeam.id}|${iso}|${slotKey}` : '');
      const pids = [item.prof01Id, item.prof02Id, item.prof03Id, item.prof04Id].filter(Boolean) as string[];
      for (const pid of pids) {
        markBusy(pid, iso, slotKey, { aulaConjunta: isJointOther, groupKey: jointGrpOther });
        const dedupKey = isJointOther && jointGrpOther ? `${pid}|${jointGrpOther}` : `${pid}|${iso}|${tKey}`;
        if (!recordedLessonDedup.has(dedupKey)) {
          recordedLessonDedup.add(dedupKey);
          addHours(pid, iso, hrs);
        }
      }
    }
  }

  // 3B) Calendário de Capacitação Continuada (CCT) — bloqueia conflito de horário e contabiliza horas
  for (const cct of cctCalendarioAulas || []) {
    if (cct.status === 'CANCELADA') continue;
    const iso = normalizeScheduleDateIso(cct.dataAula);
    if (!iso) continue;
    const slotKey = cct.slotKey || normalizeHorarioSlot(cct.horario).slotKey;
    const hrs = Number(cct.horas || CFTP_LESSON_HOURS);
    for (const pid of cct.professorIds || []) {
      if (!pid) continue;
      if (slotKey && slotKey !== 'slot_0') {
        markBusy(pid, iso, slotKey, {
          aulaConjunta: Boolean(cct.aulaConjunta),
          groupKey: cct.aulaConjuntaGrupo || ''
        });
      }
      const dedupKey = cct.aulaConjunta && cct.aulaConjuntaGrupo
        ? `${pid}|cct|${cct.aulaConjuntaGrupo}`
        : `${pid}|cct|${cct.id}|${iso}|${slotKey}`;
      if (!recordedLessonDedup.has(dedupKey)) {
        recordedLessonDedup.add(dedupKey);
        addHours(pid, iso, hrs);
      }
    }
  }

  const subjectsToRun = Array.from(new Set(targetTeams.map((t) => t.materia)));
  const updatedTeamsMap = new Map<string, EquipeProfessoresCursoFormacao>();
  let totalLessonsScheduled = 0;

  const portariaIds = new Set((course.portariaProfessores || []).map((p) => String(p.userId)));
  const hasPortaria = portariaIds.size > 0;

  for (const materia of subjectsToRun) {
    const subjTeams = targetTeams.filter((t) => t.materia === materia);

    // Base eligible teachers: active CFTP teachers EXCLUDING Interior (Interior teachers are placed strictly
    // during their configured availability periods in the second pass!)
    const allActiveSubjectTeachers = teachersPool
      .filter((u) => {
        if (!u.isTeacher) return false;
        if (!isProfessorEffectivelyActiveForSubject(u, materia, 'cftp')) return false;
        const subjs = getUserTeacherSubjects(u);
        return subjs.includes(materia) || (u.teacherSubject || '').toUpperCase().trim() === materia;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    const nonInteriorEligible = allActiveSubjectTeachers.filter((u) => u.professorLotacao !== 'Interior');
    const eligibleTeachers = nonInteriorEligible.length > 0 ? nonInteriorEligible : allActiveSubjectTeachers;

    const avoidMap = buildMutualAvoidMap(teachersPool, materia);
    const hasAvoidConflict = (candId: string, otherIds: string[]): boolean => {
      const set = avoidMap.get(candId);
      if (!set) return false;
      return otherIds.some((oid) => set.has(oid));
    };

    interface TeamLessonWorkItem {
      team: EquipeProfessoresCursoFormacao;
      lesson: CftpScheduleLessonItem;
      qtdProfessores: number;
      existingPastItem?: EscalaAulaEquipeCftp;
      assigned: EscalaAulaEquipeCftp;
    }

    const teamWorkMap = new Map<string, TeamLessonWorkItem[]>();
    const allWorkItems: TeamLessonWorkItem[] = [];

    for (const team of subjTeams) {
      const turmas = getEffectiveTeamTurmas(team, designacoes);
      if (turmas.length === 0) {
        warnings.push(
          `A equipe "${team.apelidoEquipe}" (${team.materia}) não possui turmas selecionadas. Selecione as turmas da equipe para gerar a escala.`
        );
        updatedTeamsMap.set(team.id, { ...team, escalaAulas: [] });
        continue;
      }
      const lessons = extractTurmaLessonsFromCourse(course, turmas, materia);
      if (lessons.length === 0) {
        warnings.push(
          `Nenhuma aula de ${materia} foi encontrada no horário do CFTP para as turmas da equipe "${team.apelidoEquipe}" (${turmas.join(', ')}).`
        );
        updatedTeamsMap.set(team.id, { ...team, turmas, escalaAulas: [] });
        continue;
      }

      const existingMap = new Map<string, EscalaAulaEquipeCftp>();
      if (Array.isArray(team.escalaAulas)) {
        team.escalaAulas.forEach((it) => {
          if (it?.key) existingMap.set(it.key, it);
        });
      }

      const qtdProfs = (team.qtdProfessores || 3) >= 4 ? 4 : 3;

      const items: TeamLessonWorkItem[] = lessons.map((lesson) => {
        const prevSaved = existingMap.get(lesson.key);
        const isPastTaught = Boolean(
          prevSaved &&
            lesson.data < todayIso &&
            (prevSaved.prof02Id || prevSaved.prof03Id || prevSaved.prof04Id)
        );

        const p01 = isPastTaught && prevSaved?.prof01Id
          ? {
              id: prevSaved.prof01Id,
              nome: prevSaved.prof01Nome,
              sigla: prevSaved.prof01Sigla
            }
          : resolveProf01ForDate(team, lesson.data, userById);

        const isJoint = Boolean(team.aulaConjunta);
        const jointGroupKey = isJoint ? `conj|${team.id}|${lesson.data}|${lesson.slotKey}` : undefined;

        const assigned: EscalaAulaEquipeCftp = {
          key: lesson.key,
          data: lesson.data,
          horario: lesson.horario,
          turma: lesson.turma,
          sala: lesson.sala || undefined,
          disciplina: lesson.disciplina || undefined,
          horas: lesson.horas,
          prof01Id: p01.id,
          prof01Nome: p01.nome,
          prof01Sigla: p01.sigla,
          aulaConjunta: isJoint || undefined,
          aulaConjuntaGrupo: jointGroupKey,
          mudancas: []
        };

        // Preserve past already-taught assignments immediately so they count in prior hours
        if (isPastTaught && prevSaved) {
          assigned.prof02Id = prevSaved.prof02Id;
          assigned.prof02Nome = prevSaved.prof02Nome;
          assigned.prof02Sigla = prevSaved.prof02Sigla;
          assigned.prof03Id = prevSaved.prof03Id;
          assigned.prof03Nome = prevSaved.prof03Nome;
          assigned.prof03Sigla = prevSaved.prof03Sigla;
          if (qtdProfs >= 4) {
            assigned.prof04Id = prevSaved.prof04Id;
            assigned.prof04Nome = prevSaved.prof04Nome;
            assigned.prof04Sigla = prevSaved.prof04Sigla;
          }
          const tKey = canonicalTurmaKey(lesson.turma);
          const pastPosts: Array<{ id?: string; posto: '01' | '02' | '03' | '04' }> = [
            { id: assigned.prof01Id, posto: '01' },
            { id: assigned.prof02Id, posto: '02' },
            { id: assigned.prof03Id, posto: '03' },
            { id: assigned.prof04Id, posto: '04' }
          ];
          for (const pp of pastPosts) {
            if (!pp.id) continue;
            markBusy(pp.id, lesson.data, lesson.slotKey, { aulaConjunta: isJoint, groupKey: jointGroupKey });
            const dedupKey = isJoint && jointGroupKey ? `${pp.id}|${jointGroupKey}` : `${pp.id}|${lesson.data}|${tKey}`;
            if (!recordedLessonDedup.has(dedupKey)) {
              recordedLessonDedup.add(dedupKey);
              addHours(pp.id, lesson.data, lesson.horas);
            }
          }
        }

        return {
          team,
          lesson,
          qtdProfessores: qtdProfs,
          existingPastItem: isPastTaught ? prevSaved : undefined,
          assigned
        };
      });

      teamWorkMap.set(team.id, items);
      allWorkItems.push(...items);
    }

    allWorkItems.sort(
      (a, b) =>
        a.lesson.data.localeCompare(b.lesson.data) ||
        a.lesson.slotOrder - b.lesson.slotOrder ||
        a.team.apelidoEquipe.localeCompare(b.team.apelidoEquipe, 'pt-BR') ||
        a.lesson.turma.localeCompare(b.lesson.turma, 'pt-BR', { numeric: true })
    );

    const cftpAssignedHours = new Map<string, number>();
    const teamIncumbent = new Map<
      string,
      Record<'02' | '03' | '04', { profId: string; lastMes: string; streak: number } | null>
    >();

    for (const team of subjTeams) {
      teamIncumbent.set(team.id, { '02': null, '03': null, '04': null });
    }

    // PASSO 1 (Cronológico): Resolve e reserva o Professor 01 de cada aula respeitando
    // "Disposto a exceder honorários mensais" (36h) e "Disposto a exceder honorários anuais" (240h).
    // - Se Prof. 01 marcou SIM: mantém ele em TODAS as aulas das turmas selecionadas (não substitui).
    // - Se Prof. 01 marcou NÃO: quando atingir 36h/mês (ou 240h/ano), substitui automaticamente por outro Prof. 01 elegível!
    const teamLastProf01 = new Map<
      string,
      { id?: string; nome?: string; sigla?: string; plannedId?: string }
    >();
    const prof01CapReplacementStats = new Map<
      string,
      {
        origNome: string;
        origSigla: string;
        teamNames: Set<string>;
        months: Set<string>;
        replacements: Set<string>;
        replacedCount: number;
        unfilledCount: number;
        reasonLabel: string;
      }
    >();

    const prof01CandidatesPool = eligibleTeachers.filter(
      (u) => normalizeTeacherLevel(u.teacherLevel) === '01'
    );
    const prof01FallbackPool = allActiveSubjectTeachers.filter(
      (u) => normalizeTeacherLevel(u.teacherLevel) === '01'
    );

    const pickReplacementProf01 = (
      item: TeamLessonWorkItem,
      excludedId: string,
      lastTeamP01Id?: string
    ): User | null => {
      const { lesson, assigned } = item;
      const mes = lesson.mes;
      const ano = lesson.data.slice(0, 4);
      const hrs = lesson.horas;
      const jointGrp = assigned.aulaConjuntaGrupo;

      const monthlyLimit = getCftpMonthlyHourLimit(ano);
      const annualLimit = getCftpAnnualHourLimit(ano);

      const evaluatePool = (pool: User[]): User | null => {
        const candidates = pool.filter((u) => {
          if (u.id === excludedId) return false;
          if (isBusy(u.id, lesson.data, lesson.slotKey, jointGrp)) return false;
          const mAfter = getMonthHours(u.id, mes) + hrs;
          const yAfter = getYearHours(u.id, ano) + hrs;
          if (mAfter > monthlyLimit && !isProfessorWillingToExceedMonthlyCap(u, materia)) {
            return false;
          }
          if (yAfter > annualLimit && !isProfessorWillingToExceedAnnualCap(u, materia)) {
            return false;
          }
          return true;
        });

        if (candidates.length === 0) return null;

        const scored = candidates.map((u) => {
          const slotBlocked = isProfessorUnavailableAtCftpSlot(u, materia, course.id, lesson.slotKey) ? 1 : 0;
          const mHours = getMonthHours(u.id, mes);
          const yHours = getYearHours(u.id, ano);
          const over36 = mHours + hrs > monthlyLimit ? 1 : 0;
          const over240 = yHours + hrs > annualLimit ? 1 : 0;
          const notPortaria = hasPortaria && !portariaIds.has(u.id) ? 1 : 0;
          const sameAsPrev = lastTeamP01Id && u.id === lastTeamP01Id ? 0 : 1;
          const cftpHrs = cftpAssignedHours.get(u.id) || 0;
          return { u, slotBlocked, over36, over240, notPortaria, sameAsPrev, cftpHrs, mHours, yHours };
        });

        scored.sort(
          (a, b) =>
            a.slotBlocked - b.slotBlocked ||
            a.over36 - b.over36 ||
            a.over240 - b.over240 ||
            a.notPortaria - b.notPortaria ||
            a.sameAsPrev - b.sameAsPrev ||
            a.cftpHrs - b.cftpHrs ||
            a.mHours - b.mHours ||
            a.yHours - b.yHours ||
            a.u.name.localeCompare(b.u.name, 'pt-BR')
        );

        return scored[0]?.u || null;
      };

      return evaluatePool(prof01CandidatesPool) || evaluatePool(prof01FallbackPool);
    };

    // Cache para sincronizar Prof 01 entre turmas irmãs de uma mesma "Aula conjunta" no mesmo dia/horário
    const jointSlotProf01Cache = new Map<string, { id?: string; nome?: string; sigla?: string }>();

    for (const item of allWorkItems) {
      const { team, lesson, assigned } = item;
      const prevP01 = teamLastProf01.get(team.id) || null;
      const jointGrp = assigned.aulaConjunta ? assigned.aulaConjuntaGrupo : undefined;

      if (item.existingPastItem) {
        if (assigned.prof01Id) {
          if (jointGrp && !jointSlotProf01Cache.has(jointGrp)) {
            jointSlotProf01Cache.set(jointGrp, {
              id: assigned.prof01Id,
              nome: assigned.prof01Nome,
              sigla: assigned.prof01Sigla
            });
          }
          const cftpDedup = jointGrp ? `${assigned.prof01Id}|${jointGrp}` : '';
          if (!cftpDedup || !recordedLessonDedup.has(`cftp|${cftpDedup}`)) {
            if (cftpDedup) recordedLessonDedup.add(`cftp|${cftpDedup}`);
            cftpAssignedHours.set(
              assigned.prof01Id,
              (cftpAssignedHours.get(assigned.prof01Id) || 0) + lesson.horas
            );
          }
          teamLastProf01.set(team.id, {
            id: assigned.prof01Id,
            nome: assigned.prof01Nome,
            sigla: assigned.prof01Sigla,
            plannedId: assigned.prof01Id
          });
        }
        continue;
      }

      // Se já resolvemos o Prof 01 para outra turma desta MESMA Aula Conjunta neste exato dia/horário, replica sem duplicar horas!
      if (jointGrp && jointSlotProf01Cache.has(jointGrp)) {
        const sharedP01 = jointSlotProf01Cache.get(jointGrp)!;
        assigned.prof01Id = sharedP01.id;
        assigned.prof01Nome = sharedP01.nome;
        assigned.prof01Sigla = sharedP01.sigla;
        continue;
      }

      const plannedP01 = resolveProf01ForDate(team, lesson.data, userById);
      const plannedUser = plannedP01.id ? userById.get(plannedP01.id) : undefined;
      const mes = lesson.mes;
      const ano = lesson.data.slice(0, 4);
      const hrs = lesson.horas;

      let finalP01 = plannedP01;
      let changeReason = '';

      if (plannedUser) {
        const monthlyLimit = getCftpMonthlyHourLimit(ano);
        const annualLimit = getCftpAnnualHourLimit(ano);
        const p01BusyElsewhere = isBusy(plannedUser.id, lesson.data, lesson.slotKey, jointGrp);
        const willingMonthly = isProfessorWillingToExceedMonthlyCap(plannedUser, materia);
        const willingAnnual = isProfessorWillingToExceedAnnualCap(plannedUser, materia);
        const exceedsMonthly = getMonthHours(plannedUser.id, mes) + hrs > monthlyLimit;
        const exceedsAnnual = getYearHours(plannedUser.id, ano) + hrs > annualLimit;

        const mustReplaceForCap =
          (exceedsMonthly && !willingMonthly) || (exceedsAnnual && !willingAnnual);

        if (p01BusyElsewhere) {
          const rep = pickReplacementProf01(item, plannedUser.id, prevP01?.id);
          if (rep) {
            const repSigla = getProfessorSiglaDisplay(rep);
            finalP01 = { id: rep.id, nome: rep.name, sigla: repSigla };
            changeReason = 'Conflito de horário global (docente já alocado em outra aula no mesmo dia/horário)';
            warnings.push(
              `Conflito global de horário: Prof. 01 ${plannedUser.name} já possui outra aula em ${lesson.data} (${lesson.horario}); na equipe "${team.apelidoEquipe}" (${lesson.turma}) foi substituído por ${rep.name}.`
            );
          } else {
            finalP01 = { id: undefined, nome: undefined, sigla: undefined };
            changeReason = 'Conflito de horário global (docente já alocado em outra aula no mesmo dia/horário)';
            warnings.push(
              `Conflito global de horário: Prof. 01 ${plannedUser.name} já está alocado em outra aula em ${lesson.data} (${lesson.horario}); posto 01 da equipe "${team.apelidoEquipe}" (${lesson.turma}) ficou em aberto para ajuste ou marcação de "Aula conjunta".`
            );
          }
        } else if (mustReplaceForCap) {
          const reasonLabel =
            exceedsMonthly && !willingMonthly
              ? `Limite mensal (${monthlyLimit}h/mês) — Prof. 01 não aceita exceder honorários mensais`
              : `Limite anual (${annualLimit}h/ano) — Prof. 01 não aceita exceder honorários anuais`;

          const rep = pickReplacementProf01(item, plannedUser.id, prevP01?.id);

          let stat = prof01CapReplacementStats.get(plannedUser.id);
          if (!stat) {
            stat = {
              origNome: plannedUser.name,
              origSigla: getProfessorSiglaDisplay(plannedUser),
              teamNames: new Set(),
              months: new Set(),
              replacements: new Set(),
              replacedCount: 0,
              unfilledCount: 0,
              reasonLabel
            };
            prof01CapReplacementStats.set(plannedUser.id, stat);
          }
          stat.teamNames.add(team.apelidoEquipe);
          stat.months.add(mes);

          if (rep) {
            const repSigla = getProfessorSiglaDisplay(rep);
            finalP01 = { id: rep.id, nome: rep.name, sigla: repSigla };
            changeReason = reasonLabel;
            stat.replacements.add(`${rep.name} (${repSigla})`);
            stat.replacedCount += 1;
          } else {
            // Não forçar o Prof. 01 acima do limite quando ele marcou NÃO; sinaliza claramente para ajuste manual
            finalP01 = { id: undefined, nome: undefined, sigla: undefined };
            changeReason = reasonLabel;
            stat.unfilledCount += 1;
          }
        }
      }

      assigned.prof01Id = finalP01.id;
      assigned.prof01Nome = finalP01.nome;
      assigned.prof01Sigla = finalP01.sigla;

      if (jointGrp) {
        jointSlotProf01Cache.set(jointGrp, finalP01);
      }

      if (
        prevP01 &&
        finalP01.nome &&
        (prevP01.id || prevP01.nome) !== (finalP01.id || finalP01.nome)
      ) {
        assigned.mudancas = [
          ...(assigned.mudancas || []),
          {
            posto: '01',
            anteriorId: prevP01.id,
            anteriorNome: prevP01.nome,
            anteriorSigla: prevP01.sigla || '—',
            novoId: finalP01.id || '',
            novoNome: finalP01.nome,
            novoSigla: finalP01.sigla || '—',
            motivo:
              changeReason ||
              (plannedP01.id && prevP01.plannedId && plannedP01.id !== prevP01.plannedId
                ? 'Troca programada de Professor 01'
                : 'Retorno do Professor 01 titular')
          }
        ];
      }

      if (finalP01.id || finalP01.nome) {
        teamLastProf01.set(team.id, {
          id: finalP01.id,
          nome: finalP01.nome,
          sigla: finalP01.sigla,
          plannedId: plannedP01.id
        });
      }

      if (assigned.prof01Id) {
        markBusy(assigned.prof01Id, lesson.data, lesson.slotKey, {
          aulaConjunta: Boolean(assigned.aulaConjunta),
          groupKey: jointGrp
        });
        const tKey = canonicalTurmaKey(lesson.turma);
        const dedupKey = jointGrp
          ? `${assigned.prof01Id}|${jointGrp}`
          : `${assigned.prof01Id}|${lesson.data}|${tKey}`;
        if (!recordedLessonDedup.has(dedupKey)) {
          recordedLessonDedup.add(dedupKey);
          addHours(assigned.prof01Id, lesson.data, lesson.horas);
        }
        cftpAssignedHours.set(
          assigned.prof01Id,
          (cftpAssignedHours.get(assigned.prof01Id) || 0) + lesson.horas
        );
      }
    }

    for (const stat of prof01CapReplacementStats.values()) {
      const mesesFmt = Array.from(stat.months)
        .sort()
        .map((m) => `${m.slice(5, 7)}/${m.slice(0, 4)}`)
        .join(', ');
      const equipesFmt = Array.from(stat.teamNames).join(', ');
      if (stat.replacedCount > 0) {
        warnings.push(
          `Prof. 01 ${stat.origNome} (${stat.origSigla}) marcou NÃO para exceder honorários (${equipesFmt}, mês(es) ${mesesFmt}): foi substituído automaticamente como Prof. 01 em ${stat.replacedCount} aula(s) excedente(s) por ${Array.from(stat.replacements).join(', ')}.`
        );
      }
      if (stat.unfilledCount > 0) {
        warnings.push(
          `Atenção: Prof. 01 ${stat.origNome} (${stat.origSigla}) marcou NÃO para exceder honorários (${equipesFmt}, mês(es) ${mesesFmt}), mas não havia outro Prof. 01 disponível em ${stat.unfilledCount} aula(s) excedente(s); o posto 01 dessas aulas ficou em aberto para ajuste manual.`
        );
      }
    }

    for (const item of allWorkItems) {
      if (!item.existingPastItem) continue;
      const inc = teamIncumbent.get(item.team.id)!;
      const pastEntries: Array<{ posto: '02' | '03' | '04'; id?: string }> = [
        { posto: '02', id: item.assigned.prof02Id },
        { posto: '03', id: item.assigned.prof03Id },
        { posto: '04', id: item.assigned.prof04Id }
      ];
      for (const pe of pastEntries) {
        if (!pe.id) continue;
        cftpAssignedHours.set(pe.id, (cftpAssignedHours.get(pe.id) || 0) + item.lesson.horas);
        const prev = inc[pe.posto];
        if (prev && prev.profId === pe.id) {
          inc[pe.posto] = { profId: pe.id, lastMes: item.lesson.mes, streak: prev.streak + 1 };
        } else {
          inc[pe.posto] = { profId: pe.id, lastMes: item.lesson.mes, streak: 1 };
        }
      }
    }

    const unfilledPostsSummary = new Map<string, { teamName: string; posto: string; count: number; months: Set<string> }>();

    const pickProfessorForSlot = (
      item: TeamLessonWorkItem,
      posto: '02' | '03' | '04',
      usedInThisLesson: Set<string>
    ): { prof: User | null; motivo?: string } => {
      const { lesson, team, assigned } = item;
      const jointGrp = assigned.aulaConjunta ? assigned.aulaConjuntaGrupo : undefined;
      const mes = lesson.mes;
      const ano = lesson.data.slice(0, 4);
      const hrs = lesson.horas;
      const incMap = teamIncumbent.get(team.id)!;
      const incumbent = incMap[posto];

      const monthlyLimit = getCftpMonthlyHourLimit(ano);
      const annualLimit = getCftpAnnualHourLimit(ano);
      const annualWarn = getCftpAnnualHourWarn(ano);

      // Filtro RIGOROSO de honorários: se o professor marcou NÃO em "Disposto a exceder honorários mensais"
      // (ou anuais), ele JAMAIS será escalado automaticamente acima do teto vigente do Fechamento da Folha.
      const baseCandidates = eligibleTeachers.filter((u) => {
        if (usedInThisLesson.has(u.id)) return false;
        const mAfter = getMonthHours(u.id, mes) + hrs;
        const yAfter = getYearHours(u.id, ano) + hrs;
        if (mAfter > monthlyLimit && !isProfessorWillingToExceedMonthlyCap(u, materia)) {
          return false;
        }
        if (yAfter > annualLimit && !isProfessorWillingToExceedAnnualCap(u, materia)) {
          return false;
        }
        return true;
      });
      if (baseCandidates.length === 0) return { prof: null };

      const isProf01User = (u: User): boolean => normalizeTeacherLevel(u.teacherLevel) === '01';
      const isSlotBlocked = (u: User): boolean =>
        isProfessorUnavailableAtCftpSlot(u, materia, course.id, lesson.slotKey);

      const compatFreeCandidates = baseCandidates.filter(
        (u) =>
          canTeacherLevelAssumePost(u.teacherLevel, posto) &&
          !isBusy(u.id, lesson.data, lesson.slotKey, jointGrp) &&
          !isSlotBlocked(u) &&
          !hasAvoidConflict(u.id, Array.from(usedInThisLesson)) &&
          getMonthHours(u.id, mes) + hrs <= monthlyLimit &&
          getYearHours(u.id, ano) + hrs <= annualLimit
      );
      const non01CompatFree = compatFreeCandidates.filter((u) => !isProf01User(u));
      const non01PortariaCompatFree = hasPortaria
        ? non01CompatFree.filter((u) => portariaIds.has(u.id))
        : non01CompatFree;
      const referenceNon01Pool =
        non01PortariaCompatFree.length > 0 ? non01PortariaCompatFree : non01CompatFree;
      const hasNon01Option = referenceNon01Pool.length > 0;
      const minNon01Hours = hasNon01Option
        ? Math.min(...referenceNon01Pool.map((u) => cftpAssignedHours.get(u.id) || 0))
        : 0;

      // Regra: de preferência NÃO colocar Professores 01 em postos 02, 03 ou 04;
      // só permitir sem penalidade se não houver outro docente 02/03 livre OU se o Prof. 01 da portaria
      // estiver claramente defasado em horas em relação a todos os docentes 02/03 disponíveis (diferença >= 4h).
      const shouldPenalizeProf01 = (u: User): boolean => {
        if (!isProf01User(u)) return false;
        if (!hasNon01Option) return false;
        const inPortaria = !hasPortaria || portariaIds.has(u.id);
        if (!inPortaria) return true;
        const uHrs = cftpAssignedHours.get(u.id) || 0;
        const needsHoursToKeepParityWithPortaria = minNon01Hours - uHrs >= CFTP_LESSON_HOURS * 2;
        return !needsHoursToKeepParityWithPortaria;
      };

      const minFairHours =
        referenceNon01Pool.length > 0
          ? minNon01Hours
          : compatFreeCandidates.length > 0
          ? Math.min(...compatFreeCandidates.map((u) => cftpAssignedHours.get(u.id) || 0))
          : 0;

      let rotationReason = '';
      if (incumbent) {
        const incUser = userById.get(incumbent.profId);
        const incInPool = incUser && baseCandidates.some((c) => c.id === incUser.id);
        if (incUser && incInPool) {
          const incBusy = isBusy(incUser.id, lesson.data, lesson.slotKey, jointGrp);
          const incSlotBlocked = isSlotBlocked(incUser);
          const incMonthAfter = getMonthHours(incUser.id, mes) + hrs;
          const incYearAfter = getYearHours(incUser.id, ano) + hrs;
          const incWillingMonthly = isProfessorWillingToExceedMonthlyCap(incUser, materia);
          const incWillingAnnual = isProfessorWillingToExceedAnnualCap(incUser, materia);
          const incAvoid = hasAvoidConflict(incUser.id, Array.from(usedInThisLesson));
          const isNewMonth = incumbent.lastMes !== mes;
          const incAssigned = cftpAssignedHours.get(incUser.id) || 0;

          const hasFairReplacementUnderCap = compatFreeCandidates.some(
            (c) => c.id !== incUser.id && !shouldPenalizeProf01(c)
          );

          if (incBusy) {
            rotationReason = 'Conflito de horário global (outra turma/módulo/matéria ou CCT)';
          } else if (incSlotBlocked) {
            rotationReason = `Indisponibilidade no horário (${lesson.horario})`;
          } else if (incAvoid) {
            rotationReason = 'Restrição de preferência da equipe';
          } else if (incMonthAfter > monthlyLimit && !incWillingMonthly) {
            rotationReason = `Limite mensal (${monthlyLimit}h/mês)`;
          } else if (incYearAfter > annualLimit && !incWillingAnnual) {
            rotationReason = `Limite anual (${annualLimit}h/ano)`;
          } else if (
            incMonthAfter > monthlyLimit &&
            incWillingMonthly &&
            hasFairReplacementUnderCap &&
            incAssigned - minFairHours >= 8
          ) {
            rotationReason = 'Equilíbrio justo de aulas entre docentes';
          } else if (shouldPenalizeProf01(incUser)) {
            rotationReason = 'Prioridade para docentes 02/03 neste posto';
          } else if (
            isNewMonth &&
            hasFairReplacementUnderCap &&
            (incWillingMonthly
              ? incumbent.streak >= 6 && incAssigned - minFairHours >= 16
              : incumbent.streak >= 4 && incAssigned - minFairHours >= 12)
          ) {
            rotationReason = 'Equilíbrio justo de aulas entre docentes';
          } else {
            return { prof: incUser };
          }
        } else {
          rotationReason = 'Limite de honorários / substituição de docente';
        }
      }

      const otherIds = Array.from(usedInThisLesson);
      const scored = baseCandidates.map((u) => {
        const busy = isBusy(u.id, lesson.data, lesson.slotKey, jointGrp) ? 1 : 0;
        const slotBlocked = isSlotBlocked(u) ? 1 : 0;
        const mHours = getMonthHours(u.id, mes);
        const over36 = mHours + hrs > monthlyLimit ? 1 : 0;
        const yHours = getYearHours(u.id, ano);
        const over240 = yHours + hrs > annualLimit ? 1 : 0;
        const over220 = yHours + hrs > annualWarn ? 1 : 0;
        const incompat = canTeacherLevelAssumePost(u.teacherLevel, posto) ? 0 : 1;
        const avoid = hasAvoidConflict(u.id, otherIds) ? 1 : 0;
        const notPortaria = hasPortaria && !portariaIds.has(u.id) ? 1 : 0;
        const prof01Penalty = shouldPenalizeProf01(u) ? 1 : 0;
        const cftpHrs = cftpAssignedHours.get(u.id) || 0;
        const isInc = incumbent?.profId === u.id ? 0 : 1;

        return {
          u,
          busy,
          slotBlocked,
          over36,
          incompat,
          avoid,
          over240,
          notPortaria,
          prof01Penalty,
          over220,
          cftpHrs,
          mHours,
          yHours,
          isInc
        };
      });

      // Ordem de prioridade (já filtrados os que marcaram NÃO e ultrapassariam 36h/mês ou 240h/ano):
      // 1) Livre no horário (busy === 0)
      // 2) Respeitar horários indisponíveis marcados em "Meu Perfil" (slotBlocked === 0)
      // 3) Compatibilidade de numérica (incompat === 0)
      // 4) Respeitar "Prefiro não trabalhar com" (avoid === 0)
      // 5) Priorizar docentes ainda dentro do teto mensal/anual antes de exceder quem marcou SIM
      // 6) Portaria, não usar Prof. 01 em 02/03/04 sem necessidade, equilíbrio justo de horas
      scored.sort(
        (a, b) =>
          a.busy - b.busy ||
          a.slotBlocked - b.slotBlocked ||
          a.incompat - b.incompat ||
          a.avoid - b.avoid ||
          a.over36 - b.over36 ||
          a.over240 - b.over240 ||
          a.notPortaria - b.notPortaria ||
          a.prof01Penalty - b.prof01Penalty ||
          a.over220 - b.over220 ||
          a.cftpHrs - b.cftpHrs ||
          a.mHours - b.mHours ||
          a.yHours - b.yHours ||
          a.isInc - b.isInc ||
          a.u.name.localeCompare(b.u.name, 'pt-BR')
      );

      const best = scored[0];
      if (!best || best.busy === 1) return { prof: null };
      if (best.slotBlocked === 1) {
        warnings.push(
          `Atenção: não havia docente sem restrição de horário disponível em ${lesson.data} (${lesson.horario}, Turma ${lesson.turma}, Posto ${posto}); foi escalado ${best.u.name}.`
        );
      }
      return { prof: best.u, motivo: rotationReason || 'Escala automática' };
    };

    // Cache para replicar Prof 02/03/04 entre turmas irmãs de uma mesma "Aula conjunta" sem duplicar horas
    const jointSlotPostsCache = new Map<
      string,
      {
        prof02Id?: string;
        prof02Nome?: string;
        prof02Sigla?: string;
        prof03Id?: string;
        prof03Nome?: string;
        prof03Sigla?: string;
        prof04Id?: string;
        prof04Nome?: string;
        prof04Sigla?: string;
      }
    >();

    for (const item of allWorkItems) {
      totalLessonsScheduled += 1;
      if (item.existingPastItem) {
        const jgPast = item.assigned.aulaConjunta ? item.assigned.aulaConjuntaGrupo : undefined;
        if (jgPast && !jointSlotPostsCache.has(jgPast)) {
          jointSlotPostsCache.set(jgPast, {
            prof02Id: item.assigned.prof02Id,
            prof02Nome: item.assigned.prof02Nome,
            prof02Sigla: item.assigned.prof02Sigla,
            prof03Id: item.assigned.prof03Id,
            prof03Nome: item.assigned.prof03Nome,
            prof03Sigla: item.assigned.prof03Sigla,
            prof04Id: item.assigned.prof04Id,
            prof04Nome: item.assigned.prof04Nome,
            prof04Sigla: item.assigned.prof04Sigla
          });
        }
        continue;
      }

      const { team, lesson, assigned, qtdProfessores } = item;
      const jointGrp = assigned.aulaConjunta ? assigned.aulaConjuntaGrupo : undefined;

      // Se esta turma compartilha a mesma "Aula conjunta" (mesma equipe, data e horário), replica a mesma escala sem duplicar horas
      if (jointGrp && jointSlotPostsCache.has(jointGrp)) {
        const cached = jointSlotPostsCache.get(jointGrp)!;
        assigned.prof02Id = cached.prof02Id;
        assigned.prof02Nome = cached.prof02Nome;
        assigned.prof02Sigla = cached.prof02Sigla;
        assigned.prof03Id = cached.prof03Id;
        assigned.prof03Nome = cached.prof03Nome;
        assigned.prof03Sigla = cached.prof03Sigla;
        if (qtdProfessores >= 4) {
          assigned.prof04Id = cached.prof04Id;
          assigned.prof04Nome = cached.prof04Nome;
          assigned.prof04Sigla = cached.prof04Sigla;
        }
        continue;
      }

      const usedInLesson = new Set<string>();
      if (assigned.prof01Id) usedInLesson.add(assigned.prof01Id);

      const postsToFill: Array<'02' | '03' | '04'> =
        qtdProfessores >= 4 ? ['02', '03', '04'] : ['02', '03'];

      const incMap = teamIncumbent.get(team.id)!;
      const mudancas: EscalaAulaMudancaCftp[] = [...(assigned.mudancas || [])];

      for (const posto of postsToFill) {
        const prevInc = incMap[posto];
        const { prof: chosen, motivo } = pickProfessorForSlot(item, posto, usedInLesson);
        if (!chosen) {
          const uKey = `${team.id}|${posto}`;
          let entry = unfilledPostsSummary.get(uKey);
          if (!entry) {
            entry = { teamName: team.apelidoEquipe, posto, count: 0, months: new Set() };
            unfilledPostsSummary.set(uKey, entry);
          }
          entry.count += 1;
          entry.months.add(lesson.mes);
          continue;
        }

        usedInLesson.add(chosen.id);
        const chosenSigla = getProfessorSiglaDisplay(chosen);

        if (posto === '02') {
          assigned.prof02Id = chosen.id;
          assigned.prof02Nome = chosen.name;
          assigned.prof02Sigla = chosenSigla;
        } else if (posto === '03') {
          assigned.prof03Id = chosen.id;
          assigned.prof03Nome = chosen.name;
          assigned.prof03Sigla = chosenSigla;
        } else {
          assigned.prof04Id = chosen.id;
          assigned.prof04Nome = chosen.name;
          assigned.prof04Sigla = chosenSigla;
        }

        if (prevInc && prevInc.profId !== chosen.id) {
          const prevUser = userById.get(prevInc.profId);
          mudancas.push({
            posto,
            anteriorId: prevInc.profId,
            anteriorNome: prevUser?.name || '',
            anteriorSigla: getProfessorSiglaDisplay(prevUser),
            novoId: chosen.id,
            novoNome: chosen.name,
            novoSigla: chosenSigla,
            motivo: motivo || 'Substituição na escala'
          });
        }

        if (prevInc && prevInc.profId === chosen.id) {
          incMap[posto] = { profId: chosen.id, lastMes: lesson.mes, streak: prevInc.streak + 1 };
        } else {
          incMap[posto] = { profId: chosen.id, lastMes: lesson.mes, streak: 1 };
        }

        markBusy(chosen.id, lesson.data, lesson.slotKey, {
          aulaConjunta: Boolean(assigned.aulaConjunta),
          groupKey: jointGrp
        });
        addHours(chosen.id, lesson.data, lesson.horas);
        cftpAssignedHours.set(chosen.id, (cftpAssignedHours.get(chosen.id) || 0) + lesson.horas);
      }

      assigned.mudancas = mudancas;

      if (jointGrp) {
        jointSlotPostsCache.set(jointGrp, {
          prof02Id: assigned.prof02Id,
          prof02Nome: assigned.prof02Nome,
          prof02Sigla: assigned.prof02Sigla,
          prof03Id: assigned.prof03Id,
          prof03Nome: assigned.prof03Nome,
          prof03Sigla: assigned.prof03Sigla,
          prof04Id: assigned.prof04Id,
          prof04Nome: assigned.prof04Nome,
          prof04Sigla: assigned.prof04Sigla
        });
      }
    }

    for (const uEntry of unfilledPostsSummary.values()) {
      const mesesFmt = Array.from(uEntry.months)
        .sort()
        .map((m) => `${m.slice(5, 7)}/${m.slice(0, 4)}`)
        .join(', ');
      warnings.push(
        `Atenção: na equipe "${uEntry.teamName}" (Posto ${uEntry.posto}), ${uEntry.count} aula(s) em ${mesesFmt} ficaram em aberto porque todos os docentes elegíveis livres atingiram o limite de honorários (opção NÃO exceder) ou possuem conflito de horário global. Caso deseje, você pode incluí-los manualmente.`
      );
    }

    for (const team of subjTeams) {
      const items = teamWorkMap.get(team.id);
      if (!items || items.length === 0) continue;
      const escalaAulas = items.map((i) => i.assigned);
      const turmas = getEffectiveTeamTurmas(team, designacoes);
      const qtdProfs = (team.qtdProfessores || 3) >= 4 ? 4 : 3;
      updatedTeamsMap.set(team.id, buildPrimaryTeamMembersFromEscala(team, escalaAulas, turmas, qtdProfs));
    }
  }

  let finalTeams = targetTeams.map((t) => updatedTeamsMap.get(t.id) || t);
  let interiorAllocationsCount = 0;

  // Second pass: automatically place all Interior professors who have configured availability periods in this CFTP!
  const activeInteriorForCourse = (interiorAvailabilities || []).filter(
    (a) =>
      a.cursoId === course.id &&
      Array.isArray(a.periodos) &&
      a.periodos.length > 0 &&
      (subjectFilter === 'ALL' || a.materia === subjectFilter)
  );

  if (activeInteriorForCourse.length > 0) {
    const intRes = aplicarProfessoresInteriorNaEscala({
      course,
      teams: finalTeams,
      allSystemTeams,
      designacoes,
      teachersPool,
      horasAulaRecords,
      aulasSessoes,
      interiorAvailabilities: activeInteriorForCourse,
      cctCalendarioAulas,
      subjectFilter
    });
    finalTeams = intRes.updatedTeams;
    interiorAllocationsCount = intRes.totalAllocations;
    if (intRes.warnings.length > 0) warnings.push(...intRes.warnings);
  }

  const teacherSummaries = computeTeacherSummariesFromSchedules(finalTeams, userById);
  const totalMudancas = finalTeams.reduce(
    (acc, t) => acc + (t.escalaAulas || []).reduce((s, a) => s + (a.mudancas?.length || 0), 0),
    0
  );

  const courseRefYear = (course.startDate || '').slice(0, 4) || String(new Date().getFullYear());
  const courseMonthlyLimit = getCftpMonthlyHourLimit(courseRefYear);
  const exceeded = teacherSummaries.filter((s) =>
    Object.entries(s.horasPorMes || {}).some(
      ([ym, hrs]) => hrs > getCftpMonthlyHourLimit(ym.slice(0, 4))
    )
  );
  if (exceeded.length > 0) {
    warnings.push(
      `Observação: os seguintes docentes (que autorizaram exceder honorários mensais) ultrapassaram o limite mensal vigente (${courseMonthlyLimit}h/mês) para completar as equipes respeitando as preferências: ${exceeded
        .map((e) => `${e.sigla} (${e.picoMensalHoras}h/mês)`)
        .join(', ')}.`
    );
  }

  return {
    updatedTeams: finalTeams,
    teacherSummaries,
    warnings,
    totalLessonsScheduled,
    totalMudancas,
    interiorAllocationsCount
  };
};

export interface HonorariosExcessAlert {
  professorId: string;
  professorNome: string;
  professorSigla: string;
  posto: '01' | '02' | '03' | '04';
  willingMonthly: boolean;
  willingAnnual: boolean;
  exceededMonths: Array<{
    mes: string;
    horasAntes: number;
    horasComEquipe: number;
    aulasExcedentes: number;
    limiteMensal: number;
  }>;
  exceededYears: Array<{
    ano: string;
    horasAntes: number;
    horasComEquipe: number;
    aulasExcedentes: number;
    limiteAnual: number;
  }>;
}

/**
 * Calcula a projeção de horas mensais (36h) e anuais (240h) de um ou mais professores
 * ao serem escalados nas aulas de uma equipe (excluindo a própria equipe se estiver sendo editada).
 */
export const detectTeamHonorariosExcessWarnings = (params: {
  course: AcademyCourse;
  materia: TeacherSubject;
  lessons: CftpScheduleLessonItem[];
  members: Array<{
    posto: '01' | '02' | '03' | '04';
    user: User;
    lessonFilter?: (lesson: CftpScheduleLessonItem) => boolean;
  }>;
  allSystemTeams: EquipeProfessoresCursoFormacao[];
  excludeTeamIds?: string[];
  teachersPool: User[];
  horasAulaRecords: GestaoCursosHoraAula[];
  aulasSessoes: GestaoCursosAulaSessao[];
  cctCalendarioAulas?: CctCalendarioAula[];
  isAulaConjunta?: boolean;
}): HonorariosExcessAlert[] => {
  const {
    course,
    materia,
    lessons,
    members,
    allSystemTeams,
    excludeTeamIds = [],
    teachersPool,
    horasAulaRecords,
    aulasSessoes,
    cctCalendarioAulas = [],
    isAulaConjunta = false
  } = params;

  if (members.length === 0 || lessons.length === 0) return [];

  const excludeSet = new Set(excludeTeamIds.filter(Boolean));
  const userById = new Map<string, User>();
  teachersPool.forEach((u) => userById.set(u.id, u));
  members.forEach((m) => userById.set(m.user.id, m.user));

  const todayIso = new Date().toISOString().slice(0, 10);
  const baseMonthly = new Map<string, Map<string, number>>();
  const baseAnnual = new Map<string, Map<string, number>>();
  const recordedDedup = new Set<string>();

  const addBase = (pid: string, iso: string, hrs: number) => {
    if (!pid || !iso || hrs <= 0) return;
    const mes = iso.slice(0, 7);
    const ano = iso.slice(0, 4);
    if (!baseMonthly.has(pid)) baseMonthly.set(pid, new Map());
    baseMonthly.get(pid)!.set(mes, (baseMonthly.get(pid)!.get(mes) || 0) + hrs);
    if (!baseAnnual.has(pid)) baseAnnual.set(pid, new Map());
    baseAnnual.get(pid)!.set(ano, (baseAnnual.get(pid)!.get(ano) || 0) + hrs);
  };

  for (const rec of horasAulaRecords) {
    if (!rec.professorId) continue;
    const hrs = Number(rec.horas || 0);
    if (hrs <= 0) continue;
    const iso = normalizeScheduleDateIso(rec.dataAula);
    if (iso) {
      addBase(rec.professorId, iso, hrs);
      recordedDedup.add(`${rec.professorId}|${iso}|${canonicalTurmaKey(rec.turma)}`);
    } else if (rec.anoFolha && rec.mesFolha) {
      const mStr = `${rec.anoFolha}-${String(rec.mesFolha).padStart(2, '0')}`;
      addBase(rec.professorId, `${mStr}-01`, hrs);
    }
  }

  for (const s of aulasSessoes) {
    const iso = normalizeScheduleDateIso(s.dataAula);
    if (!iso) continue;
    const tKey = canonicalTurmaKey(s.turmaCodigo);
    const pidSet = new Set<string>();
    if (s.abertaPorUserId) pidSet.add(s.abertaPorUserId);
    if (s.professoresConfirmados) {
      try {
        const parsed = JSON.parse(s.professoresConfirmados);
        if (Array.isArray(parsed)) {
          parsed.forEach((p: any) => {
            if (typeof p === 'string' && userById.has(p)) pidSet.add(p);
            else if (p && typeof p === 'object' && (p.userId || p.id)) pidSet.add(String(p.userId || p.id));
          });
        }
      } catch {
        const lower = String(s.professoresConfirmados).toLowerCase();
        teachersPool.forEach((u) => {
          if (u.name && lower.includes(u.name.toLowerCase())) pidSet.add(u.id);
        });
      }
    }
    for (const pid of pidSet) {
      const dKey = `${pid}|${iso}|${tKey}`;
      if (!recordedDedup.has(dKey)) {
        recordedDedup.add(dKey);
        if (!(s.cursoId === course.id && iso >= todayIso)) {
          addBase(pid, iso, CFTP_LESSON_HOURS);
        }
      }
    }
  }

  for (const otherTeam of allSystemTeams) {
    if (excludeSet.has(otherTeam.id)) continue;
    if (!Array.isArray(otherTeam.escalaAulas) || otherTeam.escalaAulas.length === 0) continue;
    for (const item of otherTeam.escalaAulas) {
      const iso = normalizeScheduleDateIso(item.data);
      if (!iso) continue;
      const { slotKey } = normalizeHorarioSlot(item.horario);
      const tKey = canonicalTurmaKey(item.turma);
      const hrs = Number(item.horas || CFTP_LESSON_HOURS);
      const isJointOther = Boolean(item.aulaConjunta || otherTeam.aulaConjunta);
      const jointGrpOther = item.aulaConjuntaGrupo || (isJointOther ? `conj|${otherTeam.id}|${iso}|${slotKey}` : '');
      const pids = [item.prof01Id, item.prof02Id, item.prof03Id, item.prof04Id].filter(Boolean) as string[];
      for (const pid of pids) {
        const dKey = isJointOther && jointGrpOther ? `${pid}|${jointGrpOther}` : `${pid}|${iso}|${tKey}`;
        if (!recordedDedup.has(dKey)) {
          recordedDedup.add(dKey);
          addBase(pid, iso, hrs);
        }
      }
    }
  }

  for (const cct of cctCalendarioAulas || []) {
    if (cct.status === 'CANCELADA') continue;
    const iso = normalizeScheduleDateIso(cct.dataAula);
    if (!iso) continue;
    const slotKey = cct.slotKey || normalizeHorarioSlot(cct.horario).slotKey;
    const hrs = Number(cct.horas || CFTP_LESSON_HOURS);
    for (const pid of cct.professorIds || []) {
      if (!pid) continue;
      const dKey = cct.aulaConjunta && cct.aulaConjuntaGrupo
        ? `${pid}|cct|${cct.aulaConjuntaGrupo}`
        : `${pid}|cct|${cct.id}|${iso}|${slotKey}`;
      if (!recordedDedup.has(dKey)) {
        recordedDedup.add(dKey);
        addBase(pid, iso, hrs);
      }
    }
  }

  const curYear = String(new Date().getFullYear());
  const alerts: HonorariosExcessAlert[] = [];

  for (const m of members) {
    const u = m.user;
    const applicableLessons = m.lessonFilter ? lessons.filter(m.lessonFilter) : lessons;
    if (applicableLessons.length === 0) continue;

    const addByMonth = new Map<string, number>();
    const addByYear = new Map<string, number>();
    const localDedup = new Set<string>();

    for (const l of applicableLessons) {
      const dKey = isAulaConjunta
        ? `${u.id}|joint|${l.data}|${l.slotKey}`
        : `${u.id}|${l.data}|${canonicalTurmaKey(l.turma)}`;
      if (recordedDedup.has(dKey) || localDedup.has(dKey)) continue;
      localDedup.add(dKey);
      const mes = l.mes;
      const ano = l.data.slice(0, 4);
      addByMonth.set(mes, (addByMonth.get(mes) || 0) + l.horas);
      addByYear.set(ano, (addByYear.get(ano) || 0) + l.horas);
    }

    const exceededMonths: HonorariosExcessAlert['exceededMonths'] = [];
    for (const [mes, added] of Array.from(addByMonth.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      const monthLimit = getCftpMonthlyHourLimit(mes.slice(0, 4));
      const before = baseMonthly.get(u.id)?.get(mes) || 0;
      const after = before + added;
      if (after > monthLimit) {
        const excessHours = after - Math.max(before, monthLimit);
        exceededMonths.push({
          mes,
          horasAntes: before,
          horasComEquipe: after,
          aulasExcedentes: Math.max(1, Math.ceil(excessHours / CFTP_LESSON_HOURS)),
          limiteMensal: monthLimit
        });
      }
    }

    const exceededYears: HonorariosExcessAlert['exceededYears'] = [];
    for (const [ano, added] of Array.from(addByYear.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      const yearLimit = getCftpAnnualHourLimit(ano);
      const tracked = baseAnnual.get(u.id)?.get(ano) || 0;
      const before =
        ano === curYear && Number(u.horaAulaTotal || 0) > tracked ? Number(u.horaAulaTotal || 0) : tracked;
      const after = before + added;
      if (after > yearLimit) {
        const excessHours = after - Math.max(before, yearLimit);
        exceededYears.push({
          ano,
          horasAntes: before,
          horasComEquipe: after,
          aulasExcedentes: Math.max(1, Math.ceil(excessHours / CFTP_LESSON_HOURS)),
          limiteAnual: yearLimit
        });
      }
    }

    if (exceededMonths.length > 0 || exceededYears.length > 0) {
      alerts.push({
        professorId: u.id,
        professorNome: u.name,
        professorSigla: getProfessorSiglaDisplay(u),
        posto: m.posto,
        willingMonthly: isProfessorWillingToExceedMonthlyCap(u, materia),
        willingAnnual: isProfessorWillingToExceedAnnualCap(u, materia),
        exceededMonths,
        exceededYears
      });
    }
  }

  return alerts;
};

// ============================================================================
// DETECÇÃO GLOBAL INCISIVA DE CONFLITOS DE DOCENTES (MESMO DIA/HORÁRIO)
// Cobre: mesmo CFTP (mesma ou outra matéria), CFTPs diferentes e Calendário CCT.
// Sugere alteração precisa (qual turma alterar + qual professor substitui)
// respeitando integralmente todas as regras de escala do sistema.
// ============================================================================

export type GlobalConflictScopeType =
  | 'MESMO_CFTP_MESMA_MATERIA'
  | 'MESMO_CFTP_OUTRA_MATERIA'
  | 'ENTRE_CFTPS'
  | 'CFTP_E_CCT';

export interface GlobalProfessorConflictLessonSide {
  sourceType: 'CFTP' | 'CCT';
  cursoId: string;
  cursoNome: string;
  materia: string;
  equipeId?: string;
  equipeApelido?: string;
  aulaKey: string;
  data: string; // YYYY-MM-DD
  horario: string;
  slotKey: string;
  ordinalLabel?: string;
  turma: string;
  sala?: string;
  disciplina?: string;
  posto: '01' | '02' | '03' | '04' | 'CCT';
  horas: number;
  isPastLesson: boolean;
  isDraft?: boolean;
  /** IDs dos demais docentes presentes na mesma aula (para validar restrição "Prefiro não trabalhar com") */
  otherProfessorIds: string[];
}

export interface GlobalConflictSubstituteOption {
  professorId: string;
  professorNome: string;
  professorSigla: string;
  nivel: TeacherLevel;
  lotacao?: 'RMBH' | 'Interior';
  horasMesAntes: number;
  horasMesDepois: number;
  horasAnoAntes: number;
  horasAnoDepois: number;
  limiteMensal: number;
  limiteAnual: number;
  naPortaria: boolean;
  interiorDisponivel: boolean;
  excedeMensal: boolean;
  excedeAnual: boolean;
  horarioIndisponivel: boolean;
  restricaoPreferencia: boolean;
  motivoEscolha: string;
}

export interface GlobalProfessorConflictSuggestion {
  actionType: 'SUBSTITUIR_DOCENTE' | 'SEM_SUBSTITUTO_DISPONIVEL';
  targetSide: 'A' | 'B';
  keepSide: 'A' | 'B';
  turmaAlterada: GlobalProfessorConflictLessonSide;
  turmaMantida: GlobalProfessorConflictLessonSide;
  substituto?: GlobalConflictSubstituteOption;
  alternativas: GlobalConflictSubstituteOption[];
  justificativaTecnica: string;
  canAutoApply: boolean;
}

export interface GlobalProfessorScheduleConflict {
  id: string;
  professorId: string;
  professorNome: string;
  professorSigla: string;
  professorNivel: TeacherLevel;
  professorLotacao?: 'RMBH' | 'Interior';
  data: string;
  horario: string;
  slotKey: string;
  scopeType: GlobalConflictScopeType;
  scopeLabel: string;
  aulaA: GlobalProfessorConflictLessonSide;
  aulaB: GlobalProfessorConflictLessonSide;
  suggestion: GlobalProfessorConflictSuggestion;
}

interface InternalConflictOccurrence extends GlobalProfessorConflictLessonSide {
  professorId: string;
  professorNome: string;
  professorSigla: string;
  aulaConjunta: boolean;
  aulaConjuntaGrupo: string;
  courseStartDate: string;
}

const isValidTeacherSubject = (raw?: string): raw is TeacherSubject => {
  const up = String(raw || '').toUpperCase().trim();
  return up === 'MEAF' || up === 'TAP' || up === 'DP';
};

export const detectGlobalProfessorScheduleConflicts = (params: {
  courses: AcademyCourse[];
  allSystemTeams: EquipeProfessoresCursoFormacao[];
  designacoes: DesignacaoEquipeTurmaCftp[];
  teachersPool: User[];
  horasAulaRecords: GestaoCursosHoraAula[];
  aulasSessoes: GestaoCursosAulaSessao[];
  interiorAvailabilities?: DisponibilidadeProfessorInteriorCftp[];
  cctCalendarioAulas?: CctCalendarioAula[];
  /** Equipes virtuais/em rascunho que substituem (pelo mesmo id) ou se somam às salvas para detecção em tempo real */
  draftTeamsOverride?: EquipeProfessoresCursoFormacao[];
  /** ID do CFTP atualmente em foco para desempate de qual turma sugerir alterar */
  preferredCursoId?: string;
  formatCourseLabel?: (course: AcademyCourse) => string;
}): GlobalProfessorScheduleConflict[] => {
  const {
    courses,
    allSystemTeams,
    designacoes,
    teachersPool,
    horasAulaRecords,
    aulasSessoes,
    interiorAvailabilities = [],
    cctCalendarioAulas = [],
    draftTeamsOverride = [],
    preferredCursoId,
    formatCourseLabel
  } = params;

  const todayIso = getLocalTodayIso();
  const turmaDisplaySuffixMap = buildCftpTurmaDisplaySuffixMap(courses, undefined, allSystemTeams);
  const fmtTurmaDisp = (turmaRaw: string, cursoIdRaw: string): string =>
    formatCftpTurmaDisplay(turmaRaw, cursoIdRaw, { suffixMap: turmaDisplaySuffixMap });
  const userById = new Map<string, User>();
  const userByNormName = new Map<string, User>();
  for (const u of teachersPool) {
    userById.set(u.id, u);
    const nn = normalizeNoAccentUpper(u.name);
    if (nn && !userByNormName.has(nn)) userByNormName.set(nn, u);
  }

  const courseById = new Map<string, AcademyCourse>();
  const courseSlotMetaByCourseId = new Map<string, Map<string, CftpCourseTimeSlotOption>>();
  const coursePortariaIdsByCourseId = new Map<string, Set<string>>();

  for (const c of courses) {
    courseById.set(c.id, c);
    const slotMap = new Map<string, CftpCourseTimeSlotOption>();
    extractCftpCourseTimeSlots(c).forEach((s) => slotMap.set(s.slotKey, s));
    courseSlotMetaByCourseId.set(c.id, slotMap);
    coursePortariaIdsByCourseId.set(
      c.id,
      new Set((c.portariaProfessores || []).map((p) => String(p.userId)))
    );
  }

  const getCourseDisplayName = (cursoId: string, fallbackName?: string): string => {
    const crs = courseById.get(cursoId);
    if (crs) {
      return formatCourseLabel ? formatCourseLabel(crs) : crs.name || fallbackName || 'CFTP';
    }
    return fallbackName || 'CFTP';
  };

  // Merge saved teams with draft overrides
  const draftIds = new Set(draftTeamsOverride.map((d) => d.id));
  const mergedTeams: Array<{ team: EquipeProfessoresCursoFormacao; isDraft: boolean }> = [
    ...allSystemTeams
      .filter((t) => !draftIds.has(t.id))
      .map((team) => ({ team, isDraft: false })),
    ...draftTeamsOverride.map((team) => ({ team, isDraft: true }))
  ];

  // Global hour & busy tracking (for accurate substitution suggestions)
  const monthlyHours = new Map<string, Map<string, number>>();
  const annualHours = new Map<string, Map<string, number>>();
  const busySlots = new Map<string, Set<string>>();
  const recordedDedup = new Set<string>();

  const addHours = (pid: string, iso: string, hrs: number) => {
    if (!pid || !iso || hrs <= 0) return;
    const mes = iso.slice(0, 7);
    const ano = iso.slice(0, 4);
    if (!monthlyHours.has(pid)) monthlyHours.set(pid, new Map());
    monthlyHours.get(pid)!.set(mes, (monthlyHours.get(pid)!.get(mes) || 0) + hrs);
    if (!annualHours.has(pid)) annualHours.set(pid, new Map());
    annualHours.get(pid)!.set(ano, (annualHours.get(pid)!.get(ano) || 0) + hrs);
  };

  const getMonthHours = (pid: string, mes: string): number =>
    monthlyHours.get(pid)?.get(mes) || 0;

  const getYearHours = (pid: string, ano: string): number => {
    const tracked = annualHours.get(pid)?.get(ano) || 0;
    const u = userById.get(pid);
    const curYear = String(new Date().getFullYear());
    if (ano === curYear && u && Number(u.horaAulaTotal || 0) > tracked) {
      return Number(u.horaAulaTotal || 0);
    }
    return tracked;
  };

  const markBusy = (pid: string, iso: string, slotKey: string) => {
    if (!pid || !iso || !slotKey) return;
    if (!busySlots.has(pid)) busySlots.set(pid, new Set());
    busySlots.get(pid)!.add(`${iso}|${slotKey}`);
  };

  const isBusy = (pid: string, iso: string, slotKey: string): boolean =>
    Boolean(busySlots.get(pid)?.has(`${iso}|${slotKey}`));

  // 1) Already-taught hours
  for (const rec of horasAulaRecords) {
    if (!rec.professorId) continue;
    const hrs = Number(rec.horas || 0);
    if (hrs <= 0) continue;
    const iso = normalizeScheduleDateIso(rec.dataAula);
    if (iso) {
      addHours(rec.professorId, iso, hrs);
      recordedDedup.add(`${rec.professorId}|${iso}|${canonicalTurmaKey(rec.turma)}`);
    } else if (rec.anoFolha && rec.mesFolha) {
      const mStr = `${rec.anoFolha}-${String(rec.mesFolha).padStart(2, '0')}`;
      addHours(rec.professorId, `${mStr}-01`, hrs);
    }
  }

  // 2) Taught/recorded sessions
  for (const s of aulasSessoes) {
    const iso = normalizeScheduleDateIso(s.dataAula);
    if (!iso) continue;
    const tKey = canonicalTurmaKey(s.turmaCodigo);
    const { slotKey } = normalizeHorarioSlot(s.horarioInicio || '');
    const pidSet = new Set<string>();
    if (s.abertaPorUserId) pidSet.add(s.abertaPorUserId);
    if (s.professoresConfirmados) {
      try {
        const parsed = JSON.parse(s.professoresConfirmados);
        if (Array.isArray(parsed)) {
          parsed.forEach((p: any) => {
            if (typeof p === 'string' && userById.has(p)) pidSet.add(p);
            else if (p && typeof p === 'object' && (p.userId || p.id)) pidSet.add(String(p.userId || p.id));
          });
        }
      } catch {
        const lower = String(s.professoresConfirmados).toLowerCase();
        teachersPool.forEach((u) => {
          if (u.name && lower.includes(u.name.toLowerCase())) pidSet.add(u.id);
        });
      }
    }
    for (const pid of pidSet) {
      if (slotKey && slotKey !== 'slot_0') markBusy(pid, iso, slotKey);
      const dKey = `${pid}|${iso}|${tKey}`;
      if (!recordedDedup.has(dKey)) {
        recordedDedup.add(dKey);
        if (iso < todayIso) {
          addHours(pid, iso, CFTP_LESSON_HOURS);
        }
      }
    }
  }

  // 3) Collect ALL occurrences across ALL CFTP teams (all courses, all subjects) and CCT
  const occurrences: InternalConflictOccurrence[] = [];

  const resolveProfUser = (rawId?: string, rawNome?: string): { id: string; nome: string; sigla: string } | null => {
    if (rawId && userById.has(rawId)) {
      const u = userById.get(rawId)!;
      return { id: u.id, nome: u.name, sigla: getProfessorSiglaDisplay(u) };
    }
    if (rawNome) {
      const matched = userByNormName.get(normalizeNoAccentUpper(rawNome));
      if (matched) {
        return { id: matched.id, nome: matched.name, sigla: getProfessorSiglaDisplay(matched) };
      }
    }
    if (rawId) {
      return { id: rawId, nome: rawNome || 'Professor', sigla: getProfessorSiglaDisplay(undefined, rawNome) };
    }
    if (rawNome && rawNome.trim()) {
      return {
        id: `name:${normalizeNoAccentUpper(rawNome)}`,
        nome: rawNome.trim(),
        sigla: getProfessorSiglaDisplay(undefined, rawNome)
      };
    }
    return null;
  };

  for (const { team, isDraft } of mergedTeams) {
    const teamCourse = courseById.get(team.cursoId) || null;
    const aulas: EscalaAulaEquipeCftp[] =
      Array.isArray(team.escalaAulas) && team.escalaAulas.length > 0
        ? team.escalaAulas
        : teamCourse
        ? buildManualTeamSchedule(team, teamCourse, teachersPool, designacoes)
        : [];

    if (aulas.length === 0) continue;

    const cursoNome = getCourseDisplayName(team.cursoId, team.cftp);
    const courseStartDate = normalizeScheduleDateIso(teamCourse?.startDate || team.data1 || '');
    const slotMetaMap = courseSlotMetaByCourseId.get(team.cursoId);
    const teamMateria = String(team.materia || '').toUpperCase().trim() || 'MEAF';

    for (const aula of aulas) {
      const iso = normalizeScheduleDateIso(aula.data);
      if (!iso) continue;
      const { label: hrLabel, slotKey } = normalizeHorarioSlot(aula.horario);
      if (!slotKey || slotKey === 'slot_0') continue;

      const slotMeta = slotMetaMap?.get(slotKey);
      const hrs = Number(aula.horas || CFTP_LESSON_HOURS);
      const isJoint = Boolean(aula.aulaConjunta || team.aulaConjunta);
      const jointGrp =
        aula.aulaConjuntaGrupo || (isJoint ? `conj|${team.id}|${iso}|${slotKey}` : '');
      const tKey = canonicalTurmaKey(aula.turma);

      const postSpecs: Array<{
        posto: '01' | '02' | '03' | '04';
        rawId?: string;
        rawNome?: string;
        rawSigla?: string;
      }> = [
        { posto: '01', rawId: aula.prof01Id, rawNome: aula.prof01Nome, rawSigla: aula.prof01Sigla },
        { posto: '02', rawId: aula.prof02Id, rawNome: aula.prof02Nome, rawSigla: aula.prof02Sigla },
        { posto: '03', rawId: aula.prof03Id, rawNome: aula.prof03Nome, rawSigla: aula.prof03Sigla },
        { posto: '04', rawId: aula.prof04Id, rawNome: aula.prof04Nome, rawSigla: aula.prof04Sigla }
      ];

      const resolvedPosts = postSpecs
        .map((ps) => {
          const r = resolveProfUser(ps.rawId, ps.rawNome);
          return r
            ? {
                posto: ps.posto,
                id: r.id,
                nome: r.nome,
                sigla: ps.rawSigla || r.sigla
              }
            : null;
        })
        .filter((x): x is { posto: '01' | '02' | '03' | '04'; id: string; nome: string; sigla: string } => Boolean(x));

      const allIdsInLesson = resolvedPosts.map((rp) => rp.id);

      for (const rp of resolvedPosts) {
        markBusy(rp.id, iso, slotKey);
        const dKey = isJoint && jointGrp ? `${rp.id}|${jointGrp}` : `${rp.id}|${iso}|${tKey}|${team.cursoId}|${teamMateria}`;
        if (!recordedDedup.has(dKey)) {
          recordedDedup.add(dKey);
          addHours(rp.id, iso, hrs);
        }

        occurrences.push({
          sourceType: 'CFTP',
          cursoId: team.cursoId,
          cursoNome,
          materia: teamMateria,
          equipeId: team.id,
          equipeApelido: team.apelidoEquipe,
          aulaKey: aula.key || `${iso}|${slotKey}|${tKey}`,
          data: iso,
          horario: aula.horario || slotMeta?.horarioLabel || hrLabel,
          slotKey,
          ordinalLabel: slotMeta?.ordinalLabel,
          turma: String(aula.turma || '').trim() || 'Sem turma',
          sala: aula.sala,
          disciplina: aula.disciplina || teamMateria,
          posto: rp.posto,
          horas: hrs,
          isPastLesson: iso < todayIso,
          isDraft,
          otherProfessorIds: allIdsInLesson.filter((id) => id !== rp.id),
          professorId: rp.id,
          professorNome: rp.nome,
          professorSigla: rp.sigla,
          aulaConjunta: isJoint,
          aulaConjuntaGrupo: jointGrp,
          courseStartDate
        });
      }
    }
  }

  // 4) Collect active CCT calendar lessons
  for (const cct of cctCalendarioAulas || []) {
    if (cct.status === 'CANCELADA') continue;
    const iso = normalizeScheduleDateIso(cct.dataAula);
    if (!iso) continue;
    const normHr = normalizeHorarioSlot(cct.horario);
    const slotKey = cct.slotKey || normHr.slotKey;
    if (!slotKey || slotKey === 'slot_0') continue;
    const hrs = Number(cct.horas || CFTP_LESSON_HOURS);
    const pids = (cct.professorIds || []).filter(Boolean);

    for (const pid of pids) {
      const r = resolveProfUser(pid, undefined);
      if (!r) continue;
      markBusy(r.id, iso, slotKey);
      const dKey =
        cct.aulaConjunta && cct.aulaConjuntaGrupo
          ? `${r.id}|cct|${cct.aulaConjuntaGrupo}`
          : `${r.id}|cct|${cct.id}|${iso}|${slotKey}`;
      if (!recordedDedup.has(dKey)) {
        recordedDedup.add(dKey);
        addHours(r.id, iso, hrs);
      }

      occurrences.push({
        sourceType: 'CCT',
        cursoId: `cct:${cct.id}`,
        cursoNome: `CCT — ${cct.cursoNome || 'Capacitação Continuada'}`,
        materia: String(cct.materia || 'CCT').toUpperCase(),
        equipeId: undefined,
        equipeApelido: 'Calendário CCT',
        aulaKey: `cct|${cct.id}`,
        data: iso,
        horario: cct.horario || normHr.label,
        slotKey,
        turma: cct.turma || 'CCT',
        sala: cct.localSala,
        disciplina: cct.cursoNome || String(cct.materia || 'CCT'),
        posto: 'CCT',
        horas: hrs,
        isPastLesson: iso < todayIso,
        isDraft: false,
        otherProfessorIds: pids.filter((id) => id !== r.id),
        professorId: r.id,
        professorNome: r.nome,
        professorSigla: r.sigla,
        aulaConjunta: Boolean(cct.aulaConjunta),
        aulaConjuntaGrupo: cct.aulaConjuntaGrupo || '',
        courseStartDate: iso
      });
    }
  }

  // 5) Group by (professorId, data, slotKey) to detect EVERY double-booking conflict globally
  const byProfSlot = new Map<string, InternalConflictOccurrence[]>();
  for (const occ of occurrences) {
    const k = `${occ.professorId}|${occ.data}|${occ.slotKey}`;
    const list = byProfSlot.get(k);
    if (list) list.push(occ);
    else byProfSlot.set(k, [occ]);
  }

  // Pre-build mutual avoid maps per subject
  const avoidMapsBySubject = new Map<TeacherSubject, Map<string, Set<string>>>();
  (['MEAF', 'TAP', 'DP'] as TeacherSubject[]).forEach((subj) => {
    avoidMapsBySubject.set(subj, buildMutualAvoidMap(teachersPool, subj));
  });

  // Track batch projections so multiple conflicts in the same slot don't recommend the exact same substitute twice
  const projectedBusy = new Set<string>(); // `${profId}|${iso}|${slotKey}`
  const projectedAddedMonthly = new Map<string, number>(); // `${profId}|${mes}` -> hrs
  const projectedAddedAnnual = new Map<string, number>(); // `${profId}|${ano}` -> hrs

  const getEffectiveMonthHrs = (pid: string, mes: string) =>
    getMonthHours(pid, mes) + (projectedAddedMonthly.get(`${pid}|${mes}`) || 0);

  const getEffectiveYearHrs = (pid: string, ano: string) =>
    getYearHours(pid, ano) + (projectedAddedAnnual.get(`${pid}|${ano}`) || 0);

  // Evaluate best substitutes for replacing `conflictedProfId` on a given CFTP lesson side
  const evaluateSubstitutesForSide = (
    side: InternalConflictOccurrence,
    conflictedProfId: string
  ): {
    candidates: Array<{ option: GlobalConflictSubstituteOption; scoreTuple: number[] }>;
    diagBlockedCount: number;
    diagCapCount: number;
    diagBusyCount: number;
  } => {
    if (side.sourceType !== 'CFTP' || side.isPastLesson || side.posto === 'CCT') {
      return { candidates: [], diagBlockedCount: 0, diagCapCount: 0, diagBusyCount: 0 };
    }
    if (!isValidTeacherSubject(side.materia)) {
      return { candidates: [], diagBlockedCount: 0, diagCapCount: 0, diagBusyCount: 0 };
    }

    const materia: TeacherSubject = side.materia;
    const posto = side.posto;
    const mes = side.data.slice(0, 7);
    const ano = side.data.slice(0, 4);
    const hrs = side.horas || CFTP_LESSON_HOURS;

    const portariaSet = coursePortariaIdsByCourseId.get(side.cursoId) || new Set<string>();
    const hasPortaria = portariaSet.size > 0;
    const avoidMap = avoidMapsBySubject.get(materia) || new Map<string, Set<string>>();

    const interiorAvailableIds = new Set<string>();
    if (posto !== '01') {
      for (const av of interiorAvailabilities) {
        if (
          av.cursoId === side.cursoId &&
          av.materia === materia &&
          isDateInInteriorPeriods(side.data, av.periodos)
        ) {
          interiorAvailableIds.add(av.professorId);
        }
      }
    }

    const usedInLesson = new Set<string>([conflictedProfId, ...side.otherProfessorIds]);

    const subjectTeachers = teachersPool.filter((u) => {
      if (!u.isTeacher) return false;
      if (usedInLesson.has(u.id)) return false;
      if (!isProfessorEffectivelyActiveForSubject(u, materia, 'cftp')) return false;
      const subjs = getUserTeacherSubjects(u);
      if (!(subjs.includes(materia) || (u.teacherSubject || '').toUpperCase().trim() === materia)) {
        return false;
      }
      if (!canTeacherLevelAssumePost(u.teacherLevel, posto)) return false;
      return true;
    });

    // Respect Interior rule: Interior professors only substitute in 02/03/04 when available on that date
    // (for Prof 01, non-Interior is strongly preferred; Interior only as fallback if no RMBH Prof 01 exists)
    const eligibleByLotacao = subjectTeachers.filter((u) => {
      if (u.professorLotacao !== 'Interior') return true;
      if (posto === '01') return true; // ranked below RMBH unless needed
      return interiorAvailableIds.has(u.id);
    });

    let diagBusyCount = 0;
    let diagCapCount = 0;
    let diagBlockedCount = 0;

    const validRaw: Array<{
      u: User;
      mBefore: number;
      yBefore: number;
      slotBlocked: boolean;
      avoid: boolean;
      naPortaria: boolean;
      interiorAvail: boolean;
      isInteriorFallback01: boolean;
      over36: boolean;
      over240: boolean;
      over220: boolean;
      isProf01: boolean;
    }> = [];

    const monthlyLimit = getCftpMonthlyHourLimit(ano);
    const annualLimit = getCftpAnnualHourLimit(ano);
    const annualWarn = getCftpAnnualHourWarn(ano);

    for (const u of eligibleByLotacao) {
      if (isBusy(u.id, side.data, side.slotKey) || projectedBusy.has(`${u.id}|${side.data}|${side.slotKey}`)) {
        diagBusyCount += 1;
        continue;
      }

      const mBefore = getEffectiveMonthHrs(u.id, mes);
      const yBefore = getEffectiveYearHrs(u.id, ano);
      const mAfter = mBefore + hrs;
      const yAfter = yBefore + hrs;

      const willingMonthly = isProfessorWillingToExceedMonthlyCap(u, materia);
      const willingAnnual = isProfessorWillingToExceedAnnualCap(u, materia);

      if (mAfter > monthlyLimit && !willingMonthly) {
        diagCapCount += 1;
        continue;
      }
      if (yAfter > annualLimit && !willingAnnual) {
        diagCapCount += 1;
        continue;
      }

      const slotBlocked = isProfessorUnavailableAtCftpSlot(u, materia, side.cursoId, side.slotKey);
      if (slotBlocked) diagBlockedCount += 1;

      const avoidSet = avoidMap.get(u.id);
      const avoid = Boolean(avoidSet && side.otherProfessorIds.some((oid) => avoidSet.has(oid)));

      validRaw.push({
        u,
        mBefore,
        yBefore,
        slotBlocked,
        avoid,
        naPortaria: !hasPortaria || portariaSet.has(u.id),
        interiorAvail: interiorAvailableIds.has(u.id),
        isInteriorFallback01: posto === '01' && u.professorLotacao === 'Interior',
        over36: mAfter > monthlyLimit,
        over240: yAfter > annualLimit,
        over220: yAfter > annualWarn,
        isProf01: normalizeTeacherLevel(u.teacherLevel) === '01'
      });
    }

    const hasNon01CleanOption =
      posto !== '01' &&
      validRaw.some((c) => !c.isProf01 && !c.slotBlocked && !c.avoid && !c.over36 && !c.over240);

    const scored = validRaw.map((c) => {
      const prof01Penalty = posto !== '01' && c.isProf01 && hasNon01CleanOption ? 1 : 0;
      const interiorPriority = posto !== '01' && c.interiorAvail ? 0 : 1;

      const scoreTuple = [
        c.slotBlocked ? 1 : 0,
        c.avoid ? 1 : 0,
        c.isInteriorFallback01 ? 1 : 0,
        c.over36 ? 1 : 0,
        c.over240 ? 1 : 0,
        interiorPriority,
        c.naPortaria ? 0 : 1,
        prof01Penalty,
        c.over220 ? 1 : 0,
        c.mBefore,
        c.yBefore
      ];

      const reasons: string[] = [];
      if (c.interiorAvail) reasons.push('Prof. do Interior disponível na data');
      if (hasPortaria && c.naPortaria) reasons.push('consta na Portaria do CFTP');
      reasons.push('livre globalmente no dia/horário');
      if (!c.slotBlocked) reasons.push('sem indisponibilidade neste horário');
      else reasons.push('atenção: horário marcado como indisponível (única opção)');
      if (!c.over36 && !c.over240) {
        reasons.push(`dentro do teto (${c.mBefore + hrs}h/${monthlyLimit}h mês)`);
      } else {
        reasons.push(`autorizado a exceder honorários (${c.mBefore + hrs}h mês)`);
      }
      if (!c.avoid) reasons.push('compatível com a equipe');

      const option: GlobalConflictSubstituteOption = {
        professorId: c.u.id,
        professorNome: c.u.name,
        professorSigla: getProfessorSiglaDisplay(c.u),
        nivel: normalizeTeacherLevel(c.u.teacherLevel),
        lotacao: c.u.professorLotacao,
        horasMesAntes: c.mBefore,
        horasMesDepois: c.mBefore + hrs,
        horasAnoAntes: c.yBefore,
        horasAnoDepois: c.yBefore + hrs,
        limiteMensal: monthlyLimit,
        limiteAnual: annualLimit,
        naPortaria: c.naPortaria,
        interiorDisponivel: c.interiorAvail,
        excedeMensal: c.over36,
        excedeAnual: c.over240,
        horarioIndisponivel: c.slotBlocked,
        restricaoPreferencia: c.avoid,
        motivoEscolha: reasons.join(' • ')
      };

      return { option, scoreTuple };
    });

    scored.sort((a, b) => {
      for (let i = 0; i < a.scoreTuple.length; i++) {
        if (a.scoreTuple[i] !== b.scoreTuple[i]) return a.scoreTuple[i] - b.scoreTuple[i];
      }
      return a.option.professorNome.localeCompare(b.option.professorNome, 'pt-BR');
    });

    return { candidates: scored, diagBlockedCount, diagCapCount, diagBusyCount };
  };

  const compareTuple = (a: number[], b: number[]): number => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  };

  const conflicts: GlobalProfessorScheduleConflict[] = [];
  const emittedPairs = new Set<string>();

  const sortedSlotEntries = Array.from(byProfSlot.entries()).sort((a, b) => {
    const aFirst = a[1][0];
    const bFirst = b[1][0];
    return (
      aFirst.data.localeCompare(bFirst.data) ||
      aFirst.slotKey.localeCompare(bFirst.slotKey) ||
      aFirst.professorNome.localeCompare(bFirst.professorNome, 'pt-BR')
    );
  });

  for (const [, list] of sortedSlotEntries) {
    if (list.length < 2) continue;

    // Sort occurrences deterministically so the "anchor" (saved, earlier CFTP, Prof 01) comes first
    const ordered = [...list].sort((a, b) => {
      if (a.sourceType !== b.sourceType) return a.sourceType === 'CCT' ? -1 : 1;
      if (a.isPastLesson !== b.isPastLesson) return a.isPastLesson ? -1 : 1;
      if (Boolean(a.isDraft) !== Boolean(b.isDraft)) return a.isDraft ? 1 : -1;
      if ((a.posto === '01') !== (b.posto === '01')) return a.posto === '01' ? -1 : 1;
      return (
        a.courseStartDate.localeCompare(b.courseStartDate) ||
        a.cursoNome.localeCompare(b.cursoNome, 'pt-BR') ||
        a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true })
      );
    });

    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const occA = ordered[i];
        const occB = ordered[j];

        // Same exact lesson in same team/course/turma/subject -> not a cross-turma conflict
        if (
          occA.sourceType === occB.sourceType &&
          occA.cursoId === occB.cursoId &&
          occA.materia === occB.materia &&
          occA.equipeId === occB.equipeId &&
          canonicalTurmaKey(occA.turma) === canonicalTurmaKey(occB.turma)
        ) {
          continue;
        }

        // Authorized "Aula conjunta" exception: same joint group on the same date/slot
        if (
          occA.aulaConjunta &&
          occB.aulaConjunta &&
          occA.aulaConjuntaGrupo &&
          occA.aulaConjuntaGrupo === occB.aulaConjuntaGrupo
        ) {
          continue;
        }

        const pairSig = [
          `${occA.sourceType}:${occA.cursoId}:${occA.equipeId || ''}:${occA.materia}:${canonicalTurmaKey(occA.turma)}:${occA.posto}`,
          `${occB.sourceType}:${occB.cursoId}:${occB.equipeId || ''}:${occB.materia}:${canonicalTurmaKey(occB.turma)}:${occB.posto}`
        ]
          .sort()
          .join('||');
        const fullKey = `${occA.professorId}|${occA.data}|${occA.slotKey}|${pairSig}`;
        if (emittedPairs.has(fullKey)) continue;
        emittedPairs.add(fullKey);

        // Classify conflict scope
        let scopeType: GlobalConflictScopeType;
        let scopeLabel: string;
        if (occA.sourceType === 'CCT' || occB.sourceType === 'CCT') {
          scopeType = 'CFTP_E_CCT';
          scopeLabel = 'Conflito entre CFTP e Calendário CCT';
        } else if (occA.cursoId !== occB.cursoId) {
          scopeType = 'ENTRE_CFTPS';
          scopeLabel =
            occA.materia !== occB.materia
              ? `Entre CFTPs diferentes (${occA.materia} × ${occB.materia})`
              : 'Entre CFTPs diferentes';
        } else if (occA.materia !== occB.materia) {
          scopeType = 'MESMO_CFTP_OUTRA_MATERIA';
          scopeLabel = `Mesmo CFTP • Matérias diferentes (${occA.materia} × ${occB.materia})`;
        } else {
          scopeType = 'MESMO_CFTP_MESMA_MATERIA';
          scopeLabel = 'Mesmo CFTP • Turmas diferentes';
        }

        // Evaluate substitution options for BOTH sides respecting ALL rules
        const evalA = evaluateSubstitutesForSide(occA, occA.professorId);
        const evalB = evaluateSubstitutesForSide(occB, occA.professorId);

        const canAlterA = occA.sourceType === 'CFTP' && !occA.isPastLesson;
        const canAlterB = occB.sourceType === 'CFTP' && !occB.isPastLesson;

        const bestA = evalA.candidates[0] || null;
        const bestB = evalB.candidates[0] || null;

        // Decide which side (A or B) should be altered vs kept
        let targetSide: 'A' | 'B' = 'B';
        let decisionReason = '';

        if (canAlterA && !canAlterB) {
          targetSide = 'A';
          decisionReason =
            occB.sourceType === 'CCT'
              ? 'Mantida a aula do Calendário CCT e sugerida substituição na turma do CFTP.'
              : 'Mantida a aula já ocorrida e sugerida substituição na aula futura.';
        } else if (!canAlterA && canAlterB) {
          targetSide = 'B';
          decisionReason =
            occA.sourceType === 'CCT'
              ? 'Mantida a aula do Calendário CCT e sugerida substituição na turma do CFTP.'
              : 'Mantida a aula já ocorrida e sugerida substituição na aula futura.';
        } else if (bestA && !bestB) {
          targetSide = 'A';
          decisionReason = `Apenas na Turma ${fmtTurmaDisp(occA.turma, occA.cursoId)} (${occA.cursoNome} • ${occA.materia}) há docente substituto elegível disponível dentro das regras.`;
        } else if (!bestA && bestB) {
          targetSide = 'B';
          decisionReason = `Apenas na Turma ${fmtTurmaDisp(occB.turma, occB.cursoId)} (${occB.cursoNome} • ${occB.materia}) há docente substituto elegível disponível dentro das regras.`;
        } else if (bestA && bestB) {
          // Both sides have valid substitutes — pick the best side by system rules:
          // 1) Prefer altering draft (unsaved) over already-saved schedule
          // 2) Preserve Prof 01 (alter post 02/03/04 instead of 01)
          // 3) Prefer the side with cleaner substitute quality (no slotBlocked / no avoid / no cap excess)
          // 4) Prefer altering the active CFTP (preferredCursoId) when both have equal priority
          // 5) Default to altering Side B (newer/later team)
          const qualityA = bestA.scoreTuple.slice(0, 5);
          const qualityB = bestB.scoreTuple.slice(0, 5);
          const qCmp = compareTuple(qualityA, qualityB);

          if (Boolean(occA.isDraft) !== Boolean(occB.isDraft)) {
            targetSide = occA.isDraft ? 'A' : 'B';
            decisionReason = 'Preservada a escala já salva e sugerida substituição na equipe em edição.';
          } else if ((occA.posto === '01') !== (occB.posto === '01')) {
            targetSide = occA.posto === '01' ? 'B' : 'A';
            const kept = targetSide === 'B' ? occA : occB;
            const alt = targetSide === 'B' ? occB : occA;
            decisionReason = `Preservado o docente como Professor 01 (Chefe) na Turma ${fmtTurmaDisp(kept.turma, kept.cursoId)} (${kept.cursoNome}) e sugerida substituição no Posto ${alt.posto} da Turma ${fmtTurmaDisp(alt.turma, alt.cursoId)} (${alt.cursoNome}).`;
          } else if (qCmp !== 0) {
            targetSide = qCmp < 0 ? 'A' : 'B';
            const alt = targetSide === 'A' ? occA : occB;
            decisionReason = `A Turma ${fmtTurmaDisp(alt.turma, alt.cursoId)} (${alt.cursoNome} • ${alt.materia}) possui substituto com melhor aderência às regras (disponibilidade, preferências e teto de honorários).`;
          } else if (preferredCursoId && (occA.cursoId === preferredCursoId) !== (occB.cursoId === preferredCursoId)) {
            targetSide = occA.cursoId === preferredCursoId ? 'A' : 'B';
            const alt = targetSide === 'A' ? occA : occB;
            decisionReason = `Sugerida alteração na Turma ${fmtTurmaDisp(alt.turma, alt.cursoId)} do CFTP atualmente em gerenciamento, preservando a escala consolidada do outro curso.`;
          } else {
            targetSide = 'B';
            decisionReason = `Preservada a Turma ${fmtTurmaDisp(occA.turma, occA.cursoId)} (${occA.cursoNome}) e sugerida substituição na Turma ${fmtTurmaDisp(occB.turma, occB.cursoId)} (${occB.cursoNome}).`;
          }
        } else {
          // Neither side has a free eligible substitute
          targetSide = Boolean(occA.isDraft) && !occB.isDraft ? 'A' : occA.posto === '01' && occB.posto !== '01' ? 'B' : 'B';
          const altEval = targetSide === 'A' ? evalA : evalB;
          const diagParts: string[] = [];
          if (altEval.diagBusyCount > 0) diagParts.push(`${altEval.diagBusyCount} docente(s) já ocupado(s) neste dia/horário`);
          if (altEval.diagCapCount > 0) diagParts.push(`${altEval.diagCapCount} no teto de honorários (opção NÃO exceder)`);
          decisionReason = `Nenhum substituto automático elegível livre neste dia/horário${
            diagParts.length > 0 ? ` (${diagParts.join('; ')})` : ''
          }. Realize ajuste manual ou, se forem exatamente a mesma aula unificada, marque como "Aula conjunta".`;
        }

        const keepSide: 'A' | 'B' = targetSide === 'A' ? 'B' : 'A';
        const turmaAlterada = targetSide === 'A' ? occA : occB;
        const turmaMantida = keepSide === 'A' ? occA : occB;
        const chosenEval = targetSide === 'A' ? evalA : evalB;
        const chosenBest = chosenEval.candidates[0]?.option;
        const alternativas = chosenEval.candidates.slice(1, 3).map((c) => c.option);

        if (chosenBest) {
          // Reserve this substitute in batch projections so simultaneous conflicts get distinct substitutes
          projectedBusy.add(`${chosenBest.professorId}|${turmaAlterada.data}|${turmaAlterada.slotKey}`);
          const mKey = `${chosenBest.professorId}|${turmaAlterada.data.slice(0, 7)}`;
          const yKey = `${chosenBest.professorId}|${turmaAlterada.data.slice(0, 4)}`;
          projectedAddedMonthly.set(mKey, (projectedAddedMonthly.get(mKey) || 0) + (turmaAlterada.horas || CFTP_LESSON_HOURS));
          projectedAddedAnnual.set(yKey, (projectedAddedAnnual.get(yKey) || 0) + (turmaAlterada.horas || CFTP_LESSON_HOURS));
        }

        const profUser = userById.get(occA.professorId);
        const stripInternal = (o: InternalConflictOccurrence): GlobalProfessorConflictLessonSide => ({
          sourceType: o.sourceType,
          cursoId: o.cursoId,
          cursoNome: o.cursoNome,
          materia: o.materia,
          equipeId: o.equipeId,
          equipeApelido: o.equipeApelido,
          aulaKey: o.aulaKey,
          data: o.data,
          horario: o.horario,
          slotKey: o.slotKey,
          ordinalLabel: o.ordinalLabel,
          turma: o.turma,
          sala: o.sala,
          disciplina: o.disciplina,
          posto: o.posto,
          horas: o.horas,
          isPastLesson: o.isPastLesson,
          isDraft: o.isDraft,
          otherProfessorIds: o.otherProfessorIds
        });

        const sideAClean = stripInternal(occA);
        const sideBClean = stripInternal(occB);

        const canAutoApply = Boolean(
          chosenBest &&
            turmaAlterada.sourceType === 'CFTP' &&
            !turmaAlterada.isPastLesson &&
            !turmaAlterada.isDraft &&
            turmaAlterada.equipeId
        );

        conflicts.push({
          id: fullKey,
          professorId: occA.professorId,
          professorNome: profUser?.name || occA.professorNome,
          professorSigla: occA.professorSigla || getProfessorSiglaDisplay(profUser, occA.professorNome),
          professorNivel: normalizeTeacherLevel(profUser?.teacherLevel),
          professorLotacao: profUser?.professorLotacao,
          data: occA.data,
          horario: occA.horario || occB.horario,
          slotKey: occA.slotKey,
          scopeType,
          scopeLabel,
          aulaA: sideAClean,
          aulaB: sideBClean,
          suggestion: {
            actionType: chosenBest ? 'SUBSTITUIR_DOCENTE' : 'SEM_SUBSTITUTO_DISPONIVEL',
            targetSide,
            keepSide,
            turmaAlterada: targetSide === 'A' ? sideAClean : sideBClean,
            turmaMantida: keepSide === 'A' ? sideAClean : sideBClean,
            substituto: chosenBest,
            alternativas,
            justificativaTecnica: chosenBest
              ? `${decisionReason} Substituto indicado: ${chosenBest.professorNome} [${chosenBest.professorSigla}] (${chosenBest.motivoEscolha}).`
              : decisionReason,
            canAutoApply
          }
        });
      }
    }
  }

  return conflicts.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      a.slotKey.localeCompare(b.slotKey) ||
      a.professorNome.localeCompare(b.professorNome, 'pt-BR')
  );
};

/**
 * Applies a suggested conflict replacement to a CFTP team's `escalaAulas` (and records the change in `mudancas`),
 * returning the updated team object ready to be saved via `storage.saveEquipeProfessoresCftp`.
 */
export const applyConflictSuggestionToTeam = (params: {
  team: EquipeProfessoresCursoFormacao;
  course: AcademyCourse | null | undefined;
  conflict: GlobalProfessorScheduleConflict;
  teachersPool: User[];
  designacoes: DesignacaoEquipeTurmaCftp[];
  overrideSubstitute?: GlobalConflictSubstituteOption;
}): EquipeProfessoresCursoFormacao | null => {
  const { team, course, conflict, teachersPool, designacoes, overrideSubstitute } = params;
  const sub = overrideSubstitute || conflict.suggestion.substituto;
  const target = conflict.suggestion.turmaAlterada;
  const kept = conflict.suggestion.turmaMantida;
  if (!sub || target.sourceType !== 'CFTP' || target.posto === 'CCT') return null;
  const targetPosto: '01' | '02' | '03' | '04' = target.posto;

  const baseEscala: EscalaAulaEquipeCftp[] =
    Array.isArray(team.escalaAulas) && team.escalaAulas.length > 0
      ? team.escalaAulas.map((a) => ({
          ...a,
          mudancas: Array.isArray(a.mudancas) ? [...a.mudancas] : []
        }))
      : buildManualTeamSchedule(team, course, teachersPool, designacoes);

  const targetTurmaKey = canonicalTurmaKey(target.turma);
  let modified = false;

  const updatedEscala = baseEscala.map((aula) => {
    const aIso = normalizeScheduleDateIso(aula.data);
    const aSlot = normalizeHorarioSlot(aula.horario).slotKey;
    const aTurmaKey = canonicalTurmaKey(aula.turma);
    if (aIso !== target.data || aSlot !== target.slotKey || aTurmaKey !== targetTurmaKey) {
      return aula;
    }

    const nextAula: EscalaAulaEquipeCftp = {
      ...aula,
      mudancas: Array.isArray(aula.mudancas) ? [...aula.mudancas] : []
    };

    if (targetPosto === '01') {
      nextAula.prof01Id = sub.professorId;
      nextAula.prof01Nome = sub.professorNome;
      nextAula.prof01Sigla = sub.professorSigla;
    } else if (targetPosto === '02') {
      nextAula.prof02Id = sub.professorId;
      nextAula.prof02Nome = sub.professorNome;
      nextAula.prof02Sigla = sub.professorSigla;
    } else if (targetPosto === '03') {
      nextAula.prof03Id = sub.professorId;
      nextAula.prof03Nome = sub.professorNome;
      nextAula.prof03Sigla = sub.professorSigla;
    } else if (targetPosto === '04') {
      nextAula.prof04Id = sub.professorId;
      nextAula.prof04Nome = sub.professorNome;
      nextAula.prof04Sigla = sub.professorSigla;
    }

    const keptOrigin =
      kept.sourceType === 'CCT'
        ? `CCT (${kept.disciplina || kept.turma})`
        : `${kept.cursoNome} • ${kept.materia} • Turma ${kept.turma}`;

    nextAula.mudancas = (nextAula.mudancas || []).filter((m) => m.posto !== targetPosto);
    nextAula.mudancas.push({
      posto: targetPosto,
      anteriorId: conflict.professorId,
      anteriorNome: conflict.professorNome,
      anteriorSigla: conflict.professorSigla,
      novoId: sub.professorId,
      novoNome: sub.professorNome,
      novoSigla: sub.professorSigla,
      motivo: `Resolução de conflito global de horário (docente mantido em ${keptOrigin})`
    });

    modified = true;
    return nextAula;
  });

  if (!modified) return null;

  const turmas = getEffectiveTeamTurmas(team, designacoes);
  const qtdProfs = (team.qtdProfessores || 3) >= 4 ? 4 : 3;
  return buildPrimaryTeamMembersFromEscala(team, updatedEscala, turmas, qtdProfs);
};


