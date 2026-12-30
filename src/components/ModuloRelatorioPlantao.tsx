import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building,
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ClipboardPaste,
  Clock,
  Copy,
  Dog,
  Edit2,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  ThumbsUp,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import {
  Department,
  EquipeUnidade,
  PlantaoEscalaConfig,
  RelatorioPlantaoChefeMotivo,
  RelatorioPlantaoConfig,
  RelatorioPlantaoEquipeApoio,
  RelatorioPlantaoEscalaEspecial,
  RelatorioPlantaoEscalaEspecialEquipe,
  RelatorioPlantaoEscalaEspecialIntegrante,
  RelatorioPlantaoEscalaEspecialTipo,
  RelatorioPlantaoImagem,
  RelatorioPlantaoImportWarning,
  RelatorioPlantaoIntegrante,
  RelatorioPlantaoIntegranteStatus,
  RelatorioPlantaoNumeroPreview,
  RelatorioPlantaoOrigem,
  RelatorioPlantaoRecord,
  RelatorioPlantaoReserva,
  RelatorioPlantaoSinopseModo,
  RelatorioPlantaoTopicoItem,
  RelatorioPlantaoTurno,
  RelatorioPlantaoViaturaItem,
  TOPICOS_RELATORIO_PLANTAO,
  TipoPlantao,
  Unit,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  ViaturaUnidade,
  canOrgNodeHaveCanil,
  canOrgNodeHavePlantao,
  canUserSeeCanilUnit,
  compareTeamUsersByHierarchyAndMasp,
  compareUnitsByDisplayOrder,
  formatCoeLabelForReports,
  formatEscalaEspecialSinopseText,
  getEquipeCitationName,
  getEscalaEspecialTipoLabel,
  getTipoPlantaoLabel,
  getUnitDisplayName,
  isCocUnitName,
  parseMaspNumeric,
  sortEscalaEspecialIntegrantes
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  formatDateBr,
  generatePlantaoTimelineCalendarMonth,
  getPlantaoTrackKey,
  isCustomScaleDisplayName,
  sortPlantaoTrackVersions,
  splitFullNameForBoldScaleName
} from '../utils/plantaoSchedule';
import { printRelatorioPlantao } from '../utils/relatorioPlantaoPrint';
import { ModalImportarTranscreverPlantao } from './ModalImportarTranscreverPlantao';
import { GerenciaPlantoesPanel } from './GerenciaPlantoesPanel';
import {
  MAX_RELATORIO_PLANTAO_IMAGES,
  ParsedRelatorioPlantaoShift,
  extractImagesFromPastedHtml,
  formatFeriasPeriodoForUser,
  getActiveFeriasForUserOnDate,
  readImageFilesToRelatorioPlantaoImagens
} from '../utils/relatorioPlantaoParser';

interface ModuloRelatorioPlantaoProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  users: User[];
  onRefresh?: () => void;
}

interface PlantaoUnitButton {
  id: string;
  name: string;
  sigla?: string;
  departmentId: string;
  departmentName: string;
  departmentCode?: string;
  ordemExibicao?: number;
  isCoc: boolean;
  tipoPlantao?: TipoPlantao | null;
  isExternalTeamUnit?: boolean;
}

type SubTabType = 'RELATAR' | 'MEUS' | 'UNIDADE' | 'GERENCIAR';

function getTodayBrazilIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getDefaultTurnoBrazil(): RelatorioPlantaoTurno {
  try {
    const hourStr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      hour12: false
    }).format(new Date());
    const h = Number.parseInt(hourStr, 10);
    if (Number.isFinite(h)) {
      return h >= 7 && h < 19 ? 'DIURNO' : 'NOTURNO';
    }
  } catch {
    // fallback
  }
  const h = new Date().getHours();
  return h >= 7 && h < 19 ? 'DIURNO' : 'NOTURNO';
}

function computeShiftDeadlineMs(
  dateStr: string,
  turno: RelatorioPlantaoTurno,
  horaInicio: string,
  horaFim: string
): { startMs: number; endMs: number; deadlineMs: number } {
  const sH = /^\d{2}:\d{2}$/.test(horaInicio) ? horaInicio : turno === 'DIURNO' ? '07:00' : '19:00';
  const eH = /^\d{2}:\d{2}$/.test(horaFim) ? horaFim : turno === 'DIURNO' ? '19:00' : '07:00';
  const startMs = new Date(`${dateStr}T${sH}:00-03:00`).getTime();
  let endMs = new Date(`${dateStr}T${eH}:00-03:00`).getTime();
  if (turno === 'NOTURNO' || endMs <= startMs) {
    endMs += 24 * 60 * 60 * 1000;
  }
  return { startMs, endMs, deadlineMs: endMs + 24 * 60 * 60 * 1000 };
}

function formatDateTimeBr(isoOrMs?: string | number | null): string {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function resolveActingChief(
  integrantes: RelatorioPlantaoIntegrante[]
): {
  userId: string | null;
  name: string | null;
  masp: string | null;
  motivo: RelatorioPlantaoChefeMotivo | null;
} {
  // 1. Titular Chefe de Equipe if PRESENTE
  const titular = integrantes.find((m) => m.isChefeOriginal && m.status === 'PRESENTE');
  if (titular) {
    return {
      userId: titular.userId,
      name: titular.name,
      masp: titular.masp || null,
      motivo: 'TITULAR'
    };
  }

  // 2. 2º Chefe de Equipe if PRESENTE
  const segundo = integrantes.find((m) => m.isSegundoChefeOriginal && m.status === 'PRESENTE');
  if (segundo) {
    return {
      userId: segundo.userId,
      name: segundo.name,
      masp: segundo.masp || null,
      motivo: 'SEGUNDO_CHEFE'
    };
  }

  // 3. Lowest numeric MASP among all actually working officers (PRESENTE + active substitutes)
  const workingCandidates: Array<{ userId: string; name: string; masp: string }> = [];
  const seen = new Set<string>();
  for (const m of integrantes) {
    if (m.status === 'PRESENTE' && m.userId && !seen.has(m.userId)) {
      seen.add(m.userId);
      workingCandidates.push({ userId: m.userId, name: m.name, masp: m.masp || '' });
    } else if (m.status === 'SUBSTITUIDO' && m.substitutoUserId && !seen.has(m.substitutoUserId)) {
      seen.add(m.substitutoUserId);
      workingCandidates.push({
        userId: m.substitutoUserId,
        name: m.substitutoUserName || 'Substituto',
        masp: m.substitutoUserMasp || ''
      });
    }
  }

  if (workingCandidates.length === 0) {
    return { userId: null, name: null, masp: null, motivo: null };
  }

  workingCandidates.sort((a, b) => {
    const ma = parseMaspNumeric(a.masp);
    const mb = parseMaspNumeric(b.masp);
    if (ma !== mb) return ma - mb;
    return a.name.localeCompare(b.name, 'pt-BR');
  });

  const best = workingCandidates[0];
  return {
    userId: best.userId,
    name: best.name,
    masp: best.masp || null,
    motivo: 'MENOR_MASP'
  };
}

function getChefeMotivoLabel(motivo?: string | null): string {
  if (motivo === 'TITULAR') return 'Chefe de Equipe Titular';
  if (motivo === 'SEGUNDO_CHEFE') return '2º Chefe de Equipe (na ausência do Chefe Titular)';
  if (motivo === 'MENOR_MASP') return 'Menor MASP (na ausência do Chefe e do 2º Chefe)';
  return 'Chefe de Equipe';
}

const PATRIMONIAL_META_TEVE_ALT_KEY = '__PATRIMONIAL_TEVE_ALTERACAO';
const PATRIMONIAL_META_ALT_TEXTO_KEY = '__PATRIMONIAL_ALTERACAO_TEXTO';

function normalizePerfilViatura(perfil?: string | null): 'Caracterizada' | 'Descaracterizada' {
  return String(perfil || '').trim().toLowerCase() === 'descaracterizada'
    ? 'Descaracterizada'
    : 'Caracterizada';
}

function buildPatrimonialSinopseText(params: {
  teveAlteracao: boolean;
  alteracaoTexto: string;
  viaturas: RelatorioPlantaoViaturaItem[];
  isBinomioOuEquipeMultipla: boolean;
  escalaEspecial?: RelatorioPlantaoEscalaEspecial | null;
}): string {
  const { teveAlteracao, alteracaoTexto, viaturas, isBinomioOuEquipeMultipla, escalaEspecial } = params;
  const cleanAlt = alteracaoTexto.trim();
  const hasViaturaAlteracao = viaturas.some((v) => Boolean(v.teveAlteracao));

  const abertura =
    teveAlteracao && cleanAlt
      ? hasViaturaAlteracao
        ? `Até o seu efetivo encerramento, o plantão transcorreu normalmente, com alteração na viatura policial, conforme narrado posteriormente, e com a(s) seguinte(s) alteração(ões): ${cleanAlt}, sendo transmitido para a equipe subsequente, com todos os materiais, pertences e chaves das dependências desta Unidade`
        : `Até o seu efetivo encerramento, o plantão transcorreu normalmente, com a(s) seguinte(s) alteração(ões): ${cleanAlt}, sendo transmitido para a equipe subsequente, com todos os materiais, pertences e chaves das dependências desta Unidade`
      : hasViaturaAlteracao
      ? 'Até o seu efetivo encerramento, o plantão transcorreu normalmente, com alteração na viatura policial, conforme narrado posteriormente, sendo transmitido para a equipe subsequente, com todos os materiais, pertences e chaves das dependências desta Unidade'
      : 'Até o seu efetivo encerramento, o plantão transcorreu normalmente, sem alterações, sendo transmitido para a equipe subsequente, com todos os materiais, pertences e chaves das dependências desta Unidade';

  let corpoViaturas = '';
  if (viaturas.length > 0) {
    const linhasViaturas = viaturas.map((v) => {
      const perfilPart = v.perfil ? ` — ${v.perfil}` : '';
      const modeloPart = v.descricao
        ? ` (${v.descricao}${perfilPart})`
        : perfilPart
        ? ` (${v.perfil})`
        : '';
      const statusPart = v.teveAlteracao
        ? `com alteração: ${(v.alteracaoDescricao || '').trim() || 'alteração registrada'}`
        : 'sem alteração';
      return `- ${v.placa || 'SEM PLACA'}${modeloPart}: ${statusPart}`;
    });
    corpoViaturas = `,\nCom os veículos citados:\n${linhasViaturas.join('\n')}\nrecebidos na assunção deste signatário.`;
  } else {
    corpoViaturas = ', recebidos na assunção deste signatário.';
  }

  const escalaEspecialTexto = formatEscalaEspecialSinopseText(escalaEspecial);
  const blocoEspecial = escalaEspecialTexto ? `\n${escalaEspecialTexto}` : '';

  const fecho = isBinomioOuEquipeMultipla
    ? 'É o que temos a comunicar.'
    : 'É o que tenho a comunicar.';

  return `Senhor Inspetor,\n${abertura}${corpoViaturas}${blocoEspecial}\n${fecho}`;
}

function mergeSinopseWithEscalaEspecial(
  baseSinopse: string,
  escalaEspecial?: RelatorioPlantaoEscalaEspecial | null,
  previousEscalaEspecial?: RelatorioPlantaoEscalaEspecial | null
): string {
  let cleaned = String(baseSinopse || '');
  const prevText = formatEscalaEspecialSinopseText(previousEscalaEspecial);
  if (prevText && cleaned.includes(prevText)) {
    cleaned = cleaned.replace(prevText, '').replace(/\n{3,}/g, '\n\n').trim();
  }
  const nextText = formatEscalaEspecialSinopseText(escalaEspecial);
  if (!nextText) return cleaned;
  if (cleaned.includes(nextText)) return cleaned;
  return cleaned.trim() ? `${cleaned.trim()}\n\n${nextText}` : nextText;
}

function isAlteredViaturaSinopseLine(
  line: string,
  alteredPlacas: Set<string>
): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('-')) return false;
  if (/:\s*com alteração\b/i.test(trimmed)) return true;
  if (alteredPlacas.size === 0) return false;
  const upper = trimmed.toUpperCase();
  for (const placa of alteredPlacas) {
    if (upper.startsWith(`- ${placa}`)) return true;
  }
  return false;
}

function renderSinopseFormattedNodes(
  rawText: string,
  viaturasList?: RelatorioPlantaoViaturaItem[]
): React.ReactNode {
  const hasViaturaAlteracao = (viaturasList || []).some((v) => Boolean(v.teveAlteracao));
  const alteredPlacas = new Set(
    (viaturasList || [])
      .filter((v) => v.teveAlteracao)
      .map((v) => String(v.placa || '').trim().toUpperCase())
      .filter(Boolean)
  );
  const adjustedText = hasViaturaAlteracao
    ? rawText.replace(
        /transcorreu normalmente,\s*sem alterações?,/gi,
        'transcorreu normalmente, com alteração na viatura policial, conforme narrado posteriormente,'
      )
    : rawText;

  const lines = adjustedText.split('\n');
  return lines.map((line, idx) => {
    const isBold = isAlteredViaturaSinopseLine(line, alteredPlacas);
    return (
      <React.Fragment key={idx}>
        {isBold ? <strong className="font-bold text-white">{line}</strong> : line}
        {idx < lines.length - 1 ? '\n' : null}
      </React.Fragment>
    );
  });
}

function extractPatrimonialAlteracaoFromReport(rep: RelatorioPlantaoRecord): {
  teveAlteracao: boolean;
  alteracaoTexto: string;
} {
  const metaMap = rep.sinopsesPorTopico || {};
  if (PATRIMONIAL_META_TEVE_ALT_KEY in metaMap) {
    const teve = String(metaMap[PATRIMONIAL_META_TEVE_ALT_KEY] || '').toUpperCase() === 'SIM';
    return {
      teveAlteracao: teve,
      alteracaoTexto: teve ? String(metaMap[PATRIMONIAL_META_ALT_TEXTO_KEY] || '').slice(0, 600) : ''
    };
  }
  const texto = String(rep.sinopseGeral || '').trim();
  if (!texto) return { teveAlteracao: false, alteracaoTexto: '' };
  const match = texto.match(
    /com a\(s\) seguinte\(s\) alteração\(ões\):?\s*([\s\S]*?),\s*sendo transmitido para a equipe subsequente/i
  );
  if (match && match[1]) {
    return { teveAlteracao: true, alteracaoTexto: match[1].trim().slice(0, 600) };
  }
  if (/sem alterações/i.test(texto)) {
    return { teveAlteracao: false, alteracaoTexto: '' };
  }
  return { teveAlteracao: false, alteracaoTexto: '' };
}

const isCocUnitRecord = (unit?: Unit | null, depts?: Department[]): boolean => {
  if (!unit) return false;
  const dept = Array.isArray(depts) ? depts.find((d) => d.id === unit.departmentId) || null : null;
  return canOrgNodeHaveCanil(unit, dept) || isCocUnitName(unit.name) || isCocUnitName(unit.sigla);
};

export const ModuloRelatorioPlantao: React.FC<ModuloRelatorioPlantaoProps> = ({
  currentUser,
  departments = [],
  units = [],
  users = [],
  onRefresh
}) => {
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isAdministradorRole = effectiveRole === 'Administrador';
  const isArmeiroRole = effectiveRole === 'Armeiro';
  const isDeptScoped =
    !isGeral &&
    (isAdministradorRole ||
      ((isArmeiroRole || effectiveRole === 'Explosivista') &&
        currentUser.managementScope === 'department'));

  const [dataVersion, setDataVersion] = useState(0);
  const [activeUnitId, setActiveUnitId] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<SubTabType>('RELATAR');

  // Unit-scoped server data
  const [unitEquipes, setUnitEquipes] = useState<EquipeUnidade[]>([]);
  const [allRegisteredEquipes, setAllRegisteredEquipes] = useState<EquipeUnidade[]>([]);
  const [unitViaturas, setUnitViaturas] = useState<ViaturaUnidade[]>([]);
  const [allFleetViaturas, setAllFleetViaturas] = useState<ViaturaUnidade[]>([]);
  const [unitEscalas, setUnitEscalas] = useState<PlantaoEscalaConfig[]>([]);
  const [feriasList, setFeriasList] = useState<UsuarioFerias[]>([]);
  const [afastamentosList, setAfastamentosList] = useState<UsuarioAfastamento[]>([]);
  const [relatoriosList, setRelatoriosList] = useState<RelatorioPlantaoRecord[]>([]);
  const [reservasList, setReservasList] = useState<RelatorioPlantaoReserva[]>([]);
  const [unitConfig, setUnitConfig] = useState<RelatorioPlantaoConfig | null>(null);
  const [unitTopicos, setUnitTopicos] = useState<RelatorioPlantaoTopicoItem[]>([]);
  const [loadingUnitData, setLoadingUnitData] = useState(false);

  // Editable topics management
  const [managingTopics, setManagingTopics] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTopicTitle, setEditingTopicTitle] = useState('');
  const [topicActionBusy, setTopicActionBusy] = useState(false);

  // Import / Transcribe modal & loaded draft tracking
  const [importModalMode, setImportModalMode] = useState<'IMPORTAR' | 'TRANSCREVER' | null>(null);
  const [importOrigem, setImportOrigem] = useState<RelatorioPlantaoOrigem>('MANUAL');
  const [importAvisos, setImportAvisos] = useState<RelatorioPlantaoImportWarning[]>([]);
  const [importedNumeroSequencial, setImportedNumeroSequencial] = useState<number | null>(null);
  const [importedAno, setImportedAno] = useState<number | null>(null);
  const [skipAutoResolveOnce, setSkipAutoResolveOnce] = useState(false);

  const canDeleteReport = (rep: RelatorioPlantaoRecord): boolean => {
    if (isGeral) return true;
    if (rep.canDeleteWithin2h) return true;
    if (rep.deletavelAte) {
      const limitMs = new Date(rep.deletavelAte).getTime();
      if (Number.isFinite(limitMs) && Date.now() <= limitMs) return true;
    }
    if (rep.createdAt) {
      const createdMs = new Date(rep.createdAt).getTime();
      if (Number.isFinite(createdMs) && Date.now() <= createdMs + 2 * 60 * 60 * 1000) return true;
    }
    return false;
  };

  // Previous report Ciente state
  const [acknowledgingCienteId, setAcknowledgingCienteId] = useState<string | null>(null);
  const [showPrevReportPreview, setShowPrevReportPreview] = useState(false);
  const [openCientePopoverId, setOpenCientePopoverId] = useState<string | null>(null);

  // Patrimonial-only: Repetir Relatório modal, Guarda de viaturas, Alteração na Sinopse & Auto-Substituição
  const [showRepeatModal, setShowRepeatModal] = useState(false);
  const [guardaViaturas, setGuardaViaturas] = useState<boolean>(false);
  const [guardaOrigemMinhaUnidade, setGuardaOrigemMinhaUnidade] = useState<boolean>(true);
  const [guardaOrigemOutrasUnidades, setGuardaOrigemOutrasUnidades] = useState<boolean>(false);
  const [guardaOutrasUnidadesIds, setGuardaOutrasUnidadesIds] = useState<string[]>([]);
  const [guardaViaturasSelectedIds, setGuardaViaturasSelectedIds] = useState<string[]>([]);
  const [guardaViaturasAlteracoes, setGuardaViaturasAlteracoes] = useState<
    Record<string, { teveAlteracao: boolean; alteracaoDescricao: string }>
  >({});
  const [patrimonialTeveAlteracao, setPatrimonialTeveAlteracao] = useState<boolean>(false);
  const [patrimonialAlteracaoTexto, setPatrimonialAlteracaoTexto] = useState<string>('');
  const [dismissedAutoSubPromptKey, setDismissedAutoSubPromptKey] = useState<string>('');

  // History filters & starting counter config
  const currentYearRef = new Date().getFullYear();
  const [historyYear, setHistoryYear] = useState<number>(currentYearRef);
  const [historySearch, setHistorySearch] = useState('');
  const [startNumberInput, setStartNumberInput] = useState<string>('1');
  const [savingConfig, setSavingConfig] = useState(false);

  // Form state ("Relatar")
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editingReportMeta, setEditingReportMeta] = useState<RelatorioPlantaoRecord | null>(null);
  const [dataPlantao, setDataPlantao] = useState<string>(() => getTodayBrazilIso());
  const [turno, setTurno] = useState<RelatorioPlantaoTurno>(() => getDefaultTurnoBrazil());
  const [horaInicio, setHoraInicio] = useState<string>(() =>
    getDefaultTurnoBrazil() === 'DIURNO' ? '07:00' : '19:00'
  );
  const [horaFim, setHoraFim] = useState<string>(() =>
    getDefaultTurnoBrazil() === 'DIURNO' ? '19:00' : '07:00'
  );
  const [numeroPreview, setNumeroPreview] = useState<RelatorioPlantaoNumeroPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [equipeId, setEquipeId] = useState<string>('');
  const [equipeNome, setEquipeNome] = useState<string>('');
  const [equipeAbreviacao, setEquipeAbreviacao] = useState<string>('');
  const [teveAlteracaoEquipe, setTeveAlteracaoEquipe] = useState<boolean>(false);
  const [integrantes, setIntegrantes] = useState<RelatorioPlantaoIntegrante[]>([]);
  const [extraMemberSelectId, setExtraMemberSelectId] = useState<string>('');

  // Participação excepcional de outra(s) equipe(s) de apoio
  const [participacaoExcepcionalEquipe, setParticipacaoExcepcionalEquipe] = useState<boolean>(false);
  const [equipesApoio, setEquipesApoio] = useState<RelatorioPlantaoEquipeApoio[]>([]);
  const [apoioEquipeSelectId, setApoioEquipeSelectId] = useState<string>('');
  const [expandedApoioIds, setExpandedApoioIds] = useState<Record<string, boolean>>({});
  const [apoioExtraMemberByTeamId, setApoioExtraMemberByTeamId] = useState<Record<string, string>>({});

  // Escala Especial (Reforço de Carnaval / Outros)
  const [escalaEspecialAtivo, setEscalaEspecialAtivo] = useState<boolean>(false);
  const [escalaEspecialTipo, setEscalaEspecialTipo] = useState<RelatorioPlantaoEscalaEspecialTipo>('REFORCO_CARNAVAL');
  const [escalaEspecialOutrosDescricao, setEscalaEspecialOutrosDescricao] = useState<string>('');
  const [escalaEspecialEquipes, setEscalaEspecialEquipes] = useState<RelatorioPlantaoEscalaEspecialEquipe[]>([]);
  const [specialSearchInput, setSpecialSearchInput] = useState<string>('');
  const [specialStagedUsers, setSpecialStagedUsers] = useState<RelatorioPlantaoEscalaEspecialIntegrante[]>([]);
  const [specialNotFoundMasps, setSpecialNotFoundMasps] = useState<string[]>([]);
  const [specialTeamNameInput, setSpecialTeamNameInput] = useState<string>('');
  const [editingSpecialTeamId, setEditingSpecialTeamId] = useState<string | null>(null);
  const [replacingSpecialUserId, setReplacingSpecialUserId] = useState<string | null>(null);
  const [replacingSpecialQuery, setReplacingSpecialQuery] = useState<string>('');
  const [specialTeamError, setSpecialTeamError] = useState<string>('');

  const [viaturasEmpregadasOuAlteracoes, setViaturasEmpregadasOuAlteracoes] = useState<boolean>(false);
  const [viaturas, setViaturas] = useState<RelatorioPlantaoViaturaItem[]>([]);
  const [operacionalIntegrantesExpanded, setOperacionalIntegrantesExpanded] = useState<boolean>(false);
  const [operacionalViaturasCaracExpanded, setOperacionalViaturasCaracExpanded] = useState<boolean>(false);
  const [operacionalViaturasDescaracExpanded, setOperacionalViaturasDescaracExpanded] = useState<boolean>(false);
  const [topicos, setTopicos] = useState<string[]>([]);
  const [sinopseModo, setSinopseModo] = useState<RelatorioPlantaoSinopseModo>('UNICA');
  const [sinopseGeral, setSinopseGeral] = useState<string>('');
  const [sinopsesPorTopico, setSinopsesPorTopico] = useState<Record<string, string>>({});
  const [imagensSinopse, setImagensSinopse] = useState<RelatorioPlantaoImagem[]>([]);
  const sinopseImageInputRef = useRef<HTMLInputElement | null>(null);

  const [savingReport, setSavingReport] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  // View Details Modal & Geral Delete Confirmation
  const [viewingReport, setViewingReport] = useState<RelatorioPlantaoRecord | null>(null);
  const [reportPendingDelete, setReportPendingDelete] = useState<RelatorioPlantaoRecord | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);

  useEffect(() => {
    let active = true;
    storage
      .refreshFromServer()
      .then(() => {
        if (active) setDataVersion((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUser.id, effectiveRole]);

  const allDepartments = useMemo(() => {
    const full = storage.getAllDepartments();
    return full.length > 0 ? full : departments;
  }, [departments, dataVersion]);

  const allUnits = useMemo(() => {
    const full = storage.getAllUnits();
    return full.length > 0 ? full : units;
  }, [units, dataVersion]);

  const allUsersList = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of storage.getAllUsersForLookup()) map.set(u.id, u);
    for (const u of users) map.set(u.id, u);
    map.set(currentUser.id, currentUser);
    return Array.from(map.values());
  }, [users, currentUser, dataVersion]);

  const allUsersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of allUsersList) map.set(u.id, u);
    return map;
  }, [allUsersList]);

  const getDeptName = (deptId?: string | null) =>
    formatCoeLabelForReports((deptId && allDepartments.find((d) => d.id === deptId)?.name) || deptId || '-');

  const getDeptCode = (deptId?: string | null) =>
    (deptId && allDepartments.find((d) => d.id === deptId)?.code) || '';

  // Unit selector buttons matching ModuloOperacoes.tsx exactly
  const unitButtons = useMemo<PlantaoUnitButton[]>(() => {
    const baseAccessible = isGeral
      ? allUnits
      : isDeptScoped
      ? allUnits.filter((u) => u.departmentId === currentUser.departmentId)
      : allUnits.filter((u) => u.id === currentUser.unitId);

    const accessibleMap = new Map<string, Unit>();
    for (const u of baseAccessible) accessibleMap.set(u.id, u);

    const accessibleIds = new Set(accessibleMap.keys());
    const externalTeamUnitIds = new Set<string>();
    for (const eq of storage.getEquipesUnidade()) {
      if (!eq.unitId || accessibleIds.has(eq.unitId)) continue;
      if (
        eq.chefeEquipeId === currentUser.id ||
        eq.segundoChefeEquipeId === currentUser.id ||
        eq.substitutoUserId === currentUser.id ||
        (eq.membros || []).some((m) => m.userId === currentUser.id)
      ) {
        externalTeamUnitIds.add(eq.unitId);
      }
    }

    const mapped: PlantaoUnitButton[] = Array.from(accessibleMap.values())
      .filter((u) => canOrgNodeHavePlantao(u))
      .filter((u) => canUserSeeCanilUnit(currentUser, u, allDepartments, externalTeamUnitIds))
      .map((u) => ({
        id: u.id,
        name: u.name,
        sigla: (u.sigla || '').trim(),
        departmentId: u.departmentId || '',
        departmentName: getDeptName(u.departmentId),
        departmentCode: getDeptCode(u.departmentId),
        ordemExibicao: Number(u.ordemExibicao ?? 0),
        isCoc: isCocUnitRecord(u, allDepartments),
        tipoPlantao: u.tipoPlantao || null,
        isExternalTeamUnit: false
      }));

    for (const extId of externalTeamUnitIds) {
      const u = allUnits.find((item) => item.id === extId);
      if (!u) continue;
      if (!canOrgNodeHavePlantao(u)) continue;
      if (!canUserSeeCanilUnit(currentUser, u, allDepartments, externalTeamUnitIds)) continue;
      mapped.push({
        id: u.id,
        name: u.name,
        sigla: (u.sigla || '').trim(),
        departmentId: u.departmentId || '',
        departmentName: getDeptName(u.departmentId),
        departmentCode: getDeptCode(u.departmentId),
        ordemExibicao: Number(u.ordemExibicao ?? 0),
        isCoc: isCocUnitRecord(u, allDepartments),
        tipoPlantao: u.tipoPlantao || null,
        isExternalTeamUnit: true
      });
    }

    return mapped.sort((a, b) => {
      if (Boolean(a.isExternalTeamUnit) !== Boolean(b.isExternalTeamUnit)) {
        return a.isExternalTeamUnit ? 1 : -1;
      }
      return compareUnitsByDisplayOrder(
        { name: a.name, departmentId: a.departmentId, ordemExibicao: a.ordemExibicao },
        { name: b.name, departmentId: b.departmentId, ordemExibicao: b.ordemExibicao },
        allDepartments
      );
    });
  }, [
    allUnits,
    allDepartments,
    isGeral,
    isDeptScoped,
    currentUser.id,
    currentUser.departmentId,
    currentUser.unitId,
    dataVersion
  ]);

  const plantaoUnitsForPanel = useMemo(() => {
    const allowedIds = new Set(unitButtons.map((b) => b.id));
    return allUnits.filter((u) => allowedIds.has(u.id));
  }, [allUnits, unitButtons]);

  const canManagePlantao = isGeral || isAdministradorRole || isArmeiroRole || Boolean(currentUser.gerenciarPlantaoEscala);

  const activeUnitButton = useMemo(() => {
    if (unitButtons.length === 0) return undefined;
    const found = unitButtons.find((b) => b.id === activeUnitId);
    if (found) return found;
    const own = currentUser.unitId ? unitButtons.find((b) => b.id === currentUser.unitId) : undefined;
    return own || unitButtons[0];
  }, [unitButtons, activeUnitId, currentUser.unitId]);

  const selectedUnitObj = useMemo(
    () => (activeUnitButton ? allUnits.find((u) => u.id === activeUnitButton.id) || null : null),
    [activeUnitButton, allUnits]
  );

  const isPatrimonialUnit = Boolean(
    selectedUnitObj?.possuiPlantao && selectedUnitObj?.tipoPlantao === 'PATRIMONIAL'
  );

  const otherDepartmentUnits = useMemo(() => {
    if (!selectedUnitObj?.departmentId) return [];
    return allUnits
      .filter((u) => u.departmentId === selectedUnitObj.departmentId && u.id !== selectedUnitObj.id)
      .sort(compareUnitsByDisplayOrder);
  }, [allUnits, selectedUnitObj]);

  const scaleDisplayNamesByUserId = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const sorted = sortPlantaoTrackVersions(unitEscalas);
    for (const esc of sorted) {
      if (esc.nomesEscalaPorUsuario && typeof esc.nomesEscalaPorUsuario === 'object') {
        for (const [uid, val] of Object.entries(esc.nomesEscalaPorUsuario)) {
          if (uid && val) map[uid] = String(val).trim();
        }
      }
    }
    return map;
  }, [unitEscalas]);

  const binomioPartnerByUserId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const esc of unitEscalas) {
      if (esc.tipoEscala !== 'ESCALA_INDIVIDUAL') continue;
      const groups: string[][] = [];
      if (Array.isArray(esc.gruposLivres) && esc.gruposLivres.length > 0) {
        for (const g of esc.gruposLivres) {
          if (Array.isArray(g.userIds) && g.userIds.length >= 2) groups.push(g.userIds);
        }
      } else if (Array.isArray(esc.binomios)) {
        for (const b of esc.binomios) {
          if (Array.isArray(b.userIds) && b.userIds.length === 2) groups.push([...b.userIds]);
        }
      }
      for (const memberIds of groups) {
        for (const a of memberIds) {
          if (!a) continue;
          if (!map.has(a)) map.set(a, new Set());
          for (const c of memberIds) {
            if (c && c !== a) map.get(a)!.add(c);
          }
        }
      }
    }
    return map;
  }, [unitEscalas]);

  // Equipes e usuários efetivamente vinculados à escala de plantão desta unidade
  const plantaoLinkedTeamAndUserIds = useMemo(() => {
    const teamIds = new Set<string>();
    const userIds = new Set<string>();
    for (const esc of unitEscalas) {
      if (esc.equipeUnicaId) teamIds.add(esc.equipeUnicaId);
      if (esc.substitutoUserId) userIds.add(esc.substitutoUserId);
      if (Array.isArray(esc.binomios)) {
        for (const b of esc.binomios) {
          if (Array.isArray(b.userIds)) {
            for (const uid of b.userIds) {
              if (uid) userIds.add(uid);
            }
          }
        }
      }
      if (Array.isArray(esc.gruposLivres)) {
        for (const g of esc.gruposLivres) {
          if (Array.isArray(g.userIds)) {
            for (const uid of g.userIds) {
              if (uid) userIds.add(uid);
            }
          }
        }
      }
      if (esc.tipoEscala === 'ESCALA_EQUIPES') {
        if (esc.competidorInicioId) teamIds.add(esc.competidorInicioId);
        for (const cid of esc.ordemCompetidores || []) {
          if (cid) teamIds.add(cid);
        }
      } else {
        if (esc.competidorInicioId) userIds.add(esc.competidorInicioId);
        for (const cid of esc.ordemCompetidores || []) {
          if (cid) userIds.add(cid);
        }
      }
    }
    return { teamIds, userIds };
  }, [unitEscalas]);

  // Em plantão patrimonial, exibir apenas equipes que possuem usuários vinculados ao plantão
  const visibleEquipesNoPlantao = useMemo(() => {
    if (!isPatrimonialUnit) return unitEquipes;
    const nonEmpty = unitEquipes.filter((eq) => (eq.membros || []).length > 0);
    const { teamIds, userIds } = plantaoLinkedTeamAndUserIds;
    const base =
      unitEscalas.length === 0
        ? nonEmpty
        : nonEmpty.filter(
            (eq) => teamIds.has(eq.id) || (eq.membros || []).some((m) => userIds.has(m.userId))
          );
    const result = base.length > 0 ? [...base] : [...nonEmpty];
    if (equipeId && !result.some((e) => e.id === equipeId)) {
      const currentEq = unitEquipes.find((e) => e.id === equipeId);
      if (currentEq) result.push(currentEq);
    }
    return result;
  }, [isPatrimonialUnit, unitEquipes, unitEscalas.length, plantaoLinkedTeamAndUserIds, equipeId]);

  const activePlantaoTeamMemberIds = useMemo(() => {
    const ids = new Set<string>(plantaoLinkedTeamAndUserIds.userIds);
    const activeEq = unitEquipes.find((e) => e.id === equipeId);
    if (activeEq) {
      for (const m of activeEq.membros || []) {
        if (m.userId) ids.add(m.userId);
      }
    }
    for (const eq of visibleEquipesNoPlantao) {
      for (const m of eq.membros || []) {
        if (m.userId) ids.add(m.userId);
      }
    }
    return ids;
  }, [plantaoLinkedTeamAndUserIds.userIds, unitEquipes, equipeId, visibleEquipesNoPlantao]);

  const selectedDeptObj = useMemo(
    () =>
      selectedUnitObj
        ? allDepartments.find((d) => d.id === selectedUnitObj.departmentId) || null
        : null,
    [selectedUnitObj, allDepartments]
  );

  const selectedRegionalObj = useMemo(
    () =>
      selectedUnitObj?.parentUnitId
        ? allUnits.find((u) => u.id === selectedUnitObj.parentUnitId) || null
        : null,
    [selectedUnitObj, allUnits]
  );

  const activeUnitDisplayName = useMemo(
    () => (activeUnitButton ? formatCoeLabelForReports(activeUnitButton.name) : 'Unidade'),
    [activeUnitButton]
  );

  const loadUnitWorkspace = async (uId: string, yr: number) => {
    if (!uId) return;
    setLoadingUnitData(true);
    try {
      const [relData, escalasRes, feriasRes, afastRes, eqRes, viatRes] = await Promise.all([
        storage.getRelatoriosPlantao({ unitId: uId, ano: yr }),
        storage.getPlantaoEscalas(uId),
        storage.getUsuariosFerias(),
        storage.getUsuariosAfastamentos({ unitId: uId }),
        fetch('/api/equipes-unidade')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch('/api/viaturas')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      ]);

      setRelatoriosList(relData.relatorios);
      setReservasList(relData.reservas);
      setUnitConfig(relData.config);
      setUnitTopicos(relData.topicos || []);
      if (relData.config) {
        setStartNumberInput(String(relData.config.numeroInicial || 1));
      }
      setUnitEscalas(escalasRes);
      setFeriasList(feriasRes);
      setAfastamentosList(afastRes);

      const allEqs: EquipeUnidade[] = Array.isArray(eqRes) ? eqRes : storage.getEquipesUnidade();
      setAllRegisteredEquipes(
        [...allEqs].sort((a, b) => {
          const oa = Number(a.ordemExibicao ?? 0);
          const ob = Number(b.ordemExibicao ?? 0);
          if (oa !== ob) return oa - ob;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        })
      );
      setUnitEquipes(
        allEqs
          .filter((eq) => eq.unitId === uId)
          .sort((a, b) => {
            const oa = Number(a.ordemExibicao ?? 0);
            const ob = Number(b.ordemExibicao ?? 0);
            if (oa !== ob) return oa - ob;
            return a.nome.localeCompare(b.nome, 'pt-BR');
          })
      );

      const allViats: ViaturaUnidade[] = Array.isArray(viatRes) ? viatRes : storage.getViaturas();
      setAllFleetViaturas(allViats);
      setUnitViaturas(
        allViats
          .filter((v) => v.unitId === uId)
          .sort((a, b) => (a.placa || '').localeCompare(b.placa || '', 'pt-BR'))
      );
    } finally {
      setLoadingUnitData(false);
    }
  };

  useEffect(() => {
    if (!activeUnitButton?.id) return;
    setEditingReportId(null);
    setEditingReportMeta(null);
    setFeedbackError('');
    setFeedbackSuccess('');
    loadUnitWorkspace(activeUnitButton.id, historyYear);
    setOperacionalIntegrantesExpanded(false);
    setOperacionalViaturasCaracExpanded(false);
    setOperacionalViaturasDescaracExpanded(false);
  }, [activeUnitButton?.id, historyYear]);

  // Build fresh vehicle checklist from unit's registered viaturas
  const buildDefaultViaturasList = (
    existingItems?: RelatorioPlantaoViaturaItem[]
  ): RelatorioPlantaoViaturaItem[] => {
    const existingById = new Map<string, RelatorioPlantaoViaturaItem>();
    for (const item of existingItems || []) {
      existingById.set(item.viaturaId || item.placa, item);
    }
    const merged: RelatorioPlantaoViaturaItem[] = unitViaturas.map((v) => {
      const prev = existingById.get(v.id) || existingById.get(v.placa);
      return {
        viaturaId: v.id,
        placa: v.placa,
        descricao: v.descricao,
        perfil: normalizePerfilViatura(v.perfil || prev?.perfil),
        empregada: prev ? Boolean(prev.empregada) : false,
        teveAlteracao: prev ? Boolean(prev.teveAlteracao) : false,
        alteracaoDescricao: prev && prev.teveAlteracao ? prev.alteracaoDescricao || '' : ''
      };
    });
    // Preserve any historical vehicle that might have been removed from fleet later
    for (const item of existingItems || []) {
      const found = merged.some(
        (m) => (item.viaturaId && m.viaturaId === item.viaturaId) || m.placa === item.placa
      );
      if (!found) {
        merged.push({
          ...item,
          empregada: Boolean(item.empregada),
          perfil: normalizePerfilViatura(item.perfil)
        });
      }
    }
    return merged;
  };

  // Resolve scheduled team & members for (dataPlantao, turno) from active scale
  const resolveScheduledShiftForForm = (targetDate: string, targetTurno: RelatorioPlantaoTurno) => {
    const [yrStr, moStr] = targetDate.split('-');
    const year = Number.parseInt(yrStr, 10) || new Date().getFullYear();
    const month = Number.parseInt(moStr, 10) || new Date().getMonth() + 1;

    // Pick primary track for this unit (prefer ESCALA_EQUIPES; otherwise first track)
    const tracks = new Map<string, PlantaoEscalaConfig[]>();
    for (const esc of unitEscalas) {
      const k = getPlantaoTrackKey(esc);
      const list = tracks.get(k) || [];
      list.push(esc);
      tracks.set(k, list);
    }
    let chosenVersions: PlantaoEscalaConfig[] = [];
    for (const [, vList] of tracks.entries()) {
      const sorted = sortPlantaoTrackVersions(vList);
      if (sorted[sorted.length - 1]?.tipoEscala === 'ESCALA_EQUIPES') {
        chosenVersions = sorted;
        break;
      }
      if (chosenVersions.length === 0) chosenVersions = sorted;
    }

    let resolvedHoraInicio = targetTurno === 'DIURNO' ? '07:00' : '19:00';
    let resolvedHoraFim = targetTurno === 'DIURNO' ? '19:00' : '07:00';
    let resolvedEquipeId = '';
    let resolvedEquipeNome = '';
    let resolvedEquipeAbrev = '';
    let resolvedIntegrantes: RelatorioPlantaoIntegrante[] = [];

    if (chosenVersions.length > 0) {
      const timeline = generatePlantaoTimelineCalendarMonth({
        versions: chosenVersions,
        year,
        month,
        equipes: unitEquipes,
        allUsersById,
        feriasList,
        afastamentosList,
        isPatrimonial: isPatrimonialUnit
      });

      const primaryVer = timeline.primaryVersion || chosenVersions[chosenVersions.length - 1];
      const hD = primaryVer?.horaInicioDiurno || '07:00';
      const hN = primaryVer?.horaInicioNoturno || '19:00';
      resolvedHoraInicio = targetTurno === 'DIURNO' ? hD : hN;
      resolvedHoraFim = targetTurno === 'DIURNO' ? hN : hD;

      const dayObj = timeline.schedule.daysInMonth.find((d) => d.dateStr === targetDate);
      const slot = dayObj ? (targetTurno === 'DIURNO' ? dayObj.diurnoInfo : dayObj.noturnoInfo) : null;

      if (slot && (slot.competitor || slot.replacedCompetitor)) {
        const comp = slot.competitor || slot.replacedCompetitor!;
        const matchedEq =
          unitEquipes.find((e) => e.id === comp.id) ||
          (primaryVer?.equipeUnicaId
            ? unitEquipes.find((e) => e.id === primaryVer.equipeUnicaId)
            : undefined);

        resolvedEquipeId = matchedEq?.id || comp.id;
        resolvedEquipeNome = matchedEq?.nome || comp.nome;
        resolvedEquipeAbrev = matchedEq?.abreviacao || comp.abreviacao || '';

        const vacNameSet = new Set(slot.vacationMemberNames || []);
        const afastNameSet = new Set(slot.afastadoVisibleMemberNames || []);

        const membersToBuild = comp.membros || [];
        resolvedIntegrantes = membersToBuild
          .map((m) => {
            const fullU = allUsersById.get(m.userId);
            const isChefeOrig =
              Boolean(m.isChefe) ||
              Boolean(matchedEq?.chefeEquipeId && matchedEq.chefeEquipeId === m.userId) ||
              fullU?.ocupacaoEstrategica === 'Chefe de Equipe';
            const isSegundoOrig =
              Boolean(m.isSegundoChefe) ||
              Boolean(matchedEq?.segundoChefeEquipeId && matchedEq.segundoChefeEquipeId === m.userId) ||
              fullU?.ocupacaoEstrategica === '2º Chefe de Equipe';

            let st: RelatorioPlantaoIntegranteStatus = 'PRESENTE';
            if (vacNameSet.has(m.name) || slot.isVacationVacant) {
              st = 'FERIAS';
            } else if (afastNameSet.has(m.name) || slot.isAfastadoVacant) {
              st = 'AFASTADO';
            }

            // Handle 6th substitute automatic replacement
            if (slot.isSubstitution && slot.replacedCompetitor && slot.competitor) {
              const repMember = slot.replacedCompetitor.membros[0];
              const subMember = slot.competitor.membros[0];
              if (repMember && subMember && m.userId === subMember.userId) {
                const repUser = allUsersById.get(repMember.userId);
                return {
                  userId: repMember.userId,
                  name: repMember.name,
                  scaleDisplayName: repMember.scaleDisplayName || scaleDisplayNamesByUserId[repMember.userId] || null,
                  masp: repMember.masp || repUser?.masp || '',
                  cargo: repMember.cargo || repUser?.cargo || '',
                  ocupacaoEstrategica: repUser?.ocupacaoEstrategica || null,
                  isChefeOriginal: Boolean(repMember.isChefe),
                  isSegundoChefeOriginal: Boolean(repMember.isSegundoChefe),
                  status: 'SUBSTITUIDO' as RelatorioPlantaoIntegranteStatus,
                  observacao: slot.statusNote || 'Substituído pelo 6º plantonista',
                  substitutoUserId: subMember.userId,
                  substitutoUserName: subMember.name,
                  substitutoUserMasp: subMember.masp || fullU?.masp || '',
                  substitutoScaleDisplayName:
                    subMember.scaleDisplayName || scaleDisplayNamesByUserId[subMember.userId] || null
                };
              }
            }

            const activeFeriasInfo = getActiveFeriasForUserOnDate(m.userId, targetDate, feriasList);
            if (activeFeriasInfo && st === 'PRESENTE') {
              st = 'FERIAS';
            }
            const feriasObs =
              activeFeriasInfo
                ? activeFeriasInfo.label
                : st === 'FERIAS'
                ? formatFeriasPeriodoForUser(m.userId, targetDate, feriasList) || 'Férias'
                : '';

            return {
              userId: m.userId,
              name: m.name,
              scaleDisplayName: m.scaleDisplayName || scaleDisplayNamesByUserId[m.userId] || null,
              masp: m.masp || fullU?.masp || '',
              cargo: m.cargo || fullU?.cargo || '',
              ocupacaoEstrategica: fullU?.ocupacaoEstrategica || null,
              isChefeOriginal: isChefeOrig,
              isSegundoChefeOriginal: isSegundoOrig,
              status: st,
              observacao: feriasObs,
              substitutoUserId: null,
              substitutoUserName: null,
              substitutoUserMasp: null,
              feriasTipo: activeFeriasInfo?.tipo || null,
              feriasPeriodo: activeFeriasInfo?.periodo || null
            };
          })
          .sort((a, b) =>
            compareTeamUsersByHierarchyAndMasp(
              { id: a.userId, name: a.name, masp: a.masp, ocupacaoEstrategica: a.ocupacaoEstrategica as any },
              { id: b.userId, name: b.name, masp: b.masp, ocupacaoEstrategica: b.ocupacaoEstrategica as any },
              { equipe: matchedEq || null, unit: selectedUnitObj, department: selectedDeptObj }
            )
          );
      }
    }

    return {
      horaInicio: resolvedHoraInicio,
      horaFim: resolvedHoraFim,
      equipeId: resolvedEquipeId,
      equipeNome: resolvedEquipeNome,
      equipeAbreviacao: resolvedEquipeAbrev,
      integrantes: resolvedIntegrantes
    };
  };

  const syncGuardaViaturasFromItems = (
    items: RelatorioPlantaoViaturaItem[] | undefined,
    myUnitId: string | undefined
  ) => {
    const list = Array.isArray(items) ? items : [];
    if (list.length === 0) {
      setGuardaViaturas(false);
      setGuardaOrigemMinhaUnidade(true);
      setGuardaOrigemOutrasUnidades(false);
      setGuardaOutrasUnidadesIds([]);
      setGuardaViaturasSelectedIds([]);
      setGuardaViaturasAlteracoes({});
      return;
    }
    const fleetById = new Map<string, ViaturaUnidade>();
    for (const f of allFleetViaturas) fleetById.set(f.id, f);
    const selectedIds: string[] = [];
    const altMap: Record<string, { teveAlteracao: boolean; alteracaoDescricao: string }> = {};
    const otherUnitIdSet = new Set<string>();
    let hasOwn = false;

    for (const item of list) {
      const idKey = item.viaturaId || item.placa;
      if (!idKey) continue;
      selectedIds.push(idKey);
      altMap[idKey] = {
        teveAlteracao: Boolean(item.teveAlteracao),
        alteracaoDescricao: item.teveAlteracao ? item.alteracaoDescricao || '' : ''
      };
      const resolvedUnitId = item.unitId || fleetById.get(item.viaturaId)?.unitId || '';
      if (resolvedUnitId && myUnitId && resolvedUnitId !== myUnitId) {
        otherUnitIdSet.add(resolvedUnitId);
      } else {
        hasOwn = true;
      }
    }

    setGuardaViaturas(true);
    setGuardaOrigemMinhaUnidade(hasOwn || otherUnitIdSet.size === 0);
    setGuardaOrigemOutrasUnidades(otherUnitIdSet.size > 0);
    setGuardaOutrasUnidadesIds(Array.from(otherUnitIdSet));
    setGuardaViaturasSelectedIds(Array.from(new Set(selectedIds)));
    setGuardaViaturasAlteracoes(altMap);
  };

  // Load existing report into the Relatar form
  const populateFormFromReport = (rep: RelatorioPlantaoRecord) => {
    setEditingReportId(rep.id);
    setEditingReportMeta(rep);
    setImportedNumeroSequencial(null);
    setImportedAno(null);
    setDataPlantao(rep.dataPlantao);
    setTurno(rep.turno);
    setHoraInicio(rep.horaInicio);
    setHoraFim(rep.horaFim);
    setEquipeId(rep.equipeId || '');
    setEquipeNome(rep.equipeNome);
    setEquipeAbreviacao(rep.equipeAbreviacao || '');
    setTeveAlteracaoEquipe(Boolean(rep.teveAlteracaoEquipe));
    setIntegrantes(rep.integrantes || []);
    const loadedApoio = Array.isArray(rep.equipesApoio) ? rep.equipesApoio : [];
    setParticipacaoExcepcionalEquipe(Boolean(rep.participacaoExcepcionalEquipe) || loadedApoio.length > 0);
    setEquipesApoio(loadedApoio);
    setExpandedApoioIds({});
    setApoioEquipeSelectId('');
    setApoioExtraMemberByTeamId({});
    if (rep.escalaEspecial && (rep.escalaEspecial.ativo || (rep.escalaEspecial.equipes || []).length > 0)) {
      setEscalaEspecialAtivo(Boolean(rep.escalaEspecial.ativo));
      setEscalaEspecialTipo(rep.escalaEspecial.tipo === 'OUTROS' ? 'OUTROS' : 'REFORCO_CARNAVAL');
      setEscalaEspecialOutrosDescricao(rep.escalaEspecial.outrosDescricao || '');
      setEscalaEspecialEquipes(Array.isArray(rep.escalaEspecial.equipes) ? rep.escalaEspecial.equipes : []);
    } else {
      setEscalaEspecialAtivo(false);
      setEscalaEspecialTipo('REFORCO_CARNAVAL');
      setEscalaEspecialOutrosDescricao('');
      setEscalaEspecialEquipes([]);
    }
    setSpecialSearchInput('');
    setSpecialStagedUsers([]);
    setSpecialNotFoundMasps([]);
    setSpecialTeamNameInput('');
    setEditingSpecialTeamId(null);
    setReplacingSpecialUserId(null);
    setReplacingSpecialQuery('');
    setSpecialTeamError('');
    setViaturas(buildDefaultViaturasList(rep.viaturas || []));
    const hasOperationalViaturas =
      Boolean(rep.viaturasEmpregadasOuAlteracoes) ||
      (rep.viaturas || []).some((v) => Boolean(v.empregada) || Boolean(v.teveAlteracao));
    setViaturasEmpregadasOuAlteracoes(hasOperationalViaturas);
    if (isPatrimonialUnit) {
      syncGuardaViaturasFromItems(rep.viaturas || [], rep.unitId || activeUnitButton?.id);
      const parsedAlt = extractPatrimonialAlteracaoFromReport(rep);
      setPatrimonialTeveAlteracao(parsedAlt.teveAlteracao);
      setPatrimonialAlteracaoTexto(parsedAlt.alteracaoTexto);
    }
    setTopicos(rep.topicos || []);
    setSinopseModo(rep.sinopseModo === 'POR_TOPICO' ? 'POR_TOPICO' : 'UNICA');
    setSinopseGeral(rep.sinopseGeral || '');
    setSinopsesPorTopico(rep.sinopsesPorTopico || {});
    setImagensSinopse(Array.isArray(rep.imagensSinopse) ? rep.imagensSinopse : []);
    setImportAvisos(Array.isArray(rep.avisosImportacao) ? rep.avisosImportacao : []);
    setFeedbackError('');
    setFeedbackSuccess('');
  };

  // Load fresh shift preview & prefill when unit, date, or turno changes (when not explicitly locked to another report)
  useEffect(() => {
    if (!activeUnitButton?.id || !dataPlantao) return;
    let cancelled = false;
    setLoadingPreview(true);
    storage
      .previewRelatorioPlantaoNumero({
        unitId: activeUnitButton.id,
        dataPlantao,
        turno
      })
      .then((preview) => {
        if (cancelled) return;
        setNumeroPreview(preview);
        if (preview?.existingReport) {
          populateFormFromReport(preview.existingReport);
        } else if (skipAutoResolveOnce) {
          setSkipAutoResolveOnce(false);
        } else {
          setEditingReportId(null);
          setEditingReportMeta(null);
          setImportOrigem('MANUAL');
          setImportAvisos([]);
          setImportedNumeroSequencial(null);
          setImportedAno(null);
          const resolved = resolveScheduledShiftForForm(dataPlantao, turno);
          setHoraInicio(resolved.horaInicio);
          setHoraFim(resolved.horaFim);
          setEquipeId(resolved.equipeId);
          setEquipeNome(resolved.equipeNome);
          setEquipeAbreviacao(resolved.equipeAbreviacao);
          setIntegrantes(resolved.integrantes);
          setParticipacaoExcepcionalEquipe(false);
          setEquipesApoio([]);
          setExpandedApoioIds({});
          setApoioEquipeSelectId('');
          setApoioExtraMemberByTeamId({});
          setEscalaEspecialAtivo(false);
          setEscalaEspecialTipo('REFORCO_CARNAVAL');
          setEscalaEspecialOutrosDescricao('');
          setEscalaEspecialEquipes([]);
          setSpecialSearchInput('');
          setSpecialStagedUsers([]);
          setSpecialNotFoundMasps([]);
          setSpecialTeamNameInput('');
          setEditingSpecialTeamId(null);
          setReplacingSpecialUserId(null);
          setReplacingSpecialQuery('');
          setSpecialTeamError('');
          setTeveAlteracaoEquipe(
            resolved.integrantes.some(
              (m) => m.status === 'SUBSTITUIDO' || m.status === 'AUSENTE' || m.status === 'AFASTADO'
            )
          );
          setViaturasEmpregadasOuAlteracoes(false);
          setViaturas(buildDefaultViaturasList());
          if (isPatrimonialUnit) {
            setGuardaViaturas(false);
            setGuardaOrigemMinhaUnidade(true);
            setGuardaOrigemOutrasUnidades(false);
            setGuardaOutrasUnidadesIds([]);
            setGuardaViaturasSelectedIds([]);
            setGuardaViaturasAlteracoes({});
            setPatrimonialTeveAlteracao(false);
            setPatrimonialAlteracaoTexto('');
          }
          setTopicos([]);
          setSinopseModo('UNICA');
          setSinopseGeral('');
          setSinopsesPorTopico({});
          setImagensSinopse([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUnitButton?.id, dataPlantao, turno, unitEscalas, unitEquipes, unitViaturas, feriasList, afastamentosList]);

  // Manual team switch handler (only enabled when "Alteração nos integrantes ou equipe?" is active)
  const handleSelectManualEquipe = (selectedEqId: string) => {
    setEquipeId(selectedEqId);
    const eq = unitEquipes.find((e) => e.id === selectedEqId);
    if (!eq) return;
    setEquipeNome(getEquipeCitationName(eq));
    setEquipeAbreviacao(eq.abreviacao || '');
    const members: RelatorioPlantaoIntegrante[] = (eq.membros || [])
      .map((m) => {
        const u = allUsersById.get(m.userId);
        const activeFeriasInfo = getActiveFeriasForUserOnDate(m.userId, dataPlantao, feriasList);
        const feriasObs = activeFeriasInfo ? activeFeriasInfo.label : '';
        return {
          userId: m.userId,
          name: m.userName || u?.name || 'Policial',
          scaleDisplayName: scaleDisplayNamesByUserId[m.userId] || null,
          masp: m.userMasp || u?.masp || '',
          cargo: m.userCargo || u?.cargo || '',
          ocupacaoEstrategica: u?.ocupacaoEstrategica || null,
          isChefeOriginal:
            Boolean(eq.chefeEquipeId && eq.chefeEquipeId === m.userId) ||
            u?.ocupacaoEstrategica === 'Chefe de Equipe',
          isSegundoChefeOriginal:
            Boolean(eq.segundoChefeEquipeId && eq.segundoChefeEquipeId === m.userId) ||
            u?.ocupacaoEstrategica === '2º Chefe de Equipe',
          status: (activeFeriasInfo ? 'FERIAS' : 'PRESENTE') as RelatorioPlantaoIntegranteStatus,
          observacao: feriasObs,
          substitutoUserId: null,
          substitutoUserName: null,
          substitutoUserMasp: null,
          feriasTipo: activeFeriasInfo?.tipo || null,
          feriasPeriodo: activeFeriasInfo?.periodo || null
        };
      })
      .sort((a, b) =>
        compareTeamUsersByHierarchyAndMasp(
          { id: a.userId, name: a.name, masp: a.masp, ocupacaoEstrategica: a.ocupacaoEstrategica as any },
          { id: b.userId, name: b.name, masp: b.masp, ocupacaoEstrategica: b.ocupacaoEstrategica as any },
          { equipe: eq, unit: selectedUnitObj, department: selectedDeptObj }
        )
      );
    setIntegrantes(members);
  };

  // Live acting chief calculation
  const actingChief = useMemo(() => resolveActingChief(integrantes), [integrantes]);

  // Candidate officers for substitution or extra duty (strictly restricted to the active unit; only Escala Especial may pick users from the whole system)
  const substituteCandidates = useMemo(() => {
    const unitId =
      !isGeral && !isDeptScoped && currentUser.unitId
        ? currentUser.unitId
        : activeUnitButton?.id || currentUser.unitId || '';
    const unitOnly = unitId
      ? allUsersList.filter((u) => u.unitId === unitId)
      : [...allUsersList];
    return [...unitOnly].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [allUsersList, activeUnitButton?.id, currentUser.unitId, isGeral, isDeptScoped]);

  const shiftTimingInfo = useMemo(() => {
    if (!dataPlantao) return null;
    const win = computeShiftDeadlineMs(dataPlantao, turno, horaInicio, horaFim);
    const now = Date.now();
    return {
      ...win,
      isExpiredForNew: now > win.deadlineMs
    };
  }, [dataPlantao, turno, horaInicio, horaFim]);

  // Previous shift report (most recent report chronologically prior to current form shift)
  const previousShiftReport = useMemo<RelatorioPlantaoRecord | null>(() => {
    if (!relatoriosList.length) return null;
    const currentKey = `${dataPlantao}-${turno === 'NOTURNO' ? '1' : '0'}`;
    const earlier = relatoriosList
      .filter((r) => {
        if (editingReportId && r.id === editingReportId) return false;
        const rKey = `${r.dataPlantao}-${r.turno === 'NOTURNO' ? '1' : '0'}`;
        return rKey < currentKey;
      })
      .sort((a, b) => {
        const ka = `${a.dataPlantao}-${a.turno === 'NOTURNO' ? '1' : '0'}`;
        const kb = `${b.dataPlantao}-${b.turno === 'NOTURNO' ? '1' : '0'}`;
        if (ka !== kb) return kb.localeCompare(ka);
        return b.numeroSequencial - a.numeroSequencial;
      });
    return earlier[0] || null;
  }, [relatoriosList, dataPlantao, turno, editingReportId]);

  const requiresCienteBeforeNew =
    !editingReportId &&
    importOrigem === 'MANUAL' &&
    Boolean(previousShiftReport) &&
    !previousShiftReport?.cienteEm;

  const availableGuardaViaturas = useMemo<Array<ViaturaUnidade & { unitDisplayName?: string }>>(() => {
    if (!isPatrimonialUnit || !guardaViaturas) return [];
    const allowedUnitIds = new Set<string>();
    if (guardaOrigemMinhaUnidade && activeUnitButton?.id) {
      allowedUnitIds.add(activeUnitButton.id);
    }
    if (guardaOrigemOutrasUnidades) {
      for (const uid of guardaOutrasUnidadesIds) allowedUnitIds.add(uid);
    }
    if (allowedUnitIds.size === 0) return [];
    return allFleetViaturas
      .filter((v) => allowedUnitIds.has(v.unitId))
      .map((v) => {
        const uObj = allUnits.find((u) => u.id === v.unitId);
        return {
          ...v,
          unitDisplayName: uObj ? formatCoeLabelForReports(getUnitDisplayName(uObj)) : ''
        };
      })
      .sort((a, b) => {
        const ownA = a.unitId === activeUnitButton?.id ? 0 : 1;
        const ownB = b.unitId === activeUnitButton?.id ? 0 : 1;
        if (ownA !== ownB) return ownA - ownB;
        return (a.placa || '').localeCompare(b.placa || '', 'pt-BR');
      });
  }, [
    isPatrimonialUnit,
    guardaViaturas,
    guardaOrigemMinhaUnidade,
    guardaOrigemOutrasUnidades,
    guardaOutrasUnidadesIds,
    activeUnitButton?.id,
    allFleetViaturas,
    allUnits
  ]);

  const availableGuardaViaturasCaracterizadas = useMemo(
    () =>
      availableGuardaViaturas.filter(
        (v) => normalizePerfilViatura(v.perfil) === 'Caracterizada'
      ),
    [availableGuardaViaturas]
  );

  const availableGuardaViaturasDescaracterizadas = useMemo(
    () =>
      availableGuardaViaturas.filter(
        (v) => normalizePerfilViatura(v.perfil) === 'Descaracterizada'
      ),
    [availableGuardaViaturas]
  );

  // Viaturas selecionadas sob guarda no plantão patrimonial (usado na prévia e ao salvar)
  const patrimonialViaturasPayload = useMemo<RelatorioPlantaoViaturaItem[]>(() => {
    if (!isPatrimonialUnit || !guardaViaturas) return [];
    return guardaViaturasSelectedIds
      .map((selId) => {
        const fleetV = allFleetViaturas.find((fv) => fv.id === selId || fv.placa === selId);
        const histV = (editingReportMeta?.viaturas || []).find(
          (hv) => hv.viaturaId === selId || hv.placa === selId
        );
        const alt = guardaViaturasAlteracoes[selId] || {
          teveAlteracao: false,
          alteracaoDescricao: ''
        };
        const uObj = fleetV ? allUnits.find((u) => u.id === fleetV.unitId) : null;
        if (!fleetV && !histV) return null;
        return {
          viaturaId: fleetV?.id || histV?.viaturaId || selId,
          placa: fleetV?.placa || histV?.placa || '',
          descricao: fleetV?.descricao || histV?.descricao || '',
          perfil: normalizePerfilViatura(fleetV?.perfil || histV?.perfil),
          teveAlteracao: Boolean(alt.teveAlteracao),
          alteracaoDescricao: alt.teveAlteracao ? (alt.alteracaoDescricao || '').trim() : '',
          unitId: fleetV?.unitId || histV?.unitId,
          unitName: uObj ? formatCoeLabelForReports(getUnitDisplayName(uObj)) : histV?.unitName,
          sobVigia: true
        } as RelatorioPlantaoViaturaItem;
      })
      .filter((x): x is RelatorioPlantaoViaturaItem => Boolean(x));
  }, [
    isPatrimonialUnit,
    guardaViaturas,
    guardaViaturasSelectedIds,
    guardaViaturasAlteracoes,
    allFleetViaturas,
    editingReportMeta?.viaturas,
    allUnits
  ]);

  const workingOfficersCount = useMemo(() => {
    const ids = new Set<string>();
    for (const m of integrantes) {
      if (m.status === 'PRESENTE' && m.userId) {
        ids.add(m.userId);
      } else if (m.status === 'SUBSTITUIDO' && m.substitutoUserId) {
        ids.add(m.substitutoUserId);
      }
    }
    return ids.size;
  }, [integrantes]);

  const isBinomioOuEquipeMultipla = workingOfficersCount >= 2;

  const isCurrentUserInIntegrantes = useMemo(() => {
    if (!integrantes.length) return true;
    return integrantes.some(
      (m) => m.userId === currentUser.id || m.substitutoUserId === currentUser.id
    );
  }, [integrantes, currentUser.id]);

  const autoSubPromptShiftKey = `${activeUnitButton?.id || ''}|${dataPlantao}|${turno}`;

  const showAutoSubstitutionModal =
    isPatrimonialUnit &&
    activeSubTab === 'RELATAR' &&
    !loadingPreview &&
    !editingReportId &&
    !Boolean(editingReportMeta?.isLocked) &&
    !requiresCienteBeforeNew &&
    integrantes.length > 0 &&
    !isCurrentUserInIntegrantes &&
    dismissedAutoSubPromptKey !== autoSubPromptShiftKey;

  const currentEscalaEspecialPayload = useMemo<RelatorioPlantaoEscalaEspecial | null>(() => {
    if (!escalaEspecialAtivo) return null;
    return {
      ativo: true,
      tipo: escalaEspecialTipo,
      outrosDescricao: escalaEspecialTipo === 'OUTROS' ? escalaEspecialOutrosDescricao.trim() : '',
      equipes: escalaEspecialEquipes
    };
  }, [escalaEspecialAtivo, escalaEspecialTipo, escalaEspecialOutrosDescricao, escalaEspecialEquipes]);

  const escalaEspecialSinopsePreview = useMemo(
    () => formatEscalaEspecialSinopseText(currentEscalaEspecialPayload),
    [currentEscalaEspecialPayload]
  );

  // Busca exclusivamente por Nome ou MASP em todos os usuários do sistema (Escala Especial)
  const filterSystemUsersByNameOrMasp = (query: string, excludeIds?: Set<string>): User[] => {
    const raw = query.trim();
    if (raw.length < 2) return [];
    const normQ = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const digitsQ = raw.replace(/\D/g, '');
    return allUsersList
      .filter((u) => {
        if (excludeIds && excludeIds.has(u.id)) return false;
        const normName = String(u.name || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        const rawMasp = String(u.masp || '').toLowerCase();
        const digitsMasp = String(u.masp || '').replace(/\D/g, '');
        if (normName.includes(normQ)) return true;
        if (rawMasp.includes(normQ)) return true;
        if (digitsQ.length >= 2 && digitsMasp.includes(digitsQ)) return true;
        return false;
      })
      .slice(0, 15);
  };

  const specialSearchResults = useMemo(() => {
    if (!specialSearchInput.trim() || specialSearchInput.includes(',') || specialSearchInput.includes(';')) {
      return [];
    }
    const stagedIds = new Set<string>(specialStagedUsers.map((u) => u.userId));
    return filterSystemUsersByNameOrMasp(specialSearchInput, stagedIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specialSearchInput, allUsersList, specialStagedUsers]);

  const replacingSpecialResults = useMemo(() => {
    if (!replacingSpecialUserId || !replacingSpecialQuery.trim()) return [];
    const otherIds = new Set<string>(
      specialStagedUsers.filter((u) => u.userId !== replacingSpecialUserId).map((u) => u.userId)
    );
    return filterSystemUsersByNameOrMasp(replacingSpecialQuery, otherIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replacingSpecialUserId, replacingSpecialQuery, allUsersList, specialStagedUsers]);

  const toEspecialIntegrante = (u: User): RelatorioPlantaoEscalaEspecialIntegrante => ({
    userId: u.id,
    name: u.name,
    masp: u.masp || '',
    cargo: u.cargo || ''
  });

  const handleAddSingleSpecialUser = (u: User) => {
    setSpecialTeamError('');
    setSpecialStagedUsers((prev) => {
      if (prev.some((m) => m.userId === u.id)) return prev;
      return sortEscalaEspecialIntegrantes([...prev, toEspecialIntegrante(u)]);
    });
    setSpecialSearchInput('');
  };

  const handleImportSpecialMasps = () => {
    setSpecialTeamError('');
    const raw = specialSearchInput.trim();
    if (!raw) return;
    const tokens = raw
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const matched: RelatorioPlantaoEscalaEspecialIntegrante[] = [];
    const notFound: string[] = [];
    const existingIds = new Set(specialStagedUsers.map((u) => u.userId));

    for (const token of tokens) {
      const digits = token.replace(/\D/g, '');
      const tokenNorm = token
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

      let found: User | undefined;
      if (digits.length >= 3) {
        found = allUsersList.find((u) => String(u.masp || '').replace(/\D/g, '') === digits);
        if (!found) {
          found = allUsersList.find((u) => {
            const d = String(u.masp || '').replace(/\D/g, '');
            return d && (d.endsWith(digits) || digits.endsWith(d));
          });
        }
      }
      if (!found && tokenNorm.length >= 3 && !/^\d[\d.\-\s]*$/.test(token)) {
        found = allUsersList.find(
          (u) =>
            String(u.name || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase() === tokenNorm
        );
      }

      if (found) {
        if (!existingIds.has(found.id)) {
          existingIds.add(found.id);
          matched.push(toEspecialIntegrante(found));
        }
      } else {
        notFound.push(token);
      }
    }

    if (matched.length > 0) {
      setSpecialStagedUsers((prev) => sortEscalaEspecialIntegrantes([...prev, ...matched]));
    }
    setSpecialNotFoundMasps(notFound);
    if (matched.length > 0 && notFound.length === 0) {
      setSpecialSearchInput('');
    } else if (matched.length === 0 && notFound.length > 0) {
      setSpecialTeamError(`Nenhum usuário localizado para: ${notFound.join(', ')}.`);
    }
  };

  const handleReplaceSpecialUser = (oldUserId: string, newUser: User) => {
    setSpecialStagedUsers((prev) =>
      sortEscalaEspecialIntegrantes(
        prev.map((m) => (m.userId === oldUserId ? toEspecialIntegrante(newUser) : m))
      )
    );
    setReplacingSpecialUserId(null);
    setReplacingSpecialQuery('');
  };

  const handleConfirmSaveSpecialTeam = () => {
    setSpecialTeamError('');
    const teamName = specialTeamNameInput.trim();
    if (escalaEspecialTipo === 'OUTROS' && !escalaEspecialOutrosDescricao.trim()) {
      setSpecialTeamError('Informe a descrição de "Outros" para a Escala Especial.');
      return;
    }
    if (!teamName) {
      setSpecialTeamError('Informe o nome da equipe para salvar na Escala Especial.');
      return;
    }
    if (specialStagedUsers.length === 0) {
      setSpecialTeamError('Selecione ao menos um policial antes de salvar a equipe.');
      return;
    }
    const sortedIntegrantes = sortEscalaEspecialIntegrantes(specialStagedUsers);
    if (editingSpecialTeamId) {
      setEscalaEspecialEquipes((prev) =>
        prev.map((eq) =>
          eq.id === editingSpecialTeamId
            ? { ...eq, nomeEquipe: teamName, integrantes: sortedIntegrantes }
            : eq
        )
      );
    } else {
      setEscalaEspecialEquipes((prev) => [
        ...prev,
        {
          id: `esp-eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          nomeEquipe: teamName,
          integrantes: sortedIntegrantes
        }
      ]);
    }
    setSpecialStagedUsers([]);
    setSpecialTeamNameInput('');
    setSpecialNotFoundMasps([]);
    setSpecialSearchInput('');
    setEditingSpecialTeamId(null);
    setReplacingSpecialUserId(null);
    setReplacingSpecialQuery('');
  };

  const handleEditSavedSpecialTeam = (eq: RelatorioPlantaoEscalaEspecialEquipe) => {
    setEditingSpecialTeamId(eq.id);
    setSpecialTeamNameInput(eq.nomeEquipe);
    setSpecialStagedUsers(sortEscalaEspecialIntegrantes(eq.integrantes || []));
    setSpecialNotFoundMasps([]);
    setSpecialTeamError('');
    setReplacingSpecialUserId(null);
    setReplacingSpecialQuery('');
  };

  const handleRemoveSavedSpecialTeam = (teamId: string) => {
    setEscalaEspecialEquipes((prev) => prev.filter((eq) => eq.id !== teamId));
    if (editingSpecialTeamId === teamId) {
      setEditingSpecialTeamId(null);
      setSpecialTeamNameInput('');
      setSpecialStagedUsers([]);
    }
  };

  const patrimonialSinopsePreview = useMemo(() => {
    if (!isPatrimonialUnit) return '';
    return buildPatrimonialSinopseText({
      teveAlteracao: patrimonialTeveAlteracao,
      alteracaoTexto: patrimonialAlteracaoTexto,
      viaturas: patrimonialViaturasPayload,
      isBinomioOuEquipeMultipla,
      escalaEspecial: currentEscalaEspecialPayload
    });
  }, [
    isPatrimonialUnit,
    patrimonialTeveAlteracao,
    patrimonialAlteracaoTexto,
    patrimonialViaturasPayload,
    isBinomioOuEquipeMultipla,
    currentEscalaEspecialPayload
  ]);

  // Reference reports for "Repetir Relatório" (Patrimonial units only)
  const repeatReportCandidates = useMemo(() => {
    const sortedAll = [...relatoriosList]
      .filter((r) => !editingReportId || r.id !== editingReportId)
      .sort((a, b) => {
        const ka = `${a.dataPlantao}-${a.turno === 'NOTURNO' ? '1' : '0'}`;
        const kb = `${b.dataPlantao}-${b.turno === 'NOTURNO' ? '1' : '0'}`;
        if (ka !== kb) return kb.localeCompare(ka);
        return b.numeroSequencial - a.numeroSequencial;
      });
    const highlighted = previousShiftReport || sortedAll[0] || null;
    const sameTeam = sortedAll.filter((r) => {
      if (highlighted && r.id === highlighted.id) return false;
      const matchEqId = Boolean(equipeId && r.equipeId && r.equipeId === equipeId);
      const matchEqName = Boolean(
        equipeNome.trim() && r.equipeNome.trim().toLowerCase() === equipeNome.trim().toLowerCase()
      );
      const matchMember = (r.integrantes || []).some(
        (m) => m.userId === currentUser.id || m.substitutoUserId === currentUser.id
      );
      return matchEqId || matchEqName || matchMember;
    });
    const others = sortedAll.filter(
      (r) => (!highlighted || r.id !== highlighted.id) && !sameTeam.some((t) => t.id === r.id)
    );
    return { highlighted, sameTeam, others };
  }, [relatoriosList, editingReportId, previousShiftReport, equipeId, equipeNome, currentUser.id]);

  const handleApplyRepeatReport = (refRep: RelatorioPlantaoRecord) => {
    if (requiresCienteBeforeNew) {
      setFeedbackError('Registre o ciente no relatório da equipe anterior antes de repetir um relatório.');
      return;
    }
    if (!equipeNome.trim()) {
      setEquipeId(refRep.equipeId || '');
      setEquipeNome(refRep.equipeNome || '');
      setEquipeAbreviacao(refRep.equipeAbreviacao || '');
    }
    if (isPatrimonialUnit) {
      setTopicos([]);
      setSinopseModo('UNICA');
      const parsedAlt = extractPatrimonialAlteracaoFromReport(refRep);
      setPatrimonialTeveAlteracao(parsedAlt.teveAlteracao);
      setPatrimonialAlteracaoTexto(parsedAlt.alteracaoTexto);
    } else {
      setTopicos(Array.isArray(refRep.topicos) ? [...refRep.topicos] : []);
      setSinopseModo(refRep.sinopseModo === 'POR_TOPICO' ? 'POR_TOPICO' : 'UNICA');
      setSinopseGeral(refRep.sinopseGeral || '');
      setSinopsesPorTopico(refRep.sinopsesPorTopico ? { ...refRep.sinopsesPorTopico } : {});
    }
    setImagensSinopse(Array.isArray(refRep.imagensSinopse) ? [...refRep.imagensSinopse] : []);
    syncGuardaViaturasFromItems(refRep.viaturas || [], activeUnitButton?.id);
    setShowRepeatModal(false);
    setFeedbackError('');
    setFeedbackSuccess(
      `Dados importados do relatório de referência ${refRep.comunicacaoNumero}. Revise e faça as alterações necessárias antes de salvar (a numeração sequencial deste novo plantão é mantida automaticamente).`
    );
  };

  const availableTopicTitles = useMemo<string[]>(() => {
    const base =
      unitTopicos.length > 0
        ? unitTopicos.map((t) => t.titulo)
        : [...TOPICOS_RELATORIO_PLANTAO];
    // Preserve any historical topic already checked on an older report
    for (const selected of topicos) {
      if (!base.includes(selected)) base.push(selected);
    }
    return base;
  }, [unitTopicos, topicos]);

  const unitUsersList = useMemo(() => {
    if (!activeUnitButton?.id) return allUsersList;
    return allUsersList.filter((u) => u.unitId === activeUnitButton.id);
  }, [allUsersList, activeUnitButton?.id]);

  const isEditingLocked = Boolean(editingReportMeta?.isLocked);
  const canSubmitForm =
    !savingReport &&
    !isEditingLocked &&
    !requiresCienteBeforeNew &&
    (Boolean(editingReportId) ||
      importOrigem !== 'MANUAL' ||
      isGeral ||
      !shiftTimingInfo?.isExpiredForNew);

  const handleDarCienteAnterior = async (rep: RelatorioPlantaoRecord) => {
    setFeedbackError('');
    setFeedbackSuccess('');
    setAcknowledgingCienteId(rep.id);
    try {
      const res = await storage.darCienteRelatorioPlantao(rep.id, equipeNome || undefined);
      if (!res.success && !res.data) {
        setFeedbackError(res.error || 'Erro ao registrar ciente no relatório anterior.');
        return;
      }
      if (res.data) {
        setRelatoriosList((prev) => prev.map((item) => (item.id === res.data!.id ? res.data! : item)));
        if (viewingReport?.id === res.data.id) {
          setViewingReport(res.data);
        }
      }
      setFeedbackSuccess(
        `Ciente registrado em ${rep.comunicacaoNumero}. Você já pode iniciar o relatório do plantão atual.`
      );
    } finally {
      setAcknowledgingCienteId(null);
    }
  };

  const handleAddUnitTopic = async () => {
    if (!activeUnitButton?.id) return;
    const clean = newTopicTitle.trim();
    if (!clean) return;
    setTopicActionBusy(true);
    setFeedbackError('');
    try {
      const res = await storage.addRelatorioPlantaoTopico({
        unitId: activeUnitButton.id,
        titulo: clean
      });
      if (!res.success || !res.data) {
        setFeedbackError(res.error || 'Erro ao inserir tópico.');
        return;
      }
      setUnitTopicos((prev) => [...prev, res.data!]);
      setNewTopicTitle('');
    } finally {
      setTopicActionBusy(false);
    }
  };

  const handleUpdateUnitTopic = async (topicItem: RelatorioPlantaoTopicoItem) => {
    const clean = editingTopicTitle.trim();
    if (!clean) return;
    setTopicActionBusy(true);
    setFeedbackError('');
    try {
      const res = await storage.updateRelatorioPlantaoTopico(topicItem.id, clean);
      if (!res.success || !res.data) {
        setFeedbackError(res.error || 'Erro ao alterar tópico.');
        return;
      }
      const oldTitle = topicItem.titulo;
      const newTitle = res.data.titulo;
      setUnitTopicos((prev) => prev.map((t) => (t.id === topicItem.id ? res.data! : t)));
      if (oldTitle !== newTitle) {
        setTopicos((prev) => prev.map((t) => (t === oldTitle ? newTitle : t)));
        setSinopsesPorTopico((prev) => {
          if (!(oldTitle in prev)) return prev;
          const copy = { ...prev };
          copy[newTitle] = copy[oldTitle];
          delete copy[oldTitle];
          return copy;
        });
      }
      setEditingTopicId(null);
      setEditingTopicTitle('');
    } finally {
      setTopicActionBusy(false);
    }
  };

  const handleDeleteUnitTopic = async (topicItem: RelatorioPlantaoTopicoItem) => {
    setTopicActionBusy(true);
    setFeedbackError('');
    try {
      const res = await storage.deleteRelatorioPlantaoTopico(topicItem.id);
      if (!res.success) {
        setFeedbackError(res.error || 'Erro ao excluir tópico.');
        return;
      }
      setUnitTopicos((prev) => prev.filter((t) => t.id !== topicItem.id));
      setTopicos((prev) => prev.filter((t) => t !== topicItem.titulo));
    } finally {
      setTopicActionBusy(false);
    }
  };

  const handleLoadImportedShiftIntoForm = (
    shift: ParsedRelatorioPlantaoShift,
    origem: 'IMPORTACAO' | 'TRANSCRICAO'
  ) => {
    setSkipAutoResolveOnce(true);
    setEditingReportId(null);
    setEditingReportMeta(null);
    setImportOrigem(origem);
    setImportAvisos(shift.avisosDuvidosos || []);
    setImportedNumeroSequencial(shift.importedNumeroSequencial ?? null);
    setImportedAno(shift.importedAno ?? null);
    setDataPlantao(shift.dataPlantao);
    setTurno(shift.turno);
    setHoraInicio(shift.horaInicio);
    setHoraFim(shift.horaFim);
    setEquipeId(shift.equipeId || '');
    setEquipeNome(shift.equipeNome);
    setEquipeAbreviacao(shift.equipeAbreviacao || '');
    setTeveAlteracaoEquipe(shift.teveAlteracaoEquipe);
    setIntegrantes(shift.integrantes);
    const mergedViaturas = buildDefaultViaturasList(shift.viaturas || []);
    setViaturas(mergedViaturas);
    setViaturasEmpregadasOuAlteracoes(
      Boolean(
        shift.viaturasEmpregadasOuAlteracoes ??
          mergedViaturas.some((v) => Boolean(v.empregada) || Boolean(v.teveAlteracao))
      )
    );
    setTopicos(shift.topicos);
    setSinopseModo(shift.sinopseModo);
    setSinopseGeral(shift.sinopseGeral);
    setSinopsesPorTopico(shift.sinopsesPorTopico || {});
    setImagensSinopse(Array.isArray(shift.imagensSinopse) ? shift.imagensSinopse : []);
    setActiveSubTab('RELATAR');
    setFeedbackSuccess(
      'Dados extraídos carregados no formulário! Revise os dados e confirme para salvar ou encerrar (exclusão permitida em até 2h e edição até 24h após o término do plantão).'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddSinopseImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFeedbackError('');
    const { images, errors } = await readImageFilesToRelatorioPlantaoImagens(files, imagensSinopse.length);
    if (images.length > 0) {
      setImagensSinopse((prev) => [...prev, ...images].slice(0, MAX_RELATORIO_PLANTAO_IMAGES));
    }
    if (errors.length > 0) {
      setFeedbackError(errors[0]);
    }
    if (sinopseImageInputRef.current) sinopseImageInputRef.current.value = '';
  };

  const handlePasteSinopseImage = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (isEditingLocked) return;
    const cd = e.clipboardData;
    if (!cd) return;
    const imgFiles: File[] = [];
    for (let i = 0; i < cd.items.length; i++) {
      const item = cd.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imgFiles.push(f);
      }
    }
    if (imgFiles.length > 0) {
      const { images, errors } = await readImageFilesToRelatorioPlantaoImagens(imgFiles, imagensSinopse.length);
      if (images.length > 0) {
        setImagensSinopse((prev) => [...prev, ...images].slice(0, MAX_RELATORIO_PLANTAO_IMAGES));
      }
      if (errors.length > 0) setFeedbackError(errors[0]);
    }
    const html = cd.getData('text/html');
    if (html && html.includes('<img')) {
      const htmlImgs = extractImagesFromPastedHtml(html);
      if (htmlImgs.length > 0) {
        setImagensSinopse((prev) => [...prev, ...htmlImgs].slice(0, MAX_RELATORIO_PLANTAO_IMAGES));
      }
    }
  };

  const handleConfirmDeleteReport = async () => {
    if (!reportPendingDelete || !canDeleteReport(reportPendingDelete)) return;
    setDeletingReport(true);
    setFeedbackError('');
    setFeedbackSuccess('');
    try {
      const res = await storage.deleteRelatorioPlantao(reportPendingDelete.id);
      if (!res.success) {
        setFeedbackError(res.error || 'Erro ao excluir relatório de plantão.');
        return;
      }
      const deletedNum = reportPendingDelete.comunicacaoNumero;
      if (viewingReport?.id === reportPendingDelete.id) {
        setViewingReport(null);
      }
      if (editingReportId === reportPendingDelete.id) {
        setEditingReportId(null);
        setEditingReportMeta(null);
      }
      setReportPendingDelete(null);
      setFeedbackSuccess(`Relatório ${deletedNum} excluído permanentemente.`);
      if (activeUnitButton?.id) {
        await loadUnitWorkspace(activeUnitButton.id, historyYear);
      }
      if (onRefresh) onRefresh();
    } finally {
      setDeletingReport(false);
    }
  };

  const handleUpdateIntegrante = (
    idx: number,
    patch: Partial<RelatorioPlantaoIntegrante>
  ) => {
    setIntegrantes((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        if (patch.status === 'FERIAS' && patch.observacao === undefined) {
          const currentObs = String(item.observacao || '').trim();
          if (!currentObs || !currentObs.toLowerCase().includes('período')) {
            merged.observacao =
              formatFeriasPeriodoForUser(item.userId, dataPlantao, feriasList) ||
              currentObs ||
              'Férias — Período: ';
          }
        }
        return merged;
      })
    );
  };

  const handleSubstituteIntegranteWithUser = (idx: number, subUser: User | null) => {
    if (subUser) {
      setTeveAlteracaoEquipe(true);
      handleUpdateIntegrante(idx, {
        status: 'SUBSTITUIDO',
        substitutoUserId: subUser.id,
        substitutoUserName: subUser.name,
        substitutoUserMasp: subUser.masp || null
      });
    } else {
      handleUpdateIntegrante(idx, {
        status: 'PRESENTE',
        substitutoUserId: null,
        substitutoUserName: null,
        substitutoUserMasp: null
      });
    }
  };

  const handleConfirmAutoSubstituteCurrentUser = (idx: number) => {
    handleSubstituteIntegranteWithUser(idx, currentUser);
    setDismissedAutoSubPromptKey(autoSubPromptShiftKey);
  };

  const handleAddExtraMember = () => {
    if (!extraMemberSelectId) return;
    if (integrantes.some((m) => m.userId === extraMemberSelectId)) {
      setExtraMemberSelectId('');
      return;
    }
    const u = allUsersById.get(extraMemberSelectId);
    if (!u) return;
    const activeFeriasInfo = getActiveFeriasForUserOnDate(u.id, dataPlantao, feriasList);
    setIntegrantes((prev) => [
      ...prev,
      {
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        ocupacaoEstrategica: u.ocupacaoEstrategica || null,
        isChefeOriginal: false,
        isSegundoChefeOriginal: false,
        isExtra: true,
        status: activeFeriasInfo ? 'FERIAS' : 'PRESENTE',
        observacao: activeFeriasInfo ? activeFeriasInfo.label : 'Incluído no plantão (permuta / reforço)',
        substitutoUserId: null,
        substitutoUserName: null,
        substitutoUserMasp: null,
        feriasTipo: activeFeriasInfo?.tipo || null,
        feriasPeriodo: activeFeriasInfo?.periodo || null
      }
    ]);
    setExtraMemberSelectId('');
  };

  // Equipes disponíveis para "Participação excepcional de outra equipe":
  // Exclusivamente equipes da unidade que o usuário pertence (somente Escala Especial permite usuários de todo o sistema)
  const availableApoioEquipes = useMemo(() => {
    const addedIds = new Set(equipesApoio.map((eq) => eq.equipeId).filter(Boolean));
    const targetUnitId =
      !isGeral && !isDeptScoped && currentUser.unitId
        ? currentUser.unitId
        : activeUnitButton?.id || currentUser.unitId || '';
    const sourceEquipes = targetUnitId
      ? allRegisteredEquipes.filter((eq) => eq.unitId === targetUnitId)
      : unitEquipes;
    const unitPool = sourceEquipes.filter(
      (eq) =>
        eq.id !== equipeId &&
        !addedIds.has(eq.id) &&
        (eq.tipoCadastro !== 'SETOR' || (eq.membros || []).length > 0)
    );
    return { unitPool };
  }, [
    unitEquipes,
    allRegisteredEquipes,
    equipeId,
    equipesApoio,
    isGeral,
    isDeptScoped,
    currentUser.unitId,
    activeUnitButton?.id
  ]);

  const handleAddApoioEquipe = () => {
    if (!apoioEquipeSelectId) return;
    const eq = availableApoioEquipes.unitPool.find((e) => e.id === apoioEquipeSelectId);
    if (!eq) return;
    if (equipesApoio.some((a) => a.equipeId === eq.id)) {
      setApoioEquipeSelectId('');
      return;
    }
    const members: RelatorioPlantaoIntegrante[] = (eq.membros || [])
      .map((m) => {
        const u = allUsersById.get(m.userId);
        const activeFeriasInfo = getActiveFeriasForUserOnDate(m.userId, dataPlantao, feriasList);
        return {
          userId: m.userId,
          name: m.userName || u?.name || 'Policial',
          scaleDisplayName: scaleDisplayNamesByUserId[m.userId] || null,
          masp: m.userMasp || u?.masp || '',
          cargo: m.userCargo || u?.cargo || '',
          ocupacaoEstrategica: u?.ocupacaoEstrategica || null,
          isChefeOriginal:
            Boolean(eq.chefeEquipeId && eq.chefeEquipeId === m.userId) ||
            u?.ocupacaoEstrategica === 'Chefe de Equipe',
          isSegundoChefeOriginal:
            Boolean(eq.segundoChefeEquipeId && eq.segundoChefeEquipeId === m.userId) ||
            u?.ocupacaoEstrategica === '2º Chefe de Equipe',
          status: (activeFeriasInfo ? 'FERIAS' : 'PRESENTE') as RelatorioPlantaoIntegranteStatus,
          observacao: activeFeriasInfo ? activeFeriasInfo.label : '',
          substitutoUserId: null,
          substitutoUserName: null,
          substitutoUserMasp: null,
          feriasTipo: activeFeriasInfo?.tipo || null,
          feriasPeriodo: activeFeriasInfo?.periodo || null
        };
      })
      .sort((a, b) =>
        compareTeamUsersByHierarchyAndMasp(
          { id: a.userId, name: a.name, masp: a.masp, ocupacaoEstrategica: a.ocupacaoEstrategica as any },
          { id: b.userId, name: b.name, masp: b.masp, ocupacaoEstrategica: b.ocupacaoEstrategica as any },
          { equipe: eq, unit: selectedUnitObj, department: selectedDeptObj }
        )
      );

    const newApoioId = `apoio-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const newEntry: RelatorioPlantaoEquipeApoio = {
      id: newApoioId,
      equipeId: eq.id,
      equipeNome: getEquipeCitationName(eq),
      equipeAbreviacao: eq.abreviacao || undefined,
      integrantes: members
    };
    setEquipesApoio((prev) => [...prev, newEntry]);
    setExpandedApoioIds((prev) => ({ ...prev, [newApoioId]: false }));
    setApoioEquipeSelectId('');
  };

  const handleRemoveApoioEquipe = (apoioId: string) => {
    setEquipesApoio((prev) => prev.filter((eq) => eq.id !== apoioId));
    setExpandedApoioIds((prev) => {
      const next = { ...prev };
      delete next[apoioId];
      return next;
    });
  };

  const handleUpdateApoioIntegrante = (
    apoioId: string,
    memberIdx: number,
    patch: Partial<RelatorioPlantaoIntegrante>
  ) => {
    setEquipesApoio((prev) =>
      prev.map((eq) => {
        if (eq.id !== apoioId) return eq;
        return {
          ...eq,
          integrantes: eq.integrantes.map((item, idx) => {
            if (idx !== memberIdx) return item;
            const merged: RelatorioPlantaoIntegrante = { ...item, ...patch };
            if (patch.status === 'FERIAS') {
              const activeFeriasInfo = getActiveFeriasForUserOnDate(item.userId, dataPlantao, feriasList);
              if (activeFeriasInfo) {
                merged.feriasTipo = activeFeriasInfo.tipo;
                merged.feriasPeriodo = activeFeriasInfo.periodo;
              }
              const currentObs = String(item.observacao || '').trim();
              if (!currentObs) {
                merged.observacao =
                  activeFeriasInfo?.label ||
                  formatFeriasPeriodoForUser(item.userId, dataPlantao, feriasList) ||
                  'Férias';
              }
            }
            return merged;
          })
        };
      })
    );
  };

  const handleRemoveApoioIntegrante = (apoioId: string, memberIdx: number) => {
    setEquipesApoio((prev) =>
      prev.map((eq) =>
        eq.id === apoioId
          ? { ...eq, integrantes: eq.integrantes.filter((_, i) => i !== memberIdx) }
          : eq
      )
    );
  };

  const handleAddExtraApoioMember = (apoioId: string) => {
    const selectedUserId = apoioExtraMemberByTeamId[apoioId] || '';
    if (!selectedUserId) return;
    const u = allUsersById.get(selectedUserId);
    if (!u) return;
    const activeFeriasInfo = getActiveFeriasForUserOnDate(u.id, dataPlantao, feriasList);
    setEquipesApoio((prev) =>
      prev.map((eq) => {
        if (eq.id !== apoioId) return eq;
        if (eq.integrantes.some((m) => m.userId === u.id)) return eq;
        return {
          ...eq,
          integrantes: [
            ...eq.integrantes,
            {
              userId: u.id,
              name: u.name,
              scaleDisplayName: scaleDisplayNamesByUserId[u.id] || null,
              masp: u.masp || '',
              cargo: u.cargo || '',
              ocupacaoEstrategica: u.ocupacaoEstrategica || null,
              isChefeOriginal: false,
              isSegundoChefeOriginal: false,
              isExtra: true,
              status: activeFeriasInfo ? 'FERIAS' : 'PRESENTE',
              observacao: activeFeriasInfo ? activeFeriasInfo.label : 'Incluído no apoio',
              substitutoUserId: null,
              substitutoUserName: null,
              substitutoUserMasp: null,
              feriasTipo: activeFeriasInfo?.tipo || null,
              feriasPeriodo: activeFeriasInfo?.periodo || null
            }
          ]
        };
      })
    );
    setApoioExtraMemberByTeamId((prev) => ({ ...prev, [apoioId]: '' }));
  };

  const handleToggleTopico = (topic: string) => {
    setTopicos((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handleSaveConfigStartNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUnitButton?.id) return;
    setFeedbackError('');
    setFeedbackSuccess('');
    const parsed = Number.parseInt(startNumberInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setFeedbackError('Informe um número inicial válido (maior ou igual a 1).');
      return;
    }
    setSavingConfig(true);
    try {
      const res = await storage.saveRelatorioPlantaoConfig({
        unitId: activeUnitButton.id,
        ano: historyYear,
        numeroInicial: parsed
      });
      if (!res.success) {
        setFeedbackError(res.error || 'Erro ao salvar início da contagem.');
        return;
      }
      setFeedbackSuccess(
        `Início da contagem para ${historyYear} configurado para nº ${String(parsed).padStart(2, '0')}/${historyYear}.`
      );
      await loadUnitWorkspace(activeUnitButton.id, historyYear);
      const prev = await storage.previewRelatorioPlantaoNumero({
        unitId: activeUnitButton.id,
        dataPlantao,
        turno
      });
      if (prev) setNumeroPreview(prev);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveReport = async (encerrarAgora: boolean) => {
    if (!activeUnitButton?.id) return;
    setFeedbackError('');
    setFeedbackSuccess('');

    if (!equipeNome.trim()) {
      setFeedbackError('Informe o nome da equipe de plantão antes de salvar.');
      return;
    }

    const invalidSub = integrantes.find(
      (m) => m.status === 'SUBSTITUIDO' && !m.substitutoUserId
    );
    if (invalidSub) {
      setFeedbackError(
        `Selecione o policial substituto para ${invalidSub.name} ou altere a situação.`
      );
      return;
    }

    if (participacaoExcepcionalEquipe) {
      for (const eqApoio of equipesApoio) {
        const invalidApoioSub = (eqApoio.integrantes || []).find(
          (m) => m.status === 'SUBSTITUIDO' && !m.substitutoUserId
        );
        if (invalidApoioSub) {
          setFeedbackError(
            `Na equipe de apoio ${eqApoio.equipeNome}, selecione o policial substituto para ${invalidApoioSub.name} ou altere a situação.`
          );
          return;
        }
      }
    }

    const viaturasPayload: RelatorioPlantaoViaturaItem[] = isPatrimonialUnit
      ? patrimonialViaturasPayload
      : viaturasEmpregadasOuAlteracoes
      ? viaturas.filter((v) => Boolean(v.empregada) || Boolean(v.teveAlteracao))
      : [];

    if (!isPatrimonialUnit && viaturasEmpregadasOuAlteracoes && viaturasPayload.length === 0) {
      setFeedbackError(
        'Selecione ao menos uma viatura empregada ou com alteração (caracterizada ou descaracterizada), ou marque "Não" em Empregada ou alterações.'
      );
      return;
    }

    const invalidViatura = viaturasPayload.find(
      (v) => v.teveAlteracao && !v.alteracaoDescricao.trim()
    );
    if (invalidViatura) {
      setFeedbackError(
        `Descreva a alteração registrada para a viatura ${invalidViatura.placa || invalidViatura.descricao} (até 200 caracteres).`
      );
      return;
    }

    if (escalaEspecialAtivo && escalaEspecialTipo === 'OUTROS' && !escalaEspecialOutrosDescricao.trim()) {
      setFeedbackError('Informe a descrição de "Outros" na seção de Escala Especial.');
      return;
    }

    if (isPatrimonialUnit) {
      if (patrimonialTeveAlteracao && !patrimonialAlteracaoTexto.trim()) {
        setFeedbackError('Descreva a alteração ocorrida no plantão (até 600 caracteres).');
        return;
      }
    } else if (encerrarAgora) {
      const hasAnySynopsis =
        sinopseModo === 'UNICA'
          ? Boolean(sinopseGeral.trim()) || imagensSinopse.length > 0 || Boolean(escalaEspecialSinopsePreview)
          : topicos.some((t) => Boolean((sinopsesPorTopico[t] || '').trim())) ||
            Boolean(sinopseGeral.trim()) ||
            imagensSinopse.length > 0 ||
            Boolean(escalaEspecialSinopsePreview);
      if (!hasAnySynopsis) {
        setFeedbackError(
          'Preencha a sinopse do plantão (ou relate que o plantão transcorreu sem alterações) antes de encerrar o relatório.'
        );
        return;
      }
    }

    if (!editingReportId) {
      const existingSameSlot = relatoriosList.find(
        (r) =>
          r.dataPlantao === dataPlantao &&
          (r.turno === turno || (r.horaInicio === horaInicio && r.horaFim === horaFim))
      );
      if (existingSameSlot) {
        const dupHora = `${existingSameSlot.horaInicio || horaInicio} às ${existingSameSlot.horaFim || horaFim}`;
        setFeedbackError(
          `Já possui relatório para o dia ${formatDateBr(dataPlantao)} no horário ${dupHora} (${existingSameSlot.comunicacaoNumero}). Não é permitido cadastrar dois relatórios para o mesmo dia e hora — caso necessário, realize a alteração no relatório já existente.`
        );
        return;
      }
    }

    const enrichIntegranteWithFerias = (m: RelatorioPlantaoIntegrante): RelatorioPlantaoIntegrante => {
      const liveFerias = getActiveFeriasForUserOnDate(m.userId, dataPlantao, feriasList);
      if (!liveFerias) return m;
      return {
        ...m,
        feriasTipo: liveFerias.tipo,
        feriasPeriodo: liveFerias.periodo
      };
    };

    const enrichedIntegrantes = integrantes.map(enrichIntegranteWithFerias);
    const enrichedEquipesApoio: RelatorioPlantaoEquipeApoio[] = participacaoExcepcionalEquipe
      ? equipesApoio.map((eq) => ({
          ...eq,
          integrantes: (eq.integrantes || []).map(enrichIntegranteWithFerias)
        }))
      : [];

    const finalTopicos = isPatrimonialUnit ? [] : topicos;
    const finalSinopseModo: RelatorioPlantaoSinopseModo = isPatrimonialUnit ? 'UNICA' : sinopseModo;
    const finalSinopseGeral = isPatrimonialUnit
      ? buildPatrimonialSinopseText({
          teveAlteracao: patrimonialTeveAlteracao,
          alteracaoTexto: patrimonialAlteracaoTexto,
          viaturas: viaturasPayload,
          isBinomioOuEquipeMultipla,
          escalaEspecial: currentEscalaEspecialPayload
        })
      : mergeSinopseWithEscalaEspecial(
          sinopseGeral,
          currentEscalaEspecialPayload,
          editingReportMeta?.escalaEspecial || null
        );
    const finalSinopsesPorTopico: Record<string, string> = isPatrimonialUnit
      ? {
          [PATRIMONIAL_META_TEVE_ALT_KEY]: patrimonialTeveAlteracao ? 'SIM' : 'NAO',
          [PATRIMONIAL_META_ALT_TEXTO_KEY]: patrimonialTeveAlteracao
            ? patrimonialAlteracaoTexto.trim().slice(0, 600)
            : ''
        }
      : sinopsesPorTopico;

    setSavingReport(true);
    try {
      const commonPayload = {
        equipeId: equipeId || null,
        equipeNome: equipeNome.trim(),
        equipeAbreviacao: equipeAbreviacao.trim() || undefined,
        teveAlteracaoEquipe,
        chefeEfetivoId: actingChief.userId,
        chefeEfetivoNome: actingChief.name,
        chefeEfetivoMasp: actingChief.masp,
        chefeEfetivoMotivo: actingChief.motivo,
        integrantes: enrichedIntegrantes,
        participacaoExcepcionalEquipe,
        equipesApoio: enrichedEquipesApoio,
        escalaEspecial: currentEscalaEspecialPayload,
        viaturasEmpregadasOuAlteracoes: isPatrimonialUnit
          ? guardaViaturas
          : viaturasEmpregadasOuAlteracoes,
        viaturas: viaturasPayload,
        topicos: finalTopicos,
        sinopseModo: finalSinopseModo,
        sinopseGeral: finalSinopseGeral,
        sinopsesPorTopico: finalSinopsesPorTopico,
        imagensSinopse,
        encerrarAgora,
        avisosImportacao: []
      };

      const res = editingReportId
        ? await storage.updateRelatorioPlantao(editingReportId, commonPayload)
        : await storage.createRelatorioPlantao({
            unitId: activeUnitButton.id,
            dataPlantao,
            turno,
            horaInicio,
            horaFim,
            origemRegistro: importOrigem,
            importedNumeroSequencial:
              importOrigem !== 'MANUAL' ? importedNumeroSequencial : null,
            importedAno: importOrigem !== 'MANUAL' ? importedAno : null,
            ...commonPayload
          });

      if (!res.success || !res.data) {
        setFeedbackError(res.error || 'Erro ao salvar relatório de plantão.');
        return;
      }

      setImportOrigem('MANUAL');
      setImportAvisos([]);
      setImportedNumeroSequencial(null);
      setImportedAno(null);
      populateFormFromReport(res.data);
      setFeedbackSuccess(
        encerrarAgora
          ? `Relatório ${res.data.comunicacaoNumero} encerrado com sucesso! Editável até 24h após o término do plantão (${formatDateTimeBr(res.data.editavelAte)}) e excluível em até 2 horas após a inserção.`
          : `Rascunho ${res.data.comunicacaoNumero} salvo com sucesso! Excluível em até 2 horas após a inserção e encerramento automático em ${formatDateTimeBr(res.data.autoEncerrarEm)}.`
      );
      await loadUnitWorkspace(activeUnitButton.id, historyYear);
      if (onRefresh) onRefresh();
    } finally {
      setSavingReport(false);
    }
  };

  // Filtered lists for "Meus Relatórios" and "Relatórios da Unidade"
  const myReports = useMemo(() => {
    const uid = currentUser.id;
    return relatoriosList.filter(
      (r) =>
        r.criadoPorId === uid ||
        r.chefeEfetivoId === uid ||
        (r.integrantes || []).some((m) => m.userId === uid || m.substitutoUserId === uid) ||
        (r.equipesApoio || []).some((eq) =>
          (eq.integrantes || []).some((m) => m.userId === uid || m.substitutoUserId === uid)
        )
    );
  }, [relatoriosList, currentUser.id]);

  // Combined timeline for "Relatórios da Unidade" (reports + reserved pending slots sorted by sequential number descending)
  const unitHistoryTimeline = useMemo(() => {
    type TimelineEntry =
      | { kind: 'REPORT'; seq: number; report: RelatorioPlantaoRecord }
      | { kind: 'RESERVA'; seq: number; reserva: RelatorioPlantaoReserva };

    const term = historySearch.trim().toLowerCase();
    const list: TimelineEntry[] = [];

    for (const r of relatoriosList) {
      if (term) {
        const hay = [
          r.comunicacaoNumero,
          r.equipeNome,
          r.chefeEfetivoNome || '',
          r.criadoPorNome,
          r.sinopseGeral,
          ...(r.topicos || []),
          ...Object.values(r.sinopsesPorTopico || {}),
          formatDateBr(r.dataPlantao)
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(term)) continue;
      }
      list.push({ kind: 'REPORT', seq: r.numeroSequencial, report: r });
    }

    for (const res of reservasList) {
      if (term) {
        const hay = [res.comunicacaoNumero, formatDateBr(res.dataPlantao), res.turno, 'reservado']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(term)) continue;
      }
      list.push({ kind: 'RESERVA', seq: res.numeroSequencial, reserva: res });
    }

    list.sort((a, b) => b.seq - a.seq);
    return list;
  }, [relatoriosList, reservasList, historySearch]);

  const handleOpenReportForEdit = (rep: RelatorioPlantaoRecord) => {
    populateFormFromReport(rep);
    setActiveSubTab('RELATAR');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenReservedSlotToFile = (res: RelatorioPlantaoReserva) => {
    setEditingReportId(null);
    setEditingReportMeta(null);
    setDataPlantao(res.dataPlantao);
    setTurno(res.turno);
    setActiveSubTab('RELATAR');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrintReport = (rep: RelatorioPlantaoRecord) => {
    const repUnit = allUnits.find((u) => u.id === rep.unitId);
    const repIsPatrimonial = Boolean(
      repUnit ? repUnit.possuiPlantao && repUnit.tipoPlantao === 'PATRIMONIAL' : isPatrimonialUnit
    );
    printRelatorioPlantao({
      relatorio: rep,
      unidadeNome: activeUnitDisplayName,
      departamentoNome: selectedDeptObj ? formatCoeLabelForReports(selectedDeptObj.name) : undefined,
      regionalNome: selectedRegionalObj ? formatCoeLabelForReports(selectedRegionalObj.name) : undefined,
      geradoPorNome: currentUser.name,
      isPatrimonial: repIsPatrimonial,
      scaleDisplayNamesByUserId,
      feriasList
    });
  };

  const renderStatusBadge = (rep: RelatorioPlantaoRecord) => {
    if (rep.status === 'RASCUNHO') {
      return (
        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase inline-flex items-center gap-1">
          <Clock className="w-3 h-3" />
          <span>Em Andamento (Rascunho)</span>
        </span>
      );
    }
    if (rep.isLocked) {
      return (
        <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase inline-flex items-center gap-1">
          <Lock className="w-3 h-3 text-slate-400" />
          <span>Encerrado • Definitivo</span>
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase inline-flex items-center gap-1">
        <CheckCircle2 className="w-3 h-3" />
        <span>Encerrado • Editável até {formatDateTimeBr(rep.editavelAte)}</span>
      </span>
    );
  };

  const renderReportCard = (rep: RelatorioPlantaoRecord) => {
    const vehicleAltsCount = (rep.viaturas || []).filter((v) => v.teveAlteracao).length;
    const feriasCount = (rep.integrantes || []).filter((m) => m.status === 'FERIAS').length;
    const subsCount = (rep.integrantes || []).filter((m) => m.status === 'SUBSTITUIDO').length;
    const ausentesCount = (rep.integrantes || []).filter(
      (m) => m.status === 'AUSENTE' || m.status === 'AFASTADO'
    ).length;

    return (
      <div
        key={rep.id}
        className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 space-y-3 transition"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black text-amber-400 tracking-tight">
                {rep.comunicacaoNumero}
              </span>
              {renderStatusBadge(rep)}
              {rep.cienteEm && (
                <div className="relative inline-block group">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenCientePopoverId((prev) => (prev === rep.id ? null : rep.id));
                    }}
                    className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                    aria-label="Ver quem deu ciente"
                  >
                    <ThumbsUp className="w-3 h-3 fill-emerald-400/30" />
                    <span>Ciente</span>
                  </button>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute left-0 top-full mt-1.5 z-40 w-64 rounded-xl bg-slate-950 border border-emerald-500/50 shadow-2xl p-3 text-[11px] text-slate-200 space-y-1 ${
                      openCientePopoverId === rep.id ? 'block' : 'hidden group-hover:block'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800">
                      <span className="font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                        <ThumbsUp className="w-3 h-3 fill-emerald-400/30" />
                        Ciente Registrado
                      </span>
                      {openCientePopoverId === rep.id && (
                        <button
                          type="button"
                          onClick={() => setOpenCientePopoverId(null)}
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-400">Usuário: </span>
                      <strong className="text-white">{rep.cientePorNome || 'Não informado'}</strong>
                    </div>
                    {rep.cientePorMasp && (
                      <div>
                        <span className="text-slate-400">MASP: </span>
                        <span className="font-mono text-slate-200">{formatMasp(rep.cientePorMasp)}</span>
                      </div>
                    )}
                    {rep.cienteEquipeNome && (
                      <div>
                        <span className="text-slate-400">Equipe: </span>
                        <span className="text-cyan-300 font-semibold">{rep.cienteEquipeNome}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400">Em: </span>
                      <span className="font-mono text-emerald-200">{formatDateTimeBr(rep.cienteEm)}</span>
                    </div>
                  </div>
                </div>
              )}
              {rep.status === 'RASCUNHO' && rep.autoEncerrarEm && (
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${
                    rep.origemRegistro === 'IMPORTACAO_LOTE' || rep.origemRegistro === 'TRANSCRICAO_LOTE'
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>
                    {rep.origemRegistro === 'IMPORTACAO_LOTE' || rep.origemRegistro === 'TRANSCRICAO_LOTE'
                      ? `Importado • Revisar até ${formatDateTimeBr(rep.autoEncerrarEm)}`
                      : `Auto-encerra em ${formatDateTimeBr(rep.autoEncerrarEm)}`}
                  </span>
                </span>
              )}
              {(rep.avisosImportacao || []).length > 0 && rep.status === 'RASCUNHO' && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold inline-flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{rep.avisosImportacao!.length} ponto(s) p/ revisar</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              <span className="font-mono font-bold text-cyan-300">
                DATA {formatDateBr(rep.dataPlantao)} • HORÁRIO: {rep.horaInicio} às {rep.horaFim}
              </span>
              <span>
                Equipe: <strong className="text-slate-100">{rep.equipeNome}</strong>
                {rep.equipeAbreviacao ? ` (${rep.equipeAbreviacao})` : ''}
              </span>
              {rep.chefeEfetivoNome && (
                <span>
                  Chefe: <strong className="text-emerald-300">{rep.chefeEfetivoNome}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewingReport(rep)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
              <span>Visualizar</span>
            </button>
            {!rep.isLocked && (
              <button
                type="button"
                onClick={() => handleOpenReportForEdit(rep)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-200 transition flex items-center gap-1.5"
              >
                <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                <span>{rep.status === 'RASCUNHO' ? 'Continuar' : 'Editar (24h)'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handlePrintReport(rep)}
              className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-bold text-cyan-200 transition flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5 text-cyan-400" />
              <span>Imprimir</span>
            </button>
            {canDeleteReport(rep) && (
              <button
                type="button"
                onClick={() => setReportPendingDelete(rep)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-200 transition flex items-center gap-1.5"
                title={
                  isGeral
                    ? 'Excluir relatório (perfil Geral)'
                    : 'Excluir relatório (disponível em até 2 horas após inserção)'
                }
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>{isGeral ? 'Excluir' : 'Excluir (2h)'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick indicators */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
            {(rep.integrantes || []).length} integrante(s)
          </span>
          {(rep.imagensSinopse || []).length > 0 && (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 font-semibold inline-flex items-center gap-1">
              <ImageIcon className="w-3 h-3" />
              {rep.imagensSinopse!.length} imagem(ns)
            </span>
          )}
          {feriasCount > 0 && (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 font-semibold">
              {feriasCount} em férias
            </span>
          )}
          {subsCount > 0 && (
            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-200 font-semibold">
              {subsCount} substituição(ões)
            </span>
          )}
          {ausentesCount > 0 && (
            <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200 font-semibold">
              {ausentesCount} ausência(s)
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded border font-semibold ${
              vehicleAltsCount > 0
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {vehicleAltsCount > 0
              ? `${vehicleAltsCount} viatura(s) com alteração`
              : `${(rep.viaturas || []).length} viatura(s) sem alteração`}
          </span>
        </div>

        {!isPatrimonialUnit && (rep.topicos || []).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {rep.topicos.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/35 text-blue-200 text-[10px] font-semibold"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
          <span>
            Relatado por <strong className="text-slate-300">{rep.criadoPorNome}</strong>
          </span>
          {rep.updatedAt && <span>Atualizado em {formatDateTimeBr(rep.updatedAt)}</span>}
        </div>
      </div>
    );
  };

  return (
    <div
      className="space-y-6"
      onClick={() => {
        if (openCientePopoverId) setOpenCientePopoverId(null);
      }}
    >
      {/* Cabeçalho + Seletor de Unidades (mesmo padrão visual do Módulo Operações) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-100 tracking-tight">
                Relatório de Plantão
              </h1>
              <p className="text-xs text-slate-400">
                Comunicações sequenciais de plantão por unidade, equipe escalada, viaturas, atendimentos e sinopse do turno.
              </p>
            </div>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2 flex items-center space-x-2.5 text-xs">
            <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <span className="block text-[10px] uppercase font-bold text-slate-400">
                Unidade Selecionada
              </span>
              <span className="font-bold text-emerald-300 truncate block">
                {activeUnitDisplayName}
              </span>
            </div>
          </div>
        </div>

        {/* Seletor de Unidades por Sigla na ordem configurada */}
        {unitButtons.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div className="flex items-center space-x-2">
                <Building className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Unidades ({unitButtons.length})
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Selecione a unidade para relatar ou consultar relatórios de plantão
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {unitButtons.map((btn) => {
                const isSelected = activeUnitButton?.id === btn.id;
                const formattedFullName = formatCoeLabelForReports(btn.name);
                const buttonSiglaLabel =
                  btn.sigla && btn.sigla.trim() ? btn.sigla.trim() : formattedFullName;
                const buttonTooltip =
                  btn.departmentName && btn.departmentName !== '-'
                    ? `${formattedFullName} — ${btn.departmentName}`
                    : formattedFullName;
                const showDeptCodeBadge =
                  isGeral &&
                  Boolean(btn.departmentCode && btn.departmentCode.trim()) &&
                  btn.departmentCode!.trim().toUpperCase() !== buttonSiglaLabel.toUpperCase();

                return (
                  <button
                    key={btn.id}
                    type="button"
                    title={buttonTooltip}
                    onClick={() => setActiveUnitId(btn.id)}
                    className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition flex items-center space-x-2 ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                        : btn.isCoc
                        ? 'bg-slate-950/90 text-amber-300 border-amber-500/40 hover:bg-amber-500/10 hover:border-amber-400'
                        : 'bg-slate-950/80 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-slate-100 hover:border-slate-500'
                    }`}
                  >
                    {btn.isCoc ? (
                      <Dog className="w-4 h-4 shrink-0" />
                    ) : (
                      <Building2 className="w-4 h-4 shrink-0" />
                    )}
                    <span>{buttonSiglaLabel}</span>
                    {btn.tipoPlantao && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          isSelected
                            ? 'bg-slate-950/20 text-slate-950'
                            : 'bg-cyan-500/20 border border-cyan-500/40 text-cyan-200'
                        }`}
                      >
                        {getTipoPlantaoLabel(btn.tipoPlantao)}
                      </span>
                    )}
                    {btn.isExternalTeamUnit && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          isSelected
                            ? 'bg-slate-950/20 text-slate-950'
                            : 'bg-sky-500/20 border border-sky-500/40 text-sky-300'
                        }`}
                      >
                        Externo
                      </span>
                    )}
                    {showDeptCodeBadge && (
                      <span
                        className={`text-[10px] font-medium ${
                          isSelected ? 'text-slate-900/80' : 'text-slate-500'
                        }`}
                      >
                        • {btn.departmentCode}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Sub-abas da Unidade: Relatar | Meus Relatórios | Relatórios da Unidade | Gerenciamento de Plantão */}
        {activeUnitButton && (
          <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('RELATAR')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                  activeSubTab === 'RELATAR'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Relatar</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('MEUS')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                  activeSubTab === 'MEUS'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>Meus Relatórios</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                    activeSubTab === 'MEUS'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {myReports.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('UNIDADE')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                  activeSubTab === 'UNIDADE'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <History className="w-4 h-4" />
                <span>Relatórios da Unidade</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                    activeSubTab === 'UNIDADE'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {relatoriosList.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('GERENCIAR')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                  activeSubTab === 'GERENCIAR'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                    : 'bg-slate-950 text-amber-200 border-amber-500/35 hover:border-amber-400 hover:bg-amber-500/10'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span>Gerenciamento de Plantão</span>
              </button>
            </div>

            {activeSubTab !== 'GERENCIAR' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalMode('IMPORTAR')}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-200 text-xs font-bold transition flex items-center gap-1.5"
                >
                  <FileUp className="w-4 h-4 text-amber-400" />
                  <span>Importar Documento</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalMode('TRANSCREVER')}
                  className="px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/45 text-indigo-200 text-xs font-bold transition flex items-center gap-1.5"
                >
                  <ClipboardPaste className="w-4 h-4 text-indigo-300" />
                  <span>Transcrever Documento</span>
                </button>
                <button
                  type="button"
                  onClick={() => loadUnitWorkspace(activeUnitButton.id, historyYear)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
                  title="Atualizar dados da unidade"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingUnitData ? 'animate-spin' : ''}`} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Feedback alerts */}
      {feedbackError && (
        <div className="bg-rose-500/15 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{feedbackError}</span>
          </div>
          <button type="button" onClick={() => setFeedbackError('')} className="text-rose-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {feedbackSuccess && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackSuccess}</span>
          </div>
          <button type="button" onClick={() => setFeedbackSuccess('')} className="text-emerald-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!activeUnitButton ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <div className="text-sm font-bold text-slate-200">
            Nenhuma unidade com plantão disponível
          </div>
          <p className="text-xs text-slate-400 max-w-xl mx-auto">
            {isGeral
              ? 'Acesse Departamentos e Unidades para configurar quais unidades possuem plantão (Patrimonial ou Operacional).'
              : 'Suas unidades vinculadas não possuem plantão configurado (Patrimonial ou Operacional).'}
          </p>
        </div>
      ) : activeSubTab === 'GERENCIAR' ? (
        <GerenciaPlantoesPanel
          currentUser={currentUser}
          units={plantaoUnitsForPanel}
          departments={allDepartments}
          allEquipesUnidade={storage.getEquipesUnidade()}
          allUsersById={allUsersById}
          initialUnitId={activeUnitButton.id}
          canManage={canManagePlantao}
          onBack={() => {
            setActiveSubTab('RELATAR');
            loadUnitWorkspace(activeUnitButton.id, historyYear);
          }}
        />
      ) : activeSubTab === 'RELATAR' ? (
        <div className="space-y-5">
          {/* Configuração de Início da Contagem (somente Operacional e quando histórico do ano estiver vazio) */}
          {!isPatrimonialUnit && unitConfig && !unitConfig.hasReports && !editingReportId && (
            <form
              onSubmit={handleSaveConfigStartNumber}
              className="bg-blue-950/40 border border-blue-500/40 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <Settings className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-cyan-200">
                    Histórico de {unitConfig.ano} vazio — Configurar Início da Contagem (Opcional)
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Por padrão o primeiro relatório do ano inicia no nº 01/{unitConfig.ano}. Caso deseje iniciar em outro número sequencial, informe abaixo antes de registrar o primeiro plantão.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="text-[11px] text-slate-300 font-semibold">Iniciar no nº:</label>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  value={startNumberInput}
                  onChange={(e) => setStartNumberInput(e.target.value)}
                  className="w-24 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-amber-300 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition disabled:opacity-50"
                >
                  {savingConfig ? 'Salvando...' : 'Definir'}
                </button>
              </div>
            </form>
          )}

          {/* Relatório da Equipe Anterior — sempre visível; ciente único obrigatório antes de iniciar novo relatório */}
          {previousShiftReport && !editingReportId && (
            <div
              className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
                !previousShiftReport.cienteEm
                  ? 'bg-amber-950/35 border-amber-500/50 shadow-lg shadow-amber-950/30'
                  : 'bg-slate-900 border-emerald-500/35'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      !previousShiftReport.cienteEm
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    <ThumbsUp className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-white">
                        Relatório da Equipe Anterior: {previousShiftReport.comunicacaoNumero}
                      </span>
                      {previousShiftReport.cienteEm ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1">
                          <ThumbsUp className="w-3 h-3" />
                          Ciente registrado por {previousShiftReport.cientePorNome} em{' '}
                          {formatDateTimeBr(previousShiftReport.cienteEm)}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                          Ciente Obrigatório Antes de Iniciar
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      DATA <strong>{formatDateBr(previousShiftReport.dataPlantao)}</strong> • HORÁRIO:{' '}
                      <strong>
                        {previousShiftReport.horaInicio} às {previousShiftReport.horaFim}
                      </strong>{' '}
                      • Equipe: <strong>{previousShiftReport.equipeNome}</strong>
                      {previousShiftReport.chefeEfetivoNome
                        ? ` • Chefe: ${previousShiftReport.chefeEfetivoNome}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPrevReportPreview((v) => !v)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{showPrevReportPreview ? 'Ocultar Resumo' : 'Ler Relatório Anterior'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingReport(previousShiftReport)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-cyan-300"
                  >
                    Abrir Completo
                  </button>
                  {!previousShiftReport.cienteEm && (
                    <button
                      type="button"
                      disabled={acknowledgingCienteId === previousShiftReport.id}
                      onClick={() => handleDarCienteAnterior(previousShiftReport)}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs shadow flex items-center gap-1.5"
                    >
                      <ThumbsUp className="w-4 h-4" />
                      <span>
                        {acknowledgingCienteId === previousShiftReport.id
                          ? 'Registrando Ciente...'
                          : 'Dar Ciente no Relatório Anterior'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {(showPrevReportPreview || !previousShiftReport.cienteEm) && (
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
                  {(previousShiftReport.viaturas || []).some((v) => v.teveAlteracao) && (
                    <div className="text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 space-y-1">
                      <p className="font-bold text-[11px] uppercase">Alterações em Viaturas no Plantão Anterior:</p>
                      {previousShiftReport.viaturas
                        .filter((v) => v.teveAlteracao)
                        .map((v, idx) => (
                          <p key={idx}>
                            <strong className="font-mono">{v.placa}</strong> ({v.descricao}): {v.alteracaoDescricao}
                          </p>
                        ))}
                    </div>
                  )}
                  {!isPatrimonialUnit && (previousShiftReport.topicos || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {previousShiftReport.topicos.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-blue-200 text-[10px] font-semibold"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="text-slate-200 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                    {!isPatrimonialUnit &&
                    previousShiftReport.sinopseModo === 'POR_TOPICO' &&
                    Object.keys(previousShiftReport.sinopsesPorTopico || {}).filter(
                      (k) => !k.startsWith('__PATRIMONIAL_')
                    ).length > 0
                      ? Object.entries(previousShiftReport.sinopsesPorTopico)
                          .filter(([k]) => !k.startsWith('__PATRIMONIAL_'))
                          .map(([k, v]) => `• ${k}: ${v}`)
                          .join('\n')
                      : previousShiftReport.sinopseGeral || 'Sem sinopse registrada.'}
                  </div>
                </div>
              )}

              {requiresCienteBeforeNew && (
                <p className="text-[11px] text-amber-200 font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Leia o relatório da equipe anterior acima e clique em &ldquo;Dar Ciente no Relatório Anterior&rdquo; (registrado uma única vez) para liberar o registro do novo plantão.
                </p>
              )}
            </div>
          )}

          {/* Avisos de pontos duvidosos quando carregado de importação/transcrição */}
          {importAvisos.length > 0 && (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  Pontos Duvidosos / Revisão da Importação ({importAvisos.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setImportAvisos([])}
                  className="text-[11px] text-amber-300 hover:underline"
                >
                  Dispensar avisos
                </button>
              </div>
              <ul className="space-y-1 text-xs text-amber-100">
                {importAvisos.map((av, idx) => (
                  <li key={idx}>
                    <strong>[{av.campo}]</strong> {av.mensagem}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Bloco 0: Data, Turno e Número Único da Comunicação */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Número Único da Comunicação
                </span>
                <div className="text-base sm:text-lg font-black text-amber-400 mt-0.5">
                  {loadingPreview
                    ? 'Calculando numeração sequencial...'
                    : editingReportMeta?.comunicacaoNumero ||
                      (importedNumeroSequencial
                        ? `Comunicação nº ${importedNumeroSequencial}/${importedAno || Number.parseInt(dataPlantao.slice(0, 4), 10) || new Date().getFullYear()} (importado)`
                        : numeroPreview?.comunicacaoNumero || 'Selecione a data e turno')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isPatrimonialUnit && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Numeração imutável</span>
                  </span>
                )}
                {isPatrimonialUnit && !editingReportId && !isEditingLocked && (
                  <button
                    type="button"
                    disabled={requiresCienteBeforeNew || relatoriosList.length === 0}
                    onClick={() => setShowRepeatModal(true)}
                    title={
                      requiresCienteBeforeNew
                        ? 'Dê ciente no relatório da equipe anterior antes de repetir um relatório'
                        : 'Selecionar um relatório anterior como referência para preencher este plantão'
                    }
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-40"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Repetir Relatório</span>
                  </button>
                )}
                {editingReportMeta ? (
                  renderStatusBadge(editingReportMeta)
                ) : numeroPreview?.isFromReservation ? (
                  <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/50 text-sky-200 text-[11px] font-bold">
                    Assumindo Número Reservado (dentro do prazo de 24h)
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold">
                    Novo Relatório
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                  Data do Plantão
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-amber-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="date"
                    value={dataPlantao}
                    onChange={(e) => setDataPlantao(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                  Turno / Horário do Plantão
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTurno('DIURNO')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition ${
                      turno === 'DIURNO'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Diurno (07h–19h)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTurno('NOTURNO')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition ${
                      turno === 'NOTURNO'
                        ? 'bg-sky-500 text-slate-950 border-sky-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Noturno (19h–07h)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                  Data / Horário Oficial do Registro
                </label>
                <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-cyan-300 font-bold">
                  DATA {formatDateBr(dataPlantao)} • HORÁRIO: {horaInicio} às {horaFim}
                </div>
              </div>
            </div>

            {/* Avisos de reserva automática ou prazo de 24h */}
            {!editingReportId &&
              numeroPreview &&
              numeroPreview.pendingReservationsToCreate.length > 0 && (
                <div className="bg-sky-500/10 border border-sky-500/40 rounded-xl px-4 py-2.5 text-xs text-sky-200 flex items-start gap-2">
                  <Clock className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <strong>Reserva automática de sequência:</strong> Ao salvar este relatório,{' '}
                    {numeroPreview.pendingReservationsToCreate.map((nr) => (
                      <span key={`${nr.dataPlantao}-${nr.turno}`} className="font-bold text-amber-300">
                        {nr.comunicacaoNumero} ({formatDateBr(nr.dataPlantao)} —{' '}
                        {nr.turno === 'DIURNO' ? 'Diurno' : 'Noturno'})
                      </span>
                    ))}{' '}
                    ficará reservado para a equipe anterior que ainda está dentro do prazo de 24h.
                  </div>
                </div>
              )}

            {shiftTimingInfo && !editingReportId && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs flex items-center gap-2 border ${
                  shiftTimingInfo.isExpiredForNew
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300'
                }`}
              >
                <Clock
                  className={`w-4 h-4 shrink-0 ${
                    shiftTimingInfo.isExpiredForNew ? 'text-rose-400' : 'text-cyan-400'
                  }`}
                />
                {shiftTimingInfo.isExpiredForNew ? (
                  <span>
                    O prazo de 24 horas após o término deste plantão encerrou em{' '}
                    <strong>{formatDateTimeBr(shiftTimingInfo.deadlineMs)}</strong>.
                    {isGeral
                      ? ' (Perfil Geral habilitado para lançamento administrativo excepcional.)'
                      : ' Não é possível iniciar um novo relatório para este turno.'}
                  </span>
                ) : (
                  <span>
                    Prazo para registro deste plantão (até 24h após o término):{' '}
                    <strong className="text-cyan-300">
                      {formatDateTimeBr(shiftTimingInfo.deadlineMs)}
                    </strong>
                    . Você pode salvar como rascunho durante o turno e encerrar ao final.
                  </span>
                )}
              </div>
            )}

            {isEditingLocked && (
              <div className="bg-rose-500/15 border border-rose-500/40 rounded-xl px-4 py-2.5 text-xs text-rose-200 flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  Este relatório foi encerrado há mais de 24 horas e está definitivamente bloqueado para edição.
                </span>
              </div>
            )}
          </div>

          {/* Bloco 1: Equipe de Plantão e Integrantes */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  {isPatrimonialUnit && integrantes.length === 1
                    ? '1. Manter integrante (Escala Vigente)'
                    : '1. Equipe de Plantão e Integrantes (Escala Vigente)'}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400 font-semibold">
                  Alteração nos integrantes ou equipe?
                </span>
                <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setTeveAlteracaoEquipe(false)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                      !teveAlteracaoEquipe
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => {
                      setTeveAlteracaoEquipe(true);
                      if (!isPatrimonialUnit) setOperacionalIntegrantesExpanded(true);
                    }}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                      teveAlteracaoEquipe
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sim — Ausências e Trocas
                  </button>
                </div>
              </div>
            </div>

            {/* Seleção / nome da equipe */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleEquipesNoPlantao.length > 0 && (
                <div>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 uppercase mb-1">
                    <span>Equipe Escalada na Unidade</span>
                    {!teveAlteracaoEquipe && <Lock className="w-3 h-3 text-slate-500" />}
                  </label>
                  <select
                    value={equipeId}
                    disabled={isEditingLocked || !teveAlteracaoEquipe}
                    onChange={(e) => handleSelectManualEquipe(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="">Selecione ou confirme a equipe...</option>
                    {visibleEquipesNoPlantao.map((eq) => {
                      const citation = getEquipeCitationName(eq);
                      return (
                        <option key={eq.id} value={eq.id}>
                          {citation}{' '}
                          {eq.abreviacao && eq.tipoNome !== 'COMPLETO_ABREVIACAO' ? `(${eq.abreviacao})` : ''} —{' '}
                          {(eq.membros || []).length} integrante(s)
                        </option>
                      );
                    })}
                  </select>
                  {!teveAlteracaoEquipe && !isEditingLocked && (
                    <p className="text-[10px] text-slate-500 mt-1">
                      Ative &quot;Alteração nos integrantes ou equipe?&quot; para modificar a equipe escalada.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 uppercase mb-1">
                  <span>Nome da Equipe no Relatório</span>
                  <Lock className="w-3 h-3 text-slate-500" />
                </label>
                <input
                  type="text"
                  value={equipeNome}
                  readOnly
                  disabled
                  placeholder="Definido automaticamente pela escala vigente"
                  className="w-full bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 cursor-not-allowed opacity-80"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Preenchido automaticamente conforme a equipe vigente (não editável).
                </p>
              </div>
            </div>

            {/* Resumo do Plantonista / Binômio de Plantão (Patrimonial) + Sugestão de Substituição */}
            {isPatrimonialUnit && integrantes.length > 0 && (
              <div className="bg-cyan-500/10 border border-cyan-500/35 rounded-xl px-4 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                      {integrantes.length === 2
                        ? 'Binômio de Plantão (Escala Vigente)'
                        : integrantes.length === 1
                        ? 'Policial de Plantão (Escala Vigente)'
                        : 'Integrantes de Plantão (Escala Vigente)'}
                    </div>
                    <div className="text-xs font-bold text-slate-100 mt-0.5 flex flex-wrap items-center gap-1.5">
                      {integrantes.map((m, i) => (
                        <span
                          key={`${m.userId}-${i}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/80 border border-slate-700 text-xs"
                        >
                          <span>{m.name}</span>
                          {m.status === 'SUBSTITUIDO' && m.substitutoUserName && (
                            <span className="text-sky-300 font-semibold">
                              → {m.substitutoUserName}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-300">
                    Você pode alterar ou substituir qualquer integrante diretamente na tabela abaixo.
                  </span>
                </div>

                {!isEditingLocked && !isCurrentUserInIntegrantes && (
                  <div className="pt-2 border-t border-cyan-500/25 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-amber-200 font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        Você (<strong>{currentUser.name}</strong>) não consta como escalado neste plantão. Deseja registrar sua substituição?
                      </span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {integrantes.map((m, idx) => (
                        <button
                          key={`quick-sub-${m.userId}-${idx}`}
                          type="button"
                          onClick={() => handleConfirmAutoSubstituteCurrentUser(idx)}
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] transition"
                        >
                          Substituir {m.name} por {currentUser.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Banner automático do Chefe de Equipe no Plantão */}
            <div className="bg-emerald-500/10 border border-emerald-500/35 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Chefe de Equipe no Plantão (Automático)
                  </div>
                  <div className="text-xs font-bold text-slate-100 mt-0.5">
                    {actingChief.name ? (
                      <>
                        {actingChief.name}
                        {actingChief.masp ? ` • MASP ${formatMasp(actingChief.masp)}` : ''}
                      </>
                    ) : (
                      <span className="text-slate-400 italic">Nenhum policial presente definido</span>
                    )}
                  </div>
                </div>
              </div>
              {actingChief.motivo && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold">
                  {getChefeMotivoLabel(actingChief.motivo)}
                </span>
              )}
            </div>

            {/* Tabela de Integrantes (minimizada por padrão no Plantão Operacional) */}
            {!isPatrimonialUnit && (
              <button
                type="button"
                onClick={() => setOperacionalIntegrantesExpanded((prev) => !prev)}
                className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-950 border border-slate-800 transition text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {operacionalIntegrantesExpanded ? (
                    <ChevronDown className="w-4 h-4 text-cyan-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-cyan-400 shrink-0" />
                  )}
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                    Policiais / Função
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-bold text-cyan-300">
                    {integrantes.length} integrante(s)
                  </span>
                  {integrantes.some((m) => m.status !== 'PRESENTE') && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-200">
                      {integrantes.filter((m) => m.status !== 'PRESENTE').length} com ausência/troca
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-bold text-cyan-300">
                  {operacionalIntegrantesExpanded ? 'Minimizar' : 'Expandir'}
                </span>
              </button>
            )}

            {(isPatrimonialUnit || operacionalIntegrantesExpanded) && (
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Policial / Função</th>
                    <th className="py-2.5 px-3 w-32">MASP</th>
                    <th className="py-2.5 px-3 w-44">Situação no Plantão</th>
                    <th className="py-2.5 px-3">Substituição / Observação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {integrantes.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500 italic">
                        Nenhum integrante carregado. Selecione uma equipe acima ou adicione policiais manualmente.
                      </td>
                    </tr>
                  ) : (
                    integrantes.map((m, idx) => {
                      const isActing = actingChief.userId && actingChief.userId === m.userId;
                      return (
                        <tr key={`${m.userId}-${idx}`} className="hover:bg-slate-800/25">
                          <td className="py-2.5 px-3 align-top">
                            <div className="text-slate-100 flex flex-wrap items-center gap-1.5">
                              {(() => {
                                const chosen = m.scaleDisplayName || scaleDisplayNamesByUserId[m.userId] || null;
                                if (isCustomScaleDisplayName(m.name, chosen)) {
                                  return (
                                    <span className="font-normal text-slate-200">
                                      {splitFullNameForBoldScaleName(m.name, chosen).map((seg, i) =>
                                        seg.bold ? (
                                          <strong key={i} className="font-black text-white">
                                            {seg.text}
                                          </strong>
                                        ) : (
                                          <React.Fragment key={i}>{seg.text}</React.Fragment>
                                        )
                                      )}
                                    </span>
                                  );
                                }
                                return <span className="font-bold">{m.name}</span>;
                              })()}
                              {isActing && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[9px] font-black uppercase">
                                  Chefe no Plantão
                                </span>
                              )}
                              {!isActing && m.isChefeOriginal && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-bold uppercase">
                                  Chefe Titular
                                </span>
                              )}
                              {!isActing && m.isSegundoChefeOriginal && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[9px] font-bold uppercase">
                                  2º Chefe
                                </span>
                              )}
                              {m.isExtra && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200 text-[9px] font-bold uppercase">
                                  Extra
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400">{m.cargo || 'Policial'}</div>
                            {(() => {
                              const liveFerias = getActiveFeriasForUserOnDate(m.userId, dataPlantao, feriasList);
                              const feriasText = liveFerias
                                ? liveFerias.label
                                : m.feriasPeriodo
                                ? `${m.feriasTipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares'} (${m.feriasPeriodo})`
                                : null;
                              if (!feriasText) return null;
                              return (
                                <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                                  <Calendar className="w-3 h-3 text-amber-300 shrink-0" />
                                  <span>{feriasText}</span>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-2.5 px-3 align-top font-mono text-slate-300">
                            {formatMasp(m.masp || '')}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            {(teveAlteracaoEquipe || isPatrimonialUnit) && !isEditingLocked ? (
                              <select
                                value={m.status}
                                onChange={(e) => {
                                  const nextSt = e.target.value as RelatorioPlantaoIntegranteStatus;
                                  if (nextSt !== 'PRESENTE') setTeveAlteracaoEquipe(true);
                                  handleUpdateIntegrante(idx, {
                                    status: nextSt,
                                    ...(nextSt !== 'SUBSTITUIDO'
                                      ? {
                                          substitutoUserId: null,
                                          substitutoUserName: null,
                                          substitutoUserMasp: null
                                        }
                                      : {})
                                  });
                                }}
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                              >
                                <option value="PRESENTE">Presente</option>
                                <option value="FERIAS">Férias</option>
                                <option value="AUSENTE">Ausente</option>
                                <option value="SUBSTITUIDO">Substituído (Troca)</option>
                                <option value="AFASTADO">Afastado</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                  m.status === 'PRESENTE'
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                    : m.status === 'FERIAS'
                                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                    : m.status === 'SUBSTITUIDO'
                                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                                    : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                                }`}
                              >
                                {m.status === 'PRESENTE'
                                  ? 'Presente'
                                  : m.status === 'FERIAS'
                                  ? 'Férias'
                                  : m.status === 'SUBSTITUIDO'
                                  ? 'Substituído'
                                  : m.status === 'AFASTADO'
                                  ? 'Afastado'
                                  : 'Ausente'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top space-y-1.5">
                            {(m.status === 'SUBSTITUIDO' || (isPatrimonialUnit && !isEditingLocked)) && (
                              <div>
                                {(teveAlteracaoEquipe || isPatrimonialUnit) && !isEditingLocked ? (
                                  <select
                                    value={m.status === 'SUBSTITUIDO' ? m.substitutoUserId || '' : ''}
                                    onChange={(e) => {
                                      const subId = e.target.value;
                                      const subUser = subId ? allUsersById.get(subId) || null : null;
                                      if (subId && subUser) {
                                        handleSubstituteIntegranteWithUser(idx, subUser);
                                      } else if (m.status === 'SUBSTITUIDO') {
                                        handleUpdateIntegrante(idx, {
                                          substitutoUserId: null,
                                          substitutoUserName: null,
                                          substitutoUserMasp: null,
                                          ...(isPatrimonialUnit ? { status: 'PRESENTE' } : {})
                                        });
                                      }
                                    }}
                                    className={`w-full bg-slate-950 rounded-lg px-2 py-1.5 text-xs focus:outline-none ${
                                      m.status === 'SUBSTITUIDO'
                                        ? 'border border-sky-500/50 text-sky-100 focus:border-sky-400'
                                        : 'border border-slate-700 text-slate-300 focus:border-cyan-400'
                                    }`}
                                  >
                                    <option value="">
                                      {m.status === 'SUBSTITUIDO'
                                        ? 'Selecione quem assumiu o plantão...'
                                        : 'Substituir por outro integrante da equipe...'}
                                    </option>
                                    {substituteCandidates
                                      .filter((u) => u.id !== m.userId)
                                      .sort((a, b) => {
                                        const partners = binomioPartnerByUserId.get(m.userId);
                                        const pa = partners?.has(a.id) ? 0 : activePlantaoTeamMemberIds.has(a.id) ? 1 : 2;
                                        const pb = partners?.has(b.id) ? 0 : activePlantaoTeamMemberIds.has(b.id) ? 1 : 2;
                                        if (pa !== pb) return pa - pb;
                                        return a.name.localeCompare(b.name, 'pt-BR');
                                      })
                                      .map((u) => {
                                        const isBinPartner = Boolean(binomioPartnerByUserId.get(m.userId)?.has(u.id));
                                        const isTeamMember = !isBinPartner && activePlantaoTeamMemberIds.has(u.id);
                                        return (
                                          <option key={u.id} value={u.id}>
                                            {isBinPartner
                                              ? '★ [Parceiro do Binômio] '
                                              : isTeamMember
                                              ? '[Equipe do Plantão] '
                                              : ''}
                                            {u.name} — MASP {formatMasp(u.masp)}
                                          </option>
                                        );
                                      })}
                                  </select>
                                ) : (
                                  <div className="text-[11px] text-sky-200">
                                    Substituído por:{' '}
                                    <strong>
                                      {m.substitutoUserName || 'Não informado'}
                                      {m.substitutoUserMasp ? ` (MASP ${formatMasp(m.substitutoUserMasp)})` : ''}
                                    </strong>
                                  </div>
                                )}
                              </div>
                            )}

                            {(teveAlteracaoEquipe || isPatrimonialUnit) && !isEditingLocked ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  maxLength={200}
                                  value={m.observacao || ''}
                                  onChange={(e) =>
                                    handleUpdateIntegrante(idx, { observacao: e.target.value })
                                  }
                                  placeholder="Observação opcional (ex.: motivo ausência/troca)..."
                                  className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-500"
                                />
                                {m.isExtra && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setIntegrantes((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-400"
                                    title="Remover policial extra"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              m.observacao && (
                                <div
                                  className={`text-[11px] ${
                                    m.status === 'FERIAS' ? 'text-amber-300 font-semibold' : 'text-slate-400'
                                  }`}
                                >
                                  {m.observacao}
                                </div>
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            )}

            {/* Adicionar policial extra / reforço quando há alterações na equipe */}
            {teveAlteracaoEquipe && !isEditingLocked && (isPatrimonialUnit || operacionalIntegrantesExpanded) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  value={extraMemberSelectId}
                  onChange={(e) => setExtraMemberSelectId(e.target.value)}
                  className="flex-1 min-w-[240px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="">+ Incluir policial extra / reforço no plantão...</option>
                  {substituteCandidates
                    .filter((u) => !integrantes.some((m) => m.userId === u.id))
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} — MASP {formatMasp(u.masp)} ({u.cargo})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddExtraMember}
                  disabled={!extraMemberSelectId}
                  className="px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar</span>
                </button>
              </div>
            )}

            {/* Participação excepcional de outra equipe (dentro do mesmo Bloco 1) */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" />
                    <span>Participação excepcional de outra equipe?</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Adicione uma ou mais equipes de apoio desta unidade que atuaram neste plantão e registre presença, ausência, trocas ou férias dos integrantes.
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setParticipacaoExcepcionalEquipe(false)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                      !participacaoExcepcionalEquipe
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setParticipacaoExcepcionalEquipe(true)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                      participacaoExcepcionalEquipe
                        ? 'bg-indigo-500 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sim
                  </button>
                </div>
              </div>

              {participacaoExcepcionalEquipe && (
                <div className="space-y-3">
                  {!isEditingLocked && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={apoioEquipeSelectId}
                        onChange={(e) => setApoioEquipeSelectId(e.target.value)}
                        className="flex-1 min-w-[240px] bg-slate-950 border border-indigo-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                      >
                        <option value="">
                          {availableApoioEquipes.unitPool.length > 0
                            ? 'Selecione a equipe de apoio desta unidade...'
                            : 'Nenhuma outra equipe disponível nesta unidade'}
                        </option>
                        {availableApoioEquipes.unitPool.map((eq) => (
                          <option key={eq.id} value={eq.id}>
                            {getEquipeCitationName(eq)}
                            {eq.abreviacao && eq.tipoNome !== 'COMPLETO_ABREVIACAO' ? ` (${eq.abreviacao})` : ''} — {(eq.membros || []).length} integrante(s)
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAddApoioEquipe}
                        disabled={!apoioEquipeSelectId}
                        className="px-3.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Equipe de Apoio</span>
                      </button>
                    </div>
                  )}

                  {equipesApoio.length === 0 ? (
                    <div className="text-xs text-slate-500 italic bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-3">
                      Nenhuma equipe de apoio adicionada ainda. Selecione uma equipe acima para incluir no plantão.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {equipesApoio.map((eqApoio) => {
                        const isExpanded = Boolean(expandedApoioIds[eqApoio.id]);
                        const presentesCount = (eqApoio.integrantes || []).filter((m) => m.status === 'PRESENTE').length;
                        const ausentesCount = (eqApoio.integrantes || []).filter((m) => m.status !== 'PRESENTE').length;
                        return (
                          <div
                            key={eqApoio.id}
                            className="rounded-xl border border-indigo-500/35 bg-slate-950/50 overflow-hidden"
                          >
                            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-950/80 hover:bg-slate-950 transition">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedApoioIds((prev) => ({
                                    ...prev,
                                    [eqApoio.id]: !prev[eqApoio.id]
                                  }))
                                }
                                className="flex-1 flex flex-wrap items-center justify-between gap-2 text-left"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4 text-indigo-400 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-indigo-400 shrink-0" />
                                  )}
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                                    POLICIAIS / FUNÇÃO
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-500/25 border border-indigo-400/50 text-[10px] font-black uppercase tracking-wider text-indigo-200">
                                    APOIO
                                  </span>
                                  <span className="text-xs font-bold text-white">
                                    {eqApoio.equipeNome}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-bold text-cyan-300">
                                    {(eqApoio.integrantes || []).length} integrante(s)
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                                    {presentesCount} presente(s)
                                  </span>
                                  {ausentesCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-200">
                                      {ausentesCount} ausente(s)/férias/troca
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] font-bold text-indigo-300">
                                  {isExpanded ? 'Minimizar' : 'Expandir'}
                                </span>
                              </button>
                              {!isEditingLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveApoioEquipe(eqApoio.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                                  title="Remover equipe de apoio"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            {isExpanded && (
                              <div className="p-3 border-t border-indigo-500/25 space-y-3">
                                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                                  <table className="w-full text-left text-xs text-slate-300">
                                    <thead className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                      <tr>
                                        <th className="py-2.5 px-3">Policiais / Função — APOIO</th>
                                        <th className="py-2.5 px-3 w-32">MASP</th>
                                        <th className="py-2.5 px-3 w-44">Situação no Plantão</th>
                                        <th className="py-2.5 px-3">Substituição / Observação</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/70">
                                      {(eqApoio.integrantes || []).length === 0 ? (
                                        <tr>
                                          <td colSpan={4} className="py-5 text-center text-slate-500 italic">
                                            Nenhum integrante nesta equipe de apoio. Adicione policiais abaixo.
                                          </td>
                                        </tr>
                                      ) : (
                                        (eqApoio.integrantes || []).map((m, mIdx) => {
                                          const liveFerias = getActiveFeriasForUserOnDate(m.userId, dataPlantao, feriasList);
                                          const feriasText = liveFerias
                                            ? liveFerias.label
                                            : m.feriasPeriodo
                                            ? `${m.feriasTipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares'} (${m.feriasPeriodo})`
                                            : null;
                                          return (
                                            <tr key={`${eqApoio.id}-${m.userId}-${mIdx}`} className="hover:bg-slate-800/25">
                                              <td className="py-2.5 px-3 align-top">
                                                <div className="text-slate-100 flex flex-wrap items-center gap-1.5">
                                                  {(() => {
                                                    const chosen = m.scaleDisplayName || scaleDisplayNamesByUserId[m.userId] || null;
                                                    if (isCustomScaleDisplayName(m.name, chosen)) {
                                                      return (
                                                        <span className="font-normal text-slate-200">
                                                          {splitFullNameForBoldScaleName(m.name, chosen).map((seg, i) =>
                                                            seg.bold ? (
                                                              <strong key={i} className="font-black text-white">
                                                                {seg.text}
                                                              </strong>
                                                            ) : (
                                                              <React.Fragment key={i}>{seg.text}</React.Fragment>
                                                            )
                                                          )}
                                                        </span>
                                                      );
                                                    }
                                                    return <span className="font-bold">{m.name}</span>;
                                                  })()}
                                                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[9px] font-black uppercase">
                                                    APOIO
                                                  </span>
                                                  {m.isExtra && (
                                                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200 text-[9px] font-bold uppercase">
                                                      Extra
                                                    </span>
                                                  )}
                                                </div>
                                                <div className="text-[10px] text-slate-400">{m.cargo || 'Policial'}</div>
                                                {feriasText && (
                                                  <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                                                    <Calendar className="w-3 h-3 text-amber-300 shrink-0" />
                                                    <span>{feriasText}</span>
                                                  </div>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 align-top font-mono text-slate-300">
                                                {formatMasp(m.masp || '')}
                                              </td>
                                              <td className="py-2.5 px-3 align-top">
                                                {!isEditingLocked ? (
                                                  <select
                                                    value={m.status}
                                                    onChange={(e) => {
                                                      const nextSt = e.target.value as RelatorioPlantaoIntegranteStatus;
                                                      handleUpdateApoioIntegrante(eqApoio.id, mIdx, {
                                                        status: nextSt,
                                                        ...(nextSt !== 'SUBSTITUIDO'
                                                          ? {
                                                              substitutoUserId: null,
                                                              substitutoUserName: null,
                                                              substitutoUserMasp: null
                                                            }
                                                          : {})
                                                      });
                                                    }}
                                                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                                                  >
                                                    <option value="PRESENTE">Presente</option>
                                                    <option value="AUSENTE">Ausente</option>
                                                    <option value="FERIAS">Férias</option>
                                                    <option value="SUBSTITUIDO">Substituído (Troca)</option>
                                                    <option value="AFASTADO">Afastado</option>
                                                  </select>
                                                ) : (
                                                  <span
                                                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                                      m.status === 'PRESENTE'
                                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                                        : m.status === 'FERIAS'
                                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                                        : m.status === 'SUBSTITUIDO'
                                                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                                                        : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                                                    }`}
                                                  >
                                                    {m.status === 'PRESENTE'
                                                      ? 'Presente'
                                                      : m.status === 'FERIAS'
                                                      ? 'Férias'
                                                      : m.status === 'SUBSTITUIDO'
                                                      ? 'Substituído'
                                                      : m.status === 'AFASTADO'
                                                      ? 'Afastado'
                                                      : 'Ausente'}
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 align-top space-y-1.5">
                                                {m.status === 'SUBSTITUIDO' && (
                                                  <div>
                                                    {!isEditingLocked ? (
                                                      <select
                                                        value={m.substitutoUserId || ''}
                                                        onChange={(e) => {
                                                          const subId = e.target.value;
                                                          const subUser = subId ? allUsersById.get(subId) || null : null;
                                                          handleUpdateApoioIntegrante(eqApoio.id, mIdx, {
                                                            substitutoUserId: subUser?.id || null,
                                                            substitutoUserName: subUser?.name || null,
                                                            substitutoUserMasp: subUser?.masp || null
                                                          });
                                                        }}
                                                        className="w-full bg-slate-950 border border-sky-500/50 rounded-lg px-2 py-1.5 text-xs text-sky-100 focus:outline-none focus:border-sky-400"
                                                      >
                                                        <option value="">Selecione quem assumiu no apoio...</option>
                                                        {substituteCandidates
                                                          .filter((u) => u.id !== m.userId)
                                                          .map((u) => (
                                                            <option key={u.id} value={u.id}>
                                                              {u.name} — MASP {formatMasp(u.masp)}
                                                            </option>
                                                          ))}
                                                      </select>
                                                    ) : (
                                                      <div className="text-[11px] text-sky-200">
                                                        Substituído por:{' '}
                                                        <strong>
                                                          {m.substitutoUserName || 'Não informado'}
                                                          {m.substitutoUserMasp
                                                            ? ` (MASP ${formatMasp(m.substitutoUserMasp)})`
                                                            : ''}
                                                        </strong>
                                                      </div>
                                                    )}
                                                  </div>
                                                )}

                                                {!isEditingLocked ? (
                                                  <div className="flex items-center gap-1.5">
                                                    <input
                                                      type="text"
                                                      maxLength={200}
                                                      value={m.observacao || ''}
                                                      onChange={(e) =>
                                                        handleUpdateApoioIntegrante(eqApoio.id, mIdx, {
                                                          observacao: e.target.value
                                                        })
                                                      }
                                                      placeholder="Observação opcional (ex.: motivo ausência/troca)..."
                                                      className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-400"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleRemoveApoioIntegrante(eqApoio.id, mIdx)}
                                                      className="p-1 text-slate-400 hover:text-rose-400"
                                                      title="Remover integrante desta equipe de apoio"
                                                    >
                                                      <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                  </div>
                                                ) : (
                                                  m.observacao && (
                                                    <div
                                                      className={`text-[11px] ${
                                                        m.status === 'FERIAS' ? 'text-amber-300 font-semibold' : 'text-slate-400'
                                                      }`}
                                                    >
                                                      {m.observacao}
                                                    </div>
                                                  )
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })
                                      )}
                                    </tbody>
                                  </table>
                                </div>

                                {!isEditingLocked && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      value={apoioExtraMemberByTeamId[eqApoio.id] || ''}
                                      onChange={(e) =>
                                        setApoioExtraMemberByTeamId((prev) => ({
                                          ...prev,
                                          [eqApoio.id]: e.target.value
                                        }))
                                      }
                                      className="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                                    >
                                      <option value="">+ Incluir policial nesta equipe de apoio...</option>
                                      {substituteCandidates
                                        .filter((u) => !(eqApoio.integrantes || []).some((m) => m.userId === u.id))
                                        .map((u) => (
                                          <option key={u.id} value={u.id}>
                                            {u.name} — MASP {formatMasp(u.masp)} ({u.cargo})
                                          </option>
                                        ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => handleAddExtraApoioMember(eqApoio.id)}
                                      disabled={!apoioExtraMemberByTeamId[eqApoio.id]}
                                      className="px-3.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Adicionar</span>
                                    </button>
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
              )}
            </div>
          </div>

          {/* Escala Especial (abaixo da div de integrantes da escala) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-violet-300 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-violet-400" />
                  <span>Escala Especial</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Ative caso o plantão conte com reforço ou equipe de escala especial (os integrantes salvos serão inseridos na Sinopse).
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                <button
                  type="button"
                  disabled={isEditingLocked}
                  onClick={() => setEscalaEspecialAtivo(false)}
                  className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                    !escalaEspecialAtivo
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Não
                </button>
                <button
                  type="button"
                  disabled={isEditingLocked}
                  onClick={() => setEscalaEspecialAtivo(true)}
                  className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                    escalaEspecialAtivo
                      ? 'bg-violet-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sim (Escala Especial)
                </button>
              </div>
            </div>

            {escalaEspecialAtivo && (
              <div className="space-y-4 pt-2 border-t border-slate-800">
                {/* Tipo da Escala Especial */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                      Tipo de Escala Especial *
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isEditingLocked}
                        onClick={() => setEscalaEspecialTipo('REFORCO_CARNAVAL')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                          escalaEspecialTipo === 'REFORCO_CARNAVAL'
                            ? 'bg-violet-600/25 border-violet-500/60 text-violet-100 shadow-sm'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Reforço de Carnaval
                      </button>
                      <button
                        type="button"
                        disabled={isEditingLocked}
                        onClick={() => setEscalaEspecialTipo('OUTROS')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                          escalaEspecialTipo === 'OUTROS'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Outros
                      </button>
                    </div>
                  </div>

                  {escalaEspecialTipo === 'OUTROS' && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                        Descrição (Outros) *
                      </label>
                      <input
                        type="text"
                        disabled={isEditingLocked}
                        value={escalaEspecialOutrosDescricao}
                        onChange={(e) => setEscalaEspecialOutrosDescricao(e.target.value.slice(0, 200))}
                        placeholder="Ex.: Operação Semana Santa, Reforço Eleições, Grande Evento..."
                        className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </div>
                  )}
                </div>

                {/* Busca exclusivamente por Nome ou MASP (com suporte a vários MASPs separados por vírgula) */}
                {!isEditingLocked && (
                  <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-cyan-300 uppercase tracking-wider mb-1">
                        Buscar Policiais do Sistema (exclusivamente por Nome ou MASP)
                      </label>
                      <p className="text-[11px] text-slate-400 mb-2">
                        Digite o <strong>Nome</strong> ou <strong>MASP</strong> para buscar individualmente, ou informe <strong>vários MASPs separados por vírgula</strong> (ex.: <span className="font-mono text-slate-300">123456-7, 234567-8, 3456789</span>) para inserir todos de uma só vez.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <div className="relative flex-1 min-w-[240px]">
                          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={specialSearchInput}
                            onChange={(e) => {
                              setSpecialSearchInput(e.target.value);
                              setSpecialNotFoundMasps([]);
                              setSpecialTeamError('');
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (specialSearchInput.includes(',') || specialSearchInput.includes(';')) {
                                  handleImportSpecialMasps();
                                } else if (specialSearchResults.length === 1) {
                                  handleAddSingleSpecialUser(specialSearchResults[0]);
                                } else if (/^\d[\d.\-\s]*$/.test(specialSearchInput.trim())) {
                                  handleImportSpecialMasps();
                                }
                              }
                            }}
                            placeholder="Nome do policial, MASP ou vários MASPs separados por vírgula..."
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleImportSpecialMasps}
                          disabled={!specialSearchInput.trim()}
                          className="px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Inserir por MASP(s)</span>
                        </button>
                      </div>
                    </div>

                    {/* Resultados da busca individual por Nome ou MASP */}
                    {specialSearchResults.length > 0 && (
                      <div className="bg-slate-900 border border-cyan-500/35 rounded-xl overflow-hidden divide-y divide-slate-800 max-h-56 overflow-y-auto">
                        {specialSearchResults.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => handleAddSingleSpecialUser(u)}
                            className="w-full text-left px-3 py-2 hover:bg-cyan-500/10 transition flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-slate-100">{u.name}</span>
                              <span className="ml-2 text-[11px] font-mono text-amber-300">
                                MASP {formatMasp(u.masp)}
                              </span>
                              <span className="ml-2 text-[11px] text-slate-400">{u.cargo}</span>
                            </div>
                            <span className="shrink-0 px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 text-[10px] font-bold">
                              + Selecionar
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {specialSearchInput.trim().length >= 2 &&
                      !specialSearchInput.includes(',') &&
                      !specialSearchInput.includes(';') &&
                      specialSearchResults.length === 0 && (
                        <p className="text-[11px] text-slate-500 italic">
                          Nenhum usuário encontrado com esse nome ou MASP.
                        </p>
                      )}

                    {specialNotFoundMasps.length > 0 && (
                      <div className="bg-amber-500/10 border border-amber-500/40 rounded-lg px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <strong>MASP(s) não encontrado(s) no sistema:</strong>{' '}
                          <span className="font-mono">{specialNotFoundMasps.join(', ')}</span>
                        </div>
                      </div>
                    )}

                    {specialTeamError && (
                      <div className="bg-rose-500/10 border border-rose-500/40 rounded-lg px-3 py-2 text-[11px] text-rose-200 font-semibold">
                        {specialTeamError}
                      </div>
                    )}

                    {/* Confirmação dos usuários selecionados + alteração + nome da equipe + salvar como equipe */}
                    {specialStagedUsers.length > 0 && (
                      <div className="bg-violet-500/10 border border-violet-500/40 rounded-xl p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-violet-200 flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-violet-400" />
                              <span>
                                Confirme se os nomes estão corretos ({specialStagedUsers.length} selecionado(s))
                              </span>
                            </h4>
                            <p className="text-[11px] text-violet-200/80">
                              Revise a lista abaixo (classificada com Delegado primeiro e demais cargos do menor para o maior MASP). Você pode alterar qualquer policial antes de salvar a equipe.
                            </p>
                          </div>
                          {editingSpecialTeamId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSpecialTeamId(null);
                                setSpecialTeamNameInput('');
                                setSpecialStagedUsers([]);
                                setReplacingSpecialUserId(null);
                              }}
                              className="text-[11px] font-bold text-slate-300 hover:text-white px-2 py-1 rounded bg-slate-800"
                            >
                              Cancelar Edição
                            </button>
                          )}
                        </div>

                        <div className="divide-y divide-slate-800 bg-slate-950/90 border border-slate-800 rounded-xl overflow-hidden">
                          {sortEscalaEspecialIntegrantes(specialStagedUsers).map((m, idx) => (
                            <div key={m.userId} className="p-2.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[10px] font-mono font-bold text-slate-500 w-5">
                                    {idx + 1}.
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-300 text-[10px] font-bold">
                                    {m.cargo || 'Policial'}
                                  </span>
                                  <span className="font-mono text-amber-300 text-[11px] font-semibold">
                                    MASP {formatMasp(m.masp)}
                                  </span>
                                  <span className="font-bold text-slate-100">{m.name}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplacingSpecialUserId((prev) =>
                                        prev === m.userId ? null : m.userId
                                      );
                                      setReplacingSpecialQuery('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[10px] font-bold transition flex items-center gap-1"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>Alterar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSpecialStagedUsers((prev) =>
                                        prev.filter((item) => item.userId !== m.userId)
                                      )
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-400 rounded transition"
                                    title="Remover da seleção"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {replacingSpecialUserId === m.userId && (
                                <div className="pl-7 space-y-1.5">
                                  <input
                                    type="text"
                                    value={replacingSpecialQuery}
                                    onChange={(e) => setReplacingSpecialQuery(e.target.value)}
                                    placeholder="Digite o Nome ou MASP do policial substituto..."
                                    className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                                  />
                                  {replacingSpecialResults.length > 0 && (
                                    <div className="bg-slate-900 border border-slate-700 rounded-lg divide-y divide-slate-800 max-h-40 overflow-y-auto">
                                      {replacingSpecialResults.map((cand) => (
                                        <button
                                          key={cand.id}
                                          type="button"
                                          onClick={() => handleReplaceSpecialUser(m.userId, cand)}
                                          className="w-full text-left px-2.5 py-1.5 hover:bg-amber-500/15 text-[11px] flex items-center justify-between gap-2"
                                        >
                                          <span>
                                            <strong className="text-slate-100">{cand.name}</strong> — MASP{' '}
                                            <span className="font-mono text-amber-300">
                                              {formatMasp(cand.masp)}
                                            </span>{' '}
                                            <span className="text-slate-400">({cand.cargo})</span>
                                          </span>
                                          <span className="text-amber-300 font-bold">Substituir</span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-end gap-2.5 pt-1">
                          <div className="flex-1 min-w-[220px]">
                            <label className="block text-[11px] font-bold text-violet-200 uppercase tracking-wider mb-1">
                              Nome da Equipe (livre) *
                            </label>
                            <input
                              type="text"
                              value={specialTeamNameInput}
                              onChange={(e) => setSpecialTeamNameInput(e.target.value.slice(0, 120))}
                              placeholder="Ex.: Apoio Tático, Reforço Centro, Equipe Carnaval 01..."
                              className="w-full bg-slate-950 border border-violet-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleConfirmSaveSpecialTeam}
                            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs shadow transition flex items-center gap-1.5"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {editingSpecialTeamId
                                ? 'Atualizar Equipe Salva'
                                : 'Confirmar e Salvar como Equipe'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Equipes de Escala Especial já salvas neste relatório */}
                {escalaEspecialEquipes.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Equipes de Escala Especial Salvas ({escalaEspecialEquipes.length})
                    </h4>
                    <div className="space-y-2">
                      {escalaEspecialEquipes.map((eq) => {
                        const sortedEqMembers = sortEscalaEspecialIntegrantes(eq.integrantes || []);
                        return (
                          <div
                            key={eq.id}
                            className="bg-slate-950 border border-emerald-500/35 rounded-xl p-3 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-violet-600/25 border border-violet-500/60 text-violet-100 text-[10px] font-black uppercase">
                                  {getEscalaEspecialTipoLabel(currentEscalaEspecialPayload)}
                                </span>
                                <span className="text-xs font-bold text-slate-100">
                                  Equipe: {eq.nomeEquipe}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  ({sortedEqMembers.length} integrante(s))
                                </span>
                              </div>
                              {!isEditingLocked && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditSavedSpecialTeam(eq)}
                                    className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[10px] font-bold flex items-center gap-1"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSavedSpecialTeam(eq.id)}
                                    className="p-1 text-slate-400 hover:text-rose-400 rounded"
                                    title="Remover equipe"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {sortedEqMembers.map((m) => (
                                <span
                                  key={m.userId}
                                  className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200"
                                >
                                  <strong className="text-cyan-300">{m.cargo || 'Policial'}</strong> • MASP{' '}
                                  <span className="font-mono text-amber-300">{formatMasp(m.masp)}</span> •{' '}
                                  {m.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {escalaEspecialSinopsePreview && (
                      <div className="bg-slate-950/70 border border-violet-500/30 rounded-xl p-3 space-y-1">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-violet-300">
                          Texto que será inserido na Sinopse
                        </span>
                        <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed font-serif">
                          {escalaEspecialSinopsePreview}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bloco 2: Guarda de Viaturas (Patrimonial) OU Viaturas da Unidade (Operacional) */}
          {isPatrimonialUnit ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Car className="w-4 h-4 text-amber-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    2. Guarda de viaturas?
                  </h2>
                </div>
                <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => {
                      setGuardaViaturas(false);
                      setGuardaViaturasSelectedIds([]);
                      setGuardaViaturasAlteracoes({});
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      !guardaViaturas
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => {
                      setGuardaViaturas(true);
                      if (!guardaOrigemMinhaUnidade && !guardaOrigemOutrasUnidades) {
                        setGuardaOrigemMinhaUnidade(true);
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      guardaViaturas
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sim
                  </button>
                </div>
              </div>

              {!guardaViaturas ? (
                <div className="text-xs text-emerald-300/90 bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-3 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Não há viaturas sob guarda neste plantão patrimonial.</span>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Origem das viaturas */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                      Origem das viaturas sob guarda
                    </span>
                    <div className="flex flex-wrap gap-3">
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isEditingLocked}
                          checked={guardaOrigemMinhaUnidade}
                          onChange={(e) => setGuardaOrigemMinhaUnidade(e.target.checked)}
                          className="accent-amber-500 w-4 h-4"
                        />
                        <span className="font-semibold">Da minha unidade</span>
                      </label>
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isEditingLocked}
                          checked={guardaOrigemOutrasUnidades}
                          onChange={(e) => setGuardaOrigemOutrasUnidades(e.target.checked)}
                          className="accent-amber-500 w-4 h-4"
                        />
                        <span className="font-semibold">De outras unidades do meu departamento</span>
                      </label>
                    </div>

                    {guardaOrigemOutrasUnidades && (
                      <div className="pt-2 border-t border-slate-800 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400">
                            Selecione uma, várias ou todas as unidades do departamento:
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isEditingLocked || otherDepartmentUnits.length === 0}
                              onClick={() =>
                                setGuardaOutrasUnidadesIds(otherDepartmentUnits.map((u) => u.id))
                              }
                              className="text-[11px] font-bold text-cyan-300 hover:text-cyan-200"
                            >
                              Todas
                            </button>
                            <span className="text-slate-600">|</span>
                            <button
                              type="button"
                              disabled={isEditingLocked}
                              onClick={() => setGuardaOutrasUnidadesIds([])}
                              className="text-[11px] font-bold text-slate-400 hover:text-slate-200"
                            >
                              Limpar
                            </button>
                          </div>
                        </div>
                        {otherDepartmentUnits.length === 0 ? (
                          <p className="text-xs text-slate-500 italic">
                            Não há outras unidades vinculadas a este departamento.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {otherDepartmentUnits.map((u) => {
                              const checked = guardaOutrasUnidadesIds.includes(u.id);
                              return (
                                <label
                                  key={u.id}
                                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                                    checked
                                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-100'
                                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={isEditingLocked}
                                    checked={checked}
                                    onChange={(e) => {
                                      setGuardaOutrasUnidadesIds((prev) =>
                                        e.target.checked
                                          ? Array.from(new Set([...prev, u.id]))
                                          : prev.filter((id) => id !== u.id)
                                      );
                                    }}
                                    className="accent-cyan-500 w-3.5 h-3.5 shrink-0"
                                  />
                                  <span className="truncate font-semibold">
                                    {formatCoeLabelForReports(getUnitDisplayName(u))}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Seleção das viaturas sob vigia separadas por Caracterizadas e Descaracterizadas */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                        Selecione as viaturas sob sua vigia ({guardaViaturasSelectedIds.length} selecionada(s))
                      </span>
                    </div>

                    {availableGuardaViaturas.length === 0 ? (
                      <div className="text-xs text-slate-500 italic bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-4">
                        Nenhuma viatura encontrada para a(s) unidade(s) selecionada(s). Marque &ldquo;Da minha unidade&rdquo; ou selecione outras unidades do departamento acima.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {[
                          {
                            key: 'CARACTERIZADA',
                            title: 'Viaturas Caracterizadas',
                            accent: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
                            badgeClass: 'bg-amber-500/15 border-amber-500/40 text-amber-200',
                            items: availableGuardaViaturasCaracterizadas
                          },
                          {
                            key: 'DESCARACTERIZADA',
                            title: 'Viaturas Descaracterizadas',
                            accent: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10',
                            badgeClass: 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200',
                            items: availableGuardaViaturasDescaracterizadas
                          }
                        ].map((group) => (
                          <div
                            key={group.key}
                            className="rounded-xl border border-slate-800 bg-slate-950/40 p-3.5 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${group.accent}`}
                                >
                                  {group.title}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {group.items.length} disponível(is) •{' '}
                                  {group.items.filter((v) => guardaViaturasSelectedIds.includes(v.id)).length}{' '}
                                  selecionada(s)
                                </span>
                              </div>
                              {!isEditingLocked && group.items.length > 0 && (
                                <div className="flex items-center gap-2 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGuardaViaturasSelectedIds((prev) =>
                                        Array.from(new Set([...prev, ...group.items.map((v) => v.id)]))
                                      )
                                    }
                                    className="font-bold text-cyan-300 hover:text-cyan-200"
                                  >
                                    Selecionar todas
                                  </button>
                                  <span className="text-slate-600">|</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const groupIds = new Set(group.items.map((v) => v.id));
                                      setGuardaViaturasSelectedIds((prev) =>
                                        prev.filter((id) => !groupIds.has(id))
                                      );
                                    }}
                                    className="font-bold text-slate-400 hover:text-slate-200"
                                  >
                                    Limpar
                                  </button>
                                </div>
                              )}
                            </div>

                            {group.items.length === 0 ? (
                              <p className="text-xs text-slate-500 italic">
                                Nenhuma viatura {group.key === 'CARACTERIZADA' ? 'caracterizada' : 'descaracterizada'} cadastrada para a(s) unidade(s) selecionada(s).
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {group.items.map((v) => {
                                  const isSelected = guardaViaturasSelectedIds.includes(v.id);
                                  const alt = guardaViaturasAlteracoes[v.id] || {
                                    teveAlteracao: false,
                                    alteracaoDescricao: ''
                                  };
                                  return (
                                    <div
                                      key={v.id}
                                      className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                                        isSelected
                                          ? alt.teveAlteracao
                                            ? 'bg-amber-500/10 border-amber-500/50'
                                            : 'bg-cyan-500/10 border-cyan-500/45'
                                          : 'bg-slate-950/70 border-slate-800'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            disabled={isEditingLocked}
                                            checked={isSelected}
                                            onChange={(e) => {
                                              setGuardaViaturasSelectedIds((prev) =>
                                                e.target.checked
                                                  ? Array.from(new Set([...prev, v.id]))
                                                  : prev.filter((id) => id !== v.id)
                                              );
                                            }}
                                            className="accent-amber-500 w-4 h-4 mt-1 shrink-0"
                                          />
                                          <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span className="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono font-black text-xs text-amber-300">
                                                {v.placa || 'SEM PLACA'}
                                              </span>
                                              <span
                                                className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${group.badgeClass}`}
                                              >
                                                {normalizePerfilViatura(v.perfil)}
                                              </span>
                                              {v.unitDisplayName && (
                                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-bold text-slate-300 truncate max-w-[180px]">
                                                  {v.unitDisplayName}
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-xs font-semibold text-slate-200 mt-1 truncate">
                                              {v.descricao || 'Viatura'}
                                            </div>
                                          </div>
                                        </label>

                                        {isSelected && (
                                          <div className="shrink-0 flex flex-col items-end gap-1">
                                            <span className="text-[10px] font-bold uppercase text-slate-400">
                                              Alteração?
                                            </span>
                                            <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                                              <button
                                                type="button"
                                                disabled={isEditingLocked}
                                                onClick={() =>
                                                  setGuardaViaturasAlteracoes((prev) => ({
                                                    ...prev,
                                                    [v.id]: { teveAlteracao: false, alteracaoDescricao: '' }
                                                  }))
                                                }
                                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition ${
                                                  !alt.teveAlteracao
                                                    ? 'bg-emerald-500 text-slate-950'
                                                    : 'text-slate-400 hover:text-white'
                                                }`}
                                              >
                                                Não
                                              </button>
                                              <button
                                                type="button"
                                                disabled={isEditingLocked}
                                                onClick={() =>
                                                  setGuardaViaturasAlteracoes((prev) => ({
                                                    ...prev,
                                                    [v.id]: {
                                                      teveAlteracao: true,
                                                      alteracaoDescricao: alt.alteracaoDescricao || ''
                                                    }
                                                  }))
                                                }
                                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition ${
                                                  alt.teveAlteracao
                                                    ? 'bg-amber-500 text-slate-950'
                                                    : 'text-slate-400 hover:text-white'
                                                }`}
                                              >
                                                Sim
                                              </button>
                                            </div>
                                          </div>
                                        )}
                                      </div>

                                      {isSelected &&
                                        (alt.teveAlteracao ? (
                                          <div className="space-y-1 pl-6">
                                            <textarea
                                              rows={2}
                                              maxLength={200}
                                              disabled={isEditingLocked}
                                              value={alt.alteracaoDescricao}
                                              onChange={(e) =>
                                                setGuardaViaturasAlteracoes((prev) => ({
                                                  ...prev,
                                                  [v.id]: {
                                                    teveAlteracao: true,
                                                    alteracaoDescricao: e.target.value.slice(0, 200)
                                                  }
                                                }))
                                              }
                                              placeholder="Descreva a alteração verificada na viatura sob vigia..."
                                              className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                                            />
                                            <div className="text-right text-[10px] font-mono text-amber-300">
                                              {alt.alteracaoDescricao.length}/200 caracteres
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="text-[11px] text-emerald-400/80 flex items-center gap-1 pl-6">
                                            <Check className="w-3.5 h-3.5" />
                                            <span>Sob vigia • Sem alterações</span>
                                          </div>
                                        ))}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Car className="w-4 h-4 text-amber-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    2. Viaturas da Unidade ({viaturas.length})
                  </h2>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Informe se alguma viatura caracterizada ou descaracterizada foi empregada ou apresentou alterações no plantão.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-300 font-semibold">
                  Empregada ou alterações?
                </span>
                <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setViaturasEmpregadasOuAlteracoes(false)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                      !viaturasEmpregadasOuAlteracoes
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setViaturasEmpregadasOuAlteracoes(true)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                      viaturasEmpregadasOuAlteracoes
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sim
                  </button>
                </div>
              </div>
            </div>

            {!viaturasEmpregadasOuAlteracoes ? (
              <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Nenhuma viatura empregada ou com alteração registrada neste plantão. Marque <strong>Sim</strong> acima caso alguma viatura caracterizada ou descaracterizada tenha sido utilizada ou apresentado alteração.
                </span>
              </div>
            ) : viaturas.length === 0 ? (
              <div className="text-xs text-slate-500 italic bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-4">
                Nenhuma viatura cadastrada nesta unidade. Cadastre viaturas no módulo Unidades para listá-las automaticamente aqui.
              </div>
            ) : (
              <div className="space-y-3">
                {[
                  {
                    key: 'CARACTERIZADA' as const,
                    title: 'Viaturas Caracterizadas',
                    accent: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
                    badgeClass: 'bg-amber-500/15 border-amber-500/40 text-amber-200',
                    expanded: operacionalViaturasCaracExpanded,
                    toggle: () => setOperacionalViaturasCaracExpanded((prev) => !prev),
                    items: viaturas
                      .map((v, vIdx) => ({ v, vIdx }))
                      .filter(({ v }) => normalizePerfilViatura(v.perfil) === 'Caracterizada')
                  },
                  {
                    key: 'DESCARACTERIZADA' as const,
                    title: 'Viaturas Descaracterizadas',
                    accent: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10',
                    badgeClass: 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200',
                    expanded: operacionalViaturasDescaracExpanded,
                    toggle: () => setOperacionalViaturasDescaracExpanded((prev) => !prev),
                    items: viaturas
                      .map((v, vIdx) => ({ v, vIdx }))
                      .filter(({ v }) => normalizePerfilViatura(v.perfil) === 'Descaracterizada')
                  }
                ].map((group) => {
                  const empregadasCount = group.items.filter(({ v }) => Boolean(v.empregada)).length;
                  const alteredCount = group.items.filter(({ v }) => Boolean(v.teveAlteracao)).length;
                  return (
                    <div
                      key={group.key}
                      className="rounded-xl border border-slate-800 bg-slate-950/40 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={group.toggle}
                        className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-950/70 hover:bg-slate-950 transition text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {group.expanded ? (
                            <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${group.accent}`}
                          >
                            {group.title}
                          </span>
                          <span className="text-[11px] text-slate-400 font-semibold">
                            {group.items.length} viatura(s)
                          </span>
                          {empregadasCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[10px] font-bold">
                              {empregadasCount} empregada(s)
                            </span>
                          )}
                          {alteredCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                              {alteredCount} com alteração
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-bold text-cyan-300">
                          {group.expanded ? 'Minimizar' : 'Expandir'}
                        </span>
                      </button>

                      {group.expanded && (
                        <div className="p-3.5 border-t border-slate-800">
                          {group.items.length === 0 ? (
                            <p className="text-xs text-slate-500 italic">
                              Nenhuma viatura{' '}
                              {group.key === 'CARACTERIZADA' ? 'caracterizada' : 'descaracterizada'}{' '}
                              cadastrada nesta unidade.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {group.items.map(({ v, vIdx }) => (
                                <div
                                  key={`${v.viaturaId || v.placa}-${vIdx}`}
                                  className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                                    v.teveAlteracao
                                      ? 'bg-amber-500/10 border-amber-500/45'
                                      : v.empregada
                                      ? 'bg-cyan-500/10 border-cyan-500/40'
                                      : 'bg-slate-950/70 border-slate-800'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono font-black text-xs text-amber-300">
                                          {v.placa || 'SEM PLACA'}
                                        </span>
                                        <span
                                          className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${group.badgeClass}`}
                                        >
                                          {normalizePerfilViatura(v.perfil)}
                                        </span>
                                      </div>
                                      <div className="text-xs font-semibold text-slate-200 mt-1 truncate">
                                        {v.descricao || 'Viatura da Unidade'}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0">
                                      <div className="flex flex-col items-end gap-1">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          Empregada?
                                        </span>
                                        <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                                          <button
                                            type="button"
                                            disabled={isEditingLocked}
                                            onClick={() =>
                                              setViaturas((prev) =>
                                                prev.map((item, idx) =>
                                                  idx === vIdx ? { ...item, empregada: false } : item
                                                )
                                              )
                                            }
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition ${
                                              !v.empregada
                                                ? 'bg-slate-700 text-white'
                                                : 'text-slate-400 hover:text-white'
                                            }`}
                                          >
                                            Não
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isEditingLocked}
                                            onClick={() =>
                                              setViaturas((prev) =>
                                                prev.map((item, idx) =>
                                                  idx === vIdx ? { ...item, empregada: true } : item
                                                )
                                              )
                                            }
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition ${
                                              v.empregada
                                                ? 'bg-cyan-500 text-slate-950'
                                                : 'text-slate-400 hover:text-white'
                                            }`}
                                          >
                                            Sim
                                          </button>
                                        </div>
                                      </div>

                                      <div className="flex flex-col items-end gap-1">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          Teve alteração?
                                        </span>
                                        <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                                          <button
                                            type="button"
                                            disabled={isEditingLocked}
                                            onClick={() =>
                                              setViaturas((prev) =>
                                                prev.map((item, idx) =>
                                                  idx === vIdx
                                                    ? { ...item, teveAlteracao: false, alteracaoDescricao: '' }
                                                    : item
                                                )
                                              )
                                            }
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition ${
                                              !v.teveAlteracao
                                                ? 'bg-emerald-500 text-slate-950'
                                                : 'text-slate-400 hover:text-white'
                                            }`}
                                          >
                                            Não
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isEditingLocked}
                                            onClick={() =>
                                              setViaturas((prev) =>
                                                prev.map((item, idx) =>
                                                  idx === vIdx ? { ...item, teveAlteracao: true } : item
                                                )
                                              )
                                            }
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition ${
                                              v.teveAlteracao
                                                ? 'bg-amber-500 text-slate-950'
                                                : 'text-slate-400 hover:text-white'
                                            }`}
                                          >
                                            Sim
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {v.teveAlteracao ? (
                                    <div className="space-y-1">
                                      <textarea
                                        rows={2}
                                        maxLength={200}
                                        disabled={isEditingLocked}
                                        value={v.alteracaoDescricao}
                                        onChange={(e) =>
                                          setViaturas((prev) =>
                                            prev.map((item, idx) =>
                                              idx === vIdx
                                                ? { ...item, alteracaoDescricao: e.target.value.slice(0, 200) }
                                                : item
                                            )
                                          )
                                        }
                                        placeholder="Descreva a alteração verificada na viatura (avaria, manutenção, abastecimento, equipamento, etc.)..."
                                        className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                                      />
                                      <div className="text-right text-[10px] font-mono text-amber-300">
                                        {v.alteracaoDescricao.length}/200 caracteres
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-[11px] flex items-center gap-2">
                                      {v.empregada ? (
                                        <span className="text-cyan-300 font-semibold flex items-center gap-1">
                                          <Check className="w-3.5 h-3.5" />
                                          <span>Empregada no plantão • Sem alterações</span>
                                        </span>
                                      ) : (
                                        <span className="text-slate-500">Não empregada • Sem alterações</span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              ))}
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
          )}

          {/* Bloco 3: Tipos de Atendimento ao Longo do Plantão (somente Plantão Operacional) */}
          {!isPatrimonialUnit && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  3. Tipos de Atendimento Realizados ({topicos.length} selecionado(s))
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Marque um ou mais tópicos atendidos durante o plantão
                </span>
                <button
                  type="button"
                  onClick={() => setManagingTopics((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition flex items-center gap-1.5 ${
                    managingTopics
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-950 text-cyan-300 border-slate-700 hover:border-cyan-500/50'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>{managingTopics ? 'Concluir Edição de Tópicos' : 'Gerenciar Tópicos'}</span>
                </button>
              </div>
            </div>

            {managingTopics && (
              <div className="p-4 rounded-xl bg-slate-950/90 border border-cyan-500/35 space-y-3">
                <p className="text-[11px] text-cyan-200 font-semibold">
                  Inserir, alterar ou excluir tópicos disponíveis para os relatórios de plantão desta unidade:
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddUnitTopic();
                      }
                    }}
                    maxLength={160}
                    placeholder="Nome do novo tópico (ex.: Apoio aéreo, Fiscalização...)"
                    className="flex-1 min-w-[220px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    disabled={topicActionBusy || !newTopicTitle.trim()}
                    onClick={handleAddUnitTopic}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Inserir Tópico</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-800/80 max-h-60 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/60">
                  {unitTopicos.map((item) => {
                    const isEditingThis = editingTopicId === item.id;
                    return (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        {isEditingThis ? (
                          <div className="flex-1 flex items-center gap-2">
                            <input
                              type="text"
                              value={editingTopicTitle}
                              onChange={(e) => setEditingTopicTitle(e.target.value)}
                              maxLength={160}
                              className="flex-1 bg-slate-950 border border-amber-400 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={topicActionBusy || !editingTopicTitle.trim()}
                              onClick={() => handleUpdateUnitTopic(item)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[11px]"
                            >
                              Salvar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTopicId(null);
                                setEditingTopicTitle('');
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px]"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-xs text-slate-200 truncate">{item.titulo}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={topicActionBusy}
                                onClick={() => {
                                  setEditingTopicId(item.id);
                                  setEditingTopicTitle(item.titulo);
                                }}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-300 transition"
                                title="Alterar tópico"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={topicActionBusy}
                                onClick={() => handleDeleteUnitTopic(item)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 transition"
                                title="Excluir tópico"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {availableTopicTitles.map((topic) => {
                const checked = topicos.includes(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => handleToggleTopico(topic)}
                    className={`text-left px-3 py-2.5 rounded-xl border text-xs font-semibold transition flex items-center gap-2.5 disabled:opacity-60 ${
                      checked
                        ? 'bg-blue-500/20 border-blue-400 text-blue-100 shadow-sm'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-blue-500 border-blue-400 text-slate-950'
                          : 'bg-slate-900 border-slate-700'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <span className="leading-snug">{topic}</span>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Bloco 4 (ou 3 no Patrimonial): Sinopse do Plantão */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  {isPatrimonialUnit ? '3. Sinopse do Plantão' : '4. Sinopse do Plantão'}
                </h2>
              </div>

              {isPatrimonialUnit ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-300 font-semibold">
                    Houve alteração no plantão?
                  </span>
                  <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                    <button
                      type="button"
                      disabled={isEditingLocked}
                      onClick={() => {
                        setPatrimonialTeveAlteracao(false);
                        setPatrimonialAlteracaoTexto('');
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                        !patrimonialTeveAlteracao
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Não (Sem alterações)
                    </button>
                    <button
                      type="button"
                      disabled={isEditingLocked}
                      onClick={() => setPatrimonialTeveAlteracao(true)}
                      className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                        patrimonialTeveAlteracao
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Sim (Com alteração)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-1 gap-1">
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setSinopseModo('UNICA')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      sinopseModo === 'UNICA'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Sinopse Única (Todos os Tópicos)
                  </button>
                  <button
                    type="button"
                    disabled={isEditingLocked}
                    onClick={() => setSinopseModo('POR_TOPICO')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      sinopseModo === 'POR_TOPICO'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Sinopse Por Tópico
                  </button>
                </div>
              )}
            </div>

            {isPatrimonialUnit ? (
              <div className="space-y-4">
                {patrimonialTeveAlteracao && (
                  <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-black uppercase tracking-wider text-amber-300">
                        Alteração:
                      </label>
                      <span className="text-[11px] font-mono text-amber-200">
                        {patrimonialAlteracaoTexto.length}/600 caracteres
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      maxLength={600}
                      disabled={isEditingLocked}
                      value={patrimonialAlteracaoTexto}
                      onChange={(e) => setPatrimonialAlteracaoTexto(e.target.value.slice(0, 600))}
                      placeholder="Descreva a(s) alteração(ões) ocorrida(s) durante o plantão (até 600 caracteres). Você pode salvar em rascunho e, ao encerrar o relatório, o texto será inserido automaticamente na Sinopse."
                      className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-amber-400 disabled:opacity-60"
                    />
                  </div>
                )}

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                      Prévia do Texto Automático da Sinopse (inserido ao salvar / encerrar)
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {isBinomioOuEquipeMultipla ? 'Binômio / Equipe (plural)' : 'Individual (singular)'} •{' '}
                      {patrimonialViaturasPayload.length > 0
                        ? `${patrimonialViaturasPayload.length} viatura(s) citada(s)`
                        : 'Sem viaturas sob guarda'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-900/70 border border-slate-800/80 rounded-lg p-3.5 font-serif">
                    {renderSinopseFormattedNodes(patrimonialSinopsePreview, patrimonialViaturasPayload)}
                  </div>
                </div>
              </div>
            ) : sinopseModo === 'POR_TOPICO' && topicos.length > 0 ? (
              <div className="space-y-3">
                {topicos.map((topic) => (
                  <div
                    key={topic}
                    className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5"
                  >
                    <label className="block text-xs font-bold text-blue-300">{topic}</label>
                    <textarea
                      rows={3}
                      disabled={isEditingLocked}
                      value={sinopsesPorTopico[topic] || ''}
                      onChange={(e) =>
                        setSinopsesPorTopico((prev) => ({ ...prev, [topic]: e.target.value }))
                      }
                      placeholder={`Descreva o ocorrido referente a "${topic}"...`}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500 disabled:opacity-60"
                    />
                  </div>
                ))}

                <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-300">
                    Observações Gerais Complementares (Opcional)
                  </label>
                  <textarea
                    rows={2}
                    disabled={isEditingLocked}
                    value={sinopseGeral}
                    onChange={(e) => setSinopseGeral(e.target.value)}
                    placeholder="Informações complementares do plantão..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {sinopseModo === 'POR_TOPICO' && topicos.length === 0 && (
                  <p className="text-[11px] text-amber-300">
                    Selecione um ou mais tópicos acima para habilitar campos individuais por tópico, ou preencha o relato geral abaixo.
                  </p>
                )}
                <textarea
                  rows={6}
                  disabled={isEditingLocked}
                  value={sinopseGeral}
                  onChange={(e) => setSinopseGeral(e.target.value)}
                  onPaste={handlePasteSinopseImage}
                  placeholder="Relate de forma objetiva os fatos, diligências, apoios e ocorrências registradas ao longo do plantão (pode colar imagens diretamente aqui ou usar o botão abaixo)..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-amber-500 disabled:opacity-60"
                />
                {escalaEspecialSinopsePreview && !sinopseGeral.includes(escalaEspecialSinopsePreview) && (
                  <div className="bg-violet-500/10 border border-violet-500/35 rounded-xl p-3 space-y-1">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-violet-300">
                      Inclusão Automática na Sinopse (Escala Especial)
                    </span>
                    <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed font-serif">
                      {escalaEspecialSinopsePreview}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Imagens da Sinopse */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <span>Imagens da Sinopse ({imagensSinopse.length}/{MAX_RELATORIO_PLANTAO_IMAGES})</span>
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Anexe fotos/prints relevantes ao relato do plantão (imagens importadas de Word/PDF ou coladas entram aqui automaticamente).
                  </p>
                </div>
                {!isEditingLocked && (
                  <>
                    <input
                      ref={sinopseImageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      onChange={handleAddSinopseImages}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={imagensSinopse.length >= MAX_RELATORIO_PLANTAO_IMAGES}
                      onClick={() => sinopseImageInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                      <span>Importar Imagens</span>
                    </button>
                  </>
                )}
              </div>

              {imagensSinopse.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {imagensSinopse.map((img) => (
                    <div
                      key={img.id}
                      className="relative rounded-xl border border-slate-700 bg-slate-900 p-2 space-y-2"
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.legenda || img.nome}
                        className="w-full h-36 object-contain rounded-lg bg-slate-950"
                      />
                      {!isEditingLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            setImagensSinopse((prev) => prev.filter((item) => item.id !== img.id))
                          }
                          className="absolute top-3 right-3 p-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white shadow"
                          title="Remover imagem"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <input
                        type="text"
                        disabled={isEditingLocked}
                        value={img.legenda || ''}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, 240);
                          setImagensSinopse((prev) =>
                            prev.map((item) => (item.id === img.id ? { ...item, legenda: val } : item))
                          );
                        }}
                        placeholder="Legenda da imagem (opcional)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Barra de Ações */}
            <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400">
                {editingReportMeta?.status === 'ENCERRADO' && !isEditingLocked ? (
                  <span>
                    Relatório encerrado — você ainda pode corrigir e salvar até{' '}
                    <strong className="text-emerald-300">
                      {formatDateTimeBr(editingReportMeta.editavelAte)}
                    </strong>
                    .
                  </span>
                ) : (
                  <span>
                    Após clicar em <strong>Encerrar Relatório</strong>, o documento ficará editável por 24 horas e depois será bloqueado definitivamente.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {editingReportMeta && (
                  <button
                    type="button"
                    onClick={() => handlePrintReport(editingReportMeta)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs transition flex items-center gap-1.5"
                  >
                    <Printer className="w-4 h-4 text-cyan-400" />
                    <span>Imprimir / PDF</span>
                  </button>
                )}

                {(!editingReportMeta || editingReportMeta.status === 'RASCUNHO') && (
                  <button
                    type="button"
                    disabled={!canSubmitForm}
                    onClick={() => handleSaveReport(false)}
                    className="px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-100 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingReport ? 'Salvando...' : 'Salvar Rascunho'}</span>
                  </button>
                )}

                {editingReportMeta?.status === 'ENCERRADO' ? (
                  !isEditingLocked && (
                    <button
                      type="button"
                      disabled={!canSubmitForm}
                      onClick={() => handleSaveReport(false)}
                      className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow transition flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Save className="w-4 h-4" />
                      <span>{savingReport ? 'Salvando...' : 'Salvar Alterações (Janela 24h)'}</span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={!canSubmitForm}
                    onClick={() => handleSaveReport(true)}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow transition flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{savingReport ? 'Encerrando...' : 'Encerrar Relatório'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : activeSubTab === 'MEUS' ? (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Meus Relatórios de Plantão — {activeUnitDisplayName}
              </h2>
              <p className="text-xs text-slate-400">
                Relatórios registrados por você ou em que você participou da equipe de plantão no ano de {historyYear}.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400 font-semibold">Ano:</label>
              <select
                value={historyYear}
                onChange={(e) => setHistoryYear(Number(e.target.value))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-100"
              >
                {[currentYearRef - 1, currentYearRef, currentYearRef + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {myReports.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Nenhum relatório de plantão seu encontrado em {historyYear}.
              </p>
              <p className="text-xs text-slate-400">
                Acesse a aba <strong>Relatar</strong> para iniciar ou encerrar a comunicação do seu plantão.
              </p>
            </div>
          ) : (
            <div className="space-y-3">{myReports.map(renderReportCard)}</div>
          )}
        </div>
      ) : (
        /* Sub-aba: RELATÓRIOS DA UNIDADE */
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Histórico de Relatórios da Unidade — {activeUnitDisplayName}
              </h2>
              <p className="text-xs text-slate-400">
                Sequência linear de comunicações de plantão (incluindo números reservados para turnos dentro do prazo de 24h).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Buscar nº, equipe, chefe, tópico..."
                  className="bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 w-56 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <select
                value={historyYear}
                onChange={(e) => setHistoryYear(Number(e.target.value))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-100"
              >
                {[currentYearRef - 1, currentYearRef, currentYearRef + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!isPatrimonialUnit && unitConfig && !unitConfig.hasReports && (
            <form
              onSubmit={handleSaveConfigStartNumber}
              className="bg-blue-950/40 border border-blue-500/40 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <Settings className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-cyan-200">
                    Início da Contagem de {historyYear} (Histórico Vazio)
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Defina o número inicial das comunicações desta unidade para {historyYear} (atual: nº{' '}
                    {String(unitConfig.numeroInicial).padStart(2, '0')}/{historyYear}).
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={99999}
                  value={startNumberInput}
                  onChange={(e) => setStartNumberInput(e.target.value)}
                  className="w-24 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-amber-300"
                />
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition"
                >
                  {savingConfig ? 'Salvando...' : 'Salvar Início'}
                </button>
              </div>
            </form>
          )}

          {unitHistoryTimeline.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <History className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Nenhum relatório registrado nesta unidade para {historyYear}.
              </p>
              <p className="text-xs text-slate-400">
                Inicie o primeiro relatório na aba <strong>Relatar</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {unitHistoryTimeline.map((entry) => {
                if (entry.kind === 'REPORT') {
                  return renderReportCard(entry.report);
                }
                const res = entry.reserva;
                return (
                  <div
                    key={res.id}
                    className="bg-sky-950/30 border border-dashed border-sky-500/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-sky-300">
                          {res.comunicacaoNumero}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                            res.expirada
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                              : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                          }`}
                        >
                          {res.expirada
                            ? 'Número Reservado (Prazo 24h Expirado)'
                            : 'Número Reservado — Aguardando Equipe (Prazo 24h)'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 font-mono">
                        DATA {formatDateBr(res.dataPlantao)} •{' '}
                        {res.turno === 'DIURNO' ? 'Diurno (07:00 às 19:00)' : 'Noturno (19:00 às 07:00)'} •
                        Prazo: {formatDateTimeBr(res.prazoLimite)}
                      </div>
                    </div>

                    {(!res.expirada || isGeral) && (
                      <button
                        type="button"
                        onClick={() => handleOpenReservedSlotToFile(res)}
                        className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Relatar este Plantão</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal de Visualização Detalhada do Relatório */}
      {viewingReport && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-4">
            <div className="bg-slate-950 px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Relatório de Plantão — {activeUnitDisplayName}
                </div>
                <h3 className="text-base font-black text-amber-400">
                  {viewingReport.comunicacaoNumero}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {!viewingReport.isLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingReport;
                      setViewingReport(null);
                      handleOpenReportForEdit(target);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handlePrintReport(viewingReport)}
                  className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir / PDF</span>
                </button>
                {canDeleteReport(viewingReport) && (
                  <button
                    type="button"
                    onClick={() => setReportPendingDelete(viewingReport)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isGeral ? 'Excluir' : 'Excluir (2h)'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingReport(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs text-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    Data e Horário
                  </span>
                  <strong className="font-mono text-cyan-300">
                    DATA {formatDateBr(viewingReport.dataPlantao)} • HORÁRIO:{' '}
                    {viewingReport.horaInicio} às {viewingReport.horaFim}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    Equipe de Plantão
                  </span>
                  <strong>
                    {viewingReport.equipeNome}
                    {viewingReport.equipeAbreviacao ? ` (${viewingReport.equipeAbreviacao})` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    Chefe de Equipe no Plantão
                  </span>
                  <strong className="text-emerald-300">
                    {viewingReport.chefeEfetivoNome || 'Não informado'}
                    {viewingReport.chefeEfetivoMasp
                      ? ` • MASP ${formatMasp(viewingReport.chefeEfetivoMasp)}`
                      : ''}
                  </strong>
                  {viewingReport.chefeEfetivoMotivo && (
                    <span className="block text-[10px] text-slate-400">
                      {getChefeMotivoLabel(viewingReport.chefeEfetivoMotivo)}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    Situação do Documento
                  </span>
                  <div className="mt-0.5">{renderStatusBadge(viewingReport)}</div>
                </div>
              </div>

              {/* Integrantes */}
              <div className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                  Integrantes da Equipe{' '}
                  {viewingReport.teveAlteracaoEquipe ? '(Ausências e Trocas Registradas)' : '(Sem Alterações)'}
                </h4>
                <div className="border border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 px-3">Policial</th>
                        <th className="py-2 px-3">MASP</th>
                        <th className="py-2 px-3">Situação</th>
                        <th className="py-2 px-3">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {(viewingReport.integrantes || []).map((m, i) => (
                        <tr key={`${m.userId}-${i}`}>
                          <td className="py-2 px-3 text-slate-100">
                            {(() => {
                              const chosen = m.scaleDisplayName || scaleDisplayNamesByUserId[m.userId] || null;
                              if (isCustomScaleDisplayName(m.name, chosen)) {
                                return (
                                  <span className="font-normal text-slate-200">
                                    {splitFullNameForBoldScaleName(m.name, chosen).map((seg, i) =>
                                      seg.bold ? (
                                        <strong key={i} className="font-black text-white">
                                          {seg.text}
                                        </strong>
                                      ) : (
                                        <React.Fragment key={i}>{seg.text}</React.Fragment>
                                      )
                                    )}
                                  </span>
                                );
                              }
                              return <span className="font-semibold">{m.name}</span>;
                            })()}
                            {viewingReport.chefeEfetivoId === m.userId && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase">
                                Chefe
                              </span>
                            )}
                            {(() => {
                              const liveF = getActiveFeriasForUserOnDate(m.userId, viewingReport.dataPlantao, feriasList);
                              const fText = liveF
                                ? liveF.label
                                : m.feriasPeriodo
                                ? `${m.feriasTipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares'} (${m.feriasPeriodo})`
                                : null;
                              if (!fText) return null;
                              return (
                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                                  <Calendar className="w-3 h-3 text-amber-300 shrink-0" />
                                  <span>{fText}</span>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-300">
                            {formatMasp(m.masp || '')}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`font-bold ${
                                m.status === 'FERIAS'
                                  ? 'text-amber-300'
                                  : m.status === 'PRESENTE'
                                  ? 'text-emerald-300'
                                  : m.status === 'SUBSTITUIDO'
                                  ? 'text-sky-300'
                                  : 'text-rose-300'
                              }`}
                            >
                              {m.status === 'PRESENTE'
                                ? 'Presente'
                                : m.status === 'FERIAS'
                                ? 'Férias'
                                : m.status === 'SUBSTITUIDO'
                                ? 'Substituído'
                                : m.status === 'AFASTADO'
                                ? 'Afastado'
                                : 'Ausente'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-300">
                            {m.status === 'SUBSTITUIDO' && m.substitutoUserName && (
                              <div className="text-sky-300">
                                Substituído por: <strong>{m.substitutoUserName}</strong>
                                {m.substitutoUserMasp ? ` (MASP ${formatMasp(m.substitutoUserMasp)})` : ''}
                              </div>
                            )}
                            {m.observacao && (
                              <div className={m.status === 'FERIAS' ? 'text-amber-200 font-medium' : 'text-slate-400'}>
                                {m.observacao}
                              </div>
                            )}
                            {!m.observacao && !(m.status === 'SUBSTITUIDO' && m.substitutoUserName) && '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Equipes de Apoio (Participação Excepcional) */}
              {Array.isArray(viewingReport.equipesApoio) && viewingReport.equipesApoio.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                    Participação Excepcional de Outra Equipe (APOIO)
                  </h4>
                  {viewingReport.equipesApoio.map((eqApoio) => (
                    <div key={eqApoio.id} className="border border-indigo-500/35 rounded-xl overflow-hidden">
                      <div className="px-3 py-2 bg-indigo-500/15 border-b border-indigo-500/30 flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-indigo-200">
                          POLICIAIS / FUNÇÃO — APOIO
                        </span>
                        <strong className="text-xs text-white">{eqApoio.equipeNome}</strong>
                      </div>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="py-2 px-3">Policial — APOIO</th>
                            <th className="py-2 px-3">MASP</th>
                            <th className="py-2 px-3">Situação</th>
                            <th className="py-2 px-3">Detalhes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {(eqApoio.integrantes || []).map((m, i) => {
                            const liveF = getActiveFeriasForUserOnDate(m.userId, viewingReport.dataPlantao, feriasList);
                            const fText = liveF
                              ? liveF.label
                              : m.feriasPeriodo
                              ? `${m.feriasTipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares'} (${m.feriasPeriodo})`
                              : null;
                            return (
                              <tr key={`${eqApoio.id}-${m.userId}-${i}`}>
                                <td className="py-2 px-3 text-slate-100">
                                  <span className="font-semibold">{m.name}</span>
                                  {fText && (
                                    <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                                      <Calendar className="w-3 h-3 text-amber-300 shrink-0" />
                                      <span>{fText}</span>
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-300">
                                  {formatMasp(m.masp || '')}
                                </td>
                                <td className="py-2 px-3">
                                  <span
                                    className={`font-bold ${
                                      m.status === 'FERIAS'
                                        ? 'text-amber-300'
                                        : m.status === 'PRESENTE'
                                        ? 'text-emerald-300'
                                        : m.status === 'SUBSTITUIDO'
                                        ? 'text-sky-300'
                                        : 'text-rose-300'
                                    }`}
                                  >
                                    {m.status === 'PRESENTE'
                                      ? 'Presente'
                                      : m.status === 'FERIAS'
                                      ? 'Férias'
                                      : m.status === 'SUBSTITUIDO'
                                      ? 'Substituído'
                                      : m.status === 'AFASTADO'
                                      ? 'Afastado'
                                      : 'Ausente'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-slate-300">
                                  {m.status === 'SUBSTITUIDO' && m.substitutoUserName && (
                                    <div className="text-sky-300">
                                      Substituído por: <strong>{m.substitutoUserName}</strong>
                                      {m.substitutoUserMasp ? ` (MASP ${formatMasp(m.substitutoUserMasp)})` : ''}
                                    </div>
                                  )}
                                  {m.observacao && (
                                    <div className={m.status === 'FERIAS' ? 'text-amber-200 font-medium' : 'text-slate-400'}>
                                      {m.observacao}
                                    </div>
                                  )}
                                  {!m.observacao && !(m.status === 'SUBSTITUIDO' && m.substitutoUserName) && '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}

              {/* Viaturas */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {isPatrimonialUnit ? 'Guarda de Viaturas' : 'Viaturas da Unidade'}
                </h4>
                {(viewingReport.viaturas || []).length === 0 ? (
                  <div className="text-slate-500 italic">
                    {isPatrimonialUnit
                      ? 'Nenhuma viatura sob guarda neste plantão.'
                      : 'Nenhuma viatura empregada ou com alteração registrada neste plantão.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[
                      {
                        key: 'CARACTERIZADA',
                        title: 'Viaturas Caracterizadas',
                        accent: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
                        items: (viewingReport.viaturas || []).filter(
                          (v) => normalizePerfilViatura(v.perfil) === 'Caracterizada'
                        )
                      },
                      {
                        key: 'DESCARACTERIZADA',
                        title: 'Viaturas Descaracterizadas',
                        accent: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10',
                        items: (viewingReport.viaturas || []).filter(
                          (v) => normalizePerfilViatura(v.perfil) === 'Descaracterizada'
                        )
                      }
                    ]
                      .filter((g) => g.items.length > 0)
                      .map((group) => (
                        <div key={group.key} className="space-y-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${group.accent}`}
                            >
                              {group.title} ({group.items.length})
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {group.items.map((v, i) => (
                              <div
                                key={`${v.viaturaId || v.placa}-${i}`}
                                className={`p-3 rounded-xl border ${
                                  v.teveAlteracao
                                    ? 'bg-amber-500/10 border-amber-500/40'
                                    : v.empregada
                                    ? 'bg-cyan-500/10 border-cyan-500/35'
                                    : 'bg-slate-950/70 border-slate-800'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono font-bold text-amber-300">{v.placa}</span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                        normalizePerfilViatura(v.perfil) === 'Descaracterizada'
                                          ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                                          : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                      }`}
                                    >
                                      {normalizePerfilViatura(v.perfil)}
                                    </span>
                                    {!isPatrimonialUnit && v.empregada && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border bg-cyan-500/20 border-cyan-400/50 text-cyan-200">
                                        Empregada
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className={`text-[10px] font-bold uppercase ${
                                      v.teveAlteracao ? 'text-amber-300' : 'text-emerald-400'
                                    }`}
                                  >
                                    {v.teveAlteracao ? 'Com Alteração' : 'Sem Alteração'}
                                  </span>
                                </div>
                                <div
                                  className={`text-[11px] mt-0.5 ${
                                    v.teveAlteracao ? 'font-bold text-white' : 'text-slate-300'
                                  }`}
                                >
                                  {v.descricao}
                                </div>
                                {v.teveAlteracao && (
                                  <div className="text-xs font-bold text-amber-100 mt-1.5 pt-1.5 border-t border-amber-500/30">
                                    {v.alteracaoDescricao}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Tópicos (somente Plantão Operacional) */}
              {!isPatrimonialUnit && (
                <div className="space-y-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                    Tipos de Atendimento
                  </h4>
                  {(viewingReport.topicos || []).length === 0 ? (
                    <p className="text-slate-500 italic">Nenhum tópico selecionado.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {viewingReport.topicos.map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-1 rounded-lg bg-blue-500/20 border border-blue-400/40 text-blue-200 text-xs font-semibold"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Sinopse */}
              <div className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {isPatrimonialUnit
                    ? 'Sinopse do Plantão'
                    : `Sinopse (${viewingReport.sinopseModo === 'POR_TOPICO' ? 'Por Tópico' : 'Relato Único'})`}
                </h4>
                {viewingReport.sinopseModo === 'POR_TOPICO' && (viewingReport.topicos || []).length > 0 ? (
                  <div className="space-y-2.5">
                    {viewingReport.topicos.map((t) => (
                      <div key={t} className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <div className="text-xs font-bold text-blue-300 mb-1">{t}</div>
                        <div className="whitespace-pre-wrap text-slate-200">
                          {viewingReport.sinopsesPorTopico?.[t] || 'Sem relato informado.'}
                        </div>
                      </div>
                    ))}
                    {mergeSinopseWithEscalaEspecial(
                      viewingReport.sinopseGeral || '',
                      viewingReport.escalaEspecial
                    ) && (
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                        <div className="text-xs font-bold text-slate-300 mb-1">
                          Observações Complementares
                        </div>
                        <div className="whitespace-pre-wrap text-slate-200">
                          {mergeSinopseWithEscalaEspecial(
                            viewingReport.sinopseGeral || '',
                            viewingReport.escalaEspecial
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 whitespace-pre-wrap text-slate-200 leading-relaxed">
                    {mergeSinopseWithEscalaEspecial(
                      viewingReport.sinopseGeral || '',
                      viewingReport.escalaEspecial
                    )
                      ? renderSinopseFormattedNodes(
                          mergeSinopseWithEscalaEspecial(
                            viewingReport.sinopseGeral || '',
                            viewingReport.escalaEspecial
                          ),
                          viewingReport.viaturas
                        )
                      : 'Sem relato informado.'}
                  </div>
                )}

                {(viewingReport.imagensSinopse || []).length > 0 && (
                  <div className="pt-2 space-y-2">
                    <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      Imagens Anexadas à Sinopse ({viewingReport.imagensSinopse!.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {viewingReport.imagensSinopse!.map((img, idx) => (
                        <figure
                          key={img.id || idx}
                          className="rounded-xl border border-slate-800 bg-slate-950 p-2 space-y-1.5"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.legenda || img.nome || `Imagem ${idx + 1}`}
                            className="w-full max-h-60 object-contain rounded-lg bg-slate-900"
                          />
                          <figcaption className="text-[11px] text-slate-400 text-center">
                            {img.legenda || img.nome || `Imagem ${idx + 1}`}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {/* Ciente da equipe seguinte (se registrado) */}
              {viewingReport.cienteEm && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-xs flex items-center gap-2">
                  <ThumbsUp className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Ciente registrado por <strong>{viewingReport.cientePorNome}</strong>
                    {viewingReport.cienteEquipeNome ? ` (${viewingReport.cienteEquipeNome})` : ''} em{' '}
                    <strong>{formatDateTimeBr(viewingReport.cienteEm)}</strong>.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Exclusão (Geral ou até 2h após inserção) */}
      {reportPendingDelete && canDeleteReport(reportPendingDelete) && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 bg-rose-950/30 flex items-center gap-3">
              <div className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white">Excluir Relatório de Plantão</h3>
                <p className="text-[11px] text-rose-200/80">
                  {isGeral
                    ? 'Ação definitiva (perfil Geral) — irreversível'
                    : 'Exclusão permitida em até 2 horas após inserção — irreversível'}
                </p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-200">
              <p>
                Confirma a exclusão definitiva do relatório{' '}
                <strong className="text-white">{reportPendingDelete.comunicacaoNumero}</strong>?
              </p>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1 text-[11px] text-slate-300">
                <div>
                  <strong>Data / Turno:</strong> {formatDateBr(reportPendingDelete.dataPlantao)} •{' '}
                  {reportPendingDelete.horaInicio} às {reportPendingDelete.horaFim} ({reportPendingDelete.turno})
                </div>
                <div>
                  <strong>Equipe:</strong> {reportPendingDelete.equipeNome}
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/70 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingReport}
                onClick={() => setReportPendingDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingReport}
                onClick={handleConfirmDeleteReport}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingReport ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Repetir Relatório (Patrimonial) */}
      {isPatrimonialUnit && showRepeatModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                  <Copy className="w-4 h-4" />
                  Repetir Relatório de Referência
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Escolha um relatório anterior para preencher este novo plantão. Todos os campos poderão ser alterados, exceto a numeração sequencial.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRepeatModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {repeatReportCandidates.highlighted && (
                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                    Destaque — Último relatório de plantão patrimonial (equipe anterior)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApplyRepeatReport(repeatReportCandidates.highlighted!)}
                    className="w-full text-left rounded-xl bg-amber-950/35 hover:bg-amber-900/35 border border-amber-500/50 p-4 space-y-1.5 transition"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-amber-300">
                        {repeatReportCandidates.highlighted.comunicacaoNumero}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black uppercase">
                        Último Plantão
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-200 font-mono">
                      {formatDateBr(repeatReportCandidates.highlighted.dataPlantao)} •{' '}
                      {repeatReportCandidates.highlighted.horaInicio} às{' '}
                      {repeatReportCandidates.highlighted.horaFim} • Equipe:{' '}
                      <strong>{repeatReportCandidates.highlighted.equipeNome}</strong>
                    </div>
                    <div className="text-[11px] text-slate-300 line-clamp-2">
                      {repeatReportCandidates.highlighted.sinopseGeral ||
                        `${(repeatReportCandidates.highlighted.viaturas || []).length} viatura(s) sob guarda`}
                    </div>
                  </button>
                </div>
              )}

              {repeatReportCandidates.sameTeam.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 block">
                    Relatórios anteriores usados pela sua equipe ({repeatReportCandidates.sameTeam.length})
                  </span>
                  <div className="space-y-2">
                    {repeatReportCandidates.sameTeam.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleApplyRepeatReport(r)}
                        className="w-full text-left rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/50 p-3.5 space-y-1 transition"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-cyan-300">{r.comunicacaoNumero}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {formatDateBr(r.dataPlantao)} • {r.turno}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Equipe: <strong className="text-slate-100">{r.equipeNome}</strong> •{' '}
                          {(r.viaturas || []).length} viatura(s) sob guarda
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {repeatReportCandidates.others.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Outros relatórios da unidade ({repeatReportCandidates.others.length})
                  </span>
                  <div className="space-y-2">
                    {repeatReportCandidates.others.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleApplyRepeatReport(r)}
                        className="w-full text-left rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-600 p-3 space-y-1 transition"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-200">{r.comunicacaoNumero}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {formatDateBr(r.dataPlantao)} • {r.turno}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Equipe: {r.equipeNome} • {(r.viaturas || []).length} viatura(s)
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!repeatReportCandidates.highlighted &&
                repeatReportCandidates.sameTeam.length === 0 &&
                repeatReportCandidates.others.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Ainda não há relatórios anteriores registrados nesta unidade para repetir.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Pergunta Automática de Substituição (Patrimonial — usuário não escalado) */}
      {showAutoSubstitutionModal && (
        <div className="fixed inset-0 z-[55] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 bg-amber-950/30 flex items-center gap-3">
              <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white">
                  Substituição no Plantão Patrimonial
                </h3>
                <p className="text-[11px] text-amber-200/80">
                  Escala vigente para {formatDateBr(dataPlantao)} ({turno === 'DIURNO' ? 'Diurno' : 'Noturno'})
                </p>
              </div>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-200">
              {integrantes.length === 1 ? (
                <p className="leading-relaxed">
                  Você (<strong className="text-white">{currentUser.name}</strong>) não consta como o policial escalado neste plantão. Deseja informar a substituição do policial{' '}
                  <strong className="text-amber-300">{integrantes[0].name}</strong> por{' '}
                  <strong className="text-cyan-300">{currentUser.name}</strong>?
                </p>
              ) : (
                <div className="space-y-2.5">
                  <p className="leading-relaxed">
                    Você (<strong className="text-white">{currentUser.name}</strong>) não consta no binômio/equipe escalada para este plantão. Deseja informar a substituição de qual policial escalado por{' '}
                    <strong className="text-cyan-300">{currentUser.name}</strong>?
                  </p>
                  <div className="space-y-2 pt-1">
                    {integrantes.map((m, idx) => (
                      <button
                        key={`modal-sub-${m.userId}-${idx}`}
                        type="button"
                        onClick={() => handleConfirmAutoSubstituteCurrentUser(idx)}
                        className="w-full text-left px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-100 font-bold text-xs flex items-center justify-between gap-2 transition"
                      >
                        <span>
                          Substituir <strong>{m.name}</strong> por <strong>{currentUser.name}</strong>
                        </span>
                        <span className="text-[10px] font-mono text-amber-300">
                          MASP {formatMasp(m.masp || '')}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDismissedAutoSubPromptKey(autoSubPromptShiftKey)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                {integrantes.length === 1 ? 'Não' : 'Não informar substituição'}
              </button>
              {integrantes.length === 1 && (
                <button
                  type="button"
                  onClick={() => handleConfirmAutoSubstituteCurrentUser(0)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Sim, informar substituição</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Importar Documento (Word/Excel/PDF) e Transcrever Documento */}
      {activeUnitButton && importModalMode && (
        <ModalImportarTranscreverPlantao
          open={Boolean(importModalMode)}
          mode={importModalMode}
          unitId={activeUnitButton.id}
          unitLabel={activeUnitDisplayName}
          unitEquipes={unitEquipes}
          unitUsers={unitUsersList}
          allUsers={allUsersList}
          unitViaturas={unitViaturas}
          availableTopics={availableTopicTitles}
          existingReports={relatoriosList}
          feriasList={feriasList}
          afastamentosList={afastamentosList}
          unitEscalas={unitEscalas}
          isOperacionalUnit={!isPatrimonialUnit}
          onClose={() => setImportModalMode(null)}
          onLoadSingleIntoForm={handleLoadImportedShiftIntoForm}
          onOpenExistingReportForEdit={(existingRep) => {
            populateFormFromReport(existingRep);
            setActiveSubTab('RELATAR');
            setFeedbackSuccess(
              `Relatório existente ${existingRep.comunicacaoNumero} (${formatDateBr(existingRep.dataPlantao)} • ${existingRep.horaInicio} às ${existingRep.horaFim}) aberto para alteração.`
            );
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSavedSuccessfully={async (info) => {
            setFeedbackSuccess(info.message);
            await loadUnitWorkspace(activeUnitButton.id, historyYear);
            if (info.isBatch) {
              setActiveSubTab('UNIDADE');
            }
            if (onRefresh) onRefresh();
          }}
        />
      )}
    </div>
  );
};
