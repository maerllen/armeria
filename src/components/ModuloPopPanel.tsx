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
  PopContatoLogisticaApoio,
  PopContatoLogisticaFuncao,
  PopAutoridadeResponsavel,
  PopGestorAuxiliar,
  PopConsolidadoDepartamentoResponse,
  PopPernoiteModo,
  PopGrupoHospedagem,
  PopPernoiteDepartamento,
  PopLocalAereo,
  PopPontoTaticoAereo,
  PopDistanciaEntreAlvos,
  canOrgNodeHaveAircraft,
  canOrgNodeHaveCanil,
  isCatUnitName,
  isCocUnitName,
  formatCoeLabelForReports,
  canUserManagePops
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
import { PopAerotaticoMapModal } from './PopAerotaticoMapModal';
import { PopDesignarEquipeUnidadeModal } from './PopDesignarEquipeUnidadeModal';
import { PopAlvosBlocosEditor } from './PopAlvosBlocosEditor';
import { PopConsolidadoDepartamentoModal } from './PopConsolidadoDepartamentoModal';
import { PopEncerrarGerenciaModal } from './PopEncerrarGerenciaModal';
import {
  buildPopNavigationUrl,
  generatePopQrDataUrl,
  printPopDocument,
  downloadPopPdf,
  printConsolidatedDepartmentPop,
  printPopLogisticaFinancasReport,
  printPopEfetividadeReport
} from '../utils/popPdfExport';
import { buildPopWhatsAppUrl, PopWhatsAppViewerContext } from '../utils/whatsappHelper';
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
  Lock,
  MessageCircle,
  Layers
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

const estimateFlightTimeMinClient = (straightKm: number): number => {
  if (!Number.isFinite(straightKm) || straightKm <= 0) return 0;
  return Math.max(1, Math.round((straightKm / 210) * 60));
};

const formatFlightMinutesClient = (min: number | null | undefined): string => {
  if (min == null || !Number.isFinite(min)) return '—';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m} min`;
};

const LOGISTICA_APOIO_FUNCOES: Array<{ value: PopContatoLogisticaFuncao; label: string }> = [
  { value: 'LOGISTICA_DEPARTAMENTO', label: 'Responsável Logístico do Departamento' },
  { value: 'LOGISTICA_UNIDADE', label: 'Responsável Logístico por Unidade' },
  { value: 'LOGISTICA_ALVO', label: 'Responsável Logístico por Alvo' },
  { value: 'CHEFE_EQUIPE', label: 'Chefe de Equipe' }
];

const getShortDeptSigla = (name: string): string => {
  const formatted = formatCoeLabelForReports(name || '').trim();
  const dashSplit = formatted.split(/\s+[-–—]\s+/);
  if (dashSplit.length > 1 && dashSplit[0].length <= 16) return dashSplit[0];
  const parenMatch = formatted.match(/\(([A-Z0-9À-Ü/-]{2,14})\)/);
  if (parenMatch) return parenMatch[1];
  return formatted.length > 26 ? `${formatted.slice(0, 24)}…` : formatted;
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
  unidadeDestinoId: string;
  popReferenciaId: string | null;
  popReferenciaCodigo: string;
  autoridadeResponsavel: PopAutoridadeResponsavel | null;
  gestoresAuxiliares: PopGestorAuxiliar[];
  dataBriefing: string;
  horaBriefing: string;
  estadoBriefing: string;
  cidadeBriefing: string;
  enderecoBriefing: string;
  briefingNaPropriaUnidade: boolean;
  briefingLat: number | null;
  briefingLng: number | null;
  dataSaidaUnidade: string;
  horaSaidaUnidade: string;
  cidadeOperacaoDesconhecida: boolean;
  cidadesOperacao: PopCidadeItem[];
  departamentosOperacao: string[];
  pernoiteModo: PopPernoiteModo;
  gruposHospedagem: PopGrupoHospedagem[];
  pernoitePorDepartamento: PopPernoiteDepartamento[];
  cidadesPernoite: PopCidadeItem[];
  hospedagens: PopHospedagem[];
  hospitais: PopLocalPonto[];
  clinicasVeterinarias: PopLocalPonto[];
  empregoCanino: boolean;
  apoioAerotatico: boolean;
  liberarCoordenadasAereo24h: boolean;
  cidadeSugestaoPernoiteAereo: PopCidadeItem | null;
  aeroportosHeliportos: PopAerodromo[];
  pernoiteAeronave: PopLocalAereo[];
  pontosTaticosAereo: PopPontoTaticoAereo[];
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
  localEncerramentoSelecionadoId: string;
  contatoLogistica: PopContatoLogistica | null;
  contatosLogisticaApoio: PopContatoLogisticaApoio[];
  informacoesComplementares: string;
  observacoes: string;
}

const createEmptyForm = (tipoPop: PopTipo, todayIso: string): PopFormState => ({
  tipoPop,
  isPadrao: false,
  tituloPop: '',
  unidadeDestinoId: '',
  popReferenciaId: null,
  popReferenciaCodigo: '',
  autoridadeResponsavel: null,
  gestoresAuxiliares: [],
  dataBriefing: todayIso,
  horaBriefing: '06:00',
  estadoBriefing: 'MG',
  cidadeBriefing: '',
  enderecoBriefing: '',
  briefingNaPropriaUnidade: false,
  briefingLat: null,
  briefingLng: null,
  dataSaidaUnidade: todayIso,
  horaSaidaUnidade: '05:00',
  cidadeOperacaoDesconhecida: false,
  cidadesOperacao: [],
  departamentosOperacao: [],
  pernoiteModo: 'UNICO',
  gruposHospedagem: [],
  pernoitePorDepartamento: [],
  cidadesPernoite: [],
  hospedagens: [],
  hospitais: [],
  clinicasVeterinarias: [],
  empregoCanino: false,
  apoioAerotatico: false,
  liberarCoordenadasAereo24h: true,
  cidadeSugestaoPernoiteAereo: null,
  aeroportosHeliportos: [],
  pernoiteAeronave: [],
  pontosTaticosAereo: [],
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
  localEncerramentoSelecionadoId: '',
  contatoLogistica: null,
  contatosLogisticaApoio: [],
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
        informacoesComplementares: a.informacoesComplementares || '',
        solicitarApoioCanino: Boolean(a.solicitarApoioCanino),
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
    unidadeDestinoId: pop.unidadeCriadoraId || '',
    popReferenciaId: pop.popReferenciaId || null,
    popReferenciaCodigo: pop.popReferenciaCodigo || '',
    autoridadeResponsavel: pop.autoridadeResponsavel ? { ...pop.autoridadeResponsavel } : null,
    gestoresAuxiliares: Array.isArray(pop.gestoresAuxiliares)
      ? JSON.parse(JSON.stringify(pop.gestoresAuxiliares))
      : [],
    dataBriefing: pop.dataBriefing || '',
    horaBriefing: pop.horaBriefing || '06:00',
    estadoBriefing: pop.estadoBriefing || 'MG',
    cidadeBriefing: pop.cidadeBriefing || '',
    enderecoBriefing: pop.enderecoBriefing || '',
    briefingNaPropriaUnidade: Boolean(pop.briefingNaPropriaUnidade),
    briefingLat: pop.briefingLat ?? null,
    briefingLng: pop.briefingLng ?? null,
    dataSaidaUnidade: pop.dataSaidaUnidade || '',
    horaSaidaUnidade: pop.horaSaidaUnidade || '05:00',
    cidadeOperacaoDesconhecida: Boolean(pop.cidadeOperacaoDesconhecida),
    cidadesOperacao: Array.isArray(pop.cidadesOperacao) ? [...pop.cidadesOperacao] : [],
    departamentosOperacao: Array.isArray(pop.departamentosOperacao) ? [...pop.departamentosOperacao] : [],
    pernoiteModo: pop.pernoiteModo === 'POR_DEPARTAMENTO' ? 'POR_DEPARTAMENTO' : 'UNICO',
    gruposHospedagem: Array.isArray(pop.gruposHospedagem)
      ? JSON.parse(JSON.stringify(pop.gruposHospedagem))
      : [],
    pernoitePorDepartamento: Array.isArray(pop.pernoitePorDepartamento)
      ? JSON.parse(JSON.stringify(pop.pernoitePorDepartamento))
      : [],
    cidadesPernoite: Array.isArray(pop.cidadesPernoite) ? [...pop.cidadesPernoite] : [],
    hospedagens: Array.isArray(pop.hospedagens) ? [...pop.hospedagens] : [],
    hospitais: Array.isArray(pop.hospitais) ? [...pop.hospitais] : [],
    clinicasVeterinarias: Array.isArray(pop.clinicasVeterinarias) ? [...pop.clinicasVeterinarias] : [],
    empregoCanino: Boolean(pop.empregoCanino),
    apoioAerotatico: Boolean(pop.apoioAerotatico),
    liberarCoordenadasAereo24h:
      pop.liberarCoordenadasAereo24h === undefined ? true : Boolean(pop.liberarCoordenadasAereo24h),
    cidadeSugestaoPernoiteAereo: pop.cidadeSugestaoPernoiteAereo
      ? { ...pop.cidadeSugestaoPernoiteAereo }
      : null,
    aeroportosHeliportos: Array.isArray(pop.aeroportosHeliportos) ? [...pop.aeroportosHeliportos] : [],
    pernoiteAeronave: Array.isArray(pop.pernoiteAeronave) ? [...pop.pernoiteAeronave] : [],
    pontosTaticosAereo: Array.isArray(pop.pontosTaticosAereo) ? [...pop.pontosTaticosAereo] : [],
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
      ? JSON.parse(JSON.stringify(pop.locaisEncerramento)).map((loc: PopLocalEncerramento) => {
          const tipos =
            Array.isArray(loc.tiposDescricao) && loc.tiposDescricao.length > 0
              ? loc.tiposDescricao
              : loc.tipoDescricao || loc.descricaoTipo
              ? [(loc.tipoDescricao || loc.descricaoTipo) as PopLocalEncerramentoTipo]
              : (['Todos'] as PopLocalEncerramentoTipo[]);
          return { ...loc, tiposDescricao: tipos, tipoDescricao: tipos[0], descricaoTipo: tipos[0] };
        })
      : [],
    localEncerramentoSelecionadoId: pop.localEncerramentoSelecionadoId || '',
    contatoLogistica: pop.contatoLogistica ? { ...pop.contatoLogistica } : null,
    contatosLogisticaApoio: Array.isArray(pop.contatosLogisticaApoio)
      ? JSON.parse(JSON.stringify(pop.contatosLogisticaApoio))
      : [],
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
  const userCanManagePops = canUserManagePops(currentUser);
  const supportCanAssignDepartmentUnits = useMemo(() => {
    if (isGeral) return true;
    const normOcup = String(currentUser.ocupacaoEstrategica || '').toLowerCase().trim();
    const unitOnlyRoles = new Set([
      'subinspetor',
      'sub inspetor',
      'chefe de equipe',
      '2º chefe de equipe',
      '2o chefe de equipe',
      'delegado titular'
    ]);
    if (normOcup && unitOnlyRoles.has(normOcup)) return false;
    const isInsp =
      normOcup.includes('inspetor') &&
      !normOcup.includes('subinspetor') &&
      !normOcup.includes('sub inspetor');
    const nivel = String(currentUser.nivelVinculo || 'UNIDADE').toUpperCase();
    const scope = String(currentUser.managementScope || 'unit').toLowerCase();
    return Boolean(
      isInsp ||
        scope === 'department' ||
        ['DEPARTAMENTO', 'SEDE_COORDENADORIA', 'DIVISAO', 'REGIONAL'].includes(nivel) ||
        (!currentUser.unitId && Boolean(currentUser.departmentId))
    );
  }, [
    isGeral,
    currentUser.ocupacaoEstrategica,
    currentUser.nivelVinculo,
    currentUser.managementScope,
    currentUser.unitId,
    currentUser.departmentId
  ]);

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
  const [consolidadoData, setConsolidadoData] = useState<PopConsolidadoDepartamentoResponse | null>(null);
  const [loadingConsolidadoId, setLoadingConsolidadoId] = useState<string | null>(null);
  const [confirmClosePop, setConfirmClosePop] = useState<PopOperacional | null>(null);
  const [confirmDeletePopId, setConfirmDeletePopId] = useState<string | null>(null);
  const [isClosingPop, setIsClosingPop] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);

  const viewerWhatsAppCtx: PopWhatsAppViewerContext = useMemo(
    () => ({
      userName: currentUser.name,
      userCargo: currentUser.cargo,
      departmentSigla:
        effectiveDeptObj?.code ||
        getShortDeptSigla(effectiveDeptObj?.name || activeDeptName || ''),
      unitSigla:
        effectiveUnitObj?.sigla ||
        formatCoeLabelForReports(effectiveUnitObj?.name || activeUnitName || '')
    }),
    [currentUser.name, currentUser.cargo, effectiveDeptObj, effectiveUnitObj, activeDeptName, activeUnitName]
  );

  const renderWhatsAppPhone = (
    phone?: string | null,
    operationName?: string,
    contactName?: string,
    extraClass = '',
    recipientCargo?: string | null
  ) => {
    if (!phone) return <span className="text-slate-400">-</span>;
    const url = buildPopWhatsAppUrl(
      phone,
      viewerWhatsAppCtx,
      operationName || 'Operação Policial',
      recipientCargo
    );
    if (!url) {
      return <span className={`font-mono tabular-nums ${extraClass}`}>{phone}</span>;
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={`Enviar mensagem no WhatsApp para ${contactName || phone}`}
        onClick={e => e.stopPropagation()}
        className={`inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 underline decoration-emerald-500/40 font-mono tabular-nums transition ${extraClass}`}
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{phone}</span>
      </a>
    );
  };

  const handleOpenConsolidado = async (popId: string) => {
    setLoadingConsolidadoId(popId);
    try {
      const res = await storage.getPopConsolidado(popId);
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          message: res.error || 'Não foi possível carregar o POP Consolidado do Departamento.'
        });
        return;
      }
      setConsolidadoData(res.data);
    } finally {
      setLoadingConsolidadoId(null);
    }
  };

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
  const [newLodgingGroupName, setNewLodgingGroupName] = useState('');
  const [newLodgingGroupUf, setNewLodgingGroupUf] = useState('MG');
  const [newLodgingGroupCity, setNewLodgingGroupCity] = useState('');
  const [newLodgingGroupDiaria, setNewLodgingGroupDiaria] = useState('');
  const [newLodgingGroupDiarias, setNewLodgingGroupDiarias] = useState('1');
  const [activeLodgingGroupId, setActiveLodgingGroupId] = useState<string>('');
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
    kind:
      | 'briefing'
      | 'alvo'
      | 'manual_lodging'
      | 'local_encerramento'
      | 'manual_hospital'
      | 'manual_vet'
      | 'pernoite_aeronave'
      | 'aerodromo_manual'
      | 'custom';
    alvoId?: string;
    localEncerramentoId?: string;
    deptId?: string;
    title: string;
    initialAddress?: string;
    initialCity?: string;
    initialUf?: string;
    initialLat?: number | null;
    initialLng?: number | null;
    customCallback?: (lat: number, lng: number, formattedAddress?: string) => void;
  } | null>(null);
  const [authoritySearchTerm, setAuthoritySearchTerm] = useState('');
  const [gestorAuxSearchTerm, setGestorAuxSearchTerm] = useState('');
  const [logisticsSearchTerm, setLogisticsSearchTerm] = useState('');
  const [supportLogSearch, setSupportLogSearch] = useState('');
  const [supportLogUserId, setSupportLogUserId] = useState('');
  const [supportLogFuncao, setSupportLogFuncao] = useState<PopContatoLogisticaFuncao>('LOGISTICA_DEPARTAMENTO');
  const [supportLogUnitId, setSupportLogUnitId] = useState('');
  const [supportLogAlvoId, setSupportLogAlvoId] = useState('');
  const [targetMemberSearch, setTargetMemberSearch] = useState<Record<string, string>>({});
  const [guideSearchByAlvo, setGuideSearchByAlvo] = useState<Record<string, string>>({});
  const [guideExternalMode, setGuideExternalMode] = useState<Record<string, boolean>>({});
  const [collapsedAlvos, setCollapsedAlvos] = useState<Record<string, boolean>>({});
  const [manualPointCity, setManualPointCity] = useState<{
    field: 'hospitais' | 'clinicasVeterinarias';
    municipio: string;
    uf: string;
  } | null>(null);
  const [manualPointNome, setManualPointNome] = useState('');
  const [manualPointEndereco, setManualPointEndereco] = useState('');
  const [manualPointLat, setManualPointLat] = useState<number | null>(null);
  const [manualPointLng, setManualPointLng] = useState<number | null>(null);
  const [aeroMapModal, setAeroMapModal] = useState<{ mode: 'FORM' | 'VIEW'; pop?: PopOperacional } | null>(null);
  const [savingAeroMap, setSavingAeroMap] = useState(false);
  const [supportMeta, setSupportMeta] = useState<{
    autoridadeSigilosa?: boolean;
    hospitaisSigilosos?: boolean;
    locaisEncerramentoSigilosos?: boolean;
    desbloqueioSigiloEm?: string | null;
    desbloqueioAereoEm?: string | null;
    distanciasEntreAlvos?: PopDistanciaEntreAlvos[];
    tempoVooBaseBriefingMin?: number | null;
    distanciaBaseBriefingKm?: number | null;
  }>({});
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
  const allEquipesCatalog = useMemo(() => storage.getEquipesUnidade(), [dataVersion]);
  const allViaturasCatalog = useMemo(() => storage.getViaturas(), [dataVersion]);

  const unitEquipes = useMemo(() => {
    return allEquipesCatalog.filter(eq => !effectiveUnitId || eq.unitId === effectiveUnitId);
  }, [allEquipesCatalog, effectiveUnitId]);

  const unitViaturas = useMemo(() => {
    return allViaturasCatalog.filter(v => !effectiveUnitId || v.unitId === effectiveUnitId);
  }, [allViaturasCatalog, effectiveUnitId]);

  const deptViaturas = useMemo(() => {
    const deptUnitIds = new Set(units.filter(u => u.departmentId === effectiveDeptId).map(u => u.id));
    return allViaturasCatalog.filter(v => !effectiveDeptId || deptUnitIds.has(v.unitId));
  }, [allViaturasCatalog, units, effectiveDeptId]);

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

  // Usuários do departamento vinculado à unidade do usuário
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

  // Todas as unidades com Canil (com distância até o Briefing)
  const allCanilUnits = useMemo(() => {
    return units
      .filter(u => {
        const d = departments.find(dep => dep.id === u.departmentId) || null;
        return canOrgNodeHaveCanil(u, d) || isCocUnitName(u.name) || isCocUnitName(u.sigla);
      })
      .map(u => {
        const d = departments.find(dep => dep.id === u.departmentId) || null;
        const dist =
          u.lat != null &&
          u.lng != null &&
          form.briefingLat != null &&
          form.briefingLng != null
            ? estimateRoadDistance(Number(u.lat), Number(u.lng), form.briefingLat, form.briefingLng).distanciaKm
            : null;
        return { unit: u, dept: d, distanciaBriefingKm: dist };
      })
      .sort((a, b) => (a.distanciaBriefingKm ?? 99999) - (b.distanciaBriefingKm ?? 99999));
  }, [units, departments, form.briefingLat, form.briefingLng]);

  // Todas as unidades com Aeronaves (com tempo estimado de voo até o Briefing e Alvos)
  const allAircraftUnits = useMemo(() => {
    const targetCoords = (form.alvos || [])
      .map((a, idx) =>
        a.lat != null && a.lng != null && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng))
          ? { label: `Alvo ${idx + 1}`, lat: Number(a.lat), lng: Number(a.lng) }
          : null
      )
      .filter((x): x is { label: string; lat: number; lng: number } => Boolean(x));

    return units
      .filter(u => {
        const d = departments.find(dep => dep.id === u.departmentId) || null;
        return canOrgNodeHaveAircraft(u, d) || isCatUnitName(u.name) || isCatUnitName(u.sigla);
      })
      .map(u => {
        const d = departments.find(dep => dep.id === u.departmentId) || null;
        const straightKm =
          u.lat != null &&
          u.lng != null &&
          form.briefingLat != null &&
          form.briefingLng != null
            ? haversineKmClient(Number(u.lat), Number(u.lng), form.briefingLat, form.briefingLng)
            : null;
        const tempoVooMin = straightKm != null ? estimateFlightTimeMinClient(straightKm) : null;
        const targetFlights =
          u.lat != null && u.lng != null
            ? targetCoords.map(tc => {
                const km = haversineKmClient(Number(u.lat), Number(u.lng), tc.lat, tc.lng);
                return { label: tc.label, km, min: estimateFlightTimeMinClient(km) };
              })
            : [];
        return { unit: u, dept: d, distanciaAereaKm: straightKm, tempoVooMin, targetFlights };
      })
      .sort((a, b) => (a.tempoVooMin ?? 99999) - (b.tempoVooMin ?? 99999));
  }, [units, departments, form.briefingLat, form.briefingLng, form.alvos]);

  // Regra automática de dispensa de pernoite (< 60 km E < 2 horas até briefing e alvos)
  const evaluateUnitPernoiteNeed = (unitObj?: Unit | null) => {
    if (!unitObj || unitObj.lat == null || unitObj.lng == null) {
      return null;
    }
    const uLat = Number(unitObj.lat);
    const uLng = Number(unitObj.lng);
    const destPoints: Array<{ lat: number; lng: number }> = [];
    if (form.briefingLat != null && form.briefingLng != null) {
      destPoints.push({ lat: Number(form.briefingLat), lng: Number(form.briefingLng) });
    }
    (form.alvos || []).forEach(a => {
      if (!a.sigiloso && a.lat != null && a.lng != null) {
        destPoints.push({ lat: Number(a.lat), lng: Number(a.lng) });
      }
      (a.enderecosAdicionais || []).forEach(ad => {
        if (ad.lat != null && ad.lng != null) {
          destPoints.push({ lat: Number(ad.lat), lng: Number(ad.lng) });
        }
      });
    });
    if (destPoints.length === 0) return null;
    let maxDistKm = 0;
    let maxTempoMin = 0;
    for (const pt of destPoints) {
      const est = estimateRoadDistance(uLat, uLng, pt.lat, pt.lng);
      if (est.distanciaKm > maxDistKm) maxDistKm = est.distanciaKm;
      if (est.tempoMin > maxTempoMin) maxTempoMin = est.tempoMin;
    }
    const dispensado = maxDistKm < 60 && maxTempoMin < 120;
    return { maxDistKm, maxTempoMin, dispensado };
  };

  const pernoiteRuleSummary = useMemo(() => {
    if (form.tipoPop === 'APOIO') {
      const evalSelf = evaluateUnitPernoiteNeed(effectiveUnitObj);
      if (!evalSelf) return null;
      return {
        allDispensed: evalSelf.dispensado,
        items: [
          {
            unitId: effectiveUnitObj?.id || 'self',
            label: effectiveUnitObj?.sigla || formatCoeLabelForReports(activeUnitName),
            ...evalSelf
          }
        ]
      };
    }

    const candidates: Unit[] = [];
    if (form.unidadesApoio.length > 0) {
      form.unidadesApoio.forEach(ua => {
        const u = units.find(x => x.id === ua.unitId);
        if (u) candidates.push(u);
      });
    } else if (effectiveUnitObj) {
      candidates.push(effectiveUnitObj);
    }

    const evaluated = candidates
      .map(u => {
        const res = evaluateUnitPernoiteNeed(u);
        if (!res) return null;
        return {
          unitId: u.id,
          label: u.sigla || formatCoeLabelForReports(u.name),
          ...res
        };
      })
      .filter((x): x is { unitId: string; label: string; maxDistKm: number; maxTempoMin: number; dispensado: boolean } => Boolean(x));

    if (evaluated.length === 0) return null;
    return {
      allDispensed: evaluated.every(e => e.dispensado),
      items: evaluated
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.tipoPop, form.unidadesApoio, form.briefingLat, form.briefingLng, form.alvos, units, effectiveUnitObj, activeUnitName]);

  const requiresVeterinaryClinic = useMemo(() => {
    if (form.empregoCanino || unitHasCanil) return true;
    if (form.unidadesApoio.some(u => u.hasCanil)) return true;
    if (form.alvos.some(a => a.solicitarApoioCanino)) return true;
    return form.unidadesApoio.some(ua => allCanilUnits.some(c => c.unit.id === ua.unitId));
  }, [form.empregoCanino, unitHasCanil, form.unidadesApoio, form.alvos, allCanilUnits]);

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
      const searchSig = `${cityKeyOf(city.municipio, city.uf)}|${requiresVeterinaryClinic}|${unitHasAircraft}`;
      if (!searchedCitiesRef.current.has(searchSig)) {
        searchedCitiesRef.current.add(searchSig);
        if (allowAutoPro) {
          runGooglePlacesSearch('hospital', city.municipio, city.uf);
          if (requiresVeterinaryClinic) {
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
    requiresVeterinaryClinic,
    unitHasAircraft,
    form.apoioAerotatico,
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
    } else if (state.kind === 'manual_hospital' || state.kind === 'manual_vet') {
      const field = state.kind === 'manual_hospital' ? 'hospitais' : 'clinicasVeterinarias';
      const city = result.cidade || state.initialCity || form.cidadesOperacao[0]?.municipio || '';
      const uf = (result.uf && result.uf.length === 2 ? result.uf.toUpperCase() : state.initialUf) || 'MG';
      setManualPointCity({ field, municipio: city, uf });
      setManualPointEndereco(result.formattedAddress);
      setManualPointLat(Number(result.lat.toFixed(6)));
      setManualPointLng(Number(result.lng.toFixed(6)));
      setFeedback({
        type: 'success',
        message: 'Ponto marcado no mapa! Informe o nome do estabelecimento e clique em Adicionar.'
      });
    } else if (state.kind === 'pernoite_aeronave') {
      const cleanLat = Number(result.lat.toFixed(6));
      const cleanLng = Number(result.lng.toFixed(6));
      const newSpot: PopLocalAereo = {
        id: makeId('pa'),
        nome: `Pernoite Aeronave — ${result.cidade || state.initialCity || 'Ponto no Mapa'}`,
        tipo: 'PERNOITE_AERONAVE',
        endereco: result.formattedAddress || `${cleanLat}, ${cleanLng}`,
        cidade: result.cidade || state.initialCity || '',
        uf: result.uf || state.initialUf || 'MG',
        lat: cleanLat,
        lng: cleanLng,
        origem: 'MANUAL'
      };
      setForm(prev => ({ ...prev, pernoiteAeronave: [...prev.pernoiteAeronave, newSpot] }));
      setFeedback({ type: 'success', message: 'Ponto de pernoite da aeronave marcado no mapa!' });
    } else if (state.kind === 'aerodromo_manual') {
      const cleanLat = Number(result.lat.toFixed(6));
      const cleanLng = Number(result.lng.toFixed(6));
      const newAir: PopAerodromo = {
        id: makeId('air-man'),
        nome: `Local de Pouso — ${result.cidade || state.initialCity || 'Ponto no Mapa'}`,
        tipo: 'HELIPORTO',
        endereco: result.formattedAddress || `${cleanLat}, ${cleanLng}`,
        cidade: result.cidade || state.initialCity || '',
        uf: result.uf || state.initialUf || 'MG',
        lat: cleanLat,
        lng: cleanLng,
        origem: 'MANUAL'
      };
      setForm(prev => ({ ...prev, aeroportosHeliportos: [...prev.aeroportosHeliportos, newAir] }));
      setFeedback({ type: 'success', message: 'Local de pouso marcado no mapa!' });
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
    } else if (state.kind === 'custom' && state.customCallback) {
      state.customCallback(
        Number(result.lat.toFixed(6)),
        Number(result.lng.toFixed(6)),
        result.formattedAddress
      );
      setFeedback({ type: 'success', message: 'Ponto exato selecionado no mapa!' });
    }
  };

  const handleToggleBriefingNaPropriaUnidade = (checked: boolean) => {
    if (!checked) {
      setForm(prev => ({ ...prev, briefingNaPropriaUnidade: false }));
      return;
    }
    const unitAddr = String(effectiveUnitObj?.endereco || '').trim();
    const unitCity = String(effectiveUnitObj?.cidade || '').trim();
    const unitUf = String(effectiveUnitObj?.uf || 'MG').trim().toUpperCase() || 'MG';
    const unitLat =
      effectiveUnitObj?.lat != null && Number.isFinite(Number(effectiveUnitObj.lat))
        ? Number(effectiveUnitObj.lat)
        : null;
    const unitLng =
      effectiveUnitObj?.lng != null && Number.isFinite(Number(effectiveUnitObj.lng))
        ? Number(effectiveUnitObj.lng)
        : null;

    if (!unitAddr && !unitCity && unitLat == null) {
      setFeedback({
        type: 'error',
        message:
          'Sua unidade vinculada ainda não possui endereço cadastrado. Preencha o endereço manualmente ou cadastre o endereço da unidade em Gestão de Unidades.'
      });
    } else {
      setFeedback({
        type: 'success',
        message: `Endereço do briefing herdado da unidade ${effectiveUnitObj?.sigla || effectiveUnitObj?.name || activeUnitName}.`
      });
    }

    ensureUfLoaded(unitUf);
    setForm(prev => ({
      ...prev,
      briefingNaPropriaUnidade: true,
      estadoBriefing: unitUf,
      cidadeBriefing: unitCity || prev.cidadeBriefing,
      enderecoBriefing: unitAddr || (effectiveUnitObj?.name ? `${effectiveUnitObj.name}${unitCity ? ` - ${unitCity}/${unitUf}` : ''}` : prev.enderecoBriefing),
      briefingLat: unitLat,
      briefingLng: unitLng,
      hospedagens:
        unitLat != null && unitLng != null
          ? prev.hospedagens.map(h => {
              if (h.lat == null || h.lng == null) return h;
              const est = estimateRoadDistance(Number(h.lat), Number(h.lng), unitLat, unitLng);
              return { ...h, distanciaBriefingKm: est.distanciaKm, tempoBriefingMin: est.tempoMin };
            })
          : prev.hospedagens,
      alvos:
        unitLat != null && unitLng != null
          ? prev.alvos.map(a =>
              enrichAlvoDistances(a, unitLat, unitLng, prev.hospitais, prev.clinicasVeterinarias)
            )
          : prev.alvos
    }));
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
          tiposDescricao: ['Todos'],
          observacao: ''
        }
      ]
    }));
  };

  const toggleLocalEncerramentoTipo = (locId: string, tipo: PopLocalEncerramentoTipo) => {
    setForm(prev => ({
      ...prev,
      locaisEncerramento: prev.locaisEncerramento.map(loc => {
        if (loc.id !== locId) return loc;
        const current =
          Array.isArray(loc.tiposDescricao) && loc.tiposDescricao.length > 0
            ? loc.tiposDescricao
            : loc.tipoDescricao
            ? [loc.tipoDescricao]
            : [];
        const exists = current.includes(tipo);
        const nextList = exists
          ? current.filter(t => t !== tipo)
          : [...current, tipo];
        const finalList = nextList.length > 0 ? nextList : [tipo];
        return {
          ...loc,
          tiposDescricao: finalList,
          tipoDescricao: finalList[0],
          descricaoTipo: finalList[0]
        };
      })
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
    setSupportMeta({});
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
    setSupportMeta({
      autoridadeSigilosa: pop.autoridadeSigilosa,
      hospitaisSigilosos: pop.hospitaisSigilosos,
      locaisEncerramentoSigilosos: pop.locaisEncerramentoSigilosos,
      desbloqueioSigiloEm: pop.desbloqueioSigiloEm,
      desbloqueioAereoEm: pop.aerotaticoDesbloqueioEm,
      distanciasEntreAlvos: pop.distanciasEntreAlvos,
      tempoVooBaseBriefingMin: pop.tempoVooBaseBriefingMin,
      distanciaBaseBriefingKm: pop.distanciaBaseBriefingKm
    });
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

    setSupportMeta({
      autoridadeSigilosa: refPop.autoridadeSigilosa,
      hospitaisSigilosos: refPop.hospitaisSigilosos,
      locaisEncerramentoSigilosos: refPop.locaisEncerramentoSigilosos,
      desbloqueioSigiloEm: refPop.desbloqueioSigiloEm,
      desbloqueioAereoEm: refPop.aerotaticoDesbloqueioEm,
      distanciasEntreAlvos: refPop.distanciasEntreAlvos,
      tempoVooBaseBriefingMin: refPop.tempoVooBaseBriefingMin,
      distanciaBaseBriefingKm: refPop.distanciaBaseBriefingKm
    });

    setForm(prev => ({
      ...prev,
      tipoPop: 'APOIO',
      unidadeDestinoId: supportCanAssignDepartmentUnits
        ? prev.unidadeDestinoId || effectiveUnitId || ''
        : effectiveUnitId || '',
      popReferenciaId: refPop.id,
      popReferenciaCodigo: refPop.codigoUnico || fallbackCode || '',
      tituloPop: refPop.tituloPop || prev.tituloPop || '',
      autoridadeResponsavel: refPop.autoridadeResponsavel ? { ...refPop.autoridadeResponsavel } : null,
      gestoresAuxiliares: Array.isArray(refPop.gestoresAuxiliares)
        ? JSON.parse(JSON.stringify(refPop.gestoresAuxiliares))
        : [],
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
      pernoiteModo: refPop.pernoiteModo === 'POR_DEPARTAMENTO' ? 'POR_DEPARTAMENTO' : 'UNICO',
      pernoitePorDepartamento: Array.isArray(refPop.pernoitePorDepartamento)
        ? JSON.parse(JSON.stringify(refPop.pernoitePorDepartamento))
        : [],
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
          : [],
      clinicasVeterinarias:
        Array.isArray(refPop.clinicasVeterinarias) && refPop.clinicasVeterinarias.length > 0
          ? [...refPop.clinicasVeterinarias]
          : [],
      empregoCanino: Boolean(refPop.empregoCanino),
      apoioAerotatico: Boolean(refPop.apoioAerotatico),
      liberarCoordenadasAereo24h:
        refPop.liberarCoordenadasAereo24h === undefined ? true : Boolean(refPop.liberarCoordenadasAereo24h),
      cidadeSugestaoPernoiteAereo: refPop.cidadeSugestaoPernoiteAereo
        ? { ...refPop.cidadeSugestaoPernoiteAereo }
        : prev.cidadeSugestaoPernoiteAereo,
      aeroportosHeliportos:
        Array.isArray(refPop.aeroportosHeliportos) && refPop.aeroportosHeliportos.length > 0
          ? [...refPop.aeroportosHeliportos]
          : prev.aeroportosHeliportos,
      pernoiteAeronave:
        Array.isArray(refPop.pernoiteAeronave) && refPop.pernoiteAeronave.length > 0
          ? [...refPop.pernoiteAeronave]
          : prev.pernoiteAeronave,
      pontosTaticosAereo:
        Array.isArray(refPop.pontosTaticosAereo) && refPop.pontosTaticosAereo.length > 0
          ? [...refPop.pontosTaticosAereo]
          : prev.pontosTaticosAereo,
      origemDemanda: (refPop.origemDemanda as PopOrigemDemanda) || prev.origemDemanda,
      origemDemandaDescricao: refPop.origemDemandaDescricao || prev.origemDemandaDescricao,
      tiposDemanda: inheritedTipos.length > 0 ? inheritedTipos : prev.tiposDemanda,
      escoltaMaterialSubtipo:
        (refPop.escoltaMaterialSubtipo as PopEscoltaMaterialSubtipo) || prev.escoltaMaterialSubtipo,
      alvos: inheritedAlvos,
      locaisEncerramento:
        Array.isArray(refPop.locaisEncerramento) && refPop.locaisEncerramento.length > 0
          ? JSON.parse(JSON.stringify(refPop.locaisEncerramento))
          : [],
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
    let lat: number | null = manualPointLat;
    let lng: number | null = manualPointLng;
    let formatted = manualPointEndereco.trim();
    if (lat == null || lng == null) {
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
    setManualPointLat(null);
    setManualPointLng(null);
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
    if (
      form.tipoPop === 'GERENCIA' &&
      !form.isPadrao &&
      requiresVeterinaryClinic &&
      form.clinicasVeterinarias.length === 0
    ) {
      setFeedback({
        type: 'error',
        message:
          'Como há emprego de unidade Canina na operação, é obrigatório informar ao menos uma clínica veterinária de referência na Seção 3.'
      });
      return;
    }
    if (form.tipoPop === 'APOIO' && !form.dataSaidaUnidade) {
      setFeedback({ type: 'error', message: 'Informe a data de saída da unidade.' });
      return;
    }
    if (
      form.tipoPop === 'APOIO' &&
      !isSupportLockedRef &&
      form.origemDemanda &&
      !form.origemDemandaDescricao.trim()
    ) {
      setFeedback({
        type: 'error',
        message: `Informe a descrição da origem da demanda (${form.origemDemanda}).`
      });
      return;
    }
    if (
      !isSupportLockedRef &&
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

      const resolvedSupportDestUnitId =
        form.tipoPop === 'APOIO'
          ? supportCanAssignDepartmentUnits
            ? form.unidadeDestinoId || editingPop?.unidadeCriadoraId || effectiveUnitId
            : effectiveUnitId
          : undefined;

      const res = await storage.savePop(
        {
          ...form,
          ...(resolvedSupportDestUnitId ? { unidadeDestinoId: resolvedSupportDestUnitId } : {}),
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
      const createdSplitList = (res.data as any)?.createdPops;
      setFeedback({
        type: 'success',
        message: editingPop
          ? `POP ${res.data.codigoUnico || ''} atualizado com sucesso!`
          : Array.isArray(createdSplitList) && createdSplitList.length > 1
          ? `${createdSplitList.length} POPs de Apoio isolados criados com sucesso (1 por unidade designada)! Cada unidade visualizará exclusivamente seu próprio POP.`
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
      if (onClosePopToOperationReport && closedPop.tipoPop === 'APOIO') {
        onClosePopToOperationReport(closedPop);
      } else {
        setFeedback({
          type: 'success',
          message: closedPop.allSupportsClosed
            ? `POP de Apoio encerrado! Todos os POPs de Apoio foram concluídos — o POP de Gerência vinculado já está liberado para encerramento final com sinopse (máx. 200 caracteres).`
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
      await downloadPopPdf(pop, { isAircraftView: unitHasAircraft, viewer: viewerWhatsAppCtx });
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
      if (isGeral || userCanManagePops || p.viewerIsFullPowerManager) return true;
      if (p.criadorId === currentUser.id) return true;
      const inUnitTeams = (p.equipesUnidade || []).some(eq =>
        (eq.membros || []).some(m => m.userId === currentUser.id)
      );
      const inTargetTeams = (p.alvos || []).some(
        a =>
          a.guia?.userId === currentUser.id ||
          (a.equipes || []).some(eq => (eq.membros || []).some(m => m.userId === currentUser.id)) ||
          (a.enderecosAdicionais || []).some(
            addr =>
              addr.guia?.userId === currentUser.id ||
              (addr.equipes || []).some(eq => (eq.membros || []).some(m => m.userId === currentUser.id))
          )
      );
      const isLogisticsContact = p.contatoLogistica?.userId === currentUser.id;
      return inUnitTeams || inTargetTeams || isLogisticsContact;
    });
  }, [pops, historyTipoTab, isGeral, userCanManagePops, currentUser.id]);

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
                <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold">
                  <Phone className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    Logística: {pop.contatoLogistica.cargo ? `${pop.contatoLogistica.cargo} ` : ''}
                    {pop.contatoLogistica.name}
                  </span>
                  {pop.contatoLogistica.telefone && (
                    <>
                      <span>·</span>
                      {renderWhatsAppPhone(
                        pop.contatoLogistica.telefone,
                        pop.tituloPop || pop.codigoUnico,
                        pop.contatoLogistica.name,
                        '',
                        pop.contatoLogistica.cargo
                      )}
                    </>
                  )}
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
            {pop.viewerCanViewDeptConsolidated && (
              <button
                type="button"
                disabled={loadingConsolidadoId === pop.id}
                onClick={() => handleOpenConsolidado(pop.id)}
                className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 text-xs font-bold inline-flex items-center gap-1"
                title="Visualizar planejamento consolidado de todas as unidades do departamento"
              >
                {loadingConsolidadoId === pop.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>POP Consolidado</span>
              </button>
            )}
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
              onClick={() =>
                printPopDocument(pop, { isAircraftView: unitHasAircraft, viewer: viewerWhatsAppCtx })
              }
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
            {pop.status === 'ENCERRADO' && pop.tipoPop === 'GERENCIA' && (
              <>
                <button
                  type="button"
                  onClick={() => printPopLogisticaFinancasReport(pop)}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 text-xs font-bold inline-flex items-center gap-1"
                  title="Imprimir Relatório de Logística e Finanças"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Logística e Finanças</span>
                </button>
                <button
                  type="button"
                  onClick={() => printPopEfetividadeReport(pop)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs font-bold inline-flex items-center gap-1"
                  title="Imprimir Relatório de Efetividade e Taxa de Sucesso"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Efetividade</span>
                </button>
              </>
            )}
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

        {pop.status === 'ENCERRADO' && pop.tipoPop === 'GERENCIA' && (pop.sinopseEncerramento || pop.resumoEncerramento) && (
          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <div className="text-slate-300 min-w-0">
              <span className="font-bold text-slate-400 uppercase mr-1.5">Sinopse:</span>
              <span>{pop.sinopseEncerramento || pop.resumoEncerramento?.sinopse || '-'}</span>
            </div>
            {pop.resumoEncerramento && (
              <div className="text-slate-400 tabular-nums shrink-0">
                Presos: <strong className="text-slate-100">{pop.resumoEncerramento.totalPresos}</strong> · Policiais:{' '}
                <strong className="text-slate-100">{pop.resumoEncerramento.totalPoliciais}</strong> · Viaturas:{' '}
                <strong className="text-slate-100">{pop.resumoEncerramento.totalViaturas}</strong> · Sucesso:{' '}
                <strong className="text-emerald-400">{pop.resumoEncerramento.taxaSucessoPercent}%</strong>
              </div>
            )}
          </div>
        )}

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

          {userCanManagePops && (
            <button
              type="button"
              onClick={() => setShowTypePicker(true)}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Novo POP</span>
            </button>
          )}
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
                disabled={!userCanManagePops}
                onClick={() => handleStartNewPop('GERENCIA')}
                className="text-left p-4 rounded-xl bg-slate-950 border border-amber-500/40 hover:border-amber-400 hover:bg-amber-500/10 disabled:opacity-45 disabled:cursor-not-allowed transition space-y-2"
              >
                <div className="inline-flex p-2 rounded-lg bg-amber-500/20 text-amber-300">
                  <Shield className="w-5 h-5" />
                </div>
                <div className="text-sm font-extrabold text-amber-300">POP de Gerência</div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {userCanManagePops
                    ? 'Gera Código Único (ANO-NNNNNN-XXXXX), permite herdar POP da unidade ou Padrão, cadastrar Grupo de Alvos, hospedagens, equipes e unidades apoiadoras.'
                    : 'Requer permissão "Gerenciar POPs" ou ocupação estratégica de Inspetor.'}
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
                Nenhum POP em aberto disponível para você no momento.
              </p>
              {userCanManagePops ? (
                <button
                  type="button"
                  onClick={() => setShowTypePicker(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Criar Novo POP</span>
                </button>
              ) : (
                <p className="text-[11px] text-slate-500">
                  A criação de POP de Gerência requer permissão &ldquo;Gerenciar POPs&rdquo; ou ocupação estratégica de Inspetor.
                </p>
              )}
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

              {/* UNIDADE DESTINATÁRIA DO POP DE APOIO */}
              <div className="pt-2 border-t border-cyan-500/25 space-y-1.5">
                <label className="block text-[11px] font-extrabold text-cyan-200 uppercase">
                  Unidade Destinatária deste POP de Apoio
                </label>
                {supportCanAssignDepartmentUnits ? (
                  <>
                    <select
                      value={form.unidadeDestinoId || effectiveUnitId || ''}
                      disabled={Boolean(editingPop)}
                      onChange={e =>
                        setForm(prev => ({ ...prev, unidadeDestinoId: e.target.value }))
                      }
                      className="w-full bg-slate-950 border border-cyan-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 font-semibold disabled:opacity-60"
                    >
                      <option value="">Selecione a unidade destinatária...</option>
                      {units
                        .filter(u => isGeral || !effectiveDeptId || u.departmentId === effectiveDeptId)
                        .slice()
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.sigla ? `${u.sigla} — ${u.name}` : u.name}
                          </option>
                        ))}
                    </select>
                    <p className="text-[11px] text-slate-400">
                      Ao salvar, todos os usuários da unidade selecionada passarão a visualizar este POP de Apoio para preencher equipe, viatura e data/hora de saída. Se mais de uma unidade for alocada nos alvos, será gerado automaticamente 1 POP de Apoio isolado por unidade.
                    </p>
                  </>
                ) : (
                  <div className="bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-200">
                      {effectiveUnitObj?.sigla ? `${effectiveUnitObj.sigla} — ` : ''}
                      {activeUnitName || effectiveUnitObj?.name || 'Sua Unidade'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Acesso exclusivo à própria unidade (não é permitido criar POP de Apoio ou equipes para outras unidades).
                    </span>
                  </div>
                )}
              </div>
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
                  Nome / Identificação da Operação {isSupportLockedRef ? '(Somente leitura)' : '(Opcional)'}
                </label>
                <input
                  type="text"
                  disabled={isSupportLockedRef}
                  value={form.tituloPop}
                  onChange={e => setForm(prev => ({ ...prev, tituloPop: e.target.value }))}
                  placeholder="Ex.: Operação Integração"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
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

            {/* Autoridade Responsável pela Operação */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-200 inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                  <span>Autoridade Responsável pela Operação</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {isSupportLockedRef
                    ? 'Definida pelo POP de Gerência (liberada no início do Briefing)'
                    : 'Visível às unidades apoiadoras somente a partir do início do Briefing'}
                </span>
              </div>

              {isSupportLockedRef ? (
                supportMeta.autoridadeSigilosa ? (
                  <div className="px-3 py-2 rounded-lg bg-amber-950/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Autoridade Responsável sob sigilo até o início do Briefing ({formatDateBr(form.dataBriefing)} às {form.horaBriefing || '-'}).
                    </span>
                  </div>
                ) : form.autoridadeResponsavel ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-900 border border-slate-800 rounded-lg p-2.5">
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Cargo</span>
                      <span className="font-semibold text-slate-100">{form.autoridadeResponsavel.cargo || '-'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Nome</span>
                      <span className="font-semibold text-slate-100">
                        {form.autoridadeResponsavel.name}
                        {form.autoridadeResponsavel.masp ? ` (${form.autoridadeResponsavel.masp})` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Telefone</span>
                      <span className="font-semibold text-sky-300">{form.autoridadeResponsavel.telefone || '-'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">Nenhuma autoridade responsável informada.</div>
                )
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={authoritySearchTerm}
                      onChange={e => setAuthoritySearchTerm(e.target.value)}
                      placeholder="Buscar autoridade por nome ou MASP..."
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                    <select
                      value={form.autoridadeResponsavel?.userId || ''}
                      onChange={e => {
                        const uid = e.target.value;
                        if (!uid) {
                          setForm(prev => ({ ...prev, autoridadeResponsavel: null }));
                          return;
                        }
                        const u = allUsers.find(x => x.id === uid);
                        if (!u) return;
                        const uUnit = units.find(un => un.id === u.unitId);
                        setForm(prev => ({
                          ...prev,
                          autoridadeResponsavel: {
                            userId: u.id,
                            name: u.name,
                            cargo: u.cargo || '',
                            telefone: u.phone || '',
                            masp: u.masp || '',
                            unitName: uUnit?.sigla || uUnit?.name || ''
                          }
                        }));
                      }}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="">Selecionar Autoridade Responsável (opcional)...</option>
                      {allUsers
                        .filter(u => {
                          const q = authoritySearchTerm.trim().toLowerCase();
                          if (!q) return true;
                          return `${u.name || ''} ${u.masp || ''} ${u.cargo || ''}`.toLowerCase().includes(q);
                        })
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
                        .slice(0, 120)
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                            {u.masp ? ` (MASP ${u.masp})` : ''}
                            {u.cargo ? ` — ${u.cargo}` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                  {form.autoridadeResponsavel && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-amber-500/30 rounded-lg px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-200">
                        <span>
                          <strong className="text-amber-300">{form.autoridadeResponsavel.cargo || 'Autoridade'}:</strong>{' '}
                          {form.autoridadeResponsavel.name}
                        </span>
                        {form.autoridadeResponsavel.masp && (
                          <span className="text-slate-400 font-mono">MASP {form.autoridadeResponsavel.masp}</span>
                        )}
                        <span className="text-sky-300 font-semibold">
                          Tel: {form.autoridadeResponsavel.telefone || 'Não informado'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setForm(prev => ({ ...prev, autoridadeResponsavel: null }))}
                        className="text-red-400 hover:text-red-300 text-[11px] font-bold"
                      >
                        Remover
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Gestores Auxiliares com Plenos Poderes neste POP */}
            <div className="bg-slate-950/70 border border-sky-500/30 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>Gestores Auxiliares com Plenos Poderes neste POP</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Qualquer usuário selecionado abaixo terá acesso irrestrito e plenos poderes de gestão/edição exclusivamente neste POP (independentemente do perfil no sistema), assim como o criador e o Delegado Chefe responsável.
                  </p>
                </div>
              </div>

              {isSupportLockedRef ? (
                form.gestoresAuxiliares.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {form.gestoresAuxiliares.map(g => (
                      <div
                        key={g.userId}
                        className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 flex items-center gap-2 text-slate-200"
                      >
                        <span className="font-bold">{g.name}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">{g.cargo || '-'}</span>
                        {g.telefone && (
                          <>
                            <span className="text-slate-500">·</span>
                            {renderWhatsAppPhone(
                              g.telefone,
                              form.tituloPop || editingPop?.codigoUnico,
                              g.name,
                              '',
                              g.cargo
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">Nenhum gestor auxiliar designado no POP de Gerência.</div>
                )
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={gestorAuxSearchTerm}
                      onChange={e => setGestorAuxSearchTerm(e.target.value)}
                      placeholder="Buscar policial (qualquer perfil) por nome ou MASP..."
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                    <select
                      value=""
                      onChange={e => {
                        const uid = e.target.value;
                        if (!uid) return;
                        if (form.gestoresAuxiliares.some(g => g.userId === uid)) return;
                        const u = allUsers.find(x => x.id === uid);
                        if (!u) return;
                        const uUnit = units.find(un => un.id === u.unitId);
                        const uDept = departments.find(d => d.id === (uUnit?.departmentId || u.departmentId));
                        setForm(prev => ({
                          ...prev,
                          gestoresAuxiliares: [
                            ...prev.gestoresAuxiliares,
                            {
                              userId: u.id,
                              name: u.name,
                              cargo: u.cargo || '',
                              masp: u.masp || '',
                              telefone: u.phone || '',
                              unitId: u.unitId || '',
                              unitName: uUnit?.sigla || uUnit?.name || '',
                              departmentId: uDept?.id || u.departmentId || '',
                              departmentName: uDept?.code || uDept?.name || ''
                            }
                          ]
                        }));
                      }}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="">+ Adicionar usuário auxiliar com plenos poderes...</option>
                      {allUsers
                        .filter(u => !form.gestoresAuxiliares.some(g => g.userId === u.id))
                        .filter(u => {
                          const q = gestorAuxSearchTerm.trim().toLowerCase();
                          if (!q) return true;
                          return `${u.name || ''} ${u.masp || ''} ${u.cargo || ''}`.toLowerCase().includes(q);
                        })
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
                        .slice(0, 120)
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                            {u.masp ? ` (MASP ${u.masp})` : ''}
                            {u.cargo ? ` — ${u.cargo}` : ''}
                          </option>
                        ))}
                    </select>
                  </div>

                  {form.gestoresAuxiliares.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.gestoresAuxiliares.map(g => (
                        <div
                          key={g.userId}
                          className="bg-slate-900 border border-sky-500/30 rounded-lg px-3 py-1.5 flex items-center gap-2 text-slate-200"
                        >
                          <span className="font-semibold text-sky-200">{g.name}</span>
                          {g.cargo && <span className="text-slate-400">· {g.cargo}</span>}
                          {g.masp && <span className="text-slate-500 font-mono">({g.masp})</span>}
                          {g.telefone && (
                            <span className="text-slate-400 font-mono text-[11px]">{g.telefone}</span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setForm(prev => ({
                                ...prev,
                                gestoresAuxiliares: prev.gestoresAuxiliares.filter(x => x.userId !== g.userId)
                              }))
                            }
                            className="text-red-400 hover:text-red-300 ml-1"
                            title="Remover gestor auxiliar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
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
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="block text-slate-400 font-semibold">
                    Endereço Completo / Local Exato do Briefing
                  </label>
                  {!isSupportLockedRef && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.briefingNaPropriaUnidade}
                        onChange={e => handleToggleBriefingNaPropriaUnidade(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Na própria unidade</span>
                    </label>
                  )}
                </div>
                <input
                  type="text"
                  disabled={isSupportLockedRef}
                  value={form.enderecoBriefing}
                  onChange={e =>
                    setForm(prev => ({
                      ...prev,
                      enderecoBriefing: e.target.value,
                      briefingNaPropriaUnidade: false
                    }))
                  }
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
                Departamento(s) da Operação{' '}
                {isSupportLockedRef ? '(Somente leitura — herdado do POP de Gerência)' : '(pode selecionar mais de um)'}
              </label>
              {!isSupportLockedRef && (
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
              )}
              {form.departamentosOperacao.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {form.departamentosOperacao.map(d => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-semibold"
                    >
                      <span>{getShortDeptSigla(d)}</span>
                      {!isSupportLockedRef && (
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
                      )}
                    </span>
                  ))}
                </div>
              ) : isSupportLockedRef ? (
                <span className="text-[11px] text-slate-500">Nenhum departamento listado.</span>
              ) : null}
            </div>
          </div>

          {/* SEÇÃO 2: PERNOITE E HOSPEDAGENS (BUSCA GOOGLE + MANUAL + DISTÂNCIA BRIEFING) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-amber-400 inline-flex items-center gap-1.5">
                  <Hotel className="w-4 h-4" />
                  <span>2. Pernoite e Hospedagens (Hotéis / Pousadas / Airbnb / Albergues)</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isSupportLockedRef
                    ? 'Opcional. Cidade definida pelo POP de Gerência para pernoite seguro sem levantar suspeitas; você pode usar as indicações ou escolher outra hospedagem nesta mesma cidade.'
                    : 'Local onde as unidades apoiadoras/visitantes poderão pernoitar sem levantar suspeitas ou prejudicar o sigilo da operação.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualLodging(v => !v)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-bold"
              >
                + Cadastrar Hospedagem Manual
              </button>
            </div>

            {/* Regra automática de dispensa de pernoite (< 60 km E < 2 horas até briefing/alvos) */}
            {pernoiteRuleSummary && (
              <div
                className={`rounded-xl p-3 border text-[11px] space-y-1 ${
                  pernoiteRuleSummary.allDispensed
                    ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                    : 'bg-amber-950/25 border-amber-500/35 text-amber-200'
                }`}
              >
                <div className="font-bold">
                  {pernoiteRuleSummary.allDispensed
                    ? 'Pernoite dispensado automaticamente (< 60 km e < 2h de deslocamento)'
                    : 'Regra de Pernoite (≥ 60 km ou ≥ 2h de deslocamento exige hospedagem)'}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                  {pernoiteRuleSummary.items.map(it => (
                    <span
                      key={it.unitId}
                      className={`px-2 py-0.5 rounded border ${
                        it.dispensado
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                      }`}
                    >
                      <strong>{it.label}</strong>: máx. {it.maxDistKm} km (~{formatFlightMinutesClient(it.maxTempoMin)}) —{' '}
                      {it.dispensado ? 'Pernoite dispensado' : 'Pernoite recomendado'}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Modo de Pernoite no POP de Gerência: Mesmo local vs Separado por departamento */}
            {form.tipoPop === 'GERENCIA' && (
              <div className="flex flex-wrap items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
                <span className="text-[11px] font-bold text-slate-300 px-1">Distribuição do Pernoite:</span>
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, pernoiteModo: 'UNICO' }))}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    form.pernoiteModo === 'UNICO'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-700'
                  }`}
                >
                  Todos no mesmo local
                </button>
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, pernoiteModo: 'POR_DEPARTAMENTO' }))}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    form.pernoiteModo === 'POR_DEPARTAMENTO'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-700'
                  }`}
                >
                  Separar cidade por departamento (sigilo entre apoiadores)
                </button>
              </div>
            )}

            {/* Modo POR_DEPARTAMENTO em 2 Etapas (somente Gerência): Etapa 1 = Criar Grupos de Hospedagem; Etapa 2 = Destinar na seção de Apoio */}
            {form.tipoPop === 'GERENCIA' && form.pernoiteModo === 'POR_DEPARTAMENTO' && (
              <div className="bg-slate-950/70 border border-cyan-500/30 rounded-xl p-3.5 space-y-3">
                <div className="space-y-1">
                  <div className="text-[11px] text-cyan-200 font-bold">
                    Etapa 1 — Crie os Grupos de Hospedagem (sem precisar vincular departamentos agora)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Crie um ou mais grupos de cidades/hotéis abaixo. Na seção <strong>Previsão de Apoio</strong>, você destinará qual unidade ou departamento externo ficará em cada grupo (sigilo absoluto entre apoiadores).
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Nome do Grupo</label>
                    <input
                      type="text"
                      value={newLodgingGroupName}
                      onChange={e => setNewLodgingGroupName(e.target.value)}
                      placeholder={`Ex.: Grupo ${form.gruposHospedagem.length + 1} — Região Norte`}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">UF</label>
                    <select
                      value={newLodgingGroupUf}
                      onChange={e => {
                        setNewLodgingGroupUf(e.target.value);
                        ensureUfLoaded(e.target.value);
                        setNewLodgingGroupCity('');
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                    >
                      {ESTADOS_BR.map(uf => (
                        <option key={uf.sigla} value={uf.sigla}>
                          {uf.sigla}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Cidade de Pernoite</label>
                    <input
                      list="pop-dept-pern-cidades"
                      value={newLodgingGroupCity}
                      onChange={e => setNewLodgingGroupCity(e.target.value)}
                      placeholder="Digite ou selecione a cidade"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                    <datalist id="pop-dept-pern-cidades">
                      {(municipiosCache[newLodgingGroupUf] || []).map(m => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Diária Est. (R$)</label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={newLodgingGroupDiaria}
                      onChange={e => setNewLodgingGroupDiaria(e.target.value)}
                      placeholder="Ex.: 220"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Noites</label>
                    <input
                      type="number"
                      min={1}
                      value={newLodgingGroupDiarias}
                      onChange={e => setNewLodgingGroupDiarias(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100 tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={() => {
                        const city = newLodgingGroupCity.trim();
                        if (!city) {
                          setFeedback({ type: 'error', message: 'Informe a cidade do grupo de hospedagem.' });
                          return;
                        }
                        const grpId = makeId('grphosp');
                        const grpName =
                          newLodgingGroupName.trim() || `Grupo ${form.gruposHospedagem.length + 1} (${city}/${newLodgingGroupUf})`;
                        const newGroup: PopGrupoHospedagem = {
                          id: grpId,
                          nome: grpName,
                          cidade: { uf: newLodgingGroupUf, municipio: city },
                          hospedagens: [],
                          custoEstimadoDiaria: newLodgingGroupDiaria ? Number(newLodgingGroupDiaria) : null,
                          quantidadeDiarias: Math.max(1, Number(newLodgingGroupDiarias || 1))
                        };
                        setForm(prev => ({
                          ...prev,
                          gruposHospedagem: [...prev.gruposHospedagem, newGroup]
                        }));
                        setActiveLodgingGroupId(grpId);
                        runGooglePlacesSearch('lodging', city, newLodgingGroupUf);
                        setNewLodgingGroupName('');
                        setNewLodgingGroupCity('');
                        setNewLodgingGroupDiaria('');
                        setNewLodgingGroupDiarias('1');
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold"
                    >
                      + Criar Grupo
                    </button>
                  </div>
                </div>

                {form.gruposHospedagem.length > 0 && (
                  <div className="space-y-2.5">
                    {form.gruposHospedagem.map(grp => {
                      const isActiveGrp = activeLodgingGroupId === grp.id;
                      return (
                        <div
                          key={grp.id}
                          className={`bg-slate-900 border rounded-xl p-3 space-y-2 ${
                            isActiveGrp ? 'border-cyan-500/60' : 'border-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-cyan-300">{grp.nome}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-200 font-semibold">
                                {grp.cidade.municipio}/{grp.cidade.uf}
                              </span>
                              {grp.custoEstimadoDiaria != null && grp.custoEstimadoDiaria > 0 && (
                                <span className="text-slate-400 tabular-nums">
                                  · R$ {grp.custoEstimadoDiaria}/noite ({grp.quantidadeDiarias || 1} noite(s))
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveLodgingGroupId(grp.id);
                                  runGooglePlacesSearch('lodging', grp.cidade.municipio, grp.cidade.uf);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Search className="w-3 h-3" /> Buscar Hotéis
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setForm(prev => ({
                                    ...prev,
                                    gruposHospedagem: prev.gruposHospedagem.filter(g => g.id !== grp.id),
                                    departamentosApoio: prev.departamentosApoio.map(d =>
                                      d.grupoHospedagemId === grp.id ? { ...d, grupoHospedagemId: null } : d
                                    ),
                                    unidadesApoio: prev.unidadesApoio.map(u =>
                                      u.grupoHospedagemId === grp.id ? { ...u, grupoHospedagemId: null } : u
                                    )
                                  }))
                                }
                                className="text-red-400 hover:text-red-300 p-1"
                                title="Remover grupo de hospedagem"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isActiveGrp && googleLodgingResults.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {googleLodgingResults.slice(0, 8).map(place => {
                                const hasH = (grp.hospedagens || []).some(h => h.id === place.id);
                                return (
                                  <button
                                    key={`${grp.id}-${place.id}`}
                                    type="button"
                                    onClick={() =>
                                      setForm(prev => ({
                                        ...prev,
                                        gruposHospedagem: prev.gruposHospedagem.map(g =>
                                          g.id === grp.id
                                            ? {
                                                ...g,
                                                hospedagens: hasH
                                                  ? (g.hospedagens || []).filter(h => h.id !== place.id)
                                                  : [...(g.hospedagens || []), place]
                                              }
                                            : g
                                        )
                                      }))
                                    }
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition ${
                                      hasH
                                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                        : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                                    }`}
                                  >
                                    {hasH ? '✓ ' : '+ '}
                                    {place.nome}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {(grp.hospedagens || []).length > 0 && (
                            <div className="text-[11px] text-emerald-300">
                              Hospedagens vinculadas ({grp.hospedagens.length}):{' '}
                              {grp.hospedagens.map(h => h.nome).join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Cidades sugeridas para pernoite (Modo UNICO ou POP de Apoio) */}
            {(form.tipoPop === 'APOIO' || form.pernoiteModo === 'UNICO') && (
              <div className="space-y-2">
                <label className="block font-semibold text-slate-300">
                  {isSupportLockedRef
                    ? 'Cidade definida pelo POP de Gerência para pernoite (clique na lupa para buscar outras hospedagens nesta cidade)'
                    : 'Cidade(s) sugerida(s) para pernoite (busca automática de hospedagens no Google)'}
                </label>
                {!isSupportLockedRef && (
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
                )}

                {form.cidadesPernoite.length > 0 ? (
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
                        {!isSupportLockedRef && (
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
                        )}
                      </span>
                    ))}
                  </div>
                ) : isSupportLockedRef ? (
                  <div className="text-[11px] text-slate-500">
                    Nenhuma cidade de pernoite obrigatória definida para o seu departamento.
                  </div>
                ) : null}
              </div>
            )}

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

          {/* SEÇÃO 3: HOSPITAIS, CLÍNICAS VETERINÁRIAS (CANIL) — TODAS AS CIDADES DA OPERAÇÃO */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-amber-400 inline-flex items-center gap-1.5">
                  <Hospital className="w-4 h-4" />
                  <span>
                    3. Hospitais de Referência
                    {requiresVeterinaryClinic ? ' e Clínicas Veterinárias (K9)' : ''}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isSupportLockedRef
                    ? 'Hospitais e clínicas veterinárias são liberados automaticamente 30 minutos após o início do Briefing (somente leitura).'
                    : `Cobertura para todas as cidades da operação. Se o Google não indicar o local desejado, utilize "Marcar no Mapa".`}
                </p>
              </div>
              {!isSupportLockedRef && form.cidadesOperacao.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    for (const c of form.cidadesOperacao) {
                      runGooglePlacesSearch('hospital', c.municipio, c.uf);
                      if (requiresVeterinaryClinic) runGooglePlacesSearch('veterinary', c.municipio, c.uf);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-bold inline-flex items-center gap-1"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Buscar em Todas as Cidades ({form.cidadesOperacao.length})</span>
                </button>
              )}
              {isSupportLockedRef && (
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-400" />
                  <span>Somente leitura</span>
                </span>
              )}
            </div>

            {/* Pergunta: Terá emprego de unidade Canina? */}
            {form.tipoPop === 'GERENCIA' && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/80 border border-amber-500/30 rounded-xl p-3">
                <div className="flex items-center gap-2">
                  <Dog className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-100">Terá emprego de unidade Canina?</div>
                    <div className="text-[11px] text-slate-400">
                      Se sim, torna-se obrigatório indicar clínica veterinária de referência e habilita seleção de unidades com Canil na Seção 4.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setForm(prev => ({ ...prev, empregoCanino: true }));
                      for (const c of form.cidadesOperacao) {
                        runGooglePlacesSearch('veterinary', c.municipio, c.uf);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg font-bold ${
                      form.empregoCanino
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, empregoCanino: false }))}
                    className={`px-3 py-1.5 rounded-lg font-bold ${
                      !form.empregoCanino
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Não
                  </button>
                </div>
              </div>
            )}

            {isSupportLockedRef ? (
              supportMeta.hospitaisSigilosos ? (
                <div className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/40 text-amber-200 flex items-center gap-2 text-[11px] font-semibold">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Hospitais de referência e clínicas veterinárias ficam sob sigilo e serão exibidos automaticamente 30 minutos após o início do Briefing ({supportMeta.desbloqueioSigiloEm || 'briefing + 30 min'}).
                  </span>
                </div>
              ) : form.hospitais.length === 0 && form.clinicasVeterinarias.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-slate-400">
                  Nenhum hospital ou clínica veterinária de referência cadastrado no POP de Gerência.
                </div>
              ) : null
            ) : form.cidadesOperacao.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Adicione uma ou mais cidades na Seção 1 para listar automaticamente hospitais{requiresVeterinaryClinic ? ' e clínicas veterinárias' : ''}, ou marque diretamente no mapa.
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setMapPickerState({
                        kind: 'manual_hospital',
                        title: 'Selecionar Hospital de Referência no Mapa',
                        initialCity: form.cidadeBriefing || '',
                        initialUf: form.estadoBriefing || 'MG',
                        initialLat: form.briefingLat,
                        initialLng: form.briefingLng
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold inline-flex items-center gap-1"
                  >
                    <MapIcon className="w-3 h-3" /> Hospital no Mapa
                  </button>
                  {requiresVeterinaryClinic && (
                    <button
                      type="button"
                      onClick={() =>
                        setMapPickerState({
                          kind: 'manual_vet',
                          title: 'Selecionar Clínica Veterinária no Mapa',
                          initialCity: form.cidadeBriefing || '',
                          initialUf: form.estadoBriefing || 'MG',
                          initialLat: form.briefingLat,
                          initialLng: form.briefingLng
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold inline-flex items-center gap-1"
                    >
                      <MapIcon className="w-3 h-3" /> Vet no Mapa
                    </button>
                  )}
                </div>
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
                          {requiresVeterinaryClinic && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                selectedVetCount > 0
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                              }`}
                            >
                              {selectedVetCount > 0
                                ? `✓ ${selectedVetCount} clínica(s) vet`
                                : 'Obrigatório clínica vet'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              runGooglePlacesSearch('hospital', city.municipio, city.uf);
                              if (requiresVeterinaryClinic) {
                                runGooglePlacesSearch('veterinary', city.municipio, city.uf);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold inline-flex items-center gap-1"
                          >
                            <Search className="w-3 h-3" /> Buscar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMapPickerState({
                                kind: 'manual_hospital',
                                title: `Selecionar Hospital no Mapa — ${city.municipio}/${city.uf}`,
                                initialCity: city.municipio,
                                initialUf: city.uf,
                                initialLat: form.briefingLat,
                                initialLng: form.briefingLng
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold inline-flex items-center gap-1"
                          >
                            <MapIcon className="w-3 h-3" /> Hospital no Mapa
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
                              setManualPointLat(null);
                              setManualPointLng(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold"
                          >
                            + Hospital Manual
                          </button>
                          {requiresVeterinaryClinic && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setMapPickerState({
                                    kind: 'manual_vet',
                                    title: `Selecionar Clínica Veterinária no Mapa — ${city.municipio}/${city.uf}`,
                                    initialCity: city.municipio,
                                    initialUf: city.uf,
                                    initialLat: form.briefingLat,
                                    initialLng: form.briefingLng
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold inline-flex items-center gap-1"
                              >
                                <MapIcon className="w-3 h-3" /> Vet no Mapa
                              </button>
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
                                  setManualPointLat(null);
                                  setManualPointLng(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold"
                              >
                                + Vet Manual
                              </button>
                            </>
                          )}
                        </div>
                      </div>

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
                            Nenhum hospital retornado ainda para {city.municipio}/{city.uf}. Use “Buscar” ou “Hospital no Mapa”.
                          </div>
                        )}
                      </div>

                      {/* Clínicas Veterinárias desta cidade */}
                      {requiresVeterinaryClinic && (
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
                              Nenhuma clínica veterinária retornada ainda para {city.municipio}/{city.uf}. Use “Buscar” ou “Vet no Mapa”.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Formulário manual / confirmação pós-mapa de Hospital ou Clínica Vet */}
            {!isSupportLockedRef && manualPointCity && (
              <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
                  <span>
                    Cadastrar {manualPointCity.field === 'hospitais' ? 'Hospital' : 'Clínica Veterinária'} — {manualPointCity.municipio}/{manualPointCity.uf}
                    {manualPointLat != null && manualPointLng != null && (
                      <span className="ml-2 font-mono text-emerald-300">
                        ({manualPointLat.toFixed(5)}, {manualPointLng.toFixed(5)})
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualPointCity(null);
                      setManualPointLat(null);
                      setManualPointLng(null);
                    }}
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
                    placeholder="Nome do estabelecimento (ex.: UPA / Hospital Municipal / Clínica Vet)"
                    className="md:col-span-4 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                  <div className="md:col-span-6 flex gap-1.5">
                    <input
                      type="text"
                      value={manualPointEndereco}
                      onChange={e => setManualPointEndereco(e.target.value)}
                      placeholder="Endereço completo (rua, nº, bairro)"
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMapPickerState({
                          kind: manualPointCity.field === 'hospitais' ? 'manual_hospital' : 'manual_vet',
                          title: `Marcar ${manualPointCity.field === 'hospitais' ? 'Hospital' : 'Clínica Veterinária'} no Mapa`,
                          initialAddress: manualPointEndereco,
                          initialCity: manualPointCity.municipio,
                          initialUf: manualPointCity.uf,
                          initialLat: manualPointLat ?? form.briefingLat,
                          initialLng: manualPointLng ?? form.briefingLng
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-bold inline-flex items-center gap-1"
                    >
                      <MapIcon className="w-3.5 h-3.5" /> Mapa
                    </button>
                  </div>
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

          {/* SEÇÃO 4 (GERÊNCIA): PREVISÃO DE APOIO (LIMPA, SIGLAS, CANIL, AEROTÁTICO) */}
          {form.tipoPop === 'GERENCIA' && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold uppercase tracking-wider text-amber-400">
                    4. Previsão de Apoio (Unidades, Departamentos, Canil e Aerotático)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Para unidades externas especializadas (ex.: CORE), selecione o respectivo departamento (ex.: COE) — a gestão das unidades será feita no POP de Apoio.
                  </p>
                </div>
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
                        apoioAerotatico: false,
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
                <div className="space-y-4 pt-3 border-t border-slate-800">
                  {/* Unidades com Canil (quando empregoCanino = true) */}
                  {form.empregoCanino && (
                    <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-300 inline-flex items-center gap-1.5">
                          <Dog className="w-4 h-4" />
                          <span>Unidades com Canil (distância até o Briefing)</span>
                        </span>
                        <span className="text-[11px] text-slate-400">{allCanilUnits.length} unidade(s)</span>
                      </div>
                      {allCanilUnits.length === 0 ? (
                        <div className="text-[11px] text-slate-500">Nenhuma unidade com Canil cadastrada.</div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {allCanilUnits.map(({ unit, dept, distanciaBriefingKm }) => {
                            const sel = form.unidadesApoio.some(x => x.unitId === unit.id);
                            return (
                              <button
                                key={`canil-${unit.id}`}
                                type="button"
                                onClick={() => {
                                  setForm(prev => {
                                    const exists = prev.unidadesApoio.some(x => x.unitId === unit.id);
                                    return {
                                      ...prev,
                                      unidadesApoio: exists
                                        ? prev.unidadesApoio.filter(x => x.unitId !== unit.id)
                                        : [
                                            ...prev.unidadesApoio,
                                            {
                                              departmentId: unit.departmentId,
                                              departmentName: dept?.name || '',
                                              unitId: unit.id,
                                              unitName: unit.name,
                                              unitSigla: unit.sigla || '',
                                              hasCanil: true,
                                              distanciaBriefingKm
                                            }
                                          ]
                                    };
                                  });
                                }}
                                title={`${unit.name} (${dept?.name || ''})`}
                                className={`text-left px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2 ${
                                  sel
                                    ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-extrabold truncate">
                                    {unit.sigla || formatCoeLabelForReports(unit.name)}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {dept ? getShortDeptSigla(dept.name) : ''}
                                  </div>
                                </div>
                                <span className="font-mono text-[11px] text-amber-300 font-bold shrink-0 tabular-nums">
                                  {distanciaBriefingKm != null ? `${distanciaBriefingKm} km` : '—'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Apoio Aerotático? */}
                  <div className="bg-slate-950/70 border border-cyan-500/30 rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Plane className="w-4 h-4 text-cyan-400 shrink-0" />
                        <div>
                          <div className="font-bold text-slate-100">Apoio Aerotático?</div>
                          <div className="text-[11px] text-slate-400">
                            {unitHasAircraft
                              ? 'Lista unidades com apoio aéreo, tempo estimado de voo, helipontos homologados e pernoite da aeronave.'
                              : 'Seleciona unidade aérea de apoio, exibe tempo estimado de voo até briefing/alvos e permite sugerir a cidade de pernoite aéreo.'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setForm(prev => ({ ...prev, apoioAerotatico: true }));
                            if (unitHasAircraft) {
                              for (const c of form.cidadesOperacao) {
                                runGooglePlacesSearch('airport', c.municipio, c.uf);
                                runGooglePlacesSearch('heliport', c.municipio, c.uf);
                              }
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg font-bold ${
                            form.apoioAerotatico
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:text-white'
                          }`}
                        >
                          Sim
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm(prev => ({ ...prev, apoioAerotatico: false }))}
                          className={`px-3 py-1.5 rounded-lg font-bold ${
                            !form.apoioAerotatico
                              ? 'bg-slate-700 text-white'
                              : 'bg-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          Não
                        </button>
                      </div>
                    </div>

                    {form.apoioAerotatico && (
                      <div className="space-y-3 pt-2 border-t border-slate-800">
                        {/* Unidades aéreas com tempo de voo até Briefing e Alvos */}
                        <div className="space-y-1.5">
                          <div className="font-bold text-cyan-300">
                            Unidades com Apoio Aéreo (tempo estimado de voo a 210 km/h)
                          </div>
                          {allAircraftUnits.length === 0 ? (
                            <div className="text-[11px] text-slate-500">Nenhuma unidade aérea cadastrada.</div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {allAircraftUnits.map(({ unit, dept, distanciaAereaKm, tempoVooMin, targetFlights }) => {
                                const sel = form.unidadesApoio.some(x => x.unitId === unit.id);
                                const maxTargetFlight =
                                  targetFlights.length > 0
                                    ? targetFlights.reduce((a, b) => (b.min > a.min ? b : a), targetFlights[0])
                                    : null;
                                return (
                                  <button
                                    key={`aero-${unit.id}`}
                                    type="button"
                                    onClick={() => {
                                      setForm(prev => {
                                        const exists = prev.unidadesApoio.some(x => x.unitId === unit.id);
                                        return {
                                          ...prev,
                                          unidadesApoio: exists
                                            ? prev.unidadesApoio.filter(x => x.unitId !== unit.id)
                                            : [
                                                ...prev.unidadesApoio,
                                                {
                                                  departmentId: unit.departmentId,
                                                  departmentName: dept?.name || '',
                                                  unitId: unit.id,
                                                  unitName: unit.name,
                                                  unitSigla: unit.sigla || '',
                                                  hasAircraft: true,
                                                  distanciaBriefingKm: distanciaAereaKm,
                                                  tempoVooBriefingMin: tempoVooMin
                                                }
                                              ]
                                        };
                                      });
                                    }}
                                    title={`${unit.name} (${dept?.name || ''})`}
                                    className={`text-left px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2 ${
                                      sel
                                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="font-extrabold truncate">
                                        {unit.sigla || formatCoeLabelForReports(unit.name)}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {dept ? getShortDeptSigla(dept.name) : ''}
                                      </div>
                                      {maxTargetFlight && (
                                        <div className="text-[10px] text-sky-300 mt-0.5 tabular-nums">
                                          Alvos: até {formatFlightMinutesClient(maxTargetFlight.min)} ({maxTargetFlight.km} km)
                                        </div>
                                      )}
                                    </div>
                                    <div className="text-right shrink-0 font-mono tabular-nums">
                                      <div className="text-[11px] font-bold text-cyan-300">
                                        {formatFlightMinutesClient(tempoVooMin)}
                                      </div>
                                      {distanciaAereaKm != null && (
                                        <div className="text-[10px] text-slate-400">Briefing · {distanciaAereaKm} km</div>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Resumo de Tempo de Voo até cada Alvo (para unidade aérea selecionada) */}
                          {(() => {
                            const selectedAero = allAircraftUnits.find(a =>
                              form.unidadesApoio.some(u => u.unitId === a.unit.id)
                            );
                            if (!selectedAero || selectedAero.targetFlights.length === 0) return null;
                            return (
                              <div className="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-2.5 space-y-1.5">
                                <div className="text-[11px] font-bold text-cyan-300">
                                  Tempo estimado de voo ({selectedAero.unit.sigla || selectedAero.unit.name} → Alvos):
                                </div>
                                <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                                  {selectedAero.targetFlights.map(tf => (
                                    <span
                                      key={tf.label}
                                      className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200"
                                    >
                                      <strong>{tf.label}:</strong> {formatFlightMinutesClient(tf.min)} ({tf.km} km)
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Liberação antecipada de coordenadas para apoio aéreo */}
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                          <div className="font-bold text-slate-100">
                            Deseja liberar as coordenadas dos alvos antes do horário do briefing para planejamento de voo? (Sugere-se ao menos 24h de antecedência)
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setForm(prev => ({ ...prev, liberarCoordenadasAereo24h: true }))}
                              className={`px-3 py-1.5 rounded-lg font-bold ${
                                form.liberarCoordenadasAereo24h
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              Sim — Liberar 24h antes do Briefing
                            </button>
                            <button
                              type="button"
                              onClick={() => setForm(prev => ({ ...prev, liberarCoordenadasAereo24h: false }))}
                              className={`px-3 py-1.5 rounded-lg font-bold ${
                                !form.liberarCoordenadasAereo24h
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              Não — Regra padrão (2h + tempo de voo)
                            </button>
                          </div>
                          {!form.liberarCoordenadasAereo24h && (
                            <div className="text-[11px] text-amber-200 bg-amber-950/30 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                              As coordenadas dos alvos serão liberadas automaticamente para a unidade aérea <strong>2 horas antes do briefing somado ao tempo estimado de deslocamento aéreo</strong> da base até o briefing (ex.: 3h de voo → liberação 5h antes do briefing).
                            </div>
                          )}
                        </div>

                        {/* Sugestão de Cidade de Pernoite Aéreo (para criador não-aéreo) OU Planejamento Completo (para unidade aérea) */}
                        {!unitHasAircraft ? (
                          <div className="bg-slate-900 border border-indigo-500/35 rounded-xl p-3.5 space-y-2.5">
                            <div>
                              <div className="font-bold text-indigo-300">
                                Cidade sugerida para pernoite da equipe aérea e da aeronave
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Os locais de pouso, aeroportos, pernoite da aeronave e marcação de pontos no mapa serão planejados diretamente pela unidade com aeronaves selecionada assim que a operação ficar visível para ela.
                              </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-semibold text-slate-400 mb-1">UF</label>
                                <select
                                  value={form.cidadeSugestaoPernoiteAereo?.uf || form.estadoBriefing || 'MG'}
                                  onChange={e => {
                                    const uf = e.target.value;
                                    ensureUfLoaded(uf);
                                    setForm(prev => ({
                                      ...prev,
                                      cidadeSugestaoPernoiteAereo: {
                                        uf,
                                        municipio: prev.cidadeSugestaoPernoiteAereo?.municipio || ''
                                      }
                                    }));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                >
                                  {ESTADOS_BR.map(uf => (
                                    <option key={uf.sigla} value={uf.sigla}>
                                      {uf.sigla}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="sm:col-span-7">
                                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                                  Município sugerido para pernoite aéreo
                                </label>
                                <input
                                  list="pop-aero-sugestao-cidades"
                                  value={form.cidadeSugestaoPernoiteAereo?.municipio || ''}
                                  onChange={e => {
                                    const val = e.target.value;
                                    const uf = form.cidadeSugestaoPernoiteAereo?.uf || form.estadoBriefing || 'MG';
                                    setForm(prev => ({
                                      ...prev,
                                      cidadeSugestaoPernoiteAereo: val.trim() ? { uf, municipio: val } : null
                                    }));
                                  }}
                                  placeholder="Ex.: cidade estratégica sugerida para pernoite da tripulação/aeronave"
                                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                                />
                                <datalist id="pop-aero-sugestao-cidades">
                                  {(municipiosCache[form.cidadeSugestaoPernoiteAereo?.uf || form.estadoBriefing || 'MG'] || []).map(m => (
                                    <option key={m} value={m} />
                                  ))}
                                </datalist>
                              </div>
                              <div className="sm:col-span-2">
                                {form.cidadeSugestaoPernoiteAereo?.municipio && (
                                  <button
                                    type="button"
                                    onClick={() => setForm(prev => ({ ...prev, cidadeSugestaoPernoiteAereo: null }))}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                                  >
                                    Limpar
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-cyan-300">
                                  Helipontos / Pistas Homologadas ({form.aeroportosHeliportos.length})
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMapPickerState({
                                      kind: 'aerodromo_manual',
                                      title: 'Marcar Heliponto / Pista de Pouso no Mapa',
                                      initialCity: form.cidadesOperacao[0]?.municipio || form.cidadeBriefing,
                                      initialUf: form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG',
                                      initialLat: form.briefingLat,
                                      initialLng: form.briefingLng
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-bold text-[11px] inline-flex items-center gap-1"
                                >
                                  <MapIcon className="w-3 h-3" /> Marcar no Mapa
                                </button>
                              </div>
                              {(googleAirportResults.length > 0 || googleHeliportResults.length > 0) && (
                                <div className="max-h-36 overflow-y-auto space-y-1">
                                  {[...googleAirportResults, ...googleHeliportResults].map(a => {
                                    const sel = form.aeroportosHeliportos.some(x => x.id === a.id);
                                    return (
                                      <button
                                        key={a.id}
                                        type="button"
                                        onClick={() => toggleAerodromo(a)}
                                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition ${
                                          sel
                                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                                            : 'bg-slate-950 border-slate-800 text-slate-300'
                                        }`}
                                      >
                                        <span className="font-bold">[{a.tipo}] {a.nome}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              {form.aeroportosHeliportos.length > 0 && (
                                <div className="space-y-1">
                                  {form.aeroportosHeliportos.map(a => (
                                    <div
                                      key={a.id}
                                      className="flex items-center justify-between gap-2 bg-slate-950 border border-cyan-500/30 rounded-lg px-2.5 py-1.5"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-bold text-cyan-200 truncate">{a.nome}</div>
                                        <div className="text-[10px] text-slate-400 truncate">{a.endereco}</div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => toggleAerodromo(a)}
                                        className="text-red-400 hover:text-red-300"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-indigo-300">
                                  Pernoite da Aeronave ({form.pernoiteAeronave.length})
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMapPickerState({
                                      kind: 'pernoite_aeronave',
                                      title: 'Marcar Local Físico de Pernoite da Aeronave no Mapa',
                                      initialCity: form.cidadesPernoite[0]?.municipio || form.cidadeBriefing,
                                      initialUf: form.cidadesPernoite[0]?.uf || form.estadoBriefing || 'MG',
                                      initialLat: form.briefingLat,
                                      initialLng: form.briefingLng
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-bold text-[11px] inline-flex items-center gap-1"
                                >
                                  <MapIcon className="w-3 h-3" /> Marcar no Mapa
                                </button>
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Marque qualquer local físico no mapa adequado para guarda/pernoite da aeronave e hospedagem próxima à tripulação.
                              </div>
                              {form.pernoiteAeronave.length > 0 && (
                                <div className="space-y-1">
                                  {form.pernoiteAeronave.map(p => (
                                    <div
                                      key={p.id}
                                      className="flex items-center justify-between gap-2 bg-slate-950 border border-indigo-500/30 rounded-lg px-2.5 py-1.5"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-bold text-indigo-200 truncate">{p.nome}</div>
                                        <div className="text-[10px] text-slate-400 truncate">{p.endereco}</div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setForm(prev => ({
                                            ...prev,
                                            pernoiteAeronave: prev.pernoiteAeronave.filter(x => x.id !== p.id)
                                          }))
                                        }
                                        className="text-red-400 hover:text-red-300"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Demais Unidades do Mesmo Departamento e Outros Departamentos (com Siglas) */}
                  <div className="flex flex-wrap gap-4">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                      <input
                        type="checkbox"
                        checked={form.apoioMesmoDepartamento}
                        onChange={e =>
                          setForm(prev => ({
                            ...prev,
                            apoioMesmoDepartamento: e.target.checked,
                            unidadesApoio: e.target.checked
                              ? prev.unidadesApoio
                              : prev.unidadesApoio.filter(u => u.hasCanil || u.hasAircraft)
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
                    <div className="space-y-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                      <div className="font-bold text-amber-300">
                        Unidades de {getShortDeptSigla(activeDeptName)} (siglas):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sameDeptOtherUnits.map(u => {
                          const sel = form.unidadesApoio.some(x => x.unitId === u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              title={formatCoeLabelForReports(u.name)}
                              onClick={() => toggleSupportUnit(u)}
                              className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                                sel
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {u.sigla || formatCoeLabelForReports(u.name)}
                            </button>
                          );
                        })}
                      </div>

                      {form.pernoiteModo === 'POR_DEPARTAMENTO' &&
                        form.gruposHospedagem.length > 0 &&
                        form.unidadesApoio.length > 0 && (
                          <div className="pt-2 border-t border-slate-800 space-y-1.5">
                            <div className="text-[11px] font-bold text-cyan-300">
                              Destinação de Hospedagem por Unidade Selecionada (Etapa 2):
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {form.unidadesApoio.map(u => {
                                const unitObj = units.find(x => x.id === u.unitId);
                                const pernEval = evaluateUnitPernoiteNeed(unitObj);
                                return (
                                  <div
                                    key={`hosp-unit-${u.unitId}`}
                                    className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-semibold text-slate-200 truncate block">
                                        {u.unitSigla || formatCoeLabelForReports(u.unitName)}
                                      </span>
                                      {pernEval?.dispensado && (
                                        <span className="text-[10px] text-emerald-300 font-semibold">
                                          Dispensado ({pernEval.maxDistKm} km · &lt; 60 km / &lt; 2h)
                                        </span>
                                      )}
                                    </div>
                                    <select
                                      value={u.grupoHospedagemId || ''}
                                      onChange={e => {
                                        const gid = e.target.value || null;
                                        setForm(prev => ({
                                          ...prev,
                                          unidadesApoio: prev.unidadesApoio.map(item =>
                                            item.unitId === u.unitId ? { ...item, grupoHospedagemId: gid } : item
                                          )
                                        }));
                                      }}
                                      className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100 max-w-[200px]"
                                    >
                                      <option value="">
                                        {pernEval?.dispensado ? 'Dispensado (< 60 km / < 2h)' : 'Sem hospedagem'}
                                      </option>
                                      {form.gruposHospedagem.map(g => (
                                        <option key={g.id} value={g.id}>
                                          {g.nome} ({g.cidade.municipio}/{g.cidade.uf})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  {form.apoioOutrosDepartamentos && (
                    <div className="space-y-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                      <div className="font-bold text-cyan-300">
                        Departamentos externos apoiadores (siglas):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {otherDepartments.map(d => {
                          const sel = form.departamentosApoio.some(x => x.departmentId === d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              title={formatCoeLabelForReports(d.name)}
                              onClick={() => toggleExternalDepartmentSupport(d)}
                              className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                                sel
                                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {getShortDeptSigla(d.name)}
                            </button>
                          );
                        })}
                      </div>

                      {form.pernoiteModo === 'POR_DEPARTAMENTO' &&
                        form.gruposHospedagem.length > 0 &&
                        form.departamentosApoio.length > 0 && (
                          <div className="pt-2 border-t border-slate-800 space-y-1.5">
                            <div className="text-[11px] font-bold text-cyan-300">
                              Destinação de Hospedagem por Departamento Externo (Etapa 2):
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {form.departamentosApoio.map(d => (
                                <div
                                  key={`hosp-dept-${d.departmentId}`}
                                  className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5"
                                >
                                  <span className="font-semibold text-cyan-200 truncate">
                                    {d.departmentSigla || getShortDeptSigla(d.departmentName)}
                                  </span>
                                  <select
                                    value={d.grupoHospedagemId || ''}
                                    onChange={e => {
                                      const gid = e.target.value || null;
                                      setForm(prev => ({
                                        ...prev,
                                        departamentosApoio: prev.departamentosApoio.map(item =>
                                          item.departmentId === d.departmentId
                                            ? { ...item, grupoHospedagemId: gid }
                                            : item
                                        )
                                      }));
                                    }}
                                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100 max-w-[210px]"
                                  >
                                    <option value="">Sem hospedagem definida</option>
                                    {form.gruposHospedagem.map(g => (
                                      <option key={g.id} value={g.id}>
                                        {g.nome} ({g.cidade.municipio}/{g.cidade.uf})
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PLANEJAMENTO AEROTÁTICO NO POP DE APOIO (quando unidade possui aeronaves) */}
          {form.tipoPop === 'APOIO' && unitHasAircraft && (
            <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold uppercase tracking-wider text-cyan-400 inline-flex items-center gap-1.5">
                    <Plane className="w-4 h-4" />
                    <span>Planejamento Aerotático & Mapa Tático</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {supportMeta.tempoVooBaseBriefingMin != null
                      ? `Tempo estimado de voo Base → Briefing: ${formatFlightMinutesClient(supportMeta.tempoVooBaseBriefingMin)} (${supportMeta.distanciaBaseBriefingKm ?? '-'} km).`
                      : 'Visualize todos os alvos simultaneamente e marque pontos táticos de pouso, extração e pernoite da aeronave.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAeroMapModal({ mode: 'FORM' })}
                    className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold inline-flex items-center gap-1.5 shadow"
                  >
                    <MapIcon className="w-4 h-4" />
                    <span>Abrir Mapa Tático Aéreo ({form.pontosTaticosAereo.length} ponto(s))</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-cyan-300">
                      Helipontos / Pistas ({form.aeroportosHeliportos.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMapPickerState({
                          kind: 'aerodromo_manual',
                          title: 'Marcar Heliponto / Pista no Mapa',
                          initialCity: form.cidadeBriefing,
                          initialUf: form.estadoBriefing || 'MG',
                          initialLat: form.briefingLat,
                          initialLng: form.briefingLng
                        })
                      }
                      className="text-[11px] text-cyan-300 hover:underline font-bold"
                    >
                      + Marcar no Mapa
                    </button>
                  </div>
                  {form.aeroportosHeliportos.length === 0 ? (
                    <div className="text-[11px] text-slate-500">Nenhum local de pouso cadastrado.</div>
                  ) : (
                    form.aeroportosHeliportos.map(a => (
                      <div key={a.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-200 truncate">{a.nome}</span>
                        <button
                          type="button"
                          onClick={() => toggleAerodromo(a)}
                          className="text-red-400 hover:text-red-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-300">
                      Pernoite da Aeronave ({form.pernoiteAeronave.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMapPickerState({
                          kind: 'pernoite_aeronave',
                          title: 'Marcar Pernoite da Aeronave no Mapa',
                          initialCity: form.cidadeBriefing,
                          initialUf: form.estadoBriefing || 'MG',
                          initialLat: form.briefingLat,
                          initialLng: form.briefingLng
                        })
                      }
                      className="text-[11px] text-indigo-300 hover:underline font-bold"
                    >
                      + Marcar no Mapa
                    </button>
                  </div>
                  {form.pernoiteAeronave.length === 0 ? (
                    <div className="text-[11px] text-slate-500">Nenhum ponto de pernoite marcado.</div>
                  ) : (
                    form.pernoiteAeronave.map(p => (
                      <div key={p.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-200 truncate">{p.nome}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm(prev => ({
                              ...prev,
                              pernoiteAeronave: prev.pernoiteAeronave.filter(x => x.id !== p.id)
                            }))
                          }
                          className="text-red-400 hover:text-red-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SEÇÃO 5: ORIGEM DA DEMANDA, DESCRIÇÃO E TIPO DE DEMANDA (SEM EQUIPES/VIATURAS AQUI) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-extrabold uppercase tracking-wider text-amber-400">
                {form.tipoPop === 'GERENCIA'
                  ? '5. Origem da Demanda, Descrição e Tipo de Demanda'
                  : '4. Origem da Demanda e Tipo de Demanda'}
              </h3>
              {isSupportLockedRef && (
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-400" />
                  <span>Herdado do POP de Gerência (somente leitura)</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Origem da Demanda</label>
                <select
                  disabled={isSupportLockedRef}
                  value={form.origemDemanda}
                  onChange={e =>
                    setForm(prev => ({ ...prev, origemDemanda: e.target.value as PopOrigemDemanda | '' }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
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
                    Descrição ({form.origemDemanda}) {!isSupportLockedRef ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    disabled={isSupportLockedRef}
                    value={form.origemDemandaDescricao}
                    onChange={e =>
                      setForm(prev => ({ ...prev, origemDemandaDescricao: e.target.value }))
                    }
                    placeholder={`Informe nº / detalhes de ${form.origemDemanda}`}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              )}

              <div className="md:col-span-2 space-y-1.5">
                <label className="block text-slate-400 font-semibold">
                  Tipo(s) de Demanda {!isSupportLockedRef ? '(pode selecionar mais de um)' : ''}
                </label>
                <div className="flex flex-wrap gap-2">
                  {TIPOS_DEMANDA.map(t => {
                    const sel = form.tiposDemanda.includes(t);
                    if (isSupportLockedRef && !sel) return null;
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={isSupportLockedRef}
                        onClick={() => !isSupportLockedRef && toggleTipoDemanda(t)}
                        className={`px-3 py-1.5 rounded-xl border font-bold transition disabled:cursor-not-allowed ${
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
                  {isSupportLockedRef && form.tiposDemanda.length === 0 && (
                    <span className="text-slate-500">Não informado no POP de Gerência.</span>
                  )}
                </div>
              </div>

              {form.tiposDemanda.includes('Escolta de materiais') && (
                <div className="md:col-span-2">
                  <label className="block text-slate-400 font-semibold mb-1">
                    Finalidade da Escolta de Materiais {!isSupportLockedRef ? '*' : ''}
                  </label>
                  <select
                    disabled={isSupportLockedRef}
                    value={form.escoltaMaterialSubtipo}
                    onChange={e =>
                      setForm(prev => ({
                        ...prev,
                        escoltaMaterialSubtipo: e.target.value as PopEscoltaMaterialSubtipo | ''
                      }))
                    }
                    className="w-full md:w-96 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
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
          </div>

          {/* SEÇÃO GRUPO DE ALVOS (BLOCOS NO PADRÃO COFRES) */}
          {(form.tipoPop === 'GERENCIA' || form.alvos.length > 0) && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
              {/* Resumo Tático do Canil no POP de Apoio: Distâncias Briefing -> Alvo e Entre Alvos */}
              {form.tipoPop === 'APOIO' &&
                (unitHasCanil || (supportMeta.distanciasEntreAlvos && supportMeta.distanciasEntreAlvos.length > 0)) && (
                  <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-300 uppercase inline-flex items-center gap-1.5">
                        <Dog className="w-4 h-4" />
                        <span>Planejamento Canil — Alvos com Solicitação Canina e Distâncias</span>
                      </span>
                      <span className="text-[11px] text-amber-200 font-semibold tabular-nums">
                        {enrichedFormAlvos.filter(a => a.solicitarApoioCanino).length || enrichedFormAlvos.length} alvo(s) para avaliação canina
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Avalie as distâncias entre o Briefing e os alvos (e entre os próprios alvos) para definir quantos cães, condutores e viaturas serão empregados.
                    </p>
                    {supportMeta.distanciasEntreAlvos && supportMeta.distanciasEntreAlvos.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                        {supportMeta.distanciasEntreAlvos.map((d, di) => (
                          <div
                            key={`dist-alvo-${di}`}
                            className="bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-semibold text-slate-200 truncate">
                              {d.origemLabel} ↔ {d.destinoLabel}
                            </span>
                            <span className="font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                              {d.distanciaKm} km (~{d.tempoMin ?? '-'} min)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              <PopAlvosBlocosEditor
                alvos={enrichedFormAlvos}
                mode="edit"
                supportMode={isSupportLockedRef}
                restrictTeamsToSupportScope={form.tipoPop === 'APOIO'}
                supportCanAssignDepartmentUnits={supportCanAssignDepartmentUnits}
                defaultSupportUnitId={
                  form.tipoPop === 'APOIO'
                    ? supportCanAssignDepartmentUnits
                      ? form.unidadeDestinoId || effectiveUnitId
                      : effectiveUnitId
                    : ''
                }
                operationName={form.tituloPop || editingPop?.codigoUnico || 'Operação Policial'}
                viewerContext={viewerWhatsAppCtx}
                defaultCity={form.cidadesOperacao[0]?.municipio || form.cidadeBriefing || ''}
                defaultUf={form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG'}
                cidadesOperacao={form.cidadesOperacao}
                currentUser={currentUser}
                allUnits={units}
                allDepartments={departments}
                allUsers={allUsers}
                unitOperationalTeams={allEquipesCatalog.filter(
                  eq => !effectiveUnitId || eq.unitId === effectiveUnitId
                )}
                onChange={nextAlvos =>
                  setForm(prev => ({
                    ...prev,
                    alvos: nextAlvos.map(a =>
                      enrichAlvoDistances(
                        a,
                        prev.briefingLat,
                        prev.briefingLng,
                        prev.hospitais,
                        prev.clinicasVeterinarias
                      )
                    )
                  }))
                }
                onGeocodeAddress={async (uf, cidade, endereco) => {
                  const res = await storage.geocodeAddressForPop(endereco, {
                    cidade: cidade || form.cidadesOperacao[0]?.municipio || '',
                    uf: uf || form.cidadesOperacao[0]?.uf || 'MG',
                    limit: 5
                  });
                  if (res.quota) refreshMapsQuota();
                  if (!res.success || res.lat == null || res.lng == null) {
                    setFeedback({
                      type: 'error',
                      message:
                        res.error ||
                        'Endereço não localizado. Use "Marcar no Mapa" para definir o ponto exato.'
                    });
                    return null;
                  }
                  return {
                    lat: Number(res.lat.toFixed(6)),
                    lng: Number(res.lng.toFixed(6)),
                    formattedAddress: res.formattedAddress || endereco
                  };
                }}
                onOpenMapPicker={(initialLat, initialLng, onPicked) => {
                  setMapPickerState({
                    kind: 'custom',
                    title: 'Marcar Local Exato do Alvo no Mapa',
                    initialCity: form.cidadesOperacao[0]?.municipio || form.cidadeBriefing || '',
                    initialUf: form.cidadesOperacao[0]?.uf || form.estadoBriefing || 'MG',
                    initialLat,
                    initialLng,
                    customCallback: onPicked
                  });
                }}
                onNotify={(type, message) =>
                  setFeedback({
                    type: type === 'error' ? 'error' : 'success',
                    message
                  })
                }
              />
            </div>
          )}

          {/* CONTATO PARA LOGÍSTICA */}
          <div className="bg-slate-900 border border-sky-500/30 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-sky-400 flex items-center gap-2">
                  <Phone className="w-4 h-4" />
                  <span>Contato para Logística</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isSupportLockedRef
                    ? 'O contato logístico da unidade gerenciadora é somente leitura. Abaixo você pode indicar os contatos logísticos e chefes de equipe do seu departamento.'
                    : 'Todos os usuários vinculados ao POP de Gerência ou Apoio visualizarão Cargo, Nome e Telefone do policial selecionado.'}
                </p>
              </div>
              {!isSupportLockedRef && form.contatoLogistica && (
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, contatoLogistica: null }))}
                  className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-[11px] font-bold"
                >
                  Remover Contato
                </button>
              )}
            </div>

            {isSupportLockedRef ? (
              <div className="space-y-4">
                {/* Contato da Unidade Gerenciadora — Estritamente Somente Leitura */}
                {form.contatoLogistica && (form.contatoLogistica.name || form.contatoLogistica.telefone) ? (
                  <div className="bg-sky-950/30 border border-sky-500/30 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-extrabold text-sky-300 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Contato Logístico do POP de Gerência (Somente leitura)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-slate-100">
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block font-bold">Cargo</span>
                        <span className="font-bold">{form.contatoLogistica.cargo || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block font-bold">Nome</span>
                        <span className="font-bold">{form.contatoLogistica.name || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block font-bold">Telefone</span>
                        <span className="font-bold text-sky-300">{form.contatoLogistica.telefone || '-'}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 italic">
                    A unidade gerenciadora não informou um contato logístico principal.
                  </p>
                )}

                {/* Contatos Logísticos / Chefes de Equipe do Departamento de Apoio */}
                <div className="bg-slate-950 border border-cyan-500/30 rounded-xl p-3.5 space-y-3">
                  <div>
                    <div className="font-extrabold text-cyan-300 uppercase text-[11px]">
                      Contatos Logísticos / Chefes de Equipe ({getShortDeptSigla(activeDeptName)})
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Adicione policiais do seu departamento como responsável logístico do departamento, por unidade, por alvo ou chefe de equipe (telefone obtido automaticamente do cadastro).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={supportLogSearch}
                      onChange={e => setSupportLogSearch(e.target.value)}
                      placeholder="Filtrar policial do departamento..."
                      className="md:col-span-3 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                    <select
                      value={supportLogUserId}
                      onChange={e => setSupportLogUserId(e.target.value)}
                      className="md:col-span-4 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="">Selecione policial do departamento...</option>
                      {departmentGuideUsers
                        .filter(u => {
                          const q = supportLogSearch.trim().toLowerCase();
                          if (!q) return true;
                          return `${u.name || ''} ${u.masp || ''} ${u.cargo || ''}`.toLowerCase().includes(q);
                        })
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                            {u.cargo ? ` — ${u.cargo}` : ''}
                            {u.phone ? ` (${u.phone})` : ' (Sem telefone)'}
                          </option>
                        ))}
                    </select>
                    <select
                      value={supportLogFuncao}
                      onChange={e => setSupportLogFuncao(e.target.value as PopContatoLogisticaFuncao)}
                      className="md:col-span-3 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold"
                    >
                      {LOGISTICA_APOIO_FUNCOES.map(fn => (
                        <option key={fn.value} value={fn.value}>
                          {fn.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!supportLogUserId}
                      onClick={() => {
                        const u = departmentGuideUsers.find(x => x.id === supportLogUserId);
                        if (!u) return;
                        const fnMeta = LOGISTICA_APOIO_FUNCOES.find(f => f.value === supportLogFuncao);
                        const uObj = supportLogUnitId
                          ? sameDeptAllUnits.find(x => x.id === supportLogUnitId)
                          : u.unitId
                          ? units.find(x => x.id === u.unitId)
                          : null;
                        const alvoIdx = supportLogAlvoId
                          ? form.alvos.findIndex(a => a.id === supportLogAlvoId)
                          : -1;
                        const newContact: PopContatoLogisticaApoio = {
                          id: makeId('log-apoio'),
                          userId: u.id,
                          name: u.name,
                          cargo: u.cargo || '',
                          telefone: u.phone || '',
                          masp: u.masp || '',
                          funcao: supportLogFuncao,
                          funcaoLabel: fnMeta?.label || supportLogFuncao,
                          departmentId: effectiveDeptId,
                          departmentName: activeDeptName,
                          unitId: uObj?.id || '',
                          unitName: uObj?.sigla || uObj?.name || '',
                          alvoId: supportLogAlvoId || undefined,
                          alvoLabel: alvoIdx >= 0 ? `Alvo #${alvoIdx + 1}` : undefined
                        };
                        setForm(prev => ({
                          ...prev,
                          contatosLogisticaApoio: [...prev.contatosLogisticaApoio, newContact]
                        }));
                        setSupportLogUserId('');
                        setSupportLogUnitId('');
                        setSupportLogAlvoId('');
                      }}
                      className="md:col-span-2 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-extrabold inline-flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Adicionar
                    </button>
                  </div>

                  {(supportLogFuncao === 'LOGISTICA_UNIDADE' ||
                    supportLogFuncao === 'LOGISTICA_ALVO' ||
                    supportLogFuncao === 'CHEFE_EQUIPE') && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {(supportLogFuncao === 'LOGISTICA_UNIDADE' ||
                        supportLogFuncao === 'CHEFE_EQUIPE') && (
                        <select
                          value={supportLogUnitId}
                          onChange={e => setSupportLogUnitId(e.target.value)}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                        >
                          <option value="">Unidade vinculada (opcional)...</option>
                          {sameDeptAllUnits.map(u => (
                            <option key={u.id} value={u.id}>
                              {u.sigla ? `${u.sigla} — ` : ''}
                              {formatCoeLabelForReports(u.name)}
                            </option>
                          ))}
                        </select>
                      )}
                      {(supportLogFuncao === 'LOGISTICA_ALVO' ||
                        supportLogFuncao === 'CHEFE_EQUIPE') && (
                        <select
                          value={supportLogAlvoId}
                          onChange={e => setSupportLogAlvoId(e.target.value)}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                        >
                          <option value="">Alvo vinculado (opcional)...</option>
                          {form.alvos.map((a, aIdx) => (
                            <option key={a.id} value={a.id}>
                              Alvo #{aIdx + 1}
                              {!a.sigiloso && a.endereco ? ` — ${a.endereco}` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  {form.contatosLogisticaApoio.length > 0 && (
                    <div className="space-y-1.5">
                      {form.contatosLogisticaApoio.map(c => (
                        <div
                          key={c.id}
                          className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 text-[10px] font-bold">
                                {c.funcaoLabel ||
                                  LOGISTICA_APOIO_FUNCOES.find(f => f.value === c.funcao)?.label ||
                                  c.funcao}
                              </span>
                              <span className="font-bold text-slate-100">
                                {c.cargo ? `${c.cargo} — ` : ''}
                                {c.name}
                              </span>
                              <span className="text-sky-300 font-mono font-semibold">
                                {c.telefone || 'Sem telefone cadastrado'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {c.unitName ? `Unidade: ${c.unitName}` : ''}
                              {c.unitName && c.alvoLabel ? ' • ' : ''}
                              {c.alvoLabel ? `Alvo: ${c.alvoLabel}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setForm(prev => ({
                                ...prev,
                                contatosLogisticaApoio: prev.contatosLogisticaApoio.filter(
                                  x => x.id !== c.id
                                )
                              }))
                            }
                            className="p-1 text-red-400 hover:bg-red-500/10 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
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
                            unitName: unitObj?.sigla || unitObj?.name || ''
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
                      <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold">
                        {form.contatoLogistica.cargo || '-'}
                      </div>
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
              </>
            )}
          </div>

          {/* LOCAIS DE ENCERRAMENTO (DELEGACIAS / CENTRAIS DE PLANTÃO) */}
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                  <Flag className="w-4 h-4" />
                  <span>
                    Locais de Encerramento ({form.locaisEncerramento.length})
                    {isSupportLockedRef ? ' — Somente Leitura' : ''}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isSupportLockedRef
                    ? 'Os locais de encerramento são definidos pela unidade gerenciadora (liberados 30 minutos após o início do briefing) e não podem ser alterados no POP de Apoio.'
                    : 'Defina um ou mais locais de encerramento (delegacias/centrais) e o tipo de atendimento. Usado pelas equipes no Relatório de Operações para selecionar onde encerraram e calcular a quilometragem.'}
                </p>
              </div>
              {!isSupportLockedRef && (
                <button
                  type="button"
                  onClick={addLocalEncerramento}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-extrabold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar Local de Encerramento</span>
                </button>
              )}
            </div>

            {isSupportLockedRef ? (
              supportMeta.locaisEncerramentoSigilosos ? (
                <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-3.5 flex items-center gap-2.5 text-amber-200">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Locais de encerramento sob sigilo operacional — serão exibidos automaticamente 30 minutos após o início do briefing ({supportMeta.desbloqueioSigiloEm || 'briefing + 30 min'}).
                  </span>
                </div>
              ) : form.locaisEncerramento.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">
                  Nenhum local de encerramento informado no POP de Gerência.
                </p>
              ) : (
                <div className="space-y-2">
                  {form.locaisEncerramento.map((loc, idx) => {
                    const isSelected = form.localEncerramentoSelecionadoId === loc.id;
                    return (
                      <div
                        key={loc.id}
                        className={`rounded-xl p-3.5 border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 transition ${
                          isSelected
                            ? 'bg-emerald-950/30 border-emerald-500/60'
                            : 'bg-slate-950 border-slate-800'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 flex-1 cursor-pointer">
                          <input
                            type="radio"
                            name="pop-apoio-local-encerramento"
                            checked={isSelected}
                            onChange={() =>
                              setForm(prev => ({ ...prev, localEncerramentoSelecionadoId: loc.id }))
                            }
                            className="mt-1 accent-emerald-500"
                          />
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-slate-100">
                                #{idx + 1} {loc.nome || 'Local de Encerramento'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                                {Array.isArray(loc.tiposDescricao) && loc.tiposDescricao.length > 0
                                  ? loc.tiposDescricao.join(' · ')
                                  : loc.tipoDescricao || 'Todos'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {loc.endereco || `${loc.cidade || ''}${loc.uf ? `/${loc.uf}` : ''}`}
                            </div>
                            {loc.observacao && (
                              <div className="text-[10px] text-slate-500">Obs.: {loc.observacao}</div>
                            )}
                          </div>
                        </label>
                        {(loc.lat != null || loc.endereco) && (
                          <QrNavPreview lat={loc.lat} lng={loc.lng} address={loc.endereco || loc.nome} compact />
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : form.locaisEncerramento.length === 0 ? (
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
                            Descrição do Encerramento (selecione uma ou mais opções)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {POP_LOCAL_ENCERRAMENTO_TIPOS.map(opt => {
                              const selectedTipos =
                                Array.isArray(loc.tiposDescricao) && loc.tiposDescricao.length > 0
                                  ? loc.tiposDescricao
                                  : loc.tipoDescricao
                                  ? [loc.tipoDescricao]
                                  : [];
                              const isChecked = selectedTipos.includes(opt);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => toggleLocalEncerramentoTipo(loc.id, opt)}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                                    isChecked
                                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                                  }`}
                                >
                                  {isChecked ? '✓ ' : ''}
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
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
                            <div className="font-mono text-[10px] text-emerald-300 tabular-nums">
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
            {isSupportLockedRef ? (
              form.informacoesComplementares ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
                  <div className="text-[10px] uppercase font-bold text-slate-400 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Informações Complementares do POP de Gerência (Somente leitura)
                  </div>
                  <div className="text-slate-200 whitespace-pre-wrap">{form.informacoesComplementares}</div>
                </div>
              ) : null
            ) : (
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

      {/* MODAL DE ENCERRAMENTO: GERÊNCIA (SISTÊMICO + SINOPSE <= 200 CHARS) vs APOIO */}
      {confirmClosePop && confirmClosePop.tipoPop === 'GERENCIA' && (
        <PopEncerrarGerenciaModal
          pop={confirmClosePop}
          onClose={() => setConfirmClosePop(null)}
          onClosedSuccess={async closedPop => {
            setConfirmClosePop(null);
            await loadPops();
            if (onRefresh) onRefresh();
            setFeedback({
              type: 'success',
              message: `POP de Gerência ${closedPop.codigoUnico || ''} encerrado e arquivado com consolidação sistêmica! Os relatórios de Logística e Finanças e de Efetividade estão prontos para impressão no Arquivo.`
            });
          }}
        />
      )}

      {confirmClosePop && confirmClosePop.tipoPop !== 'GERENCIA' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
                <Flag className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-100">
                  Encerrar POP de Apoio e Gerar Relatório
                </h3>
                <p className="text-xs text-slate-400">
                  {confirmClosePop.codigoUnico || confirmClosePop.tituloPop || 'POP selecionado'}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ao confirmar, este POP de Apoio será encerrado (não poderá mais ser alterado) e você será direcionado para o <strong>Relatório de Operações</strong> já preenchido com os dados herdados do POP.
            </p>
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
                disabled={isClosingPop}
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
                {(unitHasAircraft ||
                  viewingPop.apoioAerotatico ||
                  (viewingPop.alvos || []).some(a => !a.sigiloso && a.lat != null && a.lng != null)) && (
                  <button
                    type="button"
                    onClick={() => setAeroMapModal({ mode: 'VIEW', pop: viewingPop })}
                    className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold inline-flex items-center gap-1"
                  >
                    <Plane className="w-3.5 h-3.5" /> Mapa da Operação
                  </button>
                )}
                {viewingPop.viewerCanViewDeptConsolidated && (
                  <button
                    type="button"
                    disabled={loadingConsolidadoId === viewingPop.id}
                    onClick={() => {
                      const pid = viewingPop.id;
                      setViewingPop(null);
                      handleOpenConsolidado(pid);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-extrabold inline-flex items-center gap-1"
                  >
                    <Layers className="w-3.5 h-3.5" /> POP Consolidado
                  </button>
                )}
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
                {viewingPop.status === 'ENCERRADO' && viewingPop.tipoPop === 'GERENCIA' && (
                  <>
                    <button
                      type="button"
                      onClick={() => printPopLogisticaFinancasReport(viewingPop)}
                      className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-extrabold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" /> Logística e Finanças
                    </button>
                    <button
                      type="button"
                      onClick={() => printPopEfetividadeReport(viewingPop)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-extrabold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Relatório de Efetividade
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    printPopDocument(viewingPop, {
                      isAircraftView: unitHasAircraft,
                      viewer: viewerWhatsAppCtx
                    })
                  }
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

            {viewingPop.status === 'ENCERRADO' &&
              viewingPop.tipoPop === 'GERENCIA' &&
              (viewingPop.sinopseEncerramento || viewingPop.resumoEncerramento) && (
                <div className="bg-slate-950 border border-emerald-500/35 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Encerramento Sistêmico do POP de Gerência</span>
                    </div>
                    {typeof viewingPop.resumoEncerramento?.taxaSucessoPercent === 'number' && (
                      <span className="px-2.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold tabular-nums">
                        Taxa de Sucesso: {viewingPop.resumoEncerramento.taxaSucessoPercent.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  {viewingPop.sinopseEncerramento && (
                    <p className="text-xs text-slate-200 leading-relaxed bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                      {viewingPop.sinopseEncerramento}
                    </p>
                  )}
                  {viewingPop.resumoEncerramento && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Presos</div>
                        <div className="text-sm font-extrabold text-amber-300 tabular-nums">
                          {viewingPop.resumoEncerramento.totalPresos}
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Materiais</div>
                        <div className="text-sm font-extrabold text-emerald-300 tabular-nums">
                          {(viewingPop.resumoEncerramento.materiaisApreendidos || []).length}
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Policiais</div>
                        <div className="text-sm font-extrabold text-slate-100 tabular-nums">
                          {viewingPop.resumoEncerramento.totalPoliciais}
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Viaturas</div>
                        <div className="text-sm font-extrabold text-slate-100 tabular-nums">
                          {viewingPop.resumoEncerramento.totalViaturas}
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Aeronaves</div>
                        <div className="text-sm font-extrabold text-sky-300 tabular-nums">
                          {viewingPop.resumoEncerramento.totalAeronaves}
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Animais</div>
                        <div className="text-sm font-extrabold text-indigo-300 tabular-nums">
                          {viewingPop.resumoEncerramento.totalAnimais}
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Distância</div>
                        <div className="text-sm font-extrabold text-cyan-300 tabular-nums">
                          {(viewingPop.resumoEncerramento.distanciaTotalKm || 0).toFixed(1)} km
                        </div>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">Custo Est.</div>
                        <div className="text-sm font-extrabold text-amber-300 tabular-nums">
                          {(viewingPop.resumoEncerramento.custoTotalEstimado || 0).toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL'
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

            {viewingPop.alvosSigilosos && (
              <div className="bg-amber-950/35 border border-amber-500/50 rounded-xl p-3.5 flex items-start gap-2.5 text-amber-200">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-extrabold text-amber-300">
                    Sigilo Operacional Ativo — Dados dos Alvos Protegidos
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {unitHasAircraft && viewingPop.desbloqueioAereoEm
                      ? `Unidade aerotática: as coordenadas e dados completos dos alvos serão liberados automaticamente em ${viewingPop.desbloqueioAereoEm}.`
                      : `Somente a equipe e os guias da unidade criadora visualizam endereço, cidade, nome, CPF e fotos dos alvos antes da liberação. Para sua visualização estão disponíveis o local do briefing, a quantidade de endereços (${(viewingPop.alvos || []).length}), a quantidade de alvos por endereço e suas periculosidades. Liberação automática 30 minutos após o horário do briefing.`}
                  </p>
                </div>
              </div>
            )}

            {/* Autoridade Responsável pela Operação */}
            {viewingPop.autoridadeSigilosa ? (
              <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-3 flex items-center gap-2 text-amber-200">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  <strong>Autoridade Responsável pela Operação:</strong> sob sigilo — liberada automaticamente no horário de início do briefing
                  {viewingPop.autoridadeDesbloqueioEm ? ` (${viewingPop.autoridadeDesbloqueioEm})` : ''}.
                </span>
              </div>
            ) : (
              viewingPop.autoridadeResponsavel?.name && (
                <div className="bg-amber-950/20 border border-amber-500/35 rounded-xl p-4">
                  <div className="font-bold text-amber-400 uppercase flex items-center gap-1.5 mb-2">
                    <Shield className="w-4 h-4" />
                    <span>Autoridade Responsável pela Operação</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-200">
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Cargo</span>
                      <span className="font-bold">{viewingPop.autoridadeResponsavel.cargo || '-'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Nome</span>
                      <span className="font-bold">
                        {viewingPop.autoridadeResponsavel.name}
                        {viewingPop.autoridadeResponsavel.masp
                          ? ` (MASP ${viewingPop.autoridadeResponsavel.masp})`
                          : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Telefone / WhatsApp</span>
                      <div className="font-bold">
                        {renderWhatsAppPhone(
                          viewingPop.autoridadeResponsavel.telefone,
                          viewingPop.tituloPop || viewingPop.codigoUnico,
                          viewingPop.autoridadeResponsavel.name,
                          '',
                          viewingPop.autoridadeResponsavel.cargo
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            )}

            {/* Gestores Auxiliares com Plenos Poderes */}
            {Array.isArray(viewingPop.gestoresAuxiliares) && viewingPop.gestoresAuxiliares.length > 0 && (
              <div className="bg-sky-950/20 border border-sky-500/35 rounded-xl p-4 space-y-2">
                <div className="font-bold text-sky-400 uppercase flex items-center gap-1.5">
                  <Users className="w-4 h-4" />
                  <span>Gestores Auxiliares com Plenos Poderes ({viewingPop.gestoresAuxiliares.length})</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {viewingPop.gestoresAuxiliares.map(g => (
                    <div
                      key={g.userId}
                      className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-2 text-[11px]"
                    >
                      <span className="font-bold text-slate-100">{g.name}</span>
                      {g.cargo && <span className="text-slate-400">· {g.cargo}</span>}
                      {g.masp && <span className="text-slate-500 font-mono">MASP {g.masp}</span>}
                      {g.telefone && (
                        <>
                          <span className="text-slate-600">·</span>
                          {renderWhatsAppPhone(
                            g.telefone,
                            viewingPop.tituloPop || viewingPop.codigoUnico,
                            g.name,
                            '',
                            g.cargo
                          )}
                        </>
                      )}
                    </div>
                  ))}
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

            {/* Banner Aerotático no Visualizador */}
            {(unitHasAircraft || viewingPop.apoioAerotatico) && (
              <div className="bg-sky-950/30 border border-sky-500/40 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-sky-300 uppercase inline-flex items-center gap-1.5">
                    <Plane className="w-4 h-4" />
                    <span>Planejamento Aerotático</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAeroMapModal({ mode: 'VIEW', pop: viewingPop })}
                    className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold inline-flex items-center gap-1.5"
                  >
                    <MapIcon className="w-3.5 h-3.5" /> Abrir Mapa Tático Aéreo
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                  {viewingPop.tempoVooBaseBriefingMin != null && (
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-200 font-bold">
                      Voo Base → Briefing: {formatFlightMinutesClient(viewingPop.tempoVooBaseBriefingMin)} ({viewingPop.distanciaBaseBriefingKm ?? '-'} km)
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-semibold">
                    Liberação de Coordenadas: {viewingPop.liberarCoordenadasAereo24h ? '24h antes do briefing' : 'Tempo de voo + 2h antes'}
                  </span>
                </div>
                {viewingPop.cidadeSugestaoPernoiteAereo?.municipio && (
                  <div className="text-[11px] text-indigo-200">
                    <strong>Cidade sugerida pela gerência para pernoite aéreo:</strong>{' '}
                    {viewingPop.cidadeSugestaoPernoiteAereo.municipio}/{viewingPop.cidadeSugestaoPernoiteAereo.uf || 'MG'}
                  </div>
                )}
                {(viewingPop.pernoiteAeronave || []).length > 0 && (
                  <div className="text-[11px] text-sky-200">
                    <strong>Pernoite da Aeronave:</strong>{' '}
                    {(viewingPop.pernoiteAeronave || []).map(p => `${p.nome}${p.endereco ? ` (${p.endereco})` : ''}`).join(' • ')}
                  </div>
                )}
                {(viewingPop.pontosTaticosAereo || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(viewingPop.pontosTaticosAereo || []).map(pt => (
                      <span
                        key={pt.id}
                        className="px-2 py-0.5 rounded bg-slate-950 border border-sky-500/35 text-sky-200 text-[10px] font-semibold"
                      >
                        {pt.tipo.replace(/_/g, ' ')}: {pt.nome}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Distâncias entre Alvos (Canil) */}
            {(viewingPop.distanciasEntreAlvos || []).length > 0 && (
              <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-4 space-y-2">
                <div className="font-extrabold text-amber-300 uppercase inline-flex items-center gap-1.5">
                  <Dog className="w-4 h-4" />
                  <span>Distâncias Entre Alvos (Planejamento Canil)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(viewingPop.distanciasEntreAlvos || []).map((d, di) => (
                    <div
                      key={`v-dist-${di}`}
                      className="bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="font-semibold text-slate-200 truncate">
                        {d.origemLabel} ↔ {d.destinoLabel}
                      </span>
                      <span className="font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                        {d.distanciaKm} km (~{d.tempoMin ?? '-'} min)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Contato para Logística (Gerência + Apoio) */}
            {(viewingPop.contatoLogistica &&
              (viewingPop.contatoLogistica.name || viewingPop.contatoLogistica.telefone)) ||
            (viewingPop.contatosLogisticaApoio && viewingPop.contatosLogisticaApoio.length > 0) ? (
              <div className="bg-sky-950/30 border border-sky-500/40 rounded-xl p-4 space-y-3">
                <div className="font-bold text-sky-400 uppercase flex items-center gap-1.5">
                  <Phone className="w-4 h-4" />
                  <span>Contatos para Logística</span>
                </div>
                {viewingPop.contatoLogistica &&
                  (viewingPop.contatoLogistica.name || viewingPop.contatoLogistica.telefone) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-200">
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block font-bold">
                          Cargo (Gerência)
                        </span>
                        <span className="font-bold">{viewingPop.contatoLogistica.cargo || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block font-bold">Nome</span>
                        <span className="font-bold">{viewingPop.contatoLogistica.name || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block font-bold">Telefone / WhatsApp</span>
                        <div className="font-bold">
                          {renderWhatsAppPhone(
                            viewingPop.contatoLogistica.telefone,
                            viewingPop.tituloPop || viewingPop.codigoUnico,
                            viewingPop.contatoLogistica.name,
                            '',
                            viewingPop.contatoLogistica.cargo
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                {(viewingPop.contatosLogisticaApoio || []).length > 0 && (
                  <div className="pt-2 border-t border-sky-500/20 space-y-1.5">
                    <div className="text-[10px] uppercase font-extrabold text-cyan-300">
                      Contatos Logísticos / Chefes de Equipe (Apoio)
                    </div>
                    {(viewingPop.contatosLogisticaApoio || []).map(c => (
                      <div
                        key={c.id}
                        className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 text-[10px] font-bold">
                            {c.funcaoLabel ||
                              LOGISTICA_APOIO_FUNCOES.find(f => f.value === c.funcao)?.label ||
                              c.funcao}
                          </span>
                          <span className="font-bold text-slate-100">
                            {c.cargo ? `${c.cargo} — ` : ''}
                            {c.name}
                          </span>
                          {c.unitName && (
                            <span className="text-slate-400">({c.unitName})</span>
                          )}
                          {c.alvoLabel && (
                            <span className="text-amber-300">• {c.alvoLabel}</span>
                          )}
                        </div>
                        <div className="font-bold">
                          {renderWhatsAppPhone(
                            c.telefone,
                            viewingPop.tituloPop || viewingPop.codigoUnico,
                            c.name,
                            '',
                            c.cargo
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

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
                        {u.unitSigla || formatCoeLabelForReports(u.unitName)} ({u.departmentSigla || getShortDeptSigla(u.departmentName)})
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
                          Dept.: {d.departmentSigla || getShortDeptSigla(d.departmentName)}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Alvos (Blocos no Padrão Cofres) */}
            {(viewingPop.alvos || []).length > 0 && (
              <div className="pt-1">
                <PopAlvosBlocosEditor
                  alvos={(viewingPop.alvos || []).map(rawAlvo =>
                    rawAlvo.sigiloso
                      ? rawAlvo
                      : enrichAlvoDistances(
                          rawAlvo,
                          viewingPop.briefingLat,
                          viewingPop.briefingLng,
                          viewingPop.hospitais || [],
                          viewingPop.clinicasVeterinarias || []
                        )
                  )}
                  mode="view"
                  operationName={viewingPop.tituloPop || viewingPop.codigoUnico || 'Operação Policial'}
                  viewerContext={viewerWhatsAppCtx}
                  currentUser={currentUser}
                  allUnits={units}
                  allDepartments={departments}
                  allUsers={allUsers}
                />
              </div>
            )}

            {/* Aviso de sigilo de Hospitais e Clínicas Veterinárias */}
            {viewingPop.hospitaisSigilosos && (
              <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-3 flex items-center gap-2 text-amber-200">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  <strong>Hospitais de Referência e Clínicas Veterinárias:</strong> sob sigilo — exibidos automaticamente 30 minutos após o início do briefing.
                </span>
              </div>
            )}

            {/* Hospedagens, Hospitais, Clínicas Vet, Aeródromos */}
            {[
              { title: 'Hospedagens', items: viewingPop.hospedagens || [] },
              {
                title: 'Hospitais de Referência',
                items: viewingPop.hospitaisSigilosos ? [] : viewingPop.hospitais || []
              },
              {
                title: 'Clínicas Veterinárias K9',
                items: viewingPop.hospitaisSigilosos ? [] : viewingPop.clinicasVeterinarias || []
              },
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
                              <div className="text-[11px] text-cyan-300 font-bold tabular-nums">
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
            {viewingPop.locaisEncerramentoSigilosos ? (
              <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-3 flex items-center gap-2 text-amber-200">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  <strong>Locais de Encerramento:</strong> sob sigilo — exibidos automaticamente 30 minutos após o início do briefing.
                </span>
              </div>
            ) : (
              (viewingPop.locaisEncerramento || []).length > 0 && (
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
                            {(loc.tiposDescricao && loc.tiposDescricao.length > 0
                              ? loc.tiposDescricao
                              : loc.tipoDescricao
                              ? [loc.tipoDescricao]
                              : []
                            ).map(td => (
                              <span
                                key={td}
                                className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold"
                              >
                                {td}
                              </span>
                            ))}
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
              )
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

      {/* MODAL DE MAPA TÁTICO AEROTÁTICO (SATÉLITE / RUAS + PONTOS TÁTICOS + TEMPO DE VOO) */}
      {aeroMapModal && (
        <PopAerotaticoMapModal
          popCode={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.codigoUnico || aeroMapModal.pop?.tituloPop || 'POP'
              : editingPop?.codigoUnico || form.tituloPop || 'POP'
          }
          operationName={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.tituloPop || aeroMapModal.pop?.codigoUnico || 'Operação Policial'
              : form.tituloPop || editingPop?.codigoUnico || 'Operação Policial'
          }
          briefing={
            aeroMapModal.mode === 'VIEW'
              ? {
                  endereco: aeroMapModal.pop?.enderecoBriefing,
                  cidade: aeroMapModal.pop?.cidadeBriefing,
                  uf: aeroMapModal.pop?.estadoBriefing,
                  lat: aeroMapModal.pop?.briefingLat,
                  lng: aeroMapModal.pop?.briefingLng
                }
              : {
                  endereco: form.enderecoBriefing,
                  cidade: form.cidadeBriefing,
                  uf: form.estadoBriefing,
                  lat: form.briefingLat,
                  lng: form.briefingLng
                }
          }
          alvos={aeroMapModal.mode === 'VIEW' ? aeroMapModal.pop?.alvos || [] : form.alvos}
          hospitais={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.hospitaisSigilosos
                ? []
                : aeroMapModal.pop?.hospitais || []
              : supportMeta.hospitaisSigilosos
              ? []
              : form.hospitais
          }
          veterinarias={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.hospitaisSigilosos
                ? []
                : aeroMapModal.pop?.clinicasVeterinarias || []
              : supportMeta.hospitaisSigilosos
              ? []
              : form.clinicasVeterinarias
          }
          hospedagens={
            aeroMapModal.mode === 'VIEW' ? aeroMapModal.pop?.hospedagens || [] : form.hospedagens
          }
          locaisEncerramento={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.locaisEncerramento || []
              : form.locaisEncerramento
          }
          aeroportosHeliportos={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.aeroportosHeliportos || []
              : form.aeroportosHeliportos
          }
          pernoiteAeronave={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.pernoiteAeronave || []
              : form.pernoiteAeronave
          }
          cidadeSugestaoPernoiteAereo={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.cidadeSugestaoPernoiteAereo || null
              : form.cidadeSugestaoPernoiteAereo
          }
          pontosTaticosAereo={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.pontosTaticosAereo || []
              : form.pontosTaticosAereo
          }
          tempoVooBaseBriefingMin={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.tempoVooBaseBriefingMin
              : supportMeta.tempoVooBaseBriefingMin
          }
          distanciaBaseBriefingKm={
            aeroMapModal.mode === 'VIEW'
              ? aeroMapModal.pop?.distanciaBaseBriefingKm
              : supportMeta.distanciaBaseBriefingKm
          }
          units={units}
          departments={departments}
          canEdit={(() => {
            if (isGeral) return true;
            if (!unitHasAircraft) return false;
            if (aeroMapModal.mode === 'FORM') return true;
            const p = aeroMapModal.pop;
            if (!p) return false;
            if (p.unidadeCriadoraId === effectiveUnitId) return true;
            if ((p.unidadesApoio || []).some(u => u.unitId === effectiveUnitId)) return true;
            if (effectiveDeptId && (p.departamentosApoio || []).some(d => d.departmentId === effectiveDeptId)) return true;
            if (effectiveDeptId && p.departamentoCriadorId === effectiveDeptId) return true;
            return false;
          })()}
          saving={savingAeroMap}
          onClose={() => setAeroMapModal(null)}
          onSave={async payload => {
            if (aeroMapModal.mode === 'FORM') {
              setForm(prev => ({
                ...prev,
                pontosTaticosAereo: payload.pontosTaticosAereo,
                aeroportosHeliportos: payload.aeroportosHeliportos.map(a => ({
                  ...a,
                  tipo: (a.tipo as PopAerodromoTipo) || 'HELIPORTO'
                })),
                pernoiteAeronave: payload.pernoiteAeronave
              }));
              setAeroMapModal(null);
              return;
            }
            if (aeroMapModal.pop) {
              setSavingAeroMap(true);
              try {
                const res = await storage.savePopTacticalAerialPoints(aeroMapModal.pop.id, {
                  pontosTaticosAereo: payload.pontosTaticosAereo,
                  aeroportosHeliportos: payload.aeroportosHeliportos,
                  pernoiteAeronave: payload.pernoiteAeronave
                });
                if (!res.success) {
                  setFeedback({
                    type: 'error',
                    message: res.error || 'Erro ao salvar pontos táticos aerotáticos.'
                  });
                } else {
                  setViewingPop(prev =>
                    prev && prev.id === aeroMapModal.pop?.id
                      ? {
                          ...prev,
                          pontosTaticosAereo: res.data?.pontosTaticosAereo || payload.pontosTaticosAereo,
                          aeroportosHeliportos: (res.data?.aeroportosHeliportos || payload.aeroportosHeliportos) as PopAerodromo[],
                          pernoiteAeronave: res.data?.pernoiteAeronave || payload.pernoiteAeronave
                        }
                      : prev
                  );
                  await loadPops();
                  setAeroMapModal(null);
                  setFeedback({
                    type: 'success',
                    message: 'Pontos táticos aerotáticos e pousos salvos com sucesso.'
                  });
                }
              } finally {
                setSavingAeroMap(false);
              }
            }
          }}
        />
      )}

      {/* MODAL DE DESIGNAÇÃO DE EQUIPE E VIATURA PELA UNIDADE (POP DE APOIO) */}
      {designatingPop && (
        <PopDesignarEquipeUnidadeModal
          pop={designatingPop}
          currentUser={currentUser}
          effectiveUnitId={effectiveUnitId}
          activeUnitName={activeUnitName}
          units={units}
          allUsers={allUsers}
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
      {/* MODAL CONSOLIDADO DO DEPARTAMENTO (INSPETORES / GERÊNCIA DE POP) */}
      {consolidadoData && (
        <PopConsolidadoDepartamentoModal
          data={consolidadoData}
          viewerContext={viewerWhatsAppCtx}
          onClose={() => setConsolidadoData(null)}
          onOpenUnitPop={unitPop => {
            setConsolidadoData(null);
            setViewingPop(unitPop);
          }}
          onPrintConsolidated={data => printConsolidatedDepartmentPop(data, viewerWhatsAppCtx)}
        />
      )}
    </div>
  );
};
