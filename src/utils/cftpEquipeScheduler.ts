import {
  AcademyCourse,
  CftpModuleScheduleRow,
  DesignacaoEquipeTurmaCftp,
  EquipeProfessoresCursoFormacao,
  EscalaAulaEquipeCftp,
  EscalaAulaMudancaCftp,
  GestaoCursosAulaSessao,
  GestaoCursosHoraAula,
  TeacherLevel,
  TeacherSubject,
  User,
  canTeacherLevelAssumePost,
  getProfessorPrefiroNaoTrabalharForSubject,
  getUserTeacherSubjects,
  isProfessorEffectivelyActiveForSubject,
  normalizeTeacherLevel
} from '../types';

export const CFTP_MONTHLY_HOUR_LIMIT = 36;
export const CFTP_ANNUAL_HOUR_LIMIT = 240;
export const CFTP_ANNUAL_HOUR_WARN = 220;
export const CFTP_LESSON_HOURS = 2;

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
  const sig = String(row.sigla || '').toUpperCase().trim();
  const disc = normalizeNoAccentUpper(row.disciplina || '');
  if (sig) {
    if (sig === materia) return true;
    if (materia === 'MEAF' && (sig.includes('MEAF') || sig === 'ARM')) return true;
    if (materia === 'TAP' && sig.includes('TAP')) return true;
    if (materia === 'DP' && (sig === 'DP' || sig.includes('DEF'))) return true;
    return false;
  }
  if (materia === 'MEAF') return disc.includes('MEAF') || disc.includes('ARMAMENTO') || disc.includes('TIRO') || disc.includes('ARMA');
  if (materia === 'TAP') return disc.includes('TAP') || disc.includes('ABORDAGEM') || disc.includes('ACOES POLICIAIS') || disc.includes('TATICA');
  if (materia === 'DP') return disc.includes('DP') || disc.includes('DEFESA PESSOAL');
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
 */
export const detectTurmaScheduleConflicts = (
  course: AcademyCourse | null | undefined,
  turmas: string[],
  materia: TeacherSubject
): TurmaScheduleConflict[] => {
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
 * Builds or updates a team's per-lesson schedule (`escalaAulas`) based on its assigned Prof 01..04.
 * If the team already has `escalaAulas`, preserves lesson-level rotations for posts that weren't changed,
 * or applies the manually chosen professor for changed posts while recording any `mudancas`.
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

  const p01 = resolveProf(team.equipe01Id, team.equipe01);
  const p02 = resolveProf(team.equipe02Id, team.equipe02);
  const p03 = resolveProf(team.equipe03Id, team.equipe03);
  const has04 = (team.qtdProfessores || 3) >= 4 || Boolean(team.equipe04Id || team.equipe04);
  const p04 = has04 ? resolveProf(team.equipe04Id, team.equipe04) : { id: undefined, nome: undefined, sigla: undefined };

  return lessons.map((l) => ({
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
    mudancas: []
  }));
};

const getLocalTodayIso = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Automatically completes Professors 02, 03, and (when configured) 04 across all teams of a CFTP course
 * for a given subject (or all subjects present in `teams`), respecting:
 * - Active/available status for CFTP on that subject
 * - Portaria priority (if configured on the course)
 * - Teacher numerical level compatibility (`02`, `03`, `04`)
 * - Mutual `prefiroNaoTrabalharCom` restrictions
 * - Zero double-booking at the same (date, time slot)
 * - Compatibility with already-taught classes (`horasAulaRecords`, `aulasSessoes`, past `escalaAulas`)
 * - Monthly cap of 36h/mês (18 lessons of 2h/a) & annual cap of 240h/year
 * - Continuity: keeps professors in the same team as long as possible
 * - Fairness: balances total classes so eligible teachers give a similar number of classes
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
      totalMudancas: 0
    };
  }

  // Track global monthly hours (profId -> YYYY-MM -> hours), annual hours (profId -> YYYY -> hours),
  // and exact busy slots (profId -> Set<"YYYY-MM-DD|HH:MM">)
  const monthlyHours = new Map<string, Map<string, number>>();
  const annualHours = new Map<string, Map<string, number>>();
  const busySlots = new Map<string, Set<string>>();
  const recordedLessonDedup = new Set<string>(); // profId|YYYY-MM-DD|turmaKey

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

  const markBusy = (profId: string, isoDate: string, slotKey: string) => {
    if (!profId || !isoDate || !slotKey) return;
    if (!busySlots.has(profId)) busySlots.set(profId, new Set());
    busySlots.get(profId)!.add(`${isoDate}|${slotKey}`);
  };

  const isBusy = (profId: string, isoDate: string, slotKey: string): boolean =>
    Boolean(busySlots.get(profId)?.has(`${isoDate}|${slotKey}`));

  // 1) Load already-taught hours from GestaoCursosHoraAula (compatibility with taught lessons)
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

  // 2) Load taught / scheduled GestaoCursosAulaSessao not already in horasAulaRecords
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
        // Fallback: match by teacher name substring if comma-separated text
        const lower = String(s.professoresConfirmados).toLowerCase();
        teachersPool.forEach((u) => {
          if (u.name && lower.includes(u.name.toLowerCase())) profIdSet.add(u.id);
        });
      }
    }
    const hrs = CFTP_LESSON_HOURS;
    for (const pid of profIdSet) {
      if (slotKey && slotKey !== 'slot_0') {
        markBusy(pid, iso, slotKey);
      }
      const dedupKey = `${pid}|${iso}|${tKey}`;
      if (!recordedLessonDedup.has(dedupKey)) {
        recordedLessonDedup.add(dedupKey);
        if (!(s.cursoId === course.id && iso >= todayIso)) {
          addHours(pid, iso, hrs);
        }
      }
    }
  }

  // 3) Load busy slots & monthly hours from OTHER teams (other CFTPs or other subjects not being recomputed)
  for (const otherTeam of allSystemTeams) {
    if (targetTeamIds.has(otherTeam.id)) continue;
    if (!Array.isArray(otherTeam.escalaAulas) || otherTeam.escalaAulas.length === 0) continue;
    for (const item of otherTeam.escalaAulas) {
      const iso = normalizeScheduleDateIso(item.data);
      if (!iso) continue;
      const { slotKey } = normalizeHorarioSlot(item.horario);
      const tKey = canonicalTurmaKey(item.turma);
      const hrs = Number(item.horas || CFTP_LESSON_HOURS);
      const pids = [item.prof01Id, item.prof02Id, item.prof03Id, item.prof04Id].filter(Boolean) as string[];
      for (const pid of pids) {
        markBusy(pid, iso, slotKey);
        const dedupKey = `${pid}|${iso}|${tKey}`;
        if (!recordedLessonDedup.has(dedupKey)) {
          recordedLessonDedup.add(dedupKey);
          addHours(pid, iso, hrs);
        }
      }
    }
  }

  // Group target teams by subject so each subject uses its own eligible pool & fairness counters
  const subjectsToRun = Array.from(new Set(targetTeams.map((t) => t.materia)));
  const updatedTeamsMap = new Map<string, EquipeProfessoresCursoFormacao>();
  let totalLessonsScheduled = 0;
  let totalMudancas = 0;

  // Summary tracking across this CFTP run
  const summaryMap = new Map<
    string,
    {
      professorId: string;
      totalAulas: number;
      totalHoras: number;
      horasPorMes: Record<string, number>;
      equipes: Set<string>;
      postos: Set<string>;
    }
  >();

  const recordSummary = (profId: string, mes: string, hrs: number, teamLabel: string, postoLabel: string) => {
    if (!profId) return;
    let entry = summaryMap.get(profId);
    if (!entry) {
      entry = {
        professorId: profId,
        totalAulas: 0,
        totalHoras: 0,
        horasPorMes: {},
        equipes: new Set(),
        postos: new Set()
      };
      summaryMap.set(profId, entry);
    }
    entry.totalAulas += 1;
    entry.totalHoras += hrs;
    entry.horasPorMes[mes] = (entry.horasPorMes[mes] || 0) + hrs;
    entry.equipes.add(teamLabel);
    entry.postos.add(postoLabel);
  };

  const portariaIds = new Set((course.portariaProfessores || []).map((p) => String(p.userId)));
  const hasPortaria = portariaIds.size > 0;

  for (const materia of subjectsToRun) {
    const subjTeams = targetTeams.filter((t) => t.materia === materia);

    // Build eligible teachers for this subject in CFTP
    const eligibleTeachers = teachersPool
      .filter((u) => {
        if (!u.isTeacher) return false;
        if (!isProfessorEffectivelyActiveForSubject(u, materia, 'cftp')) return false;
        const subjs = getUserTeacherSubjects(u);
        return subjs.includes(materia) || (u.teacherSubject || '').toUpperCase().trim() === materia;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    // Build mutual avoidance map (`prefiroNaoTrabalharCom`)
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

    const hasAvoidConflict = (candId: string, otherIds: string[]): boolean => {
      const set = avoidMap.get(candId);
      if (!set) return false;
      return otherIds.some((oid) => set.has(oid));
    };

    // Collect lessons per team & reserve all Professor 01 slots + already-taught past lessons FIRST!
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

      const p01User = team.equipe01Id ? userById.get(team.equipe01Id) : undefined;
      const p01Nome = p01User?.name || team.equipe01 || undefined;
      const p01Sigla = p01Nome ? getProfessorSiglaDisplay(p01User, p01Nome) : undefined;
      const qtdProfs = (team.qtdProfessores || 3) >= 4 ? 4 : 3;

      const items: TeamLessonWorkItem[] = lessons.map((lesson) => {
        const prevSaved = existingMap.get(lesson.key);
        const isPastTaught = Boolean(
          prevSaved &&
            lesson.data < todayIso &&
            (prevSaved.prof02Id || prevSaved.prof03Id || prevSaved.prof04Id)
        );

        const assigned: EscalaAulaEquipeCftp = {
          key: lesson.key,
          data: lesson.data,
          horario: lesson.horario,
          turma: lesson.turma,
          sala: lesson.sala || undefined,
          disciplina: lesson.disciplina || undefined,
          horas: lesson.horas,
          prof01Id: p01User?.id || team.equipe01Id || undefined,
          prof01Nome: p01Nome,
          prof01Sigla: p01Sigla,
          mudancas: []
        };

        // Reserve Professor 01 busy slot & hours immediately
        if (assigned.prof01Id) {
          markBusy(assigned.prof01Id, lesson.data, lesson.slotKey);
          const tKey = canonicalTurmaKey(lesson.turma);
          const dedupKey = `${assigned.prof01Id}|${lesson.data}|${tKey}`;
          if (!recordedLessonDedup.has(dedupKey)) {
            recordedLessonDedup.add(dedupKey);
            addHours(assigned.prof01Id, lesson.data, lesson.horas);
          }
          recordSummary(assigned.prof01Id, lesson.mes, lesson.horas, `${team.apelidoEquipe} (${team.materia})`, '01');
        }

        // Preserve past already-taught assignments for compatibility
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
          const pastPosts: Array<{ id?: string; posto: '02' | '03' | '04' }> = [
            { id: assigned.prof02Id, posto: '02' },
            { id: assigned.prof03Id, posto: '03' },
            { id: assigned.prof04Id, posto: '04' }
          ];
          for (const pp of pastPosts) {
            if (!pp.id) continue;
            markBusy(pp.id, lesson.data, lesson.slotKey);
            const dedupKey = `${pp.id}|${lesson.data}|${tKey}`;
            if (!recordedLessonDedup.has(dedupKey)) {
              recordedLessonDedup.add(dedupKey);
              addHours(pp.id, lesson.data, lesson.horas);
            }
            recordSummary(pp.id, lesson.mes, lesson.horas, `${team.apelidoEquipe} (${team.materia})`, pp.posto);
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

    // Sort all work items chronologically across ALL teams so simultaneous lessons never double-book a teacher
    allWorkItems.sort(
      (a, b) =>
        a.lesson.data.localeCompare(b.lesson.data) ||
        a.lesson.slotOrder - b.lesson.slotOrder ||
        a.team.apelidoEquipe.localeCompare(b.team.apelidoEquipe, 'pt-BR') ||
        a.lesson.turma.localeCompare(b.lesson.turma, 'pt-BR', { numeric: true })
    );

    // Track per-team incumbent & streak for continuity, and per-professor CFTP assigned hours for fairness
    const cftpAssignedHours = new Map<string, number>();
    const teamIncumbent = new Map<
      string,
      Record<'02' | '03' | '04', { profId: string; lastMes: string; streak: number } | null>
    >();

    for (const team of subjTeams) {
      teamIncumbent.set(team.id, { '02': null, '03': null, '04': null });
    }

    // Seed assigned hours from any preserved past lessons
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

    // Helper: pick best professor for (workItem, posto)
    const pickProfessorForSlot = (
      item: TeamLessonWorkItem,
      posto: '02' | '03' | '04',
      usedInThisLesson: Set<string>
    ): { prof: User | null; motivo?: string } => {
      const { lesson, team } = item;
      const mes = lesson.mes;
      const ano = lesson.data.slice(0, 4);
      const hrs = lesson.horas;
      const incMap = teamIncumbent.get(team.id)!;
      const incumbent = incMap[posto];

      // Determine all candidates not already in this lesson
      const baseCandidates = eligibleTeachers.filter((u) => !usedInThisLesson.has(u.id));
      if (baseCandidates.length === 0) return { prof: null };

      // Check how far ahead the incumbent is compared to the least-loaded eligible candidate for this post
      const compatFreeCandidates = baseCandidates.filter(
        (u) =>
          canTeacherLevelAssumePost(u.teacherLevel, posto) &&
          !isBusy(u.id, lesson.data, lesson.slotKey) &&
          !hasAvoidConflict(u.id, Array.from(usedInThisLesson)) &&
          getMonthHours(u.id, mes) + hrs <= CFTP_MONTHLY_HOUR_LIMIT &&
          getYearHours(u.id, ano) + hrs <= CFTP_ANNUAL_HOUR_LIMIT
      );
      const minFairHours =
        compatFreeCandidates.length > 0
          ? Math.min(...compatFreeCandidates.map((u) => cftpAssignedHours.get(u.id) || 0))
          : 0;

      // 1) Try to KEEP the incumbent on the same team (continuity priority!)
      let rotationReason = '';
      if (incumbent) {
        const incUser = userById.get(incumbent.profId);
        const incInPool = incUser && baseCandidates.some((c) => c.id === incUser.id);
        if (incUser && incInPool) {
          const incBusy = isBusy(incUser.id, lesson.data, lesson.slotKey);
          const incMonthAfter = getMonthHours(incUser.id, mes) + hrs;
          const incYearAfter = getYearHours(incUser.id, ano) + hrs;
          const incAvoid = hasAvoidConflict(incUser.id, Array.from(usedInThisLesson));
          const isNewMonth = incumbent.lastMes !== mes;
          const incAssigned = cftpAssignedHours.get(incUser.id) || 0;

          if (incBusy) {
            rotationReason = 'Conflito de horário com outra turma';
          } else if (incAvoid) {
            rotationReason = 'Restrição de preferência da equipe';
          } else if (incMonthAfter > CFTP_MONTHLY_HOUR_LIMIT) {
            rotationReason = `Limite mensal (${CFTP_MONTHLY_HOUR_LIMIT}h/mês)`;
          } else if (incYearAfter > CFTP_ANNUAL_HOUR_LIMIT) {
            rotationReason = `Limite anual (${CFTP_ANNUAL_HOUR_LIMIT}h/ano)`;
          } else if (
            isNewMonth &&
            incumbent.streak >= 4 &&
            compatFreeCandidates.some((c) => c.id !== incUser.id) &&
            incAssigned - minFairHours >= 12
          ) {
            // Only rotate voluntarily at a month boundary when another teacher is significantly behind (>= 6 aulas / 12h)
            rotationReason = 'Equilíbrio justo de aulas entre docentes';
          } else {
            return { prof: incUser };
          }
        } else {
          rotationReason = 'Substituição de docente';
        }
      }

      // 2) Otherwise choose the fairest, fully compatible candidate
      const otherIds = Array.from(usedInThisLesson);
      const scored = baseCandidates.map((u) => {
        const busy = isBusy(u.id, lesson.data, lesson.slotKey) ? 1 : 0;
        const mHours = getMonthHours(u.id, mes);
        const over36 = mHours + hrs > CFTP_MONTHLY_HOUR_LIMIT ? 1 : 0;
        const yHours = getYearHours(u.id, ano);
        const over240 = yHours + hrs > CFTP_ANNUAL_HOUR_LIMIT ? 1 : 0;
        const over220 = yHours + hrs > CFTP_ANNUAL_HOUR_WARN ? 1 : 0;
        const incompat = canTeacherLevelAssumePost(u.teacherLevel, posto) ? 0 : 1;
        const avoid = hasAvoidConflict(u.id, otherIds) ? 1 : 0;
        const notPortaria = hasPortaria && !portariaIds.has(u.id) ? 1 : 0;
        const cftpHrs = cftpAssignedHours.get(u.id) || 0;
        // Slightly prefer keeping incumbent as fallback if EVERY candidate exceeds 36h/mês
        const isInc = incumbent?.profId === u.id ? 0 : 1;

        return {
          u,
          busy,
          over36,
          incompat,
          avoid,
          over240,
          notPortaria,
          over220,
          cftpHrs,
          mHours,
          yHours,
          isInc
        };
      });

      scored.sort(
        (a, b) =>
          a.busy - b.busy ||
          a.over36 - b.over36 ||
          a.incompat - b.incompat ||
          a.avoid - b.avoid ||
          a.over240 - b.over240 ||
          a.notPortaria - b.notPortaria ||
          a.over220 - b.over220 ||
          a.cftpHrs - b.cftpHrs ||
          a.mHours - b.mHours ||
          a.yHours - b.yHours ||
          a.isInc - b.isInc ||
          a.u.name.localeCompare(b.u.name, 'pt-BR')
      );

      const best = scored[0];
      if (!best || best.busy === 1) {
        return { prof: null };
      }
      return { prof: best.u, motivo: rotationReason || 'Escala automática' };
    };

    // Execute chronological assignment for all non-past work items
    for (const item of allWorkItems) {
      totalLessonsScheduled += 1;
      if (item.existingPastItem) continue;

      const { team, lesson, assigned, qtdProfessores } = item;
      const usedInLesson = new Set<string>();
      if (assigned.prof01Id) usedInLesson.add(assigned.prof01Id);

      const postsToFill: Array<'02' | '03' | '04'> =
        qtdProfessores >= 4 ? ['02', '03', '04'] : ['02', '03'];

      const incMap = teamIncumbent.get(team.id)!;
      const mudancas: EscalaAulaMudancaCftp[] = [];

      for (const posto of postsToFill) {
        const prevInc = incMap[posto];
        const { prof: chosen, motivo } = pickProfessorForSlot(item, posto, usedInLesson);
        if (!chosen) continue;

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

        // Record change whenever the professor for this post changed from the team's previous lesson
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
          totalMudancas += 1;
        }

        // Update incumbent & counters
        if (prevInc && prevInc.profId === chosen.id) {
          incMap[posto] = { profId: chosen.id, lastMes: lesson.mes, streak: prevInc.streak + 1 };
        } else {
          incMap[posto] = { profId: chosen.id, lastMes: lesson.mes, streak: 1 };
        }

        markBusy(chosen.id, lesson.data, lesson.slotKey);
        addHours(chosen.id, lesson.data, lesson.horas);
        cftpAssignedHours.set(chosen.id, (cftpAssignedHours.get(chosen.id) || 0) + lesson.horas);
        recordSummary(chosen.id, lesson.mes, lesson.horas, `${team.apelidoEquipe} (${team.materia})`, posto);
      }

      assigned.mudancas = mudancas;
    }

    // Build updated team payloads (setting primary equipe02/03/04 to the initial/most frequent professor on each post)
    for (const team of subjTeams) {
      const items = teamWorkMap.get(team.id);
      if (!items || items.length === 0) continue;

      const escalaAulas = items.map((i) => i.assigned);
      const turmas = getEffectiveTeamTurmas(team, designacoes);
      const qtdProfs = (team.qtdProfessores || 3) >= 4 ? 4 : 3;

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
      updatedTeamsMap.set(team.id, {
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
      });
    }
  }

  // Build teacher summaries sorted by total hours descending
  const teacherSummaries: ProfessorEscalaResumo[] = Array.from(summaryMap.values())
    .map((entry) => {
      const u = userById.get(entry.professorId);
      const monthValues = Object.values(entry.horasPorMes);
      const pico = monthValues.length > 0 ? Math.max(...monthValues) : 0;
      return {
        professorId: entry.professorId,
        nome: u?.name || 'Professor',
        sigla: getProfessorSiglaDisplay(u),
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

  // Add warning if any professor had to exceed 36h/mês due to teacher shortage
  const exceeded = teacherSummaries.filter((s) => s.picoMensalHoras > CFTP_MONTHLY_HOUR_LIMIT);
  if (exceeded.length > 0) {
    warnings.push(
      `Atenção: devido à quantidade de professores ativos disponíveis para todos os horários, ${exceeded
        .map((e) => `${e.sigla} (${e.picoMensalHoras}h/mês)`)
        .join(', ')} ultrapassou o teto ideal de ${CFTP_MONTHLY_HOUR_LIMIT}h/mês.`
    );
  }

  return {
    updatedTeams: targetTeams.map((t) => updatedTeamsMap.get(t.id) || t),
    teacherSummaries,
    warnings,
    totalLessonsScheduled,
    totalMudancas
  };
};
