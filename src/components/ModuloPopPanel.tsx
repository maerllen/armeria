import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  User,
  Department,
  Unit,
  PopOperacional,
  PopTipo,
  PopCidadeItem,
  PopLocalPonto,
  PopHospedagem,
  PopAerodromo,
  PopAerodromoTipo,
  PopUnidadeApoio,
  PopDepartamentoApoio,
  PopAlvoEndereco,
  PopAlvoPessoa,
  PopAlvoGrauRisco,
  PopAlvoSituacao,
  PopAlvoMandadoTipo,
  PopAlvoGuia,
  PopDistanciaPonto,
  PopGeocodeCandidate,
  PopAlvoEquipe,
  PopAlvoEquipeOrigem,
  PopOrigemDemanda,
  PopTipoDemanda,
  PopEscoltaMaterialSubtipo,
  PopEquipeParticipante,
  PopViaturaItem,
  PopAeronaveItem,
  PopLocalEncerramento,
  PopLocalEncerramentoTipo,
  POP_LOCAL_ENCERRAMENTO_TIPOS,
  PopContatoLogistica,
  canOrgNodeHaveAircraft,
  canOrgNodeHaveCanil,
  isCatUnitName,
  isCocUnitName,
  formatCoeLabelForReports
} from '../types';
import { storage } from '../services/storage';
import {
  ESTADOS_BR,
  DEPARTAMENTOS_APOIO_OPERACAO,
  getCachedMunicipiosPorUF,
  fetchMunicipiosPorUF
} from '../data/estadosMunicipiosBR';
import { TopLayerAlert } from './TopLayerAlert';
import { PopMapPickerModal } from './PopMapPickerModal';
import { PopDesignarEquipeUnidadeModal } from './PopDesignarEquipeUnidadeModal';
import {
  buildPopNavigationUrl,
  generatePopQrDataUrl,
  printPopDocument,
  downloadPopPdf
} from '../utils/popPdfExport';
import {
  FileText,
  Plus,
  Search,
  MapPin,
  Clock,
  Calendar,
  Building2,
  Users,
  Car,
  Plane,
  Dog,
  Crosshair,
  Printer,
  Download,
  Edit,
  Trash2,
  Eye,
  CheckCircle2,
  X,
  ChevronDown,
  ChevronRight,
  Hotel,
  Hospital,
  Navigation,
  Upload,
  Copy,
  Shield,
  AlertTriangle,
  Sparkles,
  Archive,
  ExternalLink,
  Loader2,
  Star,
  QrCode,
  Flag,
  Map as MapIcon,
  Compass,
  Route,
  Phone,
  Lock
} from 'lucide-react';

export interface ModuloPopPanelProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  allUsers: User[];
  activeUnitId?: string;
  activeUnitName: string;
  activeDeptId?: string;
  activeDeptName: string;
  onClosePopToOperationReport?: (pop: PopOperacional) => void;
  onRefresh?: () => void;
  dataVersion?: number;
}

const MESES_PT = [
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

const MANDADO_PESSOA_OPCOES: Array<{ value: PopAlvoMandadoTipo; label: string }> = [
  { value: 'SEM_MANDADO_PRISAO', label: 'Sem Mandado de Prisão' },
  { value: 'COM_MANDADO_PRISAO', label: 'Com Mandado de Prisão' },
  { value: 'MANDADO_APREENSAO_MENOR', label: 'Mandado de Apreensão (Menor de Idade)' }
];

const resolvePessoaTipoMandado = (p: PopAlvoPessoa): PopAlvoMandadoTipo => {
  if (p.tipoMandado) return p.tipoMandado;
  const sit = String(p.situacao || '').toLowerCase();
  if (sit.includes('menor') || sit.includes('apreens')) return 'MANDADO_APREENSAO_MENOR';
  if (sit.includes('com prisão') || sit.includes('prisão sem busca')) return 'COM_MANDADO_PRISAO';
  return 'SEM_MANDADO_PRISAO';
};

const formatPessoaMandadoLabel = (p: PopAlvoPessoa): string => {
  const tipo = resolvePessoaTipoMandado(p);
  return MANDADO_PESSOA_OPCOES.find(o => o.value === tipo)?.label || 'Sem Mandado de Prisão';
};

const resolveAlvoPossuiMandadoBusca = (a: PopAlvoEndereco): boolean => {
  if (typeof a.possuiMandadoBusca === 'boolean') return a.possuiMandadoBusca;
  if (Array.isArray(a.pessoas) && a.pessoas.length > 0) {
    const allPrisaoSemBusca = a.pessoas.every(
      p => String(p.situacao || '').toLowerCase() === 'mandado de prisão sem busca'
    );
    return !allPrisaoSemBusca;
  }
  return true;
};

const buildLegacySituacao = (
  possuiMandadoBusca: boolean,
  tipoMandado: PopAlvoMandadoTipo
): PopAlvoSituacao => {
  if (tipoMandado === 'MANDADO_APREENSAO_MENOR') return 'Mandado de busca com apreensão de menor';
  if (tipoMandado === 'COM_MANDADO_PRISAO') {
    return possuiMandadoBusca ? 'Mandado de busca com prisão' : 'Mandado de prisão sem busca';
  }
  return 'Mandado de busca sem prisão';
};

const haversineKmClient = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
};

const estimateRoadDistance = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): { distanciaKm: number; tempoMin: number } => {
  const straight = haversineKmClient(lat1, lng1, lat2, lng2);
  const roadKm = Math.round(straight * 1.25 * 10) / 10;
  const tempoMin = Math.max(1, Math.round((roadKm / 45) * 60));
  return { distanciaKm: roadKm, tempoMin };
};

const cityKeyOf = (municipio?: string, uf?: string): string =>
  `${String(municipio || '').trim().toLowerCase()}|${String(uf || 'MG').trim().toUpperCase()}`;

const enrichAlvoDistances = (
  alvo: PopAlvoEndereco,
  briefingLat: number | null | undefined,
  briefingLng: number | null | undefined,
  hospitais: PopLocalPonto[],
  clinicasVeterinarias: PopLocalPonto[]
): PopAlvoEndereco => {
  if (alvo.lat == null || alvo.lng == null) {
    return {
      ...alvo,
      distanciaBriefingKm: null,
      tempoBriefingMin: null,
      distanciasHospitais: [],
      distanciasVeterinarias: []
    };
  }
  const aLat = Number(alvo.lat);
  const aLng = Number(alvo.lng);

  let distanciaBriefingKm: number | null = alvo.distanciaBriefingKm ?? null;
  let tempoBriefingMin: number | null = alvo.tempoBriefingMin ?? null;
  if (briefingLat != null && briefingLng != null) {
    const est = estimateRoadDistance(Number(briefingLat), Number(briefingLng), aLat, aLng);
    distanciaBriefingKm = est.distanciaKm;
    tempoBriefingMin = est.tempoMin;
  } else {
    distanciaBriefingKm = null;
    tempoBriefingMin = null;
  }

  const distanciasHospitais: PopDistanciaPonto[] = (hospitais || [])
    .filter(h => h.lat != null && h.lng != null)
    .map(h => {
      const est = estimateRoadDistance(aLat, aLng, Number(h.lat), Number(h.lng));
      return {
        id: h.id,
        nome: h.nome,
        cidade: h.cidade,
        uf: h.uf,
        distanciaKm: est.distanciaKm,
        tempoMin: est.tempoMin,
        source: 'estimate'
      };
    })
    .sort((x, y) => x.distanciaKm - y.distanciaKm);

  const distanciasVeterinarias: PopDistanciaPonto[] = (clinicasVeterinarias || [])
    .filter(v => v.lat != null && v.lng != null)
    .map(v => {
      const est = estimateRoadDistance(aLat, aLng, Number(v.lat), Number(v.lng));
      return {
        id: v.id,
        nome: v.nome,
        cidade: v.cidade,
        uf: v.uf,
        distanciaKm: est.distanciaKm,
        tempoMin: est.tempoMin,
        source: 'estimate'
      };
    })
    .sort((x, y) => x.distanciaKm - y.distanciaKm);

  return {
    ...alvo,
    distanciaBriefingKm,
    tempoBriefingMin,
    distanciasHospitais,
    distanciasVeterinarias
  };
};

const GRAUS_RISCO: PopAlvoGrauRisco[] = ['BAIXO', 'MEDIO', 'ALTO', 'EXTREMO'];

const ORIGENS_DEMANDA: PopOrigemDemanda[] = [
  'Ofício',
  'SEI',
  'CEPOLC',
  'Chefia',
  'Autoridades',
  'Outros'
];

const TIPOS_DEMANDA: PopTipoDemanda[] = [
  'Mandado de busca',
  'Cumprimento de mandado de prisão',
  'Operação presença',
  'Solenidade',
  'Escolta de autoridades',
  'Escolta de materiais'
];

const ESCOLTA_SUBTIPOS: PopEscoltaMaterialSubtipo[] = [
  'Destruição',
  'Transferência de cautela',
  'Distribuição em unidade'
];

const getNowBrasiliaYearMonth = (): { year: number; month: number; isoDate: string } => {
  try {
    const isoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
      new Date()
    );
    const [y, m] = isoDate.split('-').map(Number);
    return { year: y || new Date().getFullYear(), month: m || new Date().getMonth() + 1, isoDate };
  } catch {
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      isoDate: now.toISOString().slice(0, 10)
    };
  }
};

const formatDateBr = (iso?: string | null): string => {
  if (!iso) return '-';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatCpfInput = (raw: string): string => {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
};

const makeId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function resizeImageFileToDataUrl(file: File, maxDim = 960): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const QrNavPreview: React.FC<{
  lat?: number | null;
  lng?: number | null;
  address?: string;
  compact?: boolean;
}> = ({ lat, lng, address, compact }) => {
  const navUrl = useMemo(() => buildPopNavigationUrl(lat, lng, address), [lat, lng, address]);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    let active = true;
    generatePopQrDataUrl(navUrl).then(url => {
      if (active) setQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [navUrl]);

  return (
    <div className="flex flex-col items-center justify-center bg-white rounded-lg p-1.5 border border-slate-300 shrink-0">
      {qrUrl ? (
        <img
          src={qrUrl}
          alt="QR Code Navegação"
          className={compact ? 'w-14 h-14' : 'w-20 h-20'}
        />
      ) : (
        <QrCode className={compact ? 'w-10 h-10 text-slate-500' : 'w-14 h-14 text-slate-500'} />
      )}
      <a
        href={navUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-blue-700 hover:text-blue-900 underline"
      >
        <Navigation className="w-2.5 h-2.5" />
        <span>Navegar</span>
      </a>
    </div>
  );
};

interface PopFormState {
  tipoPop: PopTipo;
  isPadrao: boolean;
  tituloPop: string;
  popReferenciaId: string | null;
  popReferenciaCodigo: string;
  dataBriefing: string;
  horaBriefing: string;
  estadoBriefing: string;
  cidadeBriefing: string;
  enderecoBriefing: string;
  briefingLat: number | null;
  briefingLng: number | null;
  dataSaidaUnidade: string;
  horaSaidaUnidade: string;
  cidadeOperacaoDesconhecida: boolean;
  cidadesOperacao: PopCidadeItem[];
  departamentosOperacao: string[];
  cidadesPernoite: PopCidadeItem[];
  hospedagens: PopHospedagem[];
  hospitais: PopLocalPonto[];
  clinicasVeterinarias: PopLocalPonto[];
  aeroportosHeliportos: PopAerodromo[];
  preveApoio: boolean;
  apoioMesmoDepartamento: boolean;
  apoioOutrosDepartamentos: boolean;
  unidadesApoio: PopUnidadeApoio[];
  departamentosApoio: PopDepartamentoApoio[];
  alvos: PopAlvoEndereco[];
  origemDemanda: PopOrigemDemanda | '';
  origemDemandaDescricao: string;
  tiposDemanda: PopTipoDemanda[];
  escoltaMaterialSubtipo: PopEscoltaMaterialSubtipo | '';
  equipesUnidade: PopEquipeParticipante[];
  viaturas: PopViaturaItem[];
  aeronaves: PopAeronaveItem[];
  locaisEncerramento: PopLocalEncerramento[];
  contatoLogistica: PopContatoLogistica | null;
  informacoesComplementares: string;
  observacoes: string;
}

const createEmptyForm = (tipoPop: PopTipo, todayIso: string): PopFormState => ({
  tipoPop,
  isPadrao: false,
  tituloPop: '',
  popReferenciaId: null,
  popReferenciaCodigo: '',
  dataBriefing: todayIso,
  horaBriefing: '06:00',
  estadoBriefing: 'MG',
  cidadeBriefing: '',
  enderecoBriefing: '',
  briefingLat: null,
  briefingLng: null,
  dataSaidaUnidade: todayIso,
  horaSaidaUnidade: '05:00',
  cidadeOperacaoDesconhecida: false,
  cidadesOperacao: [],
  departamentosOperacao: [],
  cidadesPernoite: [],
  hospedagens: [],
  hospitais: [],
  clinicasVeterinarias: [],
  aeroportosHeliportos: [],
  preveApoio: false,
  apoioMesmoDepartamento: false,
  apoioOutrosDepartamentos: false,
  unidadesApoio: [],
  departamentosApoio: [],
  alvos: [],
  origemDemanda: '',
  origemDemandaDescricao: '',
  tiposDemanda: [],
  escoltaMaterialSubtipo: '',
  equipesUnidade: [],
  viaturas: [],
  aeronaves: [],
  locaisEncerramento: [],
  contatoLogistica: null,
  informacoesComplementares: '',
  observacoes: ''
});

const normalizePopTiposDemanda = (pop: PopOperacional): PopTipoDemanda[] => {
  if (Array.isArray(pop.tiposDemanda) && pop.tiposDemanda.length > 0) {
    return pop.tiposDemanda.filter((t): t is PopTipoDemanda =>
      TIPOS_DEMANDA.includes(t as PopTipoDemanda)
    );
  }
  const legacy = String(pop.tipoDemanda || '').trim();
  if (!legacy) return [];
  return legacy
    .split(',')
    .map(s => s.trim())
    .filter((t): t is PopTipoDemanda => TIPOS_DEMANDA.includes(t as PopTipoDemanda));
};

const popToFormState = (pop: PopOperacional): PopFormState => {
  const normalizedAlvos: PopAlvoEndereco[] = Array.isArray(pop.alvos)
    ? JSON.parse(JSON.stringify(pop.alvos)).map((a: PopAlvoEndereco) => ({
        ...a,
        possuiMandadoBusca: resolveAlvoPossuiMandadoBusca(a),
        guia: a.guia || null,
        pessoas: Array.isArray(a.pessoas)
          ? a.pessoas.map(p => ({
              ...p,
              tipoMandado: resolvePessoaTipoMandado(p)
            }))
          : []
      }))
    : [];

  return {
    tipoPop: pop.tipoPop,
    isPadrao: Boolean(pop.isPadrao),
    tituloPop: pop.tituloPop || '',
    popReferenciaId: pop.popReferenciaId || null,
    popReferenciaCodigo: pop.popReferenciaCodigo || '',
    dataBriefing: pop.dataBriefing || '',
    horaBriefing: pop.horaBriefing || '06:00',
    estadoBriefing: pop.estadoBriefing || 'MG',
    cidadeBriefing: pop.cidadeBriefing || '',
    enderecoBriefing: pop.enderecoBriefing || '',
    briefingLat: pop.briefingLat ?? null,
    briefingLng: pop.briefingLng ?? null,
    dataSaidaUnidade: pop.dataSaidaUnidade || '',
    horaSaidaUnidade: pop.horaSaidaUnidade || '05:00',
    cidadeOperacaoDesconhecida: Boolean(pop.cidadeOperacaoDesconhecida),
    cidadesOperacao: Array.isArray(pop.cidadesOperacao) ? [...pop.cidadesOperacao] : [],
    departamentosOperacao: Array.isArray(pop.departamentosOperacao) ? [...pop.departamentosOperacao] : [],
    cidadesPernoite: Array.isArray(pop.cidadesPernoite) ? [...pop.cidadesPernoite] : [],
    hospedagens: Array.isArray(pop.hospedagens) ? [...pop.hospedagens] : [],
    hospitais: Array.isArray(pop.hospitais) ? [...pop.hospitais] : [],
    clinicasVeterinarias: Array.isArray(pop.clinicasVeterinarias) ? [...pop.clinicasVeterinarias] : [],
    aeroportosHeliportos: Array.isArray(pop.aeroportosHeliportos) ? [...pop.aeroportosHeliportos] : [],
    preveApoio: Boolean(pop.preveApoio),
    apoioMesmoDepartamento: Boolean(pop.apoioMesmoDepartamento),
    apoioOutrosDepartamentos: Boolean(pop.apoioOutrosDepartamentos),
    unidadesApoio: Array.isArray(pop.unidadesApoio) ? [...pop.unidadesApoio] : [],
    departamentosApoio: Array.isArray(pop.departamentosApoio) ? [...pop.departamentosApoio] : [],
    alvos: normalizedAlvos,
    origemDemanda: (pop.origemDemanda as PopOrigemDemanda) || '',
    origemDemandaDescricao: pop.origemDemandaDescricao || '',
    tiposDemanda: normalizePopTiposDemanda(pop),
    escoltaMaterialSubtipo: (pop.escoltaMaterialSubtipo as PopEscoltaMaterialSubtipo) || '',
    equipesUnidade: Array.isArray(pop.equipesUnidade) ? JSON.parse(JSON.stringify(pop.equipesUnidade)) : [],
    viaturas: Array.isArray(pop.viaturas) ? [...pop.viaturas] : [],
    aeronaves: Array.isArray(pop.aeronaves) ? [...pop.aeronaves] : [],
    locaisEncerramento: Array.isArray(pop.locaisEncerramento)
      ? JSON.parse(JSON.stringify(pop.locaisEncerramento))
      : [],
    contatoLogistica: pop.contatoLogistica ? { ...pop.contatoLogistica } : null,
    informacoesComplementares: pop.informacoesComplementares || '',
    observacoes: pop.observacoes || ''
  };
};

export const ModuloPopPanel: React.FC<ModuloPopPanelProps> = ({
  currentUser,
  departments,
  units,
  allUsers,
  activeUnitId,
  activeUnitName,
  activeDeptId,
  activeDeptName,
  onClosePopToOperationReport,
  onRefresh,
  dataVersion = 0
}) => {
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isUnitManager =
    isGeral || effectiveRole === 'Administrador' || effectiveRole === 'Armeiro';

  const effectiveUnitId = activeUnitId || currentUser.unitId || '';
  const effectiveUnitObj = useMemo(
    () => units.find(u => u.id === effectiveUnitId) || null,
    [units, effectiveUnitId]
  );
  const effectiveDeptId = effectiveUnitObj?.departmentId || activeDeptId || currentUser.departmentId || '';
  const effectiveDeptObj = useMemo(
    () => departments.find(d => d.id === effectiveDeptId) || null,
    [departments, effectiveDeptId]
  );

  const unitHasAircraft = useMemo(
    () =>
      canOrgNodeHaveAircraft(effectiveUnitObj, effectiveDeptObj) ||
      isCatUnitName(activeUnitName) ||
      isCatUnitName(effectiveUnitObj?.sigla),
    [effectiveUnitObj, effectiveDeptObj, activeUnitName]
  );
  const unitHasCanil = useMemo(
    () =>
      canOrgNodeHaveCanil(effectiveUnitObj, effectiveDeptObj) ||
      isCocUnitName(activeUnitName) ||
      isCocUnitName(effectiveUnitObj?.sigla),
    [effectiveUnitObj, effectiveDeptObj, activeUnitName]
  );

  const nowBr = useMemo(() => getNowBrasiliaYearMonth(), []);

  const [pops, setPops] = useState<PopOperacional[]>([]);
  const [loadingPops, setLoadingPops] = useState(false);
  const [viewMode, setViewMode] = useState<'ATIVOS' | 'FORM' | 'HISTORICO'>('ATIVOS');
  const [historyTipoTab, setHistoryTipoTab] = useState<PopTipo>('GERENCIA');
  const [openMonthGroups, setOpenMonthGroups] = useState<Record<string, boolean>>({});
  const [openYearGroups, setOpenYearGroups] = useState<Record<string, boolean>>({});

  // Form & Modals
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [editingPop, setEditingPop] = useState<PopOperacional | null>(null);
  const [form, setForm] = useState<PopFormState>(() => createEmptyForm('GERENCIA', nowBr.isoDate));
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedbackState] = useState<{
    id: number;
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const setFeedback = (fb: { type: 'success' | 'error'; message: string } | null) => {
    setFeedbackState(fb ? { ...fb, id: Date.now() + Math.random() } : null);
  };

  const [viewingPop, setViewingPop] = useState<PopOperacional | null>(null);
  const [designatingPop, setDesignatingPop] = useState<PopOperacional | null>(null);
  const [confirmClosePop, setConfirmClosePop] = useState<PopOperacional | null>(null);
  const [confirmDeletePopId, setConfirmDeletePopId] = useState<string | null>(null);
  const [isClosingPop, setIsClosingPop] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);

  // Inherit modal / search states
  const [inheritSearchMode, setInheritSearchMode] = useState<'UNIDADE' | 'PADROES'>('UNIDADE');
  const [inheritSearchTerm, setInheritSearchTerm] = useState('');
  const [showInheritBox, setShowInheritBox] = useState(false);
  const [refLookupCode, setRefLookupCode] = useState('');
  const [refLookupBusy, setRefLookupBusy] = useState(false);

  // Cities & UF cache
  const [municipiosCache, setMunicipiosCache] = useState<Record<string, string[]>>(() => ({
    MG: getCachedMunicipiosPorUF('MG')
  }));
  const [newOpCityUf, setNewOpCityUf] = useState('MG');
  const [newOpCityName, setNewOpCityName] = useState('');
  const [newPernCityUf, setNewPernCityUf] = useState('MG');
  const [newPernCityName, setNewPernCityName] = useState('');
  const [deptOpSelect, setDeptOpSelect] = useState('');

  // Google Places live results (agrupados por cidade da operação)
  const [googleLodgingResults, setGoogleLodgingResults] = useState<PopHospedagem[]>([]);
  const [hospitalResultsByCity, setHospitalResultsByCity] = useState<Record<string, PopLocalPonto[]>>({});
  const [vetResultsByCity, setVetResultsByCity] = useState<Record<string, PopLocalPonto[]>>({});
  const [googleAirportResults, setGoogleAirportResults] = useState<PopAerodromo[]>([]);
  const [googleHeliportResults, setGoogleHeliportResults] = useState<PopAerodromo[]>([]);
  const [loadingGoogle, setLoadingGoogle] = useState<Record<string, boolean>>({});
  const [geocodingKey, setGeocodingKey] = useState<string | null>(null);
  const [addressCandidates, setAddressCandidates] = useState<Record<string, PopGeocodeCandidate[]>>({});
  const [mapPickerState, setMapPickerState] = useState<{
    kind: 'briefing' | 'alvo' | 'manual_lodging' | 'local_encerramento';
    alvoId?: string;
    localEncerramentoId?: string;
    title: string;
    initialAddress?: string;
    initialCity?: string;
    initialUf?: string;
    initialLat?: number | null;
    initialLng?: number | null;
  } | null>(null);
  const [logisticsSearchTerm, setLogisticsSearchTerm] = useState('');
  const [targetMemberSearch, setTargetMemberSearch] = useState<Record<string, string>>({});
  const [manualPointCity, setManualPointCity] = useState<{
    field: 'hospitais' | 'clinicasVeterinarias';
    municipio: string;
    uf: string;
  } | null>(null);
  const [manualPointNome, setManualPointNome] = useState('');
  const [manualPointEndereco, setManualPointEndereco] = useState('');
  const searchedCitiesRef = useRef<Set<string>>(new Set());
  const lastAutoLodgingCityRef = useRef<string>('');
  const [mapsQuota, setMapsQuota] = useState<{
    overallStatus: 'OK' | 'ALERTA' | 'BLOQUEADO';
    items: Array<{
      sku: string;
      label: string;
      unitLabel: string;
      used: number;
      safeLimit: number;
      remaining: number;
      percentUsed: number;
      status: 'OK' | 'ALERTA' | 'BLOQUEADO';
    }>;
  } | null>(null);

  const refreshMapsQuota = async () => {
    const res = await storage.getPopMapsQuota();
    if (res.success && res.overallStatus) {
      setMapsQuota({ overallStatus: res.overallStatus, items: res.items });
    }
  };

  useEffect(() => {
    if (viewMode === 'FORM') {
      refreshMapsQuota();
    }
  }, [viewMode]);

  // Manual Lodging inputs
  const [showManualLodging, setShowManualLodging] = useState(false);
  const [manualLodgingNome, setManualLodgingNome] = useState('');
  const [manualLodgingEndereco, setManualLodgingEndereco] = useState('');
  const [manualLodgingValor, setManualLodgingValor] = useState('');

  // Unit Teams, Viaturas, Aeronaves from storage
  const unitEquipes = useMemo(() => {
    return storage
      .getEquipesUnidade()
      .filter(eq => !effectiveUnitId || eq.unitId === effectiveUnitId);
  }, [effectiveUnitId, dataVersion]);

  const unitViaturas = useMemo(() => {
    return storage
      .getViaturas()
      .filter(v => !effectiveUnitId || v.unitId === effectiveUnitId);
  }, [effectiveUnitId, dataVersion]);

  const unitAeronaves = useMemo(() => {
    return storage
      .getAeronaves()
      .filter(a => !effectiveUnitId || a.unitId === effectiveUnitId);
  }, [effectiveUnitId, dataVersion]);

  const unitUsers = useMemo(() => {
    return allUsers
      .filter(u => !effectiveUnitId || u.unitId === effectiveUnitId)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, effectiveUnitId]);

  // Usuários do departamento vinculado à unidade do usuário (para seleção de Guia do Alvo)
  const departmentGuideUsers = useMemo(() => {
    const deptUnitIds = new Set(
      units.filter(u => u.departmentId === effectiveDeptId).map(u => u.id)
    );
    return allUsers
      .filter(u => {
        if (!effectiveDeptId) return true;
        if (u.departmentId === effectiveDeptId) return true;
        if (u.unitId && deptUnitIds.has(u.unitId)) return true;
        return false;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, units, effectiveDeptId]);

  const ensureUfLoaded = async (uf: string) => {
    const clean = uf.toUpperCase();
    if (municipiosCache[clean] && municipiosCache[clean].length > 30) return;
    const cached = getCachedMunicipiosPorUF(clean);
    if (cached.length > 0 && !municipiosCache[clean]) {
      setMunicipiosCache(prev => ({ ...prev, [clean]: cached }));
    }
    try {
      const list = await fetchMunicipiosPorUF(clean);
      if (list.length > 0) {
        setMunicipiosCache(prev => ({ ...prev, [clean]: list }));
      }
    } catch (_) {}
  };

  useEffect(() => {
    ensureUfLoaded(form.estadoBriefing || 'MG');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.estadoBriefing]);

  useEffect(() => {
    ensureUfLoaded(newOpCityUf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newOpCityUf]);

  useEffect(() => {
    ensureUfLoaded(newPernCityUf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newPernCityUf]);

  const loadPops = async () => {
    setLoadingPops(true);
    try {
      const res = await storage.listPops({
        unitId: effectiveUnitId,
        departmentId: effectiveDeptId,
        userId: currentUser.id,
        role: effectiveRole
      });
      if (res.success) {
        setPops(res.data);
      } else if (res.error) {
        setFeedback({ type: 'error', message: res.error });
      }
    } finally {
      setLoadingPops(false);
    }
  };

  useEffect(() => {
    loadPops();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveUnitId, currentUser.id, effectiveRole, dataVersion]);

  // Recalcula distâncias dos hotéis selecionados até o local do briefing (estimativa imediata + Routes API)
  const refreshLodgingDistances = async (
    hospedagens: PopHospedagem[],
    briefingLat: number | null,
    briefingLng: number | null
  ) => {
    if (briefingLat == null || briefingLng == null || hospedagens.length === 0) return;

    // 1. Atualização imediata via estimativa rodoviária (zero custo)
    setForm(prev => ({
      ...prev,
      hospedagens: prev.hospedagens.map(h => {
        if (h.lat == null || h.lng == null) return h;
        const est = estimateRoadDistance(Number(h.lat), Number(h.lng), briefingLat, briefingLng);
        return {
          ...h,
          distanciaBriefingKm: h.distanciaBriefingKm ?? est.distanciaKm,
          tempoBriefingMin: h.tempoBriefingMin ?? est.tempoMin
        };
      })
    }));

    const validOrigins = hospedagens
      .filter(h => h.lat != null && h.lng != null)
      .map(h => ({ id: h.id, lat: Number(h.lat), lng: Number(h.lng) }));
    if (validOrigins.length === 0) return;

    // 2. Refinamento via Routes API (com proteção de cota gratuita)
    const res = await storage.computeRouteDistancesForPop({
      destination: { lat: briefingLat, lng: briefingLng },
      origins: validOrigins
    });
    if (res.success && res.results.length > 0) {
      const map = new Map(res.results.map(r => [r.id, r]));
      setForm(prev => ({
        ...prev,
        hospedagens: prev.hospedagens.map(h => {
          const hit = map.get(h.id);
          return hit
            ? { ...h, distanciaBriefingKm: hit.distanciaKm, tempoBriefingMin: hit.tempoMin }
            : h;
        })
      }));
    }
  };

  // Recalcula distâncias operacionais dos alvos (Briefing -> Alvo, Alvo -> Hospitais, Alvo -> Clínicas Vet)
  const refreshTargetDistancesViaApi = async (
    alvos: PopAlvoEndereco[],
    briefingLat: number | null,
    briefingLng: number | null
  ) => {
    if (briefingLat == null || briefingLng == null || alvos.length === 0) return;
    const validTargets = alvos
      .filter(a => a.lat != null && a.lng != null)
      .map(a => ({ id: a.id, lat: Number(a.lat), lng: Number(a.lng) }));
    if (validTargets.length === 0) return;

    const res = await storage.computeRouteDistancesForPop({
      destination: { lat: briefingLat, lng: briefingLng },
      origins: validTargets
    });
    if (res.success && res.results.length > 0) {
      const map = new Map(res.results.map(r => [r.id, r]));
      setForm(prev => ({
        ...prev,
        alvos: prev.alvos.map(a => {
          const hit = map.get(a.id);
          return hit
            ? { ...a, distanciaBriefingKm: hit.distanciaKm, tempoBriefingMin: hit.tempoMin }
            : a;
        })
      }));
    }
  };

  // Mantém distâncias estimadas dos alvos e hospedagens sempre atualizadas localmente (sem custo de API)
  const enrichedFormAlvos = useMemo(() => {
    return form.alvos.map(a =>
      enrichAlvoDistances(a, form.briefingLat, form.briefingLng, form.hospitais, form.clinicasVeterinarias)
    );
  }, [form.alvos, form.briefingLat, form.briefingLng, form.hospitais, form.clinicasVeterinarias]);

  // Busca em segundo plano Google Places / OpenStreetMap por categoria e cidade
  const runGooglePlacesSearch = async (
    category: 'lodging' | 'hospital' | 'veterinary' | 'airport' | 'heliport',
    cidade: string,
    uf: string
  ) => {
    if (!cidade.trim()) return;
    const cKey = cityKeyOf(cidade, uf);
    const loadKey = `${category}:${cKey}`;
    setLoadingGoogle(prev => ({ ...prev, [category]: true, [loadKey]: true }));
    try {
      const res = await storage.searchGooglePlacesForPop({ category, cidade, uf });
      if (res.quota) {
        refreshMapsQuota();
      }
      if (!res.success && res.error) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      const normalizedPlaces = res.places.map(p => ({
        ...p,
        cidade: p.cidade || cidade,
        uf: p.uf || uf
      }));

      if (category === 'lodging') {
        let enriched = normalizedPlaces;
        if (form.briefingLat != null && form.briefingLng != null && enriched.length > 0) {
          enriched = enriched.map(p => {
            if (p.lat == null || p.lng == null) return p;
            const est = estimateRoadDistance(
              Number(p.lat),
              Number(p.lng),
              form.briefingLat!,
              form.briefingLng!
            );
            return { ...p, distanciaBriefingKm: est.distanciaKm, tempoBriefingMin: est.tempoMin };
          });
          const origins = enriched
            .filter(p => p.lat != null && p.lng != null)
            .map(p => ({ id: p.id, lat: Number(p.lat), lng: Number(p.lng) }));
          if (origins.length > 0) {
            const distRes = await storage.computeRouteDistancesForPop({
              destination: { lat: form.briefingLat, lng: form.briefingLng },
              origins
            });
            if (distRes.success) {
              const map = new Map(distRes.results.map(r => [r.id, r]));
              enriched = enriched.map(p => {
                const hit = map.get(p.id);
                return hit
                  ? { ...p, distanciaBriefingKm: hit.distanciaKm, tempoBriefingMin: hit.tempoMin }
                  : p;
              });
            }
          }
        }
        setGoogleLodgingResults(enriched);
      } else if (category === 'hospital') {
        setHospitalResultsByCity(prev => ({ ...prev, [cKey]: normalizedPlaces }));
      } else if (category === 'veterinary') {
        setVetResultsByCity(prev => ({ ...prev, [cKey]: normalizedPlaces }));
      } else if (category === 'airport') {
        setGoogleAirportResults(prev => {
          const map = new Map<string, PopAerodromo>(prev.map(x => [x.id, x]));
          for (const p of normalizedPlaces) {
            map.set(p.id, { ...p, tipo: 'AEROPORTO' as PopAerodromoTipo });
          }
          return Array.from(map.values());
        });
      } else if (category === 'heliport') {
        setGoogleHeliportResults(prev => {
          const map = new Map<string, PopAerodromo>(prev.map(x => [x.id, x]));
          for (const p of normalizedPlaces) {
            map.set(p.id, { ...p, tipo: 'HELIPORTO' as PopAerodromoTipo });
          }
          return Array.from(map.values());
        });
      }
    } finally {
      setLoadingGoogle(prev => ({ ...prev, [category]: false, [loadKey]: false }));
    }
  };

  // Dispara busca automática em segundo plano para TODAS as cidades da operação e pernoite
  // (pausada automaticamente quando a cota gratuita mensal estiver próxima do limite para evitar custos)
  useEffect(() => {
    if (viewMode !== 'FORM') return;
    if (form.cidadeOperacaoDesconhecida) return;

    const proStatus = mapsQuota?.items.find(i => i.sku === 'PLACES_PRO')?.status;
    const entStatus = mapsQuota?.items.find(i => i.sku === 'PLACES_ENTERPRISE')?.status;
    const allowAutoPro = proStatus !== 'ALERTA' && proStatus !== 'BLOQUEADO';
    const allowAutoEnt = entStatus !== 'ALERTA' && entStatus !== 'BLOQUEADO';

    for (const city of form.cidadesOperacao) {
      const searchSig = `${cityKeyOf(city.municipio, city.uf)}|${unitHasCanil}|${unitHasAircraft}`;
      if (!searchedCitiesRef.current.has(searchSig)) {
        searchedCitiesRef.current.add(searchSig);
        if (allowAutoPro) {
          runGooglePlacesSearch('hospital', city.municipio, city.uf);
          if (unitHasCanil) {
            runGooglePlacesSearch('veterinary', city.municipio, city.uf);
          }
          if (unitHasAircraft) {
            runGooglePlacesSearch('airport', city.municipio, city.uf);
            runGooglePlacesSearch('heliport', city.municipio, city.uf);
          }
        }
      }
    }

    const primaryPernCity = form.cidadesPernoite[0] || form.cidadesOperacao[0];
    if (primaryPernCity && allowAutoEnt) {
      const pernKey = cityKeyOf(primaryPernCity.municipio, primaryPernCity.uf);
      if (lastAutoLodgingCityRef.current !== pernKey) {
        lastAutoLodgingCityRef.current = pernKey;
        runGooglePlacesSearch('lodging', primaryPernCity.municipio, primaryPernCity.uf);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    form.cidadesOperacao,
    form.cidadesPernoite,
    form.cidadeOperacaoDesconhecida,
    unitHasCanil,
    unitHasAircraft,
    mapsQuota?.overallStatus
  ]);

  const applyBriefingLocation = async (
    lat: number,
    lng: number,
    formattedAddress: string,
    cidade?: string,
    uf?: string
  ) => {
    setForm(prev => {
      const updatedHospedagens = prev.hospedagens.map(h => {
        if (h.lat == null || h.lng == null) return h;
        const est = estimateRoadDistance(Number(h.lat), Number(h.lng), lat, lng);
        return { ...h, distanciaBriefingKm: est.distanciaKm, tempoBriefingMin: est.tempoMin };
      });
      const updatedAlvos = prev.alvos.map(a =>
        enrichAlvoDistances(a, lat, lng, prev.hospitais, prev.clinicasVeterinarias)
      );
      return {
        ...prev,
        enderecoBriefing: formattedAddress || prev.enderecoBriefing,
        cidadeBriefing: cidade || prev.cidadeBriefing,
        estadoBriefing: uf && uf.length === 2 ? uf.toUpperCase() : prev.estadoBriefing,
        briefingLat: Number(lat.toFixed(6)),
        briefingLng: Number(lng.toFixed(6)),
        hospedagens: updatedHospedagens,
        alvos: updatedAlvos
      };
    });
    setAddressCandidates(prev => {
      const next = { ...prev };
      delete next.briefing;
      return next;
    });
    await refreshLodgingDistances(form.hospedagens, lat, lng);
    await refreshTargetDistancesViaApi(form.alvos, lat, lng);
  };

  const handleGeocodeBriefing = async () => {
    const rawAddr = form.enderecoBriefing.trim();
    const rawCity = form.cidadeBriefing.trim();
    if (!rawAddr && !rawCity) {
      setFeedback({ type: 'error', message: 'Informe o endereço ou a cidade do briefing.' });
      return;
    }
    setGeocodingKey('briefing');
    try {
      const res = await storage.geocodeAddressForPop(rawAddr || rawCity, {
        cidade: rawCity,
        uf: form.estadoBriefing || 'MG',
        limit: 5
      });
      if (res.quota) refreshMapsQuota();
      if (!res.success || res.lat == null || res.lng == null) {
        setFeedback({
          type: 'error',
          message: res.error || 'Endereço não localizado. Use "Marcar no Mapa" para definir o ponto exato.'
        });
        return;
      }
      const candidates = res.candidates && res.candidates.length > 0 ? res.candidates : [];
      if (candidates.length > 1) {
        setAddressCandidates(prev => ({ ...prev, briefing: candidates }));
      }
      await applyBriefingLocation(
        res.lat,
        res.lng,
        res.formattedAddress || rawAddr,
        candidates[0]?.city || rawCity,
        candidates[0]?.state || form.estadoBriefing
      );
      setFeedback({
        type: 'success',
        message:
          candidates.length > 1
            ? 'Endereço localizado! Se desejar, escolha outro logradouro na lista abaixo ou ajuste no mapa.'
            : 'Endereço completo e coordenadas do briefing obtidos com sucesso!'
      });
    } finally {
      setGeocodingKey(null);
    }
  };

  const applyAlvoLocation = async (
    alvoId: string,
    lat: number,
    lng: number,
    formattedAddress: string,
    cidade?: string,
    uf?: string
  ) => {
    const cleanLat = Number(lat.toFixed(6));
    const cleanLng = Number(lng.toFixed(6));
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a => {
        if (a.id !== alvoId) return a;
        const updated: PopAlvoEndereco = {
          ...a,
          endereco: formattedAddress || a.endereco,
          cidade: cidade || a.cidade,
          uf: uf && uf.length === 2 ? uf.toUpperCase() : a.uf,
          lat: cleanLat,
          lng: cleanLng
        };
        return enrichAlvoDistances(
          updated,
          prev.briefingLat,
          prev.briefingLng,
          prev.hospitais,
          prev.clinicasVeterinarias
        );
      })
    }));
    setAddressCandidates(prev => {
      const next = { ...prev };
      delete next[alvoId];
      return next;
    });
    if (form.briefingLat != null && form.briefingLng != null) {
      await refreshTargetDistancesViaApi(
        [{ id: alvoId, lat: cleanLat, lng: cleanLng } as PopAlvoEndereco],
        form.briefingLat,
        form.briefingLng
      );
    }
  };

  const handleGeocodeAlvo = async (alvoId: string) => {
    const alvo = form.alvos.find(a => a.id === alvoId);
    if (!alvo?.endereco?.trim()) {
      setFeedback({ type: 'error', message: 'Informe o endereço do alvo antes de localizar.' });
      return;
    }
    setGeocodingKey(alvoId);
    try {
      const res = await storage.geocodeAddressForPop(alvo.endereco.trim(), {
        cidade: alvo.cidade || form.cidadesOperacao[0]?.municipio || '',
        uf: alvo.uf || form.cidadesOperacao[0]?.uf || 'MG',
        limit: 5
      });
      if (res.quota) refreshMapsQuota();
      if (!res.success || res.lat == null || res.lng == null) {
        setFeedback({
          type: 'error',
          message: res.error || 'Endereço do alvo não localizado. Use "Marcar no Mapa" para definir o ponto exato.'
        });
        return;
      }
      const candidates = res.candidates && res.candidates.length > 0 ? res.candidates : [];
      if (candidates.length > 1) {
        setAddressCandidates(prev => ({ ...prev, [alvoId]: candidates }));
      }
      await applyAlvoLocation(
        alvoId,
        res.lat,
        res.lng,
        res.formattedAddress || alvo.endereco,
        candidates[0]?.city || alvo.cidade,
        candidates[0]?.state || alvo.uf
      );
      setFeedback({
        type: 'success',
        message:
          candidates.length > 1
            ? 'Logradouro localizado! Confira as opções abaixo ou ajuste no mapa.'
            : 'Endereço completo, coordenadas e distâncias do alvo atualizados!'
      });
    } finally {
      setGeocodingKey(null);
    }
  };

  const handleMapPickerConfirm = async (result: {
    lat: number;
    lng: number;
    formattedAddress: string;
    cidade?: string;
    uf?: string;
  }) => {
    if (!mapPickerState) return;
    const state = mapPickerState;
    setMapPickerState(null);

    if (state.kind === 'briefing') {
      await applyBriefingLocation(
        result.lat,
        result.lng,
        result.formattedAddress,
        result.cidade,
        result.uf
      );
      setFeedback({ type: 'success', message: 'Local exato do briefing marcado no mapa!' });
    } else if (state.kind === 'alvo' && state.alvoId) {
      await applyAlvoLocation(
        state.alvoId,
        result.lat,
        result.lng,
        result.formattedAddress,
        result.cidade,
        result.uf
      );
      setFeedback({ type: 'success', message: 'Local exato do alvo marcado no mapa!' });
    } else if (state.kind === 'manual_lodging') {
      setManualLodgingEndereco(result.formattedAddress);
    } else if (state.kind === 'local_encerramento' && state.localEncerramentoId) {
      const cleanLat = Number(result.lat.toFixed(6));
      const cleanLng = Number(result.lng.toFixed(6));
      setForm(prev => ({
        ...prev,
        locaisEncerramento: prev.locaisEncerramento.map(loc =>
          loc.id === state.localEncerramentoId
            ? {
                ...loc,
                endereco: result.formattedAddress || loc.endereco,
                cidade: result.cidade || loc.cidade,
                uf: result.uf && result.uf.length === 2 ? result.uf.toUpperCase() : loc.uf,
                lat: cleanLat,
                lng: cleanLng
              }
            : loc
        )
      }));
      setFeedback({ type: 'success', message: 'Local de encerramento marcado no mapa!' });
    }
  };

  const addLocalEncerramento = () => {
    const defaultCity = form.cidadesOperacao[0]?.municipio || form.cidadeBriefing || '';
    const defaultUf = form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG';
    setForm(prev => ({
      ...prev,
      locaisEncerramento: [
        ...prev.locaisEncerramento,
        {
          id: makeId('enc'),
          nome: '',
          endereco: '',
          cidade: defaultCity,
          uf: defaultUf,
          lat: null,
          lng: null,
          tipoDescricao: 'Todos',
          observacao: ''
        }
      ]
    }));
  };

  const updateLocalEncerramento = (id: string, patch: Partial<PopLocalEncerramento>) => {
    setForm(prev => ({
      ...prev,
      locaisEncerramento: prev.locaisEncerramento.map(loc =>
        loc.id === id ? { ...loc, ...patch } : loc
      )
    }));
  };

  const removeLocalEncerramento = (id: string) => {
    setForm(prev => ({
      ...prev,
      locaisEncerramento: prev.locaisEncerramento.filter(loc => loc.id !== id)
    }));
  };

  const handleGeocodeLocalEncerramento = async (locId: string) => {
    const loc = form.locaisEncerramento.find(x => x.id === locId);
    const query = (loc?.endereco || loc?.nome || '').trim();
    if (!query) {
      setFeedback({ type: 'error', message: 'Informe o endereço ou nome do local de encerramento.' });
      return;
    }
    setGeocodingKey(`enc:${locId}`);
    try {
      const res = await storage.geocodeAddressForPop(query, {
        cidade: loc?.cidade || form.cidadesOperacao[0]?.municipio || form.cidadeBriefing || '',
        uf: loc?.uf || form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG',
        limit: 5
      });
      if (res.quota) refreshMapsQuota();
      if (!res.success || res.lat == null || res.lng == null) {
        setFeedback({
          type: 'error',
          message:
            res.error ||
            'Local de encerramento não localizado. Use "Marcar no Mapa" para definir o ponto exato.'
        });
        return;
      }
      const candidates = res.candidates && res.candidates.length > 0 ? res.candidates : [];
      if (candidates.length > 1) {
        setAddressCandidates(prev => ({ ...prev, [`enc:${locId}`]: candidates }));
      }
      updateLocalEncerramento(locId, {
        endereco: res.formattedAddress || loc?.endereco || query,
        cidade: candidates[0]?.city || loc?.cidade,
        uf: candidates[0]?.state || loc?.uf,
        lat: Number(res.lat.toFixed(6)),
        lng: Number(res.lng.toFixed(6))
      });
      setFeedback({ type: 'success', message: 'Endereço e coordenadas do local de encerramento obtidos!' });
    } finally {
      setGeocodingKey(null);
    }
  };

  const handleStartNewPop = (tipo: PopTipo) => {
    setEditingPop(null);
    setForm(createEmptyForm(tipo, nowBr.isoDate));
    setRefLookupCode('');
    setShowInheritBox(false);
    setGoogleLodgingResults([]);
    setHospitalResultsByCity({});
    setVetResultsByCity({});
    setGoogleAirportResults([]);
    setGoogleHeliportResults([]);
    setAddressCandidates({});
    searchedCitiesRef.current.clear();
    lastAutoLodgingCityRef.current = '';
    setShowTypePicker(false);
    setViewMode('FORM');
  };

  const handleEditPop = (pop: PopOperacional) => {
    setEditingPop(pop);
    setForm(popToFormState(pop));
    setRefLookupCode(pop.popReferenciaCodigo || '');
    setShowInheritBox(false);
    setAddressCandidates({});
    searchedCitiesRef.current.clear();
    lastAutoLodgingCityRef.current = '';
    setViewMode('FORM');
  };

  // Herdar POP de Gerência (copia tudo EXCETO alvos, datas e equipes — tudo editável)
  const handleInheritGerenciaPop = (source: PopOperacional) => {
    setForm(prev => ({
      ...prev,
      tituloPop: source.tituloPop ? `${source.tituloPop} (Herdado)` : prev.tituloPop,
      estadoBriefing: source.estadoBriefing || 'MG',
      cidadeBriefing: source.cidadeBriefing || '',
      enderecoBriefing: source.enderecoBriefing || '',
      briefingLat: source.briefingLat ?? null,
      briefingLng: source.briefingLng ?? null,
      horaBriefing: source.horaBriefing || prev.horaBriefing,
      cidadesOperacao: Array.isArray(source.cidadesOperacao) ? [...source.cidadesOperacao] : [],
      departamentosOperacao: Array.isArray(source.departamentosOperacao)
        ? [...source.departamentosOperacao]
        : [],
      cidadesPernoite: Array.isArray(source.cidadesPernoite) ? [...source.cidadesPernoite] : [],
      hospedagens: Array.isArray(source.hospedagens) ? [...source.hospedagens] : [],
      hospitais: Array.isArray(source.hospitais) ? [...source.hospitais] : [],
      clinicasVeterinarias: Array.isArray(source.clinicasVeterinarias)
        ? [...source.clinicasVeterinarias]
        : [],
      aeroportosHeliportos: Array.isArray(source.aeroportosHeliportos)
        ? [...source.aeroportosHeliportos]
        : [],
      preveApoio: Boolean(source.preveApoio),
      apoioMesmoDepartamento: Boolean(source.apoioMesmoDepartamento),
      apoioOutrosDepartamentos: Boolean(source.apoioOutrosDepartamentos),
      unidadesApoio: Array.isArray(source.unidadesApoio) ? [...source.unidadesApoio] : [],
      departamentosApoio: Array.isArray(source.departamentosApoio) ? [...source.departamentosApoio] : [],
      tiposDemanda: normalizePopTiposDemanda(source),
      escoltaMaterialSubtipo: (source.escoltaMaterialSubtipo as PopEscoltaMaterialSubtipo) || '',
      locaisEncerramento: Array.isArray(source.locaisEncerramento)
        ? JSON.parse(JSON.stringify(source.locaisEncerramento))
        : [],
      contatoLogistica: source.contatoLogistica ? { ...source.contatoLogistica } : prev.contatoLogistica,
      informacoesComplementares: source.informacoesComplementares || '',
      observacoes: source.observacoes || '',
      // NÃO herda alvos, datas nem equipes conforme requisito
      dataBriefing: nowBr.isoDate,
      dataSaidaUnidade: nowBr.isoDate,
      alvos: [],
      equipesUnidade: []
    }));
    setShowInheritBox(false);
    setFeedback({
      type: 'success',
      message: `Informações herdadas do POP ${source.codigoUnico || source.tituloPop || 'selecionado'} (exceto alvos, datas e equipes). Todos os campos permanecem editáveis.`
    });
  };

  const applyRefPopToApoioForm = (refPop: PopOperacional, fallbackCode?: string) => {
    const deptsSet = new Set<string>([
      ...(refPop.departamentosOperacao || []),
      ...(refPop.departamentoCriadorNome ? [formatCoeLabelForReports(refPop.departamentoCriadorNome)] : [])
    ]);
    const inheritedTipos = normalizePopTiposDemanda(refPop);
    const normActiveDeptName = String(activeDeptName || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();
    const inheritedAlvos: PopAlvoEndereco[] = Array.isArray(refPop.alvos)
      ? (JSON.parse(JSON.stringify(refPop.alvos)) as PopAlvoEndereco[]).map(alvo => ({
          ...alvo,
          equipes: (alvo.equipes || []).map(eq => {
            const normEqDept = String(eq.departmentName || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toUpperCase()
              .trim();
            const isOwnDeptExternal =
              eq.origem === 'EXTERNO' &&
              ((effectiveDeptId && eq.departmentId === effectiveDeptId) ||
                (normActiveDeptName && normEqDept && normEqDept === normActiveDeptName));
            if (isOwnDeptExternal) {
              return {
                ...eq,
                origem: 'DEPARTAMENTO',
                departmentId: effectiveDeptId || eq.departmentId || '',
                departmentName: activeDeptName || eq.departmentName || '',
                unitId: eq.unitId || '',
                unitName: eq.unitName || '',
                quantidadePoliciais: eq.quantidadePoliciais || 4,
                membros: Array.isArray(eq.membros) ? eq.membros : [],
                viaturas: Array.isArray(eq.viaturas) ? eq.viaturas : []
              };
            }
            return {
              ...eq,
              membros: Array.isArray(eq.membros) ? eq.membros : [],
              viaturas: Array.isArray(eq.viaturas) ? eq.viaturas : []
            };
          })
        }))
      : [];

    setForm(prev => ({
      ...prev,
      tipoPop: 'APOIO',
      popReferenciaId: refPop.id,
      popReferenciaCodigo: refPop.codigoUnico || fallbackCode || '',
      tituloPop: prev.tituloPop || refPop.tituloPop || '',
      dataBriefing: refPop.dataBriefing || prev.dataBriefing,
      horaBriefing: refPop.horaBriefing || prev.horaBriefing,
      estadoBriefing: refPop.estadoBriefing || prev.estadoBriefing,
      cidadeBriefing: refPop.cidadeBriefing || prev.cidadeBriefing,
      enderecoBriefing: refPop.enderecoBriefing || prev.enderecoBriefing,
      briefingLat: refPop.briefingLat ?? prev.briefingLat,
      briefingLng: refPop.briefingLng ?? prev.briefingLng,
      cidadeOperacaoDesconhecida:
        Boolean(refPop.cidadeOperacaoDesconhecida) || Boolean(refPop.cidadesOperacaoSigilosas),
      cidadesOperacao:
        Array.isArray(refPop.cidadesOperacao) && refPop.cidadesOperacao.length > 0
          ? [...refPop.cidadesOperacao]
          : prev.cidadesOperacao,
      departamentosOperacao: Array.from(deptsSet),
      cidadesPernoite:
        Array.isArray(refPop.cidadesPernoite) && refPop.cidadesPernoite.length > 0
          ? [...refPop.cidadesPernoite]
          : prev.cidadesPernoite,
      hospedagens:
        Array.isArray(refPop.hospedagens) && refPop.hospedagens.length > 0
          ? [...refPop.hospedagens]
          : prev.hospedagens,
      hospitais:
        Array.isArray(refPop.hospitais) && refPop.hospitais.length > 0
          ? [...refPop.hospitais]
          : prev.hospitais,
      clinicasVeterinarias:
        Array.isArray(refPop.clinicasVeterinarias) && refPop.clinicasVeterinarias.length > 0
          ? [...refPop.clinicasVeterinarias]
          : prev.clinicasVeterinarias,
      aeroportosHeliportos:
        Array.isArray(refPop.aeroportosHeliportos) && refPop.aeroportosHeliportos.length > 0
          ? [...refPop.aeroportosHeliportos]
          : prev.aeroportosHeliportos,
      tiposDemanda: inheritedTipos.length > 0 ? inheritedTipos : prev.tiposDemanda,
      escoltaMaterialSubtipo:
        (refPop.escoltaMaterialSubtipo as PopEscoltaMaterialSubtipo) || prev.escoltaMaterialSubtipo,
      alvos: inheritedAlvos,
      locaisEncerramento:
        Array.isArray(refPop.locaisEncerramento) && refPop.locaisEncerramento.length > 0
          ? JSON.parse(JSON.stringify(refPop.locaisEncerramento))
          : prev.locaisEncerramento,
      contatoLogistica: refPop.contatoLogistica
        ? { ...refPop.contatoLogistica }
        : prev.contatoLogistica,
      informacoesComplementares:
        refPop.informacoesComplementares || prev.informacoesComplementares
    }));
    return inheritedAlvos.length;
  };

  // Criar POP de Apoio diretamente a partir de um POP de Gerência visível ao departamento apoiador
  const handleStartApoioFromGerencia = async (gerenciaPop: PopOperacional) => {
    setEditingPop(null);
    setForm(createEmptyForm('APOIO', nowBr.isoDate));
    setRefLookupCode(gerenciaPop.codigoUnico || '');
    setShowInheritBox(false);
    setGoogleLodgingResults([]);
    setHospitalResultsByCity({});
    setVetResultsByCity({});
    setGoogleAirportResults([]);
    setGoogleHeliportResults([]);
    setAddressCandidates({});
    searchedCitiesRef.current.clear();
    lastAutoLodgingCityRef.current = '';
    setShowTypePicker(false);
    setViewMode('FORM');

    let sourcePop = gerenciaPop;
    if (gerenciaPop.codigoUnico) {
      setRefLookupBusy(true);
      try {
        const res = await storage.lookupPopByCodigo(gerenciaPop.codigoUnico, {
          unitId: effectiveUnitId,
          departmentId: effectiveDeptId,
          userId: currentUser.id,
          role: effectiveRole
        });
        if (res.success && res.pop) {
          sourcePop = res.pop;
        }
      } finally {
        setRefLookupBusy(false);
      }
    }

    const alvoCount = applyRefPopToApoioForm(sourcePop, gerenciaPop.codigoUnico || '');
    setFeedback({
      type: 'success',
      message: `POP de Apoio iniciado a partir de ${sourcePop.codigoUnico || 'POP de Gerência'} (${alvoCount} endereço(s) alvo). Selecione as unidades do seu departamento e a quantidade de policiais por alvo.`
    });
  };

  // Lookup POP de Gerência pelo código único para POP de Apoio
  const handleLookupRefPopForApoio = async () => {
    const clean = refLookupCode.trim().toUpperCase();
    if (!clean) {
      setFeedback({ type: 'error', message: 'Digite o código único do POP de referência.' });
      return;
    }
    setRefLookupBusy(true);
    try {
      const res = await storage.lookupPopByCodigo(clean, {
        unitId: effectiveUnitId,
        departmentId: effectiveDeptId,
        userId: currentUser.id,
        role: effectiveRole
      });
      if (!res.success || !res.pop) {
        setFeedback({ type: 'error', message: res.error || 'POP de referência não encontrado.' });
        return;
      }
      const refPop = res.pop;
      const count = applyRefPopToApoioForm(refPop, clean);
      setFeedback({
        type: 'success',
        message: `POP de referência ${refPop.codigoUnico} importado! ${
          res.viewerHasAircraft
            ? `Visão aérea ativa: ${count} alvo(s) carregado(s) com distâncias e tempo estimado de voo.`
            : `${count} alvo(s) pertinente(s) à sua unidade/departamento carregado(s). Defina as unidades participantes e a quantidade de policiais em cada alvo.`
        }`
      });
    } finally {
      setRefLookupBusy(false);
    }
  };

  // Helpers para manipular itens de listas no formulário
  const addOpCity = () => {
    const name = newOpCityName.trim();
    if (!name) return;
    setForm(prev => {
      if (prev.cidadesOperacao.some(c => c.uf === newOpCityUf && c.municipio.toLowerCase() === name.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        cidadeOperacaoDesconhecida: false,
        cidadesOperacao: [...prev.cidadesOperacao, { uf: newOpCityUf, municipio: name }]
      };
    });
    setNewOpCityName('');
  };

  const addPernoiteCity = () => {
    const name = newPernCityName.trim();
    if (!name) return;
    setForm(prev => {
      if (prev.cidadesPernoite.some(c => c.uf === newPernCityUf && c.municipio.toLowerCase() === name.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        cidadesPernoite: [...prev.cidadesPernoite, { uf: newPernCityUf, municipio: name }]
      };
    });
    runGooglePlacesSearch('lodging', name, newPernCityUf);
    setNewPernCityName('');
  };

  const toggleHospedagem = async (item: PopHospedagem) => {
    const exists = form.hospedagens.some(h => h.id === item.id);
    if (exists) {
      setForm(prev => ({ ...prev, hospedagens: prev.hospedagens.filter(h => h.id !== item.id) }));
      return;
    }
    const itemWithDist: PopHospedagem =
      form.briefingLat != null && form.briefingLng != null && item.lat != null && item.lng != null
        ? {
            ...item,
            ...(() => {
              const est = estimateRoadDistance(
                Number(item.lat),
                Number(item.lng),
                form.briefingLat!,
                form.briefingLng!
              );
              return {
                distanciaBriefingKm: item.distanciaBriefingKm ?? est.distanciaKm,
                tempoBriefingMin: item.tempoBriefingMin ?? est.tempoMin
              };
            })()
          }
        : item;
    const nextList = [...form.hospedagens, itemWithDist];
    setForm(prev => ({ ...prev, hospedagens: nextList }));
    if (form.briefingLat != null && form.briefingLng != null && item.lat != null && item.lng != null) {
      await refreshLodgingDistances(nextList, form.briefingLat, form.briefingLng);
    }
  };

  const handleAddManualLodging = async () => {
    if (!manualLodgingNome.trim() || !manualLodgingEndereco.trim()) {
      setFeedback({ type: 'error', message: 'Informe o nome e a localização exata da hospedagem.' });
      return;
    }
    let lat: number | null = null;
    let lng: number | null = null;
    let resolvedAddr = manualLodgingEndereco.trim();
    const geo = await storage.geocodeAddressForPop(resolvedAddr, {
      cidade: form.cidadesPernoite[0]?.municipio || form.cidadesOperacao[0]?.municipio || '',
      uf: form.cidadesPernoite[0]?.uf || form.cidadesOperacao[0]?.uf || 'MG',
      limit: 1
    });
    if (geo.success && geo.lat != null && geo.lng != null) {
      lat = geo.lat;
      lng = geo.lng;
      if (geo.formattedAddress) resolvedAddr = geo.formattedAddress;
    }
    const dist =
      lat != null && lng != null && form.briefingLat != null && form.briefingLng != null
        ? estimateRoadDistance(lat, lng, form.briefingLat, form.briefingLng)
        : null;
    const newItem: PopHospedagem = {
      id: makeId('hosp-manual'),
      nome: manualLodgingNome.trim(),
      endereco: resolvedAddr,
      lat,
      lng,
      distanciaBriefingKm: dist?.distanciaKm ?? null,
      tempoBriefingMin: dist?.tempoMin ?? null,
      precoInformado: manualLodgingValor.trim() || 'Não informado',
      manual: true
    };
    const nextList = [...form.hospedagens, newItem];
    setForm(prev => ({ ...prev, hospedagens: nextList }));
    if (form.briefingLat != null && form.briefingLng != null && lat != null && lng != null) {
      await refreshLodgingDistances(nextList, form.briefingLat, form.briefingLng);
    }
    setManualLodgingNome('');
    setManualLodgingEndereco('');
    setManualLodgingValor('');
    setShowManualLodging(false);
  };

  const handleAddManualPointForCity = async () => {
    if (!manualPointCity) return;
    if (!manualPointNome.trim() || !manualPointEndereco.trim()) {
      setFeedback({ type: 'error', message: 'Informe o nome e o endereço completo do local.' });
      return;
    }
    let lat: number | null = null;
    let lng: number | null = null;
    let formatted = manualPointEndereco.trim();
    const geo = await storage.geocodeAddressForPop(formatted, {
      cidade: manualPointCity.municipio,
      uf: manualPointCity.uf,
      limit: 1
    });
    if (geo.success && geo.lat != null && geo.lng != null) {
      lat = geo.lat;
      lng = geo.lng;
      if (geo.formattedAddress) formatted = geo.formattedAddress;
    }
    const newPoint: PopLocalPonto = {
      id: makeId(manualPointCity.field === 'hospitais' ? 'hosp-man' : 'vet-man'),
      nome: manualPointNome.trim(),
      endereco: formatted,
      cidade: manualPointCity.municipio,
      uf: manualPointCity.uf,
      lat,
      lng,
      manual: true
    };
    setForm(prev => ({
      ...prev,
      [manualPointCity.field]: [...prev[manualPointCity.field], newPoint]
    }));
    setManualPointNome('');
    setManualPointEndereco('');
    setManualPointCity(null);
  };

  const toggleLocalPonto = (
    field: 'hospitais' | 'clinicasVeterinarias',
    item: PopLocalPonto
  ) => {
    setForm(prev => {
      const list = prev[field];
      const exists = list.some(x => x.id === item.id);
      return {
        ...prev,
        [field]: exists ? list.filter(x => x.id !== item.id) : [...list, item]
      };
    });
  };

  const toggleAerodromo = (item: PopAerodromo) => {
    setForm(prev => {
      const exists = prev.aeroportosHeliportos.some(x => x.id === item.id);
      return {
        ...prev,
        aeroportosHeliportos: exists
          ? prev.aeroportosHeliportos.filter(x => x.id !== item.id)
          : [...prev.aeroportosHeliportos, item]
      };
    });
  };

  // Support Units toggle (somente para unidades do mesmo departamento do usuário)
  const toggleSupportUnit = (unit: Unit) => {
    const dept = departments.find(d => d.id === unit.departmentId);
    setForm(prev => {
      const exists = prev.unidadesApoio.some(u => u.unitId === unit.id);
      return {
        ...prev,
        unidadesApoio: exists
          ? prev.unidadesApoio.filter(u => u.unitId !== unit.id)
          : [
              ...prev.unidadesApoio,
              {
                departmentId: unit.departmentId,
                departmentName: dept?.name || '',
                unitId: unit.id,
                unitName: unit.name,
                unitSigla: unit.sigla || ''
              }
            ]
      };
    });
  };

  // External Departments toggle (somente o departamento, sem precisar informar unidade)
  const toggleExternalDepartmentSupport = (dept: Department) => {
    setForm(prev => {
      const exists = prev.departamentosApoio.some(d => d.departmentId === dept.id);
      return {
        ...prev,
        departamentosApoio: exists
          ? prev.departamentosApoio.filter(d => d.departmentId !== dept.id)
          : [
              ...prev.departamentosApoio,
              { departmentId: dept.id, departmentName: dept.name }
            ]
      };
    });
  };

  const toggleTipoDemanda = (tipo: PopTipoDemanda) => {
    setForm(prev => {
      const exists = prev.tiposDemanda.includes(tipo);
      const next = exists
        ? prev.tiposDemanda.filter(t => t !== tipo)
        : [...prev.tiposDemanda, tipo];
      return {
        ...prev,
        tiposDemanda: next,
        escoltaMaterialSubtipo: next.includes('Escolta de materiais')
          ? prev.escoltaMaterialSubtipo
          : ''
      };
    });
  };

  // Grupo de Alvos handlers
  const handleAddAlvoEndereco = () => {
    const newAlvo: PopAlvoEndereco = {
      id: makeId('alvo-end'),
      endereco: '',
      cidade: form.cidadesOperacao[0]?.municipio || form.cidadeBriefing || '',
      uf: form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG',
      lat: null,
      lng: null,
      possuiMandadoBusca: true,
      guia: null,
      fotosImovel: [],
      pessoas: [
        {
          id: makeId('alvo-pes'),
          nome: '',
          cpf: '',
          grauRisco: 'MEDIO',
          tipoMandado: 'SEM_MANDADO_PRISAO',
          situacao: 'Mandado de busca sem prisão',
          fotosAlvo: []
        }
      ],
      equipes: []
    };
    setForm(prev => ({ ...prev, alvos: [...prev.alvos, newAlvo] }));
  };

  const handleUploadPropertyPhotos = async (alvoId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const urls: string[] = [];
    for (const file of Array.from(files).slice(0, 6)) {
      try {
        urls.push(await resizeImageFileToDataUrl(file));
      } catch (_) {}
    }
    if (urls.length === 0) return;
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a =>
        a.id === alvoId ? { ...a, fotosImovel: [...a.fotosImovel, ...urls] } : a
      )
    }));
  };

  const handleUploadTargetPhotos = async (
    alvoId: string,
    pessoaId: string,
    files: FileList | null
  ) => {
    if (!files || files.length === 0) return;
    const urls: string[] = [];
    for (const file of Array.from(files).slice(0, 6)) {
      try {
        urls.push(await resizeImageFileToDataUrl(file));
      } catch (_) {}
    }
    if (urls.length === 0) return;
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a =>
        a.id === alvoId
          ? {
              ...a,
              pessoas: a.pessoas.map(p =>
                p.id === pessoaId ? { ...p, fotosAlvo: [...p.fotosAlvo, ...urls] } : p
              )
            }
          : a
      )
    }));
  };

  const handleAddPessoaToAlvo = (alvoId: string) => {
    const novaPessoa: PopAlvoPessoa = {
      id: makeId('alvo-pes'),
      nome: '',
      cpf: '',
      grauRisco: 'MEDIO',
      tipoMandado: 'SEM_MANDADO_PRISAO',
      situacao: 'Mandado de busca sem prisão',
      fotosAlvo: []
    };
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a =>
        a.id === alvoId ? { ...a, pessoas: [...a.pessoas, novaPessoa] } : a
      )
    }));
  };

  const handleAddEquipeToAlvo = (alvoId: string, origem: PopAlvoEquipeOrigem) => {
    const novaEq: PopAlvoEquipe = {
      id: makeId('alvo-eq'),
      origem,
      departmentId: origem === 'EXTERNO' ? '' : effectiveDeptId,
      departmentName: origem === 'EXTERNO' ? '' : activeDeptName,
      unitId: origem === 'UNIDADE' ? effectiveUnitId : '',
      unitName: origem === 'UNIDADE' ? activeUnitName : '',
      equipeNome: origem === 'UNIDADE' ? activeUnitName : '',
      membros: []
    };
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a =>
        a.id === alvoId ? { ...a, equipes: [...a.equipes, novaEq] } : a
      )
    }));
  };

  const handleAddMemberToAlvo = (alvoId: string, userId: string) => {
    const userObj = allUsers.find(u => u.id === userId);
    if (!userObj) return;
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a => {
        if (a.id !== alvoId) return a;
        // Evita duplicidade do mesmo policial em qualquer equipe do alvo
        const alreadyInAlvo = (a.equipes || []).some(eq =>
          (eq.membros || []).some(m => m.userId === userObj.id)
        );
        if (alreadyInAlvo) return a;

        const memberEntry = {
          userId: userObj.id,
          name: userObj.name,
          masp: userObj.masp || '',
          cargo: userObj.cargo || ''
        };

        // Reutiliza a primeira equipe UNIDADE (ou da própria unidade/departamento) existente no alvo
        const targetEqIdx = (a.equipes || []).findIndex(
          eq =>
            eq.origem === 'UNIDADE' ||
            (effectiveUnitId && eq.unitId === effectiveUnitId) ||
            (effectiveDeptId && eq.departmentId === effectiveDeptId && !eq.unitId)
        );
        if (targetEqIdx >= 0) {
          const updatedEquipes = [...a.equipes];
          const existingEq = updatedEquipes[targetEqIdx];
          updatedEquipes[targetEqIdx] = {
            ...existingEq,
            membros: [...(existingEq.membros || []), memberEntry]
          };
          return { ...a, equipes: updatedEquipes };
        }

        const newEq: PopAlvoEquipe = {
          id: makeId('alvo-eq'),
          origem: 'UNIDADE',
          departmentId: effectiveDeptId,
          departmentName: activeDeptName,
          unitId: effectiveUnitId,
          unitName: activeUnitName,
          equipeNome: activeUnitName || activeDeptName || 'Policiais Designados',
          membros: [memberEntry]
        };
        return { ...a, equipes: [...(a.equipes || []), newEq] };
      })
    }));
  };

  const handleRemoveMemberFromAlvo = (alvoId: string, equipeId: string, userId: string) => {
    setForm(prev => ({
      ...prev,
      alvos: prev.alvos.map(a => {
        if (a.id !== alvoId) return a;
        return {
          ...a,
          equipes: (a.equipes || []).map(eq =>
            eq.id === equipeId
              ? { ...eq, membros: (eq.membros || []).filter(m => m.userId !== userId) }
              : eq
          )
        };
      })
    }));
  };

  // Equipes & Viaturas da Unidade (Apoio & Gerência)
  const toggleUnitEquipeParticipante = (eqId: string) => {
    const found = unitEquipes.find(e => e.id === eqId);
    if (!found) return;
    setForm(prev => {
      const exists = prev.equipesUnidade.some(e => e.equipeUnidadeId === found.id);
      if (exists) {
        return {
          ...prev,
          equipesUnidade: prev.equipesUnidade.filter(e => e.equipeUnidadeId !== found.id)
        };
      }
      return {
        ...prev,
        equipesUnidade: [
          ...prev.equipesUnidade,
          {
            id: makeId('eq-part'),
            equipeUnidadeId: found.id,
            nome: found.nome,
            membros: (found.membros || []).map(m => ({
              userId: m.userId,
              name: m.userName,
              masp: m.userMasp,
              cargo: m.userCargo
            }))
          }
        ]
      };
    });
  };

  const handleAddCustomMemberToPop = (userId: string) => {
    const u = unitUsers.find(x => x.id === userId);
    if (!u) return;
    setForm(prev => {
      const customIdx = prev.equipesUnidade.findIndex(e => !e.equipeUnidadeId);
      if (customIdx >= 0) {
        const existing = prev.equipesUnidade[customIdx];
        if (existing.membros.some(m => m.userId === u.id)) return prev;
        const updated = [...prev.equipesUnidade];
        updated[customIdx] = {
          ...existing,
          membros: [...existing.membros, { userId: u.id, name: u.name, masp: u.masp, cargo: u.cargo }]
        };
        return { ...prev, equipesUnidade: updated };
      }
      return {
        ...prev,
        equipesUnidade: [
          ...prev.equipesUnidade,
          {
            id: makeId('eq-avulsa'),
            nome: 'Equipe Nominal',
            membros: [{ userId: u.id, name: u.name, masp: u.masp, cargo: u.cargo }]
          }
        ]
      };
    });
  };

  const toggleViatura = (v: { id: string; placa: string; descricao: string }) => {
    setForm(prev => {
      const exists = prev.viaturas.some(x => x.id === v.id);
      return {
        ...prev,
        viaturas: exists
          ? prev.viaturas.filter(x => x.id !== v.id)
          : [...prev.viaturas, { id: v.id, placa: v.placa, descricao: v.descricao }]
      };
    });
  };

  const toggleAeronave = (a: { id: string; tipo: string; prefixo: string; descricao: string }) => {
    setForm(prev => {
      const exists = prev.aeronaves.some(x => x.id === a.id);
      return {
        ...prev,
        aeronaves: exists
          ? prev.aeronaves.filter(x => x.id !== a.id)
          : [...prev.aeronaves, { id: a.id, tipo: a.tipo, prefixo: a.prefixo, descricao: a.descricao }]
      };
    });
  };

  const handleSavePop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUnitId) {
      setFeedback({ type: 'error', message: 'Selecione uma unidade válida antes de salvar o POP.' });
      return;
    }
    if (form.tipoPop === 'GERENCIA' && !form.dataBriefing) {
      setFeedback({ type: 'error', message: 'Informe a data do briefing.' });
      return;
    }
    if (form.tipoPop === 'APOIO' && !form.dataSaidaUnidade) {
      setFeedback({ type: 'error', message: 'Informe a data de saída da unidade.' });
      return;
    }
    if (form.tipoPop === 'APOIO' && form.origemDemanda && !form.origemDemandaDescricao.trim()) {
      setFeedback({
        type: 'error',
        message: `Informe a descrição da origem da demanda (${form.origemDemanda}).`
      });
      return;
    }
    if (
      form.tiposDemanda.includes('Escolta de materiais') &&
      !form.escoltaMaterialSubtipo
    ) {
      setFeedback({
        type: 'error',
        message: 'Informe a finalidade da Escolta de Materiais (Destruição, Transferência de cautela ou Distribuição em unidade).'
      });
      return;
    }

    setIsSaving(true);
    try {
      // Mescla departamentos externos selecionados (sem unidade) + departamentos das unidades do próprio depto
      const deptMap = new Map<string, PopDepartamentoApoio>();
      for (const d of form.departamentosApoio) {
        if (d.departmentId) deptMap.set(d.departmentId, d);
      }
      for (const u of form.unidadesApoio) {
        if (u.departmentId && !deptMap.has(u.departmentId)) {
          deptMap.set(u.departmentId, {
            departmentId: u.departmentId,
            departmentName: u.departmentName
          });
        }
      }
      const departamentosApoio = Array.from(deptMap.values());

      // Garante que todas as distâncias operacionais e campos de mandado sejam salvos atualizados
      const preparedHospedagens = form.hospedagens.map(h => {
        if (
          h.distanciaBriefingKm == null &&
          h.lat != null &&
          h.lng != null &&
          form.briefingLat != null &&
          form.briefingLng != null
        ) {
          const est = estimateRoadDistance(
            Number(h.lat),
            Number(h.lng),
            form.briefingLat,
            form.briefingLng
          );
          return { ...h, distanciaBriefingKm: est.distanciaKm, tempoBriefingMin: est.tempoMin };
        }
        return h;
      });

      const preparedAlvos = enrichedFormAlvos.map(a => {
        const possuiBusca = resolveAlvoPossuiMandadoBusca(a);
        return {
          ...a,
          possuiMandadoBusca: possuiBusca,
          pessoas: (a.pessoas || []).map(p => {
            const tm = resolvePessoaTipoMandado(p);
            return {
              ...p,
              tipoMandado: tm,
              situacao: buildLegacySituacao(possuiBusca, tm)
            };
          }),
          equipes: (a.equipes || []).map(eq =>
            eq.origem === 'EXTERNO' ? { ...eq, unitId: '', unitName: '' } : eq
          )
        };
      });

      const res = await storage.savePop(
        {
          ...form,
          hospedagens: preparedHospedagens,
          alvos: preparedAlvos,
          tipoDemanda: form.tiposDemanda.join(', '),
          tiposDemanda: form.tiposDemanda,
          departamentosApoio,
          unidadeCriadoraId: editingPop?.unidadeCriadoraId || effectiveUnitId,
          unidadeCriadoraNome: editingPop?.unidadeCriadoraNome || activeUnitName,
          departamentoCriadorId: editingPop?.departamentoCriadorId || effectiveDeptId,
          departamentoCriadorNome: editingPop?.departamentoCriadorNome || activeDeptName,
          criadorId: editingPop?.criadorId || currentUser.id,
          criadorNome: editingPop?.criadorNome || currentUser.name,
          criadorMasp: editingPop?.criadorMasp || currentUser.masp || '',
          criadorCargo: editingPop?.criadorCargo || currentUser.cargo || ''
        },
        editingPop?.id || null
      );

      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao salvar POP.' });
        return;
      }

      await loadPops();
      if (onRefresh) onRefresh();
      setEditingPop(null);
      setViewMode('ATIVOS');
      setFeedback({
        type: 'success',
        message: editingPop
          ? `POP ${res.data.codigoUnico || ''} atualizado com sucesso!`
          : res.data.codigoUnico
          ? `POP de Gerência salvo com sucesso! Código Único gerado: ${res.data.codigoUnico}`
          : 'POP de Apoio salvo com sucesso!'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmClosePop = async () => {
    if (!confirmClosePop) return;
    setIsClosingPop(true);
    try {
      const res = await storage.encerrarPop(confirmClosePop.id);
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao encerrar POP.' });
        return;
      }
      const closedPop = res.data;
      setConfirmClosePop(null);
      await loadPops();
      if (onRefresh) onRefresh();
      if (onClosePopToOperationReport) {
        onClosePopToOperationReport(closedPop);
      } else {
        setFeedback({
          type: 'success',
          message: closedPop.parentGerenciaClosed
            ? `POP ${closedPop.codigoUnico || ''} encerrado com sucesso! Todos os POPs de Apoio foram concluídos e o POP de Gerência vinculado também foi encerrado automaticamente.`
            : `POP ${closedPop.codigoUnico || ''} encerrado com sucesso.`
        });
      }
    } finally {
      setIsClosingPop(false);
    }
  };

  const handleDeletePop = async (id: string) => {
    const res = await storage.deletePop(id);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Erro ao excluir POP.' });
      return;
    }
    setConfirmDeletePopId(null);
    await loadPops();
    setFeedback({ type: 'success', message: 'POP excluído com sucesso.' });
  };

  const handleDownloadPdf = async (pop: PopOperacional) => {
    setExportingPdfId(pop.id);
    try {
      await downloadPopPdf(pop, { isAircraftView: unitHasAircraft });
    } finally {
      setExportingPdfId(null);
    }
  };

  // Listas derivadas: Ativos vs Histórico (com arquivamento automático mensal e anual)
  const activePops = useMemo(() => {
    return pops.filter(p => p.status === 'ABERTO');
  }, [pops]);

  const inheritablePops = useMemo(() => {
    const q = inheritSearchTerm.trim().toLowerCase();
    return pops.filter(p => {
      if (p.tipoPop !== 'GERENCIA') return false;
      if (inheritSearchMode === 'PADROES' && !p.isPadrao) return false;
      if (inheritSearchMode === 'UNIDADE' && p.unidadeCriadoraId !== effectiveUnitId) return false;
      if (q) {
        const hay = `${p.codigoUnico || ''} ${p.tituloPop || ''} ${p.cidadeBriefing || ''} ${(p.cidadesOperacao || [])
          .map(c => c.municipio)
          .join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [pops, inheritSearchMode, inheritSearchTerm, effectiveUnitId]);

  const historyPopsForUser = useMemo(() => {
    return pops.filter(p => {
      if (p.tipoPop !== historyTipoTab) return false;
      if (isGeral || isUnitManager) return true;
      if (p.criadorId === currentUser.id) return true;
      const inUnitTeams = (p.equipesUnidade || []).some(eq =>
        (eq.membros || []).some(m => m.userId === currentUser.id)
      );
      const inTargetTeams = (p.alvos || []).some(
        a =>
          a.guia?.userId === currentUser.id ||
          (a.equipes || []).some(eq => (eq.membros || []).some(m => m.userId === currentUser.id))
      );
      const isLogisticsContact = p.contatoLogistica?.userId === currentUser.id;
      return inUnitTeams || inTargetTeams || isLogisticsContact;
    });
  }, [pops, historyTipoTab, isGeral, isUnitManager, currentUser.id]);

  // Separação automática por Ano Atual (Mês Atual aberto + Meses Anteriores recolhidos) e Anos Anteriores recolhidos
  const historyBuckets = useMemo(() => {
    const currentMonthItems: PopOperacional[] = [];
    const currentYearPastMonths = new Map<number, PopOperacional[]>();
    const pastYearsMap = new Map<number, Map<number, PopOperacional[]>>();

    for (const p of historyPopsForUser) {
      const ano = Number(p.anoReferencia || nowBr.year);
      const mes = Number(p.mesReferencia || nowBr.month);

      if (ano === nowBr.year) {
        if (mes >= nowBr.month) {
          currentMonthItems.push(p);
        } else {
          const list = currentYearPastMonths.get(mes) || [];
          list.push(p);
          currentYearPastMonths.set(mes, list);
        }
      } else {
        const ym = pastYearsMap.get(ano) || new Map<number, PopOperacional[]>();
        const list = ym.get(mes) || [];
        list.push(p);
        ym.set(mes, list);
        pastYearsMap.set(ano, ym);
      }
    }

    return {
      currentMonthItems,
      currentYearPastMonths: Array.from(currentYearPastMonths.entries()).sort((a, b) => b[0] - a[0]),
      pastYears: Array.from(pastYearsMap.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([year, mMap]) => ({
          year,
          total: Array.from(mMap.values()).reduce((acc, arr) => acc + arr.length, 0),
          months: Array.from(mMap.entries()).sort((a, b) => b[0] - a[0])
        }))
    };
  }, [historyPopsForUser, nowBr.year, nowBr.month]);

  const sameDeptOtherUnits = useMemo(
    () =>
      units
        .filter(u => u.departmentId === effectiveDeptId && u.id !== effectiveUnitId)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [units, effectiveDeptId, effectiveUnitId]
  );

  const sameDeptAllUnits = useMemo(
    () =>
      units
        .filter(u => u.departmentId === effectiveDeptId)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [units, effectiveDeptId]
  );

  const isSupportLockedRef =
    form.tipoPop === 'APOIO' && Boolean(form.popReferenciaId || form.popReferenciaCodigo);

  const otherDepartments = useMemo(
    () =>
      departments
        .filter(d => d.id !== effectiveDeptId)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [departments, effectiveDeptId]
  );

  const allDeptOptionsForOperation = useMemo(() => {
    const set = new Set<string>(DEPARTAMENTOS_APOIO_OPERACAO);
    for (const d of departments) {
      if (d.name) set.add(formatCoeLabelForReports(d.name));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [departments]);

  const renderPopCard = (pop: PopOperacional, showCloseAction: boolean) => {
    const canEdit =
      typeof pop.viewerCanEditFull === 'boolean'
        ? pop.viewerCanEditFull
        : pop.status === 'ABERTO' && (pop.unidadeCriadoraId === effectiveUnitId || isGeral);
    const canCreateApoio = Boolean(pop.viewerCanCreateApoio) && pop.status === 'ABERTO';
    const canDesignateUnitTeam = Boolean(pop.viewerCanDesignateUnitTeam) && pop.status === 'ABERTO';
    const canClose =
      typeof pop.viewerCanClosePop === 'boolean'
        ? pop.viewerCanClosePop
        : pop.status === 'ABERTO' && (pop.unidadeCriadoraId === effectiveUnitId || isGeral);
    const isEmbargoed = Boolean(pop.alvosSigilosos || pop.cidadesOperacaoSigilosas);
    const cidadesLabel = isEmbargoed
      ? `Briefing: ${pop.cidadeBriefing || '-'}/${pop.estadoBriefing || 'MG'} • Destino sigiloso`
      : pop.cidadeOperacaoDesconhecida
      ? 'Cidade sigilosa / não informada'
      : (pop.cidadesOperacao || []).map(c => `${c.municipio}/${c.uf}`).join(', ') ||
        (pop.cidadeBriefing ? `${pop.cidadeBriefing}/${pop.estadoBriefing || 'MG'}` : '-');

    return (
      <div
        key={pop.id}
        className="bg-slate-950/80 border border-slate-800 hover:border-amber-500/40 rounded-xl p-4 transition space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                  pop.tipoPop === 'GERENCIA'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                }`}
              >
                {pop.tipoPop === 'GERENCIA' ? 'POP de Gerência' : 'POP de Apoio'}
              </span>
              {pop.codigoUnico && (
                <span className="px-2.5 py-0.5 rounded-md bg-slate-900 border border-amber-400/50 text-amber-300 font-mono text-xs font-black">
                  {pop.codigoUnico}
                </span>
              )}
              {pop.popReferenciaCodigo && (
                <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-cyan-500/40 text-cyan-300 font-mono text-[10px] font-bold">
                  Ref.: {pop.popReferenciaCodigo}
                </span>
              )}
              {pop.isPadrao && (
                <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[10px] font-bold uppercase">
                  Padrão
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  pop.status === 'ABERTO'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {pop.status === 'ABERTO' ? 'Em Aberto' : 'Encerrado'}
              </span>
              {pop.alvosSigilosos && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Sigilo ativo (libera 30 min após briefing)</span>
                </span>
              )}
              {pop.tipoPop === 'GERENCIA' && pop.status === 'ABERTO' && (pop.apoiosAbertosCount || 0) > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                  Aguardando {pop.apoiosAbertosCount} POP(s) de Apoio
                </span>
              )}
              {pop.tipoPop === 'GERENCIA' && pop.status === 'ABERTO' && pop.operacaoConcluida && (
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold">
                  Operação Gerência Concluída
                </span>
              )}
            </div>

            <div className="text-sm font-bold text-slate-100 truncate">
              {pop.tituloPop || `Operação — ${cidadesLabel}`}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                Briefing: {formatDateBr(pop.dataBriefing)} {pop.horaBriefing || ''}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                {cidadesLabel}
              </span>
              <span className="inline-flex items-center gap-1">
                <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                {pop.alvos?.length || 0} endereço(s) alvo
              </span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                {formatCoeLabelForReports(pop.unidadeCriadoraNome)}
              </span>
              {pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone) && (
                <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                  <Phone className="w-3.5 h-3.5 text-sky-400" />
                  Logística: {pop.contatoLogistica.cargo ? `${pop.contatoLogistica.cargo} ` : ''}
                  {pop.contatoLogistica.name}
                  {pop.contatoLogistica.telefone ? ` • ${pop.contatoLogistica.telefone}` : ''}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewingPop(pop)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Abrir</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => handleEditPop(pop)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold inline-flex items-center gap-1"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            )}
            {canCreateApoio && (
              <button
                type="button"
                onClick={() => handleStartApoioFromGerencia(pop)}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 shadow"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Criar POP de Apoio</span>
              </button>
            )}
            {canDesignateUnitTeam && (
              <button
                type="button"
                onClick={() => setDesignatingPop(pop)}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 shadow"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Designar Equipe e Viatura</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => printPopDocument(pop, { isAircraftView: unitHasAircraft })}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              disabled={exportingPdfId === pop.id}
              onClick={() => handleDownloadPdf(pop)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
            >
              {exportingPdfId === pop.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>PDF</span>
            </button>
            {showCloseAction && pop.status === 'ABERTO' && canClose && (
              <button
                type="button"
                onClick={() => setConfirmClosePop(pop)}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 shadow"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Encerrar POP</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setConfirmDeletePopId(pop.id)}
                className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30"
                title="Excluir POP"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {confirmDeletePopId === pop.id && (
          <div className="bg-red-950/50 border border-red-500/40 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-red-200 font-semibold">
              Confirmar exclusão definitiva deste POP em aberto?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePopId(null)}
                className="px-3 py-1 rounded-lg bg-slate-800 text-slate-200 font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeletePop(pop.id)}
                className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold"
              >
                Excluir POP
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <TopLayerAlert
          key={feedback.id}
          type={feedback.type}
          message={feedback.message}
          autoHideMs={4000}
          onClose={() => setFeedback(null)}
        />
      )}

      {/* Header & Sub-navigation */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-100">
                POP — Planejamento Operacional Policial
              </h2>
              {unitHasCanil && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                  <Dog className="w-3 h-3" /> Suporte K9 / Clínicas Vet
                </span>
              )}
              {unitHasAircraft && (
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold inline-flex items-center gap-1">
                  <Plane className="w-3 h-3" /> Apoio Aéreo / Aeródromos & Heliportos
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Unidade: <strong className="text-slate-200">{formatCoeLabelForReports(activeUnitName)}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('ATIVOS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 ${
              viewMode === 'ATIVOS'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>POPs Ativos ({activePops.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('HISTORICO')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 ${
              viewMode === 'HISTORICO'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Archive className="w-4 h-4" />
            <span>Histórico de POPs</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTypePicker(true)}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Novo POP</span>
          </button>
        </div>
      </div>

      {/* Modal de Escolha: POP de Gerência vs POP de Apoio */}
      {showTypePicker && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-100">
                Qual tipo de POP deseja elaborar?
              </h3>
              <button
                type="button"
                onClick={() => setShowTypePicker(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => handleStartNewPop('GERENCIA')}
                className="text-left p-4 rounded-xl bg-slate-950 border border-amber-500/40 hover:border-amber-400 hover:bg-amber-500/10 transition space-y-2"
              >
                <div className="inline-flex p-2 rounded-lg bg-amber-500/20 text-amber-300">
                  <Shield className="w-5 h-5" />
                </div>
                <div className="text-sm font-extrabold text-amber-300">POP de Gerência</div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Gera Código Único (ANO-NNNNNN-XXXXX), permite herdar POP da unidade ou Padrão, cadastrar Grupo de Alvos, hospedagens, equipes e unidades apoiadoras.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleStartNewPop('APOIO')}
                className="text-left p-4 rounded-xl bg-slate-950 border border-cyan-500/40 hover:border-cyan-400 hover:bg-cyan-500/10 transition space-y-2"
              >
                <div className="inline-flex p-2 rounded-lg bg-cyan-500/20 text-cyan-300">
                  <Users className="w-5 h-5" />
                </div>
                <div className="text-sm font-extrabold text-cyan-300">POP de Apoio</div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Importa informações via Código Único de um POP de Gerência vinculado à unidade (ou preenchimento próprio), com busca automática de hospitais, hotéis, clínicas vet e aeródromos.
                </p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 1: POPs EM ABERTO (ATIVOS)                                   */}
      {/* ================================================================= */}
      {viewMode === 'ATIVOS' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-slate-100 uppercase tracking-wide">
                POPs Ativos / Em Aberto ({activePops.length})
              </h3>
              <p className="text-xs text-slate-400">
                Permanecem editáveis até o encerramento. Ao clicar em “Encerrar POP”, os dados são herdados automaticamente no Relatório de Operações.
              </p>
            </div>
          </div>

          {loadingPops ? (
            <div className="py-10 text-center text-xs text-slate-400 inline-flex items-center justify-center gap-2 w-full">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Carregando POPs...</span>
            </div>
          ) : activePops.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-800 rounded-xl space-y-3">
              <p className="text-xs text-slate-400">
                Nenhum POP em aberto para esta unidade no momento.
              </p>
              <button
                type="button"
                onClick={() => setShowTypePicker(true)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Criar Novo POP</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {activePops.map(pop => renderPopCard(pop, true))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: FORMULÁRIO DE CRIAÇÃO / EDIÇÃO DE POP                     */}
      {/* ================================================================= */}
      {viewMode === 'FORM' && (
        <form onSubmit={handleSavePop} className="space-y-5">
          {/* Topo do formulário */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-black uppercase ${
                    form.tipoPop === 'GERENCIA'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-cyan-500 text-slate-950'
                  }`}
                >
                  {form.tipoPop === 'GERENCIA' ? 'POP de Gerência' : 'POP de Apoio'}
                </span>
                {editingPop?.codigoUnico && (
                  <span className="font-mono text-sm font-black text-amber-300">
                    {editingPop.codigoUnico}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {editingPop
                  ? 'Editando POP em aberto.'
                  : form.tipoPop === 'GERENCIA'
                  ? 'Ao salvar, será gerado automaticamente um Código Único irrepetível (ANO-NNNNNN-XXXXX).'
                  : 'Informe o código único do POP de Gerência de referência ou preencha os dados manualmente.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {form.tipoPop === 'GERENCIA' && !editingPop && (
                <button
                  type="button"
                  onClick={() => setShowInheritBox(v => !v)}
                  className="px-3.5 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/40 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-4 h-4" />
                  <span>Herdar POP</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingPop(null);
                  setViewMode('ATIVOS');
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
              >
                Voltar
              </button>
            </div>
          </div>

          {mapsQuota && mapsQuota.overallStatus !== 'OK' && (
            <div
              className={`rounded-2xl p-3.5 border text-xs flex items-start gap-2.5 ${
                mapsQuota.overallStatus === 'BLOQUEADO'
                  ? 'bg-red-950/30 border-red-500/40 text-red-200'
                  : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  {mapsQuota.overallStatus === 'BLOQUEADO'
                    ? 'Proteção anti-custos do Google Maps ativa neste mês'
                    : 'Uso da franquia gratuita do Google Maps próximo do limite mensal'}
                </div>
                <p className="text-[11px] opacity-90">
                  {mapsQuota.overallStatus === 'BLOQUEADO'
                    ? 'Um ou mais serviços atingiram o limite gratuito de segurança e foram pausados para impedir cobranças. Você pode continuar preenchendo hospedagens e endereços manualmente — os QR Codes, links "Navegar" e estimativas de distância continuam funcionando sem custos.'
                    : 'As buscas automáticas em segundo plano foram pausadas para economizar a franquia gratuita. Utilize os botões de busca apenas quando necessário ou cadastre manualmente.'}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {mapsQuota.items
                    .filter(i => i.status !== 'OK')
                    .map(i => (
                      <span
                        key={i.sku}
                        className="px-2 py-0.5 rounded bg-slate-950/70 border border-slate-700 font-mono text-[10px]"
                      >
                        {i.label}: {i.used}/{i.safeLimit} {i.unitLabel} ({i.percentUsed}%)
                      </span>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* HERDAR POP (GERÊNCIA) */}
          {form.tipoPop === 'GERENCIA' && showInheritBox && (
            <div className="bg-purple-950/20 border border-purple-500/40 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-purple-200 uppercase">
                  Herdar informações de POP anterior (exceto alvos, datas e equipes)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInheritSearchMode('UNIDADE')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      inheritSearchMode === 'UNIDADE'
                        ? 'bg-purple-500 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Histórico da Unidade
                  </button>
                  <button
                    type="button"
                    onClick={() => setInheritSearchMode('PADROES')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      inheritSearchMode === 'PADROES'
                        ? 'bg-purple-500 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    POPs Padrões
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={inheritSearchTerm}
                onChange={e => setInheritSearchTerm(e.target.value)}
                placeholder="Filtrar por código, operação ou cidade..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
              />
              {inheritablePops.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhum POP encontrado neste filtro.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-2">
                  {inheritablePops.map(src => (
                    <div
                      key={src.id}
                      className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-amber-300">
                          {src.codigoUnico || src.id}
                        </span>{' '}
                        <span className="text-slate-200 font-semibold">
                          {src.tituloPop || src.cidadeBriefing || 'Sem título'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleInheritGerenciaPop(src)}
                        className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold"
                      >
                        Aplicar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* LOOKUP POP DE REFERÊNCIA (APOIO) */}
          {form.tipoPop === 'APOIO' && (
            <div className="bg-cyan-950/20 border border-cyan-500/40 rounded-2xl p-4 space-y-3">
              <div className="text-xs font-extrabold text-cyan-200 uppercase">
                POP de Gerência de Referência (Opcional — herda dados vinculados à sua unidade)
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={refLookupCode}
                  onChange={e => setRefLookupCode(e.target.value.toUpperCase())}
                  placeholder="Ex.: 2026-000001-HERNL"
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100"
                />
                <button
                  type="button"
                  disabled={refLookupBusy}
                  onClick={handleLookupRefPopForApoio}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  {refLookupBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>Buscar e Herdar POP</span>
                </button>
              </div>
              {form.popReferenciaCodigo && (
                <div className="text-xs text-emerald-300 font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Vinculado ao POP de referência: {form.popReferenciaCodigo}</span>
                </div>
              )}
            </div>
          )}

          {/* SEÇÃO 1: IDENTIFICAÇÃO, DATAS, BRIEFING E CIDADES */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                1. Identificação, Briefing e Cidades da Operação
              </h3>
              {isSupportLockedRef && (
                <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Briefing, hospitais, veterinários e alvos bloqueados (herdados do POP de Gerência)</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block text-slate-400 font-semibold mb-1">
                  Nome / Identificação da Operação (Opcional)
                </label>
                <input
                  type="text"
                  value={form.tituloPop}
                  onChange={e => setForm(prev => ({ ...prev, tituloPop: e.target.value }))}
                  placeholder="Ex.: Operação Integração"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>
              {form.tipoPop === 'GERENCIA' && (
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 w-full">
                    <input
                      type="checkbox"
                      checked={form.isPadrao}
                      onChange={e => setForm(prev => ({ ...prev, isPadrao: e.target.checked }))}
                      className="rounded border-slate-600"
                    />
                    <span className="font-semibold">Marcar como POP Padrão</span>
                  </label>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {form.tipoPop === 'APOIO' && (
                <>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Data de Saída da Unidade *
                    </label>
                    <input
                      type="date"
                      value={form.dataSaidaUnidade}
                      onChange={e =>
                        setForm(prev => ({ ...prev, dataSaidaUnidade: e.target.value }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Hora de Saída da Unidade
                    </label>
                    <input
                      type="time"
                      value={form.horaSaidaUnidade}
                      onChange={e =>
                        setForm(prev => ({ ...prev, horaSaidaUnidade: e.target.value }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Data do Briefing {form.tipoPop === 'GERENCIA' ? '*' : ''}
                </label>
                <input
                  type="date"
                  disabled={isSupportLockedRef}
                  value={form.dataBriefing}
                  onChange={e => setForm(prev => ({ ...prev, dataBriefing: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Hora do Briefing</label>
                <input
                  type="time"
                  disabled={isSupportLockedRef}
                  value={form.horaBriefing}
                  onChange={e => setForm(prev => ({ ...prev, horaBriefing: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            {/* Cidade e Endereço do Briefing + Coordenadas/Mapa/QR */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
              <div className="md:col-span-2">
                <label className="block text-slate-400 font-semibold mb-1">UF Briefing</label>
                <select
                  disabled={isSupportLockedRef}
                  value={form.estadoBriefing}
                  onChange={e =>
                    setForm(prev => ({ ...prev, estadoBriefing: e.target.value, cidadeBriefing: '' }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {ESTADOS_BR.map(uf => (
                    <option key={uf.sigla} value={uf.sigla}>
                      {uf.sigla}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-slate-400 font-semibold mb-1">Cidade do Briefing</label>
                <input
                  list="pop-briefing-cidades"
                  disabled={isSupportLockedRef}
                  value={form.cidadeBriefing}
                  onChange={e => setForm(prev => ({ ...prev, cidadeBriefing: e.target.value }))}
                  placeholder="Selecione ou digite o município"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <datalist id="pop-briefing-cidades">
                  {(municipiosCache[form.estadoBriefing] || []).map(m => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <div className={isSupportLockedRef ? 'md:col-span-7' : 'md:col-span-4'}>
                <label className="block text-slate-400 font-semibold mb-1">
                  Endereço Completo / Local Exato do Briefing
                </label>
                <input
                  type="text"
                  disabled={isSupportLockedRef}
                  value={form.enderecoBriefing}
                  onChange={e => setForm(prev => ({ ...prev, enderecoBriefing: e.target.value }))}
                  placeholder="Ex.: Av. Afonso Pena, 1500, Centro"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              {!isSupportLockedRef && (
                <div className="md:col-span-3 flex gap-1.5">
                  <button
                    type="button"
                    disabled={geocodingKey === 'briefing'}
                    onClick={handleGeocodeBriefing}
                    className="flex-1 px-2.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold inline-flex items-center justify-center gap-1"
                    title="Localizar logradouro completo e coordenadas"
                  >
                    {geocodingKey === 'briefing' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Localizar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMapPickerState({
                        kind: 'briefing',
                        title: 'Marcar Local Exato do Briefing no Mapa',
                        initialAddress: form.enderecoBriefing,
                        initialCity: form.cidadeBriefing || form.cidadesOperacao[0]?.municipio || '',
                        initialUf: form.estadoBriefing || 'MG',
                        initialLat: form.briefingLat,
                        initialLng: form.briefingLng
                      })
                    }
                    className="flex-1 px-2.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 font-bold inline-flex items-center justify-center gap-1"
                    title="Abrir mapa interativo para marcar o ponto exato"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>Mapa</span>
                  </button>
                </div>
              )}
            </div>

            {addressCandidates.briefing && addressCandidates.briefing.length > 0 && (
              <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-300 uppercase">
                    Endereços encontrados (clique para selecionar o logradouro exato):
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddressCandidates(prev => {
                        const next = { ...prev };
                        delete next.briefing;
                        return next;
                      })
                    }
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {addressCandidates.briefing.map((cand, cIdx) => (
                    <button
                      key={`brief-cand-${cIdx}`}
                      type="button"
                      onClick={() =>
                        applyBriefingLocation(
                          cand.lat,
                          cand.lng,
                          cand.formattedAddress,
                          cand.city || form.cidadeBriefing,
                          cand.state || form.estadoBriefing
                        )
                      }
                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-slate-200 transition"
                    >
                      <div className="font-semibold">{cand.formattedAddress}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {cand.lat.toFixed(6)}, {cand.lng.toFixed(6)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {form.briefingLat != null && form.briefingLng != null && (
              <div className="bg-slate-950/70 border border-emerald-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300 space-y-0.5">
                  <div className="font-bold text-emerald-300">Local do Briefing Georreferenciado</div>
                  {form.enderecoBriefing && (
                    <div className="text-slate-200">{form.enderecoBriefing}</div>
                  )}
                  <div className="flex items-center gap-3">
                    <span>
                      Coord.:{' '}
                      <span className="font-mono">
                        {form.briefingLat.toFixed(6)}, {form.briefingLng.toFixed(6)}
                      </span>
                    </span>
                    {!isSupportLockedRef && (
                      <button
                        type="button"
                        onClick={() =>
                          setMapPickerState({
                            kind: 'briefing',
                            title: 'Ajustar Local Exato do Briefing no Mapa',
                            initialAddress: form.enderecoBriefing,
                            initialCity: form.cidadeBriefing,
                            initialUf: form.estadoBriefing || 'MG',
                            initialLat: form.briefingLat,
                            initialLng: form.briefingLng
                          })
                        }
                        className="text-cyan-300 hover:underline font-bold inline-flex items-center gap-1"
                      >
                        <MapIcon className="w-3 h-3" /> Ajustar no mapa
                      </button>
                    )}
                  </div>
                </div>
                <QrNavPreview
                  lat={form.briefingLat}
                  lng={form.briefingLng}
                  address={form.enderecoBriefing}
                  compact
                />
              </div>
            )}

            {/* Cidades da Operação (múltiplas + opção desconhecida) */}
            <div className="pt-2 border-t border-slate-800 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-200">
                  Cidade(s) da Operação {!isSupportLockedRef ? '(pode adicionar mais de uma)' : ''}
                </label>
                {!isSupportLockedRef && (
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.cidadeOperacaoDesconhecida}
                      onChange={e =>
                        setForm(prev => ({
                          ...prev,
                          cidadeOperacaoDesconhecida: e.target.checked,
                          cidadesOperacao: e.target.checked ? [] : prev.cidadesOperacao
                        }))
                      }
                    />
                    <span>Cidade da operação não informada / desconhecida</span>
                  </label>
                )}
              </div>

              {isSupportLockedRef ? (
                form.alvos.some(a => a.sigiloso) || form.cidadesOperacao.length === 0 ? (
                  <div className="px-3 py-2 rounded-xl bg-amber-950/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Cidade(s) da operação sob sigilo operacional (liberação automática 30 min após o horário do briefing).
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.cidadesOperacao.map((c, idx) => (
                      <span
                        key={`${c.uf}-${c.municipio}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-bold"
                      >
                        {c.municipio}/{c.uf}
                      </span>
                    ))}
                  </div>
                )
              ) : !form.cidadeOperacaoDesconhecida && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={newOpCityUf}
                      onChange={e => {
                        setNewOpCityUf(e.target.value);
                        setNewOpCityName('');
                      }}
                      className="w-24 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-slate-100"
                    >
                      {ESTADOS_BR.map(uf => (
                        <option key={uf.sigla} value={uf.sigla}>
                          {uf.sigla}
                        </option>
                      ))}
                    </select>
                    <input
                      list="pop-op-cidades"
                      value={newOpCityName}
                      onChange={e => setNewOpCityName(e.target.value)}
                      placeholder="Digite ou selecione a cidade da operação"
                      className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                    />
                    <datalist id="pop-op-cidades">
                      {(municipiosCache[newOpCityUf] || []).map(m => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={addOpCity}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold inline-flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar</span>
                    </button>
                  </div>

                  {form.cidadesOperacao.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {form.cidadesOperacao.map((c, idx) => (
                        <span
                          key={`${c.uf}-${c.municipio}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 font-bold"
                        >
                          <span>
                            {c.municipio}/{c.uf}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm(prev => ({
                                ...prev,
                                cidadesOperacao: prev.cidadesOperacao.filter((_, i) => i !== idx)
                              }))
                            }
                            className="hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Departamentos da Operação (Apoio e Gerência) */}
            <div className="pt-2 border-t border-slate-800 space-y-2 text-xs">
              <label className="block font-bold text-slate-200">
                Departamento(s) da Operação (pode selecionar mais de um)
              </label>
              <div className="flex flex-wrap gap-2">
                <select
                  value={deptOpSelect}
                  onChange={e => setDeptOpSelect(e.target.value)}
                  className="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                >
                  <option value="">Selecione um departamento...</option>
                  {allDeptOptionsForOperation.map(d => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!deptOpSelect) return;
                    setForm(prev =>
                      prev.departamentosOperacao.includes(deptOpSelect)
                        ? prev
                        : { ...prev, departamentosOperacao: [...prev.departamentosOperacao, deptOpSelect] }
                    );
                    setDeptOpSelect('');
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold"
                >
                  + Adicionar
                </button>
              </div>
              {form.departamentosOperacao.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.departamentosOperacao.map(d => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-semibold"
                    >
                      <span>{d}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm(prev => ({
                            ...prev,
                            departamentosOperacao: prev.departamentosOperacao.filter(x => x !== d)
                          }))
                        }
                      >
                        <X className="w-3.5 h-3.5 text-slate-400 hover:text-white" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* SEÇÃO 2: PERNOITE E HOSPEDAGENS (BUSCA GOOGLE + MANUAL + DISTÂNCIA BRIEFING) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-extrabold uppercase tracking-wider text-amber-400 inline-flex items-center gap-1.5">
                <Hotel className="w-4 h-4" />
                <span>2. Pernoite e Hospedagens (Hotéis / Pousadas / Airbnb / Albergues)</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowManualLodging(v => !v)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-bold"
              >
                + Cadastrar Hospedagem Manual
              </button>
            </div>

            {/* Cidades sugeridas para pernoite */}
            <div className="space-y-2">
              <label className="block font-semibold text-slate-300">
                Cidade(s) sugerida(s) para pernoite (busca automática de hospedagens no Google)
              </label>
              <div className="flex flex-wrap gap-2">
                <select
                  value={newPernCityUf}
                  onChange={e => {
                    setNewPernCityUf(e.target.value);
                    setNewPernCityName('');
                  }}
                  className="w-24 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-slate-100"
                >
                  {ESTADOS_BR.map(uf => (
                    <option key={uf.sigla} value={uf.sigla}>
                      {uf.sigla}
                    </option>
                  ))}
                </select>
                <input
                  list="pop-pern-cidades"
                  value={newPernCityName}
                  onChange={e => setNewPernCityName(e.target.value)}
                  placeholder="Cidade para pernoite"
                  className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
                <datalist id="pop-pern-cidades">
                  {(municipiosCache[newPernCityUf] || []).map(m => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <button
                  type="button"
                  onClick={addPernoiteCity}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold"
                >
                  + Adicionar & Buscar
                </button>
              </div>

              {form.cidadesPernoite.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.cidadesPernoite.map((c, idx) => (
                    <span
                      key={`${c.uf}-${c.municipio}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-bold"
                    >
                      <span>
                        {c.municipio}/{c.uf}
                      </span>
                      <button
                        type="button"
                        onClick={() => runGooglePlacesSearch('lodging', c.municipio, c.uf)}
                        className="text-amber-400 hover:text-amber-300"
                        title="Buscar hotéis nesta cidade"
                      >
                        <Search className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm(prev => ({
                            ...prev,
                            cidadesPernoite: prev.cidadesPernoite.filter((_, i) => i !== idx)
                          }))
                        }
                      >
                        <X className="w-3.5 h-3.5 text-slate-400 hover:text-white" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Cadastro manual de hospedagem */}
            {showManualLodging && (
              <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-3 grid grid-cols-1 md:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={manualLodgingNome}
                  onChange={e => setManualLodgingNome(e.target.value)}
                  placeholder="Nome do Hotel / Airbnb / Pousada"
                  className="md:col-span-3 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                />
                <div className="md:col-span-5 flex gap-1.5">
                  <input
                    type="text"
                    value={manualLodgingEndereco}
                    onChange={e => setManualLodgingEndereco(e.target.value)}
                    placeholder="Localização exata (rua, nº, bairro, cidade)"
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setMapPickerState({
                        kind: 'manual_lodging',
                        title: 'Marcar Local Exato da Hospedagem no Mapa',
                        initialAddress: manualLodgingEndereco,
                        initialCity:
                          form.cidadesPernoite[0]?.municipio ||
                          form.cidadesOperacao[0]?.municipio ||
                          '',
                        initialUf:
                          form.cidadesPernoite[0]?.uf || form.cidadesOperacao[0]?.uf || 'MG'
                      })
                    }
                    className="px-2.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 font-bold inline-flex items-center gap-1"
                    title="Marcar hospedagem no mapa"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>Mapa</span>
                  </button>
                </div>
                <div className="md:col-span-4 flex gap-2">
                  <input
                    type="text"
                    value={manualLodgingValor}
                    onChange={e => setManualLodgingValor(e.target.value)}
                    placeholder="Valor (ex: R$ 220)"
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualLodging}
                    className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 font-extrabold"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            )}

            {/* Resultados Google Places — Hospedagens */}
            {loadingGoogle.lodging && (
              <div className="text-slate-400 inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>Buscando hotéis, pousadas e hospedagens no Google...</span>
              </div>
            )}

            {googleLodgingResults.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-400 uppercase">
                  Sugestões encontradas no Google (clique para incluir no POP):
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                  {googleLodgingResults.map(place => {
                    const selected = form.hospedagens.some(h => h.id === place.id);
                    return (
                      <button
                        key={place.id}
                        type="button"
                        onClick={() => toggleHospedagem(place)}
                        className={`text-left p-3 rounded-xl border transition ${
                          selected
                            ? 'bg-amber-500/15 border-amber-400 text-slate-100'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-600 text-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-slate-100">{place.nome}</div>
                          {place.rating != null && (
                            <span className="inline-flex items-center gap-0.5 text-amber-400 font-bold shrink-0">
                              <Star className="w-3 h-3 fill-amber-400" />
                              {place.rating.toFixed(1)}
                              {place.userRatingCount ? ` (${place.userRatingCount})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{place.endereco}</div>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                          <span className="text-emerald-300 font-semibold">
                            {place.precoEstimado || 'Consultar tarifa'}
                          </span>
                          {place.distanciaBriefingKm != null && (
                            <span className="text-cyan-300 font-semibold">
                              Até Briefing: {place.distanciaBriefingKm} km ({place.tempoBriefingMin} min)
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Hospedagens Selecionadas */}
            {form.hospedagens.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-300">
                    Hospedagens Selecionadas no POP ({form.hospedagens.length})
                  </span>
                  {form.briefingLat != null && form.briefingLng != null && (
                    <button
                      type="button"
                      onClick={() =>
                        refreshLodgingDistances(form.hospedagens, form.briefingLat, form.briefingLng)
                      }
                      className="text-[11px] text-cyan-300 hover:underline font-bold"
                    >
                      Recalcular distâncias até o Briefing
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {form.hospedagens.map(h => (
                    <div
                      key={h.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="font-bold text-slate-100">{h.nome}</div>
                        <div className="text-[11px] text-slate-400">{h.endereco}</div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px]">
                          {h.rating != null && (
                            <span className="text-amber-400 font-bold">
                              ★ {h.rating.toFixed(1)} ({h.userRatingCount || 0})
                            </span>
                          )}
                          <input
                            type="text"
                            value={h.precoInformado ?? h.precoEstimado ?? ''}
                            onChange={e =>
                              setForm(prev => ({
                                ...prev,
                                hospedagens: prev.hospedagens.map(x =>
                                  x.id === h.id ? { ...x, precoInformado: e.target.value } : x
                                )
                              }))
                            }
                            placeholder="Valor/diária"
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-0.5 text-[11px] text-emerald-300 w-36"
                          />
                          {h.distanciaBriefingKm != null && (
                            <span className="text-cyan-300 font-bold">
                              Briefing: {h.distanciaBriefingKm} km • {h.tempoBriefingMin} min
                            </span>
                          )}
                        </div>
                      </div>
                      <QrNavPreview lat={h.lat} lng={h.lng} address={h.endereco} compact />
                      <button
                        type="button"
                        onClick={() =>
                          setForm(prev => ({
                            ...prev,
                            hospedagens: prev.hospedagens.filter(x => x.id !== h.id)
                          }))
                        }
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SEÇÃO 3: HOSPITAIS, CLÍNICAS VETERINÁRIAS (CANIL) E AEROPORTOS/HELIPORTOS — TODAS AS CIDADES DA OPERAÇÃO */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-amber-400 inline-flex items-center gap-1.5">
                  <Hospital className="w-4 h-4" />
                  <span>
                    3. Hospitais de Referência
                    {unitHasCanil ? ', Clínicas Veterinárias (K9)' : ''}
                    {unitHasAircraft ? ' e Aeroportos / Heliportos' : ''}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Cobertura obrigatória para todas as cidades relacionadas na operação (selecione ao menos um hospital{unitHasCanil ? ' e uma clínica veterinária' : ''} em cada cidade).
                </p>
              </div>
              {!isSupportLockedRef && form.cidadesOperacao.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    for (const c of form.cidadesOperacao) {
                      runGooglePlacesSearch('hospital', c.municipio, c.uf);
                      if (unitHasCanil) runGooglePlacesSearch('veterinary', c.municipio, c.uf);
                      if (unitHasAircraft) {
                        runGooglePlacesSearch('airport', c.municipio, c.uf);
                        runGooglePlacesSearch('heliport', c.municipio, c.uf);
                      }
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-bold inline-flex items-center gap-1"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>
                    Buscar em Todas as Cidades ({form.cidadesOperacao.length})
                  </span>
                </button>
              )}
              {isSupportLockedRef && (
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-400" />
                  <span>Somente leitura (definido pelo POP de Gerência)</span>
                </span>
              )}
            </div>

            {isSupportLockedRef ? (
              form.hospitais.length === 0 && form.clinicasVeterinarias.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-slate-400">
                  Nenhum hospital ou clínica veterinária de referência cadastrado no POP de Gerência.
                </div>
              ) : null
            ) : form.cidadesOperacao.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-slate-400">
                Adicione uma ou mais cidades na seção 1 para listar automaticamente hospitais{unitHasCanil ? ' e clínicas veterinárias' : ''} de cada município da operação.
              </div>
            ) : (
              <div className="space-y-3">
                {form.cidadesOperacao.map(city => {
                  const cKey = cityKeyOf(city.municipio, city.uf);
                  const cityHospResults = hospitalResultsByCity[cKey] || [];
                  const cityVetResults = vetResultsByCity[cKey] || [];
                  const loadingHosp = Boolean(loadingGoogle[`hospital:${cKey}`]);
                  const loadingVet = Boolean(loadingGoogle[`veterinary:${cKey}`]);
                  const cityLower = city.municipio.trim().toLowerCase();
                  const selectedHospCount = form.hospitais.filter(
                    h =>
                      (h.cidade && h.cidade.trim().toLowerCase() === cityLower) ||
                      (h.endereco && h.endereco.toLowerCase().includes(cityLower))
                  ).length;
                  const selectedVetCount = form.clinicasVeterinarias.filter(
                    v =>
                      (v.cidade && v.cidade.trim().toLowerCase() === cityLower) ||
                      (v.endereco && v.endereco.toLowerCase().includes(cityLower))
                  ).length;

                  return (
                    <div
                      key={cKey}
                      className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-slate-100 text-xs inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-amber-400" />
                            {city.municipio}/{city.uf}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              selectedHospCount > 0
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {selectedHospCount > 0
                              ? `✓ ${selectedHospCount} hospital(is)`
                              : 'Pendente hospital'}
                          </span>
                          {unitHasCanil && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                selectedVetCount > 0
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              }`}
                            >
                              {selectedVetCount > 0
                                ? `✓ ${selectedVetCount} clínica(s) vet`
                                : 'Pendente clínica vet'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              runGooglePlacesSearch('hospital', city.municipio, city.uf);
                              if (unitHasCanil) {
                                runGooglePlacesSearch('veterinary', city.municipio, city.uf);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold inline-flex items-center gap-1"
                          >
                            <Search className="w-3 h-3" /> Buscar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setManualPointCity({
                                field: 'hospitais',
                                municipio: city.municipio,
                                uf: city.uf
                              });
                              setManualPointNome('');
                              setManualPointEndereco('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold"
                          >
                            + Hospital Manual
                          </button>
                          {unitHasCanil && (
                            <button
                              type="button"
                              onClick={() => {
                                setManualPointCity({
                                  field: 'clinicasVeterinarias',
                                  municipio: city.municipio,
                                  uf: city.uf
                                });
                                setManualPointNome('');
                                setManualPointEndereco('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold"
                            >
                              + Vet Manual
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Formulário manual para esta cidade */}
                      {manualPointCity &&
                        cityKeyOf(manualPointCity.municipio, manualPointCity.uf) === cKey && (
                          <div className="bg-slate-900 border border-amber-500/40 rounded-xl p-2.5 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
                              <span>
                                Cadastrar{' '}
                                {manualPointCity.field === 'hospitais'
                                  ? 'Hospital'
                                  : 'Clínica Veterinária'}{' '}
                                manualmente em {city.municipio}/{city.uf}
                              </span>
                              <button
                                type="button"
                                onClick={() => setManualPointCity(null)}
                                className="text-slate-400 hover:text-white"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                              <input
                                type="text"
                                value={manualPointNome}
                                onChange={e => setManualPointNome(e.target.value)}
                                placeholder="Nome do estabelecimento"
                                className="md:col-span-4 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                              />
                              <input
                                type="text"
                                value={manualPointEndereco}
                                onChange={e => setManualPointEndereco(e.target.value)}
                                placeholder="Endereço completo (rua, nº, bairro)"
                                className="md:col-span-6 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={handleAddManualPointForCity}
                                className="md:col-span-2 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold"
                              >
                                Adicionar
                              </button>
                            </div>
                          </div>
                        )}

                      {/* Hospitais desta cidade */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-emerald-300">
                          Hospitais em {city.municipio}/{city.uf}
                        </div>
                        {loadingHosp ? (
                          <div className="text-slate-400 inline-flex items-center gap-2 text-[11px]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                            <span>Buscando hospitais em {city.municipio}...</span>
                          </div>
                        ) : cityHospResults.length > 0 ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                            {cityHospResults.map(h => {
                              const sel = form.hospitais.some(x => x.id === h.id);
                              return (
                                <button
                                  key={h.id}
                                  type="button"
                                  onClick={() => toggleLocalPonto('hospitais', h)}
                                  className={`text-left p-2.5 rounded-xl border transition ${
                                    sel
                                      ? 'bg-emerald-500/15 border-emerald-400 text-slate-100'
                                      : 'bg-slate-900 border-slate-800 hover:border-slate-600 text-slate-300'
                                  }`}
                                >
                                  <div className="font-bold">{h.nome}</div>
                                  <div className="text-[11px] text-slate-400">{h.endereco}</div>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            Nenhum hospital retornado ainda para {city.municipio}/{city.uf}. Clique em “Buscar” ou use “+ Hospital Manual”.
                          </div>
                        )}
                      </div>

                      {/* Clínicas Veterinárias desta cidade (quando unidade tem Canil) */}
                      {unitHasCanil && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                          <div className="text-[11px] font-bold text-amber-300 inline-flex items-center gap-1">
                            <Dog className="w-3.5 h-3.5" />
                            <span>Clínicas Veterinárias (K9) em {city.municipio}/{city.uf}</span>
                          </div>
                          {loadingVet ? (
                            <div className="text-slate-400 inline-flex items-center gap-2 text-[11px]">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                              <span>Buscando clínicas veterinárias em {city.municipio}...</span>
                            </div>
                          ) : cityVetResults.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                              {cityVetResults.map(v => {
                                const sel = form.clinicasVeterinarias.some(x => x.id === v.id);
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => toggleLocalPonto('clinicasVeterinarias', v)}
                                    className={`text-left p-2.5 rounded-xl border transition ${
                                      sel
                                        ? 'bg-amber-500/15 border-amber-400 text-slate-100'
                                        : 'bg-slate-900 border-slate-800 hover:border-slate-600 text-slate-300'
                                    }`}
                                  >
                                    <div className="font-bold">{v.nome}</div>
                                    <div className="text-[11px] text-slate-400">{v.endereco}</div>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500">
                              Nenhuma clínica veterinária retornada ainda para {city.municipio}/{city.uf}. Clique em “Buscar” ou use “+ Vet Manual”.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Hospitais Selecionados (Todas as cidades) */}
            {form.hospitais.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="font-bold text-emerald-300">
                  Hospitais Selecionados no POP ({form.hospitais.length})
                </div>
                <div className="space-y-2">
                  {form.hospitais.map(h => (
                    <div
                      key={h.id}
                      className="bg-slate-950 border border-emerald-500/30 rounded-xl p-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-emerald-200">{h.nome}</span>
                          {h.cidade && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                              {h.cidade}{h.uf ? `/${h.uf}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">{h.endereco}</div>
                      </div>
                      <QrNavPreview lat={h.lat} lng={h.lng} address={h.endereco} compact />
                      {!isSupportLockedRef && (
                        <button
                          type="button"
                          onClick={() => toggleLocalPonto('hospitais', h)}
                          className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Clínicas Veterinárias Selecionadas (Todas as cidades) */}
            {(unitHasCanil || form.clinicasVeterinarias.length > 0) &&
              form.clinicasVeterinarias.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="font-bold text-amber-300 inline-flex items-center gap-1.5">
                    <Dog className="w-4 h-4" />
                    <span>
                      Clínicas Veterinárias Selecionadas no POP ({form.clinicasVeterinarias.length})
                    </span>
                  </div>
                  <div className="space-y-2">
                    {form.clinicasVeterinarias.map(v => (
                      <div
                        key={v.id}
                        className="bg-slate-950 border border-amber-500/30 rounded-xl p-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-amber-200">{v.nome}</span>
                            {v.cidade && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold">
                                {v.cidade}{v.uf ? `/${v.uf}` : ''}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">{v.endereco}</div>
                        </div>
                        <QrNavPreview lat={v.lat} lng={v.lng} address={v.endereco} compact />
                        {!isSupportLockedRef && (
                          <button
                            type="button"
                            onClick={() => toggleLocalPonto('clinicasVeterinarias', v)}
                            className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Aeroportos / Pistas Homologadas e Heliportos (quando unidade tem Aeronaves) */}
            {unitHasAircraft && (
              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                  <Plane className="w-4 h-4" />
                  <span>Aeroportos / Pistas Homologadas e Heliportos (com Coordenadas)</span>
                </div>
                {(loadingGoogle.airport || loadingGoogle.heliport) && (
                  <div className="text-slate-400 inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                    <span>Buscando aeroportos, pistas e heliportos homologados no Google...</span>
                  </div>
                )}
                {(googleAirportResults.length > 0 || googleHeliportResults.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                    {[...googleAirportResults, ...googleHeliportResults].map(a => {
                      const sel = form.aeroportosHeliportos.some(x => x.id === a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleAerodromo(a)}
                          className={`text-left p-2.5 rounded-xl border transition ${
                            sel
                              ? 'bg-cyan-500/15 border-cyan-400 text-slate-100'
                              : 'bg-slate-950 border-slate-800 hover:border-slate-600 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold">{a.nome}</span>
                            <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                              {a.tipo}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{a.endereco}</div>
                          {a.lat != null && a.lng != null && (
                            <div className="text-[10px] font-mono text-cyan-300 mt-0.5">
                              {Number(a.lat).toFixed(6)}, {Number(a.lng).toFixed(6)}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
                {form.aeroportosHeliportos.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {form.aeroportosHeliportos.map(a => (
                      <div
                        key={a.id}
                        className="bg-slate-950 border border-cyan-500/30 rounded-xl p-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-cyan-200">
                            [{a.tipo}] {a.nome}
                          </div>
                          <div className="text-[11px] text-slate-400">{a.endereco}</div>
                          {a.lat != null && a.lng != null && (
                            <div className="text-[10px] font-mono text-cyan-300">
                              Coord.: {Number(a.lat).toFixed(6)}, {Number(a.lng).toFixed(6)}
                            </div>
                          )}
                        </div>
                        <QrNavPreview lat={a.lat} lng={a.lng} address={a.endereco} compact />
                        <button
                          type="button"
                          onClick={() => toggleAerodromo(a)}
                          className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SEÇÃO 4 (GERÊNCIA): PREVISÃO DE APOIO */}
          {form.tipoPop === 'GERENCIA' && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-extrabold uppercase tracking-wider text-amber-400">
                  4. Previsão de Apoio (Outras Unidades / Outros Departamentos)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, preveApoio: true }))}
                    className={`px-3 py-1.5 rounded-lg font-bold ${
                      form.preveApoio
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Sim, prevê apoio
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        preveApoio: false,
                        apoioMesmoDepartamento: false,
                        apoioOutrosDepartamentos: false,
                        unidadesApoio: [],
                        departamentosApoio: []
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg font-bold ${
                      !form.preveApoio
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    Não
                  </button>
                </div>
              </div>

              {form.preveApoio && (
                <div className="space-y-4 pt-2 border-t border-slate-800">
                  <div className="flex flex-wrap gap-4">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                      <input
                        type="checkbox"
                        checked={form.apoioMesmoDepartamento}
                        onChange={e =>
                          setForm(prev => ({
                            ...prev,
                            apoioMesmoDepartamento: e.target.checked,
                            unidadesApoio: e.target.checked ? prev.unidadesApoio : []
                          }))
                        }
                      />
                      <span>Outra(s) unidade(s) do mesmo departamento</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                      <input
                        type="checkbox"
                        checked={form.apoioOutrosDepartamentos}
                        onChange={e =>
                          setForm(prev => ({
                            ...prev,
                            apoioOutrosDepartamentos: e.target.checked,
                            departamentosApoio: e.target.checked ? prev.departamentosApoio : []
                          }))
                        }
                      />
                      <span>Apoio de outro(s) departamento(s) externo(s)</span>
                    </label>
                  </div>

                  {form.apoioMesmoDepartamento && (
                    <div className="space-y-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                      <div className="font-bold text-amber-300">
                        Unidades do mesmo departamento ({formatCoeLabelForReports(activeDeptName)}):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {sameDeptOtherUnits.map(u => {
                          const sel = form.unidadesApoio.some(x => x.unitId === u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => toggleSupportUnit(u)}
                              className={`px-3 py-1.5 rounded-lg border font-bold transition ${
                                sel
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {u.sigla ? `${u.sigla} — ` : ''}
                              {formatCoeLabelForReports(u.name)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {form.apoioOutrosDepartamentos && (
                    <div className="space-y-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                      <div className="font-bold text-cyan-300">
                        Selecione um ou mais departamentos externos apoiadores (sem necessidade de informar unidade):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {otherDepartments.map(d => {
                          const sel = form.departamentosApoio.some(x => x.departmentId === d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => toggleExternalDepartmentSupport(d)}
                              className={`px-3 py-1.5 rounded-lg border font-bold transition ${
                                sel
                                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {formatCoeLabelForReports(d.name)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(form.unidadesApoio.length > 0 ||
                    form.departamentosApoio.some(d => d.departmentId !== effectiveDeptId)) && (
                    <div className="flex flex-wrap gap-2">
                      {form.unidadesApoio.map(u => (
                        <span
                          key={`su-${u.unitId}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-bold"
                        >
                          <span>
                            {formatCoeLabelForReports(u.unitName)} ({formatCoeLabelForReports(u.departmentName)})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm(prev => ({
                                ...prev,
                                unidadesApoio: prev.unidadesApoio.filter(x => x.unitId !== u.unitId)
                              }))
                            }
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                      {form.departamentosApoio
                        .filter(d => d.departmentId !== effectiveDeptId)
                        .map(d => (
                          <span
                            key={`sd-${d.departmentId}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-bold"
                          >
                            <span>Dept. Externo: {formatCoeLabelForReports(d.departmentName)}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setForm(prev => ({
                                  ...prev,
                                  departamentosApoio: prev.departamentosApoio.filter(
                                    x => x.departmentId !== d.departmentId
                                  )
                                }))
                              }
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SEÇÃO 4 (APOIO): ORIGEM, TIPO DE DEMANDA (MÚLTIPLO), EQUIPES, VIATURAS E AERONAVES */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <h3 className="font-extrabold uppercase tracking-wider text-amber-400">
              {form.tipoPop === 'GERENCIA'
                ? '5. Equipes da Unidade, Viaturas e Demanda'
                : '4. Origem da Demanda, Tipo de Demanda, Equipes e Viaturas'}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Origem da Demanda</label>
                <select
                  value={form.origemDemanda}
                  onChange={e =>
                    setForm(prev => ({ ...prev, origemDemanda: e.target.value as PopOrigemDemanda | '' }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                >
                  <option value="">Selecione...</option>
                  {ORIGENS_DEMANDA.map(o => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              {form.origemDemanda && (
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Descrição ({form.origemDemanda}) *
                  </label>
                  <input
                    type="text"
                    value={form.origemDemandaDescricao}
                    onChange={e =>
                      setForm(prev => ({ ...prev, origemDemandaDescricao: e.target.value }))
                    }
                    placeholder={`Informe nº / detalhes de ${form.origemDemanda}`}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                  />
                </div>
              )}

              <div className="md:col-span-2 space-y-1.5">
                <label className="block text-slate-400 font-semibold">
                  Tipo(s) de Demanda (pode selecionar mais de um)
                  {form.tiposDemanda.length > 0 && (
                    <span className="ml-2 text-amber-300 font-bold">
                      ({form.tiposDemanda.length} selecionado{form.tiposDemanda.length === 1 ? '' : 's'})
                    </span>
                  )}
                </label>
                <div className="flex flex-wrap gap-2">
                  {TIPOS_DEMANDA.map(t => {
                    const sel = form.tiposDemanda.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleTipoDemanda(t)}
                        className={`px-3 py-1.5 rounded-xl border font-bold transition ${
                          sel
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {sel ? '✓ ' : ''}
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.tiposDemanda.includes('Escolta de materiais') && (
                <div className="md:col-span-2">
                  <label className="block text-slate-400 font-semibold mb-1">
                    Finalidade da Escolta de Materiais *
                  </label>
                  <select
                    value={form.escoltaMaterialSubtipo}
                    onChange={e =>
                      setForm(prev => ({
                        ...prev,
                        escoltaMaterialSubtipo: e.target.value as PopEscoltaMaterialSubtipo | ''
                      }))
                    }
                    className="w-full md:w-96 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                  >
                    <option value="">Selecione...</option>
                    {ESCOLTA_SUBTIPOS.map(s => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Equipes da Unidade */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="font-bold text-slate-200">Equipes / Policiais Empregados</div>
              {unitEquipes.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {unitEquipes.map(eq => {
                    const sel = form.equipesUnidade.some(x => x.equipeUnidadeId === eq.id);
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => toggleUnitEquipeParticipante(eq.id)}
                        className={`px-3 py-1.5 rounded-lg border font-bold transition ${
                          sel
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {eq.nome} ({eq.membros?.length || 0})
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  defaultValue=""
                  onChange={e => {
                    if (e.target.value) handleAddCustomMemberToPop(e.target.value);
                    e.target.value = '';
                  }}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 min-w-[240px]"
                >
                  <option value="">+ Adicionar policial nominal da unidade...</option>
                  {unitUsers.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.masp ? `(MASP ${u.masp})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {form.equipesUnidade.length > 0 && (
                <div className="space-y-1.5">
                  {form.equipesUnidade.map(eq => (
                    <div
                      key={eq.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-amber-300">{eq.nome}:</span>{' '}
                        <span className="text-slate-300">
                          {(eq.membros || []).map(m => m.name).join(', ') || 'Sem membros'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm(prev => ({
                            ...prev,
                            equipesUnidade: prev.equipesUnidade.filter(x => x.id !== eq.id)
                          }))
                        }
                        className="text-red-400 hover:text-red-300"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Viaturas */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="font-bold text-slate-200 inline-flex items-center gap-1.5">
                <Car className="w-4 h-4 text-amber-400" />
                <span>Viaturas da Unidade</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {unitViaturas.length === 0 ? (
                  <span className="text-slate-500">Nenhuma viatura cadastrada nesta unidade.</span>
                ) : (
                  unitViaturas.map(v => {
                    const sel = form.viaturas.some(x => x.id === v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => toggleViatura(v)}
                        className={`px-3 py-1.5 rounded-lg border font-bold transition ${
                          sel
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {v.placa} • {v.descricao}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Aeronaves (se unidade possui aeronaves) */}
            {unitHasAircraft && unitAeronaves.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                  <Plane className="w-4 h-4" />
                  <span>Aeronaves Empregadas</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {unitAeronaves.map(a => {
                    const sel = form.aeronaves.some(x => x.id === a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleAeronave(a)}
                        className={`px-3 py-1.5 rounded-lg border font-bold transition ${
                          sel
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {a.tipo} • {a.prefixo} ({a.descricao})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* SEÇÃO GRUPO DE ALVOS */}
          {(form.tipoPop === 'GERENCIA' || form.alvos.length > 0) && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold uppercase tracking-wider text-rose-400 inline-flex items-center gap-1.5">
                    <Crosshair className="w-4 h-4" />
                    <span>
                      Grupo de Alvos ({form.alvos.length} endereço{form.alvos.length === 1 ? '' : 's'})
                      {unitHasAircraft && form.tipoPop === 'APOIO'
                        ? ' — Todos os Alvos do POP de Origem (Apoio Aéreo)'
                        : ''}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Permite múltiplos alvos no mesmo endereço, fotos do imóvel e dos alvos, coordenadas com QR Code + link “Navegar” e uma ou mais equipes por alvo.
                  </p>
                </div>
                {form.tipoPop === 'GERENCIA' && (
                  <button
                    type="button"
                    onClick={handleAddAlvoEndereco}
                    className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar Endereço Alvo</span>
                  </button>
                )}
              </div>

              {enrichedFormAlvos.length === 0 ? (
                <div className="py-6 text-center border border-dashed border-slate-800 rounded-xl text-slate-400">
                  Nenhum endereço alvo cadastrado ainda.
                </div>
              ) : (
                <div className="space-y-4">
                  {enrichedFormAlvos.map((alvo, idx) => {
                    const possuiBusca = resolveAlvoPossuiMandadoBusca(alvo);
                    const alvoUf = alvo.uf || form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG';
                    const nearestHosp = alvo.distanciasHospitais?.[0] || null;
                    const nearestVet = alvo.distanciasVeterinarias?.[0] || null;
                    return (
                      <div
                        key={alvo.id}
                        className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-rose-300">
                              Endereço Alvo #{idx + 1}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                possuiBusca
                                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                  : 'bg-slate-800 border-slate-700 text-slate-300'
                              }`}
                            >
                              {possuiBusca ? 'Com Mandado de Busca' : 'Sem Mandado de Busca'}
                            </span>
                            {alvo.distanciaReferenciaKm != null && (
                              <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                                Distância aérea: {alvo.distanciaReferenciaKm} km • Tempo aprox. voo:{' '}
                                {alvo.tempoVooAproximadoMin} min
                              </span>
                            )}
                          </div>
                          {form.tipoPop === 'GERENCIA' && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm(prev => ({
                                  ...prev,
                                  alvos: prev.alvos.filter(a => a.id !== alvo.id)
                                }))
                              }
                              className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 text-[11px] font-bold"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remover Alvo
                            </button>
                          )}
                        </div>

                        {/* Dados do Alvo: Sigiloso, Somente Leitura (POP de Apoio), ou Editável (POP de Gerência) */}
                        {alvo.sigiloso ? (
                          <div className="bg-amber-950/20 border border-amber-500/40 rounded-xl p-3.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-extrabold text-amber-300 inline-flex items-center gap-1.5">
                                <Lock className="w-4 h-4" />
                                <span>Endereço Alvo #{idx + 1} — Sigilo Operacional Ativo</span>
                              </span>
                              <span className="text-[11px] text-amber-200 font-semibold">
                                Liberação automática 30 min após o horário do briefing
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-slate-200">
                              <span>
                                <strong>Quantidade de alvos neste endereço:</strong>{' '}
                                {alvo.quantidadeAlvosNoEndereco ?? (alvo.pessoas || []).length}
                              </span>
                              {(alvo.periculosidades || []).length > 0 && (
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  <strong>Periculosidade(s):</strong>
                                  {(alvo.periculosidades || []).map((r, ri) => (
                                    <span
                                      key={`${alvo.id}-r-${ri}`}
                                      className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                                        r === 'ALTO' || r === 'EXTREMO'
                                          ? 'bg-red-500/20 border-red-500/40 text-red-300'
                                          : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                      }`}
                                    >
                                      {r}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : isSupportLockedRef ? (
                          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                            <div className="flex flex-col sm:flex-row justify-between gap-3">
                              <div className="space-y-1.5 flex-1">
                                <div className="text-slate-100 font-bold">
                                  {alvo.endereco || 'Endereço não informado'}
                                  {alvo.cidade ? ` — ${alvo.cidade}${alvo.uf ? `/${alvo.uf}` : ''}` : ''}
                                </div>
                                {alvo.lat != null && alvo.lng != null && (
                                  <div className="font-mono text-[11px] text-emerald-300">
                                    Coord.: {Number(alvo.lat).toFixed(6)}, {Number(alvo.lng).toFixed(6)}
                                  </div>
                                )}
                                {(alvo.distanciaBriefingKm != null || nearestHosp || nearestVet) && (
                                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                                    {alvo.distanciaBriefingKm != null && (
                                      <span className="px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 font-semibold">
                                        Briefing → Alvo: {alvo.distanciaBriefingKm} km (~{alvo.tempoBriefingMin ?? '-'} min)
                                      </span>
                                    )}
                                    {nearestHosp && (
                                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 font-semibold">
                                        Hospital ({nearestHosp.nome}): {nearestHosp.distanciaKm} km
                                      </span>
                                    )}
                                    {nearestVet && (
                                      <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-200 font-semibold">
                                        Clínica Vet ({nearestVet.nome}): {nearestVet.distanciaKm} km
                                      </span>
                                    )}
                                  </div>
                                )}
                                {(alvo.pessoas || []).length > 0 && (
                                  <div className="space-y-1 pt-1">
                                    {(alvo.pessoas || []).map((p, pIdx) => (
                                      <div key={p.id} className="text-slate-300 text-[11px]">
                                        <strong>
                                          {idx + 1}.{pIdx + 1} {p.nome || 'Sem nome'}
                                        </strong>
                                        {p.cpf ? ` (${p.cpf})` : ''} — Risco:{' '}
                                        <span className="text-amber-300 font-bold">{p.grauRisco}</span> —{' '}
                                        <span>{formatPessoaMandadoLabel(p)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {alvo.guia && (
                                  <div className="text-cyan-300 font-semibold text-[11px]">
                                    Guia: {alvo.guia.name}
                                    {alvo.guia.masp ? ` (MASP ${alvo.guia.masp})` : ''}
                                  </div>
                                )}
                              </div>
                              <QrNavPreview lat={alvo.lat} lng={alvo.lng} address={alvo.endereco} compact />
                            </div>
                          </div>
                        ) : (
                        <>
                        {/* Endereço Completo + Cidade/UF + Localizar + Marcar no Mapa + QR */}
                        <div className="flex flex-col md:flex-row gap-3 items-start">
                          <div className="flex-1 space-y-2.5 w-full">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                              <select
                                value={alvoUf}
                                onChange={e => {
                                  const nextUf = e.target.value;
                                  ensureUfLoaded(nextUf);
                                  setForm(prev => ({
                                    ...prev,
                                    alvos: prev.alvos.map(a =>
                                      a.id === alvo.id ? { ...a, uf: nextUf } : a
                                    )
                                  }));
                                }}
                                className="md:col-span-2 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-slate-100"
                              >
                                {ESTADOS_BR.map(uf => (
                                  <option key={uf.sigla} value={uf.sigla}>
                                    {uf.sigla}
                                  </option>
                                ))}
                              </select>
                              <input
                                list={`pop-alvo-cidades-${alvo.id}`}
                                value={alvo.cidade || ''}
                                onChange={e =>
                                  setForm(prev => ({
                                    ...prev,
                                    alvos: prev.alvos.map(a =>
                                      a.id === alvo.id ? { ...a, cidade: e.target.value } : a
                                    )
                                  }))
                                }
                                placeholder="Cidade do alvo"
                                className="md:col-span-3 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                              />
                              <datalist id={`pop-alvo-cidades-${alvo.id}`}>
                                {(municipiosCache[alvoUf] || []).map(m => (
                                  <option key={m} value={m} />
                                ))}
                              </datalist>
                              <input
                                type="text"
                                value={alvo.endereco}
                                onChange={e =>
                                  setForm(prev => ({
                                    ...prev,
                                    alvos: prev.alvos.map(a =>
                                      a.id === alvo.id ? { ...a, endereco: e.target.value } : a
                                    )
                                  }))
                                }
                                placeholder="Endereço completo do imóvel (rua, nº, bairro)"
                                className="md:col-span-7 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={geocodingKey === alvo.id}
                                onClick={() => handleGeocodeAlvo(alvo.id)}
                                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold inline-flex items-center gap-1"
                              >
                                {geocodingKey === alvo.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Search className="w-3.5 h-3.5" />
                                )}
                                <span>Localizar Endereço</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setMapPickerState({
                                    kind: 'alvo',
                                    alvoId: alvo.id,
                                    title: `Marcar Local Exato — Endereço Alvo #${idx + 1}`,
                                    initialAddress: alvo.endereco,
                                    initialCity:
                                      alvo.cidade ||
                                      form.cidadesOperacao[0]?.municipio ||
                                      form.cidadeBriefing ||
                                      '',
                                    initialUf: alvoUf,
                                    initialLat: alvo.lat,
                                    initialLng: alvo.lng
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 font-bold inline-flex items-center gap-1"
                              >
                                <MapIcon className="w-3.5 h-3.5" />
                                <span>Marcar no Mapa</span>
                              </button>

                              {/* Mandado de Busca no Endereço */}
                              <div className="flex items-center gap-1.5 ml-auto bg-slate-900 border border-slate-800 rounded-xl p-1">
                                <span className="text-[10px] font-bold text-slate-400 px-1.5">
                                  Endereço:
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm(prev => ({
                                      ...prev,
                                      alvos: prev.alvos.map(a =>
                                        a.id === alvo.id
                                          ? {
                                              ...a,
                                              possuiMandadoBusca: true,
                                              pessoas: a.pessoas.map(p => ({
                                                ...p,
                                                situacao: buildLegacySituacao(
                                                  true,
                                                  resolvePessoaTipoMandado(p)
                                                )
                                              }))
                                            }
                                          : a
                                      )
                                    }))
                                  }
                                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
                                    possuiBusca
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Com Mandado de Busca
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm(prev => ({
                                      ...prev,
                                      alvos: prev.alvos.map(a =>
                                        a.id === alvo.id
                                          ? {
                                              ...a,
                                              possuiMandadoBusca: false,
                                              pessoas: a.pessoas.map(p => ({
                                                ...p,
                                                situacao: buildLegacySituacao(
                                                  false,
                                                  resolvePessoaTipoMandado(p)
                                                )
                                              }))
                                            }
                                          : a
                                      )
                                    }))
                                  }
                                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
                                    !possuiBusca
                                      ? 'bg-slate-700 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Sem Mandado de Busca
                                </button>
                              </div>
                            </div>

                            {/* Candidatos de endereço para este alvo */}
                            {addressCandidates[alvo.id] && addressCandidates[alvo.id].length > 0 && (
                              <div className="bg-slate-900 border border-amber-500/40 rounded-xl p-2.5 space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-bold text-amber-300">
                                    Selecione o logradouro exato encontrado:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAddressCandidates(prev => {
                                        const next = { ...prev };
                                        delete next[alvo.id];
                                        return next;
                                      })
                                    }
                                    className="text-slate-400 hover:text-white"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="space-y-1 max-h-36 overflow-y-auto">
                                  {addressCandidates[alvo.id].map((cand, cIdx) => (
                                    <button
                                      key={`${alvo.id}-cand-${cIdx}`}
                                      type="button"
                                      onClick={() =>
                                        applyAlvoLocation(
                                          alvo.id,
                                          cand.lat,
                                          cand.lng,
                                          cand.formattedAddress,
                                          cand.city || alvo.cidade,
                                          cand.state || alvo.uf
                                        )
                                      }
                                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-slate-200 transition"
                                    >
                                      <div className="font-semibold">{cand.formattedAddress}</div>
                                      <div className="text-[10px] font-mono text-slate-400">
                                        {cand.lat.toFixed(6)}, {cand.lng.toFixed(6)}
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {alvo.lat != null && alvo.lng != null && (
                              <div className="text-[11px] font-mono text-emerald-300">
                                Coordenadas: {Number(alvo.lat).toFixed(6)},{' '}
                                {Number(alvo.lng).toFixed(6)}
                              </div>
                            )}

                            {/* Distâncias Operacionais deste Alvo */}
                            {alvo.lat != null &&
                              alvo.lng != null &&
                              (alvo.distanciaBriefingKm != null || nearestHosp || nearestVet) && (
                                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5 text-[11px]">
                                  <div className="font-bold text-cyan-300 inline-flex items-center gap-1 uppercase text-[10px]">
                                    <Route className="w-3.5 h-3.5" />
                                    <span>Distâncias Operacionais a partir deste Alvo</span>
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {alvo.distanciaBriefingKm != null && (
                                      <span className="px-2 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 font-semibold">
                                        Briefing → Alvo: {alvo.distanciaBriefingKm} km (~
                                        {alvo.tempoBriefingMin ?? '-'} min)
                                      </span>
                                    )}
                                    {nearestHosp && (
                                      <span className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 font-semibold">
                                        Alvo → Hospital ({nearestHosp.nome}
                                        {nearestHosp.cidade ? ` - ${nearestHosp.cidade}` : ''}):{' '}
                                        {nearestHosp.distanciaKm} km (~{nearestHosp.tempoMin} min)
                                      </span>
                                    )}
                                    {nearestVet && (
                                      <span className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 font-semibold">
                                        Alvo → Clínica Vet ({nearestVet.nome}
                                        {nearestVet.cidade ? ` - ${nearestVet.cidade}` : ''}):{' '}
                                        {nearestVet.distanciaKm} km (~{nearestVet.tempoMin} min)
                                      </span>
                                    )}
                                  </div>
                                  {((alvo.distanciasHospitais && alvo.distanciasHospitais.length > 1) ||
                                    (alvo.distanciasVeterinarias &&
                                      alvo.distanciasVeterinarias.length > 1)) && (
                                    <div className="text-[10px] text-slate-400 space-y-0.5 pt-0.5">
                                      {alvo.distanciasHospitais &&
                                        alvo.distanciasHospitais.length > 1 && (
                                          <div>
                                            Outros hospitais:{' '}
                                            {alvo.distanciasHospitais
                                              .slice(1)
                                              .map(
                                                d =>
                                                  `${d.nome}${d.cidade ? ` (${d.cidade})` : ''}: ${d.distanciaKm} km (${d.tempoMin} min)`
                                              )
                                              .join(' • ')}
                                          </div>
                                        )}
                                      {alvo.distanciasVeterinarias &&
                                        alvo.distanciasVeterinarias.length > 1 && (
                                          <div>
                                            Outras clínicas vet:{' '}
                                            {alvo.distanciasVeterinarias
                                              .slice(1)
                                              .map(
                                                d =>
                                                  `${d.nome}${d.cidade ? ` (${d.cidade})` : ''}: ${d.distanciaKm} km (${d.tempoMin} min)`
                                              )
                                              .join(' • ')}
                                          </div>
                                        )}
                                    </div>
                                  )}
                                </div>
                              )}

                            {/* Fotos do Imóvel */}
                            <div className="space-y-1.5">
                              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer font-bold">
                                <Upload className="w-3.5 h-3.5 text-amber-400" />
                                <span>Importar Foto(s) do Imóvel</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  className="hidden"
                                  onChange={e => handleUploadPropertyPhotos(alvo.id, e.target.files)}
                                />
                              </label>
                              {alvo.fotosImovel.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {alvo.fotosImovel.map((src, fIdx) => (
                                    <div key={fIdx} className="relative group">
                                      <img
                                        src={src}
                                        alt="Imóvel"
                                        className="w-20 h-16 object-cover rounded-lg border border-slate-700"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setForm(prev => ({
                                            ...prev,
                                            alvos: prev.alvos.map(a =>
                                              a.id === alvo.id
                                                ? {
                                                    ...a,
                                                    fotosImovel: a.fotosImovel.filter(
                                                      (_, i) => i !== fIdx
                                                    )
                                                  }
                                                : a
                                            )
                                          }))
                                        }
                                        className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-red-600 text-white"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {(alvo.endereco || (alvo.lat != null && alvo.lng != null)) && (
                            <QrNavPreview lat={alvo.lat} lng={alvo.lng} address={alvo.endereco} />
                          )}
                        </div>

                        {/* Indivíduos (Alvos) neste endereço */}
                        <div className="space-y-2 pt-2 border-t border-slate-800">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-200">
                              Alvos / Indivíduos neste Endereço ({alvo.pessoas.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddPessoaToAlvo(alvo.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold"
                            >
                              + Adicionar Outro Alvo no Mesmo Endereço
                            </button>
                          </div>

                          {alvo.pessoas.map((pessoa, pIdx) => {
                            const tipoMandadoAtual = resolvePessoaTipoMandado(pessoa);
                            return (
                              <div
                                key={pessoa.id}
                                className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-bold text-amber-300">
                                    Alvo #{idx + 1}.{pIdx + 1}
                                  </span>
                                  {alvo.pessoas.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setForm(prev => ({
                                          ...prev,
                                          alvos: prev.alvos.map(a =>
                                            a.id === alvo.id
                                              ? {
                                                  ...a,
                                                  pessoas: a.pessoas.filter(p => p.id !== pessoa.id)
                                                }
                                              : a
                                          )
                                        }))
                                      }
                                      className="text-red-400 hover:text-red-300"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                  <input
                                    type="text"
                                    value={pessoa.nome}
                                    onChange={e =>
                                      setForm(prev => ({
                                        ...prev,
                                        alvos: prev.alvos.map(a =>
                                          a.id === alvo.id
                                            ? {
                                                ...a,
                                                pessoas: a.pessoas.map(p =>
                                                  p.id === pessoa.id
                                                    ? { ...p, nome: e.target.value }
                                                    : p
                                                )
                                              }
                                            : a
                                        )
                                      }))
                                    }
                                    placeholder="Nome completo do alvo"
                                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                  />
                                  <input
                                    type="text"
                                    value={pessoa.cpf}
                                    onChange={e =>
                                      setForm(prev => ({
                                        ...prev,
                                        alvos: prev.alvos.map(a =>
                                          a.id === alvo.id
                                            ? {
                                                ...a,
                                                pessoas: a.pessoas.map(p =>
                                                  p.id === pessoa.id
                                                    ? { ...p, cpf: formatCpfInput(e.target.value) }
                                                    : p
                                                )
                                              }
                                            : a
                                        )
                                      }))
                                    }
                                    placeholder="CPF do alvo"
                                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono"
                                  />
                                  <select
                                    value={pessoa.grauRisco}
                                    onChange={e =>
                                      setForm(prev => ({
                                        ...prev,
                                        alvos: prev.alvos.map(a =>
                                          a.id === alvo.id
                                            ? {
                                                ...a,
                                                pessoas: a.pessoas.map(p =>
                                                  p.id === pessoa.id
                                                    ? {
                                                        ...p,
                                                        grauRisco: e.target
                                                          .value as PopAlvoGrauRisco
                                                      }
                                                    : p
                                                )
                                              }
                                            : a
                                        )
                                      }))
                                    }
                                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                  >
                                    {GRAUS_RISCO.map(r => (
                                      <option key={r} value={r}>
                                        Grau de Risco: {r}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={tipoMandadoAtual}
                                    onChange={e => {
                                      const nextMandado = e.target.value as PopAlvoMandadoTipo;
                                      setForm(prev => ({
                                        ...prev,
                                        alvos: prev.alvos.map(a =>
                                          a.id === alvo.id
                                            ? {
                                                ...a,
                                                pessoas: a.pessoas.map(p =>
                                                  p.id === pessoa.id
                                                    ? {
                                                        ...p,
                                                        tipoMandado: nextMandado,
                                                        situacao: buildLegacySituacao(
                                                          possuiBusca,
                                                          nextMandado
                                                        )
                                                      }
                                                    : p
                                                )
                                              }
                                            : a
                                        )
                                      }));
                                    }}
                                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                  >
                                    {MANDADO_PESSOA_OPCOES.map(opt => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer font-bold text-[11px]">
                                    <Upload className="w-3 h-3 text-rose-400" />
                                    <span>Foto(s) do Alvo</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      multiple
                                      className="hidden"
                                      onChange={e =>
                                        handleUploadTargetPhotos(alvo.id, pessoa.id, e.target.files)
                                      }
                                    />
                                  </label>
                                  {pessoa.fotosAlvo.map((src, fIdx) => (
                                    <div key={fIdx} className="relative">
                                      <img
                                        src={src}
                                        alt="Alvo"
                                        className="w-12 h-12 object-cover rounded-lg border border-slate-700"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setForm(prev => ({
                                            ...prev,
                                            alvos: prev.alvos.map(a =>
                                              a.id === alvo.id
                                                ? {
                                                    ...a,
                                                    pessoas: a.pessoas.map(p =>
                                                      p.id === pessoa.id
                                                        ? {
                                                            ...p,
                                                            fotosAlvo: p.fotosAlvo.filter(
                                                              (_, i) => i !== fIdx
                                                            )
                                                          }
                                                        : p
                                                    )
                                                  }
                                                : a
                                            )
                                          }))
                                        }
                                        className="absolute -top-1 -right-1 p-0.5 rounded-full bg-red-600 text-white"
                                      >
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Guia do Alvo (Usuário do Departamento vinculado à Unidade do Usuário) */}
                        <div className="space-y-2 pt-2 border-t border-slate-800">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                              <Compass className="w-4 h-4" />
                              <span>
                                Guia do Alvo (Responsável pela Navegação — Policial do Departamento)
                              </span>
                            </span>
                            {alvo.guia && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm(prev => ({
                                    ...prev,
                                    alvos: prev.alvos.map(a =>
                                      a.id === alvo.id ? { ...a, guia: null } : a
                                    )
                                  }))
                                }
                                className="text-[11px] text-red-400 hover:text-red-300 font-bold inline-flex items-center gap-1"
                              >
                                <X className="w-3.5 h-3.5" /> Remover Guia
                              </button>
                            )}
                          </div>
                          <select
                            value={alvo.guia?.userId || ''}
                            onChange={e => {
                              const selectedUser = departmentGuideUsers.find(
                                u => u.id === e.target.value
                              );
                              const userUnit = selectedUser?.unitId
                                ? units.find(u => u.id === selectedUser.unitId)
                                : null;
                              const nextGuia: PopAlvoGuia | null = selectedUser
                                ? {
                                    userId: selectedUser.id,
                                    name: selectedUser.name,
                                    masp: selectedUser.masp || '',
                                    cargo: selectedUser.cargo || '',
                                    unitId: selectedUser.unitId || '',
                                    unitName: userUnit?.sigla
                                      ? `${userUnit.sigla} — ${userUnit.name}`
                                      : userUnit?.name || ''
                                  }
                                : null;
                              setForm(prev => ({
                                ...prev,
                                alvos: prev.alvos.map(a =>
                                  a.id === alvo.id ? { ...a, guia: nextGuia } : a
                                )
                              }));
                            }}
                            className="w-full md:w-[440px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                          >
                            <option value="">Sem guia selecionado (opcional)...</option>
                            {departmentGuideUsers.map(u => {
                              const uUnit = u.unitId ? units.find(x => x.id === u.unitId) : null;
                              const unitTag = uUnit
                                ? ` — ${uUnit.sigla || formatCoeLabelForReports(uUnit.name)}`
                                : '';
                              return (
                                <option key={u.id} value={u.id}>
                                  {u.name}
                                  {u.masp ? ` (MASP ${u.masp})` : ''}
                                  {unitTag}
                                </option>
                              );
                            })}
                          </select>
                          {alvo.guia && (
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 font-semibold">
                              <Compass className="w-3.5 h-3.5 text-cyan-400" />
                              <span>
                                Guia: {alvo.guia.name}
                                {alvo.guia.masp ? ` (MASP ${alvo.guia.masp})` : ''}
                                {alvo.guia.unitName
                                  ? ` — ${formatCoeLabelForReports(alvo.guia.unitName)}`
                                  : ''}
                              </span>
                            </div>
                          )}
                        </div>
                        </>
                        )}

                        {/* Grupo Equipe por Alvo + Policiais Designados para este Alvo */}
                        <div className="space-y-3 pt-2 border-t border-slate-800">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-200">
                              Grupo Equipe deste Alvo ({alvo.equipes.length})
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleAddEquipeToAlvo(alvo.id, 'UNIDADE')}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold"
                              >
                                + Equipe da Unidade
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddEquipeToAlvo(alvo.id, 'DEPARTAMENTO')}
                                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold"
                              >
                                + Unidade do Departamento
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddEquipeToAlvo(alvo.id, 'EXTERNO')}
                                className="px-2.5 py-1 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold"
                              >
                                + Departamento Externo
                              </button>
                            </div>
                          </div>

                          {/* Designação Individual de Policiais/Usuários para este Alvo */}
                          {(() => {
                            const searchQ = (targetMemberSearch[alvo.id] || '').trim().toLowerCase();
                            const poolUsers = isGeral ? allUsers : departmentGuideUsers;
                            const assignedIds = new Set(
                              (alvo.equipes || []).flatMap(eq => (eq.membros || []).map(m => m.userId))
                            );
                            const filteredCandidates = poolUsers.filter(u => {
                              if (assignedIds.has(u.id)) return false;
                              if (!searchQ) return true;
                              const uUnit = u.unitId ? units.find(x => x.id === u.unitId) : null;
                              const hay = `${u.name || ''} ${u.masp || ''} ${u.cargo || ''} ${uUnit?.sigla || ''} ${uUnit?.name || ''}`.toLowerCase();
                              return hay.includes(searchQ);
                            });
                            const assignedList = (alvo.equipes || []).flatMap(eq =>
                              (eq.membros || []).map(m => ({ ...m, equipeId: eq.id }))
                            );

                            return (
                              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-emerald-300 inline-flex items-center gap-1.5">
                                    <Users className="w-3.5 h-3.5" />
                                    <span>
                                      Policiais / Usuários que irão neste Alvo ({assignedList.length})
                                    </span>
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    Policiais citados aqui poderão vincular este POP no módulo Operações
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={targetMemberSearch[alvo.id] || ''}
                                    onChange={e =>
                                      setTargetMemberSearch(prev => ({
                                        ...prev,
                                        [alvo.id]: e.target.value
                                      }))
                                    }
                                    placeholder="Filtrar policial por nome, MASP, cargo ou unidade..."
                                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                  />
                                  <select
                                    value=""
                                    onChange={e => {
                                      if (e.target.value) {
                                        handleAddMemberToAlvo(alvo.id, e.target.value);
                                      }
                                    }}
                                    className="bg-slate-950 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold"
                                  >
                                    <option value="">
                                      + Selecionar policial para este alvo ({filteredCandidates.length} disponíveis)...
                                    </option>
                                    {filteredCandidates.map(u => {
                                      const uUnit = u.unitId ? units.find(x => x.id === u.unitId) : null;
                                      const unitTag = uUnit
                                        ? ` — ${uUnit.sigla || formatCoeLabelForReports(uUnit.name)}`
                                        : '';
                                      return (
                                        <option key={u.id} value={u.id}>
                                          {u.name}
                                          {u.masp ? ` (MASP ${u.masp})` : ''}
                                          {u.cargo ? ` • ${u.cargo}` : ''}
                                          {unitTag}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>

                                {assignedList.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {assignedList.map(m => {
                                      const fullUser = allUsers.find(x => x.id === m.userId);
                                      const mUnit = fullUser?.unitId
                                        ? units.find(x => x.id === fullUser.unitId)
                                        : null;
                                      return (
                                        <span
                                          key={`${m.equipeId}-${m.userId}`}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold"
                                        >
                                          <span>
                                            {m.name}
                                            {m.masp ? ` (${m.masp})` : ''}
                                            {mUnit?.sigla ? ` • ${mUnit.sigla}` : ''}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleRemoveMemberFromAlvo(alvo.id, m.equipeId, m.userId)
                                            }
                                            className="text-red-300 hover:text-red-200"
                                            title="Remover policial deste alvo"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {alvo.equipes.map(eq => (
                            <div
                              key={eq.id}
                              className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex flex-wrap items-center gap-2"
                            >
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-black uppercase text-amber-300">
                                {eq.origem === 'EXTERNO' ? 'DEPT. EXTERNO' : eq.origem}
                              </span>

                              {eq.origem === 'UNIDADE' && (
                                <select
                                  value={eq.equipeUnidadeId || ''}
                                  onChange={e => {
                                    const found = unitEquipes.find(x => x.id === e.target.value);
                                    setForm(prev => ({
                                      ...prev,
                                      alvos: prev.alvos.map(a =>
                                        a.id === alvo.id
                                          ? {
                                              ...a,
                                              equipes: a.equipes.map(x =>
                                                x.id === eq.id
                                                  ? {
                                                      ...x,
                                                      equipeUnidadeId: found?.id || '',
                                                      equipeNome: found?.nome || activeUnitName,
                                                      unitId: effectiveUnitId,
                                                      unitName: activeUnitName,
                                                      membros: found
                                                        ? (found.membros || []).map(m => ({
                                                            userId: m.userId,
                                                            name: m.userName,
                                                            masp: m.userMasp,
                                                            cargo: m.userCargo
                                                          }))
                                                        : x.membros || []
                                                    }
                                                  : x
                                              )
                                            }
                                          : a
                                      )
                                    }));
                                  }}
                                  className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                >
                                  <option value="">
                                    {eq.membros && eq.membros.length > 0
                                      ? `${eq.equipeNome || activeUnitName || 'Equipe Designada'} (${eq.membros.length} policial(is) selecionado(s))`
                                      : 'Selecione uma equipe cadastrada da unidade (ou use os policiais acima)...'}
                                  </option>
                                  {unitEquipes.map(ue => (
                                    <option key={ue.id} value={ue.id}>
                                      {ue.nome} ({ue.membros?.length || 0} membros)
                                    </option>
                                  ))}
                                </select>
                              )}

                              {eq.origem === 'DEPARTAMENTO' && (
                                <div className="flex-1 flex flex-wrap items-center gap-2 min-w-[260px]">
                                  <select
                                    value={eq.unitId || ''}
                                    onChange={e => {
                                      const u = units.find(x => x.id === e.target.value);
                                      setForm(prev => ({
                                        ...prev,
                                        alvos: prev.alvos.map(a =>
                                          a.id === alvo.id
                                            ? {
                                                ...a,
                                                equipes: a.equipes.map(x =>
                                                  x.id === eq.id
                                                    ? {
                                                        ...x,
                                                        departmentId: effectiveDeptId,
                                                        departmentName: activeDeptName,
                                                        unitId: u?.id || '',
                                                        unitName: u?.name || ''
                                                      }
                                                    : x
                                                )
                                              }
                                            : a
                                        )
                                      }));
                                    }}
                                    className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                  >
                                    <option value="">Selecione unidade / divisão / coordenação...</option>
                                    {(form.tipoPop === 'APOIO' ? sameDeptAllUnits : sameDeptOtherUnits).map(u => (
                                      <option key={u.id} value={u.id}>
                                        {u.sigla ? `${u.sigla} — ` : ''}
                                        {formatCoeLabelForReports(u.name)}
                                      </option>
                                    ))}
                                  </select>
                                  <label className="inline-flex items-center gap-1.5 bg-slate-950 border border-cyan-500/40 rounded-lg px-2 py-1 text-[11px] text-cyan-200 font-bold">
                                    <span>Qtd. Policiais:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={eq.quantidadePoliciais ?? ''}
                                      onChange={e => {
                                        const val = e.target.value ? Math.max(1, Number(e.target.value)) : undefined;
                                        setForm(prev => ({
                                          ...prev,
                                          alvos: prev.alvos.map(a =>
                                            a.id === alvo.id
                                              ? {
                                                  ...a,
                                                  equipes: a.equipes.map(x =>
                                                    x.id === eq.id
                                                      ? { ...x, quantidadePoliciais: val }
                                                      : x
                                                  )
                                                }
                                              : a
                                          )
                                        }));
                                      }}
                                      placeholder="Ex: 4"
                                      className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-slate-100 text-center font-mono"
                                    />
                                  </label>
                                  {(eq.viaturas || []).length > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[10px] font-bold">
                                      VTR: {(eq.viaturas || []).map(v => v.placa).filter(Boolean).join(', ')}
                                    </span>
                                  )}
                                  {(eq.membros || []).length > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-[10px] font-bold">
                                      {(eq.membros || []).length} policial(is) designado(s)
                                    </span>
                                  )}
                                </div>
                              )}

                              {eq.origem === 'EXTERNO' && (
                                <select
                                  value={eq.departmentId || ''}
                                  onChange={e => {
                                    const d = departments.find(x => x.id === e.target.value);
                                    setForm(prev => ({
                                      ...prev,
                                      alvos: prev.alvos.map(a =>
                                        a.id === alvo.id
                                          ? {
                                              ...a,
                                              equipes: a.equipes.map(x =>
                                                x.id === eq.id
                                                  ? {
                                                      ...x,
                                                      departmentId: d?.id || '',
                                                      departmentName: d?.name || '',
                                                      unitId: '',
                                                      unitName: ''
                                                    }
                                                  : x
                                              )
                                            }
                                          : a
                                      )
                                    }));
                                  }}
                                  className="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                >
                                  <option value="">Selecione o departamento externo...</option>
                                  {(otherDepartments.some(d => d.id === eq.departmentId)
                                    ? otherDepartments
                                    : departments
                                  ).map(d => (
                                    <option key={d.id} value={d.id}>
                                      {formatCoeLabelForReports(d.name)}
                                    </option>
                                  ))}
                                </select>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  setForm(prev => ({
                                    ...prev,
                                    alvos: prev.alvos.map(a =>
                                      a.id === alvo.id
                                        ? { ...a, equipes: a.equipes.filter(x => x.id !== eq.id) }
                                        : a
                                    )
                                  }))
                                }
                                className="p-1 text-red-400 hover:bg-red-500/10 rounded-lg"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CONTATO PARA LOGÍSTICA */}
          <div className="bg-slate-900 border border-sky-500/30 rounded-2xl p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-sky-400 flex items-center gap-2">
                  <Phone className="w-4 h-4" />
                  <span>Contato para Logística</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Todos os usuários vinculados ao POP de Gerência ou Apoio visualizarão Cargo, Nome e Telefone do policial selecionado.
                </p>
              </div>
              {form.contatoLogistica && (
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, contatoLogistica: null }))}
                  className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-[11px] font-bold"
                >
                  Remover Contato
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Filtrar policial (nome, MASP ou cargo)
                </label>
                <input
                  type="text"
                  value={logisticsSearchTerm}
                  onChange={e => setLogisticsSearchTerm(e.target.value)}
                  placeholder="Digite para filtrar a lista..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Selecionar Policial para Logística
                </label>
                <select
                  value={form.contatoLogistica?.userId || ''}
                  onChange={e => {
                    const uid = e.target.value;
                    if (!uid) {
                      setForm(prev => ({ ...prev, contatoLogistica: null }));
                      return;
                    }
                    const u = allUsers.find(x => x.id === uid);
                    if (!u) return;
                    const unitObj = units.find(un => un.id === u.unitId);
                    setForm(prev => ({
                      ...prev,
                      contatoLogistica: {
                        userId: u.id,
                        name: u.name,
                        cargo: u.cargo || '',
                        telefone: u.phone || '',
                        masp: u.masp || '',
                        unitName: unitObj?.name || ''
                      }
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                >
                  <option value="">-- Nenhum selecionado --</option>
                  {allUsers
                    .filter(u => {
                      const q = logisticsSearchTerm.trim().toLowerCase();
                      if (!q) return true;
                      return `${u.name || ''} ${u.masp || ''} ${u.cargo || ''}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
                    .map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                        {u.cargo ? ` — ${u.cargo}` : ''}
                        {u.phone ? ` (${u.phone})` : ''}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {form.contatoLogistica && (
              <div className="bg-sky-950/30 border border-sky-500/30 rounded-xl p-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-sky-300 mb-1">Cargo</label>
                  <input
                    type="text"
                    value={form.contatoLogistica.cargo}
                    onChange={e =>
                      setForm(prev =>
                        prev.contatoLogistica
                          ? { ...prev, contatoLogistica: { ...prev.contatoLogistica, cargo: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="Cargo do policial"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase font-bold text-sky-300 mb-1">Nome</label>
                  <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100 font-bold">
                    {form.contatoLogistica.name}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] uppercase font-bold text-sky-300 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={form.contatoLogistica.telefone}
                    onChange={e =>
                      setForm(prev =>
                        prev.contatoLogistica
                          ? { ...prev, contatoLogistica: { ...prev.contatoLogistica, telefone: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="(31) 99999-9999"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          {/* LOCAIS DE ENCERRAMENTO (DELEGACIAS / CENTRAIS DE PLANTÃO) */}
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                  <Flag className="w-4 h-4" />
                  <span>Locais de Encerramento ({form.locaisEncerramento.length})</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Defina um ou mais locais de encerramento (delegacias/centrais) e o tipo de atendimento. Usado pelas equipes no Relatório de Operações para selecionar onde encerraram e calcular a quilometragem.
                </p>
              </div>
              <button
                type="button"
                onClick={addLocalEncerramento}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-extrabold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar Local de Encerramento</span>
              </button>
            </div>

            {form.locaisEncerramento.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic">
                Nenhum local de encerramento adicionado. Clique em "Adicionar Local de Encerramento" para incluir delegacias ou pontos de encerramento.
              </p>
            ) : (
              <div className="space-y-3">
                {form.locaisEncerramento.map((loc, idx) => {
                  const candKey = `enc:${loc.id}`;
                  const cands = addressCandidates[candKey] || [];
                  return (
                    <div
                      key={loc.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-emerald-300 uppercase">
                          Local de Encerramento #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLocalEncerramento(loc.id)}
                          className="p-1 text-red-400 hover:bg-red-500/10 rounded-lg"
                          title="Remover local"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">
                            Nome do Local / Delegacia
                          </label>
                          <input
                            type="text"
                            value={loc.nome}
                            onChange={e => updateLocalEncerramento(loc.id, { nome: e.target.value })}
                            placeholder="Ex.: Central de Flagrantes / DEPLAN / Delegacia Regional"
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">
                            Descrição do Encerramento
                          </label>
                          <select
                            value={loc.tipoDescricao}
                            onChange={e =>
                              updateLocalEncerramento(loc.id, {
                                tipoDescricao: e.target.value as PopLocalEncerramentoTipo
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-semibold"
                          >
                            {POP_LOCAL_ENCERRAMENTO_TIPOS.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-slate-400 font-semibold mb-1">
                          Endereço Completo
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={loc.endereco}
                            onChange={e => updateLocalEncerramento(loc.id, { endereco: e.target.value })}
                            placeholder="Logradouro, número, bairro, cidade - UF"
                            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={geocodingKey === candKey}
                            onClick={() => handleGeocodeLocalEncerramento(loc.id)}
                            className="px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                          >
                            {geocodingKey === candKey ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Search className="w-3.5 h-3.5" />
                            )}
                            <span>Localizar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMapPickerState({
                                kind: 'local_encerramento',
                                localEncerramentoId: loc.id,
                                title: `Marcar Local de Encerramento #${idx + 1}`,
                                initialAddress: loc.endereco || loc.nome,
                                initialCity: loc.cidade || form.cidadesOperacao[0]?.municipio || form.cidadeBriefing,
                                initialUf: loc.uf || form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG',
                                initialLat: loc.lat,
                                initialLng: loc.lng
                              })
                            }
                            className="px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <MapIcon className="w-3.5 h-3.5" />
                            <span>Marcar no Mapa</span>
                          </button>
                        </div>

                        {cands.length > 1 && (
                          <div className="mt-2 bg-slate-900 border border-cyan-500/30 rounded-lg p-2 space-y-1">
                            <div className="text-[10px] font-bold uppercase text-cyan-300">
                              Selecione o endereço exato:
                            </div>
                            {cands.map((cand, cIdx) => (
                              <button
                                key={cIdx}
                                type="button"
                                onClick={() => {
                                  updateLocalEncerramento(loc.id, {
                                    endereco: cand.formattedAddress,
                                    cidade: cand.city || loc.cidade,
                                    uf: cand.state || loc.uf,
                                    lat: Number(cand.lat.toFixed(6)),
                                    lng: Number(cand.lng.toFixed(6))
                                  });
                                  setAddressCandidates(prev => {
                                    const next = { ...prev };
                                    delete next[candKey];
                                    return next;
                                  });
                                }}
                                className="w-full text-left px-2 py-1 rounded hover:bg-slate-800 text-[11px] text-slate-200"
                              >
                                {cand.formattedAddress}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div className="flex-1 w-full space-y-1">
                          <input
                            type="text"
                            value={loc.observacao || ''}
                            onChange={e => updateLocalEncerramento(loc.id, { observacao: e.target.value })}
                            placeholder="Observação adicional (opcional)"
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-200"
                          />
                          {loc.lat != null && loc.lng != null && (
                            <div className="font-mono text-[10px] text-emerald-300">
                              Coordenadas: {Number(loc.lat).toFixed(6)}, {Number(loc.lng).toFixed(6)}
                            </div>
                          )}
                        </div>
                        {(loc.lat != null || loc.endereco) && (
                          <QrNavPreview lat={loc.lat} lng={loc.lng} address={loc.endereco || loc.nome} compact />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* INFORMAÇÕES COMPLEMENTARES E OBSERVAÇÕES */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
            <h3 className="font-extrabold uppercase tracking-wider text-amber-400">
              Informações Complementares e Observações
            </h3>
            {form.tipoPop === 'GERENCIA' && (
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Informações Complementares
                </label>
                <textarea
                  rows={3}
                  value={form.informacoesComplementares}
                  onChange={e =>
                    setForm(prev => ({ ...prev, informacoesComplementares: e.target.value }))
                  }
                  placeholder="Informações táticas, frequências, pontos de apoio, restrições..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>
            )}
            <div>
              <label className="block text-slate-400 font-semibold mb-1">Observações</label>
              <textarea
                rows={3}
                value={form.observacoes}
                onChange={e => setForm(prev => ({ ...prev, observacoes: e.target.value }))}
                placeholder="Observações gerais da operação ou equipe..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setEditingPop(null);
                  setViewMode('ATIVOS');
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold shadow inline-flex items-center gap-2"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{editingPop ? 'Salvar Alterações do POP' : 'Salvar POP'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* VIEW 3: HISTÓRICO DE POPs (SEPARADO APOIO/GERÊNCIA + MÊS/ANO)     */}
      {/* ================================================================= */}
      {viewMode === 'HISTORICO' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-100 uppercase tracking-wide">
                Histórico de POPs ({historyPopsForUser.length})
              </h3>
              <p className="text-xs text-slate-400">
                Exibe POPs em que você é criador ou integrante de equipe. Meses anteriores e anos encerrados ficam automaticamente organizados em abas ocultas expansíveis.
              </p>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setHistoryTipoTab('GERENCIA')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  historyTipoTab === 'GERENCIA'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                POPs de Gerência
              </button>
              <button
                type="button"
                onClick={() => setHistoryTipoTab('APOIO')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  historyTipoTab === 'APOIO'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                POPs de Apoio
              </button>
            </div>
          </div>

          {/* Mês Atual do Ano Vigente */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase text-amber-400">
              {MESES_PT[nowBr.month - 1]} / {nowBr.year} (Mês Atual — {historyBuckets.currentMonthItems.length})
            </div>
            {historyBuckets.currentMonthItems.length === 0 ? (
              <p className="text-xs text-slate-500 italic">
                Nenhum POP deste tipo registrado no mês vigente.
              </p>
            ) : (
              <div className="space-y-2.5">
                {historyBuckets.currentMonthItems.map(p => renderPopCard(p, p.status === 'ABERTO'))}
              </div>
            )}
          </div>

          {/* Meses Anteriores do Ano Vigente (Abas Ocultas / Recolhidas) */}
          {historyBuckets.currentYearPastMonths.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-slate-800">
              <div className="text-xs font-extrabold uppercase text-slate-400">
                Meses Anteriores de {nowBr.year} (Clique para expandir)
              </div>
              {historyBuckets.currentYearPastMonths.map(([monthNum, list]) => {
                const key = `${historyTipoTab}-${nowBr.year}-${monthNum}`;
                const isOpen = Boolean(openMonthGroups[key]);
                return (
                  <div key={key} className="border border-slate-800 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenMonthGroups(prev => ({ ...prev, [key]: !isOpen }))}
                      className="w-full px-4 py-2.5 bg-slate-950 hover:bg-slate-800/70 flex items-center justify-between text-xs font-bold text-slate-200"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-amber-400" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        )}
                        <span>
                          {MESES_PT[monthNum - 1] || `Mês ${monthNum}`} / {nowBr.year}
                        </span>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px]">
                        {list.length} POP{list.length === 1 ? '' : 's'}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="p-3 space-y-2.5 bg-slate-900/50">
                        {list.map(p => renderPopCard(p, p.status === 'ABERTO'))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Anos Anteriores (Abas Anuais Ocultas / Recolhidas após virada do ano) */}
          {historyBuckets.pastYears.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-slate-800">
              <div className="text-xs font-extrabold uppercase text-slate-400">
                Arquivo de Anos Anteriores (Clique no ano para expandir)
              </div>
              {historyBuckets.pastYears.map(yr => {
                const yearKey = `${historyTipoTab}-YEAR-${yr.year}`;
                const yearOpen = Boolean(openYearGroups[yearKey]);
                return (
                  <div key={yearKey} className="border border-slate-800 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenYearGroups(prev => ({ ...prev, [yearKey]: !yearOpen }))
                      }
                      className="w-full px-4 py-3 bg-slate-950 hover:bg-slate-800/70 flex items-center justify-between text-xs font-extrabold text-amber-300"
                    >
                      <span className="inline-flex items-center gap-2">
                        {yearOpen ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                        <Archive className="w-4 h-4" />
                        <span>Ano {yr.year}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono text-[10px]">
                        {yr.total} POP{yr.total === 1 ? '' : 's'}
                      </span>
                    </button>
                    {yearOpen && (
                      <div className="p-3 space-y-2 bg-slate-900/40">
                        {yr.months.map(([monthNum, list]) => {
                          const mKey = `${historyTipoTab}-${yr.year}-${monthNum}`;
                          const mOpen = Boolean(openMonthGroups[mKey]);
                          return (
                            <div
                              key={mKey}
                              className="border border-slate-800 rounded-xl overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenMonthGroups(prev => ({ ...prev, [mKey]: !mOpen }))
                                }
                                className="w-full px-3.5 py-2 bg-slate-950 hover:bg-slate-800/60 flex items-center justify-between text-xs font-bold text-slate-200"
                              >
                                <span className="inline-flex items-center gap-2">
                                  {mOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                  <span>
                                    {MESES_PT[monthNum - 1] || `Mês ${monthNum}`} / {yr.year}
                                  </span>
                                </span>
                                <span className="font-mono text-[10px] text-amber-300">
                                  {list.length}
                                </span>
                              </button>
                              {mOpen && (
                                <div className="p-3 space-y-2">
                                  {list.map(p => renderPopCard(p, p.status === 'ABERTO'))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO: ENCERRAR POP -> RELATÓRIO DE OPERAÇÃO */}
      {confirmClosePop && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
                <Flag className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-100">
                  Encerrar POP e Gerar Relatório de Operação
                </h3>
                <p className="text-xs text-slate-400">
                  {confirmClosePop.codigoUnico || confirmClosePop.tituloPop || 'POP selecionado'}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ao confirmar, este POP será encerrado (não poderá mais ser alterado) e você será direcionado diretamente para o <strong>Relatório de Operações</strong> já preenchido com os dados herdados do POP.
            </p>
            {confirmClosePop.tipoPop === 'GERENCIA' && (confirmClosePop.apoiosAbertosCount || 0) > 0 && (
              <div className="bg-red-950/60 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  Não é possível encerrar este POP de Gerência agora: ainda existem{' '}
                  <strong>{confirmClosePop.apoiosAbertosCount}</strong> POP(s) de Apoio em aberto.
                  Encerre todos os POPs de Apoio primeiro (ou conclua as operações das equipes de apoio).
                </span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isClosingPop}
                onClick={() => setConfirmClosePop(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  isClosingPop ||
                  (confirmClosePop.tipoPop === 'GERENCIA' && (confirmClosePop.apoiosAbertosCount || 0) > 0)
                }
                onClick={handleConfirmClosePop}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                {isClosingPop ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Confirmar e Ir para Operação</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE VISUALIZAÇÃO COMPLETA DO POP (COM QR CODES E NAVEGAR) */}
      {viewingPop && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black uppercase">
                    {viewingPop.tipoPop === 'GERENCIA' ? 'POP de Gerência' : 'POP de Apoio'}
                  </span>
                  {viewingPop.codigoUnico && (
                    <span className="font-mono text-sm font-black text-amber-300">
                      {viewingPop.codigoUnico}
                    </span>
                  )}
                  {viewingPop.popReferenciaCodigo && (
                    <span className="font-mono text-xs text-cyan-300">
                      Ref.: {viewingPop.popReferenciaCodigo}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-extrabold text-slate-100 mt-1">
                  {viewingPop.tituloPop || 'Planejamento Operacional Policial'}
                </h3>
                <p className="text-slate-400">
                  {formatCoeLabelForReports(viewingPop.unidadeCriadoraNome)} • Criado por{' '}
                  {viewingPop.criadorNome} ({viewingPop.criadorMasp || '-'})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {viewingPop.viewerCanCreateApoio && viewingPop.status === 'ABERTO' && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetPop = viewingPop;
                      setViewingPop(null);
                      handleStartApoioFromGerencia(targetPop);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Criar POP de Apoio
                  </button>
                )}
                {viewingPop.viewerCanDesignateUnitTeam && viewingPop.status === 'ABERTO' && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetPop = viewingPop;
                      setViewingPop(null);
                      setDesignatingPop(targetPop);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold inline-flex items-center gap-1"
                  >
                    <Users className="w-3.5 h-3.5" /> Designar Equipe e Viatura
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => printPopDocument(viewingPop, { isAircraftView: unitHasAircraft })}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" /> Imprimir
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(viewingPop)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPop(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {viewingPop.alvosSigilosos && (
              <div className="bg-amber-950/35 border border-amber-500/50 rounded-xl p-3.5 flex items-start gap-2.5 text-amber-200">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-extrabold text-amber-300">
                    Sigilo Operacional Ativo — Dados dos Alvos Protegidos
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Somente a equipe e os guias da unidade criadora do POP de Gerência visualizam endereço, cidade, nome, CPF e fotos dos alvos antes do horário de liberação. Para sua visualização estão disponíveis o local do briefing, a quantidade de endereços ({(viewingPop.alvos || []).length}), a quantidade de alvos por endereço e suas periculosidades. As informações completas serão liberadas automaticamente 30 minutos após o horário do briefing.
                  </p>
                </div>
              </div>
            )}

            {/* Briefing + QR */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-amber-400 uppercase">Briefing e Operação</div>
                <div>
                  <strong>Data/Hora Briefing:</strong> {formatDateBr(viewingPop.dataBriefing)} às{' '}
                  {viewingPop.horaBriefing || '-'}
                </div>
                {viewingPop.dataSaidaUnidade && (
                  <div>
                    <strong>Saída da Unidade:</strong> {formatDateBr(viewingPop.dataSaidaUnidade)} às{' '}
                    {viewingPop.horaSaidaUnidade || '-'}
                  </div>
                )}
                <div>
                  <strong>Local Briefing:</strong>{' '}
                  {viewingPop.enderecoBriefing ||
                    `${viewingPop.cidadeBriefing || '-'}/${viewingPop.estadoBriefing || 'MG'}`}
                </div>
                <div>
                  <strong>Cidades da Operação:</strong>{' '}
                  {viewingPop.cidadesOperacaoSigilosas || viewingPop.alvosSigilosos
                    ? 'Sigilo operacional (liberação 30 min após o briefing)'
                    : viewingPop.cidadeOperacaoDesconhecida
                    ? 'Não informada / sigilosa'
                    : (viewingPop.cidadesOperacao || [])
                        .map(c => `${c.municipio}/${c.uf}`)
                        .join(', ') || '-'}
                </div>
              </div>
              {(viewingPop.enderecoBriefing || viewingPop.briefingLat != null || viewingPop.cidadeBriefing) && (
                <QrNavPreview
                  lat={viewingPop.briefingLat}
                  lng={viewingPop.briefingLng}
                  address={
                    viewingPop.enderecoBriefing ||
                    `${viewingPop.cidadeBriefing || ''}/${viewingPop.estadoBriefing || 'MG'}`
                  }
                />
              )}
            </div>

            {/* Contato para Logística (visível para todos os vinculados ao POP de Gerência ou Apoio) */}
            {viewingPop.contatoLogistica &&
              (viewingPop.contatoLogistica.name || viewingPop.contatoLogistica.telefone) && (
                <div className="bg-sky-950/30 border border-sky-500/40 rounded-xl p-4">
                  <div className="font-bold text-sky-400 uppercase flex items-center gap-1.5 mb-2">
                    <Phone className="w-4 h-4" />
                    <span>Contato para Logística</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-200">
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Cargo</span>
                      <span className="font-bold">{viewingPop.contatoLogistica.cargo || '-'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Nome</span>
                      <span className="font-bold">{viewingPop.contatoLogistica.name || '-'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Telefone</span>
                      <span className="font-bold text-sky-300">
                        {viewingPop.contatoLogistica.telefone || '-'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

            {/* Demanda e Apoio Previsto */}
            {(normalizePopTiposDemanda(viewingPop).length > 0 ||
              viewingPop.origemDemanda ||
              (viewingPop.preveApoio &&
                ((viewingPop.unidadesApoio || []).length > 0 ||
                  (viewingPop.departamentosApoio || []).length > 0))) && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                <div className="font-bold text-amber-400 uppercase">Demanda e Apoio Previsto</div>
                {viewingPop.origemDemanda && (
                  <div>
                    <strong>Origem da Demanda:</strong> {viewingPop.origemDemanda}
                    {viewingPop.origemDemandaDescricao ? ` — ${viewingPop.origemDemandaDescricao}` : ''}
                  </div>
                )}
                {normalizePopTiposDemanda(viewingPop).length > 0 && (
                  <div>
                    <strong>Tipo(s) de Demanda:</strong>{' '}
                    {normalizePopTiposDemanda(viewingPop).join(' • ')}
                    {normalizePopTiposDemanda(viewingPop).includes('Escolta de materiais') &&
                    viewingPop.escoltaMaterialSubtipo
                      ? ` (Escolta: ${viewingPop.escoltaMaterialSubtipo})`
                      : ''}
                  </div>
                )}
                {viewingPop.preveApoio && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(viewingPop.unidadesApoio || []).map(u => (
                      <span
                        key={`vu-${u.unitId}`}
                        className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-bold"
                      >
                        {formatCoeLabelForReports(u.unitName)} ({formatCoeLabelForReports(u.departmentName)})
                      </span>
                    ))}
                    {(viewingPop.departamentosApoio || [])
                      .filter(
                        d =>
                          d.departmentId !== viewingPop.departamentoCriadorId &&
                          !(viewingPop.unidadesApoio || []).some(u => u.departmentId === d.departmentId)
                      )
                      .map(d => (
                        <span
                          key={`vd-${d.departmentId}`}
                          className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 font-bold"
                        >
                          Dept. Externo: {formatCoeLabelForReports(d.departmentName)}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Alvos */}
            {(viewingPop.alvos || []).length > 0 && (
              <div className="space-y-2">
                <div className="font-bold text-rose-400 uppercase">
                  Grupo de Alvos ({viewingPop.alvos.length})
                </div>
                {viewingPop.alvos.map((rawAlvo, idx) => {
                  const renderTeamChips = (equipesList: PopAlvoEquipe[]) => (
                    <div className="space-y-1 pt-1">
                      <strong className="text-slate-300">Equipes:</strong>
                      <div className="flex flex-wrap gap-1.5">
                        {equipesList.map(eq => {
                          const baseLabel =
                            eq.origem === 'UNIDADE'
                              ? eq.equipeNome || eq.unitName || 'Unidade'
                              : eq.origem === 'EXTERNO'
                              ? formatCoeLabelForReports(eq.departmentName || 'Departamento Externo')
                              : `${formatCoeLabelForReports(eq.departmentName || '')}${
                                  eq.unitName ? ` / ${formatCoeLabelForReports(eq.unitName)}` : ''
                                }`;
                          const quotaTxt =
                            eq.quantidadePoliciais && eq.quantidadePoliciais > 0
                              ? ` • Exigido: ${eq.quantidadePoliciais} pol.`
                              : '';
                          const vtrTxt =
                            eq.viaturas && eq.viaturas.length > 0
                              ? ` • VTR: ${eq.viaturas.map(v => v.placa || v.descricao).filter(Boolean).join(', ')}`
                              : '';
                          const membersTxt =
                            eq.membros && eq.membros.length > 0
                              ? ` [${eq.membros.map(m => (m.masp ? `${m.name} (${m.masp})` : m.name)).join(', ')}]`
                              : '';
                          return (
                            <span
                              key={eq.id}
                              className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
                            >
                              <strong className="text-cyan-300">{baseLabel}</strong>
                              <span className="text-amber-300">{quotaTxt}</span>
                              <span className="text-sky-300">{vtrTxt}</span>
                              <span className="text-emerald-300">{membersTxt}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );

                  if (rawAlvo.sigiloso) {
                    const qtd = rawAlvo.quantidadeAlvosNoEndereco ?? (rawAlvo.pessoas || []).length;
                    return (
                      <div
                        key={rawAlvo.id}
                        className="bg-amber-950/20 border border-amber-500/40 rounded-xl p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-amber-300 inline-flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Endereço Alvo #{idx + 1} (Sigiloso até 30 min após o briefing)</span>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-bold text-[11px]">
                            {qtd} alvo(s) neste endereço
                          </span>
                        </div>
                        {(rawAlvo.periculosidades || []).length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-slate-400 font-semibold">Periculosidade(s):</span>
                            {(rawAlvo.periculosidades || []).map((r, ri) => (
                              <span
                                key={`${rawAlvo.id}-vr-${ri}`}
                                className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                                  r === 'ALTO' || r === 'EXTREMO'
                                    ? 'bg-red-500/20 border-red-500/40 text-red-300'
                                    : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                }`}
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                        {(rawAlvo.equipes || []).length > 0 && renderTeamChips(rawAlvo.equipes)}
                      </div>
                    );
                  }

                  const a = enrichAlvoDistances(
                    rawAlvo,
                    viewingPop.briefingLat,
                    viewingPop.briefingLng,
                    viewingPop.hospitais || [],
                    viewingPop.clinicasVeterinarias || []
                  );
                  const possuiBusca = resolveAlvoPossuiMandadoBusca(a);
                  const nearestHosp = a.distanciasHospitais?.[0] || null;
                  const nearestVet = a.distanciasVeterinarias?.[0] || null;
                  return (
                    <div
                      key={a.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2"
                    >
                      <div className="flex flex-col sm:flex-row justify-between gap-3">
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-100">
                              Alvo #{idx + 1}: {a.endereco}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                possuiBusca
                                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                  : 'bg-slate-800 border-slate-700 text-slate-300'
                              }`}
                            >
                              {possuiBusca ? 'Com Mandado de Busca' : 'Sem Mandado de Busca'}
                            </span>
                          </div>
                          {a.lat != null && a.lng != null && (
                            <div className="font-mono text-[11px] text-emerald-300">
                              Coord.: {Number(a.lat).toFixed(6)}, {Number(a.lng).toFixed(6)}
                            </div>
                          )}
                          {(a.distanciaBriefingKm != null || nearestHosp || nearestVet) && (
                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                              {a.distanciaBriefingKm != null && (
                                <span className="px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 font-semibold">
                                  Briefing → Alvo: {a.distanciaBriefingKm} km (~{a.tempoBriefingMin ?? '-'} min)
                                </span>
                              )}
                              {nearestHosp && (
                                <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 font-semibold">
                                  Alvo → Hospital ({nearestHosp.nome}): {nearestHosp.distanciaKm} km (~
                                  {nearestHosp.tempoMin} min)
                                </span>
                              )}
                              {nearestVet && (
                                <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-200 font-semibold">
                                  Alvo → Clínica Vet ({nearestVet.nome}): {nearestVet.distanciaKm} km (~
                                  {nearestVet.tempoMin} min)
                                </span>
                              )}
                            </div>
                          )}
                          {a.distanciaReferenciaKm != null && (
                            <div className="text-cyan-300 font-bold">
                              Distância aérea: {a.distanciaReferenciaKm} km • Tempo aprox. voo:{' '}
                              {a.tempoVooAproximadoMin} min
                            </div>
                          )}
                          {a.guia && (
                            <div className="text-cyan-300 font-semibold">
                              <strong>Guia de Navegação:</strong> {a.guia.name}
                              {a.guia.masp ? ` (MASP ${a.guia.masp})` : ''}
                              {a.guia.unitName ? ` — ${formatCoeLabelForReports(a.guia.unitName)}` : ''}
                            </div>
                          )}
                          {(a.pessoas || []).map((p, pi) => (
                            <div key={p.id} className="text-slate-300">
                              <strong>
                                {idx + 1}.{pi + 1} {p.nome || 'Sem nome'}
                              </strong>{' '}
                              {p.cpf ? `(${p.cpf})` : ''} — Risco:{' '}
                              <span className="text-amber-300 font-bold">{p.grauRisco}</span> —{' '}
                              <span className="text-slate-200 font-semibold">
                                {formatPessoaMandadoLabel(p)}
                              </span>
                            </div>
                          ))}
                          {(a.equipes || []).length > 0 && renderTeamChips(a.equipes)}
                        </div>
                        <QrNavPreview lat={a.lat} lng={a.lng} address={a.endereco} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Hospedagens, Hospitais, Clínicas Vet, Aeródromos */}
            {[
              { title: 'Hospedagens', items: viewingPop.hospedagens || [] },
              { title: 'Hospitais de Referência', items: viewingPop.hospitais || [] },
              { title: 'Clínicas Veterinárias K9', items: viewingPop.clinicasVeterinarias || [] },
              { title: 'Aeroportos / Heliportos', items: viewingPop.aeroportosHeliportos || [] }
            ]
              .filter(sec => sec.items.length > 0)
              .map(sec => (
                <div key={sec.title} className="space-y-2">
                  <div className="font-bold text-amber-400 uppercase">{sec.title}</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {sec.items.map((item: any) => {
                      const hospDist =
                        sec.title === 'Hospedagens'
                          ? item.distanciaBriefingKm != null
                            ? { km: item.distanciaBriefingKm, min: item.tempoBriefingMin }
                            : item.lat != null &&
                              item.lng != null &&
                              viewingPop.briefingLat != null &&
                              viewingPop.briefingLng != null
                            ? (() => {
                                const est = estimateRoadDistance(
                                  Number(item.lat),
                                  Number(item.lng),
                                  Number(viewingPop.briefingLat),
                                  Number(viewingPop.briefingLng)
                                );
                                return { km: est.distanciaKm, min: est.tempoMin };
                              })()
                            : null
                          : null;
                      return (
                        <div
                          key={item.id}
                          className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-100">{item.nome}</span>
                              {item.cidade && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                                  {item.cidade}
                                  {item.uf ? `/${item.uf}` : ''}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">{item.endereco}</div>
                            {hospDist && (
                              <div className="text-[11px] text-cyan-300 font-bold">
                                Hospedagem → Briefing: {hospDist.km} km ({hospDist.min ?? '-'} min)
                              </div>
                            )}
                          </div>
                          <QrNavPreview
                            lat={item.lat}
                            lng={item.lng}
                            address={item.endereco}
                            compact
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

            {/* Locais de Encerramento */}
            {(viewingPop.locaisEncerramento || []).length > 0 && (
              <div className="space-y-2">
                <div className="font-bold text-emerald-400 uppercase flex items-center gap-1.5">
                  <Flag className="w-4 h-4" />
                  <span>Locais de Encerramento ({viewingPop.locaisEncerramento!.length})</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {viewingPop.locaisEncerramento!.map(loc => (
                    <div
                      key={loc.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-100">
                            {loc.nome || 'Local de Encerramento'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                            {loc.tipoDescricao}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {loc.endereco || `${loc.cidade || ''}${loc.uf ? `/${loc.uf}` : ''}`}
                        </div>
                        {loc.observacao && (
                          <div className="text-[10px] text-slate-500">Obs.: {loc.observacao}</div>
                        )}
                      </div>
                      <QrNavPreview
                        lat={loc.lat}
                        lng={loc.lng}
                        address={loc.endereco || loc.nome}
                        compact
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(viewingPop.informacoesComplementares || viewingPop.observacoes) && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                {viewingPop.informacoesComplementares && (
                  <div>
                    <div className="font-bold text-slate-400 uppercase">Informações Complementares</div>
                    <div className="text-slate-200 whitespace-pre-wrap">
                      {viewingPop.informacoesComplementares}
                    </div>
                  </div>
                )}
                {viewingPop.observacoes && (
                  <div>
                    <div className="font-bold text-slate-400 uppercase">Observações</div>
                    <div className="text-slate-200 whitespace-pre-wrap">
                      {viewingPop.observacoes}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL INTERATIVO DE MAPA (MARCAÇÃO EXATA DE ENDEREÇO — ZERO CUSTO) */}
      {mapPickerState && (
        <PopMapPickerModal
          title={mapPickerState.title}
          initialAddress={mapPickerState.initialAddress}
          initialCity={mapPickerState.initialCity}
          initialUf={mapPickerState.initialUf}
          initialLat={mapPickerState.initialLat}
          initialLng={mapPickerState.initialLng}
          onClose={() => setMapPickerState(null)}
          onConfirm={handleMapPickerConfirm}
        />
      )}

      {/* MODAL DE DESIGNAÇÃO DE EQUIPE E VIATURA PELA UNIDADE (POP DE APOIO) */}
      {designatingPop && (
        <PopDesignarEquipeUnidadeModal
          pop={designatingPop}
          unitId={effectiveUnitId}
          unitName={activeUnitName}
          unitUsers={unitUsers}
          unitEquipes={unitEquipes}
          unitViaturas={unitViaturas}
          onClose={() => setDesignatingPop(null)}
          onSaved={async () => {
            setDesignatingPop(null);
            await loadPops();
            if (onRefresh) onRefresh();
            setFeedback({
              type: 'success',
              message: 'Equipe e viatura(s) designadas com sucesso! As equipes já estão visíveis no POP de Gerência e para o departamento.'
            });
          }}
        />
      )}
    </div>
  );
};
