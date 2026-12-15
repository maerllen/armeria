import React, { useMemo, useState } from 'react';
import {
  User,
  Department,
  Unit,
  VaultSpace,
  Caliber,
  AmmunitionStock,
  Weapon,
  AcademyCourse,
  LessonPlanItem,
  GestaoCursosCaixa,
  GestaoCursosRemessa,
  canAccessGestaoCursos,
  isMeafUnitObj,
  getAnnualHourColorClass,
  getMonthlyHourColorClass,
  getAnnualHourThresholds,
  getMonthlyHourThresholds,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { storage } from '../services/storage';
import { formatMasp, formatTimestamp } from '../utils/masks';
import { showTopAlert } from './TopLayerAlert';
import { ModalReciboGestaoCursos } from './ModalReciboGestaoCursos';
import {
  CFTP_SLOT_DEFINITIONS,
  lookupCourseLessonSchedule,
  getLocalTodayIso,
  formatIsoToBrDate,
  normalizeDateToIso,
  roundSuggestedCourseAmmo
} from '../utils/cftpScheduleFormat';
import { resolveLessonPlanForCftpTurma } from '../utils/cftpLessonPlanResolver';
import {
  PrevisaoGastosCursoPanel,
  evaluateStockTrafficLight,
  isLiveFireLesson,
  isWeaponPracticeLesson,
  computeLessonAmmoNeed
} from './PrevisaoGastosCursoPanel';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import {
  GraduationCap,
  Award,
  LayoutGrid,
  Package,
  ArrowRightLeft,
  BarChart3,
  Plus,
  Edit3,
  Trash2,
  Crosshair,
  Disc,
  Users,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  KeyRound,
  FileCheck2,
  X,
  Search,
  Shield,
  ShieldAlert,
  Clock,
  Send,
  Ban,
  Info,
  Calendar,
  Undo2,
  Repeat,
  FolderArchive,
  ChevronLeft,
  ChevronRight,
  Filter,
  Lock,
  Save
} from 'lucide-react';

interface ModuloGestaoCursosProps {
  currentUser: User;
  users: User[];
  departments: Department[];
  units: Unit[];
  vaultSpaces: VaultSpace[];
  calibers: Caliber[];
  ammoStocks: AmmunitionStock[];
  weapons: Weapon[];
  logoUrl?: string;
  onRefresh: () => Promise<void> | void;
}

type TopCourseTab = 'FORMACAO' | 'CONTINUADO' | 'FOLHA';
type FormacaoSubTab = 'TURMAS_GRADE' | 'CAIXAS' | 'MOVIMENTACOES' | 'PREVISAO';

function normStr(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function isCourseOngoing(course: AcademyCourse): boolean {
  if (!course.endDate) return true;
  const end = new Date(`${course.endDate}T23:59:59`);
  if (Number.isNaN(end.getTime())) return true;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return end >= today;
}

const PT_MONTH_NAMES: Record<string, string> = {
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

function formatMonthYearPt(monthYear: string): string {
  const m = String(monthYear || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthYear || 'Sem data';
  return `${PT_MONTH_NAMES[m[2]] || m[2]} / ${m[1]}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0)
    : new Date();
  base.setDate(base.getDate() + deltaDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`;
}

export const ModuloGestaoCursos: React.FC<ModuloGestaoCursosProps> = ({
  currentUser,
  users,
  departments,
  units,
  vaultSpaces,
  calibers,
  ammoStocks,
  weapons,
  logoUrl = DEFAULT_SYSTEM_LOGO,
  onRefresh
}) => {
  const hasAccess = canAccessGestaoCursos(currentUser, units, departments);

  // Dados ao vivo do storage
  const academyCourses = storage.getAcademyCourses();
  const lessonPlans = storage.getLessonPlans();
  const turmasCftp = storage.getTurmasCftp();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const courseClasses = storage.getCourseClasses();
  const designacoesEquipe = storage.getDesignacoesEquipeCftp();
  const equipesCftp = storage.getEquipesProfessoresCftp();
  const materiais = storage.getMateriais();
  const caixas = storage.getGestaoCursosCaixas();
  const remessas = storage.getGestaoCursosRemessas();
  const permutas = storage.getGestaoCursosPermutas();
  const folhaConfigs = storage.getGestaoCursosFolhaConfig();
  const folhaParametrosAnuais = storage.getGestaoCursosFolhaParametrosAnuais();
  const horasAulaRecords = storage.getGestaoCursosHorasAula();

  // Tabs
  const [topTab, setTopTab] = useState<TopCourseTab>('FORMACAO');
  const [formacaoSubTab, setFormacaoSubTab] = useState<FormacaoSubTab>('TURMAS_GRADE');

  // Estados da Aba Fechamento da Folha
  const [folhaYear, setFolhaYear] = useState<number>(new Date().getFullYear());
  const [folhaMonthInspect, setFolhaMonthInspect] = useState<number>(new Date().getMonth() + 1);
  const [folhaDrafts, setFolhaDrafts] = useState<Record<string, { diaFechamento: number; dataInicio: string; dataFim: string }>>({});
  const [editingFolhaKeys, setEditingFolhaKeys] = useState<Record<string, boolean>>({});
  const [savingFolhaKey, setSavingFolhaKey] = useState<string | null>(null);
  const [folhaProfSearch, setFolhaProfSearch] = useState('');
  const [editingFolhaLimits, setEditingFolhaLimits] = useState(false);
  const [savingFolhaLimits, setSavingFolhaLimits] = useState(false);
  const [folhaLimitsDraft, setFolhaLimitsDraft] = useState<{ horasAulaMes: string; horasAulaAno: string }>({
    horasAulaMes: '36',
    horasAulaAno: '240'
  });

  const activeFolhaYearParam = useMemo(
    () => folhaParametrosAnuais.find((p) => Number(p.ano) === Number(folhaYear)) || null,
    [folhaParametrosAnuais, folhaYear]
  );

  const activeFolhaYearLimits = useMemo(() => {
    const resolved = storage.getFolhaHourLimitsForYear(folhaYear);
    return {
      horasAulaMes: resolved.horasAulaMes,
      horasAulaAno: resolved.horasAulaAno,
      customizado: Boolean(activeFolhaYearParam) || resolved.customizado,
      atualizadoPorNome: activeFolhaYearParam?.atualizadoPorNome || activeFolhaYearParam?.criadoPorNome || null,
      atualizadoPorMasp: activeFolhaYearParam?.atualizadoPorMasp || activeFolhaYearParam?.criadoPorMasp || null,
      atualizadoEm: activeFolhaYearParam?.atualizadoEm || activeFolhaYearParam?.criadoEm || null
    };
  }, [folhaYear, activeFolhaYearParam, folhaConfigs, folhaParametrosAnuais]);

  const activeAnnualThresholds = useMemo(
    () => getAnnualHourThresholds(activeFolhaYearLimits.horasAulaAno),
    [activeFolhaYearLimits.horasAulaAno]
  );
  const activeMonthlyThresholds = useMemo(
    () => getMonthlyHourThresholds(activeFolhaYearLimits.horasAulaMes),
    [activeFolhaYearLimits.horasAulaMes]
  );

  const handleStartEditFolhaLimits = () => {
    setFolhaLimitsDraft({
      horasAulaMes: String(activeFolhaYearLimits.horasAulaMes),
      horasAulaAno: String(activeFolhaYearLimits.horasAulaAno)
    });
    setEditingFolhaLimits(true);
  };

  const handleSaveFolhaLimits = async () => {
    const mesVal = Math.round(Number(folhaLimitsDraft.horasAulaMes));
    const anoVal = Math.round(Number(folhaLimitsDraft.horasAulaAno));
    if (!Number.isFinite(mesVal) || mesVal < 1 || mesVal > 744) {
      showTopAlert('Informe um limite válido para Horas-Aula Mês (entre 1 e 744).', 'error');
      return;
    }
    if (!Number.isFinite(anoVal) || anoVal < mesVal || anoVal > 8760) {
      showTopAlert('O limite de Horas-Aula Ano deve ser maior ou igual ao limite mensal (máximo 8760).', 'error');
      return;
    }
    setSavingFolhaLimits(true);
    try {
      const res = await storage.saveFolhaHourLimits({
        ano: folhaYear,
        horasAulaMes: mesVal,
        horasAulaAno: anoVal
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao salvar limites de horas-aula.', 'error');
      } else {
        setEditingFolhaLimits(false);
        showTopAlert(
          `Limites de horas-aula do ano ${folhaYear} atualizados para ${mesVal}h/mês e ${anoVal}h/ano em todo o sistema.`,
          'success'
        );
        await onRefresh();
      }
    } finally {
      setSavingFolhaLimits(false);
    }
  };

  const isStrictIsoDate = (v?: string | null): v is string => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim());

  const buildDefaultMonthWindow = (year: number, month: number) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prevCfg = folhaConfigs.find((f) => Number(f.ano) === prevYear && Number(f.mes) === prevMonth);
    const existing = folhaConfigs.find((f) => Number(f.ano) === year && Number(f.mes) === month);
    const existingInicio = isStrictIsoDate(existing?.dataInicio) ? existing!.dataInicio : '';
    const existingFim = isStrictIsoDate(existing?.dataFim) ? existing!.dataFim : '';
    const prevFim = isStrictIsoDate(prevCfg?.dataFim) ? prevCfg!.dataFim : '';

    const maxDayCur = new Date(year, month, 0).getDate();
    const rawDia = existingFim ? Number(existingFim.slice(8, 10)) : (existing?.diaFechamento || 25);
    const clampedDia = Math.min(Math.max(1, rawDia), maxDayCur);
    const defaultEnd = existingFim || `${year}-${pad(month)}-${pad(clampedDia)}`;
    let defaultStart = existingInicio;
    if (!defaultStart) {
      if (prevFim) {
        defaultStart = shiftIsoDate(prevFim, 1);
      } else {
        const prevMaxDay = new Date(prevYear, prevMonth, 0).getDate();
        const prevEndIso = `${prevYear}-${pad(prevMonth)}-${pad(Math.min(25, prevMaxDay))}`;
        defaultStart = shiftIsoDate(prevEndIso, 1);
      }
    }
    return {
      diaFechamento: clampedDia,
      dataInicio: defaultStart,
      dataFim: defaultEnd,
      saved: Boolean(existing && existingInicio && existingFim),
      criadoEm: existing?.criadoEm,
      atualizadoEm: existing?.atualizadoEm
    };
  };

  const handleSaveFolhaMonth = async (month: number) => {
    const key = `${folhaYear}-${month}`;
    const def = buildDefaultMonthWindow(folhaYear, month);
    const draft = folhaDrafts[key] || {
      diaFechamento: def.diaFechamento,
      dataInicio: def.dataInicio,
      dataFim: def.dataFim
    };
    const cleanInicio = String(draft.dataInicio || '').trim().slice(0, 10);
    const cleanFim = String(draft.dataFim || '').trim().slice(0, 10);
    if (!isStrictIsoDate(cleanInicio) || !isStrictIsoDate(cleanFim)) {
      showTopAlert('Informe a data de início e a data de fim válidas do período da folha.', 'error');
      return;
    }
    if (cleanInicio > cleanFim) {
      showTopAlert('A data inicial do período não pode ser maior que a data final.', 'error');
      return;
    }
    const syncedDia = Math.min(31, Math.max(1, Number(cleanFim.slice(8, 10)) || draft.diaFechamento || 25));
    setSavingFolhaKey(key);
    try {
      const res = await storage.saveFolhaConfig({
        ano: folhaYear,
        mes: month,
        diaFechamento: syncedDia,
        dataInicio: cleanInicio,
        dataFim: cleanFim,
        horasAulaMes: activeFolhaYearLimits.horasAulaMes,
        horasAulaAno: activeFolhaYearLimits.horasAulaAno
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao salvar fechamento da folha.', 'error');
      } else {
        showTopAlert(
          `Folha de ${PT_MONTH_NAMES[String(month).padStart(2, '0')]}/${folhaYear} salva (${formatIsoToBrDate(cleanInicio)} a ${formatIsoToBrDate(cleanFim)}).`,
          'success'
        );
        setFolhaDrafts((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setEditingFolhaKeys((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        await onRefresh();
      }
    } finally {
      setSavingFolhaKey(null);
    }
  };

  const folhaConsolidatedRows = useMemo(() => {
    const q = normStr(folhaProfSearch);
    const map = new Map<
      string,
      {
        professorId: string;
        professorNome: string;
        professorMasp: string;
        totalAno: number;
        totalMes: number;
        horasCftp: number;
        horasItinerante: number;
      }
    >();
    const todayIso = getLocalTodayIso();
    for (const r of horasAulaRecords) {
      if (r.anoFolha !== folhaYear) continue;
      if (r.dataAula && r.dataAula > todayIso) continue;
      const cur = map.get(r.professorId) || {
        professorId: r.professorId,
        professorNome: r.professorNome,
        professorMasp: r.professorMasp || '',
        totalAno: 0,
        totalMes: 0,
        horasCftp: 0,
        horasItinerante: 0
      };
      const hrs = Number(r.horas || 0);
      cur.totalAno += hrs;
      if (r.mesFolha === folhaMonthInspect) {
        cur.totalMes += hrs;
      }
      if (r.origem === 'ITINERANTE') cur.horasItinerante += hrs;
      else cur.horasCftp += hrs;
      map.set(r.professorId, cur);
    }
    return Array.from(map.values())
      .filter((row) => !q || normStr(`${row.professorNome} ${row.professorMasp}`).includes(q))
      .sort((a, b) => b.totalAno - a.totalAno || a.professorNome.localeCompare(b.professorNome, 'pt-BR'));
  }, [horasAulaRecords, folhaYear, folhaMonthInspect, folhaProfSearch]);
  const [continuadoSubTab, setContinuadoSubTab] = useState<'CURSOS' | 'CAIXAS' | 'MOVIMENTACOES'>('CURSOS');

  // Seleção de Curso e Turma (Formação)
  const formacaoCourses = useMemo(
    () => academyCourses.filter((c) => c.type === 'Formação'),
    [academyCourses]
  );
  const ongoingFormacaoCourses = useMemo(() => {
    const ongoing = formacaoCourses.filter(isCourseOngoing);
    return ongoing.length > 0 ? ongoing : formacaoCourses;
  }, [formacaoCourses]);

  const continuadoCourses = useMemo(
    () => academyCourses.filter((c) => c.type === 'Ensino Continuado'),
    [academyCourses]
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const activeFormacaoCourse = useMemo(() => {
    if (selectedCourseId) {
      const found = formacaoCourses.find((c) => c.id === selectedCourseId);
      if (found) return found;
    }
    return ongoingFormacaoCourses[0] || null;
  }, [selectedCourseId, formacaoCourses, ongoingFormacaoCourses]);

  const [selectedTurmaCodigo, setSelectedTurmaCodigo] = useState<string>('');

  // MEAF Unit IDs
  const meafUnitIds = useMemo(() => {
    const set = new Set<string>(['unit-acad-meaf']);
    units.forEach((u) => {
      if (isMeafUnitObj(u)) set.add(u.id);
    });
    if (currentUser.unitId) set.add(currentUser.unitId);
    return set;
  }, [units, currentUser.unitId]);

  const vaultCodeById = useMemo(() => {
    const map = new Map<string, string>();
    vaultSpaces.forEach((v) => map.set(v.id, v.code));
    return map;
  }, [vaultSpaces]);

  const caliberNameById = useMemo(() => {
    const map = new Map<string, string>();
    calibers.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [calibers]);

  // Armas e Materiais da unidade MEAF
  const meafWeapons = useMemo(
    () => weapons.filter((w) => meafUnitIds.has(w.unitId || '')),
    [weapons, meafUnitIds]
  );

  const meafMaterials = useMemo(
    () => materiais.filter((m) => meafUnitIds.has(m.unidadeId || '')),
    [materiais, meafUnitIds]
  );

  const meafAmmoStocks = useMemo(
    () => ammoStocks.filter((s) => meafUnitIds.has(s.unitId || '') && Number(s.quantity || 0) > 0),
    [ammoStocks, meafUnitIds]
  );

  const meafAmmoTotalsByCaliber = useMemo(() => {
    const map = new Map<string, number>();
    meafAmmoStocks.forEach((s) => {
      const cname = caliberNameById.get(s.caliberId) || s.caliberId;
      const k = normStr(cname);
      map.set(k, (map.get(k) || 0) + Number(s.quantity || 0));
    });
    return map;
  }, [meafAmmoStocks, caliberNameById]);

  // Armas já alocadas em alguma caixa
  const weaponToBoxMap = useMemo(() => {
    const map = new Map<string, GestaoCursosCaixa>();
    caixas.forEach((box) => {
      (box.itens || []).forEach((it) => {
        if (it.tipoItem === 'ARMA' && it.armaId) {
          map.set(it.armaId, box);
        }
      });
    });
    return map;
  }, [caixas]);

  // Turmas resolvidas do curso de formação selecionado
  const activeCourseTurmas = useMemo(() => {
    if (!activeFormacaoCourse) return [];
    const cId = activeFormacaoCourse.id;
    const list: Array<{
      id: string;
      turmaCodigo: string;
      qtdAlunos: number;
      professores: string[];
      activeBoxesCount: number;
    }> = [];
    const seen = new Set<string>();

    const getProfsForTurma = (turmaCod: string): string[] => {
      const profSet = new Set<string>();
      designacoesEquipe
        .filter((d) => d.cursoId === cId && normStr(d.turma) === normStr(turmaCod))
        .forEach((d) => {
          [d.equipe01, d.equipe02, d.equipe03, d.equipe04, d.equipe05, d.equipe06].forEach((p) => {
            if (p && p.trim()) profSet.add(p.trim());
          });
        });
      return Array.from(profSet);
    };

    const countBoxesForTurma = (turmaCod: string) =>
      caixas.filter(
        (b) => b.status === 'Em Aula' && normStr(b.turmaAtual) === normStr(turmaCod)
      ).length;

    turmasCftp
      .filter((t) => t.cursoId === cId)
      .forEach((t) => {
        const key = normStr(t.turma);
        if (seen.has(key)) return;
        seen.add(key);
        const alunosCount = alunosTurmaCftp.filter(
          (a) =>
            (a.turmaCftpId && a.turmaCftpId === t.id) ||
            (a.cursoId === cId && normStr(a.turma) === key)
        ).length;
        list.push({
          id: t.id,
          turmaCodigo: t.turma,
          qtdAlunos: alunosCount,
          professores: getProfsForTurma(t.turma),
          activeBoxesCount: countBoxesForTurma(t.turma)
        });
      });

    courseClasses
      .filter((cc) => cc.courseId === cId)
      .forEach((cc) => {
        const classLabel = String(cc.name || cc.turmaNumber || cc.code || cc.turmaCalendario || 'Turma').trim();
        const key = normStr(classLabel);
        if (seen.has(key)) return;
        seen.add(key);
        list.push({
          id: cc.id,
          turmaCodigo: classLabel,
          qtdAlunos: Number(cc.studentCount || 0),
          professores: getProfsForTurma(classLabel),
          activeBoxesCount: countBoxesForTurma(classLabel)
        });
      });

    if (list.length === 0 && Array.isArray(activeFormacaoCourse.moduleSchedule)) {
      const schedNames: string[] = Array.from(
        new Set<string>(
          activeFormacaoCourse.moduleSchedule.map((r) => String(r.turma || '').trim()).filter(Boolean)
        )
      );
      schedNames.forEach((name: string) => {
        const key = normStr(name);
        if (seen.has(key)) return;
        seen.add(key);
        const alunosCount = alunosTurmaCftp.filter(
          (a) => a.cursoId === cId && normStr(a.turma) === key
        ).length;
        list.push({
          id: `${cId}-${name}`,
          turmaCodigo: name,
          qtdAlunos: alunosCount,
          professores: getProfsForTurma(name),
          activeBoxesCount: countBoxesForTurma(name)
        });
      });
    }

    return list.sort((a, b) => a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true }));
  }, [activeFormacaoCourse, turmasCftp, alunosTurmaCftp, courseClasses, designacoesEquipe, caixas]);

  const activeTurma = useMemo(() => {
    if (!selectedTurmaCodigo) return activeCourseTurmas[0] || null;
    return (
      activeCourseTurmas.find((t) => t.turmaCodigo === selectedTurmaCodigo) ||
      activeCourseTurmas[0] ||
      null
    );
  }, [activeCourseTurmas, selectedTurmaCodigo]);

  const activeLessonPlan = useMemo(() => {
    if (!activeFormacaoCourse) return null;
    return resolveLessonPlanForCftpTurma(
      activeFormacaoCourse,
      activeTurma?.turmaCodigo,
      lessonPlans
    );
  }, [activeFormacaoCourse, activeTurma?.turmaCodigo, lessonPlans]);

  // =========================================================================
  // MODAL CRIAR / EDITAR CAIXA (ARMAS OU MATERIAIS)
  // =========================================================================
  const [boxModalOpen, setBoxModalOpen] = useState(false);
  const [editingBoxId, setEditingBoxId] = useState<string | null>(null);
  const [boxNome, setBoxNome] = useState('');
  const [boxTipo, setBoxTipo] = useState<'ARMAS' | 'MATERIAIS'>('ARMAS');
  const [boxTipoCurso, setBoxTipoCurso] = useState<'Formação' | 'Ensino Continuado'>('Formação');
  const [boxDescricao, setBoxDescricao] = useState('');
  const [boxSelectedWeaponIds, setBoxSelectedWeaponIds] = useState<string[]>([]);
  const [boxMaterialQtyMap, setBoxMaterialQtyMap] = useState<Record<string, number>>({});
  const [boxWeaponSearch, setBoxWeaponSearch] = useState('');
  const [boxWeaponModelFilter, setBoxWeaponModelFilter] = useState('ALL');
  const [boxQuickPickCount, setBoxQuickPickCount] = useState<number>(15);
  const [boxSaving, setBoxSaving] = useState(false);

  const openNewBoxModal = (tipo: 'ARMAS' | 'MATERIAIS', cursoTipo: 'Formação' | 'Ensino Continuado') => {
    setEditingBoxId(null);
    setBoxNome('');
    setBoxTipo(tipo);
    setBoxTipoCurso(cursoTipo);
    setBoxDescricao('');
    setBoxSelectedWeaponIds([]);
    setBoxMaterialQtyMap({});
    setBoxWeaponSearch('');
    setBoxWeaponModelFilter('ALL');
    setBoxQuickPickCount(activeTurma?.qtdAlunos && activeTurma.qtdAlunos > 0 ? activeTurma.qtdAlunos : 15);
    setBoxModalOpen(true);
  };

  const openEditBoxModal = (box: GestaoCursosCaixa) => {
    if (box.status !== 'No Cofre') {
      showTopAlert(`Não é possível editar a caixa "${box.nome}" com status "${box.status}".`, 'warning');
      return;
    }
    setEditingBoxId(box.id);
    setBoxNome(box.nome);
    setBoxTipo(box.tipoCaixa);
    setBoxTipoCurso(box.tipoCurso === 'Ensino Continuado' ? 'Ensino Continuado' : 'Formação');
    setBoxDescricao(box.descricao || '');
    if (box.tipoCaixa === 'ARMAS') {
      setBoxSelectedWeaponIds((box.itens || []).map((i) => i.armaId || '').filter(Boolean));
      setBoxMaterialQtyMap({});
    } else {
      const mMap: Record<string, number> = {};
      (box.itens || []).forEach((i) => {
        if (i.materialId) mMap[i.materialId] = Number(i.quantidade || 1);
      });
      setBoxMaterialQtyMap(mMap);
      setBoxSelectedWeaponIds([]);
    }
    setBoxWeaponSearch('');
    setBoxWeaponModelFilter('ALL');
    setBoxModalOpen(true);
  };

  const availableWeaponsForBoxModal = useMemo(() => {
    return meafWeapons.filter((w) => {
      if (w.status !== 'No Cofre') return false;
      const existingBox = weaponToBoxMap.get(w.id);
      if (existingBox && existingBox.id !== editingBoxId) return false;
      return true;
    });
  }, [meafWeapons, weaponToBoxMap, editingBoxId]);

  const weaponModelOptions = useMemo(() => {
    const set = new Set<string>();
    availableWeaponsForBoxModal.forEach((w) => {
      set.add(`${w.type} - ${w.caliber} - ${w.manufacturer} - ${w.model}`);
    });
    return Array.from(set).sort();
  }, [availableWeaponsForBoxModal]);

  const filteredWeaponsForBoxModal = useMemo(() => {
    const q = normStr(boxWeaponSearch);
    return availableWeaponsForBoxModal.filter((w) => {
      const spec = `${w.type} - ${w.caliber} - ${w.manufacturer} - ${w.model}`;
      if (boxWeaponModelFilter !== 'ALL' && spec !== boxWeaponModelFilter) return false;
      if (!q) return true;
      return normStr(`${spec} ${w.serialNumber}`).includes(q);
    });
  }, [availableWeaponsForBoxModal, boxWeaponModelFilter, boxWeaponSearch]);

  const handleQuickSelectWeapons = () => {
    const n = Math.max(1, Math.trunc(Number(boxQuickPickCount || 1)));
    const candidates = filteredWeaponsForBoxModal
      .filter((w) => !boxSelectedWeaponIds.includes(w.id))
      .slice(0, n)
      .map((w) => w.id);
    if (candidates.length === 0) {
      showTopAlert('Nenhuma arma disponível correspondente ao filtro atual.', 'warning');
      return;
    }
    setBoxSelectedWeaponIds((prev) => Array.from(new Set([...prev, ...candidates])));
  };

  const handleSaveBox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boxNome.trim()) {
      showTopAlert('Informe o nome da caixa (ex.: Caixa de Revólveres, Caixa de Carregadores).', 'warning');
      return;
    }
    if (boxTipo === 'ARMAS' && boxSelectedWeaponIds.length === 0) {
      showTopAlert('Selecione ao menos uma arma disponível no Cofre de Armas da MEAF.', 'warning');
      return;
    }
    const matItems = Object.entries(boxMaterialQtyMap)
      .map(([materialId, quantidade]) => ({ materialId, quantidade: Math.trunc(Number(quantidade || 0)) }))
      .filter((x) => x.quantidade > 0);
    if (boxTipo === 'MATERIAIS' && matItems.length === 0) {
      showTopAlert('Informe a quantidade de ao menos um material do Cofre de Materiais da MEAF.', 'warning');
      return;
    }

    setBoxSaving(true);
    try {
      const res = await storage.saveGestaoCursosCaixa({
        id: editingBoxId || undefined,
        nome: boxNome.trim(),
        tipoCaixa: boxTipo,
        tipoCurso: boxTipoCurso,
        descricao: boxDescricao.trim() || undefined,
        weaponIds: boxTipo === 'ARMAS' ? boxSelectedWeaponIds : undefined,
        materialItems: boxTipo === 'MATERIAIS' ? matItems : undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao salvar caixa.', 'error');
        return;
      }
      showTopAlert(`Caixa "${boxNome.trim()}" salva com sucesso!`, 'success');
      setBoxModalOpen(false);
      await onRefresh();
    } finally {
      setBoxSaving(false);
    }
  };

  const handleDeleteBox = async (box: GestaoCursosCaixa) => {
    if (box.status !== 'No Cofre') {
      showTopAlert(`A caixa "${box.nome}" não pode ser excluída enquanto estiver "${box.status}".`, 'warning');
      return;
    }
    const res = await storage.deleteGestaoCursosCaixa(box.id);
    if (!res.success) {
      showTopAlert(res.error || 'Erro ao excluir caixa.', 'error');
      return;
    }
    showTopAlert(`Caixa "${box.nome}" excluída.`, 'success');
    await onRefresh();
  };

  // =========================================================================
  // NOVA REMESSA (1ª ASSINATURA: REMETENTE MEAF)
  // =========================================================================
  const [remessaFormOpen, setRemessaFormOpen] = useState(false);
  const [remTipoCurso, setRemTipoCurso] = useState<'Formação' | 'Ensino Continuado'>('Formação');
  const [remCourseId, setRemCourseId] = useState('');
  const [remTurmaCodigo, setRemTurmaCodigo] = useState('');
  const [remQtdAlunos, setRemQtdAlunos] = useState<number>(0);
  const [remNumeroAula, setRemNumeroAula] = useState<number>(1);
  const [remTituloAula, setRemTituloAula] = useState('');
  const [remClassificacaoAula, setRemClassificacaoAula] = useState<string>('TIRO');
  const [remExpectedShots, setRemExpectedShots] = useState<number>(0);
  const [remExpectedCalibers, setRemExpectedCalibers] = useState<string[]>([]);
  const [remProfessorUserId, setRemProfessorUserId] = useState('');
  const [remEquipeNomes, setRemEquipeNomes] = useState('');
  const [remSelectedCaixaIds, setRemSelectedCaixaIds] = useState<string[]>([]);
  const [remAmmoSelections, setRemAmmoSelections] = useState<
    Array<{ estoqueMunicaoId: string; quantidadeEnviada: number }>
  >([]);
  const [remObservacoes, setRemObservacoes] = useState('');
  const [remDataAula, setRemDataAula] = useState('');
  const [remSlotId, setRemSlotId] = useState<'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5'>('slot1');
  const [remSalaAula, setRemSalaAula] = useState('');
  const [remSenderPassword, setRemSenderPassword] = useState('');
  const [remSubmitting, setRemSubmitting] = useState(false);

  // Filtro de remessas (por Data — padrão: Hoje — e Arquivo Mês/Ano/CFTP/Módulo)
  const [remessaStatusFilter, setRemessaStatusFilter] = useState<string>('ALL');
  const [remessaViewMode, setRemessaViewMode] = useState<'DIA' | 'ARQUIVO'>('DIA');
  const [remessaDateFilter, setRemessaDateFilter] = useState<string>(() => getLocalTodayIso());
  const [remessaArchiveYear, setRemessaArchiveYear] = useState<string>('ALL');
  const [remessaArchiveMonth, setRemessaArchiveMonth] = useState<string>('ALL');
  const [remessaArchiveCftp, setRemessaArchiveCftp] = useState<string>('ALL');
  const [remessaArchiveModulo, setRemessaArchiveModulo] = useState<string>('ALL');

  // Modal de 2ª Assinatura (Professor)
  const [signProfessorRemessa, setSignProfessorRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [signProfMasp, setSignProfMasp] = useState('');
  const [signProfPassword, setSignProfPassword] = useState('');
  const [signProfSubmitting, setSignProfSubmitting] = useState(false);

  // Modal de Confirmação de Devolução pelo Usuário MEAF Logado
  const [confirmMeafReturnRemessa, setConfirmMeafReturnRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [confirmMeafReturnPassword, setConfirmMeafReturnPassword] = useState('');
  const [confirmMeafReturnSubmitting, setConfirmMeafReturnSubmitting] = useState(false);

  // Modal de Recibo
  const [receiptRemessa, setReceiptRemessa] = useState<GestaoCursosRemessa | null>(null);

  // Modal de Exclusão de Movimentação
  const [deleteConfirmRemessa, setDeleteConfirmRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [deletingRemessa, setDeletingRemessa] = useState(false);

  // Modal de Ação Direta do Setor MEAF (Receber, Devolver ou Transferir sem depender da emissão do professor)
  const [meafDirectRemessa, setMeafDirectRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [meafDirectAction, setMeafDirectAction] = useState<'RECEBER' | 'DEVOLVER' | 'TRANSFERIR'>('RECEBER');
  const [meafDirectPassword, setMeafDirectPassword] = useState('');
  const [meafDirectTiros, setMeafDirectTiros] = useState<number>(0);
  const [meafDirectObs, setMeafDirectObs] = useState('');
  const [meafDirectSobras, setMeafDirectSobras] = useState<Record<string, number>>({});
  const [meafDirectTargetProfId, setMeafDirectTargetProfId] = useState('');
  const [meafDirectTargetTurma, setMeafDirectTargetTurma] = useState('');
  const [meafDirectTargetAula, setMeafDirectTargetAula] = useState<number>(1);
  const [meafDirectTargetData, setMeafDirectTargetData] = useState('');
  const [meafDirectTargetSlotId, setMeafDirectTargetSlotId] = useState<'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5'>('slot1');
  const [meafDirectTargetSala, setMeafDirectTargetSala] = useState('');
  const [meafDirectTargetLocal, setMeafDirectTargetLocal] = useState<'SETOR_MEAF' | 'COFRE_ESTANDE' | 'EM_MAOS'>('SETOR_MEAF');
  const [meafDirectSubmitting, setMeafDirectSubmitting] = useState(false);

  const openPrepareRemessaFromLesson = (
    course: AcademyCourse,
    turmaCodigo: string,
    qtdAlunos: number,
    lesson: LessonPlanItem,
    professores: string[]
  ) => {
    const ammoCalc = computeLessonAmmoNeed(lesson, qtdAlunos);
    const cals: string[] = [];
    if (Array.isArray(lesson.weapons)) {
      lesson.weapons.forEach((w) => {
        if (w.caliberName) cals.push(w.caliberName);
      });
    }
    if (cals.length === 0 && lesson.caliberName) cals.push(lesson.caliberName);

    setRemTipoCurso(course.type === 'Ensino Continuado' ? 'Ensino Continuado' : 'Formação');
    setRemCourseId(course.id);
    setRemTurmaCodigo(turmaCodigo);
    setRemQtdAlunos(qtdAlunos);
    setRemNumeroAula(lesson.lessonNumber);
    setRemTituloAula(lesson.title || lesson.name || `Aula ${lesson.lessonNumber}`);
    setRemClassificacaoAula(
      isLiveFireLesson(lesson) ? 'TIRO' : isWeaponPracticeLesson(lesson) ? 'MANEJO' : 'TEÓRICA'
    );
    setRemExpectedShots(ammoCalc.totalShots);
    setRemExpectedCalibers(Array.from(new Set(cals)));
    setRemEquipeNomes(professores.join(', '));
    setRemProfessorUserId('');
    setRemSelectedCaixaIds([]);
    setRemAmmoSelections([]);
    const coursePlan = resolveLessonPlanForCftpTurma(course, turmaCodigo, lessonPlans) || undefined;
    const schedMatch = lookupCourseLessonSchedule(
      academyCourses,
      course.id,
      turmaCodigo,
      lesson.lessonNumber,
      coursePlan?.subject || 'MEAF'
    );
    const todayIso = getLocalTodayIso();
    if (schedMatch?.dataAula && schedMatch.dataAula < todayIso) {
      showTopAlert(
        `A Aula ${lesson.lessonNumber} (${formatIsoToBrDate(schedMatch.dataAula)}) é de data anterior e consta como encerrada.`,
        'warning'
      );
      return;
    }
    const matchedSlot = schedMatch
      ? CFTP_SLOT_DEFINITIONS.find((s) => s.start === schedMatch.horarioInicio) || CFTP_SLOT_DEFINITIONS[0]
      : CFTP_SLOT_DEFINITIONS[0];

    setRemDataAula(schedMatch?.dataAula || todayIso);
    setRemSlotId(matchedSlot.id);
    setRemSalaAula(schedMatch?.salaAula || '');
    setRemObservacoes('');
    setRemSenderPassword('');
    setRemessaFormOpen(true);
    if (course.type === 'Formação') {
      setTopTab('FORMACAO');
      setFormacaoSubTab('MOVIMENTACOES');
    } else {
      setTopTab('CONTINUADO');
      setContinuadoSubTab('MOVIMENTACOES');
    }
  };

  const openBlankRemessa = (tipo: 'Formação' | 'Ensino Continuado', course?: AcademyCourse) => {
    const chosenCourse =
      course || (tipo === 'Formação' ? activeFormacaoCourse : continuadoCourses[0]) || null;
    setRemTipoCurso(tipo);
    setRemCourseId(chosenCourse?.id || '');
    setRemTurmaCodigo(tipo === 'Formação' ? activeTurma?.turmaCodigo || '' : 'Turma Única');
    setRemQtdAlunos(tipo === 'Formação' ? activeTurma?.qtdAlunos || 0 : 0);
    setRemNumeroAula(1);
    setRemTituloAula('');
    setRemClassificacaoAula('TIRO');
    setRemExpectedShots(0);
    setRemExpectedCalibers([]);
    setRemEquipeNomes(tipo === 'Formação' ? (activeTurma?.professores || []).join(', ') : '');
    setRemProfessorUserId('');
    setRemSelectedCaixaIds([]);
    setRemAmmoSelections([]);
    setRemDataAula(new Date().toISOString().slice(0, 10));
    setRemSlotId('slot1');
    setRemSalaAula('');
    setRemObservacoes('');
    setRemSenderPassword('');
    setRemessaFormOpen(true);
  };

  // Caixas disponíveis no cofre para envio
  const availableCaixasNoCofre = useMemo(
    () => caixas.filter((c) => c.status === 'No Cofre'),
    [caixas]
  );

  // Validação em tempo real da compatibilidade de armas/munições na remessa
  const remessaCompatibility = useMemo(() => {
    const selectedBoxes = availableCaixasNoCofre.filter((c) => remSelectedCaixaIds.includes(c.id));
    let totalWeaponsSelected = 0;
    let totalMaterialsSelected = 0;
    selectedBoxes.forEach((b) => {
      if (b.tipoCaixa === 'ARMAS') {
        totalWeaponsSelected += (b.itens || []).length;
      } else {
        totalMaterialsSelected += (b.itens || []).reduce((acc, i) => acc + Number(i.quantidade || 0), 0);
      }
    });

    const totalAmmoSelected = remAmmoSelections.reduce(
      (acc, m) => acc + Math.max(0, Number(m.quantidadeEnviada || 0)),
      0
    );

    const needsWeapons = remClassificacaoAula === 'TIRO' || remClassificacaoAula === 'MANEJO';
    const requiredWeapons = needsWeapons ? Math.max(0, Number(remQtdAlunos || 0)) : 0;
    const weaponCourseLabel =
      academyCourses.find((c) => c.id === remCourseId)?.name || 'Curso de Formação';

    const weaponTraffic = evaluateStockTrafficLight(
      totalWeaponsSelected,
      requiredWeapons,
      weaponCourseLabel
    );

    // Avaliar munição selecionada contra a demanda da aula
    const ammoNeeded = remClassificacaoAula === 'TIRO' ? Math.max(0, Number(remExpectedShots || 0)) : 0;
    const ammoMatchIncompatible = ammoNeeded > 0 && totalAmmoSelected < ammoNeeded;

    // Avaliar cada lote selecionado contra o saldo do cofre
    const ammoLotStatuses = remAmmoSelections.map((sel) => {
      const stock = meafAmmoStocks.find((s) => s.id === sel.estoqueMunicaoId);
      const avail = Number(stock?.quantity || 0);
      const calName = stock ? caliberNameById.get(stock.caliberId) || stock.caliberId : 'Calibre';
      return {
        estoqueMunicaoId: sel.estoqueMunicaoId,
        caliberName: calName,
        available: avail,
        requested: sel.quantidadeEnviada,
        traffic: evaluateStockTrafficLight(avail, sel.quantidadeEnviada, weaponCourseLabel)
      };
    });

    return {
      totalWeaponsSelected,
      totalMaterialsSelected,
      totalAmmoSelected,
      requiredWeapons,
      weaponTraffic,
      weaponIncompatible: requiredWeapons > 0 && totalWeaponsSelected < requiredWeapons,
      ammoNeeded,
      ammoMatchIncompatible,
      ammoLotStatuses
    };
  }, [
    availableCaixasNoCofre,
    remSelectedCaixaIds,
    remAmmoSelections,
    remClassificacaoAula,
    remQtdAlunos,
    remExpectedShots,
    academyCourses,
    remCourseId,
    meafAmmoStocks,
    caliberNameById
  ]);

  const handleAddAmmoRow = () => {
    const firstAvail = meafAmmoStocks.find(
      (s) => !remAmmoSelections.some((sel) => sel.estoqueMunicaoId === s.id)
    );
    if (!firstAvail) {
      showTopAlert('Não há outros lotes de munição disponíveis no Cofre Munições da MEAF.', 'warning');
      return;
    }
    const suggestedWithTenPercent =
      remExpectedShots > 0 ? Math.ceil(remExpectedShots * 1.1) : 50;
    const suggestedQty = Math.min(suggestedWithTenPercent, Number(firstAvail.quantity || 0));
    setRemAmmoSelections((prev) => [
      ...prev,
      { estoqueMunicaoId: firstAvail.id, quantidadeEnviada: Math.max(1, suggestedQty) }
    ]);
  };

  const handleCreateRemessa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (remSubmitting) return;
    if (!remTurmaCodigo.trim()) {
      showTopAlert('Informe a turma da movimentação.', 'warning');
      return;
    }
    if (!remProfessorUserId) {
      showTopAlert('Selecione o professor recebedor responsável.', 'warning');
      return;
    }
    if (remSelectedCaixaIds.length === 0 && remAmmoSelections.length === 0) {
      showTopAlert('Selecione ao menos uma caixa (armas/materiais) ou um lote de munição.', 'warning');
      return;
    }
    if (!remSenderPassword.trim()) {
      showTopAlert('Digite sua senha para assinar eletronicamente a remessa como remetente.', 'warning');
      return;
    }
    if (remDataAula && remDataAula < getLocalTodayIso()) {
      showTopAlert('Não é possível abrir aula ou emitir remessa para datas anteriores a hoje; aulas de dias anteriores constam como encerradas.', 'warning');
      return;
    }

    const chosenCourse = academyCourses.find((c) => c.id === remCourseId);
    const chosenPlan = chosenCourse
      ? resolveLessonPlanForCftpTurma(chosenCourse, remTurmaCodigo, lessonPlans)
      : null;

    const chosenSlot =
      CFTP_SLOT_DEFINITIONS.find((s) => s.id === remSlotId) || CFTP_SLOT_DEFINITIONS[0];

    const normTurmaCmp = (v?: string) =>
      String(v || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
    const targetTurmaKey = normTurmaCmp(remTurmaCodigo);
    const targetNumAula = Math.max(1, Math.trunc(Number(remNumeroAula || 1)));
    const targetDateIso = String(remDataAula || '').slice(0, 10);
    const matchingExisting = remessas.filter((r) => {
      if (r.status === 'CANCELADA') return false;
      if (normTurmaCmp(r.turmaCodigo) !== targetTurmaKey) return false;
      if (Number(r.numeroAula || 0) !== targetNumAula) return false;
      if (chosenCourse?.id && r.cursoId && r.cursoId !== chosenCourse.id) return false;
      if (targetDateIso && String(r.dataAula || '').slice(0, 10) !== targetDateIso) return false;
      if (chosenSlot?.start && r.horarioInicio && String(r.horarioInicio).slice(0, 5) !== chosenSlot.start.slice(0, 5)) return false;
      return true;
    });

    if (remSelectedCaixaIds.length > 0) {
      const dupBox = matchingExisting.find((r) => r.tipoRecibo === 'ARMAS_MATERIAIS' || r.caixas.length > 0);
      if (dupBox) {
        showTopAlert(
          `Remessa duplicada bloqueada: já existe uma remessa de armas/materiais (${dupBox.protocolo}) para a Turma ${remTurmaCodigo.trim()} • Aula ${targetNumAula}.`,
          'warning'
        );
        return;
      }
    }
    if (remAmmoSelections.some((m) => m.estoqueMunicaoId && Number(m.quantidadeEnviada) > 0)) {
      const dupAmmo = matchingExisting.find((r) => r.tipoRecibo === 'MUNICOES' || r.municoes.length > 0);
      if (dupAmmo) {
        showTopAlert(
          `Remessa duplicada bloqueada: já existe uma remessa de munições (${dupAmmo.protocolo}) para a Turma ${remTurmaCodigo.trim()} • Aula ${targetNumAula}.`,
          'warning'
        );
        return;
      }
    }

    setRemSubmitting(true);
    try {
      const res = await storage.createGestaoCursosRemessa({
        tipoCurso: remTipoCurso,
        cursoId: chosenCourse?.id,
        cursoNome: chosenCourse?.name || remTipoCurso,
        turmaCodigo: remTurmaCodigo.trim(),
        quantidadeAlunos: Math.max(0, Math.trunc(Number(remQtdAlunos || 0))),
        planoAulaId: chosenPlan?.id,
        planoAulaNome: chosenPlan?.name,
        numeroAula: Math.max(1, Math.trunc(Number(remNumeroAula || 1))),
        tituloAula: remTituloAula.trim() || undefined,
        classificacaoAula: remClassificacaoAula,
        professorUserId: remProfessorUserId,
        professoresEquipeNomes: remEquipeNomes.trim() || undefined,
        dataAula: remDataAula || undefined,
        horarioInicio: chosenSlot.start,
        horarioFim: chosenSlot.end,
        salaAula: remSalaAula.trim() || undefined,
        caixaIds: remSelectedCaixaIds,
        municoes: remAmmoSelections
          .filter((m) => m.estoqueMunicaoId && Number(m.quantidadeEnviada) > 0)
          .map((m) => {
            const enviada = Math.trunc(Number(m.quantidadeEnviada));
            const prevista = remExpectedShots > 0 ? remExpectedShots : enviada;
            const stItem = ammoStocks.find((s) => s.id === m.estoqueMunicaoId);
            const calName = calibers.find((c) => c.id === stItem?.caliberId)?.name || '';
            const calc = roundSuggestedCourseAmmo(prevista, calName ? [calName] : []);
            const margem10Pct = Math.max(0, calc.rawWith10Pct - prevista);
            const qtdArredondada = Math.max(0, calc.suggestedQty - calc.rawWith10Pct);
            const margemExtraMeaf = Math.max(0, enviada - calc.suggestedQty);
            return {
              estoqueMunicaoId: m.estoqueMunicaoId,
              quantidadeEnviada: enviada,
              quantidadePrevista: prevista,
              margem10Pct,
              qtdArredondada,
              margemExtraMeaf
            };
          }),
        observacoes: remObservacoes.trim() || undefined,
        remetentePassword: remSenderPassword
      });

      if (!res.success) {
        showTopAlert(res.error || 'Erro ao emitir remessa.', 'error');
        return;
      }

      showTopAlert(
        `Remessa ${res.protocolo} criada e assinada pelo remetente! Agora aguarda assinatura do professor recebedor para efetivar a movimentação.`,
        'success'
      );
      setRemessaFormOpen(false);
      setRemSenderPassword('');
      setRemessaViewMode('DIA');
      if (remDataAula) {
        setRemessaDateFilter(remDataAula.slice(0, 10));
      } else {
        setRemessaDateFilter(getLocalTodayIso());
      }
      await onRefresh();
    } finally {
      setRemSubmitting(false);
    }
  };

  const handleOpenSignProfessor = (rem: GestaoCursosRemessa) => {
    setSignProfessorRemessa(rem);
    setSignProfMasp(rem.professorMasp || '');
    setSignProfPassword('');
  };

  const handleConfirmProfessorSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signProfessorRemessa) return;
    if (!signProfPassword.trim()) {
      showTopAlert('Informe a senha do professor recebedor para confirmar a movimentação.', 'warning');
      return;
    }

    setSignProfSubmitting(true);
    try {
      const res = await storage.assinarProfessorGestaoCursosRemessa(signProfessorRemessa.id, {
        professorMasp: signProfMasp,
        professorPassword: signProfPassword
      });
      if (!res.success) {
        showTopAlert(res.error || 'Falha na assinatura do professor.', 'error');
        return;
      }
      showTopAlert(
        `Recebimento assinado! Munições debitadas do Cofre Munições e armas/materiais colocados em status "Em Aula".`,
        'success'
      );
      setSignProfessorRemessa(null);
      setSignProfPassword('');
      await onRefresh();
    } finally {
      setSignProfSubmitting(false);
    }
  };

  const handleCancelRemessa = async (rem: GestaoCursosRemessa) => {
    const res = await storage.cancelarGestaoCursosRemessa(rem.id);
    if (!res.success) {
      showTopAlert(res.error || 'Não foi possível cancelar a remessa.', 'error');
      return;
    }
    showTopAlert(`Remessa ${rem.protocolo} cancelada e caixas liberadas.`, 'info');
    await onRefresh();
  };

  const handleConfirmDeleteRemessa = async () => {
    if (!deleteConfirmRemessa) return;
    setDeletingRemessa(true);
    try {
      const target = deleteConfirmRemessa;
      const res = await storage.deleteGestaoCursosRemessa(target.id);
      if (!res.success) {
        showTopAlert(res.error || 'Não foi possível excluir a movimentação.', 'error');
        return;
      }
      setDeleteConfirmRemessa(null);
      showTopAlert(`Movimentação ${target.protocolo} excluída com sucesso.`, 'success');
      await onRefresh();
    } finally {
      setDeletingRemessa(false);
    }
  };

  const handleConfirmMeafReturnSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmMeafReturnRemessa) return;
    if (!confirmMeafReturnPassword.trim()) {
      showTopAlert('Informe sua própria senha MEAF para assinar o recebimento da devolução.', 'warning');
      return;
    }
    setConfirmMeafReturnSubmitting(true);
    try {
      const res = await storage.confirmarDevolucaoMeafRemessa(confirmMeafReturnRemessa.id, {
        meafPassword: confirmMeafReturnPassword
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao confirmar recebimento MEAF.', 'error');
        return;
      }
      const extra = res.provisorioVaultCode
        ? ` Sobra de munições alocada automaticamente no cofre "${res.provisorioVaultCode}".`
        : '';
      showTopAlert(
        `Devolução do protocolo ${confirmMeafReturnRemessa.protocolo} recebida com sucesso!${extra}`,
        'success'
      );
      setConfirmMeafReturnRemessa(null);
      setConfirmMeafReturnPassword('');
      await onRefresh();
    } finally {
      setConfirmMeafReturnSubmitting(false);
    }
  };

  const openMeafDirectAction = (
    rem: GestaoCursosRemessa,
    acao: 'RECEBER' | 'DEVOLVER' | 'TRANSFERIR'
  ) => {
    setMeafDirectRemessa(rem);
    setMeafDirectAction(acao);
    setMeafDirectPassword('');
    setMeafDirectTiros(0);
    setMeafDirectObs('');
    const initSobras: Record<string, number> = {};
    for (const m of rem.municoes || []) {
      if (acao === 'TRANSFERIR') {
        initSobras[m.id] =
          Number(m.quantidadeSobraDevolvida || 0) > 0
            ? Number(m.quantidadeSobraDevolvida)
            : Number(m.quantidadeEnviada || 0);
      } else {
        initSobras[m.id] = Number(m.quantidadeSobraDevolvida || 0);
      }
    }
    setMeafDirectSobras(initSobras);
    setMeafDirectTargetProfId(rem.professorUserId || '');
    setMeafDirectTargetTurma(rem.turmaCodigo || '');
    setMeafDirectTargetAula(Math.max(1, Number(rem.numeroAula || 1)));
    setMeafDirectTargetData(
      rem.dataAula ? String(rem.dataAula).slice(0, 10) : getLocalTodayIso()
    );
    const matchedSlot = CFTP_SLOT_DEFINITIONS.find(
      (s) => rem.horarioInicio && s.start.slice(0, 5) === String(rem.horarioInicio).slice(0, 5)
    );
    setMeafDirectTargetSlotId(matchedSlot?.id || 'slot1');
    setMeafDirectTargetSala(rem.salaAula || '');
    setMeafDirectTargetLocal(
      rem.localEntrega === 'COFRE_ESTANDE' || rem.localEntrega === 'EM_MAOS'
        ? rem.localEntrega
        : 'SETOR_MEAF'
    );
  };

  const handleSubmitMeafDirectAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meafDirectRemessa || meafDirectSubmitting) return;
    if (!meafDirectPassword.trim()) {
      showTopAlert('Informe sua senha de usuário MEAF para confirmar a ação do setor.', 'warning');
      return;
    }
    if (meafDirectAction === 'TRANSFERIR' && !meafDirectTargetProfId) {
      showTopAlert('Selecione o professor destinatário para transferir os materiais.', 'warning');
      return;
    }

    const chosenSlot =
      CFTP_SLOT_DEFINITIONS.find((s) => s.id === meafDirectTargetSlotId) || CFTP_SLOT_DEFINITIONS[0];

    const sobrasPayload = (meafDirectRemessa.municoes || []).map((m) => ({
      remessaMunicaoId: m.id,
      quantidadeSobra: Math.min(
        Number(m.quantidadeEnviada || 0),
        Math.max(0, Math.trunc(Number(meafDirectSobras[m.id] || 0)))
      )
    }));

    setMeafDirectSubmitting(true);
    try {
      const res = await storage.acaoSetorMeafRemessa(meafDirectRemessa.id, {
        meafPassword: meafDirectPassword,
        acao: meafDirectAction,
        tirosAulaAtual: Math.max(0, Math.trunc(Number(meafDirectTiros || 0))),
        sobrasMunicoes: sobrasPayload,
        observacoes: meafDirectObs.trim() || undefined,
        ...(meafDirectAction === 'TRANSFERIR'
          ? {
              destinoProfessorUserId: meafDirectTargetProfId,
              destinoTurmaCodigo: meafDirectTargetTurma.trim() || meafDirectRemessa.turmaCodigo,
              destinoNumeroAula: Math.max(1, Math.trunc(Number(meafDirectTargetAula || 1))),
              destinoDataAula: meafDirectTargetData || undefined,
              destinoHorarioInicio: chosenSlot.start,
              destinoHorarioFim: chosenSlot.end,
              destinoSalaAula: meafDirectTargetSala.trim() || undefined,
              destinoLocalEntrega: meafDirectTargetLocal
            }
          : {})
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao executar ação direta do setor MEAF.', 'error');
        return;
      }
      const msg =
        meafDirectAction === 'TRANSFERIR'
          ? `Transferência executada pelo setor MEAF! Nova remessa gerada aguardando assinatura do professor destinatário.`
          : `${meafDirectAction === 'RECEBER' ? 'Recebimento' : 'Devolução'} concluído(a) diretamente pelo setor MEAF!${
              res.provisorioVaultCode ? ` Sobra alocada em ${res.provisorioVaultCode}.` : ''
            }`;
      showTopAlert(msg, 'success');
      setMeafDirectRemessa(null);
      setMeafDirectPassword('');
      await onRefresh();
    } finally {
      setMeafDirectSubmitting(false);
    }
  };

  // Filtrar caixas e remessas pela aba atual (Formação / Continuado)
  const currentCourseType: 'Formação' | 'Ensino Continuado' =
    topTab === 'FORMACAO' ? 'Formação' : 'Ensino Continuado';

  const todayIso = getLocalTodayIso();
  const currentMonthKey = todayIso.slice(0, 7);

  // Enriquece cada movimentação com Data, Horário, Mês/Ano, CFTP e Módulo resolvidos
  const enrichedRemessasForType = useMemo(() => {
    return remessas
      .filter((r) => r.tipoCurso === currentCourseType)
      .map((rem) => {
        const courseObj =
          academyCourses.find((c) => c.id === rem.cursoId) ||
          (rem.cursoNome
            ? academyCourses.find((c) => normStr(c.name) === normStr(rem.cursoNome))
            : undefined);

        const fallbackSched =
          !rem.dataAula || !rem.horarioInicio
            ? lookupCourseLessonSchedule(
                academyCourses,
                rem.cursoId,
                rem.turmaCodigo,
                rem.numeroAula,
                rem.siglaDisciplina || undefined
              )
            : null;

        const resolvedDataIso =
          normalizeDateToIso(rem.dataAula) ||
          fallbackSched?.dataAula ||
          normalizeDateToIso(rem.assinaturaRemetenteEm || rem.createdAt) ||
          '';

        const resolvedHoraIni = rem.horarioInicio || fallbackSched?.horarioInicio || '';
        const resolvedHoraFim = rem.horarioFim || fallbackSched?.horarioFim || '';
        const resolvedHorarioLabel = resolvedHoraIni
          ? `${String(resolvedHoraIni).slice(0, 5)}${resolvedHoraFim ? ` às ${String(resolvedHoraFim).slice(0, 5)}` : ''}`
          : 'Não informado';

        const year = resolvedDataIso ? resolvedDataIso.slice(0, 4) : '';
        const month = resolvedDataIso ? resolvedDataIso.slice(5, 7) : '';
        const monthYear = resolvedDataIso ? resolvedDataIso.slice(0, 7) : '';

        const matchedTurmaCftp = rem.cursoId
          ? turmasCftp.find((t) => t.cursoId === rem.cursoId && t.cftp)?.cftp
          : undefined;
        const cftpLabel =
          (courseObj?.code && courseObj.code.trim()) ||
          (matchedTurmaCftp && matchedTurmaCftp.trim()) ||
          (courseObj?.name && courseObj.name.trim()) ||
          (rem.cursoNome && rem.cursoNome.trim()) ||
          'Sem CFTP';

        const extractedModuleFromName = (() => {
          const nm = String(courseObj?.name || rem.cursoNome || '');
          const m = nm.match(/M[óo]dulo\s+[IVX0-9]+/i);
          return m ? m[0].trim() : '';
        })();

        const moduloLabel =
          (courseObj?.module && courseObj.module.trim()) ||
          (courseObj?.moduleNumber ? `Módulo ${courseObj.moduleNumber}` : '') ||
          extractedModuleFromName ||
          (currentCourseType === 'Ensino Continuado'
            ? courseObj?.subject || rem.siglaDisciplina || 'Geral'
            : 'Sem Módulo');

        return {
          rem,
          resolvedDataIso,
          resolvedHoraIni,
          resolvedHoraFim,
          resolvedHorarioLabel,
          year,
          month,
          monthYear,
          cftpLabel,
          moduloLabel,
          isCurrentMonth: monthYear === currentMonthKey,
          isPreviousMonth: Boolean(monthYear && monthYear !== currentMonthKey)
        };
      });
  }, [remessas, currentCourseType, academyCourses, turmasCftp, currentMonthKey]);

  const matchesRemessaStatus = (rem: GestaoCursosRemessa) => {
    if (remessaStatusFilter === 'ALL') return true;
    if (remessaStatusFilter === 'RECIBO_PENDENTE') return Boolean(rem.reciboPendente);
    if (remessaStatusFilter === 'EM_AULA') {
      return rem.status === 'EM_AULA' || rem.status === 'AULA_INICIADA';
    }
    return rem.status === remessaStatusFilter;
  };

  // Datas do mês corrente que possuem movimentações (para navegação rápida na visão do dia)
  const currentMonthDatesWithCounts = useMemo(() => {
    const map = new Map<string, number>();
    enrichedRemessasForType.forEach((item) => {
      if (!item.isCurrentMonth || !item.resolvedDataIso) return;
      if (!matchesRemessaStatus(item.rem)) return;
      map.set(item.resolvedDataIso, (map.get(item.resolvedDataIso) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([dateIso, count]) => ({ dateIso, count }))
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [enrichedRemessasForType, remessaStatusFilter]);

  const todayRemessasCount = useMemo(
    () =>
      enrichedRemessasForType.filter(
        (item) => item.resolvedDataIso === todayIso && matchesRemessaStatus(item.rem)
      ).length,
    [enrichedRemessasForType, todayIso, remessaStatusFilter]
  );

  const previousMonthsCount = useMemo(
    () => enrichedRemessasForType.filter((item) => item.isPreviousMonth).length,
    [enrichedRemessasForType]
  );

  const otherDatesPendingCount = useMemo(
    () =>
      enrichedRemessasForType.filter(
        (item) =>
          item.resolvedDataIso !== remessaDateFilter &&
          (Boolean(item.rem.reciboPendente) ||
            item.rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' ||
            item.rem.status === 'AGUARDANDO_RECEBIMENTO_MEAF')
      ).length,
    [enrichedRemessasForType, remessaDateFilter]
  );

  // Opções e pastas agrupadas (Mês/Ano/CFTP/Módulo) para o modo Arquivo
  const archiveFilterOptions = useMemo(() => {
    const yearSet = new Set<string>();
    const monthSet = new Set<string>();
    const cftpSet = new Set<string>();
    const moduloSet = new Set<string>();
    const bucketMap = new Map<
      string,
      {
        key: string;
        monthYear: string;
        year: string;
        month: string;
        cftpLabel: string;
        moduloLabel: string;
        count: number;
        isPreviousMonth: boolean;
      }
    >();

    enrichedRemessasForType.forEach((item) => {
      if (item.year) yearSet.add(item.year);
      if (item.month) monthSet.add(item.month);
      if (item.cftpLabel) cftpSet.add(item.cftpLabel);
      if (item.moduloLabel) moduloSet.add(item.moduloLabel);

      if (matchesRemessaStatus(item.rem)) {
        const key = `${item.monthYear || 'SEM-DATA'}||${item.cftpLabel}||${item.moduloLabel}`;
        const existing = bucketMap.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          bucketMap.set(key, {
            key,
            monthYear: item.monthYear,
            year: item.year,
            month: item.month,
            cftpLabel: item.cftpLabel,
            moduloLabel: item.moduloLabel,
            count: 1,
            isPreviousMonth: item.isPreviousMonth
          });
        }
      }
    });

    const buckets = Array.from(bucketMap.values()).sort(
      (a, b) =>
        b.monthYear.localeCompare(a.monthYear) ||
        a.cftpLabel.localeCompare(b.cftpLabel, 'pt-BR', { numeric: true }) ||
        a.moduloLabel.localeCompare(b.moduloLabel, 'pt-BR', { numeric: true })
    );

    return {
      years: Array.from(yearSet).sort((a, b) => b.localeCompare(a)),
      months: Array.from(monthSet).sort((a, b) => a.localeCompare(b)),
      cftps: Array.from(cftpSet).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })),
      modulos: Array.from(moduloSet).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })),
      buckets
    };
  }, [enrichedRemessasForType, remessaStatusFilter]);

  const visibleRemessasEnriched = useMemo(() => {
    const filtered = enrichedRemessasForType.filter((item) => {
      if (!matchesRemessaStatus(item.rem)) return false;

      if (remessaViewMode === 'DIA') {
        if (remessaDateFilter) {
          return item.resolvedDataIso === remessaDateFilter;
        }
        return item.resolvedDataIso === todayIso;
      }

      // Modo ARQUIVO (Mês / Ano / CFTP / Módulo)
      if (remessaArchiveYear !== 'ALL' && item.year !== remessaArchiveYear) return false;
      if (remessaArchiveMonth !== 'ALL' && item.month !== remessaArchiveMonth) return false;
      if (remessaArchiveCftp !== 'ALL' && item.cftpLabel !== remessaArchiveCftp) return false;
      if (remessaArchiveModulo !== 'ALL' && item.moduloLabel !== remessaArchiveModulo) return false;
      return true;
    });

    if (remessaViewMode === 'DIA') {
      return filtered.sort(
        (a, b) =>
          (a.resolvedHoraIni || '99:99').localeCompare(b.resolvedHoraIni || '99:99') ||
          String(b.rem.createdAt || '').localeCompare(String(a.rem.createdAt || ''))
      );
    }

    return filtered.sort(
      (a, b) =>
        (b.resolvedDataIso || '').localeCompare(a.resolvedDataIso || '') ||
        (a.resolvedHoraIni || '99:99').localeCompare(b.resolvedHoraIni || '99:99') ||
        String(b.rem.createdAt || '').localeCompare(String(a.rem.createdAt || ''))
    );
  }, [
    enrichedRemessasForType,
    remessaStatusFilter,
    remessaViewMode,
    remessaDateFilter,
    todayIso,
    remessaArchiveYear,
    remessaArchiveMonth,
    remessaArchiveCftp,
    remessaArchiveModulo
  ]);

  const groupedArchiveByDate = useMemo(() => {
    const groups: Array<{ dateIso: string; items: typeof visibleRemessasEnriched }> = [];
    const byDate = new Map<string, typeof visibleRemessasEnriched>();
    visibleRemessasEnriched.forEach((entry) => {
      const k = entry.resolvedDataIso || 'SEM_DATA';
      const arr = byDate.get(k);
      if (arr) {
        arr.push(entry);
      } else {
        const next = [entry];
        byDate.set(k, next);
        groups.push({ dateIso: k, items: next });
      }
    });
    return groups;
  }, [visibleRemessasEnriched]);

  const sortedUsersForProfessor = useMemo(() => {
    return [...users].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [users]);

  if (!hasAccess) {
    return (
      <div className="bg-slate-900 border border-red-500/40 rounded-2xl p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-100">Acesso Restrito — Gestão de Cursos MEAF</h2>
        <p className="text-xs text-slate-400 max-w-lg mx-auto">
          Este módulo é visível e acessível apenas para usuários com <strong>Coordenação de Cursos = Sim</strong> vinculados à unidade <strong>MEAF</strong>.
        </p>
      </div>
    );
  }

  // Sub-componente reutilizável para gerenciamento de caixas
  const renderCaixasManager = () => {
    const boxesToShow = caixas; // Caixas da unidade MEAF podem ser usadas tanto em Formação quanto Continuado
    return (
      <div className="space-y-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-400" />
              <span>Gerir Materiais de Aula (Caixas de Armas e Caixas de Materiais — MEAF)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Agrupe armas do <strong>Cofre de Armas da MEAF</strong> e carregadores/munições de manejo do <strong>Cofre de Materiais</strong> em caixas nomeadas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openNewBoxModal('ARMAS', currentCourseType)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Caixa de Armas</span>
            </button>
            <button
              type="button"
              onClick={() => openNewBoxModal('MATERIAIS', currentCourseType)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Caixa de Materiais</span>
            </button>
          </div>
        </div>

        {boxesToShow.length === 0 ? (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
            <Package className="w-9 h-9 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">Nenhuma caixa cadastrada na unidade MEAF</p>
            <p className="text-xs text-slate-500">
              Crie caixas como &ldquo;Caixa de Revólveres&rdquo; ou &ldquo;Caixa de Carregadores&rdquo; para montar remessas de aula.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {boxesToShow.map((box) => {
              const isArmas = box.tipoCaixa === 'ARMAS';
              const totalCount = isArmas
                ? (box.itens || []).length
                : (box.itens || []).reduce((acc, i) => acc + Number(i.quantidade || 0), 0);

              // Agrupar resumo de itens
              const summaryMap = new Map<string, number>();
              (box.itens || []).forEach((it) => {
                const label =
                  it.tipoItem === 'ARMA'
                    ? `${it.weaponType || 'Arma'} ${it.weaponCaliber || ''} ${it.weaponManufacturer || ''} ${it.weaponModel || ''}`.trim()
                    : it.materialNome || it.descricaoSnapshot || 'Material';
                summaryMap.set(label, (summaryMap.get(label) || 0) + Number(it.quantidade || 1));
              });

              // Compatibilidade com turma selecionada (quando em Formação)
              const turmaStudents = topTab === 'FORMACAO' && activeTurma ? activeTurma.qtdAlunos : 0;
              const isBoxShortForTurma = isArmas && turmaStudents > 0 && totalCount < turmaStudents;

              return (
                <div
                  key={box.id}
                  className={`bg-slate-900 border rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                    box.status === 'Em Aula'
                      ? 'border-sky-500/50'
                      : box.status === 'Aguardando Assinatura'
                      ? 'border-amber-500/45'
                      : 'border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isArmas ? (
                            <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <Package className="w-4 h-4 text-cyan-400 shrink-0" />
                          )}
                          <h4 className="text-sm font-bold text-slate-100 truncate">{box.nome}</h4>
                        </div>
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          {isArmas ? 'Cofre de Armas MEAF' : 'Cofre de Materiais MEAF'} •{' '}
                          <strong className="text-slate-200 tabular-nums">{totalCount}</strong>{' '}
                          {isArmas ? 'arma(s)' : 'un.'}
                        </span>
                      </div>

                      {/* Status Badge + Hover Tooltip when Em Aula */}
                      {box.status === 'Em Aula' ? (
                        <div className="relative group shrink-0">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-help">
                            <Info className="w-3 h-3" />
                            <span>Em Aula</span>
                          </span>
                          <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-1.5 z-30 w-64 rounded-xl bg-slate-950 border border-sky-500/50 p-3 shadow-2xl text-left">
                            <p className="text-[10px] font-mono uppercase text-sky-400 font-bold mb-1">
                              Em Aula — Posse Atual
                            </p>
                            <p className="text-xs text-slate-200">
                              <span className="text-slate-400">Turma:</span>{' '}
                              <strong className="text-amber-300">{box.turmaAtual || '—'}</strong>
                            </p>
                            <p className="text-xs text-slate-200 mt-1">
                              <span className="text-slate-400">Professores:</span>{' '}
                              <strong className="text-slate-100">{box.professoresAtuais || '—'}</strong>
                            </p>
                          </div>
                        </div>
                      ) : box.status === 'Aguardando Assinatura' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold shrink-0">
                          <Clock className="w-3 h-3" />
                          <span>Aguard. Assinatura</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>No Cofre</span>
                        </span>
                      )}
                    </div>

                    {box.descricao && (
                      <p className="text-[11px] text-slate-400">{box.descricao}</p>
                    )}

                    {/* Itens agrupados */}
                    <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-2.5 space-y-1">
                      {Array.from(summaryMap.entries()).map(([label, qty]) => (
                        <div key={label} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-300 truncate">{label}</span>
                          <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                            {qty}x
                          </span>
                        </div>
                      ))}
                    </div>

                    {isBoxShortForTurma && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-1.5 text-[11px] text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Turma {formatCftpTurmaDisplay(activeTurma?.turmaCodigo, activeFormacaoCourse?.id)} tem {turmaStudents} alunos (combine com outra caixa se necessário).
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                    <span className="text-[10px] text-slate-500 font-mono truncate">
                      {box.status === 'Em Aula'
                        ? `Turma ${formatCftpTurmaDisplay(
                            box.turmaAtual || '—',
                            (box.remessaAtivaId ? remessas.find((r) => r.id === box.remessaAtivaId)?.cursoId : undefined) ||
                              activeFormacaoCourse?.id
                          )}`
                        : `Criada por ${box.criadoPorNome || 'MEAF'}`}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={box.status !== 'No Cofre'}
                        onClick={() => openEditBoxModal(box)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition"
                        title="Editar caixa"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={box.status !== 'No Cofre'}
                        onClick={() => handleDeleteBox(box)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 disabled:opacity-40 text-red-400 transition"
                        title="Excluir caixa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // Sub-componente reutilizável para Movimentações & Dupla Assinatura
  const renderMovimentacoesManager = () => {
    const coursesForType = currentCourseType === 'Formação' ? formacaoCourses : continuadoCourses;
    const hasActiveArchiveFilter =
      remessaArchiveYear !== 'ALL' ||
      remessaArchiveMonth !== 'ALL' ||
      remessaArchiveCftp !== 'ALL' ||
      remessaArchiveModulo !== 'ALL';

    const renderRemessaCard = (entry: (typeof enrichedRemessasForType)[number]) => {
      const {
        rem,
        resolvedDataIso,
        resolvedHorarioLabel,
        cftpLabel,
        moduloLabel
      } = entry;
      const isPending = rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR';
      const isPendingMeaf = rem.status === 'AGUARDANDO_RECEBIMENTO_MEAF';
      const isEmAula = rem.status === 'EM_AULA' || rem.status === 'AULA_INICIADA';
      const cleanCurrentMasp = String(currentUser.masp || '').replace(/\D/g, '').trim();
      const cleanRemProfMasp = String(rem.professorMasp || '').replace(/\D/g, '').trim();
      const isCurrentUserDesignatedProf =
        currentUser.id === rem.professorUserId ||
        (Boolean(cleanCurrentMasp) && cleanCurrentMasp === cleanRemProfMasp);
      const totalArmas = (rem.caixas || []).reduce(
        (acc, c) =>
          acc +
          (c.itensSnapshot || [])
            .filter((i) => i.tipoItem === 'ARMA')
            .reduce((s, i) => s + Number(i.quantidade || 1), 0),
        0
      );
      const totalMateriais = (rem.caixas || []).reduce(
        (acc, c) =>
          acc +
          (c.itensSnapshot || [])
            .filter((i) => i.tipoItem === 'MATERIAL')
            .reduce((s, i) => s + Number(i.quantidade || 1), 0),
        0
      );
      const totalMun = (rem.municoes || []).reduce(
        (acc, m) => acc + Number(m.quantidadeEnviada || 0),
        0
      );
      const canSectorAct = rem.status !== 'DEVOLVIDA' && rem.status !== 'CANCELADA';

      return (
        <div
          key={rem.id}
          className={`bg-slate-900 border rounded-2xl p-4 space-y-3 ${
            rem.reciboPendente
              ? 'border-red-500/55'
              : isPending
                ? 'border-amber-500/45'
                : isPendingMeaf
                  ? 'border-emerald-500/50'
                  : isEmAula
                    ? 'border-sky-500/45'
                    : 'border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-black text-amber-400">
                  {rem.protocolo}
                </span>
                {rem.reciboPendente && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/20 border border-red-500/55 text-red-200 text-[10px] font-extrabold uppercase">
                    <AlertTriangle className="w-3 h-3" /> Recibo Pendente
                  </span>
                )}
                {isPending && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                    <Clock className="w-3 h-3" /> Aguardando Assinatura do Professor
                  </span>
                )}
                {isPendingMeaf && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold">
                    <Clock className="w-3 h-3" /> Aguardando Recebimento MEAF
                  </span>
                )}
                {isEmAula && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Em Aula (Dupla Assinatura Confirmada)
                  </span>
                )}
                {rem.status === 'DEVOLVIDA' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Devolvida
                  </span>
                )}
                {rem.status === 'AULA_ENCERRADA' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Aula Encerrada
                  </span>
                )}
                {rem.status === 'CANCELADA' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 text-[10px] font-bold">
                    <Ban className="w-3 h-3" /> Cancelada
                  </span>
                )}
              </div>

              {/* Faixa de identificação explícita: DATA, HORÁRIO, AULA, TURMA e CFTP/MÓDULO */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-slate-200">
                  <Calendar className="w-3 h-3 text-amber-400" />
                  <span className="text-slate-400">DATA:</span>
                  <strong className="text-slate-100">
                    {resolvedDataIso ? formatIsoToBrDate(resolvedDataIso) : 'Não informada'}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-slate-200">
                  <Clock className="w-3 h-3 text-cyan-400" />
                  <span className="text-slate-400">HORÁRIO:</span>
                  <strong className="text-cyan-300">{resolvedHorarioLabel}</strong>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-slate-200">
                  <span className="text-slate-400">AULA:</span>
                  <strong className="text-amber-300">
                    Aula {rem.numeroAula}
                    {rem.siglaDisciplina ? ` (${rem.siglaDisciplina})` : ''}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-slate-200">
                  <span className="text-slate-400">TURMA:</span>
                  <strong className="text-emerald-300">{formatCftpTurmaDisplay(rem.turmaCodigo, rem.cursoId)}</strong>
                </span>
                {(cftpLabel !== 'Sem CFTP' || moduloLabel !== 'Sem Módulo') && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-slate-300">
                    <span className="text-slate-400">
                      {currentCourseType === 'Formação' ? 'CFTP:' : 'CURSO:'}
                    </span>
                    <strong className="text-indigo-300">
                      {cftpLabel}
                      {moduloLabel && moduloLabel !== 'Sem Módulo' ? ` • ${moduloLabel}` : ''}
                    </strong>
                  </span>
                )}
              </div>

              <p className="text-sm font-bold text-slate-100">
                {rem.cursoNome || rem.tipoCurso} ({rem.quantidadeAlunos} alunos)
                {rem.tituloAula ? ` — ${rem.tituloAula}` : ''}
              </p>
              <p className="text-xs text-slate-400">
                Remetente: <strong className="text-slate-200">{rem.remetenteNome}</strong> • Professor:{' '}
                <strong className="text-slate-200">{rem.professorNome}</strong>
                {rem.professoresEquipeNomes && rem.professoresEquipeNomes !== rem.professorNome
                  ? ` (Equipe: ${rem.professoresEquipeNomes})`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isPending && (
                <>
                  {isCurrentUserDesignatedProf ? (
                    <button
                      type="button"
                      onClick={() => handleOpenSignProfessor(rem)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Assinar Recebimento</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-amber-500/30 text-amber-300/90 text-[11px] font-semibold whitespace-nowrap">
                      <Clock className="w-3 h-3" />
                      <span>Aguardando login do professor</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCancelRemessa(rem)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold transition"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Cancelar</span>
                  </button>
                </>
              )}
              {isPendingMeaf && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmMeafReturnRemessa(rem);
                    setConfirmMeafReturnPassword('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Confirmar Recebimento (MEAF)</span>
                </button>
              )}
              {canSectorAct && (
                <>
                  <button
                    type="button"
                    onClick={() => openMeafDirectAction(rem, 'RECEBER')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-emerald-200 font-bold text-xs whitespace-nowrap transition"
                    title="Receber materiais/armas/munições diretamente no setor MEAF sem depender da emissão do professor"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Receber</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeafDirectAction(rem, 'DEVOLVER')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/45 text-cyan-200 font-bold text-xs whitespace-nowrap transition"
                    title="Devolver materiais/armas/munições ao cofre MEAF diretamente pelo setor"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Devolver</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeafDirectAction(rem, 'TRANSFERIR')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/45 text-indigo-200 font-bold text-xs whitespace-nowrap transition"
                    title="Transferir materiais/armas/munições diretamente para outro professor/aula"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>Transferir</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setReceiptRemessa(rem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-semibold text-xs whitespace-nowrap transition"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Gerar Recibo</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmRemessa(rem)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-red-500/20 border border-slate-700 hover:border-red-500/40 text-red-400 hover:text-red-300 text-xs font-semibold whitespace-nowrap transition"
                title="Excluir movimentação"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            </div>
          </div>

          {/* Resumo quantitativo */}
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Crosshair className="w-3.5 h-3.5 text-amber-400" />
              {totalArmas} arma(s) em {(rem.caixas || []).filter((c) => c.tipoCaixa === 'ARMAS').length} caixa(s)
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Package className="w-3.5 h-3.5 text-cyan-400" />
              {totalMateriais} material(is)
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Disc className="w-3.5 h-3.5 text-emerald-400" />
              {totalMun} munição(ões)
            </span>
            <span className="ml-auto text-[11px] font-mono text-slate-500">
              Criada em {formatTimestamp(rem.createdAt)}
            </span>
          </div>
        </div>
      );
    };

    const liveCustodyEntries = enrichedRemessasForType.filter((e) => {
      const st = e.rem.status;
      return (
        st === 'AGUARDANDO_ASSINATURA_PROFESSOR' ||
        st === 'EM_AULA' ||
        st === 'AULA_INICIADA' ||
        st === 'AGUARDANDO_RECEBIMENTO_MEAF' ||
        Boolean(e.rem.reciboPendente)
      );
    });
    const countAguardandoRetirada = liveCustodyEntries.filter(
      (e) => e.rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' && !e.rem.remessaOrigemId
    ).length;
    const countEmAula = liveCustodyEntries.filter(
      (e) => e.rem.status === 'EM_AULA' || e.rem.status === 'AULA_INICIADA'
    ).length;
    const countEmRepasse = liveCustodyEntries.filter(
      (e) => e.rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' && Boolean(e.rem.remessaOrigemId)
    ).length;
    const countAguardandoMeaf = liveCustodyEntries.filter(
      (e) => e.rem.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
    ).length;

    return (
      <div className="space-y-4">
        {/* PRIORIDADE #1: Painel de Lastro em Tempo Real (Materiais, Armas e Munições em Circulação) */}
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Lastro Ativo — Materiais, Armas e Munições em Circulação ({liveCustodyEntries.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Rastreabilidade contínua entre retirada, aula, repasse entre professores e conferência no Setor MEAF.
                </p>
              </div>
            </div>
            {liveCustodyEntries.length === 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Todo acervo conferido no setor (zero pendências)
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                setRemessaViewMode('ARQUIVO');
                setRemessaStatusFilter('AGUARDANDO_ASSINATURA_PROFESSOR');
              }}
              className="text-left rounded-xl bg-slate-950/80 border border-amber-500/30 hover:border-amber-400 p-2.5 transition"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Aguardando Retirada</p>
              <p className="text-lg font-black text-slate-100 tabular-nums mt-0.5">{countAguardandoRetirada}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setRemessaViewMode('ARQUIVO');
                setRemessaStatusFilter('EM_AULA');
              }}
              className="text-left rounded-xl bg-slate-950/80 border border-sky-500/30 hover:border-sky-400 p-2.5 transition"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">Em Aula c/ Professor</p>
              <p className="text-lg font-black text-slate-100 tabular-nums mt-0.5">{countEmAula}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setRemessaViewMode('ARQUIVO');
                setRemessaStatusFilter('AGUARDANDO_ASSINATURA_PROFESSOR');
              }}
              className="text-left rounded-xl bg-slate-950/80 border border-indigo-500/30 hover:border-indigo-400 p-2.5 transition"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">Em Repasse (Prof → Prof)</p>
              <p className="text-lg font-black text-slate-100 tabular-nums mt-0.5">{countEmRepasse}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setRemessaViewMode('ARQUIVO');
                setRemessaStatusFilter('AGUARDANDO_RECEBIMENTO_MEAF');
              }}
              className="text-left rounded-xl bg-slate-950/80 border border-emerald-500/30 hover:border-emerald-400 p-2.5 transition"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Aguard. Conferência MEAF</p>
              <p className="text-lg font-black text-slate-100 tabular-nums mt-0.5">{countAguardandoMeaf}</p>
            </button>
          </div>

          {liveCustodyEntries.length > 0 && (
            <div className="divide-y divide-slate-800/80 rounded-xl bg-slate-950/70 border border-slate-800 max-h-44 overflow-y-auto">
              {liveCustodyEntries.slice(0, 12).map(({ rem, resolvedDataIso }) => {
                const isRepasse = rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' && Boolean(rem.remessaOrigemId);
                const isMeafWait = rem.status === 'AGUARDANDO_RECEBIMENTO_MEAF';
                const custodianLabel = isMeafWait
                  ? `Devolvido por ${rem.devolvidoPorNome || rem.professorNome} → Aguard. MEAF`
                  : isRepasse
                    ? `Custódia: ${rem.professorAnteriorNome || rem.remetenteNome} → Aguard. ${rem.professorNome}`
                    : rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
                      ? `Enviado por ${rem.remetenteNome} → Aguard. ${rem.professorNome}`
                      : `Em aula sob custódia de ${rem.professorNome}`;
                return (
                  <div
                    key={`custody-${rem.id}`}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-amber-400">{rem.protocolo}</span>
                      <span className="text-slate-300 font-semibold">
                        Turma {formatCftpTurmaDisplay(rem.turmaCodigo, rem.cursoId)} · Aula {rem.numeroAula}
                      </span>
                      <span className="text-slate-400 truncate">{custodianLabel}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isMeafWait && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmMeafReturnRemessa(rem);
                            setConfirmMeafReturnPassword('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[10px] transition"
                        >
                          Conferir &amp; Receber
                        </button>
                      )}
                      {resolvedDataIso && (
                        <button
                          type="button"
                          onClick={() => {
                            setRemessaViewMode('DIA');
                            setRemessaDateFilter(resolvedDataIso);
                            setRemessaStatusFilter('ALL');
                          }}
                          className="text-amber-400 hover:underline font-semibold text-[11px]"
                        >
                          {formatIsoToBrDate(resolvedDataIso)}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-amber-400" />
                <span>Movimentações de Aula — Dupla Assinatura (Remetente MEAF + Professor)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Exibição limpa por data (padrão: movimentações do dia). Ao virar o mês, o histórico fica organizado no arquivo por Mês, Ano, CFTP e Módulo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={remessaStatusFilter}
                onChange={(e) => setRemessaStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:border-amber-500 outline-none"
              >
                <option value="ALL">Todos os Status</option>
                <option value="RECIBO_PENDENTE">Recibo Pendente</option>
                <option value="AGUARDANDO_ASSINATURA_PROFESSOR">Aguardando Assinatura</option>
                <option value="EM_AULA">Em Aula</option>
                <option value="AULA_ENCERRADA">Aula Encerrada</option>
                <option value="AGUARDANDO_RECEBIMENTO_MEAF">Aguardando Recebimento MEAF</option>
                <option value="DEVOLVIDA">Devolvidas</option>
                <option value="CANCELADA">Canceladas</option>
              </select>
              <button
                type="button"
                onClick={() => openBlankRemessa(currentCourseType)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
              >
                <Send className="w-4 h-4" />
                <span>Nova Remessa de Aula</span>
              </button>
            </div>
          </div>

          {/* Barra de alternância: Movimentações do Dia vs. Arquivo (Mês/Ano/CFTP/Módulo) */}
          <div className="pt-3 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setRemessaViewMode('DIA');
                  if (!remessaDateFilter) setRemessaDateFilter(todayIso);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  remessaViewMode === 'DIA'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-amber-300 hover:bg-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Movimentações do Dia</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                    remessaViewMode === 'DIA'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {remessaDateFilter === todayIso ? todayRemessasCount : visibleRemessasEnriched.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRemessaViewMode('ARQUIVO')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  remessaViewMode === 'ARQUIVO'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-300 hover:text-indigo-300 hover:bg-slate-900'
                }`}
              >
                <FolderArchive className="w-3.5 h-3.5" />
                <span>Arquivo (Mês / Ano / CFTP / Módulo)</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                    remessaViewMode === 'ARQUIVO'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {enrichedRemessasForType.length}
                </span>
              </button>
            </div>

            {remessaViewMode === 'DIA' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRemessaDateFilter(shiftIsoDate(remessaDateFilter || todayIso, -1))}
                  className="p-2 rounded-xl bg-slate-950 border border-slate-700 hover:border-amber-500/60 text-slate-300 hover:text-amber-300 transition"
                  title="Dia anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="relative">
                  <input
                    type="date"
                    value={remessaDateFilter}
                    onChange={(e) => setRemessaDateFilter(e.target.value || todayIso)}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-100 focus:border-amber-500 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setRemessaDateFilter(shiftIsoDate(remessaDateFilter || todayIso, 1))}
                  className="p-2 rounded-xl bg-slate-950 border border-slate-700 hover:border-amber-500/60 text-slate-300 hover:text-amber-300 transition"
                  title="Próximo dia"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                {remessaDateFilter !== todayIso && (
                  <button
                    type="button"
                    onClick={() => setRemessaDateFilter(todayIso)}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-300 text-xs font-bold transition"
                  >
                    Hoje ({formatIsoToBrDate(todayIso)})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Faixa auxiliar do modo DIA: dias com movimentação no mês atual + aviso de pendências em outras datas */}
          {remessaViewMode === 'DIA' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-400 font-mono">
                  {formatMonthYearPt(currentMonthKey)}:
                </span>
                {currentMonthDatesWithCounts.length === 0 ? (
                  <span className="text-slate-500">Nenhuma movimentação registrada neste mês.</span>
                ) : (
                  currentMonthDatesWithCounts.slice(0, 10).map((d) => {
                    const isSelected = remessaDateFilter === d.dateIso;
                    const isToday = d.dateIso === todayIso;
                    return (
                      <button
                        key={d.dateIso}
                        type="button"
                        onClick={() => setRemessaDateFilter(d.dateIso)}
                        className={`px-2 py-0.5 rounded-lg font-mono border transition ${
                          isSelected
                            ? 'bg-amber-500/20 border-amber-500 text-amber-200 font-bold'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {isToday ? `Hoje (${d.dateIso.slice(8, 10)}/${d.dateIso.slice(5, 7)})` : `${d.dateIso.slice(8, 10)}/${d.dateIso.slice(5, 7)}`} • {d.count}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {otherDatesPendingCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRemessaViewMode('ARQUIVO');
                      setRemessaArchiveYear('ALL');
                      setRemessaArchiveMonth('ALL');
                      setRemessaArchiveCftp('ALL');
                      setRemessaArchiveModulo('ALL');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20 font-semibold transition"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    <span>{otherDatesPendingCount} pendente(s) em outras datas</span>
                  </button>
                )}
                {previousMonthsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setRemessaViewMode('ARQUIVO')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/12 border border-indigo-500/35 text-indigo-300 hover:bg-indigo-500/20 font-semibold transition"
                  >
                    <FolderArchive className="w-3 h-3" />
                    <span>{previousMonthsCount} arquivada(s) de outros meses</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Filtros do modo ARQUIVO (Mês / Ano / CFTP / Módulo) + Pastas rápidas */}
          {remessaViewMode === 'ARQUIVO' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Mês
                  </label>
                  <select
                    value={remessaArchiveMonth}
                    onChange={(e) => setRemessaArchiveMonth(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 outline-none"
                  >
                    <option value="ALL">Todos os Meses</option>
                    {archiveFilterOptions.months.map((m) => (
                      <option key={m} value={m}>
                        {m} — {PT_MONTH_NAMES[m] || m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Ano
                  </label>
                  <select
                    value={remessaArchiveYear}
                    onChange={(e) => setRemessaArchiveYear(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:border-indigo-400 outline-none"
                  >
                    <option value="ALL">Todos os Anos</option>
                    {archiveFilterOptions.years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    {currentCourseType === 'Formação' ? 'CFTP' : 'Curso / CFTP'}
                  </label>
                  <select
                    value={remessaArchiveCftp}
                    onChange={(e) => setRemessaArchiveCftp(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 outline-none"
                  >
                    <option value="ALL">Todos</option>
                    {archiveFilterOptions.cftps.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    {currentCourseType === 'Formação' ? 'Módulo' : 'Módulo / Disciplina'}
                  </label>
                  <select
                    value={remessaArchiveModulo}
                    onChange={(e) => setRemessaArchiveModulo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 outline-none"
                  >
                    <option value="ALL">Todos os Módulos</option>
                    {archiveFilterOptions.modulos.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  {hasActiveArchiveFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemessaArchiveYear('ALL');
                        setRemessaArchiveMonth('ALL');
                        setRemessaArchiveCftp('ALL');
                        setRemessaArchiveModulo('ALL');
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Limpar Filtros</span>
                    </button>
                  )}
                  {!hasActiveArchiveFilter && (
                    <div className="w-full flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-400">
                      <Filter className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>{visibleRemessasEnriched.length} registro(s)</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Pastas rápidas agrupadas por Mês/Ano • CFTP • Módulo */}
              {archiveFilterOptions.buckets.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Pastas Arquivadas (Mês / Ano / CFTP / Módulo) — clique para filtrar rapidamente:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {archiveFilterOptions.buckets.map((b) => {
                      const isActiveBucket =
                        remessaArchiveYear === b.year &&
                        remessaArchiveMonth === b.month &&
                        remessaArchiveCftp === b.cftpLabel &&
                        remessaArchiveModulo === b.moduloLabel;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => {
                            if (isActiveBucket) {
                              setRemessaArchiveYear('ALL');
                              setRemessaArchiveMonth('ALL');
                              setRemessaArchiveCftp('ALL');
                              setRemessaArchiveModulo('ALL');
                            } else {
                              setRemessaArchiveYear(b.year || 'ALL');
                              setRemessaArchiveMonth(b.month || 'ALL');
                              setRemessaArchiveCftp(b.cftpLabel || 'ALL');
                              setRemessaArchiveModulo(b.moduloLabel || 'ALL');
                            }
                          }}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition ${
                            isActiveBucket
                              ? 'bg-indigo-500/20 border-indigo-400 text-indigo-100 font-bold'
                              : b.isPreviousMonth
                                ? 'bg-slate-950 border-slate-700 hover:border-indigo-400/60 text-slate-200'
                                : 'bg-slate-950/70 border-slate-800 hover:border-amber-500/50 text-slate-300'
                          }`}
                        >
                          <FolderArchive
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActiveBucket
                                ? 'text-indigo-300'
                                : b.isPreviousMonth
                                  ? 'text-indigo-400'
                                  : 'text-amber-400'
                            }`}
                          />
                          <span className="font-mono font-bold">
                            {b.month && b.year ? `${b.month}/${b.year}` : 'Sem data'}
                          </span>
                          <span className="text-slate-500">•</span>
                          <span>{b.cftpLabel}</span>
                          {b.moduloLabel && b.moduloLabel !== 'Sem Módulo' && (
                            <>
                              <span className="text-slate-500">•</span>
                              <span className="text-cyan-300">{b.moduloLabel}</span>
                            </>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-[10px] text-amber-300">
                            {b.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Formulário inline de Nova Remessa */}
        {remessaFormOpen && (
          <form
            onSubmit={handleCreateRemessa}
            className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-bold text-amber-400">
                  Emitir Remessa de Materiais de Aula — {remTipoCurso}
                </h4>
                <p className="text-[11px] text-slate-400">
                  Etapa 1: Preencha os dados, selecione caixas e munições do cofre MEAF e assine como remetente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRemessaFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Contexto do Curso / Turma / Aula */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Curso</label>
                <select
                  value={remCourseId}
                  onChange={(e) => setRemCourseId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                >
                  <option value="">Selecione o curso...</option>
                  {coursesForType.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Turma *</label>
                <input
                  type="text"
                  required
                  value={remTurmaCodigo}
                  onChange={(e) => setRemTurmaCodigo(e.target.value)}
                  placeholder="Ex.: T01, A1..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Qtd. Alunos (1 arma/aluno)
                </label>
                <input
                  type="number"
                  min={0}
                  value={remQtdAlunos}
                  onChange={(e) => setRemQtdAlunos(Math.max(0, Number(e.target.value || 0)))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Nº Aula</label>
                  <input
                    type="number"
                    min={1}
                    value={remNumeroAula}
                    onChange={(e) => setRemNumeroAula(Math.max(1, Number(e.target.value || 1)))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Tipo Aula</label>
                  <select
                    value={remClassificacaoAula}
                    onChange={(e) => setRemClassificacaoAula(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                  >
                    <option value="TIRO">TIRO</option>
                    <option value="MANEJO">MANEJO</option>
                    <option value="TEÓRICA">TEÓRICA</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Título da Aula</label>
                <input
                  type="text"
                  value={remTituloAula}
                  onChange={(e) => setRemTituloAula(e.target.value)}
                  placeholder="Ex.: Fundamentos de Tiro com Pistola"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Professor Recebedor (Assinará Etapa 2) *
                </label>
                <select
                  required
                  value={remProfessorUserId}
                  onChange={(e) => {
                    setRemProfessorUserId(e.target.value);
                    const found = users.find((u) => u.id === e.target.value);
                    if (found && !remEquipeNomes.trim()) {
                      setRemEquipeNomes(found.name);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                >
                  <option value="">Selecione o professor...</option>
                  {sortedUsersForProfessor.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (MASP {formatMasp(u.masp)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Nomes dos Professores (Exibido no Hover &ldquo;Em Aula&rdquo;)
                </label>
                <input
                  type="text"
                  value={remEquipeNomes}
                  onChange={(e) => setRemEquipeNomes(e.target.value)}
                  placeholder="Ex.: Prof. João, Prof. Maria"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                />
              </div>
            </div>

            {/* Data, Horário (CFTP) e Local */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Data da Aula (CFTP)
                </label>
                <input
                  type="date"
                  min={getLocalTodayIso()}
                  value={remDataAula}
                  onChange={(e) => setRemDataAula(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:border-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Horário da Aula (Descrição no Recibo)
                </label>
                <select
                  value={remSlotId}
                  onChange={(e) => setRemSlotId(e.target.value as 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                >
                  {CFTP_SLOT_DEFINITIONS.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.description}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Sala / Estande (Opcional)
                </label>
                <input
                  type="text"
                  value={remSalaAula}
                  onChange={(e) => setRemSalaAula(e.target.value)}
                  placeholder="Ex.: Estande 01, Sala 04..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                />
              </div>
            </div>

            {/* Seleção de Caixas Disponíveis no Cofre */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-200">
                  1. Selecionar Caixas Disponíveis no Cofre ({availableCaixasNoCofre.length})
                </label>
                <div className="text-xs font-mono">
                  Armas selecionadas:{' '}
                  <strong className={remessaCompatibility.weaponIncompatible ? 'text-red-400' : 'text-emerald-400'}>
                    {remessaCompatibility.totalWeaponsSelected}
                  </strong>
                  {remessaCompatibility.requiredWeapons > 0 && (
                    <span className="text-slate-400"> / {remessaCompatibility.requiredWeapons} alunos</span>
                  )}
                </div>
              </div>

              {/* Alerta Vermelho persistente se incompatível com quantidade de alunos */}
              {remessaCompatibility.weaponIncompatible && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/50 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2 font-semibold">
                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    Quantidade de armas incompatível: a aula exige {remessaCompatibility.requiredWeapons} arma(s) (1 por aluno) e as caixas selecionadas somam {remessaCompatibility.totalWeaponsSelected}. Selecione caixas adicionais até atender a turma.
                  </span>
                </div>
              )}

              {availableCaixasNoCofre.length === 0 ? (
                <p className="text-xs text-slate-500 italic bg-slate-950 border border-slate-800 rounded-xl p-3">
                  Nenhuma caixa disponível &ldquo;No Cofre&rdquo;. Crie caixas na aba &ldquo;Gerir Materiais de Aula&rdquo;.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
                  {availableCaixasNoCofre.map((box) => {
                    const checked = remSelectedCaixaIds.includes(box.id);
                    const count =
                      box.tipoCaixa === 'ARMAS'
                        ? (box.itens || []).length
                        : (box.itens || []).reduce((acc, i) => acc + Number(i.quantidade || 0), 0);
                    return (
                      <label
                        key={box.id}
                        className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-amber-500/10 border-amber-500/60'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setRemSelectedCaixaIds((prev) =>
                              e.target.checked ? [...prev, box.id] : prev.filter((id) => id !== box.id)
                            );
                          }}
                          className="mt-0.5 accent-amber-500"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-100 truncate">{box.nome}</p>
                          <p className="text-[10px] font-mono text-slate-400">
                            {box.tipoCaixa === 'ARMAS' ? 'Armas' : 'Materiais'} • {count}{' '}
                            {box.tipoCaixa === 'ARMAS' ? 'arma(s)' : 'un.'}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Seleção de Munições do Cofre Munições */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-200">
                    2. Retirar Munições do Cofre Munições (MEAF)
                  </label>
                  {remExpectedShots > 0 && (
                    <span className="ml-2 text-[11px] font-mono text-amber-300">
                      Previsto no Mapa: {remExpectedShots} tiros
                      {remExpectedCalibers.length > 0 ? ` (${remExpectedCalibers.join(', ')})` : ''}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleAddAmmoRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar Origem (Cofre Munições)</span>
                </button>
              </div>

              {remessaCompatibility.ammoMatchIncompatible && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/50 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2 font-semibold">
                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    Munições incompatíveis com o Mapa de Aula: necessário {remessaCompatibility.ammoNeeded} munição(ões) e selecionado {remessaCompatibility.totalAmmoSelected}.
                  </span>
                </div>
              )}

              {remAmmoSelections.length > 0 && (
                <div className="space-y-2">
                  {remAmmoSelections.map((sel, idx) => {
                    const st = meafAmmoStocks.find((s) => s.id === sel.estoqueMunicaoId);
                    const avail = Number(st?.quantity || 0);
                    const lotTraffic = evaluateStockTrafficLight(
                      avail,
                      sel.quantidadeEnviada,
                      academyCourses.find((c) => c.id === remCourseId)?.name || 'Curso'
                    );
                    return (
                      <div
                        key={`${sel.estoqueMunicaoId}-${idx}`}
                        className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <div className="sm:col-span-8">
                            <select
                              value={sel.estoqueMunicaoId}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRemAmmoSelections((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, estoqueMunicaoId: val } : row))
                                );
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 outline-none"
                            >
                              {meafAmmoStocks.map((s) => {
                                const cal = caliberNameById.get(s.caliberId) || s.caliberId;
                                const vCode = vaultCodeById.get(s.vaultSpaceId) || 'Cofre';
                                return (
                                  <option key={s.id} value={s.id}>
                                    {cal} • Cofre {vCode} • Saldo: {s.quantity} un.
                                    {s.loteMunicao ? ` • Lote ${s.loteMunicao}` : ''}
                                    {s.fabricante ? ` (${s.fabricante})` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              type="number"
                              min={1}
                              value={sel.quantidadeEnviada}
                              onChange={(e) => {
                                const qty = Math.max(0, Math.trunc(Number(e.target.value || 0)));
                                setRemAmmoSelections((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, quantidadeEnviada: qty } : row))
                                );
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 font-mono outline-none"
                              placeholder="Qtd."
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setRemAmmoSelections((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-2 rounded-lg text-red-400 hover:bg-red-500/15"
                              title="Remover lote"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div
                          className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${
                            lotTraffic.level === 'VERMELHO'
                              ? 'bg-red-500/15 border-red-500/40 text-red-200'
                              : lotTraffic.level === 'AMARELO'
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                          }`}
                        >
                          {lotTraffic.level === 'VERMELHO' && <XCircle className="w-3.5 h-3.5 shrink-0" />}
                          {lotTraffic.level === 'AMARELO' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                          {lotTraffic.level === 'VERDE' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                          <span>
                            {lotTraffic.message} (Saldo após retirada: {lotTraffic.remainingQty} un. / {lotTraffic.remainingPct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Observações + Assinatura do Remetente */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Observações</label>
                <input
                  type="text"
                  value={remObservacoes}
                  onChange={(e) => setRemObservacoes(e.target.value)}
                  placeholder="Observações opcionais da remessa..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-amber-400 mb-1 font-bold">
                  1ª Assinatura Eletrônica — Senha de {currentUser.name} *
                </label>
                <input
                  type="password"
                  required
                  value={remSenderPassword}
                  onChange={(e) => setRemSenderPassword(e.target.value)}
                  placeholder="Digite sua senha para assinar a remessa"
                  className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-400 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemessaFormOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={remSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                <KeyRound className="w-4 h-4" />
                <span>{remSubmitting ? 'Assinando...' : 'Assinar e Emitir Remessa'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Listagem das Remessas */}
        {visibleRemessasEnriched.length === 0 ? (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-10 text-center space-y-2.5">
            <p className="text-xs text-slate-300 font-semibold">
              {remessaViewMode === 'DIA'
                ? `Nenhuma movimentação registrada para ${formatIsoToBrDate(remessaDateFilter || todayIso)} em ${currentCourseType}.`
                : `Nenhuma movimentação encontrada em ${currentCourseType} para os filtros de Mês/Ano/CFTP/Módulo selecionados.`}
            </p>
            {remessaViewMode === 'DIA' && enrichedRemessasForType.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {remessaDateFilter !== todayIso && (
                  <button
                    type="button"
                    onClick={() => setRemessaDateFilter(todayIso)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition"
                  >
                    Voltar para Hoje ({formatIsoToBrDate(todayIso)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRemessaViewMode('ARQUIVO')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 text-xs font-bold hover:bg-indigo-500/25 transition"
                >
                  <FolderArchive className="w-3.5 h-3.5" />
                  <span>Abrir Arquivo (Mês / Ano / CFTP / Módulo)</span>
                </button>
              </div>
            )}
          </div>
        ) : remessaViewMode === 'DIA' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-400">
              <span>
                Movimentações de{' '}
                <strong className="text-amber-300">
                  {formatIsoToBrDate(remessaDateFilter || todayIso)}
                </strong>
                {remessaDateFilter === todayIso ? ' (Hoje)' : ''}
              </span>
              <span>{visibleRemessasEnriched.length} movimentação(ões)</span>
            </div>
            {visibleRemessasEnriched.map((entry) => renderRemessaCard(entry))}
          </div>
        ) : (
          <div className="space-y-5">
            {groupedArchiveByDate.map((group) => (
              <div key={group.dateIso} className="space-y-2.5">
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800">
                  <span className="inline-flex items-center gap-2 text-xs font-mono font-bold text-slate-200">
                    <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                    <span>
                      {group.dateIso === 'SEM_DATA'
                        ? 'Data não informada'
                        : formatIsoToBrDate(group.dateIso)}
                    </span>
                    {group.dateIso === todayIso && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                        Hoje
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {group.items.length} movimentação(ões)
                  </span>
                </div>
                <div className="space-y-3">
                  {group.items.map((entry) => renderRemessaCard(entry))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Module Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-md">
              ACADEPOL • UNIDADE MEAF
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Coordenação de Cursos
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-100 tracking-tight">
            Gestão CFTP e CCT
          </h1>
          <p className="text-xs text-slate-400">
            Grade de turmas, montagem de caixas de aula, movimentação com dupla assinatura e previsão de gastos de munições e armamento.
          </p>
        </div>

        {/* Top-Level Two Tabs: CFTP | CCT */}
        <div className="flex items-center gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800 self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setTopTab('FORMACAO')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
              topTab === 'FORMACAO'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-amber-400 hover:bg-slate-900'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>CFTP</span>
          </button>
          <button
            type="button"
            onClick={() => setTopTab('CONTINUADO')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
              topTab === 'CONTINUADO'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-amber-400 hover:bg-slate-900'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>CCT</span>
          </button>
          <button
            type="button"
            onClick={() => setTopTab('FOLHA')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
              topTab === 'FOLHA'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-amber-400 hover:bg-slate-900'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Fechamento da Folha</span>
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* ABA 1: CURSO DE FORMAÇÃO                                          */}
      {/* ================================================================= */}
      {topTab === 'FORMACAO' && (
        <div className="space-y-5">
          {/* Sub-tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[
              { id: 'TURMAS_GRADE' as const, label: 'Turmas & Aulas (Grade)', icon: LayoutGrid },
              { id: 'CAIXAS' as const, label: 'Gerir Materiais de Aula', icon: Package },
              {
                id: 'MOVIMENTACOES' as const,
                label: 'Movimentações & Assinaturas',
                icon: ArrowRightLeft,
                badge: remessas.filter(
                  (r) => r.tipoCurso === 'Formação' && r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
                ).length
              },
              { id: 'PREVISAO' as const, label: 'Previsão de Gastos', icon: BarChart3 }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = formacaoSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormacaoSubTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                    active
                      ? 'bg-slate-800 border-amber-500/60 text-amber-300'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.badge ? (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black font-mono tabular-nums">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* SUB-ABA 1.1: TURMAS EM GRADE + AULAS E MATERIAIS */}
          {formacaoSubTab === 'TURMAS_GRADE' && (
            <div className="space-y-5">
              {/* Seletor de Curso em Andamento */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                    Curso de Formação em Andamento
                  </span>
                  <h2 className="text-base font-bold text-slate-100">
                    {activeFormacaoCourse
                      ? `${activeFormacaoCourse.name} (${activeFormacaoCourse.code})`
                      : 'Nenhum Curso de Formação cadastrado'}
                  </h2>
                  {activeFormacaoCourse && (
                    <p className="text-xs text-slate-400">
                      Mapa de Aula:{' '}
                      <strong className="text-slate-200">
                        {activeLessonPlan?.name || activeFormacaoCourse.lessonPlanName || 'Não vinculado'}
                      </strong>
                      {activeLessonPlan && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-mono font-bold">
                          Exclusivo {String(activeLessonPlan.subject || 'MEAF').toUpperCase()}
                        </span>
                      )}
                      {activeFormacaoCourse.startDate ? ` • Início: ${activeFormacaoCourse.startDate}` : ''}
                      {activeFormacaoCourse.endDate ? ` • Término: ${activeFormacaoCourse.endDate}` : ''}
                    </p>
                  )}
                </div>

                {formacaoCourses.length > 1 && (
                  <select
                    value={activeFormacaoCourse?.id || ''}
                    onChange={(e) => {
                      setSelectedCourseId(e.target.value);
                      setSelectedTurmaCodigo('');
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                  >
                    {formacaoCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code}) {isCourseOngoing(c) ? '• Em andamento' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Grade de Turmas */}
              {activeCourseTurmas.length === 0 ? (
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
                  Nenhuma turma cadastrada para este Curso de Formação. Cadastre as turmas e alunos no módulo &ldquo;Curso de Formação&rdquo;.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                      Turmas do Curso ({activeCourseTurmas.length}) — Selecione uma turma para ver aulas e materiais
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                    {activeCourseTurmas.map((t) => {
                      const isSelected = activeTurma?.turmaCodigo === t.turmaCodigo;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTurmaCodigo(t.turmaCodigo)}
                          className={`text-left rounded-2xl border p-3.5 transition space-y-2 ${
                            isSelected
                              ? 'bg-amber-500/12 border-amber-500 shadow-lg shadow-amber-500/10'
                              : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-sm font-black ${
                                isSelected ? 'text-amber-300' : 'text-slate-100'
                              }`}
                            >
                              Turma {formatCftpTurmaDisplay(t.turmaCodigo, activeFormacaoCourse?.id)}
                            </span>
                            {t.activeBoxesCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[10px] font-mono font-bold">
                                {t.activeBoxesCount} cx
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono tabular-nums">
                            <Users className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span>
                              <strong>{t.qtdAlunos}</strong> aluno(s)
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 truncate">
                            {t.professores.length > 0
                              ? `Prof.: ${t.professores.join(', ')}`
                              : 'Equipe não designada'}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Aulas e Materiais da Turma Selecionada */}
              {activeTurma && activeFormacaoCourse && (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        Aulas e Materiais — Turma {formatCftpTurmaDisplay(activeTurma.turmaCodigo, activeFormacaoCourse?.id)} ({activeTurma.qtdAlunos} alunos)
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Regra aplicada: 1 arma por aluno em aulas de Manejo/Tiro e cálculo de munição conforme o Mapa de Aula selecionado.
                      </p>
                    </div>
                    {activeTurma.professores.length > 0 && (
                      <span className="text-[11px] text-slate-300 bg-slate-950 border border-slate-800 px-3 py-1 rounded-lg">
                        Equipe: <strong className="text-amber-300">{activeTurma.professores.join(', ')}</strong>
                      </span>
                    )}
                  </div>

                  {!activeLessonPlan || !(activeLessonPlan.lessonsData || []).length ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      Este Curso de Formação ainda não possui um Mapa de Aula com aulas cadastradas. Vincule um Plano de Aula ao editar o CFTP.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-800/80">
                      {activeLessonPlan.lessonsData.map((lesson) => {
                        const liveFire = isLiveFireLesson(lesson);
                        const needsWeapon = isWeaponPracticeLesson(lesson);
                        const ammoCalc = computeLessonAmmoNeed(lesson, activeTurma.qtdAlunos);
                        const weaponsNeeded = needsWeapon ? activeTurma.qtdAlunos : 0;

                        // Calibre principal da aula para semáforo
                        const lessonCaliber =
                          (Array.isArray(lesson.weapons) && lesson.weapons[0]?.caliberName) ||
                          lesson.caliberName ||
                          '';
                        const calStock = lessonCaliber
                          ? meafAmmoTotalsByCaliber.get(normStr(lessonCaliber)) || 0
                          : 0;
                        const ammoTraffic = liveFire
                          ? evaluateStockTrafficLight(calStock, ammoCalc.totalShots, activeFormacaoCourse.name)
                          : null;

                        const availableWeaponsForCal = lessonCaliber
                          ? meafWeapons.filter(
                              (w) =>
                                w.status === 'No Cofre' &&
                                normStr(w.caliber) === normStr(lessonCaliber)
                            ).length
                          : meafWeapons.filter((w) => w.status === 'No Cofre').length;

                        const weaponTraffic = needsWeapon
                          ? evaluateStockTrafficLight(
                              availableWeaponsForCal,
                              weaponsNeeded,
                              activeFormacaoCourse.name
                            )
                          : null;

                        const weaponLabels =
                          Array.isArray(lesson.weapons) && lesson.weapons.length > 0
                            ? lesson.weapons.map((w) => w.label || `${w.weaponType} ${w.weaponModel} ${w.caliberName}`)
                            : lesson.weaponModel
                            ? [`${lesson.weaponType || 'Arma'} ${lesson.weaponModel} ${lesson.caliberName || ''}`]
                            : [];

                        const schedForLesson = lookupCourseLessonSchedule(
                          academyCourses,
                          activeFormacaoCourse.id,
                          activeTurma.turmaCodigo,
                          lesson.lessonNumber,
                          activeLessonPlan.subject || 'MEAF'
                        );
                        const isLessonPastDay = Boolean(
                          schedForLesson?.dataAula && schedForLesson.dataAula < getLocalTodayIso()
                        );

                        return (
                          <div
                            key={lesson.lessonNumber}
                            className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-800/25 transition ${
                              isLessonPastDay ? 'opacity-75' : ''
                            }`}
                          >
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-black text-amber-400">
                                  Aula {lesson.lessonNumber}
                                </span>
                                <span className="text-sm font-bold text-slate-100">
                                  {lesson.title || lesson.name || `Aula ${lesson.lessonNumber}`}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                    liveFire
                                      ? 'bg-red-500/15 border-red-500/40 text-red-300'
                                      : needsWeapon
                                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                      : 'bg-slate-800 border-slate-700 text-slate-300'
                                  }`}
                                >
                                  {liveFire ? 'ESTANDE • TIRO REAL' : needsWeapon ? 'ESTANDE • MANEJO' : 'SALA DE AULA'}
                                </span>
                                {schedForLesson?.dataAula && (
                                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-300">
                                    {formatIsoToBrDate(schedForLesson.dataAula)}
                                  </span>
                                )}
                              </div>

                              {(lesson.description || lesson.content) && (
                                <p className="text-xs text-slate-400 line-clamp-2">
                                  {lesson.description || lesson.content}
                                </p>
                              )}

                              {/* Materiais e Compatibilidade */}
                              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                                {needsWeapon && (
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
                                      weaponTraffic?.level === 'VERMELHO'
                                        ? 'bg-red-500/15 border-red-500/45 text-red-200'
                                        : weaponTraffic?.level === 'AMARELO'
                                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                                    }`}
                                  >
                                    <Crosshair className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      Armas: <strong>{weaponsNeeded}</strong> ({weaponLabels.join(' / ') || 'Armamento MEAF'}) • Cofre: {availableWeaponsForCal}
                                    </span>
                                  </span>
                                )}

                                {liveFire && ammoTraffic && (
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
                                      ammoTraffic.level === 'VERMELHO'
                                        ? 'bg-red-500/15 border-red-500/45 text-red-200'
                                        : ammoTraffic.level === 'AMARELO'
                                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                                    }`}
                                  >
                                    <Disc className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      Munição {lessonCaliber || ''}: <strong>{ammoCalc.totalShots}</strong> un. ({ammoCalc.shotsPerStudent}/al. + {ammoCalc.instructorShots} prof.) • Cofre: {calStock}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isLessonPastDay ? (
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-400 font-bold text-xs whitespace-nowrap">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Encerrada</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPrepareRemessaFromLesson(
                                      activeFormacaoCourse,
                                      activeTurma.turmaCodigo,
                                      activeTurma.qtdAlunos,
                                      lesson,
                                      activeTurma.professores
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Preparar Remessa</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SUB-ABA 1.2: GERIR MATERIAIS DE AULA (CAIXAS) */}
          {formacaoSubTab === 'CAIXAS' && renderCaixasManager()}

          {/* SUB-ABA 1.3: MOVIMENTAÇÕES & DUPLA ASSINATURA */}
          {formacaoSubTab === 'MOVIMENTACOES' && renderMovimentacoesManager()}

          {/* SUB-ABA 1.4: PREVISÃO DE GASTOS */}
          {formacaoSubTab === 'PREVISAO' && (
            <PrevisaoGastosCursoPanel
              courses={academyCourses}
              lessonPlans={lessonPlans}
              turmasCftp={turmasCftp}
              alunosTurmaCftp={alunosTurmaCftp}
              courseClasses={courseClasses}
              designacoes={designacoesEquipe}
              ammoStocks={ammoStocks}
              calibers={calibers}
              weapons={weapons}
              units={units}
              remessas={remessas}
              logoUrl={logoUrl}
            />
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 2: CURSO CONTINUADO                                           */}
      {/* ================================================================= */}
      {topTab === 'CONTINUADO' && (
        <div className="space-y-5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[
              { id: 'CURSOS' as const, label: 'Cursos Continuados', icon: Award },
              { id: 'CAIXAS' as const, label: 'Gerir Materiais de Aula', icon: Package },
              {
                id: 'MOVIMENTACOES' as const,
                label: 'Movimentações & Assinaturas',
                icon: ArrowRightLeft,
                badge: remessas.filter(
                  (r) => r.tipoCurso === 'Ensino Continuado' && r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
                ).length
              }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = continuadoSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setContinuadoSubTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                    active
                      ? 'bg-slate-800 border-amber-500/60 text-amber-300'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.badge ? (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black font-mono tabular-nums">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {continuadoSubTab === 'CURSOS' && (
            <div className="space-y-4">
              {continuadoCourses.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
                  <Award className="w-9 h-9 text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-300">Nenhum Curso Continuado cadastrado</p>
                  <p className="text-xs text-slate-500">
                    Você ainda pode emitir remessas avulsas de Ensino Continuado clicando na aba &ldquo;Movimentações &amp; Assinaturas&rdquo;.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {continuadoCourses.map((c) => {
                    const ongoing = isCourseOngoing(c);
                    return (
                      <div
                        key={c.id}
                        className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 flex flex-col justify-between gap-3 transition"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] text-amber-400 font-bold">
                              {c.code || 'CONTINUADO'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                ongoing
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                  : 'bg-slate-800 border-slate-700 text-slate-400'
                              }`}
                            >
                              {ongoing ? 'Em Andamento' : 'Encerrado'}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-100">{c.name}</h4>
                          {c.subject && (
                            <p className="text-xs text-slate-400">Disciplina: {c.subject}</p>
                          )}
                          <p className="text-[11px] text-slate-500">
                            {c.startDate ? `Início: ${c.startDate}` : ''}
                            {c.endDate ? ` • Fim: ${c.endDate}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            openBlankRemessa('Ensino Continuado', c);
                            setContinuadoSubTab('MOVIMENTACOES');
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Preparar Remessa de Aula</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {continuadoSubTab === 'CAIXAS' && renderCaixasManager()}
          {continuadoSubTab === 'MOVIMENTACOES' && renderMovimentacoesManager()}
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 3: FECHAMENTO DA FOLHA & CONSOLIDADO DE HORAS-AULA            */}
      {/* ================================================================= */}
      {topTab === 'FOLHA' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-amber-400" />
                  <span>Configuração de Fechamento da Folha Mensal</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Defina o dia de fechamento e o intervalo exato (início/fim) de cada competência mensal. O primeiro dia de cada folha inicia no dia seguinte ao fechamento anterior (inclusive na virada de dezembro para janeiro).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolhaLimits(false);
                    setFolhaYear((y) => y - 1);
                  }}
                  className="p-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-amber-500 text-slate-300 transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-4 py-1.5 rounded-lg bg-slate-950 border border-amber-500/40 text-amber-300 font-mono font-bold text-sm">
                  Ano {folhaYear}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolhaLimits(false);
                    setFolhaYear((y) => y + 1);
                  }}
                  className="p-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-amber-500 text-slate-300 transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Parâmetros de Limite de Horas-Aula (Mês / Ano) vinculados ao Ano Vigente */}
            <div
              className={`rounded-xl border p-4 transition ${
                editingFolhaLimits
                  ? 'bg-slate-950 border-amber-500/60'
                  : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">
                      Limites de Horas-Aula — Folha {folhaYear}
                    </h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        editingFolhaLimits
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          : activeFolhaYearLimits.customizado
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {editingFolhaLimits
                        ? 'Editando Limites'
                        : activeFolhaYearLimits.customizado
                        ? 'Configurado'
                        : 'Padrão (36h / 240h)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Os valores abaixo são salvos junto ao ano vigente do Fechamento da Folha e passam a reger imediatamente todas as restrições, alertas, escalas e exibições de horas-aula em todo o sistema.
                  </p>
                  {activeFolhaYearLimits.atualizadoEm && (
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 pt-0.5">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>
                        Última gravação em {formatTimestamp(activeFolhaYearLimits.atualizadoEm)}
                        {activeFolhaYearLimits.atualizadoPorNome
                          ? ` por ${activeFolhaYearLimits.atualizadoPorNome}${
                              activeFolhaYearLimits.atualizadoPorMasp
                                ? ` (MASP ${formatMasp(activeFolhaYearLimits.atualizadoPorMasp)})`
                                : ''
                            }`
                          : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-end gap-3 shrink-0">
                  <div className="w-36">
                    <label className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400 mb-1">
                      {!editingFolhaLimits && <Lock className="w-3 h-3 text-slate-500" />}
                      <span>Horas-Aula Mês</span>
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min={1}
                        max={744}
                        readOnly={!editingFolhaLimits}
                        disabled={!editingFolhaLimits || savingFolhaLimits}
                        value={
                          editingFolhaLimits
                            ? folhaLimitsDraft.horasAulaMes
                            : String(activeFolhaYearLimits.horasAulaMes)
                        }
                        onChange={(e) =>
                          setFolhaLimitsDraft((prev) => ({ ...prev, horasAulaMes: e.target.value }))
                        }
                        className={`w-full rounded-lg px-3 py-2 pr-9 text-sm font-mono font-black border transition ${
                          editingFolhaLimits
                            ? 'bg-slate-900 border-amber-500 text-white focus:outline-none focus:ring-1 focus:ring-amber-400'
                            : 'bg-slate-900/70 border-slate-800 text-amber-300 cursor-not-allowed select-none opacity-95'
                        }`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
                        h/a
                      </span>
                    </div>
                  </div>

                  <div className="w-36">
                    <label className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400 mb-1">
                      {!editingFolhaLimits && <Lock className="w-3 h-3 text-slate-500" />}
                      <span>Horas-Aula Ano</span>
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min={1}
                        max={8760}
                        readOnly={!editingFolhaLimits}
                        disabled={!editingFolhaLimits || savingFolhaLimits}
                        value={
                          editingFolhaLimits
                            ? folhaLimitsDraft.horasAulaAno
                            : String(activeFolhaYearLimits.horasAulaAno)
                        }
                        onChange={(e) =>
                          setFolhaLimitsDraft((prev) => ({ ...prev, horasAulaAno: e.target.value }))
                        }
                        className={`w-full rounded-lg px-3 py-2 pr-9 text-sm font-mono font-black border transition ${
                          editingFolhaLimits
                            ? 'bg-slate-900 border-amber-500 text-white focus:outline-none focus:ring-1 focus:ring-amber-400'
                            : 'bg-slate-900/70 border-slate-800 text-amber-300 cursor-not-allowed select-none opacity-95'
                        }`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
                        h/a
                      </span>
                    </div>
                  </div>

                  {!editingFolhaLimits ? (
                    <button
                      type="button"
                      onClick={handleStartEditFolhaLimits}
                      className="h-[38px] px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-amber-500/60 text-amber-300 font-bold text-xs flex items-center gap-1.5 transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Alterar Horas-Aula</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingFolhaLimits}
                        onClick={handleSaveFolhaLimits}
                        className="h-[38px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingFolhaLimits ? 'Salvando...' : 'Salvar Horas-Aula'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingFolhaLimits}
                        onClick={() => setEditingFolhaLimits(false)}
                        className="h-[38px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-bold text-xs flex items-center justify-center transition"
                        title="Cancelar alteração"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((month) => {
                const key = `${folhaYear}-${month}`;
                const def = buildDefaultMonthWindow(folhaYear, month);
                const draft = folhaDrafts[key] || {
                  diaFechamento: def.diaFechamento,
                  dataInicio: def.dataInicio,
                  dataFim: def.dataFim
                };
                const isSaving = savingFolhaKey === key;
                const isEditing = !def.saved || Boolean(editingFolhaKeys[key]);
                const monthLabel = PT_MONTH_NAMES[String(month).padStart(2, '0')];
                const savedAt = def.atualizadoEm || def.criadoEm;

                return (
                  <div
                    key={key}
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      def.saved && !isEditing
                        ? 'bg-slate-950/90 border-emerald-500/35'
                        : def.saved && isEditing
                        ? 'bg-slate-950 border-amber-500/50'
                        : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                        {monthLabel} / {folhaYear}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          def.saved && !isEditing
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : isEditing && def.saved
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {def.saved ? (isEditing ? 'Editando' : 'Configurado') : 'Padrão'}
                      </span>
                    </div>

                    {!isEditing ? (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5">
                            <span className="block text-[9px] text-slate-400 uppercase font-semibold">Dia Fech.</span>
                            <span className="text-xs font-mono font-bold text-amber-300">
                              Dia {String(def.diaFechamento).padStart(2, '0')}
                            </span>
                          </div>
                          <div className="col-span-2 flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setFolhaDrafts((prev) => ({
                                  ...prev,
                                  [key]: {
                                    diaFechamento: def.diaFechamento,
                                    dataInicio: def.dataInicio,
                                    dataFim: def.dataFim
                                  }
                                }));
                                setEditingFolhaKeys((prev) => ({ ...prev, [key]: true }));
                              }}
                              className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-amber-500/60 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Editar Período</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-slate-900/70 border border-slate-800/90 rounded-lg px-2.5 py-1.5">
                            <span className="block text-[9px] text-slate-400 uppercase font-semibold">Início Contagem</span>
                            <span className="text-xs font-mono font-bold text-emerald-300">
                              {formatIsoToBrDate(def.dataInicio)}
                            </span>
                          </div>
                          <div className="bg-slate-900/70 border border-slate-800/90 rounded-lg px-2.5 py-1.5">
                            <span className="block text-[9px] text-slate-400 uppercase font-semibold">Fim (Fechamento)</span>
                            <span className="text-xs font-mono font-bold text-emerald-300">
                              {formatIsoToBrDate(def.dataFim)}
                            </span>
                          </div>
                        </div>

                        {savedAt && (
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 pt-0.5">
                            <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
                            <span>Gravado em {formatTimestamp(savedAt)}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 uppercase mb-1">Dia Fech.</label>
                            <input
                              type="number"
                              min={1}
                              max={31}
                              value={draft.diaFechamento}
                              onChange={(e) => {
                                const dia = Math.min(31, Math.max(1, Number(e.target.value || 1)));
                                const maxD = new Date(folhaYear, month, 0).getDate();
                                const clamped = Math.min(dia, maxD);
                                const newFim = `${folhaYear}-${String(month).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
                                setFolhaDrafts((prev) => ({
                                  ...prev,
                                  [key]: { ...draft, diaFechamento: clamped, dataFim: newFim }
                                }));
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-100"
                            />
                          </div>
                          <div className="col-span-2 flex items-end gap-1.5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSaveFolhaMonth(month)}
                              className="flex-1 py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition"
                            >
                              {isSaving ? 'Salvando...' : 'Salvar Período'}
                            </button>
                            {def.saved && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => {
                                  setFolhaDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[key];
                                    return next;
                                  });
                                  setEditingFolhaKeys((prev) => {
                                    const next = { ...prev };
                                    delete next[key];
                                    return next;
                                  });
                                }}
                                className="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-bold text-xs transition"
                                title="Cancelar edição"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 uppercase mb-1">Início Contagem</label>
                            <input
                              type="date"
                              value={draft.dataInicio}
                              onChange={(e) =>
                                setFolhaDrafts((prev) => ({
                                  ...prev,
                                  [key]: { ...draft, dataInicio: e.target.value }
                                }))
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-200"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 uppercase mb-1">Fim (Fechamento)</label>
                            <input
                              type="date"
                              value={draft.dataFim}
                              onChange={(e) => {
                                const newFim = e.target.value;
                                const syncedDay = /^\d{4}-\d{2}-\d{2}$/.test(newFim)
                                  ? Number(newFim.slice(8, 10))
                                  : draft.diaFechamento;
                                setFolhaDrafts((prev) => ({
                                  ...prev,
                                  [key]: { ...draft, dataFim: newFim, diaFechamento: syncedDay }
                                }));
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-200"
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Consolidado de Horas-Aula Ministradas */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-amber-400" />
                  <span>Consolidado Global de Horas-Aula Ministradas — Ano {folhaYear}</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Anual ({activeFolhaYearLimits.horasAulaAno}h):{' '}
                  <span className="text-emerald-400 font-semibold">&le;{activeAnnualThresholds.greenMax}h verde</span> •{' '}
                  <span className="text-yellow-400 font-semibold">
                    {activeAnnualThresholds.greenMax + 1}–{activeAnnualThresholds.yellowMax}h amarelo
                  </span> •{' '}
                  <span className="text-orange-400 font-semibold">
                    {activeAnnualThresholds.yellowMax + 1}–{activeAnnualThresholds.orangeMax}h laranja
                  </span> •{' '}
                  <span className="text-red-400 font-semibold">&ge;{activeAnnualThresholds.redMin}h vermelho</span>
                  {' | '}Mensal ({activeFolhaYearLimits.horasAulaMes}h):{' '}
                  <span className="text-emerald-400 font-semibold">&le;{activeMonthlyThresholds.greenMax}h verde</span> •{' '}
                  <span className="text-yellow-400 font-semibold">
                    {activeMonthlyThresholds.greenMax + 1}–{activeMonthlyThresholds.yellowMax}h amarelo
                  </span> •{' '}
                  <span className="text-red-400 font-semibold">&ge;{activeMonthlyThresholds.redMin}h vermelho</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={folhaMonthInspect}
                  onChange={(e) => setFolhaMonthInspect(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      Folha: {PT_MONTH_NAMES[String(m).padStart(2, '0')]}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={folhaProfSearch}
                    onChange={(e) => setFolhaProfSearch(e.target.value)}
                    placeholder="Filtrar professor..."
                    className="bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500"
                  />
                </div>
              </div>
            </div>

            {folhaConsolidatedRows.length === 0 ? (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
                Nenhuma hora-aula registrada até o momento para o ano da folha {folhaYear}.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Professor</th>
                      <th className="py-2.5 px-3">MASP</th>
                      <th className="py-2.5 px-3 text-center">CFTP (Ano)</th>
                      <th className="py-2.5 px-3 text-center">Itinerante (Ano)</th>
                      <th className="py-2.5 px-3 text-center">
                        Folha {PT_MONTH_NAMES[String(folhaMonthInspect).padStart(2, '0')]}
                      </th>
                      <th className="py-2.5 px-3 text-center">Total Anual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {folhaConsolidatedRows.map((row) => (
                      <tr key={row.professorId} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-bold text-slate-100">{row.professorNome}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{row.professorMasp ? formatMasp(row.professorMasp) : '—'}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-300">{row.horasCftp} h/a</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-300">{row.horasItinerante} h/a</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`font-mono font-black ${getMonthlyHourColorClass(
                              row.totalMes,
                              activeFolhaYearLimits.horasAulaMes
                            )}`}
                          >
                            {row.totalMes} h/a
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`font-mono font-black ${getAnnualHourColorClass(
                              row.totalAno,
                              activeFolhaYearLimits.horasAulaAno
                            )}`}
                          >
                            {row.totalAno} h/a
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL CRIAR / EDITAR CAIXA DE ARMAS OU MATERIAIS                  */}
      {/* ================================================================= */}
      {boxModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveBox}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                {boxTipo === 'ARMAS' ? (
                  <Crosshair className="w-5 h-5 text-amber-400" />
                ) : (
                  <Package className="w-5 h-5 text-cyan-400" />
                )}
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    {editingBoxId ? 'Editar Caixa' : `Nova Caixa de ${boxTipo === 'ARMAS' ? 'Armas' : 'Materiais'}`}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Origem exclusiva: {boxTipo === 'ARMAS' ? 'Cofre de Armas da MEAF' : 'Cofre de Materiais da MEAF'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBoxModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Nome da Caixa *
                  </label>
                  <input
                    type="text"
                    required
                    value={boxNome}
                    onChange={(e) => setBoxNome(e.target.value)}
                    placeholder={
                      boxTipo === 'ARMAS' ? 'Ex.: Caixa de Revólveres, Caixa 1 Pistolas .40' : 'Ex.: Caixa de Carregadores'
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Descrição (Opcional)
                  </label>
                  <input
                    type="text"
                    value={boxDescricao}
                    onChange={(e) => setBoxDescricao(e.target.value)}
                    placeholder="Identificação adicional da caixa..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 outline-none"
                  />
                </div>
              </div>

              {boxTipo === 'ARMAS' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={boxWeaponSearch}
                        onChange={(e) => setBoxWeaponSearch(e.target.value)}
                        placeholder="Buscar por modelo, calibre, nº série..."
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 outline-none"
                      />
                    </div>
                    <select
                      value={boxWeaponModelFilter}
                      onChange={(e) => setBoxWeaponModelFilter(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none max-w-xs"
                    >
                      <option value="ALL">Todos os Modelos ({availableWeaponsForBoxModal.length})</option>
                      {weaponModelOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Seleção rápida compatível com quantidade de alunos */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400">Selecionar rápido:</span>
                      <input
                        type="number"
                        min={1}
                        value={boxQuickPickCount}
                        onChange={(e) => setBoxQuickPickCount(Math.max(1, Number(e.target.value || 1)))}
                        className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-100 text-center"
                      />
                      <button
                        type="button"
                        onClick={handleQuickSelectWeapons}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold hover:bg-amber-500/30"
                      >
                        + Adicionar do Filtro
                      </button>
                    </div>
                    <span className="text-xs font-mono text-amber-300 font-bold tabular-nums">
                      {boxSelectedWeaponIds.length} arma(s) selecionada(s)
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                    {filteredWeaponsForBoxModal.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500 italic">
                        Nenhuma arma disponível &ldquo;No Cofre&rdquo; na unidade MEAF para este filtro.
                      </p>
                    ) : (
                      filteredWeaponsForBoxModal.map((w) => {
                        const checked = boxSelectedWeaponIds.includes(w.id);
                        return (
                          <label
                            key={w.id}
                            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer text-xs ${
                              checked ? 'bg-amber-500/10' : 'hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setBoxSelectedWeaponIds((prev) =>
                                    e.target.checked ? [...prev, w.id] : prev.filter((id) => id !== w.id)
                                  );
                                }}
                                className="accent-amber-500"
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-100 truncate">
                                  {w.type} • {w.caliber} • {w.manufacturer} • {w.model}
                                </p>
                                <p className="text-[10px] font-mono text-slate-400">
                                  S/N: {w.serialNumber} • Cofre: {vaultCodeById.get(w.vaultSpaceId || '') || 'MEAF'}
                                </p>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono text-emerald-400 shrink-0">No Cofre</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-slate-400">
                    Informe a quantidade de cada material disponível no <strong>Cofre de Materiais da MEAF</strong>:
                  </p>
                  <div className="max-h-72 overflow-y-auto border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                    {meafMaterials.filter((m) => Number(m.quantidadeDisponivel || 0) > 0).length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500 italic">
                        Nenhum material com saldo disponível no Cofre de Materiais da unidade MEAF.
                      </p>
                    ) : (
                      meafMaterials
                        .filter((m) => Number(m.quantidadeDisponivel || 0) > 0)
                        .map((m) => {
                          const qty = boxMaterialQtyMap[m.id] || 0;
                          return (
                            <div
                              key={m.id}
                              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                                qty > 0 ? 'bg-cyan-500/10' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-100 truncate">
                                  {m.tipoMaterialNome ? `${m.tipoMaterialNome} - ` : ''}
                                  {m.nome}
                                </p>
                                <p className="text-[10px] font-mono text-slate-400">
                                  Disponível no cofre: <strong className="text-emerald-300">{m.quantidadeDisponivel}</strong>{' '}
                                  • Local: {m.localGuarda || vaultCodeById.get(m.cofreId || '') || 'MEAF'}
                                </p>
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={m.quantidadeDisponivel}
                                value={qty}
                                onChange={(e) => {
                                  const v = Math.min(
                                    m.quantidadeDisponivel,
                                    Math.max(0, Math.trunc(Number(e.target.value || 0)))
                                  );
                                  setBoxMaterialQtyMap((prev) => ({ ...prev, [m.id]: v }));
                                }}
                                className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-center text-slate-100 outline-none focus:border-cyan-400"
                              />
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setBoxModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={boxSaving}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                {boxSaving ? 'Salvando...' : 'Salvar Caixa'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2ª ASSINATURA: PROFESSOR RECEBEDOR                          */}
      {/* ================================================================= */}
      {signProfessorRemessa && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmProfessorSignature}
            className="bg-slate-900 border border-emerald-500/50 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                  2ª Assinatura Obrigatória — Efetivação da Movimentação
                </span>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">
                  Assinatura do Professor Recebedor
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSignProfessorRemessa(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
              <p>
                <span className="text-slate-400">Protocolo:</span>{' '}
                <strong className="font-mono text-amber-400">{signProfessorRemessa.protocolo}</strong>
              </p>
              <p>
                <span className="text-slate-400">Professor Designado:</span>{' '}
                <strong className="text-slate-100">{signProfessorRemessa.professorNome}</strong>
              </p>
              <p>
                <span className="text-slate-400">Turma / Aula:</span>{' '}
                <strong className="text-slate-100">
                  Turma {formatCftpTurmaDisplay(signProfessorRemessa.turmaCodigo, signProfessorRemessa.cursoId)} • Aula {signProfessorRemessa.numeroAula}
                </strong>
              </p>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-[11px] text-amber-200">
              Ao confirmar com a senha do professor recebedor, as munições serão debitadas do Cofre Munições e todas as caixas, armas e materiais assumirão o status <strong>&ldquo;Em Aula&rdquo;</strong>.
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Professor Autenticado
                </label>
                <div className="w-full bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-200">
                  {currentUser.name} • MASP {formatMasp(currentUser.masp)}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-emerald-400 font-bold mb-1">
                  Sua Senha ({currentUser.name}) *
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={signProfPassword}
                  onChange={(e) => setSignProfPassword(e.target.value)}
                  placeholder="Digite sua própria senha"
                  className="w-full bg-slate-950 border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSignProfessorRemessa(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={signProfSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                <KeyRound className="w-4 h-4" />
                <span>{signProfSubmitting ? 'Validando...' : 'Confirmar Assinatura e Retirar'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL DE CONFIRMAÇÃO DE RECEBIMENTO DE DEVOLUÇÃO (MEAF LOGADO)    */}
      {/* ================================================================= */}
      {confirmMeafReturnRemessa && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmMeafReturnSignature}
            className="bg-slate-900 border border-emerald-500/50 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                  Recebimento de Devolução — Unidade MEAF
                </span>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">
                  Confirmar Recebimento {confirmMeafReturnRemessa.protocolo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmMeafReturnRemessa(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
              <p>
                <span className="text-slate-400">Devolvido por:</span>{' '}
                <strong className="text-slate-100">
                  {confirmMeafReturnRemessa.devolvidoPorNome || confirmMeafReturnRemessa.professorNome}
                </strong>
              </p>
              <p>
                <span className="text-slate-400">Turma / Aula:</span>{' '}
                <strong className="text-slate-100">
                  Turma {formatCftpTurmaDisplay(confirmMeafReturnRemessa.turmaCodigo, confirmMeafReturnRemessa.cursoId)} • Aula {confirmMeafReturnRemessa.numeroAula}
                </strong>
              </p>
              {Number(confirmMeafReturnRemessa.tirosAcumuladosLinha || 0) > 0 && (
                <p>
                  <span className="text-slate-400">Disparos acumulados:</span>{' '}
                  <strong className="font-mono text-amber-300">
                    +{confirmMeafReturnRemessa.tirosAcumuladosLinha} tiros/arma
                  </strong>
                </p>
              )}
              {(confirmMeafReturnRemessa.municoes || []).some((m) => Number(m.quantidadeSobraDevolvida || 0) > 0) && (
                <p>
                  <span className="text-slate-400">Sobra de munições → Provisório CFTP:</span>{' '}
                  <strong className="font-mono text-emerald-300">
                    {(confirmMeafReturnRemessa.municoes || [])
                      .filter((m) => Number(m.quantidadeSobraDevolvida || 0) > 0)
                      .map((m) => `${m.quantidadeSobraDevolvida} un. (${m.calibreNome})`)
                      .join(', ')}
                  </strong>
                </p>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-emerald-400 font-bold mb-1">
                Sua Senha ({currentUser.name} — MEAF) *
              </label>
              <input
                type="password"
                required
                autoFocus
                value={confirmMeafReturnPassword}
                onChange={(e) => setConfirmMeafReturnPassword(e.target.value)}
                placeholder="Digite sua própria senha MEAF"
                className="w-full bg-slate-950 border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmMeafReturnRemessa(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={confirmMeafReturnSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                <KeyRound className="w-4 h-4" />
                <span>{confirmMeafReturnSubmitting ? 'Confirmando...' : 'Assinar e Confirmar Recebimento'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: AÇÃO DIRETA DO SETOR MEAF (RECEBER / DEVOLVER / TRANSFERIR) */}
      {/* ================================================================= */}
      {meafDirectRemessa && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitMeafDirectAction}
            className="bg-slate-900 border border-amber-500/50 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-amber-400 font-bold">
                  Ação Direta do Setor MEAF (Sem Necessidade de Emissão pelo Professor)
                </span>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">
                  {meafDirectAction === 'RECEBER'
                    ? 'Receber Materiais / Armas / Munições'
                    : meafDirectAction === 'DEVOLVER'
                      ? 'Devolver ao Cofre MEAF'
                      : 'Transferir para Outro Professor / Aula'}{' '}
                  — {meafDirectRemessa.protocolo}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Turma {formatCftpTurmaDisplay(meafDirectRemessa.turmaCodigo, meafDirectRemessa.cursoId)} • Aula {meafDirectRemessa.numeroAula} • Prof. atual:{' '}
                  <strong className="text-slate-200">{meafDirectRemessa.professorNome}</strong>
                </p>
              </div>
              <button
                type="button"
                disabled={meafDirectSubmitting}
                onClick={() => setMeafDirectRemessa(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Alternar tipo de ação */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  ['RECEBER', 'Receber', 'bg-emerald-600/20 border-emerald-500 text-emerald-200'],
                  ['DEVOLVER', 'Devolver', 'bg-cyan-600/20 border-cyan-500 text-cyan-200'],
                  ['TRANSFERIR', 'Transferir', 'bg-indigo-600/20 border-indigo-500 text-indigo-200']
                ] as const
              ).map(([val, label, activeCls]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => openMeafDirectAction(meafDirectRemessa, val)}
                  className={`py-2 px-3 rounded-xl border font-bold transition ${
                    meafDirectAction === val
                      ? activeCls
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Campos de destino para TRANSFERIR */}
            {meafDirectAction === 'TRANSFERIR' && (
              <div className="bg-slate-950/80 border border-indigo-500/35 rounded-xl p-3.5 space-y-3 text-xs">
                <p className="text-[11px] font-bold text-indigo-300 uppercase">
                  Destino da Transferência
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Professor Destinatário *
                    </label>
                    <select
                      required
                      value={meafDirectTargetProfId}
                      onChange={(e) => setMeafDirectTargetProfId(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    >
                      <option value="">Selecione o professor...</option>
                      {sortedUsersForProfessor.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Data da Aula
                    </label>
                    <input
                      type="date"
                      value={meafDirectTargetData}
                      onChange={(e) => setMeafDirectTargetData(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Horário
                    </label>
                    <select
                      value={meafDirectTargetSlotId}
                      onChange={(e) => setMeafDirectTargetSlotId(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    >
                      {CFTP_SLOT_DEFINITIONS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.start}–{s.end})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Turma
                    </label>
                    <input
                      type="text"
                      value={meafDirectTargetTurma}
                      onChange={(e) => setMeafDirectTargetTurma(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Número da Aula
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={meafDirectTargetAula}
                      onChange={(e) => setMeafDirectTargetAula(Math.max(1, Math.trunc(Number(e.target.value || 1))))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Sala / Local
                    </label>
                    <input
                      type="text"
                      value={meafDirectTargetSala}
                      onChange={(e) => setMeafDirectTargetSala(e.target.value)}
                      placeholder="Ex.: Estande 1 / Sala 04"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Local de Entrega
                    </label>
                    <select
                      value={meafDirectTargetLocal}
                      onChange={(e) => setMeafDirectTargetLocal(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
                    >
                      <option value="SETOR_MEAF">Setor MEAF</option>
                      <option value="COFRE_ESTANDE">Cofre do Estande</option>
                      <option value="EM_MAOS">Em Mãos</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Tiros acumulados nas armas (opcional) */}
            {(meafDirectRemessa.caixas || []).some((c) => !c.devolvida) && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-300 font-semibold">
                    Tiros realizados por arma nesta aula (opcional):
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={meafDirectTiros}
                    onChange={(e) => setMeafDirectTiros(Math.max(0, Math.trunc(Number(e.target.value || 0))))}
                    className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-right font-mono font-bold text-amber-300"
                  />
                </div>
              </div>
            )}

            {/* Sobras / Quantidades de munições */}
            {(meafDirectRemessa.municoes || []).length > 0 && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs space-y-2">
                <p className="font-bold text-emerald-400">
                  {meafDirectAction === 'TRANSFERIR'
                    ? 'Munições a Transferir'
                    : 'Sobra de Munições a Receber (entra em Provisório CFTP)'}
                </p>
                {(meafDirectRemessa.municoes || []).map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-slate-100">{m.calibreNome}</span>
                      <span className="text-slate-400 ml-2 font-mono">
                        Enviada: {m.quantidadeEnviada} un.
                      </span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={m.quantidadeEnviada}
                      value={meafDirectSobras[m.id] ?? 0}
                      onChange={(e) =>
                        setMeafDirectSobras((prev) => ({
                          ...prev,
                          [m.id]: Math.max(
                            0,
                            Math.min(m.quantidadeEnviada, Math.trunc(Number(e.target.value || 0)))
                          )
                        }))
                      }
                      className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-right font-mono font-bold text-emerald-300"
                    />
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={meafDirectObs}
                onChange={(e) => setMeafDirectObs(e.target.value.slice(0, 400))}
                placeholder="Motivo ou observação da ação direta do setor MEAF..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-amber-400 font-bold mb-1">
                Sua Senha ({currentUser.name} — MEAF) *
              </label>
              <input
                type="password"
                required
                value={meafDirectPassword}
                onChange={(e) => setMeafDirectPassword(e.target.value)}
                placeholder="Digite sua senha MEAF para assinar a movimentação"
                className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={meafDirectSubmitting}
                onClick={() => setMeafDirectRemessa(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={meafDirectSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {meafDirectSubmitting
                    ? 'Processando...'
                    : meafDirectAction === 'RECEBER'
                      ? 'Confirmar Recebimento (MEAF)'
                      : meafDirectAction === 'DEVOLVER'
                        ? 'Confirmar Devolução ao Cofre'
                        : 'Confirmar Transferência'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL DE CONFIRMAÇÃO: EXCLUIR MOVIMENTAÇÃO                        */}
      {/* ================================================================= */}
      {deleteConfirmRemessa && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-red-500/50 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-red-400 font-bold">
                  Exclusão Permanente de Movimentação
                </span>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">
                  Excluir Movimentação {deleteConfirmRemessa.protocolo}?
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingRemessa}
                onClick={() => setDeleteConfirmRemessa(null)}
                className="p-1 text-slate-400 hover:text-white disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
              <p>
                <span className="text-slate-400">Curso / Turma:</span>{' '}
                <strong className="text-slate-100">
                  {deleteConfirmRemessa.cursoNome || deleteConfirmRemessa.tipoCurso} • Turma {formatCftpTurmaDisplay(deleteConfirmRemessa.turmaCodigo, deleteConfirmRemessa.cursoId)} (Aula {deleteConfirmRemessa.numeroAula})
                </strong>
              </p>
              <p>
                <span className="text-slate-400">Professor:</span>{' '}
                <strong className="text-slate-100">{deleteConfirmRemessa.professorNome}</strong>
              </p>
              <p>
                <span className="text-slate-400">Status atual:</span>{' '}
                <strong className="text-amber-300 font-mono">{deleteConfirmRemessa.status}</strong>
              </p>
            </div>

            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-[11px] text-red-200 leading-relaxed">
              {deleteConfirmRemessa.status === 'EM_AULA' ||
              deleteConfirmRemessa.status === 'AULA_INICIADA' ||
              deleteConfirmRemessa.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
                ? 'Esta movimentação possui itens ativos ou pendentes de retorno. Ao excluir, as caixas, armas e materiais vinculados retornarão automaticamente ao status "No Cofre" e as munições debitadas serão estornadas ao lote de origem.'
                : deleteConfirmRemessa.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
                  ? 'Ao excluir esta movimentação pendente, eventuais caixas reservadas serão liberadas novamente no cofre e o registro será removido.'
                  : 'Esta ação removerá permanentemente o registro desta movimentação do histórico de Gestão de Cursos.'}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingRemessa}
                onClick={() => setDeleteConfirmRemessa(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingRemessa}
                onClick={handleConfirmDeleteRemessa}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingRemessa ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL DE RECIBO                                                   */}
      {/* ================================================================= */}
      {receiptRemessa && (
        <ModalReciboGestaoCursos
          remessa={receiptRemessa}
          logoUrl={logoUrl}
          onClose={() => setReceiptRemessa(null)}
        />
      )}
    </div>
  );
};
