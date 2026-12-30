import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Info,
  Moon,
  Printer,
  RefreshCw,
  Shield,
  Sun,
  UserCheck,
  Users
} from 'lucide-react';
import {
  Department,
  EquipeUnidade,
  PlantaoEscalaConfig,
  Unit,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  canOrgNodeHavePlantao,
  canUserManagePlantaoEscala,
  getUnitDisplayName
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  PLANTAO_NEUTRAL_COMPETITOR_STYLE,
  PLANTAO_SHIFT_PERIOD_THEME,
  PlantaoPrintMonthItem,
  PlantaoShiftSlotInfo,
  formatDateBr,
  formatHolidayBadgeLabel,
  formatNightHoursFromMinutes,
  generatePlantaoTimelineCalendarMonth,
  getLunarPhaseInfo,
  getPlantaoTrackKey,
  getUserMonthlyStatuses,
  isCustomScaleDisplayName,
  printPlantaoEscala,
  sortPlantaoTrackVersions,
  splitFullNameForBoldScaleName
} from '../utils/plantaoSchedule';
import { LunarPhaseIcon } from './LunarPhaseIcon';
import {
  WeatherConditionIcon,
  usePlantaoWeatherForecast
} from './WeatherConditionIcon';
import {
  formatWeatherTooltipLine,
  getShiftWeatherCondition
} from '../utils/plantaoWeather';
import { ModalFeriasAfastamentoUsuario } from './ModalFeriasAfastamentoUsuario';
import {
  ModalImprimirEscala,
  PrintEscalaOptions,
  enumerateYearMonths
} from './ModalImprimirEscala';

interface ModuloEscalaProps {
  currentUser: User;
  users: User[];
  units: Unit[];
  departments: Department[];
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];
const MONTH_SHORT_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

interface ResolvedUserScaleItem {
  id: string;
  config: PlantaoEscalaConfig;
  versions: PlantaoEscalaConfig[];
  unit: Unit | null;
  department: Department | null;
  isVirtualFallback?: boolean;
}

export const ModuloEscala: React.FC<ModuloEscalaProps> = ({
  currentUser,
  users,
  units,
  departments
}) => {
  const [savedEscalas, setSavedEscalas] = useState<PlantaoEscalaConfig[]>([]);
  const [feriasList, setFeriasList] = useState<UsuarioFerias[]>([]);
  const [afastamentosList, setAfastamentosList] = useState<UsuarioAfastamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedScaleId, setSelectedScaleId] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'TODOS' | 'MINHA_EQUIPE'>('TODOS');
  const [selectedManagerFilter, setSelectedManagerFilter] = useState<string>('TODOS');
  const [showMinhasFeriasModal, setShowMinhasFeriasModal] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Opens on current month (mês vigente)
  const nowRef = new Date();
  const [viewYear, setViewYear] = useState<number>(nowRef.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(nowRef.getMonth() + 1);
  const [monthYearPickerMode, setMonthYearPickerMode] = useState<'closed' | 'month' | 'year'>('closed');
  const [pickerYear, setPickerYear] = useState<number>(nowRef.getFullYear());
  const pickerContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (monthYearPickerMode === 'closed') return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        pickerContainerRef.current &&
        !pickerContainerRef.current.contains(event.target as Node)
      ) {
        setMonthYearPickerMode('closed');
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMonthYearPickerMode('closed');
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [monthYearPickerMode]);

  const [allEquipes, setAllEquipes] = useState<EquipeUnidade[]>(() => storage.getEquipesUnidade());
  const allUnits = useMemo(() => {
    const map = new Map<string, Unit>();
    for (const u of storage.getAllUnits()) map.set(u.id, u);
    for (const u of units) map.set(u.id, u);
    return Array.from(map.values());
  }, [units]);

  const allDepartments = useMemo(() => {
    const map = new Map<string, Department>();
    for (const d of storage.getAllDepartments()) map.set(d.id, d);
    for (const d of departments) map.set(d.id, d);
    return Array.from(map.values());
  }, [departments]);

  const allUsersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of storage.getAllUsersForLookup()) map.set(u.id, u);
    for (const u of storage.getAllUsers()) map.set(u.id, u);
    for (const u of users) map.set(u.id, u);
    map.set(currentUser.id, currentUser);
    return map;
  }, [users, currentUser]);

  const loadEscalas = async () => {
    setLoading(true);
    try {
      const [list, freshEquipes] = await Promise.all([
        storage.getPlantaoEscalas(),
        fetch('/api/equipes-unidade')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      ]);
      setSavedEscalas(list);
      if (Array.isArray(freshEquipes)) {
        setAllEquipes(freshEquipes);
      } else {
        setAllEquipes(storage.getEquipesUnidade());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEscalas();
  }, [currentUser.id]);

  const effectiveRole = currentUser.activeRole || currentUser.role;
  const allUserRoles = useMemo(
    () => [effectiveRole, currentUser.role, ...(currentUser.roles || [])].filter(Boolean) as string[],
    [effectiveRole, currentUser.role, currentUser.roles]
  );
  const isGeral = allUserRoles.includes('Geral');
  const isAdmin = allUserRoles.includes('Administrador') || allUserRoles.includes('Administrativo');
  const isArmeiro = allUserRoles.includes('Armeiro');
  const isDeptScopedManager =
    !isGeral &&
    (isAdmin || (isArmeiro && currentUser.managementScope === 'department'));
  const canViewManagerScales = useMemo(
    () => canUserManagePlantaoEscala(currentUser),
    [currentUser]
  );

  // Identify every continuous scale track visible to currentUser (own participation + management scope)
  const userScales = useMemo<ResolvedUserScaleItem[]>(() => {
    const uid = currentUser.id;
    const groupedByTrack = new Map<string, PlantaoEscalaConfig[]>();
    const participatedTrackKeys = new Set<string>();

    const isUserInEquipe = (eq: EquipeUnidade): boolean => {
      if (eq.substitutoUserId && eq.substitutoUserId === uid) return true;
      if (eq.chefeEquipeId === uid || eq.segundoChefeEquipeId === uid) return true;
      if ((eq.membros || []).some((m) => m.userId === uid)) return true;
      if ((eq.subequipes || []).some((sub) => (sub.membroUserIds || []).includes(uid))) return true;
      return false;
    };

    const canManageUnitScale = (unitId?: string | null, deptId?: string | null): boolean => {
      if (!canViewManagerScales) return false;
      if (isGeral) return true;
      if (unitId && currentUser.unitId && unitId === currentUser.unitId) return true;
      if (isDeptScopedManager && currentUser.departmentId) {
        if (deptId && deptId === currentUser.departmentId) return true;
        const unitObj = unitId ? allUnits.find((u) => u.id === unitId) : undefined;
        if (unitObj && unitObj.departmentId === currentUser.departmentId) return true;
      }
      return false;
    };

    for (const esc of savedEscalas) {
      const unitEqs = allEquipes.filter((eq) => eq.unitId === esc.unitId && eq.concorreEscala);
      let participates = false;
      if (
        (esc.substitutoUserId && esc.substitutoUserId === uid) ||
        esc.competidorInicioId === uid ||
        (Array.isArray(esc.ordemCompetidores) && esc.ordemCompetidores.includes(uid)) ||
        (Array.isArray(esc.gruposLivres) && esc.gruposLivres.some((g) => (g.userIds || []).includes(uid)))
      ) {
        participates = true;
      } else if (esc.tipoEscala === 'ESCALA_INDIVIDUAL') {
        const eq = unitEqs.find((e) => e.id === esc.equipeUnicaId);
        if (eq && isUserInEquipe(eq)) participates = true;
      } else {
        const multiEqs = unitEqs.filter((e) => (e.escalaTipo || 'ESCALA_EQUIPES') === 'ESCALA_EQUIPES');
        if (multiEqs.some((e) => isUserInEquipe(e))) participates = true;
      }

      const managerAllowed = canManageUnitScale(esc.unitId, esc.departmentId);

      if (participates || managerAllowed) {
        const trackKey = getPlantaoTrackKey(esc);
        if (participates) participatedTrackKeys.add(trackKey);
        const list = groupedByTrack.get(trackKey) || [];
        list.push(esc);
        groupedByTrack.set(trackKey, list);
      }
    }

    const items: ResolvedUserScaleItem[] = [];
    for (const [trackKey, list] of groupedByTrack.entries()) {
      const sorted = sortPlantaoTrackVersions(list);
      const latest = sorted[sorted.length - 1];
      const unitObj = allUnits.find((u) => u.id === latest.unitId) || null;
      const deptObj = unitObj
        ? allDepartments.find((d) => d.id === unitObj.departmentId) || null
        : null;
      items.push({
        id: trackKey,
        config: latest,
        versions: sorted,
        unit: unitObj,
        department: deptObj
      });
    }

    // Fallback for teams marked concorreEscala === true that haven't saved a PLANTAO_ESCALAS yet
    const visibleCompetingEquipes = allEquipes.filter((eq) => {
      if (!eq.concorreEscala) return false;
      if (isUserInEquipe(eq)) return true;
      if (!canManageUnitScale(eq.unitId, eq.departmentId)) return false;
      const unitObj = allUnits.find((u) => u.id === eq.unitId);
      return canOrgNodeHavePlantao(unitObj);
    });
    const firstOfMonthIso = `${nowRef.getFullYear()}-${String(nowRef.getMonth() + 1).padStart(2, '0')}-01`;

    for (const eq of visibleCompetingEquipes) {
      const mode = eq.escalaTipo === 'ESCALA_INDIVIDUAL' ? 'ESCALA_INDIVIDUAL' : 'ESCALA_EQUIPES';
      const trackKey = getPlantaoTrackKey({
        unitId: eq.unitId,
        tipoEscala: mode,
        equipeUnicaId: mode === 'ESCALA_INDIVIDUAL' ? eq.id : null
      });
      if (groupedByTrack.has(trackKey)) continue;
      groupedByTrack.set(trackKey, []);
      if (isUserInEquipe(eq)) participatedTrackKeys.add(`virtual-${trackKey}`);

      const unitObj = allUnits.find((u) => u.id === eq.unitId) || null;
      const deptObj = unitObj
        ? allDepartments.find((d) => d.id === unitObj.departmentId) || null
        : null;
      const virtualCfg: PlantaoEscalaConfig = {
        id: `virtual-${trackKey}`,
        unitId: eq.unitId,
        departmentId: eq.departmentId,
        nome:
          mode === 'ESCALA_INDIVIDUAL'
            ? `Escala ${eq.nome}`
            : `Escala de Plantão — ${unitObj?.name || 'Unidade'}`,
        tipoEscala: mode,
        equipeUnicaId: mode === 'ESCALA_INDIVIDUAL' ? eq.id : null,
        substitutoUserId: eq.substitutoUserId || null,
        dataInicio: firstOfMonthIso,
        horaInicioDiurno: '07:00',
        horaInicioNoturno: '19:00',
        competidorInicioId: mode === 'ESCALA_INDIVIDUAL' ? '' : eq.id,
        ordemCompetidores: []
      };

      items.push({
        id: `virtual-${trackKey}`,
        isVirtualFallback: true,
        unit: unitObj,
        department: deptObj,
        config: virtualCfg,
        versions: [virtualCfg]
      });
    }

    items.sort((a, b) => {
      const aPart = participatedTrackKeys.has(a.id) ? 0 : 1;
      const bPart = participatedTrackKeys.has(b.id) ? 0 : 1;
      if (aPart !== bPart) return aPart - bPart;
      const aOwnUnit = a.config.unitId === currentUser.unitId ? 0 : 1;
      const bOwnUnit = b.config.unitId === currentUser.unitId ? 0 : 1;
      if (aOwnUnit !== bOwnUnit) return aOwnUnit - bOwnUnit;
      const aUnitLabel = a.unit ? getUnitDisplayName(a.unit) : '';
      const bUnitLabel = b.unit ? getUnitDisplayName(b.unit) : '';
      const uCmp = aUnitLabel.localeCompare(bUnitLabel, 'pt-BR');
      if (uCmp !== 0) return uCmp;
      return (a.config.nome || '').localeCompare(b.config.nome || '', 'pt-BR');
    });

    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    savedEscalas,
    allEquipes,
    allUnits,
    allDepartments,
    currentUser.id,
    currentUser.unitId,
    currentUser.departmentId,
    canViewManagerScales,
    isGeral,
    isDeptScopedManager
  ]);

  // Select first available scale automatically
  useEffect(() => {
    if (userScales.length === 0) {
      setSelectedScaleId('');
      return;
    }
    if (!selectedScaleId || !userScales.some((s) => s.id === selectedScaleId)) {
      setSelectedScaleId(userScales[0].id);
    }
  }, [userScales, selectedScaleId]);

  const activeScale = useMemo(
    () => userScales.find((s) => s.id === selectedScaleId) || userScales[0] || null,
    [userScales, selectedScaleId]
  );

  const weatherDataset = usePlantaoWeatherForecast(
    activeScale?.unit?.cidade || activeScale?.department?.cidade
  );

  const loadAbsencesForActiveUnit = async (unitId?: string) => {
    if (!unitId) {
      setFeriasList([]);
      setAfastamentosList([]);
      return;
    }
    const [fList, aList] = await Promise.all([
      storage.getUsuariosFerias({ unitId }),
      storage.getUsuariosAfastamentos({ unitId })
    ]);
    setFeriasList(fList);
    setAfastamentosList(aList);
  };

  useEffect(() => {
    loadAbsencesForActiveUnit(activeScale?.config.unitId);
  }, [activeScale?.config.unitId]);

  const unitEquipes = useMemo(() => {
    if (!activeScale) return [];
    return allEquipes
      .filter((eq) => eq.unitId === activeScale.config.unitId)
      .sort((a, b) => {
        const oa = Number(a.ordemExibicao ?? 0);
        const ob = Number(b.ordemExibicao ?? 0);
        if (oa !== ob) return oa - ob;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [allEquipes, activeScale]);

  const timelineResult = useMemo(() => {
    if (!activeScale) return null;
    const isPat = Boolean(activeScale.unit?.possuiPlantao && activeScale.unit?.tipoPlantao === 'PATRIMONIAL');
    return generatePlantaoTimelineCalendarMonth({
      versions: activeScale.versions,
      year: viewYear,
      month: viewMonth,
      equipes: unitEquipes,
      allUsersById,
      feriasList,
      afastamentosList,
      isPatrimonial: isPat,
      holidayLocation: activeScale.unit
        ? { estado: activeScale.unit.estado, cidade: activeScale.unit.cidade }
        : undefined
    });
  }, [activeScale, viewYear, viewMonth, unitEquipes, allUsersById, feriasList, afastamentosList]);

  const competitors = timelineResult?.competitors || [];
  const substituteCompetitor = timelineResult?.substituteCompetitor || null;
  const activeVersionForMonth = timelineResult?.primaryVersion || activeScale?.config || null;
  const schedule = timelineResult && competitors.length > 0 ? timelineResult.schedule : null;

  const effectiveStartCompId = useMemo(() => {
    if (!activeVersionForMonth || competitors.length === 0) return '';
    const saved = activeVersionForMonth.competidorInicioId;
    if (saved && competitors.some((c) => c.id === saved)) return saved;
    return competitors[0].id;
  }, [activeVersionForMonth, competitors]);

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpCurrentMonth = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth() + 1);
  };

  const allTableCompetitors = useMemo(
    () => (substituteCompetitor ? [...competitors, substituteCompetitor] : competitors),
    [competitors, substituteCompetitor]
  );

  const isTeamScale =
    (activeVersionForMonth?.tipoEscala || activeScale?.config.tipoEscala) === 'ESCALA_EQUIPES';

  // Manager filter dropdown options: teams (ESCALA_EQUIPES) or shift users (ESCALA_INDIVIDUAL)
  const managerFilterOptions = useMemo(() => {
    if (!canViewManagerScales) return [] as Array<{ value: string; label: string }>;
    if (isTeamScale) {
      return allTableCompetitors.map((c) => ({
        value: `COMP:${c.id}`,
        label: `${c.nome}${c.abreviacao && c.abreviacao !== c.nome ? ` (${c.abreviacao})` : ''}${c.isSubstitute ? ' — 6º Substituto' : ''}`
      }));
    }
    const byUserId = new Map<string, { userId: string; name: string; extra?: string }>();
    for (const c of allTableCompetitors) {
      if (c.membros && c.membros.length > 0) {
        for (const m of c.membros) {
          if (!byUserId.has(m.userId)) {
            byUserId.set(m.userId, {
              userId: m.userId,
              name: m.name,
              extra: c.isSubstitute ? '6º Substituto' : c.isBinomio ? c.abreviacao : undefined
            });
          }
        }
      } else if (!byUserId.has(c.id)) {
        byUserId.set(c.id, {
          userId: c.id,
          name: c.nome,
          extra: c.isSubstitute ? '6º Substituto' : undefined
        });
      }
    }
    return Array.from(byUserId.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map((u) => ({
        value: `USER:${u.userId}`,
        label: u.extra ? `${u.name} (${u.extra})` : u.name
      }));
  }, [canViewManagerScales, isTeamScale, allTableCompetitors]);

  // Reset manager filter when switching scales or if selected option no longer exists
  useEffect(() => {
    setSelectedManagerFilter('TODOS');
  }, [activeScale?.id]);

  useEffect(() => {
    if (
      selectedManagerFilter !== 'TODOS' &&
      !managerFilterOptions.some((opt) => opt.value === selectedManagerFilter)
    ) {
      setSelectedManagerFilter('TODOS');
    }
  }, [selectedManagerFilter, managerFilterOptions]);

  const myCompetitors = useMemo(
    () =>
      allTableCompetitors.filter((c) =>
        c.membros.some((m) => m.userId === currentUser.id)
      ),
    [allTableCompetitors, currentUser.id]
  );

  const myCompetitorIds = useMemo(
    () => new Set(myCompetitors.map((c) => c.id)),
    [myCompetitors]
  );

  useEffect(() => {
    if (myCompetitors.length === 0 && filterMode === 'MINHA_EQUIPE') {
      setFilterMode('TODOS');
    }
  }, [myCompetitors.length, filterMode]);

  const myTeamDisplayLabel = useMemo(() => {
    if (myCompetitors.length === 0) return isTeamScale ? 'Minha Equipe' : 'Meus Plantões';
    return myCompetitors.map((c) => c.nome).join(' / ');
  }, [myCompetitors, isTeamScale]);

  const myTeamShortBadge = useMemo(() => {
    if (myCompetitors.length === 0) return '';
    return myCompetitors.map((c) => c.abreviacao).join('/');
  }, [myCompetitors]);

  const activeFilterCompetitorIds = useMemo<Set<string> | null>(() => {
    if (canViewManagerScales && selectedManagerFilter !== 'TODOS') {
      if (selectedManagerFilter.startsWith('COMP:')) {
        const compId = selectedManagerFilter.slice(5);
        return new Set([compId]);
      }
      if (selectedManagerFilter.startsWith('USER:')) {
        const uid = selectedManagerFilter.slice(5);
        const matchingIds = allTableCompetitors
          .filter((c) => c.id === uid || c.membros.some((m) => m.userId === uid))
          .map((c) => c.id);
        return new Set(matchingIds.length > 0 ? matchingIds : [uid]);
      }
    }
    if (filterMode === 'MINHA_EQUIPE' && myCompetitorIds.size > 0) {
      return myCompetitorIds;
    }
    return null;
  }, [canViewManagerScales, selectedManagerFilter, allTableCompetitors, filterMode, myCompetitorIds]);

  const activeFilterUserId = useMemo<string | null>(() => {
    if (canViewManagerScales && selectedManagerFilter.startsWith('USER:')) {
      return selectedManagerFilter.slice(5);
    }
    if (!canViewManagerScales && filterMode === 'MINHA_EQUIPE') {
      return currentUser.id;
    }
    if (canViewManagerScales && selectedManagerFilter === 'TODOS' && filterMode === 'MINHA_EQUIPE') {
      return currentUser.id;
    }
    return null;
  }, [canViewManagerScales, selectedManagerFilter, filterMode, currentUser.id]);

  const isAnyFilterActive = activeFilterCompetitorIds !== null && activeFilterCompetitorIds.size > 0;

  const activeFilterDisplayLabel = useMemo(() => {
    if (canViewManagerScales && selectedManagerFilter !== 'TODOS') {
      const opt = managerFilterOptions.find((o) => o.value === selectedManagerFilter);
      return opt?.label || '';
    }
    if (filterMode === 'MINHA_EQUIPE' && myCompetitors.length > 0) {
      return myTeamDisplayLabel;
    }
    return '';
  }, [canViewManagerScales, selectedManagerFilter, managerFilterOptions, filterMode, myCompetitors.length, myTeamDisplayLabel]);

  const summaryStats = useMemo(() => {
    let diurnos = 0;
    let noturnos = 0;
    let totalPlantoes = 0;
    let totalHoras = 0;
    let horasNoturnasMinutos = 0;
    if (!schedule) return { diurnos, noturnos, totalPlantoes, totalHoras, horasNoturnasMinutos };
    const targetIds = isAnyFilterActive
      ? Array.from(activeFilterCompetitorIds!)
      : myCompetitors.map((c) => c.id);
    for (const cid of targetIds) {
      const st = schedule.statsByCompetitorId.get(cid);
      if (st) {
        diurnos += st.diurnos;
        noturnos += st.noturnos;
        totalPlantoes += st.totalPlantoes;
        totalHoras += st.totalHoras;
        horasNoturnasMinutos += st.horasNoturnasMinutos || 0;
      }
    }
    return { diurnos, noturnos, totalPlantoes, totalHoras, horasNoturnasMinutos };
  }, [schedule, isAnyFilterActive, activeFilterCompetitorIds, myCompetitors]);

  const isSlotMine = (slot: PlantaoShiftSlotInfo): boolean => {
    if (slot.competitor) {
      if (myCompetitorIds.has(slot.competitor.id)) return true;
      if (slot.competitor.membros.some((m) => m.userId === currentUser.id)) return true;
    }
    return false;
  };

  const isSlotMatchingActiveFilter = (slot: PlantaoShiftSlotInfo): boolean => {
    if (!isAnyFilterActive || !activeFilterCompetitorIds) return true;
    if (slot.competitor) {
      if (activeFilterCompetitorIds.has(slot.competitor.id)) return true;
      if (activeFilterUserId && slot.competitor.membros.some((m) => m.userId === activeFilterUserId)) {
        return true;
      }
    }
    if (slot.replacedCompetitor) {
      if (activeFilterCompetitorIds.has(slot.replacedCompetitor.id)) return true;
      if (
        activeFilterUserId &&
        slot.replacedCompetitor.membros.some((m) => m.userId === activeFilterUserId)
      ) {
        return true;
      }
    }
    return false;
  };

  const displayedTableCompetitors = useMemo(() => {
    if (isAnyFilterActive && activeFilterCompetitorIds) {
      return allTableCompetitors.filter((c) => activeFilterCompetitorIds.has(c.id));
    }
    return allTableCompetitors;
  }, [isAnyFilterActive, activeFilterCompetitorIds, allTableCompetitors]);

  const filterLabelForPrint = isAnyFilterActive
    ? canViewManagerScales && selectedManagerFilter !== 'TODOS'
      ? `${isTeamScale ? 'Equipe' : 'Plantonista'}: ${activeFilterDisplayLabel}`
      : `Apenas ${isTeamScale ? 'Minha Equipe' : 'Meus Plantões'} (${myTeamDisplayLabel})`
    : undefined;

  const handlePrint = () => {
    if (!activeScale || !schedule) return;
    setShowPrintModal(true);
  };

  const handleConfirmPrint = (options: PrintEscalaOptions) => {
    if (!activeScale || !schedule) return;
    const isPat = Boolean(
      activeScale.unit?.possuiPlantao && activeScale.unit?.tipoPlantao === 'PATRIMONIAL'
    );
    const holidayLocation = activeScale.unit
      ? { estado: activeScale.unit.estado, cidade: activeScale.unit.cidade }
      : undefined;

    const yearMonths = enumerateYearMonths(
      options.startYear,
      options.startMonth,
      options.endYear,
      options.endMonth
    );

    const monthsToPrint: PlantaoPrintMonthItem[] = yearMonths.map(({ year, month }) => {
      const res = generatePlantaoTimelineCalendarMonth({
        versions: activeScale.versions,
        year,
        month,
        equipes: unitEquipes,
        allUsersById,
        feriasList,
        afastamentosList,
        isPatrimonial: isPat,
        holidayLocation
      });
      const mCfg = res.primaryVersion || activeScale.config;
      const mComps = res.competitors;
      const startId =
        mCfg.competidorInicioId && mComps.some((c) => c.id === mCfg.competidorInicioId)
          ? mCfg.competidorInicioId
          : mComps[0]?.id || '';
      const startComp = mComps.find((c) => c.id === startId);
      return {
        titulo: mCfg.nome || 'Escala de Plantões',
        dataInicio: mCfg.dataInicio,
        horaDiurno: mCfg.horaInicioDiurno || '07:00',
        horaNoturno: mCfg.horaInicioNoturno || '19:00',
        competidorInicioLabel: startComp ? `${startComp.nome} (${startComp.abreviacao})` : '—',
        schedule: res.schedule,
        competitors: mComps
      };
    });

    const firstItem = monthsToPrint[0];
    if (!firstItem) return;

    const cfg = activeVersionForMonth || activeScale.config;
    const activeIndTeam =
      cfg.tipoEscala === 'ESCALA_INDIVIDUAL'
        ? unitEquipes.find((eq) => eq.id === cfg.equipeUnicaId)
        : null;
    const tipoLabel =
      cfg.tipoEscala === 'ESCALA_EQUIPES'
        ? 'Escala de Equipes'
        : `Escala da Equipe Atual (${activeIndTeam?.nome || 'Individual'})`;

    printPlantaoEscala({
      titulo: firstItem.titulo,
      unidadeNome: activeScale.unit ? getUnitDisplayName(activeScale.unit) : 'Unidade',
      departamentoNome: activeScale.department?.name,
      tipoEscalaLabel: tipoLabel,
      dataInicio: firstItem.dataInicio,
      horaDiurno: firstItem.horaDiurno,
      horaNoturno: firstItem.horaNoturno,
      competidorInicioLabel: firstItem.competidorInicioLabel,
      schedule: firstItem.schedule,
      competitors: firstItem.competitors,
      months: monthsToPrint,
      incluirComponentes: options.incluirComponentes,
      feriasList,
      afastamentosList,
      geradoPorNome: currentUser.name,
      filterByCompetitorIds: isAnyFilterActive ? Array.from(activeFilterCompetitorIds!) : undefined,
      filterLabel: filterLabelForPrint,
      weatherDataset
    });
  };

  const renderShiftPrefix = (prefix: 'D' | 'N', dateStr?: string) => {
    const weatherCond = getShiftWeatherCondition(weatherDataset, dateStr, prefix);
    return (
      <span className="inline-flex items-center gap-1 text-[9px] font-mono opacity-95 shrink-0">
        {prefix === 'D' ? (
          <Sun className="w-3 h-3 text-amber-300 shrink-0" />
        ) : (
          <LunarPhaseIcon dateStr={dateStr} className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
        )}
        {weatherCond && (
          <WeatherConditionIcon
            condition={weatherCond}
            period={prefix}
            className="w-3.5 h-3.5 shrink-0"
          />
        )}
        <span>{prefix}</span>
      </span>
    );
  };

  const renderShiftCell = (
    slot: PlantaoShiftSlotInfo,
    prefix: 'D' | 'N',
    horaStr: string,
    specialDayLabel?: string | null,
    dateStr?: string
  ) => {
    const mine = isSlotMine(slot);
    const lunarInfo = prefix === 'N' && dateStr ? getLunarPhaseInfo(dateStr) : null;
    const weatherCond = getShiftWeatherCondition(weatherDataset, dateStr, prefix);
    const weatherLine = formatWeatherTooltipLine(weatherCond, weatherDataset?.locationLabel);
    if (slot.competitor) {
      const periodTheme = PLANTAO_SHIFT_PERIOD_THEME[prefix];
      const tooltipParts = [
        `${prefix === 'D' ? 'Diurno' : 'Noturno'} (${horaStr}): ${slot.competitor.nome}`
      ];
      if (specialDayLabel) {
        tooltipParts.push(specialDayLabel);
      }
      if (lunarInfo) {
        tooltipParts.push(`Fase lunar: ${lunarInfo.label} (${lunarInfo.illuminationPct}%)`);
      }
      if (weatherLine) {
        tooltipParts.push(weatherLine);
      }
      if (slot.isSubstitution && slot.replacedCompetitor) {
        tooltipParts.push(`6º Substituto cobrindo: ${slot.replacedCompetitor.nome}`);
      }
      if (slot.vacationMemberNames.length > 0) {
        tooltipParts.push(`Em férias: ${slot.vacationMemberNames.join(', ')}`);
      }
      if (slot.afastadoVisibleMemberNames.length > 0) {
        tooltipParts.push(`Afastado(s): ${slot.afastadoVisibleMemberNames.join(', ')}`);
      }
      return (
        <div
          title={tooltipParts.join('\n')}
          className={`min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border text-[11px] ${periodTheme.bgClass} ${periodTheme.borderClass} ${periodTheme.textClass} ${
            mine ? 'ring-2 ring-sky-400/90' : ''
          }`}
        >
          {renderShiftPrefix(prefix, dateStr)}
          <span className="font-black truncate flex items-center gap-1">
            <span className="truncate">{slot.competitor.abreviacao}</span>
            {slot.isSubstitution && (
              <span className="px-1 rounded bg-sky-500/30 border border-sky-400/60 text-sky-100 text-[8px] font-black uppercase shrink-0">
                Subst.
              </span>
            )}
          </span>
        </div>
      );
    }

    const extraMetaTooltip = [
      lunarInfo ? `Fase lunar: ${lunarInfo.label} (${lunarInfo.illuminationPct}%)` : null,
      weatherLine
    ]
      .filter(Boolean)
      .join('\n') || undefined;

    if (slot.isVacationVacant && slot.replacedCompetitor) {
      return (
        <div
          title={extraMetaTooltip}
          className="min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-amber-500/50 bg-amber-500/10 text-[10px] text-amber-200"
        >
          {renderShiftPrefix(prefix, dateStr)}
          <span className="truncate font-semibold">{slot.replacedCompetitor.abreviacao} (Férias)</span>
        </div>
      );
    }

    if (slot.isAfastadoVacant && slot.replacedCompetitor && !slot.hiddenAfastado) {
      return (
        <div
          title={extraMetaTooltip}
          className="min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-rose-500/50 bg-rose-500/10 text-[10px] text-rose-200"
        >
          {renderShiftPrefix(prefix, dateStr)}
          <span className="truncate font-semibold">{slot.replacedCompetitor.abreviacao} (Afast.)</span>
        </div>
      );
    }

    return (
      <div
        title={extraMetaTooltip}
        className="min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-700 text-[10px] text-slate-500"
      >
        {renderShiftPrefix(prefix, dateStr)}
        <span>Vago</span>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-100">
                {myCompetitors.length > 0 ? 'Minha Escala de Plantões' : 'Escala de Plantões'}
              </h1>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                Regime 12x24 / 12x72
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {myCompetitors.length > 0
                ? 'Consulte o mês vigente, navegue por escalas anteriores ou confira a previsão dos meses futuros. Seus plantões aparecem destacados com borda azul.'
                : 'Consulte o mês vigente, navegue por escalas anteriores ou confira a previsão dos meses futuros das unidades disponíveis.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userScales.length > 1 && (
            <select
              value={activeScale?.id || ''}
              onChange={(e) => setSelectedScaleId(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 max-w-xs sm:max-w-sm"
            >
              {userScales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.unit ? `${getUnitDisplayName(s.unit)} — ` : ''}
                  {s.config.nome}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowMinhasFeriasModal(true)}
            className="bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5"
          >
            <Sun className="w-4 h-4 text-amber-400" />
            <span>Minhas Férias</span>
          </button>

          <button
            type="button"
            onClick={() => {
              loadEscalas();
              loadAbsencesForActiveUnit(activeScale?.config.unitId);
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Atualizar escala"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={!schedule}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl shadow transition flex items-center gap-1.5 disabled:opacity-40"
          >
            <Printer className="w-4 h-4" />
            <span>
              Imprimir ({schedule?.officialStatus.isOfficial ? 'Oficial' : 'Previsão'})
            </span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
          Carregando escala de plantões...
        </div>
      ) : !activeScale || !schedule ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <CalendarIcon className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-200">
            {canViewManagerScales
              ? 'Nenhuma escala de plantão configurada nas unidades disponíveis.'
              : 'Nenhuma escala ativa encontrada para o seu perfil.'}
          </p>
          <p className="text-xs text-slate-400">
            {canViewManagerScales
              ? 'Configure e salve a escala de plantão na Gerência de Plantões (módulo Usuários) para visualizá-la aqui.'
              : 'Assim que sua unidade configurar e salvar a escala de plantão das equipes, o calendário será exibido aqui.'}
          </p>
        </div>
      ) : (
        <>
          {/* Official vs. Previsão Banner */}
          <div
            className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
              schedule.officialStatus.isOfficial
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-100'
                : 'bg-amber-500/15 border-amber-500/50 text-amber-100'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {schedule.officialStatus.isOfficial ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                      schedule.officialStatus.isOfficial
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {schedule.officialStatus.badgeLabel}
                  </span>
                  <span className="text-xs font-bold">{schedule.officialStatus.titleLabel}</span>
                </div>
                <p className="text-[11px] opacity-90 mt-0.5">{schedule.officialStatus.notice}</p>
              </div>
            </div>
            <div className="text-[11px] text-right">
              <div className="font-bold text-slate-100">
                {activeVersionForMonth?.nome || activeScale.config.nome}
              </div>
              <div className="opacity-80">
                {activeScale.unit ? getUnitDisplayName(activeScale.unit) : ''}
              </div>
              {activeVersionForMonth?.dataInicio && !activeScale.isVirtualFallback && (
                <div className="text-[10px] font-mono opacity-80 mt-0.5">
                  Sequência mantida desde {formatDateBr(activeVersionForMonth.dataInicio)}
                </div>
              )}
            </div>
          </div>

          {activeScale.isVirtualFallback && (
            <div className="bg-cyan-500/10 border border-cyan-500/35 rounded-xl px-4 py-2.5 text-xs text-cyan-200 flex items-center gap-2">
              <Info className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                Pré-visualização automática: a Gerência de Plantões da sua unidade ainda não salvou a data oficial de início desta escala.
              </span>
            </div>
          )}

          {/* Filter Bar: Escala Completa vs. Filtro de Equipe/Plantonista (Gerentes) ou Apenas Minha Equipe */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mr-1">
                <Filter className="w-3.5 h-3.5 text-cyan-400" />
                <span>Visualização:</span>
              </span>
              <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode('TODOS');
                    setSelectedManagerFilter('TODOS');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                    !isAnyFilterActive
                      ? 'bg-cyan-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Todos os Plantões</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedManagerFilter('TODOS');
                    setFilterMode('MINHA_EQUIPE');
                  }}
                  disabled={myCompetitors.length === 0}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-40 ${
                    filterMode === 'MINHA_EQUIPE' && selectedManagerFilter === 'TODOS'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>
                    {isTeamScale ? 'Apenas Minha Equipe' : 'Apenas Meus Plantões'}
                    {myTeamShortBadge ? ` (${myTeamShortBadge})` : ''}
                  </span>
                </button>
              </div>

              {canViewManagerScales && managerFilterOptions.length > 0 && (
                <div className="flex items-center gap-2 ml-1">
                  <label className="text-[11px] font-bold text-slate-400 whitespace-nowrap">
                    {isTeamScale ? 'Equipe:' : 'Plantonista:'}
                  </label>
                  <select
                    value={selectedManagerFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedManagerFilter(val);
                      if (val !== 'TODOS') {
                        setFilterMode('TODOS');
                      }
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-amber-500 max-w-[260px]"
                  >
                    <option value="TODOS">
                      {isTeamScale ? 'Todas as Equipes' : 'Todos os Plantonistas'}
                    </option>
                    {managerFilterOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {(isAnyFilterActive || myCompetitors.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-slate-400">
                  {isAnyFilterActive
                    ? 'Exibindo somente:'
                    : isTeamScale
                    ? 'Sua equipe:'
                    : 'Seus plantões:'}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-bold">
                  {isAnyFilterActive ? activeFilterDisplayLabel : myTeamDisplayLabel}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono font-bold">
                  {summaryStats.totalPlantoes} plantões ({summaryStats.totalHoras}h) • {summaryStats.diurnos}D / {summaryStats.noturnos}N • {formatNightHoursFromMinutes(summaryStats.horasNoturnasMinutos)} noturnas (22h–05h)
                </span>
              </div>
            )}
          </div>

          {/* Calendar Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm">
            <div className="bg-slate-950/80 px-5 py-3.5 border-b border-slate-800 rounded-t-2xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                  title="Ver mês anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {/* Clickable Month & Year Calendar Picker */}
                <div className="relative" ref={pickerContainerRef}>
                  <div className="inline-flex items-center rounded-lg bg-slate-900 border border-slate-700 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setPickerYear(viewYear);
                        setMonthYearPickerMode((prev) => (prev === 'month' ? 'closed' : 'month'));
                      }}
                      className={`px-2.5 py-1 text-sm font-bold transition inline-flex items-center gap-1 ${
                        monthYearPickerMode === 'month'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-slate-100 hover:bg-slate-800 hover:text-amber-300'
                      }`}
                      title="Clique para selecionar o mês da escala"
                    >
                      <span>{MONTH_NAMES_PT[viewMonth - 1]}</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                    </button>
                    <span className="text-slate-600 text-xs select-none">/</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPickerYear(viewYear);
                        setMonthYearPickerMode((prev) => (prev === 'year' ? 'closed' : 'year'));
                      }}
                      className={`px-2.5 py-1 text-sm font-bold font-mono transition inline-flex items-center gap-1 ${
                        monthYearPickerMode === 'year'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-slate-100 hover:bg-slate-800 hover:text-amber-300'
                      }`}
                      title="Clique para selecionar o ano da escala"
                    >
                      <span>{viewYear}</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                    </button>
                  </div>

                  {monthYearPickerMode !== 'closed' && (
                    <div className="absolute left-0 top-full mt-2 w-72 bg-slate-950 border border-slate-700 rounded-2xl shadow-2xl p-3.5 z-40">
                      <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            setPickerYear((y) => (monthYearPickerMode === 'year' ? y - 12 : y - 1))
                          }
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                          title={monthYearPickerMode === 'year' ? 'Anos anteriores' : 'Ano anterior'}
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMonthYearPickerMode((m) => (m === 'month' ? 'year' : 'month'))
                          }
                          className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-black text-amber-300 font-mono transition"
                          title={
                            monthYearPickerMode === 'month'
                              ? 'Clique para escolher o ano'
                              : 'Voltar para meses'
                          }
                        >
                          {monthYearPickerMode === 'year'
                            ? `${pickerYear - 4} – ${pickerYear + 7}`
                            : pickerYear}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPickerYear((y) => (monthYearPickerMode === 'year' ? y + 12 : y + 1))
                          }
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                          title={monthYearPickerMode === 'year' ? 'Próximos anos' : 'Próximo ano'}
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>

                      {monthYearPickerMode === 'month' ? (
                        <div className="grid grid-cols-3 gap-1.5">
                          {MONTH_SHORT_PT.map((label, idx) => {
                            const mNum = idx + 1;
                            const isSelected = pickerYear === viewYear && mNum === viewMonth;
                            const isCurrent =
                              pickerYear === nowRef.getFullYear() &&
                              mNum === nowRef.getMonth() + 1;
                            return (
                              <button
                                key={label}
                                type="button"
                                onClick={() => {
                                  setViewYear(pickerYear);
                                  setViewMonth(mNum);
                                  setMonthYearPickerMode('closed');
                                }}
                                className={`py-2 px-2 rounded-xl text-xs font-bold transition border ${
                                  isSelected
                                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                                    : isCurrent
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                                    : 'bg-slate-900 text-slate-200 border-slate-800 hover:bg-slate-800 hover:border-slate-600'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-1.5">
                          {Array.from({ length: 12 }, (_, idx) => pickerYear - 4 + idx).map(
                            (yr) => {
                              const isSelected = yr === viewYear;
                              const isCurrent = yr === nowRef.getFullYear();
                              return (
                                <button
                                  key={yr}
                                  type="button"
                                  onClick={() => {
                                    setPickerYear(yr);
                                    setViewYear(yr);
                                    setMonthYearPickerMode('month');
                                  }}
                                  className={`py-2 px-2 rounded-xl text-xs font-bold font-mono transition border ${
                                    isSelected
                                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                                      : isCurrent
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                                      : 'bg-slate-900 text-slate-200 border-slate-800 hover:bg-slate-800 hover:border-slate-600'
                                  }`}
                                >
                                  {yr}
                                </button>
                              );
                            }
                          )}
                        </div>
                      )}

                      <div className="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            handleJumpCurrentMonth();
                            setMonthYearPickerMode('closed');
                          }}
                          className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 transition"
                        >
                          Mês Vigente
                        </button>
                        <button
                          type="button"
                          onClick={() => setMonthYearPickerMode('closed')}
                          className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 transition"
                        >
                          Fechar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                  title="Ver próximo mês / previsão futura"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleJumpCurrentMonth}
                  className="ml-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-bold text-emerald-300 transition"
                >
                  Mês Vigente
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                {myCompetitors.length > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rounded ring-2 ring-sky-400" />
                    <span>Seu Plantão</span>
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className={`inline-flex items-center justify-center w-4 h-4 rounded border ${PLANTAO_SHIFT_PERIOD_THEME.D.swatchClass}`}>
                    <Sun className="w-2.5 h-2.5 text-amber-300" />
                  </span>
                  <strong>D</strong> ({activeVersionForMonth?.horaInicioDiurno || '07:00'}–{activeVersionForMonth?.horaInicioNoturno || '19:00'})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`inline-flex items-center justify-center w-4 h-4 rounded border ${PLANTAO_SHIFT_PERIOD_THEME.N.swatchClass}`}>
                    <Moon className="w-2.5 h-2.5 text-emerald-300" />
                  </span>
                  <strong>N</strong> ({activeVersionForMonth?.horaInicioNoturno || '19:00'}–{activeVersionForMonth?.horaInicioDiurno || '07:00'})
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/45 text-indigo-300">
                    SÁBADO
                  </span>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-300">
                    DOMINGO
                  </span>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/50 text-red-300">
                    FERIADO
                  </span>
                </span>
                {weatherDataset && weatherDataset.maxDateStr && (
                  <span
                    title={`Previsão climática gratuita (${weatherDataset.locationLabel}) disponível até ${formatDateBr(weatherDataset.maxDateStr)}`}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-700/80 text-[10px] text-slate-300"
                  >
                    <WeatherConditionIcon
                      condition={{ kind: 'CLEAR', label: 'Sol claro', source: 'HOURLY', sourceLabel: '' }}
                      period="D"
                      className="w-3 h-3 shrink-0"
                    />
                    <WeatherConditionIcon
                      condition={{ kind: 'CLOUDY', label: 'Nublado', source: 'HOURLY', sourceLabel: '' }}
                      period="D"
                      className="w-3 h-3 shrink-0"
                    />
                    <WeatherConditionIcon
                      condition={{ kind: 'RAIN', label: 'Chuva', source: 'HOURLY', sourceLabel: '' }}
                      period="D"
                      className="w-3 h-3 shrink-0"
                    />
                    <span>
                      Clima ({weatherDataset.locationLabel}) até {formatDateBr(weatherDataset.maxDateStr)}
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-b-2xl">
              <div className="min-w-[720px]">
                <div className="grid grid-cols-7 bg-slate-950 border-b border-slate-800">
                  {WEEKDAY_SHORT.map((wd, i) => (
                    <div
                      key={wd}
                      className={`py-2 px-2 text-center text-[11px] font-bold uppercase tracking-wider ${
                        i === 0
                          ? 'text-rose-400'
                          : i === 6
                          ? 'text-indigo-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="divide-y divide-slate-800">
                  {schedule.weeks.map((week, wIdx) => (
                    <div key={wIdx} className="grid grid-cols-7 divide-x divide-slate-800">
                      {week.map((day) => {
                        const isSunday = day.dayOfWeek === 0;
                        const isSaturday = day.dayOfWeek === 6;
                        const isHoliday = Boolean(day.holidayName);
                        const specialDayLabel = isHoliday
                          ? `Feriado: ${day.holidayName}`
                          : isSunday
                          ? 'Domingo'
                          : isSaturday
                          ? 'Sábado'
                          : null;
                        const showDiurno = !isAnyFilterActive || isSlotMatchingActiveFilter(day.diurnoInfo);
                        const showNoturno = !isAnyFilterActive || isSlotMatchingActiveFilter(day.noturnoInfo);
                        const hasMyShift =
                          !day.isBeforeStart &&
                          (isSlotMine(day.diurnoInfo) || isSlotMine(day.noturnoInfo));
                        if (!day.isCurrentMonth) {
                          return (
                            <div
                              key={day.dateStr}
                              className="min-h-[96px] p-2 bg-slate-950/40 text-slate-700"
                            >
                              <div className="text-xs font-mono font-bold">{day.dayOfMonth}</div>
                            </div>
                          );
                        }
                        const dayCellAccentClass = isHoliday
                          ? 'border-t-[3px] border-t-red-500 bg-red-500/[0.08]'
                          : isSunday
                          ? 'border-t-[3px] border-t-rose-500/80 bg-rose-500/[0.06]'
                          : isSaturday
                          ? 'border-t-[3px] border-t-indigo-500/80 bg-indigo-500/[0.06]'
                          : hasMyShift
                          ? 'bg-sky-500/[0.08]'
                          : 'bg-slate-900';
                        const dayNumberClass = isHoliday
                          ? 'text-red-400'
                          : isSunday
                          ? 'text-rose-400'
                          : isSaturday
                          ? 'text-indigo-400'
                          : hasMyShift
                          ? 'text-sky-300'
                          : 'text-slate-200';
                        return (
                          <div
                            key={day.dateStr}
                            title={specialDayLabel || undefined}
                            className={`min-h-[104px] p-2 flex flex-col justify-between gap-1.5 transition ${dayCellAccentClass}`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className={`text-xs font-mono font-black ${dayNumberClass}`}>
                                {String(day.dayOfMonth).padStart(2, '0')}
                              </span>
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                {isHoliday && (
                                  <span
                                    title={`Feriado: ${day.holidayName}`}
                                    className="text-[8px] leading-tight font-black uppercase px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/50 text-red-300 text-right"
                                  >
                                    {formatHolidayBadgeLabel(day.holidayName, 13)}
                                  </span>
                                )}
                                {isSunday && (
                                  <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-300">
                                    DOMINGO
                                  </span>
                                )}
                                {isSaturday && (
                                  <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/45 text-indigo-300">
                                    SÁBADO
                                  </span>
                                )}
                                {hasMyShift && (
                                  <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200">
                                    Plantão
                                  </span>
                                )}
                              </div>
                            </div>

                            {day.isBeforeStart ? (
                              <div className="min-h-[56px] flex items-center justify-center text-[10px] text-slate-600 italic text-center">
                                Antes do início
                              </div>
                            ) : isAnyFilterActive && !showDiurno && !showNoturno ? (
                              <div className="min-h-[56px] flex items-center justify-center text-[10px] text-slate-500 text-center font-medium">
                                Folga
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {showDiurno ? (
                                  renderShiftCell(
                                    day.diurnoInfo,
                                    'D',
                                    `${activeVersionForMonth?.horaInicioDiurno || activeScale.config.horaInicioDiurno || '07:00'}–${activeVersionForMonth?.horaInicioNoturno || activeScale.config.horaInicioNoturno || '19:00'}`,
                                    specialDayLabel,
                                    day.dateStr
                                  )
                                ) : (
                                  <div
                                    className="min-h-[26px] rounded-lg border border-transparent"
                                    aria-hidden="true"
                                  />
                                )}
                                {showNoturno ? (
                                  renderShiftCell(
                                    day.noturnoInfo,
                                    'N',
                                    `${activeVersionForMonth?.horaInicioNoturno || activeScale.config.horaInicioNoturno || '19:00'}–${activeVersionForMonth?.horaInicioDiurno || activeScale.config.horaInicioDiurno || '07:00'}`,
                                    specialDayLabel,
                                    day.dateStr
                                  )
                                ) : (
                                  <div
                                    className="min-h-[26px] rounded-lg border border-transparent"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Friday -> Saturday Notes */}
          {schedule.fridayToSaturdayNotes.length > 0 && (
            <div className="bg-sky-500/10 border border-sky-500/35 rounded-2xl p-4 text-xs text-sky-100 space-y-1">
              <div className="font-bold text-sky-300 flex items-center gap-1.5">
                <Info className="w-4 h-4" />
                <span>Regra de Retorno de Férias em Plantão (Sexta-feira → Sábado):</span>
              </div>
              {schedule.fridayToSaturdayNotes.map((n) => (
                <div key={`${n.userId}-${n.originalReturnDate}`} className="text-[11px] text-sky-200/90">
                  • <strong>{n.userName}</strong>: retorno na sexta-feira ({formatDateBr(n.originalReturnDate)}) transferido para o plantão de sábado ({formatDateBr(n.effectiveSaturdayDate)}).
                </div>
              ))}
            </div>
          )}

          {/* Detailed Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="bg-slate-950/80 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                <Shield className="w-4 h-4" />
                <span>
                  {isAnyFilterActive
                    ? `${activeFilterDisplayLabel || 'Filtro Ativo'} — Integrantes (${schedule.monthLabel})`
                    : `Equipes / Plantonistas e Integrantes (${schedule.monthLabel})`}
                </span>
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/60 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-3 px-4 w-28 text-center">Sigla / Nome</th>
                    <th className="py-3 px-4 w-64">Equipe / Plantonista</th>
                    <th className="py-3 px-4">Integrantes</th>
                    <th className="py-3 px-4 w-44 text-center">Plantões no Mês</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {displayedTableCompetitors.map((c) => {
                    if (c.tipo === 'USUARIO') {
                      const compSt = getUserMonthlyStatuses({
                        userId: c.id,
                        year: schedule.year,
                        month: schedule.month,
                        feriasList,
                        afastamentosList
                      });
                      if (compSt.shouldHideFromScale) return null;
                    }
                    const st = schedule.statsByCompetitorId.get(c.id);
                    const visibleMembers = c.membros.filter((m) => {
                      const mSt = getUserMonthlyStatuses({
                        userId: m.userId,
                        year: schedule.year,
                        month: schedule.month,
                        feriasList,
                        afastamentosList
                      });
                      return !mSt.shouldHideFromScale;
                    });
                    return (
                      <tr key={c.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3 px-4 text-center align-top">
                          <span className={`inline-block px-2.5 py-1 rounded-lg font-mono font-black text-xs ${PLANTAO_NEUTRAL_COMPETITOR_STYLE.badgeClass}`}>
                            {c.abreviacao}
                          </span>
                          {c.isSubstitute && (
                            <div className="text-[9px] font-bold uppercase text-sky-300 mt-1">
                              6º Substituto
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="text-slate-100">
                            {c.tipo === 'USUARIO' && c.membros[0] && isCustomScaleDisplayName(c.nome, c.membros[0].scaleDisplayName) ? (
                              <span className="font-normal text-slate-200">
                                {splitFullNameForBoldScaleName(c.nome, c.membros[0].scaleDisplayName).map((seg, i) =>
                                  seg.bold ? (
                                    <strong key={i} className="font-black text-white">
                                      {seg.text}
                                    </strong>
                                  ) : (
                                    <React.Fragment key={i}>{seg.text}</React.Fragment>
                                  )
                                )}
                              </span>
                            ) : c.isBinomio && c.membros.length >= 2 && c.nome.includes(' / ') ? (
                              <span>
                                {c.membros.map((mem, mIdx) => {
                                  const hasCustom = isCustomScaleDisplayName(mem.name, mem.scaleDisplayName);
                                  return (
                                    <React.Fragment key={mem.userId}>
                                      {mIdx > 0 && <span className="text-slate-400"> / </span>}
                                      {hasCustom ? (
                                        <span className="font-normal text-slate-200">
                                          {splitFullNameForBoldScaleName(mem.name, mem.scaleDisplayName).map((seg, i) =>
                                            seg.bold ? (
                                              <strong key={i} className="font-black text-white">
                                                {seg.text}
                                              </strong>
                                            ) : (
                                              <React.Fragment key={i}>{seg.text}</React.Fragment>
                                            )
                                          )}
                                        </span>
                                      ) : (
                                        <span className="font-bold text-slate-100">{mem.name}</span>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </span>
                            ) : (
                              <span className="font-bold text-slate-100">{c.nome}</span>
                            )}
                          </div>
                          {c.isSubstitute && (
                            <div className="text-[10px] text-sky-300 font-semibold mt-0.5">
                              Substituto de férias / afastamentos
                            </div>
                          )}
                          <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            <span>{visibleMembers.length} integrante(s)</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="space-y-1.5">
                            {visibleMembers.map((m) => {
                              const mStatus = getUserMonthlyStatuses({
                                userId: m.userId,
                                year: schedule.year,
                                month: schedule.month,
                                feriasList,
                                afastamentosList
                              });
                              const isMe = m.userId === currentUser.id;
                              const hasCustom = isCustomScaleDisplayName(m.name, m.scaleDisplayName);
                              return (
                                <div key={m.userId} className="flex flex-wrap items-center gap-1.5">
                                  {hasCustom ? (
                                    <span className={`font-normal ${isMe ? 'text-emerald-200' : 'text-slate-200'}`}>
                                      {splitFullNameForBoldScaleName(m.name, m.scaleDisplayName).map((seg, i) =>
                                        seg.bold ? (
                                          <strong key={i} className={`font-black ${isMe ? 'text-emerald-300' : 'text-white'}`}>
                                            {seg.text}
                                          </strong>
                                        ) : (
                                          <React.Fragment key={i}>{seg.text}</React.Fragment>
                                        )
                                      )}
                                      {isMe ? ' (Você)' : ''}
                                    </span>
                                  ) : (
                                    <span className={`font-semibold ${isMe ? 'text-emerald-300' : 'text-slate-100'}`}>
                                      {m.name} {isMe ? '(Você)' : ''}
                                    </span>
                                  )}
                                  {m.isChefe && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-bold uppercase">
                                      Chefe
                                    </span>
                                  )}
                                  {m.isSegundoChefe && (
                                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[9px] font-bold uppercase">
                                      2º Chefe
                                    </span>
                                  )}
                                  {mStatus.feriasInMonth.length > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                                      (Férias:{' '}
                                      {mStatus.feriasInMonth
                                        .map((f) => `${formatDateBr(f.dataInicio)} a ${formatDateBr(f.dataRetorno)}`)
                                        .join('; ')}
                                      )
                                    </span>
                                  )}
                                  {mStatus.afastamentosInMonth.length > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[10px] font-bold">
                                      (Afastado)
                                    </span>
                                  )}
                                  {m.masp && (
                                    <span className="text-[10px] font-mono text-slate-500">
                                      • MASP {formatMasp(m.masp)}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center align-top font-mono">
                          <div className="text-sm font-black text-slate-100">
                            {st?.totalPlantoes || 0}{' '}
                            <span className="text-[10px] font-normal text-slate-400">
                              ({st?.totalHoras || 0}h)
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {st?.diurnos || 0} Diurno • {st?.noturnos || 0} Noturno
                          </div>
                          <div
                            className="text-[10px] text-sky-300 font-semibold mt-0.5 flex items-center justify-center gap-1"
                            title="Horas noturnas computadas entre 22:00 e 05:00"
                          >
                            <Moon className="w-2.5 h-2.5 text-sky-400 shrink-0" />
                            <span>
                              {formatNightHoursFromMinutes(st?.horasNoturnasMinutos || 0)} noturnas (22h–05h)
                            </span>
                          </div>
                          {st && st.substituicoesAssumidas > 0 && (
                            <div className="text-[10px] text-sky-300 font-bold mt-0.5">
                              {st.substituicoesAssumidas} substituição(ões)
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {showMinhasFeriasModal && (
        <ModalFeriasAfastamentoUsuario
          targetUser={currentUser}
          currentUser={currentUser}
          canManageAfastamento={false}
          initialTab="FERIAS"
          onClose={() => setShowMinhasFeriasModal(false)}
          onChanged={() => loadAbsencesForActiveUnit(activeScale?.config.unitId)}
        />
      )}

      <ModalImprimirEscala
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        onConfirm={handleConfirmPrint}
        currentViewYear={viewYear}
        currentViewMonth={viewMonth}
        scaleTitle={activeVersionForMonth?.nome || activeScale?.config.nome || 'Escala de Plantões'}
        filterLabel={filterLabelForPrint}
      />
    </div>
  );
};
