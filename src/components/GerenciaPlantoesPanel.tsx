import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  UserCheck,
  Users
} from 'lucide-react';
import {
  Department,
  EquipeEscalaTipo,
  EquipeUnidade,
  PlantaoBinomio,
  PlantaoEscalaConfig,
  Unit,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  getUnitDisplayName
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  PLANTAO_COLOR_PALETTE,
  PlantaoShiftSlotInfo,
  buildPlantaoCompetitorsWithSubstitute,
  formatDateBr,
  formatDateStr,
  generatePlantaoTimelineCalendarMonth,
  getPlantaoTrackKey,
  getUserMonthlyStatuses,
  printPlantaoEscala,
  sortPlantaoTrackVersions
} from '../utils/plantaoSchedule';
import { TopLayerAlert } from './TopLayerAlert';

interface GerenciaPlantoesPanelProps {
  currentUser: User;
  units: Unit[];
  departments: Department[];
  allEquipesUnidade: EquipeUnidade[];
  allUsersById: Map<string, User>;
  initialUnitId?: string | null;
  canManage: boolean;
  onBack: () => void;
  onOpenEquipeModal?: (unitId: string, equipe?: EquipeUnidade) => void;
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const GerenciaPlantoesPanel: React.FC<GerenciaPlantoesPanelProps> = ({
  currentUser,
  units,
  departments,
  allEquipesUnidade,
  allUsersById,
  initialUnitId,
  canManage,
  onBack
}) => {
  const defaultUnitId = useMemo(() => {
    if (initialUnitId && units.some((u) => u.id === initialUnitId)) return initialUnitId;
    if (currentUser.unitId && units.some((u) => u.id === currentUser.unitId)) return currentUser.unitId;
    return units[0]?.id || '';
  }, [initialUnitId, units, currentUser.unitId]);

  const [selectedUnitId, setSelectedUnitId] = useState<string>(defaultUnitId);
  const [savedEscalas, setSavedEscalas] = useState<PlantaoEscalaConfig[]>([]);
  const [feriasList, setFeriasList] = useState<UsuarioFerias[]>([]);
  const [afastamentosList, setAfastamentosList] = useState<UsuarioAfastamento[]>([]);
  const [loadingEscalas, setLoadingEscalas] = useState(false);
  const [activeEscalaId, setActiveEscalaId] = useState<string | null>(null);

  // Form / active schedule config state
  const [nomeEscala, setNomeEscala] = useState('Escala de Plantão 12x24 / 12x72');
  const [tipoEscala, setTipoEscala] = useState<EquipeEscalaTipo>('ESCALA_EQUIPES');
  const [equipeUnicaId, setEquipeUnicaId] = useState<string>('');
  const [substitutoUserId, setSubstitutoUserId] = useState<string>('');
  const [binomios, setBinomios] = useState<PlantaoBinomio[]>([]);
  const [binomioUserA, setBinomioUserA] = useState<string>('');
  const [binomioUserB, setBinomioUserB] = useState<string>('');
  const [dataInicio, setDataInicio] = useState<string>(getTodayIso());
  const [horaInicioDiurno, setHoraInicioDiurno] = useState<string>('07:00');
  const [horaInicioNoturno, setHoraInicioNoturno] = useState<string>('19:00');
  const [competidorInicioId, setCompetidorInicioId] = useState<string>('');
  const [ordemCompetidores, setOrdemCompetidores] = useState<string[]>([]);

  // Calendar month view — always opens on current month (mês vigente)
  const todayDate = new Date();
  const [viewYear, setViewYear] = useState<number>(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(todayDate.getMonth() + 1);

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (initialUnitId && units.some((u) => u.id === initialUnitId)) {
      setSelectedUnitId(initialUnitId);
    }
  }, [initialUnitId, units]);

  const selectedUnit = useMemo(
    () => units.find((u) => u.id === selectedUnitId) || null,
    [units, selectedUnitId]
  );

  const isPatrimonialUnit = Boolean(
    selectedUnit?.possuiPlantao && selectedUnit?.tipoPlantao === 'PATRIMONIAL'
  );

  const selectedDepartment = useMemo(
    () => (selectedUnit ? departments.find((d) => d.id === selectedUnit.departmentId) || null : null),
    [departments, selectedUnit]
  );

  const unitEquipes = useMemo(() => {
    if (!selectedUnitId) return [];
    return allEquipesUnidade
      .filter((eq) => eq.unitId === selectedUnitId)
      .sort((a, b) => {
        const oa = Number(a.ordemExibicao ?? 0);
        const ob = Number(b.ordemExibicao ?? 0);
        if (oa !== ob) return oa - ob;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [allEquipesUnidade, selectedUnitId]);

  const equipesModoEquipes = useMemo(
    () =>
      unitEquipes.filter(
        (eq) => Boolean(eq.concorreEscala) && (eq.escalaTipo || 'ESCALA_EQUIPES') === 'ESCALA_EQUIPES'
      ),
    [unitEquipes]
  );

  const equipesModoIndividual = useMemo(
    () => unitEquipes.filter((eq) => Boolean(eq.concorreEscala) && eq.escalaTipo === 'ESCALA_INDIVIDUAL'),
    [unitEquipes]
  );

  const loadEscalasAndAbsencesForUnit = async (uid: string) => {
    if (!uid) {
      setSavedEscalas([]);
      setFeriasList([]);
      setAfastamentosList([]);
      return;
    }
    setLoadingEscalas(true);
    try {
      const [list, fList, aList] = await Promise.all([
        storage.getPlantaoEscalas(uid),
        storage.getUsuariosFerias({ unitId: uid }),
        storage.getUsuariosAfastamentos({ unitId: uid })
      ]);
      setSavedEscalas(list);
      setFeriasList(fList);
      setAfastamentosList(aList);
      if (list.length > 0) {
        // Select the latest active version chronologically so continuity starts from the current effective scale
        const sorted = sortPlantaoTrackVersions(list);
        applyEscalaToForm(sorted[sorted.length - 1], false);
      } else {
        resetNewEscalaForUnit(uid);
      }
    } finally {
      setLoadingEscalas(false);
    }
  };

  useEffect(() => {
    loadEscalasAndAbsencesForUnit(selectedUnitId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUnitId]);

  const applyEscalaToForm = (esc: PlantaoEscalaConfig, jumpToStart = false) => {
    setActiveEscalaId(esc.id);
    setNomeEscala(esc.nome || 'Escala de Plantão');
    setTipoEscala(esc.tipoEscala || 'ESCALA_EQUIPES');
    setEquipeUnicaId(esc.equipeUnicaId || '');
    setSubstitutoUserId(esc.substitutoUserId || '');
    setBinomios(Array.isArray(esc.binomios) ? esc.binomios : []);
    setBinomioUserA('');
    setBinomioUserB('');
    setDataInicio(esc.dataInicio || getTodayIso());
    setHoraInicioDiurno(esc.horaInicioDiurno || '07:00');
    setHoraInicioNoturno(esc.horaInicioNoturno || '19:00');
    setCompetidorInicioId(esc.competidorInicioId || '');
    setOrdemCompetidores(Array.isArray(esc.ordemCompetidores) ? esc.ordemCompetidores : []);
    if (jumpToStart) {
      const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(esc.dataInicio || '');
      if (m) {
        setViewYear(Number(m[1]));
        setViewMonth(Number(m[2]));
      }
    }
  };

  const resetNewEscalaForUnit = (uid: string) => {
    setActiveEscalaId(null);
    const uObj = units.find((u) => u.id === uid);
    setNomeEscala(uObj ? `Escala de Plantão — ${uObj.name}` : 'Escala de Plantão 12x24 / 12x72');
    const unitEqs = allEquipesUnidade.filter((eq) => eq.unitId === uid && eq.concorreEscala);
    const hasMulti = unitEqs.some((eq) => (eq.escalaTipo || 'ESCALA_EQUIPES') === 'ESCALA_EQUIPES');
    const firstInd = unitEqs.find((eq) => eq.escalaTipo === 'ESCALA_INDIVIDUAL');
    if (!hasMulti && firstInd) {
      setTipoEscala('ESCALA_INDIVIDUAL');
      setEquipeUnicaId(firstInd.id);
      setSubstitutoUserId(firstInd.substitutoUserId || '');
    } else {
      setTipoEscala('ESCALA_EQUIPES');
      setEquipeUnicaId(firstInd?.id || '');
      setSubstitutoUserId('');
    }
    setBinomios([]);
    setBinomioUserA('');
    setBinomioUserB('');
    setDataInicio(getTodayIso());
    setHoraInicioDiurno('07:00');
    setHoraInicioNoturno('19:00');
    setCompetidorInicioId('');
    setOrdemCompetidores([]);
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth() + 1);
  };

  // Ensure valid equipeUnicaId when switching to ESCALA_INDIVIDUAL
  useEffect(() => {
    if (tipoEscala === 'ESCALA_INDIVIDUAL') {
      if (!equipeUnicaId || !equipesModoIndividual.some((eq) => eq.id === equipeUnicaId)) {
        const first = equipesModoIndividual[0];
        setEquipeUnicaId(first?.id || '');
        if (first?.substitutoUserId) {
          setSubstitutoUserId(first.substitutoUserId);
        }
      }
    }
  }, [tipoEscala, equipeUnicaId, equipesModoIndividual]);

  const selectedIndividualTeam = useMemo(
    () => equipesModoIndividual.find((eq) => eq.id === equipeUnicaId) || null,
    [equipesModoIndividual, equipeUnicaId]
  );

  const builtCompetitors = useMemo(() => {
    return buildPlantaoCompetitorsWithSubstitute({
      tipoEscala,
      equipes: unitEquipes,
      equipeUnicaId,
      substitutoUserId: substitutoUserId || selectedIndividualTeam?.substitutoUserId || null,
      binomios,
      isPatrimonial: isPatrimonialUnit,
      allUsersById,
      ordemCompetidores
    });
  }, [
    tipoEscala,
    unitEquipes,
    equipeUnicaId,
    substitutoUserId,
    binomios,
    isPatrimonialUnit,
    selectedIndividualTeam,
    allUsersById,
    ordemCompetidores
  ]);

  const { competitors, substituteCompetitor, allIndividualCandidates } = builtCompetitors;

  const canConfigureBinomios =
    isPatrimonialUnit &&
    tipoEscala === 'ESCALA_INDIVIDUAL' &&
    Boolean(selectedIndividualTeam) &&
    (selectedIndividualTeam?.membros || []).length > 5 &&
    (selectedIndividualTeam?.subequipes || []).length === 0;

  const pairedBinomioUserIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of binomios) {
      for (const uid of b.userIds) set.add(uid);
    }
    return set;
  }, [binomios]);

  const availableUsersForBinomio = useMemo(
    () => allIndividualCandidates.filter((m) => !pairedBinomioUserIds.has(m.userId)),
    [allIndividualCandidates, pairedBinomioUserIds]
  );

  const handleAddBinomio = () => {
    if (!binomioUserA || !binomioUserB || binomioUserA === binomioUserB) return;
    if (pairedBinomioUserIds.has(binomioUserA) || pairedBinomioUserIds.has(binomioUserB)) return;
    const newPair: PlantaoBinomio = {
      id: `bin-${binomioUserA}-${binomioUserB}-${Date.now()}`,
      userIds: [binomioUserA, binomioUserB]
    };
    setBinomios((prev) => [...prev, newPair]);
    setBinomioUserA('');
    setBinomioUserB('');
  };

  const handleRemoveBinomio = (binId: string) => {
    setBinomios((prev) => prev.filter((b) => b.id !== binId));
  };

  const isSixUserSubstituteTeam =
    tipoEscala === 'ESCALA_INDIVIDUAL' &&
    Boolean(selectedIndividualTeam) &&
    (selectedIndividualTeam?.membros || []).length === 6 &&
    (selectedIndividualTeam?.subequipes || []).length === 0 &&
    !(isPatrimonialUnit && binomios.length > 0);

  // Keep competidorInicioId synchronized if empty or removed
  useEffect(() => {
    if (competitors.length === 0) {
      if (competidorInicioId) setCompetidorInicioId('');
      return;
    }
    if (!competitors.some((c) => c.id === competidorInicioId)) {
      setCompetidorInicioId(competitors[0].id);
    }
  }, [competitors, competidorInicioId]);

  const effectiveStartCompetitorId = competidorInicioId || competitors[0]?.id || '';

  const currentTrackKey = useMemo(
    () =>
      getPlantaoTrackKey({
        unitId: selectedUnitId,
        tipoEscala,
        equipeUnicaId: tipoEscala === 'ESCALA_INDIVIDUAL' ? equipeUnicaId || null : null
      }),
    [selectedUnitId, tipoEscala, equipeUnicaId]
  );

  const savedTrackVersions = useMemo(
    () =>
      sortPlantaoTrackVersions(
        savedEscalas.filter((esc) => getPlantaoTrackKey(esc) === currentTrackKey)
      ),
    [savedEscalas, currentTrackKey]
  );

  const activeSavedEscala = useMemo(
    () => savedEscalas.find((e) => e.id === activeEscalaId) || null,
    [savedEscalas, activeEscalaId]
  );

  const effectiveVersionsForCalendar = useMemo<PlantaoEscalaConfig[]>(() => {
    const draftConfig: PlantaoEscalaConfig = {
      id: activeEscalaId || '__draft__',
      unitId: selectedUnitId,
      departmentId: selectedUnit?.departmentId || currentUser.departmentId,
      nome: nomeEscala.trim() || 'Escala de Plantão',
      tipoEscala,
      equipeUnicaId: tipoEscala === 'ESCALA_INDIVIDUAL' ? equipeUnicaId || null : null,
      substitutoUserId: isSixUserSubstituteTeam ? substituteCompetitor?.id || null : null,
      binomios: canConfigureBinomios ? binomios : [],
      dataInicio,
      horaInicioDiurno,
      horaInicioNoturno,
      competidorInicioId: effectiveStartCompetitorId,
      ordemCompetidores: competitors.map((c) => c.id),
      updatedAt: activeSavedEscala?.updatedAt || new Date().toISOString()
    };

    if (activeEscalaId && savedTrackVersions.some((v) => v.id === activeEscalaId)) {
      return sortPlantaoTrackVersions(
        savedTrackVersions.map((v) => (v.id === activeEscalaId ? draftConfig : v))
      );
    }
    if (savedTrackVersions.length > 0 && !activeEscalaId) {
      return sortPlantaoTrackVersions([...savedTrackVersions, draftConfig]);
    }
    return [draftConfig];
  }, [
    activeEscalaId,
    selectedUnitId,
    selectedUnit?.departmentId,
    currentUser.departmentId,
    nomeEscala,
    tipoEscala,
    equipeUnicaId,
    isSixUserSubstituteTeam,
    canConfigureBinomios,
    binomios,
    substituteCompetitor?.id,
    dataInicio,
    horaInicioDiurno,
    horaInicioNoturno,
    effectiveStartCompetitorId,
    competitors,
    activeSavedEscala?.updatedAt,
    savedTrackVersions
  ]);

  const timelineResult = useMemo(() => {
    return generatePlantaoTimelineCalendarMonth({
      versions: effectiveVersionsForCalendar,
      year: viewYear,
      month: viewMonth,
      equipes: unitEquipes,
      allUsersById,
      feriasList,
      afastamentosList,
      isPatrimonial: isPatrimonialUnit
    });
  }, [
    effectiveVersionsForCalendar,
    viewYear,
    viewMonth,
    unitEquipes,
    allUsersById,
    feriasList,
    afastamentosList,
    isPatrimonialUnit
  ]);

  const schedule = timelineResult.schedule;
  const activeDisplayVersion = timelineResult.primaryVersion;
  const displayCompetitors =
    timelineResult.competitors.length > 0 ? timelineResult.competitors : competitors;
  const displaySubstitute = timelineResult.substituteCompetitor ?? substituteCompetitor;

  const handleMoveCompetitor = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= competitors.length) return;
    const ids = competitors.map((c) => c.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    setOrdemCompetidores(ids);
  };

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

  const handleJumpToCurrentMonth = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth() + 1);
  };

  const handleJumpToStartMonth = () => {
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(dataInicio);
    if (m) {
      setViewYear(Number(m[1]));
      setViewMonth(Number(m[2]));
    }
  };

  const handleDataInicioChange = (val: string) => {
    setDataInicio(val);
  };

  const handleSaveEscala = async (forceNewVersion = false) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!selectedUnitId) {
      setErrorMsg('Selecione uma unidade.');
      return;
    }
    if (!nomeEscala.trim()) {
      setErrorMsg('Informe um nome para a escala.');
      return;
    }
    if (competitors.length === 0 || !effectiveStartCompetitorId) {
      setErrorMsg('É necessário possuir ao menos uma equipe ou plantonista concorrendo à escala.');
      return;
    }
    if (forceNewVersion && activeSavedEscala && dataInicio === activeSavedEscala.dataInicio) {
      setErrorMsg(
        `Para registrar uma alteração preservando o histórico anterior, informe uma Data de Início diferente de ${formatDateBr(activeSavedEscala.dataInicio)}.`
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        unitId: selectedUnitId,
        nome: nomeEscala.trim(),
        tipoEscala,
        equipeUnicaId: tipoEscala === 'ESCALA_INDIVIDUAL' ? equipeUnicaId || null : null,
        substitutoUserId: isSixUserSubstituteTeam ? substituteCompetitor?.id || null : null,
        binomios: canConfigureBinomios ? binomios : [],
        dataInicio,
        horaInicioDiurno,
        horaInicioNoturno,
        competidorInicioId: effectiveStartCompetitorId,
        ordemCompetidores: competitors.map((c) => c.id)
      };

      const shouldUpdateExisting = Boolean(activeEscalaId) && !forceNewVersion;
      const res = shouldUpdateExisting && activeEscalaId
        ? await storage.updatePlantaoEscala(activeEscalaId, payload)
        : await storage.savePlantaoEscala(payload);

      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar escala de plantão.');
        return;
      }

      const updatedList = await storage.getPlantaoEscalas(selectedUnitId);
      setSavedEscalas(updatedList);
      if (res.data?.id) {
        setActiveEscalaId(res.data.id);
      }
      setSuccessMsg(
        forceNewVersion
          ? `Alteração registrada com vigência a partir de ${formatDateBr(dataInicio)}. Os meses anteriores mantêm a escala original e os próximos seguirão esta nova sequência automaticamente.`
          : shouldUpdateExisting
          ? 'Escala de plantão atualizada. A sequência continuará automaticamente para os meses futuros.'
          : 'Escala de plantão salva e mantida automaticamente para os meses futuros.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar escala.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrepareAlterationFromViewedMonth = () => {
    const firstOfViewed = formatDateStr(viewYear, viewMonth, 1);
    const firstDay = schedule.daysInMonth[0];
    const naturalStartId =
      firstDay?.diurnoInfo?.replacedCompetitor?.id ||
      firstDay?.diurnoInfo?.competitor?.id ||
      effectiveStartCompetitorId;
    setActiveEscalaId(null);
    setDataInicio(firstOfViewed);
    if (naturalStartId && competitors.some((c) => c.id === naturalStartId)) {
      setCompetidorInicioId(naturalStartId);
    }
    setSuccessMsg(
      `Modo de alteração preparado a partir de ${formatDateBr(firstOfViewed)}. Ajuste o que desejar e clique em "Salvar Escala" — os meses anteriores serão preservados.`
    );
  };

  const handleDeleteEscala = async (id: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setDeletingId(id);
    try {
      const res = await storage.deletePlantaoEscala(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao excluir escala.');
        return;
      }
      const nextList = await storage.getPlantaoEscalas(selectedUnitId);
      setSavedEscalas(nextList);
      if (activeEscalaId === id) {
        if (nextList.length > 0) applyEscalaToForm(nextList[0], false);
        else resetNewEscalaForUnit(selectedUnitId);
      }
      setSuccessMsg('Escala de plantão excluída com sucesso.');
    } finally {
      setDeletingId(null);
    }
  };

  const handlePrint = () => {
    if (!selectedUnit) return;
    const printCfg = activeDisplayVersion;
    const printDiurno = printCfg?.horaInicioDiurno || horaInicioDiurno;
    const printNoturno = printCfg?.horaInicioNoturno || horaInicioNoturno;
    const printStartDate = printCfg?.dataInicio || dataInicio;
    const printStartCompId = printCfg?.competidorInicioId || effectiveStartCompetitorId;
    const startComp = displayCompetitors.find((c) => c.id === printStartCompId);
    const activeIndTeam =
      tipoEscala === 'ESCALA_INDIVIDUAL'
        ? equipesModoIndividual.find((eq) => eq.id === equipeUnicaId)
        : null;
    const tipoLabel =
      tipoEscala === 'ESCALA_EQUIPES'
        ? 'Escala de Equipes'
        : `Escala da Equipe Atual (${activeIndTeam?.nome || 'Individual'})`;

    printPlantaoEscala({
      titulo: (printCfg?.nome || nomeEscala).trim() || 'Escala de Plantões',
      unidadeNome: getUnitDisplayName(selectedUnit),
      departamentoNome: selectedDepartment?.name,
      tipoEscalaLabel: tipoLabel,
      dataInicio: printStartDate,
      horaDiurno: printDiurno,
      horaNoturno: printNoturno,
      competidorInicioLabel: startComp ? `${startComp.nome} (${startComp.abreviacao})` : '—',
      schedule,
      competitors: displayCompetitors,
      feriasList,
      afastamentosList,
      geradoPorNome: currentUser.name
    });
  };

  const renderShiftCell = (slot: PlantaoShiftSlotInfo, prefix: 'D' | 'N', horaStr: string) => {
    if (slot.competitor) {
      const pal = PLANTAO_COLOR_PALETTE[slot.competitor.colorIndex % PLANTAO_COLOR_PALETTE.length];
      const tooltipParts = [
        `${prefix === 'D' ? 'Diurno' : 'Noturno'} (${horaStr}): ${slot.competitor.nome}`
      ];
      if (slot.isSubstitution && slot.replacedCompetitor) {
        tooltipParts.push(`6º Substituto cobrindo: ${slot.replacedCompetitor.nome} (${slot.statusNote || 'Férias/Afastamento'})`);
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
          className={`flex items-center justify-between gap-1 px-2 py-1 rounded-lg border text-[11px] ${pal.bgClass} ${pal.borderClass} ${pal.textClass}`}
        >
          <span className="text-[9px] font-mono opacity-80 shrink-0">{prefix}</span>
          <span className="font-black truncate flex items-center gap-1">
            <span className="truncate">{slot.competitor.abreviacao}</span>
            {slot.isSubstitution && (
              <span className="px-1 py-0 rounded bg-sky-500/30 border border-sky-400/60 text-sky-100 text-[8px] font-black uppercase shrink-0">
                Subst.
              </span>
            )}
            {!slot.isSubstitution && slot.vacationMemberNames.length > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" title="Integrante(s) em férias" />
            )}
          </span>
        </div>
      );
    }

    if (slot.isVacationVacant && slot.replacedCompetitor) {
      return (
        <div
          title={`${prefix === 'D' ? 'Diurno' : 'Noturno'}: ${slot.replacedCompetitor.nome} em Férias`}
          className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-amber-500/50 bg-amber-500/10 text-[10px] text-amber-200"
        >
          <span className="font-mono shrink-0">{prefix}</span>
          <span className="truncate font-semibold">{slot.replacedCompetitor.abreviacao} (Férias)</span>
        </div>
      );
    }

    if (slot.isAfastadoVacant && slot.replacedCompetitor && !slot.hiddenAfastado) {
      return (
        <div
          title={`${prefix === 'D' ? 'Diurno' : 'Noturno'}: ${slot.replacedCompetitor.nome} Afastado`}
          className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-rose-500/50 bg-rose-500/10 text-[10px] text-rose-200"
        >
          <span className="font-mono shrink-0">{prefix}</span>
          <span className="truncate font-semibold">{slot.replacedCompetitor.abreviacao} (Afast.)</span>
        </div>
      );
    }

    return (
      <div className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-700 text-[10px] text-slate-500">
        <span className="font-mono">{prefix}</span>
        <span>Vago</span>
      </div>
    );
  };

  const allTableCompetitors = useMemo(
    () => (displaySubstitute ? [...displayCompetitors, displaySubstitute] : displayCompetitors),
    [displayCompetitors, displaySubstitute]
  );

  return (
    <div className="space-y-5">
      <TopLayerAlert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {/* Aviso de usuários retirados da escala (Férias ou Afastado sem permissão p/ plantão patrimonial) */}
      {(() => {
        const monthStart = `${viewYear}-${String(viewMonth).padStart(2, '0')}-01`;
        const monthEnd = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate()).padStart(2, '0')}`;
        const feriasNoMes = feriasList.filter((f) => f.dataInicio <= monthEnd && f.dataRetorno > monthStart);
        const afastBloqueadosNoMes = afastamentosList.filter(
          (a) =>
            a.ativo &&
            a.dataInicio <= monthEnd &&
            (!a.dataFim || a.dataFim >= monthStart) &&
            (!isPatrimonialUnit || a.podeParticiparPlantaoPatrimonial !== true)
        );
        const afastLiberadosNoMes = isPatrimonialUnit
          ? afastamentosList.filter(
              (a) =>
                a.ativo &&
                a.dataInicio <= monthEnd &&
                (!a.dataFim || a.dataFim >= monthStart) &&
                a.podeParticiparPlantaoPatrimonial === true
            )
          : [];
        if (feriasNoMes.length === 0 && afastBloqueadosNoMes.length === 0 && afastLiberadosNoMes.length === 0) {
          return null;
        }
        return (
          <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 space-y-2 text-xs">
            <div className="font-bold text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Usuários Informados / Retirados da Escala em {String(viewMonth).padStart(2, '0')}/{viewYear}</span>
            </div>
            {feriasNoMes.length > 0 && (
              <div className="text-amber-100">
                <strong>Em Férias (retirados da escala):</strong>{' '}
                {feriasNoMes
                  .map((f) => {
                    const nm = allUsersById.get(f.userId)?.name || f.userName || f.userId;
                    return `${nm} (${formatDateBr(f.dataInicio)} a ${formatDateBr(f.dataRetorno)})`;
                  })
                  .join(' • ')}
              </div>
            )}
            {afastBloqueadosNoMes.length > 0 && (
              <div className="text-rose-200">
                <strong>
                  Afastados {isPatrimonialUnit ? '(NÃO podem participar do plantão patrimonial — retirados da escala)' : '(retirados da escala)'}:
                </strong>{' '}
                {afastBloqueadosNoMes
                  .map((a) => {
                    const nm = allUsersById.get(a.userId)?.name || a.userName || a.userId;
                    return `${nm} (${a.motivo})`;
                  })
                  .join(' • ')}
              </div>
            )}
            {afastLiberadosNoMes.length > 0 && (
              <div className="text-emerald-200">
                <strong>Afastados das funções, porém LIBERADOS para plantão patrimonial:</strong>{' '}
                {afastLiberadosNoMes
                  .map((a) => {
                    const nm = allUsersById.get(a.userId)?.name || a.userName || a.userId;
                    return `${nm}`;
                  })
                  .join(' • ')}
              </div>
            )}
          </div>
        );
      })()}

      {/* Top Navigation & Unit Picker */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Voltar para Usuários e Equipes"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-amber-400" />
                <span>Gerência de Plantões</span>
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase">
                Regime 12x24 / 12x72
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              12h de trabalho • 24h de descanso • 12h de trabalho • {schedule.longRestHours}h de descanso. Integrado com férias regulamentares, férias-prêmio, afastamentos e 6º substituto.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedUnitId}
            onChange={(e) => setSelectedUnitId(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 min-w-[220px]"
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {getUnitDisplayName(u)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadEscalasAndAbsencesForUnit(selectedUnitId)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Atualizar escalas, férias e afastamentos da unidade"
          >
            <RefreshCw className={`w-4 h-4 ${loadingEscalas ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={competitors.length === 0}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 disabled:opacity-40"
          >
            <Printer className="w-4 h-4 text-amber-400" />
            <span>Imprimir ({schedule.officialStatus.isOfficial ? 'Oficial' : 'Previsão'})</span>
          </button>

          {canManage && (
            <>
              {activeEscalaId && activeSavedEscala && dataInicio !== activeSavedEscala.dataInicio && (
                <button
                  type="button"
                  onClick={() => handleSaveEscala(true)}
                  disabled={saving || competitors.length === 0}
                  className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl shadow transition flex items-center gap-1.5 disabled:opacity-40"
                  title="Salva como uma nova vigência preservando os meses anteriores sem alteração"
                >
                  <Plus className="w-4 h-4" />
                  <span>Salvar Alteração (Nova Vigência)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSaveEscala(false)}
                disabled={saving || competitors.length === 0}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl shadow transition flex items-center gap-1.5 disabled:opacity-40"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Salvando...' : activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Saved Schedules Strip */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Escalas Salvas ({savedEscalas.length}):
          </span>
          {loadingEscalas ? (
            <span className="text-xs text-slate-500 italic">Carregando escalas...</span>
          ) : savedEscalas.length === 0 ? (
            <span className="text-xs text-slate-500 italic">
              Nenhuma escala salva para esta unidade ainda. Configure os parâmetros abaixo e salve.
            </span>
          ) : (
            savedEscalas.map((esc) => {
              const isSelected = activeEscalaId === esc.id;
              return (
                <div
                  key={esc.id}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition ${
                    isSelected
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applyEscalaToForm(esc, false)}
                    className="font-bold flex items-center gap-1.5"
                  >
                    <span>{esc.nome}</span>
                    <span className="text-[10px] font-mono opacity-80">
                      ({formatDateBr(esc.dataInicio)})
                    </span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      disabled={deletingId === esc.id}
                      onClick={() => handleDeleteEscala(esc.id)}
                      className="p-0.5 text-slate-400 hover:text-red-400 transition ml-1"
                      title="Excluir escala salva"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {savedTrackVersions.length > 0 && (
              <button
                type="button"
                onClick={handlePrepareAlterationFromViewedMonth}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 transition"
                title="Cria uma alteração a partir do 1º dia do mês exibido no calendário, mantendo intactos os meses anteriores"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Alterar a partir de {schedule.monthLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => resetNewEscalaForUnit(selectedUnitId)}
              className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Escala</span>
            </button>
          </div>
        )}
      </div>

      {/* Automatic Continuity Banner */}
      {savedTrackVersions.length > 0 && (
        <div className="bg-sky-500/10 border border-sky-500/35 rounded-2xl px-4 py-3 text-xs text-sky-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <RefreshCw className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-sky-200">Sequência Automática Contínua Ativa:</strong>{' '}
              esta escala é mantida automaticamente para todos os meses futuros seguindo a mesma lógica 12x24 / 12x72, sendo modificada apenas quando uma alteração for registrada.
              {savedTrackVersions.length > 1 && (
                <div className="text-[11px] text-sky-200/85 mt-1">
                  Linha do tempo de vigências desta escala:{' '}
                  {savedTrackVersions.map((v, i) => (
                    <span key={v.id}>
                      {i > 0 ? ' → ' : ''}
                      <strong className="font-mono">{formatDateBr(v.dataInicio)}</strong>
                      {v.id === activeDisplayVersion?.id ? ' (aplicada neste mês)' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          {activeDisplayVersion && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-sky-500/40 text-[10px] font-mono text-sky-200">
              Vigente desde {formatDateBr(activeDisplayVersion.dataInicio)}
            </span>
          )}
        </div>
      )}

      {/* Configuration Panel */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Título da Escala
            </label>
            <input
              type="text"
              value={nomeEscala}
              onChange={(e) => setNomeEscala(e.target.value.slice(0, 160))}
              disabled={!canManage}
              placeholder="Ex.: Escala Ordinária — Plantão 12x24 / 12x72"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Modalidade da Escala
            </label>
            <select
              value={tipoEscala}
              disabled={!canManage}
              onChange={(e) => {
                setTipoEscala(e.target.value as EquipeEscalaTipo);
                setOrdemCompetidores([]);
                setCompetidorInicioId('');
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
            >
              <option value="ESCALA_EQUIPES">
                Escala de Equipes ({equipesModoEquipes.length} eq.)
              </option>
              <option value="ESCALA_INDIVIDUAL">
                Escala da Equipe Atual ({equipesModoIndividual.length} eq.)
              </option>
            </select>
          </div>

          {tipoEscala === 'ESCALA_INDIVIDUAL' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Equipe Atual (Escala Interna)
              </label>
              <select
                value={equipeUnicaId}
                disabled={!canManage}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setEquipeUnicaId(nextId);
                  const eqObj = equipesModoIndividual.find((eq) => eq.id === nextId);
                  setSubstitutoUserId(eqObj?.substitutoUserId || '');
                  setOrdemCompetidores([]);
                  setCompetidorInicioId('');
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
              >
                {equipesModoIndividual.length === 0 ? (
                  <option value="">Nenhuma equipe marcada como escala própria</option>
                ) : (
                  equipesModoIndividual.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.nome} ({(eq.membros || []).length} integrantes)
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Data de Início da Escala
              </label>
              <input
                type="date"
                value={dataInicio}
                disabled={!canManage}
                onChange={(e) => handleDataInicioChange(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {tipoEscala === 'ESCALA_INDIVIDUAL' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Data de Início da Escala
              </label>
              <input
                type="date"
                value={dataInicio}
                disabled={!canManage}
                onChange={(e) => handleDataInicioChange(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
              />
            </div>
          )}

          <div className={tipoEscala === 'ESCALA_INDIVIDUAL' ? '' : 'lg:col-span-2'}>
            <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
              {tipoEscala === 'ESCALA_EQUIPES'
                ? 'Equipe de Início (1º Plantão Diurno na Data de Início)'
                : 'Plantonista / Subequipe de Início (1º Plantão Diurno)'}
            </label>
            <select
              value={effectiveStartCompetitorId}
              disabled={!canManage || competitors.length === 0}
              onChange={(e) => setCompetidorInicioId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
            >
              {competitors.length === 0 ? (
                <option value="">Nenhum concorrente disponível</option>
              ) : (
                competitors.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.abreviacao}] {c.nome}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1 flex items-center gap-1">
              <Clock className="w-3 h-3 text-amber-400" />
              <span>Início Turno Diurno (12h)</span>
            </label>
            <input
              type="time"
              value={horaInicioDiurno}
              disabled={!canManage}
              onChange={(e) => setHoraInicioDiurno(e.target.value || '07:00')}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-amber-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1 flex items-center gap-1">
              <Clock className="w-3 h-3 text-sky-400" />
              <span>Início Turno Noturno (12h)</span>
            </label>
            <input
              type="time"
              value={horaInicioNoturno}
              disabled={!canManage}
              onChange={(e) => setHoraInicioNoturno(e.target.value || '19:00')}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-amber-500 disabled:opacity-60"
            />
          </div>
        </div>

        {/* 6th Substitute Selector for 6-member Individual Teams */}
        {isSixUserSubstituteTeam && allIndividualCandidates.length === 6 && (
          <div className="bg-sky-500/10 border border-sky-500/35 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-sky-200 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-sky-400" />
                <span>Equipe de 6 Integrantes — 6º Usuário Substituto (Férias / Afastamentos)</span>
              </div>
              <p className="text-[11px] text-sky-200/80">
                Os 5 plantonistas titulares mantêm sua escala fixa 12x24 / 12x72. Sempre que qualquer um dos 5 estiver de férias ou afastado, o 6º usuário assume exatamente os plantões dele naquele período.
              </p>
            </div>
            <select
              value={substituteCompetitor?.id || ''}
              disabled={!canManage}
              onChange={(e) => {
                setSubstitutoUserId(e.target.value);
                setOrdemCompetidores([]);
              }}
              className="bg-slate-950 border border-sky-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400 min-w-[230px] disabled:opacity-60"
            >
              {allIndividualCandidates.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} ({m.cargo || 'Policial'})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Rotation Order Bar */}
        {competitors.length > 0 && (
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  Ordem de Rodízio ({competitors.length} titular{competitors.length === 1 ? '' : 'es'}
                  {substituteCompetitor ? ` + 1 substituto: ${substituteCompetitor.abreviacao}` : ''})
                </span>
              </span>
              <span className="text-[11px] text-slate-400">
                Diurno {horaInicioDiurno}–{horaInicioNoturno} • Noturno {horaInicioNoturno}–{horaInicioDiurno}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {competitors.map((c, idx) => {
                const pal = PLANTAO_COLOR_PALETTE[c.colorIndex % PLANTAO_COLOR_PALETTE.length];
                const isStart = c.id === effectiveStartCompetitorId;
                return (
                  <div
                    key={c.id}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${pal.bgClass} ${pal.borderClass} ${pal.textClass}`}
                  >
                    <span className={`px-1.5 py-0.5 rounded font-mono font-black text-[10px] ${pal.badgeClass}`}>
                      {c.abreviacao}
                    </span>
                    <span className="font-semibold">{c.nome}</span>
                    {isStart && (
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-950/80 text-amber-300 border border-amber-500/40">
                        Início
                      </span>
                    )}
                    {canManage && competitors.length > 1 && (
                      <div className="flex items-center gap-0.5 ml-1 pl-1 border-l border-white/15">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveCompetitor(idx, -1)}
                          className="p-0.5 hover:text-white disabled:opacity-30"
                          title="Mover antes no rodízio"
                        >
                          <ArrowUp className="w-3 h-3 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === competitors.length - 1}
                          onClick={() => handleMoveCompetitor(idx, 1)}
                          className="p-0.5 hover:text-white disabled:opacity-30"
                          title="Mover depois no rodízio"
                        >
                          <ArrowDown className="w-3 h-3 -rotate-90" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {substituteCompetitor && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-sky-500/15 border-sky-400/50 text-sky-200 text-xs">
                  <span className="px-1.5 py-0.5 rounded font-mono font-black text-[10px] bg-sky-500 text-slate-950">
                    {substituteCompetitor.abreviacao}
                  </span>
                  <span className="font-semibold">{substituteCompetitor.nome}</span>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-950/80 text-sky-300 border border-sky-500/40">
                    6º Substituto
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Helpful alerts when teams/competitors are empty or != 5 */}
        {competitors.length === 0 ? (
          <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-200">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                {tipoEscala === 'ESCALA_EQUIPES'
                  ? 'Nenhuma equipe desta unidade está marcada como "Concorre à escala — Escala de Equipes".'
                  : 'Nenhuma equipe desta unidade está configurada para "Escala somente com a Equipe Atual" (ou sem integrantes/subequipes).'}
              </p>
              <p className="text-amber-200/80">
                Volte para o painel da unidade, crie ou edite as equipes desejadas, informe a abreviação da equipe e marque <strong>Concorre à escala? Sim</strong>.
              </p>
            </div>
          </div>
        ) : competitors.length < 5 ? (
          <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-cyan-200">
            <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>
              Atualmente há <strong>{competitors.length}</strong> concorrente(s). Para cobertura integral 24h no regime <strong>12h trabalho / 24h descanso / 12h trabalho / 72h descanso</strong> são necessários <strong>5</strong> concorrentes — os turnos excedentes aparecem sinalizados como <strong>Vago</strong> para preservar o descanso regulamentar.
            </span>
          </div>
        ) : competitors.length > 5 ? (
          <div className="bg-sky-500/10 border border-sky-500/35 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-sky-200">
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>
              Com <strong>{competitors.length}</strong> concorrentes no rodízio, cada concorrente cumpre <strong>12h trabalho → 24h descanso → 12h trabalho → {schedule.longRestHours}h descanso</strong> (ciclo de {schedule.cycleLengthDays} dias).
            </span>
          </div>
        ) : null}

        {canConfigureBinomios && (
          <div className="bg-amber-950/25 border border-amber-500/40 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-amber-400" />
                  Binômios (Duplas de Plantão Patrimonial)
                </h4>
                <p className="text-[11px] text-amber-100/80">
                  Esta equipe possui <strong>{(selectedIndividualTeam?.membros || []).length}</strong> servidores (mais de 5). Selecione um ou mais binômios para trabalharem em dupla no mesmo plantão. Quando um integrante estiver de férias, o parceiro do binômio poderá cobrir o plantão.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-200">
                {binomios.length} binômio(s)
              </span>
            </div>

            {binomios.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {binomios.map((b, idx) => {
                  const mA = allIndividualCandidates.find((m) => m.userId === b.userIds[0]);
                  const mB = allIndividualCandidates.find((m) => m.userId === b.userIds[1]);
                  return (
                    <div
                      key={b.id}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-amber-500/40 text-xs text-slate-100"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[10px]">
                        B{idx + 1}
                      </span>
                      <span className="font-semibold">
                        {mA?.name || b.userIds[0]} <span className="text-amber-400">+</span> {mB?.name || b.userIds[1]}
                      </span>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBinomio(b.id)}
                          className="p-0.5 rounded hover:bg-rose-500/20 text-rose-300 hover:text-rose-200"
                          title="Remover binômio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {canManage && availableUsersForBinomio.length >= 2 && (
              <div className="flex flex-wrap items-end gap-2 pt-1">
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Integrante 1 do Binômio
                  </label>
                  <select
                    value={binomioUserA}
                    onChange={(e) => setBinomioUserA(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                  >
                    <option value="">Selecione o 1º servidor...</option>
                    {availableUsersForBinomio
                      .filter((m) => m.userId !== binomioUserB)
                      .map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name}{m.masp ? ` — MASP ${formatMasp(m.masp)}` : ''}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Integrante 2 do Binômio
                  </label>
                  <select
                    value={binomioUserB}
                    onChange={(e) => setBinomioUserB(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                  >
                    <option value="">Selecione o 2º servidor...</option>
                    {availableUsersForBinomio
                      .filter((m) => m.userId !== binomioUserA)
                      .map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name}{m.masp ? ` — MASP ${formatMasp(m.masp)}` : ''}
                        </option>
                      ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={!binomioUserA || !binomioUserB || binomioUserA === binomioUserB}
                  onClick={handleAddBinomio}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar Binômio</span>
                </button>
              </div>
            )}
          </div>
        )}

        {!isPatrimonialUnit &&
          tipoEscala === 'ESCALA_INDIVIDUAL' &&
          selectedIndividualTeam &&
          (selectedIndividualTeam.membros || []).length > 6 &&
          (selectedIndividualTeam.subequipes || []).length === 0 && (
            <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-3.5 py-2.5 text-xs text-red-200 font-semibold">
              A equipe &ldquo;{selectedIndividualTeam.nome}&rdquo; possui {(selectedIndividualTeam.membros || []).length} integrantes (acima do limite individual de 5 titulares + 1 substituto). Edite a equipe e defina as Subequipes.
            </div>
          )}
      </div>

      {/* Official vs. Previsão Status Banner */}
      {competitors.length > 0 && (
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
          <span className="text-[11px] font-mono opacity-80">
            Mês exibido: <strong>{schedule.monthLabel}</strong>
          </span>
        </div>
      )}

      {/* Calendar Display */}
      {competitors.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="bg-slate-950/80 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                title="Mês anterior (escalas anteriores)"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className="text-base font-bold text-slate-100 min-w-[175px] text-center">
                {schedule.monthLabel}
              </h3>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                title="Próximo mês (previsão / mês seguinte)"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleJumpToCurrentMonth}
                className="ml-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-bold text-emerald-300 transition"
              >
                Mês Vigente
              </button>
              <button
                type="button"
                onClick={handleJumpToStartMonth}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-amber-300 transition"
              >
                Início ({formatDateBr(dataInicio)})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full bg-amber-400" />
                <strong>D</strong> = Diurno ({horaInicioDiurno}–{horaInicioNoturno})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full bg-sky-400" />
                <strong>N</strong> = Noturno ({horaInicioNoturno}–{horaInicioDiurno})
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              {/* Weekday Headers */}
              <div className="grid grid-cols-7 bg-slate-950 border-b border-slate-800">
                {WEEKDAY_SHORT.map((wd, i) => (
                  <div
                    key={wd}
                    className={`py-2 px-2 text-center text-[11px] font-bold uppercase tracking-wider ${
                      i === 0 || i === 6 ? 'text-amber-400/80' : 'text-slate-400'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Calendar Weeks */}
              <div className="divide-y divide-slate-800">
                {schedule.weeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-cols-7 divide-x divide-slate-800">
                    {week.map((day) => {
                      const isWeekend = day.dayOfWeek === 0 || day.dayOfWeek === 6;
                      const isStartDay = day.dateStr === dataInicio;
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

                      return (
                        <div
                          key={day.dateStr}
                          className={`min-h-[100px] p-2 flex flex-col justify-between gap-1.5 transition ${
                            isStartDay
                              ? 'bg-amber-500/10 ring-1 ring-inset ring-amber-400/60'
                              : isWeekend
                              ? 'bg-slate-950/60'
                              : 'bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-mono font-black ${
                                isStartDay
                                  ? 'text-amber-300'
                                  : isWeekend
                                  ? 'text-slate-300'
                                  : 'text-slate-200'
                              }`}
                            >
                              {String(day.dayOfMonth).padStart(2, '0')}
                            </span>
                            {isStartDay && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                                Início
                              </span>
                            )}
                          </div>

                          {day.isBeforeStart ? (
                            <div className="text-[10px] text-slate-600 italic my-auto text-center">
                              Antes do início
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {renderShiftCell(
                                day.diurnoInfo,
                                'D',
                                `${horaInicioDiurno}–${horaInicioNoturno}`
                              )}
                              {renderShiftCell(
                                day.noturnoInfo,
                                'N',
                                `${horaInicioNoturno}–${horaInicioDiurno}`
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
      )}

      {/* Friday -> Saturday Shift Return Notes */}
      {schedule.fridayToSaturdayNotes.length > 0 && (
        <div className="bg-sky-500/10 border border-sky-500/35 rounded-2xl p-4 text-xs text-sky-100 space-y-1">
          <div className="font-bold text-sky-300 flex items-center gap-1.5">
            <Info className="w-4 h-4" />
            <span>Regra de Retorno de Férias em Plantão (Sexta-feira → Sábado):</span>
          </div>
          {schedule.fridayToSaturdayNotes.map((n) => (
            <div key={`${n.userId}-${n.originalReturnDate}`} className="text-[11px] text-sky-200/90">
              • <strong>{n.userName}</strong>: retorno previsto na sexta-feira ({formatDateBr(n.originalReturnDate)}) transferido para o plantão de sábado ({formatDateBr(n.effectiveSaturdayDate)}) com sua equipe natural.
            </div>
          ))}
        </div>
      )}

      {/* Detailed Table Below Calendar: Teams / Subequipes / Individual Members */}
      {competitors.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="bg-slate-950/80 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-2">
              <Shield className="w-4 h-4" />
              <span>
                Relação de {tipoEscala === 'ESCALA_EQUIPES' ? 'Equipes' : 'Plantonistas / Subequipes'} e Integrantes ({schedule.monthLabel})
              </span>
            </h3>
            <span className="text-[11px] text-slate-400">
              Marcações de (Férias), (Afastado) e 6º Substituto são aplicadas automaticamente na impressão
            </span>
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
                {allTableCompetitors.map((c) => {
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

                  const pal = PLANTAO_COLOR_PALETTE[c.colorIndex % PLANTAO_COLOR_PALETTE.length];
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
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg font-mono font-black text-xs ${pal.badgeClass}`}
                        >
                          {c.abreviacao}
                        </span>
                        {c.isSubstitute && (
                          <div className="text-[9px] font-bold uppercase text-sky-300 mt-1">
                            6º Substituto
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-bold text-slate-100">{c.nome}</div>
                        {c.isSubstitute && (
                          <div className="text-[10px] text-sky-300 font-semibold mt-0.5">
                            Substituto de férias / afastamentos
                          </div>
                        )}
                        {c.chefeNome && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Chefe: <span className="text-slate-200 font-semibold">{c.chefeNome}</span>
                          </div>
                        )}
                        {c.segundoChefeNome && (
                          <div className="text-[11px] text-slate-400">
                            2º Chefe: <span className="text-slate-200 font-semibold">{c.segundoChefeNome}</span>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          <span>{visibleMembers.length} integrante(s) exibido(s)</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        {visibleMembers.length === 0 ? (
                          <span className="text-slate-500 italic">Nenhum integrante ativo exibido.</span>
                        ) : (
                          <div className="space-y-1.5">
                            {visibleMembers.map((m) => {
                              const mStatus = getUserMonthlyStatuses({
                                userId: m.userId,
                                year: schedule.year,
                                month: schedule.month,
                                feriasList,
                                afastamentosList
                              });
                              return (
                                <div key={m.userId} className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-slate-100">{m.name}</span>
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
                                    <span
                                      className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold"
                                      title={mStatus.feriasInMonth
                                        .map((f) => `${f.tipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares'}: ${formatDateBr(f.dataInicio)} a ${formatDateBr(f.dataRetorno)}`)
                                        .join(' | ')}
                                    >
                                      (Férias:{' '}
                                      {mStatus.feriasInMonth
                                        .map((f) => `${formatDateBr(f.dataInicio)} a ${formatDateBr(f.dataRetorno)}`)
                                        .join('; ')}
                                      )
                                    </span>
                                  )}
                                  {mStatus.afastamentosInMonth.length > 0 && (
                                    <span
                                      className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[10px] font-bold"
                                      title={mStatus.afastamentosInMonth.map((a) => a.motivo).join(' | ')}
                                    >
                                      (Afastado)
                                    </span>
                                  )}
                                  {m.cargo && (
                                    <span className="text-[10px] text-slate-400">• {m.cargo}</span>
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
                        )}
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
      )}
    </div>
  );
};
