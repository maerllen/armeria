import React, { useMemo, useState, useEffect } from 'react';
import {
  AcademyCourse,
  CctCalendarioAula,
  Department,
  DesignacaoEquipeTurmaCftp,
  DisponibilidadeProfessorInteriorCftp,
  EquipeProfessoresCursoFormacao,
  EscalaAulaEquipeCftp,
  GestaoCursosAulaSessao,
  GestaoCursosHoraAula,
  PeriodoDisponibilidadeInterior,
  PeriodoProf01EquipeCftp,
  TeacherLevel,
  TeacherSubject,
  Unit,
  User,
  canTeacherLevelAssumePost,
  getProfessorHorariosIndisponiveisForCourse,
  getUserTeacherSubjects,
  isProfessorEffectivelyActiveForSubject,
  isProfessorWillingToExceedAnnualCap,
  isProfessorWillingToExceedMonthlyCap,
  normalizeTeacherLevel
} from '../types';
import { storage } from '../services/storage';
import { printDocumentInPage, escapeHtmlText } from '../utils/printHelper';
import {
  getCftpAnnualHourLimit,
  getCftpMonthlyHourLimit,
  GlobalConflictSubstituteOption,
  GlobalProfessorScheduleConflict,
  HonorariosExcessAlert,
  Prof01SlotConflictWarning,
  ProfessorEscalaResumo,
  addDaysToIsoDate,
  aplicarProfessoresInteriorNaEscala,
  applyConflictSuggestionToTeam,
  buildManualTeamSchedule,
  canonicalTurmaKey,
  completarEquipesCftp,
  detectGlobalProfessorScheduleConflicts,
  detectProf01UnavailableSlotConflicts,
  detectTeamHonorariosExcessWarnings,
  detectTurmaScheduleConflicts,
  extractCftpCourseTimeSlots,
  extractTurmaLessonsFromCourse,
  getEffectiveTeamPeriodosProf01,
  getEffectiveTeamTurmas,
  getProfessorSiglaDisplay,
  isDateInInteriorPeriods,
  isProfessorUnavailableAtCftpSlot,
  normalizeHorarioSlot,
  normalizeScheduleDateIso
} from '../utils/cftpEquipeScheduler';
import { GlobalProfessorConflictsBanner } from './GlobalProfessorConflictsBanner';
import { getUserLinkedSubjects } from '../utils/cftpLessonPlanResolver';
import {
  buildCftpTurmaDisplaySuffixMap,
  formatCftpTurmaDisplay
} from '../utils/cftpTurmaDisplay';
import {
  AlertOctagon,
  AlertTriangle,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit2,
  Filter,
  Layers,
  Lock,
  MapPin,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';

const CFTP_TEAM_NAMES = [
  'Alfa',
  'Bravo',
  'Charlie',
  'Delta',
  'Eco',
  'Foxtrot',
  'Golf',
  'Hotel',
  'Índia',
  'Juliet',
  'Kilo',
  'Lima',
  'Mike',
  'November',
  'Oscar',
  'Papa',
  'Quebec',
  'Romeu',
  'Sierra',
  'Tango',
  'Uniforme',
  'Victor',
  'Whiskey',
  'X-Ray',
  'Yankee',
  'Zulu'
] as const;

interface GerenciarEquipesCftpPanelProps {
  currentUser: User;
  users: User[];
  units: Unit[];
  departments: Department[];
  formacaoCourses: AcademyCourse[];
  selectedCourseId: string;
  onSelectCourseId: (courseId: string) => void;
  equipesProfessoresCftp: EquipeProfessoresCursoFormacao[];
  designacoesEquipeCftp: DesignacaoEquipeTurmaCftp[];
  horasAulaRecords: GestaoCursosHoraAula[];
  aulasSessoes: GestaoCursosAulaSessao[];
  formatCftpCourseLabel: (crs: AcademyCourse) => string;
  getDeduplicatedCourseTurmas: (crs: AcademyCourse | null) => string[];
  onRefresh: () => void;
  onCancelTab: () => void;
  onRequestDeleteTeam: (team: EquipeProfessoresCursoFormacao) => void;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
}

const normalizeSearch = (s?: string) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const formatBrDate = (iso?: string): string => {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatWeekdayShort = (iso?: string): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (isNaN(d.getTime())) return '';
  const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return days[d.getUTCDay()] || '';
};

const formatMesLabel = (ym: string): string => {
  const [y, m] = ym.split('-');
  if (!y || !m) return ym;
  return `${m}/${y}`;
};

const renderLotacaoBadge = (lotacao?: 'RMBH' | 'Interior') => (
  <span
    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold border ${
      lotacao === 'RMBH'
        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
        : lotacao === 'Interior'
        ? 'bg-emerald-700 text-white border-emerald-500'
        : 'bg-slate-800 text-slate-400 border-slate-700'
    }`}
  >
    <MapPin className="w-2.5 h-2.5" />
    {lotacao || 'S/ Lot.'}
  </span>
);

export const GerenciarEquipesCftpPanel: React.FC<GerenciarEquipesCftpPanelProps> = ({
  currentUser,
  users,
  units,
  departments,
  formacaoCourses,
  selectedCourseId,
  onSelectCourseId,
  equipesProfessoresCftp,
  designacoesEquipeCftp,
  horasAulaRecords,
  aulasSessoes,
  formatCftpCourseLabel,
  getDeduplicatedCourseTurmas,
  onRefresh,
  onCancelTab,
  onRequestDeleteTeam,
  onSuccessMessage,
  onErrorMessage
}) => {
  const allUnitsInitial = storage.getAllUnits().length > 0 ? storage.getAllUnits() : units;
  const userLinkedSubjects = useMemo<TeacherSubject[]>(
    () => getUserLinkedSubjects(currentUser, allUnitsInitial),
    [currentUser, units]
  );
  const allowedSubjects = useMemo<TeacherSubject[]>(
    () => (userLinkedSubjects.length > 0 ? userLinkedSubjects : (['MEAF', 'TAP', 'DP'] as TeacherSubject[])),
    [userLinkedSubjects]
  );

  const getDefaultSubject = (): TeacherSubject => allowedSubjects[0] || 'MEAF';

  // --- Form state (Criar / Editar Equipe: um ou vários Professores 01 em datas diferentes + Turmas) ---
  interface Prof01FormSlot {
    prof01Id: string;
    prof01Nome: string;
    searchText: string;
    dataInicio: string;
    dataFim: string;
  }

  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [materia, setMateria] = useState<TeacherSubject>(getDefaultSubject);
  useEffect(() => {
    if (!allowedSubjects.includes(materia)) {
      setMateria(allowedSubjects[0] || 'MEAF');
    }
  }, [allowedSubjects, materia]);
  const [apelido, setApelido] = useState<string>('Alfa');
  const [qtdProfessores, setQtdProfessores] = useState<3 | 4>(3);
  const [prof01Slots, setProf01Slots] = useState<Prof01FormSlot[]>([
    { prof01Id: '', prof01Nome: '', searchText: '', dataInicio: '', dataFim: '' }
  ]);
  const [openProf01SlotIdx, setOpenProf01SlotIdx] = useState<number | null>(null);
  const [selectedTurmas, setSelectedTurmas] = useState<string[]>([]);
  const [formAulaConjunta, setFormAulaConjunta] = useState<boolean>(false);
  const [data1, setData1] = useState<string>('');
  const [data2, setData2] = useState<string>('');
  const [savingForm, setSavingForm] = useState<boolean>(false);
  const [cctCalendarioAulas, setCctCalendarioAulas] = useState<CctCalendarioAula[]>([]);

  useEffect(() => {
    let active = true;
    storage
      .getCctCalendarioAulas()
      .then((list) => {
        if (active && Array.isArray(list)) setCctCalendarioAulas(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [pending240Confirm, setPending240Confirm] = useState<{
    profName: string;
    hours: number;
  } | null>(null);
  const [pendingSlotWarningConfirm, setPendingSlotWarningConfirm] = useState<
    Prof01SlotConflictWarning[] | null
  >(null);
  const [pendingGlobalConflictConfirm, setPendingGlobalConflictConfirm] = useState<
    GlobalProfessorScheduleConflict[] | null
  >(null);
  const [pendingManualConflictConfirm, setPendingManualConflictConfirm] = useState<{
    team: EquipeProfessoresCursoFormacao;
    course: AcademyCourse | null;
    conflicts: GlobalProfessorScheduleConflict[];
  } | null>(null);
  const [applyingConflictId, setApplyingConflictId] = useState<string | null>(null);
  const [applyingAllConflicts, setApplyingAllConflicts] = useState<boolean>(false);

  // --- CFTP Groups state ---
  const [expandedCftpId, setExpandedCftpId] = useState<string | null>(selectedCourseId || null);
  const [groupSubjectFilter, setGroupSubjectFilter] = useState<Record<string, 'ALL' | TeacherSubject>>({});
  const [manualDrafts, setManualDrafts] = useState<
    Record<
      string,
      {
        prof02Id: string;
        prof03Id: string;
        prof04Id: string;
        qtdProfessores: 3 | 4;
      }
    >
  >({});
  const [savingTeamId, setSavingTeamId] = useState<string | null>(null);
  const [completingCftpId, setCompletingCftpId] = useState<string | null>(null);
  const [cftpWarningsMap, setCftpWarningsMap] = useState<Record<string, string[]>>({});
  const [cftpSummariesMap, setCftpSummariesMap] = useState<Record<string, ProfessorEscalaResumo[]>>({});

  // --- Professores do Interior panel state per CFTP ---
  const [openInteriorPanelCftpId, setOpenInteriorPanelCftpId] = useState<string | null>(null);
  const [selectedInteriorProfKey, setSelectedInteriorProfKey] = useState<string | null>(null); // `${cursoId}|${profId}`
  const [interiorSubjectDraft, setInteriorSubjectDraft] = useState<TeacherSubject>(() => allowedSubjects[0] || 'MEAF');
  const [interiorPeriodsDraft, setInteriorPeriodsDraft] = useState<PeriodoDisponibilidadeInterior[]>([]);
  const [interiorSearchTerm, setInteriorSearchTerm] = useState<string>('');
  const [savingInteriorProf, setSavingInteriorProf] = useState<boolean>(false);

  // --- Schedule table filters per CFTP group ---
  const [scheduleFilterEquipe, setScheduleFilterEquipe] = useState<Record<string, string>>({});
  const [scheduleFilterTurma, setScheduleFilterTurma] = useState<Record<string, string>>({});
  const [scheduleFilterMes, setScheduleFilterMes] = useState<Record<string, string>>({});
  const [scheduleOnlyMudancas, setScheduleOnlyMudancas] = useState<Record<string, boolean>>({});

  const disponibilidadesInterior = storage.getDisponibilidadesProfInteriorCftp();

  // Pools of teachers, units, departments
  const allUnits = useMemo(
    () => (storage.getAllUnits().length > 0 ? storage.getAllUnits() : units),
    [units]
  );
  const allDepts = useMemo(
    () => (storage.getAllDepartments().length > 0 ? storage.getAllDepartments() : departments),
    [departments]
  );

  const teachersPool = useMemo(() => {
    const map = new Map<string, User>();
    users.filter((u) => Boolean(u.isTeacher)).forEach((u) => map.set(u.id, u));
    storage.getProfessorUsersUnscoped().forEach((u) => map.set(u.id, u));
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [users]);

  const userById = useMemo(() => {
    const m = new Map<string, User>();
    teachersPool.forEach((u) => m.set(u.id, u));
    return m;
  }, [teachersPool]);

  const getAnnualHours = (teacher: User): number => {
    const currentYear = new Date().getFullYear();
    const sumFromRecords = horasAulaRecords
      .filter((r) => r.professorId === teacher.id && (!r.anoFolha || r.anoFolha === currentYear))
      .reduce((acc, r) => acc + Number(r.horas || 0), 0);
    return Math.max(sumFromRecords, Number(teacher.horaAulaTotal || 0));
  };

  const selectedCourse = useMemo(() => {
    if (!formacaoCourses.length) return null;
    return formacaoCourses.find((c) => c.id === selectedCourseId) || formacaoCourses[0];
  }, [formacaoCourses, selectedCourseId]);

  useEffect(() => {
    if (selectedCourse && selectedCourse.id !== selectedCourseId) {
      onSelectCourseId(selectedCourse.id);
    }
  }, [selectedCourse, selectedCourseId, onSelectCourseId]);

  const getFirstAvailableTeamName = (
    cursoId: string,
    mat: TeacherSubject,
    ignoreId?: string | null,
    extraUsed?: string
  ): string => {
    const used = new Set(
      equipesProfessoresCftp
        .filter(
          (eq) =>
            eq.cursoId === cursoId &&
            (eq.materia || '').toUpperCase().trim() === mat &&
            eq.id !== ignoreId
        )
        .map((eq) => (eq.apelidoEquipe || '').trim().toLowerCase())
    );
    if (extraUsed) used.add(extraUsed.trim().toLowerCase());
    return CFTP_TEAM_NAMES.find((n) => !used.has(n.toLowerCase())) || CFTP_TEAM_NAMES[0];
  };

  const resetFormForCourse = (
    crs: AcademyCourse | null,
    overrideMateria?: TeacherSubject,
    justSavedApelido?: string
  ) => {
    const nextMat = overrideMateria || getDefaultSubject();
    const sDate = (crs?.startDate || (crs?.dates && crs.dates[0]) || '').slice(0, 10);
    const eDate = (
      crs?.endDate ||
      (crs?.dates && crs.dates.length > 1 ? crs.dates[crs.dates.length - 1] : sDate) ||
      ''
    ).slice(0, 10);

    setEditingTeamId(null);
    setMateria(nextMat);
    setApelido(crs ? getFirstAvailableTeamName(crs.id, nextMat, null, justSavedApelido) : 'Alfa');
    setQtdProfessores(3);
    setProf01Slots([{ prof01Id: '', prof01Nome: '', searchText: '', dataInicio: sDate, dataFim: eDate }]);
    setOpenProf01SlotIdx(null);
    setSelectedTurmas([]);
    setFormAulaConjunta(false);
    setData1(sDate);
    setData2(eDate);
  };

  // Sync default apelido & dates when course changes (only if not editing)
  useEffect(() => {
    if (!selectedCourse || editingTeamId) return;
    const used = new Set(
      equipesProfessoresCftp
        .filter(
          (eq) =>
            eq.cursoId === selectedCourse.id &&
            (eq.materia || '').toUpperCase().trim() === materia
        )
        .map((eq) => (eq.apelidoEquipe || '').trim().toLowerCase())
    );
    if (used.has(apelido.trim().toLowerCase())) {
      setApelido(getFirstAvailableTeamName(selectedCourse.id, materia, null));
    }
    const sDate = (selectedCourse.startDate || (selectedCourse.dates && selectedCourse.dates[0]) || '').slice(0, 10);
    const eDate = (
      selectedCourse.endDate ||
      (selectedCourse.dates && selectedCourse.dates.length > 1 ? selectedCourse.dates[selectedCourse.dates.length - 1] : sDate) ||
      ''
    ).slice(0, 10);
    if (!data1) setData1(sDate);
    if (!data2) setData2(eDate);
    setProf01Slots((prev) => {
      if (prev.length === 1 && !prev[0].dataInicio && !prev[0].dataFim) {
        return [{ ...prev[0], dataInicio: sDate, dataFim: eDate }];
      }
      return prev;
    });
  }, [selectedCourse?.id, materia]);

  // Eligible teachers for selected subject in the Create/Edit form
  const getEligibleTeachersForSubject = (subj: TeacherSubject): User[] =>
    teachersPool.filter((u) => {
      if (!u.isTeacher) return false;
      if (!isProfessorEffectivelyActiveForSubject(u, subj, 'cftp')) return false;
      const subjs = getUserTeacherSubjects(u);
      return subjs.includes(subj) || (u.teacherSubject || '').toUpperCase().trim() === subj;
    });

  const getFilteredProf01Candidates = (searchQuery: string): User[] => {
    const base = getEligibleTeachersForSubject(materia);
    const q = normalizeSearch(searchQuery);
    return base
      .filter((u) => {
        if (!q) return true;
        const uUnit = allUnits.find((un) => un.id === u.unitId);
        const uDept = allDepts.find((dp) => dp.id === (u.departmentId || uUnit?.departmentId));
        return (
          normalizeSearch(u.name).includes(q) ||
          normalizeSearch(u.professorSigla).includes(q) ||
          normalizeSearch(u.masp).includes(q) ||
          normalizeSearch(u.professorLotacao).includes(q) ||
          normalizeTeacherLevel(u.teacherLevel).includes(q) ||
          normalizeSearch(uUnit?.name).includes(q) ||
          normalizeSearch(uDept?.name).includes(q)
        );
      })
      .sort((a, b) => {
        const aC = canTeacherLevelAssumePost(a.teacherLevel, '01') ? 0 : 1;
        const bC = canTeacherLevelAssumePost(b.teacherLevel, '01') ? 0 : 1;
        if (aC !== bC) return aC - bC;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  };

  // Display-only suffix map for overlapping CFTP modules sharing the same turma nomenclature (e.g. DL01 vs DL01A)
  const turmaDisplaySuffixMap = useMemo(
    () => buildCftpTurmaDisplaySuffixMap(formacaoCourses, storage.getTurmasCftp(), equipesProfessoresCftp),
    [formacaoCourses, equipesProfessoresCftp]
  );

  const fmtTurma = (rawTurma: string | undefined | null, cursoIdRaw?: string | null): string =>
    formatCftpTurmaDisplay(rawTurma, cursoIdRaw, { suffixMap: turmaDisplaySuffixMap });

  // Time slots defined for the selected course (e.g. 1º Horário: 08:00 às 09:40)
  const courseTimeSlots = useMemo(
    () => (selectedCourse ? extractCftpCourseTimeSlots(selectedCourse) : []),
    [selectedCourse]
  );

  const courseTimeSlotByKey = useMemo(() => {
    const map = new Map<string, { ordinalLabel: string; horario: string }>();
    courseTimeSlots.forEach((s) => {
      map.set(s.slotKey, { ordinalLabel: s.ordinalLabel, horario: s.horarioLabel });
    });
    return map;
  }, [courseTimeSlots]);

  const formatUserUnavailableCftpSlots = (
    u: User | undefined,
    subj: TeacherSubject,
    course: AcademyCourse | null | undefined
  ): string[] => {
    if (!u || !course) return [];
    const rawKeys = getProfessorHorariosIndisponiveisForCourse(u, subj, course.id);
    if (rawKeys.length === 0) return [];
    const slots = course.id === selectedCourse?.id ? courseTimeSlots : extractCftpCourseTimeSlots(course);
    const byKey = new Map<string, { ordinalLabel: string; horario: string }>();
    slots.forEach((s) => {
      byKey.set(s.slotKey, { ordinalLabel: s.ordinalLabel, horario: s.horarioLabel });
    });
    const formatted: string[] = [];
    const seen = new Set<string>();
    for (const key of rawKeys) {
      const meta = byKey.get(key);
      const label = meta
        ? `${meta.ordinalLabel} (Impossibilitado)`
        : key.startsWith('slot_')
        ? `${key.replace('slot_', '')}º Horário (Impossibilitado)`
        : `${key} (Impossibilitado)`;
      if (!seen.has(label)) {
        seen.add(label);
        formatted.push(label);
      }
    }
    return formatted;
  };

  // Available turmas for the selected course, with lesson count, completion lock & Prof 01 incompatibility
  const courseTurmasInfo = useMemo(() => {
    if (!selectedCourse) return [];
    const turmas = getDeduplicatedCourseTurmas(selectedCourse);
    const teamsOfSameCourseSubject = equipesProfessoresCftp.filter(
      (eq) =>
        eq.cursoId === selectedCourse.id &&
        (eq.materia || '').toUpperCase().trim() === materia &&
        eq.id !== editingTeamId
    );
    const activeProf01Entries = prof01Slots
      .map((s) => ({ slot: s, user: s.prof01Id ? userById.get(s.prof01Id) : undefined }))
      .filter((e): e is { slot: Prof01FormSlot; user: User } => Boolean(e.user));

    return turmas.map((turmaLabel) => {
      const tk = canonicalTurmaKey(turmaLabel);
      const lessons = extractTurmaLessonsFromCourse(selectedCourse, [turmaLabel], materia);
      const dates = lessons.map((l) => l.data).sort();
      const takenByTeam = teamsOfSameCourseSubject.find((eq) =>
        getEffectiveTeamTurmas(eq, designacoesEquipeCftp).some((t) => canonicalTurmaKey(t) === tk)
      );

      // Verifica se a turma já foi completamente preenchida em outra(s) equipe(s)
      const filledLessonKeys = new Set<string>();
      for (const eq of teamsOfSameCourseSubject) {
        const qtd = (eq.qtdProfessores || 3) >= 4 ? 4 : 3;
        for (const aula of eq.escalaAulas || []) {
          if (canonicalTurmaKey(aula.turma) !== tk) continue;
          const allRequiredFilled =
            Boolean(aula.prof01Id || aula.prof01Nome) &&
            Boolean(aula.prof02Id || aula.prof02Nome) &&
            Boolean(aula.prof03Id || aula.prof03Nome) &&
            (qtd < 4 || Boolean(aula.prof04Id || aula.prof04Nome));
          if (allRequiredFilled && aula.key) {
            filledLessonKeys.add(aula.key);
          }
        }
      }
      const filledLessonsCount = lessons.filter((l) => filledLessonKeys.has(l.key)).length;
      const isComplete = Boolean(takenByTeam && lessons.length > 0 && filledLessonsCount >= lessons.length);

      // Verifica incompatibilidade da turma com "Períodos / Horários Indisponíveis no CFTP" dos Profs 01 selecionados
      const prof01IncompatSummaries: Array<{
        profId: string;
        profSigla: string;
        profName: string;
        slotLabels: string[];
        conflictCount: number;
      }> = [];

      if (activeProf01Entries.length > 0 && lessons.length > 0) {
        const multiSlot = activeProf01Entries.length > 1;
        for (const { slot, user: p01User } of activeProf01Entries) {
          const matchedLabels = new Set<string>();
          let count = 0;
          for (const l of lessons) {
            if (multiSlot && slot.dataInicio && slot.dataFim) {
              if (l.data < slot.dataInicio || l.data > slot.dataFim) continue;
            }
            if (isProfessorUnavailableAtCftpSlot(p01User, materia, selectedCourse.id, l.slotKey)) {
              count += 1;
              const meta = courseTimeSlotByKey.get(l.slotKey);
              matchedLabels.add(meta ? meta.ordinalLabel : l.horario);
            }
          }
          if (count > 0) {
            const existing = prof01IncompatSummaries.find((x) => x.profId === p01User.id);
            if (existing) {
              existing.conflictCount += count;
              matchedLabels.forEach((lbl) => {
                if (!existing.slotLabels.includes(lbl)) existing.slotLabels.push(lbl);
              });
            } else {
              prof01IncompatSummaries.push({
                profId: p01User.id,
                profSigla: getProfessorSiglaDisplay(p01User),
                profName: p01User.name,
                slotLabels: Array.from(matchedLabels),
                conflictCount: count
              });
            }
          }
        }
      }

      return {
        turmaLabel,
        lessonCount: lessons.length,
        totalHours: lessons.length * 2,
        firstDate: dates[0] || '',
        lastDate: dates[dates.length - 1] || '',
        takenByTeam,
        filledLessonsCount,
        isComplete,
        prof01IncompatSummaries,
        hasProf01Incompat: prof01IncompatSummaries.length > 0
      };
    });
  }, [
    selectedCourse,
    materia,
    equipesProfessoresCftp,
    designacoesEquipeCftp,
    editingTeamId,
    prof01Slots,
    userById,
    courseTimeSlotByKey
  ]);

  // Conflicts between selected turmas for the team being created/edited (liberado somente quando marcada como "Aula conjunta")
  const selectedTurmasConflicts = useMemo(
    () => detectTurmaScheduleConflicts(selectedCourse, selectedTurmas, materia, formAulaConjunta),
    [selectedCourse, selectedTurmas, materia, formAulaConjunta]
  );

  // Selected turmas total lesson stats
  const selectedTurmasLessons = useMemo(
    () => extractTurmaLessonsFromCourse(selectedCourse, selectedTurmas, materia),
    [selectedCourse, selectedTurmas, materia]
  );

  const prof01SlotWarnings = useMemo(
    () =>
      detectProf01UnavailableSlotConflicts(
        selectedCourse,
        materia,
        prof01Slots,
        selectedTurmasLessons,
        userById
      ),
    [selectedCourse, materia, prof01Slots, selectedTurmasLessons, userById]
  );

  // Projeção de honorários mensais (36h) e anuais (240h) para os Professores 01 selecionados nas turmas escolhidas
  const prof01HonorariosAlerts = useMemo<HonorariosExcessAlert[]>(() => {
    if (!selectedCourse || selectedTurmasLessons.length === 0) return [];
    const validSlots = prof01Slots
      .map((s) => ({ slot: s, user: s.prof01Id ? userById.get(s.prof01Id) : undefined }))
      .filter((e): e is { slot: Prof01FormSlot; user: User } => Boolean(e.user));
    if (validSlots.length === 0) return [];

    const byProf = new Map<string, { user: User; ranges: Array<{ start: string; end: string }> }>();
    for (const { slot, user } of validSlots) {
      const entry = byProf.get(user.id) || { user, ranges: [] };
      entry.ranges.push({ start: slot.dataInicio, end: slot.dataFim });
      byProf.set(user.id, entry);
    }

    const multiProf = validSlots.length > 1;
    const members = Array.from(byProf.values()).map(({ user, ranges }) => ({
      posto: '01' as const,
      user,
      lessonFilter: multiProf
        ? (l: { data: string }) =>
            ranges.some((r) => (!r.start || l.data >= r.start) && (!r.end || l.data <= r.end))
        : undefined
    }));

    return detectTeamHonorariosExcessWarnings({
      course: selectedCourse,
      materia,
      lessons: selectedTurmasLessons,
      members,
      allSystemTeams: equipesProfessoresCftp,
      excludeTeamIds: editingTeamId ? [editingTeamId] : [],
      teachersPool,
      horasAulaRecords,
      aulasSessoes,
      cctCalendarioAulas,
      isAulaConjunta: formAulaConjunta
    });
  }, [
    selectedCourse,
    materia,
    prof01Slots,
    selectedTurmasLessons,
    userById,
    equipesProfessoresCftp,
    editingTeamId,
    teachersPool,
    horasAulaRecords,
    aulasSessoes,
    cctCalendarioAulas,
    formAulaConjunta
  ]);

  // --- DETECÇÃO GLOBAL INCISIVA DE CONFLITOS DE DOCENTES (MESMO CFTP, OUTRA MATÉRIA, OUTROS CFTPs E CCT) ---
  const allSavedGlobalConflicts = useMemo<GlobalProfessorScheduleConflict[]>(() => {
    if (equipesProfessoresCftp.length === 0) return [];
    return detectGlobalProfessorScheduleConflicts({
      courses: formacaoCourses,
      allSystemTeams: equipesProfessoresCftp,
      designacoes: designacoesEquipeCftp,
      teachersPool,
      horasAulaRecords,
      aulasSessoes,
      interiorAvailabilities: disponibilidadesInterior,
      cctCalendarioAulas,
      preferredCursoId: selectedCourseId,
      formatCourseLabel: formatCftpCourseLabel
    });
  }, [
    formacaoCourses,
    equipesProfessoresCftp,
    designacoesEquipeCftp,
    teachersPool,
    horasAulaRecords,
    aulasSessoes,
    disponibilidadesInterior,
    cctCalendarioAulas,
    selectedCourseId,
    formatCftpCourseLabel
  ]);

  // Exibe todos os conflitos globais em que pelo menos uma das aulas pertence a uma matéria vinculada ao usuário
  const visibleSavedGlobalConflicts = useMemo<GlobalProfessorScheduleConflict[]>(() => {
    if (allowedSubjects.length === 0) return allSavedGlobalConflicts;
    const allowedSet = new Set<string>(allowedSubjects);
    return allSavedGlobalConflicts.filter(
      (c) => allowedSet.has(c.aulaA.materia.toUpperCase()) || allowedSet.has(c.aulaB.materia.toUpperCase())
    );
  }, [allSavedGlobalConflicts, allowedSubjects]);

  const conflictsByCourseId = useMemo(() => {
    const map = new Map<string, GlobalProfessorScheduleConflict[]>();
    for (const c of visibleSavedGlobalConflicts) {
      const ids = new Set<string>();
      if (c.aulaA.sourceType === 'CFTP') ids.add(c.aulaA.cursoId);
      if (c.aulaB.sourceType === 'CFTP') ids.add(c.aulaB.cursoId);
      for (const cid of ids) {
        const list = map.get(cid);
        if (list) list.push(c);
        else map.set(cid, [c]);
      }
    }
    return map;
  }, [visibleSavedGlobalConflicts]);

  const conflictIndexByTeamLesson = useMemo(() => {
    const map = new Map<string, GlobalProfessorScheduleConflict[]>();
    const addSide = (side: GlobalProfessorScheduleConflict['aulaA'], conflict: GlobalProfessorScheduleConflict) => {
      if (side.sourceType !== 'CFTP' || !side.equipeId) return;
      const k = `${side.equipeId}|${side.data}|${side.slotKey}|${canonicalTurmaKey(side.turma)}`;
      const list = map.get(k);
      if (list) list.push(conflict);
      else map.set(k, [conflict]);
    };
    for (const c of visibleSavedGlobalConflicts) {
      addSide(c.aulaA, c);
      addSide(c.aulaB, c);
    }
    return map;
  }, [visibleSavedGlobalConflicts]);

  // Verificação EM TEMPO REAL de conflitos globais ao selecionar Professor 01 + Turmas no formulário (antes de salvar!)
  const formPreviewGlobalConflicts = useMemo<GlobalProfessorScheduleConflict[]>(() => {
    if (!selectedCourse || selectedTurmas.length === 0) return [];
    const filledSlots = prof01Slots.filter((s) => s.prof01Id && s.prof01Nome.trim());
    if (filledSlots.length === 0) return [];

    const existingTeam = editingTeamId
      ? equipesProfessoresCftp.find((eq) => eq.id === editingTeamId)
      : undefined;

    const draftId = editingTeamId || '__draft_new_cftp_team__';
    const sortedPeriodosProf01: PeriodoProf01EquipeCftp[] = filledSlots
      .map((s) => {
        const u = userById.get(s.prof01Id);
        return {
          prof01Id: s.prof01Id,
          prof01Nome: u?.name || s.prof01Nome,
          prof01Sigla: getProfessorSiglaDisplay(u, s.prof01Nome),
          dataInicio: s.dataInicio || data1,
          dataFim: s.dataFim || data2
        };
      })
      .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio) || a.dataFim.localeCompare(b.dataFim));

    const firstP01 = sortedPeriodosProf01[0];
    const draftTeam: EquipeProfessoresCursoFormacao = {
      id: draftId,
      cursoId: selectedCourse.id,
      materia,
      cftp: formatCftpCourseLabel(selectedCourse),
      apelidoEquipe: apelido || 'Nova Equipe',
      equipe01: firstP01?.prof01Nome,
      equipe01Id: firstP01?.prof01Id,
      equipe02: existingTeam?.equipe02,
      equipe02Id: existingTeam?.equipe02Id,
      equipe03: existingTeam?.equipe03,
      equipe03Id: existingTeam?.equipe03Id,
      equipe04: qtdProfessores >= 4 ? existingTeam?.equipe04 : undefined,
      equipe04Id: qtdProfessores >= 4 ? existingTeam?.equipe04Id : undefined,
      data1: data1 || firstP01?.dataInicio || '',
      data2: data2 || firstP01?.dataFim || '',
      turmas: selectedTurmas,
      qtdProfessores,
      periodosProf01: sortedPeriodosProf01,
      aulaConjunta: formAulaConjunta,
      createdAt: existingTeam?.createdAt || new Date().toISOString()
    };

    let draftSchedule = buildManualTeamSchedule(
      draftTeam,
      selectedCourse,
      teachersPool,
      designacoesEquipeCftp
    );
    if (existingTeam && Array.isArray(existingTeam.escalaAulas) && existingTeam.escalaAulas.length > 0) {
      const prevMap = new Map<string, EscalaAulaEquipeCftp>();
      existingTeam.escalaAulas.forEach((a) => prevMap.set(a.key, a));
      draftSchedule = draftSchedule.map((newAula) => {
        const old = prevMap.get(newAula.key);
        if (!old) return newAula;
        return {
          ...newAula,
          prof02Id: old.prof02Id || newAula.prof02Id,
          prof02Nome: old.prof02Nome || newAula.prof02Nome,
          prof02Sigla: old.prof02Sigla || newAula.prof02Sigla,
          prof03Id: old.prof03Id || newAula.prof03Id,
          prof03Nome: old.prof03Nome || newAula.prof03Nome,
          prof03Sigla: old.prof03Sigla || newAula.prof03Sigla,
          prof04Id: qtdProfessores >= 4 ? (old.prof04Id || newAula.prof04Id) : undefined,
          prof04Nome: qtdProfessores >= 4 ? (old.prof04Nome || newAula.prof04Nome) : undefined,
          prof04Sigla: qtdProfessores >= 4 ? (old.prof04Sigla || newAula.prof04Sigla) : undefined
        };
      });
    }
    draftTeam.escalaAulas = draftSchedule;

    const allWithDraft = detectGlobalProfessorScheduleConflicts({
      courses: formacaoCourses,
      allSystemTeams: equipesProfessoresCftp,
      designacoes: designacoesEquipeCftp,
      teachersPool,
      horasAulaRecords,
      aulasSessoes,
      interiorAvailabilities: disponibilidadesInterior,
      cctCalendarioAulas,
      draftTeamsOverride: [draftTeam],
      preferredCursoId: selectedCourse.id,
      formatCourseLabel: formatCftpCourseLabel
    });

    return allWithDraft.filter(
      (c) => c.aulaA.equipeId === draftId || c.aulaB.equipeId === draftId
    );
  }, [
    selectedCourse,
    selectedTurmas,
    prof01Slots,
    editingTeamId,
    equipesProfessoresCftp,
    userById,
    data1,
    data2,
    materia,
    apelido,
    qtdProfessores,
    formAulaConjunta,
    teachersPool,
    designacoesEquipeCftp,
    formacaoCourses,
    horasAulaRecords,
    aulasSessoes,
    disponibilidadesInterior,
    cctCalendarioAulas,
    formatCftpCourseLabel
  ]);

  const handleApplyConflictSuggestion = async (
    conflict: GlobalProfessorScheduleConflict,
    overrideSub?: GlobalConflictSubstituteOption
  ) => {
    const sub = overrideSub || conflict.suggestion.substituto;
    const target = conflict.suggestion.turmaAlterada;
    if (!sub || !target.equipeId) return;

    const targetTeam = equipesProfessoresCftp.find((eq) => eq.id === target.equipeId);
    if (!targetTeam) {
      onErrorMessage('Equipe da turma a ser alterada não foi encontrada para aplicar a substituição.');
      return;
    }
    const targetCourse = formacaoCourses.find((c) => c.id === targetTeam.cursoId) || null;
    const updatedTeam = applyConflictSuggestionToTeam({
      team: targetTeam,
      course: targetCourse,
      conflict,
      teachersPool,
      designacoes: designacoesEquipeCftp,
      overrideSubstitute: sub
    });

    if (!updatedTeam) {
      onErrorMessage('Não foi possível localizar a aula exata na escala da equipe para aplicar a substituição.');
      return;
    }

    onErrorMessage('');
    onSuccessMessage('');
    setApplyingConflictId(conflict.id);
    try {
      const res = await storage.saveEquipeProfessoresCftp({
        id: updatedTeam.id,
        cursoId: updatedTeam.cursoId,
        materia: updatedTeam.materia,
        cftp: updatedTeam.cftp,
        apelidoEquipe: updatedTeam.apelidoEquipe,
        equipe01: updatedTeam.equipe01,
        equipe01Id: updatedTeam.equipe01Id,
        equipe02: updatedTeam.equipe02,
        equipe02Id: updatedTeam.equipe02Id,
        equipe03: updatedTeam.equipe03,
        equipe03Id: updatedTeam.equipe03Id,
        equipe04: updatedTeam.equipe04,
        equipe04Id: updatedTeam.equipe04Id,
        data1: updatedTeam.data1,
        data2: updatedTeam.data2,
        turmas: updatedTeam.turmas || getEffectiveTeamTurmas(updatedTeam, designacoesEquipeCftp),
        qtdProfessores: updatedTeam.qtdProfessores || 3,
        periodosProf01: updatedTeam.periodosProf01,
        aulaConjunta: Boolean(updatedTeam.aulaConjunta),
        aulaConjuntaSlots: updatedTeam.aulaConjuntaSlots,
        aulaConjuntaMarcadoPorId: updatedTeam.aulaConjuntaMarcadoPorId,
        aulaConjuntaMarcadoPorNome: updatedTeam.aulaConjuntaMarcadoPorNome,
        escalaAulas: updatedTeam.escalaAulas || []
      });
      if (!res.success) {
        throw new Error(res.error || 'Erro ao aplicar substituição sugerida.');
      }
      onSuccessMessage(
        `Conflito resolvido! Na Turma ${target.turma} (${target.cursoNome} • ${target.materia} • Posto P${target.posto}, ${formatBrDate(target.data)} ${target.horario}), ${conflict.professorNome} [${conflict.professorSigla}] foi substituído por ${sub.professorNome} [${sub.professorSigla}].`
      );
      onRefresh();
    } catch (err: any) {
      onErrorMessage(err?.message || 'Erro ao aplicar substituição sugerida.');
    } finally {
      setApplyingConflictId(null);
    }
  };

  const handleApplyAllConflictSuggestions = async (conflictsToApply: GlobalProfessorScheduleConflict[]) => {
    const applicable = conflictsToApply.filter((c) => c.suggestion.canAutoApply && c.suggestion.substituto);
    if (applicable.length === 0) return;

    onErrorMessage('');
    onSuccessMessage('');
    setApplyingAllConflicts(true);

    try {
      const workingById = new Map<string, EquipeProfessoresCursoFormacao>();
      equipesProfessoresCftp.forEach((eq) => workingById.set(eq.id, eq));

      const touchedTeamIds = new Set<string>();
      let appliedCount = 0;

      for (const conflict of applicable) {
        const targetTeamId = conflict.suggestion.turmaAlterada.equipeId;
        if (!targetTeamId) continue;
        const currentTeam = workingById.get(targetTeamId);
        if (!currentTeam) continue;
        const targetCourse = formacaoCourses.find((c) => c.id === currentTeam.cursoId) || null;
        const nextTeam = applyConflictSuggestionToTeam({
          team: currentTeam,
          course: targetCourse,
          conflict,
          teachersPool,
          designacoes: designacoesEquipeCftp
        });
        if (nextTeam) {
          workingById.set(targetTeamId, nextTeam);
          touchedTeamIds.add(targetTeamId);
          appliedCount += 1;
        }
      }

      for (const tid of touchedTeamIds) {
        const upd = workingById.get(tid);
        if (!upd) continue;
        const res = await storage.saveEquipeProfessoresCftp({
          id: upd.id,
          cursoId: upd.cursoId,
          materia: upd.materia,
          cftp: upd.cftp,
          apelidoEquipe: upd.apelidoEquipe,
          equipe01: upd.equipe01,
          equipe01Id: upd.equipe01Id,
          equipe02: upd.equipe02,
          equipe02Id: upd.equipe02Id,
          equipe03: upd.equipe03,
          equipe03Id: upd.equipe03Id,
          equipe04: upd.equipe04,
          equipe04Id: upd.equipe04Id,
          data1: upd.data1,
          data2: upd.data2,
          turmas: upd.turmas || getEffectiveTeamTurmas(upd, designacoesEquipeCftp),
          qtdProfessores: upd.qtdProfessores || 3,
          periodosProf01: upd.periodosProf01,
          aulaConjunta: Boolean(upd.aulaConjunta),
          aulaConjuntaSlots: upd.aulaConjuntaSlots,
          aulaConjuntaMarcadoPorId: upd.aulaConjuntaMarcadoPorId,
          aulaConjuntaMarcadoPorNome: upd.aulaConjuntaMarcadoPorNome,
          escalaAulas: upd.escalaAulas || []
        });
        if (!res.success) {
          throw new Error(res.error || `Erro ao salvar equipe ${upd.apelidoEquipe}.`);
        }
      }

      onSuccessMessage(
        `${appliedCount} substituição(ões) aplicada(s) automaticamente em ${touchedTeamIds.size} equipe(s) para eliminar conflitos globais de docentes!`
      );
      onRefresh();
    } catch (err: any) {
      onErrorMessage(err?.message || 'Erro ao aplicar todas as substituições sugeridas.');
    } finally {
      setApplyingAllConflicts(false);
    }
  };

  // Compute Prof 01 date coverage & overlaps (same coverage logic as team assignment)
  const prof01CoverageStatus = useMemo(() => {
    const validSlots = prof01Slots.filter((s) => s.prof01Nome.trim() && s.dataInicio && s.dataFim);
    const sorted = [...validSlots].sort(
      (a, b) => a.dataInicio.localeCompare(b.dataInicio) || a.dataFim.localeCompare(b.dataFim)
    );
    const overlaps: string[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      if (cur.dataInicio <= prev.dataFim) {
        overlaps.push(
          `${prev.prof01Nome} (${formatBrDate(prev.dataInicio)}–${formatBrDate(prev.dataFim)}) sobrepõe ${cur.prof01Nome} (${formatBrDate(cur.dataInicio)}–${formatBrDate(cur.dataFim)})`
        );
      }
    }
    const lessonDates = Array.from(new Set(selectedTurmasLessons.map((l) => l.data))).sort();
    const uncoveredDates = lessonDates.filter(
      (d) => !sorted.some((s) => d >= s.dataInicio && d <= s.dataFim)
    );
    const lastLessonDate = lessonDates[lessonDates.length - 1] || data2;
    const maxEnd = sorted.reduce((acc, s) => (s.dataFim > acc ? s.dataFim : acc), '');
    const remainingStart = (() => {
      if (!maxEnd) return lessonDates[0] || data1;
      const nextLesson = lessonDates.find((d) => d > maxEnd);
      if (nextLesson) return nextLesson;
      const plus1 = addDaysToIsoDate(maxEnd, 1);
      return lastLessonDate && plus1 > lastLessonDate ? lastLessonDate : plus1;
    })();
    return {
      overlaps,
      uncoveredDates,
      totalLessonDates: lessonDates.length,
      coveredLessonDates: lessonDates.length - uncoveredDates.length,
      isComplete: lessonDates.length > 0 && uncoveredDates.length === 0 && overlaps.length === 0,
      suggestedNextStart: remainingStart,
      suggestedNextEnd: lastLessonDate || data2
    };
  }, [prof01Slots, selectedTurmasLessons, data1, data2]);

  const handleAddProf01Slot = () => {
    const validEnds = prof01Slots.map((s) => s.dataFim).filter(Boolean).sort();
    const maxEnd = validEnds[validEnds.length - 1] || '';
    const lessonDates = Array.from(new Set(selectedTurmasLessons.map((l) => l.data))).sort();
    const lastDate = lessonDates[lessonDates.length - 1] || data2 || maxEnd;

    let nextStart = lessonDates[0] || data1;
    if (maxEnd) {
      const nextScheduled = lessonDates.find((d) => d > maxEnd);
      if (nextScheduled) {
        nextStart = nextScheduled;
      } else {
        const nextDay = addDaysToIsoDate(maxEnd, 1);
        nextStart = lastDate && nextDay > lastDate ? lastDate : nextDay;
      }
    }
    const nextEnd = lastDate && lastDate >= nextStart ? lastDate : nextStart;

    setProf01Slots((prev) => [
      ...prev,
      { prof01Id: '', prof01Nome: '', searchText: '', dataInicio: nextStart, dataFim: nextEnd }
    ]);
  };

  const handleRemoveProf01Slot = (idx: number) => {
    setProf01Slots((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    setOpenProf01SlotIdx(null);
  };

  const handleUpdateProf01Slot = (idx: number, patch: Partial<Prof01FormSlot>) => {
    setProf01Slots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  // Auto-update data1 & data2 (and single Prof 01 slot range) whenever selectedTurmas changes
  const handleToggleTurma = (turmaLabel: string) => {
    const tk = canonicalTurmaKey(turmaLabel);
    const alreadySelected = selectedTurmas.some((t) => canonicalTurmaKey(t) === tk);
    const info = courseTurmasInfo.find((i) => canonicalTurmaKey(i.turmaLabel) === tk);
    if (!alreadySelected && info?.isComplete) {
      return;
    }
    setSelectedTurmas((prev) => {
      const exists = prev.some((t) => canonicalTurmaKey(t) === tk);
      const next = exists
        ? prev.filter((t) => canonicalTurmaKey(t) !== tk)
        : [...prev, turmaLabel];

      const lessons = extractTurmaLessonsFromCourse(selectedCourse, next, materia);
      let nextStart = data1;
      let nextEnd = data2;
      if (lessons.length > 0) {
        const sortedDates = lessons.map((l) => l.data).sort();
        nextStart = sortedDates[0];
        nextEnd = sortedDates[sortedDates.length - 1];
      } else if (selectedCourse) {
        nextStart = (selectedCourse.startDate || '').slice(0, 10);
        nextEnd = (selectedCourse.endDate || nextStart || '').slice(0, 10);
      }
      setData1(nextStart);
      setData2(nextEnd);
      setProf01Slots((curSlots) => {
        if (curSlots.length === 1) {
          return [{ ...curSlots[0], dataInicio: nextStart, dataFim: nextEnd }];
        }
        return curSlots;
      });
      return next;
    });
  };

  const executeSaveForm = async () => {
    if (!selectedCourse) return;
    setSavingForm(true);
    try {
      const existingTeam = editingTeamId
        ? equipesProfessoresCftp.find((eq) => eq.id === editingTeamId)
        : undefined;

      const sortedPeriodosProf01: PeriodoProf01EquipeCftp[] = prof01Slots
        .filter((s) => s.prof01Id && s.prof01Nome.trim() && s.dataInicio && s.dataFim)
        .map((s) => {
          const uObj = userById.get(s.prof01Id);
          return {
            prof01Id: s.prof01Id,
            prof01Nome: uObj?.name || s.prof01Nome.trim(),
            prof01Sigla: getProfessorSiglaDisplay(uObj, s.prof01Nome),
            dataInicio: s.dataInicio,
            dataFim: s.dataFim
          };
        })
        .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio) || a.dataFim.localeCompare(b.dataFim));

      const firstP01 = sortedPeriodosProf01[0];
      const overallStart =
        sortedPeriodosProf01[0]?.dataInicio && sortedPeriodosProf01[0].dataInicio < data1
          ? sortedPeriodosProf01[0].dataInicio
          : data1 || sortedPeriodosProf01[0]?.dataInicio || '';
      const maxSlotEnd = sortedPeriodosProf01.reduce(
        (acc, p) => (p.dataFim > acc ? p.dataFim : acc),
        data2 || ''
      );

      const cftpLabel = formatCftpCourseLabel(selectedCourse);
      const teamDraft: EquipeProfessoresCursoFormacao = {
        id: editingTeamId || '',
        cursoId: selectedCourse.id,
        materia,
        cftp: cftpLabel,
        apelidoEquipe: apelido,
        equipe01: firstP01?.prof01Nome || undefined,
        equipe01Id: firstP01?.prof01Id || undefined,
        equipe02: existingTeam?.equipe02,
        equipe02Id: existingTeam?.equipe02Id,
        equipe03: existingTeam?.equipe03,
        equipe03Id: existingTeam?.equipe03Id,
        equipe04: qtdProfessores >= 4 ? existingTeam?.equipe04 : undefined,
        equipe04Id: qtdProfessores >= 4 ? existingTeam?.equipe04Id : undefined,
        data1: overallStart,
        data2: maxSlotEnd,
        turmas: selectedTurmas,
        qtdProfessores,
        periodosProf01: sortedPeriodosProf01,
        aulaConjunta: formAulaConjunta,
        aulaConjuntaMarcadoPorId: formAulaConjunta
          ? existingTeam?.aulaConjuntaMarcadoPorId || currentUser.id
          : undefined,
        aulaConjuntaMarcadoPorNome: formAulaConjunta
          ? existingTeam?.aulaConjuntaMarcadoPorNome || currentUser.name
          : undefined,
        createdAt: existingTeam?.createdAt || new Date().toISOString()
      };

      // Build schedule using multi-Prof-01 date ranges, preserving any existing Prof 02/03/04 per-lesson assignments when editing
      let schedule = buildManualTeamSchedule(
        teamDraft,
        selectedCourse,
        teachersPool,
        designacoesEquipeCftp
      );
      if (existingTeam && Array.isArray(existingTeam.escalaAulas) && existingTeam.escalaAulas.length > 0) {
        const prevMap = new Map<string, EscalaAulaEquipeCftp>();
        existingTeam.escalaAulas.forEach((a) => prevMap.set(a.key, a));
        schedule = schedule.map((newAula) => {
          const old = prevMap.get(newAula.key);
          if (!old) return newAula;
          const keptMudancas = [
            ...(newAula.mudancas || []),
            ...(old.mudancas || []).filter((m) => m.posto !== '01')
          ];
          return {
            ...newAula,
            prof02Id: old.prof02Id || newAula.prof02Id,
            prof02Nome: old.prof02Nome || newAula.prof02Nome,
            prof02Sigla: old.prof02Sigla || newAula.prof02Sigla,
            prof03Id: old.prof03Id || newAula.prof03Id,
            prof03Nome: old.prof03Nome || newAula.prof03Nome,
            prof03Sigla: old.prof03Sigla || newAula.prof03Sigla,
            prof04Id: qtdProfessores >= 4 ? (old.prof04Id || newAula.prof04Id) : undefined,
            prof04Nome: qtdProfessores >= 4 ? (old.prof04Nome || newAula.prof04Nome) : undefined,
            prof04Sigla: qtdProfessores >= 4 ? (old.prof04Sigla || newAula.prof04Sigla) : undefined,
            aulaConjunta: formAulaConjunta ? true : undefined,
            aulaConjuntaGrupo: formAulaConjunta ? newAula.aulaConjuntaGrupo : undefined,
            mudancas: keptMudancas
          };
        });
      }

      const res = await storage.saveEquipeProfessoresCftp({
        id: editingTeamId || undefined,
        cursoId: selectedCourse.id,
        materia,
        cftp: cftpLabel,
        apelidoEquipe: apelido,
        equipe01: teamDraft.equipe01,
        equipe01Id: teamDraft.equipe01Id,
        equipe02: teamDraft.equipe02,
        equipe02Id: teamDraft.equipe02Id,
        equipe03: teamDraft.equipe03,
        equipe03Id: teamDraft.equipe03Id,
        equipe04: teamDraft.equipe04,
        equipe04Id: teamDraft.equipe04Id,
        data1: overallStart,
        data2: maxSlotEnd,
        turmas: selectedTurmas,
        qtdProfessores,
        periodosProf01: sortedPeriodosProf01,
        aulaConjunta: formAulaConjunta,
        aulaConjuntaMarcadoPorId: teamDraft.aulaConjuntaMarcadoPorId,
        aulaConjuntaMarcadoPorNome: teamDraft.aulaConjuntaMarcadoPorNome,
        escalaAulas: schedule
      });

      if (!res.success) {
        throw new Error(res.error || 'Erro ao salvar equipe.');
      }

      setPending240Confirm(null);
      setPendingSlotWarningConfirm(null);
      setPendingGlobalConflictConfirm(null);
      setExpandedCftpId(selectedCourse.id);
      const prof01Summary =
        sortedPeriodosProf01.length > 1
          ? `${sortedPeriodosProf01.length} Professores 01 em datas distintas`
          : `Professor 01 (${firstP01?.prof01Nome || ''})`;
      onSuccessMessage(
        editingTeamId
          ? `Equipe "${apelido}" (${materia}) atualizada com ${prof01Summary} e ${selectedTurmas.length} turma(s)!`
          : `Equipe "${apelido}" (${materia}) criada com ${prof01Summary} e ${selectedTurmas.length} turma(s)! Abra o grupo do CFTP abaixo para definir os professores 02, 03${qtdProfessores >= 4 ? ' e 04' : ''} ou clique em "Completar equipes".`
      );
      resetFormForCourse(selectedCourse, materia, apelido);
      onRefresh();
    } catch (err: any) {
      onErrorMessage(err.message || 'Erro ao salvar equipe.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    onErrorMessage('');
    onSuccessMessage('');

    if (!selectedCourse) {
      onErrorMessage('Selecione um CFTP antes de criar a equipe.');
      return;
    }
    const filledSlots = prof01Slots.filter((s) => s.prof01Id && s.prof01Nome.trim());
    if (filledSlots.length === 0) {
      onErrorMessage('Selecione pelo menos 1 Professor 01 para criar a equipe.');
      return;
    }
    for (let i = 0; i < prof01Slots.length; i++) {
      const s = prof01Slots[i];
      if (!s.prof01Id || !s.prof01Nome.trim()) {
        onErrorMessage(`Selecione o Professor 01 da linha #${i + 1} ou remova a linha em branco.`);
        return;
      }
      if (!s.dataInicio || !s.dataFim) {
        onErrorMessage(`Informe as datas de início e fim para o Professor 01 ${s.prof01Nome}.`);
        return;
      }
      if (s.dataFim < s.dataInicio) {
        onErrorMessage(`A data final do Professor 01 ${s.prof01Nome} deve ser igual ou posterior à data inicial.`);
        return;
      }
    }
    if (prof01CoverageStatus.overlaps.length > 0) {
      onErrorMessage(`Conflito de datas entre Professores 01 na mesma equipe: ${prof01CoverageStatus.overlaps[0]}`);
      return;
    }
    if (selectedTurmas.length === 0) {
      onErrorMessage('Selecione pelo menos 1 turma do horário do CFTP para esta equipe.');
      return;
    }
    if (!data1 || !data2) {
      onErrorMessage('Informe o período (início e fim) da equipe.');
      return;
    }
    if (data2 < data1) {
      onErrorMessage('A data final da equipe deve ser igual ou posterior à data inicial.');
      return;
    }

    const dup = equipesProfessoresCftp.find(
      (eq) =>
        eq.cursoId === selectedCourse.id &&
        (eq.materia || '').toUpperCase().trim() === materia &&
        (eq.apelidoEquipe || '').trim().toLowerCase() === apelido.trim().toLowerCase() &&
        eq.id !== editingTeamId
    );
    if (dup) {
      onErrorMessage(`Já existe uma equipe "${apelido}" para ${materia} neste CFTP.`);
      return;
    }

    const formAnnualLimit = getCftpAnnualHourLimit(selectedCourse?.startDate || new Date().getFullYear());
    for (const s of filledSlots) {
      const p01User = userById.get(s.prof01Id);
      if (p01User) {
        const hrs = getAnnualHours(p01User);
        if (hrs >= formAnnualLimit) {
          setPending240Confirm({ profName: p01User.name, hours: hrs });
          return;
        }
      }
    }

    if (formPreviewGlobalConflicts.length > 0) {
      setPendingGlobalConflictConfirm(formPreviewGlobalConflicts);
      return;
    }

    if (prof01SlotWarnings.length > 0) {
      setPendingSlotWarningConfirm(prof01SlotWarnings);
      return;
    }

    await executeSaveForm();
  };

  const handleStartEditTeam = (team: EquipeProfessoresCursoFormacao) => {
    onSelectCourseId(team.cursoId);
    setEditingTeamId(team.id);
    setMateria(team.materia);
    setApelido(team.apelidoEquipe);
    setQtdProfessores((team.qtdProfessores || 3) >= 4 ? 4 : 3);
    const periodos = getEffectiveTeamPeriodosProf01(team, userById);
    if (periodos.length > 0) {
      setProf01Slots(
        periodos.map((p) => ({
          prof01Id: p.prof01Id || '',
          prof01Nome: p.prof01Nome || '',
          searchText: p.prof01Nome || '',
          dataInicio: p.dataInicio || (team.data1 || '').slice(0, 10),
          dataFim: p.dataFim || (team.data2 || '').slice(0, 10)
        }))
      );
    } else {
      setProf01Slots([
        {
          prof01Id: team.equipe01Id || '',
          prof01Nome: team.equipe01 || '',
          searchText: team.equipe01 || '',
          dataInicio: (team.data1 || '').slice(0, 10),
          dataFim: (team.data2 || '').slice(0, 10)
        }
      ]);
    }
    setOpenProf01SlotIdx(null);
    setSelectedTurmas(getEffectiveTeamTurmas(team, designacoesEquipeCftp));
    setFormAulaConjunta(Boolean(team.aulaConjunta));
    setData1((team.data1 || '').slice(0, 10));
    setData2((team.data2 || '').slice(0, 10));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // --- CFTP Groups computation ---
  const cftpGroups = useMemo(() => {
    const byCourse = new Map<string, EquipeProfessoresCursoFormacao[]>();
    for (const eq of equipesProfessoresCftp) {
      const eqMat = String(eq.materia || '').toUpperCase().trim() as TeacherSubject;
      if (allowedSubjects.length > 0 && !allowedSubjects.includes(eqMat)) continue;
      const list = byCourse.get(eq.cursoId) || [];
      list.push(eq);
      byCourse.set(eq.cursoId, list);
    }

    // Include every course that has at least 1 team, sorted newest first
    const groups: Array<{
      cursoId: string;
      course: AcademyCourse | null;
      label: string;
      teams: EquipeProfessoresCursoFormacao[];
    }> = [];

    for (const [cursoId, teams] of byCourse.entries()) {
      const course = formacaoCourses.find((c) => c.id === cursoId) || null;
      const label = course ? formatCftpCourseLabel(course) : teams[0]?.cftp || 'CFTP';
      const sortedTeams = [...teams].sort(
        (a, b) =>
          a.materia.localeCompare(b.materia, 'pt-BR') ||
          a.apelidoEquipe.localeCompare(b.apelidoEquipe, 'pt-BR')
      );
      groups.push({ cursoId, course, label, teams: sortedTeams });
    }

    return groups.sort((a, b) => {
      const ad = (a.course?.startDate || '').slice(0, 10);
      const bd = (b.course?.startDate || '').slice(0, 10);
      return bd.localeCompare(ad) || a.label.localeCompare(b.label, 'pt-BR');
    });
  }, [equipesProfessoresCftp, formacaoCourses, formatCftpCourseLabel, allowedSubjects]);

  // Get/set draft for manual selection of Prof 02, 03, 04
  const getTeamDraft = (team: EquipeProfessoresCursoFormacao) => {
    const existing = manualDrafts[team.id];
    if (existing) return existing;
    return {
      prof02Id: team.equipe02Id || '',
      prof03Id: team.equipe03Id || '',
      prof04Id: team.equipe04Id || '',
      qtdProfessores: ((team.qtdProfessores || 3) >= 4 || Boolean(team.equipe04Id || team.equipe04)
        ? 4
        : 3) as 3 | 4
    };
  };

  const updateTeamDraft = (
    team: EquipeProfessoresCursoFormacao,
    patch: Partial<{ prof02Id: string; prof03Id: string; prof04Id: string; qtdProfessores: 3 | 4 }>
  ) => {
    const current = getTeamDraft(team);
    setManualDrafts((prev) => ({
      ...prev,
      [team.id]: { ...current, ...patch }
    }));
  };

  const handleSaveManualTeamMembers = async (
    team: EquipeProfessoresCursoFormacao,
    course: AcademyCourse | null,
    bypassConflictConfirm = false
  ) => {
    onErrorMessage('');
    onSuccessMessage('');
    const draft = getTeamDraft(team);
    const chosenIds = [
      team.equipe01Id,
      draft.prof02Id,
      draft.prof03Id,
      draft.qtdProfessores >= 4 ? draft.prof04Id : ''
    ].filter(Boolean);

    if (new Set(chosenIds).size !== chosenIds.length) {
      onErrorMessage('Não é permitido selecionar o mesmo professor em dois postos da mesma equipe.');
      return;
    }

    const p02 = draft.prof02Id ? userById.get(draft.prof02Id) : undefined;
    const p03 = draft.prof03Id ? userById.get(draft.prof03Id) : undefined;
    const p04 = draft.qtdProfessores >= 4 && draft.prof04Id ? userById.get(draft.prof04Id) : undefined;
    const turmas = getEffectiveTeamTurmas(team, designacoesEquipeCftp);

    const updatedTeamObj: EquipeProfessoresCursoFormacao = {
      ...team,
      turmas,
      qtdProfessores: draft.qtdProfessores,
      equipe02Id: p02?.id || undefined,
      equipe02: p02?.name || undefined,
      equipe03Id: p03?.id || undefined,
      equipe03: p03?.name || undefined,
      equipe04Id: draft.qtdProfessores >= 4 ? p04?.id || undefined : undefined,
      equipe04: draft.qtdProfessores >= 4 ? p04?.name || undefined : undefined
    };

    const schedule = buildManualTeamSchedule(
      updatedTeamObj,
      course,
      teachersPool,
      designacoesEquipeCftp
    );

    if (!bypassConflictConfirm && schedule.length > 0) {
      const draftWithSchedule: EquipeProfessoresCursoFormacao = {
        ...updatedTeamObj,
        escalaAulas: schedule
      };
      const manualConflicts = detectGlobalProfessorScheduleConflicts({
        courses: formacaoCourses,
        allSystemTeams: equipesProfessoresCftp,
        designacoes: designacoesEquipeCftp,
        teachersPool,
        horasAulaRecords,
        aulasSessoes,
        interiorAvailabilities: disponibilidadesInterior,
        cctCalendarioAulas,
        draftTeamsOverride: [draftWithSchedule],
        preferredCursoId: team.cursoId,
        formatCourseLabel: formatCftpCourseLabel
      }).filter((c) => c.aulaA.equipeId === team.id || c.aulaB.equipeId === team.id);

      if (manualConflicts.length > 0) {
        setPendingManualConflictConfirm({ team, course, conflicts: manualConflicts });
        return;
      }
    }

    setPendingManualConflictConfirm(null);
    setSavingTeamId(team.id);
    try {
      const res = await storage.saveEquipeProfessoresCftp({
        id: team.id,
        cursoId: team.cursoId,
        materia: team.materia,
        cftp: team.cftp,
        apelidoEquipe: team.apelidoEquipe,
        equipe01: updatedTeamObj.equipe01,
        equipe01Id: updatedTeamObj.equipe01Id,
        equipe02: updatedTeamObj.equipe02,
        equipe02Id: updatedTeamObj.equipe02Id,
        equipe03: updatedTeamObj.equipe03,
        equipe03Id: updatedTeamObj.equipe03Id,
        equipe04: updatedTeamObj.equipe04,
        equipe04Id: updatedTeamObj.equipe04Id,
        data1: team.data1,
        data2: team.data2,
        turmas,
        qtdProfessores: draft.qtdProfessores,
        periodosProf01: team.periodosProf01,
        aulaConjunta: Boolean(team.aulaConjunta),
        aulaConjuntaSlots: team.aulaConjuntaSlots,
        aulaConjuntaMarcadoPorId: team.aulaConjuntaMarcadoPorId,
        aulaConjuntaMarcadoPorNome: team.aulaConjuntaMarcadoPorNome,
        escalaAulas: schedule
      });
      if (!res.success) {
        throw new Error(res.error || 'Erro ao salvar professores da equipe.');
      }
      setManualDrafts((prev) => {
        const next = { ...prev };
        delete next[team.id];
        return next;
      });

      // Verifica se a inclusão manual excedeu limites mensais/anuais de docentes que marcaram NÃO
      const manualMembersToCheck: Array<{ posto: '02' | '03' | '04'; user: User }> = [];
      if (p02) manualMembersToCheck.push({ posto: '02', user: p02 });
      if (p03) manualMembersToCheck.push({ posto: '03', user: p03 });
      if (draft.qtdProfessores >= 4 && p04) manualMembersToCheck.push({ posto: '04', user: p04 });

      const manualLessons = course
        ? extractTurmaLessonsFromCourse(course, turmas, team.materia)
        : [];
      const manualExcessWarnings =
        course && manualMembersToCheck.length > 0 && manualLessons.length > 0
          ? detectTeamHonorariosExcessWarnings({
              course,
              materia: team.materia,
              lessons: manualLessons,
              members: manualMembersToCheck,
              allSystemTeams: equipesProfessoresCftp,
              excludeTeamIds: [team.id],
              teachersPool,
              horasAulaRecords,
              aulasSessoes,
              cctCalendarioAulas,
              isAulaConjunta: Boolean(team.aulaConjunta)
            }).filter(
              (a) =>
                (!a.willingMonthly && a.exceededMonths.length > 0) ||
                (!a.willingAnnual && a.exceededYears.length > 0)
            )
          : [];

      if (manualExcessWarnings.length > 0) {
        const avisoResumo = manualExcessWarnings
          .map((a) => {
            const parts: string[] = [];
            if (!a.willingMonthly && a.exceededMonths.length > 0) {
              parts.push(
                `mensal > ${a.exceededMonths[0]?.limiteMensal || getCftpMonthlyHourLimit(a.exceededMonths[0]?.mes?.slice(0, 4))}h (${a.exceededMonths
                  .map((m) => `${m.mes.slice(5, 7)}/${m.mes.slice(0, 4)}: ${m.horasComEquipe}h`)
                  .join(', ')})`
              );
            }
            if (!a.willingAnnual && a.exceededYears.length > 0) {
              parts.push(
                `anual > ${a.exceededYears[0]?.limiteAnual || getCftpAnnualHourLimit(a.exceededYears[0]?.ano)}h (${a.exceededYears
                  .map((y) => `${y.ano}: ${y.horasComEquipe}h`)
                  .join(', ')})`
              );
            }
            return `Prof. ${a.posto} ${a.professorNome} [${a.professorSigla}] (${parts.join(' / ')})`;
          })
          .join('; ');
        onSuccessMessage(
          `Professores da equipe "${team.apelidoEquipe}" (${team.materia}) salvos! AVISO (inclusão manual): ${avisoResumo} marcou NÃO para exceder honorários, mas foi incluído manualmente.`
        );
      } else {
        onSuccessMessage(`Professores da equipe "${team.apelidoEquipe}" (${team.materia}) salvos com sucesso!`);
      }
      onRefresh();
    } catch (err: any) {
      onErrorMessage(err.message || 'Erro ao salvar professores da equipe.');
    } finally {
      setSavingTeamId(null);
    }
  };

  // --- "Completar equipes" handler (also honors all saved Interior professors' availability periods) ---
  const handleCompletarEquipes = async (
    course: AcademyCourse | null,
    groupTeams: EquipeProfessoresCursoFormacao[],
    subjectFilter: 'ALL' | TeacherSubject
  ) => {
    if (!course) {
      onErrorMessage('Curso CFTP não localizado para completar as equipes.');
      return;
    }
    onErrorMessage('');
    onSuccessMessage('');
    setCompletingCftpId(course.id);

    try {
      const teamsPrepared = groupTeams.map((t) => {
        const draft = manualDrafts[t.id];
        return draft ? { ...t, qtdProfessores: draft.qtdProfessores } : t;
      });

      const result = completarEquipesCftp({
        course,
        teams: teamsPrepared,
        allSystemTeams: equipesProfessoresCftp,
        designacoes: designacoesEquipeCftp,
        teachersPool,
        horasAulaRecords,
        aulasSessoes,
        cctCalendarioAulas,
        interiorAvailabilities: disponibilidadesInterior,
        subjectFilter
      });

      const batchRes = await storage.saveEquipesProfessoresCftpBatch({
        cursoId: course.id,
        equipes: result.updatedTeams.map((upd) => ({
          id: upd.id,
          cursoId: upd.cursoId,
          materia: upd.materia,
          cftp: upd.cftp,
          apelidoEquipe: upd.apelidoEquipe,
          equipe01: upd.equipe01,
          equipe01Id: upd.equipe01Id,
          equipe02: upd.equipe02,
          equipe02Id: upd.equipe02Id,
          equipe03: upd.equipe03,
          equipe03Id: upd.equipe03Id,
          equipe04: upd.equipe04,
          equipe04Id: upd.equipe04Id,
          data1: upd.data1,
          data2: upd.data2,
          turmas: upd.turmas || getEffectiveTeamTurmas(upd, designacoesEquipeCftp),
          qtdProfessores: upd.qtdProfessores || 3,
          periodosProf01: upd.periodosProf01,
          aulaConjunta: Boolean(upd.aulaConjunta),
          aulaConjuntaSlots: upd.aulaConjuntaSlots,
          aulaConjuntaMarcadoPorId: upd.aulaConjuntaMarcadoPorId,
          aulaConjuntaMarcadoPorNome: upd.aulaConjuntaMarcadoPorNome,
          escalaAulas: upd.escalaAulas || []
        })),
        auditSummary: `Completar equipes (${formatCftpCourseLabel(course)}): ${result.updatedTeams.length} equipe(s), ${result.totalLessonsScheduled} aula(s) escalada(s) em bloco único.`
      });
      if (!batchRes.success) {
        throw new Error(batchRes.error || 'Erro ao salvar escala completa das equipes em lote.');
      }

      setManualDrafts((prev) => {
        const next = { ...prev };
        result.updatedTeams.forEach((u) => delete next[u.id]);
        return next;
      });

      setCftpWarningsMap((prev) => ({ ...prev, [course.id]: result.warnings }));
      setCftpSummariesMap((prev) => ({ ...prev, [course.id]: result.teacherSummaries }));

      const courseMonthlyLimit = getCftpMonthlyHourLimit(course.startDate || new Date().getFullYear());
      onSuccessMessage(
        `Equipes completadas com sucesso! ${result.totalLessonsScheduled} aula(s) escalada(s) entre ${result.updatedTeams.length} equipe(s) com ${result.totalMudancas} mudança(s) registrada(s)` +
          (result.interiorAllocationsCount > 0
            ? ` (incluindo ${result.interiorAllocationsCount} aula(s) de Professor(es) do Interior)`
            : '') +
          `, respeitando ≤ ${courseMonthlyLimit}h/mês, permanência na equipe e divisão justa, e sincronizadas no horário do CFTP.`
      );
      onRefresh();
    } catch (err: any) {
      onErrorMessage(err.message || 'Erro ao completar equipes automaticamente.');
    } finally {
      setCompletingCftpId(null);
    }
  };

  // --- Professores do Interior: selecionar professor, gerenciar períodos e escalar no CFTP ---
  const handleSelectInteriorProfessor = (
    cursoId: string,
    prof: User,
    preferredSubject?: 'ALL' | TeacherSubject,
    course?: AcademyCourse | null
  ) => {
    const key = `${cursoId}|${prof.id}`;
    if (selectedInteriorProfKey === key) {
      setSelectedInteriorProfKey(null);
      return;
    }
    const profSubjects = getUserTeacherSubjects(prof);
    const defaultSubj: TeacherSubject =
      preferredSubject && preferredSubject !== 'ALL' && profSubjects.includes(preferredSubject)
        ? preferredSubject
        : (profSubjects[0] as TeacherSubject) ||
          ((prof.teacherSubject as TeacherSubject) || 'MEAF');

    const existing = disponibilidadesInterior.find(
      (d) => d.cursoId === cursoId && d.professorId === prof.id && d.materia === defaultSubj
    );
    const defaultStart = (course?.startDate || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

    setSelectedInteriorProfKey(key);
    setInteriorSubjectDraft(defaultSubj);
    setInteriorPeriodsDraft(
      existing && existing.periodos.length > 0
        ? existing.periodos.map((p) => ({ ...p }))
        : [{ dataInicio: defaultStart, dataFim: defaultStart }]
    );
  };

  const handleSaveAndAllocateInteriorProfessor = async (
    course: AcademyCourse | null,
    groupTeams: EquipeProfessoresCursoFormacao[],
    prof: User
  ) => {
    if (!course) {
      onErrorMessage('Curso CFTP não localizado.');
      return;
    }
    onErrorMessage('');
    onSuccessMessage('');

    const validPeriods = interiorPeriodsDraft
      .map((p) => ({
        dataInicio: (p.dataInicio || '').slice(0, 10),
        dataFim: ((p.dataFim || p.dataInicio) || '').slice(0, 10)
      }))
      .filter((p) => p.dataInicio && p.dataFim);

    for (const p of validPeriods) {
      if (p.dataFim < p.dataInicio) {
        onErrorMessage('A data final do período de disponibilidade não pode ser anterior à data inicial.');
        return;
      }
    }

    setSavingInteriorProf(true);
    try {
      const existingDisp = disponibilidadesInterior.find(
        (d) => d.cursoId === course.id && d.professorId === prof.id && d.materia === interiorSubjectDraft
      );
      const dispPayload = {
        id: existingDisp?.id,
        professorId: prof.id,
        professorNome: prof.name,
        professorSigla: getProfessorSiglaDisplay(prof),
        materia: interiorSubjectDraft,
        periodos: validPeriods
      };

      if (validPeriods.length === 0) {
        const batchDelRes = await storage.saveEquipesProfessoresCftpBatch({
          cursoId: course.id,
          equipes: [],
          interiorDisponibilidade: dispPayload,
          auditSummary: `Removida disponibilidade do professor do Interior ${prof.name} (${interiorSubjectDraft}) em ${formatCftpCourseLabel(course)}.`
        });
        if (!batchDelRes.success) {
          throw new Error(batchDelRes.error || 'Erro ao remover disponibilidade do professor do Interior.');
        }
        onSuccessMessage(
          `Disponibilidade de ${prof.name} (${interiorSubjectDraft}) removida deste CFTP. Clique em "Completar equipes" para recompor os horários se necessário.`
        );
        setSelectedInteriorProfKey(null);
        onRefresh();
        return;
      }

      // Trabalha todas as alocações em memória antes de enviar um único bloco ao servidor
      const updatedAvailEntry: DisponibilidadeProfessorInteriorCftp = {
        id: existingDisp?.id || `disp-int-${Date.now()}`,
        cursoId: course.id,
        professorId: prof.id,
        professorNome: prof.name,
        professorSigla: getProfessorSiglaDisplay(prof),
        materia: interiorSubjectDraft,
        periodos: validPeriods
      };

      const allocRes = aplicarProfessoresInteriorNaEscala({
        course,
        teams: groupTeams,
        allSystemTeams: equipesProfessoresCftp,
        designacoes: designacoesEquipeCftp,
        teachersPool,
        horasAulaRecords,
        aulasSessoes,
        cctCalendarioAulas,
        interiorAvailabilities: [updatedAvailEntry],
        subjectFilter: interiorSubjectDraft
      });

      const batchSaveRes = await storage.saveEquipesProfessoresCftpBatch({
        cursoId: course.id,
        interiorDisponibilidade: dispPayload,
        equipes: allocRes.updatedTeams.map((upd) => ({
          id: upd.id,
          cursoId: upd.cursoId,
          materia: upd.materia,
          cftp: upd.cftp,
          apelidoEquipe: upd.apelidoEquipe,
          equipe01: upd.equipe01,
          equipe01Id: upd.equipe01Id,
          equipe02: upd.equipe02,
          equipe02Id: upd.equipe02Id,
          equipe03: upd.equipe03,
          equipe03Id: upd.equipe03Id,
          equipe04: upd.equipe04,
          equipe04Id: upd.equipe04Id,
          data1: upd.data1,
          data2: upd.data2,
          turmas: upd.turmas || getEffectiveTeamTurmas(upd, designacoesEquipeCftp),
          qtdProfessores: upd.qtdProfessores || 3,
          periodosProf01: upd.periodosProf01,
          aulaConjunta: Boolean(upd.aulaConjunta),
          aulaConjuntaSlots: upd.aulaConjuntaSlots,
          aulaConjuntaMarcadoPorId: upd.aulaConjuntaMarcadoPorId,
          aulaConjuntaMarcadoPorNome: upd.aulaConjuntaMarcadoPorNome,
          escalaAulas: upd.escalaAulas || []
        })),
        auditSummary: `Professor do Interior ${prof.name} (${interiorSubjectDraft}) escalado em bloco único em ${allocRes.totalAllocations} aula(s) de ${formatCftpCourseLabel(course)}.`
      });
      if (!batchSaveRes.success) {
        throw new Error(batchSaveRes.error || 'Erro ao salvar disponibilidade e atualizar escala do CFTP.');
      }

      setCftpSummariesMap((prev) => ({ ...prev, [course.id]: allocRes.teacherSummaries }));
      if (allocRes.warnings.length > 0) {
        setCftpWarningsMap((prev) => ({ ...prev, [course.id]: allocRes.warnings }));
      }

      if (allocRes.totalAllocations === 0) {
        const intMonthlyLimit = getCftpMonthlyHourLimit(course.startDate || new Date().getFullYear());
        onSuccessMessage(
          `Período(s) de ${prof.name} salvo(s)! Nenhuma aula compatível de ${interiorSubjectDraft} foi encontrada disponível nas datas informadas (verifique se há equipes criadas com turmas nessas datas, limite de ${intMonthlyLimit}h/mês e compatibilidade de numérica).`
        );
      } else {
        onSuccessMessage(
          `Professor do Interior [${getProfessorSiglaDisplay(prof)}] ${prof.name} escalado em ${allocRes.totalAllocations} aula(s) de ${interiorSubjectDraft} (${allocRes.totalReplacements} substituição(ões) priorizando docentes com maior carga horária no mês, sem substituir Prof. 01) e sincronizado no horário do CFTP!`
        );
      }
      onRefresh();
    } catch (err: any) {
      onErrorMessage(err.message || 'Erro ao escalar professor do Interior.');
    } finally {
      setSavingInteriorProf(false);
    }
  };

  // Compute teacher summary directly from saved `escalaAulas` for a CFTP group (works even after page reload)
  const computeSummariesFromTeams = (
    groupTeams: EquipeProfessoresCursoFormacao[],
    course: AcademyCourse | null
  ): ProfessorEscalaResumo[] => {
    const map = new Map<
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

    const seenJointSlots = new Set<string>();
    for (const t of groupTeams) {
      const aulas: EscalaAulaEquipeCftp[] =
        Array.isArray(t.escalaAulas) && t.escalaAulas.length > 0
          ? t.escalaAulas
          : buildManualTeamSchedule(t, course, teachersPool, designacoesEquipeCftp);
      for (const a of aulas) {
        const mes = (a.data || '').slice(0, 7);
        const hrs = Number(a.horas || 2);
        const isJoint = Boolean(a.aulaConjunta || t.aulaConjunta);
        const jointGrp = isJoint
          ? a.aulaConjuntaGrupo || `conj|${t.id}|${(a.data || '').slice(0, 10)}|${a.horario || ''}`
          : '';
        const slots: Array<{ id?: string; nome?: string; sigla?: string; posto: string }> = [
          { id: a.prof01Id, nome: a.prof01Nome, sigla: a.prof01Sigla, posto: '01' },
          { id: a.prof02Id, nome: a.prof02Nome, sigla: a.prof02Sigla, posto: '02' },
          { id: a.prof03Id, nome: a.prof03Nome, sigla: a.prof03Sigla, posto: '03' },
          { id: a.prof04Id, nome: a.prof04Nome, sigla: a.prof04Sigla, posto: '04' }
        ];
        for (const s of slots) {
          const key = s.id || s.nome;
          if (!key) continue;
          let entry = map.get(key);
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
            map.set(key, entry);
          }
          entry.equipes.add(`${t.apelidoEquipe} (${t.materia})${isJoint ? ' • Conjunta' : ''}`);
          entry.postos.add(s.posto);
          if (isJoint && jointGrp) {
            const dedupKey = `${key}|${jointGrp}`;
            if (seenJointSlots.has(dedupKey)) continue;
            seenJointSlots.add(dedupKey);
          }
          entry.totalAulas += 1;
          entry.totalHoras += hrs;
          if (mes) entry.horasPorMes[mes] = (entry.horasPorMes[mes] || 0) + hrs;
        }
      }
    }

    return Array.from(map.values())
      .map((e) => {
        const u = userById.get(e.professorId);
        const vals = Object.values(e.horasPorMes);
        return {
          professorId: e.professorId,
          nome: u?.name || e.fallbackName,
          sigla: e.fallbackSigla || getProfessorSiglaDisplay(u, e.fallbackName),
          lotacao: u?.professorLotacao,
          nivel: normalizeTeacherLevel(u?.teacherLevel),
          totalAulas: e.totalAulas,
          totalHoras: e.totalHoras,
          horasPorMes: e.horasPorMes,
          picoMensalHoras: vals.length > 0 ? Math.max(...vals) : 0,
          equipesParticipadas: Array.from(e.equipes).sort(),
          postosAssumidos: Array.from(e.postos).sort()
        };
      })
      .sort((a, b) => b.totalHoras - a.totalHoras || a.nome.localeCompare(b.nome, 'pt-BR'));
  };

  // Print schedule list for a CFTP group
  const handlePrintScheduleList = (
    cftpLabel: string,
    rows: Array<{ team: EquipeProfessoresCursoFormacao; aula: EscalaAulaEquipeCftp }>,
    equipeFilterLabel: string,
    turmaFilterLabel: string
  ) => {
    const printDate = new Date().toLocaleDateString('pt-BR');
    const bodyHtml = rows
      .map(({ team, aula }) => {
        const profLines = [
          aula.prof01Nome ? `<strong>01:</strong> [${escapeHtmlText(aula.prof01Sigla || '—')}] ${escapeHtmlText(aula.prof01Nome)}` : '',
          aula.prof02Nome ? `<strong>02:</strong> [${escapeHtmlText(aula.prof02Sigla || '—')}] ${escapeHtmlText(aula.prof02Nome)}` : '',
          aula.prof03Nome ? `<strong>03:</strong> [${escapeHtmlText(aula.prof03Sigla || '—')}] ${escapeHtmlText(aula.prof03Nome)}` : '',
          aula.prof04Nome ? `<strong>04:</strong> [${escapeHtmlText(aula.prof04Sigla || '—')}] ${escapeHtmlText(aula.prof04Nome)}` : ''
        ]
          .filter(Boolean)
          .join('<br/>');

        const dispTurma = fmtTurma(aula.turma, team.cursoId);
        const mudancasHtml =
          Array.isArray(aula.mudancas) && aula.mudancas.length > 0
            ? aula.mudancas
                .map(
                  (m) =>
                    `<div style="margin-bottom:3px;padding:2px 4px;background:#fef3c7;border-left:2px solid #d97706;">` +
                    `<strong>P${escapeHtmlText(m.posto)}: ${escapeHtmlText(m.anteriorSigla || '—')} → ${escapeHtmlText(m.novoSigla)}</strong><br/>` +
                    `<span style="font-size:9px;">${escapeHtmlText(formatBrDate(aula.data))} • ${escapeHtmlText(aula.horario)} • Turma ${escapeHtmlText(dispTurma)}</span>` +
                    (m.motivo ? `<br/><span style="font-size:9px;color:#6b7280;">${escapeHtmlText(m.motivo)}</span>` : '') +
                    `</div>`
                )
                .join('')
            : '<span style="color:#9ca3af;">—</span>';

        return `
          <tr>
            <td style="font-family:monospace;white-space:nowrap;">${escapeHtmlText(formatBrDate(aula.data))} (${escapeHtmlText(formatWeekdayShort(aula.data))})</td>
            <td style="font-family:monospace;white-space:nowrap;">${escapeHtmlText(aula.horario)}</td>
            <td style="font-family:monospace;font-weight:700;">${escapeHtmlText(dispTurma)}</td>
            <td><strong>${escapeHtmlText(team.apelidoEquipe)}</strong> (${escapeHtmlText(team.materia)})</td>
            <td>${profLines || '—'}</td>
            <td>${mudancasHtml}</td>
          </tr>
        `;
      })
      .join('');

    const title = `Escala de Professores — ${cftpLabel}`;
    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtmlText(title)}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 18px; font-size: 10px; }
          h1 { font-size: 15px; margin: 0 0 4px 0; text-transform: uppercase; }
          .meta { font-size: 10px; color: #4b5563; margin-bottom: 12px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: top; }
          th { background: #0f172a; color: #ffffff; font-size: 9px; text-transform: uppercase; }
          tr:nth-child(even) { background: #f8fafc; }
          @media print { body { margin: 10mm; } }
        </style>
      </head>
      <body>
        <h1>${escapeHtmlText(title)}</h1>
        <div class="meta">
          Emitido em: <strong>${escapeHtmlText(printDate)}</strong> •
          Filtro Equipe: <strong>${escapeHtmlText(equipeFilterLabel)}</strong> •
          Filtro Turma: <strong>${escapeHtmlText(turmaFilterLabel)}</strong> •
          Total de aulas: <strong>${rows.length}</strong>
        </div>
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Horário</th>
              <th>Turma</th>
              <th>Equipe / Matéria</th>
              <th>Professores Escalados</th>
              <th>Mudanças (Sigla / Data / Hora / Turma)</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml || '<tr><td colspan="6" style="text-align:center;padding:14px;">Nenhuma aula listada.</td></tr>'}
          </tbody>
        </table>
      </body>
      </html>
    `;
    printDocumentInPage(html, title);
  };

  if (formacaoCourses.length === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">Gerenciar Equipes</h2>
            <p className="text-xs text-slate-400">
              Cadastre primeiro um curso de formação CFTP para criar equipes de professores.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelTab}
            className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-xs font-semibold text-slate-300"
          >
            Voltar ao CFTP
          </button>
        </div>
        <div className="py-8 text-center text-xs text-slate-400">
          Nenhum curso de formação CFTP cadastrado até o momento.
        </div>
      </div>
    );
  }

  const usedTeamNamesInSelected = new Set(
    equipesProfessoresCftp
      .filter(
        (eq) =>
          selectedCourse &&
          eq.cursoId === selectedCourse.id &&
          (eq.materia || '').toUpperCase().trim() === materia &&
          eq.id !== editingTeamId
      )
      .map((eq) => (eq.apelidoEquipe || '').trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* ALERTA GLOBAL INCISIVO: CONFLITOS DE MESMO PROFESSOR NO MESMO DIA/HORÁRIO (MESMO CFTP, OUTRO CFTP, OUTRA MATÉRIA OU CCT) */}
      {visibleSavedGlobalConflicts.length > 0 && (
        <GlobalProfessorConflictsBanner
          conflicts={visibleSavedGlobalConflicts}
          applyingConflictId={applyingConflictId}
          applyingAll={applyingAllConflicts}
          onApplySuggestion={handleApplyConflictSuggestion}
          onApplyAllSuggestions={handleApplyAllConflictSuggestions}
        />
      )}

      {/* 1) FORMULÁRIO: CRIAR / EDITAR EQUIPE (UM OU VÁRIOS PROFESSORES 01 EM DATAS DIFERENTES + TURMAS DO HORÁRIO CFTP) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-400" />
              <span>
                {editingTeamId
                  ? `Editar Equipe "${apelido}" (${materia})`
                  : 'Criar Nova Equipe — Professor 01 e Turmas do CFTP'}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ao criar a equipe, informe apenas o <strong className="text-amber-300">Professor 01</strong> e escolha as{' '}
              <strong className="text-amber-300">turmas</strong> de acordo com o horário do CFTP. Os professores 02, 03 e 04 serão definidos nos grupos por CFTP abaixo (manualmente ou pelo botão <strong>Completar equipes</strong>).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {editingTeamId && (
              <button
                type="button"
                onClick={() => resetFormForCourse(selectedCourse, materia)}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancelar Edição
              </button>
            )}
            <button
              type="button"
              onClick={onCancelTab}
              className="px-3 py-1.5 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-xs font-semibold text-red-300"
            >
              Voltar ao CFTP
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitForm} className="space-y-5 text-xs">
          {/* Linha 1: CFTP, Matéria, Apelido, Qtd Professores, Datas */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4">
              <label className="block text-slate-200 font-semibold mb-1.5">
                CFTP (Curso de Formação) *
              </label>
              <select
                value={selectedCourse?.id || ''}
                onChange={(e) => {
                  const found = formacaoCourses.find((c) => c.id === e.target.value) || null;
                  if (found) {
                    onSelectCourseId(found.id);
                    resetFormForCourse(found, materia);
                  }
                }}
                disabled={Boolean(editingTeamId)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-amber-300 font-bold focus:border-amber-500 focus:outline-none disabled:opacity-70"
                required
              >
                {formacaoCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatCftpCourseLabel(c)} ({formatBrDate((c.startDate || '').slice(0, 10))} a{' '}
                    {formatBrDate((c.endDate || '').slice(0, 10))})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-200 font-semibold mb-1.5">Matéria *</label>
              <select
                value={materia}
                onChange={(e) => {
                  const nextMat = e.target.value as TeacherSubject;
                  setMateria(nextMat);
                  setSelectedTurmas([]);
                  setProf01Slots((prev) =>
                    prev.map((s) => ({ ...s, prof01Id: '', prof01Nome: '', searchText: '' }))
                  );
                  if (selectedCourse) {
                    setApelido(getFirstAvailableTeamName(selectedCourse.id, nextMat, editingTeamId));
                  }
                }}
                className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3 py-2 text-white font-bold focus:border-amber-400 focus:outline-none"
                required
              >
                {allowedSubjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-200 font-semibold mb-1.5">Equipe *</label>
              <select
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none"
                required
              >
                {CFTP_TEAM_NAMES.map((n) => {
                  const isUsed = usedTeamNamesInSelected.has(n.toLowerCase());
                  return (
                    <option key={n} value={n} disabled={isUsed}>
                      {isUsed ? `${n} (Já cadastrada)` : n}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-200 font-semibold mb-1.5">Postos na Equipe</label>
              <select
                value={qtdProfessores}
                onChange={(e) => setQtdProfessores(Number(e.target.value) === 4 ? 4 : 3)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none"
              >
                <option value={3}>3 Prof. (01, 02, 03)</option>
                <option value={4}>4 Prof. (01, 02, 03, 04)</option>
              </select>
            </div>

            <div className="md:col-span-2 grid grid-cols-1 gap-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-slate-400 font-semibold mb-1">Início</label>
                  <input
                    type="date"
                    value={data1}
                    onChange={(e) => setData1(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-[11px] text-white font-mono focus:border-amber-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 font-semibold mb-1">Fim</label>
                  <input
                    type="date"
                    value={data2}
                    min={data1 || undefined}
                    onChange={(e) => setData2(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-[11px] text-white font-mono focus:border-amber-500 focus:outline-none"
                    required
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Linha 2: UM OU VÁRIOS PROFESSORES 01 EM DATAS DIFERENTES */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-white">
                  Professor(es) 01 (Chefe da Equipe por período) *
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  Posto 01 • Ativo CFTP ({materia})
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddProf01Slot}
                className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar outro Professor 01 (outra data)</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400">
              Você pode cadastrar um único Professor 01 para todo o período da equipe ou dividir a equipe entre{' '}
              <strong className="text-emerald-300">vários Professores 01 em datas diferentes</strong> (sem sobreposição). Professores 01 nunca são substituídos automaticamente.
            </p>

            <div className="space-y-2.5">
              {prof01Slots.map((slot, idx) => {
                const slotUser = slot.prof01Id ? userById.get(slot.prof01Id) : undefined;
                const slotLvl = slotUser ? normalizeTeacherLevel(slotUser.teacherLevel) : null;
                const candidates = openProf01SlotIdx === idx ? getFilteredProf01Candidates(slot.searchText) : [];

                return (
                  <div
                    key={idx}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
                      <div className="lg:col-span-6 relative">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-[10px] font-bold uppercase text-emerald-400">
                            Professor 01 #{idx + 1} *
                          </label>
                          {slotUser && (
                            <div className="flex items-center gap-1 text-[10px]">
                              <span className="font-mono font-bold text-amber-300">
                                [{getProfessorSiglaDisplay(slotUser)}]
                              </span>
                              {renderLotacaoBadge(slotUser.professorLotacao)}
                              <span className="font-mono text-slate-400">{getAnnualHours(slotUser)} h/a</span>
                            </div>
                          )}
                        </div>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={slot.searchText}
                            placeholder={`Busque o Professor 01 de ${materia} por nome, sigla, MASP ou lotação...`}
                            onFocus={() => setOpenProf01SlotIdx(idx)}
                            onBlur={() => setTimeout(() => setOpenProf01SlotIdx((cur) => (cur === idx ? null : cur)), 180)}
                            onChange={(e) => {
                              const v = e.target.value;
                              handleUpdateProf01Slot(idx, {
                                searchText: v,
                                ...(v !== slot.prof01Nome ? { prof01Id: '', prof01Nome: '' } : {})
                              });
                              setOpenProf01SlotIdx(idx);
                            }}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                          />
                          {slot.searchText && (
                            <button
                              type="button"
                              onClick={() => {
                                handleUpdateProf01Slot(idx, { prof01Id: '', prof01Nome: '', searchText: '' });
                                setOpenProf01SlotIdx(idx);
                              }}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                              title="Limpar seleção"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {openProf01SlotIdx === idx && (
                            <div className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-slate-900 border border-slate-700 rounded-lg shadow-xl divide-y divide-slate-800">
                              {candidates.length === 0 ? (
                                <div className="px-3 py-3 text-xs text-slate-400 text-center">
                                  Nenhum professor ativo em CFTP para {materia} encontrado.
                                </div>
                              ) : (
                                candidates.map((t) => {
                                  const lvl = normalizeTeacherLevel(t.teacherLevel);
                                  const isCompat = canTeacherLevelAssumePost(lvl, '01');
                                  const hrs = getAnnualHours(t);
                                  const blockedSlotsCount = selectedCourse
                                    ? getProfessorHorariosIndisponiveisForCourse(t, materia, selectedCourse.id).length
                                    : 0;
                                  return (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleUpdateProf01Slot(idx, {
                                          prof01Id: t.id,
                                          prof01Nome: t.name,
                                          searchText: t.name
                                        });
                                        setOpenProf01SlotIdx(null);
                                      }}
                                      className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
                                        slot.prof01Id === t.id ? 'bg-amber-500/20 text-white' : 'hover:bg-slate-800 text-slate-200'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                                          <span className="truncate">{t.name}</span>
                                          <span className="text-[10px] font-mono font-bold text-amber-300">
                                            [{getProfessorSiglaDisplay(t)}]
                                          </span>
                                          <span
                                            className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded border ${
                                              lvl === '01'
                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                                : 'bg-slate-800 text-slate-300 border-slate-700'
                                            }`}
                                          >
                                            Prof {lvl}
                                          </span>
                                          {renderLotacaoBadge(t.professorLotacao)}
                                          {blockedSlotsCount > 0 && (
                                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40">
                                              {blockedSlotsCount} hor. restrito(s)
                                            </span>
                                          )}
                                          <span
                                            className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                                              isProfessorWillingToExceedMonthlyCap(t, materia)
                                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                                : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                            }`}
                                          >
                                            Exceder mês: {isProfessorWillingToExceedMonthlyCap(t, materia) ? 'SIM' : 'NÃO'}
                                          </span>
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <div className="text-[11px] font-mono text-slate-300">{hrs} h/a</div>
                                        {!isCompat && (
                                          <div className="text-[9px] text-rose-400 font-bold">Requer Prof 01</div>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="lg:col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                          Data Início *
                        </label>
                        <input
                          type="date"
                          value={slot.dataInicio}
                          onChange={(e) => {
                            const v = e.target.value;
                            handleUpdateProf01Slot(idx, {
                              dataInicio: v,
                              ...(slot.dataFim && slot.dataFim < v ? { dataFim: v } : {})
                            });
                          }}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-[11px] text-white font-mono focus:border-amber-500 focus:outline-none"
                          required
                        />
                      </div>

                      <div className="lg:col-span-3">
                        <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                          Data Fim *
                        </label>
                        <input
                          type="date"
                          value={slot.dataFim}
                          min={slot.dataInicio || undefined}
                          onChange={(e) => handleUpdateProf01Slot(idx, { dataFim: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-[11px] text-white font-mono focus:border-amber-500 focus:outline-none"
                          required
                        />
                      </div>

                      <div className="lg:col-span-1 flex justify-end">
                        {prof01Slots.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveProf01Slot(idx)}
                            className="p-2 rounded-lg border border-rose-500/40 bg-rose-950/30 hover:bg-rose-500/20 text-rose-300 transition"
                            title="Remover este Professor 01"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Preferências do Professor 01 (Meu Perfil: Horários Indisponíveis no CFTP e Limites de Honorários) */}
                    {slotUser && (
                      <div className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 space-y-1.5 text-[11px]">
                        {(() => {
                          const unavailableLabels = formatUserUnavailableCftpSlots(
                            slotUser,
                            materia,
                            selectedCourse
                          );
                          const willingM = isProfessorWillingToExceedMonthlyCap(slotUser, materia);
                          const willingY = isProfessorWillingToExceedAnnualCap(slotUser, materia);
                          return (
                            <>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-slate-400 font-semibold flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-cyan-400" />
                                  Períodos / Horários Indisponíveis no CFTP:
                                </span>
                                {unavailableLabels.length > 0 ? (
                                  unavailableLabels.map((lbl) => (
                                    <span
                                      key={lbl}
                                      className="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-300 font-mono text-[10px] font-bold"
                                    >
                                      {lbl}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-emerald-400 text-[10px] font-semibold">
                                    Nenhuma restrição de horário marcada no perfil
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <span className="text-slate-400 text-[10px] font-semibold">
                                  Honorários (Meu Perfil):
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                                    willingM
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                      : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                  }`}
                                >
                                  Exceder honorários mensais ({getCftpMonthlyHourLimit(selectedCourse?.startDate)}h): {willingM ? 'SIM' : 'NÃO'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                                    willingY
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                      : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                  }`}
                                >
                                  Exceder honorários anuais ({getCftpAnnualHourLimit(selectedCourse?.startDate)}h): {willingY ? 'SIM' : 'NÃO'}
                                </span>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {slotLvl && !canTeacherLevelAssumePost(slotLvl, '01') && (
                      <div className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1">
                        Atenção: <strong>{slotUser?.name}</strong> possui numérica <strong>{slotLvl}</strong> (recomendado numérica <strong>01</strong> para o Posto 01).
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Indicador de cobertura de datas dos Professores 01 */}
            {prof01CoverageStatus.overlaps.length > 0 && (
              <div className="text-[11px] text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <strong>Sobreposição de datas entre Professores 01:</strong>{' '}
                  {prof01CoverageStatus.overlaps.join(' • ')}
                </div>
              </div>
            )}

            {selectedTurmasLessons.length > 0 && prof01CoverageStatus.overlaps.length === 0 && (
              <div
                className={`text-[11px] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 border ${
                  prof01CoverageStatus.isComplete
                    ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-950/40 border-amber-500/30 text-amber-200'
                }`}
              >
                <span>
                  {prof01CoverageStatus.isComplete ? (
                    <>
                      <strong>Cobertura completa:</strong> todos os {prof01CoverageStatus.totalLessonDates} dia(s) de aula das turmas selecionadas possuem Professor 01 definido.
                    </>
                  ) : (
                    <>
                      <strong>Cobertura parcial:</strong> {prof01CoverageStatus.coveredLessonDates} de {prof01CoverageStatus.totalLessonDates} dia(s) coberto(s). Próxima data sugerida:{' '}
                      <strong className="font-mono">{formatBrDate(prof01CoverageStatus.suggestedNextStart)}</strong> a{' '}
                      <strong className="font-mono">{formatBrDate(prof01CoverageStatus.suggestedNextEnd)}</strong>.
                    </>
                  )}
                </span>
                {!prof01CoverageStatus.isComplete && (
                  <button
                    type="button"
                    onClick={handleAddProf01Slot}
                    className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px]"
                  >
                    + Completar período restante
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Linha 3: Seleção de Turmas de acordo com o Horário do CFTP */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <span>Turmas da Equipe (conforme horário importado do CFTP para {materia}) *</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Selecione as turmas que esta equipe ministrará. O período e as aulas da equipe são sincronizados automaticamente pelo horário do CFTP.
                </p>
              </div>
              <div className="text-[11px] font-mono text-amber-300 font-bold">
                {selectedTurmas.length} turma(s) • {selectedTurmasLessons.length} aula(s) ({selectedTurmasLessons.length * 2} h/a)
              </div>
            </div>

            {/* Designação exclusiva pelo gestor: Aula conjunta */}
            <div
              className={`rounded-xl border p-3 transition flex flex-wrap items-center justify-between gap-3 ${
                formAulaConjunta
                  ? 'bg-indigo-950/50 border-indigo-400/60 text-indigo-100'
                  : 'bg-slate-900/70 border-slate-800 text-slate-300'
              }`}
            >
              <label className="flex items-start gap-2.5 cursor-pointer select-none flex-1 min-w-[240px]">
                <input
                  type="checkbox"
                  checked={formAulaConjunta}
                  onChange={(e) => setFormAulaConjunta(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-950 text-indigo-500 focus:ring-indigo-500"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold flex flex-wrap items-center gap-1.5">
                    <span className={formAulaConjunta ? 'text-indigo-200' : 'text-white'}>
                      Designar como Aula conjunta
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-indigo-500/20 border border-indigo-400/40 text-indigo-300">
                      Gestor
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {formAulaConjunta
                      ? 'Sinalizada para toda a equipe: esta equipe poderá agrupar quantas turmas forem necessárias na mesma aula, dia e horário, sem conflito de agenda global (CFTP/CCT) e sem duplicar a contagem de horas-aula.'
                      : 'Regra geral: um professor não pode estar em duas aulas distintas no mesmo horário (mesmo em outros módulos CFTP, matérias ou calendário de CCT), salvo quando marcada pelo gestor como "Aula conjunta".'}
                  </p>
                </div>
              </label>
              {formAulaConjunta && (
                <span className="px-2.5 py-1 rounded-lg bg-indigo-500/25 border border-indigo-400/60 text-indigo-200 text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                  Aula Conjunta Ativa
                </span>
              )}
            </div>

            {courseTurmasInfo.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
                Nenhuma turma encontrada no horário ou cadastro de turmas deste CFTP. Importe o horário do CFTP ou cadastre turmas na aba <strong>Gerenciar turmas</strong>.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {courseTurmasInfo.map((info) => {
                  const isSelected = selectedTurmas.some(
                    (t) => canonicalTurmaKey(t) === canonicalTurmaKey(info.turmaLabel)
                  );
                  const isTaken = Boolean(info.takenByTeam);
                  const isLockedComplete = info.isComplete && !isSelected;
                  const isIncompatP01 = info.hasProf01Incompat;

                  return (
                    <div
                      key={info.turmaLabel}
                      className={`rounded-xl border transition flex flex-col justify-between ${
                        isLockedComplete
                          ? 'bg-slate-900/40 border-slate-800/90 text-slate-500'
                          : isSelected
                          ? isIncompatP01
                            ? 'bg-amber-500/15 border-orange-400 text-white shadow ring-1 ring-orange-500/60'
                            : 'bg-amber-500/15 border-amber-400 text-white shadow'
                          : isIncompatP01
                          ? 'bg-orange-950/25 border-orange-500/60 text-orange-100 hover:border-orange-400'
                          : isTaken
                          ? 'bg-slate-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                          : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-amber-500/40'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isLockedComplete}
                        onClick={() => handleToggleTurma(info.turmaLabel)}
                        className={`w-full text-left p-3 space-y-1.5 ${
                          isLockedComplete ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-xs flex items-center gap-1.5">
                            {isLockedComplete ? (
                              <span className="w-4 h-4 rounded border border-emerald-500/50 bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                            ) : (
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center ${
                                  isSelected
                                    ? 'bg-amber-400 border-amber-400 text-slate-950'
                                    : 'border-slate-600 bg-slate-950'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3" />}
                              </span>
                            )}
                            <span>Turma {fmtTurma(info.turmaLabel, selectedCourse?.id)}</span>
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-300">
                            {info.lessonCount} aula(s) • {info.totalHours}h
                          </span>
                        </div>

                        <div className="text-[10px] text-slate-400 font-mono">
                          {info.firstDate
                            ? `${formatBrDate(info.firstDate)} a ${formatBrDate(info.lastDate)}`
                            : 'Sem aulas de ' + materia + ' no horário'}
                        </div>

                        {isIncompatP01 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-500/50 text-orange-300 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>
                                Incompatível c/ P01:{' '}
                                {info.prof01IncompatSummaries
                                  .map(
                                    (s) =>
                                      `${s.profSigla} (${s.slotLabels.join(', ')} • ${s.conflictCount} aula${
                                        s.conflictCount > 1 ? 's' : ''
                                      })`
                                  )
                                  .join('; ')}
                              </span>
                            </span>
                          </div>
                        )}

                        {isLockedComplete && info.takenByTeam ? (
                          <div className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>
                              Turma completa ({info.filledLessonsCount}/{info.lessonCount} aulas) — Equipe{' '}
                              {info.takenByTeam.apelidoEquipe} ({info.takenByTeam.equipe01 || 'Sem P01'})
                            </span>
                          </div>
                        ) : isTaken && info.takenByTeam ? (
                          <div className="text-[10px] text-sky-300 font-semibold">
                            Já vinculada à equipe {info.takenByTeam.apelidoEquipe} ({info.takenByTeam.equipe01 || 'Sem P01'})
                            {info.lessonCount > 0 && ` • ${info.filledLessonsCount}/${info.lessonCount} aulas preenchidas`}
                          </div>
                        ) : null}
                      </button>

                      {isLockedComplete && info.takenByTeam && (
                        <div className="px-3 pb-2.5 pt-1 border-t border-slate-800/80 flex items-center justify-between gap-2">
                          <span className="text-[9px] text-slate-400">
                            Bloqueada para nova equipe
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStartEditTeam(info.takenByTeam!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500/50 text-amber-300 text-[10px] font-bold transition"
                          >
                            <Edit2 className="w-2.5 h-2.5" />
                            <span>Alterar na Equipe {info.takenByTeam.apelidoEquipe}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {selectedTurmasConflicts.length > 0 && (
              <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3 text-[11px] text-amber-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Atenção: {selectedTurmasConflicts.length} conflito(s) de horário entre as turmas selecionadas para esta mesma equipe:
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormAulaConjunta(true)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold transition"
                  >
                    Marcar como Aula conjunta
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {selectedTurmasConflicts.slice(0, 8).map((c, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded bg-slate-950/70 border border-amber-500/30 font-mono text-[10px]"
                    >
                      {formatBrDate(c.data)} {c.horario} ({c.turmas.map((t) => fmtTurma(t, selectedCourse?.id)).join(' × ')})
                    </span>
                  ))}
                  {selectedTurmasConflicts.length > 8 && (
                    <span className="text-[10px] text-amber-300">
                      +{selectedTurmasConflicts.length - 8} conflito(s)
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* ALERTA INCISIVO EM TEMPO REAL NO FORMULÁRIO: CONFLITOS DO PROFESSOR 01 COM OUTRAS TURMAS, OUTRAS MATÉRIAS, OUTROS CFTPs OU CCT */}
            {formPreviewGlobalConflicts.length > 0 && (
              <GlobalProfessorConflictsBanner
                conflicts={formPreviewGlobalConflicts}
                title="CONFLITO DE HORÁRIO DETECTADO PARA ESTA EQUIPE (ANTES DE SALVAR)"
                subtitle="O(s) Professor(es) 01 selecionado(s) já possui(em) aula no mesmo dia e horário em outra turma, outra matéria, outro CFTP ou CCT. Confira os dados exatos das aulas, qual turma será alterada e o docente sugerido para substituição."
                compact
                defaultExpanded
              />
            )}

            {prof01SlotWarnings.length > 0 && (
              <div className="bg-amber-950/60 border border-amber-500/50 rounded-xl p-3.5 text-[11px] text-amber-100 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-amber-300">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Aviso (não restritivo) — Aulas em horário indisponível para o Professor 01:
                  </span>
                </div>
                <div className="space-y-2">
                  {prof01SlotWarnings.map((w) => (
                    <div
                      key={w.profId}
                      className="bg-slate-950/70 border border-amber-500/30 rounded-lg p-2.5 space-y-1.5"
                    >
                      <div className="text-amber-100">
                        <strong>
                          {w.profName} [{w.profSigla}]
                        </strong>{' '}
                        informou não poder ministrar aulas no(s) horário(s){' '}
                        <strong className="text-amber-300">{w.blockedLabels.join(', ')}</strong>, porém esta equipe possui{' '}
                        <strong className="text-amber-300">{w.conflictingLessons.length} aula(s)</strong> nesse(s) horário(s):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {w.conflictingLessons.slice(0, 8).map((cl, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-slate-900 border border-amber-500/30 font-mono text-[10px] text-amber-200"
                          >
                            {formatBrDate(cl.data)} • {cl.ordinalLabel} ({cl.horario}) • Turma {fmtTurma(cl.turma, selectedCourse?.id)}
                          </span>
                        ))}
                        {w.conflictingLessons.length > 8 && (
                          <span className="text-[10px] text-amber-300 font-semibold self-center">
                            +{w.conflictingLessons.length - 8} aula(s)
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-amber-200/80">
                  Este aviso é apenas informativo e não impede a criação ou atualização da equipe.
                </p>
              </div>
            )}

            {/* Aviso de Honorários (Mensais 36h / Anuais 240h) para o Professor 01 selecionado */}
            {prof01HonorariosAlerts.length > 0 && (
              <div className="space-y-2">
                {prof01HonorariosAlerts.map((alert) => {
                  const refusesMonthly = !alert.willingMonthly && alert.exceededMonths.length > 0;
                  const refusesAnnual = !alert.willingAnnual && alert.exceededYears.length > 0;
                  const willBeAutoReplaced = refusesMonthly || refusesAnnual;

                  return (
                    <div
                      key={alert.professorId}
                      className={`rounded-xl p-3.5 text-[11px] space-y-1.5 border ${
                        willBeAutoReplaced
                          ? 'bg-cyan-950/60 border-cyan-500/50 text-cyan-100'
                          : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-100'
                      }`}
                    >
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 ${
                            willBeAutoReplaced ? 'text-cyan-400' : 'text-emerald-400'
                          }`}
                        />
                        <span>
                          {willBeAutoReplaced
                            ? `Substituição automática prevista de Professor 01 (${alert.professorNome} [${alert.professorSigla}])`
                            : `Professor 01 autorizado a exceder honorários (${alert.professorNome} [${alert.professorSigla}])`}
                        </span>
                      </div>
                      <p className="leading-relaxed">
                        {willBeAutoReplaced ? (
                          <>
                            O docente marcou <strong>NÃO</strong> em{' '}
                            {refusesMonthly && (
                              <strong>
                                &quot;Disposto a exceder honorários mensais&quot; (
                                {alert.exceededMonths[0]?.limiteMensal || getCftpMonthlyHourLimit(selectedCourse?.startDate)}h/mês)
                              </strong>
                            )}
                            {refusesMonthly && refusesAnnual ? ' e ' : ''}
                            {refusesAnnual && (
                              <strong>
                                &quot;Disposto a exceder honorários anuais&quot; (
                                {alert.exceededYears[0]?.limiteAnual || getCftpAnnualHourLimit(selectedCourse?.startDate)}h/ano)
                              </strong>
                            )}
                            . Com as turmas selecionadas, o limite será excedido em:{' '}
                            <strong className="font-mono">
                              {[
                                ...alert.exceededMonths.map(
                                  (m) =>
                                    `${m.mes.slice(5, 7)}/${m.mes.slice(0, 4)} (${m.horasComEquipe}h • ${m.aulasExcedentes} aula(s) excedente(s))`
                                ),
                                ...alert.exceededYears.map(
                                  (y) =>
                                    `Ano ${y.ano} (${y.horasComEquipe}h • ${y.aulasExcedentes} aula(s) excedente(s))`
                                )
                              ].join('; ')}
                            </strong>
                            . Ao clicar em <strong>&quot;Completar equipes&quot;</strong>, outro Professor 01 elegível será colocado automaticamente como Prof. 01 nas aulas excedentes.
                          </>
                        ) : (
                          <>
                            O docente marcou <strong>SIM</strong> para exceder honorários ({alert.exceededMonths
                              .map((m) => `${m.mes.slice(5, 7)}/${m.mes.slice(0, 4)}: ${m.horasComEquipe}h`)
                              .concat(alert.exceededYears.map((y) => `Ano ${y.ano}: ${y.horasComEquipe}h`))
                              .join('; ')}). Ao clicar em <strong>&quot;Completar equipes&quot;</strong>, ele será <strong>mantido como Professor 01 em todas as aulas</strong> das turmas selecionadas sem substituição.
                          </>
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end items-center gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => resetFormForCourse(selectedCourse, materia)}
              className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold"
            >
              Limpar
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs px-5 py-2 rounded-lg transition flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingForm ? 'Salvando...' : editingTeamId ? 'Atualizar Equipe' : 'Criar Equipe (Professor 01 + Turmas)'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* 2) GRUPOS DE EQUIPES SEPARADOS POR CFTP */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Grupos de Equipes por CFTP ({cftpGroups.length})</span>
            </h3>
            <p className="text-xs text-slate-400">
              Clique em um grupo de CFTP para visualizar as equipes criadas com seu Professor 01, definir manualmente os professores 02, 03 e 04 ou clicar em <strong className="text-cyan-300">Completar equipes</strong> para gerar automaticamente a escala equilibrada (≤ {getCftpMonthlyHourLimit(selectedCourse?.startDate)}h/mês).
            </p>
          </div>
        </div>

        {cftpGroups.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
            Nenhuma equipe criada ainda. Use o formulário acima para criar a primeira equipe com Professor 01 e turmas.
          </div>
        ) : (
          cftpGroups.map((group) => {
            const isExpanded = expandedCftpId === group.cursoId;
            const rawSubjFilter = groupSubjectFilter[group.cursoId];
            const subjFilter: 'ALL' | TeacherSubject =
              allowedSubjects.length === 1
                ? allowedSubjects[0]
                : rawSubjFilter && (rawSubjFilter === 'ALL' || allowedSubjects.includes(rawSubjFilter))
                ? rawSubjFilter
                : 'ALL';
            const visibleTeams =
              subjFilter === 'ALL'
                ? group.teams.filter((t) => allowedSubjects.includes(t.materia))
                : group.teams.filter((t) => t.materia === subjFilter);

            const allTurmasInGroup: string[] = Array.from(
              new Set<string>(
                visibleTeams.flatMap((t) => getEffectiveTeamTurmas(t, designacoesEquipeCftp))
              )
            ).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

            // Gather all schedule rows for the filterable schedule list
            const allScheduleRows = visibleTeams.flatMap((team) => {
              const aulas: EscalaAulaEquipeCftp[] =
                Array.isArray(team.escalaAulas) && team.escalaAulas.length > 0
                  ? team.escalaAulas
                  : buildManualTeamSchedule(team, group.course, teachersPool, designacoesEquipeCftp);
              return aulas.map((aula) => ({ team, aula }));
            });

            allScheduleRows.sort(
              (a, b) =>
                (a.aula.data || '').localeCompare(b.aula.data || '') ||
                (a.aula.horario || '').localeCompare(b.aula.horario || '') ||
                a.team.apelidoEquipe.localeCompare(b.team.apelidoEquipe, 'pt-BR') ||
                (a.aula.turma || '').localeCompare(b.aula.turma || '', 'pt-BR', { numeric: true })
            );

            const availableMonths: string[] = Array.from(
              new Set<string>(allScheduleRows.map((r) => (r.aula.data || '').slice(0, 7)).filter(Boolean))
            ).sort();

            const eqFilterVal = scheduleFilterEquipe[group.cursoId] || '';
            const turmaFilterVal = scheduleFilterTurma[group.cursoId] || '';
            const mesFilterVal = scheduleFilterMes[group.cursoId] || '';
            const onlyMud = Boolean(scheduleOnlyMudancas[group.cursoId]);

            const filteredScheduleRows = allScheduleRows.filter(({ team, aula }) => {
              if (eqFilterVal && team.id !== eqFilterVal) return false;
              if (turmaFilterVal && canonicalTurmaKey(aula.turma) !== canonicalTurmaKey(turmaFilterVal)) return false;
              if (mesFilterVal && (aula.data || '').slice(0, 7) !== mesFilterVal) return false;
              if (onlyMud && (!aula.mudancas || aula.mudancas.length === 0)) return false;
              return true;
            });

            const totalMudancasInGroup = allScheduleRows.reduce(
              (acc, r) => acc + (r.aula.mudancas?.length || 0),
              0
            );

            const groupSummaries =
              cftpSummariesMap[group.cursoId] && subjFilter === 'ALL'
                ? cftpSummariesMap[group.cursoId]
                : computeSummariesFromTeams(visibleTeams, group.course);

            const groupWarnings = cftpWarningsMap[group.cursoId] || [];

            return (
              <div
                key={group.cursoId}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg"
              >
                {/* Cabeçalho clicável do Grupo CFTP */}
                <button
                  type="button"
                  onClick={() => setExpandedCftpId(isExpanded ? null : group.cursoId)}
                  className="w-full px-5 py-4 bg-slate-950/70 hover:bg-slate-950 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="text-sm font-black text-white">{group.label}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {group.course
                          ? `Período: ${formatBrDate((group.course.startDate || '').slice(0, 10))} a ${formatBrDate(
                              (group.course.endDate || '').slice(0, 10)
                            )}`
                          : 'Curso de Formação CFTP'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold">
                      {group.teams.length} equipe(s)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-mono">
                      {allTurmasInGroup.length} turma(s)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-emerald-300 font-mono">
                      {allScheduleRows.length} aula(s)
                    </span>
                    {totalMudancasInGroup > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-bold">
                        {totalMudancasInGroup} mudança(s)
                      </span>
                    )}
                    {(conflictsByCourseId.get(group.cursoId)?.length || 0) > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-600 border border-rose-400 text-white font-black flex items-center gap-1 shadow-sm animate-pulse">
                        <AlertOctagon className="w-3.5 h-3.5" />
                        <span>
                          {conflictsByCourseId.get(group.cursoId)!.length} conflito(s) de docente
                        </span>
                      </span>
                    )}
                  </div>
                </button>

                {/* Conteúdo Expandido do Grupo CFTP */}
                {isExpanded && (
                  <div className="p-5 space-y-6 border-t border-slate-800">
                    {/* Barra de Ações do Grupo: Filtro de Matéria + Botão "Completar equipes" */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-400 mr-1">Matéria:</span>
                        {allowedSubjects.length === 1 ? (
                          <span className="px-3 py-1 rounded-lg text-[11px] font-bold bg-amber-500 text-slate-950">
                            {allowedSubjects[0]}
                          </span>
                        ) : (
                          (['ALL', ...allowedSubjects] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() =>
                                setGroupSubjectFilter((prev) => ({ ...prev, [group.cursoId]: m }))
                              }
                              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                                subjFilter === m
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              {m === 'ALL' ? 'Todas' : m}
                            </button>
                          ))
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {(() => {
                          const interiorListCount = teachersPool.filter((u) => {
                            if (!u.isTeacher || u.professorLotacao !== 'Interior') return false;
                            if (subjFilter === 'ALL') {
                              return allowedSubjects.some((m) =>
                                isProfessorEffectivelyActiveForSubject(u, m, 'cftp') &&
                                (getUserTeacherSubjects(u).includes(m) ||
                                  (u.teacherSubject || '').toUpperCase().trim() === m)
                              );
                            }
                            return (
                              isProfessorEffectivelyActiveForSubject(u, subjFilter, 'cftp') &&
                              (getUserTeacherSubjects(u).includes(subjFilter) ||
                                (u.teacherSubject || '').toUpperCase().trim() === subjFilter)
                            );
                          }).length;
                          const configuredCount = disponibilidadesInterior.filter(
                            (d) =>
                              d.cursoId === group.cursoId &&
                              d.periodos.length > 0 &&
                              allowedSubjects.includes(d.materia) &&
                              (subjFilter === 'ALL' || d.materia === subjFilter)
                          ).length;
                          const isInteriorOpen = openInteriorPanelCftpId === group.cursoId;

                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenInteriorPanelCftpId(isInteriorOpen ? null : group.cursoId);
                                setSelectedInteriorProfKey(null);
                              }}
                              className={`px-3.5 py-2 rounded-xl border font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap ${
                                isInteriorOpen
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                                  : 'bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-500 shadow-sm'
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>
                                Professores do Interior ({interiorListCount})
                                {configuredCount > 0 ? ` • ${configuredCount} escalado(s)` : ''}
                              </span>
                            </button>
                          );
                        })()}

                        <button
                          type="button"
                          disabled={completingCftpId === group.cursoId || visibleTeams.length === 0}
                          onClick={() => handleCompletarEquipes(group.course, group.teams, subjFilter)}
                          className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black text-xs shadow transition flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>
                            {completingCftpId === group.cursoId
                              ? 'Completando equipes...'
                              : 'Completar equipes'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* PAINEL EXPANSÍVEL: LISTA DE PROFESSORES DO INTERIOR E PERÍODOS DE DISPONIBILIDADE NO CFTP */}
                    {openInteriorPanelCftpId === group.cursoId && (() => {
                      const qInt = normalizeSearch(interiorSearchTerm);
                      const interiorTeachers = teachersPool
                        .filter((u) => {
                          if (!u.isTeacher || u.professorLotacao !== 'Interior') return false;
                          const subjs = getUserTeacherSubjects(u);
                          const matchesSubj =
                            subjFilter === 'ALL'
                              ? allowedSubjects.some((m) =>
                                  isProfessorEffectivelyActiveForSubject(u, m, 'cftp') &&
                                  (subjs.includes(m) || (u.teacherSubject || '').toUpperCase().trim() === m)
                                )
                              : isProfessorEffectivelyActiveForSubject(u, subjFilter, 'cftp') &&
                                (subjs.includes(subjFilter) || (u.teacherSubject || '').toUpperCase().trim() === subjFilter);
                          if (!matchesSubj) return false;
                          if (!qInt) return true;
                          return (
                            normalizeSearch(u.name).includes(qInt) ||
                            normalizeSearch(u.professorSigla).includes(qInt) ||
                            normalizeSearch(u.masp).includes(qInt)
                          );
                        })
                        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

                      return (
                        <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl p-4 space-y-4">
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-emerald-500/30 pb-3">
                            <div>
                              <h4 className="text-xs font-black text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                                <MapPin className="w-4 h-4 text-emerald-400" />
                                <span>Professores do Interior — Disponibilidade neste CFTP ({interiorTeachers.length})</span>
                              </h4>
                              <p className="text-[11px] text-slate-200 mt-0.5">
                                Selecione um professor do Interior e informe um ou mais períodos (de 1 ou mais dias) em que ele estará disponível. Ele será alocado no{' '}
                                <strong className="text-emerald-300">maior número possível de aulas</strong> como <strong className="font-mono">02, 03 ou 04</strong> (conforme sua numérica), priorizando substituir professores com{' '}
                                <strong className="text-amber-300">mais horas-aula no mês</strong>, sem nunca substituir o Professor 01. Havendo mais de uma aula no mesmo horário, evita equipes com restrição de preferência; se houver apenas uma opção no horário, a restrição é ignorada para garantir a aula.
                              </p>
                            </div>
                            <div className="relative w-full md:w-64 shrink-0">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={interiorSearchTerm}
                                onChange={(e) => setInteriorSearchTerm(e.target.value)}
                                placeholder="Buscar prof. do Interior..."
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-400 focus:border-emerald-400 focus:outline-none"
                              />
                            </div>
                          </div>

                          {interiorTeachers.length === 0 ? (
                            <div className="py-6 text-center text-xs text-slate-300">
                              Nenhum professor ativo em CFTP com lotação <strong className="text-emerald-300">Interior</strong> encontrado. Cadastre a lotação como <strong>Interior</strong> no módulo <strong>Usuários</strong>.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {interiorTeachers.map((prof) => {
                                const profKey = `${group.cursoId}|${prof.id}`;
                                const isProfSelected = selectedInteriorProfKey === profKey;
                                const profSubjs = getUserTeacherSubjects(prof).filter((m) =>
                                  allowedSubjects.includes(m)
                                ) as TeacherSubject[];
                                const savedDispsForProf = disponibilidadesInterior.filter(
                                  (d) => d.cursoId === group.cursoId && d.professorId === prof.id && d.periodos.length > 0
                                );
                                const profLvl = normalizeTeacherLevel(prof.teacherLevel);
                                const allowedPostsLabel =
                                  profLvl === '01' || profLvl === '02' ? 'Postos 02, 03 ou 04' : 'Postos 03 ou 04';

                                return (
                                  <div
                                    key={prof.id}
                                    className={`rounded-xl border transition overflow-hidden ${
                                      isProfSelected
                                        ? 'bg-slate-950 border-emerald-400 shadow-lg'
                                        : 'bg-slate-950/80 border-slate-800 hover:border-emerald-500/50'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSelectInteriorProfessor(group.cursoId, prof, subjFilter, group.course)
                                      }
                                      className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left"
                                    >
                                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                                        {isProfSelected ? (
                                          <ChevronDown className="w-4 h-4 text-emerald-400 shrink-0" />
                                        ) : (
                                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                        )}
                                        <span className="font-mono font-black text-xs text-amber-300">
                                          [{getProfessorSiglaDisplay(prof)}]
                                        </span>
                                        <span className="text-xs font-bold text-white">{prof.name}</span>
                                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                          Prof {profLvl} ({allowedPostsLabel})
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-400">
                                          {profSubjs.join(', ') || prof.teacherSubject || '—'}
                                        </span>
                                        {renderLotacaoBadge('Interior')}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                        {savedDispsForProf.length > 0 ? (
                                          savedDispsForProf.map((sd) => (
                                            <span
                                              key={sd.id}
                                              className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold"
                                            >
                                              {sd.materia}: {sd.periodos.length} período(s)
                                            </span>
                                          ))
                                        ) : (
                                          <span className="text-slate-500 font-semibold">
                                            Clique para informar períodos
                                          </span>
                                        )}
                                      </div>
                                    </button>

                                    {isProfSelected && (
                                      <div className="px-4 pb-4 pt-3 border-t border-slate-800 space-y-3 bg-slate-900/60">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <label className="text-[11px] font-bold text-slate-300">Matéria:</label>
                                            <select
                                              value={interiorSubjectDraft}
                                              onChange={(e) => {
                                                const nextS = e.target.value as TeacherSubject;
                                                setInteriorSubjectDraft(nextS);
                                                const ex = disponibilidadesInterior.find(
                                                  (d) =>
                                                    d.cursoId === group.cursoId &&
                                                    d.professorId === prof.id &&
                                                    d.materia === nextS
                                                );
                                                const defStart =
                                                  (group.course?.startDate || '').slice(0, 10) ||
                                                  new Date().toISOString().slice(0, 10);
                                                setInteriorPeriodsDraft(
                                                  ex && ex.periodos.length > 0
                                                    ? ex.periodos.map((p) => ({ ...p }))
                                                    : [{ dataInicio: defStart, dataFim: defStart }]
                                                );
                                              }}
                                              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-amber-300 focus:border-emerald-400 focus:outline-none"
                                            >
                                              {(profSubjs.length > 0 ? profSubjs : allowedSubjects).map((s) => (
                                                <option key={s} value={s}>
                                                  {s}
                                                </option>
                                              ))}
                                            </select>
                                            <span className="text-[10px] text-slate-300">
                                              Para 1 único dia, mantenha Início e Fim iguais; para vários dias, informe o intervalo.
                                            </span>
                                          </div>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              const lastEnd =
                                                interiorPeriodsDraft[interiorPeriodsDraft.length - 1]?.dataFim ||
                                                (group.course?.startDate || '').slice(0, 10) ||
                                                new Date().toISOString().slice(0, 10);
                                              const nextDay = addDaysToIsoDate(lastEnd, 1) || lastEnd;
                                              setInteriorPeriodsDraft((prev) => [
                                                ...prev,
                                                { dataInicio: nextDay, dataFim: nextDay }
                                              ]);
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
                                          >
                                            <CalendarPlus className="w-3.5 h-3.5" />
                                            <span>+ Adicionar período</span>
                                          </button>
                                        </div>

                                        <div className="space-y-2">
                                          {interiorPeriodsDraft.map((per, pIdx) => {
                                            const matchingLessonsCount = allScheduleRows.filter(
                                              (r) =>
                                                r.team.materia === interiorSubjectDraft &&
                                                isDateInInteriorPeriods(r.aula.data, [per])
                                            ).length;

                                            return (
                                              <div
                                                key={pIdx}
                                                className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs"
                                              >
                                                <span className="text-[10px] font-mono font-bold text-emerald-300">
                                                  Período #{pIdx + 1}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                  <span className="text-[10px] text-slate-300">De:</span>
                                                  <input
                                                    type="date"
                                                    value={per.dataInicio}
                                                    onChange={(e) => {
                                                      const v = e.target.value;
                                                      setInteriorPeriodsDraft((prev) =>
                                                        prev.map((item, i) =>
                                                          i === pIdx
                                                            ? {
                                                                dataInicio: v,
                                                                dataFim: !item.dataFim || item.dataFim < v ? v : item.dataFim
                                                              }
                                                            : item
                                                        )
                                                      );
                                                    }}
                                                    className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-white focus:border-emerald-400 focus:outline-none"
                                                  />
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                  <span className="text-[10px] text-slate-300">Até:</span>
                                                  <input
                                                    type="date"
                                                    value={per.dataFim}
                                                    min={per.dataInicio || undefined}
                                                    onChange={(e) => {
                                                      const v = e.target.value;
                                                      setInteriorPeriodsDraft((prev) =>
                                                        prev.map((item, i) => (i === pIdx ? { ...item, dataFim: v } : item))
                                                      );
                                                    }}
                                                    className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-white focus:border-emerald-400 focus:outline-none"
                                                  />
                                                </div>
                                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300">
                                                  {matchingLessonsCount} aula(s) de {interiorSubjectDraft} no CFTP
                                                </span>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setInteriorPeriodsDraft((prev) =>
                                                      prev.filter((_, i) => i !== pIdx)
                                                    )
                                                  }
                                                  className="ml-auto p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                                                  title="Remover período"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            );
                                          })}
                                          {interiorPeriodsDraft.length === 0 && (
                                            <div className="text-[11px] text-slate-400 italic py-1">
                                              Nenhum período informado. Salvar agora removerá a disponibilidade deste professor neste CFTP.
                                            </div>
                                          )}
                                        </div>

                                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                                          {savedDispsForProf.some((sd) => sd.materia === interiorSubjectDraft) && (
                                            <button
                                              type="button"
                                              disabled={savingInteriorProf}
                                              onClick={() => {
                                                setInteriorPeriodsDraft([]);
                                              }}
                                              className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 hover:bg-rose-500/20 text-rose-300 text-[11px] font-bold"
                                            >
                                              Limpar períodos
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            disabled={savingInteriorProf}
                                            onClick={() =>
                                              handleSaveAndAllocateInteriorProfessor(group.course, group.teams, prof)
                                            }
                                            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs flex items-center gap-1.5 shadow transition"
                                          >
                                            <Sparkles className="w-3.5 h-3.5" />
                                            <span>
                                              {savingInteriorProf
                                                ? 'Escalando no CFTP...'
                                                : interiorPeriodsDraft.length === 0
                                                ? 'Salvar Remoção'
                                                : 'Salvar e Escalar nas Aulas do CFTP'}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {(conflictsByCourseId.get(group.cursoId)?.length || 0) > 0 && (
                      <GlobalProfessorConflictsBanner
                        conflicts={conflictsByCourseId.get(group.cursoId)!}
                        title={`Conflitos de Horário de Docentes neste CFTP (${group.label})`}
                        subtitle="Foram detectados docentes escalados simultaneamente no mesmo dia e horário em turmas diferentes (incluindo coincidências com outros CFTPs, outras matérias ou CCT)."
                        compact
                        defaultExpanded
                        applyingConflictId={applyingConflictId}
                        applyingAll={applyingAllConflicts}
                        onApplySuggestion={handleApplyConflictSuggestion}
                        onApplyAllSuggestions={handleApplyAllConflictSuggestions}
                      />
                    )}

                    {groupWarnings.length > 0 && (
                      <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3 space-y-1 text-xs text-amber-200">
                        {groupWarnings.map((w, idx) => (
                          <div key={idx} className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Cards das Equipes Criadas no CFTP */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {visibleTeams.map((team) => {
                        const draft = getTeamDraft(team);
                        const teamTurmas = getEffectiveTeamTurmas(team, designacoesEquipeCftp);
                        const p01User = team.equipe01Id ? userById.get(team.equipe01Id) : undefined;
                        const subjEligible = getEligibleTeachersForSubject(team.materia);
                        const isDirty = Boolean(manualDrafts[team.id]);
                        const teamAulasCount =
                          Array.isArray(team.escalaAulas) && team.escalaAulas.length > 0
                            ? team.escalaAulas.length
                            : extractTurmaLessonsFromCourse(group.course, teamTurmas, team.materia).length;
                        const teamMudancasCount = (team.escalaAulas || []).reduce(
                          (acc, a) => acc + (a.mudancas?.length || 0),
                          0
                        );

                        const renderPostSelector = (
                          posto: '02' | '03' | '04',
                          value: string,
                          onChange: (val: string) => void
                        ) => {
                          const otherIds = new Set(
                            [
                              team.equipe01Id,
                              posto !== '02' ? draft.prof02Id : '',
                              posto !== '03' ? draft.prof03Id : '',
                              posto !== '04' && draft.qtdProfessores >= 4 ? draft.prof04Id : ''
                            ].filter(Boolean)
                          );

                          const sortedOpts = [...subjEligible]
                            .filter((u) => !otherIds.has(u.id))
                            .sort((a, b) => {
                              const aC = canTeacherLevelAssumePost(a.teacherLevel, posto) ? 0 : 1;
                              const bC = canTeacherLevelAssumePost(b.teacherLevel, posto) ? 0 : 1;
                              if (aC !== bC) return aC - bC;
                              return a.name.localeCompare(b.name, 'pt-BR');
                            });

                          const chosenUser = value ? userById.get(value) : undefined;
                          const chosenWillingM = chosenUser
                            ? isProfessorWillingToExceedMonthlyCap(chosenUser, team.materia)
                            : false;

                          return (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <label className="text-[11px] font-bold text-slate-300">
                                  Professor {posto}
                                </label>
                                {chosenUser && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-mono font-bold text-amber-300">
                                      [{getProfessorSiglaDisplay(chosenUser)}]
                                    </span>
                                    {renderLotacaoBadge(chosenUser.professorLotacao)}
                                    <span
                                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                                        chosenWillingM
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                          : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                      }`}
                                      title="Preferência em Meu Perfil: Disposto a exceder honorários mensais"
                                    >
                                      Exceder mês: {chosenWillingM ? 'SIM' : 'NÃO'}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <select
                                value={value}
                                onChange={(e) => onChange(e.target.value)}
                                className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
                              >
                                <option value="">— Não definido (escolher ou usar Completar equipes) —</option>
                                {sortedOpts.map((u) => {
                                  const lvl = normalizeTeacherLevel(u.teacherLevel);
                                  const compat = canTeacherLevelAssumePost(lvl, posto);
                                  const canExM = isProfessorWillingToExceedMonthlyCap(u, team.materia);
                                  return (
                                    <option key={u.id} value={u.id}>
                                      [{getProfessorSiglaDisplay(u)}] {u.name} • Prof {lvl} •{' '}
                                      {u.professorLotacao || 'S/Lot'} ({getAnnualHours(u)}h/ano) • Exceder mês:{' '}
                                      {canExM ? 'SIM' : 'NÃO'}
                                      {!compat ? ` [Numérica > ${posto}]` : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          );
                        };

                        // Aviso em tempo real caso inclusão manual de 02/03/04 exceda limite mensal/anual de docente que marcou NÃO
                        const teamManualLessons = group.course
                          ? extractTurmaLessonsFromCourse(group.course, teamTurmas, team.materia)
                          : [];
                        const manualDraftMembersToWarn: Array<{ posto: '02' | '03' | '04'; user: User }> = [];
                        if (draft.prof02Id) {
                          const u2 = userById.get(draft.prof02Id);
                          if (u2) manualDraftMembersToWarn.push({ posto: '02', user: u2 });
                        }
                        if (draft.prof03Id) {
                          const u3 = userById.get(draft.prof03Id);
                          if (u3) manualDraftMembersToWarn.push({ posto: '03', user: u3 });
                        }
                        if (draft.qtdProfessores === 4 && draft.prof04Id) {
                          const u4 = userById.get(draft.prof04Id);
                          if (u4) manualDraftMembersToWarn.push({ posto: '04', user: u4 });
                        }
                        const manualRefusalExcessAlerts =
                          group.course && manualDraftMembersToWarn.length > 0 && teamManualLessons.length > 0
                            ? detectTeamHonorariosExcessWarnings({
                                course: group.course,
                                materia: team.materia,
                                lessons: teamManualLessons,
                                members: manualDraftMembersToWarn,
                                allSystemTeams: equipesProfessoresCftp,
                                excludeTeamIds: [team.id],
                                teachersPool,
                                horasAulaRecords,
                                aulasSessoes,
                                cctCalendarioAulas,
                                isAulaConjunta: Boolean(team.aulaConjunta)
                              }).filter(
                                (a) =>
                                  (!a.willingMonthly && a.exceededMonths.length > 0) ||
                                  (!a.willingAnnual && a.exceededYears.length > 0)
                              )
                            : [];

                        // Verifica conflito global em tempo real caso o gestor esteja alterando Prof 02/03/04 manualmente
                        const manualDraftGlobalConflicts = (() => {
                          if (!isDirty || !group.course || teamManualLessons.length === 0) return [];
                          const p02U = draft.prof02Id ? userById.get(draft.prof02Id) : undefined;
                          const p03U = draft.prof03Id ? userById.get(draft.prof03Id) : undefined;
                          const p04U =
                            draft.qtdProfessores === 4 && draft.prof04Id
                              ? userById.get(draft.prof04Id)
                              : undefined;
                          const tempTeam: EquipeProfessoresCursoFormacao = {
                            ...team,
                            turmas: teamTurmas,
                            qtdProfessores: draft.qtdProfessores,
                            equipe02Id: p02U?.id,
                            equipe02: p02U?.name,
                            equipe03Id: p03U?.id,
                            equipe03: p03U?.name,
                            equipe04Id: draft.qtdProfessores === 4 ? p04U?.id : undefined,
                            equipe04: draft.qtdProfessores === 4 ? p04U?.name : undefined
                          };
                          tempTeam.escalaAulas = buildManualTeamSchedule(
                            tempTeam,
                            group.course,
                            teachersPool,
                            designacoesEquipeCftp
                          );
                          return detectGlobalProfessorScheduleConflicts({
                            courses: formacaoCourses,
                            allSystemTeams: equipesProfessoresCftp,
                            designacoes: designacoesEquipeCftp,
                            teachersPool,
                            horasAulaRecords,
                            aulasSessoes,
                            interiorAvailabilities: disponibilidadesInterior,
                            cctCalendarioAulas,
                            draftTeamsOverride: [tempTeam],
                            preferredCursoId: team.cursoId,
                            formatCourseLabel: formatCftpCourseLabel
                          }).filter((c) => c.aulaA.equipeId === team.id || c.aulaB.equipeId === team.id);
                        })();

                        return (
                          <div
                            key={team.id}
                            className={`bg-slate-950 border rounded-xl p-4 space-y-3 ${
                              team.aulaConjunta ? 'border-indigo-500/50' : 'border-slate-800'
                            }`}
                          >
                            {/* Header da Equipe */}
                            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-black text-white">
                                    Equipe {team.apelidoEquipe}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono text-[10px] font-bold">
                                    {team.materia}
                                  </span>
                                  {team.aulaConjunta && (
                                    <span
                                      className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/60 text-indigo-200 text-[10px] font-extrabold uppercase tracking-wide"
                                      title={
                                        team.aulaConjuntaMarcadoPorNome
                                          ? `Designada como Aula conjunta por ${team.aulaConjuntaMarcadoPorNome}`
                                          : 'Designada pelo gestor como Aula conjunta'
                                      }
                                    >
                                      Aula conjunta
                                    </span>
                                  )}
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {teamAulasCount} aula(s) ({teamAulasCount * 2}h)
                                  </span>
                                  {teamMudancasCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold">
                                      {teamMudancasCount} mudança(s)
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                  <span className="text-slate-400">Turmas:</span>
                                  {teamTurmas.length > 0 ? (
                                    teamTurmas.map((t) => (
                                      <span
                                        key={t}
                                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-mono font-bold"
                                      >
                                        {fmtTurma(t, group.cursoId)}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-rose-400 font-semibold">
                                      Nenhuma turma vinculada (edite a equipe)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono">
                                  Período: {formatBrDate(team.data1)} a {formatBrDate(team.data2)}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditTeam(team)}
                                  className="p-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-amber-400 transition"
                                  title="Editar Professor 01 e Turmas da equipe"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteTeam(team)}
                                  className="p-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-rose-400 transition"
                                  title="Excluir equipe"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Professor(es) 01 (fixos por período da criação da equipe) */}
                            <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-lg px-3 py-2 flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1 flex-1 min-w-0">
                                <div className="text-[10px] font-bold uppercase text-emerald-400">
                                  {(() => {
                                    const p01s = getEffectiveTeamPeriodosProf01(team, userById);
                                    return p01s.length > 1
                                      ? `Professores 01 (${p01s.length} períodos)`
                                      : 'Professor 01 (Chefe)';
                                  })()}
                                </div>
                                {(() => {
                                  const p01s = getEffectiveTeamPeriodosProf01(team, userById);
                                  if (p01s.length <= 1) {
                                    return (
                                      <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                                        <span>{p01User?.name || team.equipe01 || 'Não definido'}</span>
                                        {(p01User || team.equipe01) && (
                                          <span className="font-mono text-[10px] text-amber-300">
                                            [{getProfessorSiglaDisplay(p01User, team.equipe01)}]
                                          </span>
                                        )}
                                        {p01User && renderLotacaoBadge(p01User.professorLotacao)}
                                      </div>
                                    );
                                  }
                                  return (
                                    <div className="space-y-1">
                                      {p01s.map((pItem, pIdx) => {
                                        const uItem = pItem.prof01Id ? userById.get(pItem.prof01Id) : undefined;
                                        return (
                                          <div key={pIdx} className="text-[11px] font-bold text-white flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-emerald-500/30 text-emerald-300">
                                              {formatBrDate(pItem.dataInicio)} a {formatBrDate(pItem.dataFim)}
                                            </span>
                                            <span>{uItem?.name || pItem.prof01Nome}</span>
                                            <span className="font-mono text-[10px] text-amber-300">
                                              [{pItem.prof01Sigla || getProfessorSiglaDisplay(uItem, pItem.prof01Nome)}]
                                            </span>
                                            {uItem && renderLotacaoBadge(uItem.professorLotacao)}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  );
                                })()}
                              </div>
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 cursor-pointer select-none shrink-0">
                                <input
                                  type="checkbox"
                                  checked={draft.qtdProfessores === 4}
                                  onChange={(e) =>
                                    updateTeamDraft(team, {
                                      qtdProfessores: e.target.checked ? 4 : 3,
                                      prof04Id: e.target.checked ? draft.prof04Id : ''
                                    })
                                  }
                                  className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
                                />
                                <span>Incluir Prof. 04</span>
                              </label>
                            </div>

                            {/* Seletores Manuais para Prof 02, 03 e (caso haja) 04 */}
                            <div className="space-y-2.5">
                              {renderPostSelector('02', draft.prof02Id, (val) =>
                                updateTeamDraft(team, { prof02Id: val })
                              )}
                              {renderPostSelector('03', draft.prof03Id, (val) =>
                                updateTeamDraft(team, { prof03Id: val })
                              )}
                              {draft.qtdProfessores === 4 &&
                                renderPostSelector('04', draft.prof04Id, (val) =>
                                  updateTeamDraft(team, { prof04Id: val })
                                )}
                            </div>

                            {manualRefusalExcessAlerts.length > 0 && (
                              <div className="bg-amber-950/60 border border-amber-500/50 rounded-lg p-2.5 text-[10px] text-amber-100 space-y-1">
                                <div className="font-bold text-amber-300 flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Aviso de Inclusão Manual — Limite de Honorários (opção NÃO)</span>
                                </div>
                                {manualRefusalExcessAlerts.map((a) => (
                                  <div key={`${a.posto}-${a.professorId}`}>
                                    <strong>
                                      Prof. {a.posto} {a.professorNome} [{a.professorSigla}]
                                    </strong>{' '}
                                    marcou <strong>NÃO</strong> para exceder honorários, porém esta inclusão manual ultrapassa o limite em:{' '}
                                    <span className="font-mono text-amber-200">
                                      {[
                                        ...(!a.willingMonthly
                                          ? a.exceededMonths.map(
                                              (m) =>
                                                `${m.mes.slice(5, 7)}/${m.mes.slice(0, 4)} (${m.horasComEquipe}h > ${m.limiteMensal || getCftpMonthlyHourLimit(m.mes.slice(0, 4))}h)`
                                            )
                                          : []),
                                        ...(!a.willingAnnual
                                          ? a.exceededYears.map(
                                              (y) => `Ano ${y.ano} (${y.horasComEquipe}h > ${y.limiteAnual || getCftpAnnualHourLimit(y.ano)}h)`
                                            )
                                          : [])
                                      ].join('; ')}
                                    </span>
                                    . A inclusão manual continua permitida caso confirme ao salvar.
                                  </div>
                                ))}
                              </div>
                            )}

                            {manualDraftGlobalConflicts.length > 0 && (
                              <div className="bg-rose-950/75 border-2 border-rose-500 rounded-xl p-3 text-[11px] text-rose-100 space-y-2">
                                <div className="font-black text-white flex items-center gap-1.5">
                                  <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0 animate-pulse" />
                                  <span>
                                    CONFLITO GLOBAL DETECTADO ({manualDraftGlobalConflicts.length} aula(s)) — Alteração manual colide com outra turma/CFTP/matéria!
                                  </span>
                                </div>
                                <div className="space-y-1.5">
                                  {manualDraftGlobalConflicts.slice(0, 4).map((mc) => {
                                    const otherSide = mc.aulaA.equipeId === team.id ? mc.aulaB : mc.aulaA;
                                    const thisSide = mc.aulaA.equipeId === team.id ? mc.aulaA : mc.aulaB;
                                    const sub = mc.suggestion.substituto;
                                    return (
                                      <div
                                        key={mc.id}
                                        className="bg-slate-950/85 border border-rose-500/40 rounded-lg p-2 space-y-1 text-[10px]"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                          <span className="font-bold text-white">
                                            {mc.professorNome} [{mc.professorSigla}] • {formatBrDate(mc.data)} {mc.horario}
                                          </span>
                                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-black uppercase text-[9px]">
                                            {mc.scopeLabel}
                                          </span>
                                        </div>
                                        <div className="text-rose-200">
                                          Turma <strong>{thisSide.turma}</strong> (P{thisSide.posto}) conflita com{' '}
                                          <strong>{otherSide.cursoNome}</strong> • {otherSide.materia} •{' '}
                                          <strong>Turma {otherSide.turma}</strong> (
                                          {otherSide.posto === 'CCT' ? 'CCT' : `P${otherSide.posto}`}).
                                        </div>
                                        <div className="text-emerald-300">
                                          <strong>Sugestão:</strong> alterar{' '}
                                          <strong>
                                            Turma {mc.suggestion.turmaAlterada.turma} ({mc.suggestion.turmaAlterada.cursoNome} • P{mc.suggestion.turmaAlterada.posto})
                                          </strong>
                                          {sub
                                            ? ` → substituir por ${sub.professorNome} [${sub.professorSigla}] (${sub.horasMesDepois}h/mês).`
                                            : ' → sem substituto automático livre neste horário.'}
                                        </div>
                                      </div>
                                    );
                                  })}
                                  {manualDraftGlobalConflicts.length > 4 && (
                                    <div className="text-[10px] font-bold text-rose-300">
                                      +{manualDraftGlobalConflicts.length - 4} conflito(s) adicional(is) — todos serão detalhados ao salvar.
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                              <span className="text-[10px] text-slate-500">
                                {isDirty ? 'Alterações pendentes nesta equipe' : 'Escala salva'}
                              </span>
                              <button
                                type="button"
                                disabled={savingTeamId === team.id}
                                onClick={() => handleSaveManualTeamMembers(team, group.course)}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition ${
                                  isDirty
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                                } disabled:opacity-50`}
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>
                                  {savingTeamId === team.id ? 'Salvando...' : 'Salvar Professores'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Resumo de Distribuição de Aulas por Professor (Limite Mensal & Justiça) */}
                    {groupSummaries.length > 0 && (() => {
                      const groupMonthlyLimit = getCftpMonthlyHourLimit(group.course?.startDate || new Date().getFullYear());
                      const groupMonthlyLessons = Math.floor(groupMonthlyLimit / 2);
                      return (
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            <span>
                              Distribuição de Carga Horária por Professor neste CFTP ({groupSummaries.length} docente(s))
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            Limite mensal alvo:{' '}
                            <strong className="text-emerald-300">≤ {groupMonthlyLimit}h/mês</strong> ({groupMonthlyLessons} aulas)
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                              <tr>
                                <th className="py-2 px-3">Professor / Sigla</th>
                                <th className="py-2 px-3">Lotação</th>
                                <th className="py-2 px-3">Equipes / Postos</th>
                                <th className="py-2 px-3 text-center">Total Aulas</th>
                                <th className="py-2 px-3 text-center">Total Horas</th>
                                <th className="py-2 px-3 text-center">Pico Mensal</th>
                                <th className="py-2 px-3">Detalhamento Mensal</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {groupSummaries.map((s) => {
                                const hasAnyMonthOver = (Object.entries(s.horasPorMes) as [string, number][]).some(
                                  ([m, hrs]) => Number(hrs) > getCftpMonthlyHourLimit(m.slice(0, 4))
                                );
                                return (
                                <tr key={s.professorId} className="hover:bg-slate-900/50">
                                  <td className="py-2 px-3">
                                    <span className="font-mono font-black text-amber-300 mr-1.5">
                                      [{s.sigla}]
                                    </span>
                                    <span className="font-semibold text-slate-100">{s.nome}</span>
                                  </td>
                                  <td className="py-2 px-3">{renderLotacaoBadge(s.lotacao)}</td>
                                  <td className="py-2 px-3 text-slate-300">
                                    {s.equipesParticipadas.join(', ')}{' '}
                                    <span className="text-slate-500 font-mono">
                                      (P{s.postosAssumidos.join('/P')})
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono font-bold text-slate-200">
                                    {s.totalAulas}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono font-bold text-amber-300">
                                    {s.totalHoras} h/a
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <span
                                      className={`inline-flex px-2 py-0.5 rounded font-mono font-bold border ${
                                        !hasAnyMonthOver
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                          : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                      }`}
                                    >
                                      {s.picoMensalHoras} h/mês
                                    </span>
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="flex flex-wrap gap-1">
                                      {(Object.entries(s.horasPorMes) as [string, number][])
                                        .sort(([a], [b]) => a.localeCompare(b))
                                        .map(([m, hrs]) => (
                                          <span
                                            key={m}
                                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                                              Number(hrs) <= getCftpMonthlyHourLimit(m.slice(0, 4))
                                                ? 'bg-slate-900 text-slate-300 border-slate-700'
                                                : 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                                            }`}
                                          >
                                            {formatMesLabel(m)}: {hrs}h
                                          </span>
                                        ))}
                                    </div>
                                  </td>
                                </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      );
                    })()}

                    {/* LISTA DE HORÁRIOS DOS PROFESSORES (FILTRÁVEL POR TURMA OU POR EQUIPE + COLUNA SEPARADA DE MUDANÇAS) */}
                    <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                      <div className="px-4 py-3.5 bg-slate-900/90 border-b border-slate-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-black text-white flex items-center gap-1.5 uppercase tracking-wider">
                              <Calendar className="w-4 h-4 text-amber-400" />
                              <span>
                                Lista de Horários dos Professores — {group.label} ({filteredScheduleRows.length} aula(s))
                              </span>
                            </h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Filtre por <strong className="text-amber-300">Equipe</strong> ou por{' '}
                              <strong className="text-amber-300">Turma</strong>. As mudanças de professores aparecem na coluna separada <strong>Mudanças</strong> com sigla, data, hora e turma.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={filteredScheduleRows.length === 0}
                            onClick={() => {
                              const eqName = eqFilterVal
                                ? visibleTeams.find((t) => t.id === eqFilterVal)?.apelidoEquipe || 'Selecionada'
                                : 'Todas';
                              handlePrintScheduleList(
                                group.label,
                                filteredScheduleRows,
                                eqName,
                                turmaFilterVal ? fmtTurma(turmaFilterVal, group.cursoId) : 'Todas'
                              );
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-amber-300 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Imprimir Lista</span>
                          </button>
                        </div>

                        {/* Filtros da Lista */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                              <Filter className="w-3 h-3 text-amber-400" /> Filtrar por Equipe
                            </label>
                            <select
                              value={eqFilterVal}
                              onChange={(e) =>
                                setScheduleFilterEquipe((prev) => ({
                                  ...prev,
                                  [group.cursoId]: e.target.value
                                }))
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                            >
                              <option value="">Todas as equipes ({visibleTeams.length})</option>
                              {visibleTeams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  Equipe {t.apelidoEquipe} ({t.materia}) — P01: {t.equipe01 || '—'}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                              <Layers className="w-3 h-3 text-amber-400" /> Filtrar por Turma
                            </label>
                            <select
                              value={turmaFilterVal}
                              onChange={(e) =>
                                setScheduleFilterTurma((prev) => ({
                                  ...prev,
                                  [group.cursoId]: e.target.value
                                }))
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                            >
                              <option value="">Todas as turmas ({allTurmasInGroup.length})</option>
                              {allTurmasInGroup.map((tr) => (
                                <option key={tr} value={tr}>
                                  Turma {fmtTurma(tr, group.cursoId)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-amber-400" /> Filtrar por Mês
                            </label>
                            <select
                              value={mesFilterVal}
                              onChange={(e) =>
                                setScheduleFilterMes((prev) => ({
                                  ...prev,
                                  [group.cursoId]: e.target.value
                                }))
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                            >
                              <option value="">Todos os meses</option>
                              {availableMonths.map((m) => (
                                <option key={m} value={m}>
                                  {formatMesLabel(m)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-end">
                            <label className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-xs text-slate-200 cursor-pointer hover:border-cyan-500/50">
                              <input
                                type="checkbox"
                                checked={onlyMud}
                                onChange={(e) =>
                                  setScheduleOnlyMudancas((prev) => ({
                                    ...prev,
                                    [group.cursoId]: e.target.checked
                                  }))
                                }
                                className="rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                              />
                              <span className="font-semibold">Somente com mudanças</span>
                            </label>
                          </div>
                        </div>
                      </div>

                      {filteredScheduleRows.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400">
                          Nenhuma aula encontrada para os filtros selecionados. Verifique se as equipes possuem turmas vinculadas com horário importado no CFTP.
                        </div>
                      ) : (
                        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                          <table className="w-full text-left text-xs text-slate-200">
                            <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0 z-10">
                              <tr>
                                <th className="py-2.5 px-3">Data</th>
                                <th className="py-2.5 px-3">Horário</th>
                                <th className="py-2.5 px-3">Turma</th>
                                <th className="py-2.5 px-3">Equipe / Matéria</th>
                                <th className="py-2.5 px-3">Professores</th>
                                <th className="py-2.5 px-3 bg-cyan-950/40 text-cyan-300 border-l border-cyan-500/30">
                                  Mudanças (Sigla • Data • Hora • Turma)
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {filteredScheduleRows.map(({ team, aula }, rowIdx) => {
                                const hasMud = Array.isArray(aula.mudancas) && aula.mudancas.length > 0;
                                const rowIso = normalizeScheduleDateIso(aula.data);
                                const rowSlot = normalizeHorarioSlot(aula.horario).slotKey;
                                const rowConflicts =
                                  conflictIndexByTeamLesson.get(
                                    `${team.id}|${rowIso}|${rowSlot}|${canonicalTurmaKey(aula.turma)}`
                                  ) || [];
                                const hasRowConflict = rowConflicts.length > 0;
                                const conflictedProfIdsInRow = new Set(rowConflicts.map((rc) => rc.professorId));

                                const profEntries = [
                                  { posto: '01', id: aula.prof01Id, nome: aula.prof01Nome, sigla: aula.prof01Sigla },
                                  { posto: '02', id: aula.prof02Id, nome: aula.prof02Nome, sigla: aula.prof02Sigla },
                                  { posto: '03', id: aula.prof03Id, nome: aula.prof03Nome, sigla: aula.prof03Sigla },
                                  { posto: '04', id: aula.prof04Id, nome: aula.prof04Nome, sigla: aula.prof04Sigla }
                                ].filter((p) => Boolean(p.nome || p.sigla));

                                return (
                                  <tr
                                    key={`${team.id}-${aula.key}-${rowIdx}`}
                                    className={
                                      hasRowConflict
                                        ? 'bg-rose-950/40 hover:bg-rose-950/55 border-l-4 border-l-rose-500'
                                        : hasMud
                                        ? 'bg-cyan-950/15 hover:bg-cyan-950/25'
                                        : 'hover:bg-slate-900/50'
                                    }
                                  >
                                    <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                                      <div className="font-bold text-slate-100">{formatBrDate(aula.data)}</div>
                                      <div className="text-[10px] text-slate-500">{formatWeekdayShort(aula.data)}</div>
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-amber-300 whitespace-nowrap">
                                      {aula.horario}
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono font-black text-amber-300">
                                        {fmtTurma(aula.turma, team.cursoId)}
                                      </span>
                                      {aula.sala && (
                                        <div className="text-[10px] text-slate-500 mt-0.5">{aula.sala}</div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <div className="font-bold text-white flex items-center gap-1.5">
                                        <span>{team.apelidoEquipe}</span>
                                        {(aula.aulaConjunta || team.aulaConjunta) && (
                                          <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-[9px] font-extrabold uppercase">
                                            Aula conjunta
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] font-mono text-amber-400">{team.materia}</div>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      {profEntries.length === 0 ? (
                                        <span className="text-slate-500">—</span>
                                      ) : (
                                        <div className="space-y-1">
                                          {profEntries.map((pe) => {
                                            const uObj = pe.id ? userById.get(pe.id) : undefined;
                                            const isProfConflicted = Boolean(
                                              pe.id && conflictedProfIdsInRow.has(pe.id)
                                            );
                                            return (
                                              <div
                                                key={pe.posto}
                                                className={`flex flex-wrap items-center gap-1.5 text-[11px] ${
                                                  isProfConflicted
                                                    ? 'bg-rose-900/50 border border-rose-500/70 rounded px-1.5 py-0.5'
                                                    : ''
                                                }`}
                                              >
                                                <span
                                                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-black ${
                                                    pe.posto === '01'
                                                      ? 'bg-emerald-500/20 text-emerald-300'
                                                      : pe.posto === '02'
                                                      ? 'bg-sky-500/20 text-sky-300'
                                                      : pe.posto === '03'
                                                      ? 'bg-amber-500/20 text-amber-300'
                                                      : 'bg-purple-500/20 text-purple-300'
                                                  }`}
                                                >
                                                  P{pe.posto}
                                                </span>
                                                <span className="font-mono font-bold text-amber-300">
                                                  [{pe.sigla || getProfessorSiglaDisplay(uObj, pe.nome)}]
                                                </span>
                                                <span className="text-slate-200">{pe.nome}</span>
                                                {uObj?.professorLotacao && renderLotacaoBadge(uObj.professorLotacao)}
                                                {isProfConflicted && (
                                                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                                                    CONFLITO
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </td>
                                    {/* COLUNA SEPARADA DE MUDANÇAS / CONFLITOS */}
                                    <td className="py-2.5 px-3 border-l border-cyan-500/20 bg-cyan-950/10 align-top space-y-1.5">
                                      {hasRowConflict && (
                                        <div className="space-y-1.5">
                                          {rowConflicts.map((rc) => {
                                            const otherSide =
                                              rc.aulaA.equipeId === team.id &&
                                              canonicalTurmaKey(rc.aulaA.turma) === canonicalTurmaKey(aula.turma)
                                                ? rc.aulaB
                                                : rc.aulaA;
                                            const sub = rc.suggestion.substituto;
                                            return (
                                              <div
                                                key={rc.id}
                                                className="bg-rose-950/90 border border-rose-500 rounded-lg px-2.5 py-1.5 space-y-1 text-[10px]"
                                              >
                                                <div className="font-black text-rose-200 flex items-center gap-1">
                                                  <AlertOctagon className="w-3 h-3 text-rose-400 shrink-0" />
                                                  <span>
                                                    Conflito [{rc.professorSigla}] com {otherSide.cursoNome} ({otherSide.materia} • Turma {fmtTurma(otherSide.turma, otherSide.cursoId)})
                                                  </span>
                                                </div>
                                                <div className="text-emerald-300">
                                                  <strong>Sugestão:</strong> alterar Turma {fmtTurma(rc.suggestion.turmaAlterada.turma, rc.suggestion.turmaAlterada.cursoId)} (P{rc.suggestion.turmaAlterada.posto})
                                                  {sub ? ` → ${sub.professorNome} [${sub.professorSigla}]` : ' (sem substituto livre)'}
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                      {hasMud ? (
                                        <div className="space-y-1.5">
                                          {aula.mudancas!.map((m, mIdx) => (
                                            <div
                                              key={mIdx}
                                              className="bg-amber-500/15 border border-amber-500/40 rounded-lg px-2.5 py-1.5 space-y-0.5"
                                            >
                                              <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-amber-200">
                                                <span className="font-mono text-[10px] px-1 rounded bg-amber-500 text-slate-950">
                                                  P{m.posto}
                                                </span>
                                                <span className="font-mono">
                                                  {m.anteriorSigla || '—'} → {m.novoSigla}
                                                </span>
                                              </div>
                                              <div className="text-[10px] font-mono text-slate-200">
                                                {formatBrDate(aula.data)} • {aula.horario} • Turma {fmtTurma(aula.turma, team.cursoId)}
                                              </div>
                                              {m.motivo && (
                                                <div className="text-[10px] text-amber-300/90">
                                                  {m.motivo}
                                                </div>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      ) : !hasRowConflict ? (
                                        <span className="text-slate-600 text-[11px]">Sem mudança</span>
                                      ) : null}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modal Confirmação >= Limite Anual para Professor 01 */}
      {pending240Confirm && (() => {
        const modalAnnualLimit = getCftpAnnualHourLimit(selectedCourse?.startDate || new Date().getFullYear());
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-amber-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-bold text-white">Atenção — Limite Anual de {modalAnnualLimit}h</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              O professor <strong>{pending240Confirm.profName}</strong> já possui{' '}
              <strong className="text-amber-300">{pending240Confirm.hours} h/a</strong> no ano corrente (igual ou superior a {modalAnnualLimit}h). Deseja confirmar a criação da equipe mesmo assim?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPending240Confirm(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setPending240Confirm(null);
                  if (formPreviewGlobalConflicts.length > 0) {
                    setPendingGlobalConflictConfirm(formPreviewGlobalConflicts);
                  } else if (prof01SlotWarnings.length > 0) {
                    setPendingSlotWarningConfirm(prof01SlotWarnings);
                  } else {
                    void executeSaveForm();
                  }
                }}
                disabled={savingForm}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Confirmar e Salvar</span>
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Modal Aviso Não Restritivo — Horário Indisponível do Professor 01 */}
      {pendingSlotWarningConfirm && pendingSlotWarningConfirm.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center gap-2.5 text-amber-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-bold text-white">
                Aviso — Horário Indisponível do Professor 01
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Esta equipe possui aulas em horário(s) que não atendem à preferência cadastrada pelo(s) Professor(es) 01 abaixo.{' '}
              <strong className="text-amber-300">Este aviso não é restritivo</strong> — você pode prosseguir normalmente com a criação/atualização da equipe.
            </p>
            <div className="space-y-2.5">
              {pendingSlotWarningConfirm.map((w) => (
                <div
                  key={w.profId}
                  className="bg-slate-950 border border-amber-500/30 rounded-xl p-3 space-y-1.5 text-xs"
                >
                  <div className="font-bold text-amber-200">
                    {w.profName} <span className="font-mono text-amber-400">[{w.profSigla}]</span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Horário(s) indisponível(is):{' '}
                    <strong className="text-amber-300">{w.blockedLabels.join(', ')}</strong>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {w.conflictingLessons.length} aula(s) conflitante(s) nesta equipe:
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {w.conflictingLessons.slice(0, 6).map((cl, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[10px] text-slate-200"
                      >
                        {formatBrDate(cl.data)} • {cl.ordinalLabel} • Turma {fmtTurma(cl.turma, selectedCourse?.id)}
                      </span>
                    ))}
                    {w.conflictingLessons.length > 6 && (
                      <span className="text-[10px] text-amber-300 font-semibold self-center">
                        +{w.conflictingLessons.length - 6} aula(s)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingSlotWarningConfirm(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-200"
              >
                Voltar e Revisar
              </button>
              <button
                type="button"
                onClick={executeSaveForm}
                disabled={savingForm}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Criar/Salvar Mesmo Assim</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Incisivo — Conflito Global de Horário ao Salvar Equipe (Formulário Prof. 01 + Turmas) */}
      {pendingGlobalConflictConfirm && pendingGlobalConflictConfirm.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border-2 border-rose-500 rounded-2xl w-full max-w-4xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <GlobalProfessorConflictsBanner
              conflicts={pendingGlobalConflictConfirm}
              title="CONFLITO CRÍTICO DE DOCENTE DETECTADO AO SALVAR EQUIPE"
              subtitle="Um ou mais professores desta equipe já possuem aula no mesmo dia e horário em outra turma, outra matéria, outro CFTP ou CCT. Revise abaixo os dados precisos das aulas, qual turma será alterada e quem é o professor indicado para substituição."
              defaultExpanded
            />
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingGlobalConflictConfirm(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
              >
                Voltar e Corrigir Equipe
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingGlobalConflictConfirm(null);
                  if (prof01SlotWarnings.length > 0) {
                    setPendingSlotWarningConfirm(prof01SlotWarnings);
                  } else {
                    void executeSaveForm();
                  }
                }}
                disabled={savingForm}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5"
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>Salvar Mesmo Assim (Resolver Depois)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Incisivo — Conflito Global de Horário ao Salvar Professores Manualmente (02/03/04) */}
      {pendingManualConflictConfirm && pendingManualConflictConfirm.conflicts.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border-2 border-rose-500 rounded-2xl w-full max-w-4xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <GlobalProfessorConflictsBanner
              conflicts={pendingManualConflictConfirm.conflicts}
              title={`CONFLITO CRÍTICO AO SALVAR PROFESSORES — EQUIPE ${pendingManualConflictConfirm.team.apelidoEquipe}`}
              subtitle="A seleção manual de docentes gera coincidência de mesmo professor no mesmo dia e horário em turmas diferentes (mesmo CFTP, outra matéria, outro CFTP ou CCT). Confira a sugestão de substituição antes de confirmar."
              defaultExpanded
            />
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingManualConflictConfirm(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
              >
                Voltar e Alterar Docentes
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingManualConflictConfirm;
                  setPendingManualConflictConfirm(null);
                  void handleSaveManualTeamMembers(target.team, target.course, true);
                }}
                disabled={Boolean(savingTeamId)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5"
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>Salvar Mesmo Assim</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
