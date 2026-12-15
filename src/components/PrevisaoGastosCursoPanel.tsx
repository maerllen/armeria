import React, { useMemo, useState } from 'react';
import {
  AcademyCourse,
  LessonPlan,
  LessonPlanItem,
  TurmaCftp,
  AlunoTurmaCftp,
  CourseClass,
  DesignacaoEquipeTurmaCftp,
  AmmunitionStock,
  Caliber,
  Weapon,
  Unit,
  GestaoCursosRemessa,
  GestaoCursosNivelEstoque,
  DEFAULT_SYSTEM_LOGO,
  isMeafUnitObj
} from '../types';
import {
  printDocumentInPage,
  escapeHtmlText,
  buildStandardDocumentTitle
} from '../utils/printHelper';
import {
  formatIsoToBrDate,
  normalizeDateToIso,
  doesLessonPlanMatchSubject,
  isCaliber12Gauge,
  normCftpTurmaKey,
  resolveCftpSlotFromRaw
} from '../utils/cftpScheduleFormat';
import {
  getCourseLinkedLessonPlans,
  resolveLessonPlanForCftpTurma
} from '../utils/cftpLessonPlanResolver';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import {
  Printer,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Filter,
  Disc,
  Crosshair,
  Users,
  Calendar,
  Layers,
  GraduationCap,
  CalendarClock,
  ArrowRight,
  Package,
  ArrowUpDown
} from 'lucide-react';

interface PrevisaoGastosCursoPanelProps {
  courses: AcademyCourse[];
  lessonPlans: LessonPlan[];
  turmasCftp: TurmaCftp[];
  alunosTurmaCftp: AlunoTurmaCftp[];
  courseClasses: CourseClass[];
  designacoes: DesignacaoEquipeTurmaCftp[];
  ammoStocks: AmmunitionStock[];
  calibers: Caliber[];
  weapons: Weapon[];
  units: Unit[];
  remessas?: GestaoCursosRemessa[];
  logoUrl?: string;
}

type ReportScopeMode = 'GERAL' | 'POR_CURSO' | 'PROXIMO_CURSO';

interface TurmaResolved {
  id: string;
  cursoId: string;
  cursoNome: string;
  turmaCodigo: string;
  qtdAlunos: number;
  months: string[]; // 'YYYY-MM'
}

export interface TrafficLightStatus {
  level: GestaoCursosNivelEstoque;
  label: string;
  message: string;
  remainingQty: number;
  remainingPct: number;
}

export function evaluateStockTrafficLight(
  available: number,
  needed: number,
  courseName: string
): TrafficLightStatus {
  const safeAvail = Number(available || 0);
  const safeNeed = Math.max(0, Number(needed || 0));
  const remainingQty = safeAvail - safeNeed;

  if (safeNeed === 0) {
    return {
      level: 'VERDE',
      label: 'Confortável',
      message: 'Estoque com sobra confortável, acima de 30% após curso de formação.',
      remainingQty: safeAvail,
      remainingPct: safeAvail > 0 ? 100 : 0
    };
  }

  if (safeAvail < safeNeed) {
    const pct = safeAvail > 0 ? Math.round((remainingQty / safeAvail) * 100) : -100;
    return {
      level: 'VERMELHO',
      label: 'Estoque Crítico',
      message: `Estoque crítico para o curso "${courseName || 'Curso de Formação'}"`,
      remainingQty,
      remainingPct: pct
    };
  }

  const remainingPct = safeAvail > 0 ? (remainingQty / safeAvail) * 100 : 0;
  if (remainingPct >= 30) {
    return {
      level: 'VERDE',
      label: 'Sobra ≥ 30%',
      message: 'Estoque com sobra confortável, acima de 30% após curso de formação.',
      remainingQty,
      remainingPct: Math.round(remainingPct * 10) / 10
    };
  }

  return {
    level: 'AMARELO',
    label: 'Atenção (< 30%)',
    message: 'Estoque ficará abaixo de 30% após o curso de formação.',
    remainingQty,
    remainingPct: Math.round(remainingPct * 10) / 10
  };
}

function normStr(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLiveFireLesson(lesson: LessonPlanItem): boolean {
  const cls = normStr(lesson.classification);
  const rangeAct = normStr(lesson.rangeActivityType);
  if (cls === 'TIRO' || rangeAct === 'TIRO') return true;
  if (Number(lesson.shotsPerStudent || 0) > 0) return true;
  return false;
}

export function isWeaponPracticeLesson(lesson: LessonPlanItem): boolean {
  const cls = normStr(lesson.classification);
  const rangeAct = normStr(lesson.rangeActivityType);
  const env = normStr(lesson.environment);
  return (
    isLiveFireLesson(lesson) ||
    cls === 'MANEJO' ||
    rangeAct === 'MANEJO' ||
    env === 'ESTANDE' ||
    (Array.isArray(lesson.weapons) && lesson.weapons.length > 0)
  );
}

export function computeLessonAmmoNeed(
  lesson: LessonPlanItem,
  qtdAlunos: number
): {
  shotsPerStudent: number;
  instructorShots: number;
  totalShots: number;
} {
  if (!isLiveFireLesson(lesson)) {
    return { shotsPerStudent: 0, instructorShots: 0, totalShots: 0 };
  }
  const perStudent = Math.max(0, Number(lesson.shotsPerStudent || 0));
  const inst =
    lesson.instructorShots !== undefined &&
    lesson.instructorShots !== null &&
    Number(lesson.instructorShots) > 0
      ? Math.ceil(Number(lesson.instructorShots))
      : perStudent > 0
        ? Math.ceil(perStudent / 2)
        : 0;
  const studentsTotal = Math.max(0, qtdAlunos) * perStudent;
  return {
    shotsPerStudent: perStudent,
    instructorShots: inst,
    totalShots: studentsTotal + inst
  };
}

function getTodayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function classifyFormationCourse(course: AcademyCourse, todayIso: string): 'EM_ANDAMENTO' | 'PROXIMO' | 'ENCERRADO' {
  const startIso = normalizeDateToIso(course.startDate);
  const endIso = normalizeDateToIso(course.endDate);
  if (startIso && startIso > todayIso) return 'PROXIMO';
  if (endIso && endIso < todayIso) return 'ENCERRADO';
  return 'EM_ANDAMENTO';
}

function extractYearFromCourse(course: AcademyCourse, plans: LessonPlan[]): string {
  if (course.startDate && /^\d{4}/.test(course.startDate)) return course.startDate.slice(0, 4);
  if (course.endDate && /^\d{4}/.test(course.endDate)) return course.endDate.slice(0, 4);
  const linkedPlan = getCourseLinkedLessonPlans(course, plans)[0];
  if (linkedPlan?.year) return String(linkedPlan.year);
  if (course.createdAt && /^\d{4}/.test(course.createdAt)) return course.createdAt.slice(0, 4);
  return String(new Date().getFullYear());
}

function parseMonthFromDateStr(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}`;
  return null;
}

const MONTH_NAMES: Record<string, string> = {
  '01': 'Janeiro',
  '02': 'Fevereiro',
  '03': 'Março',
  '04': 'Abril',
  '05': 'Maio',
  '06': 'Junho',
  '07': 'Julho',
  '08': 'Agosto',
  '09': 'Setembro',
  '10': 'Outubro',
  '11': 'Novembro',
  '12': 'Dezembro'
};

function formatYearMonth(ym: string): string {
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES[m] || m}/${y}`;
}

function getLessonCalibers(lesson: LessonPlanItem): string[] {
  const set = new Set<string>();
  if (Array.isArray(lesson.weapons) && lesson.weapons.length > 0) {
    for (const w of lesson.weapons) {
      if (w.caliberName && w.caliberName.trim()) {
        set.add(w.caliberName.trim());
      }
    }
  }
  if (set.size === 0 && lesson.caliberName && lesson.caliberName.trim()) {
    set.add(lesson.caliberName.trim());
  }
  if (set.size === 0) {
    set.add('Calibre não especificado');
  }
  return Array.from(set);
}

/**
 * Resolve a descrição da arma de tiro da aula (ex.: "TIRO DE REVÓLVER", "TIRO DE ESPINGARDA").
 */
function buildShotWeaponDescription(
  lesson: LessonPlanItem,
  targetCaliber: string
): { primaryDesc: string; weaponDetail: string } {
  const normCal = normStr(targetCaliber);
  const weaponsArr = Array.isArray(lesson.weapons) ? lesson.weapons : [];
  const matchedWeapon =
    weaponsArr.find((w) => normStr(w.caliberName) === normCal) ||
    weaponsArr[0] ||
    null;

  const rawType = String(matchedWeapon?.weaponType || lesson.weaponType || '').trim();
  const rawModel = String(matchedWeapon?.weaponModel || lesson.weaponModel || '').trim();
  const rawUsed = String(lesson.weaponUsed || '').trim();
  const rawTitle = String(lesson.title || lesson.name || '').trim();

  let primaryDesc = '';
  if (rawType) {
    primaryDesc = `TIRO DE ${rawType.toUpperCase()}`;
  } else if (rawUsed) {
    const up = rawUsed.toUpperCase();
    primaryDesc = up.startsWith('TIRO') ? up : `TIRO DE ${up}`;
  } else if (rawTitle) {
    const up = rawTitle.toUpperCase();
    primaryDesc = up.startsWith('TIRO') ? up : `TIRO — ${up}`;
  } else {
    primaryDesc = `TIRO DE ${targetCaliber.toUpperCase()}`;
  }

  const detailParts: string[] = [];
  if (rawModel) detailParts.push(rawModel);
  if (rawTitle && normStr(rawTitle) !== normStr(primaryDesc)) detailParts.push(rawTitle);

  return {
    primaryDesc,
    weaponDetail: detailParts.join(' • ')
  };
}

/**
 * Calcula munições com margem de segurança (+10%) e arredondamento em múltiplos de 50
 * (ou múltiplos de 25 para calibre 12 GA), retornando também o número de caixas a separar.
 */
function computeAmmoSeparationWithBoxes(
  baseShots: number,
  caliberName: string,
  weaponDesc: string
): {
  baseShots: number;
  withSafetyMargin: number;
  roundedAmmo: number;
  boxSize: 25 | 50;
  boxesCount: number;
  is12Ga: boolean;
} {
  const cleanBase = Math.max(0, Math.ceil(Number(baseShots || 0)));
  const is12Ga = isCaliber12Gauge(caliberName) || isCaliber12Gauge(weaponDesc);
  const boxSize: 25 | 50 = is12Ga ? 25 : 50;

  if (cleanBase <= 0) {
    return {
      baseShots: 0,
      withSafetyMargin: 0,
      roundedAmmo: 0,
      boxSize,
      boxesCount: 0,
      is12Ga
    };
  }

  const withSafetyMargin = Math.ceil(Number((cleanBase * 1.1).toFixed(6)));
  const roundedAmmo = Math.ceil(withSafetyMargin / boxSize) * boxSize;
  const boxesCount = roundedAmmo / boxSize;

  return {
    baseShots: cleanBase,
    withSafetyMargin,
    roundedAmmo,
    boxSize,
    boxesCount,
    is12Ga
  };
}

interface CaliberForecastRow {
  calKey: string;
  caliberName: string;
  neededAmmo: number;
  studentShots: number;
  instructorShots: number;
  lessonsCount: number;
  currentVaultAmmo: number;
  priorCoursesDeduction: number;
  availableAmmo: number; // estoque atual (ou projetado na data de início do próximo curso)
  sobraAposCurso: number;
  traffic: TrafficLightStatus;
  maxSimultaneousWeapons: number;
  totalWeaponsMeaf: number;
}

interface TurmaForecastRow {
  key: string;
  cursoId: string;
  cursoNome: string;
  turmaCodigo: string;
  qtdAlunos: number;
  liveFireLessonsCount: number;
  studentShots: number;
  instructorShots: number;
  totalShots: number;
  caliberBreakdown: Array<{ caliberName: string; shots: number }>;
}

interface WeaponSpecForecastRow {
  label: string;
  caliber: string;
  maxStudentsInSingleTurma: number;
  totalTurmasUsing: number;
  totalMeafRegistered: number;
}

interface LessonForecastRow {
  courseId: string;
  courseName: string;
  lessonNumber: number;
  lessonTitle: string;
  calibers: string[];
  turmasCount: number;
  totalStudents: number;
  shotsPerStudent: number;
  instructorShotsPerTurma: number;
  totalShots: number;
  maxWeaponsNeeded: number;
}

interface TurmaLessonSeparationRow {
  key: string;
  courseId: string;
  courseName: string;
  turmaCodigo: string;
  qtdAlunos: number;
  lessonNumber: number;
  weaponShotDesc: string;
  weaponDetail: string;
  caliberName: string;
  studentShots: number;
  instructorShots: number;
  baseShots: number;
  withSafetyMargin: number;
  roundedAmmo: number;
  boxSize: 25 | 50;
  boxesCount: number;
  is12Ga: boolean;
  lessonDateIso: string;
  lessonDateBr: string;
  formattedLine: string;
}

interface ComputedForecastData {
  courseLabel: string;
  isProjectedStock: boolean;
  projectionStartDateBr: string;
  caliberRows: CaliberForecastRow[];
  weaponSpecsRows: WeaponSpecForecastRow[];
  lessonRows: LessonForecastRow[];
  turmaRows: TurmaForecastRow[];
  turmaLessonSeparationRows: TurmaLessonSeparationRow[];
  totalAmmoNeeded: number;
  totalAmmoAvailable: number;
  totalSobra: number;
  totalStudents: number;
  turmasCount: number;
  maxStudentsInTurma: number;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
}

function resolveTurmasForCourses(
  targetCourses: AcademyCourse[],
  turmasCftp: TurmaCftp[],
  alunosTurmaCftp: AlunoTurmaCftp[],
  courseClasses: CourseClass[],
  designacoes: DesignacaoEquipeTurmaCftp[]
): TurmaResolved[] {
  const out: TurmaResolved[] = [];

  for (const course of targetCourses) {
    const cTurmas = turmasCftp.filter((t) => t.cursoId === course.id);
    const cClasses = courseClasses.filter((cc) => cc.courseId === course.id);
    const seenNames = new Set<string>();

    for (const t of cTurmas) {
      const turmaKey = normStr(t.turma);
      seenNames.add(turmaKey);
      const alunosCount = alunosTurmaCftp.filter(
        (a) =>
          (a.turmaCftpId && a.turmaCftpId === t.id) ||
          (a.cursoId === course.id && normStr(a.turma) === turmaKey)
      ).length;

      const monthsSet = new Set<string>();
      (course.moduleSchedule || []).forEach((row) => {
        if (normStr(row.turma) === turmaKey) {
          const ym = parseMonthFromDateStr(row.data);
          if (ym) monthsSet.add(ym);
        }
      });
      designacoes
        .filter((d) => d.cursoId === course.id && normStr(d.turma) === turmaKey)
        .forEach((d) => {
          [d.primeiraAula, d.ultimaAula, d.primeiraAulaTurma, d.ultimaAulaTurma].forEach((dt) => {
            const ym = parseMonthFromDateStr(dt);
            if (ym) monthsSet.add(ym);
          });
        });
      if (monthsSet.size === 0) {
        const ymStart = parseMonthFromDateStr(course.startDate);
        if (ymStart) monthsSet.add(ymStart);
      }

      out.push({
        id: t.id,
        cursoId: course.id,
        cursoNome: course.name,
        turmaCodigo: t.turma,
        qtdAlunos: alunosCount > 0 ? alunosCount : 0,
        months: Array.from(monthsSet).sort()
      });
    }

    for (const cc of cClasses) {
      const classLabel = String(
        cc.name || cc.turmaNumber || cc.code || cc.turmaCalendario || 'Turma'
      ).trim();
      const turmaKey = normStr(classLabel);
      if (seenNames.has(turmaKey)) continue;
      seenNames.add(turmaKey);
      const ymStart = parseMonthFromDateStr(course.startDate);
      out.push({
        id: cc.id,
        cursoId: course.id,
        cursoNome: course.name,
        turmaCodigo: classLabel,
        qtdAlunos: Number(cc.studentCount || 0),
        months: ymStart ? [ymStart] : []
      });
    }

    if (cTurmas.length === 0 && cClasses.length === 0 && Array.isArray(course.moduleSchedule)) {
      const schedTurmas: string[] = Array.from(
        new Set<string>(
          course.moduleSchedule.map((r) => String(r.turma || '').trim()).filter(Boolean)
        )
      );
      for (const st of schedTurmas) {
        const turmaKey = normStr(st);
        if (seenNames.has(turmaKey)) continue;
        seenNames.add(turmaKey);
        const monthsSet = new Set<string>();
        course.moduleSchedule
          .filter((r) => normStr(r.turma) === turmaKey)
          .forEach((r) => {
            const ym = parseMonthFromDateStr(r.data);
            if (ym) monthsSet.add(ym);
          });
        const alunosCount = alunosTurmaCftp.filter(
          (a) => a.cursoId === course.id && normStr(a.turma) === turmaKey
        ).length;
        out.push({
          id: `${course.id}-${st}`,
          cursoId: course.id,
          cursoNome: course.name,
          turmaCodigo: st,
          qtdAlunos: alunosCount,
          months: Array.from(monthsSet).sort()
        });
      }
    }
  }

  return out;
}

function buildForecastForCourses(params: {
  targetCourses: AcademyCourse[];
  targetTurmas: TurmaResolved[];
  lessonPlans: LessonPlan[];
  selectedLessonNumber: string;
  meafAmmoByCaliber: Map<string, { displayName: string; quantity: number }>;
  priorDeductionByCaliber?: Map<string, number>;
  projectionStartDateBr?: string;
  meafWeaponsSummary: {
    byCaliber: Map<string, { total: number; noCofre: number; emAula: number }>;
    bySpec: Map<string, { label: string; caliber: string; total: number; noCofre: number }>;
  };
}): ComputedForecastData {
  const {
    targetCourses,
    targetTurmas,
    lessonPlans,
    selectedLessonNumber,
    meafAmmoByCaliber,
    priorDeductionByCaliber,
    projectionStartDateBr = '',
    meafWeaponsSummary
  } = params;

  const isProjectedStock = Boolean(priorDeductionByCaliber);
  const courseLabel =
    targetCourses.length === 1
      ? targetCourses[0].name
      : targetCourses.length > 1
        ? `${targetCourses.length} Cursos de Formação`
        : 'Curso de Formação';

  const caliberDemand = new Map<
    string,
    {
      caliberName: string;
      totalShots: number;
      studentShots: number;
      instructorShots: number;
      lessonsCount: number;
      maxSimultaneousWeapons: number;
    }
  >();

  const lessonRows: LessonForecastRow[] = [];

  const turmaMap = new Map<
    string,
    {
      key: string;
      cursoId: string;
      cursoNome: string;
      turmaCodigo: string;
      qtdAlunos: number;
      liveFireLessonsCount: number;
      studentShots: number;
      instructorShots: number;
      totalShots: number;
      caliberTotals: Map<string, { caliberName: string; shots: number }>;
    }
  >();

  const weaponSpecDemand = new Map<string, WeaponSpecForecastRow>();
  const turmaLessonSeparationRows: TurmaLessonSeparationRow[] = [];

  for (const course of targetCourses) {
    const courseTurmas = targetTurmas.filter((t) => t.cursoId === course.id);
    if (courseTurmas.length === 0) continue;

    // Agrupar turmas por Plano de Aula correspondente à carreira/sigla da turma
    const turmasByPlanMap = new Map<string, { plan: LessonPlan; turmas: typeof courseTurmas }>();
    for (const t of courseTurmas) {
      const resolvedPlan = resolveLessonPlanForCftpTurma(course, t.turmaCodigo, lessonPlans);
      if (!resolvedPlan) continue;
      const bucket = turmasByPlanMap.get(resolvedPlan.id) || { plan: resolvedPlan, turmas: [] };
      bucket.turmas.push(t);
      turmasByPlanMap.set(resolvedPlan.id, bucket);
    }
    const planGroups = Array.from(turmasByPlanMap.values());
    if (planGroups.length === 0) continue;

    for (const { plan, turmas: planTurmas } of planGroups) {
      // Indexar datas reais de cada aula por turma na grade (moduleSchedule) para a matéria do plano
      const lessonDateByTurmaAndNum = new Map<string, { iso: string; br: string }>();
      if (Array.isArray(course.moduleSchedule) && course.moduleSchedule.length > 0) {
        const groupedByTurma = new Map<
          string,
          Array<{ iso: string; slotOrder: number }>
        >();
        for (const sRow of course.moduleSchedule) {
          if (!doesLessonPlanMatchSubject(plan, sRow.sigla, sRow.disciplina)) continue;
          const iso = normalizeDateToIso(sRow.data);
          const tNorm = normCftpTurmaKey(sRow.turma);
          if (!iso || !tNorm) continue;
          const slotOrder = resolveCftpSlotFromRaw(sRow.horario)?.order || 1;
          const arr = groupedByTurma.get(tNorm) || [];
          arr.push({ iso, slotOrder });
          groupedByTurma.set(tNorm, arr);
        }
        groupedByTurma.forEach((entries, tNorm) => {
          entries.sort((a, b) => a.iso.localeCompare(b.iso) || a.slotOrder - b.slotOrder);
          entries.forEach((entry, idx) => {
            lessonDateByTurmaAndNum.set(`${tNorm}|${idx + 1}`, {
              iso: entry.iso,
              br: formatIsoToBrDate(entry.iso)
            });
          });
        });
      }

      const maxStudentsPlanTurma = Math.max(...planTurmas.map((t) => t.qtdAlunos), 0);
      const multiPlanSuffix =
        planGroups.length > 1 && plan.career ? ` (${plan.career})` : '';

      for (const lesson of plan.lessonsData || []) {
        const isLiveFire = isLiveFireLesson(lesson);
        const isWeaponLesson = isWeaponPracticeLesson(lesson);

        if (selectedLessonNumber !== 'ALL' && String(lesson.lessonNumber) !== selectedLessonNumber) {
          continue;
        }

        // Armas previstas (1 arma por aluno — sem considerar STATUS de disponibilidade/perecibilidade)
        if (isWeaponLesson) {
          const specs =
            Array.isArray(lesson.weapons) && lesson.weapons.length > 0
              ? lesson.weapons
              : lesson.weaponModel || lesson.weaponType
                ? [
                    {
                      weaponType: lesson.weaponType || 'Arma',
                      weaponModel: lesson.weaponModel || lesson.weaponUsed || '',
                      caliberName: lesson.caliberName || 'N/I',
                      label: `${lesson.weaponType || 'Arma'} - ${lesson.weaponModel || ''} - ${lesson.caliberName || ''}`
                    }
                  ]
                : [];

          for (const sp of specs) {
            const specKey = `${normStr(sp.weaponType)}|${normStr(sp.weaponModel)}|${normStr(sp.caliberName)}`;
            const stockSpec = meafWeaponsSummary.bySpec.get(specKey);
            const fallbackCalStock = meafWeaponsSummary.byCaliber.get(normStr(sp.caliberName));
            const totalRegistered = stockSpec ? stockSpec.total : fallbackCalStock?.total || 0;
            const curr = weaponSpecDemand.get(specKey) || {
              label: sp.label || `${sp.weaponType} - ${sp.weaponModel} - ${sp.caliberName}`,
              caliber: sp.caliberName || 'N/I',
              maxStudentsInSingleTurma: 0,
              totalTurmasUsing: planTurmas.length,
              totalMeafRegistered: totalRegistered
            };
            curr.maxStudentsInSingleTurma = Math.max(
              curr.maxStudentsInSingleTurma,
              maxStudentsPlanTurma
            );
            curr.totalTurmasUsing = Math.max(curr.totalTurmasUsing, planTurmas.length);
            weaponSpecDemand.set(specKey, curr);
          }
        }

        if (!isLiveFire) continue;

        const lessonCalibers = getLessonCalibers(lesson);
        const divisor = Math.max(1, lessonCalibers.length);

        let lessonTotalShots = 0;
        let lessonTotalStudents = 0;
        let perStudentVal = 0;
        let instVal = 0;

        for (const t of planTurmas) {
          const calc = computeLessonAmmoNeed(lesson, t.qtdAlunos);
          perStudentVal = calc.shotsPerStudent;
          instVal = calc.instructorShots;
          lessonTotalShots += calc.totalShots;
          lessonTotalStudents += t.qtdAlunos;

          const tKey = `${course.id}|${normStr(t.turmaCodigo)}`;
          const tt = turmaMap.get(tKey) || {
            key: tKey,
            cursoId: course.id,
            cursoNome: course.name,
            turmaCodigo: t.turmaCodigo,
            qtdAlunos: t.qtdAlunos,
            liveFireLessonsCount: 0,
            studentShots: 0,
            instructorShots: 0,
            totalShots: 0,
            caliberTotals: new Map<string, { caliberName: string; shots: number }>()
          };
          tt.liveFireLessonsCount += 1;
          tt.studentShots += t.qtdAlunos * calc.shotsPerStudent;
          tt.instructorShots += calc.instructorShots;
          tt.totalShots += calc.totalShots;

          const schedDate = lessonDateByTurmaAndNum.get(
            `${normCftpTurmaKey(t.turmaCodigo)}|${lesson.lessonNumber}`
          );

          for (const cal of lessonCalibers) {
            const ck = normStr(cal);
            const calShareShots = Math.ceil(calc.totalShots / divisor);
            const calStudentShots = Math.ceil((t.qtdAlunos * calc.shotsPerStudent) / divisor);
            const calInstShots = Math.ceil(calc.instructorShots / divisor);
            const calEntry = tt.caliberTotals.get(ck) || { caliberName: cal, shots: 0 };
            calEntry.shots += calShareShots;
            tt.caliberTotals.set(ck, calEntry);

            const { primaryDesc, weaponDetail } = buildShotWeaponDescription(lesson, cal);
            const sep = computeAmmoSeparationWithBoxes(calShareShots, cal, primaryDesc);
            const dateBr = schedDate?.br || 'A definir';
            const boxWord = sep.boxesCount === 1 ? 'caixa de munições' : 'caixas de munições';
            const dispTurmaLine = formatCftpTurmaDisplay(t.turmaCodigo, course.id);
            const formattedLine = `${dispTurmaLine} – AULA ${lesson.lessonNumber} – ${primaryDesc} – ${sep.roundedAmmo.toLocaleString('pt-BR')} munições ${cal} – ${sep.boxesCount} ${boxWord} – ${dateBr}`;

            turmaLessonSeparationRows.push({
              key: `${course.id}|${normStr(t.turmaCodigo)}|${lesson.lessonNumber}|${ck}`,
              courseId: course.id,
              courseName: course.name,
              turmaCodigo: t.turmaCodigo,
              qtdAlunos: t.qtdAlunos,
              lessonNumber: lesson.lessonNumber,
              weaponShotDesc: primaryDesc,
              weaponDetail,
              caliberName: cal,
              studentShots: calStudentShots,
              instructorShots: calInstShots,
              baseShots: sep.baseShots,
              withSafetyMargin: sep.withSafetyMargin,
              roundedAmmo: sep.roundedAmmo,
              boxSize: sep.boxSize,
              boxesCount: sep.boxesCount,
              is12Ga: sep.is12Ga,
              lessonDateIso: schedDate?.iso || '',
              lessonDateBr: dateBr,
              formattedLine
            });
          }
          turmaMap.set(tKey, tt);
        }

        for (const cal of lessonCalibers) {
          const calKey = normStr(cal);
          const curr = caliberDemand.get(calKey) || {
            caliberName: cal,
            totalShots: 0,
            studentShots: 0,
            instructorShots: 0,
            lessonsCount: 0,
            maxSimultaneousWeapons: 0
          };
          const shareTotal = Math.ceil(lessonTotalShots / divisor);
          const shareStudents = Math.ceil((lessonTotalStudents * perStudentVal) / divisor);
          const shareInst = Math.ceil((planTurmas.length * instVal) / divisor);
          curr.totalShots += shareTotal;
          curr.studentShots += shareStudents;
          curr.instructorShots += shareInst;
          curr.lessonsCount += 1;
          curr.maxSimultaneousWeapons = Math.max(
            curr.maxSimultaneousWeapons,
            maxStudentsPlanTurma
          );
          caliberDemand.set(calKey, curr);
        }

        lessonRows.push({
          courseId: course.id,
          courseName: `${course.name}${multiPlanSuffix}`,
          lessonNumber: lesson.lessonNumber,
          lessonTitle: lesson.title || lesson.name || `Aula ${lesson.lessonNumber}`,
          calibers: lessonCalibers,
          turmasCount: planTurmas.length,
          totalStudents: lessonTotalStudents,
          shotsPerStudent: perStudentVal,
          instructorShotsPerTurma: instVal,
          totalShots: lessonTotalShots,
          maxWeaponsNeeded: maxStudentsPlanTurma
        });
      }
    }
  }

  const caliberRows: CaliberForecastRow[] = Array.from(caliberDemand.entries())
    .map(([calKey, d]) => {
      const stockEntry = meafAmmoByCaliber.get(calKey);
      const currentVaultAmmo = stockEntry?.quantity || 0;
      const priorCoursesDeduction = priorDeductionByCaliber?.get(calKey) || 0;
      const availableAmmo = isProjectedStock
        ? currentVaultAmmo - priorCoursesDeduction
        : currentVaultAmmo;
      const sobraAposCurso = availableAmmo - d.totalShots;
      const traffic = evaluateStockTrafficLight(availableAmmo, d.totalShots, courseLabel);
      const weaponStock = meafWeaponsSummary.byCaliber.get(calKey) || {
        total: 0,
        noCofre: 0,
        emAula: 0
      };
      return {
        calKey,
        caliberName: stockEntry?.displayName || d.caliberName,
        neededAmmo: d.totalShots,
        studentShots: d.studentShots,
        instructorShots: d.instructorShots,
        lessonsCount: d.lessonsCount,
        currentVaultAmmo,
        priorCoursesDeduction,
        availableAmmo,
        sobraAposCurso,
        traffic,
        maxSimultaneousWeapons: d.maxSimultaneousWeapons,
        totalWeaponsMeaf: weaponStock.total
      };
    })
    .sort((a, b) => b.neededAmmo - a.neededAmmo);

  const turmaRows: TurmaForecastRow[] = Array.from(turmaMap.values())
    .map((t) => ({
      key: t.key,
      cursoId: t.cursoId,
      cursoNome: t.cursoNome,
      turmaCodigo: t.turmaCodigo,
      qtdAlunos: t.qtdAlunos,
      liveFireLessonsCount: t.liveFireLessonsCount,
      studentShots: t.studentShots,
      instructorShots: t.instructorShots,
      totalShots: t.totalShots,
      caliberBreakdown: Array.from(t.caliberTotals.values()).sort((a, b) => b.shots - a.shots)
    }))
    .sort(
      (a, b) =>
        a.cursoNome.localeCompare(b.cursoNome, 'pt-BR') ||
        a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true })
    );

  const totalAmmoNeeded = caliberRows.reduce((acc, r) => acc + r.neededAmmo, 0);
  const totalAmmoAvailable = caliberRows.reduce((acc, r) => acc + r.availableAmmo, 0);
  const totalSobra = caliberRows.reduce((acc, r) => acc + r.sobraAposCurso, 0);
  const totalStudents = targetTurmas.reduce((acc, t) => acc + t.qtdAlunos, 0);
  const maxStudentsInTurma = targetTurmas.reduce((acc, t) => Math.max(acc, t.qtdAlunos), 0);
  const criticalCount = caliberRows.filter((r) => r.traffic.level === 'VERMELHO').length;
  const warningCount = caliberRows.filter((r) => r.traffic.level === 'AMARELO').length;
  const healthyCount = caliberRows.filter((r) => r.traffic.level === 'VERDE').length;

  const sortedSeparationRows = turmaLessonSeparationRows.sort(
    (a, b) =>
      a.courseName.localeCompare(b.courseName, 'pt-BR') ||
      a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true }) ||
      a.lessonNumber - b.lessonNumber ||
      a.caliberName.localeCompare(b.caliberName, 'pt-BR')
  );

  return {
    courseLabel,
    isProjectedStock,
    projectionStartDateBr,
    caliberRows,
    weaponSpecsRows: Array.from(weaponSpecDemand.values()),
    lessonRows: lessonRows.sort(
      (a, b) => a.courseName.localeCompare(b.courseName, 'pt-BR') || a.lessonNumber - b.lessonNumber
    ),
    turmaRows,
    turmaLessonSeparationRows: sortedSeparationRows,
    totalAmmoNeeded,
    totalAmmoAvailable,
    totalSobra,
    totalStudents,
    turmasCount: targetTurmas.length,
    maxStudentsInTurma,
    criticalCount,
    warningCount,
    healthyCount
  };
}

/**
 * Gráfico 1 (Cores claras): Estoque MEAF (Azul claro) vs. Consumo Previsto (Semáforo claro) vs. Sobra Após Curso
 */
function buildCaliberChartSvg(data: ComputedForecastData): string {
  const rows = data.caliberRows;
  if (rows.length === 0) return '';

  const maxVal = Math.max(
    ...rows.map((r) =>
      Math.max(Math.abs(r.availableAmmo), r.neededAmmo, Math.abs(r.sobraAposCurso))
    ),
    1
  );

  const rowH = 74;
  const width = 820;
  const labelW = 148;
  const barMaxW = 435;
  const height = rows.length * rowH + 54;

  const stockBarLabel = data.isProjectedStock
    ? `Estoque Projetado (${data.projectionStartDateBr})`
    : 'Estoque Atual MEAF';

  const chartTitle = data.isProjectedStock
    ? `ESTOQUE PROJETADO EM ${data.projectionStartDateBr} (AZUL) vs. PREVISTO (SEMÁFORO) vs. SOBRA`
    : 'ESTOQUE ATUAL MEAF (AZUL) vs. CONSUMO PREVISTO (SEMÁFORO) vs. SOBRA POR CALIBRE';

  const bars = rows
    .map((r, idx) => {
      const y = 40 + idx * rowH;
      const availPos = Math.max(0, r.availableAmmo);
      const availW = availPos > 0 ? Math.max(4, Math.round((availPos / maxVal) * barMaxW)) : 3;
      const needW = r.neededAmmo > 0 ? Math.max(4, Math.round((r.neededAmmo / maxVal) * barMaxW)) : 3;
      const sobraAbs = Math.abs(r.sobraAposCurso);
      const sobraW = sobraAbs > 0 ? Math.max(4, Math.round((sobraAbs / maxVal) * barMaxW)) : 3;

      const needFill =
        r.traffic.level === 'VERMELHO'
          ? '#fca5a5'
          : r.traffic.level === 'AMARELO'
            ? '#fde68a'
            : '#86efac';
      const needStroke =
        r.traffic.level === 'VERMELHO'
          ? '#f87171'
          : r.traffic.level === 'AMARELO'
            ? '#f59e0b'
            : '#34d399';
      const needTextColor =
        r.traffic.level === 'VERMELHO'
          ? '#b91c1c'
          : r.traffic.level === 'AMARELO'
            ? '#b45309'
            : '#047857';

      const isDeficit = r.sobraAposCurso < 0;
      const sobraFill = isDeficit
        ? '#fecdd3'
        : r.traffic.level === 'AMARELO'
          ? '#fef08a'
          : '#a7f3d0';
      const sobraStroke = isDeficit
        ? '#fb7185'
        : r.traffic.level === 'AMARELO'
          ? '#eab308'
          : '#2dd4bf';
      const sobraTextColor = isDeficit
        ? '#be123c'
        : r.traffic.level === 'AMARELO'
          ? '#a16207'
          : '#0f766e';

      const sobraText = isDeficit
        ? `Sobra: ${r.sobraAposCurso.toLocaleString('pt-BR')} (Déficit)`
        : `Sobra: ${r.sobraAposCurso.toLocaleString('pt-BR')} (${r.traffic.remainingPct}%)`;

      return `
        <g>
          <text x="12" y="${y + 24}" font-family="Arial, sans-serif" font-size="11.5" font-weight="700" fill="#1e293b">${escapeHtmlText(r.caliberName)}</text>
          <text x="12" y="${y + 39}" font-family="Arial, sans-serif" font-size="9.5" fill="#64748b">${r.lessonsCount} aula(s) tiro real</text>

          <rect x="${labelW}" y="${y + 2}" width="${availW}" height="15" rx="4" fill="#bae6fd" stroke="#38bdf8" stroke-width="1" />
          <text x="${labelW + availW + 8}" y="${y + 13}" font-family="Courier New, monospace" font-size="10.5" font-weight="700" fill="#0369a1">Estoque: ${r.availableAmmo.toLocaleString('pt-BR')}</text>

          <rect x="${labelW}" y="${y + 21}" width="${needW}" height="15" rx="4" fill="${needFill}" stroke="${needStroke}" stroke-width="1" />
          <text x="${labelW + needW + 8}" y="${y + 32}" font-family="Courier New, monospace" font-size="10.5" font-weight="700" fill="${needTextColor}">Previsto: ${r.neededAmmo.toLocaleString('pt-BR')}</text>

          <rect x="${labelW}" y="${y + 40}" width="${sobraW}" height="15" rx="4" fill="${sobraFill}" stroke="${sobraStroke}" stroke-width="1" />
          <text x="${labelW + sobraW + 8}" y="${y + 51}" font-family="Courier New, monospace" font-size="10.5" font-weight="700" fill="${sobraTextColor}">${escapeHtmlText(sobraText)}</text>

          <line x1="12" y1="${y + 64}" x2="${width - 12}" y2="${y + 64}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="1" />
        </g>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
    <text x="12" y="20" font-family="Arial, sans-serif" font-size="11" font-weight="800" fill="#0f172a">${escapeHtmlText(chartTitle)}</text>
    <text x="12" y="33" font-family="Arial, sans-serif" font-size="9.5" fill="#475569">${escapeHtmlText(stockBarLabel)} • Previsto no Curso • Sobra Prevista no Cofre Após o Curso</text>
    ${bars}
  </svg>`;
}

/**
 * Gráfico 2 (Cores claras): Consumo Previsto por Aula com Tiro Real
 */
function buildLessonChartSvg(data: ComputedForecastData): string {
  const rows = data.lessonRows.slice(0, 16);
  if (rows.length === 0) return '';
  const maxVal = Math.max(...rows.map((r) => r.totalShots), 1);
  const width = 820;
  const height = 240;
  const padL = 46;
  const padB = 38;
  const padT = 38;
  const chartW = width - padL - 20;
  const chartH = height - padT - padB;
  const step = chartW / Math.max(rows.length, 1);
  const barW = Math.min(44, Math.max(16, step * 0.58));

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const gy = Math.round(padT + chartH * (1 - ratio));
      return `<line x1="${padL}" y1="${gy}" x2="${width - 16}" y2="${gy}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="1" />`;
    })
    .join('');

  const bars = rows
    .map((r, i) => {
      const h = Math.max(6, Math.round((r.totalShots / maxVal) * chartH));
      const x = Math.round(padL + i * step + (step - barW) / 2);
      const y = padT + (chartH - h);
      return `
        <g>
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="#fde68a" stroke="#f59e0b" stroke-width="1" />
          <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-family="Courier New, monospace" font-size="9.5" font-weight="700" fill="#92400e">${r.totalShots.toLocaleString('pt-BR')}</text>
          <text x="${x + barW / 2}" y="${height - 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#334155">A${r.lessonNumber}</text>
        </g>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
    <text x="14" y="21" font-family="Arial, sans-serif" font-size="11" font-weight="800" fill="#0f172a">CONSUMO PREVISTO POR AULA COM TIRO REAL (DISPAROS TOTAIS)</text>
    ${gridLines}
    <line x1="${padL}" y1="${padT + chartH}" x2="${width - 16}" y2="${padT + chartH}" stroke="#94a3b8" stroke-width="1.2" />
    ${bars}
  </svg>`;
}

/**
 * Gráfico 3 (Cores claras): Gasto Previsto por Turma
 */
function buildTurmaChartSvg(data: ComputedForecastData): string {
  const rows = data.turmaRows;
  if (rows.length === 0) return '';
  const maxVal = Math.max(...rows.map((r) => r.totalShots), 1);
  const rowH = 34;
  const width = 820;
  const labelW = 190;
  const barMaxW = 460;
  const height = rows.length * rowH + 46;

  const bars = rows
    .map((r, idx) => {
      const y = 34 + idx * rowH;
      const w = Math.max(4, Math.round((r.totalShots / maxVal) * barMaxW));
      const label = `Turma ${formatCftpTurmaDisplay(r.turmaCodigo, r.cursoId)} (${r.qtdAlunos} al.)`;
      return `
        <g>
          <text x="12" y="${y + 15}" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="#1e293b">${escapeHtmlText(label)}</text>
          <rect x="${labelW}" y="${y + 3}" width="${w}" height="16" rx="4" fill="#c7d2fe" stroke="#6366f1" stroke-width="1" />
          <text x="${labelW + w + 8}" y="${y + 15}" font-family="Courier New, monospace" font-size="10.5" font-weight="700" fill="#3730a3">${r.totalShots.toLocaleString('pt-BR')} munições</text>
        </g>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
    <text x="12" y="20" font-family="Arial, sans-serif" font-size="11" font-weight="800" fill="#0f172a">CONSUMO PREVISTO DE MUNIÇÕES POR TURMA</text>
    ${bars}
  </svg>`;
}

function renderReportSectionHtml(params: {
  title: string;
  subtitle: string;
  filterSummary: string;
  logoUrl: string;
  data: ComputedForecastData;
  priorCoursesListHtml?: string;
  pageBreakAfter?: boolean;
}): string {
  const { title, subtitle, filterSummary, logoUrl, data, priorCoursesListHtml, pageBreakAfter } = params;
  const calSvg = buildCaliberChartSvg(data);
  const lessonSvg = buildLessonChartSvg(data);
  const turmaSvg = buildTurmaChartSvg(data);

  const caliberTableHtml = data.caliberRows
    .map((r) => {
      const bg =
        r.traffic.level === 'VERMELHO'
          ? '#fee2e2;color:#991b1b;border-color:#fca5a5'
          : r.traffic.level === 'AMARELO'
            ? '#fef3c7;color:#92400e;border-color:#fcd34d'
            : '#dcfce7;color:#166534;border-color:#86efac';
      const projCols = data.isProjectedStock
        ? `<td style="text-align:right;font-family:'Courier New',monospace;">${r.currentVaultAmmo.toLocaleString('pt-BR')}</td>
           <td style="text-align:right;font-family:'Courier New',monospace;color:#b45309;">-${r.priorCoursesDeduction.toLocaleString('pt-BR')}</td>`
        : '';
      return `
        <tr>
          <td style="font-weight:700;">${escapeHtmlText(r.caliberName)}</td>
          ${projCols}
          <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;color:#0369a1;">${r.availableAmmo.toLocaleString('pt-BR')}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;">${r.neededAmmo.toLocaleString('pt-BR')}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;color:${r.sobraAposCurso < 0 ? '#b91c1c' : '#0f766e'};">${r.sobraAposCurso.toLocaleString('pt-BR')} (${r.traffic.remainingPct}%)</td>
          <td><span style="display:inline-block;padding:3px 7px;border-radius:4px;border:1px solid;font-size:9px;font-weight:700;background:${bg};">${escapeHtmlText(r.traffic.message)}</span></td>
        </tr>`;
    })
    .join('');

  const turmaTableHtml = data.turmaRows
    .map(
      (t) => `
      <tr>
        <td style="font-weight:700;">Turma ${escapeHtmlText(formatCftpTurmaDisplay(t.turmaCodigo, t.cursoId))}</td>
        <td>${escapeHtmlText(t.cursoNome)}</td>
        <td style="text-align:center;font-family:'Courier New',monospace;">${t.qtdAlunos}</td>
        <td style="text-align:center;font-family:'Courier New',monospace;">${t.liveFireLessonsCount}</td>
        <td>${escapeHtmlText(
          t.caliberBreakdown.map((c) => `${c.caliberName}: ${c.shots.toLocaleString('pt-BR')}`).join(' • ') || '—'
        )}</td>
        <td style="text-align:right;font-family:'Courier New',monospace;">${t.studentShots.toLocaleString('pt-BR')} / ${t.instructorShots.toLocaleString('pt-BR')}</td>
        <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;">${t.totalShots.toLocaleString('pt-BR')}</td>
      </tr>`
    )
    .join('');

  const weaponTableHtml = data.weaponSpecsRows
    .map(
      (w) => `
      <tr>
        <td style="font-weight:700;">${escapeHtmlText(w.label)}</td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;">${w.maxStudentsInSingleTurma}</td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;">${w.totalMeafRegistered}</td>
      </tr>`
    )
    .join('');

  const lessonTableHtml = data.lessonRows
    .map(
      (l) => `
      <tr>
        <td style="font-weight:700;text-align:center;">Aula ${l.lessonNumber}</td>
        <td>${escapeHtmlText(l.lessonTitle)}</td>
        <td>${escapeHtmlText(l.calibers.join(', '))}</td>
        <td style="text-align:center;">${l.turmasCount} turma(s) / ${l.totalStudents} aluno(s)</td>
        <td style="text-align:center;font-family:'Courier New',monospace;">${l.shotsPerStudent} / ${l.instructorShotsPerTurma}</td>
        <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;">${l.totalShots.toLocaleString('pt-BR')}</td>
      </tr>`
    )
    .join('');

  const separationTableHtml = data.turmaLessonSeparationRows
    .map(
      (s) => `
      <tr>
        <td style="font-weight:700;white-space:nowrap;">${escapeHtmlText(formatCftpTurmaDisplay(s.turmaCodigo, s.courseId))}</td>
        <td style="text-align:center;font-weight:700;white-space:nowrap;">AULA ${s.lessonNumber}</td>
        <td style="font-weight:700;">${escapeHtmlText(s.weaponShotDesc)}</td>
        <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">${s.roundedAmmo.toLocaleString('pt-BR')} munições</td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">${escapeHtmlText(s.caliberName)}</td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">${s.boxesCount} ${s.boxesCount === 1 ? 'caixa' : 'caixas'} (×${s.boxSize})</td>
        <td style="text-align:center;font-family:'Courier New',monospace;white-space:nowrap;">${escapeHtmlText(s.lessonDateBr)}</td>
      </tr>`
    )
    .join('');

  return `
    <div class="report-section ${pageBreakAfter ? 'page-break' : ''}">
      <div class="header">
        <div class="header-left">
          <img src="${escapeHtmlText(logoUrl)}" alt="Brasão PCMG" />
          <div>
            <h1>Polícia Civil de Minas Gerais • ACADEPOL / MEAF</h1>
            <p><strong>${escapeHtmlText(title)}</strong></p>
            <p>${escapeHtmlText(subtitle)}</p>
          </div>
        </div>
        <div style="text-align:right;font-size:9.5px;color:#334155;">
          <div><strong>Escopo:</strong> ${escapeHtmlText(data.courseLabel)}</div>
          <div>Emissão: ${escapeHtmlText(new Date().toLocaleString('pt-BR'))}</div>
        </div>
      </div>

      <div class="filters"><strong>Parâmetros / Filtros:</strong> ${escapeHtmlText(filterSummary)}</div>

      ${priorCoursesListHtml || ''}

      <div class="kpi-grid">
        <div class="kpi"><div class="k">${data.isProjectedStock ? `Estoque Projetado (${data.projectionStartDateBr})` : 'Estoque Atual MEAF'}</div><div class="v" style="color:#0369a1;">${data.totalAmmoAvailable.toLocaleString('pt-BR')}</div></div>
        <div class="kpi"><div class="k">Total de Munições Previstas</div><div class="v">${data.totalAmmoNeeded.toLocaleString('pt-BR')}</div></div>
        <div class="kpi"><div class="k">Sobra Prevista Após Curso</div><div class="v" style="color:${data.totalSobra < 0 ? '#b91c1c' : '#0f766e'};">${data.totalSobra.toLocaleString('pt-BR')}</div></div>
        <div class="kpi"><div class="k">Turmas / Alunos</div><div class="v">${data.turmasCount} / ${data.totalStudents}</div></div>
      </div>

      <div class="charts-grid">
        <div class="chart-box">${calSvg || '<p style="text-align:center;color:#64748b;">Sem dados de calibre.</p>'}</div>
        <div class="chart-box">${lessonSvg || '<p style="text-align:center;color:#64748b;">Sem aulas de tiro real.</p>'}</div>
      </div>

      <h2>1. Previsão Detalhada por Calibre — Estoque, Consumo Previsto e Sobra</h2>
      <table>
        <thead>
          <tr>
            <th>Calibre</th>
            ${
              data.isProjectedStock
                ? '<th style="text-align:right;">Cofre Hoje</th><th style="text-align:right;">Consumo Até Início</th>'
                : ''
            }
            <th style="text-align:right;">${data.isProjectedStock ? `Estoque em ${escapeHtmlText(data.projectionStartDateBr)}` : 'Estoque MEAF'}</th>
            <th style="text-align:right;">Consumo Previsto</th>
            <th style="text-align:right;">Sobra Após Curso</th>
            <th>Sinalização de Estoque</th>
          </tr>
        </thead>
        <tbody>
          ${caliberTableHtml || `<tr><td colspan="${data.isProjectedStock ? 7 : 5}" style="text-align:center;color:#64748b;">Nenhum calibre encontrado.</td></tr>`}
        </tbody>
      </table>

      <h2>2. Previsão de Gastos por Turma</h2>
      ${turmaSvg ? `<div class="chart-box" style="margin-bottom:8px;">${turmaSvg}</div>` : ''}
      <table>
        <thead>
          <tr>
            <th>Turma</th>
            <th>Curso</th>
            <th style="text-align:center;">Alunos</th>
            <th style="text-align:center;">Aulas Tiro</th>
            <th>Consumo por Calibre</th>
            <th style="text-align:right;">Tiros Alunos / Prof.</th>
            <th style="text-align:right;">Total Previsto</th>
          </tr>
        </thead>
        <tbody>
          ${turmaTableHtml || '<tr><td colspan="7" style="text-align:center;color:#64748b;">Nenhuma turma encontrada.</td></tr>'}
        </tbody>
      </table>

      <h2>3. Separação de Munições e Caixas por Turma e Aula de Tiro (Prof. + 10% Segurança • Múlt. 50 / 12 GA Múlt. 25)</h2>
      <table>
        <thead>
          <tr>
            <th>Turma</th>
            <th style="text-align:center;">Aula</th>
            <th>Descrição da Arma do Tiro</th>
            <th style="text-align:right;">Qtd. Munições</th>
            <th style="text-align:center;">Calibre</th>
            <th style="text-align:center;">Caixas a Separar</th>
            <th style="text-align:center;">Data da Aula</th>
          </tr>
        </thead>
        <tbody>
          ${separationTableHtml || '<tr><td colspan="7" style="text-align:center;color:#64748b;">Nenhuma aula de tiro encontrada.</td></tr>'}
        </tbody>
      </table>

      ${
        weaponTableHtml
          ? `
        <h2>4. Armamento Previsto no Mapa de Aula (1 Arma por Aluno)</h2>
        <table>
          <thead>
            <tr>
              <th>Especificação da Arma</th>
              <th style="text-align:center;">Necessárias (Maior Turma)</th>
              <th style="text-align:center;">Total Cadastradas na Unidade MEAF</th>
            </tr>
          </thead>
          <tbody>${weaponTableHtml}</tbody>
        </table>
      `
          : ''
      }

      <h2>${weaponTableHtml ? '5' : '4'}. Detalhamento por Aula com Tiro Real</h2>
      <table>
        <thead>
          <tr>
            <th style="text-align:center;">Aula</th>
            <th>Título da Aula</th>
            <th>Calibre(s)</th>
            <th style="text-align:center;">Turmas / Alunos</th>
            <th style="text-align:center;">Tiros Aluno / Prof.</th>
            <th style="text-align:right;">Total Previsto</th>
          </tr>
        </thead>
        <tbody>
          ${lessonTableHtml || '<tr><td colspan="6" style="text-align:center;color:#64748b;">Nenhuma aula de tiro real encontrada.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function wrapPrintHtml(docTitle: string, sectionsHtml: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; line-height: 1.35; }
    .page-break { page-break-after: always; break-after: page; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
    .header-left { display: flex; align-items: center; gap: 10px; }
    .header img { width: 46px; height: 46px; object-fit: contain; }
    .header h1 { margin: 0; font-size: 13px; text-transform: uppercase; }
    .header p { margin: 2px 0 0; font-size: 9.5px; color: #475569; }
    .filters { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 5px; padding: 6px 10px; font-size: 9.5px; margin-bottom: 10px; }
    .projection-box { background: #eff6ff; border: 1px solid #93c5fd; border-radius: 6px; padding: 7px 10px; margin-bottom: 10px; font-size: 9.5px; color: #1e3a8a; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #fff; }
    .kpi .k { font-size: 8.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi .v { font-size: 15px; font-weight: 900; font-family: "Courier New", monospace; margin-top: 2px; }
    .charts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; page-break-inside: avoid; }
    .chart-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; background: #ffffff; }
    h2 { font-size: 10.5px; text-transform: uppercase; background: #f1f5f9; border-left: 3px solid #0f172a; padding: 4px 8px; margin: 12px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
    th { background: #f8fafc; font-size: 9px; text-transform: uppercase; color: #334155; }
  </style>
</head>
<body>${sectionsHtml}</body>
</html>`;
}

export const PrevisaoGastosCursoPanel: React.FC<PrevisaoGastosCursoPanelProps> = ({
  courses,
  lessonPlans,
  turmasCftp,
  alunosTurmaCftp,
  courseClasses,
  designacoes,
  ammoStocks,
  calibers,
  weapons,
  units,
  remessas = [],
  logoUrl = DEFAULT_SYSTEM_LOGO
}) => {
  const todayIso = useMemo(() => getTodayIso(), []);

  const formationCourses = useMemo(
    () =>
      courses
        .filter((c) => c.type === 'Formação')
        .sort((a, b) =>
          (normalizeDateToIso(a.startDate) || '9999-99-99').localeCompare(
            normalizeDateToIso(b.startDate) || '9999-99-99'
          )
        ),
    [courses]
  );

  const ongoingFormationCourses = useMemo(() => {
    return formationCourses.filter((c) => classifyFormationCourse(c, todayIso) === 'EM_ANDAMENTO');
  }, [formationCourses, todayIso]);

  const upcomingFormationCourses = useMemo(() => {
    return formationCourses.filter((c) => classifyFormationCourse(c, todayIso) === 'PROXIMO');
  }, [formationCourses, todayIso]);

  // Modo de relatório selecionado
  const [reportScope, setReportScope] = useState<ReportScopeMode>('GERAL');
  const [selectedOngoingCourseId, setSelectedOngoingCourseId] = useState<string>('');
  const [selectedUpcomingCourseId, setSelectedUpcomingCourseId] = useState<string>('');

  // Filtros do Relatório Geral
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    formationCourses.forEach((c) => years.add(extractYearFromCourse(c, lessonPlans)));
    if (years.size === 0) years.add(String(new Date().getFullYear()));
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [formationCourses, lessonPlans]);

  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('ALL');
  const [selectedTurma, setSelectedTurma] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedLessonNumber, setSelectedLessonNumber] = useState<string>('ALL');
  const [separationSortMode, setSeparationSortMode] = useState<'TURMA' | 'DATA'>('TURMA');

  // Unidade MEAF
  const meafUnitIds = useMemo(() => {
    const set = new Set<string>(['unit-acad-meaf']);
    units.forEach((u) => {
      if (isMeafUnitObj(u)) set.add(u.id);
    });
    return set;
  }, [units]);

  // Estoque atual de munições na MEAF agrupado por calibre normalizado
  const meafAmmoByCaliber = useMemo(() => {
    const map = new Map<string, { displayName: string; quantity: number }>();
    const caliberMap = new Map<string, string>();
    calibers.forEach((c) => caliberMap.set(c.id, c.name));

    ammoStocks
      .filter((s) => meafUnitIds.has(s.unitId || ''))
      .forEach((s) => {
        const calName = caliberMap.get(s.caliberId) || s.caliberId || 'Sem Calibre';
        const key = normStr(calName);
        const curr = map.get(key) || { displayName: calName, quantity: 0 };
        curr.quantity += Number(s.quantity || 0);
        map.set(key, curr);
      });
    return map;
  }, [ammoStocks, calibers, meafUnitIds]);

  // Armas cadastradas na MEAF (total sem restringir por status perecível)
  const meafWeaponsSummary = useMemo(() => {
    const byCaliber = new Map<string, { total: number; noCofre: number; emAula: number }>();
    const bySpec = new Map<
      string,
      { label: string; caliber: string; total: number; noCofre: number }
    >();

    weapons
      .filter((w) => meafUnitIds.has(w.unitId || ''))
      .forEach((w) => {
        const calKey = normStr(w.caliber);
        const cEntry = byCaliber.get(calKey) || { total: 0, noCofre: 0, emAula: 0 };
        cEntry.total += 1;
        if (w.status === 'No Cofre') cEntry.noCofre += 1;
        if (w.status === 'Em Aula' || (w.status as string) === 'Em Sala de Aula') cEntry.emAula += 1;
        byCaliber.set(calKey, cEntry);

        const specKey = `${normStr(w.type)}|${normStr(w.model)}|${calKey}`;
        const sEntry = bySpec.get(specKey) || {
          label: `${w.type} - ${w.model} - ${w.caliber}`,
          caliber: w.caliber,
          total: 0,
          noCofre: 0
        };
        sEntry.total += 1;
        if (w.status === 'No Cofre') sEntry.noCofre += 1;
        bySpec.set(specKey, sEntry);
      });

    return { byCaliber, bySpec };
  }, [weapons, meafUnitIds]);

  // Munições já debitadas por curso/calibre (para não subtrair duas vezes do cofre atual)
  const debitedAmmoByCourseCaliber = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of remessas) {
      if (r.status === 'CANCELADA' || !r.cursoId) continue;
      for (const m of r.municoes || []) {
        if (!m.debitadaCofre) continue;
        const netConsumed = Math.max(
          0,
          Number(m.quantidadeEnviada || 0) - Number(m.quantidadeSobraDevolvida || 0)
        );
        const key = `${r.cursoId}|${normStr(m.calibreNome)}`;
        map.set(key, (map.get(key) || 0) + netConsumed);
      }
    }
    return map;
  }, [remessas]);

  // Curso ativo no modo POR_CURSO
  const coursesForSeparateTab = useMemo(() => {
    return ongoingFormationCourses.length > 0 ? ongoingFormationCourses : formationCourses;
  }, [ongoingFormationCourses, formationCourses]);

  const activeSeparateCourse = useMemo(() => {
    if (selectedOngoingCourseId) {
      const found = coursesForSeparateTab.find((c) => c.id === selectedOngoingCourseId);
      if (found) return found;
    }
    return coursesForSeparateTab[0] || null;
  }, [coursesForSeparateTab, selectedOngoingCourseId]);

  // Curso ativo no modo PROXIMO_CURSO
  const activeUpcomingCourse = useMemo(() => {
    if (selectedUpcomingCourseId) {
      const found = upcomingFormationCourses.find((c) => c.id === selectedUpcomingCourseId);
      if (found) return found;
    }
    return upcomingFormationCourses[0] || null;
  }, [upcomingFormationCourses, selectedUpcomingCourseId]);

  // Projeção de consumo dos cursos em andamento / anteriores até a data de início do próximo curso
  const upcomingProjection = useMemo(() => {
    if (!activeUpcomingCourse) {
      return {
        targetStartIso: '',
        targetStartBr: '',
        priorDeductionByCaliber: new Map<string, number>(),
        contributingCourses: [] as Array<{
          courseId: string;
          courseName: string;
          startDateBr: string;
          endDateBr: string;
          method: string;
          totalDeducted: number;
          byCaliber: Array<{ caliberName: string; shots: number }>;
        }>
      };
    }

    const targetStartIso = normalizeDateToIso(activeUpcomingCourse.startDate);
    const targetStartBr = formatIsoToBrDate(targetStartIso) || 'Início do Próximo Curso';
    const priorDeductionByCaliber = new Map<string, number>();
    const contributingCourses: Array<{
      courseId: string;
      courseName: string;
      startDateBr: string;
      endDateBr: string;
      method: string;
      totalDeducted: number;
      byCaliber: Array<{ caliberName: string; shots: number }>;
    }> = [];

    for (const c of formationCourses) {
      if (c.id === activeUpcomingCourse.id) continue;
      const cStatus = classifyFormationCourse(c, todayIso);
      if (cStatus === 'ENCERRADO') continue;

      const cStartIso = normalizeDateToIso(c.startDate);
      // Considera cursos em andamento ou cursos futuros que iniciam ANTES do próximo curso alvo
      if (cStatus === 'PROXIMO' && targetStartIso && cStartIso && cStartIso >= targetStartIso) {
        continue;
      }

      const linkedPlans = getCourseLinkedLessonPlans(c, lessonPlans);
      if (linkedPlans.length === 0) continue;
      const cTurmas = resolveTurmasForCourses([c], turmasCftp, alunosTurmaCftp, courseClasses, designacoes);
      if (cTurmas.length === 0) continue;

      // 1) Tentar calcular pelas aulas agendadas entre HOJE e targetStartIso em moduleSchedule
      const schedDeduction = new Map<string, { caliberName: string; shots: number }>();
      let matchedDatedLiveFire = 0;

      if (Array.isArray(c.moduleSchedule) && c.moduleSchedule.length > 0 && targetStartIso) {
        const orderedRows = c.moduleSchedule
          .map((r) => {
            const turmaRaw = String(r.turma || '');
            const rowPlan = resolveLessonPlanForCftpTurma(c, turmaRaw, lessonPlans);
            return {
              iso: normalizeDateToIso(r.data),
              turmaRaw,
              turmaKey: normStr(turmaRaw),
              sigla: normStr(r.sigla),
              disciplina: String(r.disciplina || ''),
              rowPlan
            };
          })
          .filter(
            (x) =>
              x.iso &&
              x.turmaKey &&
              x.rowPlan &&
              doesLessonPlanMatchSubject(x.rowPlan, x.sigla, x.disciplina)
          )
          .sort((a, b) => a.iso.localeCompare(b.iso));

        const seqCounter = new Map<string, number>();
        const turmaStudentsByKey = new Map<string, number>();
        cTurmas.forEach((t) => turmaStudentsByKey.set(normStr(t.turmaCodigo), t.qtdAlunos));

        for (const row of orderedRows) {
          const seqKey = `${row.turmaKey}|${row.sigla}`;
          const lessonNum = (seqCounter.get(seqKey) || 0) + 1;
          seqCounter.set(seqKey, lessonNum);

          if (row.iso < todayIso || row.iso >= targetStartIso) continue;
          const planLesson = (row.rowPlan?.lessonsData || []).find(
            (l) => Number(l.lessonNumber) === lessonNum
          );
          if (!planLesson || !isLiveFireLesson(planLesson)) continue;

          const qtdAlunos = turmaStudentsByKey.get(row.turmaKey) || 0;
          const calc = computeLessonAmmoNeed(planLesson, qtdAlunos);
          if (calc.totalShots <= 0) continue;

          matchedDatedLiveFire += 1;
          const cals = getLessonCalibers(planLesson);
          const div = Math.max(1, cals.length);
          for (const cal of cals) {
            const ck = normStr(cal);
            const entry = schedDeduction.get(ck) || { caliberName: cal, shots: 0 };
            entry.shots += Math.ceil(calc.totalShots / div);
            schedDeduction.set(ck, entry);
          }
        }
      }

      if (matchedDatedLiveFire > 0) {
        let courseSum = 0;
        const byCal: Array<{ caliberName: string; shots: number }> = [];
        schedDeduction.forEach((val, ck) => {
          priorDeductionByCaliber.set(ck, (priorDeductionByCaliber.get(ck) || 0) + val.shots);
          courseSum += val.shots;
          byCal.push(val);
        });
        contributingCourses.push({
          courseId: c.id,
          courseName: c.name,
          startDateBr: formatIsoToBrDate(c.startDate) || '—',
          endDateBr: formatIsoToBrDate(c.endDate) || '—',
          method: `${matchedDatedLiveFire} aula(s) agendada(s) no calendário antes de ${targetStartBr}`,
          totalDeducted: courseSum,
          byCaliber: byCal.sort((a, b) => b.shots - a.shots)
        });
      } else {
        // 2) Fallback: consumo total do curso menos munições já debitadas em remessas assinadas
        const fullForecast = buildForecastForCourses({
          targetCourses: [c],
          targetTurmas: cTurmas,
          lessonPlans,
          selectedLessonNumber: 'ALL',
          meafAmmoByCaliber,
          meafWeaponsSummary
        });

        let courseSum = 0;
        const byCal: Array<{ caliberName: string; shots: number }> = [];
        for (const cr of fullForecast.caliberRows) {
          const alreadyDebited = debitedAmmoByCourseCaliber.get(`${c.id}|${cr.calKey}`) || 0;
          const remaining = Math.max(0, cr.neededAmmo - alreadyDebited);
          if (remaining > 0) {
            priorDeductionByCaliber.set(
              cr.calKey,
              (priorDeductionByCaliber.get(cr.calKey) || 0) + remaining
            );
            courseSum += remaining;
            byCal.push({ caliberName: cr.caliberName, shots: remaining });
          }
        }
        if (courseSum > 0) {
          contributingCourses.push({
            courseId: c.id,
            courseName: c.name,
            startDateBr: formatIsoToBrDate(c.startDate) || '—',
            endDateBr: formatIsoToBrDate(c.endDate) || '—',
            method: 'Saldo restante previsto do curso (descontando remessas já debitadas)',
            totalDeducted: courseSum,
            byCaliber: byCal.sort((a, b) => b.shots - a.shots)
          });
        }
      }
    }

    return {
      targetStartIso,
      targetStartBr,
      priorDeductionByCaliber,
      contributingCourses
    };
  }, [
    activeUpcomingCourse,
    formationCourses,
    todayIso,
    lessonPlans,
    turmasCftp,
    alunosTurmaCftp,
    courseClasses,
    designacoes,
    meafAmmoByCaliber,
    meafWeaponsSummary,
    debitedAmmoByCourseCaliber
  ]);

  // Cursos filtrados conforme o modo ativo
  const coursesInYear = useMemo(() => {
    if (selectedYear === 'ALL') return formationCourses;
    return formationCourses.filter((c) => extractYearFromCourse(c, lessonPlans) === selectedYear);
  }, [formationCourses, lessonPlans, selectedYear]);

  const activeTargetCourses = useMemo(() => {
    if (reportScope === 'POR_CURSO') {
      return activeSeparateCourse ? [activeSeparateCourse] : [];
    }
    if (reportScope === 'PROXIMO_CURSO') {
      return activeUpcomingCourse ? [activeUpcomingCourse] : [];
    }
    if (selectedCourseId === 'ALL') return coursesInYear;
    return coursesInYear.filter((c) => c.id === selectedCourseId);
  }, [reportScope, activeSeparateCourse, activeUpcomingCourse, coursesInYear, selectedCourseId]);

  const resolvedTurmas = useMemo(
    () =>
      resolveTurmasForCourses(
        activeTargetCourses,
        turmasCftp,
        alunosTurmaCftp,
        courseClasses,
        designacoes
      ),
    [activeTargetCourses, turmasCftp, alunosTurmaCftp, courseClasses, designacoes]
  );

  const availableTurmaNames = useMemo<string[]>(() => {
    return Array.from(new Set<string>(resolvedTurmas.map((t) => t.turmaCodigo))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true })
    );
  }, [resolvedTurmas]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    resolvedTurmas.forEach((t) => t.months.forEach((m) => set.add(m)));
    return Array.from(set).sort();
  }, [resolvedTurmas]);

  const liveFireLessonsAvailable = useMemo(() => {
    const map = new Map<number, string>();
    for (const course of activeTargetCourses) {
      const plans = getCourseLinkedLessonPlans(course, lessonPlans);
      for (const plan of plans) {
        (plan.lessonsData || []).forEach((l) => {
          if (isLiveFireLesson(l) && !map.has(l.lessonNumber)) {
            map.set(l.lessonNumber, l.title || l.name || `Aula ${l.lessonNumber}`);
          }
        });
      }
    }
    return Array.from(map.entries())
      .map(([lessonNumber, title]) => ({ lessonNumber, title }))
      .sort((a, b) => a.lessonNumber - b.lessonNumber);
  }, [activeTargetCourses, lessonPlans]);

  const activeTurmas = useMemo(() => {
    return resolvedTurmas.filter((t) => {
      if (selectedTurma !== 'ALL' && t.turmaCodigo !== selectedTurma) return false;
      if (selectedMonth !== 'ALL' && !t.months.includes(selectedMonth)) return false;
      return true;
    });
  }, [resolvedTurmas, selectedTurma, selectedMonth]);

  // Previsão principal exibida na tela
  const forecast = useMemo(() => {
    return buildForecastForCourses({
      targetCourses: activeTargetCourses,
      targetTurmas: activeTurmas,
      lessonPlans,
      selectedLessonNumber,
      meafAmmoByCaliber,
      priorDeductionByCaliber:
        reportScope === 'PROXIMO_CURSO' ? upcomingProjection.priorDeductionByCaliber : undefined,
      projectionStartDateBr:
        reportScope === 'PROXIMO_CURSO' ? upcomingProjection.targetStartBr : undefined,
      meafWeaponsSummary
    });
  }, [
    activeTargetCourses,
    activeTurmas,
    lessonPlans,
    selectedLessonNumber,
    meafAmmoByCaliber,
    reportScope,
    upcomingProjection,
    meafWeaponsSummary
  ]);

  // SVGs em cores claras
  const caliberChartSvg = useMemo(() => buildCaliberChartSvg(forecast), [forecast]);
  const lessonChartSvg = useMemo(() => buildLessonChartSvg(forecast), [forecast]);
  const turmaChartSvg = useMemo(() => buildTurmaChartSvg(forecast), [forecast]);

  // Tabela de separação por Turma × Aula de Tiro (respeitando filtro de mês e ordenação)
  const displayedSeparationRows = useMemo(() => {
    const filtered = forecast.turmaLessonSeparationRows.filter((row) => {
      if (selectedMonth !== 'ALL' && row.lessonDateIso) {
        return row.lessonDateIso.startsWith(selectedMonth);
      }
      return true;
    });

    if (separationSortMode === 'DATA') {
      return filtered.slice().sort(
        (a, b) =>
          (a.lessonDateIso || '9999-99-99').localeCompare(b.lessonDateIso || '9999-99-99') ||
          a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true }) ||
          a.lessonNumber - b.lessonNumber ||
          a.caliberName.localeCompare(b.caliberName, 'pt-BR')
      );
    }

    return filtered;
  }, [forecast.turmaLessonSeparationRows, selectedMonth, separationSortMode]);

  const separationTotalsByCaliber = useMemo(() => {
    const map = new Map<
      string,
      { caliberName: string; boxSize: 25 | 50; totalAmmo: number; totalBoxes: number; rowsCount: number }
    >();
    for (const r of displayedSeparationRows) {
      const key = `${normStr(r.caliberName)}|${r.boxSize}`;
      const curr = map.get(key) || {
        caliberName: r.caliberName,
        boxSize: r.boxSize,
        totalAmmo: 0,
        totalBoxes: 0,
        rowsCount: 0
      };
      curr.totalAmmo += r.roundedAmmo;
      curr.totalBoxes += r.boxesCount;
      curr.rowsCount += 1;
      map.set(key, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.totalAmmo - a.totalAmmo);
  }, [displayedSeparationRows]);

  const handlePrintSeparationTable = () => {
    if (displayedSeparationRows.length === 0) return;

    const totalAmmoAll = displayedSeparationRows.reduce((acc, r) => acc + r.roundedAmmo, 0);
    const totalBoxesAll = displayedSeparationRows.reduce((acc, r) => acc + r.boxesCount, 0);

    const caliberChipsHtml = separationTotalsByCaliber
      .map(
        (c) =>
          `<div class="kpi"><div class="k">Calibre ${escapeHtmlText(c.caliberName)} (cx ×${c.boxSize})</div><div class="v">${c.totalAmmo.toLocaleString('pt-BR')} un. / ${c.totalBoxes} cx</div></div>`
      )
      .join('');

    const rowsHtml = displayedSeparationRows
      .map(
        (s) => `
      <tr>
        <td style="font-weight:700;white-space:nowrap;">${escapeHtmlText(formatCftpTurmaDisplay(s.turmaCodigo, s.courseId))}</td>
        <td style="text-align:center;font-weight:700;white-space:nowrap;">AULA ${s.lessonNumber}</td>
        <td>
          <div style="font-weight:700;">${escapeHtmlText(s.weaponShotDesc)}</div>
          <div style="font-size:8.5px;color:#475569;margin-top:1px;">${escapeHtmlText(s.formattedLine)}</div>
        </td>
        <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">
          ${s.roundedAmmo.toLocaleString('pt-BR')} munições ${escapeHtmlText(s.caliberName)}
          <div style="font-size:8px;font-weight:400;color:#64748b;">Base: ${s.baseShots} (${s.studentShots} al. + ${s.instructorShots} prof.) • +10%: ${s.withSafetyMargin}</div>
        </td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">${escapeHtmlText(s.caliberName)}</td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">${s.boxesCount} ${s.boxesCount === 1 ? 'caixa' : 'caixas'} (×${s.boxSize})</td>
        <td style="text-align:center;font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;">${escapeHtmlText(s.lessonDateBr)}</td>
      </tr>`
      )
      .join('');

    const filterSummary = `Escopo: ${forecast.courseLabel} | Turma: ${selectedTurma === 'ALL' ? 'Todas' : selectedTurma} | Mês: ${selectedMonth === 'ALL' ? 'Todos' : formatYearMonth(selectedMonth)} | Aula: ${selectedLessonNumber === 'ALL' ? 'Todas com Tiro Real' : `Aula ${selectedLessonNumber}`} | Ordenação: ${separationSortMode === 'DATA' ? 'Por Data da Aula' : 'Por Turma / Aula'}`;

    const sectionHtml = `
      <div class="report-section">
        <div class="header">
          <div class="header-left">
            <img src="${escapeHtmlText(logoUrl)}" alt="Brasão PCMG" />
            <div>
              <h1>Polícia Civil de Minas Gerais • ACADEPOL / MEAF</h1>
              <p><strong>SEPARAÇÃO DE MUNIÇÕES E CAIXAS POR TURMA E AULA DE TIRO</strong></p>
              <p>Cálculo com munição de alunos + professor + 10% de margem de segurança • Arredondamento: múltiplos de 50 (12 GA: múltiplos de 25)</p>
            </div>
          </div>
          <div style="text-align:right;font-size:9.5px;color:#334155;">
            <div><strong>Total Geral:</strong> ${totalAmmoAll.toLocaleString('pt-BR')} munições (${totalBoxesAll} caixas)</div>
            <div>Emissão: ${escapeHtmlText(new Date().toLocaleString('pt-BR'))}</div>
          </div>
        </div>

        <div class="filters"><strong>Filtros Aplicados:</strong> ${escapeHtmlText(filterSummary)}</div>

        <div class="kpi-grid">${caliberChipsHtml}</div>

        <table>
          <thead>
            <tr>
              <th>Turma</th>
              <th style="text-align:center;">Aula</th>
              <th>Descrição da Arma do Tiro / Resumo de Separação</th>
              <th style="text-align:right;">Quantidade de Munições</th>
              <th style="text-align:center;">Calibre</th>
              <th style="text-align:center;">Caixas a Separar</th>
              <th style="text-align:center;">Data da Aula</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;

    const docTitle = buildStandardDocumentTitle(
      'Separação de Munições e Caixas por Turma e Aula de Tiro',
      selectedYear === 'ALL' ? 'CFTP' : selectedYear,
      forecast.courseLabel
    );

    printDocumentInPage(wrapPrintHtml(docTitle, sectionHtml), docTitle);
  };

  // Impressão do relatório ativo
  const handlePrintCurrentReport = () => {
    const reportTitle =
      reportScope === 'PROXIMO_CURSO'
        ? `PREVISÃO DE GASTOS — PRÓXIMO CURSO CADASTRADO (ESTOQUE PROJETADO EM ${upcomingProjection.targetStartBr})`
        : reportScope === 'POR_CURSO'
          ? `PREVISÃO DE GASTOS POR CURSO DE FORMAÇÃO — ${forecast.courseLabel}`
          : 'RELATÓRIO GERAL DE PREVISÃO DE GASTOS — CURSOS DE FORMAÇÃO';

    const filterSummary =
      reportScope === 'PROXIMO_CURSO'
        ? `Próximo Curso: ${forecast.courseLabel} | Início Previsto: ${upcomingProjection.targetStartBr} | Turma: ${selectedTurma === 'ALL' ? 'Todas' : selectedTurma} | Aula: ${selectedLessonNumber === 'ALL' ? 'Todas com Tiro Real' : `Aula ${selectedLessonNumber}`}`
        : reportScope === 'POR_CURSO'
          ? `Curso Individual: ${forecast.courseLabel} | Turma: ${selectedTurma === 'ALL' ? 'Todas' : selectedTurma} | Mês: ${selectedMonth === 'ALL' ? 'Todos' : formatYearMonth(selectedMonth)} | Aula: ${selectedLessonNumber === 'ALL' ? 'Todas com Tiro Real' : `Aula ${selectedLessonNumber}`}`
          : `Ano: ${selectedYear === 'ALL' ? 'Todos' : selectedYear} | Curso: ${selectedCourseId === 'ALL' ? 'Todos os Cursos' : forecast.courseLabel} | Turma: ${selectedTurma === 'ALL' ? 'Todas' : selectedTurma} | Mês: ${selectedMonth === 'ALL' ? 'Todos' : formatYearMonth(selectedMonth)} | Aula: ${selectedLessonNumber === 'ALL' ? 'Todas com Tiro Real' : `Aula ${selectedLessonNumber}`}`;

    let priorCoursesListHtml = '';
    if (reportScope === 'PROXIMO_CURSO') {
      const items = upcomingProjection.contributingCourses
        .map(
          (cc) =>
            `<li><strong>${escapeHtmlText(cc.courseName)}</strong> (${escapeHtmlText(cc.startDateBr)} a ${escapeHtmlText(cc.endDateBr)}) — ${escapeHtmlText(cc.method)}: <strong>-${cc.totalDeducted.toLocaleString('pt-BR')} munições</strong> (${escapeHtmlText(cc.byCaliber.map((b) => `${b.caliberName}: ${b.shots.toLocaleString('pt-BR')}`).join(', '))})</li>`
        )
        .join('');
      priorCoursesListHtml = `
        <div class="projection-box">
          <strong>Projeção de Estoque na Data de Início (${escapeHtmlText(upcomingProjection.targetStartBr)}):</strong>
          ${
            items
              ? `<ul style="margin:4px 0 0 16px;padding:0;">${items}</ul>`
              : ' Nenhum consumo intermediário previsto antes da data de início; estoque projetado igual ao cofre atual.'
          }
        </div>`;
    }

    const docTitle = buildStandardDocumentTitle(
      reportTitle,
      selectedYear === 'ALL' ? 'CFTP' : selectedYear,
      forecast.courseLabel
    );

    const sectionHtml = renderReportSectionHtml({
      title: reportTitle,
      subtitle: 'Controle de Estoque, Consumo Previsto por Calibre, Sobra Pós-Curso e Gasto por Turma',
      filterSummary,
      logoUrl,
      data: forecast,
      priorCoursesListHtml
    });

    printDocumentInPage(wrapPrintHtml(docTitle, sectionHtml), docTitle);
  };

  // Impressão separada de TODOS os cursos em andamento (1 relatório por curso)
  const handlePrintAllOngoingSeparated = () => {
    const list = ongoingFormationCourses.length > 0 ? ongoingFormationCourses : formationCourses;
    if (list.length === 0) return;

    const sections = list
      .map((course, idx) => {
        const cTurmas = resolveTurmasForCourses(
          [course],
          turmasCftp,
          alunosTurmaCftp,
          courseClasses,
          designacoes
        );
        const cData = buildForecastForCourses({
          targetCourses: [course],
          targetTurmas: cTurmas,
          lessonPlans,
          selectedLessonNumber: 'ALL',
          meafAmmoByCaliber,
          meafWeaponsSummary
        });

        const period = [
          course.startDate ? `Início: ${formatIsoToBrDate(course.startDate)}` : '',
          course.endDate ? `Término: ${formatIsoToBrDate(course.endDate)}` : ''
        ]
          .filter(Boolean)
          .join(' • ');

        return renderReportSectionHtml({
          title: `RELATÓRIO INDIVIDUAL DE CURSO EM ANDAMENTO (${idx + 1}/${list.length}) — ${course.name}`,
          subtitle: `Código: ${course.code || 'CFTP'}${period ? ` • ${period}` : ''}`,
          filterSummary: `Curso: ${course.name} | Todas as Turmas (${cTurmas.length}) | Todas as Aulas com Tiro Real`,
          logoUrl,
          data: cData,
          pageBreakAfter: idx < list.length - 1
        });
      })
      .join('');

    const docTitle = buildStandardDocumentTitle(
      'Relatórios Individuais por Curso de Formação em Andamento',
      String(new Date().getFullYear()),
      `${list.length} Cursos`
    );

    printDocumentInPage(wrapPrintHtml(docTitle, sections), docTitle);
  };

  return (
    <div className="space-y-5">
      {/* ================================================================= */}
      {/* SELETOR DE MODO DE RELATÓRIO (GERAL / POR CURSO / PRÓXIMO CURSO)  */}
      {/* ================================================================= */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setReportScope('GERAL');
                setSelectedTurma('ALL');
                setSelectedMonth('ALL');
                setSelectedLessonNumber('ALL');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                reportScope === 'GERAL'
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Relatório Geral</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReportScope('POR_CURSO');
                setSelectedTurma('ALL');
                setSelectedMonth('ALL');
                setSelectedLessonNumber('ALL');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                reportScope === 'POR_CURSO'
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Por Curso em Andamento ({ongoingFormationCourses.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReportScope('PROXIMO_CURSO');
                setSelectedTurma('ALL');
                setSelectedMonth('ALL');
                setSelectedLessonNumber('ALL');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                reportScope === 'PROXIMO_CURSO'
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Próximo Curso Cadastrado ({upcomingFormationCourses.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {reportScope === 'POR_CURSO' && ongoingFormationCourses.length > 1 && (
              <button
                type="button"
                onClick={handlePrintAllOngoingSeparated}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs whitespace-nowrap shrink-0 transition"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Todos Separados ({ongoingFormationCourses.length} cursos)</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintCurrentReport}
              disabled={activeTargetCourses.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
            >
              <Printer className="w-4 h-4" />
              <span>
                {reportScope === 'PROXIMO_CURSO'
                  ? 'Imprimir Relatório do Próximo Curso'
                  : reportScope === 'POR_CURSO'
                    ? 'Imprimir Relatório deste Curso'
                    : 'Imprimir Relatório Geral (Gráficos e Detalhes)'}
              </span>
            </button>
          </div>
        </div>

        {/* MODO POR_CURSO: Seletor em cards/abas de cada curso em andamento */}
        {reportScope === 'POR_CURSO' && (
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <p className="text-xs text-slate-400">
              Selecione um curso de formação para visualizar seu relatório individual isolado
              {ongoingFormationCourses.length > 1
                ? ' — há múltiplos cursos em andamento; você pode imprimir cada um separadamente.'
                : '.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {coursesForSeparateTab.map((c) => {
                const active = activeSeparateCourse?.id === c.id;
                const status = classifyFormationCourse(c, todayIso);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedOngoingCourseId(c.id);
                      setSelectedTurma('ALL');
                      setSelectedMonth('ALL');
                      setSelectedLessonNumber('ALL');
                    }}
                    className={`text-left px-3.5 py-2 rounded-xl border text-xs transition ${
                      active
                        ? 'bg-sky-500/15 border-sky-400/70 text-sky-100'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-bold block">{c.name}</span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {c.code || 'CFTP'} • {formatIsoToBrDate(c.startDate) || '—'} a{' '}
                      {formatIsoToBrDate(c.endDate) || '—'} •{' '}
                      {status === 'EM_ANDAMENTO' ? 'Em andamento' : status === 'PROXIMO' ? 'Agendado' : 'Encerrado'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MODO PROXIMO_CURSO: Seletor + Painel de Projeção do Cofre na Data de Início */}
        {reportScope === 'PROXIMO_CURSO' && (
          <div className="space-y-3 border-t border-slate-800 pt-3">
            {upcomingFormationCourses.length === 0 ? (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-300 space-y-1">
                <p className="font-bold text-amber-300">
                  Nenhum próximo curso de formação com data futura cadastrado no momento.
                </p>
                <p className="text-slate-400">
                  Cadastre um novo Curso de Formação com data de início posterior a hoje ({formatIsoToBrDate(todayIso)}) no módulo Academia / Curso de Formação para projetar o estoque do cofre MEAF na data de início.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold">
                      Próximo Curso Cadastrado • Projeção de Cofre na Data de Início
                    </span>
                    <h4 className="text-sm font-bold text-slate-100 mt-0.5">
                      {activeUpcomingCourse?.name}{' '}
                      <span className="text-amber-300 font-mono text-xs">
                        (Início em {upcomingProjection.targetStartBr})
                      </span>
                    </h4>
                  </div>

                  {upcomingFormationCourses.length > 1 && (
                    <select
                      value={activeUpcomingCourse?.id || ''}
                      onChange={(e) => {
                        setSelectedUpcomingCourseId(e.target.value);
                        setSelectedTurma('ALL');
                        setSelectedLessonNumber('ALL');
                      }}
                      className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                    >
                      {upcomingFormationCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} — Início: {formatIsoToBrDate(c.startDate)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-sky-200 font-semibold">
                    <CalendarClock className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      Projeção do Cofre MEAF até {upcomingProjection.targetStartBr}:
                    </span>
                  </div>
                  {upcomingProjection.contributingCourses.length === 0 ? (
                    <p className="text-slate-300 text-[11px]">
                      Não há consumo intermediário pendente de outros cursos antes de{' '}
                      <strong>{upcomingProjection.targetStartBr}</strong>. O estoque projetado na data de início corresponde integralmente ao saldo atual do cofre MEAF.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-300">
                        Antes do início de <strong>{activeUpcomingCourse?.name}</strong>, os cursos em andamento/anteriores abaixo consumirão munições do cofre atual:
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {upcomingProjection.contributingCourses.map((cc) => (
                          <div
                            key={cc.courseId}
                            className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 flex flex-col gap-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-100 truncate">{cc.courseName}</span>
                              <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                                -{cc.totalDeducted.toLocaleString('pt-BR')} un.
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400">{cc.method}</span>
                            <span className="text-[10px] font-mono text-sky-300">
                              {cc.byCaliber
                                .map((b) => `${b.caliberName}: -${b.shots.toLocaleString('pt-BR')}`)
                                .join(' • ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Filtros Detalhados */}
        <div className="border-t border-slate-800 pt-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[11px] font-bold text-slate-300">
              Refinar Visualização (Aulas com Tiro Real)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {reportScope === 'GERAL' && (
              <>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Ano do Curso
                  </label>
                  <select
                    value={selectedYear}
                    onChange={(e) => {
                      setSelectedYear(e.target.value);
                      setSelectedCourseId('ALL');
                      setSelectedTurma('ALL');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                  >
                    <option value="ALL">Todos os Anos</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Curso de Formação
                  </label>
                  <select
                    value={selectedCourseId}
                    onChange={(e) => {
                      setSelectedCourseId(e.target.value);
                      setSelectedTurma('ALL');
                      setSelectedLessonNumber('ALL');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                  >
                    <option value="ALL">Todos ({coursesInYear.length})</option>
                    {coursesInYear.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Turma</label>
              <select
                value={selectedTurma}
                onChange={(e) => setSelectedTurma(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
              >
                <option value="ALL">Todas as Turmas ({availableTurmaNames.length})</option>
                {availableTurmaNames.map((t) => (
                  <option key={t} value={t}>
                    Turma {activeTargetCourses.length === 1 ? formatCftpTurmaDisplay(t, activeTargetCourses[0].id) : t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Mês</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
              >
                <option value="ALL">Todos os Meses</option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatYearMonth(m)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Nº da Aula (Somente Tiro Real)
              </label>
              <select
                value={selectedLessonNumber}
                onChange={(e) => setSelectedLessonNumber(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
              >
                <option value="ALL">Todas com Tiro Real ({liveFireLessonsAvailable.length})</option>
                {liveFireLessonsAvailable.map((l) => (
                  <option key={l.lessonNumber} value={String(l.lessonNumber)}>
                    Aula {l.lessonNumber} — {l.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono uppercase tracking-wider">
              {forecast.isProjectedStock
                ? `Estoque Projetado (${forecast.projectionStartDateBr})`
                : 'Estoque MEAF Atual'}
            </span>
            <BarChart3 className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-black text-sky-300 font-mono tabular-nums mt-1.5">
            {forecast.totalAmmoAvailable.toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {forecast.isProjectedStock
              ? 'Saldo previsto no cofre ao iniciar'
              : 'Nos calibres demandados pelo plano'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono uppercase tracking-wider">Munições Previstas</span>
            <Disc className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-black text-slate-100 font-mono tabular-nums mt-1.5">
            {forecast.totalAmmoNeeded.toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {forecast.lessonRows.length} aula(s) com tiro real
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono uppercase tracking-wider">Sobra Após Curso</span>
            <ArrowRight className="w-4 h-4 text-emerald-400" />
          </div>
          <p
            className={`text-2xl font-black font-mono tabular-nums mt-1.5 ${
              forecast.totalSobra < 0 ? 'text-red-400' : 'text-emerald-300'
            }`}
          >
            {forecast.totalSobra.toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {forecast.totalSobra < 0 ? 'Déficit previsto no estoque' : 'Previsão de saldo remanescente'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono uppercase tracking-wider">Turmas &amp; Semáforo</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-xl font-black text-slate-100 font-mono tabular-nums mt-1.5">
            {activeTurmas.length}{' '}
            <span className="text-xs font-normal text-slate-400">/ {forecast.totalStudents} al.</span>
          </p>
          <div className="flex items-center gap-2 mt-1.5 text-[11px] font-mono tabular-nums">
            <span className="text-red-300 font-bold">{forecast.criticalCount} crít.</span>
            <span className="text-slate-600">·</span>
            <span className="text-amber-300 font-bold">{forecast.warningCount} &lt;30%</span>
            <span className="text-slate-600">·</span>
            <span className="text-emerald-300 font-bold">{forecast.healthyCount} ok</span>
          </div>
        </div>
      </div>

      {/* Traffic-Light Cards per Caliber */}
      <div className="space-y-3">
        <h4 className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold">
          Análise por Calibre de Munição ({forecast.isProjectedStock ? `Projeção para ${forecast.projectionStartDateBr}` : 'Semáforo de Disponibilidade MEAF'})
        </h4>

        {forecast.caliberRows.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
            Nenhuma previsão de munição encontrada para o escopo e filtros selecionados. Verifique se o Curso de Formação possui um Mapa de Aula vinculado com aulas de tiro real e turmas cadastradas.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {forecast.caliberRows.map((row) => {
              const badgeStyles =
                row.traffic.level === 'VERMELHO'
                  ? 'bg-red-500/15 border-red-500/50 text-red-200'
                  : row.traffic.level === 'AMARELO'
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                    : 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200';
              const cardBorder =
                row.traffic.level === 'VERMELHO'
                  ? 'border-red-500/45'
                  : row.traffic.level === 'AMARELO'
                    ? 'border-amber-500/45'
                    : 'border-emerald-500/35';

              return (
                <div
                  key={row.calKey}
                  className={`bg-slate-900 border ${cardBorder} rounded-2xl p-4 space-y-3`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-slate-400">Calibre</span>
                      <h5 className="text-base font-black text-slate-100">{row.caliberName}</h5>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${badgeStyles}`}
                    >
                      {row.traffic.level === 'VERMELHO' && <XCircle className="w-3.5 h-3.5 shrink-0" />}
                      {row.traffic.level === 'AMARELO' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                      {row.traffic.level === 'VERDE' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      <span>{row.traffic.label}</span>
                    </span>
                  </div>

                  <div className={`rounded-xl border px-3 py-2 text-xs font-semibold ${badgeStyles}`}>
                    {row.traffic.message}
                  </div>

                  {forecast.isProjectedStock && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 font-mono tabular-nums">
                      <span className="text-slate-400">
                        Cofre Hoje:{' '}
                        <strong className="text-slate-200">
                          {row.currentVaultAmmo.toLocaleString('pt-BR')}
                        </strong>
                      </span>
                      <span className="text-amber-300">
                        Consumo até {forecast.projectionStartDateBr}:{' '}
                        <strong>-{row.priorCoursesDeduction.toLocaleString('pt-BR')}</strong>
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] text-slate-400 block">
                        {forecast.isProjectedStock ? 'Estoque no Início' : 'Estoque MEAF'}
                      </span>
                      <span className="font-mono font-bold text-sky-300 tabular-nums text-sm">
                        {row.availableAmmo.toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] text-slate-400 block">Previsto</span>
                      <span className="font-mono font-bold text-amber-300 tabular-nums text-sm">
                        {row.neededAmmo.toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] text-slate-400 block">Sobra Pós-Curso</span>
                      <span
                        className={`font-mono font-bold tabular-nums text-sm ${
                          row.sobraAposCurso < 0 ? 'text-red-400' : 'text-emerald-300'
                        }`}
                      >
                        {row.sobraAposCurso.toLocaleString('pt-BR')} ({row.traffic.remainingPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[11px] text-slate-400">
                    <span>
                      Alunos:{' '}
                      <strong className="text-slate-200 font-mono">
                        {row.studentShots.toLocaleString('pt-BR')}
                      </strong>{' '}
                      · Professores:{' '}
                      <strong className="text-slate-200 font-mono">
                        {row.instructorShots.toLocaleString('pt-BR')}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                      Armas MEAF:{' '}
                      <strong className="text-slate-200 font-mono">{row.totalWeaponsMeaf}</strong> ·
                      Maior turma:{' '}
                      <strong className="text-slate-200 font-mono">
                        {row.maxSimultaneousWeapons}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Gráficos em cores claras (Estoque/Previsto/Sobra + Consumo por Aula) */}
      {forecast.caliberRows.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div
            className="bg-slate-50 border border-slate-300 rounded-2xl p-3 overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: caliberChartSvg }}
          />
          <div
            className="bg-slate-50 border border-slate-300 rounded-2xl p-3 overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: lessonChartSvg }}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* PREVISÃO DE GASTOS POR TURMA                                      */}
      {/* ================================================================= */}
      {forecast.turmaRows.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" />
              <h4 className="text-xs font-bold uppercase font-mono tracking-wider text-slate-200">
                Previsão de Gastos por Turma
              </h4>
            </div>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {forecast.turmaRows.length} turma(s) · Total:{' '}
              <strong className="text-amber-300">
                {forecast.totalAmmoNeeded.toLocaleString('pt-BR')} munições
              </strong>
            </span>
          </div>

          {/* Gráfico leve de barras por Turma */}
          <div className="p-3 border-b border-slate-800">
            <div
              className="bg-slate-50 border border-slate-300 rounded-xl p-2 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: turmaChartSvg }}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Turma</th>
                  {activeTargetCourses.length > 1 && <th className="px-4 py-2.5">Curso</th>}
                  <th className="px-4 py-2.5 text-center">Alunos</th>
                  <th className="px-4 py-2.5 text-center">Aulas c/ Tiro</th>
                  <th className="px-4 py-2.5">Consumo por Calibre</th>
                  <th className="px-4 py-2.5 text-right">Tiros Alunos / Prof.</th>
                  <th className="px-4 py-2.5 text-right">Total Previsto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {forecast.turmaRows.map((t) => (
                  <tr key={t.key} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-bold text-amber-300 whitespace-nowrap">
                      Turma {formatCftpTurmaDisplay(t.turmaCodigo, t.cursoId)}
                    </td>
                    {activeTargetCourses.length > 1 && (
                      <td className="px-4 py-2.5 text-slate-300">{t.cursoNome}</td>
                    )}
                    <td className="px-4 py-2.5 text-center font-mono text-slate-200 tabular-nums">
                      {t.qtdAlunos}
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono text-slate-300 tabular-nums">
                      {t.liveFireLessonsCount}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300 font-mono text-[11px]">
                      {t.caliberBreakdown
                        .map((c) => `${c.caliberName}: ${c.shots.toLocaleString('pt-BR')}`)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                      {t.studentShots.toLocaleString('pt-BR')} / {t.instructorShots.toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-300 tabular-nums">
                      {t.totalShots.toLocaleString('pt-BR')} un.
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TABELA DE SEPARAÇÃO DE MUNIÇÕES E CAIXAS POR TURMA E AULA DE TIRO */}
      {/* ================================================================= */}
      <div className="bg-slate-900 border border-amber-500/35 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/50">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-400 shrink-0" />
              <h4 className="text-xs font-bold uppercase font-mono tracking-wider text-slate-100">
                Separação de Munições e Caixas por Turma e Aula de Tiro
              </h4>
            </div>
            <p className="text-[11px] text-slate-400">
              Considera alunos + munição do professor + <strong className="text-amber-300">10% de margem de segurança</strong>, arredondado em{' '}
              <strong className="text-slate-200">múltiplos de 50</strong> (calibre{' '}
              <strong className="text-sky-300">12 GA em múltiplos de 25</strong>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-xl p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSeparationSortMode('TURMA')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold transition ${
                  separationSortMode === 'TURMA'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ArrowUpDown className="w-3 h-3" />
                <span>Por Turma / Aula</span>
              </button>
              <button
                type="button"
                onClick={() => setSeparationSortMode('DATA')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold transition ${
                  separationSortMode === 'DATA'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Calendar className="w-3 h-3" />
                <span>Por Data</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintSeparationTable}
              disabled={displayedSeparationRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs whitespace-nowrap transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir Separação</span>
            </button>
          </div>
        </div>

        {/* Resumo total de caixas a separar por calibre */}
        {separationTotalsByCaliber.length > 0 && (
          <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-950/30 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase text-slate-400 font-bold mr-1">
              Total de Caixas a Separar:
            </span>
            {separationTotalsByCaliber.map((c) => (
              <span
                key={`${c.caliberName}-${c.boxSize}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono tabular-nums"
              >
                <span className="font-bold text-sky-300">{c.caliberName}</span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-100 font-bold">
                  {c.totalAmmo.toLocaleString('pt-BR')} un.
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-amber-300 font-bold">
                  {c.totalBoxes} {c.totalBoxes === 1 ? 'caixa' : 'caixas'} (×{c.boxSize})
                </span>
              </span>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Turma</th>
                <th className="px-3 py-2.5 text-center whitespace-nowrap">Aula</th>
                <th className="px-4 py-2.5">Descrição da Arma do Tiro</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Quantidade de Munições</th>
                <th className="px-3 py-2.5 text-center whitespace-nowrap">Calibre</th>
                <th className="px-4 py-2.5 text-center whitespace-nowrap">Caixas a Separar</th>
                <th className="px-4 py-2.5 text-center whitespace-nowrap">Data da Aula</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {displayedSeparationRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 italic">
                    Nenhuma aula de tiro encontrada para as turmas e filtros selecionados.
                  </td>
                </tr>
              ) : (
                displayedSeparationRows.map((row, idx) => {
                  const prevRow = idx > 0 ? displayedSeparationRows[idx - 1] : null;
                  const isNewTurmaGroup =
                    separationSortMode === 'TURMA' &&
                    prevRow &&
                    (prevRow.turmaCodigo !== row.turmaCodigo || prevRow.courseId !== row.courseId);

                  return (
                    <tr
                      key={row.key}
                      className={`hover:bg-slate-800/35 transition ${
                        isNewTurmaGroup ? 'border-t-2 border-t-amber-500/40' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-amber-300">{formatCftpTurmaDisplay(row.turmaCodigo, row.courseId)}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {row.qtdAlunos} aluno(s)
                          {activeTargetCourses.length > 1 ? ` · ${row.courseName}` : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono font-bold text-amber-400">
                          AULA {row.lessonNumber}
                        </span>
                      </td>

                      <td className="px-4 py-2.5">
                        <div className="font-bold text-slate-100">{row.weaponShotDesc}</div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {row.formattedLine}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="font-mono font-bold text-emerald-300 tabular-nums">
                          {row.roundedAmmo.toLocaleString('pt-BR')} munições{' '}
                          <span className="text-sky-300">{row.caliberName}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                          Base: {row.baseShots.toLocaleString('pt-BR')} ({row.studentShots} al. +{' '}
                          {row.instructorShots} prof.) · +10%: {row.withSafetyMargin.toLocaleString('pt-BR')}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border font-mono font-bold text-[11px] ${
                            row.is12Ga
                              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                              : 'bg-slate-800/80 border-slate-700 text-slate-200'
                          }`}
                        >
                          {row.caliberName}
                        </span>
                      </td>

                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 font-mono font-bold tabular-nums">
                          {row.boxesCount}{' '}
                          {row.boxesCount === 1 ? 'caixa de munições' : 'caixas de munições'}
                        </span>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          múltiplos de {row.boxSize}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-center font-mono font-bold whitespace-nowrap tabular-nums">
                        {row.lessonDateIso ? (
                          <span className="text-slate-100">{row.lessonDateBr}</span>
                        ) : (
                          <span className="text-slate-500 font-normal italic">A definir</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================================================================= */}
      {/* ARMAMENTO PREVISTO NO MAPA DE AULA (1 ARMA POR ALUNO) — SEM STATUS*/}
      {/* ================================================================= */}
      {forecast.weaponSpecsRows.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-amber-400" />
              <h4 className="text-xs font-bold uppercase font-mono tracking-wider text-slate-200">
                Armamento Previsto no Mapa de Aula (1 Arma por Aluno)
              </h4>
            </div>
            <span className="text-[11px] text-slate-400">
              Quantitativo patrimonial (armas não são consumíveis)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Especificação da Arma</th>
                  <th className="px-4 py-2.5 text-center">Necessárias (Maior Turma)</th>
                  <th className="px-4 py-2.5 text-center">Total Cadastradas na Unidade MEAF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {forecast.weaponSpecsRows.map((w, idx) => (
                  <tr key={`${w.label}-${idx}`} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-semibold text-slate-100">{w.label}</td>
                    <td className="px-4 py-2.5 text-center font-mono font-bold text-amber-300 tabular-nums">
                      {w.maxStudentsInSingleTurma}
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono font-bold text-sky-300 tabular-nums">
                      {w.totalMeafRegistered}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detalhamento por Aula com Tiro Real */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-amber-400" />
            <h4 className="text-xs font-bold uppercase font-mono tracking-wider text-slate-200">
              Detalhamento por Aula com Tiro Real
            </h4>
          </div>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {forecast.lessonRows.length} aula(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5">Aula</th>
                {activeTargetCourses.length > 1 && <th className="px-4 py-2.5">Curso</th>}
                <th className="px-4 py-2.5">Título</th>
                <th className="px-4 py-2.5">Calibre(s)</th>
                <th className="px-4 py-2.5 text-center">Turmas / Alunos</th>
                <th className="px-4 py-2.5 text-center">Tiros Aluno / Prof.</th>
                <th className="px-4 py-2.5 text-right">Total Previsto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {forecast.lessonRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeTargetCourses.length > 1 ? 7 : 6}
                    className="px-4 py-6 text-center text-slate-500 italic"
                  >
                    Nenhuma aula com tiro real encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                forecast.lessonRows.map((l) => (
                  <tr key={`${l.courseId}-${l.lessonNumber}`} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-mono font-bold text-amber-400 whitespace-nowrap">
                      Aula {l.lessonNumber}
                    </td>
                    {activeTargetCourses.length > 1 && (
                      <td className="px-4 py-2.5 text-slate-300">{l.courseName}</td>
                    )}
                    <td className="px-4 py-2.5 text-slate-100 font-medium">{l.lessonTitle}</td>
                    <td className="px-4 py-2.5 text-slate-300 font-mono">{l.calibers.join(', ')}</td>
                    <td className="px-4 py-2.5 text-center font-mono text-slate-300 tabular-nums">
                      {l.turmasCount}t · {l.totalStudents} al.
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono text-slate-300 tabular-nums">
                      {l.shotsPerStudent} / {l.instructorShotsPerTurma}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-300 tabular-nums">
                      {l.totalShots.toLocaleString('pt-BR')} un.
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
