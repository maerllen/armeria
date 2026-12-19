import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  User,
  Department,
  Unit,
  PopOperacional,
  RelatorioTreinamentoPolicial,
  RelatorioOperacaoPolicial,
  RelatorioOperacaoCat,
  TituloTreinamentoPolicial,
  LocalTreinamentoPolicial,
  ParticipacaoTreinamentoPolicial,
  ParticipanteTreinamentoPolicial,
  UnidadeParticipanteTreinamento,
  DisparoRealArmaItem,
  isCatUnitName,
  canOrgNodeHaveAircraft,
  getEquivalentUnitIds,
  matchesUnitOrAlias,
  formatCoeLabelForReports,
  formatTipoAtendimentoEstruturadoResumo,
  getSystemLogo
} from '../types';
import {
  DisparoRealTreinamentoSection,
  DisparoRealSummaryBlock,
  validateDisparoReal,
  buildDisparoRealPrintBoxHtml,
  buildDisparoRealInlineHtml
} from './DisparoRealTreinamentoSection';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  ESTADOS_BR,
  getCachedMunicipiosPorUF,
  fetchMunicipiosPorUF
} from '../data/estadosMunicipiosBR';
import {
  printDocumentInPage,
  buildStandardDocumentTitle,
  buildStandardDocumentFilename
} from '../utils/printHelper';
import {
  RelatorioOperacoesPolicialForm,
  printRelatorioOperacaoPolicial,
  getPolOpRemainingEditMs,
  formatRemainingCountdown,
  isPolOpOperatorEffectivelySigned,
  formatMandadoPrisaoResumo,
  formatMandadoBuscaResumo,
  formatGerenciamentoCriseResumo
} from './RelatorioOperacoesPolicialForm';
import {
  RelatorioOperacoesCatForm,
  printRelatorioOperacaoCat,
  sumFlightHoursHHMM,
  getCatOpSignerRoleLabel,
  formatDronePilotOriginLabel
} from './RelatorioOperacoesCatForm';
import { TopLayerAlert } from './TopLayerAlert';
import { UsuarioDesempenhoDashboard } from './UsuarioDesempenhoDashboard';
import { ModuloPopPanel } from './ModuloPopPanel';
import {
  OperacaoRetornoBaseModal,
  getRetornoBaseRemainingHours
} from './OperacaoRetornoBaseModal';
import {
  PenTool,
  ClipboardList,
  Shield,
  Calendar,
  MapPin,
  Users,
  UserCheck,
  Search,
  Plus,
  X,
  Save,
  Printer,
  Edit,
  Trash2,
  Eye,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Building2,
  FileText,
  Award,
  Car,
  Crosshair,
  Zap,
  Skull,
  Plane,
  Radio,
  BarChart3
} from 'lucide-react';

interface RelatorioPolicialUnidadePanelProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  allUsers: User[];
  activeUnitId?: string;
  activeUnitName: string;
  activeDeptId?: string;
  activeDeptName: string;
  onRefresh?: () => void;
  dataVersion?: number;
  sectionMode?: 'OPERACOES' | 'RELATORIOS';
}

type PolicialSubTab = 'TREINAMENTO' | 'OPERACOES' | 'POP' | 'MEUS_RELATORIOS' | 'MEUS_INDICES' | 'RELATORIOS_UNIDADE';
type MyReportFilter = 'TODOS' | 'CRIADOS' | 'ASSINADOS' | 'PENDENTES';
type MyCategoryFilter = 'TODOS' | 'TREINAMENTO' | 'OPERACOES';

const MAX_PARTICIPANTES = 100;
const MAX_DESCRICAO = 1000;
const TITULOS_TREINAMENTO: TituloTreinamentoPolicial[] = ['Operacional', 'Tático', 'Físico', '3C'];

const getTodayBrasilia = (): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const getIsoDayBrasilia = (value?: string | null): string => {
  if (!value) return '';
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const normalized = str.includes('T') ? str : str.replace(' ', 'T');
  const d = new Date(normalized);
  if (!Number.isNaN(d.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
  }
  return str.slice(0, 10);
};

const getReportYear = (primaryDate?: string | null, fallbackDate?: string | null): string => {
  for (const raw of [primaryDate, fallbackDate]) {
    const s = String(raw || '').trim();
    const isoMatch = s.match(/^(\d{4})/);
    if (isoMatch) return isoMatch[1];
    const brMatch = s.match(/(\d{4})$/);
    if (brMatch) return brMatch[1];
  }
  return 'Sem Ano';
};

const sortYearsDesc = (a: string, b: string): number => {
  if (a === 'Sem Ano') return 1;
  if (b === 'Sem Ano') return -1;
  return b.localeCompare(a, 'pt-BR');
};

function groupReportsByYear<T>(
  items: T[],
  getYear: (item: T) => string
): Array<{ year: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const y = getYear(item);
    const list = map.get(y);
    if (list) list.push(item);
    else map.set(y, [item]);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => sortYearsDesc(a, b))
    .map(([year, groupItems]) => ({ year, items: groupItems }));
}

function groupDualOpsByYear<TCat, TPol>(
  catItems: TCat[],
  polItems: TPol[],
  getCatYear: (item: TCat) => string,
  getPolYear: (item: TPol) => string
): Array<{ year: string; catItems: TCat[]; polItems: TPol[]; total: number }> {
  const map = new Map<string, { catItems: TCat[]; polItems: TPol[] }>();
  for (const item of catItems) {
    const y = getCatYear(item);
    const entry = map.get(y) || { catItems: [], polItems: [] };
    entry.catItems.push(item);
    map.set(y, entry);
  }
  for (const item of polItems) {
    const y = getPolYear(item);
    const entry = map.get(y) || { catItems: [], polItems: [] };
    entry.polItems.push(item);
    map.set(y, entry);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => sortYearsDesc(a, b))
    .map(([year, entry]) => ({
      year,
      catItems: entry.catItems,
      polItems: entry.polItems,
      total: entry.catItems.length + entry.polItems.length
    }));
}

const getRemainingSecondsTodayBrasilia = (): { formatted: string; totalSeconds: number } => {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(new Date());
    const h = Number(parts.find(p => p.type === 'hour')?.value || '0');
    const m = Number(parts.find(p => p.type === 'minute')?.value || '0');
    const s = Number(parts.find(p => p.type === 'second')?.value || '0');
    const elapsed = h * 3600 + m * 60 + s;
    const remaining = Math.max(0, 86400 - elapsed);
    const rh = Math.floor(remaining / 3600);
    const rm = Math.floor((remaining % 3600) / 60);
    const rs = remaining % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return { formatted: `${pad(rh)}:${pad(rm)}:${pad(rs)}`, totalSeconds: remaining };
  } catch {
    return { formatted: '00:00:00', totalSeconds: 0 };
  }
};

const formatDateBr = (isoDate?: string | null): string => {
  if (!isoDate) return '-';
  const clean = String(isoDate).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatDateTimeBr = (val?: string | null): string => {
  if (!val) return '-';
  const d = new Date(val.includes('T') ? val : val.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};

const normalizeText = (text?: string | null): string =>
  String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const escapeHtmlText = (str?: string | null): string =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const RelatorioPolicialUnidadePanel: React.FC<RelatorioPolicialUnidadePanelProps> = ({
  currentUser,
  departments,
  units,
  allUsers,
  activeUnitId,
  activeUnitName,
  activeDeptId,
  activeDeptName,
  onRefresh,
  dataVersion = 0,
  sectionMode = 'RELATORIOS'
}) => {
  const isOperationsMode = sectionMode === 'OPERACOES';
  const effectiveUnitId = activeUnitId || currentUser.unitId || '';
  const effectiveDeptId = activeDeptId || currentUser.departmentId || '';
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const effectiveUnitObj = useMemo(
    () => units.find(u => u.id === effectiveUnitId),
    [units, effectiveUnitId]
  );
  const equivalentUnitIds = useMemo(
    () => getEquivalentUnitIds(effectiveUnitId, units),
    [effectiveUnitId, units]
  );
  const effectiveDeptObj = useMemo(
    () => departments.find(d => d.id === (effectiveUnitObj?.departmentId || effectiveDeptId)) || null,
    [departments, effectiveUnitObj?.departmentId, effectiveDeptId]
  );
  const isCatUnit =
    canOrgNodeHaveAircraft(effectiveUnitObj, effectiveDeptObj) ||
    isCatUnitName(activeUnitName) ||
    isCatUnitName(effectiveUnitObj?.sigla);
  const canViewUnitReports =
    effectiveRole === 'Armeiro' || effectiveRole === 'Administrador' || effectiveRole === 'Geral';

  const [subTab, setSubTab] = useState<PolicialSubTab>(() => (isOperationsMode ? 'POP' : 'TREINAMENTO'));
  const [popPrefillForOp, setPopPrefillForOp] = useState<PopOperacional | null>(null);
  const [localVersion, setLocalVersion] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedbackState] = useState<{ id: number; type: 'success' | 'error'; message: string } | null>(null);
  const setFeedback = (fb: { type: 'success' | 'error'; message: string } | null) => {
    setFeedbackState(fb ? { ...fb, id: Date.now() + Math.random() } : null);
  };

  // Reset tab if role does not permit RELATORIOS_UNIDADE or if tab is outside current sectionMode
  useEffect(() => {
    if (!canViewUnitReports && subTab === 'RELATORIOS_UNIDADE') {
      setSubTab(isOperationsMode ? 'POP' : 'TREINAMENTO');
      return;
    }
    if (isOperationsMode && (subTab === 'TREINAMENTO' || subTab === 'MEUS_INDICES')) {
      setSubTab('POP');
    } else if (!isOperationsMode && (subTab === 'POP' || subTab === 'OPERACOES')) {
      setSubTab('TREINAMENTO');
    }
  }, [canViewUnitReports, subTab, isOperationsMode]);

  // Countdown until end of day (Brasília timezone) + nowMs for 3-day operation countdown
  const [editCountdown, setEditCountdown] = useState(() => getRemainingSecondsTodayBrasilia());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setEditCountdown(getRemainingSecondsTodayBrasilia());
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Form state — Relatório de Treinamento
  const [editingReport, setEditingReport] = useState<RelatorioTreinamentoPolicial | null>(null);
  const [dataTreinamento, setDataTreinamento] = useState<string>(() => getTodayBrasilia());
  const [modalidadeLocal, setModalidadeLocal] = useState<LocalTreinamentoPolicial>('Interno');
  const [tituloTreinamento, setTituloTreinamento] = useState<TituloTreinamentoPolicial>('Operacional');
  const [modalidadeParticipacao, setModalidadeParticipacao] =
    useState<ParticipacaoTreinamentoPolicial>('Sozinho');
  const [participacaoOutrasUnidades, setParticipacaoOutrasUnidades] = useState<boolean>(false);
  const [outrasUnidades, setOutrasUnidades] = useState<UnidadeParticipanteTreinamento[]>([]);
  const [participantes, setParticipantes] = useState<ParticipanteTreinamentoPolicial[]>([]);
  const [participantSearch, setParticipantSearch] = useState<string>('');
  const [disparoReal, setDisparoReal] = useState<boolean>(false);
  const [disparosReais, setDisparosReais] = useState<DisparoRealArmaItem[]>([]);
  const [descricao, setDescricao] = useState<string>('');

  // Form state — Relatório de Operações (edição iniciada via Meus Relatórios)
  const [editingOpReport, setEditingOpReport] = useState<RelatorioOperacaoPolicial | null>(null);
  const [editingCatOpReport, setEditingCatOpReport] = useState<RelatorioOperacaoCat | null>(null);

  // Inline confirmation states (no window.confirm)
  const [confirmDeleteTodayId, setConfirmDeleteTodayId] = useState<string | null>(null);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [confirmDeleteOpListId, setConfirmDeleteOpListId] = useState<string | null>(null);
  const [confirmDeleteCatOpListId, setConfirmDeleteCatOpListId] = useState<string | null>(null);

  // Meus Relatórios state
  const [myCategoryFilter, setMyCategoryFilter] = useState<MyCategoryFilter>(() =>
    isOperationsMode ? 'OPERACOES' : 'TREINAMENTO'
  );
  const [myFilter, setMyFilter] = useState<MyReportFilter>('TODOS');
  const [myYearFilter, setMyYearFilter] = useState<string>('TODOS');
  const [mySearch, setMySearch] = useState<string>('');
  const [isMySectionOpen, setIsMySectionOpen] = useState<boolean>(false);
  const [isMyOpsSectionOpen, setIsMyOpsSectionOpen] = useState<boolean>(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [expandedOpIds, setExpandedOpIds] = useState<Record<string, boolean>>({});
  const [openYearGroups, setOpenYearGroups] = useState<Record<string, boolean>>({});

  // Relatórios da Unidade state (Armeiro / Administrador / Geral) — tudo inicia oculto
  const [unitCategoryFilter, setUnitCategoryFilter] = useState<MyCategoryFilter>(() =>
    isOperationsMode ? 'OPERACOES' : 'TREINAMENTO'
  );

  useEffect(() => {
    const lockedCat: MyCategoryFilter = isOperationsMode ? 'OPERACOES' : 'TREINAMENTO';
    setMyCategoryFilter(lockedCat);
    setUnitCategoryFilter(lockedCat);
  }, [isOperationsMode]);
  const [unitYearFilter, setUnitYearFilter] = useState<string>('TODOS');
  const [unitSearch, setUnitSearch] = useState<string>('');
  const [unitDateStart, setUnitDateStart] = useState<string>('');
  const [unitDateEnd, setUnitDateEnd] = useState<string>('');
  const [unitDepartmentFilter, setUnitDepartmentFilter] = useState<string>('');
  const [unitEstadoFilter, setUnitEstadoFilter] = useState<string>('');
  const [unitCidadeFilter, setUnitCidadeFilter] = useState<string>('');
  const [unitOperatorId, setUnitOperatorId] = useState<string>('');
  const [unitViaturaFilter, setUnitViaturaFilter] = useState<string>('');
  const [unitAeronaveFilter, setUnitAeronaveFilter] = useState<string>('');
  const [unitMunicipiosCache, setUnitMunicipiosCache] = useState<Record<string, string[]>>(() => ({
    MG: getCachedMunicipiosPorUF('MG')
  }));
  const [isUnitTrainSectionOpen, setIsUnitTrainSectionOpen] = useState<boolean>(false);
  const [isUnitOpsSectionOpen, setIsUnitOpsSectionOpen] = useState<boolean>(false);
  const [expandedUnitIds, setExpandedUnitIds] = useState<Record<string, boolean>>({});

  const isYearGroupOpen = (groupKey: string, idx: number): boolean =>
    openYearGroups[groupKey] !== undefined ? openYearGroups[groupKey] : idx === 0;

  const toggleYearGroup = (groupKey: string, currentlyOpen: boolean) => {
    setOpenYearGroups(prev => ({ ...prev, [groupKey]: !currentlyOpen }));
  };

  const [viewModalReport, setViewModalReport] = useState<RelatorioTreinamentoPolicial | null>(null);
  const [viewModalOpReport, setViewModalOpReport] = useState<RelatorioOperacaoPolicial | null>(null);
  const [viewModalCatOpReport, setViewModalCatOpReport] = useState<RelatorioOperacaoCat | null>(null);
  const [retornoBaseModal, setRetornoBaseModal] = useState<{
    tipo: 'POLICIAL' | 'CAT';
    reportId: string;
    reportTitle: string;
    dataSaidaBase?: string;
    horaSaidaBase?: string;
    initialData?: string;
    initialHora?: string;
    createdAt?: string;
  } | null>(null);
  const [signingId, setSigningId] = useState<string | null>(null);
  const [signingOpId, setSigningOpId] = useState<string | null>(null);
  const [signingCatOpId, setSigningCatOpId] = useState<string | null>(null);

  const todayBr = getTodayBrasilia();

  const allReports = useMemo<RelatorioTreinamentoPolicial[]>(() => {
    return storage.getRelatoriosTreinamentoPolicial();
  }, [dataVersion, localVersion]);

  const allOpReports = useMemo<RelatorioOperacaoPolicial[]>(() => {
    return storage.getRelatoriosOperacoesPolicial();
  }, [dataVersion, localVersion]);

  const allCatOpReports = useMemo<RelatorioOperacaoCat[]>(() => {
    return storage.getRelatoriosOperacoesCat();
  }, [dataVersion, localVersion]);

  const unitMap = useMemo(() => {
    const map = new Map<string, Unit>();
    for (const u of units) map.set(u.id, u);
    return map;
  }, [units]);

  const getUnitNameById = (uid?: string | null): string => {
    if (!uid) return 'Sem Unidade';
    return unitMap.get(uid)?.name || uid;
  };

  const userDepartmentId = useMemo(() => {
    if (currentUser.departmentId) return currentUser.departmentId;
    if (effectiveUnitId) {
      const ownUnit = unitMap.get(effectiveUnitId);
      if (ownUnit?.departmentId) return ownUnit.departmentId;
    }
    return effectiveDeptId || '';
  }, [currentUser.departmentId, effectiveUnitId, unitMap, effectiveDeptId]);

  // Other units selectable when participacaoOutrasUnidades === true (apenas do departamento do usuário)
  const availableOtherUnits = useMemo(() => {
    const selectedIds = new Set(outrasUnidades.map(u => u.id));
    return units
      .filter(
        u =>
          u.id !== effectiveUnitId &&
          !selectedIds.has(u.id) &&
          Boolean(userDepartmentId) &&
          u.departmentId === userDepartmentId
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [units, effectiveUnitId, outrasUnidades, userDepartmentId]);

  // All eligible users for selection in Coletivo mode:
  // Members of user's linked unit + members of all selected other units
  const eligibleUsersForColetivo = useMemo(() => {
    const allowedUnitIds = new Set<string>();
    if (effectiveUnitId) allowedUnitIds.add(effectiveUnitId);
    if (participacaoOutrasUnidades) {
      for (const u of outrasUnidades) {
        allowedUnitIds.add(u.id);
      }
    }

    const operatorIdToExclude = editingReport ? editingReport.operadorId : currentUser.id;
    const alreadySelectedIds = new Set(participantes.map(p => p.userId));
    const q = normalizeText(participantSearch);

    return allUsers
      .filter(u => {
        if (!u?.id) return false;
        if (u.id === operatorIdToExclude) return false;
        if (alreadySelectedIds.has(u.id)) return false;
        if (!u.unitId || !allowedUnitIds.has(u.unitId)) return false;
        if (q) {
          const hay = normalizeText(
            `${u.name || ''} ${u.masp || ''} ${u.cargo || ''} ${getUnitNameById(u.unitId)}`
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aOwn = a.unitId === effectiveUnitId ? 0 : 1;
        const bOwn = b.unitId === effectiveUnitId ? 0 : 1;
        if (aOwn !== bOwn) return aOwn - bOwn;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR');
      });
  }, [
    allUsers,
    effectiveUnitId,
    participacaoOutrasUnidades,
    outrasUnidades,
    editingReport,
    currentUser.id,
    participantes,
    participantSearch,
    unitMap
  ]);

  // Reports related to the current user (creator or participant)
  const myReports = useMemo(() => {
    return allReports.filter(rel => {
      const isCreator = rel.operadorId === currentUser.id;
      const isParticipant = (rel.participantes || []).some(p => p.userId === currentUser.id);
      return isCreator || isParticipant;
    });
  }, [allReports, currentUser.id]);

  // Today's editable reports for this user (created today, creator or signed participant)
  const todayEditableReports = useMemo(() => {
    return myReports.filter(rel => {
      const createdDay = getIsoDayBrasilia(rel.createdAt) || String(rel.dataTreinamento || '').slice(0, 10);
      if (createdDay !== todayBr) return false;
      const isCreator = rel.operadorId === currentUser.id;
      const isSignedParticipant = (rel.participantes || []).some(
        p => p.userId === currentUser.id && Boolean(p.signed)
      );
      return isCreator || isSignedParticipant;
    });
  }, [myReports, todayBr, currentUser.id]);

  const pendingSignatureCount = useMemo(() => {
    return myReports.filter(rel =>
      (rel.participantes || []).some(p => p.userId === currentUser.id && !p.signed)
    ).length;
  }, [myReports, currentUser.id]);

  // Operation reports related to the current user (creator, listed operator, or inside any viatura — across ALL units)
  const myOpReports = useMemo(() => {
    return allOpReports.filter(rel => {
      const isCreator = rel.criadorId === currentUser.id;
      const isListed = (rel.operadores || []).some(op => op.userId === currentUser.id);
      const isInViatura = (rel.viaturas || []).some(v =>
        (v.operadores || []).some(op => op.userId === currentUser.id)
      );
      return isCreator || isListed || isInViatura;
    });
  }, [allOpReports, currentUser.id]);

  const pendingOpSignatureCount = useMemo(() => {
    return myOpReports.filter(rel => {
      const myOp = (rel.operadores || []).find(op => op.userId === currentUser.id);
      if (!myOp) return false;
      return !isPolOpOperatorEffectivelySigned(myOp, rel.createdAt).signed;
    }).length;
  }, [myOpReports, currentUser.id]);

  // CAT Operation reports related to the current user (creator or listed operator)
  const myCatOpReports = useMemo(() => {
    return allCatOpReports.filter(rel => {
      const isCreator = rel.criadorId === currentUser.id;
      const isListed = (rel.operadores || []).some(op => op.userId === currentUser.id);
      return isCreator || isListed;
    });
  }, [allCatOpReports, currentUser.id]);

  const pendingCatOpSignatureCount = useMemo(() => {
    return myCatOpReports.filter(rel => {
      const myOp = (rel.operadores || []).find(op => op.userId === currentUser.id);
      if (!myOp) return false;
      return !isPolOpOperatorEffectivelySigned(myOp, rel.createdAt).signed;
    }).length;
  }, [myCatOpReports, currentUser.id]);

  const totalMyOpsCount = myOpReports.length + myCatOpReports.length;
  const totalMyOpsPendingCount = pendingOpSignatureCount + pendingCatOpSignatureCount;
  const totalMyReportsCount = myReports.length + totalMyOpsCount;
  const totalPendingSignatureCount = pendingSignatureCount + totalMyOpsPendingCount;

  const myAvailableYears = useMemo(() => {
    const counts = new Map<string, number>();
    const bump = (y: string) => counts.set(y, (counts.get(y) || 0) + 1);
    if (myCategoryFilter !== 'OPERACOES') {
      for (const rel of myReports) bump(getReportYear(rel.dataTreinamento, rel.createdAt));
    }
    if (myCategoryFilter !== 'TREINAMENTO') {
      for (const rel of myOpReports) bump(getReportYear(rel.dataOperacao, rel.createdAt));
      for (const rel of myCatOpReports) bump(getReportYear(rel.dataOperacao, rel.createdAt));
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => sortYearsDesc(a, b))
      .map(([year, count]) => ({ year, count }));
  }, [myCategoryFilter, myReports, myOpReports, myCatOpReports]);

  const filteredMyReports = useMemo(() => {
    const q = normalizeText(mySearch);
    return myReports.filter(rel => {
      if (myYearFilter !== 'TODOS' && getReportYear(rel.dataTreinamento, rel.createdAt) !== myYearFilter) {
        return false;
      }
      const isCreator = rel.operadorId === currentUser.id;
      const myPart = (rel.participantes || []).find(p => p.userId === currentUser.id);
      const isPendingForMe = Boolean(myPart && !myPart.signed);
      const isSignedJointForMe = Boolean(myPart && myPart.signed);

      if (myFilter === 'CRIADOS' && !isCreator) return false;
      if (myFilter === 'ASSINADOS' && !isSignedJointForMe) return false;
      if (myFilter === 'PENDENTES' && !isPendingForMe) return false;

      if (q) {
        const partNames = (rel.participantes || []).map(p => `${p.name} ${p.masp} ${p.unitName || ''}`).join(' ');
        const otherUnitNames = (rel.outrasUnidades || []).map(u => u.name).join(' ');
        const hay = normalizeText(
          `${formatDateBr(rel.dataTreinamento)} ${rel.tituloTreinamento} ${rel.modalidadeLocal} ${rel.modalidadeParticipacao} ${rel.operadorNome} ${rel.operadorMasp} ${rel.unitName || ''} ${partNames} ${otherUnitNames} ${rel.descricao}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myReports, myYearFilter, myFilter, mySearch, currentUser.id]);

  const filteredMyOpReports = useMemo(() => {
    const q = normalizeText(mySearch);
    return myOpReports.filter(rel => {
      if (myYearFilter !== 'TODOS' && getReportYear(rel.dataOperacao, rel.createdAt) !== myYearFilter) {
        return false;
      }
      const isCreator = rel.criadorId === currentUser.id;
      const myOp = (rel.operadores || []).find(op => op.userId === currentUser.id);
      const eff = myOp ? isPolOpOperatorEffectivelySigned(myOp, rel.createdAt) : null;
      const isPendingForMe = Boolean(myOp && eff && !eff.signed);
      const isSignedJointForMe = Boolean(myOp && eff && eff.signed && !isCreator);

      if (myFilter === 'CRIADOS' && !isCreator) return false;
      if (myFilter === 'ASSINADOS' && !isSignedJointForMe) return false;
      if (myFilter === 'PENDENTES' && !isPendingForMe) return false;

      if (q) {
        const munExtra = (rel.outrosMunicipios || []).map(m => `${m.municipio} ${m.uf}`).join(' ');
        const opNames = (rel.operadores || []).map(o => `${o.name} ${o.masp} ${o.cargo || ''} ${o.numeroOperador || ''}`).join(' ');
        const vtrText = (rel.viaturas || [])
          .map(v => `${v.placa} ${v.descricao} ${(v.operadores || []).map(o => `${o.name} ${o.masp}`).join(' ')}`)
          .join(' ');
        const deptApoio = (rel.departamentosApoio || []).join(' ');
        const equipesTxt = (rel.equipesEmpregadas || []).map(eq => eq.nome).join(' ');
        const tipoAtendTxt = formatTipoAtendimentoEstruturadoResumo(rel.tiposAtendimentoEstruturado, rel.tipoAtendimento);
        const detObj = rel.detalhesAdicionais || {};
        const detalhesTxt = [
          detObj.mandadoPrisao?.ativo ? `Mandado de Prisão ${formatMandadoPrisaoResumo(detObj.mandadoPrisao)}` : '',
          detObj.mandadoBusca?.ativo ? `Mandado de Busca ${formatMandadoBuscaResumo(detObj.mandadoBusca)}` : '',
          detObj.gerenciamentoCrise?.ativo ? `Gerenciamento de Crise ${formatGerenciamentoCriseResumo(detObj.gerenciamentoCrise)}` : ''
        ]
          .filter(Boolean)
          .join(' ');
        const hay = normalizeText(
          `${formatDateBr(rel.dataSaidaBase || rel.dataOperacao)} ${formatDateBr(rel.dataOperacao)} ${rel.unitName || ''} ${rel.municipioOperacao} ${rel.estadoOperacao} ${rel.enderecoFato || ''} ${rel.unidadeSolicitante || ''} ${rel.generoHistorico || ''} ${rel.tipoHistorico || ''} ${rel.operadoresRawHistorico || ''} ${munExtra} ${tipoAtendTxt} ${rel.acionamentoVia} ${rel.acionamentoOutrosDescricao || ''} ${rel.acionamentoObservacoes || ''} ${rel.reds || ''} ${equipesTxt} ${deptApoio} ${rel.criadorNome} ${opNames} ${vtrText} ${detalhesTxt} ${rel.sinopse}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myOpReports, myYearFilter, myFilter, mySearch, currentUser.id]);

  const filteredMyCatOpReports = useMemo(() => {
    const q = normalizeText(mySearch);
    return myCatOpReports.filter(rel => {
      if (myYearFilter !== 'TODOS' && getReportYear(rel.dataOperacao, rel.createdAt) !== myYearFilter) {
        return false;
      }
      const isCreator = rel.criadorId === currentUser.id;
      const myOp = (rel.operadores || []).find(op => op.userId === currentUser.id);
      const eff = myOp ? isPolOpOperatorEffectivelySigned(myOp, rel.createdAt) : null;
      const isPendingForMe = Boolean(myOp && eff && !eff.signed);
      const isSignedJointForMe = Boolean(myOp && eff && eff.signed && !isCreator);

      if (myFilter === 'CRIADOS' && !isCreator) return false;
      if (myFilter === 'ASSINADOS' && !isSignedJointForMe) return false;
      if (myFilter === 'PENDENTES' && !isPendingForMe) return false;

      if (q) {
        const munExtra = (rel.outrosMunicipios || []).map(m => `${m.municipio} ${m.uf}`).join(' ');
        const opNames = (rel.operadores || []).map(o => `${o.name} ${o.masp} ${o.cargo || ''}`).join(' ');
        const aeroText = (rel.aeronaves || []).map(a => `${a.tipo} ${a.prefixo} ${a.pilotoNome || ''} ${a.copilotoNome || ''}`).join(' ');
        const vtrText = (rel.viaturas || []).map(v => `${v.placa} ${v.descricao} ${v.tipoApoio}`).join(' ');
        const hay = normalizeText(
          `${formatDateBr(rel.dataOperacao)} ${rel.municipioOperacao} ${rel.estadoOperacao} ${munExtra} ${rel.tipoVoo || ''} ${rel.tipoVooOutrosDescricao || ''} ${rel.criadorNome} ${opNames} ${aeroText} ${vtrText} ${rel.sinopseVoo}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myCatOpReports, myYearFilter, myFilter, mySearch, currentUser.id]);

  const myTrainByYear = useMemo(
    () =>
      groupReportsByYear<RelatorioTreinamentoPolicial>(filteredMyReports, r =>
        getReportYear(r.dataTreinamento, r.createdAt)
      ),
    [filteredMyReports]
  );

  const myOpsByYear = useMemo(
    () =>
      groupDualOpsByYear<RelatorioOperacaoCat, RelatorioOperacaoPolicial>(
        filteredMyCatOpReports,
        filteredMyOpReports,
        r => getReportYear(r.dataOperacao, r.createdAt),
        r => getReportYear(r.dataOperacao, r.createdAt)
      ),
    [filteredMyCatOpReports, filteredMyOpReports]
  );

  // Relatórios da Unidade (escopo da unidade selecionada — inclui histórico de unidades/siglas equivalentes)
  const unitScopedTrainReports = useMemo(() => {
    if (!canViewUnitReports) return [];
    return allReports.filter(rel => {
      if (!effectiveUnitId) return true;
      if (rel.unitId || rel.unitName) {
        if (matchesUnitOrAlias(rel.unitId, rel.unitName, effectiveUnitId, units)) return true;
        if (rel.unitId) return false;
      }
      const creator = allUsers.find(u => u.id === rel.operadorId);
      return Boolean(creator?.unitId && equivalentUnitIds.has(creator.unitId));
    });
  }, [canViewUnitReports, allReports, effectiveUnitId, equivalentUnitIds, units, allUsers]);

  const unitScopedOpReports = useMemo(() => {
    if (!canViewUnitReports) return [];
    return allOpReports.filter(rel => {
      if (!effectiveUnitId) return true;
      if (rel.unitId || rel.unitName) {
        if (matchesUnitOrAlias(rel.unitId, rel.unitName, effectiveUnitId, units)) return true;
        if (rel.unitId) return false;
      }
      const creator = allUsers.find(u => u.id === rel.criadorId);
      return Boolean(creator?.unitId && equivalentUnitIds.has(creator.unitId));
    });
  }, [canViewUnitReports, allOpReports, effectiveUnitId, equivalentUnitIds, units, allUsers]);

  const unitScopedCatOpReports = useMemo(() => {
    if (!canViewUnitReports || !isCatUnit) return [];
    return allCatOpReports.filter(rel => {
      if (!effectiveUnitId) return true;
      if (rel.unitId || rel.unitName) {
        if (matchesUnitOrAlias(rel.unitId, rel.unitName, effectiveUnitId, units)) return true;
        if (rel.unitId) return false;
      }
      const creator = allUsers.find(u => u.id === rel.criadorId);
      return Boolean(creator?.unitId && equivalentUnitIds.has(creator.unitId));
    });
  }, [canViewUnitReports, isCatUnit, allCatOpReports, effectiveUnitId, equivalentUnitIds, units, allUsers]);

  const totalUnitOpsCount = unitScopedOpReports.length + unitScopedCatOpReports.length;
  const totalUnitReportsCount = unitScopedTrainReports.length + totalUnitOpsCount;

  const unitOperatorsForFilter = useMemo(() => {
    const map = new Map<string, { id: string; name: string; masp: string }>();
    for (const u of allUsers) {
      if (effectiveUnitId && (!u.unitId || !equivalentUnitIds.has(u.unitId))) continue;
      if (u.id && !map.has(u.id)) {
        map.set(u.id, { id: u.id, name: u.name, masp: u.masp || '' });
      }
    }
    for (const rel of unitScopedTrainReports) {
      if (rel.operadorId && !map.has(rel.operadorId)) {
        map.set(rel.operadorId, { id: rel.operadorId, name: rel.operadorNome, masp: rel.operadorMasp || '' });
      }
      for (const p of rel.participantes || []) {
        if (p.userId && !map.has(p.userId)) {
          map.set(p.userId, { id: p.userId, name: p.name, masp: p.masp || '' });
        }
      }
    }
    for (const rel of unitScopedOpReports) {
      if (rel.criadorId && !map.has(rel.criadorId)) {
        map.set(rel.criadorId, { id: rel.criadorId, name: rel.criadorNome, masp: rel.criadorMasp || '' });
      }
      for (const o of rel.operadores || []) {
        if (o.userId && !map.has(o.userId)) {
          map.set(o.userId, { id: o.userId, name: o.name, masp: o.masp || '' });
        }
      }
    }
    for (const rel of unitScopedCatOpReports) {
      if (rel.criadorId && !map.has(rel.criadorId)) {
        map.set(rel.criadorId, { id: rel.criadorId, name: rel.criadorNome, masp: rel.criadorMasp || '' });
      }
      for (const o of rel.operadores || []) {
        if (o.userId && !map.has(o.userId)) {
          map.set(o.userId, { id: o.userId, name: o.name, masp: o.masp || '' });
        }
      }
    }
    if (effectiveUnitId) {
      for (const eq of storage.getEquipesUnidade()) {
        if (eq.unitId !== effectiveUnitId) continue;
        for (const m of eq.membros || []) {
          if (m.userId && !map.has(m.userId)) {
            map.set(m.userId, { id: m.userId, name: m.userName, masp: m.userMasp || '' });
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [allUsers, effectiveUnitId, unitScopedTrainReports, unitScopedOpReports, unitScopedCatOpReports]);

  // Carrega lista de municípios da UF selecionada no filtro da unidade
  useEffect(() => {
    if (!unitEstadoFilter) return;
    const uf = unitEstadoFilter.toUpperCase();
    if (unitMunicipiosCache[uf] && unitMunicipiosCache[uf].length > 30) return;
    let active = true;
    const cached = getCachedMunicipiosPorUF(uf);
    if (cached.length > 0 && !unitMunicipiosCache[uf]) {
      setUnitMunicipiosCache(prev => ({ ...prev, [uf]: cached }));
    }
    fetchMunicipiosPorUF(uf)
      .then(list => {
        if (active && list.length > 0) {
          setUnitMunicipiosCache(prev => ({ ...prev, [uf]: list }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitEstadoFilter]);

  const unitDepartmentsForFilter = useMemo(() => {
    const options: { value: string; label: string; deptId?: string; deptName: string }[] = [];
    const seenNames = new Set<string>();
    for (const d of [...departments].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))) {
      options.push({ value: `ID:${d.id}`, label: d.name, deptId: d.id, deptName: d.name });
      seenNames.add(normalizeText(d.name));
    }
    for (const rel of unitScopedOpReports) {
      for (const da of rel.departamentosApoio || []) {
        const clean = String(da || '').trim();
        if (!clean || seenNames.has(normalizeText(clean))) continue;
        seenNames.add(normalizeText(clean));
        options.push({ value: `APOIO:${clean}`, label: `${clean} (Apoio)`, deptName: clean });
      }
    }
    for (const rel of unitScopedCatOpReports) {
      for (const da of rel.departamentosApoio || []) {
        const clean = String(da || '').trim();
        if (!clean || seenNames.has(normalizeText(clean))) continue;
        seenNames.add(normalizeText(clean));
        options.push({ value: `APOIO:${clean}`, label: `${clean} (Apoio)`, deptName: clean });
      }
      for (const emb of rel.embarcadosExternos || []) {
        const clean = String(emb.departmentName || '').trim();
        if (!clean || seenNames.has(normalizeText(clean))) continue;
        seenNames.add(normalizeText(clean));
        options.push({ value: `APOIO:${clean}`, label: clean, deptName: clean });
      }
    }
    return options;
  }, [departments, unitScopedOpReports, unitScopedCatOpReports]);

  const unitCidadesForFilter = useMemo(() => {
    const map = new Map<string, string>();
    const addCity = (city?: string | null) => {
      const clean = String(city || '').trim();
      if (!clean) return;
      const key = normalizeText(clean);
      if (!map.has(key)) map.set(key, clean);
    };

    if (unitEstadoFilter) {
      for (const m of unitMunicipiosCache[unitEstadoFilter] || getCachedMunicipiosPorUF(unitEstadoFilter)) {
        addCity(m);
      }
      for (const rel of unitScopedOpReports) {
        if (rel.estadoOperacao === unitEstadoFilter) addCity(rel.municipioOperacao);
        for (const om of rel.outrosMunicipios || []) {
          if (om.uf === unitEstadoFilter) addCity(om.municipio);
        }
      }
      for (const rel of unitScopedCatOpReports) {
        if (rel.estadoOperacao === unitEstadoFilter) addCity(rel.municipioOperacao);
        for (const om of rel.outrosMunicipios || []) {
          if (om.uf === unitEstadoFilter) addCity(om.municipio);
        }
      }
    } else {
      for (const rel of unitScopedOpReports) {
        addCity(rel.municipioOperacao);
        for (const om of rel.outrosMunicipios || []) addCity(om.municipio);
      }
      for (const rel of unitScopedCatOpReports) {
        addCity(rel.municipioOperacao);
        for (const om of rel.outrosMunicipios || []) addCity(om.municipio);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [unitEstadoFilter, unitMunicipiosCache, unitScopedOpReports, unitScopedCatOpReports]);

  const unitViaturasForFilter = useMemo(() => {
    const map = new Map<string, { value: string; placa: string; descricao: string }>();
    const register = (id: string, placa?: string, descricao?: string) => {
      const cleanPlaca = String(placa || '').trim();
      if (!cleanPlaca) return;
      const key = normalizeText(cleanPlaca);
      if (!map.has(key)) {
        map.set(key, { value: id || cleanPlaca, placa: cleanPlaca, descricao: String(descricao || '').trim() });
      }
    };
    for (const v of storage.getViaturas()) {
      if (!effectiveUnitId || v.unitId === effectiveUnitId) {
        register(v.id, v.placa, v.descricao);
      }
    }
    for (const rel of unitScopedOpReports) {
      for (const v of rel.viaturas || []) register(v.id, v.placa, v.descricao);
    }
    for (const rel of unitScopedCatOpReports) {
      for (const v of rel.viaturas || []) register(v.id, v.placa, v.descricao);
    }
    return Array.from(map.values()).sort((a, b) => a.placa.localeCompare(b.placa, 'pt-BR'));
  }, [effectiveUnitId, unitScopedOpReports, unitScopedCatOpReports, dataVersion, localVersion]);

  const unitAeronavesForFilter = useMemo(() => {
    if (!isCatUnit) return [];
    const map = new Map<string, { value: string; tipo: string; prefixo: string; descricao: string }>();
    const register = (id: string, tipo?: string, prefixo?: string, descricao?: string) => {
      const cleanPref = String(prefixo || '').trim();
      if (!cleanPref) return;
      const key = normalizeText(cleanPref);
      if (!map.has(key)) {
        map.set(key, {
          value: id || cleanPref,
          tipo: String(tipo || '').trim(),
          prefixo: cleanPref,
          descricao: String(descricao || '').trim()
        });
      }
    };
    for (const a of storage.getAeronaves()) {
      if (!effectiveUnitId || a.unitId === effectiveUnitId) {
        register(a.id, a.tipo, a.prefixo, a.descricao);
      }
    }
    for (const rel of unitScopedCatOpReports) {
      for (const a of rel.aeronaves || []) register(a.aeronaveId, a.tipo, a.prefixo, a.descricao);
    }
    return Array.from(map.values()).sort((a, b) => a.prefixo.localeCompare(b.prefixo, 'pt-BR'));
  }, [isCatUnit, effectiveUnitId, unitScopedCatOpReports, dataVersion, localVersion]);

  const selectedUnitDeptOpt = useMemo(
    () => unitDepartmentsForFilter.find(d => d.value === unitDepartmentFilter) || null,
    [unitDepartmentsForFilter, unitDepartmentFilter]
  );
  const selectedUnitViaturaOpt = useMemo(
    () => unitViaturasForFilter.find(v => v.value === unitViaturaFilter) || null,
    [unitViaturasForFilter, unitViaturaFilter]
  );
  const selectedUnitAeronaveOpt = useMemo(
    () => unitAeronavesForFilter.find(a => a.value === unitAeronaveFilter) || null,
    [unitAeronavesForFilter, unitAeronaveFilter]
  );

  const hasOperationOnlyUnitFilter = Boolean(
    unitEstadoFilter || unitCidadeFilter || unitViaturaFilter || (isCatUnit && unitAeronaveFilter)
  );

  const unitAvailableYears = useMemo(() => {
    const counts = new Map<string, number>();
    const bump = (y: string) => counts.set(y, (counts.get(y) || 0) + 1);
    if (unitCategoryFilter !== 'OPERACOES') {
      for (const rel of unitScopedTrainReports) bump(getReportYear(rel.dataTreinamento, rel.createdAt));
    }
    if (unitCategoryFilter !== 'TREINAMENTO') {
      for (const rel of unitScopedOpReports) bump(getReportYear(rel.dataOperacao, rel.createdAt));
      for (const rel of unitScopedCatOpReports) bump(getReportYear(rel.dataOperacao, rel.createdAt));
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => sortYearsDesc(a, b))
      .map(([year, count]) => ({ year, count }));
  }, [unitCategoryFilter, unitScopedTrainReports, unitScopedOpReports, unitScopedCatOpReports]);

  const filteredUnitTrainReports = useMemo(() => {
    if (hasOperationOnlyUnitFilter) return [];
    const q = normalizeText(unitSearch);
    return unitScopedTrainReports.filter(rel => {
      if (unitYearFilter !== 'TODOS' && getReportYear(rel.dataTreinamento, rel.createdAt) !== unitYearFilter) {
        return false;
      }
      const dt = String(rel.dataTreinamento || '').slice(0, 10);
      if (unitDateStart && dt < unitDateStart) return false;
      if (unitDateEnd && dt > unitDateEnd) return false;
      if (selectedUnitDeptOpt) {
        if (!selectedUnitDeptOpt.deptId) return false;
        const unitDeptId = rel.departmentId || units.find(u => u.id === rel.unitId)?.departmentId || effectiveDeptId;
        const matchesMainDept = unitDeptId === selectedUnitDeptOpt.deptId;
        const matchesOtherUnits = (rel.outrasUnidades || []).some(
          ou => units.find(u => u.id === ou.id)?.departmentId === selectedUnitDeptOpt.deptId
        );
        if (!matchesMainDept && !matchesOtherUnits) return false;
      }
      if (unitOperatorId) {
        const matchOp =
          rel.operadorId === unitOperatorId ||
          (rel.participantes || []).some(p => p.userId === unitOperatorId);
        if (!matchOp) return false;
      }
      if (q) {
        const partNames = (rel.participantes || []).map(p => `${p.name} ${p.masp} ${p.unitName || ''}`).join(' ');
        const otherUnitNames = (rel.outrasUnidades || []).map(u => u.name).join(' ');
        const hay = normalizeText(
          `${formatDateBr(rel.dataTreinamento)} ${rel.tituloTreinamento} ${rel.modalidadeLocal} ${rel.modalidadeParticipacao} ${rel.operadorNome} ${rel.operadorMasp} ${rel.unitName || ''} ${partNames} ${otherUnitNames} ${rel.descricao}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    hasOperationOnlyUnitFilter,
    unitScopedTrainReports,
    unitYearFilter,
    unitSearch,
    unitDateStart,
    unitDateEnd,
    selectedUnitDeptOpt,
    units,
    effectiveDeptId,
    unitOperatorId
  ]);

  const filteredUnitOpReports = useMemo(() => {
    if (isCatUnit && unitAeronaveFilter) return [];
    const q = normalizeText(unitSearch);
    const cityNorm = normalizeText(unitCidadeFilter);
    return unitScopedOpReports.filter(rel => {
      if (unitYearFilter !== 'TODOS' && getReportYear(rel.dataOperacao, rel.createdAt) !== unitYearFilter) {
        return false;
      }
      const dt = String(rel.dataOperacao || '').slice(0, 10);
      if (unitDateStart && dt < unitDateStart) return false;
      if (unitDateEnd && dt > unitDateEnd) return false;
      if (selectedUnitDeptOpt) {
        const unitDeptId = rel.departmentId || units.find(u => u.id === rel.unitId)?.departmentId || effectiveDeptId;
        const deptNameNorm = normalizeText(selectedUnitDeptOpt.deptName);
        const matchesMainDept = Boolean(selectedUnitDeptOpt.deptId && unitDeptId === selectedUnitDeptOpt.deptId);
        const matchesApoio = (rel.departamentosApoio || []).some(da => {
          const daNorm = normalizeText(da);
          return daNorm === deptNameNorm || daNorm.includes(deptNameNorm) || deptNameNorm.includes(daNorm);
        });
        if (!matchesMainDept && !matchesApoio) return false;
      }
      if (unitEstadoFilter) {
        const matchUf =
          rel.estadoOperacao === unitEstadoFilter ||
          (rel.outrosMunicipios || []).some(m => m.uf === unitEstadoFilter);
        if (!matchUf) return false;
      }
      if (cityNorm) {
        const matchCity =
          normalizeText(rel.municipioOperacao) === cityNorm ||
          (rel.outrosMunicipios || []).some(m => normalizeText(m.municipio) === cityNorm);
        if (!matchCity) return false;
      }
      if (unitOperatorId) {
        const matchOp =
          rel.criadorId === unitOperatorId ||
          (rel.operadores || []).some(o => o.userId === unitOperatorId) ||
          (rel.viaturas || []).some(v => (v.operadores || []).some(o => o.userId === unitOperatorId));
        if (!matchOp) return false;
      }
      if (selectedUnitViaturaOpt) {
        const placaNorm = normalizeText(selectedUnitViaturaOpt.placa);
        const matchVtr = (rel.viaturas || []).some(
          v => v.id === selectedUnitViaturaOpt.value || normalizeText(v.placa) === placaNorm
        );
        if (!matchVtr) return false;
      }
      if (q) {
        const munExtra = (rel.outrosMunicipios || []).map(m => `${m.municipio} ${m.uf}`).join(' ');
        const opNames = (rel.operadores || []).map(o => `${o.name} ${o.masp} ${o.cargo || ''} ${o.numeroOperador || ''}`).join(' ');
        const vtrText = (rel.viaturas || [])
          .map(v => `${v.placa} ${v.descricao} ${(v.operadores || []).map(o => `${o.name} ${o.masp}`).join(' ')}`)
          .join(' ');
        const deptApoio = (rel.departamentosApoio || []).join(' ');
        const equipesTxt = (rel.equipesEmpregadas || []).map(eq => eq.nome).join(' ');
        const tipoAtendTxt = formatTipoAtendimentoEstruturadoResumo(rel.tiposAtendimentoEstruturado, rel.tipoAtendimento);
        const detObj = rel.detalhesAdicionais || {};
        const detalhesTxt = [
          detObj.mandadoPrisao?.ativo ? `Mandado de Prisão ${formatMandadoPrisaoResumo(detObj.mandadoPrisao)}` : '',
          detObj.mandadoBusca?.ativo ? `Mandado de Busca ${formatMandadoBuscaResumo(detObj.mandadoBusca)}` : '',
          detObj.gerenciamentoCrise?.ativo ? `Gerenciamento de Crise ${formatGerenciamentoCriseResumo(detObj.gerenciamentoCrise)}` : ''
        ]
          .filter(Boolean)
          .join(' ');
        const hay = normalizeText(
          `${formatDateBr(rel.dataSaidaBase || rel.dataOperacao)} ${formatDateBr(rel.dataOperacao)} ${rel.municipioOperacao} ${rel.estadoOperacao} ${rel.enderecoFato || ''} ${rel.unidadeSolicitante || ''} ${rel.generoHistorico || ''} ${rel.tipoHistorico || ''} ${rel.operadoresRawHistorico || ''} ${munExtra} ${tipoAtendTxt} ${rel.acionamentoVia} ${rel.acionamentoOutrosDescricao || ''} ${rel.acionamentoObservacoes || ''} ${rel.reds || ''} ${equipesTxt} ${deptApoio} ${rel.criadorNome} ${opNames} ${vtrText} ${detalhesTxt} ${rel.sinopse}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    isCatUnit,
    unitAeronaveFilter,
    unitScopedOpReports,
    unitYearFilter,
    unitSearch,
    unitDateStart,
    unitDateEnd,
    selectedUnitDeptOpt,
    units,
    effectiveDeptId,
    unitEstadoFilter,
    unitCidadeFilter,
    unitOperatorId,
    selectedUnitViaturaOpt
  ]);

  const filteredUnitCatOpReports = useMemo(() => {
    const q = normalizeText(unitSearch);
    const cityNorm = normalizeText(unitCidadeFilter);
    return unitScopedCatOpReports.filter(rel => {
      if (unitYearFilter !== 'TODOS' && getReportYear(rel.dataOperacao, rel.createdAt) !== unitYearFilter) {
        return false;
      }
      const dt = String(rel.dataOperacao || '').slice(0, 10);
      if (unitDateStart && dt < unitDateStart) return false;
      if (unitDateEnd && dt > unitDateEnd) return false;
      if (selectedUnitDeptOpt) {
        const unitDeptId = rel.departmentId || units.find(u => u.id === rel.unitId)?.departmentId || effectiveDeptId;
        const deptNameNorm = normalizeText(selectedUnitDeptOpt.deptName);
        const matchesMainDept = Boolean(selectedUnitDeptOpt.deptId && unitDeptId === selectedUnitDeptOpt.deptId);
        const matchesApoio = (rel.departamentosApoio || []).some(da => {
          const daNorm = normalizeText(da);
          return daNorm === deptNameNorm || daNorm.includes(deptNameNorm) || deptNameNorm.includes(daNorm);
        });
        const matchesEmb = (rel.embarcadosExternos || []).some(
          e =>
            (selectedUnitDeptOpt.deptId && e.departmentId === selectedUnitDeptOpt.deptId) ||
            (e.departmentName && normalizeText(e.departmentName) === deptNameNorm)
        );
        if (!matchesMainDept && !matchesApoio && !matchesEmb) return false;
      }
      if (unitEstadoFilter) {
        const matchUf =
          rel.estadoOperacao === unitEstadoFilter ||
          (rel.outrosMunicipios || []).some(m => m.uf === unitEstadoFilter);
        if (!matchUf) return false;
      }
      if (cityNorm) {
        const matchCity =
          normalizeText(rel.municipioOperacao) === cityNorm ||
          (rel.outrosMunicipios || []).some(m => normalizeText(m.municipio) === cityNorm);
        if (!matchCity) return false;
      }
      if (unitOperatorId) {
        const matchOp =
          rel.criadorId === unitOperatorId ||
          (rel.operadores || []).some(o => o.userId === unitOperatorId) ||
          (rel.aeronaves || []).some(a => a.pilotoId === unitOperatorId || a.copilotoId === unitOperatorId) ||
          (rel.tripulantesOperacionais || []).some(t => t.userId === unitOperatorId) ||
          (rel.tripulantesOutraUnidade || []).some(t => t.userId === unitOperatorId) ||
          (rel.equipeSolo || []).some(s => s.userId === unitOperatorId) ||
          (rel.viaturas || []).some(v => (v.operadores || []).some(o => o.userId === unitOperatorId)) ||
          (rel.embarcadosExternos || []).some(e => e.userId === unitOperatorId);
        if (!matchOp) return false;
      }
      if (selectedUnitViaturaOpt) {
        const placaNorm = normalizeText(selectedUnitViaturaOpt.placa);
        const matchVtr = (rel.viaturas || []).some(
          v => v.id === selectedUnitViaturaOpt.value || normalizeText(v.placa) === placaNorm
        );
        if (!matchVtr) return false;
      }
      if (selectedUnitAeronaveOpt) {
        const prefNorm = normalizeText(selectedUnitAeronaveOpt.prefixo);
        const matchAero =
          rel.comEmpregoAeronave &&
          (rel.aeronaves || []).some(
            a => a.aeronaveId === selectedUnitAeronaveOpt.value || normalizeText(a.prefixo) === prefNorm
          );
        if (!matchAero) return false;
      }
      if (q) {
        const munExtra = (rel.outrosMunicipios || []).map(m => `${m.municipio} ${m.uf}`).join(' ');
        const deptApoio = (rel.departamentosApoio || []).join(' ');
        const opNames = (rel.operadores || []).map(o => `${o.name} ${o.masp} ${o.cargo || ''}`).join(' ');
        const aeroText = (rel.aeronaves || []).map(a => `${a.tipo} ${a.prefixo} ${a.pilotoNome || ''} ${a.copilotoNome || ''}`).join(' ');
        const vtrText = (rel.viaturas || []).map(v => `${v.placa} ${v.descricao} ${v.tipoApoio}`).join(' ');
        const hay = normalizeText(
          `${formatDateBr(rel.dataOperacao)} ${rel.municipioOperacao} ${rel.estadoOperacao} ${munExtra} ${deptApoio} ${rel.tipoVoo || ''} ${rel.criadorNome} ${opNames} ${aeroText} ${vtrText} ${rel.sinopseVoo}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    unitScopedCatOpReports,
    unitYearFilter,
    unitSearch,
    unitDateStart,
    unitDateEnd,
    selectedUnitDeptOpt,
    units,
    effectiveDeptId,
    unitEstadoFilter,
    unitCidadeFilter,
    unitOperatorId,
    selectedUnitViaturaOpt,
    selectedUnitAeronaveOpt
  ]);

  const unitTrainByYear = useMemo(
    () =>
      groupReportsByYear<RelatorioTreinamentoPolicial>(filteredUnitTrainReports, r =>
        getReportYear(r.dataTreinamento, r.createdAt)
      ),
    [filteredUnitTrainReports]
  );

  const unitOpsByYear = useMemo(
    () =>
      groupDualOpsByYear<RelatorioOperacaoCat, RelatorioOperacaoPolicial>(
        filteredUnitCatOpReports,
        filteredUnitOpReports,
        r => getReportYear(r.dataOperacao, r.createdAt),
        r => getReportYear(r.dataOperacao, r.createdAt)
      ),
    [filteredUnitCatOpReports, filteredUnitOpReports]
  );

  const totalFilteredUnitHistoryCount =
    (unitCategoryFilter !== 'OPERACOES' ? filteredUnitTrainReports.length : 0) +
    (unitCategoryFilter !== 'TREINAMENTO'
      ? filteredUnitOpReports.length + filteredUnitCatOpReports.length
      : 0);

  const hasActiveUnitFilters = Boolean(
    unitSearch ||
      unitYearFilter !== 'TODOS' ||
      unitDateStart ||
      unitDateEnd ||
      unitDepartmentFilter ||
      unitEstadoFilter ||
      unitCidadeFilter ||
      unitOperatorId ||
      unitViaturaFilter ||
      (isCatUnit && unitAeronaveFilter) ||
      unitCategoryFilter !== (isOperationsMode ? 'OPERACOES' : 'TREINAMENTO')
  );

  const clearUnitFilters = () => {
    setUnitSearch('');
    setUnitYearFilter('TODOS');
    setUnitDateStart('');
    setUnitDateEnd('');
    setUnitDepartmentFilter('');
    setUnitEstadoFilter('');
    setUnitCidadeFilter('');
    setUnitOperatorId('');
    setUnitViaturaFilter('');
    setUnitAeronaveFilter('');
    setUnitCategoryFilter(isOperationsMode ? 'OPERACOES' : 'TREINAMENTO');
  };

  const handlePrintUnitHistory = () => {
    const trains = unitCategoryFilter !== 'OPERACOES' ? filteredUnitTrainReports : [];
    const polOps = unitCategoryFilter !== 'TREINAMENTO' ? filteredUnitOpReports : [];
    const catOps = unitCategoryFilter !== 'TREINAMENTO' ? filteredUnitCatOpReports : [];
    const totalCount = trains.length + polOps.length + catOps.length;

    if (totalCount === 0) {
      setFeedback({
        type: 'error',
        message: 'Nenhum relatório encontrado para os filtros selecionados para impressão.'
      });
      return;
    }

    const issuerUnitObj = units.find(u => u.id === currentUser.unitId) || units.find(u => u.id === effectiveUnitId);
    const issuerDeptObj =
      departments.find(d => d.id === (issuerUnitObj?.departmentId || currentUser.departmentId || effectiveDeptId));
    const logoUrl = getSystemLogo(issuerUnitObj, issuerDeptObj);
    const docTitle = buildStandardDocumentTitle(
      `Histórico de Relatórios da Unidade — ${activeUnitName}`,
      activeUnitName,
      currentUser.name
    );

    const activeFilterTags: string[] = [];
    if (unitCategoryFilter !== 'TODOS') {
      activeFilterTags.push(
        `Tipo: ${unitCategoryFilter === 'TREINAMENTO' ? 'Treinamento' : 'Operações'}`
      );
    }
    if (unitDateStart || unitDateEnd) {
      activeFilterTags.push(
        `Período: ${unitDateStart ? formatDateBr(unitDateStart) : 'Início'} até ${
          unitDateEnd ? formatDateBr(unitDateEnd) : 'Atual'
        }`
      );
    }
    if (selectedUnitDeptOpt) activeFilterTags.push(`Departamento: ${selectedUnitDeptOpt.label}`);
    if (unitEstadoFilter) activeFilterTags.push(`Estado: ${unitEstadoFilter}`);
    if (unitCidadeFilter) activeFilterTags.push(`Cidade: ${unitCidadeFilter}`);
    if (unitOperatorId) {
      const opObj = unitOperatorsForFilter.find(o => o.id === unitOperatorId);
      activeFilterTags.push(
        `Policial: ${opObj ? `${opObj.name}${opObj.masp ? ` (${formatMasp(opObj.masp)})` : ''}` : unitOperatorId}`
      );
    }
    if (selectedUnitViaturaOpt) {
      activeFilterTags.push(
        `Veículo: ${selectedUnitViaturaOpt.placa}${
          selectedUnitViaturaOpt.descricao ? ` — ${selectedUnitViaturaOpt.descricao}` : ''
        }`
      );
    }
    if (isCatUnit && selectedUnitAeronaveOpt) {
      activeFilterTags.push(
        `Aeronave: ${selectedUnitAeronaveOpt.tipo} ${selectedUnitAeronaveOpt.prefixo}`
      );
    }
    if (unitSearch.trim()) activeFilterTags.push(`Busca: "${unitSearch.trim()}"`);

    const filtersSummaryText =
      activeFilterTags.length > 0 ? activeFilterTags.join(' • ') : 'Todos os registros da unidade (sem restrição de filtro)';

    const totalCatFlightHours =
      isCatUnit && catOps.length > 0
        ? sumFlightHoursHHMM(catOps.flatMap(r => (r.comEmpregoAeronave ? r.aeronaves || [] : [])))
        : '';

    const trainTableHtml =
      trains.length > 0
        ? `
      <div class="section-title">Relatórios de Treinamento da Unidade (${trains.length})</div>
      <table>
        <thead>
          <tr>
            <th style="width:9%;">Data</th>
            <th style="width:12%;">Título / Modalidade</th>
            <th style="width:22%;">Operador Digitador e Participantes</th>
            <th style="width:15%;">Outras Unidades</th>
            <th style="width:42%;">Descrição</th>
          </tr>
        </thead>
        <tbody>
          ${trains
            .map(rel => {
              const parts = rel.participantes || [];
              const participantesHtml =
                parts.length > 0
                  ? `<div style="margin-top:3px;font-size:9px;color:#475569;">${parts
                      .map(p => `${escapeHtmlText(p.name)}${p.unitName ? ` (${escapeHtmlText(p.unitName)})` : ''}`)
                      .join('; ')}</div>`
                  : '';
              const outrasU = (rel.outrasUnidades || []).map(u => escapeHtmlText(u.name)).join(', ') || '-';
              const disparoInlineHtml = buildDisparoRealInlineHtml(rel.disparoReal, rel.disparosReais);
              return `
                <tr>
                  <td style="font-family:monospace;white-space:nowrap;">${escapeHtmlText(formatDateBr(rel.dataTreinamento))}</td>
                  <td><strong>${escapeHtmlText(rel.tituloTreinamento)}</strong><br/><span style="font-size:9px;color:#475569;">${escapeHtmlText(rel.modalidadeLocal)} • ${escapeHtmlText(rel.modalidadeParticipacao)}</span></td>
                  <td><strong>${escapeHtmlText(rel.operadorNome)}</strong>${rel.operadorMasp ? `<br/><span style="font-size:9px;color:#475569;">MASP: ${escapeHtmlText(formatMasp(rel.operadorMasp))}</span>` : ''}${participantesHtml}</td>
                  <td>${outrasU}</td>
                  <td style="white-space:pre-wrap;word-break:break-word;">${disparoInlineHtml}${escapeHtmlText(rel.descricao)}</td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `
        : '';

    const catOpsTableHtml =
      catOps.length > 0
        ? `
      <div class="section-title">Relatórios de Operações CAT (${catOps.length})${
        totalCatFlightHours ? ` — Total Horas de Voo: ${escapeHtmlText(totalCatFlightHours)}` : ''
      }</div>
      <table>
        <thead>
          <tr>
            <th style="width:9%;">Data / Horário</th>
            <th style="width:13%;">Município(s) / UF</th>
            <th style="width:12%;">Modalidade / Voo</th>
            <th style="width:20%;">Aeronave e Tripulação</th>
            <th style="width:15%;">Viaturas / Equipe</th>
            <th style="width:31%;">Sinopse / Ocorrências</th>
          </tr>
        </thead>
        <tbody>
          ${catOps
            .map(rel => {
              const muns = [
                `${rel.municipioOperacao}/${rel.estadoOperacao}`,
                ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
              ];
              const aeroHtml =
                rel.comEmpregoAeronave && (rel.aeronaves || []).length > 0
                  ? (rel.aeronaves || [])
                      .map(
                        a =>
                          `<div><strong>${escapeHtmlText(a.tipo)} ${escapeHtmlText(a.prefixo)}</strong> (${escapeHtmlText(a.horasVoo || '00:00')})<br/><span style="font-size:9px;color:#334155;">Piloto: ${escapeHtmlText(a.pilotoNome || '-')}${a.copilotoNome ? ` • Copiloto: ${escapeHtmlText(a.copilotoNome)}` : ''}</span></div>`
                      )
                      .join('') +
                    ((rel.tripulantesOperacionais || []).length > 0
                      ? `<div style="font-size:9px;color:#475569;margin-top:2px;"><strong>Op. Aerotáticos:</strong> ${(rel.tripulantesOperacionais || [])
                          .map(t => escapeHtmlText(t.name))
                          .join(', ')}</div>`
                      : '')
                  : '<span style="color:#64748b;">Sem emprego de aeronave</span>';
              const vtrsHtml =
                (rel.viaturas || []).length > 0
                  ? (rel.viaturas || [])
                      .map(
                        v =>
                          `<div><strong style="font-family:monospace;">${escapeHtmlText(v.placa)}</strong>${
                            v.descricao ? ` (${escapeHtmlText(v.descricao)})` : ''
                          }${(v.operadores || []).length > 0 ? `<br/><span style="font-size:9px;color:#475569;">${(v.operadores || []).map(o => escapeHtmlText(o.name)).join(', ')}</span>` : ''}</div>`
                      )
                      .join('')
                  : !rel.comEmpregoAeronave && (rel.equipeSolo || []).length > 0
                  ? (rel.equipeSolo || []).map(s => escapeHtmlText(s.name)).join(', ')
                  : '-';
              const dispBadge = rel.teveDisparosCat
                ? `<div style="margin-top:4px;font-size:9px;color:#991b1b;"><strong>Disparos CAT:</strong> ${(rel.disparosCat || []).reduce((acc, d) => acc + (d.quantidadeTiros || 0), 0)} tiro(s)${
                    rel.teveObito ? ` • <strong>Óbitos: ${Number(rel.quantidadeObitos || 0)}</strong>` : ''
                  }</div>`
                : '';
              const catDeptApoioTxt =
                rel.apoioOutroDepartamento && (rel.departamentosApoio || []).length > 0
                  ? `<div style="font-size:9px;color:#475569;margin-top:2px;">Apoio: ${escapeHtmlText(
                      (rel.departamentosApoio || []).join(', ')
                    )}</div>`
                  : '';
              return `
                <tr>
                  <td style="font-family:monospace;white-space:nowrap;">${escapeHtmlText(formatDateBr(rel.dataOperacao))}<br/><span style="font-size:9px;color:#475569;">${escapeHtmlText(rel.horarioDecolagem)}–${escapeHtmlText(rel.horarioVooOperacao)}</span></td>
                  <td>${muns.map(m => escapeHtmlText(m)).join('<br/>')}${catDeptApoioTxt}</td>
                  <td><strong>${rel.comEmpregoAeronave ? 'Com Aeronave' : 'Sem Aeronave'}</strong>${
                    rel.comEmpregoAeronave && rel.tipoVoo
                      ? `<br/><span style="font-size:9px;color:#475569;">${escapeHtmlText(rel.tipoVoo)}</span>`
                      : ''
                  }</td>
                  <td>${aeroHtml}</td>
                  <td>${vtrsHtml}</td>
                  <td style="white-space:pre-wrap;word-break:break-word;">${escapeHtmlText(rel.sinopseVoo)}${dispBadge}</td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `
        : '';

    const polOpsTableHtml =
      polOps.length > 0
        ? `
      <div class="section-title">Relatórios de Operações da Unidade (${polOps.length})</div>
      <table>
        <thead>
          <tr>
            <th style="width:9%;">Data / Hora</th>
            <th style="width:13%;">Município(s) / UF</th>
            <th style="width:15%;">Atendimento / Apoio</th>
            <th style="width:13%;">Viaturas</th>
            <th style="width:18%;">Policiais / Operadores</th>
            <th style="width:32%;">Sinopse / Desfecho</th>
          </tr>
        </thead>
        <tbody>
          ${polOps
            .map(rel => {
              const muns = [
                `${rel.municipioOperacao}/${rel.estadoOperacao}`,
                ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
              ];
              const vtrsHtml =
                (rel.viaturas || []).length > 0
                  ? (rel.viaturas || [])
                      .map(v => `<div><strong style="font-family:monospace;">${escapeHtmlText(v.placa)}</strong>${v.descricao ? ` — ${escapeHtmlText(v.descricao)}` : ''}</div>`)
                      .join('')
                  : '-';
              const opsHtml = (rel.operadores || [])
                .map(o => `<div><strong>${escapeHtmlText(o.name)}</strong>${o.masp ? ` <span style="font-size:9px;color:#475569;">(${escapeHtmlText(formatMasp(o.masp))})</span>` : ''}</div>`)
                .join('');
              const deptApoioTxt =
                (rel.departamentosApoio || []).length > 0
                  ? `<div style="font-size:9px;color:#475569;margin-top:2px;">Apoio: ${escapeHtmlText((rel.departamentosApoio || []).join(', '))}</div>`
                  : '';
              const extras: string[] = [];
              if (rel.detalhesAdicionais?.mandadoPrisao?.ativo) {
                extras.push(`Mandado de Prisão: ${formatMandadoPrisaoResumo(rel.detalhesAdicionais.mandadoPrisao)}`);
              }
              if (rel.detalhesAdicionais?.mandadoBusca?.ativo) {
                extras.push(`Mandado de Busca: ${formatMandadoBuscaResumo(rel.detalhesAdicionais.mandadoBusca)}`);
              }
              if (rel.detalhesAdicionais?.gerenciamentoCrise?.ativo) {
                extras.push(`Crise: ${formatGerenciamentoCriseResumo(rel.detalhesAdicionais.gerenciamentoCrise)}`);
              }
              if (rel.houveObito) {
                extras.push(`Óbitos: ${rel.quantidadeObitos || 1}`);
              }
              const extrasHtml =
                extras.length > 0
                  ? `<div style="margin-top:4px;font-size:9px;color:#334155;"><strong>Detalhes:</strong> ${escapeHtmlText(extras.join(' | '))}</div>`
                  : '';
              const tipoResumoPrint = formatTipoAtendimentoEstruturadoResumo(
                rel.tiposAtendimentoEstruturado,
                rel.tipoAtendimento
              );
              const obsAcionHtml = rel.acionamentoObservacoes
                ? `<br/><span style="font-size:8.5px;color:#475569;">Obs.: ${escapeHtmlText(rel.acionamentoObservacoes)}</span>`
                : '';
              const redsInlineHtml = rel.reds
                ? `<div style="margin-top:3px;font-size:9px;font-family:monospace;color:#0f172a;"><strong>REDS:</strong> ${escapeHtmlText(rel.reds)}</div>`
                : '';
              const eqInlineHtml =
                (rel.equipesEmpregadas || []).length > 0
                  ? `<div style="margin-top:2px;font-size:9px;color:#334155;"><strong>Equipes:</strong> ${(rel.equipesEmpregadas || [])
                      .map(eq => escapeHtmlText(eq.nome))
                      .join(', ')}</div>`
                  : '';
              const vtrsPrintDetailed =
                (rel.viaturas || []).length > 0
                  ? (rel.viaturas || [])
                      .map(v => {
                        const ops = (v.operadores || [])
                          .map(o => `${escapeHtmlText(o.name)}${o.numeroOperador ? ` [Op.${escapeHtmlText(o.numeroOperador)}]` : ''}`)
                          .join(', ');
                        return `<div><strong>${escapeHtmlText(v.placa)}</strong>${ops ? `<br/><span style="font-size:8.5px;color:#475569;">${ops}</span>` : ''}</div>`;
                      })
                      .join('')
                  : vtrsHtml;
              return `
                <tr>
                  <td style="font-family:monospace;white-space:nowrap;">Saída: ${escapeHtmlText(formatDateBr(rel.dataSaidaBase || rel.dataOperacao))} ${escapeHtmlText(rel.horaSaidaBase || '')}<br/>Op.: ${escapeHtmlText(formatDateBr(rel.dataOperacao))}<br/><span style="font-size:9px;color:#475569;">Briefing: ${escapeHtmlText(rel.horaOperacao || '')}</span></td>
                  <td>${muns.map(m => escapeHtmlText(m)).join('<br/>')}</td>
                  <td><strong>${escapeHtmlText(tipoResumoPrint)}</strong><br/><span style="font-size:9px;color:#475569;">Via: ${escapeHtmlText(rel.acionamentoVia)}</span>${obsAcionHtml}${deptApoioTxt}</td>
                  <td>${vtrsPrintDetailed}</td>
                  <td>${opsHtml || escapeHtmlText(rel.criadorNome)}</td>
                  <td style="white-space:pre-wrap;word-break:break-word;">${escapeHtmlText(rel.sinopse)}${redsInlineHtml}${eqInlineHtml}${extrasHtml}</td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `
        : '';

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 10px; line-height: 1.4; }
    .header { display: flex; align-items: center; justify-content: space-between; gap: 14px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .header img { width: 46px; height: 46px; object-fit: contain; }
    .header h1 { margin: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 0.4px; }
    .header p { margin: 2px 0 0; font-size: 10px; color: #475569; }
    .filters-box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 6px; padding: 7px 10px; margin-bottom: 10px; font-size: 10px; }
    .filters-box strong { color: #0f172a; text-transform: uppercase; font-size: 9px; }
    .summary-bar { display: flex; flex-wrap: wrap; gap: 14px; font-size: 10px; color: #334155; margin-bottom: 10px; }
    .section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin: 12px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #e2e8f0; font-size: 9px; text-transform: uppercase; font-weight: 800; color: #1e293b; }
    tr { page-break-inside: avoid; }
    .footer { margin-top: 12px; border-top: 1px solid #cbd5e1; padding-top: 6px; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <img src="${escapeHtmlText(logoUrl)}" alt="Brasão" />
      <div>
        <h1>Polícia Civil de Minas Gerais — Histórico de Relatórios da Unidade</h1>
        <p>${escapeHtmlText(activeDeptName)} • Unidade: <strong>${escapeHtmlText(activeUnitName)}</strong></p>
      </div>
    </div>
    <div style="text-align:right;font-size:9.5px;color:#334155;">
      <div><strong>Emitido por:</strong> ${escapeHtmlText(currentUser.name)}${currentUser.masp ? ` (MASP ${escapeHtmlText(formatMasp(currentUser.masp))})` : ''}</div>
      <div><strong>Emissão:</strong> ${escapeHtmlText(new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</div>
    </div>
  </div>

  <div class="filters-box">
    <strong>Filtros Aplicados:</strong> ${escapeHtmlText(filtersSummaryText)}
  </div>

  <div class="summary-bar">
    <span>Total de registros: <strong>${totalCount}</strong></span>
    <span>Treinamentos: <strong>${trains.length}</strong></span>
    <span>Operações: <strong>${polOps.length + catOps.length}</strong></span>
    ${totalCatFlightHours ? `<span>Total Horas de Voo (CAT): <strong>${escapeHtmlText(totalCatFlightHours)}</strong></span>` : ''}
  </div>

  ${trainTableHtml}
  ${catOpsTableHtml}
  ${polOpsTableHtml}

  <div class="footer">
    <span>Sistema ARMARIA — Polícia Civil de Minas Gerais</span>
    <span>Histórico consolidado da unidade ${escapeHtmlText(activeUnitName)}</span>
  </div>
</body>
</html>`;

    printDocumentInPage(html, docTitle);
  };

  const resetForm = () => {
    setEditingReport(null);
    setDataTreinamento(getTodayBrasilia());
    setModalidadeLocal('Interno');
    setTituloTreinamento('Operacional');
    setModalidadeParticipacao('Sozinho');
    setParticipacaoOutrasUnidades(false);
    setOutrasUnidades([]);
    setParticipantes([]);
    setParticipantSearch('');
    setDisparoReal(false);
    setDisparosReais([]);
    setDescricao('');
  };

  const handleStartEdit = (rel: RelatorioTreinamentoPolicial) => {
    setFeedback(null);
    setEditingReport(rel);
    setDataTreinamento(String(rel.dataTreinamento || getTodayBrasilia()).slice(0, 10));
    setModalidadeLocal(rel.modalidadeLocal || 'Interno');
    setTituloTreinamento(rel.tituloTreinamento || 'Operacional');
    setModalidadeParticipacao(rel.modalidadeParticipacao || 'Sozinho');
    setParticipacaoOutrasUnidades(Boolean(rel.participacaoOutrasUnidades));
    setOutrasUnidades(Array.isArray(rel.outrasUnidades) ? rel.outrasUnidades : []);
    setParticipantes(Array.isArray(rel.participantes) ? rel.participantes : []);
    setParticipantSearch('');
    setDisparoReal(Boolean(rel.disparoReal));
    setDisparosReais(
      Boolean(rel.disparoReal) && Array.isArray(rel.disparosReais)
        ? rel.disparosReais.map(item => ({ ...item }))
        : []
    );
    setDescricao(rel.descricao || '');
    setSubTab('TREINAMENTO');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleOtherUnitsFlag = (value: string) => {
    const isYes = value === 'Sim';
    setParticipacaoOutrasUnidades(isYes);
    if (!isYes) {
      setOutrasUnidades([]);
      // Remove participants from other units if user switches back to Não
      setParticipantes(prev => prev.filter(p => !p.unitId || p.unitId === effectiveUnitId));
    }
  };

  const handleAddOtherUnit = (unitIdToAdd: string) => {
    if (!unitIdToAdd) return;
    const found = units.find(u => u.id === unitIdToAdd);
    if (!found) return;
    setOutrasUnidades(prev => {
      if (prev.some(u => u.id === found.id)) return prev;
      return [...prev, { id: found.id, name: found.name }];
    });
  };

  const handleRemoveOtherUnit = (unitIdToRemove: string) => {
    setOutrasUnidades(prev => prev.filter(u => u.id !== unitIdToRemove));
    setParticipantes(prev => prev.filter(p => p.unitId !== unitIdToRemove));
  };

  const handleAddParticipant = (u: User) => {
    if (participantes.length >= MAX_PARTICIPANTES) {
      setFeedback({
        type: 'error',
        message: `Limite máximo de ${MAX_PARTICIPANTES} participantes atingido.`
      });
      return;
    }
    if (participantes.some(p => p.userId === u.id)) return;
    const newEntry: ParticipanteTreinamentoPolicial = {
      userId: u.id,
      name: u.name,
      masp: u.masp || '',
      cargo: u.cargo || '',
      unitId: u.unitId || '',
      unitName: getUnitNameById(u.unitId),
      signed: false,
      signedAt: null
    };
    setParticipantes(prev => [...prev, newEntry]);
    setFeedback(null);
  };

  const handleRemoveParticipant = (userIdToRemove: string) => {
    setParticipantes(prev => prev.filter(p => p.userId !== userIdToRemove));
  };

  const handlePrintReport = (rel: RelatorioTreinamentoPolicial) => {
    const unitObj = units.find(u => u.id === (rel.unitId || effectiveUnitId));
    const deptObj = departments.find(d => d.id === (rel.departmentId || unitObj?.departmentId || effectiveDeptId));
    const issuerUnitObj = units.find(u => u.id === currentUser.unitId) || unitObj;
    const issuerDeptObj =
      departments.find(d => d.id === (issuerUnitObj?.departmentId || currentUser.departmentId)) || deptObj;
    const logoUrl = getSystemLogo(issuerUnitObj, issuerDeptObj);
    const unitLabel = issuerUnitObj?.name || rel.unitName || unitObj?.name || activeUnitName || 'Unidade Policial';
    const deptLabel = issuerDeptObj?.name || deptObj?.name || activeDeptName || 'Polícia Civil de Minas Gerais';

    const participantsList = Array.isArray(rel.participantes) ? rel.participantes : [];
    const isColetivoMulti = rel.modalidadeParticipacao === 'Coletivo' && participantsList.length > 0;
    const otherUnitsList = Array.isArray(rel.outrasUnidades) ? rel.outrasUnidades : [];

    const docTitle = buildStandardDocumentTitle(
      `Relatório de Treinamento — ${rel.tituloTreinamento}`,
      unitLabel,
      formatDateBr(rel.dataTreinamento)
    );
    const filename = buildStandardDocumentFilename(
      `Relatorio_Treinamento_${rel.tituloTreinamento}_${unitLabel}`,
      rel.dataTreinamento
    );

    const signaturesHtml = isColetivoMulti
      ? `
        <div class="section-title">Equipe (${participantsList.length + 1} integrantes)</div>
        <div class="sig-grid">
          <div class="sig-card">
            <div class="sig-role">OPERADOR DIGITADOR</div>
            <div class="sig-name">${escapeHtmlText(rel.operadorNome)}</div>
            <div class="sig-meta">MASP: ${escapeHtmlText(rel.operadorMasp ? formatMasp(rel.operadorMasp) : 'N/A')}${
              rel.operadorCargo ? ` • ${escapeHtmlText(rel.operadorCargo)}` : ''
            }</div>
            <div class="sig-unit">${escapeHtmlText(unitLabel)}</div>
            <div class="sig-status signed">✓ Assinado eletronicamente${
              rel.operadorAssinadoEm ? ` em ${escapeHtmlText(formatDateTimeBr(rel.operadorAssinadoEm))}` : ''
            }</div>
          </div>
          ${participantsList
            .map(
              p => `
            <div class="sig-card">
              <div class="sig-role">OPERADOR</div>
              <div class="sig-name">${escapeHtmlText(p.name)}</div>
              <div class="sig-meta">MASP: ${escapeHtmlText(p.masp ? formatMasp(p.masp) : 'N/A')}${
                p.cargo ? ` • ${escapeHtmlText(p.cargo)}` : ''
              }</div>
              ${p.unitName ? `<div class="sig-unit">${escapeHtmlText(p.unitName)}</div>` : ''}
              <div class="sig-status ${p.signed ? 'signed' : 'pending'}">
                ${
                  p.signed
                    ? `✓ Assinado eletronicamente${p.signedAt ? ` em ${escapeHtmlText(formatDateTimeBr(p.signedAt))}` : ''}`
                    : 'Pendente de assinatura'
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `
      : `
        <div class="section-title">Assinatura</div>
        <div class="sig-grid single">
          <div class="sig-card">
            <div class="sig-role">OPERADOR DIGITADOR</div>
            <div class="sig-name">${escapeHtmlText(rel.operadorNome)}</div>
            <div class="sig-meta">MASP: ${escapeHtmlText(rel.operadorMasp ? formatMasp(rel.operadorMasp) : 'N/A')}${
              rel.operadorCargo ? ` • ${escapeHtmlText(rel.operadorCargo)}` : ''
            }</div>
            <div class="sig-unit">${escapeHtmlText(unitLabel)}</div>
            <div class="sig-status signed">✓ Assinado eletronicamente${
              rel.operadorAssinadoEm ? ` em ${escapeHtmlText(formatDateTimeBr(rel.operadorAssinadoEm))}` : ''
            }</div>
          </div>
        </div>
      `;

    const otherUnitsHtml =
      rel.participacaoOutrasUnidades && otherUnitsList.length > 0
        ? `
          <div class="info-box full">
            <div class="info-label">Outras Unidades Participantes</div>
            <div class="info-value">${otherUnitsList.map(u => escapeHtmlText(u.name)).join(' • ')}</div>
          </div>
        `
        : '';

    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtmlText(docTitle)}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; }
          body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 12px; line-height: 1.45; }
          .header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
          .header img { width: 54px; height: 54px; object-fit: contain; }
          .header-text h1 { margin: 0; font-size: 15px; text-transform: uppercase; letter-spacing: 0.4px; }
          .header-text p { margin: 2px 0 0; font-size: 11px; color: #475569; }
          .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 14px; }
          .info-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
          .info-box.full { grid-column: 1 / -1; }
          .info-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 2px; }
          .info-value { font-size: 12px; font-weight: 700; color: #0f172a; }
          .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 14px 0 8px; }
          .desc-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #ffffff; white-space: pre-wrap; min-height: 80px; font-size: 12px; }
          .sig-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-top: 8px; }
          .sig-grid.single { grid-template-columns: 1fr; max-width: 360px; }
          .sig-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; page-break-inside: avoid; background: #f8fafc; }
          .sig-role { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #475569; }
          .sig-name { font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 2px; }
          .sig-meta { font-size: 10px; color: #334155; }
          .sig-unit { font-size: 10px; color: #64748b; margin-top: 2px; }
          .sig-status { font-size: 10px; font-weight: 700; margin-top: 5px; }
          .sig-status.signed { color: #047857; }
          .sig-status.pending { color: #b45309; }
        </style>
      </head>
      <body>
        <div class="header">
          <img src="${escapeHtmlText(logoUrl)}" alt="Brasão" />
          <div class="header-text">
            <h1>Polícia Civil de Minas Gerais — Relatório de Treinamento</h1>
            <p>${escapeHtmlText(deptLabel)} • Unidade: ${escapeHtmlText(unitLabel)}</p>
            <p>Data do Treinamento: ${escapeHtmlText(formatDateBr(rel.dataTreinamento))}</p>
          </div>
        </div>

        <div class="meta-grid">
          ${
            !isColetivoMulti
              ? `
                <div class="info-box">
                  <div class="info-label">Operador Digitador</div>
                  <div class="info-value">${escapeHtmlText(rel.operadorNome)}</div>
                  <div style="font-size:10px;color:#475569;">MASP: ${escapeHtmlText(
                    rel.operadorMasp ? formatMasp(rel.operadorMasp) : 'N/A'
                  )}${rel.operadorCargo ? ` • ${escapeHtmlText(rel.operadorCargo)}` : ''}</div>
                </div>
              `
              : ''
          }
          <div class="info-box">
            <div class="info-label">Título do Treinamento</div>
            <div class="info-value">${escapeHtmlText(rel.tituloTreinamento)}</div>
          </div>
          <div class="info-box">
            <div class="info-label">Local do Treinamento</div>
            <div class="info-value">${escapeHtmlText(rel.modalidadeLocal)}</div>
          </div>
          <div class="info-box">
            <div class="info-label">Formato de Participação</div>
            <div class="info-value">${escapeHtmlText(rel.modalidadeParticipacao)}</div>
          </div>
          ${otherUnitsHtml}
        </div>

        ${buildDisparoRealPrintBoxHtml(rel.disparoReal, rel.disparosReais)}

        <div class="section-title">Descrição do Treinamento do Dia</div>
        <div class="desc-box">${escapeHtmlText(rel.descricao)}</div>

        ${signaturesHtml}
      </body>
      </html>
    `;

    printDocumentInPage(html, filename);
  };

  const handleSave = async (shouldPrint: boolean) => {
    setFeedback(null);

    const todayIso = getTodayBrasilia();
    const selectedDate = String(dataTreinamento || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      setFeedback({ type: 'error', message: 'Informe uma data válida para o treinamento.' });
      return;
    }
    if (selectedDate > todayIso) {
      setFeedback({ type: 'error', message: 'Não é permitido informar uma data futura para o treinamento.' });
      return;
    }

    const trimmedDesc = descricao.trim();
    if (!trimmedDesc) {
      setFeedback({ type: 'error', message: 'Informe a descrição do treinamento do dia.' });
      return;
    }
    if (trimmedDesc.length > MAX_DESCRICAO) {
      setFeedback({
        type: 'error',
        message: `A descrição do treinamento não pode ultrapassar ${MAX_DESCRICAO} caracteres.`
      });
      return;
    }
    if (modalidadeParticipacao === 'Coletivo' && participantes.length > MAX_PARTICIPANTES) {
      setFeedback({
        type: 'error',
        message: `O limite máximo é de ${MAX_PARTICIPANTES} participantes.`
      });
      return;
    }

    const disparoValidation = validateDisparoReal(disparoReal, disparosReais);
    if (disparoValidation.error) {
      setFeedback({ type: 'error', message: disparoValidation.error });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: Partial<RelatorioTreinamentoPolicial> = {
        dataTreinamento: selectedDate,
        modalidadeLocal,
        tituloTreinamento,
        modalidadeParticipacao,
        participacaoOutrasUnidades: modalidadeParticipacao === 'Coletivo' && participacaoOutrasUnidades,
        outrasUnidades:
          modalidadeParticipacao === 'Coletivo' && participacaoOutrasUnidades ? outrasUnidades : [],
        participantes: modalidadeParticipacao === 'Coletivo' ? participantes : [],
        disparoReal,
        disparosReais: disparoValidation.normalized,
        descricao: trimmedDesc,
        departmentId: effectiveDeptId || undefined,
        unitId: effectiveUnitId || undefined,
        unitName: activeUnitName || undefined
      };

      const res = editingReport
        ? await storage.updateRelatorioTreinamentoPolicial(editingReport.id, payload)
        : await storage.saveRelatorioTreinamentoPolicial(payload);

      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao salvar relatório de treinamento.' });
        return;
      }

      const savedRecord: RelatorioTreinamentoPolicial | undefined = res.data;
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();

      setFeedback({
        type: 'success',
        message: editingReport
          ? 'Relatório de treinamento atualizado com sucesso!'
          : 'Relatório de treinamento salvo com sucesso!'
      });

      resetForm();

      if (shouldPrint && savedRecord) {
        handlePrintReport(savedRecord);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignReport = async (rel: RelatorioTreinamentoPolicial) => {
    setFeedback(null);
    setSigningId(rel.id);
    try {
      const res = await storage.assinarRelatorioTreinamentoPolicial(rel.id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao assinar relatório.' });
        return;
      }
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();
      setFeedback({ type: 'success', message: 'Relatório assinado eletronicamente com sucesso!' });
      if (viewModalReport?.id === rel.id) {
        const refreshed = storage.getRelatoriosTreinamentoPolicial().find(r => r.id === rel.id);
        if (refreshed) setViewModalReport(refreshed);
      }
    } finally {
      setSigningId(null);
    }
  };

  const handleDeleteReport = async (id: string) => {
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await storage.deleteRelatorioTreinamentoPolicial(id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao excluir relatório.' });
        return;
      }
      setConfirmDeleteTodayId(null);
      setConfirmDeleteListId(null);
      if (editingReport?.id === id) resetForm();
      if (viewModalReport?.id === id) setViewModalReport(null);
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();
      setFeedback({ type: 'success', message: 'Relatório excluído com sucesso.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleExpandItem = (id: string) => {
    setExpandedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const syncedHistoricalOpSigRef = useRef<Map<string, string>>(new Map());

  const syncHistoricalOpIfNeeded = (rel?: RelatorioOperacaoPolicial | null) => {
    if (!rel?.id || !rel.operadoresSincronizacaoPendente) return;
    const sig = (rel.operadores || [])
      .map(o => `${o.userId}:${o.numeroOperador || ''}`)
      .join('|');
    if (syncedHistoricalOpSigRef.current.get(rel.id) === sig) return;
    syncedHistoricalOpSigRef.current.set(rel.id, sig);
    storage
      .syncRelatorioOperacaoPolicialOperadores(rel.id)
      .then(res => {
        if (!res.success) {
          syncedHistoricalOpSigRef.current.delete(rel.id);
          return;
        }
        if (res.updated) {
          setLocalVersion(v => v + 1);
          if (res.data) {
            setViewModalOpReport(prev => (prev?.id === rel.id ? res.data! : prev));
          }
        }
      })
      .catch(() => {
        syncedHistoricalOpSigRef.current.delete(rel.id);
      });
  };

  const toggleExpandOpItem = (id: string) => {
    setExpandedOpIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleExpandUnitItem = (key: string) => {
    setExpandedUnitIds(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleStartEditOp = (rel: RelatorioOperacaoPolicial) => {
    syncHistoricalOpIfNeeded(rel);
    setFeedback(null);
    setEditingOpReport(rel);
    setSubTab('OPERACOES');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOpReport = async (rel: RelatorioOperacaoPolicial) => {
    setFeedback(null);
    setSigningOpId(rel.id);
    try {
      const res = await storage.assinarRelatorioOperacaoPolicial(rel.id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao assinar relatório de operação.' });
        return;
      }
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();
      setFeedback({ type: 'success', message: 'Relatório de operação assinado eletronicamente com sucesso!' });
      if (viewModalOpReport?.id === rel.id) {
        const refreshed = storage.getRelatoriosOperacoesPolicial().find(r => r.id === rel.id);
        if (refreshed) setViewModalOpReport(refreshed);
      }
    } finally {
      setSigningOpId(null);
    }
  };

  const handleDeleteOpReport = async (id: string) => {
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await storage.deleteRelatorioOperacaoPolicial(id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao excluir relatório de operação.' });
        return;
      }
      setConfirmDeleteOpListId(null);
      if (editingOpReport?.id === id) setEditingOpReport(null);
      if (viewModalOpReport?.id === id) setViewModalOpReport(null);
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();
      setFeedback({ type: 'success', message: 'Relatório de operação excluído com sucesso.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEditCatOp = (rel: RelatorioOperacaoCat) => {
    setFeedback(null);
    setEditingCatOpReport(rel);
    setSubTab('OPERACOES');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignCatOpReport = async (rel: RelatorioOperacaoCat) => {
    setFeedback(null);
    setSigningCatOpId(rel.id);
    try {
      const res = await storage.assinarRelatorioOperacaoCat(rel.id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao assinar relatório de operação CAT.' });
        return;
      }
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();
      setFeedback({ type: 'success', message: 'Relatório de operação CAT assinado eletronicamente com sucesso!' });
      if (viewModalCatOpReport?.id === rel.id) {
        const refreshed = storage.getRelatoriosOperacoesCat().find(r => r.id === rel.id);
        if (refreshed) setViewModalCatOpReport(refreshed);
      }
    } finally {
      setSigningCatOpId(null);
    }
  };

  const handleDeleteCatOpReport = async (id: string) => {
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await storage.deleteRelatorioOperacaoCat(id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao excluir relatório de operação CAT.' });
        return;
      }
      setConfirmDeleteCatOpListId(null);
      if (editingCatOpReport?.id === id) setEditingCatOpReport(null);
      if (viewModalCatOpReport?.id === id) setViewModalCatOpReport(null);
      setLocalVersion(v => v + 1);
      if (onRefresh) onRefresh();
      setFeedback({ type: 'success', message: 'Relatório de operação CAT excluído com sucesso.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Navegação das guias conforme o módulo (Operações ou Relatórios) */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-900 border border-slate-800 p-1.5 rounded-2xl print:hidden">
        {isOperationsMode ? (
          <>
            <button
              type="button"
              onClick={() => setSubTab('POP')}
              className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                subTab === 'POP'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>POP</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('OPERACOES')}
              className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                subTab === 'OPERACOES'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>OPERAÇÕES</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('MEUS_RELATORIOS')}
              className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                subTab === 'MEUS_RELATORIOS'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>MEU HISTÓRICO DE OPERAÇÕES</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                  subTab === 'MEUS_RELATORIOS'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {totalMyOpsCount}
              </span>
              {pendingOpSignatureCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-500 text-white">
                  {pendingOpSignatureCount} pendente{pendingOpSignatureCount > 1 ? 's' : ''}
                </span>
              )}
            </button>

            {canViewUnitReports && (
              <button
                type="button"
                onClick={() => setSubTab('RELATORIOS_UNIDADE')}
                className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                  subTab === 'RELATORIOS_UNIDADE'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>OPERAÇÕES DA UNIDADE</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                    subTab === 'RELATORIOS_UNIDADE'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {totalUnitOpsCount}
                </span>
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setSubTab('TREINAMENTO')}
              className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                subTab === 'TREINAMENTO'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <PenTool className="w-4 h-4" />
              <span>RELATÓRIO DE TREINAMENTO</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('MEUS_RELATORIOS')}
              className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                subTab === 'MEUS_RELATORIOS'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>MEUS RELATÓRIOS</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                  subTab === 'MEUS_RELATORIOS'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {myReports.length}
              </span>
              {pendingSignatureCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-500 text-white">
                  {pendingSignatureCount} pendente{pendingSignatureCount > 1 ? 's' : ''}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSubTab('MEUS_INDICES')}
              className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                subTab === 'MEUS_INDICES'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>MEUS ÍNDICES DE DESEMPENHO</span>
            </button>

            {canViewUnitReports && (
              <button
                type="button"
                onClick={() => setSubTab('RELATORIOS_UNIDADE')}
                className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center space-x-2 ${
                  subTab === 'RELATORIOS_UNIDADE'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>RELATÓRIOS DA UNIDADE</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                    subTab === 'RELATORIOS_UNIDADE'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {unitScopedTrainReports.length}
                </span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Feedback (Alerta padrão do sistema — 3 segundos) */}
      {feedback && (
        <TopLayerAlert
          key={feedback.id}
          type={feedback.type}
          message={feedback.message}
          autoHideMs={3000}
          onClose={() => setFeedback(null)}
        />
      )}

      {/* ================================================================= */}
      {/* GUIA MEUS ÍNDICES DE DESEMPENHO                                    */}
      {/* ================================================================= */}
      {subTab === 'MEUS_INDICES' && (
        <UsuarioDesempenhoDashboard
          targetUser={currentUser}
          currentUser={currentUser}
          units={units}
          departments={departments}
          refreshTrigger={dataVersion}
          titleOverride="Meus Índices de Desempenho"
        />
      )}

      {/* ================================================================= */}
      {/* GUIA 1: RELATÓRIO DE TREINAMENTO                                   */}
      {/* ================================================================= */}
      {subTab === 'TREINAMENTO' && (
        <div className="space-y-5">
          {/* Relatórios de Hoje Disponíveis para Edição (com contagem regressiva) */}
          {todayEditableReports.length > 0 && (
            <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                    Relatórios Criados Hoje Disponíveis para Edição ({todayEditableReports.length})
                  </h3>
                </div>
                <div className="inline-flex items-center space-x-2 bg-slate-950 border border-cyan-500/30 px-3 py-1.5 rounded-xl text-[11px] font-mono">
                  <span className="text-slate-400">Tempo restante para edição/exclusão:</span>
                  <span
                    className={`font-bold ${
                      editCountdown.totalSeconds <= 3600 ? 'text-red-400' : 'text-cyan-300'
                    }`}
                  >
                    {editCountdown.formatted}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {todayEditableReports.map(rel => {
                  const isEditingThis = editingReport?.id === rel.id;
                  const canDelete = rel.operadorId === currentUser.id;
                  const partCount = (rel.participantes || []).length;
                  return (
                    <div
                      key={rel.id}
                      className={`bg-slate-950/70 border rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                        isEditingThis ? 'border-cyan-400' : 'border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-200">
                            {formatDateBr(rel.dataTreinamento)}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                            {rel.tituloTreinamento}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold">
                            {rel.modalidadeLocal}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                            {rel.modalidadeParticipacao}
                            {rel.modalidadeParticipacao === 'Coletivo' ? ` (+${partCount})` : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-1">
                          {rel.descricao}
                        </p>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        <button
                          type="button"
                          disabled={editCountdown.totalSeconds === 0 || isSubmitting}
                          onClick={() => handleStartEdit(rel)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-40"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>{isEditingThis ? 'Editando' : 'Editar'}</span>
                        </button>

                        {canDelete && (
                          confirmDeleteTodayId === rel.id ? (
                            <div className="flex items-center space-x-1.5">
                              <button
                                type="button"
                                disabled={editCountdown.totalSeconds === 0 || isSubmitting}
                                onClick={() => handleDeleteReport(rel.id)}
                                className="px-2.5 py-1.5 rounded-lg font-bold text-[11px] bg-red-600 hover:bg-red-500 text-white transition disabled:opacity-40"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTodayId(null)}
                                className="px-2 py-1.5 rounded-lg font-bold text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={editCountdown.totalSeconds === 0 || isSubmitting}
                              onClick={() => setConfirmDeleteTodayId(rel.id)}
                              className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 transition disabled:opacity-40"
                              title="Excluir relatório de treinamento"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Formulário Principal de Relatório de Treinamento */}
          <div
            className={`bg-slate-900 border rounded-2xl p-5 sm:p-6 shadow-xl space-y-6 ${
              editingReport ? 'border-cyan-500/60' : 'border-slate-800'
            }`}
          >
            {/* Cabeçalho do Formulário */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-3">
                <div
                  className={`p-2.5 rounded-xl border ${
                    editingReport
                      ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  }`}
                >
                  {editingReport ? <Edit className="w-5 h-5" /> : <PenTool className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-black text-slate-100 uppercase tracking-wide font-mono">
                      {editingReport ? 'Editando Relatório de Treinamento do Dia' : 'Relatório de Treinamento do Dia'}
                    </h2>
                    {editingReport && (
                      <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold uppercase">
                        Modo Edição
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    {editingReport
                      ? 'As assinaturas já registradas serão preservadas. Alterações são permitidas até o fim do dia da criação.'
                      : `Registre o treinamento da unidade ${activeUnitName} com data atual ou anterior. O prazo de edição conta a partir do dia da criação.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {editingReport && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs flex items-center space-x-1.5 border border-slate-700 transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancelar Edição</span>
                  </button>
                )}
                <label className="inline-flex items-center space-x-2 bg-slate-950 border border-slate-700 focus-within:border-amber-500 px-3 py-1.5 rounded-xl text-xs font-mono transition">
                  <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-slate-400 whitespace-nowrap">Data do Treinamento:</span>
                  <input
                    type="date"
                    value={dataTreinamento}
                    max={todayBr}
                    onChange={(e) => setDataTreinamento(e.target.value)}
                    className="bg-transparent text-slate-100 font-bold focus:outline-none cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Linha 1: Operador Digitador + Local (Interno / Externo) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Operador Digitador */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Operador Digitador
                </label>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm text-slate-100">
                      {editingReport ? editingReport.operadorNome : currentUser.name || 'Policial'}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400">
                      MASP:{' '}
                      {(editingReport ? editingReport.operadorMasp : currentUser.masp)
                        ? formatMasp((editingReport ? editingReport.operadorMasp : currentUser.masp) || '')
                        : 'N/A'}
                      {(editingReport ? editingReport.operadorCargo : currentUser.cargo)
                        ? ` • ${editingReport ? editingReport.operadorCargo : currentUser.cargo}`
                        : ''}
                    </p>
                    {editingReport && editingReport.operadorId !== currentUser.id && (
                      <p className="text-[10px] text-cyan-300 mt-1 font-semibold">
                        Editando como participante assinante: {currentUser.name}
                      </p>
                    )}
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold shrink-0">
                    OPERADOR DIGITADOR
                  </span>
                </div>
              </div>

              {/* Div onde estaria CACHORRO na referência: Interno ou Externo */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">
                  Treinamento Interno ou Externo *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Interno', 'Externo'] as LocalTreinamentoPolicial[]).map(local => (
                    <button
                      key={local}
                      type="button"
                      onClick={() => setModalidadeLocal(local)}
                      className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border font-bold transition ${
                        modalidadeLocal === local
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{local}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Linha 2: Título do Treinamento (onde seria Local) + Formato de Participação */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Título do Treinamento: Operacional, Tático, Físico, 3C */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">
                  Título do Treinamento *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TITULOS_TREINAMENTO.map(titulo => (
                    <button
                      key={titulo}
                      type="button"
                      onClick={() => setTituloTreinamento(titulo)}
                      className={`flex items-center justify-center space-x-1.5 py-2.5 px-2.5 rounded-xl border font-bold transition ${
                        tituloTreinamento === titulo
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>{titulo}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Formato de Participação: Sozinho ou Coletivo */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">
                  Formato de Participação *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Sozinho', 'Coletivo'] as ParticipacaoTreinamentoPolicial[]).map(part => (
                    <button
                      key={part}
                      type="button"
                      onClick={() => {
                        setModalidadeParticipacao(part);
                        if (part === 'Sozinho') {
                          setParticipantes([]);
                          setParticipacaoOutrasUnidades(false);
                          setOutrasUnidades([]);
                          setParticipantSearch('');
                        }
                      }}
                      className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border font-bold transition ${
                        modalidadeParticipacao === part
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {part === 'Sozinho' ? (
                        <UserCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Users className="w-3.5 h-3.5" />
                      )}
                      <span>{part}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Div Coletivo: Usuários Participantes para Assinatura Conjunta (até 100 participantes) */}
            {modalidadeParticipacao === 'Coletivo' && (
              <div className="bg-slate-950/80 border border-cyan-500/30 rounded-xl p-4 space-y-4 text-xs">
                {/* Cabeçalho com selectlist "Participação de outras unidades?" no lugar de "0/15 adicionados" */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-cyan-300 uppercase flex items-center space-x-2">
                      <Users className="w-4 h-4" />
                      <span>Usuários Participantes para Assinatura Conjunta</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Selecione integrantes da unidade {activeUnitName} (até {MAX_PARTICIPANTES} participantes) junto com{' '}
                      {editingReport ? editingReport.operadorNome : currentUser.name}.
                    </p>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0 bg-slate-900 border border-cyan-500/30 rounded-xl px-3 py-2">
                    <label
                      htmlFor="pol-outras-unidades-flag"
                      className="text-[11px] font-bold text-slate-200 whitespace-nowrap"
                    >
                      Participação de outras unidades?
                    </label>
                    <select
                      id="pol-outras-unidades-flag"
                      value={participacaoOutrasUnidades ? 'Sim' : 'Não'}
                      onChange={e => handleToggleOtherUnitsFlag(e.target.value)}
                      className="bg-slate-950 border border-slate-700 text-cyan-300 font-bold rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-cyan-400"
                    >
                      <option value="Não">Não</option>
                      <option value="Sim">Sim</option>
                    </select>
                  </div>
                </div>

                {/* Selectlist para escolher quais outras unidades participaram (múltipla escolha) */}
                {participacaoOutrasUnidades && (
                  <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label
                        htmlFor="pol-outras-unidades-select"
                        className="text-[11px] font-bold uppercase text-amber-300 flex items-center space-x-1.5"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>Selecione as outras unidades participantes</span>
                      </label>
                      <span className="text-[10px] text-slate-400">
                        {outrasUnidades.length} unidade(s) adicional(is) selecionada(s)
                      </span>
                    </div>

                    <select
                      id="pol-outras-unidades-select"
                      value=""
                      onChange={e => handleAddOtherUnit(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    >
                      <option value="">
                        {availableOtherUnits.length > 0
                          ? '+ Selecionar outra unidade participante...'
                          : 'Todas as unidades disponíveis já foram selecionadas'}
                      </option>
                      {availableOtherUnits.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>

                    {outrasUnidades.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {outrasUnidades.map(u => (
                          <span
                            key={u.id}
                            className="inline-flex items-center space-x-1.5 bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <Building2 className="w-3 h-3 text-amber-400" />
                            <span>{u.name}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveOtherUnit(u.id)}
                              className="text-amber-300 hover:text-red-400 transition"
                              title="Remover unidade"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Participantes já selecionados */}
                {participantes.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-300">
                        Participantes Adicionados ({participantes.length} / {MAX_PARTICIPANTES})
                      </span>
                      <button
                        type="button"
                        onClick={() => setParticipantes([])}
                        className="text-[11px] text-slate-400 hover:text-red-400 font-semibold transition"
                      >
                        Limpar selecionados
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                      {participantes.map((p, idx) => (
                        <div
                          key={p.userId}
                          className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-mono font-bold text-cyan-400">#{idx + 1}</span>
                              <span className="font-bold text-slate-100 truncate">{p.name}</span>
                              {editingReport && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                    p.signed
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                      : 'bg-slate-800 border-slate-700 text-slate-400'
                                  }`}
                                >
                                  {p.signed ? '✓ Assinado' : 'Pendente'}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              MASP: {p.masp ? formatMasp(p.masp) : 'N/A'}
                              {p.cargo ? ` • ${p.cargo}` : ''}
                              {p.unitName ? ` • ${p.unitName}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveParticipant(p.userId)}
                            className="p-1 text-slate-400 hover:text-red-400 transition shrink-0"
                            title="Remover participante"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Campo de busca por nome + listagem de integrantes da unidade (e outras unidades selecionadas) */}
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={participantSearch}
                      onChange={e => setParticipantSearch(e.target.value)}
                      placeholder="Buscar integrante por nome, MASP ou cargo..."
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl pl-9 pr-9 py-2.5 text-xs focus:outline-none focus:border-cyan-400"
                    />
                    {participantSearch && (
                      <button
                        type="button"
                        onClick={() => setParticipantSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-300">
                        Integrantes Disponíveis ({eligibleUsersForColetivo.length})
                      </span>
                      <span className="text-slate-400">
                        Clique no nome para adicionar ({participantes.length}/{MAX_PARTICIPANTES})
                      </span>
                    </div>

                    {eligibleUsersForColetivo.length === 0 ? (
                      <div className="p-4 text-center text-slate-400 text-xs">
                        {participantSearch
                          ? 'Nenhum integrante encontrado com o filtro informado.'
                          : 'Todos os integrantes das unidades selecionadas já foram adicionados ou não há outros usuários vinculados.'}
                      </div>
                    ) : (
                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/80">
                        {eligibleUsersForColetivo.map(u => {
                          const uUnitName = getUnitNameById(u.unitId);
                          const isOtherUnit = u.unitId !== effectiveUnitId;
                          return (
                            <button
                              key={u.id}
                              type="button"
                              disabled={participantes.length >= MAX_PARTICIPANTES}
                              onClick={() => handleAddParticipant(u)}
                              className="w-full text-left px-3.5 py-2.5 hover:bg-cyan-500/10 transition flex items-center justify-between gap-2 disabled:opacity-40"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-100">{u.name}</span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                      isOtherUnit
                                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                        : 'bg-slate-800 border-slate-700 text-slate-300'
                                    }`}
                                  >
                                    {uUnitName}
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                  MASP: {u.masp ? formatMasp(u.masp) : 'N/A'}
                                  {u.cargo ? ` • ${u.cargo}` : ''}
                                </div>
                              </div>
                              <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[11px] font-bold shrink-0">
                                <Plus className="w-3 h-3" />
                                <span>Adicionar</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Treinamento com Disparo Real */}
            <DisparoRealTreinamentoSection
              disparoReal={disparoReal}
              disparosReais={disparosReais}
              onChangeDisparoReal={setDisparoReal}
              onChangeDisparosReais={setDisparosReais}
              idPrefix="pol-trein"
            />

            {/* Descrição do Treinamento do Dia (máximo 1000 caracteres) */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="pol-descricao-treinamento"
                  className="text-[11px] font-bold text-slate-300 uppercase tracking-wider"
                >
                  Descrição do Treinamento do Dia *
                </label>
                <span
                  className={`font-mono text-[11px] font-bold ${
                    descricao.length >= MAX_DESCRICAO
                      ? 'text-red-400'
                      : descricao.length >= 850
                      ? 'text-amber-400'
                      : 'text-slate-400'
                  }`}
                >
                  {descricao.length} / {MAX_DESCRICAO} caracteres
                </span>
              </div>
              <textarea
                id="pol-descricao-treinamento"
                rows={5}
                maxLength={MAX_DESCRICAO}
                value={descricao}
                onChange={e => setDescricao(e.target.value.slice(0, MAX_DESCRICAO))}
                placeholder="Descreva as atividades, exercícios, técnicas aplicadas e observações do treinamento realizado no dia..."
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl p-3.5 text-xs focus:outline-none focus:border-amber-500 resize-y"
              />
            </div>

            {/* Botões de Ação */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-800">
              {editingReport && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={resetForm}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 transition"
                >
                  Cancelar
                </button>
              )}

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSave(false)}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 font-bold text-xs rounded-xl transition flex items-center space-x-2 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{editingReport ? 'Salvar Alterações' : 'Salvar Relatório'}</span>
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSave(true)}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow transition flex items-center space-x-2 disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>{editingReport ? 'Salvar e Imprimir' : 'Salvar e Imprimir Relatório'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* GUIA 2: RELATÓRIO DE OPERAÇÕES (SINOPSE DE OPERAÇÃO / CAT)         */}
      {/* ================================================================= */}
      {subTab === 'OPERACOES' &&
        (isCatUnit ? (
          <RelatorioOperacoesCatForm
            currentUser={currentUser}
            departments={departments}
            units={units}
            allUsers={allUsers}
            activeUnitId={effectiveUnitId}
            activeUnitName={activeUnitName}
            activeDeptId={effectiveDeptId}
            activeDeptName={activeDeptName}
            editingReportExternal={editingCatOpReport}
            onClearExternalEdit={() => setEditingCatOpReport(null)}
            popPrefill={popPrefillForOp}
            onClearPopPrefill={() => setPopPrefillForOp(null)}
            onSaved={() => {
              setPopPrefillForOp(null);
              setLocalVersion(v => v + 1);
              if (onRefresh) onRefresh();
            }}
            dataVersion={dataVersion + localVersion}
          />
        ) : (
          <RelatorioOperacoesPolicialForm
            currentUser={currentUser}
            departments={departments}
            units={units}
            allUsers={allUsers}
            activeUnitId={effectiveUnitId}
            activeUnitName={activeUnitName}
            activeDeptId={effectiveDeptId}
            activeDeptName={activeDeptName}
            editingReportExternal={editingOpReport}
            onClearExternalEdit={() => setEditingOpReport(null)}
            popPrefill={popPrefillForOp}
            onClearPopPrefill={() => setPopPrefillForOp(null)}
            onSaved={() => {
              setPopPrefillForOp(null);
              setLocalVersion(v => v + 1);
              if (onRefresh) onRefresh();
            }}
            dataVersion={dataVersion + localVersion}
          />
        ))}

      {/* ================================================================= */}
      {/* GUIA POP: PLANEJAMENTO OPERACIONAL POLICIAL                        */}
      {/* ================================================================= */}
      {subTab === 'POP' && (
        <ModuloPopPanel
          currentUser={currentUser}
          departments={departments}
          units={units}
          allUsers={allUsers}
          activeUnitId={effectiveUnitId}
          activeUnitName={activeUnitName}
          activeDeptId={effectiveDeptId}
          activeDeptName={activeDeptName}
          onClosePopToOperationReport={pop => {
            setEditingOpReport(null);
            setEditingCatOpReport(null);
            setPopPrefillForOp(pop);
            setSubTab('OPERACOES');
          }}
          onRefresh={() => {
            setLocalVersion(v => v + 1);
            if (onRefresh) onRefresh();
          }}
          dataVersion={dataVersion + localVersion}
        />
      )}

      {/* ================================================================= */}
      {/* GUIA 3: MEUS RELATÓRIOS                                            */}
      {/* ================================================================= */}
      {subTab === 'MEUS_RELATORIOS' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-slate-100 uppercase tracking-wider flex items-center space-x-2">
                <ClipboardList className="w-4 h-4 text-amber-400" />
                <span>
                  {isOperationsMode ? 'Meu Histórico de Operações' : 'Meus Relatórios'} • {activeUnitName}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isOperationsMode
                  ? 'Exibe exclusivamente as operações em que você está citado, com assinatura, edição (dentro do prazo) e impressão.'
                  : 'Consulte, assine, edite (dentro do prazo) e imprima seus relatórios de treinamento.'}
              </p>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mySearch}
                onChange={e => setMySearch(e.target.value)}
                placeholder="Buscar por município, título, data, nome..."
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Filtro por Status */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(() => {
                const trainCreated = myReports.filter(r => r.operadorId === currentUser.id).length;
                const opCreated = myOpReports.filter(r => r.criadorId === currentUser.id).length;
                const trainSigned = myReports.filter(r =>
                  (r.participantes || []).some(p => p.userId === currentUser.id && p.signed)
                ).length;
                const opSigned = myOpReports.filter(r => {
                  const myOp = (r.operadores || []).find(o => o.userId === currentUser.id);
                  return Boolean(
                    myOp &&
                      r.criadorId !== currentUser.id &&
                      isPolOpOperatorEffectivelySigned(myOp, r.createdAt).signed
                  );
                }).length;

                const countTodos =
                  myCategoryFilter === 'TREINAMENTO'
                    ? myReports.length
                    : myCategoryFilter === 'OPERACOES'
                    ? totalMyOpsCount
                    : totalMyReportsCount;
                const countCriados =
                  myCategoryFilter === 'TREINAMENTO'
                    ? trainCreated
                    : myCategoryFilter === 'OPERACOES'
                    ? opCreated
                    : trainCreated + opCreated;
                const countAssinados =
                  myCategoryFilter === 'TREINAMENTO'
                    ? trainSigned
                    : myCategoryFilter === 'OPERACOES'
                    ? opSigned
                    : trainSigned + opSigned;
                const countPendentes =
                  myCategoryFilter === 'TREINAMENTO'
                    ? pendingSignatureCount
                    : myCategoryFilter === 'OPERACOES'
                    ? pendingOpSignatureCount
                    : totalPendingSignatureCount;

                return (
                  [
                    { id: 'TODOS', label: `Todos (${countTodos})` },
                    { id: 'CRIADOS', label: `Criados por Mim (${countCriados})` },
                    { id: 'ASSINADOS', label: `Conjuntos Assinados (${countAssinados})` },
                    { id: 'PENDENTES', label: `Pendentes (${countPendentes})` }
                  ] as Array<{ id: MyReportFilter; label: string }>
                ).map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMyFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                      myFilter === f.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ));
              })()}
            </div>
          </div>

          {/* Filtro por Ano — Meus Relatórios */}
          {myAvailableYears.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs pt-2 border-t border-slate-800/80">
              <span className="flex items-center space-x-1 text-[10px] font-bold uppercase text-slate-400 mr-1">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>Ano:</span>
              </span>
              <button
                type="button"
                onClick={() => setMyYearFilter('TODOS')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition ${
                  myYearFilter === 'TODOS'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                Todos os Anos
              </button>
              {myAvailableYears.map(y => (
                <button
                  key={y.year}
                  type="button"
                  onClick={() => setMyYearFilter(y.year)}
                  className={`px-2.5 py-1 rounded-lg font-mono font-bold border transition ${
                    myYearFilter === y.year
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {y.year} ({y.count})
                </button>
              ))}
            </div>
          )}

          {/* Seção colapsável — Treinamento (inicia oculta) */}
          {myCategoryFilter !== 'OPERACOES' && (
          <div className="border border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setIsMySectionOpen(prev => !prev)}
              className="w-full px-4 py-3 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-slate-200 transition"
            >
              <span className="flex items-center space-x-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>MEUS RELATÓRIOS DE TREINAMENTO ({filteredMyReports.length})</span>
              </span>
              <span className="flex items-center space-x-1 text-slate-400">
                <span>{isMySectionOpen ? 'Ocultar' : 'Abrir'}</span>
                {isMySectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {isMySectionOpen && (
              <div className="p-3 space-y-3 bg-slate-900/60">
                {myTrainByYear.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Nenhum relatório de treinamento encontrado para o filtro selecionado.
                  </div>
                ) : (
                  myTrainByYear.map((yearGroup, yrIdx) => {
                    const yrKey = `my-train-${yearGroup.year}`;
                    const isYrOpen = isYearGroupOpen(yrKey, yrIdx);
                    return (
                      <div key={yrKey} className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                        <button
                          type="button"
                          onClick={() => toggleYearGroup(yrKey, isYrOpen)}
                          className="w-full px-3.5 py-2 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-amber-300 transition"
                        >
                          <span className="flex items-center space-x-2 font-mono">
                            <Calendar className="w-3.5 h-3.5 text-amber-400" />
                            <span>ANO {yearGroup.year}</span>
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px]">
                              {yearGroup.items.length} {yearGroup.items.length === 1 ? 'relatório' : 'relatórios'}
                            </span>
                          </span>
                          <span className="flex items-center space-x-1 text-[11px] text-slate-400 font-sans">
                            <span>{isYrOpen ? 'Ocultar' : 'Abrir'}</span>
                            {isYrOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                        {isYrOpen && (
                          <div className="p-2.5 space-y-2.5">
                            {yearGroup.items.map(rel => {
                    const isExpanded = Boolean(expandedIds[rel.id]);
                    const parts = rel.participantes || [];
                    const isColetivoMulti = rel.modalidadeParticipacao === 'Coletivo' && parts.length > 0;
                    const myPart = parts.find(p => p.userId === currentUser.id);
                    const needsMySignature = Boolean(myPart && !myPart.signed);
                    const createdDay =
                      getIsoDayBrasilia(rel.createdAt) || String(rel.dataTreinamento || '').slice(0, 10);
                    const isCreatedToday = createdDay === todayBr;
                    const canEditToday =
                      isCreatedToday &&
                      (rel.operadorId === currentUser.id || Boolean(myPart && myPart.signed));
                    const canDeleteToday = isCreatedToday && rel.operadorId === currentUser.id;

                    const allSignersTooltip = [
                      `${rel.operadorNome} (Operador Digitador)`,
                      ...parts.map(p => `${p.name}${p.signed ? ' ✓' : ' (Pendente)'}`)
                    ].join('\n');

                    return (
                      <div
                        key={rel.id}
                        className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-100">
                                {formatDateBr(rel.dataTreinamento)}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                {rel.tituloTreinamento}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold">
                                {rel.modalidadeLocal}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                                {rel.modalidadeParticipacao}
                              </span>
                              {needsMySignature && (
                                <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                  Assinatura Pendente
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] text-slate-300">
                              {isColetivoMulti ? (
                                <span>
                                  <span className="text-slate-400">Operador digitador: </span>
                                  <span className="font-semibold text-slate-100">{rel.operadorNome}</span>{' '}
                                  <span className="text-slate-400">e </span>
                                  <span
                                    title={allSignersTooltip}
                                    className="font-bold text-cyan-300 underline decoration-dotted cursor-help"
                                  >
                                    OUTROS
                                  </span>
                                </span>
                              ) : (
                                <span>
                                  <span className="text-slate-400">Operador: </span>
                                  <span className="font-semibold text-slate-100">{rel.operadorNome}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {needsMySignature && (
                              <button
                                type="button"
                                disabled={signingId === rel.id}
                                onClick={() => handleSignReport(rel)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{signingId === rel.id ? 'Assinando...' : 'Assinar'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => toggleExpandItem(rel.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center space-x-1 transition"
                            >
                              <span>{isExpanded ? 'Fechar' : 'Abrir'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setViewModalReport(rel)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] flex items-center space-x-1 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Ver</span>
                            </button>

                            {canEditToday && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(rel)}
                                className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Edit className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handlePrintReport(rel)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Imprimir</span>
                            </button>

                            {canDeleteToday && (
                              confirmDeleteListId === rel.id ? (
                                <div className="flex items-center space-x-1">
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => handleDeleteReport(rel.id)}
                                    className="px-2 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px]"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteListId(null)}
                                    className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-bold text-[11px]"
                                  >
                                    Não
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteListId(rel.id)}
                                  className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 transition"
                                  title="Excluir"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {/* Conteúdo expandido ao clicar em Abrir */}
                        {isExpanded && (
                          <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                            <DisparoRealSummaryBlock
                              disparoReal={rel.disparoReal}
                              disparosReais={rel.disparosReais}
                              compact
                            />
                            <div>
                              <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                Descrição do Treinamento
                              </span>
                              <p className="text-slate-200 whitespace-pre-wrap bg-slate-900/70 border border-slate-800 rounded-lg p-3">
                                {rel.descricao}
                              </p>
                            </div>

                            {rel.participacaoOutrasUnidades && (rel.outrasUnidades || []).length > 0 && (
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                  Outras Unidades Participantes
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {rel.outrasUnidades.map(u => (
                                    <span
                                      key={u.id}
                                      className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-semibold"
                                    >
                                      {u.name}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {isColetivoMulti && (
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                  Participantes ({parts.length + 1})
                                </span>
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
                                    <span className="text-slate-100 font-semibold">
                                      {rel.operadorNome}{' '}
                                      <span className="text-[10px] text-cyan-300 font-bold">(Operador Digitador)</span>
                                    </span>
                                    <span className="text-emerald-400 font-bold text-[11px]">✓ Assinado</span>
                                  </div>
                                  {parts.map(p => (
                                    <div
                                      key={p.userId}
                                      className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                                    >
                                      <span className="text-slate-200">
                                        <span className="font-semibold">{p.name}</span>
                                        {p.unitName && (
                                          <span className="text-[10px] text-slate-400"> • {p.unitName}</span>
                                        )}
                                      </span>
                                      <span
                                        className={`font-bold text-[11px] ${
                                          p.signed ? 'text-emerald-400' : 'text-amber-400'
                                        }`}
                                      >
                                        {p.signed ? '✓ Assinado' : 'Pendente'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
          )}

          {/* Seção colapsável — Operações (inicia oculta) */}
          {myCategoryFilter !== 'TREINAMENTO' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setIsMyOpsSectionOpen(prev => !prev)}
                className="w-full px-4 py-3 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-slate-200 transition"
              >
                <span className="flex items-center space-x-2">
                  <Shield className="w-4 h-4 text-cyan-400" />
                  <span>
                    MEUS RELATÓRIOS DE OPERAÇÕES ({filteredMyOpReports.length + filteredMyCatOpReports.length})
                  </span>
                  {totalMyOpsPendingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                      {totalMyOpsPendingCount} pendente{totalMyOpsPendingCount > 1 ? 's' : ''}
                    </span>
                  )}
                </span>
                <span className="flex items-center space-x-1 text-slate-400">
                  <span>{isMyOpsSectionOpen ? 'Ocultar' : 'Abrir'}</span>
                  {isMyOpsSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isMyOpsSectionOpen && (
                <div className="p-3 space-y-3 bg-slate-900/60">
                  {myOpsByYear.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhum relatório de operação encontrado para o filtro selecionado.
                    </div>
                  ) : (
                    myOpsByYear.map((yearGroup, yrIdx) => {
                      const yrKey = `my-ops-${yearGroup.year}`;
                      const isYrOpen = isYearGroupOpen(yrKey, yrIdx);
                      return (
                        <div key={yrKey} className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                          <button
                            type="button"
                            onClick={() => toggleYearGroup(yrKey, isYrOpen)}
                            className="w-full px-3.5 py-2 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-cyan-300 transition"
                          >
                            <span className="flex items-center space-x-2 font-mono">
                              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                              <span>ANO {yearGroup.year}</span>
                              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[10px]">
                                {yearGroup.total} {yearGroup.total === 1 ? 'relatório' : 'relatórios'}
                              </span>
                            </span>
                            <span className="flex items-center space-x-1 text-[11px] text-slate-400 font-sans">
                              <span>{isYrOpen ? 'Ocultar' : 'Abrir'}</span>
                              {isYrOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                          {isYrOpen && (
                            <div className="p-2.5 space-y-2.5">
                    {yearGroup.catItems.map(rel => {
                      const isExpanded = Boolean(expandedOpIds[`cat-${rel.id}`]);
                      const ops = rel.operadores || [];
                      const myOp = ops.find(o => o.userId === currentUser.id);
                      const myEff = myOp ? isPolOpOperatorEffectivelySigned(myOp, rel.createdAt) : null;
                      const needsMySignature = Boolean(myOp && myEff && !myEff.signed);
                      const remainingMs = getPolOpRemainingEditMs(rel.createdAt, nowMs);
                      const isCitedOrGeral =
                        (currentUser.activeRole || currentUser.role) === 'Geral' ||
                        rel.criadorId === currentUser.id ||
                        Boolean(myOp);
                      const canEditOrDelete = remainingMs > 0 && isCitedOrGeral;
                      const municipiosLabel = [
                        `${rel.municipioOperacao}/${rel.estadoOperacao}`,
                        ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
                      ].join(' • ');
                      const otherOps = ops.filter(o => o.userId !== rel.criadorId);
                      const allOpsTooltip = [
                        `${rel.criadorNome} (Digitador)`,
                        ...otherOps.map(o => {
                          const st = isPolOpOperatorEffectivelySigned(o, rel.createdAt);
                          return `${o.name}${st.signed ? (st.autoSigned ? ' ✓ (30d)' : ' ✓') : ' (Pendente)'}`;
                        })
                      ].join('\n');
                      const prefixos = (rel.aeronaves || []).map(a => `${a.tipo} ${a.prefixo}`).join(', ');

                      return (
                        <div
                          key={`cat-${rel.id}`}
                          className="bg-slate-950/80 border border-amber-500/30 rounded-xl p-3.5 space-y-3 text-xs"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black inline-flex items-center space-x-1">
                                  <Plane className="w-3 h-3" />
                                  <span>CAT</span>
                                </span>
                                <span className="font-mono font-bold text-slate-100">
                                  {formatDateBr(rel.dataOperacao)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono">
                                  {rel.horarioDecolagem} → {rel.horarioVooOperacao}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                  {municipiosLabel}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                                  {rel.comEmpregoAeronave
                                    ? `${rel.tipoVoo || 'COM AERONAVE'}${prefixos ? ` • ${prefixos}` : ''}`
                                    : 'Sem emprego de aeronave'}
                                </span>
                                {rel.comEmpregoAeronave && (
                                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-200 text-[10px] font-mono">
                                    Voo: {rel.horasTotaisVoo || sumFlightHoursHHMM(rel.aeronaves || [])}h
                                  </span>
                                )}
                                {needsMySignature && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                    Assinatura Pendente
                                  </span>
                                )}
                                {canEditOrDelete && (
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono">
                                    Edição: {formatRemainingCountdown(remainingMs)}
                                  </span>
                                )}
                                {(rel.popCodigo || rel.popId) && (
                                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
                                    POP: {rel.popCodigo || rel.popId}
                                  </span>
                                )}
                                {rel.dataRetornoBase ? (
                                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                                    Chegada Base: {formatDateBr(rel.dataRetornoBase)} {rel.horaRetornoBase || ''}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                    Chegada na base pendente
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-300">
                                {otherOps.length > 0 ? (
                                  <span>
                                    <span className="text-slate-400">Digitador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>{' '}
                                    <span className="text-slate-400">e </span>
                                    <span
                                      title={allOpsTooltip}
                                      className="font-bold text-cyan-300 underline decoration-dotted cursor-help"
                                    >
                                      OUTROS ({otherOps.length})
                                    </span>
                                  </span>
                                ) : (
                                  <span>
                                    <span className="text-slate-400">Operador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {needsMySignature && (
                                <button
                                  type="button"
                                  disabled={signingCatOpId === rel.id}
                                  onClick={() => handleSignCatOpReport(rel)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{signingCatOpId === rel.id ? 'Assinando...' : 'Assinar'}</span>
                                </button>
                              )}

                              {(() => {
                                const win = getRetornoBaseRemainingHours(rel.createdAt);
                                const isGeralUser = effectiveRole === 'Geral';
                                if (!isGeralUser && !win.withinWindow) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRetornoBaseModal({
                                        tipo: 'CAT',
                                        reportId: rel.id,
                                        reportTitle: `Operação CAT — ${formatDateBr(rel.dataOperacao)} (${rel.municipioOperacao}/${rel.estadoOperacao})`,
                                        dataSaidaBase: rel.dataSaidaBase || rel.dataOperacao,
                                        horaSaidaBase: rel.horarioSaidaBase || rel.horarioDecolagem,
                                        initialData: rel.dataRetornoBase,
                                        initialHora: rel.horaRetornoBase,
                                        createdAt: rel.createdAt
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 font-bold text-[11px] flex items-center space-x-1 transition"
                                    title="Informar ou atualizar data/hora de chegada na base (até 96h)"
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>
                                      {rel.dataRetornoBase ? 'Chegada Base' : 'Informar Chegada Base'}
                                      {!isGeralUser ? ` (${win.remainingHours}h)` : ''}
                                    </span>
                                  </button>
                                );
                              })()}

                              <button
                                type="button"
                                onClick={() => toggleExpandOpItem(`cat-${rel.id}`)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <span>{isExpanded ? 'Fechar' : 'Abrir'}</span>
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => setViewModalCatOpReport(rel)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ver</span>
                              </button>

                              {canEditOrDelete && isCatUnit && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditCatOp(rel)}
                                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                  <span>Editar</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  printRelatorioOperacaoCat(
                                    rel,
                                    units,
                                    departments,
                                    activeUnitName,
                                    activeDeptName,
                                    currentUser
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Imprimir</span>
                              </button>

                              {canEditOrDelete && (
                                confirmDeleteCatOpListId === rel.id ? (
                                  <div className="flex items-center space-x-1">
                                    <button
                                      type="button"
                                      disabled={isSubmitting}
                                      onClick={() => handleDeleteCatOpReport(rel.id)}
                                      className="px-2 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px]"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCatOpListId(null)}
                                      className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-bold text-[11px]"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCatOpListId(rel.id)}
                                    className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 transition"
                                    title="Excluir relatório CAT"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                              {rel.comEmpregoAeronave && (rel.aeronaves || []).length > 0 && (
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
                                  <span className="block text-[10px] font-bold uppercase text-amber-300">
                                    Aeronave(s) e Tripulação de Comando — Total: {rel.horasTotaisVoo || sumFlightHoursHHMM(rel.aeronaves || [])}h
                                  </span>
                                  {rel.aeronaves.map(a => (
                                    <div key={a.aeronaveId} className="text-[11px] text-slate-200">
                                      <strong>{a.tipo} {a.prefixo}</strong> • Piloto: {a.pilotoNome || '-'}
                                      {a.copilotoNome ? ` • Copiloto: ${a.copilotoNome}` : ''} • Horas: <span className="font-mono">{a.horasVoo || '00:00'}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                  {rel.comEmpregoAeronave ? 'Sinopse do Voo' : 'Sinopse da Operação'}
                                </span>
                                <p className="text-slate-200 whitespace-pre-wrap bg-slate-900/70 border border-slate-800 rounded-lg p-3">
                                  {rel.sinopseVoo}
                                </p>
                              </div>
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                  Operadores / Assinaturas ({ops.length})
                                </span>
                                <div className="space-y-1.5">
                                  {ops.map(op => {
                                    const st = isPolOpOperatorEffectivelySigned(op, rel.createdAt);
                                    return (
                                      <div
                                        key={op.userId}
                                        className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                                      >
                                        <span className="text-slate-200">
                                          <span className="font-semibold">{op.name}</span>
                                          {op.cargo && <span className="text-[10px] text-slate-400"> • {op.cargo}</span>}
                                          {op.userId === rel.criadorId && (
                                            <span className="text-[10px] text-cyan-300 font-bold"> (Digitador)</span>
                                          )}
                                        </span>
                                        <span className={`font-bold text-[11px] ${st.signed ? 'text-emerald-400' : 'text-amber-400'}`}>
                                          {st.signed ? (st.autoSigned ? '✓ Assinado (30 dias)' : '✓ Assinado') : 'Pendente'}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {yearGroup.polItems.map(rel => {
                      const isExpanded = Boolean(expandedOpIds[rel.id]);
                      const ops = rel.operadores || [];
                      const myOp = ops.find(o => o.userId === currentUser.id);
                      const myEff = myOp ? isPolOpOperatorEffectivelySigned(myOp, rel.createdAt) : null;
                      const needsMySignature = Boolean(myOp && myEff && !myEff.signed);
                      const remainingMs = getPolOpRemainingEditMs(rel.createdAt, nowMs);
                      const isCitedOrGeral =
                        (currentUser.activeRole || currentUser.role) === 'Geral' ||
                        rel.criadorId === currentUser.id ||
                        Boolean(myOp);
                      const canEditOrDelete = remainingMs > 0 && isCitedOrGeral;

                      const municipiosLabel = [
                        `${rel.municipioOperacao}/${rel.estadoOperacao}`,
                        ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
                      ].join(' • ');

                      const otherOps = ops.filter(o => o.userId !== rel.criadorId);
                      const allOpsTooltip = [
                        `${rel.criadorNome} (Digitador)`,
                        ...otherOps.map(o => {
                          const st = isPolOpOperatorEffectivelySigned(o, rel.createdAt);
                          return `${o.name}${st.signed ? (st.autoSigned ? ' ✓ (30d)' : ' ✓') : ' (Pendente)'}`;
                        })
                      ].join('\n');

                      return (
                        <div
                          key={rel.id}
                          className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-100">
                                  {formatDateBr(rel.dataOperacao)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono">
                                  Saída {formatDateBr(rel.dataSaidaBase || rel.dataOperacao)} {rel.horaSaidaBase} • Briefing {rel.horaOperacao}
                                </span>
                                {rel.unitId && effectiveUnitId && rel.unitId !== effectiveUnitId && rel.unitName && (
                                  <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/40 text-purple-300 text-[10px] font-bold">
                                    Unidade: {rel.unitName}
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                  {municipiosLabel}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                                  {formatTipoAtendimentoEstruturadoResumo(rel.tiposAtendimentoEstruturado, rel.tipoAtendimento)}
                                </span>
                                {rel.reds && (
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 font-mono text-[10px] font-bold">
                                    REDS: {rel.reds}
                                  </span>
                                )}
                                {rel.houveObito && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold inline-flex items-center space-x-1">
                                    <Skull className="w-3 h-3" />
                                    <span>
                                      Óbito{(rel.quantidadeObitos || 1) > 1 ? ` (${rel.quantidadeObitos})` : ''}
                                    </span>
                                  </span>
                                )}
                                {needsMySignature && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                    Assinatura Pendente
                                  </span>
                                )}
                                {canEditOrDelete && (
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono">
                                    Edição: {formatRemainingCountdown(remainingMs)}
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-300">
                                {otherOps.length > 0 ? (
                                  <span>
                                    <span className="text-slate-400">Digitador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>{' '}
                                    <span className="text-slate-400">e </span>
                                    <span
                                      title={allOpsTooltip}
                                      className="font-bold text-cyan-300 underline decoration-dotted cursor-help"
                                    >
                                      OUTROS ({otherOps.length})
                                    </span>
                                  </span>
                                ) : (
                                  <span>
                                    <span className="text-slate-400">Operador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>
                                  </span>
                                )}
                                {(rel.popCodigo || rel.popId) && (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
                                    POP: {rel.popCodigo || rel.popId}
                                  </span>
                                )}
                                {rel.dataRetornoBase ? (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                                    Chegada Base: {formatDateBr(rel.dataRetornoBase)} {rel.horaRetornoBase || ''}
                                  </span>
                                ) : (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                    Chegada na base pendente
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {needsMySignature && (
                                <button
                                  type="button"
                                  disabled={signingOpId === rel.id}
                                  onClick={() => handleSignOpReport(rel)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{signingOpId === rel.id ? 'Assinando...' : 'Assinar'}</span>
                                </button>
                              )}

                              {(() => {
                                const win = getRetornoBaseRemainingHours(rel.createdAt);
                                const isGeralUser = effectiveRole === 'Geral';
                                if (!isGeralUser && !win.withinWindow) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRetornoBaseModal({
                                        tipo: 'POLICIAL',
                                        reportId: rel.id,
                                        reportTitle: `Operação — ${formatDateBr(rel.dataOperacao)} (${rel.municipioOperacao}/${rel.estadoOperacao})`,
                                        dataSaidaBase: rel.dataSaidaBase || rel.dataOperacao,
                                        horaSaidaBase: rel.horaSaidaBase || rel.horaOperacao,
                                        initialData: rel.dataRetornoBase,
                                        initialHora: rel.horaRetornoBase,
                                        createdAt: rel.createdAt
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 font-bold text-[11px] flex items-center space-x-1 transition"
                                    title="Informar ou atualizar data/hora de chegada na base (até 96h)"
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>
                                      {rel.dataRetornoBase ? 'Chegada Base' : 'Informar Chegada Base'}
                                      {!isGeralUser ? ` (${win.remainingHours}h)` : ''}
                                    </span>
                                  </button>
                                );
                              })()}

                              <button
                                type="button"
                                onClick={() => {
                                  if (!isExpanded) syncHistoricalOpIfNeeded(rel);
                                  toggleExpandOpItem(rel.id);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <span>{isExpanded ? 'Fechar' : 'Abrir'}</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  syncHistoricalOpIfNeeded(rel);
                                  setViewModalOpReport(rel);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ver</span>
                              </button>

                              {canEditOrDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditOp(rel)}
                                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                  <span>Editar</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  syncHistoricalOpIfNeeded(rel);
                                  printRelatorioOperacaoPolicial(
                                    rel,
                                    units,
                                    departments,
                                    activeUnitName,
                                    activeDeptName,
                                    currentUser
                                  );
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Imprimir</span>
                              </button>

                              {canEditOrDelete && (
                                confirmDeleteOpListId === rel.id ? (
                                  <div className="flex items-center space-x-1">
                                    <button
                                      type="button"
                                      disabled={isSubmitting}
                                      onClick={() => handleDeleteOpReport(rel.id)}
                                      className="px-2 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px]"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteOpListId(null)}
                                      className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-bold text-[11px]"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteOpListId(rel.id)}
                                    className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 transition"
                                    title="Excluir relatório de operação"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </div>

                          {/* Detalhes expandidos ao clicar em Abrir */}
                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                                    Acionamento via
                                  </span>
                                  <span className="text-slate-100 font-semibold block">
                                    {rel.acionamentoVia}
                                    {rel.acionamentoVia === 'OUTROS' && rel.acionamentoOutrosDescricao
                                      ? ` — ${rel.acionamentoOutrosDescricao}`
                                      : ''}
                                  </span>
                                  {rel.acionamentoObservacoes && (
                                    <span className="block text-[10px] text-slate-400 mt-0.5">
                                      Obs.: {rel.acionamentoObservacoes}
                                    </span>
                                  )}
                                </div>
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                                    Viaturas e Componentes ({(rel.viaturas || []).length})
                                  </span>
                                  {(rel.viaturas || []).length > 0 ? (
                                    <div className="space-y-1 mt-0.5">
                                      {rel.viaturas.map(v => (
                                        <div key={v.id} className="text-[11px] text-slate-200">
                                          <span className="font-mono font-bold text-amber-300">{v.placa}</span>
                                          {v.descricao && <span className="text-slate-400"> ({v.descricao})</span>}
                                          {(v.operadores || []).length > 0 && (
                                            <span className="block text-[10px] text-cyan-300 pl-2">
                                              {(v.operadores || [])
                                                .map(o => `${o.name}${o.numeroOperador ? ` [Op. ${o.numeroOperador}]` : ''}${o.isExterno ? ' (Externo)' : ''}`)
                                                .join(', ')}
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 text-[11px]">Nenhuma informada</span>
                                  )}
                                </div>
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                                    REDS / Equipes Empregadas
                                  </span>
                                  <span className="block text-slate-200 text-[11px] font-mono">
                                    REDS: {rel.reds || '-'}
                                  </span>
                                  <span className="block text-cyan-200 text-[11px]">
                                    Equipes:{' '}
                                    {(rel.equipesEmpregadas || []).length > 0
                                      ? (rel.equipesEmpregadas || []).map(eq => eq.nome).join(', ')
                                      : '-'}
                                  </span>
                                  {(rel.departamentosApoio || []).length > 0 && (
                                    <span className="block text-slate-400 text-[10px]">
                                      Apoio: {(rel.departamentosApoio || []).join(', ')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                  Sinopse da Operação
                                </span>
                                <p className="text-slate-200 whitespace-pre-wrap bg-slate-900/70 border border-slate-800 rounded-lg p-3">
                                  {rel.sinopse}
                                </p>
                              </div>

                              {(() => {
                                const detObj = rel.detalhesAdicionais || {};
                                const items: Array<{ label: string; text: string }> = [];
                                if (detObj.mandadoPrisao?.ativo) {
                                  items.push({ label: 'MANDADO DE PRISÃO', text: formatMandadoPrisaoResumo(detObj.mandadoPrisao) });
                                }
                                if (detObj.mandadoBusca?.ativo) {
                                  items.push({ label: 'MANDADO DE BUSCA', text: formatMandadoBuscaResumo(detObj.mandadoBusca) });
                                }
                                if (detObj.gerenciamentoCrise?.ativo) {
                                  items.push({ label: 'GERENCIAMENTO DE CRISE', text: formatGerenciamentoCriseResumo(detObj.gerenciamentoCrise) });
                                }
                                if (items.length === 0) return null;
                                return (
                                  <div className="flex flex-wrap gap-1.5">
                                    {items.map(it => (
                                      <span
                                        key={it.label}
                                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
                                      >
                                        <strong className="text-amber-300">{it.label}:</strong> {it.text}
                                      </span>
                                    ))}
                                  </div>
                                );
                              })()}

                              {rel.detalhesAdicionais?.aeronavesNaoTripuladas?.ativo &&
                                (rel.detalhesAdicionais.aeronavesNaoTripuladas.itens || []).length > 0 && (
                                  <div className="bg-slate-900/70 border border-cyan-500/30 rounded-lg p-2.5 space-y-1.5">
                                    <span className="block text-[10px] font-bold uppercase text-cyan-300">
                                      Aeronaves Não Tripuladas ({rel.detalhesAdicionais.aeronavesNaoTripuladas.itens.length})
                                    </span>
                                    {rel.detalhesAdicionais.aeronavesNaoTripuladas.itens.map((drone, idx) => (
                                      <div key={drone.materialId || idx} className="text-[11px] text-slate-200 flex items-start space-x-1.5">
                                        <Radio className="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                                        <span>
                                          <strong>{drone.nome}</strong>
                                          {drone.numeroSerie ? ` (Nº Série: ${drone.numeroSerie})` : ''}
                                          {drone.localGuarda ? ` • Cofre: ${drone.localGuarda}` : ''}
                                          {' — Piloto: '}
                                          <strong className="text-emerald-300">{drone.pilotoNome}</strong>
                                          {drone.pilotoMasp ? ` (MASP: ${formatMasp(drone.pilotoMasp)})` : ''}
                                          {drone.pilotoUnitName ? ` • ${drone.pilotoUnitName}` : ''}
                                          {drone.pilotoExterno ? ' [Outra Unidade]' : ''}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                              {rel.utilizouArmaFogoOuEletrica && (
                                <div className="bg-slate-900/70 border border-amber-500/30 rounded-lg p-2.5 space-y-1.5">
                                  <span className="block text-[10px] font-bold uppercase text-amber-300">
                                    Armamento / Incapacitação Elétrica Utilizado
                                  </span>
                                  {(rel.armasFogo || []).map((af, idx) => (
                                    <div key={af.id || idx} className="text-[11px] text-slate-200 flex items-center space-x-1.5">
                                      <Crosshair className="w-3 h-3 text-amber-400 shrink-0" />
                                      <span>
                                        {af.origem === 'ACERVO'
                                          ? `Acervo • Nº Série ${af.numeroSerie} (${af.marca} ${af.modelo}) — ${af.quantidadeTiros || 0} tiro(s)`
                                          : `Fora do Acervo • ${af.marca} ${af.modelo} • Nº Série ${af.numeroSerie} • Cal. ${af.calibre} — ${af.quantidadeTiros || 0} tiro(s)`}
                                      </span>
                                    </div>
                                  ))}
                                  {(rel.armasEletricas || []).map((ae, idx) => (
                                    <div key={ae.key || idx} className="text-[11px] text-slate-200 flex items-center space-x-1.5">
                                      <Zap className="w-3 h-3 text-cyan-400 shrink-0" />
                                      <span>
                                        {ae.tipo} • {ae.nome} (Nº Série: {ae.numeroSerie || 'S/N'})
                                        {ae.acautelado && ae.usuarioCautelaNome
                                          ? ` — Acautelado por ${ae.usuarioCautelaNome}`
                                          : ' — Disponível'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {rel.houveObito && (
                                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-2.5 space-y-2">
                                  <span className="block text-[10px] font-bold uppercase text-red-300">
                                    Óbito no Atendimento — Quantidade: {Math.max(1, Number(rel.quantidadeObitos) || 1)}
                                  </span>
                                  {rel.mesmaSinopseObito === false && (rel.sinopsesObitos || []).length > 0 ? (
                                    <div className="space-y-1.5">
                                      {(rel.sinopsesObitos || []).map((txt, idx) => (
                                        <div key={idx} className="bg-slate-950/60 border border-red-500/20 rounded-md p-2">
                                          <span className="block text-[9px] font-bold uppercase text-red-300 mb-0.5">
                                            Óbito {idx + 1}
                                          </span>
                                          <p className="text-slate-200 whitespace-pre-wrap text-[11px]">{txt}</p>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    rel.sinopseObito && (
                                      <p className="text-slate-200 whitespace-pre-wrap text-[11px]">{rel.sinopseObito}</p>
                                    )
                                  )}
                                </div>
                              )}

                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                  Operadores / Assinaturas ({ops.length})
                                </span>
                                <div className="space-y-1.5">
                                  {ops.map(op => {
                                    const st = isPolOpOperatorEffectivelySigned(op, rel.createdAt);
                                    return (
                                      <div
                                        key={op.userId}
                                        className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                                      >
                                        <span className="text-slate-200">
                                          <span className="font-semibold">{op.name}</span>
                                          {op.numeroOperador && (
                                            <span className="text-[10px] text-amber-300 font-mono font-bold"> [Op. {op.numeroOperador}]</span>
                                          )}
                                          {op.cargo && (
                                            <span className="text-[10px] text-slate-400"> • {op.cargo}</span>
                                          )}
                                          {op.masp && (
                                            <span className="text-[10px] text-slate-400 font-mono"> • MASP: {formatMasp(op.masp)}</span>
                                          )}
                                          {op.userId === rel.criadorId && (
                                            <span className="text-[10px] text-cyan-300 font-bold"> (Digitador)</span>
                                          )}
                                        </span>
                                        <span
                                          className={`font-bold text-[11px] ${
                                            st.signed ? 'text-emerald-400' : 'text-amber-400'
                                          }`}
                                        >
                                          {st.signed
                                            ? st.autoSigned
                                              ? '✓ Assinado (30 dias)'
                                              : '✓ Assinado'
                                            : 'Pendente'}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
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
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* GUIA 4: RELATÓRIOS DA UNIDADE (ARMEIRO / ADMINISTRADOR / GERAL)    */}
      {/* ================================================================= */}
      {canViewUnitReports && subTab === 'RELATORIOS_UNIDADE' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-slate-100 uppercase tracking-wider flex items-center space-x-2">
                <Building2 className="w-4 h-4 text-amber-400" />
                <span>
                  {isOperationsMode ? 'Operações da Unidade' : 'Relatórios da Unidade'} • {activeUnitName}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isOperationsMode
                  ? `Consulte, filtre e imprima todo o histórico de operações da unidade ${activeUnitName}.`
                  : `Consulte, filtre e imprima o histórico de relatórios de treinamento da unidade ${activeUnitName}.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={unitSearch}
                  onChange={e => setUnitSearch(e.target.value)}
                  placeholder="Buscar por município, título, nome..."
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              {hasActiveUnitFilters && (
                <button
                  type="button"
                  onClick={clearUnitFilters}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center space-x-1.5 transition"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpar Filtros</span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePrintUnitHistory}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5 shadow transition"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Histórico ({totalFilteredUnitHistoryCount})</span>
              </button>
            </div>
          </div>

          {/* Filtros avançados do histórico da unidade */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">

            <div>
              <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">Ano</label>
              <select
                value={unitYearFilter}
                onChange={e => setUnitYearFilter(e.target.value)}
                className="w-full bg-slate-950 border border-amber-500/40 text-slate-100 rounded-lg px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
              >
                <option value="TODOS">Todos os Anos</option>
                {unitAvailableYears.map(y => (
                  <option key={y.year} value={y.year}>
                    {y.year} ({y.count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Data Inicial</label>
              <input
                type="date"
                value={unitDateStart}
                onChange={e => setUnitDateStart(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Data Final</label>
              <input
                type="date"
                value={unitDateEnd}
                onChange={e => setUnitDateEnd(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Departamento</label>
              <select
                value={unitDepartmentFilter}
                onChange={e => setUnitDepartmentFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">Todos os Departamentos</option>
                {unitDepartmentsForFilter.map(d => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Estado (UF)</label>
              <select
                value={unitEstadoFilter}
                onChange={e => {
                  setUnitEstadoFilter(e.target.value);
                  setUnitCidadeFilter('');
                }}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">Todos os Estados</option>
                {ESTADOS_BR.map(uf => (
                  <option key={uf.sigla} value={uf.sigla}>
                    {uf.sigla} — {uf.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Cidade</label>
              <select
                value={unitCidadeFilter}
                onChange={e => setUnitCidadeFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">Todas as Cidades</option>
                {unitCidadesForFilter.map(city => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Policial / Operador</label>
              <select
                value={unitOperatorId}
                onChange={e => setUnitOperatorId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">Todos os Policiais</option>
                {unitOperatorsForFilter.map(op => (
                  <option key={op.id} value={op.id}>
                    {op.name}{op.masp ? ` (${formatMasp(op.masp)})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Veículo / Viatura</label>
              <select
                value={unitViaturaFilter}
                onChange={e => setUnitViaturaFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">Todos os Veículos</option>
                {unitViaturasForFilter.map(v => (
                  <option key={v.value} value={v.value}>
                    {v.placa}{v.descricao ? ` — ${v.descricao}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {isCatUnit && (
              <div>
                <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">Aeronave (CAT)</label>
                <select
                  value={unitAeronaveFilter}
                  onChange={e => setUnitAeronaveFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-amber-500/40 text-slate-100 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value="">Todas as Aeronaves</option>
                  {unitAeronavesForFilter.map(a => (
                    <option key={a.value} value={a.value}>
                      {a.tipo} • {a.prefixo}{a.descricao ? ` — ${a.descricao}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Seção colapsável — Relatórios de Treinamento da Unidade (inicia oculta) */}
          {unitCategoryFilter !== 'OPERACOES' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setIsUnitTrainSectionOpen(prev => !prev)}
                className="w-full px-4 py-3 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-slate-200 transition"
              >
                <span className="flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-amber-400" />
                  <span>RELATÓRIOS DE TREINAMENTO DA UNIDADE ({filteredUnitTrainReports.length})</span>
                </span>
                <span className="flex items-center space-x-1 text-slate-400">
                  <span>{isUnitTrainSectionOpen ? 'Ocultar' : 'Abrir'}</span>
                  {isUnitTrainSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isUnitTrainSectionOpen && (
                <div className="p-3 space-y-3 bg-slate-900/60">
                  {unitTrainByYear.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhum relatório de treinamento encontrado para os filtros selecionados.
                    </div>
                  ) : (
                    unitTrainByYear.map((yearGroup, yrIdx) => {
                      const yrKey = `unit-train-${yearGroup.year}`;
                      const isYrOpen = isYearGroupOpen(yrKey, yrIdx);
                      return (
                        <div key={yrKey} className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                          <button
                            type="button"
                            onClick={() => toggleYearGroup(yrKey, isYrOpen)}
                            className="w-full px-3.5 py-2 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-amber-300 transition"
                          >
                            <span className="flex items-center space-x-2 font-mono">
                              <Calendar className="w-3.5 h-3.5 text-amber-400" />
                              <span>ANO {yearGroup.year}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px]">
                                {yearGroup.items.length} {yearGroup.items.length === 1 ? 'relatório' : 'relatórios'}
                              </span>
                            </span>
                            <span className="flex items-center space-x-1 text-[11px] text-slate-400 font-sans">
                              <span>{isYrOpen ? 'Ocultar' : 'Abrir'}</span>
                              {isYrOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                          {isYrOpen && (
                            <div className="p-2.5 space-y-2.5">
                              {yearGroup.items.map(rel => {
                      const itemKey = `ut-${rel.id}`;
                      const isExpanded = Boolean(expandedUnitIds[itemKey]);
                      const parts = rel.participantes || [];
                      const isColetivoMulti = rel.modalidadeParticipacao === 'Coletivo' && parts.length > 0;
                      const myPart = parts.find(p => p.userId === currentUser.id);
                      const needsMySignature = Boolean(myPart && !myPart.signed);
                      const allSignersTooltip = [
                        `${rel.operadorNome} (Operador Digitador)`,
                        ...parts.map(p => `${p.name}${p.signed ? ' ✓' : ' (Pendente)'}`)
                      ].join('\n');

                      return (
                        <div
                          key={rel.id}
                          className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-100">
                                  {formatDateBr(rel.dataTreinamento)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                  {rel.tituloTreinamento}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold">
                                  {rel.modalidadeLocal}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                                  {rel.modalidadeParticipacao}
                                </span>
                                {needsMySignature && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                    Assinatura Pendente
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-300">
                                {isColetivoMulti ? (
                                  <span>
                                    <span className="text-slate-400">Operador digitador: </span>
                                    <span className="font-semibold text-slate-100">{rel.operadorNome}</span>{' '}
                                    <span className="text-slate-400">e </span>
                                    <span
                                      title={allSignersTooltip}
                                      className="font-bold text-cyan-300 underline decoration-dotted cursor-help"
                                    >
                                      OUTROS
                                    </span>
                                  </span>
                                ) : (
                                  <span>
                                    <span className="text-slate-400">Operador: </span>
                                    <span className="font-semibold text-slate-100">{rel.operadorNome}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {needsMySignature && (
                                <button
                                  type="button"
                                  disabled={signingId === rel.id}
                                  onClick={() => handleSignReport(rel)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{signingId === rel.id ? 'Assinando...' : 'Assinar'}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => toggleExpandUnitItem(itemKey)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <span>{isExpanded ? 'Fechar' : 'Abrir'}</span>
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => setViewModalReport(rel)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ver</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handlePrintReport(rel)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Imprimir</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                              <DisparoRealSummaryBlock
                                disparoReal={rel.disparoReal}
                                disparosReais={rel.disparosReais}
                                compact
                              />
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                  Descrição do Treinamento
                                </span>
                                <p className="text-slate-200 whitespace-pre-wrap bg-slate-900/70 border border-slate-800 rounded-lg p-3">
                                  {rel.descricao}
                                </p>
                              </div>

                              {isColetivoMulti && (
                                <div>
                                  <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                    Participantes ({parts.length + 1})
                                  </span>
                                  <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
                                      <span className="text-slate-100 font-semibold">
                                        {rel.operadorNome}{' '}
                                        <span className="text-[10px] text-cyan-300 font-bold">(Operador Digitador)</span>
                                      </span>
                                      <span className="text-emerald-400 font-bold text-[11px]">✓ Assinado</span>
                                    </div>
                                    {parts.map(p => (
                                      <div
                                        key={p.userId}
                                        className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                                      >
                                        <span className="text-slate-200">
                                          <span className="font-semibold">{p.name}</span>
                                          {p.unitName && (
                                            <span className="text-[10px] text-slate-400"> • {p.unitName}</span>
                                          )}
                                        </span>
                                        <span className={`font-bold text-[11px] ${p.signed ? 'text-emerald-400' : 'text-amber-400'}`}>
                                          {p.signed ? '✓ Assinado' : 'Pendente'}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* Seção colapsável — Relatórios de Operações da Unidade (inicia oculta) */}
          {unitCategoryFilter !== 'TREINAMENTO' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setIsUnitOpsSectionOpen(prev => !prev)}
                className="w-full px-4 py-3 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-slate-200 transition"
              >
                <span className="flex items-center space-x-2">
                  <Shield className="w-4 h-4 text-cyan-400" />
                  <span>
                    RELATÓRIOS DE OPERAÇÕES DA UNIDADE ({filteredUnitOpReports.length + filteredUnitCatOpReports.length})
                  </span>
                </span>
                <span className="flex items-center space-x-1 text-slate-400">
                  <span>{isUnitOpsSectionOpen ? 'Ocultar' : 'Abrir'}</span>
                  {isUnitOpsSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isUnitOpsSectionOpen && (
                <div className="p-3 space-y-3 bg-slate-900/60">
                  {unitOpsByYear.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhum relatório de operação encontrado para os filtros selecionados.
                    </div>
                  ) : (
                    unitOpsByYear.map((yearGroup, yrIdx) => {
                      const yrKey = `unit-ops-${yearGroup.year}`;
                      const isYrOpen = isYearGroupOpen(yrKey, yrIdx);
                      return (
                        <div key={yrKey} className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                          <button
                            type="button"
                            onClick={() => toggleYearGroup(yrKey, isYrOpen)}
                            className="w-full px-3.5 py-2 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between text-xs font-bold text-cyan-300 transition"
                          >
                            <span className="flex items-center space-x-2 font-mono">
                              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                              <span>ANO {yearGroup.year}</span>
                              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[10px]">
                                {yearGroup.total} {yearGroup.total === 1 ? 'relatório' : 'relatórios'}
                              </span>
                            </span>
                            <span className="flex items-center space-x-1 text-[11px] text-slate-400 font-sans">
                              <span>{isYrOpen ? 'Ocultar' : 'Abrir'}</span>
                              {isYrOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                          {isYrOpen && (
                            <div className="p-2.5 space-y-2.5">
                    {yearGroup.catItems.map(rel => {
                      const itemKey = `ucat-${rel.id}`;
                      const isExpanded = Boolean(expandedUnitIds[itemKey]);
                      const ops = rel.operadores || [];
                      const myOp = ops.find(o => o.userId === currentUser.id);
                      const myEff = myOp ? isPolOpOperatorEffectivelySigned(myOp, rel.createdAt) : null;
                      const needsMySignature = Boolean(myOp && myEff && !myEff.signed);
                      const municipiosLabel = [
                        `${rel.municipioOperacao}/${rel.estadoOperacao}`,
                        ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
                      ].join(' • ');
                      const otherOps = ops.filter(o => o.userId !== rel.criadorId);
                      const allOpsTooltip = [
                        `${rel.criadorNome} (Digitador)`,
                        ...otherOps.map(o => {
                          const st = isPolOpOperatorEffectivelySigned(o, rel.createdAt);
                          return `${o.name}${st.signed ? (st.autoSigned ? ' ✓ (30d)' : ' ✓') : ' (Pendente)'}`;
                        })
                      ].join('\n');
                      const prefixos = (rel.aeronaves || []).map(a => `${a.tipo} ${a.prefixo}`).join(', ');

                      return (
                        <div
                          key={itemKey}
                          className="bg-slate-950/80 border border-amber-500/30 rounded-xl p-3.5 space-y-3 text-xs"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black inline-flex items-center space-x-1">
                                  <Plane className="w-3 h-3" />
                                  <span>CAT</span>
                                </span>
                                <span className="font-mono font-bold text-slate-100">
                                  {formatDateBr(rel.dataOperacao)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono">
                                  {rel.horarioDecolagem} → {rel.horarioVooOperacao}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                  {municipiosLabel}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                                  {rel.comEmpregoAeronave
                                    ? `${rel.tipoVoo || 'COM AERONAVE'}${prefixos ? ` • ${prefixos}` : ''}`
                                    : 'Sem emprego de aeronave'}
                                </span>
                                {rel.comEmpregoAeronave && (
                                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-200 text-[10px] font-mono">
                                    Voo: {rel.horasTotaisVoo || sumFlightHoursHHMM(rel.aeronaves || [])}h
                                  </span>
                                )}
                                {needsMySignature && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                    Assinatura Pendente
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-300">
                                {otherOps.length > 0 ? (
                                  <span>
                                    <span className="text-slate-400">Digitador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>{' '}
                                    <span className="text-slate-400">e </span>
                                    <span
                                      title={allOpsTooltip}
                                      className="font-bold text-cyan-300 underline decoration-dotted cursor-help"
                                    >
                                      OUTROS ({otherOps.length})
                                    </span>
                                  </span>
                                ) : (
                                  <span>
                                    <span className="text-slate-400">Operador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>
                                  </span>
                                )}
                                {(rel.popCodigo || rel.popId) && (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
                                    POP: {rel.popCodigo || rel.popId}
                                  </span>
                                )}
                                {rel.dataRetornoBase ? (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                                    Chegada Base: {formatDateBr(rel.dataRetornoBase)} {rel.horaRetornoBase || ''}
                                  </span>
                                ) : (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                    Chegada na base pendente
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {needsMySignature && (
                                <button
                                  type="button"
                                  disabled={signingCatOpId === rel.id}
                                  onClick={() => handleSignCatOpReport(rel)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{signingCatOpId === rel.id ? 'Assinando...' : 'Assinar'}</span>
                                </button>
                              )}

                              {(() => {
                                const win = getRetornoBaseRemainingHours(rel.createdAt);
                                const isGeralUser = effectiveRole === 'Geral';
                                const isCitedOrMgr =
                                  canViewUnitReports ||
                                  rel.criadorId === currentUser.id ||
                                  ops.some(o => o.userId === currentUser.id);
                                if (!isCitedOrMgr || (!isGeralUser && !win.withinWindow)) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRetornoBaseModal({
                                        tipo: 'CAT',
                                        reportId: rel.id,
                                        reportTitle: `Operação CAT — ${formatDateBr(rel.dataOperacao)} (${rel.municipioOperacao}/${rel.estadoOperacao})`,
                                        dataSaidaBase: rel.dataSaidaBase || rel.dataOperacao,
                                        horaSaidaBase: rel.horarioSaidaBase || rel.horarioDecolagem,
                                        initialData: rel.dataRetornoBase,
                                        initialHora: rel.horaRetornoBase,
                                        createdAt: rel.createdAt
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 font-bold text-[11px] flex items-center space-x-1 transition"
                                    title="Informar ou atualizar data/hora de chegada na base (até 96h)"
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>{rel.dataRetornoBase ? 'Chegada Base' : 'Informar Chegada Base'}</span>
                                  </button>
                                );
                              })()}

                              <button
                                type="button"
                                onClick={() => toggleExpandUnitItem(itemKey)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <span>{isExpanded ? 'Fechar' : 'Abrir'}</span>
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => setViewModalCatOpReport(rel)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ver</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  printRelatorioOperacaoCat(
                                    rel,
                                    units,
                                    departments,
                                    activeUnitName,
                                    activeDeptName,
                                    currentUser
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Imprimir</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                              {rel.comEmpregoAeronave && (rel.aeronaves || []).length > 0 && (
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
                                  <span className="block text-[10px] font-bold uppercase text-amber-300">
                                    Aeronave(s) — Total: {rel.horasTotaisVoo || sumFlightHoursHHMM(rel.aeronaves || [])}h
                                  </span>
                                  {rel.aeronaves.map(a => (
                                    <div key={a.aeronaveId} className="text-[11px] text-slate-200">
                                      <strong>{a.tipo} {a.prefixo}</strong> • Piloto: {a.pilotoNome || '-'}
                                      {a.copilotoNome ? ` • Copiloto: ${a.copilotoNome}` : ''} • Horas: <span className="font-mono">{a.horasVoo || '00:00'}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                  {rel.comEmpregoAeronave ? 'Sinopse do Voo' : 'Sinopse da Operação'}
                                </span>
                                <p className="text-slate-200 whitespace-pre-wrap bg-slate-900/70 border border-slate-800 rounded-lg p-3">
                                  {rel.sinopseVoo}
                                </p>
                              </div>
                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                  Operadores / Assinaturas ({ops.length})
                                </span>
                                <div className="space-y-1.5">
                                  {ops.map(op => {
                                    const st = isPolOpOperatorEffectivelySigned(op, rel.createdAt);
                                    return (
                                      <div
                                        key={op.userId}
                                        className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                                      >
                                        <span className="text-slate-200">
                                          <span className="font-semibold">{op.name}</span>
                                          {op.cargo && <span className="text-[10px] text-slate-400"> • {op.cargo}</span>}
                                          {op.userId === rel.criadorId && (
                                            <span className="text-[10px] text-cyan-300 font-bold"> (Digitador)</span>
                                          )}
                                        </span>
                                        <span className={`font-bold text-[11px] ${st.signed ? 'text-emerald-400' : 'text-amber-400'}`}>
                                          {st.signed ? (st.autoSigned ? '✓ Assinado (30 dias)' : '✓ Assinado') : 'Pendente'}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {yearGroup.polItems.map(rel => {
                      const itemKey = `uo-${rel.id}`;
                      const isExpanded = Boolean(expandedUnitIds[itemKey]);
                      const ops = rel.operadores || [];
                      const myOp = ops.find(o => o.userId === currentUser.id);
                      const myEff = myOp ? isPolOpOperatorEffectivelySigned(myOp, rel.createdAt) : null;
                      const needsMySignature = Boolean(myOp && myEff && !myEff.signed);

                      const municipiosLabel = [
                        `${rel.municipioOperacao}/${rel.estadoOperacao}`,
                        ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
                      ].join(' • ');

                      const otherOps = ops.filter(o => o.userId !== rel.criadorId);
                      const allOpsTooltip = [
                        `${rel.criadorNome} (Digitador)`,
                        ...otherOps.map(o => {
                          const st = isPolOpOperatorEffectivelySigned(o, rel.createdAt);
                          return `${o.name}${st.signed ? (st.autoSigned ? ' ✓ (30d)' : ' ✓') : ' (Pendente)'}`;
                        })
                      ].join('\n');

                      return (
                        <div
                          key={rel.id}
                          className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-100">
                                  {formatDateBr(rel.dataOperacao)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono">
                                  Saída {formatDateBr(rel.dataSaidaBase || rel.dataOperacao)} {rel.horaSaidaBase} • Briefing {rel.horaOperacao}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                  {municipiosLabel}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold">
                                  {formatTipoAtendimentoEstruturadoResumo(rel.tiposAtendimentoEstruturado, rel.tipoAtendimento)}
                                </span>
                                {rel.reds && (
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 font-mono text-[10px] font-bold">
                                    REDS: {rel.reds}
                                  </span>
                                )}
                                {rel.houveObito && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold inline-flex items-center space-x-1">
                                    <Skull className="w-3 h-3" />
                                    <span>
                                      Óbito{(rel.quantidadeObitos || 1) > 1 ? ` (${rel.quantidadeObitos})` : ''}
                                    </span>
                                  </span>
                                )}
                                {needsMySignature && (
                                  <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                    Assinatura Pendente
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-300">
                                {otherOps.length > 0 ? (
                                  <span>
                                    <span className="text-slate-400">Digitador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>{' '}
                                    <span className="text-slate-400">e </span>
                                    <span
                                      title={allOpsTooltip}
                                      className="font-bold text-cyan-300 underline decoration-dotted cursor-help"
                                    >
                                      OUTROS ({otherOps.length})
                                    </span>
                                  </span>
                                ) : (
                                  <span>
                                    <span className="text-slate-400">Operador: </span>
                                    <span className="font-semibold text-slate-100">{rel.criadorNome}</span>
                                  </span>
                                )}
                                {(rel.popCodigo || rel.popId) && (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
                                    POP: {rel.popCodigo || rel.popId}
                                  </span>
                                )}
                                {rel.dataRetornoBase ? (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                                    Chegada Base: {formatDateBr(rel.dataRetornoBase)} {rel.horaRetornoBase || ''}
                                  </span>
                                ) : (
                                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                                    Chegada na base pendente
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {needsMySignature && (
                                <button
                                  type="button"
                                  disabled={signingOpId === rel.id}
                                  onClick={() => handleSignOpReport(rel)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{signingOpId === rel.id ? 'Assinando...' : 'Assinar'}</span>
                                </button>
                              )}

                              {(() => {
                                const win = getRetornoBaseRemainingHours(rel.createdAt);
                                const isGeralUser = effectiveRole === 'Geral';
                                const isCitedOrMgr =
                                  canViewUnitReports ||
                                  rel.criadorId === currentUser.id ||
                                  ops.some(o => o.userId === currentUser.id);
                                if (!isCitedOrMgr || (!isGeralUser && !win.withinWindow)) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRetornoBaseModal({
                                        tipo: 'POLICIAL',
                                        reportId: rel.id,
                                        reportTitle: `Operação — ${formatDateBr(rel.dataOperacao)} (${rel.municipioOperacao}/${rel.estadoOperacao})`,
                                        dataSaidaBase: rel.dataSaidaBase || rel.dataOperacao,
                                        horaSaidaBase: rel.horaSaidaBase || rel.horaOperacao,
                                        initialData: rel.dataRetornoBase,
                                        initialHora: rel.horaRetornoBase,
                                        createdAt: rel.createdAt
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 font-bold text-[11px] flex items-center space-x-1 transition"
                                    title="Informar ou atualizar data/hora de chegada na base (até 96h)"
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>{rel.dataRetornoBase ? 'Chegada Base' : 'Informar Chegada Base'}</span>
                                  </button>
                                );
                              })()}

                              <button
                                type="button"
                                onClick={() => {
                                  if (!isExpanded) syncHistoricalOpIfNeeded(rel);
                                  toggleExpandUnitItem(itemKey);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <span>{isExpanded ? 'Fechar' : 'Abrir'}</span>
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  syncHistoricalOpIfNeeded(rel);
                                  setViewModalOpReport(rel);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ver</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  syncHistoricalOpIfNeeded(rel);
                                  printRelatorioOperacaoPolicial(
                                    rel,
                                    units,
                                    departments,
                                    activeUnitName,
                                    activeDeptName,
                                    currentUser
                                  );
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Imprimir</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                                    Acionamento via
                                  </span>
                                  <span className="text-slate-100 font-semibold block">
                                    {rel.acionamentoVia}
                                    {rel.acionamentoVia === 'OUTROS' && rel.acionamentoOutrosDescricao
                                      ? ` — ${rel.acionamentoOutrosDescricao}`
                                      : ''}
                                  </span>
                                  {rel.acionamentoObservacoes && (
                                    <span className="block text-[10px] text-slate-400 mt-0.5">
                                      Obs.: {rel.acionamentoObservacoes}
                                    </span>
                                  )}
                                </div>
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                                    Viaturas e Componentes ({(rel.viaturas || []).length})
                                  </span>
                                  {(rel.viaturas || []).length > 0 ? (
                                    <div className="space-y-1 mt-0.5">
                                      {rel.viaturas.map(v => (
                                        <div key={v.id} className="text-[11px] text-slate-200">
                                          <span className="font-mono font-bold text-amber-300">{v.placa}</span>
                                          {v.descricao && <span className="text-slate-400"> ({v.descricao})</span>}
                                          {(v.operadores || []).length > 0 && (
                                            <span className="block text-[10px] text-cyan-300 pl-2">
                                              {(v.operadores || [])
                                                .map(o => `${o.name}${o.numeroOperador ? ` [Op. ${o.numeroOperador}]` : ''}${o.isExterno ? ' (Externo)' : ''}`)
                                                .join(', ')}
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 text-[11px]">Nenhuma informada</span>
                                  )}
                                </div>
                                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                                    REDS / Equipes Empregadas
                                  </span>
                                  <span className="block text-slate-200 text-[11px] font-mono">
                                    REDS: {rel.reds || '-'}
                                  </span>
                                  <span className="block text-cyan-200 text-[11px]">
                                    Equipes:{' '}
                                    {(rel.equipesEmpregadas || []).length > 0
                                      ? (rel.equipesEmpregadas || []).map(eq => eq.nome).join(', ')
                                      : '-'}
                                  </span>
                                  {(rel.departamentosApoio || []).length > 0 && (
                                    <span className="block text-slate-400 text-[10px]">
                                      Apoio: {(rel.departamentosApoio || []).join(', ')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                  Sinopse da Operação
                                </span>
                                <p className="text-slate-200 whitespace-pre-wrap bg-slate-900/70 border border-slate-800 rounded-lg p-3">
                                  {rel.sinopse}
                                </p>
                              </div>

                              {(() => {
                                const detObj = rel.detalhesAdicionais || {};
                                const items: Array<{ label: string; text: string }> = [];
                                if (detObj.mandadoPrisao?.ativo) {
                                  items.push({ label: 'MANDADO DE PRISÃO', text: formatMandadoPrisaoResumo(detObj.mandadoPrisao) });
                                }
                                if (detObj.mandadoBusca?.ativo) {
                                  items.push({ label: 'MANDADO DE BUSCA', text: formatMandadoBuscaResumo(detObj.mandadoBusca) });
                                }
                                if (detObj.gerenciamentoCrise?.ativo) {
                                  items.push({ label: 'GERENCIAMENTO DE CRISE', text: formatGerenciamentoCriseResumo(detObj.gerenciamentoCrise) });
                                }
                                if (items.length === 0) return null;
                                return (
                                  <div className="flex flex-wrap gap-1.5">
                                    {items.map(it => (
                                      <span
                                        key={it.label}
                                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
                                      >
                                        <strong className="text-amber-300">{it.label}:</strong> {it.text}
                                      </span>
                                    ))}
                                  </div>
                                );
                              })()}

                              {rel.detalhesAdicionais?.aeronavesNaoTripuladas?.ativo &&
                                (rel.detalhesAdicionais.aeronavesNaoTripuladas.itens || []).length > 0 && (
                                  <div className="bg-slate-900/70 border border-cyan-500/30 rounded-lg p-2.5 space-y-1.5">
                                    <span className="block text-[10px] font-bold uppercase text-cyan-300">
                                      Aeronaves Não Tripuladas ({rel.detalhesAdicionais.aeronavesNaoTripuladas.itens.length})
                                    </span>
                                    {rel.detalhesAdicionais.aeronavesNaoTripuladas.itens.map((drone, idx) => (
                                      <div key={drone.materialId || idx} className="text-[11px] text-slate-200 flex items-start space-x-1.5">
                                        <Radio className="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                                        <span>
                                          <strong>{drone.nome}</strong>
                                          {drone.numeroSerie ? ` (Nº Série: ${drone.numeroSerie})` : ''}
                                          {drone.localGuarda ? ` • Cofre: ${drone.localGuarda}` : ''}
                                          {' — Piloto: '}
                                          <strong className="text-emerald-300">{drone.pilotoNome}</strong>
                                          {drone.pilotoMasp ? ` (MASP: ${formatMasp(drone.pilotoMasp)})` : ''}
                                          {drone.pilotoUnitName ? ` • ${drone.pilotoUnitName}` : ''}
                                          {drone.pilotoExterno ? ' [Outra Unidade]' : ''}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                              {rel.utilizouArmaFogoOuEletrica && (
                                <div className="bg-slate-900/70 border border-amber-500/30 rounded-lg p-2.5 space-y-1.5">
                                  <span className="block text-[10px] font-bold uppercase text-amber-300">
                                    Armamento / Incapacitação Elétrica Utilizado
                                  </span>
                                  {(rel.armasFogo || []).map((af, idx) => (
                                    <div key={af.id || idx} className="text-[11px] text-slate-200 flex items-center space-x-1.5">
                                      <Crosshair className="w-3 h-3 text-amber-400 shrink-0" />
                                      <span>
                                        {af.origem === 'ACERVO'
                                          ? `Acervo • Nº Série ${af.numeroSerie} (${af.marca} ${af.modelo}) — ${af.quantidadeTiros || 0} tiro(s)`
                                          : `Fora do Acervo • ${af.marca} ${af.modelo} • Nº Série ${af.numeroSerie} • Cal. ${af.calibre} — ${af.quantidadeTiros || 0} tiro(s)`}
                                      </span>
                                    </div>
                                  ))}
                                  {(rel.armasEletricas || []).map((ae, idx) => (
                                    <div key={ae.key || idx} className="text-[11px] text-slate-200 flex items-center space-x-1.5">
                                      <Zap className="w-3 h-3 text-cyan-400 shrink-0" />
                                      <span>
                                        {ae.tipo} • {ae.nome} (Nº Série: {ae.numeroSerie || 'S/N'})
                                        {ae.acautelado && ae.usuarioCautelaNome
                                          ? ` — Acautelado por ${ae.usuarioCautelaNome}`
                                          : ' — Disponível'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {rel.houveObito && (
                                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-2.5 space-y-2">
                                  <span className="block text-[10px] font-bold uppercase text-red-300">
                                    Óbito no Atendimento — Quantidade: {Math.max(1, Number(rel.quantidadeObitos) || 1)}
                                  </span>
                                  {rel.mesmaSinopseObito === false && (rel.sinopsesObitos || []).length > 0 ? (
                                    <div className="space-y-1.5">
                                      {(rel.sinopsesObitos || []).map((txt, idx) => (
                                        <div key={idx} className="bg-slate-950/60 border border-red-500/20 rounded-md p-2">
                                          <span className="block text-[9px] font-bold uppercase text-red-300 mb-0.5">
                                            Óbito {idx + 1}
                                          </span>
                                          <p className="text-slate-200 whitespace-pre-wrap text-[11px]">{txt}</p>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    rel.sinopseObito && (
                                      <p className="text-slate-200 whitespace-pre-wrap text-[11px]">{rel.sinopseObito}</p>
                                    )
                                  )}
                                </div>
                              )}

                              <div>
                                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                  Operadores / Assinaturas ({ops.length})
                                </span>
                                <div className="space-y-1.5">
                                  {ops.map(op => {
                                    const st = isPolOpOperatorEffectivelySigned(op, rel.createdAt);
                                    return (
                                      <div
                                        key={op.userId}
                                        className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                                      >
                                        <span className="text-slate-200">
                                          <span className="font-semibold">{op.name}</span>
                                          {op.numeroOperador && (
                                            <span className="text-[10px] text-amber-300 font-mono font-bold"> [Op. {op.numeroOperador}]</span>
                                          )}
                                          {op.cargo && (
                                            <span className="text-[10px] text-slate-400"> • {op.cargo}</span>
                                          )}
                                          {op.masp && (
                                            <span className="text-[10px] text-slate-400 font-mono"> • MASP: {formatMasp(op.masp)}</span>
                                          )}
                                          {op.userId === rel.criadorId && (
                                            <span className="text-[10px] text-cyan-300 font-bold"> (Digitador)</span>
                                          )}
                                        </span>
                                        <span className={`font-bold text-[11px] ${st.signed ? 'text-emerald-400' : 'text-amber-400'}`}>
                                          {st.signed ? (st.autoSigned ? '✓ Assinado (30 dias)' : '✓ Assinado') : 'Pendente'}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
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
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal de Visualização (Ver) */}
      {viewModalReport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-black uppercase text-slate-100">
                  Relatório de Treinamento — {viewModalReport.tituloTreinamento}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {formatDateBr(viewModalReport.dataTreinamento)} • {viewModalReport.unitName || activeUnitName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewModalReport(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {(() => {
                const parts = viewModalReport.participantes || [];
                const isColetivoMulti =
                  viewModalReport.modalidadeParticipacao === 'Coletivo' && parts.length > 0;
                const myPart = parts.find(p => p.userId === currentUser.id);
                const needsSign = Boolean(myPart && !myPart.signed);

                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {!isColetivoMulti && (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Operador Digitador
                          </span>
                          <span className="font-bold text-slate-100 block mt-0.5">
                            {viewModalReport.operadorNome}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            MASP: {viewModalReport.operadorMasp ? formatMasp(viewModalReport.operadorMasp) : 'N/A'}
                          </span>
                        </div>
                      )}
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Título do Treinamento
                        </span>
                        <span className="font-bold text-amber-300 block mt-0.5">
                          {viewModalReport.tituloTreinamento}
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Local do Treinamento
                        </span>
                        <span className="font-bold text-slate-100 block mt-0.5">
                          {viewModalReport.modalidadeLocal}
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Formato de Participação
                        </span>
                        <span className="font-bold text-cyan-300 block mt-0.5">
                          {viewModalReport.modalidadeParticipacao}
                        </span>
                      </div>
                    </div>

                    {viewModalReport.participacaoOutrasUnidades &&
                      (viewModalReport.outrasUnidades || []).length > 0 && (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                          <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                            Outras Unidades Participantes
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {viewModalReport.outrasUnidades.map(u => (
                              <span
                                key={u.id}
                                className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold"
                              >
                                {u.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                    <DisparoRealSummaryBlock
                      disparoReal={viewModalReport.disparoReal}
                      disparosReais={viewModalReport.disparosReais}
                    />

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                        Descrição do Treinamento do Dia
                      </span>
                      <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {viewModalReport.descricao}
                      </p>
                    </div>

                    {isColetivoMulti && (
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                        <span className="block text-[10px] font-bold uppercase text-cyan-300">
                          Participantes para Assinatura ({parts.length + 1})
                        </span>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
                            <div>
                              <p className="font-bold text-slate-100">{viewModalReport.operadorNome}</p>
                              <p className="text-[10px] text-slate-400 font-mono">
                                MASP:{' '}
                                {viewModalReport.operadorMasp
                                  ? formatMasp(viewModalReport.operadorMasp)
                                  : 'N/A'}
                                {viewModalReport.unitName ? ` • ${viewModalReport.unitName}` : ''}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                                ✓ Assinado
                              </span>
                              <span className="block text-[10px] font-bold text-cyan-300 mt-0.5">
                                Digitador
                              </span>
                            </div>
                          </div>

                          {parts.map(p => (
                            <div
                              key={p.userId}
                              className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2"
                            >
                              <div>
                                <p className="font-bold text-slate-100">{p.name}</p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  MASP: {p.masp ? formatMasp(p.masp) : 'N/A'}
                                  {p.unitName ? ` • ${p.unitName}` : ''}
                                </p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  p.signed
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                    : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                }`}
                              >
                                {p.signed ? '✓ Assinado' : 'Pendente'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                      {needsSign && (
                        <button
                          type="button"
                          disabled={signingId === viewModalReport.id}
                          onClick={() => handleSignReport(viewModalReport)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Assinar Relatório</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handlePrintReport(viewModalReport)}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewModalReport(null)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
                      >
                        Fechar
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {/* Modal de Visualização — Relatório de Operação (Ver) */}
      {viewModalOpReport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-black uppercase text-slate-100">
                  Sinopse de Operação — {formatTipoAtendimentoEstruturadoResumo(viewModalOpReport.tiposAtendimentoEstruturado, viewModalOpReport.tipoAtendimento)}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Saída {formatDateBr(viewModalOpReport.dataSaidaBase || viewModalOpReport.dataOperacao)}{' '}
                  {viewModalOpReport.horaSaidaBase} • Operação {formatDateBr(viewModalOpReport.dataOperacao)} • Briefing{' '}
                  {viewModalOpReport.horaOperacao} • {viewModalOpReport.unitName || activeUnitName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewModalOpReport(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {(() => {
                const ops = viewModalOpReport.operadores || [];
                const myOp = ops.find(o => o.userId === currentUser.id);
                const myEff = myOp ? isPolOpOperatorEffectivelySigned(myOp, viewModalOpReport.createdAt) : null;
                const needsSign = Boolean(myOp && myEff && !myEff.signed);
                const allMunicipios = [
                  `${viewModalOpReport.municipioOperacao}/${viewModalOpReport.estadoOperacao}`,
                  ...(!viewModalOpReport.apenasUmMunicipio
                    ? (viewModalOpReport.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`)
                    : [])
                ];

                return (
                  <>
                    {(viewModalOpReport.popCodigo || viewModalOpReport.popId) && (
                      <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-[11px] font-bold text-amber-200">
                          POP Vinculado:{' '}
                          <span className="font-mono text-amber-300">
                            {viewModalOpReport.popCodigo || viewModalOpReport.popId}
                          </span>
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Município(s) da Operação
                        </span>
                        <span className="font-bold text-amber-300 block mt-0.5">
                          {allMunicipios.join(' • ')}
                        </span>
                        {viewModalOpReport.enderecoFato && (
                          <span className="block text-[11px] text-slate-300 mt-1">
                            Endereço: {viewModalOpReport.enderecoFato}
                          </span>
                        )}
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Acionamento via
                        </span>
                        <span className="font-bold text-slate-100 block mt-0.5">
                          {viewModalOpReport.acionamentoVia}
                          {viewModalOpReport.acionamentoVia === 'OUTROS' &&
                          viewModalOpReport.acionamentoOutrosDescricao
                            ? ` — ${viewModalOpReport.acionamentoOutrosDescricao}`
                            : ''}
                        </span>
                        {viewModalOpReport.acionamentoObservacoes && (
                          <span className="block text-[11px] text-slate-300 mt-1">
                            Obs.: {viewModalOpReport.acionamentoObservacoes}
                          </span>
                        )}
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Tipo de Atendimento
                        </span>
                        <span className="font-bold text-cyan-300 block mt-0.5">
                          {formatTipoAtendimentoEstruturadoResumo(
                            viewModalOpReport.tiposAtendimentoEstruturado,
                            viewModalOpReport.tipoAtendimento
                          )}
                        </span>
                        {viewModalOpReport.tipoAtendimento !== 'Emergencial' &&
                          (viewModalOpReport.departamentosApoio || []).length > 0 && (
                            <span className="block text-[11px] text-slate-300 mt-1">
                              Apoio: {viewModalOpReport.departamentosApoio.map(d => formatCoeLabelForReports(d)).join(', ')}
                            </span>
                          )}
                        {viewModalOpReport.tipoAtendimento === 'Operação extraordinária' &&
                          viewModalOpReport.descricaoApoio && (
                            <span className="block text-[11px] text-slate-400 mt-0.5">
                              {viewModalOpReport.descricaoApoio}
                            </span>
                          )}
                        {viewModalOpReport.tipoAtendimento === 'Emergencial' &&
                          viewModalOpReport.descricaoEmergencia && (
                            <span className="block text-[11px] text-slate-300 mt-1">
                              {viewModalOpReport.descricaoEmergencia}
                            </span>
                          )}
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          REDS e Equipes Empregadas
                        </span>
                        <div className="text-[11px] text-slate-200 font-mono">
                          <span className="text-slate-400">REDS: </span>
                          <span className="font-bold text-amber-200">{viewModalOpReport.reds || '-'}</span>
                        </div>
                        <div className="text-[11px] text-slate-200">
                          <span className="text-slate-400">Equipes: </span>
                          <span className="font-semibold text-cyan-200">
                            {(viewModalOpReport.equipesEmpregadas || []).length > 0
                              ? (viewModalOpReport.equipesEmpregadas || []).map(eq => eq.nome).join(' • ')
                              : '-'}
                          </span>
                        </div>
                        {(viewModalOpReport.origemImportacao ||
                          viewModalOpReport.houveFlagrante !== null && viewModalOpReport.houveFlagrante !== undefined ||
                          viewModalOpReport.utilizouDrone !== null && viewModalOpReport.utilizouDrone !== undefined) && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {viewModalOpReport.origemImportacao && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                                Histórico Importado
                              </span>
                            )}
                            {viewModalOpReport.houveFlagrante !== null && viewModalOpReport.houveFlagrante !== undefined && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px] font-bold">
                                Flagrante: {viewModalOpReport.houveFlagrante ? 'Sim' : 'Não'}
                              </span>
                            )}
                            {viewModalOpReport.utilizouDrone !== null && viewModalOpReport.utilizouDrone !== undefined && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-[10px] font-bold">
                                Drone: {viewModalOpReport.utilizouDrone ? 'Sim' : 'Não'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 sm:col-span-2">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Viaturas e Operadores ({(viewModalOpReport.viaturas || []).length})
                        </span>
                        <div className="mt-1.5 space-y-2">
                          {(viewModalOpReport.viaturas || []).length === 0 ? (
                            <span className="text-slate-500">Nenhuma informada</span>
                          ) : (
                            viewModalOpReport.viaturas.map(v => (
                              <div
                                key={v.id}
                                className="text-[11px] text-slate-200 bg-slate-900/70 border border-slate-800 rounded-lg p-2 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center space-x-1.5">
                                    <Car className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                    <span className="font-mono font-bold text-amber-200">{v.placa}</span>
                                    <span className="text-slate-400">— {v.descricao}</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {(v.operadores || []).length}/{Number(v.ocupacaoMaxima) || 5} ocup.
                                  </span>
                                </div>
                                {(v.operadores || []).length > 0 && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {(v.operadores || []).map(o => (
                                      <span
                                        key={o.userId}
                                        className="px-2 py-0.5 rounded bg-slate-950 border border-cyan-500/30 text-cyan-200 text-[10px] font-semibold"
                                      >
                                        {o.name}
                                        {o.numeroOperador ? ` [Op. ${o.numeroOperador}]` : ''}
                                        {o.isExterno ? ' (Externo)' : ''}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                        Sinopse da Operação
                      </span>
                      <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {viewModalOpReport.sinopse}
                      </p>
                    </div>

                    {(() => {
                      const detObj = viewModalOpReport.detalhesAdicionais || {};
                      const items: Array<{ label: string; text: string }> = [];
                      if (detObj.mandadoPrisao?.ativo) {
                        items.push({ label: 'MANDADO DE PRISÃO', text: formatMandadoPrisaoResumo(detObj.mandadoPrisao) });
                      }
                      if (detObj.mandadoBusca?.ativo) {
                        items.push({ label: 'MANDADO DE BUSCA', text: formatMandadoBuscaResumo(detObj.mandadoBusca) });
                      }
                      if (detObj.gerenciamentoCrise?.ativo) {
                        items.push({ label: 'GERENCIAMENTO DE CRISE', text: formatGerenciamentoCriseResumo(detObj.gerenciamentoCrise) });
                      }
                      if (items.length === 0) return null;
                      return (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Detalhes Adicionais
                          </span>
                          {items.map(it => (
                            <div key={it.label} className="text-slate-200">
                              <strong className="text-amber-300">{it.label}:</strong> {it.text}
                            </div>
                          ))}
                        </div>
                      );
                    })()}

                    {viewModalOpReport.detalhesAdicionais?.aeronavesNaoTripuladas?.ativo &&
                      (viewModalOpReport.detalhesAdicionais.aeronavesNaoTripuladas.itens || []).length > 0 && (
                        <div className="bg-slate-950 border border-cyan-500/30 rounded-xl p-3.5 space-y-2">
                          <span className="block text-[10px] font-bold uppercase text-cyan-300">
                            Aeronaves Não Tripuladas ({viewModalOpReport.detalhesAdicionais.aeronavesNaoTripuladas.itens.length})
                          </span>
                          <div className="space-y-1.5">
                            {viewModalOpReport.detalhesAdicionais.aeronavesNaoTripuladas.itens.map((drone, idx) => (
                              <div
                                key={drone.materialId || idx}
                                className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-0.5"
                              >
                                <div className="flex flex-wrap items-center gap-1.5 text-slate-100 font-bold">
                                  <Radio className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                  <span>{drone.nome}</span>
                                  {drone.tipoMaterialNome && (
                                    <span className="text-[10px] font-normal text-cyan-300">
                                      • {drone.tipoMaterialNome}
                                    </span>
                                  )}
                                  {drone.numeroSerie && (
                                    <span className="text-[10px] font-mono text-slate-400">
                                      (Nº Série: {drone.numeroSerie})
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-300 pl-5">
                                  Piloto: <strong className="text-emerald-300">{drone.pilotoNome}</strong>
                                  {drone.pilotoMasp ? (
                                    <span className="font-mono text-slate-400"> • MASP: {formatMasp(drone.pilotoMasp)}</span>
                                  ) : null}
                                  {drone.pilotoUnitName ? (
                                    <span className="text-slate-400"> • {drone.pilotoUnitName}</span>
                                  ) : null}
                                  {drone.pilotoExterno && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-bold uppercase">
                                      Outra Unidade
                                    </span>
                                  )}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {viewModalOpReport.utilizouArmaFogoOuEletrica && (
                      <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-3.5 space-y-2">
                        <span className="block text-[10px] font-bold uppercase text-amber-300">
                          Arma de Fogo / Incapacitação Elétrica Utilizada
                        </span>
                        {(viewModalOpReport.armasFogo || []).map((af, i) => (
                          <div key={af.id || i} className="text-slate-200 bg-slate-900 border border-slate-800 rounded-lg p-2">
                            {af.origem === 'ACERVO'
                              ? `Arma do Acervo • Nº Série: ${af.numeroSerie} • ${af.marca} ${af.modelo} (${af.calibre}) • Tiros disparados: ${af.quantidadeTiros || 0}`
                              : `Arma Fora do Acervo • ${af.marca} ${af.modelo} • Nº Série: ${af.numeroSerie} • Calibre: ${af.calibre} • Tiros: ${af.quantidadeTiros || 0}`}
                          </div>
                        ))}
                        {(viewModalOpReport.armasEletricas || []).map((ae, i) => (
                          <div key={ae.key || i} className="text-slate-200 bg-slate-900 border border-slate-800 rounded-lg p-2">
                            {ae.tipo} • {ae.nome} • Nº Série: {ae.numeroSerie || 'S/N'}
                            {ae.acautelado && ae.usuarioCautelaNome
                              ? ` • Acautelado por: ${ae.usuarioCautelaNome}`
                              : ' • Disponível na Unidade'}
                          </div>
                        ))}
                      </div>
                    )}

                    {viewModalOpReport.houveObito && (
                      <div className="bg-red-500/10 border border-red-500/40 rounded-xl p-3.5 space-y-2">
                        <span className="block text-[10px] font-bold uppercase text-red-300">
                          Óbito no Atendimento ou em Decorrência Dele — SIM (Quantidade: {Math.max(1, Number(viewModalOpReport.quantidadeObitos) || 1)})
                        </span>
                        {viewModalOpReport.mesmaSinopseObito === false && (viewModalOpReport.sinopsesObitos || []).length > 0 ? (
                          <div className="space-y-2">
                            {(viewModalOpReport.sinopsesObitos || []).map((txt, idx) => (
                              <div key={idx} className="bg-slate-950/70 border border-red-500/30 rounded-lg p-2.5">
                                <span className="block text-[10px] font-bold uppercase text-red-300 mb-1">
                                  Sinopse — Óbito {idx + 1}
                                </span>
                                <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">{txt}</p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">
                            {viewModalOpReport.sinopseObito}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                      <span className="block text-[10px] font-bold uppercase text-cyan-300">
                        Assinaturas Eletrônicas ({ops.length})
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ops.map(op => {
                          const st = isPolOpOperatorEffectivelySigned(op, viewModalOpReport.createdAt);
                          return (
                            <div
                              key={op.userId}
                              className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2"
                            >
                              <div>
                                <p className="font-bold text-slate-100">
                                  {op.name}
                                  {op.numeroOperador && (
                                    <span className="ml-1.5 text-[10px] font-mono text-amber-300">
                                      [Op. {op.numeroOperador}]
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-slate-300">{op.cargo || 'Policial Civil'}</p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  MASP: {op.masp ? formatMasp(op.masp) : 'N/A'}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    st.signed
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                      : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                  }`}
                                >
                                  {st.signed ? (st.autoSigned ? '✓ Assinado (30d)' : '✓ Assinado') : 'Pendente'}
                                </span>
                                {op.userId === viewModalOpReport.criadorId && (
                                  <span className="block text-[10px] font-bold text-cyan-300 mt-0.5">
                                    Digitador
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                      {needsSign && (
                        <button
                          type="button"
                          disabled={signingOpId === viewModalOpReport.id}
                          onClick={() => handleSignOpReport(viewModalOpReport)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Assinar Relatório</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          printRelatorioOperacaoPolicial(
                            viewModalOpReport,
                            units,
                            departments,
                            activeUnitName,
                            activeDeptName,
                            currentUser
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewModalOpReport(null)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
                      >
                        Fechar
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {/* Modal de Visualização — Relatório de Operação CAT (Ver) */}
      {viewModalCatOpReport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-black uppercase text-slate-100 flex items-center space-x-2">
                  <Plane className="w-4 h-4 text-amber-400" />
                  <span>
                    Relatório de Operação CAT —{' '}
                    {viewModalCatOpReport.comEmpregoAeronave ? 'Com Emprego de Aeronave' : 'Sem Emprego de Aeronave'}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Saída Base: {formatDateBr(viewModalCatOpReport.dataSaidaBase)}
                  {viewModalCatOpReport.comEmpregoAeronave && viewModalCatOpReport.horarioSaidaBase
                    ? ` às ${viewModalCatOpReport.horarioSaidaBase}`
                    : ''}{' '}
                  • Operação: {formatDateBr(viewModalCatOpReport.dataOperacao)} •{' '}
                  {viewModalCatOpReport.horarioDecolagem} → {viewModalCatOpReport.horarioVooOperacao} •{' '}
                  {viewModalCatOpReport.unitName || activeUnitName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewModalCatOpReport(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {(() => {
                const ops = viewModalCatOpReport.operadores || [];
                const myOp = ops.find(o => o.userId === currentUser.id);
                const myEff = myOp ? isPolOpOperatorEffectivelySigned(myOp, viewModalCatOpReport.createdAt) : null;
                const needsSign = Boolean(myOp && myEff && !myEff.signed);
                const allMunicipios = [
                  `${viewModalCatOpReport.municipioOperacao}/${viewModalCatOpReport.estadoOperacao}`,
                  ...(!viewModalCatOpReport.apenasUmMunicipio
                    ? (viewModalCatOpReport.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`)
                    : [])
                ];

                return (
                  <>
                    {(viewModalCatOpReport.popCodigo || viewModalCatOpReport.popId) && (
                      <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-[11px] font-bold text-amber-200">
                          POP Vinculado:{' '}
                          <span className="font-mono text-amber-300">
                            {viewModalCatOpReport.popCodigo || viewModalCatOpReport.popId}
                          </span>
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Município(s) da Operação
                        </span>
                        <span className="font-bold text-amber-300 block mt-0.5">
                          {allMunicipios.join(' • ')}
                        </span>
                      </div>
                      {viewModalCatOpReport.comEmpregoAeronave && (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Tipo de Voo
                          </span>
                          <span className="font-bold text-cyan-300 block mt-0.5">
                            {viewModalCatOpReport.tipoVoo || 'APOIO OPERACIONAL'}
                            {viewModalCatOpReport.tipoVoo === 'OUTROS TIPOS' &&
                            viewModalCatOpReport.tipoVooOutrosDescricao
                              ? ` — ${viewModalCatOpReport.tipoVooOutrosDescricao}`
                              : ''}
                          </span>
                        </div>
                      )}
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 sm:col-span-2">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Apoio a Outro(s) Departamento(s)
                        </span>
                        <span className="font-bold text-amber-200 block mt-0.5">
                          {viewModalCatOpReport.apoioOutroDepartamento &&
                          (viewModalCatOpReport.departamentosApoio || []).length > 0
                            ? (viewModalCatOpReport.departamentosApoio || []).join(' • ')
                            : 'Não'}
                        </span>
                      </div>
                    </div>

                    {(() => {
                      const vantPilotIds = new Set<string>(
                        viewModalCatOpReport.teveEquipeSolo
                          ? (viewModalCatOpReport.equipeSolo || []).map(s => s.userId).filter(Boolean)
                          : []
                      );
                      const catTrips =
                        viewModalCatOpReport.comEmpregoAeronave &&
                        viewModalCatOpReport.teveTripulanteOperacional
                          ? viewModalCatOpReport.tripulantesOperacionais || []
                          : [];
                      const coeTrips =
                        viewModalCatOpReport.comEmpregoAeronave &&
                        viewModalCatOpReport.teveTripulanteOutraUnidade
                          ? viewModalCatOpReport.tripulantesOutraUnidade || []
                          : [];
                      const hasExplicitDesembarque = catTrips.some(t => typeof t.desembarcou === 'boolean');
                      const desembarcados =
                        viewModalCatOpReport.comEmpregoAeronave &&
                        viewModalCatOpReport.tripulantesDesembarcaram
                          ? hasExplicitDesembarque
                            ? catTrips.filter(t => t.desembarcou === true)
                            : catTrips
                          : [];

                      return (
                        <>
                          {viewModalCatOpReport.comEmpregoAeronave &&
                            (viewModalCatOpReport.aeronaves || []).length > 0 && (
                              <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-3.5 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] font-bold uppercase text-amber-300">
                                    Aeronave Empregada e Tripulação
                                  </span>
                                  <span className="text-[11px] font-mono font-bold text-amber-200">
                                    Total:{' '}
                                    {viewModalCatOpReport.horasTotaisVoo ||
                                      sumFlightHoursHHMM(viewModalCatOpReport.aeronaves || [])}
                                    h
                                  </span>
                                </div>
                                {viewModalCatOpReport.aeronaves.map(a => (
                                  <div
                                    key={a.aeronaveId}
                                    className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-slate-200 space-y-0.5"
                                  >
                                    <div className="font-bold text-amber-200">
                                      {a.tipo} • {a.prefixo} {a.descricao ? `— ${a.descricao}` : ''}
                                    </div>
                                    <div className="text-[11px] text-slate-300">
                                      Piloto: <strong>{a.pilotoNome || 'Não informado'}</strong>
                                      {a.copilotoNome ? ` • Copiloto: ${a.copilotoNome}` : ''} • Horas de Voo:{' '}
                                      <strong className="font-mono">{a.horasVoo || '00:00'}</strong>
                                    </div>
                                  </div>
                                ))}
                                {(catTrips.length > 0 || coeTrips.length > 0) && (
                                  <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1">
                                    <span className="block text-[10px] font-bold uppercase text-amber-300/90">
                                      Operadores Aerotáticos
                                    </span>
                                    {catTrips.map(t => (
                                      <div key={`cat-t-${t.userId}`} className="text-[11px] text-slate-200">
                                        <strong>Operador Aerotático:</strong> {t.name}{' '}
                                        {t.masp ? `• MASP: ${formatMasp(t.masp)}` : ''}
                                        {vantPilotIds.has(t.userId) && (
                                          <>
                                            {' — '}
                                            <strong className="text-cyan-200">
                                              Piloto de aeronave não tripulada
                                            </strong>
                                          </>
                                        )}
                                      </div>
                                    ))}
                                    {coeTrips.map(t => (
                                      <div key={`coe-t-${t.userId}`} className="text-[11px] text-slate-200">
                                        <strong>
                                          Operador Aerotático (Coordenação de Operações Estratégicas{t.unitName ? ` — ${formatCoeLabelForReports(t.unitName)}` : ''}):
                                        </strong>{' '}
                                        {t.name} {t.masp ? `• MASP: ${formatMasp(t.masp)}` : ''}
                                        {vantPilotIds.has(t.userId) && (
                                          <>
                                            {' — '}
                                            <strong className="text-cyan-200">
                                              Piloto de aeronave não tripulada
                                            </strong>
                                          </>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                          {(viewModalCatOpReport.viaturas || []).length > 0 && (
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                              <span className="block text-[10px] font-bold uppercase text-cyan-300">
                                Viatura(s) Empregada(s) ({viewModalCatOpReport.viaturas.length})
                              </span>
                              {viewModalCatOpReport.viaturas.map(v => (
                                <div
                                  key={v.id}
                                  className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-slate-200 space-y-0.5"
                                >
                                  <div className="font-mono font-bold">
                                    {v.placa} {v.descricao ? `— ${v.descricao}` : ''}
                                  </div>
                                  <div className="text-[11px] text-slate-300 space-y-0.5 mt-1">
                                    <div className="font-semibold text-slate-400">Integrante(s):</div>
                                    {(v.operadores || []).length > 0 ? (
                                      <div className="pl-3 space-y-0.5">
                                        {(v.operadores || []).map((o, idx) => (
                                          <div key={o.userId || idx}>
                                            • {o.name}
                                            {o.masp ? ` (MASP ${formatMasp(o.masp)})` : ''}
                                            {viewModalCatOpReport.comEmpregoAeronave &&
                                              vantPilotIds.has(o.userId) && (
                                                <>
                                                  {' — '}
                                                  <strong className="text-cyan-200">
                                                    Piloto de aeronave não tripulada
                                                  </strong>
                                                </>
                                              )}
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <div className="pl-3 text-slate-400">Não informado</div>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400 mt-1">
                                    Apoio: {v.tipoApoio || '-'}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {viewModalCatOpReport.comEmpregoAeronave &&
                            viewModalCatOpReport.teveEquipeSolo &&
                            (viewModalCatOpReport.equipeSolo || []).length > 0 && (
                              <div className="bg-slate-950 border border-cyan-500/30 rounded-xl p-3.5 space-y-1.5">
                                <span className="block text-[10px] font-bold uppercase text-cyan-300">
                                  Apoio de Aeronave Não Tripulada — Piloto de Drone (
                                  {viewModalCatOpReport.equipeSolo.length})
                                </span>
                                {viewModalCatOpReport.equipeSolo.map((s, idx) => (
                                  <div
                                    key={s.id || s.userId || `drone-view-${idx}`}
                                    className="text-[11px] text-slate-200"
                                  >
                                    {s.desconhecido || s.origemDrone === 'DESCONHECIDO' ? (
                                      <strong className="text-amber-300">DESCONHECIDO</strong>
                                    ) : (
                                      <>
                                        <strong>{s.name}</strong>
                                        {s.masp ? ` (MASP: ${formatMasp(s.masp)})` : ''}
                                      </>
                                    )}{' '}
                                    — <strong className="text-cyan-200">Piloto de aeronave não tripulada</strong>{' '}
                                    <span className="text-slate-400">
                                      [{formatDronePilotOriginLabel(s)}]
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                          {viewModalCatOpReport.comEmpregoAeronave && desembarcados.length > 0 && (
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                              <span className="block text-[10px] font-bold uppercase text-slate-400">
                                Operadores Aerotáticos que Desembarcaram ({desembarcados.length})
                              </span>
                              {desembarcados.map(t => (
                                <div key={`desemb-${t.userId}`} className="text-[11px] text-slate-200">
                                  <strong>{t.name}</strong> {t.masp ? `• MASP: ${formatMasp(t.masp)}` : ''}
                                  {vantPilotIds.has(t.userId) && (
                                    <>
                                      {' — '}
                                      <strong className="text-cyan-200">
                                        Piloto de aeronave não tripulada
                                      </strong>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {!viewModalCatOpReport.comEmpregoAeronave &&
                            viewModalCatOpReport.teveEquipeSolo &&
                            (viewModalCatOpReport.equipeSolo || []).length > 0 && (
                              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                                <span className="block text-[10px] font-bold uppercase text-slate-400">
                                  Equipe CAT Solo ({viewModalCatOpReport.equipeSolo.length})
                                </span>
                                {viewModalCatOpReport.equipeSolo.map(s => (
                                  <div key={s.userId} className="text-[11px] text-slate-200">
                                    <strong>{s.name}</strong> —{' '}
                                    <strong>{s.operacaoSolo}</strong>
                                    {s.operacaoSolo === 'Apoio logístico' && s.apoioLogisticoDescricao
                                      ? `: ${s.apoioLogisticoDescricao}`
                                      : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                        </>
                      );
                    })()}

                    {viewModalCatOpReport.comEmpregoAeronave &&
                      viewModalCatOpReport.teveEmbarcadoExterno &&
                      (viewModalCatOpReport.embarcadosExternos || []).length > 0 && (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Embarcado(s) Externo(s) ({viewModalCatOpReport.embarcadosExternos.length})
                          </span>
                          {viewModalCatOpReport.embarcadosExternos.map(e => (
                            <div key={e.id} className="text-[11px] text-slate-200">
                              {e.tipoEmbarcado === 'CHEFIA_VIP' ? (
                                <strong className="text-amber-300">
                                  CHEFIA/CONSELHO/SUPERINTENDÊNCIA/VIP's
                                </strong>
                              ) : (
                                <>
                                  <strong>{e.name}</strong> (MASP: {e.masp ? formatMasp(e.masp) : 'N/A'}) —{' '}
                                  {e.foraDoSistema
                                    ? 'Policial de fora do sistema'
                                    : e.ehDaCoe
                                    ? `Coordenação de Operações Estratégicas${e.unitName ? ` / ${formatCoeLabelForReports(e.unitName)}` : ''}`
                                    : `${formatCoeLabelForReports(e.departmentName || 'Outro Depto')}${e.unitName ? ` / ${formatCoeLabelForReports(e.unitName)}` : ''}`}
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                    {viewModalCatOpReport.comEmpregoAeronave && (
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <span className="block text-[10px] font-bold uppercase text-slate-400">
                              Tripulantes desembarcaram?
                            </span>
                            <span className="font-bold text-slate-100">
                              {viewModalCatOpReport.tripulantesDesembarcaram ? 'SIM' : 'NÃO'}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] font-bold uppercase text-slate-400">
                              Captura / Localização com aeronave?
                            </span>
                            <span className="font-bold text-slate-100">
                              {viewModalCatOpReport.participouCapturaLocalizacao ? 'SIM' : 'NÃO'}
                            </span>
                          </div>
                        </div>
                        {viewModalCatOpReport.participouCapturaLocalizacao &&
                          (viewModalCatOpReport.capturasLocalizacoes || []).length > 0 && (
                            <div className="space-y-1 pt-2 border-t border-slate-800">
                              {viewModalCatOpReport.capturasLocalizacoes.map((c, idx) => (
                                <div key={`${c.tipo}-${idx}`} className="text-[11px] text-slate-200">
                                  <strong className="text-amber-300">{c.tipo}</strong> — Qtd: {c.quantidade}
                                  {c.detalhes ? ` • ${c.detalhes}` : ''}
                                </div>
                              ))}
                            </div>
                          )}
                      </div>
                    )}

                    {viewModalCatOpReport.teveDisparosCat &&
                      (viewModalCatOpReport.disparosCat || []).length > 0 && (
                        <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-3.5 space-y-2">
                          <span className="block text-[10px] font-bold uppercase text-amber-300">
                            Disparos por Operadores da CAT
                          </span>
                          {viewModalCatOpReport.disparosCat.map((d, i) => (
                            <div
                              key={d.id || i}
                              className="text-slate-200 bg-slate-900 border border-slate-800 rounded-lg p-2 text-[11px]"
                            >
                              <strong>[{d.origem === 'ACERVO' ? 'Acervo' : 'Fora do Acervo'}]</strong> {d.marca}{' '}
                              {d.modelo} • Nº Série: {d.numeroSerie} • Calibre: {d.calibre} •{' '}
                              <strong>{d.quantidadeTiros} tiro(s)</strong>
                            </div>
                          ))}
                          {viewModalCatOpReport.teveObito ? (
                            <div className="bg-red-500/10 border border-red-500/35 rounded-lg p-2.5 space-y-1.5 mt-1">
                              <span className="block text-[10px] font-bold uppercase text-red-300">
                                Óbito(s) Registrado(s) — Quantidade: {viewModalCatOpReport.quantidadeObitos || 0}
                              </span>
                              {(viewModalCatOpReport.obitosDetalhamentos || []).map((det, idx) => (
                                <div key={idx} className="text-[11px] text-slate-200 whitespace-pre-wrap">
                                  <strong className="text-red-200">
                                    {viewModalCatOpReport.mesmoDetalhamentoObitos ||
                                    (viewModalCatOpReport.obitosDetalhamentos || []).length === 1
                                      ? 'Detalhamento: '
                                      : `Óbito #${idx + 1}: `}
                                  </strong>
                                  {det}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400">
                              <strong>Teve óbito?</strong> Não
                            </div>
                          )}
                        </div>
                      )}

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                        {viewModalCatOpReport.comEmpregoAeronave ? 'Sinopse do Voo' : 'Sinopse da Operação'}
                      </span>
                      <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {viewModalCatOpReport.sinopseVoo}
                      </p>
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                      <span className="block text-[10px] font-bold uppercase text-cyan-300">
                        Assinaturas Eletrônicas ({ops.length})
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ops.map(op => {
                          const st = isPolOpOperatorEffectivelySigned(op, viewModalCatOpReport.createdAt);
                          return (
                            <div
                              key={op.userId}
                              className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2"
                            >
                              <div>
                                <p className="font-bold text-slate-100">{op.name}</p>
                                <p className="text-[11px] text-amber-200 font-semibold">
                                  {getCatOpSignerRoleLabel(viewModalCatOpReport, op.userId, op.cargo)}
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  MASP: {op.masp ? formatMasp(op.masp) : 'N/A'}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    st.signed
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                      : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                  }`}
                                >
                                  {st.signed ? (st.autoSigned ? '✓ Assinado (30d)' : '✓ Assinado') : 'Pendente'}
                                </span>
                                {op.userId === viewModalCatOpReport.criadorId && (
                                  <span className="block text-[10px] font-bold text-cyan-300 mt-0.5">
                                    Digitador
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                      {needsSign && (
                        <button
                          type="button"
                          disabled={signingCatOpId === viewModalCatOpReport.id}
                          onClick={() => handleSignCatOpReport(viewModalCatOpReport)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Assinar Relatório</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          printRelatorioOperacaoCat(
                            viewModalCatOpReport,
                            units,
                            departments,
                            activeUnitName,
                            activeDeptName,
                            currentUser
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewModalCatOpReport(null)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
                      >
                        Fechar
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {retornoBaseModal && (
        <OperacaoRetornoBaseModal
          tipo={retornoBaseModal.tipo}
          reportId={retornoBaseModal.reportId}
          reportTitle={retornoBaseModal.reportTitle}
          dataSaidaBase={retornoBaseModal.dataSaidaBase}
          horaSaidaBase={retornoBaseModal.horaSaidaBase}
          initialData={retornoBaseModal.initialData}
          initialHora={retornoBaseModal.initialHora}
          createdAt={retornoBaseModal.createdAt}
          isGeral={effectiveRole === 'Geral'}
          onClose={() => setRetornoBaseModal(null)}
          onSaved={() => {
            setRetornoBaseModal(null);
            setLocalVersion(v => v + 1);
            if (onRefresh) onRefresh();
            setFeedback({
              type: 'success',
              message: 'Data e hora de chegada na base registradas com sucesso!'
            });
          }}
        />
      )}
    </div>
  );
};
