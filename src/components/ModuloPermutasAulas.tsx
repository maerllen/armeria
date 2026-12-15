import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  CourseClass,
  Department,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosPermuta,
  GestaoCursosPermutaTipoCurso,
  TeacherLevel,
  normalizeTeacherLevel,
  canTeacherLevelAssumePost,
  getUserTeacherSubjects,
  getAnnualHourColorClass,
  getAnnualHourThresholds,
  isProfessorEffectivelyActiveForSubject
} from '../types';
import { storage } from '../services/storage';
import { formatMasp, formatTimestamp } from '../utils/masks';
import {
  normCftpTurmaKey,
  normPersonName,
  normalizeSubjectCode,
  formatIsoToBrDate
} from '../utils/cftpScheduleFormat';
import { resolveCftpLessonProfessors } from '../utils/cftpLessonProfessors';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import {
  escapeHtmlText,
  printDocumentInPage,
  buildStandardDocumentTitle
} from '../utils/printHelper';
import { showTopAlert } from './TopLayerAlert';
import {
  ArrowLeftRight,
  ThumbsUp,
  XCircle,
  RotateCcw,
  CheckCircle2,
  Clock,
  ShieldCheck,
  KeyRound,
  History,
  UserCheck,
  Users,
  Filter,
  Search,
  Send,
  X,
  Calendar,
  FileCheck2,
  Printer,
  CheckSquare,
  Square,
  AlertTriangle,
  Trash2,
  Edit3,
  GraduationCap,
  MapPin,
  BarChart3,
  Building2,
  Info
} from 'lucide-react';

export interface ModuloPermutasAulasProps {
  currentUser: User;
  onRefresh?: () => Promise<void> | void;
}

const SLOT_DEF: Record<string, { order: number; title: string; start: string; end: string }> = {
  slot1: { order: 1, title: '1º Horário', start: '08:00', end: '09:40' },
  slot2: { order: 2, title: '2º Horário', start: '10:00', end: '11:40' },
  slot3: { order: 3, title: '3º Horário', start: '14:00', end: '15:40' },
  slot4: { order: 4, title: '4º Horário', start: '16:00', end: '17:40' },
  slot5: { order: 5, title: '5º Horário', start: '18:00', end: '19:40' }
};

export function canUserManagePermutas(user: User | null | undefined): boolean {
  if (!user) return false;
  const active = String(user.activeRole || user.role || '');
  if (active === 'Armeiro' || active === 'Administrador' || active === 'Administrativo' || active === 'Geral') {
    return true;
  }
  if (Array.isArray(user.roles)) {
    return user.roles.some(
      (r) => r === 'Armeiro' || r === 'Administrador' || (r as string) === 'Administrativo' || r === 'Geral'
    );
  }
  return false;
}

function normalizeIso(raw?: string | null): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function normalizeSlotId(raw?: string | null): 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' {
  const s = String(raw || '').toLowerCase().trim();
  if (s.includes('08') || s.includes('1º') || s === 'slot1') return 'slot1';
  if (s.includes('10') || s.includes('2º') || s === 'slot2') return 'slot2';
  if (s.includes('14') || s.includes('3º') || s === 'slot3') return 'slot3';
  if (s.includes('16') || s.includes('4º') || s === 'slot4') return 'slot4';
  if (s.includes('18') || s.includes('5º') || s === 'slot5') return 'slot5';
  return 'slot1';
}

function derivePeriodoAula(horarioInicio?: string | null, explicit?: string | null): 'Manhã' | 'Tarde' | 'Noite' {
  const exp = String(explicit || '').trim().toLowerCase();
  if (exp.includes('manh') || exp.includes('matut')) return 'Manhã';
  if (exp.includes('tard') || exp.includes('vesp')) return 'Tarde';
  if (exp.includes('noit') || exp.includes('notur')) return 'Noite';
  const match = String(horarioInicio || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    const h = Number(match[1]);
    if (h >= 18) return 'Noite';
    if (h >= 12) return 'Tarde';
    return 'Manhã';
  }
  return 'Manhã';
}

function getBrazilNowDateTimeKeyClient(): string {
  try {
    const formatted = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date());
    return formatted.replace('T', ' ').slice(0, 16);
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${d} ${hh}:${mm}`;
  }
}

function expandIsoDatesBetween(startRaw?: string | null, endRaw?: string | null, maxDays = 60): string[] {
  const s = normalizeIso(startRaw);
  const e = normalizeIso(endRaw);
  if (!s && !e) return [];
  if (s && !e) return [s];
  if (!s && e) return [e];
  const out: string[] = [];
  const startDt = new Date(`${s}T12:00:00`);
  const endDt = new Date(`${e}T12:00:00`);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) return [s];
  let cursor = new Date(startDt.getTime());
  let count = 0;
  while (cursor <= endDt && count < maxDays) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
    count++;
  }
  return out;
}

interface LessonTeacherSlot {
  post: TeacherLevel;
  userId?: string;
  nome: string;
  teacherLevel: TeacherLevel;
  isMe: boolean;
}

interface ScheduledSwappableLesson {
  key: string;
  aulaChave: string;
  tipoCurso: GestaoCursosPermutaTipoCurso;
  cursoId: string;
  cursoNome: string;
  cursoModulo: string;
  cursoAno: number;
  departamentoId?: string;
  departamentoNome?: string;
  turmaId?: string;
  turmaCodigo: string;
  turmaKey: string;
  sigla: string;
  disciplina: string;
  numeroAula: number;
  isoDate: string;
  brDate: string;
  slotId: string;
  slotOrder: number;
  horarioInicio: string;
  horarioFim: string;
  periodoAula: 'Manhã' | 'Tarde' | 'Noite';
  sala: string;
  teachersPresent: LessonTeacherSlot[];
  otherTeachers: LessonTeacherSlot[];
  myPost: TeacherLevel;
  teacher02OnLesson: LessonTeacherSlot | null;
  assignedToMe: boolean;
  canRequestPermuta: boolean;
  myPendingPermuta: GestaoCursosPermuta | null;
  myReturnedPermuta: GestaoCursosPermuta | null;
  myApprovedPermuta: GestaoCursosPermuta | null;
  cededByMe: boolean;
  assumedByMe: boolean;
}

function buildPermutasOnePerPageHtml(
  items: GestaoCursosPermuta[],
  presentTeachersByKey?: Map<string, LessonTeacherSlot[]>
): string {
  const generatedAt = new Date().toLocaleString('pt-BR');
  const pagesHtml = items
    .map((p, idx) => {
      const isItinerante = p.tipoCurso === 'ITINERANTE';
      const isIntempestiva = p.status === 'DEFERIDA' && Boolean(p.deferidaIntempestividade);
      const statusLabel = isIntempestiva
        ? 'DEFERIDA POR INTEMPESTIVIDADE DA RECUSA'
        : p.status === 'DEFERIDA'
        ? 'DEFERIDA (CIÊNCIA REGISTRADA)'
        : p.status === 'DEVOLVIDA_CORRECAO'
        ? 'DEVOLVIDA PARA CORREÇÃO'
        : p.status === 'INDEFERIDA'
        ? p.excluidaEm
          ? 'INDEFERIDA (EXCLUÍDA PELO SOLICITANTE/ENVOLVIDO)'
          : 'INDEFERIDA'
        : 'PENDENTE DE CIÊNCIA DO SETOR';

      const statusColor = isIntempestiva
        ? '#c2410c'
        : p.status === 'DEFERIDA'
        ? '#047857'
        : p.status === 'INDEFERIDA'
        ? '#b91c1c'
        : p.status === 'DEVOLVIDA_CORRECAO'
        ? '#7c3aed'
        : '#b45309';

      const roster = presentTeachersByKey?.get(p.aulaChave) || [];
      const rosterHtml =
        roster.length > 0
          ? roster
              .map(
                (t) =>
                  `<span class="roster-chip"><strong>Posto ${escapeHtmlText(t.post)}:</strong> ${escapeHtmlText(t.nome)} (Numérica ${escapeHtmlText(t.teacherLevel)})</span>`
              )
              .join(' ')
          : '<span style="color:#64748b;">Conforme escala oficial vinculada à aula.</span>';

      const postoSol = p.postoSolicitante || '03';
      const postoSub = p.postoSubstituto || postoSol;
      const isPromocao02 = p.postoSolicitante === '01' && p.modoSubstituicao01 === 'PROMOVER_02';
      const periodo = derivePeriodoAula(p.horarioInicio, p.periodoAula);

      const chainHtml = isPromocao02
        ? `
          <div class="box box-highlight">
            <div class="box-title">Forma de Substituição — Professor 02 assume a aula (como 01)</div>
            <p style="margin:4px 0 0;font-size:12px;line-height:1.5;">
              <strong>1. Professor [${escapeHtmlText(postoSol)}] a ser substituído:</strong> ${escapeHtmlText(p.solicitanteNome)} ${p.solicitanteMasp ? `(MASP: ${escapeHtmlText(formatMasp(p.solicitanteMasp))})` : ''}<br/>
              <strong>2. Professor [02] da aula que assume como [01]:</strong> ${escapeHtmlText(p.professor02PromovidoNome || 'Não informado')}<br/>
              <strong>3. Professor Substituto que assume como [${escapeHtmlText(postoSub)}]:</strong> ${escapeHtmlText(p.substitutoNome)} ${p.substitutoMasp ? `(MASP: ${escapeHtmlText(formatMasp(p.substitutoMasp))})` : ''}
            </p>
          </div>
        `
        : `
          <div class="grid-2">
            <div class="box">
              <div class="box-title">Professor a ser Substituído — Posto [${escapeHtmlText(postoSol)}]</div>
              <div class="box-value">${escapeHtmlText(p.solicitanteNome)}</div>
              <div class="box-sub">MASP: ${escapeHtmlText(p.solicitanteMasp ? formatMasp(p.solicitanteMasp) : 'Não informado')}</div>
            </div>
            <div class="box">
              <div class="box-title">Professor Substituto (Assume diretamente — Posto [${escapeHtmlText(postoSub)}])</div>
              <div class="box-value">${escapeHtmlText(p.substitutoNome)}</div>
              <div class="box-sub">MASP: ${escapeHtmlText(p.substitutoMasp ? formatMasp(p.substitutoMasp) : 'Não informado')}</div>
            </div>
          </div>
        `;

      const intempBlock = isIntempestiva
        ? `
          <div class="box" style="border-color:#fb923c;background:#fff7ed;">
            <div class="box-title" style="color:#9a3412;">Deferimento Automático por Intempestividade da Recusa (Sem Ciência da Chefia)</div>
            <p style="margin:4px 0 0;font-size:11.5px;color:#7c2d12;line-height:1.5;">
              Esta permuta não recebeu ciência ou recusa da chefia antes do início da aula, sendo considerada deferida por intempestividade da recusa.<br/>
              <strong>Solicitação entre os usuários:</strong> ${escapeHtmlText(formatTimestamp(p.criadoEm))}<br/>
              <strong>Início da aula:</strong> ${escapeHtmlText(formatIsoToBrDate(p.dataAula))} às ${escapeHtmlText(p.horarioInicio || '08:00')}
            </p>
          </div>
        `
        : '';

      return `
        <section class="permuta-page">
          <header class="doc-header">
            <div class="header-left">
              <div class="org-title">ACADEMIA DE POLÍCIA CIVIL DE MINAS GERAIS — ACADEPOL</div>
              <div class="doc-title">TERMO DE PERMUTA DE AULA (${isItinerante ? 'CURSO ITINERANTE' : 'CURSO DE FORMAÇÃO — CFTP'})</div>
              <div class="doc-sub">Controle de Escala Docente — Módulo Permutas Aulas</div>
            </div>
            <div class="header-right">
              <div class="proto-label">PROTOCOLO</div>
              <div class="proto-value">${escapeHtmlText(p.protocolo)}</div>
              <div class="status-pill" style="border-color:${statusColor};color:${statusColor};">${escapeHtmlText(statusLabel)}</div>
            </div>
          </header>

          <div class="box">
            <div class="box-title">Identificação da Aula</div>
            <table class="info-table">
              <tr>
                <td><strong>Modalidade:</strong> ${isItinerante ? 'Curso Itinerante' : 'Curso de Formação (CFTP)'}</td>
                <td><strong>${isItinerante ? 'Nome do Curso Itinerante' : 'Nome do CFTP'}:</strong> ${escapeHtmlText(p.cursoNome || p.cursoModulo || '—')} ${p.cursoAno ? `(${escapeHtmlText(p.cursoAno)})` : ''}</td>
              </tr>
              <tr>
                <td><strong>Turma:</strong> ${escapeHtmlText(isItinerante ? p.turmaCodigo : formatCftpTurmaDisplay(p.turmaCodigo, p.cursoId))}${isItinerante && p.departamentoNome ? ` • <strong>Departamento:</strong> ${escapeHtmlText(p.departamentoNome)}` : ''}</td>
                <td><strong>Número da Aula / Disciplina:</strong> Aula ${escapeHtmlText(p.numeroAula)} (${escapeHtmlText(p.siglaDisciplina || p.disciplinaNome || '—')})</td>
              </tr>
              <tr>
                <td><strong>Data da Aula:</strong> ${escapeHtmlText(formatIsoToBrDate(p.dataAula))}</td>
                <td><strong>Horário / Período:</strong> ${escapeHtmlText(p.horarioInicio || '—')} às ${escapeHtmlText(p.horarioFim || '—')} • <strong>${escapeHtmlText(periodo)}</strong>${p.salaAula ? ` (${escapeHtmlText(p.salaAula)})` : ''}</td>
              </tr>
            </table>
          </div>

          ${chainHtml}
          ${intempBlock}

          <div class="box">
            <div class="box-title">Professores Previstos na Aula</div>
            <div style="margin-top:6px;font-size:11.5px;line-height:1.6;">${rosterHtml}</div>
          </div>

          ${
            p.motivo
              ? `<div class="box">
                   <div class="box-title">Observação / Motivo</div>
                   <p style="margin:4px 0 0;font-size:12px;">${escapeHtmlText(p.motivo)}</p>
                 </div>`
              : ''
          }

          ${
            p.indeferidaMotivo
              ? `<div class="box" style="border-color:#fca5a5;background:#fef2f2;">
                   <div class="box-title" style="color:#991b1b;">Registro de Indeferimento / Exclusão</div>
                   <p style="margin:4px 0 0;font-size:12px;color:#7f1d1d;">${escapeHtmlText(p.indeferidaMotivo)}</p>
                   <div class="box-sub">Por: ${escapeHtmlText(p.indeferidaPorNome || '—')} • ${p.indeferidaEm ? escapeHtmlText(formatTimestamp(p.indeferidaEm)) : ''}</div>
                 </div>`
              : ''
          }

          <div class="signatures-grid">
            <div class="sig-box">
              <div class="sig-title">1. Assinatura do Solicitante (Posto ${escapeHtmlText(postoSol)})</div>
              <div class="sig-name">${escapeHtmlText(p.solicitanteNome)}</div>
              <div class="sig-meta">${p.assinaturaSolicitanteEm ? `Assinado em ${escapeHtmlText(formatTimestamp(p.assinaturaSolicitanteEm))}` : `Registrado em ${escapeHtmlText(formatTimestamp(p.criadoEm))}`}</div>
              ${p.assinaturaSolicitanteHash ? `<div class="sig-hash">Hash: ${escapeHtmlText(p.assinaturaSolicitanteHash.slice(0, 28))}</div>` : ''}
            </div>
            <div class="sig-box">
              <div class="sig-title">2. Professor Substituto (Posto ${escapeHtmlText(postoSub)})</div>
              <div class="sig-name">${escapeHtmlText(p.substitutoNome)}</div>
              <div class="sig-meta">${p.assinaturaSubstitutoEm ? `Assinado em ${escapeHtmlText(formatTimestamp(p.assinaturaSubstitutoEm))}` : 'Indicado na solicitação'}</div>
              ${p.assinaturaSubstitutoHash ? `<div class="sig-hash">Hash: ${escapeHtmlText(p.assinaturaSubstitutoHash.slice(0, 28))}</div>` : ''}
            </div>
            <div class="sig-box">
              <div class="sig-title">3. Ciência do Setor (Armeiro / Administrador)</div>
              <div class="sig-name">${
                isIntempestiva
                  ? 'Sem ciência da chefia'
                  : p.assinaturaMeafNome
                  ? escapeHtmlText(p.assinaturaMeafNome)
                  : 'Pendente de ciência'
              }</div>
              <div class="sig-meta">${
                isIntempestiva
                  ? 'Deferida por intempestividade da recusa'
                  : p.assinaturaMeafEm
                  ? `Ciente em ${escapeHtmlText(formatTimestamp(p.assinaturaMeafEm))}`
                  : 'Aguardando ciência'
              }</div>
              ${p.assinaturaMeafHash ? `<div class="sig-hash">Hash: ${escapeHtmlText(p.assinaturaMeafHash.slice(0, 28))}</div>` : ''}
            </div>
          </div>

          <footer class="doc-footer">
            <span>Emitido pelo Sistema de Gestão de Permutas Aulas em ${escapeHtmlText(generatedAt)}</span>
            <span>Permuta ${idx + 1} de ${items.length}</span>
          </footer>
        </section>
      `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8" />
      <title>${escapeHtmlText(buildStandardDocumentTitle('Termo de Permuta de Aula', 'ACADEPOL'))}</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; background: #fff; }
        .permuta-page { page-break-after: always; break-after: page; padding: 4px 0; }
        .permuta-page:last-child { page-break-after: auto; break-after: auto; }
        .doc-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 14px; gap: 12px; }
        .org-title { font-size: 11px; font-weight: 700; color: #475569; letter-spacing: 0.4px; }
        .doc-title { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 3px; }
        .doc-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
        .header-right { text-align: right; min-width: 170px; }
        .proto-label { font-size: 9px; font-weight: 700; color: #64748b; }
        .proto-value { font-size: 13px; font-weight: 800; color: #0f172a; font-family: monospace; }
        .status-pill { display: inline-block; margin-top: 4px; padding: 3px 8px; border: 1.5px solid; border-radius: 4px; font-size: 9.5px; font-weight: 800; }
        .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 11px; }
        .box-highlight { background: #fffbeb; border-color: #f59e0b; }
        .box-title { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #475569; letter-spacing: 0.4px; margin-bottom: 5px; }
        .box-value { font-size: 13px; font-weight: 700; color: #0f172a; }
        .box-sub { font-size: 11px; color: #475569; margin-top: 2px; }
        .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .info-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
        .info-table td { padding: 4px 6px; vertical-align: top; }
        .roster-chip { display: inline-block; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px 6px; margin: 2px 4px 2px 0; font-size: 11px; }
        .signatures-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-top: 14px; }
        .sig-box { border: 1px solid #94a3b8; border-radius: 6px; padding: 9px; min-height: 76px; }
        .sig-title { font-size: 9.5px; font-weight: 800; color: #334155; text-transform: uppercase; margin-bottom: 6px; }
        .sig-name { font-size: 11.5px; font-weight: 700; color: #0f172a; }
        .sig-meta { font-size: 10px; color: #475569; margin-top: 3px; }
        .sig-hash { font-size: 8.5px; font-family: monospace; color: #64748b; margin-top: 4px; word-break: break-all; }
        .doc-footer { display: flex; justify-content: space-between; margin-top: 16px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 9.5px; color: #64748b; }
      </style>
    </head>
    <body>${pagesHtml}</body>
    </html>
  `;
}

export const ModuloPermutasAulas: React.FC<ModuloPermutasAulasProps> = ({
  currentUser,
  onRefresh
}) => {
  const isManager = canUserManagePermutas(currentUser);

  const [activeTab, setActiveTab] = useState<'ciencia' | 'minhas' | 'historico'>(
    isManager ? 'ciencia' : 'minhas'
  );
  const [dataTick, setDataTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Storage subscription & initial fetch (triggers backend intempestividade check!)
  useEffect(() => {
    const unsub = storage.subscribe(() => setDataTick((t) => t + 1));
    void (async () => {
      setRefreshing(true);
      try {
        await storage.refreshGestaoCursosPermutas();
      } finally {
        setRefreshing(false);
      }
    })();
    return unsub;
  }, []);

  // Reset default tab when user role switches
  useEffect(() => {
    if (isManager && activeTab !== 'ciencia' && activeTab !== 'minhas' && activeTab !== 'historico') {
      setActiveTab('ciencia');
    } else if (!isManager && activeTab !== 'minhas') {
      setActiveTab('minhas');
    }
  }, [isManager]);

  const allPermutas = useMemo(() => storage.getGestaoCursosPermutas() || [], [dataTick]);
  const allUsers = useMemo(() => storage.getProfessorUsersUnscoped() || [], [dataTick]);
  const academyCourses = useMemo(() => storage.getAcademyCourses() || [], [dataTick]);
  const courseClasses = useMemo(() => storage.getCourseClasses() || [], [dataTick]);
  const departments = useMemo(() => storage.getDepartments(currentUser) || [], [dataTick, currentUser]);
  const equipesCftpList = useMemo(() => storage.getEquipesProfessoresCftp() || [], [dataTick]);
  const designacoesCftpList = useMemo(() => storage.getDesignacoesEquipeCftp() || [], [dataTick]);
  const turmasCftpList = useMemo(() => storage.getTurmasCftp() || [], [dataTick]);
  const aulasSessoes = useMemo(() => storage.getGestaoCursosAulasSessoes() || [], [dataTick]);

  const cftpCourses = useMemo(
    () => academyCourses.filter((c) => c.type === 'Formação'),
    [academyCourses]
  );
  const itineranteCourses = useMemo(
    () => academyCourses.filter((c) => c.type === 'Ensino Continuado'),
    [academyCourses]
  );

  const myUserId = String(currentUser.id || '');
  const myNormName = normPersonName(currentUser.name);
  const mySubjectCode = normalizeSubjectCode(currentUser.teacherSubject || '');
  const myTeacherLevel = normalizeTeacherLevel(currentUser.teacherLevel);

  const userByIdMap = useMemo(() => {
    const map = new Map<string, User>();
    allUsers.forEach((u) => map.set(String(u.id), u));
    return map;
  }, [allUsers]);

  const userByNormNameMap = useMemo(() => {
    const map = new Map<string, User>();
    allUsers.forEach((u) => {
      const n = normPersonName(u.name);
      if (n && !map.has(n)) map.set(n, u);
    });
    return map;
  }, [allUsers]);

  const deptNameByIdMap = useMemo(() => {
    const map = new Map<string, string>();
    departments.forEach((d: Department) => {
      if (d.id) map.set(String(d.id), d.name);
    });
    return map;
  }, [departments]);

  const closedAulaKeys = useMemo(() => {
    const set = new Set<string>();
    aulasSessoes.forEach((s) => {
      if (s.status === 'ENCERRADA' && s.aulaChave) {
        set.add(String(s.aulaChave));
      }
    });
    return set;
  }, [aulasSessoes]);

  // All upcoming lessons (BOTH CFTP + Curso Itinerante) + total scheduled count per teacher (for %) + global occupancy map for conflict checks
  const { upcomingLessons, allScheduledCountByTeacherNorm, presentTeachersByKey, allScheduledOccupancy } = useMemo(() => {
    const nowBr = getBrazilNowDateTimeKeyClient(); // YYYY-MM-DD HH:mm
    const allItems: ScheduledSwappableLesson[] = [];
    const teacherCounts = new Map<string, { total: number; formacao: number; itinerante: number }>();
    const rosterByKey = new Map<string, LessonTeacherSlot[]>();
    const occupancyList: Array<{
      aulaChave: string;
      isoDate: string;
      horarioInicio: string;
      horarioFim: string;
      slotId: string;
      turmaCodigo: string;
      numeroAula: number;
      teachers: LessonTeacherSlot[];
    }> = [];
    const seenKeys = new Set<string>();

    const incTeacherCount = (nome: string, tipo: GestaoCursosPermutaTipoCurso) => {
      const k = normPersonName(nome);
      if (!k) return;
      const cur = teacherCounts.get(k) || { total: 0, formacao: 0, itinerante: 0 };
      cur.total += 1;
      if (tipo === 'ITINERANTE') cur.itinerante += 1;
      else cur.formacao += 1;
      teacherCounts.set(k, cur);
    };

    const resolveTeacherSlot = (
      rawName: string | undefined,
      rawId: string | undefined,
      slotPost: TeacherLevel
    ): LessonTeacherSlot | null => {
      const cleanName = String(rawName || '').trim();
      const userObj =
        (rawId ? userByIdMap.get(String(rawId)) : undefined) ||
        (cleanName ? userByNormNameMap.get(normPersonName(cleanName)) : undefined);
      const displayName = userObj?.name || cleanName;
      if (!displayName) return null;
      const norm = normPersonName(displayName);
      const isMe = (userObj && String(userObj.id) === myUserId) || (Boolean(myNormName) && norm === myNormName);
      return {
        post: slotPost,
        userId: userObj?.id || rawId,
        nome: displayName,
        teacherLevel: normalizeTeacherLevel(userObj?.teacherLevel),
        isMe
      };
    };

    // 1) AULAS DE CURSOS DE FORMAÇÃO (CFTP)
    const turmaCftpByKey = new Map<string, TurmaCftp>();
    turmasCftpList.forEach((t) => {
      turmaCftpByKey.set(`${t.cursoId}::${normCftpTurmaKey(t.turma)}`, t);
    });

    const equipeById = new Map<string, EquipeProfessoresCursoFormacao>();
    equipesCftpList.forEach((eq) => equipeById.set(eq.id, eq));

    cftpCourses.forEach((course: AcademyCourse) => {
      const scheduleRows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];
      if (scheduleRows.length === 0) return;
      const courseAno = (() => {
        const ref = normalizeIso(course.startDate || course.endDate || '');
        if (ref) return Number(ref.slice(0, 4));
        const m = String(course.name || course.code || '').match(/(20\d{2})/);
        return m ? Number(m[1]) : new Date().getFullYear();
      })();
      const courseModulo = String(course.module || course.name || 'CFTP').trim();

      const desigsForCourse = designacoesCftpList.filter((d) => d.cursoId === course.id);
      const aulaCounterByTurmaSigla = new Map<string, number>();

      const sortedRows = [...scheduleRows]
        .map((r) => {
          const iso = normalizeIso(r.data);
          const slotId = normalizeSlotId(r.horario);
          return { row: r, iso, slotId, order: SLOT_DEF[slotId].order };
        })
        .filter((x) => Boolean(x.iso))
        .sort((a, b) => a.iso.localeCompare(b.iso) || a.order - b.order);

      sortedRows.forEach(({ row, iso, slotId, order }) => {
        const turmaCodigo = String(row.turma || '').trim();
        const turmaKey = normCftpTurmaKey(turmaCodigo);
        const sigla = normalizeSubjectCode(row.sigla || row.disciplina || '');
        if (!turmaKey || !sigla) return;

        const counterKey = `${turmaKey}::${sigla}`;
        const seqAula = (aulaCounterByTurmaSigla.get(counterKey) || 0) + 1;
        aulaCounterByTurmaSigla.set(counterKey, seqAula);
        const numeroAula = Number(row.aulaEfetivaNum || 0) > 0 ? Number(row.aulaEfetivaNum) : seqAula;

        const aulaChave = `${course.id}::${turmaKey}::${sigla}::${iso}::${slotId}::${numeroAula}`;
        const slotMeta = SLOT_DEF[slotId];
        const horarioInicio = slotMeta.start;
        const horarioFim = slotMeta.end;
        const periodoAula = derivePeriodoAula(horarioInicio);

        const resolvedPermTeam = resolveCftpLessonProfessors({
          cursoId: course.id,
          isoDate: iso,
          turmaRaw: row.turma || '',
          materiaSigla: sigla,
          horarioRaw: row.horario || slotId,
          rowProfessoresEscalados: row.professoresEscalados,
          equipesCftpList,
          designacoesCftpList: desigsForCourse,
          allUsers
        });

        const teachersPresent: LessonTeacherSlot[] = [];
        resolvedPermTeam.professores.forEach((s) => {
          const postLvl: TeacherLevel = s.posto === '01' ? '01' : s.posto === '02' ? '02' : '03';
          const resolved = resolveTeacherSlot(s.nome, s.id, postLvl);
          if (resolved && !teachersPresent.some((t) => normPersonName(t.nome) === normPersonName(resolved.nome))) {
            teachersPresent.push(resolved);
          }
        });

        teachersPresent.forEach((t) => incTeacherCount(t.nome, 'FORMACAO'));
        rosterByKey.set(aulaChave, teachersPresent);
        occupancyList.push({
          aulaChave,
          isoDate: iso,
          horarioInicio,
          horarioFim,
          slotId,
          turmaCodigo,
          numeroAula,
          teachers: teachersPresent
        });

        // Check if lesson has already started or closed (future-only rule!)
        const lessonStartKey = `${iso} ${horarioInicio}`;
        if (lessonStartKey <= nowBr || closedAulaKeys.has(aulaChave)) return;

        const relatedPermutas = allPermutas.filter((p) => p.aulaChave === aulaChave);
        const myPendingPermuta =
          relatedPermutas.find(
            (p) =>
              p.status === 'PENDENTE' &&
              (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
          ) || null;
        const myReturnedPermuta =
          relatedPermutas.find(
            (p) =>
              p.status === 'DEVOLVIDA_CORRECAO' &&
              (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
          ) || null;
        const myApprovedPermuta =
          relatedPermutas.find(
            (p) =>
              p.status === 'DEFERIDA' &&
              (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
          ) || null;

        const mySlot = teachersPresent.find((t) => t.isMe) || null;
        const cededByMe = Boolean(myApprovedPermuta && myApprovedPermuta.solicitanteUserId === myUserId);
        const assumedByMe = Boolean(myApprovedPermuta && myApprovedPermuta.substitutoUserId === myUserId);
        const assignedToMe = Boolean(mySlot) || assumedByMe;

        // Visible ONLY if user is linked as teacher OR has approved/pending/returned permuta
        if (!assignedToMe && !myPendingPermuta && !myReturnedPermuta && !myApprovedPermuta) return;

        const myPost: TeacherLevel = mySlot
          ? mySlot.post
          : myApprovedPermuta?.postoSubstituto
          ? normalizeTeacherLevel(myApprovedPermuta.postoSubstituto)
          : myTeacherLevel;

        const otherTeachers = teachersPresent.filter((t) => !t.isMe);
        const teacher02OnLesson =
          otherTeachers.find((t) => t.post === '02') ||
          otherTeachers.find((t) => t.teacherLevel === '02') ||
          null;

        const canRequestPermuta =
          assignedToMe && !cededByMe && !myPendingPermuta && !myReturnedPermuta;

        if (!seenKeys.has(aulaChave)) {
          seenKeys.add(aulaChave);
          allItems.push({
            key: aulaChave,
            aulaChave,
            tipoCurso: 'FORMACAO',
            cursoId: course.id,
            cursoNome: course.name || courseModulo,
            cursoModulo: courseModulo,
            cursoAno: courseAno,
            turmaId: turmaCftpByKey.get(`${course.id}::${turmaKey}`)?.id,
            turmaCodigo,
            turmaKey,
            sigla,
            disciplina: String(row.disciplina || sigla),
            numeroAula,
            isoDate: iso,
            brDate: formatIsoToBrDate(iso),
            slotId,
            slotOrder: order,
            horarioInicio,
            horarioFim,
            periodoAula,
            sala: String(row.sala || '').trim(),
            teachersPresent,
            otherTeachers,
            myPost,
            teacher02OnLesson,
            assignedToMe,
            canRequestPermuta,
            myPendingPermuta,
            myReturnedPermuta,
            myApprovedPermuta,
            cededByMe,
            assumedByMe
          });
        }
      });
    });

    // 2) AULAS DE CURSOS ITINERANTES (Ensino Continuado)
    itineranteCourses.forEach((course: AcademyCourse) => {
      const classesForCourse = courseClasses.filter((cc: CourseClass) => cc.courseId === course.id);
      const deptId = String(
        course.locationDepartmentId || course.teachingDepartmentId || course.departmentId || ''
      ).trim();
      const deptName = String(
        course.locationDepartmentName ||
          course.teachingDepartmentName ||
          course.departmentName ||
          (deptId ? deptNameByIdMap.get(deptId) : '') ||
          'ACADEPOL'
      ).trim();
      const sigla = normalizeSubjectCode(course.subject || 'MEAF') || 'MEAF';

      const courseDates =
        Array.isArray(course.dates) && course.dates.length > 0
          ? course.dates.map((d) => normalizeIso(d)).filter(Boolean)
          : expandIsoDatesBetween(course.startDate, course.endDate, Math.max(1, course.durationDays || 10));

      const effectiveClasses: Array<{
        turmaId?: string;
        turmaCodigo: string;
        dates: string[];
        teacherIds: string[];
        teacherPrimaryName?: string;
        sigla: string;
        deptId: string;
        deptName: string;
      }> =
        classesForCourse.length > 0
          ? classesForCourse.map((cc) => {
              const cDates =
                cc.firstClassDate || cc.lastClassDate
                  ? expandIsoDatesBetween(cc.firstClassDate, cc.lastClassDate, Math.max(1, course.durationDays || 15))
                  : courseDates;
              const tIds = Array.from(
                new Set([
                  ...(cc.teacherUserId ? [String(cc.teacherUserId)] : []),
                  ...(Array.isArray(cc.teacherUserIds) ? cc.teacherUserIds.map(String) : [])
                ])
              );
              const ccDeptId = String(cc.departmentId || deptId).trim();
              const ccDeptName =
                (ccDeptId ? deptNameByIdMap.get(ccDeptId) : '') || deptName;
              return {
                turmaId: cc.id,
                turmaCodigo: String(cc.name || cc.turmaNumber || cc.code || 'Turma Única').trim(),
                dates: cDates.length > 0 ? cDates : courseDates,
                teacherIds: tIds,
                teacherPrimaryName: cc.teacherName,
                sigla: normalizeSubjectCode(cc.subject || sigla) || sigla,
                deptId: ccDeptId,
                deptName: ccDeptName
              };
            })
          : courseDates.length > 0
          ? [
              {
                turmaCodigo: course.code || 'Turma Única',
                dates: courseDates,
                teacherIds: [],
                sigla,
                deptId,
                deptName
              }
            ]
          : [];

      effectiveClasses.forEach((cls) => {
        const teachersPresent: LessonTeacherSlot[] = [];
        const postsOrder: TeacherLevel[] = ['01', '02', '03'];
        cls.teacherIds.forEach((uid, i) => {
          const resolved = resolveTeacherSlot(undefined, uid, postsOrder[Math.min(i, 2)]);
          if (resolved && !teachersPresent.some((t) => normPersonName(t.nome) === normPersonName(resolved.nome))) {
            teachersPresent.push(resolved);
          }
        });
        if (teachersPresent.length === 0 && cls.teacherPrimaryName) {
          const resolved = resolveTeacherSlot(cls.teacherPrimaryName, undefined, '01');
          if (resolved) teachersPresent.push(resolved);
        }

        const uniqueDates = Array.from(new Set(cls.dates)).sort();
        uniqueDates.forEach((iso, dayIdx) => {
          const numeroAula = dayIdx + 1;
          const turmaKey = normCftpTurmaKey(cls.turmaCodigo);
          const horarioInicio = '08:00';
          const horarioFim = '17:00';
          const periodoAula = derivePeriodoAula(horarioInicio);
          const aulaChave = `ITIN::${course.id}::${cls.turmaId || turmaKey}::${cls.sigla}::${iso}::${numeroAula}`;

          teachersPresent.forEach((t) => incTeacherCount(t.nome, 'ITINERANTE'));
          rosterByKey.set(aulaChave, teachersPresent);
          occupancyList.push({
            aulaChave,
            isoDate: iso,
            horarioInicio,
            horarioFim,
            slotId: 'slot1',
            turmaCodigo: cls.turmaCodigo,
            numeroAula,
            teachers: teachersPresent
          });

          const lessonStartKey = `${iso} ${horarioInicio}`;
          if (lessonStartKey <= nowBr || closedAulaKeys.has(aulaChave)) return;

          const relatedPermutas = allPermutas.filter((p) => p.aulaChave === aulaChave);
          const myPendingPermuta =
            relatedPermutas.find(
              (p) =>
                p.status === 'PENDENTE' &&
                (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
            ) || null;
          const myReturnedPermuta =
            relatedPermutas.find(
              (p) =>
                p.status === 'DEVOLVIDA_CORRECAO' &&
                (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
            ) || null;
          const myApprovedPermuta =
            relatedPermutas.find(
              (p) =>
                p.status === 'DEFERIDA' &&
                (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
            ) || null;

          const mySlot = teachersPresent.find((t) => t.isMe) || null;
          const cededByMe = Boolean(myApprovedPermuta && myApprovedPermuta.solicitanteUserId === myUserId);
          const assumedByMe = Boolean(myApprovedPermuta && myApprovedPermuta.substitutoUserId === myUserId);
          const assignedToMe = Boolean(mySlot) || assumedByMe;

          if (!assignedToMe && !myPendingPermuta && !myReturnedPermuta && !myApprovedPermuta) return;

          const myPost: TeacherLevel = mySlot
            ? mySlot.post
            : myApprovedPermuta?.postoSubstituto
            ? normalizeTeacherLevel(myApprovedPermuta.postoSubstituto)
            : myTeacherLevel;
          const otherTeachers = teachersPresent.filter((t) => !t.isMe);
          const teacher02OnLesson =
            otherTeachers.find((t) => t.post === '02') ||
            otherTeachers.find((t) => t.teacherLevel === '02') ||
            null;
          const canRequestPermuta =
            assignedToMe && !cededByMe && !myPendingPermuta && !myReturnedPermuta;

          if (!seenKeys.has(aulaChave)) {
            seenKeys.add(aulaChave);
            allItems.push({
              key: aulaChave,
              aulaChave,
              tipoCurso: 'ITINERANTE',
              cursoId: course.id,
              cursoNome: course.name,
              cursoModulo: course.code || 'Curso Itinerante',
              cursoAno: Number(iso.slice(0, 4)) || new Date().getFullYear(),
              departamentoId: cls.deptId || undefined,
              departamentoNome: cls.deptName || undefined,
              turmaId: cls.turmaId,
              turmaCodigo: cls.turmaCodigo,
              turmaKey,
              sigla: cls.sigla,
              disciplina: course.subject || cls.sigla,
              numeroAula,
              isoDate: iso,
              brDate: formatIsoToBrDate(iso),
              slotId: 'slot1',
              slotOrder: 1,
              horarioInicio,
              horarioFim,
              periodoAula,
              sala: cls.deptName || 'Unidade Itinerante',
              teachersPresent,
              otherTeachers,
              myPost,
              teacher02OnLesson,
              assignedToMe,
              canRequestPermuta,
              myPendingPermuta,
              myReturnedPermuta,
              myApprovedPermuta,
              cededByMe,
              assumedByMe
            });
          }
        });
      });
    });

    allItems.sort((a, b) => a.isoDate.localeCompare(b.isoDate) || a.slotOrder - b.slotOrder);
    return {
      upcomingLessons: allItems,
      allScheduledCountByTeacherNorm: teacherCounts,
      presentTeachersByKey: rosterByKey,
      allScheduledOccupancy: occupancyList
    };
  }, [
    cftpCourses,
    itineranteCourses,
    courseClasses,
    designacoesCftpList,
    equipesCftpList,
    turmasCftpList,
    allPermutas,
    userByIdMap,
    userByNormNameMap,
    deptNameByIdMap,
    closedAulaKeys,
    myUserId,
    myNormName,
    myTeacherLevel
  ]);

  // ========== CIÊNCIA DE PERMUTA (SOMENTE PENDENTES) ==========
  const [cienciaTipoFilter, setCienciaTipoFilter] = useState<'FORMACAO' | 'ITINERANTE'>('FORMACAO');
  const [cienciaSearch, setCienciaSearch] = useState('');
  const [cienteBusyId, setCienteBusyId] = useState<string | null>(null);

  // Recusa / Devolução Modal
  const [recusaTarget, setRecusaTarget] = useState<GestaoCursosPermuta | null>(null);
  const [recusaModo, setRecusaModo] = useState<'DEVOLVER' | 'INDEFERIR'>('DEVOLVER');
  const [recusaMotivo, setRecusaMotivo] = useState('');
  const [recusaSaving, setRecusaSaving] = useState(false);

  const pendingCienciaPermutas = useMemo(() => {
    const q = cienciaSearch.trim().toLowerCase();
    return allPermutas
      .filter((p) => p.status === 'PENDENTE')
      .filter((p) => {
        if (cienciaTipoFilter !== 'TODOS' && p.tipoCurso !== cienciaTipoFilter) return false;
        if (!q) return true;
        return (
          String(p.protocolo || '').toLowerCase().includes(q) ||
          String(p.cursoNome || '').toLowerCase().includes(q) ||
          String(p.turmaCodigo || '').toLowerCase().includes(q) ||
          String(p.departamentoNome || '').toLowerCase().includes(q) ||
          String(p.solicitanteNome || '').toLowerCase().includes(q) ||
          String(p.substitutoNome || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.dataAula.localeCompare(b.dataAula) || (a.horarioInicio || '').localeCompare(b.horarioInicio || ''));
  }, [allPermutas, cienciaTipoFilter, cienciaSearch]);

  const pendingCienciaFormacao = useMemo(
    () => pendingCienciaPermutas.filter((p) => p.tipoCurso !== 'ITINERANTE'),
    [pendingCienciaPermutas]
  );
  const pendingCienciaItinerante = useMemo(
    () => pendingCienciaPermutas.filter((p) => p.tipoCurso === 'ITINERANTE'),
    [pendingCienciaPermutas]
  );

  // ========== MINHAS PERMUTAS / SOLICITAR / CORREÇÕES ==========
  const [selectedLessonKeys, setSelectedLessonKeys] = useState<string[]>([]);
  const [solicitarTipoFilter, setSolicitarTipoFilter] = useState<'FORMACAO' | 'ITINERANTE'>('FORMACAO');
  const [solicitarSearch, setSolicitarSearch] = useState('');

  // Modal Solicitar Permuta
  const [requestModalLessons, setRequestModalLessons] = useState<ScheduledSwappableLesson[]>([]);
  const [reqSubId, setReqSubId] = useState('');
  const [reqConfirmOver240, setReqConfirmOver240] = useState(false);
  const [reqModo01, setReqModo01] = useState<'SUBSTITUIR_01' | 'PROMOVER_02'>('SUBSTITUIR_01');
  const [reqProf02Id, setReqProf02Id] = useState('');
  const [reqProf02Nome, setReqProf02Nome] = useState('');
  const [reqMotivo, setReqMotivo] = useState('');
  const [reqPassword, setReqPassword] = useState('');
  const [reqSaving, setReqSaving] = useState(false);

  // Modal Assinar como Substituto
  const [subSignTarget, setSubSignTarget] = useState<GestaoCursosPermuta | null>(null);
  const [subSignPassword, setSubSignPassword] = useState('');
  const [subSignSaving, setSubSignSaving] = useState(false);

  // Modal Corrigir Permuta Devolvida
  const [fixTarget, setFixTarget] = useState<GestaoCursosPermuta | null>(null);
  const [fixSubId, setFixSubId] = useState('');
  const [fixModo01, setFixModo01] = useState<'SUBSTITUIR_01' | 'PROMOVER_02'>('SUBSTITUIR_01');
  const [fixProf02Nome, setFixProf02Nome] = useState('');
  const [fixMotivo, setFixMotivo] = useState('');
  const [fixPassword, setFixPassword] = useState('');
  const [fixSaving, setFixSaving] = useState(false);

  // Modal Excluir Solicitação (arquiva como INDEFERIDA)
  const [deleteTarget, setDeleteTarget] = useState<GestaoCursosPermuta | null>(null);
  const [deleteMotivo, setDeleteMotivo] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Permutas devolvidas envolvendo o usuário atual
  const myReturnedPermutas = useMemo(
    () =>
      allPermutas.filter(
        (p) =>
          p.status === 'DEVOLVIDA_CORRECAO' &&
          (p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
      ),
    [allPermutas, myUserId]
  );

  // Permutas aguardando assinatura do substituto (onde usuário logado é o substituto e ainda não assinou)
  const myPendingAsSubstitute = useMemo(
    () =>
      allPermutas.filter(
        (p) =>
          p.status === 'PENDENTE' &&
          p.substitutoUserId === myUserId &&
          !p.assinaturaSubstitutoHash
      ),
    [allPermutas, myUserId]
  );

  // Minhas solicitações recentes (para acompanhamento e impressão 1 por folha)
  const myInvolvedPermutas = useMemo(
    () =>
      allPermutas
        .filter((p) => p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId)
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    [allPermutas, myUserId]
  );

  const filteredUpcomingLessons = useMemo(() => {
    const q = solicitarSearch.trim().toLowerCase();
    return upcomingLessons.filter((l) => {
      if (l.tipoCurso !== solicitarTipoFilter) return false;
      if (!q) return true;
      return (
        l.cursoNome.toLowerCase().includes(q) ||
        l.turmaCodigo.toLowerCase().includes(q) ||
        l.sigla.toLowerCase().includes(q) ||
        (l.departamentoNome || '').toLowerCase().includes(q) ||
        l.brDate.includes(q)
      );
    });
  }, [upcomingLessons, solicitarTipoFilter, solicitarSearch]);

  const teacherTaughtHoursMap = useMemo(() => {
    const map = new Map<string, number>();
    const teachers = allUsers.filter((u) => Boolean(u.isTeacher));
    if (teachers.length === 0) return map;

    const idByNormName = new Map<string, string>();
    const taughtLessonKeysByUserId = new Map<string, Set<string>>();
    for (const t of teachers) {
      taughtLessonKeysByUserId.set(t.id, new Set<string>());
      const nn = normPersonName(t.name);
      if (nn && !idByNormName.has(nn)) idByNormName.set(nn, t.id);
    }

    const addTaughtKey = (userId?: string | null, rawName?: string | null, lessonKey?: string) => {
      if (!lessonKey) return;
      let targetId = userId && taughtLessonKeysByUserId.has(String(userId)) ? String(userId) : '';
      if (!targetId && rawName) {
        const nn = normPersonName(rawName);
        if (nn && idByNormName.has(nn)) {
          targetId = idByNormName.get(nn)!;
        }
      }
      if (targetId) {
        taughtLessonKeysByUserId.get(targetId)!.add(lessonKey);
      }
    };

    const todayIso = getBrazilNowDateTimeKeyClient().slice(0, 10);
    const sessionByCanonicalKey = new Map<string, any>();
    for (const sess of aulasSessoes || []) {
      const iso = normalizeIso(sess.dataAula);
      const turmaKey = normCftpTurmaKey(sess.turmaCodigo);
      const sigla = String(sess.siglaDisciplina || '').trim().toUpperCase();
      const aulaNum = Number(sess.numeroAula || 0);
      const canonical = `${sess.cursoId || ''}|${iso}|${turmaKey}|${sigla}|${aulaNum}`;
      sessionByCanonicalKey.set(canonical, sess);

      if (sess.status === 'ENCERRADA' || (iso && iso <= todayIso)) {
        const confirmedNames = String(sess.professoresConfirmados || '')
          .split(/[,;]+/)
          .map((n) => n.trim())
          .filter(Boolean);
        if (confirmedNames.length > 0) {
          for (const cn of confirmedNames) {
            addTaughtKey(null, cn, canonical);
          }
        } else if (sess.abertaPorUserId || sess.abertaPorNome) {
          addTaughtKey(sess.abertaPorUserId, sess.abertaPorNome, canonical);
        }
      }
    }

    const formacaoCourses = (cftpCourses || []).filter((c) => c.type === 'Formação');
    for (const crs of formacaoCourses) {
      const rawRows = Array.isArray(crs.moduleSchedule) ? crs.moduleSchedule : [];
      const sortedRows = rawRows
        .map((r) => ({
          r,
          iso: normalizeIso(r.data),
          slotOrder: normalizeSlotId(r.horario),
          turmaKey: normCftpTurmaKey(r.turma),
          sigla: String(r.sigla || '').trim().toUpperCase()
        }))
        .filter((x) => x.iso && x.turmaKey && x.sigla)
        .sort((a, b) => a.iso.localeCompare(b.iso) || a.order - b.order);

      const seqCounter = new Map<string, number>();
      for (const item of sortedRows) {
        const seqKey = `${item.turmaKey}|${item.sigla}`;
        const seqNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, seqNum);
        const aulaNum = Number(item.r.aulaEfetivaNum || 0) > 0 ? Number(item.r.aulaEfetivaNum) : seqNum;

        if (item.iso > todayIso) continue;

        const canonical = `${crs.id}|${item.iso}|${item.turmaKey}|${item.sigla}|${aulaNum}`;
        if (sessionByCanonicalKey.has(canonical)) continue;

        const resolvedAssignedTeam = resolveCftpLessonProfessors({
          cursoId: crs.id,
          isoDate: item.iso,
          turmaRaw: item.r.turma || '',
          materiaSigla: item.sigla,
          horarioRaw: item.r.horario,
          rowProfessoresEscalados: item.r.professoresEscalados,
          equipesCftpList: equipesCftpList || [],
          designacoesCftpList: designacoesCftpList || [],
          allUsers
        });

        const assigned: Array<{ id?: string; nome: string }> = resolvedAssignedTeam.professores.map((p) => ({
          id: p.id,
          nome: p.nome
        }));

        const approvedPerms = (allPermutas || []).filter((perm) => {
          if (perm.status !== 'DEFERIDA') return false;
          return (
            perm.dataAula === item.iso &&
            normCftpTurmaKey(perm.turmaCodigo) === item.turmaKey &&
            Number(perm.numeroAula) === aulaNum &&
            (!perm.siglaDisciplina || String(perm.siglaDisciplina).trim().toUpperCase() === item.sigla) &&
            (!perm.cursoId || perm.cursoId === crs.id)
          );
        });
        for (const perm of approvedPerms) {
          const solId = String(perm.solicitanteUserId || '').trim();
          const solNorm = normPersonName(perm.solicitanteNome);
          for (let i = assigned.length - 1; i >= 0; i--) {
            if (
              (solId && assigned[i].id === solId) ||
              (solNorm && normPersonName(assigned[i].nome) === solNorm)
            ) {
              assigned.splice(i, 1);
            }
          }
          if (perm.substitutoUserId || perm.substitutoNome) {
            assigned.push({ id: perm.substitutoUserId, nome: perm.substitutoNome || '' });
          }
        }

        for (const prof of assigned) {
          addTaughtKey(prof.id, prof.nome, canonical);
        }
      }
    }

    for (const [tId, setObj] of taughtLessonKeysByUserId.entries()) {
      const aulasCount = setObj.size;
      const totalHoras = aulasCount * 2;
      map.set(tId, totalHoras);
    }
    return map;
  }, [allUsers, aulasSessoes, cftpCourses, designacoesCftpList, equipesCftpList, allPermutas]);

  // Professores elegíveis para substituição (CFTP restrito à portaria ordenados por horas ministradas)
  const getEligibleSubstitutes = (
    subjectCode: string,
    excludeUserId: string,
    lessonTipoCurso?: GestaoCursosPermutaTipoCurso | string,
    cursoId?: string
  ) => {
    const normSubj = normalizeSubjectCode(subjectCode || mySubjectCode);

    if (lessonTipoCurso === 'FORMACAO' && cursoId) {
      const crs = cftpCourses.find((c) => c.id === cursoId);
      const portariaList = Array.isArray(crs?.portariaProfessores) ? crs!.portariaProfessores : [];
      if (portariaList.length > 0) {
        const portariaUserIds = new Set(portariaList.map((p) => String(p.userId)));
        const portariaNames = new Set(portariaList.map((p) => normPersonName(p.nome)));

        return allUsers
          .filter((u) => {
            if (!u.isTeacher) return false;
            if (!isProfessorEffectivelyActiveForSubject(u, normSubj || u.teacherSubject, 'cftp')) return false;
            if (String(u.id) === String(excludeUserId)) return false;
            const uIdStr = String(u.id);
            const uNormName = normPersonName(u.name);
            return portariaUserIds.has(uIdStr) || portariaNames.has(uNormName);
          })
          .sort((a, b) => {
            const aHours = teacherTaughtHoursMap.get(String(a.id)) || 0;
            const bHours = teacherTaughtHoursMap.get(String(b.id)) || 0;
            if (aHours !== bHours) return aHours - bHours;
            return a.name.localeCompare(b.name, 'pt-BR');
          });
      }
    }

    return allUsers
      .filter((u) => {
        if (!u.isTeacher) return false;
        const targetSubj = normSubj || u.teacherSubject;
        if (lessonTipoCurso === 'ITINERANTE' && !isProfessorEffectivelyActiveForSubject(u, targetSubj, 'itinerante')) return false;
        if (lessonTipoCurso === 'FORMACAO' && !isProfessorEffectivelyActiveForSubject(u, targetSubj, 'cftp')) return false;
        if (String(u.id) === String(excludeUserId)) return false;
        if (normSubj) {
          const uSubjs = getUserTeacherSubjects(u);
          return uSubjs.includes(normSubj as any) || normalizeSubjectCode(u.teacherSubject || '') === normSubj;
        }
        return true;
      })
      .sort((a, b) => {
        const aHours = teacherTaughtHoursMap.get(String(a.id)) || 0;
        const bHours = teacherTaughtHoursMap.get(String(b.id)) || 0;
        if (aHours !== bHours) return aHours - bHours;
        const lvlDiff = Number(normalizeTeacherLevel(a.teacherLevel)) - Number(normalizeTeacherLevel(b.teacherLevel));
        if (lvlDiff !== 0) return lvlDiff;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  };

  // ========== HISTÓRICO DE PERMUTAS (ARMEIRO & ADMIN) ==========
  const [histTipoCurso, setHistTipoCurso] = useState<'FORMACAO' | 'ITINERANTE'>('FORMACAO');
  const [histFormacaoCurso, setHistFormacaoCurso] = useState('TODOS');
  const [histFormacaoTurma, setHistFormacaoTurma] = useState('TODAS');
  const [histItineranteCurso, setHistItineranteCurso] = useState('TODOS');
  const [histItineranteDept, setHistItineranteDept] = useState('TODOS');
  const [histProfessor, setHistProfessor] = useState('TODOS');
  const [histDateFrom, setHistDateFrom] = useState('');
  const [histDateTo, setHistDateTo] = useState('');
  const [histStatus, setHistStatus] = useState<
    'TODOS' | 'DEFERIDA' | 'INTEMPESTIVA' | 'INDEFERIDA' | 'DEVOLVIDA_CORRECAO' | 'PENDENTE'
  >('TODOS');
  const [histSearch, setHistSearch] = useState('');

  // Dynamic options for Histórico filters
  const histOptions = useMemo(() => {
    const formacaoCourses = new Set<string>();
    const formacaoTurmasByCourse = new Map<string, Set<string>>();
    const allFormacaoTurmas = new Set<string>();

    const itinCourses = new Set<string>();
    const itinDeptsByCourse = new Map<string, Set<string>>();
    const allItinDepts = new Set<string>();

    const profMap = new Map<string, string>(); // normName -> displayName

    // Seed with catalog courses too
    cftpCourses.forEach((c) => {
      if (c.name) formacaoCourses.add(c.name);
    });
    itineranteCourses.forEach((c) => {
      if (c.name) itinCourses.add(c.name);
      const d = c.locationDepartmentName || c.teachingDepartmentName || c.departmentName;
      if (d) {
        allItinDepts.add(d);
        if (c.name) {
          if (!itinDeptsByCourse.has(c.name)) itinDeptsByCourse.set(c.name, new Set());
          itinDeptsByCourse.get(c.name)!.add(d);
        }
      }
    });

    allPermutas.forEach((p) => {
      const cName = String(p.cursoNome || p.cursoModulo || '').trim();
      if (p.tipoCurso === 'ITINERANTE') {
        if (cName) itinCourses.add(cName);
        const dept = String(p.departamentoNome || '').trim();
        if (dept) {
          allItinDepts.add(dept);
          if (cName) {
            if (!itinDeptsByCourse.has(cName)) itinDeptsByCourse.set(cName, new Set());
            itinDeptsByCourse.get(cName)!.add(dept);
          }
        }
      } else {
        if (cName) formacaoCourses.add(cName);
        if (p.turmaCodigo) {
          allFormacaoTurmas.add(p.turmaCodigo);
          if (cName) {
            if (!formacaoTurmasByCourse.has(cName)) formacaoTurmasByCourse.set(cName, new Set());
            formacaoTurmasByCourse.get(cName)!.add(p.turmaCodigo);
          }
        }
      }
      if (p.solicitanteNome) profMap.set(normPersonName(p.solicitanteNome), p.solicitanteNome);
      if (p.substitutoNome) profMap.set(normPersonName(p.substitutoNome), p.substitutoNome);
    });

    turmasCftpList.forEach((t) => {
      const cObj = cftpCourses.find((c) => c.id === t.cursoId);
      const cName = cObj?.name || t.cftp;
      if (t.turma) {
        allFormacaoTurmas.add(t.turma);
        if (cName) {
          if (!formacaoTurmasByCourse.has(cName)) formacaoTurmasByCourse.set(cName, new Set());
          formacaoTurmasByCourse.get(cName)!.add(t.turma);
        }
      }
    });

    const turmasForSelectedFormacao =
      histFormacaoCurso !== 'TODOS'
        ? Array.from(formacaoTurmasByCourse.get(histFormacaoCurso) || allFormacaoTurmas).sort()
        : Array.from(allFormacaoTurmas).sort();

    const deptsForSelectedItin =
      histItineranteCurso !== 'TODOS'
        ? Array.from(itinDeptsByCourse.get(histItineranteCurso) || allItinDepts).sort()
        : Array.from(allItinDepts).sort();

    return {
      formacaoCourses: Array.from(formacaoCourses).sort(),
      formacaoTurmas: turmasForSelectedFormacao,
      itinCourses: Array.from(itinCourses).sort(),
      itinDepts: deptsForSelectedItin,
      professors: Array.from(profMap.entries())
        .map(([norm, name]) => ({ norm, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    };
  }, [allPermutas, cftpCourses, itineranteCourses, turmasCftpList, histFormacaoCurso, histItineranteCurso]);

  const filteredHistorico = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    const isPolicialTeacher = currentUser.role === 'Policial' && currentUser.isTeacher;
    return allPermutas.filter((p) => {
      if (p.tipoCurso !== histTipoCurso) return false;

      if (isPolicialTeacher && !isManager) {
        if (
          String(p.solicitanteUserId || '').trim() !== String(myUserId) &&
          String(p.substitutoUserId || '').trim() !== String(myUserId) &&
          normPersonName(p.solicitanteNome) !== myNormName &&
          normPersonName(p.substitutoNome) !== myNormName
        ) {
          return false;
        }
      }

      const cName = String(p.cursoNome || p.cursoModulo || '').trim();
      if (histTipoCurso === 'FORMACAO' || (histTipoCurso === 'TODOS' && p.tipoCurso !== 'ITINERANTE')) {
        if (histFormacaoCurso !== 'TODOS' && cName !== histFormacaoCurso) return false;
        if (histFormacaoTurma !== 'TODAS' && p.turmaCodigo !== histFormacaoTurma) return false;
      }
      if (histTipoCurso === 'ITINERANTE' || (histTipoCurso === 'TODOS' && p.tipoCurso === 'ITINERANTE')) {
        if (histItineranteCurso !== 'TODOS' && cName !== histItineranteCurso) return false;
        if (histItineranteDept !== 'TODOS' && String(p.departamentoNome || '') !== histItineranteDept) return false;
      }

      if (histProfessor !== 'TODOS') {
        const solNorm = normPersonName(p.solicitanteNome);
        const subNorm = normPersonName(p.substitutoNome);
        if (solNorm !== histProfessor && subNorm !== histProfessor) return false;
      }

      if (histDateFrom && p.dataAula < histDateFrom) return false;
      if (histDateTo && p.dataAula > histDateTo) return false;

      if (histStatus === 'INTEMPESTIVA') {
        if (!(p.status === 'DEFERIDA' && p.deferidaIntempestividade)) return false;
      } else if (histStatus !== 'TODOS' && p.status !== histStatus) {
        return false;
      }

      if (q) {
        const hay = [
          p.protocolo,
          p.cursoNome,
          p.cursoModulo,
          p.turmaCodigo,
          p.departamentoNome,
          p.solicitanteNome,
          p.substitutoNome,
          p.siglaDisciplina
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allPermutas,
    histTipoCurso,
    histFormacaoCurso,
    histFormacaoTurma,
    histItineranteCurso,
    histItineranteDept,
    histProfessor,
    histDateFrom,
    histDateTo,
    histStatus,
    histSearch
  ]);

  const historicoFormacao = useMemo(
    () => filteredHistorico.filter((p) => p.tipoCurso !== 'ITINERANTE'),
    [filteredHistorico]
  );
  const historicoItinerante = useMemo(
    () => filteredHistorico.filter((p) => p.tipoCurso === 'ITINERANTE'),
    [filteredHistorico]
  );

  // Porcentagem de permutas realizadas por professor
  const professorPercentStats = useMemo(() => {
    const totalFiltered = filteredHistorico.length;
    const statsMap = new Map<
      string,
      {
        norm: string;
        nome: string;
        solicitadasTotal: number;
        solicitadasFormacao: number;
        solicitadasItinerante: number;
        assumidasTotal: number;
        aulasEscaladas: number;
        percentSobreAulas: number | null;
        percentParticipacaoFiltro: number;
      }
    >();

    const ensure = (nome: string) => {
      const norm = normPersonName(nome);
      if (!norm) return null;
      if (!statsMap.has(norm)) {
        const sched = allScheduledCountByTeacherNorm.get(norm)?.total || 0;
        statsMap.set(norm, {
          norm,
          nome,
          solicitadasTotal: 0,
          solicitadasFormacao: 0,
          solicitadasItinerante: 0,
          assumidasTotal: 0,
          aulasEscaladas: sched,
          percentSobreAulas: null,
          percentParticipacaoFiltro: 0
        });
      }
      return statsMap.get(norm)!;
    };

    filteredHistorico.forEach((p) => {
      const sol = ensure(p.solicitanteNome);
      if (sol) {
        sol.solicitadasTotal += 1;
        if (p.tipoCurso === 'ITINERANTE') sol.solicitadasItinerante += 1;
        else sol.solicitadasFormacao += 1;
      }
      const sub = ensure(p.substitutoNome);
      if (sub) {
        sub.assumidasTotal += 1;
      }
    });

    const list = Array.from(statsMap.values())
      .map((s) => ({
        ...s,
        percentSobreAulas:
          s.aulasEscaladas > 0 ? Math.min(100, (s.solicitadasTotal / s.aulasEscaladas) * 100) : null,
        percentParticipacaoFiltro:
          totalFiltered > 0 ? (s.solicitadasTotal / totalFiltered) * 100 : 0
      }))
      .filter((s) => (histProfessor !== 'TODOS' ? s.norm === histProfessor : s.solicitadasTotal > 0))
      .sort((a, b) => b.solicitadasTotal - a.solicitadasTotal || a.nome.localeCompare(b.nome, 'pt-BR'));

    return list;
  }, [filteredHistorico, allScheduledCountByTeacherNorm, histProfessor]);

  // ========== HANDLERS ==========

  const handleCienteJoinha = async (permuta: GestaoCursosPermuta) => {
    setCienteBusyId(permuta.id);
    try {
      const res = await storage.darCientePermuta(permuta.id);
      if (!res.success) {
        showTopAlert(res.error || 'Não foi possível registrar ciência.', 'error');
        return;
      }
      showTopAlert(
        `Ciência registrada! Permuta ${permuta.protocolo} deferida e arquivada no Histórico.`,
        'success'
      );
      if (onRefresh) await onRefresh();
    } finally {
      setCienteBusyId(null);
    }
  };

  const openRecusaModal = (permuta: GestaoCursosPermuta) => {
    setRecusaTarget(permuta);
    setRecusaModo('DEVOLVER');
    setRecusaMotivo('');
  };

  const handleConfirmRecusa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recusaTarget) return;
    const trimmed = recusaMotivo.trim();
    if (!trimmed) {
      showTopAlert('Informe a justificativa ou o que precisa ser alterado (até 250 caracteres).', 'warning');
      return;
    }
    if (trimmed.length > 250) {
      showTopAlert('O texto deve ter no máximo 250 caracteres.', 'warning');
      return;
    }
    setRecusaSaving(true);
    try {
      const res = await storage.recusarOuDevolverPermuta(recusaTarget.id, {
        modo: recusaModo,
        motivo: trimmed
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao processar recusa.', 'error');
        return;
      }
      showTopAlert(
        recusaModo === 'DEVOLVER'
          ? `Solicitação ${recusaTarget.protocolo} devolvida aos professores para correção.`
          : `Permuta ${recusaTarget.protocolo} indeferida e movida ao Histórico.`,
        'success'
      );
      setRecusaTarget(null);
      setRecusaMotivo('');
      if (onRefresh) await onRefresh();
    } finally {
      setRecusaSaving(false);
    }
  };

  const openRequestModal = (lessons: ScheduledSwappableLesson[]) => {
    if (lessons.length === 0) return;
    setRequestModalLessons(lessons);
    setReqSubId('');
    setReqModo01('SUBSTITUIR_01');
    const first02 = lessons.find((l) => l.teacher02OnLesson)?.teacher02OnLesson || null;
    setReqProf02Id(first02?.userId || '');
    setReqProf02Nome(first02?.nome || '');
    setReqMotivo('');
    setReqPassword('');
  };

  const handleSubmitPermutaBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requestModalLessons.length === 0) return;
    if (!reqSubId) {
      showTopAlert('Selecione o professor substituto.', 'warning');
      return;
    }
    if (!reqPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para assinar a solicitação.', 'warning');
      return;
    }
    const anyPost01 = requestModalLessons.some((l) => l.myPost === '01');
    if (anyPost01 && reqModo01 === 'PROMOVER_02' && !reqProf02Nome.trim()) {
      showTopAlert('Informe qual professor 02 da aula assumirá como 01.', 'warning');
      return;
    }
    const chosenSub = userByIdMap.get(String(reqSubId));
    if (chosenSub) {
      const conflict = getSubstituteConflictStatus(chosenSub, requestModalLessons);
      if (conflict.blocked) {
        showTopAlert(`${chosenSub.name}: ${conflict.label}.`, 'warning');
        return;
      }
      const subHours = teacherTaughtHoursMap.get(String(chosenSub.id)) || 0;
      const permRefYear = (requestModalLessons[0]?.dataAula || '').slice(0, 4) || String(new Date().getFullYear());
      const activeAnnualLimit = storage.getFolhaHourLimitsForYear(permRefYear).horasAulaAno;
      if (subHours >= activeAnnualLimit && !reqConfirmOver240) {
        showTopAlert(
          `Usuário com horas aulas anuais atingida (${activeAnnualLimit} h/a). Confirme explicitamente que deseja prosseguir com esta movimentação.`,
          'warning'
        );
        return;
      }
    }

    setReqSaving(true);
    let okCount = 0;
    const errors: string[] = [];
    const created: GestaoCursosPermuta[] = [];
    try {
      for (const lesson of requestModalLessons) {
        const is01 = lesson.myPost === '01';
        const prof02Name =
          is01 && reqModo01 === 'PROMOVER_02'
            ? lesson.teacher02OnLesson?.nome || reqProf02Nome.trim()
            : undefined;
        const prof02Id =
          is01 && reqModo01 === 'PROMOVER_02'
            ? lesson.teacher02OnLesson?.userId || reqProf02Id || undefined
            : undefined;
        const requiredPost: TeacherLevel = is01
          ? reqModo01 === 'PROMOVER_02'
            ? '02'
            : '01'
          : lesson.myPost;

        const res = await storage.criarPermutaAula({
          password: reqPassword,
          substitutoUserId: reqSubId,
          tipoCurso: lesson.tipoCurso,
          departamentoId: lesson.departamentoId,
          departamentoNome: lesson.departamentoNome,
          periodoAula: lesson.periodoAula,
          postoSolicitante: lesson.myPost,
          modoSubstituicao01: is01 ? reqModo01 : undefined,
          professor02PromovidoUserId: prof02Id,
          professor02PromovidoNome: prof02Name,
          postoSubstituto: requiredPost,
          cursoId: lesson.cursoId,
          cursoNome: lesson.cursoNome,
          cursoModulo: lesson.cursoModulo,
          cursoAno: lesson.cursoAno,
          turmaId: lesson.turmaId,
          turmaCodigo: lesson.turmaCodigo,
          siglaDisciplina: lesson.sigla,
          disciplinaNome: lesson.disciplina,
          numeroAula: lesson.numeroAula,
          dataAula: lesson.isoDate,
          slotId: lesson.slotId,
          horarioInicio: lesson.horarioInicio,
          horarioFim: lesson.horarioFim,
          salaAula: lesson.sala,
          aulaChave: lesson.aulaChave,
          motivo: reqMotivo.trim() || undefined
        });
        if (res.success && res.permuta) {
          okCount++;
          created.push(res.permuta);
        } else {
          errors.push(`Aula ${lesson.numeroAula} (${lesson.turmaCodigo}): ${res.error || 'erro'}`);
        }
      }

      if (okCount > 0) {
        showTopAlert(
          okCount === 1
            ? `Permuta ${created[0].protocolo} solicitada com sucesso! Aguardando ciência do setor.`
            : `${okCount} permutas solicitadas com sucesso! Aguardando ciência do setor.`,
          'success'
        );
        setSelectedLessonKeys([]);
        setRequestModalLessons([]);
        setReqPassword('');
        if (onRefresh) await onRefresh();
      }
      if (errors.length > 0) {
        showTopAlert(errors.slice(0, 2).join(' | '), 'error');
      }
    } finally {
      setReqSaving(false);
    }
  };

  const handleSubstituteSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subSignTarget) return;
    if (!subSignPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica.', 'warning');
      return;
    }
    setSubSignSaving(true);
    try {
      const res = await storage.assinarOuIndeferirPermuta(subSignTarget.id, {
        password: subSignPassword,
        acao: 'ASSINAR'
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao assinar como substituto.', 'error');
        return;
      }
      showTopAlert(`Assinatura registrada na permuta ${subSignTarget.protocolo}!`, 'success');
      setSubSignTarget(null);
      setSubSignPassword('');
      if (onRefresh) await onRefresh();
    } finally {
      setSubSignSaving(false);
    }
  };

  const openFixModal = (p: GestaoCursosPermuta) => {
    setFixTarget(p);
    setFixSubId(String(p.substitutoUserId || ''));
    setFixModo01(p.modoSubstituicao01 === 'PROMOVER_02' ? 'PROMOVER_02' : 'SUBSTITUIR_01');
    setFixProf02Nome(String(p.professor02PromovidoNome || ''));
    setFixMotivo(String(p.motivo || ''));
    setFixPassword('');
  };

  const handleSubmitFix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixTarget) return;
    if (!fixSubId) {
      showTopAlert('Selecione o professor substituto.', 'warning');
      return;
    }
    if (!fixPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para assinar novamente a solicitação.', 'warning');
      return;
    }
    const is01 = (fixTarget.postoSolicitante || '03') === '01';
    if (is01 && fixModo01 === 'PROMOVER_02' && !fixProf02Nome.trim()) {
      showTopAlert('Informe qual professor 02 assumirá a aula como 01.', 'warning');
      return;
    }
    const chosenFixSub = userByIdMap.get(String(fixSubId));
    if (chosenFixSub && fixTarget) {
      const fixConflict = getSubstituteConflictStatus(
        chosenFixSub,
        [
          {
            aulaChave: fixTarget.aulaChave,
            isoDate: fixTarget.dataAula,
            horarioInicio: fixTarget.horarioInicio,
            horarioFim: fixTarget.horarioFim,
            slotId: fixTarget.slotId,
            teachersPresent: presentTeachersByKey.get(fixTarget.aulaChave) || []
          }
        ],
        fixTarget.id
      );
      if (fixConflict.blocked) {
        showTopAlert(`${chosenFixSub.name}: ${fixConflict.label}.`, 'warning');
        return;
      }
    }

    setFixSaving(true);
    try {
      const requiredPost: TeacherLevel = is01
        ? fixModo01 === 'PROMOVER_02'
          ? '02'
          : '01'
        : normalizeTeacherLevel(fixTarget.postoSolicitante);

      const res = await storage.corrigirPermuta(fixTarget.id, {
        password: fixPassword,
        substitutoUserId: fixSubId,
        postoSolicitante: normalizeTeacherLevel(fixTarget.postoSolicitante),
        modoSubstituicao01: is01 ? fixModo01 : undefined,
        professor02PromovidoNome: is01 && fixModo01 === 'PROMOVER_02' ? fixProf02Nome.trim() : undefined,
        postoSubstituto: requiredPost,
        motivo: fixMotivo.trim()
      });
      if (!res.success) {
        showTopAlert(res.error || 'Não foi possível aplicar a correção.', 'error');
        return;
      }
      showTopAlert(
        `Correção aplicada e assinada! Permuta ${fixTarget.protocolo} reenviada para Ciência de Permuta.`,
        'success'
      );
      setFixTarget(null);
      setFixPassword('');
      if (onRefresh) await onRefresh();
    } finally {
      setFixSaving(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (!deletePassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para confirmar a exclusão.', 'warning');
      return;
    }
    setDeleteSaving(true);
    try {
      const res = await storage.excluirPermuta(deleteTarget.id, {
        password: deletePassword,
        motivo: deleteMotivo.trim() || undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao excluir solicitação.', 'error');
        return;
      }
      showTopAlert(
        `Solicitação ${deleteTarget.protocolo} excluída e arquivada no Histórico como INDEFERIDA.`,
        'info'
      );
      setDeleteTarget(null);
      setDeleteMotivo('');
      setDeletePassword('');
      if (onRefresh) await onRefresh();
    } finally {
      setDeleteSaving(false);
    }
  };

  const handlePrintPermutas = (items: GestaoCursosPermuta[]) => {
    if (items.length === 0) {
      showTopAlert('Nenhuma permuta selecionada para impressão.', 'warning');
      return;
    }
    const html = buildPermutasOnePerPageHtml(items, presentTeachersByKey);
    printDocumentInPage(html);
  };

  // ========== SHARED CARD RENDERER (shows ALL required fields clearly) ==========
  const renderPermutaCard = (
    p: GestaoCursosPermuta,
    mode: 'ciencia' | 'historico' | 'minhas'
  ) => {
    const isItinerante = p.tipoCurso === 'ITINERANTE';
    const isIntempestiva = p.status === 'DEFERIDA' && Boolean(p.deferidaIntempestividade);
    const postoSol = p.postoSolicitante || '03';
    const postoSub = p.postoSubstituto || postoSol;
    const isPromocao02 = p.postoSolicitante === '01' && p.modoSubstituicao01 === 'PROMOVER_02';
    const periodo = derivePeriodoAula(p.horarioInicio, p.periodoAula);
    const isInvolved = p.solicitanteUserId === myUserId || p.substitutoUserId === myUserId;

    return (
      <div
        key={p.id}
        className={`rounded-2xl border p-4 transition-all ${
          isIntempestiva
            ? 'bg-orange-950/20 border-orange-500/40'
            : p.status === 'DEVOLVIDA_CORRECAO'
            ? 'bg-violet-950/20 border-violet-500/40'
            : p.status === 'DEFERIDA'
            ? 'bg-slate-900/90 border-emerald-500/30'
            : p.status === 'INDEFERIDA'
            ? 'bg-slate-900/80 border-red-500/30'
            : 'bg-slate-900/95 border-slate-700/80 hover:border-amber-500/50'
        }`}
      >
        {/* Top Row: Badges + Protocolo + Action Buttons */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide ${
                  isItinerante
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                }`}
              >
                {isItinerante ? <MapPin className="w-3 h-3" /> : <GraduationCap className="w-3 h-3" />}
                {isItinerante ? 'Curso Itinerante' : 'CFTP (Formação)'}
              </span>

              <span className="font-mono text-xs font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                {p.protocolo}
              </span>

              {p.status === 'PENDENTE' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Clock className="w-3 h-3" /> Pendente de Ciência
                </span>
              )}
              {p.status === 'DEFERIDA' && !isIntempestiva && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3" /> Deferida (Ciente)
                </span>
              )}
              {isIntempestiva && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-extrabold bg-orange-500/20 text-orange-300 border border-orange-400/50">
                  <AlertTriangle className="w-3.5 h-3.5" /> Deferida por Intempestividade da Recusa — Sem ciência da chefia
                </span>
              )}
              {p.status === 'DEVOLVIDA_CORRECAO' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-violet-500/20 text-violet-200 border border-violet-400/40">
                  <RotateCcw className="w-3 h-3" /> Devolvida para Correção
                </span>
              )}
              {p.status === 'INDEFERIDA' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-red-500/15 text-red-300 border border-red-500/30">
                  <XCircle className="w-3 h-3" /> {p.excluidaEm ? 'Indeferida (Excluída)' : 'Indeferida'}
                </span>
              )}
              {p.corrigidaEm && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  Corrigida em {formatTimestamp(p.corrigidaEm)}
                </span>
              )}
            </div>

            {/* Course Name + Turma + Aula + Departamento */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-bold text-white">
                {p.cursoNome || p.cursoModulo || (isItinerante ? 'Curso Itinerante' : 'CFTP')}
                {p.cursoAno ? ` (${p.cursoAno})` : ''}
              </span>
              <span className="text-slate-500">•</span>
              <span className="text-slate-200 font-semibold">Turma: {isItinerante ? p.turmaCodigo : formatCftpTurmaDisplay(p.turmaCodigo, p.cursoId)}</span>
              {isItinerante && p.departamentoNome && (
                <>
                  <span className="text-slate-500">•</span>
                  <span className="inline-flex items-center gap-1 text-cyan-300 text-xs font-semibold">
                    <Building2 className="w-3.5 h-3.5" /> {p.departamentoNome}
                  </span>
                </>
              )}
              <span className="text-slate-500">•</span>
              <span className="text-amber-300 font-bold">
                Aula {p.numeroAula} {p.siglaDisciplina ? `(${p.siglaDisciplina})` : ''}
              </span>
            </div>

            {/* Date, Time, Period */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <strong>Data:</strong> {formatIsoToBrDate(p.dataAula)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <strong>Hora:</strong> {p.horarioInicio || '—'} às {p.horarioFim || '—'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-semibold">
                Período: {periodo}
              </span>
              <span className="text-slate-400">
                Solicitada em: <strong className="text-slate-300">{formatTimestamp(p.criadoEm)}</strong>
              </span>
            </div>
          </div>

          {/* RIGHT ACTION CONTROLS */}
          <div className="flex items-center gap-2 shrink-0">
            {mode === 'ciencia' && p.status === 'PENDENTE' && isManager && (
              <>
                <button
                  type="button"
                  disabled={cienteBusyId === p.id}
                  onClick={() => handleCienteJoinha(p)}
                  title="Registrar Ciência e Deferir Permuta"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-extrabold text-xs shadow-lg shadow-blue-900/40 transition-all disabled:opacity-50"
                >
                  <ThumbsUp className="w-4 h-4 fill-white/20" />
                  {cienteBusyId === p.id ? 'Salvando...' : 'Ciente'}
                </button>
                <button
                  type="button"
                  disabled={cienteBusyId === p.id}
                  onClick={() => openRecusaModal(p)}
                  title="Recusar ou Devolver Permuta para Correção"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-red-600/90 hover:bg-red-500 active:scale-95 text-white shadow-lg shadow-red-900/40 transition-all disabled:opacity-50"
                >
                  <X className="w-5 h-5 stroke-[3]" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => handlePrintPermutas([p])}
              title="Imprimir Termo de Permuta (1 por folha)"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
          </div>
        </div>

        {/* Teachers Substitution Block */}
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Professor a ser Substituído
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-xs font-extrabold">
                {postoSol}
              </span>
              <span className="text-sm font-bold text-white truncate">{p.solicitanteNome}</span>
            </div>
            {p.solicitanteMasp && (
              <div className="text-[11px] text-slate-400 mt-0.5">MASP: {formatMasp(p.solicitanteMasp)}</div>
            )}
          </div>

          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Professor que irá Substituir
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono text-xs font-extrabold">
                {postoSub}
              </span>
              <span className="text-sm font-bold text-emerald-200 truncate">{p.substitutoNome}</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {p.substitutoMasp ? `MASP: ${formatMasp(p.substitutoMasp)} • ` : ''}
              {p.assinaturaSubstitutoEm
                ? `Substituto assinou em ${formatTimestamp(p.assinaturaSubstitutoEm)}`
                : 'Aguardando assinatura do substituto'}
            </div>
          </div>
        </div>

        {/* Explicit indicator: Prof 02 assumes class OR Direct Substitute */}
        <div
          className={`mt-2.5 px-3 py-2 rounded-xl border text-xs flex flex-wrap items-center gap-2 ${
            isPromocao02
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              : 'bg-slate-800/60 border-slate-700/70 text-slate-300'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
          {isPromocao02 ? (
            <span>
              <strong>Professor 02 assume a aula como 01:</strong>{' '}
              <strong className="text-amber-100">{p.professor02PromovidoNome || 'Professor 02 da aula'}</strong> sobe para{' '}
              <strong>01</strong> e <strong className="text-emerald-300">{p.substitutoNome}</strong> assume o posto{' '}
              <strong>02</strong>.
            </span>
          ) : (
            <span>
              <strong>Aula assumida diretamente por substituto:</strong>{' '}
              <strong className="text-emerald-300">{p.substitutoNome}</strong> assume diretamente o posto{' '}
              <strong>{postoSub}</strong> no lugar de <strong>{p.solicitanteNome}</strong> (posto <strong>{postoSol}</strong>).
            </span>
          )}
        </div>

        {/* Intempestividade details (explicit timestamps) */}
        {isIntempestiva && (
          <div className="mt-2.5 px-3 py-2.5 rounded-xl bg-orange-950/50 border border-orange-500/40 text-xs text-orange-200 space-y-1">
            <div className="font-bold text-orange-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Não houve ciência da chefia antes do início da aula (Deferida por intempestividade da recusa)
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-orange-100/90">
              <span>
                <strong>Solicitação entre usuários:</strong> {formatTimestamp(p.criadoEm)}
              </span>
              {p.assinaturaSubstitutoEm && (
                <span>
                  <strong>Aceite do substituto:</strong> {formatTimestamp(p.assinaturaSubstitutoEm)}
                </span>
              )}
              <span>
                <strong>Início da aula:</strong> {formatIsoToBrDate(p.dataAula)} às {p.horarioInicio || '08:00'}
              </span>
            </div>
          </div>
        )}

        {/* Ciência da chefia info (in Histórico) */}
        {p.status === 'DEFERIDA' && !isIntempestiva && p.assinaturaMeafNome && mode !== 'ciencia' && (
          <div className="mt-2.5 px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-200 flex flex-wrap items-center gap-2">
            <ThumbsUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Ciência registrada por <strong>{p.assinaturaMeafNome}</strong>
              {p.assinaturaMeafEm ? ` em ${formatTimestamp(p.assinaturaMeafEm)}` : ''}.
            </span>
          </div>
        )}

        {/* Devolvida para Correção details & Actions for involved users */}
        {p.status === 'DEVOLVIDA_CORRECAO' && (
          <div className="mt-2.5 p-3 rounded-xl bg-violet-950/50 border border-violet-500/40 space-y-2.5">
            <div className="text-xs text-violet-200">
              <div className="font-bold text-violet-300 flex items-center gap-1.5 mb-1">
                <RotateCcw className="w-3.5 h-3.5" />
                Devolvida para correção por {p.devolvidaPorNome || 'Chefia'}
                {p.devolvidaEm ? ` em ${formatTimestamp(p.devolvidaEm)}` : ''}:
              </div>
              <p className="text-sm text-white bg-slate-950/60 border border-violet-500/30 rounded-lg p-2.5">
                {p.devolvidaMotivo || 'Verifique os dados da solicitação e reenvie.'}
              </p>
            </div>
            {isInvolved && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openFixModal(p)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Aplicar Correção e Assinar Novamente
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(p);
                    setDeleteMotivo('');
                    setDeletePassword('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 text-xs font-bold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir Solicitação
                </button>
              </div>
            )}
          </div>
        )}

        {/* Indeferida / Excluída details */}
        {p.status === 'INDEFERIDA' && (
          <div className="mt-2.5 px-3 py-2 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200">
            <span className="font-bold text-red-300">
              {p.excluidaEm ? 'Excluída (arquivada como Indeferida)' : 'Motivo do Indeferimento'}:
            </span>{' '}
            {p.indeferidaMotivo || 'Sem justificativa informada.'}
            {p.indeferidaPorNome && (
              <span className="text-red-300/80">
                {' '}
                — {p.indeferidaPorNome} {p.indeferidaEm ? `(${formatTimestamp(p.indeferidaEm)})` : ''}
              </span>
            )}
          </div>
        )}

        {/* Motivo do solicitante */}
        {p.motivo && (
          <div className="mt-2 text-xs text-slate-400">
            <strong className="text-slate-300">Observação:</strong> {p.motivo}
          </div>
        )}

        {/* Action for pending substitute signature in 'minhas' tab */}
        {mode === 'minhas' && p.status === 'PENDENTE' && p.substitutoUserId === myUserId && !p.assinaturaSubstitutoHash && (
          <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSubSignTarget(p);
                setSubSignPassword('');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Assinar Aceite como Professor Substituto
            </button>
          </div>
        )}
      </div>
    );
  };

  // Eligible substitutes for Request Modal
  const requestModalSubject = requestModalLessons[0]?.sigla || mySubjectCode;
  const requestModalHasPost01 = requestModalLessons.some((l) => l.myPost === '01');
  const requestModalRequiredPost: TeacherLevel = useMemo(() => {
    if (requestModalLessons.length === 0) return '03';
    const posts = requestModalLessons.map((l) => {
      if (l.myPost === '01') return reqModo01 === 'PROMOVER_02' ? '02' : '01';
      return l.myPost;
    });
    // Strictest (lowest numeric) post among selected lessons
    const minNum = Math.min(...posts.map((p) => Number(p)));
    return String(minNum).padStart(2, '0') as TeacherLevel;
  }, [requestModalLessons, reqModo01]);

  const parseTimeToMinutes = (raw?: string | null): number | null => {
    const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };

  const timesOverlapClient = (
    startA?: string | null,
    endA?: string | null,
    startB?: string | null,
    endB?: string | null,
    slotA?: string | null,
    slotB?: string | null
  ): boolean => {
    const sA = parseTimeToMinutes(startA);
    const eA = parseTimeToMinutes(endA);
    const sB = parseTimeToMinutes(startB);
    const eB = parseTimeToMinutes(endB);
    if (sA !== null && eA !== null && sB !== null && eB !== null) {
      return sA < eB && sB < eA;
    }
    if (sA !== null && sB !== null) return Math.abs(sA - sB) < 90;
    if (slotA && slotB) return String(slotA).toLowerCase() === String(slotB).toLowerCase();
    return true;
  };

  const getSubstituteConflictStatus = (
    candidate: User,
    targetLessons: Array<{
      aulaChave: string;
      isoDate: string;
      horarioInicio?: string;
      horarioFim?: string;
      slotId?: string;
      teachersPresent?: LessonTeacherSlot[];
    }>,
    excludePermutaId?: string
  ): { blocked: boolean; reason: 'SAME_LESSON' | 'SAME_TIME' | null; label: string } => {
    const candId = String(candidate.id || '').trim();
    const candNorm = normPersonName(candidate.name);
    const isCand = (uid?: string | null, nome?: string | null) =>
      (Boolean(uid) && String(uid).trim() === candId) ||
      (Boolean(nome) && Boolean(candNorm) && normPersonName(nome) === candNorm);

    const activePermutas = allPermutas.filter(
      (p) =>
        (p.status === 'PENDENTE' || p.status === 'DEFERIDA') &&
        (!excludePermutaId || String(p.id) !== String(excludePermutaId))
    );

    const isEffectiveOnLesson = (aulaChave: string, baseTeachers: LessonTeacherSlot[]): boolean => {
      const permsForKey = activePermutas.filter((p) => p.aulaChave === aulaChave);
      // Já assumiu ou tem permuta pendente para assumir esta aula
      if (permsForKey.some((p) => isCand(p.substitutoUserId, p.substitutoNome))) {
        return true;
      }
      // Se estava na escala original, só sai se teve permuta DEFERIDA cedendo a aula
      const inOriginal = baseTeachers.some((t) => isCand(t.userId, t.nome));
      if (!inOriginal) return false;
      const ceded = permsForKey.some(
        (p) => p.status === 'DEFERIDA' && isCand(p.solicitanteUserId, p.solicitanteNome)
      );
      return !ceded;
    };

    // 1) Verifica primeiro se já está na MESMA aula
    for (const target of targetLessons) {
      const roster = target.teachersPresent || presentTeachersByKey.get(target.aulaChave) || [];
      if (isEffectiveOnLesson(target.aulaChave, roster)) {
        return { blocked: true, reason: 'SAME_LESSON', label: 'Está na mesma aula' };
      }
    }

    // 2) Verifica se está em OUTRA aula no mesmo horário (qualquer curso/turma ou permuta ativa)
    for (const target of targetLessons) {
      const sameDayLessons = allScheduledOccupancy.filter(
        (occ) => occ.isoDate === target.isoDate && occ.aulaChave !== target.aulaChave
      );
      for (const other of sameDayLessons) {
        if (
          timesOverlapClient(
            target.horarioInicio,
            target.horarioFim,
            other.horarioInicio,
            other.horarioFim,
            target.slotId,
            other.slotId
          ) &&
          isEffectiveOnLesson(other.aulaChave, other.teachers)
        ) {
          const tName = other.turmaCodigo || 'Turma';
          return { blocked: true, reason: 'SAME_TIME', label: `Estará na aula: ${tName}` };
        }
      }

      const conflictPermuta = activePermutas.find(
        (p) =>
          p.dataAula === target.isoDate &&
          p.aulaChave !== target.aulaChave &&
          isCand(p.substitutoUserId, p.substitutoNome) &&
          timesOverlapClient(
            target.horarioInicio,
            target.horarioFim,
            p.horarioInicio,
            p.horarioFim,
            target.slotId,
            p.slotId
          )
      );
      if (conflictPermuta) {
        const tName = conflictPermuta.turmaCodigo || 'Turma';
        return { blocked: true, reason: 'SAME_TIME', label: `Estará na aula: ${tName}` };
      }
    }

    return { blocked: false, reason: null, label: '' };
  };

  const requestEligibleSubs = useMemo(
    () =>
      getEligibleSubstitutes(
        requestModalSubject,
        myUserId,
        requestModalLessons[0]?.tipoCurso,
        requestModalLessons[0]?.cursoId
      ),
    [requestModalSubject, myUserId, requestModalLessons, allUsers, teacherTaughtHoursMap, cftpCourses]
  );

  const fixModalRequiredPost: TeacherLevel = useMemo(() => {
    if (!fixTarget) return '03';
    const pSol = normalizeTeacherLevel(fixTarget.postoSolicitante);
    if (pSol === '01') return fixModo01 === 'PROMOVER_02' ? '02' : '01';
    return pSol;
  }, [fixTarget, fixModo01]);

  const fixEligibleSubs = useMemo(
    () =>
      fixTarget
        ? getEligibleSubstitutes(
            fixTarget.siglaDisciplina || mySubjectCode,
            String(fixTarget.solicitanteUserId || ''),
            fixTarget.tipoCurso,
            fixTarget.cursoId
          )
        : [],
    [fixTarget, mySubjectCode, allUsers, teacherTaughtHoursMap, cftpCourses]
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white tracking-tight">Permutas CFTP</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {isManager
                ? 'Gestão de Ciência de Permutas, suas solicitações e Histórico completo de Cursos de Formação (CFTP) e Cursos Itinerantes.'
                : 'Solicite permutas de suas aulas futuras (CFTP ou Curso Itinerante), acompanhe devoluções para correção e assine substituições.'}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {isManager && (
            <button
              type="button"
              onClick={() => setActiveTab('ciencia')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                activeTab === 'ciencia'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <ThumbsUp className="w-4 h-4" />
              Ciência de Permuta
              {pendingCienciaPermutas.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-amber-400 text-slate-950">
                  {pendingCienciaPermutas.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('minhas')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
              activeTab === 'minhas'
                ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-900/30'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
            }`}
          >
            <Calendar className="w-4 h-4" />
            {isManager ? 'Minhas Permutas' : 'Solicitar / Minhas Permutas'}
            {myReturnedPermutas.length + myPendingAsSubstitute.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-violet-500 text-white">
                {myReturnedPermutas.length + myPendingAsSubstitute.length}
              </span>
            )}
          </button>

          {isManager && (
            <button
              type="button"
              onClick={() => setActiveTab('historico')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                activeTab === 'historico'
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <History className="w-4 h-4" />
              Histórico de Permutas
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-950/40 text-slate-200">
                {allPermutas.length}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: CIÊNCIA DE PERMUTA (ARMEIRO / ADMINISTRADOR — INÍCIO PADRÃO)  */}
      {/* ===================================================================== */}
      {activeTab === 'ciencia' && isManager && (
        <div className="space-y-5">
          {/* Info bar + Filters */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCienciaTipoFilter('FORMACAO')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  cienciaTipoFilter === 'FORMACAO'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                CFTP — Formação ({pendingCienciaFormacao.length})
              </button>
              <button
                type="button"
                onClick={() => setCienciaTipoFilter('ITINERANTE')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  cienciaTipoFilter === 'ITINERANTE'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Curso Itinerante ({pendingCienciaItinerante.length})
              </button>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cienciaSearch}
                onChange={(e) => setCienciaSearch(e.target.value)}
                placeholder="Buscar protocolo, turma, professor..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="rounded-xl bg-blue-950/30 border border-blue-500/30 px-4 py-3 text-xs text-blue-200 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <span>
              Exibindo <strong>exclusivamente permutas pendentes de ciência</strong>. Clique no{' '}
              <strong>Joinha</strong> para deferir imediatamente (as deferidas vão automaticamente para o{' '}
              <strong>Histórico</strong>) ou no <strong>X vermelho</strong> para devolver para correção (até 250
              caracteres) ou recusar. Permutas não analisadas antes do início da aula são deferidas automaticamente
              por intempestividade da recusa.
            </span>
          </div>

          {pendingCienciaPermutas.length === 0 ? (
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-10 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
              <p className="text-sm font-bold text-white">Nenhuma permuta pendente de ciência no momento.</p>
              <p className="text-xs text-slate-400 mt-1">
                Todas as permutas deferidas ou indeferidas ficam registradas na aba Histórico de Permutas.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Seção CFTP */}
              {(cienciaTipoFilter === 'TODOS' || cienciaTipoFilter === 'FORMACAO') && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                      <GraduationCap className="w-4 h-4" />
                      Cursos de Formação — CFTP ({pendingCienciaFormacao.length})
                    </h2>
                  </div>
                  {pendingCienciaFormacao.length === 0 ? (
                    <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 text-xs text-slate-400">
                      Nenhuma permuta pendente de ciência em Cursos de Formação (CFTP).
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pendingCienciaFormacao.map((p) => renderPermutaCard(p, 'ciencia'))}
                    </div>
                  )}
                </div>
              )}

              {/* Seção Curso Itinerante */}
              {(cienciaTipoFilter === 'TODOS' || cienciaTipoFilter === 'ITINERANTE') && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                      <MapPin className="w-4 h-4" />
                      Cursos Itinerantes ({pendingCienciaItinerante.length})
                    </h2>
                  </div>
                  {pendingCienciaItinerante.length === 0 ? (
                    <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 text-xs text-slate-400">
                      Nenhuma permuta pendente de ciência em Cursos Itinerantes.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pendingCienciaItinerante.map((p) => renderPermutaCard(p, 'ciencia'))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: SOLICITAR / MINHAS PERMUTAS (POLICIAL + PRÓPRIAS ARMEIRO/ADM) */}
      {/* ===================================================================== */}
      {activeTab === 'minhas' && (
        <div className="space-y-6">
          {/* Permutas Devolvidas para Correção (Prioridade Máxima) */}
          {myReturnedPermutas.length > 0 && (
            <div className="rounded-2xl bg-violet-950/25 border border-violet-500/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-violet-200 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-violet-400" />
                  Permutas Devolvidas para Correção ({myReturnedPermutas.length})
                </h2>
                <span className="text-[11px] text-violet-300">
                  Aplique a correção e assine novamente ou exclua a solicitação
                </span>
              </div>
              <div className="space-y-3">
                {myReturnedPermutas.map((p) => renderPermutaCard(p, 'minhas'))}
              </div>
            </div>
          )}

          {/* Permutas Aguardando Minha Assinatura como Substituto */}
          {myPendingAsSubstitute.length > 0 && (
            <div className="rounded-2xl bg-emerald-950/20 border border-emerald-500/35 p-4 space-y-3">
              <h2 className="text-sm font-extrabold text-emerald-200 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-400" />
                Permutas Aguardando Sua Assinatura como Substituto ({myPendingAsSubstitute.length})
              </h2>
              <div className="space-y-3">
                {myPendingAsSubstitute.map((p) => renderPermutaCard(p, 'minhas'))}
              </div>
            </div>
          )}

          {/* Aulas Futuras Disponíveis para Permuta (CFTP + Curso Itinerante) */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-amber-400" />
                  Minhas Aulas Futuras para Permuta ({filteredUpcomingLessons.length})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Apenas aulas que ainda vão acontecer (CFTP e Curso Itinerante). Selecione uma ou mais aulas para solicitar permuta.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedLessonKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = upcomingLessons.filter((l) => selectedLessonKeys.includes(l.key));
                      openRequestModal(chosen);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow-lg"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Solicitar Permuta ({selectedLessonKeys.length} selecionada{selectedLessonKeys.length > 1 ? 's' : ''})
                  </button>
                )}
              </div>
            </div>

            {/* Filter controls for upcoming lessons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(['FORMACAO', 'ITINERANTE'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSolicitarTipoFilter(t)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      solicitarTipoFilter === t
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {t === 'FORMACAO' ? 'CFTP' : 'Curso Itinerante'}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={solicitarSearch}
                  onChange={(e) => setSolicitarSearch(e.target.value)}
                  placeholder="Filtrar turma, curso, data..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {filteredUpcomingLessons.length === 0 ? (
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-8 text-center text-xs text-slate-400">
                Nenhuma aula futura encontrada em sua escala docente.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredUpcomingLessons.map((lesson) => {
                  const isSelected = selectedLessonKeys.includes(lesson.key);
                  return (
                    <div
                      key={lesson.key}
                      className={`rounded-xl border p-3.5 transition-all ${
                        isSelected
                          ? 'bg-amber-500/10 border-amber-500/50'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {lesson.canRequestPermuta && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedLessonKeys((prev) =>
                                  prev.includes(lesson.key)
                                    ? prev.filter((k) => k !== lesson.key)
                                    : [...prev, lesson.key]
                                )
                              }
                              className="mt-0.5 text-amber-400 hover:text-amber-300"
                              title="Selecionar aula para permuta em lote"
                            >
                              {isSelected ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-slate-500" />}
                            </button>
                          )}

                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                  lesson.tipoCurso === 'ITINERANTE'
                                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                    : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                                }`}
                              >
                                {lesson.tipoCurso === 'ITINERANTE' ? 'Curso Itinerante' : 'CFTP'}
                              </span>
                              <span className="text-sm font-bold text-white">{lesson.cursoNome}</span>
                              <span className="text-xs font-semibold text-slate-300">Turma {lesson.tipoCurso === 'ITINERANTE' ? lesson.turmaCodigo : formatCftpTurmaDisplay(lesson.turmaCodigo, lesson.cursoId)}</span>
                              {lesson.tipoCurso === 'ITINERANTE' && lesson.departamentoNome && (
                                <span className="text-xs text-cyan-300 font-semibold">• {lesson.departamentoNome}</span>
                              )}
                              <span className="text-xs font-bold text-amber-300">
                                Aula {lesson.numeroAula} ({lesson.sigla})
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 font-mono text-[11px] font-bold">
                                Seu Posto: {lesson.myPost}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                              <span>
                                <strong>Data:</strong> {lesson.brDate}
                              </span>
                              <span>
                                <strong>Horário:</strong> {lesson.horarioInicio} – {lesson.horarioFim} ({lesson.periodoAula})
                              </span>
                              {lesson.sala && (
                                <span>
                                  <strong>Local:</strong> {lesson.sala}
                                </span>
                              )}
                            </div>

                            {/* Other teachers present */}
                            {lesson.otherTeachers.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <span className="text-[11px] text-slate-400 font-semibold">Outros professores na aula:</span>
                                {lesson.otherTeachers.map((t, i) => (
                                  <span
                                    key={`${t.nome}-${i}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] text-slate-200"
                                  >
                                    <span className="font-mono font-bold text-amber-300">{t.post}</span>
                                    <span>{t.nome}</span>
                                  </span>
                                ))}
                              </div>
                            )}

                            {lesson.myPendingPermuta && (
                              <div className="text-xs text-amber-300 font-semibold pt-1">
                                Permuta {lesson.myPendingPermuta.protocolo} pendente de ciência ({lesson.myPendingPermuta.solicitanteNome} → {lesson.myPendingPermuta.substitutoNome}).
                              </div>
                            )}
                            {lesson.myReturnedPermuta && (
                              <div className="text-xs text-violet-300 font-semibold pt-1">
                                Permuta {lesson.myReturnedPermuta.protocolo} devolvida para correção — verifique o bloco acima.
                              </div>
                            )}
                            {lesson.myApprovedPermuta && (
                              <div className="text-xs text-emerald-300 font-semibold pt-1">
                                Permuta {lesson.myApprovedPermuta.protocolo} deferida ({lesson.myApprovedPermuta.solicitanteNome} → {lesson.myApprovedPermuta.substitutoNome}).
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {lesson.canRequestPermuta && (
                            <button
                              type="button"
                              onClick={() => openRequestModal([lesson])}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition-colors"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              Solicitar Permuta
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Minhas Permutas Registradas (Acompanhamento + Impressão 1 por folha) */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-emerald-400" />
                Minhas Solicitações e Substituições ({myInvolvedPermutas.length})
              </h2>
              {myInvolvedPermutas.length > 0 && (
                <button
                  type="button"
                  onClick={() => handlePrintPermutas(myInvolvedPermutas)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir Todas (1 por folha)
                </button>
              )}
            </div>

            {myInvolvedPermutas.length === 0 ? (
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
                Você ainda não possui solicitações de permuta registradas.
              </div>
            ) : (
              <div className="space-y-3">
                {myInvolvedPermutas.map((p) => renderPermutaCard(p, 'minhas'))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: HISTÓRICO DE PERMUTAS (ARMEIRO / ADMINISTRADOR)               */}
      {/* ===================================================================== */}
      {activeTab === 'historico' && isManager && (
        <div className="space-y-5">
          {/* Filtros Avançados */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Filter className="w-4 h-4 text-emerald-400" />
                Filtros do Histórico de Permutas
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHistTipoCurso('TODOS');
                    setHistFormacaoCurso('TODOS');
                    setHistFormacaoTurma('TODAS');
                    setHistItineranteCurso('TODOS');
                    setHistItineranteDept('TODOS');
                    setHistProfessor('TODOS');
                    setHistDateFrom('');
                    setHistDateTo('');
                    setHistStatus('TODOS');
                    setHistSearch('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  Limpar Filtros
                </button>
                {filteredHistorico.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handlePrintPermutas(filteredHistorico)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Imprimir Filtradas ({filteredHistorico.length})
                  </button>
                )}
              </div>
            </div>

            {/* Modalidade Selector */}
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'FORMACAO', label: 'Curso de Formação (CFTP)' },
                { id: 'ITINERANTE', label: 'Curso Itinerante' }
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHistTipoCurso(opt.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    histTipoCurso === opt.id
                      ? opt.id === 'ITINERANTE'
                        ? 'bg-cyan-600 text-white'
                        : 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Filter Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Curso de Formação + Turma */}
              {histTipoCurso !== 'ITINERANTE' && (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-300 mb-1">
                      Curso de Formação (CFTP)
                    </label>
                    <select
                      value={histFormacaoCurso}
                      onChange={(e) => {
                        setHistFormacaoCurso(e.target.value);
                        setHistFormacaoTurma('TODAS');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      <option value="TODOS">Todos os Cursos de Formação</option>
                      {histOptions.formacaoCourses.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-300 mb-1">
                      Turma (Formação)
                    </label>
                    <select
                      value={histFormacaoTurma}
                      onChange={(e) => setHistFormacaoTurma(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      <option value="TODAS">Todas as Turmas</option>
                      {histOptions.formacaoTurmas.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* Curso Itinerante + Departamento */}
              {histTipoCurso !== 'FORMACAO' && (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-cyan-300 mb-1">
                      Curso Itinerante
                    </label>
                    <select
                      value={histItineranteCurso}
                      onChange={(e) => {
                        setHistItineranteCurso(e.target.value);
                        setHistItineranteDept('TODOS');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      <option value="TODOS">Todos os Cursos Itinerantes</option>
                      {histOptions.itinCourses.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-cyan-300 mb-1">
                      Departamento (Itinerante)
                    </label>
                    <select
                      value={histItineranteDept}
                      onChange={(e) => setHistItineranteDept(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      <option value="TODOS">Todos os Departamentos</option>
                      {histOptions.itinDepts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* Professor */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Professor</label>
                <select
                  value={histProfessor}
                  onChange={(e) => setHistProfessor(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="TODOS">Todos os Professores</option>
                  {histOptions.professors.map((pr) => (
                    <option key={pr.norm} value={pr.norm}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Período */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Período — Data Início</label>
                <input
                  type="date"
                  value={histDateFrom}
                  onChange={(e) => setHistDateFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Período — Data Fim</label>
                <input
                  type="date"
                  value={histDateTo}
                  onChange={(e) => setHistDateTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              {/* Status */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Situação</label>
                <select
                  value={histStatus}
                  onChange={(e) => setHistStatus(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="TODOS">Todas as Situações</option>
                  <option value="DEFERIDA">Deferidas (Todas)</option>
                  <option value="INTEMPESTIVA">Deferidas por Intempestividade</option>
                  <option value="INDEFERIDA">Indeferidas / Excluídas</option>
                  <option value="DEVOLVIDA_CORRECAO">Devolvidas para Correção</option>
                  <option value="PENDENTE">Pendentes</option>
                </select>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                placeholder="Pesquisar por protocolo, professor, curso, turma ou departamento..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500"
              />
            </div>
          </div>

          {/* Indicador de Porcentagem de Permutas Realizadas por Professor */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-400" />
                Porcentagem de Permutas Realizadas por Professor
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span>
                  Total no filtro: <strong className="text-white">{filteredHistorico.length}</strong>
                </span>
                <span>
                  CFTP: <strong className="text-indigo-300">{historicoFormacao.length}</strong>
                </span>
                <span>
                  Itinerante: <strong className="text-cyan-300">{historicoItinerante.length}</strong>
                </span>
              </div>
            </div>

            {professorPercentStats.length === 0 ? (
              <p className="text-xs text-slate-400">
                Sem registros suficientes no filtro atual para calcular a porcentagem por professor.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {professorPercentStats.map((st) => {
                  const primaryPct =
                    st.percentSobreAulas !== null ? st.percentSobreAulas : st.percentParticipacaoFiltro;
                  return (
                    <div
                      key={st.norm}
                      className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">{st.nome}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {st.solicitadasTotal} permuta{st.solicitadasTotal !== 1 ? 's' : ''} solicitada
                            {st.solicitadasTotal !== 1 ? 's' : ''} ({st.solicitadasFormacao} CFTP •{' '}
                            {st.solicitadasItinerante} Itin.)
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-base font-black text-amber-400">
                            {primaryPct.toFixed(1).replace('.', ',')}%
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {st.percentSobreAulas !== null
                              ? `de ${st.aulasEscaladas} aulas`
                              : 'do histórico filtrado'}
                          </div>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400"
                          style={{ width: `${Math.max(4, Math.min(100, primaryPct))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>Participação no filtro: {st.percentParticipacaoFiltro.toFixed(1).replace('.', ',')}%</span>
                        <span>Assumiu como substituto: {st.assumidasTotal}x</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Lista de Resultados do Histórico (Separado Formação e Itinerante) */}
          {filteredHistorico.length === 0 ? (
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-10 text-center text-xs text-slate-400">
              Nenhuma permuta encontrada com os filtros selecionados.
            </div>
          ) : (
            <div className="space-y-6">
              {(histTipoCurso === 'TODOS' || histTipoCurso === 'FORMACAO') && (
                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4" />
                    Histórico — Cursos de Formação / CFTP ({historicoFormacao.length})
                  </h3>
                  {historicoFormacao.length === 0 ? (
                    <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 text-xs text-slate-400">
                      Nenhuma permuta de Curso de Formação (CFTP) encontrada para este filtro.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {historicoFormacao.map((p) => renderPermutaCard(p, 'historico'))}
                    </div>
                  )}
                </div>
              )}

              {(histTipoCurso === 'TODOS' || histTipoCurso === 'ITINERANTE') && (
                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                    <MapPin className="w-4 h-4" />
                    Histórico — Cursos Itinerantes ({historicoItinerante.length})
                  </h3>
                  {historicoItinerante.length === 0 ? (
                    <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 text-xs text-slate-400">
                      Nenhuma permuta de Curso Itinerante encontrada para este filtro.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {historicoItinerante.map((p) => renderPermutaCard(p, 'historico'))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: RECUSAR / DEVOLVER SOLICITAÇÃO (X VERMELHO — ATÉ 250 CHARS) */}
      {/* ===================================================================== */}
      {recusaTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center">
                  <XCircle className="w-5 h-5 text-red-400" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">Recusar / Devolver Solicitação</h3>
                  <p className="text-[11px] text-slate-400">
                    {recusaTarget.protocolo} • {recusaTarget.solicitanteNome} → {recusaTarget.substitutoNome}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRecusaTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRecusa} className="p-5 space-y-4">
              {/* Toggle: Devolver para correção (Ícone destacado) vs Indeferir */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRecusaModo('DEVOLVER')}
                  className={`flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-xl border text-xs font-extrabold transition-all ${
                    recusaModo === 'DEVOLVER'
                      ? 'bg-violet-600/25 border-violet-400 text-violet-100 shadow-lg shadow-violet-950/50'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <RotateCcw className="w-5 h-5 text-violet-300" />
                  Devolver para Correção
                </button>
                <button
                  type="button"
                  onClick={() => setRecusaModo('INDEFERIR')}
                  className={`flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-xl border text-xs font-extrabold transition-all ${
                    recusaModo === 'INDEFERIR'
                      ? 'bg-red-600/25 border-red-400 text-red-100 shadow-lg shadow-red-950/50'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <XCircle className="w-5 h-5 text-red-400" />
                  Recusar Definitivamente
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-200">
                    {recusaModo === 'DEVOLVER'
                      ? 'O que deseja que seja alterado na solicitação?'
                      : 'Motivo da recusa definitiva (indeferimento)'}
                  </label>
                  <span
                    className={`text-[11px] font-mono font-bold ${
                      recusaMotivo.length > 230 ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {recusaMotivo.length}/250
                  </span>
                </div>
                <textarea
                  rows={4}
                  maxLength={250}
                  required
                  value={recusaMotivo}
                  onChange={(e) => setRecusaMotivo(e.target.value.slice(0, 250))}
                  placeholder={
                    recusaModo === 'DEVOLVER'
                      ? 'Descreva em até 250 caracteres a alteração necessária para os professores corrigirem e assinarem novamente...'
                      : 'Informe o motivo da recusa em até 250 caracteres...'
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-400"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecusaTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={recusaSaving || !recusaMotivo.trim()}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs font-extrabold transition-colors disabled:opacity-50 ${
                    recusaModo === 'DEVOLVER'
                      ? 'bg-violet-600 hover:bg-violet-500'
                      : 'bg-red-600 hover:bg-red-500'
                  }`}
                >
                  {recusaModo === 'DEVOLVER' ? (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      {recusaSaving ? 'Devolvendo...' : 'Devolver Solicitação'}
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" />
                      {recusaSaving ? 'Indeferindo...' : 'Confirmar Recusa'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: SOLICITAR PERMUTA (1 OU MÚLTIPLAS AULAS)                    */}
      {/* ===================================================================== */}
      {requestModalLessons.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Indicar Professor Substituto e Assinar Solicitação
                </h3>
                <p className="text-[11px] text-slate-400">
                  {requestModalLessons.length === 1
                    ? `${requestModalLessons[0].cursoNome} • Turma ${requestModalLessons[0].tipoCurso === 'ITINERANTE' ? requestModalLessons[0].turmaCodigo : formatCftpTurmaDisplay(requestModalLessons[0].turmaCodigo, requestModalLessons[0].cursoId)} • Aula ${requestModalLessons[0].numeroAula} (${requestModalLessons[0].brDate})`
                    : `${requestModalLessons.length} aulas selecionadas para permuta`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRequestModalLessons([])}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPermutaBatch} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Regra especial Professor 01 */}
              {requestModalHasPost01 && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3.5 space-y-3">
                  <div className="text-xs font-extrabold text-amber-300">
                    Você atua como Professor 01 nesta aula — Como será feita a substituição?
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReqModo01('SUBSTITUIR_01')}
                      className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                        reqModo01 === 'SUBSTITUIR_01'
                          ? 'bg-amber-500/20 border-amber-400 text-white font-bold'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400'
                      }`}
                    >
                      Substituir diretamente por outro Professor 01
                    </button>
                    <button
                      type="button"
                      onClick={() => setReqModo01('PROMOVER_02')}
                      className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                        reqModo01 === 'PROMOVER_02'
                          ? 'bg-amber-500/20 border-amber-400 text-white font-bold'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400'
                      }`}
                    >
                      Professor 02 da aula assume como 01 e indico substituto para 02
                    </button>
                  </div>

                  {reqModo01 === 'PROMOVER_02' && (
                    <div>
                      <label className="block text-[11px] font-bold text-amber-200 mb-1">
                        Nome do Professor 02 da aula que assumirá como 01
                      </label>
                      <input
                        type="text"
                        required
                        value={reqProf02Nome}
                        onChange={(e) => setReqProf02Nome(e.target.value)}
                        placeholder="Nome do Professor 02 previsto na aula"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-xs text-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Seleção do Professor Substituto */}
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Professor Substituto ({requestModalSubject || 'Matéria vinculada'}) — Posto necessário:{' '}
                  <span className="text-amber-300 font-mono">{requestModalRequiredPost}</span>
                </label>
                {(() => {
                  const evaluatedSubs = requestEligibleSubs.map((u) => {
                    const lvl = normalizeTeacherLevel(u.teacherLevel);
                    const levelOk = canTeacherLevelAssumePost(lvl, requestModalRequiredPost);
                    const conflict = getSubstituteConflictStatus(u, requestModalLessons);
                    const canPick = levelOk && !conflict.blocked;
                    const suffix = conflict.blocked
                      ? ` — ${conflict.label}`
                      : !levelOk
                        ? ` — Incompatível c/ posto ${requestModalRequiredPost}`
                        : '';
                    return { u, lvl, levelOk, conflict, canPick, suffix };
                  });
                  const conflictedSubs = evaluatedSubs.filter((x) => x.conflict.blocked);
                  return (
                    <>
                      <select
                        required
                        value={reqSubId}
                        onChange={(e) => {
                          setReqSubId(e.target.value);
                          setReqConfirmOver240(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="">Selecione o professor substituto...</option>
                        {evaluatedSubs.map(({ u, lvl, canPick, suffix }) => {
                          const taughtHours = teacherTaughtHoursMap.get(String(u.id)) || 0;
                          return (
                            <option key={u.id} value={u.id} disabled={!canPick}>
                              [{lvl}] {u.name} {u.masp ? `(${formatMasp(u.masp)})` : ''} — {taughtHours}H ministradas
                              {suffix}
                            </option>
                          );
                        })}
                      </select>
                      {(() => {
                        const selSub = evaluatedSubs.find((x) => String(x.u.id) === String(reqSubId));
                        if (!selSub) return null;
                        const permRefYear = (requestModalLessons[0]?.dataAula || '').slice(0, 4) || String(new Date().getFullYear());
                        const activeAnnualLimit = storage.getFolhaHourLimitsForYear(permRefYear).horasAulaAno;
                        const activeAnnualWarn = getAnnualHourThresholds(activeAnnualLimit).nearWarningMin;
                        const selHours = teacherTaughtHoursMap.get(String(selSub.u.id)) || 0;
                        const suggestedAlts = evaluatedSubs
                          .filter(
                            (x) =>
                              x.canPick &&
                              x.u.id !== selSub.u.id &&
                              (teacherTaughtHoursMap.get(String(x.u.id)) || 0) <= activeAnnualWarn
                          )
                          .slice(0, 4);
                        return (
                          <div className="mt-2 space-y-2">
                            {selHours > activeAnnualWarn && (
                              <div className="rounded-xl bg-orange-950/50 border border-orange-500/40 p-2.5 text-[11px] text-orange-200 space-y-1.5">
                                <div className="font-bold">
                                  Professor com carga anual elevada (
                                  <span className={getAnnualHourColorClass(selHours, activeAnnualLimit)}>
                                    {selHours} h/a
                                  </span>{' '}
                                  &gt; {activeAnnualWarn} h/a). Sugestão de substituição (mesma portaria e numérica compatível):
                                </div>
                                {suggestedAlts.length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {suggestedAlts.map((alt) => {
                                      const altH = teacherTaughtHoursMap.get(String(alt.u.id)) || 0;
                                      return (
                                        <button
                                          key={`sug-${alt.u.id}`}
                                          type="button"
                                          onClick={() => {
                                            setReqSubId(String(alt.u.id));
                                            setReqConfirmOver240(false);
                                          }}
                                          className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 font-semibold transition"
                                        >
                                          [{alt.lvl}] {alt.u.name} ({altH} h/a)
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="text-orange-300/80">
                                    Nenhum outro docente compatível abaixo de {activeAnnualWarn} h/a disponível nesta portaria/horário.
                                  </div>
                                )}
                              </div>
                            )}
                            {selHours >= activeAnnualLimit && (
                              <label className="flex items-start gap-2 rounded-xl bg-red-950/60 border border-red-500/60 p-3 text-xs text-red-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={reqConfirmOver240}
                                  onChange={(e) => setReqConfirmOver240(e.target.checked)}
                                  className="mt-0.5 rounded border-red-400 bg-slate-950 text-red-500 focus:ring-red-500"
                                />
                                <span>
                                  <strong className="text-red-300 uppercase">
                                    Usuário com horas aulas anuais atingida ({selHours}/{activeAnnualLimit} h/a).
                                  </strong>{' '}
                                  Confirmo que, mesmo assim, desejo realizar esta movimentação.
                                </span>
                              </label>
                            )}
                          </div>
                        );
                      })()}
                      {conflictedSubs.length > 0 && (
                        <div className="mt-2 rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Professores impedidos neste horário ({conflictedSubs.length})
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {conflictedSubs.map(({ u, lvl, conflict }) => (
                              <span
                                key={`conf-${u.id}`}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                                  conflict.reason === 'SAME_LESSON'
                                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                                    : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                }`}
                              >
                                <span className="font-mono text-[10px] opacity-80">[{lvl}]</span>
                                <span>{u.name}</span>
                                <span className="opacity-70">•</span>
                                <span className="font-bold">{conflict.label}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
                <p className="text-[11px] text-slate-400 mt-1">
                  Regra de numérica: 01 assume 01–04 • 02 assume 02–04 • 03 assume 03–04 • 04 assume 04.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">Motivo / Observação (opcional)</label>
                <textarea
                  rows={2}
                  value={reqMotivo}
                  onChange={(e) => setReqMotivo(e.target.value)}
                  placeholder="Motivo da permuta..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Senha Eletrônica para Assinar Solicitação
                </label>
                <input
                  type="password"
                  required
                  value={reqPassword}
                  onChange={(e) => setReqPassword(e.target.value)}
                  placeholder="Digite sua senha do sistema"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRequestModalLessons([])}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={reqSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {reqSaving ? 'Enviando...' : 'Assinar e Enviar Permuta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: ASSINAR COMO SUBSTITUTO                                     */}
      {/* ===================================================================== */}
      {subSignTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Assinar Aceite como Professor Substituto</h3>
              <button
                type="button"
                onClick={() => setSubSignTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubstituteSign} className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-slate-300 space-y-1">
                <div><strong>Protocolo:</strong> {subSignTarget.protocolo}</div>
                <div><strong>Curso / Turma:</strong> {subSignTarget.cursoNome || subSignTarget.cursoModulo} • {subSignTarget.tipoCurso === 'ITINERANTE' ? subSignTarget.turmaCodigo : formatCftpTurmaDisplay(subSignTarget.turmaCodigo, subSignTarget.cursoId)}</div>
                <div><strong>Data / Hora:</strong> {formatIsoToBrDate(subSignTarget.dataAula)} • {subSignTarget.horarioInicio}–{subSignTarget.horarioFim}</div>
                <div><strong>Solicitante:</strong> [{subSignTarget.postoSolicitante || '03'}] {subSignTarget.solicitanteNome}</div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">Sua Senha Eletrônica</label>
                <input
                  type="password"
                  required
                  value={subSignPassword}
                  onChange={(e) => setSubSignPassword(e.target.value)}
                  placeholder="Digite sua senha para assinar o aceite"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubSignTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={subSignSaving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  {subSignSaving ? 'Assinando...' : 'Confirmar Assinatura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: CORRIGIR PERMUTA DEVOLVIDA E ASSINAR NOVAMENTE              */}
      {/* ===================================================================== */}
      {fixTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-violet-500/40 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-white">Corrigir Solicitação e Assinar Novamente</h3>
                <p className="text-[11px] text-violet-300">
                  {fixTarget.protocolo} • {fixTarget.cursoNome || fixTarget.cursoModulo} • Turma {fixTarget.tipoCurso === 'ITINERANTE' ? fixTarget.turmaCodigo : formatCftpTurmaDisplay(fixTarget.turmaCodigo, fixTarget.cursoId)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFixTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFix} className="p-5 space-y-4">
              {fixTarget.devolvidaMotivo && (
                <div className="rounded-xl bg-violet-950/50 border border-violet-500/40 p-3 text-xs text-violet-100">
                  <div className="font-bold text-violet-300 mb-1">
                    Alteração solicitada por {fixTarget.devolvidaPorNome || 'Chefia'}:
                  </div>
                  <p>{fixTarget.devolvidaMotivo}</p>
                </div>
              )}

              {(fixTarget.postoSolicitante || '03') === '01' && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 space-y-2.5">
                  <div className="text-xs font-bold text-amber-300">Modo de Substituição (Professor 01)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFixModo01('SUBSTITUIR_01')}
                      className={`p-2 rounded-lg border text-xs ${
                        fixModo01 === 'SUBSTITUIR_01'
                          ? 'bg-amber-500/20 border-amber-400 text-white font-bold'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      Substituir por outro 01
                    </button>
                    <button
                      type="button"
                      onClick={() => setFixModo01('PROMOVER_02')}
                      className={`p-2 rounded-lg border text-xs ${
                        fixModo01 === 'PROMOVER_02'
                          ? 'bg-amber-500/20 border-amber-400 text-white font-bold'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      Prof. 02 assume como 01
                    </button>
                  </div>
                  {fixModo01 === 'PROMOVER_02' && (
                    <input
                      type="text"
                      required
                      value={fixProf02Nome}
                      onChange={(e) => setFixProf02Nome(e.target.value)}
                      placeholder="Nome do Professor 02 que assumirá como 01"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-xs text-white"
                    />
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Professor Substituto (Posto necessário: <span className="text-amber-300 font-mono">{fixModalRequiredPost}</span>)
                </label>
                {(() => {
                  const fixLessonTarget = [
                    {
                      aulaChave: fixTarget.aulaChave,
                      isoDate: fixTarget.dataAula,
                      horarioInicio: fixTarget.horarioInicio,
                      horarioFim: fixTarget.horarioFim,
                      slotId: fixTarget.slotId,
                      teachersPresent: presentTeachersByKey.get(fixTarget.aulaChave) || []
                    }
                  ];
                  const evaluatedFixSubs = fixEligibleSubs.map((u) => {
                    const lvl = normalizeTeacherLevel(u.teacherLevel);
                    const levelOk = canTeacherLevelAssumePost(lvl, fixModalRequiredPost);
                    const conflict = getSubstituteConflictStatus(u, fixLessonTarget, fixTarget.id);
                    const canPick = levelOk && !conflict.blocked;
                    const suffix = conflict.blocked
                      ? ` — ${conflict.label}`
                      : !levelOk
                        ? ` — Incompatível c/ posto ${fixModalRequiredPost}`
                        : '';
                    return { u, lvl, canPick, conflict, suffix };
                  });
                  return (
                    <select
                      required
                      value={fixSubId}
                      onChange={(e) => setFixSubId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      <option value="">Selecione o professor substituto...</option>
                      {evaluatedFixSubs.map(({ u, lvl, canPick, suffix }) => {
                        const taughtHours = teacherTaughtHoursMap.get(String(u.id)) || 0;
                        return (
                          <option key={u.id} value={u.id} disabled={!canPick}>
                            [{lvl}] {u.name} {u.masp ? `(${formatMasp(u.masp)})` : ''} — {taughtHours}H ministradas
                            {suffix}
                          </option>
                        );
                      })}
                    </select>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">Observação / Justificativa Corrigida</label>
                <textarea
                  rows={2}
                  value={fixMotivo}
                  onChange={(e) => setFixMotivo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Senha Eletrônica para Assinar Novamente
                </label>
                <input
                  type="password"
                  required
                  value={fixPassword}
                  onChange={(e) => setFixPassword(e.target.value)}
                  placeholder="Digite sua senha para assinar e reenviar"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFixTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={fixSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {fixSaving ? 'Salvando...' : 'Aplicar Correção e Assinar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: EXCLUIR SOLICITAÇÃO (REGISTRADA NO HISTÓRICO COMO INDEFERIDA)*/}
      {/* ===================================================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-red-500/40 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-400" />
                <h3 className="text-sm font-extrabold text-white">Excluir Solicitação de Permuta</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4">
              <div className="rounded-xl bg-red-950/35 border border-red-500/30 p-3 text-xs text-red-200">
                Atenção: mesmo excluída, esta solicitação ({deleteTarget.protocolo}) permanecerá registrada no{' '}
                <strong>Histórico de Permutas</strong> com status <strong>INDEFERIDA</strong> constando o motivo.
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-200">Motivo da exclusão (opcional)</label>
                  <span className="text-[11px] font-mono text-slate-400">{deleteMotivo.length}/250</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={250}
                  value={deleteMotivo}
                  onChange={(e) => setDeleteMotivo(e.target.value.slice(0, 250))}
                  placeholder="Descreva o motivo da desistência/exclusão..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">Senha Eletrônica</label>
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Digite sua senha para confirmar a exclusão"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={deleteSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleteSaving ? 'Excluindo...' : 'Confirmar Exclusão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {refreshing && (
        <div className="fixed bottom-4 right-4 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 shadow-lg">
          Sincronizando permutas...
        </div>
      )}
    </div>
  );
};
