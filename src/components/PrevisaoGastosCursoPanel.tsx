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
  Printer,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Filter,
  Disc,
  Crosshair,
  Users,
  Calendar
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
  logoUrl?: string;
}

interface TurmaResolved {
  id: string;
  cursoId: string;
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
  const safeAvail = Math.max(0, Number(available || 0));
  const safeNeed = Math.max(0, Number(needed || 0));
  const remainingQty = safeAvail - safeNeed;

  if (safeNeed === 0) {
    return {
      level: 'VERDE',
      label: 'Confortável',
      message: 'Estoque com sobra confortável, acima de 30% após curso de formação.',
      remainingQty: safeAvail,
      remainingPct: 100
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

export function computeLessonAmmoNeed(lesson: LessonPlanItem, qtdAlunos: number): {
  shotsPerStudent: number;
  instructorShots: number;
  totalShots: number;
} {
  if (!isLiveFireLesson(lesson)) {
    return { shotsPerStudent: 0, instructorShots: 0, totalShots: 0 };
  }
  const perStudent = Math.max(0, Number(lesson.shotsPerStudent || 0));
  const inst =
    lesson.instructorShots !== undefined && lesson.instructorShots !== null && Number(lesson.instructorShots) > 0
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

function extractYearFromCourse(course: AcademyCourse, plans: LessonPlan[]): string {
  if (course.startDate && /^\d{4}/.test(course.startDate)) return course.startDate.slice(0, 4);
  if (course.endDate && /^\d{4}/.test(course.endDate)) return course.endDate.slice(0, 4);
  const linkedPlan = plans.find((p) => p.id === course.lessonPlanId);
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
  logoUrl = DEFAULT_SYSTEM_LOGO
}) => {
  const formationCourses = useMemo(
    () => courses.filter((c) => c.type === 'Formação'),
    [courses]
  );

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

  const coursesInYear = useMemo(() => {
    if (selectedYear === 'ALL') return formationCourses;
    return formationCourses.filter((c) => extractYearFromCourse(c, lessonPlans) === selectedYear);
  }, [formationCourses, lessonPlans, selectedYear]);

  const filteredCourses = useMemo(() => {
    if (selectedCourseId === 'ALL') return coursesInYear;
    return coursesInYear.filter((c) => c.id === selectedCourseId);
  }, [coursesInYear, selectedCourseId]);

  // Identificar unidade MEAF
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

  // Armas disponíveis "No Cofre" na MEAF por calibre e por especificação (tipo + modelo + calibre)
  const meafWeaponsSummary = useMemo(() => {
    const byCaliber = new Map<string, { total: number; noCofre: number; emAula: number }>();
    const bySpec = new Map<string, { label: string; caliber: string; total: number; noCofre: number }>();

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

  // Resolver turmas e alunos de cada curso filtrado
  const resolvedTurmas = useMemo<TurmaResolved[]>(() => {
    const out: TurmaResolved[] = [];

    for (const course of filteredCourses) {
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
        // Meses do cronograma do curso para esta turma
        (course.moduleSchedule || []).forEach((row) => {
          if (normStr(row.turma) === turmaKey) {
            const ym = parseMonthFromDateStr(row.data);
            if (ym) monthsSet.add(ym);
          }
        });
        // Meses das designações de equipes para esta turma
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
          turmaCodigo: t.turma,
          qtdAlunos: alunosCount > 0 ? alunosCount : 0,
          months: Array.from(monthsSet).sort()
        });
      }

      // Fallback para turmas cadastradas em CourseClass ou apenas no moduleSchedule
      for (const cc of cClasses) {
        const classLabel = String(cc.name || cc.turmaNumber || cc.code || cc.turmaCalendario || 'Turma').trim();
        const turmaKey = normStr(classLabel);
        if (seenNames.has(turmaKey)) continue;
        seenNames.add(turmaKey);
        const ymStart = parseMonthFromDateStr(course.startDate);
        out.push({
          id: cc.id,
          cursoId: course.id,
          turmaCodigo: classLabel,
          qtdAlunos: Number(cc.studentCount || 0),
          months: ymStart ? [ymStart] : []
        });
      }

      if (cTurmas.length === 0 && cClasses.length === 0 && Array.isArray(course.moduleSchedule)) {
        const schedTurmas: string[] = Array.from(
          new Set<string>(course.moduleSchedule.map((r) => String(r.turma || '').trim()).filter(Boolean))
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
            turmaCodigo: st,
            qtdAlunos: alunosCount,
            months: Array.from(monthsSet).sort()
          });
        }
      }
    }

    return out;
  }, [filteredCourses, turmasCftp, alunosTurmaCftp, courseClasses, designacoes]);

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

  // Aulas com TIRO REAL apenas para o filtro de número de aula
  const liveFireLessonsAvailable = useMemo(() => {
    const map = new Map<number, string>();
    for (const course of filteredCourses) {
      const plan = lessonPlans.find((p) => p.id === course.lessonPlanId);
      if (!plan) continue;
      (plan.lessonsData || []).forEach((l) => {
        if (isLiveFireLesson(l)) {
          if (!map.has(l.lessonNumber)) {
            map.set(l.lessonNumber, l.title || l.name || `Aula ${l.lessonNumber}`);
          }
        }
      });
    }
    return Array.from(map.entries())
      .map(([lessonNumber, title]) => ({ lessonNumber, title }))
      .sort((a, b) => a.lessonNumber - b.lessonNumber);
  }, [filteredCourses, lessonPlans]);

  // Turmas efetivamente filtradas por Turma e Mês
  const activeTurmas = useMemo(() => {
    return resolvedTurmas.filter((t) => {
      if (selectedTurma !== 'ALL' && t.turmaCodigo !== selectedTurma) return false;
      if (selectedMonth !== 'ALL' && !t.months.includes(selectedMonth)) return false;
      return true;
    });
  }, [resolvedTurmas, selectedTurma, selectedMonth]);

  // Cálculo completo da previsão de gastos
  const forecast = useMemo(() => {
    const courseLabel =
      filteredCourses.length === 1
        ? filteredCourses[0].name
        : filteredCourses.length > 1
        ? `${filteredCourses.length} Cursos de Formação`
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

    const lessonRows: Array<{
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
    }> = [];

    const turmaTotals = new Map<string, { turmaCodigo: string; qtdAlunos: number; totalShots: number }>();

    const weaponSpecDemand = new Map<
      string,
      {
        label: string;
        caliber: string;
        maxStudentsInSingleTurma: number;
        totalTurmasUsing: number;
        availableNoCofre: number;
      }
    >();

    for (const course of filteredCourses) {
      const plan = lessonPlans.find((p) => p.id === course.lessonPlanId);
      if (!plan) continue;
      const courseTurmas = activeTurmas.filter((t) => t.cursoId === course.id);
      if (courseTurmas.length === 0) continue;

      const maxStudentsCourseTurma = Math.max(...courseTurmas.map((t) => t.qtdAlunos), 0);

      for (const lesson of plan.lessonsData || []) {
        const isLiveFire = isLiveFireLesson(lesson);
        const isWeaponLesson = isWeaponPracticeLesson(lesson);

        // Quando um número de aula específico está selecionado, filtrar por ele
        if (selectedLessonNumber !== 'ALL' && String(lesson.lessonNumber) !== selectedLessonNumber) {
          continue;
        }

        // Armas necessárias (1 por aluno em Manejo e Tiro)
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
            const avail = stockSpec ? stockSpec.noCofre : fallbackCalStock?.noCofre || 0;
            const curr = weaponSpecDemand.get(specKey) || {
              label: sp.label || `${sp.weaponType} - ${sp.weaponModel} - ${sp.caliberName}`,
              caliber: sp.caliberName || 'N/I',
              maxStudentsInSingleTurma: 0,
              totalTurmasUsing: courseTurmas.length,
              availableNoCofre: avail
            };
            curr.maxStudentsInSingleTurma = Math.max(curr.maxStudentsInSingleTurma, maxStudentsCourseTurma);
            curr.totalTurmasUsing = Math.max(curr.totalTurmasUsing, courseTurmas.length);
            weaponSpecDemand.set(specKey, curr);
          }
        }

        if (!isLiveFire) continue;

        const lessonCalibers = getLessonCalibers(lesson);
        let lessonTotalShots = 0;
        let lessonTotalStudents = 0;
        let perStudentVal = 0;
        let instVal = 0;

        for (const t of courseTurmas) {
          const calc = computeLessonAmmoNeed(lesson, t.qtdAlunos);
          perStudentVal = calc.shotsPerStudent;
          instVal = calc.instructorShots;
          lessonTotalShots += calc.totalShots;
          lessonTotalStudents += t.qtdAlunos;

          const tt = turmaTotals.get(t.turmaCodigo) || {
            turmaCodigo: t.turmaCodigo,
            qtdAlunos: t.qtdAlunos,
            totalShots: 0
          };
          tt.totalShots += calc.totalShots;
          turmaTotals.set(t.turmaCodigo, tt);
        }

        // Distribuir entre os calibres da aula (normalmente 1 calibre por aula)
        const divisor = Math.max(1, lessonCalibers.length);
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
          const shareInst = Math.ceil((courseTurmas.length * instVal) / divisor);
          curr.totalShots += shareTotal;
          curr.studentShots += shareStudents;
          curr.instructorShots += shareInst;
          curr.lessonsCount += 1;
          curr.maxSimultaneousWeapons = Math.max(curr.maxSimultaneousWeapons, maxStudentsCourseTurma);
          caliberDemand.set(calKey, curr);
        }

        lessonRows.push({
          courseId: course.id,
          courseName: course.name,
          lessonNumber: lesson.lessonNumber,
          lessonTitle: lesson.title || lesson.name || `Aula ${lesson.lessonNumber}`,
          calibers: lessonCalibers,
          turmasCount: courseTurmas.length,
          totalStudents: lessonTotalStudents,
          shotsPerStudent: perStudentVal,
          instructorShotsPerTurma: instVal,
          totalShots: lessonTotalShots,
          maxWeaponsNeeded: maxStudentsCourseTurma
        });
      }
    }

    const caliberRows = Array.from(caliberDemand.entries())
      .map(([calKey, d]) => {
        const stockEntry = meafAmmoByCaliber.get(calKey);
        const availableAmmo = stockEntry?.quantity || 0;
        const traffic = evaluateStockTrafficLight(availableAmmo, d.totalShots, courseLabel);
        const weaponStock = meafWeaponsSummary.byCaliber.get(calKey) || { total: 0, noCofre: 0, emAula: 0 };
        const weaponTraffic = evaluateStockTrafficLight(
          weaponStock.noCofre,
          d.maxSimultaneousWeapons,
          courseLabel
        );
        return {
          calKey,
          caliberName: stockEntry?.displayName || d.caliberName,
          neededAmmo: d.totalShots,
          studentShots: d.studentShots,
          instructorShots: d.instructorShots,
          lessonsCount: d.lessonsCount,
          availableAmmo,
          traffic,
          maxSimultaneousWeapons: d.maxSimultaneousWeapons,
          availableWeaponsNoCofre: weaponStock.noCofre,
          totalWeaponsMeaf: weaponStock.total,
          weaponTraffic
        };
      })
      .sort((a, b) => b.neededAmmo - a.neededAmmo);

    const weaponSpecsRows = Array.from(weaponSpecDemand.values()).map((w) => ({
      ...w,
      traffic: evaluateStockTrafficLight(w.availableNoCofre, w.maxStudentsInSingleTurma, courseLabel)
    }));

    const totalAmmoNeeded = caliberRows.reduce((acc, r) => acc + r.neededAmmo, 0);
    const totalAmmoAvailable = caliberRows.reduce((acc, r) => acc + r.availableAmmo, 0);
    const totalStudents = activeTurmas.reduce((acc, t) => acc + t.qtdAlunos, 0);
    const maxStudentsInTurma = activeTurmas.reduce((acc, t) => Math.max(acc, t.qtdAlunos), 0);
    const criticalCount = caliberRows.filter((r) => r.traffic.level === 'VERMELHO').length;
    const warningCount = caliberRows.filter((r) => r.traffic.level === 'AMARELO').length;
    const healthyCount = caliberRows.filter((r) => r.traffic.level === 'VERDE').length;

    return {
      courseLabel,
      caliberRows,
      weaponSpecsRows,
      lessonRows: lessonRows.sort((a, b) => a.lessonNumber - b.lessonNumber),
      turmaRows: Array.from(turmaTotals.values()).sort((a, b) =>
        a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true })
      ),
      totalAmmoNeeded,
      totalAmmoAvailable,
      totalStudents,
      maxStudentsInTurma,
      criticalCount,
      warningCount,
      healthyCount
    };
  }, [filteredCourses, lessonPlans, activeTurmas, selectedLessonNumber, meafAmmoByCaliber, meafWeaponsSummary]);

  // Gerar SVG de gráfico de barras por calibre (usado na tela e na impressão)
  const caliberChartSvg = useMemo(() => {
    const rows = forecast.caliberRows;
    if (rows.length === 0) return '';
    const maxVal = Math.max(
      ...rows.map((r) => Math.max(r.availableAmmo, r.neededAmmo)),
      1
    );
    const rowH = 54;
    const width = 760;
    const labelW = 140;
    const barMaxW = 470;
    const height = rows.length * rowH + 46;

    const bars = rows
      .map((r, idx) => {
        const y = 32 + idx * rowH;
        const availW = Math.max(2, Math.round((r.availableAmmo / maxVal) * barMaxW));
        const needW = Math.max(2, Math.round((r.neededAmmo / maxVal) * barMaxW));
        const needColor =
          r.traffic.level === 'VERMELHO'
            ? '#ef4444'
            : r.traffic.level === 'AMARELO'
            ? '#f59e0b'
            : '#10b981';
        return `
          <g>
            <text x="8" y="${y + 16}" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#cbd5e1">${escapeHtmlText(r.caliberName)}</text>
            <rect x="${labelW}" y="${y + 2}" width="${availW}" height="14" rx="3" fill="#38bdf8" />
            <text x="${labelW + availW + 6}" y="${y + 13}" font-family="Courier New, monospace" font-size="10" font-weight="700" fill="#7dd3fc">Estoque: ${r.availableAmmo.toLocaleString('pt-BR')}</text>
            <rect x="${labelW}" y="${y + 20}" width="${needW}" height="14" rx="3" fill="${needColor}" />
            <text x="${labelW + needW + 6}" y="${y + 31}" font-family="Courier New, monospace" font-size="10" font-weight="700" fill="${needColor}">Previsto: ${r.neededAmmo.toLocaleString('pt-BR')}</text>
            <line x1="8" y1="${y + 44}" x2="${width - 8}" y2="${y + 44}" stroke="#334155" stroke-dasharray="3 3" stroke-width="1" />
          </g>
        `;
      })
      .join('');

    return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#0f172a" />
      <text x="10" y="18" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#f8fafc">ESTOQUE ATUAL MEAF (AZUL) vs. CONSUMO PREVISTO POR CALIBRE (SEMÁFORO)</text>
      ${bars}
    </svg>`;
  }, [forecast.caliberRows]);

  const printCaliberChartSvg = useMemo(() => {
    // Versão alto-contraste fundo branco para impressão A4
    return caliberChartSvg
      .replace(/fill="#0f172a"/g, 'fill="#f8fafc"')
      .replace(/fill="#f8fafc"/g, 'fill="#0f172a"')
      .replace(/fill="#cbd5e1"/g, 'fill="#0f172a"')
      .replace(/fill="#7dd3fc"/g, 'fill="#0369a1"')
      .replace(/fill="#38bdf8"/g, 'fill="#0284c7"')
      .replace(/stroke="#334155"/g, 'stroke="#cbd5e1"');
  }, [caliberChartSvg]);

  const lessonChartSvg = useMemo(() => {
    const rows = forecast.lessonRows.slice(0, 14);
    if (rows.length === 0) return '';
    const maxVal = Math.max(...rows.map((r) => r.totalShots), 1);
    const width = 760;
    const height = 210;
    const padL = 44;
    const padB = 34;
    const padT = 28;
    const chartW = width - padL - 20;
    const chartH = height - padT - padB;
    const step = chartW / Math.max(rows.length, 1);
    const barW = Math.min(42, Math.max(14, step * 0.6));

    const bars = rows
      .map((r, i) => {
        const h = Math.max(4, Math.round((r.totalShots / maxVal) * chartH));
        const x = Math.round(padL + i * step + (step - barW) / 2);
        const y = padT + (chartH - h);
        return `
          <g>
            <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="3" fill="#f59e0b" />
            <text x="${x + barW / 2}" y="${y - 5}" text-anchor="middle" font-family="Courier New, monospace" font-size="9" font-weight="700" fill="#fbbf24">${r.totalShots}</text>
            <text x="${x + barW / 2}" y="${height - 14}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#cbd5e1">A${r.lessonNumber}</text>
          </g>
        `;
      })
      .join('');

    return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#0f172a" />
      <text x="12" y="17" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#f8fafc">CONSUMO PREVISTO POR AULA COM TIRO REAL (DISPAROS TOTAIS)</text>
      <line x1="${padL}" y1="${padT + chartH}" x2="${width - 14}" y2="${padT + chartH}" stroke="#475569" stroke-width="1" />
      ${bars}
    </svg>`;
  }, [forecast.lessonRows]);

  const printLessonChartSvg = useMemo(() => {
    return lessonChartSvg
      .replace(/fill="#0f172a"/g, 'fill="#f8fafc"')
      .replace(/fill="#f8fafc"/g, 'fill="#0f172a"')
      .replace(/fill="#cbd5e1"/g, 'fill="#0f172a"')
      .replace(/fill="#fbbf24"/g, 'fill="#b45309"')
      .replace(/fill="#f59e0b"/g, 'fill="#d97706"')
      .replace(/stroke="#475569"/g, 'stroke="#94a3b8"');
  }, [lessonChartSvg]);

  const handlePrintReport = () => {
    const docTitle = buildStandardDocumentTitle(
      'Relatório de Previsão de Gastos (Gestão de Cursos MEAF)',
      selectedYear === 'ALL' ? 'Todos os Anos' : selectedYear,
      forecast.courseLabel
    );

    const filterSummary = [
      `Ano: ${selectedYear === 'ALL' ? 'Todos' : selectedYear}`,
      `Curso: ${selectedCourseId === 'ALL' ? 'Todos em Andamento' : forecast.courseLabel}`,
      `Turma: ${selectedTurma === 'ALL' ? 'Todas' : selectedTurma}`,
      `Mês: ${selectedMonth === 'ALL' ? 'Todos' : formatYearMonth(selectedMonth)}`,
      `Aula (Tiro Real): ${selectedLessonNumber === 'ALL' ? 'Todas as Aulas com Tiro Real' : `Aula ${selectedLessonNumber}`}`
    ].join('  |  ');

    const caliberTableHtml = forecast.caliberRows
      .map((r) => {
        const bg =
          r.traffic.level === 'VERMELHO'
            ? '#fee2e2;color:#991b1b;border-color:#fca5a5'
            : r.traffic.level === 'AMARELO'
            ? '#fef3c7;color:#92400e;border-color:#fcd34d'
            : '#dcfce7;color:#166534;border-color:#86efac';
        return `
        <tr>
          <td style="font-weight:700;">${escapeHtmlText(r.caliberName)}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;">${r.availableAmmo.toLocaleString('pt-BR')}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;">${r.neededAmmo.toLocaleString('pt-BR')}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;">${r.traffic.remainingQty.toLocaleString('pt-BR')} (${r.traffic.remainingPct}%)</td>
          <td style="text-align:center;">${r.maxSimultaneousWeapons} arma(s) / ${r.availableWeaponsNoCofre} no cofre</td>
          <td><span style="display:inline-block;padding:3px 7px;border-radius:4px;border:1px solid;font-size:9px;font-weight:700;background:${bg};">${escapeHtmlText(r.traffic.message)}</span></td>
        </tr>`;
      })
      .join('');

    const lessonTableHtml = forecast.lessonRows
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

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; line-height: 1.35; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
    .header-left { display: flex; align-items: center; gap: 10px; }
    .header img { width: 46px; height: 46px; object-fit: contain; }
    .header h1 { margin: 0; font-size: 13px; text-transform: uppercase; }
    .header p { margin: 2px 0 0; font-size: 9.5px; color: #475569; }
    .filters { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 5px; padding: 6px 10px; font-size: 9.5px; margin-bottom: 10px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #fff; }
    .kpi .k { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi .v { font-size: 16px; font-weight: 900; font-family: "Courier New", monospace; margin-top: 2px; }
    .charts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; page-break-inside: avoid; }
    .chart-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; background: #f8fafc; }
    h2 { font-size: 11px; text-transform: uppercase; background: #f1f5f9; border-left: 3px solid #0f172a; padding: 4px 8px; margin: 12px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
    th { background: #f8fafc; font-size: 9.5px; text-transform: uppercase; color: #334155; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <img src="${escapeHtmlText(logoUrl)}" alt="Brasão PCMG" />
      <div>
        <h1>Polícia Civil de Minas Gerais • ACADEPOL / MEAF</h1>
        <p><strong>PREVISÃO DE GASTOS DE MUNIÇÕES E ARMAMENTO — CURSO DE FORMAÇÃO</strong></p>
      </div>
    </div>
    <div style="text-align:right;font-size:9.5px;color:#334155;">
      <div><strong>Escopo:</strong> ${escapeHtmlText(forecast.courseLabel)}</div>
      <div>Emissão: ${escapeHtmlText(new Date().toLocaleString('pt-BR'))}</div>
    </div>
  </div>

  <div class="filters"><strong>Filtros aplicados:</strong> ${escapeHtmlText(filterSummary)}</div>

  <div class="kpi-grid">
    <div class="kpi"><div class="k">Total de Munições Previstas</div><div class="v">${forecast.totalAmmoNeeded.toLocaleString('pt-BR')}</div></div>
    <div class="kpi"><div class="k">Estoque Atual MEAF (Calibres do Curso)</div><div class="v">${forecast.totalAmmoAvailable.toLocaleString('pt-BR')}</div></div>
    <div class="kpi"><div class="k">Turmas / Alunos Considerados</div><div class="v">${activeTurmas.length} / ${forecast.totalStudents}</div></div>
    <div class="kpi"><div class="k">Alertas (Crítico / &lt;30% / Confortável)</div><div class="v">${forecast.criticalCount} / ${forecast.warningCount} / ${forecast.healthyCount}</div></div>
  </div>

  <div class="charts-grid">
    <div class="chart-box">${printCaliberChartSvg || '<p style="text-align:center;color:#64748b;">Sem dados de calibre.</p>'}</div>
    <div class="chart-box">${printLessonChartSvg || '<p style="text-align:center;color:#64748b;">Sem aulas de tiro real.</p>'}</div>
  </div>

  <h2>1. Previsão Detalhada por Calibre e Semáforo de Estoque MEAF</h2>
  <table>
    <thead>
      <tr>
        <th>Calibre</th>
        <th style="text-align:right;">Estoque MEAF</th>
        <th style="text-align:right;">Consumo Previsto</th>
        <th style="text-align:right;">Saldo Após Curso</th>
        <th style="text-align:center;">Armas Simultâneas (1/Aluno)</th>
        <th>Sinalização de Estoque</th>
      </tr>
    </thead>
    <tbody>
      ${caliberTableHtml || '<tr><td colspan="6" style="text-align:center;color:#64748b;">Nenhum calibre encontrado para os filtros selecionados.</td></tr>'}
    </tbody>
  </table>

  <h2>2. Detalhamento por Aula com Tiro Real</h2>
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
</body>
</html>`;

    printDocumentInPage(html, docTitle);
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">
              Filtros de Previsão de Gastos (Aulas com Tiro Real)
            </h3>
          </div>
          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir Relatório (Gráficos e Detalhes)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Ano do Curso</label>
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
            <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Curso de Formação</label>
            <select
              value={selectedCourseId}
              onChange={(e) => {
                setSelectedCourseId(e.target.value);
                setSelectedTurma('ALL');
                setSelectedLessonNumber('ALL');
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
            >
              <option value="ALL">Todos em Andamento ({coursesInYear.length})</option>
              {coursesInYear.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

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
                  Turma {t}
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

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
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
            <span className="text-[10px] font-mono uppercase tracking-wider">Estoque MEAF Atual</span>
            <BarChart3 className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-black text-sky-300 font-mono tabular-nums mt-1.5">
            {forecast.totalAmmoAvailable.toLocaleString('pt-BR')}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Nos calibres demandados pelo plano
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono uppercase tracking-wider">Turmas &amp; Alunos</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-black text-slate-100 font-mono tabular-nums mt-1.5">
            {activeTurmas.length}{' '}
            <span className="text-sm font-normal text-slate-400">/ {forecast.totalStudents} alunos</span>
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Pico: {forecast.maxStudentsInTurma} armas simultâneas (1/aluno)
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono uppercase tracking-wider">Semáforo de Calibres</span>
            <Calendar className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-mono font-bold tabular-nums">
              <XCircle className="w-3.5 h-3.5" /> {forecast.criticalCount}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold tabular-nums">
              <AlertTriangle className="w-3.5 h-3.5" /> {forecast.warningCount}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-mono font-bold tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5" /> {forecast.healthyCount}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Crítico • &lt;30% • Sobra ≥30%</p>
        </div>
      </div>

      {/* Traffic-Light Cards per Caliber */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold">
            Análise por Calibre de Munição (Semáforo de Disponibilidade MEAF)
          </h4>
        </div>

        {forecast.caliberRows.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
            Nenhuma previsão de munição encontrada para os filtros atuais. Verifique se o Curso de Formação possui um Mapa de Aula vinculado com aulas de tiro real e turmas cadastradas.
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

                  {/* Exact required status message */}
                  <div className={`rounded-xl border px-3 py-2 text-xs font-semibold ${badgeStyles}`}>
                    {row.traffic.message}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] text-slate-400 block">Estoque MEAF</span>
                      <span className="font-mono font-bold text-sky-300 tabular-nums text-sm">
                        {row.availableAmmo.toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] text-slate-400 block">Consumo Previsto</span>
                      <span className="font-mono font-bold text-amber-300 tabular-nums text-sm">
                        {row.neededAmmo.toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] text-slate-400 block">Saldo Pós-Curso</span>
                      <span
                        className={`font-mono font-bold tabular-nums text-sm ${
                          row.traffic.remainingQty < 0 ? 'text-red-400' : 'text-emerald-300'
                        }`}
                      >
                        {row.traffic.remainingQty.toLocaleString('pt-BR')} ({row.traffic.remainingPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[11px] text-slate-400">
                    <span>
                      Alunos: <strong className="text-slate-200 font-mono">{row.studentShots.toLocaleString('pt-BR')}</strong> •
                      Professores: <strong className="text-slate-200 font-mono">{row.instructorShots.toLocaleString('pt-BR')}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                      Armas no Cofre: <strong className="text-slate-200 font-mono">{row.availableWeaponsNoCofre}</strong> / Necessárias:{' '}
                      <strong className="text-slate-200 font-mono">{row.maxSimultaneousWeapons}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SVG Charts */}
      {forecast.caliberRows.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: caliberChartSvg }}
          />
          <div
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: lessonChartSvg }}
          />
        </div>
      )}

      {/* Weapons Compatibility Table */}
      {forecast.weaponSpecsRows.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-amber-400" />
              <h4 className="text-xs font-bold uppercase font-mono tracking-wider text-slate-200">
                Armamento Previsto no Mapa de Aula (1 Arma por Aluno)
              </h4>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Especificação da Arma</th>
                  <th className="px-4 py-2.5 text-center">Necessárias (Maior Turma)</th>
                  <th className="px-4 py-2.5 text-center">Disponíveis no Cofre MEAF</th>
                  <th className="px-4 py-2.5">Status</th>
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
                      {w.availableNoCofre}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${
                          w.traffic.level === 'VERMELHO'
                            ? 'bg-red-500/15 border-red-500/40 text-red-300'
                            : w.traffic.level === 'AMARELO'
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        }`}
                      >
                        {w.traffic.level === 'VERMELHO' && <XCircle className="w-3 h-3" />}
                        {w.traffic.level === 'AMARELO' && <AlertTriangle className="w-3 h-3" />}
                        {w.traffic.level === 'VERDE' && <CheckCircle2 className="w-3 h-3" />}
                        <span>{w.traffic.message}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Live-Fire Lessons Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase font-mono tracking-wider text-slate-200">
            Detalhamento por Aula com Tiro Real
          </h4>
          <span className="text-[11px] font-mono text-slate-400">
            {forecast.lessonRows.length} aula(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5">Aula</th>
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
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500 italic">
                    Nenhuma aula com tiro real encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                forecast.lessonRows.map((l) => (
                  <tr key={`${l.courseId}-${l.lessonNumber}`} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-mono font-bold text-amber-400 whitespace-nowrap">
                      Aula {l.lessonNumber}
                    </td>
                    <td className="px-4 py-2.5 text-slate-100 font-medium">{l.lessonTitle}</td>
                    <td className="px-4 py-2.5 text-slate-300 font-mono">{l.calibers.join(', ')}</td>
                    <td className="px-4 py-2.5 text-center font-mono text-slate-300 tabular-nums">
                      {l.turmasCount}t • {l.totalStudents} al.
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
