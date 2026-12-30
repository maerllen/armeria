import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Layers,
  Moon,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sun,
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
  PlantaoEscalaModoExibicao,
  PlantaoGrupoLivre,
  PlantaoRemanejamentoFerias,
  Unit,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  getEquipeCitationName,
  getUnitDisplayName
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  PLANTAO_NEUTRAL_COMPETITOR_STYLE,
  PLANTAO_SHIFT_PERIOD_THEME,
  PlantaoActiveVacationTransfer,
  PlantaoMandatoryVacancy,
  PlantaoPrintMonthItem,
  PlantaoShiftSlotInfo,
  PlantaoVacationRebalancingSuggestion,
  buildPlantaoCompetitorsWithSubstitute,
  extractSelectableNameTokens,
  formatDateBr,
  formatDateStr,
  formatHolidayBadgeLabel,
  formatNightHoursFromMinutes,
  generatePlantaoTimelineCalendarMonth,
  getLunarPhaseInfo,
  getPhoneticTeamName,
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
import { TopLayerAlert } from './TopLayerAlert';
import {
  ModalImprimirEscala,
  PrintEscalaOptions,
  enumerateYearMonths
} from './ModalImprimirEscala';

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
  const [modoExibicao, setModoExibicao] = useState<PlantaoEscalaModoExibicao>('USUARIOS');
  const [gruposLivres, setGruposLivres] = useState<PlantaoGrupoLivre[]>([]);
  const [draftGroupUserIds, setDraftGroupUserIds] = useState<string[]>([]);
  const [nomesEscalaPorUsuario, setNomesEscalaPorUsuario] = useState<Record<string, string>>({});
  const [remanejamentosFerias, setRemanejamentosFerias] = useState<PlantaoRemanejamentoFerias[]>([]);
  const [selectedDonorByFeriasKey, setSelectedDonorByFeriasKey] = useState<Record<string, string>>({});
  const [selectedMandatorySubByVacId, setSelectedMandatorySubByVacId] = useState<Record<string, string>>({});
  const [revertWarningMsg, setRevertWarningMsg] = useState('');

  // Formulário "Fazer Substituição de Férias / Distribuição nas Equipes" (disponível a qualquer momento)
  const [showManualSubForm, setShowManualSubForm] = useState(false);
  const [manualSubMode, setManualSubMode] = useState<'FERIAS' | 'DISTRIBUICAO'>('FERIAS');
  const [manualSubFeriasKey, setManualSubFeriasKey] = useState('');
  const [manualSubTargetCompId, setManualSubTargetCompId] = useState('');
  const [manualSubDonorUserId, setManualSubDonorUserId] = useState('');
  const [manualSubDataInicio, setManualSubDataInicio] = useState('');
  const [manualSubDataRetorno, setManualSubDataRetorno] = useState('');
  const [manualSubMotivo, setManualSubMotivo] = useState('');

  const [dataInicio, setDataInicio] = useState<string>(getTodayIso());
  const [horaInicioDiurno, setHoraInicioDiurno] = useState<string>('07:00');
  const [horaInicioNoturno, setHoraInicioNoturno] = useState<string>('19:00');
  const [competidorInicioId, setCompetidorInicioId] = useState<string>('');
  const [ordemCompetidores, setOrdemCompetidores] = useState<string[]>([]);

  // Calendar month view — always opens on current month (mês vigente)
  const todayDate = new Date();
  const [viewYear, setViewYear] = useState<number>(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(todayDate.getMonth() + 1);
  const [monthYearPickerMode, setMonthYearPickerMode] = useState<'closed' | 'month' | 'year'>('closed');
  const [pickerYear, setPickerYear] = useState<number>(todayDate.getFullYear());
  const pickerContainerRef = useRef<HTMLDivElement | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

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

  const weatherDataset = usePlantaoWeatherForecast(
    selectedUnit?.cidade || selectedDepartment?.cidade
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
    const loadedModo: PlantaoEscalaModoExibicao = esc.modoExibicao === 'EQUIPES' ? 'EQUIPES' : 'USUARIOS';
    setModoExibicao(loadedModo);
    const loadedGrupos: PlantaoGrupoLivre[] =
      Array.isArray(esc.gruposLivres) && esc.gruposLivres.length > 0
        ? esc.gruposLivres.map((g, idx) => ({
            id: g.id || `grp-${idx + 1}`,
            nome: loadedModo === 'EQUIPES' ? g.nome || getPhoneticTeamName(idx) : g.nome,
            userIds: Array.isArray(g.userIds) ? [...g.userIds] : []
          }))
        : Array.isArray(esc.binomios) && esc.binomios.length > 0
          ? esc.binomios.map((b) => ({ id: b.id, userIds: [...b.userIds] }))
          : [];
    setGruposLivres(loadedGrupos);
    setDraftGroupUserIds([]);
    setNomesEscalaPorUsuario(
      esc.nomesEscalaPorUsuario && typeof esc.nomesEscalaPorUsuario === 'object'
        ? { ...esc.nomesEscalaPorUsuario }
        : {}
    );
    setRemanejamentosFerias(
      Array.isArray(esc.remanejamentosFerias) ? [...esc.remanejamentosFerias] : []
    );
    setSelectedDonorByFeriasKey({});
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
    const isPatUnit = Boolean(uObj?.possuiPlantao && uObj?.tipoPlantao === 'PATRIMONIAL');
    setNomeEscala(uObj ? `Escala de Plantão — ${uObj.name}` : 'Escala de Plantão 12x24 / 12x72');
    const unitEqs = allEquipesUnidade.filter((eq) => eq.unitId === uid && eq.concorreEscala);
    const hasMulti = unitEqs.some((eq) => (eq.escalaTipo || 'ESCALA_EQUIPES') === 'ESCALA_EQUIPES');
    const firstInd = unitEqs.find((eq) => eq.escalaTipo === 'ESCALA_INDIVIDUAL');
    if (!hasMulti && firstInd) {
      setTipoEscala('ESCALA_INDIVIDUAL');
      setEquipeUnicaId(firstInd.id);
      setSubstitutoUserId(isPatUnit ? '' : firstInd.substitutoUserId || '');
    } else {
      setTipoEscala('ESCALA_EQUIPES');
      setEquipeUnicaId(firstInd?.id || '');
      setSubstitutoUserId('');
    }
    setModoExibicao('USUARIOS');
    setGruposLivres([]);
    setDraftGroupUserIds([]);
    setNomesEscalaPorUsuario({});
    setRemanejamentosFerias([]);
    setSelectedDonorByFeriasKey({});
    setSelectedMandatorySubByVacId({});
    setRevertWarningMsg('');
    setShowManualSubForm(false);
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
        if (!isPatrimonialUnit && first?.substitutoUserId) {
          setSubstitutoUserId(first.substitutoUserId);
        }
      }
    }
  }, [tipoEscala, equipeUnicaId, equipesModoIndividual, isPatrimonialUnit]);

  const selectedIndividualTeam = useMemo(
    () => equipesModoIndividual.find((eq) => eq.id === equipeUnicaId) || null,
    [equipesModoIndividual, equipeUnicaId]
  );

  const canConfigureFreeScale =
    tipoEscala === 'ESCALA_INDIVIDUAL' &&
    Boolean(selectedIndividualTeam) &&
    (selectedIndividualTeam?.subequipes || []).length === 0;

  const derivedBinomios = useMemo<PlantaoBinomio[]>(() => {
    if (!canConfigureFreeScale) return [];
    return gruposLivres
      .filter((g) => Array.isArray(g.userIds) && g.userIds.length === 2)
      .map((g) => ({ id: g.id, userIds: [g.userIds[0], g.userIds[1]] as [string, string] }));
  }, [canConfigureFreeScale, gruposLivres]);

  const builtCompetitors = useMemo(() => {
    return buildPlantaoCompetitorsWithSubstitute({
      tipoEscala,
      equipes: unitEquipes,
      equipeUnicaId,
      substitutoUserId: substitutoUserId || selectedIndividualTeam?.substitutoUserId || null,
      binomios: derivedBinomios,
      gruposLivres: canConfigureFreeScale ? gruposLivres : [],
      modoExibicao: canConfigureFreeScale ? modoExibicao : 'USUARIOS',
      nomesEscalaPorUsuario: canConfigureFreeScale ? nomesEscalaPorUsuario : {},
      isPatrimonial: isPatrimonialUnit,
      allUsersById,
      ordemCompetidores
    });
  }, [
    tipoEscala,
    unitEquipes,
    equipeUnicaId,
    substitutoUserId,
    derivedBinomios,
    canConfigureFreeScale,
    gruposLivres,
    modoExibicao,
    nomesEscalaPorUsuario,
    isPatrimonialUnit,
    selectedIndividualTeam,
    allUsersById,
    ordemCompetidores
  ]);

  const { competitors, substituteCompetitor, allIndividualCandidates } = builtCompetitors;

  const groupedUserIdsSet = useMemo(() => {
    const set = new Set<string>();
    for (const g of gruposLivres) {
      for (const uid of g.userIds) set.add(uid);
    }
    return set;
  }, [gruposLivres]);

  const ungroupedUsers = useMemo(
    () => allIndividualCandidates.filter((m) => !groupedUserIdsSet.has(m.userId)),
    [allIndividualCandidates, groupedUserIdsSet]
  );

  const handleSwitchModoExibicao = (nextMode: PlantaoEscalaModoExibicao) => {
    if (nextMode === modoExibicao) return;
    setModoExibicao(nextMode);
    setDraftGroupUserIds([]);
    if (nextMode === 'EQUIPES') {
      // Converte grupos atuais e solos em equipes fonéticas (Alfa, Bravo, Charlie...)
      setGruposLivres((prev) => {
        const existingMulti = prev.filter((g) => g.userIds.length > 0);
        const alreadyPlaced = new Set<string>();
        const teams: PlantaoGrupoLivre[] = existingMulti.map((g, idx) => {
          g.userIds.forEach((uid) => alreadyPlaced.add(uid));
          return {
            id: g.id,
            nome: getPhoneticTeamName(idx),
            userIds: [...g.userIds]
          };
        });
        for (const cand of allIndividualCandidates) {
          if (!alreadyPlaced.has(cand.userId)) {
            const nextIdx = teams.length;
            teams.push({
              id: `eq-fon-${nextIdx + 1}-${Date.now()}-${cand.userId}`,
              nome: getPhoneticTeamName(nextIdx),
              userIds: [cand.userId]
            });
          }
        }
        return teams;
      });
    } else {
      // Ao voltar para modo USUARIOS, mantém apenas grupos com 2+ integrantes (solos voltam a ser individuais automáticos)
      setGruposLivres((prev) =>
        prev
          .filter((g) => g.userIds.length >= 2)
          .map((g) => ({ id: g.id, userIds: [...g.userIds] }))
      );
    }
  };

  const handleToggleDraftGroupUser = (userId: string) => {
    setDraftGroupUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleCreateFreeGroup = () => {
    const validIds = draftGroupUserIds.filter((uid) => !groupedUserIdsSet.has(uid));
    if (validIds.length < 2) return;
    const newGroup: PlantaoGrupoLivre = {
      id: `grp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userIds: validIds
    };
    setGruposLivres((prev) => [...prev, newGroup]);
    setDraftGroupUserIds([]);
  };

  const handleRemoveFreeGroup = (groupId: string) => {
    setGruposLivres((prev) => {
      const next = prev.filter((g) => g.id !== groupId);
      if (modoExibicao === 'EQUIPES') {
        return next.map((g, idx) => ({ ...g, nome: getPhoneticTeamName(idx) }));
      }
      return next;
    });
  };

  const handleAddPhoneticTeam = (initialUserIds: string[] = []) => {
    setGruposLivres((prev) => {
      const idx = prev.length;
      return [
        ...prev,
        {
          id: `eq-fon-${idx + 1}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          nome: getPhoneticTeamName(idx),
          userIds: initialUserIds
        }
      ];
    });
  };

  const handleAddUserToPhoneticTeam = (teamId: string, userId: string) => {
    if (!userId) return;
    setGruposLivres((prev) =>
      prev.map((g) => {
        const cleaned = g.userIds.filter((uid) => uid !== userId);
        if (g.id === teamId) {
          return { ...g, userIds: [...cleaned, userId] };
        }
        return { ...g, userIds: cleaned };
      })
    );
  };

  const handleRemoveUserFromPhoneticTeam = (teamId: string, userId: string) => {
    setGruposLivres((prev) =>
      prev.map((g) =>
        g.id === teamId ? { ...g, userIds: g.userIds.filter((uid) => uid !== userId) } : g
      )
    );
  };

  const handleSelectUserScaleName = (userId: string, fullName: string, token: string) => {
    setNomesEscalaPorUsuario((prev) => {
      const next = { ...prev };
      if (!token || !isCustomScaleDisplayName(fullName, token)) {
        delete next[userId];
      } else {
        next[userId] = token;
      }
      return next;
    });
  };

  const isSixUserSubstituteTeam =
    !isPatrimonialUnit &&
    tipoEscala === 'ESCALA_INDIVIDUAL' &&
    Boolean(selectedIndividualTeam) &&
    (selectedIndividualTeam?.membros || []).length === 6 &&
    (selectedIndividualTeam?.subequipes || []).length === 0 &&
    modoExibicao !== 'EQUIPES' &&
    !gruposLivres.some((g) => g.userIds.length >= 2);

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
    const cleanGruposLivres = canConfigureFreeScale
      ? gruposLivres
          .filter((g) => g.userIds.length > 0)
          .map((g, idx) =>
            modoExibicao === 'EQUIPES'
              ? { ...g, nome: g.nome || getPhoneticTeamName(idx) }
              : { id: g.id, userIds: g.userIds }
          )
      : [];
    const draftConfig: PlantaoEscalaConfig = {
      id: activeEscalaId || '__draft__',
      unitId: selectedUnitId,
      departmentId: selectedUnit?.departmentId || currentUser.departmentId,
      nome: nomeEscala.trim() || 'Escala de Plantão',
      tipoEscala,
      equipeUnicaId: tipoEscala === 'ESCALA_INDIVIDUAL' ? equipeUnicaId || null : null,
      substitutoUserId: isSixUserSubstituteTeam
        ? substituteCompetitor?.id || null
        : substitutoUserId || null,
      binomios: derivedBinomios,
      modoExibicao: canConfigureFreeScale ? modoExibicao : 'USUARIOS',
      gruposLivres: cleanGruposLivres,
      nomesEscalaPorUsuario: canConfigureFreeScale ? nomesEscalaPorUsuario : {},
      remanejamentosFerias: !isSixUserSubstituteTeam ? remanejamentosFerias : [],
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
    canConfigureFreeScale,
    substitutoUserId,
    derivedBinomios,
    modoExibicao,
    gruposLivres,
    nomesEscalaPorUsuario,
    remanejamentosFerias,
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
      isPatrimonial: isPatrimonialUnit,
      holidayLocation: selectedUnit
        ? { estado: selectedUnit.estado, cidade: selectedUnit.cidade }
        : undefined
    });
  }, [
    effectiveVersionsForCalendar,
    viewYear,
    viewMonth,
    unitEquipes,
    allUsersById,
    feriasList,
    afastamentosList,
    isPatrimonialUnit,
    selectedUnit
  ]);

  const schedule = timelineResult.schedule;
  const rebalancingPlan = schedule.rebalancingPlan || {
    activeTransfers: [],
    pendingSuggestions: [],
    returnSuggestions: [],
    mandatoryVacancies: []
  };
  const activeDisplayVersion = timelineResult.primaryVersion;
  const displayCompetitors =
    timelineResult.competitors.length > 0 ? timelineResult.competitors : competitors;
  const displaySubstitute = timelineResult.substituteCompetitor ?? substituteCompetitor;

  const allScheduleMembersList = useMemo(() => {
    const map = new Map<
      string,
      { userId: string; name: string; masp?: string; compId: string; compLabel: string; compSize: number }
    >();
    for (const c of displayCompetitors) {
      for (const m of c.membros) {
        if (!map.has(m.userId)) {
          map.set(m.userId, {
            userId: m.userId,
            name: m.name,
            masp: m.masp,
            compId: c.id,
            compLabel: c.abreviacao,
            compSize: c.membros.length
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [displayCompetitors]);

  const scheduleMemberFeriasOptions = useMemo(() => {
    const memberById = new Map<string, (typeof allScheduleMembersList)[number]>(
      allScheduleMembersList.map((m) => [m.userId, m])
    );
    return feriasList
      .filter((f) => f.userId && f.dataInicio && f.dataRetorno && memberById.has(f.userId))
      .map((f) => {
        const mem = memberById.get(f.userId)!;
        return {
          key: `${f.id}::${f.userId}`,
          feriasId: f.id,
          userId: f.userId,
          userName: mem.name,
          masp: mem.masp,
          compId: mem.compId,
          compLabel: mem.compLabel,
          dataInicio: f.dataInicio,
          dataRetorno: f.dataRetorno
        };
      })
      .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
  }, [feriasList, allScheduleMembersList]);

  const canUseVacationRebalancing = !isSixUserSubstituteTeam && displayCompetitors.length >= 2;

  const handleOpenManualSubForm = () => {
    if (showManualSubForm) {
      setShowManualSubForm(false);
      return;
    }
    const monthStart = formatDateStr(viewYear, viewMonth, 1);
    const daysTotal = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const monthEnd = formatDateStr(viewYear, viewMonth, daysTotal);
    const monthFerias =
      scheduleMemberFeriasOptions.find((f) => f.dataInicio <= monthEnd && f.dataRetorno > monthStart) ||
      scheduleMemberFeriasOptions[0] ||
      null;
    if (monthFerias) {
      setManualSubMode('FERIAS');
      setManualSubFeriasKey(monthFerias.key);
      setManualSubTargetCompId(monthFerias.compId);
      setManualSubDataInicio(monthFerias.dataInicio);
      setManualSubDataRetorno(monthFerias.dataRetorno);
      setManualSubMotivo('');
    } else {
      setManualSubMode('DISTRIBUICAO');
      setManualSubFeriasKey('');
      setManualSubTargetCompId(displayCompetitors[0]?.id || '');
      setManualSubDataInicio(monthStart);
      setManualSubDataRetorno(monthEnd);
      setManualSubMotivo('Distribuição nas equipes');
    }
    setManualSubDonorUserId('');
    setShowManualSubForm(true);
  };

  const handleSelectManualFerias = (fKey: string) => {
    setManualSubFeriasKey(fKey);
    const found = scheduleMemberFeriasOptions.find((f) => f.key === fKey);
    if (found) {
      setManualSubTargetCompId(found.compId);
      setManualSubDataInicio(found.dataInicio);
      setManualSubDataRetorno(found.dataRetorno);
      if (manualSubDonorUserId === found.userId) setManualSubDonorUserId('');
    }
  };

  const handleSubmitManualSubstitution = () => {
    setErrorMsg('');
    if (!manualSubTargetCompId) {
      setErrorMsg('Selecione a equipe ou plantonista que receberá a substituição.');
      return;
    }
    if (!manualSubDonorUserId) {
      setErrorMsg('Escolha obrigatoriamente o policial substituto que será remanejado.');
      return;
    }
    if (!manualSubDataInicio || !manualSubDataRetorno || manualSubDataRetorno <= manualSubDataInicio) {
      setErrorMsg('Informe uma data de início e uma data de retorno válidas (retorno posterior ao início).');
      return;
    }
    const donorComp = displayCompetitors.find(
      (c) => c.id !== manualSubTargetCompId && c.membros.some((m) => m.userId === manualSubDonorUserId)
    );
    const targetComp = displayCompetitors.find((c) => c.id === manualSubTargetCompId);
    if (!donorComp || !targetComp) {
      setErrorMsg('O policial substituto deve pertencer a outra equipe/plantão diferente do destino.');
      return;
    }

    const linkedFer =
      manualSubMode === 'FERIAS'
        ? scheduleMemberFeriasOptions.find((f) => f.key === manualSubFeriasKey) || null
        : null;

    if (manualSubMode === 'FERIAS' && linkedFer && linkedFer.userId === manualSubDonorUserId) {
      setErrorMsg('O policial substituto não pode ser o mesmo policial que está em férias.');
      return;
    }

    const feriasIdVal = linkedFer ? linkedFer.feriasId : `manual-dist-${Date.now()}`;
    const vacationUserIdVal = linkedFer ? linkedFer.userId : '';
    const motivoVal =
      manualSubMode === 'DISTRIBUICAO'
        ? manualSubMotivo.trim() || 'Distribuição nas equipes'
        : undefined;

    const nextItem: PlantaoRemanejamentoFerias = {
      id: `rem-${feriasIdVal}-${manualSubDonorUserId}`,
      feriasId: feriasIdVal,
      vacationUserId: vacationUserIdVal,
      targetCompetitorId: targetComp.id,
      donorUserId: manualSubDonorUserId,
      donorCompetitorId: donorComp.id,
      dataInicio: manualSubDataInicio,
      dataRetorno: manualSubDataRetorno,
      origem: 'MANUAL',
      retornoConfirmado: false,
      revertidoSemSubstituto: false,
      ...(motivoVal ? { motivo: motivoVal } : {})
    };

    setRemanejamentosFerias((prev) => [
      ...prev.filter((r) =>
        vacationUserIdVal
          ? !(r.feriasId === feriasIdVal && r.vacationUserId === vacationUserIdVal)
          : r.id !== nextItem.id
      ),
      nextItem
    ]);
    setRevertWarningMsg('');
    setShowManualSubForm(false);
    const donorName = allUsersById.get(manualSubDonorUserId)?.name || 'Policial';
    setSuccessMsg(
      linkedFer
        ? `Substituição de férias aplicada: ${donorName} (de ${donorComp.abreviacao}) assumirá os plantões de ${linkedFer.userName} (${targetComp.abreviacao}) de ${formatDateBr(manualSubDataInicio)} a ${formatDateBr(manualSubDataRetorno)}. Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
        : `Distribuição aplicada: ${donorName} (de ${donorComp.abreviacao}) remanejado para ${targetComp.abreviacao} de ${formatDateBr(manualSubDataInicio)} a ${formatDateBr(manualSubDataRetorno)}. Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
    );
  };

  const handleApplyVacationSuggestion = (
    sug: PlantaoVacationRebalancingSuggestion,
    chosenDonorUserId?: string
  ) => {
    const key = `${sug.feriasId}::${sug.vacationUserId}`;
    const targetDonorUid = chosenDonorUserId || selectedDonorByFeriasKey[key] || sug.suggestedDonor.userId;
    const donorOpt =
      sug.eligibleDonors.find((d) => d.userId === targetDonorUid) || sug.suggestedDonor;
    const isDefault = donorOpt.userId === sug.suggestedDonor.userId;
    const nextItem: PlantaoRemanejamentoFerias = {
      id: `rem-${sug.feriasId}-${donorOpt.userId}`,
      feriasId: sug.feriasId,
      vacationUserId: sug.vacationUserId,
      targetCompetitorId: sug.targetCompetitorId,
      donorUserId: donorOpt.userId,
      donorCompetitorId: donorOpt.donorCompetitorId,
      dataInicio: sug.dataInicio,
      dataRetorno: sug.dataRetorno,
      origem: isDefault ? 'SUGERIDO_ACEITO' : 'MANUAL',
      retornoConfirmado: false,
      revertidoSemSubstituto: false
    };
    setRemanejamentosFerias((prev) => [
      ...prev.filter(
        (r) => !(r.feriasId === sug.feriasId && r.vacationUserId === sug.vacationUserId)
      ),
      nextItem
    ]);
    setRevertWarningMsg('');
    setSuccessMsg(
      `Substituição aplicada: ${donorOpt.userName} assumirá os plantões de ${sug.vacationUserName} (${formatDateBr(sug.dataInicio)} a ${formatDateBr(sug.dataRetorno)}) sem plantões extras. Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
    );
  };

  const handleApplyMandatorySubstitute = (vac: PlantaoMandatoryVacancy) => {
    setErrorMsg('');
    const chosenId = selectedMandatorySubByVacId[vac.id] || '';
    if (!chosenId) {
      setErrorMsg(
        `Escolha obrigatoriamente um policial substituto para cobrir ${vac.targetCompetitorLabel} (${formatDateBr(vac.dataInicio)} a ${formatDateBr(vac.dataRetorno)}). Não pode existir um dia sem plantonista.`
      );
      return;
    }
    const donorComp = displayCompetitors.find(
      (c) => c.id !== vac.targetCompetitorId && c.membros.some((m) => m.userId === chosenId)
    );
    if (!donorComp) {
      setErrorMsg('O substituto selecionado precisa pertencer a outra equipe/plantão.');
      return;
    }
    const nextItem: PlantaoRemanejamentoFerias = {
      id: `rem-${vac.feriasId}-${chosenId}`,
      feriasId: vac.feriasId,
      vacationUserId: vac.vacationUserId,
      targetCompetitorId: vac.targetCompetitorId,
      donorUserId: chosenId,
      donorCompetitorId: donorComp.id,
      dataInicio: vac.dataInicio,
      dataRetorno: vac.dataRetorno,
      origem: 'MANUAL',
      retornoConfirmado: false,
      revertidoSemSubstituto: false
    };
    setRemanejamentosFerias((prev) => [
      ...prev.filter((r) =>
        vac.vacationUserId
          ? !(r.feriasId === vac.feriasId && r.vacationUserId === vac.vacationUserId)
          : r.feriasId !== vac.feriasId
      ),
      nextItem
    ]);
    setSelectedMandatorySubByVacId((prev) => {
      const copy = { ...prev };
      delete copy[vac.id];
      return copy;
    });
    setRevertWarningMsg('');
    const donorName = allUsersById.get(chosenId)?.name || 'Policial';
    setSuccessMsg(
      `Substituto obrigatório definido: ${donorName} (de ${donorComp.abreviacao}) assumirá ${vac.targetCompetitorLabel} (${formatDateBr(vac.dataInicio)} a ${formatDateBr(vac.dataRetorno)}). Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
    );
  };

  const handleChangeActiveTransferDonor = (
    tr: PlantaoActiveVacationTransfer,
    newDonorUserId: string
  ) => {
    if (!newDonorUserId) return;
    const donorComp = displayCompetitors.find(
      (c) => c.id !== tr.targetCompetitorId && c.membros.some((m) => m.userId === newDonorUserId)
    );
    if (!donorComp) return;
    const nextItem: PlantaoRemanejamentoFerias = {
      id: `rem-${tr.feriasId}-${newDonorUserId}`,
      feriasId: tr.feriasId,
      vacationUserId: tr.vacationUserId,
      targetCompetitorId: tr.targetCompetitorId,
      donorUserId: newDonorUserId,
      donorCompetitorId: donorComp.id,
      dataInicio: tr.dataInicio,
      dataRetorno: tr.dataRetorno,
      origem: 'MANUAL',
      retornoConfirmado: false,
      revertidoSemSubstituto: false,
      ...(tr.motivo ? { motivo: tr.motivo } : {})
    };
    setRemanejamentosFerias((prev) => [
      ...prev.filter((r) =>
        tr.vacationUserId
          ? !(r.feriasId === tr.feriasId && r.vacationUserId === tr.vacationUserId)
          : r.id !== tr.id
      ),
      nextItem
    ]);
    setRevertWarningMsg('');
    const donorName = allUsersById.get(newDonorUserId)?.name || 'Policial';
    setSuccessMsg(
      `Substituto alterado para ${donorName} (remanejado de ${donorComp.abreviacao}). Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
    );
  };

  const willRevertLeaveTargetEmpty = (tr: PlantaoActiveVacationTransfer): boolean => {
    const targetComp = displayCompetitors.find((c) => c.id === tr.targetCompetitorId);
    if (!targetComp) return false;
    const todayIso = getTodayIso();
    // Se a cobertura já terminou antes de hoje e fora do mês visualizado, não gera vazio pendente
    const monthStart = formatDateStr(viewYear, viewMonth, 1);
    const daysTotal = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const monthEndExcl = formatDateStr(viewYear, viewMonth, daysTotal) + 'Z';
    const overlapsFutureOrViewed =
      tr.dataRetorno > todayIso || (tr.dataInicio < monthEndExcl && tr.dataRetorno > monthStart);
    if (!overlapsFutureOrViewed) return false;

    const isAbsentInTrWindow = (uid: string) => {
      const onFerias = feriasList.some(
        (f) => f.userId === uid && f.dataInicio < tr.dataRetorno && f.dataRetorno > tr.dataInicio
      );
      if (onFerias) return true;
      const onAfast = afastamentosList.some(
        (a) =>
          a.ativo &&
          a.userId === uid &&
          !(isPatrimonialUnit && a.podeParticiparPlantaoPatrimonial === true) &&
          a.dataInicio < tr.dataRetorno &&
          (!a.dataFim || a.dataFim >= tr.dataInicio)
      );
      return onAfast;
    };

    const naturalActive = targetComp.membros.filter((m) => !isAbsentInTrWindow(m.userId)).length;
    const otherIncoming = rebalancingPlan.activeTransfers.filter(
      (other) =>
        other.id !== tr.id &&
        other.targetCompetitorId === tr.targetCompetitorId &&
        other.dataInicio < tr.dataRetorno &&
        other.dataRetorno > tr.dataInicio
    ).length;
    const otherOutgoing = rebalancingPlan.activeTransfers.filter(
      (other) =>
        other.id !== tr.id &&
        other.donorCompetitorId === tr.targetCompetitorId &&
        other.dataInicio < tr.dataRetorno &&
        other.dataRetorno > tr.dataInicio
    ).length;

    return Math.max(0, naturalActive + otherIncoming - otherOutgoing) === 0;
  };

  const handleRevertTransferToOriginal = (tr: PlantaoActiveVacationTransfer) => {
    setErrorMsg('');
    setSuccessMsg('');
    const leavesEmpty = willRevertLeaveTargetEmpty(tr);

    if (leavesEmpty) {
      // Reverte para a escala original, mantendo o vazio persistente na escala e exigindo substituto obrigatório
      const revertedRecord: PlantaoRemanejamentoFerias = {
        id: tr.id,
        feriasId: tr.feriasId,
        vacationUserId: tr.vacationUserId,
        targetCompetitorId: tr.targetCompetitorId,
        donorUserId: tr.donorUserId,
        donorCompetitorId: tr.donorCompetitorId,
        dataInicio: tr.dataInicio,
        dataRetorno: tr.dataRetorno,
        origem: tr.origem,
        retornoConfirmado: false,
        revertidoSemSubstituto: true,
        ...(tr.motivo ? { motivo: tr.motivo } : {})
      };
      setRemanejamentosFerias((prev) => [
        ...prev.filter((r) =>
          tr.vacationUserId
            ? !(r.feriasId === tr.feriasId && r.vacationUserId === tr.vacationUserId)
            : r.id !== tr.id
        ),
        revertedRecord
      ]);
      const warnText = `Atenção: escala revertida para a original, mas o plantão ${tr.targetCompetitorLabel} (${formatDateBr(tr.dataInicio)} a ${formatDateBr(tr.dataRetorno)}) ficou sem nenhum plantonista! Não pode existir um dia sem um plantonista — o vazio permanecerá na escala e a substituição é obrigatória. Escolha obrigatoriamente um substituto abaixo.`;
      setRevertWarningMsg(warnText);
      setErrorMsg(warnText);
      return;
    }

    // Não deixa dia vazio: reverte normalmente para a escala original
    if (tr.origem === 'AUTO_DESIGNADO') {
      const confirmedReturn: PlantaoRemanejamentoFerias = {
        id: tr.id,
        feriasId: tr.feriasId,
        vacationUserId: tr.vacationUserId,
        targetCompetitorId: tr.targetCompetitorId,
        donorUserId: tr.donorUserId,
        donorCompetitorId: tr.donorCompetitorId,
        dataInicio: tr.dataInicio,
        dataRetorno: tr.dataRetorno,
        origem: tr.origem,
        retornoConfirmado: true,
        revertidoSemSubstituto: false
      };
      setRemanejamentosFerias((prev) => [
        ...prev.filter((r) => !(r.feriasId === tr.feriasId && r.vacationUserId === tr.vacationUserId)),
        confirmedReturn
      ]);
    } else {
      setRemanejamentosFerias((prev) =>
        prev.filter((r) =>
          tr.vacationUserId
            ? !(r.feriasId === tr.feriasId && r.vacationUserId === tr.vacationUserId)
            : r.id !== tr.id
        )
      );
    }
    setRevertWarningMsg('');
    setSuccessMsg(
      `Remanejamento de ${tr.donorUserName} revertido para a escala original. Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
    );
  };

  const handleConfirmReturnToOriginal = (feriasId: string, vacationUserId: string) => {
    const activeMatch = rebalancingPlan.activeTransfers.find(
      (t) => t.feriasId === feriasId && t.vacationUserId === vacationUserId
    );
    if (activeMatch && !activeMatch.isEndedInPeriod && willRevertLeaveTargetEmpty(activeMatch)) {
      handleRevertTransferToOriginal(activeMatch);
      return;
    }
    setRemanejamentosFerias((prev) =>
      prev.map((r) =>
        r.feriasId === feriasId && r.vacationUserId === vacationUserId
          ? { ...r, retornoConfirmado: true, revertidoSemSubstituto: false }
          : r
      )
    );
    setSuccessMsg(
      `Retorno à escala original confirmado. Clique em "${activeEscalaId ? 'Atualizar Escala' : 'Salvar Escala'}" para gravar.`
    );
  };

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

    // Validação obrigatória: não pode existir um dia/turno sem plantonista por férias ou reversão
    const vacantVacationDaysInMonth = schedule.daysInMonth.filter(
      (d) =>
        !d.isBeforeStart &&
        ((d.diurnoInfo.isVacationVacant && !d.diurnoInfo.competitor) ||
          (d.noturnoInfo.isVacationVacant && !d.noturnoInfo.competitor))
    );
    const hasRevertedPending = remanejamentosFerias.some((r) => r.revertidoSemSubstituto);
    if (
      canUseVacationRebalancing &&
      (rebalancingPlan.mandatoryVacancies.length > 0 ||
        vacantVacationDaysInMonth.length > 0 ||
        hasRevertedPending)
    ) {
      const msg =
        'Não é possível salvar a escala: não pode existir um dia sem nenhum plantonista. O vazio persiste na escala e a substituição é obrigatória — escolha obrigatoriamente um substituto na seção "Substituição e Remanejamento Inteligente de Férias".';
      setRevertWarningMsg(msg);
      setErrorMsg(msg);
      return;
    }

    setSaving(true);
    try {
      const cleanGruposLivres = canConfigureFreeScale
        ? gruposLivres
            .filter((g) => g.userIds.length > 0)
            .map((g, idx) =>
              modoExibicao === 'EQUIPES'
                ? { ...g, nome: g.nome || getPhoneticTeamName(idx) }
                : { id: g.id, userIds: g.userIds }
            )
        : [];
      const payload = {
        unitId: selectedUnitId,
        nome: nomeEscala.trim(),
        tipoEscala,
        equipeUnicaId: tipoEscala === 'ESCALA_INDIVIDUAL' ? equipeUnicaId || null : null,
        substitutoUserId: isSixUserSubstituteTeam
          ? substituteCompetitor?.id || null
          : substitutoUserId || null,
        binomios: derivedBinomios,
        modoExibicao: canConfigureFreeScale ? modoExibicao : ('USUARIOS' as PlantaoEscalaModoExibicao),
        gruposLivres: cleanGruposLivres,
        nomesEscalaPorUsuario: canConfigureFreeScale ? nomesEscalaPorUsuario : {},
        remanejamentosFerias: !isSixUserSubstituteTeam
          ? remanejamentosFerias.filter((r) => !r.revertidoSemSubstituto)
          : [],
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
    setShowPrintModal(true);
  };

  const handleConfirmPrint = (options: PrintEscalaOptions) => {
    if (!selectedUnit) return;
    const holidayLocation = { estado: selectedUnit.estado, cidade: selectedUnit.cidade };
    const yearMonths = enumerateYearMonths(
      options.startYear,
      options.startMonth,
      options.endYear,
      options.endMonth
    );

    const monthsToPrint: PlantaoPrintMonthItem[] = yearMonths.map(({ year, month }) => {
      const res = generatePlantaoTimelineCalendarMonth({
        versions: effectiveVersionsForCalendar,
        year,
        month,
        equipes: unitEquipes,
        allUsersById,
        feriasList,
        afastamentosList,
        isPatrimonial: isPatrimonialUnit,
        holidayLocation
      });
      const mCfg = res.primaryVersion;
      const mComps = res.competitors.length > 0 ? res.competitors : competitors;
      const mStartCompId = mCfg?.competidorInicioId || effectiveStartCompetitorId;
      const startComp = mComps.find((c) => c.id === mStartCompId);
      return {
        titulo: (mCfg?.nome || nomeEscala).trim() || 'Escala de Plantões',
        dataInicio: mCfg?.dataInicio || dataInicio,
        horaDiurno: mCfg?.horaInicioDiurno || horaInicioDiurno,
        horaNoturno: mCfg?.horaInicioNoturno || horaInicioNoturno,
        competidorInicioLabel: startComp ? `${startComp.nome} (${startComp.abreviacao})` : '—',
        schedule: res.schedule,
        competitors: mComps
      };
    });

    const firstItem = monthsToPrint[0];
    if (!firstItem) return;

    const activeIndTeam =
      tipoEscala === 'ESCALA_INDIVIDUAL'
        ? equipesModoIndividual.find((eq) => eq.id === equipeUnicaId)
        : null;
    const tipoLabel =
      tipoEscala === 'ESCALA_EQUIPES'
        ? 'Escala de Equipes'
        : `Escala da Equipe Atual (${activeIndTeam ? getEquipeCitationName(activeIndTeam) : 'Individual'})`;

    printPlantaoEscala({
      titulo: firstItem.titulo,
      unidadeNome: getUnitDisplayName(selectedUnit),
      departamentoNome: selectedDepartment?.name,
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
        tooltipParts.push(
          slot.statusNote
            ? slot.statusNote
            : `Substituto cobrindo: ${slot.replacedCompetitor.nome} (Férias/Afastamento)`
        );
      } else if (slot.statusNote) {
        tooltipParts.push(slot.statusNote);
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
          className={`min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border text-[11px] ${periodTheme.bgClass} ${periodTheme.borderClass} ${periodTheme.textClass}`}
        >
          {renderShiftPrefix(prefix, dateStr)}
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
            {!slot.isSubstitution && slot.vacationMemberNames.length === 0 && slot.statusNote && (
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 shrink-0" title={slot.statusNote} />
            )}
          </span>
        </div>
      );
    }

    if (slot.isVacationVacant && slot.replacedCompetitor) {
      const vacTooltip = [
        `${prefix === 'D' ? 'Diurno' : 'Noturno'}: ${slot.statusNote || `${slot.replacedCompetitor.nome} em Férias`} — Dia sem plantonista! Substituição obrigatória.`
      ];
      if (lunarInfo) {
        vacTooltip.push(`Fase lunar: ${lunarInfo.label} (${lunarInfo.illuminationPct}%)`);
      }
      if (weatherLine) {
        vacTooltip.push(weatherLine);
      }
      return (
        <div
          title={vacTooltip.join('\n')}
          className="min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border-2 border-dashed border-rose-500/80 bg-rose-500/15 text-[10px] text-rose-200"
        >
          {renderShiftPrefix(prefix, dateStr)}
          <span className="truncate font-bold">Vago • {slot.replacedCompetitor.abreviacao}</span>
        </div>
      );
    }

    if (slot.isAfastadoVacant && slot.replacedCompetitor && !slot.hiddenAfastado) {
      const afastTooltip = [
        `${prefix === 'D' ? 'Diurno' : 'Noturno'}: ${slot.replacedCompetitor.nome} Afastado`
      ];
      if (lunarInfo) {
        afastTooltip.push(`Fase lunar: ${lunarInfo.label} (${lunarInfo.illuminationPct}%)`);
      }
      if (weatherLine) {
        afastTooltip.push(weatherLine);
      }
      return (
        <div
          title={afastTooltip.join('\n')}
          className="min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-rose-500/50 bg-rose-500/10 text-[10px] text-rose-200"
        >
          {renderShiftPrefix(prefix, dateStr)}
          <span className="truncate font-semibold">{slot.replacedCompetitor.abreviacao} (Afast.)</span>
        </div>
      );
    }

    const vagoTooltip = [
      lunarInfo ? `Fase lunar: ${lunarInfo.label} (${lunarInfo.illuminationPct}%)` : null,
      weatherLine
    ]
      .filter(Boolean)
      .join('\n') || undefined;

    return (
      <div
        title={vagoTooltip}
        className="min-h-[26px] flex items-center justify-between gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-700 text-[10px] text-slate-500"
      >
        {renderShiftPrefix(prefix, dateStr)}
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
              12h de trabalho • 24h de descanso • 12h de trabalho • {schedule.longRestHours}h de descanso. Integrado com férias regulamentares, férias-prêmio, afastamentos{isPatrimonialUnit ? ' e remanejamento inteligente de férias (sem plantões extras).' : ' e substituição de férias.'}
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
                      {getEquipeCitationName(eq)} ({(eq.membros || []).length} integrantes)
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
                const isStart = c.id === effectiveStartCompetitorId;
                return (
                  <div
                    key={c.id}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${PLANTAO_NEUTRAL_COMPETITOR_STYLE.chipClass}`}
                  >
                    <span className={`px-1.5 py-0.5 rounded font-mono font-black text-[10px] ${PLANTAO_NEUTRAL_COMPETITOR_STYLE.badgeClass}`}>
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

        {canConfigureFreeScale && allIndividualCandidates.length > 0 && (
          <div className="bg-amber-950/20 border border-amber-500/40 rounded-2xl p-4 space-y-4">
            {/* Header + Display Mode Switch */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-amber-500/20 pb-3.5">
              <div className="space-y-0.5">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-amber-400" />
                  Montagem Livre da Escala — Exibição e Agrupamentos ({allIndividualCandidates.length} servidor{allIndividualCandidates.length === 1 ? '' : 'es'})
                </h4>
                <p className="text-[11px] text-amber-100/80">
                  Combine livremente servidores sozinhos, em duplas, trios ou grupos, e defina se a escala exibirá o <strong>Nome dos Usuários</strong> ou <strong>Nome de Equipe (Alfa, Bravo, Charlie...)</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => handleSwitchModoExibicao('USUARIOS')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    modoExibicao === 'USUARIOS'
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-500/50'
                  } disabled:opacity-60`}
                >
                  Nome dos Usuários
                </button>
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => handleSwitchModoExibicao('EQUIPES')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    modoExibicao === 'EQUIPES'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                  } disabled:opacity-60`}
                >
                  Nome de Equipe (Alfa, Bravo...)
                </button>
              </div>
            </div>

            {modoExibicao === 'USUARIOS' ? (
              <div className="space-y-4">
                {/* Free grouping: duplas / trios / groups + remaining solos */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                        Duplas, Trios ou Grupos Livres (os demais concorrem sozinhos na mesma escala)
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Ex.: deixe 5 servidores sozinhos e forme 1 dupla com 2 servidores — no plantão seguinte entra 1 e no outro entram 2.
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                      {gruposLivres.filter((g) => g.userIds.length >= 2).length} grupo(s) • {ungroupedUsers.length} solo(s)
                    </span>
                  </div>

                  {gruposLivres.filter((g) => g.userIds.length >= 2).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {gruposLivres
                        .filter((g) => g.userIds.length >= 2)
                        .map((g, idx) => {
                          const labelTipo =
                            g.userIds.length === 2
                              ? 'Dupla'
                              : g.userIds.length === 3
                              ? 'Trio'
                              : `Grupo (${g.userIds.length})`;
                          const namesList = g.userIds.map((uid) => {
                            const cand = allIndividualCandidates.find((m) => m.userId === uid);
                            return cand?.name || uid;
                          });
                          return (
                            <div
                              key={g.id}
                              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-amber-500/40 text-xs text-slate-100"
                            >
                              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[10px]">
                                {labelTipo} #{idx + 1}
                              </span>
                              <span className="font-semibold">
                                {namesList.map((nm, nIdx) => (
                                  <React.Fragment key={nIdx}>
                                    {nIdx > 0 && <span className="text-amber-400 mx-1">+</span>}
                                    {nm}
                                  </React.Fragment>
                                ))}
                              </span>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFreeGroup(g.id)}
                                  className="p-0.5 rounded hover:bg-rose-500/20 text-rose-300 hover:text-rose-200"
                                  title="Desfazer grupo (integrantes voltam a concorrer sozinhos)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}

                  {canManage && ungroupedUsers.length >= 2 && (
                    <div className="space-y-2.5 pt-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Selecione 2, 3 ou mais servidores abaixo para concorrerem juntos no mesmo plantão:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ungroupedUsers.map((m) => {
                          const checked = draftGroupUserIds.includes(m.userId);
                          return (
                            <button
                              key={m.userId}
                              type="button"
                              onClick={() => handleToggleDraftGroupUser(m.userId)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs border transition flex items-center gap-1.5 ${
                                checked
                                  ? 'bg-amber-500/25 border-amber-400 text-amber-100 font-bold'
                                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] font-black border ${
                                  checked
                                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                                    : 'border-slate-600 text-transparent'
                                }`}
                              >
                                ✓
                              </span>
                              <span>{m.name}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={draftGroupUserIds.length < 2}
                          onClick={handleCreateFreeGroup}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {draftGroupUserIds.length === 2
                              ? 'Formar Dupla'
                              : draftGroupUserIds.length === 3
                              ? 'Formar Trio'
                              : draftGroupUserIds.length > 3
                              ? `Formar Grupo (${draftGroupUserIds.length})`
                              : 'Formar Dupla / Trio (selecione 2+)'}
                          </span>
                        </button>
                        {draftGroupUserIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setDraftGroupUserIds([])}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition"
                          >
                            Limpar seleção
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Scale Display Name selector per user */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                      Nome de Exibição na Escala (escolha qual parte do nome aparecerá no calendário)
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Quando o servidor tiver mais de um nome e for escolhido outro nome (ex.: <strong>Carvalho</strong>), a escala exibirá <strong>Carvalho</strong> e, nos documentos com nome completo, apenas <strong>Carvalho</strong> ficará em negrito.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {allIndividualCandidates.map((m) => {
                      const tokens = extractSelectableNameTokens(m.name);
                      const chosen = nomesEscalaPorUsuario[m.userId] || tokens[0] || '';
                      const isCustom = isCustomScaleDisplayName(m.name, chosen);
                      return (
                        <div
                          key={m.userId}
                          className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                            <span className="text-slate-200">
                              {splitFullNameForBoldScaleName(m.name, isCustom ? chosen : null).map((seg, i) =>
                                seg.bold ? (
                                  <strong key={i} className="font-black text-amber-300">
                                    {seg.text}
                                  </strong>
                                ) : (
                                  <React.Fragment key={i}>{seg.text}</React.Fragment>
                                )
                              )}
                            </span>
                            {isCustom && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold">
                                Escala: {chosen}
                              </span>
                            )}
                          </div>
                          {tokens.length > 1 ? (
                            <div className="flex flex-wrap gap-1">
                              {tokens.map((tok) => {
                                const isSelected =
                                  tok.localeCompare(chosen, 'pt-BR', { sensitivity: 'base' }) === 0;
                                return (
                                  <button
                                    key={tok}
                                    type="button"
                                    disabled={!canManage}
                                    onClick={() => handleSelectUserScaleName(m.userId, m.name, tok)}
                                    className={`px-2 py-0.5 rounded-md text-[11px] border transition ${
                                      isSelected
                                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/50'
                                    } disabled:opacity-60`}
                                  >
                                    {tok}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500 italic">Nome único</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              /* Phonetic Teams mode: Alfa, Bravo, Charlie... */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      Equipes pelo Alfabeto Fonético (Alfa, Bravo, Charlie...)
                    </div>
                    <p className="text-[11px] text-slate-300/80">
                      Cada equipe pode conter 1, 2, 3 ou mais servidores de forma livre. Crie quantas equipes desejar e distribua os integrantes.
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleAddPhoneticTeam([])}
                      className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nova Equipe ({getPhoneticTeamName(gruposLivres.length)})</span>
                    </button>
                  )}
                </div>

                {ungroupedUsers.length > 0 && (
                  <div className="bg-slate-950/70 border border-amber-500/35 rounded-xl p-3 space-y-2">
                    <div className="text-[11px] font-bold text-amber-300">
                      Servidores ainda sem equipe fonética ({ungroupedUsers.length}):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ungroupedUsers.map((m) => (
                        <div
                          key={m.userId}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                        >
                          <span className="font-semibold">{m.name}</span>
                          {canManage && (
                            <select
                              value=""
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '__NEW__') {
                                  handleAddPhoneticTeam([m.userId]);
                                } else if (val) {
                                  handleAddUserToPhoneticTeam(val, m.userId);
                                }
                              }}
                              className="bg-slate-950 border border-cyan-500/40 rounded-md px-1.5 py-0.5 text-[11px] text-cyan-200 focus:outline-none"
                            >
                              <option value="">Atribuir a...</option>
                              {gruposLivres.map((g, idx) => (
                                <option key={g.id} value={g.id}>
                                  {g.nome || getPhoneticTeamName(idx)}
                                </option>
                              ))}
                              <option value="__NEW__">
                                + Nova ({getPhoneticTeamName(gruposLivres.length)})
                              </option>
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {gruposLivres.map((g, idx) => {
                    const teamName = g.nome || getPhoneticTeamName(idx);
                    return (
                      <div
                        key={g.id}
                        className="bg-slate-950/75 border border-slate-700/80 rounded-xl p-3 space-y-2.5 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-0.5 rounded-md font-mono font-black text-xs ${PLANTAO_NEUTRAL_COMPETITOR_STYLE.badgeClass}`}>
                                {teamName}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {g.userIds.length} integrante{g.userIds.length === 1 ? '' : 's'}
                              </span>
                            </div>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => handleRemoveFreeGroup(g.id)}
                                className="p-1 rounded hover:bg-rose-500/20 text-rose-300 hover:text-rose-200"
                                title={`Remover equipe ${teamName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {g.userIds.length === 0 ? (
                            <div className="text-[11px] text-slate-500 italic py-1">
                              Nenhum servidor atribuído ainda.
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {g.userIds.map((uid) => {
                                const cand = allIndividualCandidates.find((m) => m.userId === uid);
                                const fullName = cand?.name || uid;
                                return (
                                  <div
                                    key={uid}
                                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200"
                                  >
                                    <span className="truncate">
                                      {splitFullNameForBoldScaleName(fullName, nomesEscalaPorUsuario[uid]).map((seg, i) =>
                                        seg.bold ? (
                                          <strong key={i} className="font-black text-white">
                                            {seg.text}
                                          </strong>
                                        ) : (
                                          <React.Fragment key={i}>{seg.text}</React.Fragment>
                                        )
                                      )}
                                    </span>
                                    {canManage && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveUserFromPhoneticTeam(g.id, uid)}
                                        className="text-slate-400 hover:text-rose-300 text-xs font-bold px-1"
                                        title="Retirar da equipe"
                                      >
                                        ×
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {canManage && ungroupedUsers.length > 0 && (
                          <select
                            value=""
                            onChange={(e) => {
                              if (e.target.value) handleAddUserToPhoneticTeam(g.id, e.target.value);
                            }}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400"
                          >
                            <option value="">+ Adicionar servidor em {teamName}...</option>
                            {ungroupedUsers.map((m) => (
                              <option key={m.userId} value={m.userId}>
                                {m.name}{m.masp ? ` — MASP ${formatMasp(m.masp)}` : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Substituição e Remanejamento Inteligente de Férias (disponível a qualquer momento para férias ou distribuição nas equipes) */}
        {canUseVacationRebalancing && (
          <div className="bg-slate-950/75 border border-sky-500/35 rounded-2xl p-4 space-y-3.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="space-y-0.5">
                <div className="text-xs font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-4 h-4 text-sky-400" />
                  <span>Substituição e Remanejamento Inteligente de Férias</span>
                </div>
                <p className="text-[11px] text-slate-300/90">
                  Pode ser acionado <strong>a qualquer momento</strong> sempre que houver férias ou necessidade de distribuição nas equipes. Não pode existir um dia sem plantonista — em caso de reversão com período vago, a escolha de um substituto é obrigatória.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 shrink-0">
                {/* Responsável automático por substituir férias (opcional, editável a qualquer momento) */}
                <div className="min-w-[250px] space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-sky-200">
                    Responsável Automático por Férias (Opcional)
                  </label>
                  <select
                    value={substitutoUserId}
                    disabled={!canManage}
                    onChange={(e) => setSubstitutoUserId(e.target.value)}
                    className="w-full bg-slate-900 border border-sky-500/45 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400 disabled:opacity-60"
                  >
                    <option value="">
                      Nenhum — solicitar sugestão (maior MASP da maior dupla/trio)
                    </option>
                    {allScheduleMembersList.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                        {m.masp ? ` — MASP ${formatMasp(m.masp)}` : ''}
                        {m.compLabel ? ` (${m.compLabel})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {canManage && (
                  <button
                    type="button"
                    onClick={handleOpenManualSubForm}
                    className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs shadow transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>{showManualSubForm ? 'Fechar Substituição' : 'Fazer Substituição de Férias'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Formulário manual: Fazer Substituição de Férias / Distribuição nas Equipes (a qualquer momento) */}
            {canManage && showManualSubForm && (
              <div className="bg-sky-950/35 border border-sky-500/45 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wider text-sky-200 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-sky-400" />
                    <span>Fazer Substituição de Férias ou Distribuição nas Equipes</span>
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setManualSubMode('FERIAS');
                        if (!manualSubFeriasKey && scheduleMemberFeriasOptions.length > 0) {
                          handleSelectManualFerias(scheduleMemberFeriasOptions[0].key);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md font-bold transition ${
                        manualSubMode === 'FERIAS'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Cobrir Férias ({scheduleMemberFeriasOptions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualSubMode('DISTRIBUICAO');
                        setManualSubFeriasKey('');
                        if (!manualSubMotivo) setManualSubMotivo('Distribuição nas equipes');
                      }}
                      className={`px-2.5 py-1 rounded-md font-bold transition ${
                        manualSubMode === 'DISTRIBUICAO'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Distribuição Livre nas Equipes
                    </button>
                  </div>
                </div>

                {manualSubMode === 'FERIAS' ? (
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Policial em Férias na Escala *
                    </label>
                    {scheduleMemberFeriasOptions.length > 0 ? (
                      <select
                        value={manualSubFeriasKey}
                        onChange={(e) => handleSelectManualFerias(e.target.value)}
                        className="w-full bg-slate-950 border border-sky-500/40 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                      >
                        <option value="">-- Selecione o policial em férias --</option>
                        {scheduleMemberFeriasOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.userName}
                            {opt.masp ? ` (MASP ${formatMasp(opt.masp)})` : ''} — {opt.compLabel} •{' '}
                            {formatDateBr(opt.dataInicio)} a {formatDateBr(opt.dataRetorno)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/35 rounded-lg px-3 py-2">
                        Nenhuma férias cadastrada para os integrantes desta escala. Use a aba{' '}
                        <strong>&ldquo;Distribuição Livre nas Equipes&rdquo;</strong> ao lado para remanejar qualquer policial no período desejado.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                        Equipe / Plantão de Destino *
                      </label>
                      <select
                        value={manualSubTargetCompId}
                        onChange={(e) => {
                          setManualSubTargetCompId(e.target.value);
                          setManualSubDonorUserId('');
                        }}
                        className="w-full bg-slate-950 border border-sky-500/40 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                      >
                        <option value="">-- Selecione o plantão/equipe de destino --</option>
                        {displayCompetitors.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.abreviacao} — {c.nome} ({c.membros.length} integrante{c.membros.length === 1 ? '' : 's'})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                        Motivo / Observação (Opcional)
                      </label>
                      <input
                        type="text"
                        value={manualSubMotivo}
                        onChange={(e) => setManualSubMotivo(e.target.value.slice(0, 120))}
                        placeholder="Ex.: Distribuição nas equipes, reforço operacional..."
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Policial Substituto (Remanejado) *
                    </label>
                    <select
                      value={manualSubDonorUserId}
                      onChange={(e) => setManualSubDonorUserId(e.target.value)}
                      className="w-full bg-slate-950 border border-sky-500/40 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                    >
                      <option value="">-- Escolha o policial substituto --</option>
                      {displayCompetitors
                        .filter((c) => c.id !== manualSubTargetCompId)
                        .flatMap((c) =>
                          c.membros.map((m) => ({
                            userId: m.userId,
                            name: m.name,
                            masp: m.masp,
                            compLabel: c.abreviacao,
                            compSize: c.membros.length
                          }))
                        )
                        .sort((a, b) => {
                          if (b.compSize !== a.compSize) return b.compSize - a.compSize;
                          return a.name.localeCompare(b.name, 'pt-BR');
                        })
                        .map((cand) => (
                          <option key={cand.userId} value={cand.userId}>
                            {cand.name}
                            {cand.masp ? ` — MASP ${formatMasp(cand.masp)}` : ''} — de {cand.compLabel} ({cand.compSize} int.)
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Data Início da Substituição *
                    </label>
                    <input
                      type="date"
                      value={manualSubDataInicio}
                      onChange={(e) => setManualSubDataInicio(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Retorno à Escala Original *
                    </label>
                    <input
                      type="date"
                      value={manualSubDataRetorno}
                      onChange={(e) => setManualSubDataRetorno(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-sky-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowManualSubForm(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitManualSubstitution}
                    className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow transition flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar Substituição de Férias</span>
                  </button>
                </div>
              </div>
            )}

            {/* ALERTA OBRIGATÓRIO: Vazio na escala (dia sem plantonista — substituição obrigatória!) */}
            {(rebalancingPlan.mandatoryVacancies.length > 0 || revertWarningMsg) && (
              <div className="bg-rose-500/15 border-2 border-rose-500/70 rounded-xl p-3.5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <div className="font-black uppercase tracking-wider text-rose-200">
                      Aviso Obrigatório: Dia(s) Sem Nenhum Plantonista na Escala (Vazio Persistente)
                    </div>
                    <p className="text-[11px] font-medium text-rose-100 leading-relaxed">
                      {revertWarningMsg ||
                        'Não poderá existir um dia sem nenhum plantonista na escala. Enquanto não for selecionado um policial substituto, o vazio persistirá no calendário e a escala não poderá ser salva. Escolha obrigatoriamente um substituto abaixo.'}
                    </p>
                  </div>
                </div>

                {rebalancingPlan.mandatoryVacancies.map((vac) => {
                  const chosenSubId = selectedMandatorySubByVacId[vac.id] || '';
                  return (
                    <div
                      key={vac.id}
                      className="bg-slate-950/90 border border-rose-500/50 rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-200">
                          {vac.wasReverted ? (
                            <span className="inline-block mr-2 px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase">
                              Revertido • Vazio Ativo
                            </span>
                          ) : (
                            <span className="inline-block mr-2 px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase">
                              Substituição Obrigatória
                            </span>
                          )}
                          Plantão <span className="text-slate-100 font-extrabold">{vac.targetCompetitorLabel}</span>{' '}
                          <span className="text-slate-300 font-semibold">({vac.vacationUserName})</span> —{' '}
                          <span className="font-mono font-bold text-rose-200">
                            {formatDateBr(vac.dataInicio)} a {formatDateBr(vac.dataRetorno)}
                          </span>
                        </div>
                        {vac.vacantDatesInMonth.length > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/50 text-[10px] font-bold text-rose-200">
                            {vac.vacantDatesInMonth.length} dia(s) vago(s) em {schedule.monthLabel}:{' '}
                            {vac.vacantDatesInMonth.slice(0, 6).map((d) => d.slice(8, 10)).join(', ')}
                            {vac.vacantDatesInMonth.length > 6 ? '...' : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <select
                          value={chosenSubId}
                          disabled={!canManage}
                          onChange={(e) =>
                            setSelectedMandatorySubByVacId((prev) => ({
                              ...prev,
                              [vac.id]: e.target.value
                            }))
                          }
                          className="flex-1 bg-slate-900 border border-rose-500/60 rounded-lg px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-rose-400 disabled:opacity-60"
                        >
                          <option value="">
                            -- Obrigatório: selecione o policial substituto --
                          </option>
                          {vac.eligibleSubstitutes.map((opt, idx) => (
                            <option key={opt.userId} value={opt.userId}>
                              {idx === 0 && opt.donorActiveCount >= 2 ? '★ Sugerido (Maior MASP): ' : ''}
                              {opt.userName}
                              {opt.masp ? ` — MASP ${formatMasp(opt.masp)}` : ''} — de {opt.donorCompetitorLabel} ({opt.donorActiveCount} ativo{opt.donorActiveCount === 1 ? '' : 's'})
                            </option>
                          ))}
                        </select>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleApplyMandatorySubstitute(vac)}
                            className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow transition shrink-0 flex items-center justify-center gap-1.5"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Definir Substituto Obrigatório</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* A) Solicitações / Sugestões Pendentes (sem duplicar vazios já listados no alerta obrigatório) */}
            {(() => {
              const mandatoryKeysSet = new Set(
                rebalancingPlan.mandatoryVacancies.map((v) => `${v.feriasId}::${v.vacationUserId}`)
              );
              const extraSuggestions = rebalancingPlan.pendingSuggestions.filter(
                (s) => !mandatoryKeysSet.has(`${s.feriasId}::${s.vacationUserId}`)
              );
              if (extraSuggestions.length === 0) return null;
              return (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Solicitações de Remanejamento de Férias ({extraSuggestions.length})
                    </span>
                  </div>
                  {extraSuggestions.map((sug) => {
                    const fKey = `${sug.feriasId}::${sug.vacationUserId}`;
                    const selectedDonorUid =
                      selectedDonorByFeriasKey[fKey] || sug.suggestedDonor.userId;
                    return (
                      <div
                        key={fKey}
                        className="bg-amber-500/10 border border-amber-500/45 rounded-xl p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-amber-100">
                            Férias de <span className="text-white">{sug.vacationUserName}</span> ({sug.targetCompetitorLabel}) —{' '}
                            <span className="font-mono text-amber-200">
                              {formatDateBr(sug.dataInicio)} a {formatDateBr(sug.dataRetorno)}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-200">
                            {sug.targetActiveCount === 0
                              ? 'Plantão solo ficará descoberto'
                              : `Plantão ficará com ${sug.targetActiveCount} ativo(s)`}
                          </span>
                        </div>

                        {sug.designatedCoverUnavailableReason && (
                          <div className="text-[11px] text-sky-200 bg-sky-500/10 border border-sky-500/30 rounded-lg px-2.5 py-1.5">
                            <strong>Aviso:</strong> {sug.designatedCoverUnavailableReason}
                          </div>
                        )}

                        <p className="text-[11px] text-amber-100/90 leading-relaxed">
                          {sug.reason}
                        </p>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                          <select
                            value={selectedDonorUid}
                            disabled={!canManage}
                            onChange={(e) =>
                              setSelectedDonorByFeriasKey((prev) => ({
                                ...prev,
                                [fKey]: e.target.value
                              }))
                            }
                            className="flex-1 bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                          >
                            {sug.eligibleDonors.map((opt, idx) => (
                              <option key={opt.userId} value={opt.userId}>
                                {idx === 0 ? '★ Sugerido (Maior MASP): ' : ''}
                                {opt.userName}
                                {opt.masp ? ` — MASP ${formatMasp(opt.masp)}` : ''} — de {opt.donorCompetitorLabel} ({opt.donorActiveCount} ativos)
                              </option>
                            ))}
                          </select>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => handleApplyVacationSuggestion(sug, selectedDonorUid)}
                              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition shrink-0 flex items-center gap-1.5"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Aplicar Substituição</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* B) Remanejamentos Ativos / Automáticos no Período */}
            {rebalancingPlan.activeTransfers.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    Remanejamentos Ativos no Período ({rebalancingPlan.activeTransfers.length})
                  </span>
                </div>
                {rebalancingPlan.activeTransfers.map((tr) => {
                  const otherTeamCandidates = displayCompetitors
                    .filter((c) => c.id !== tr.targetCompetitorId)
                    .flatMap((c) =>
                      c.membros.map((m) => ({
                        userId: m.userId,
                        name: m.name,
                        masp: m.masp,
                        compLabel: c.abreviacao
                      }))
                    );
                  return (
                    <div
                      key={tr.id}
                      className="bg-sky-500/10 border border-sky-500/35 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                              tr.origem === 'AUTO_DESIGNADO'
                                ? 'bg-sky-500 text-slate-950'
                                : 'bg-emerald-500 text-slate-950'
                            }`}
                          >
                            {tr.origem === 'AUTO_DESIGNADO'
                              ? 'Automático'
                              : tr.origem === 'SUGERIDO_ACEITO'
                              ? 'Sugestão Aplicada'
                              : 'Manual'}
                          </span>
                          <span className="font-bold text-slate-100">
                            {tr.donorUserName}
                            {tr.donorMasp ? ` (MASP ${formatMasp(tr.donorMasp)})` : ''}
                          </span>
                          <span className="text-slate-400">
                            sai temporariamente de <strong className="text-sky-200">{tr.donorCompetitorLabel}</strong> →{' '}
                            {tr.vacationUserId ? (
                              <>
                                cobre <strong className="text-amber-200">{tr.vacationUserName}</strong> ({tr.targetCompetitorLabel})
                              </>
                            ) : (
                              <>
                                remanejado para <strong className="text-amber-200">{tr.targetCompetitorLabel}</strong>
                                {tr.motivo ? ` (${tr.motivo})` : ''}
                              </>
                            )}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Período:{' '}
                          <strong className="font-mono text-sky-200">
                            {formatDateBr(tr.dataInicio)} a {formatDateBr(tr.dataRetorno)}
                          </strong>{' '}
                          • Retorno à escala original previsto em{' '}
                          <strong>{formatDateBr(tr.dataRetorno)}</strong>.
                        </div>
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={tr.donorUserId}
                            onChange={(e) =>
                              handleChangeActiveTransferDonor(tr, e.target.value)
                            }
                            title="Alterar o policial substituto a qualquer momento"
                            className="bg-slate-950 border border-sky-500/40 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-sky-400 max-w-[230px]"
                          >
                            {otherTeamCandidates.map((cand) => (
                              <option key={cand.userId} value={cand.userId}>
                                {cand.name} ({cand.compLabel})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRevertTransferToOriginal(tr)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/50 text-[11px] font-bold text-rose-300 transition flex items-center gap-1"
                            title="Reverter este remanejamento para a escala original"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reverter p/ Escala Original</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* C) Sugestões de Retorno à Escala Original */}
            {rebalancingPlan.returnSuggestions.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Sugestão de Retorno à Escala Original</span>
                </div>
                {rebalancingPlan.returnSuggestions.map((ret) => (
                  <div
                    key={`ret-${ret.transferId}`}
                    className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="text-xs text-emerald-100 space-y-0.5">
                      <div>
                        <strong>{ret.donorUserName}</strong>{' '}
                        {ret.alreadyEnded
                          ? `já encerrou a cobertura em ${ret.targetCompetitorLabel} (${ret.vacationUserName}) em ${formatDateBr(ret.dataRetorno)} — sugerido retornar à escala original (${ret.donorCompetitorLabel}).`
                          : `encerrará a cobertura em ${ret.targetCompetitorLabel} (${ret.vacationUserName}) em ${formatDateBr(ret.dataRetorno)}, retornando automaticamente à equipe original (${ret.donorCompetitorLabel}).`}
                      </div>
                    </div>
                    {canManage && ret.origem !== 'AUTO_DESIGNADO' && ret.alreadyEnded ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleConfirmReturnToOriginal(
                            ret.feriasId,
                            rebalancingPlan.activeTransfers.find((t) => t.id === ret.transferId)
                              ?.vacationUserId || ''
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition shrink-0 flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirmar Retorno à Escala Original</span>
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold shrink-0">
                        Retorno em {formatDateBr(ret.dataRetorno)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {rebalancingPlan.pendingSuggestions.length === 0 &&
              rebalancingPlan.activeTransfers.length === 0 &&
              rebalancingPlan.mandatoryVacancies.length === 0 && (
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    Nenhum remanejamento pendente para <strong>{schedule.monthLabel}</strong>. Caso haja férias ou deseje redistribuir as equipes, clique em <strong>&ldquo;Fazer Substituição de Férias&rdquo;</strong> acima.
                  </span>
                </div>
              )}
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

      {/* Alerta Persistente acima do Calendário quando existe dia sem plantonista */}
      {canUseVacationRebalancing && rebalancingPlan.mandatoryVacancies.length > 0 && (
        <div className="bg-rose-500/15 border-2 border-rose-500/70 rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-rose-100">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-black uppercase tracking-wider text-rose-200">
              Vazio na Escala Detectado — Substituição Obrigatória ({rebalancingPlan.mandatoryVacancies.length} pendência{rebalancingPlan.mandatoryVacancies.length === 1 ? '' : 's'})
            </div>
            <p className="text-[11px] font-medium text-rose-100 mt-0.5 leading-relaxed">
              Não pode existir um dia sem nenhum plantonista. O(s) turno(s) vago(s) destacado(s) em vermelho abaixo persistirão até que um policial substituto seja obrigatoriamente escolhido na seção <strong className="font-extrabold">Substituição e Remanejamento Inteligente de Férias</strong> acima.
            </p>
          </div>
        </div>
      )}

      {/* Calendar Display */}
      {competitors.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm">
          <div className="bg-slate-950/80 px-5 py-3.5 border-b border-slate-800 rounded-t-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                title="Mês anterior (escalas anteriores)"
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
                    <span>
                      {[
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
                      ][viewMonth - 1]}
                    </span>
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
                        {['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'].map(
                          (label, idx) => {
                            const mNum = idx + 1;
                            const isSelected = pickerYear === viewYear && mNum === viewMonth;
                            const isCurrent =
                              pickerYear === todayDate.getFullYear() &&
                              mNum === todayDate.getMonth() + 1;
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
                          }
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1.5">
                        {Array.from({ length: 12 }, (_, idx) => pickerYear - 4 + idx).map(
                          (yr) => {
                            const isSelected = yr === viewYear;
                            const isCurrent = yr === todayDate.getFullYear();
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
                          handleJumpToCurrentMonth();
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
                <span className={`inline-flex items-center justify-center w-4 h-4 rounded border ${PLANTAO_SHIFT_PERIOD_THEME.D.swatchClass}`}>
                  <Sun className="w-2.5 h-2.5 text-amber-300" />
                </span>
                <strong>D</strong> = Diurno ({horaInicioDiurno}–{horaInicioNoturno})
              </span>
              <span className="flex items-center gap-1.5">
                <span className={`inline-flex items-center justify-center w-4 h-4 rounded border ${PLANTAO_SHIFT_PERIOD_THEME.N.swatchClass}`}>
                  <Moon className="w-2.5 h-2.5 text-emerald-300" />
                </span>
                <strong>N</strong> = Noturno ({horaInicioNoturno}–{horaInicioDiurno})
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
              {/* Weekday Headers */}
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

              {/* Calendar Weeks */}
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

                      const dayCellAccentClass = isHoliday
                        ? 'border-t-[3px] border-t-red-500 bg-red-500/[0.08]'
                        : isSunday
                        ? 'border-t-[3px] border-t-rose-500/80 bg-rose-500/[0.06]'
                        : isSaturday
                        ? 'border-t-[3px] border-t-indigo-500/80 bg-indigo-500/[0.06]'
                        : 'bg-slate-900';

                      const dayNumberClass = isStartDay
                        ? 'text-amber-300'
                        : isHoliday
                        ? 'text-red-400'
                        : isSunday
                        ? 'text-rose-400'
                        : isSaturday
                        ? 'text-indigo-400'
                        : 'text-slate-200';

                      return (
                        <div
                          key={day.dateStr}
                          title={specialDayLabel || undefined}
                          className={`min-h-[104px] p-2 flex flex-col justify-between gap-1.5 transition ${dayCellAccentClass} ${
                            isStartDay ? 'ring-1 ring-inset ring-amber-400/60' : ''
                          }`}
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
                              {isStartDay && (
                                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                                  Início
                                </span>
                              )}
                            </div>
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
                                `${horaInicioDiurno}–${horaInicioNoturno}`,
                                specialDayLabel,
                                day.dateStr
                              )}
                              {renderShiftCell(
                                day.noturnoInfo,
                                'N',
                                `${horaInicioNoturno}–${horaInicioDiurno}`,
                                specialDayLabel,
                                day.dateStr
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
                          className={`inline-block px-2.5 py-1 rounded-lg font-mono font-black text-xs ${PLANTAO_NEUTRAL_COMPETITOR_STYLE.badgeClass}`}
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
                              const hasCustomName = isCustomScaleDisplayName(m.name, m.scaleDisplayName);
                              return (
                                <div key={m.userId} className="flex flex-wrap items-center gap-1.5">
                                  {hasCustomName ? (
                                    <span className="font-normal text-slate-200">
                                      {splitFullNameForBoldScaleName(m.name, m.scaleDisplayName).map((seg, i) =>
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
                                    <span className="font-semibold text-slate-100">{m.name}</span>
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
      )}

      <ModalImprimirEscala
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        onConfirm={handleConfirmPrint}
        currentViewYear={viewYear}
        currentViewMonth={viewMonth}
        scaleTitle={(activeDisplayVersion?.nome || nomeEscala).trim() || 'Escala de Plantões'}
      />
    </div>
  );
};
