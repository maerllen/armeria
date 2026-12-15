import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosPermuta,
  TeacherLevel,
  normalizeTeacherLevel,
  canTeacherLevelAssumePost,
  isMeafUnitObj
} from '../types';
import { storage } from '../services/storage';
import { formatMasp, formatTimestamp } from '../utils/masks';
import {
  normCftpTurmaKey,
  normPersonName,
  normalizeSubjectCode,
  formatIsoToBrDate
} from '../utils/cftpScheduleFormat';
import {
  escapeHtmlText,
  printDocumentInPage,
  buildStandardDocumentTitle
} from '../utils/printHelper';
import { showTopAlert } from './TopLayerAlert';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import {
  ArrowLeftRight,
  CheckCircle2,
  XCircle,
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
  AlertTriangle
} from 'lucide-react';

export interface PainelPermutasAulasProps {
  currentUser: User;
  cftpCourses: AcademyCourse[];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  turmasCftpList: TurmaCftp[];
  initialTab?: 'solicitar' | 'assinaturas' | 'historico';
  onRefresh?: () => Promise<void> | void;
}

const SLOT_DEF: Record<string, { order: number; title: string; start: string; end: string }> = {
  slot1: { order: 1, title: '1º Horário', start: '08:00', end: '09:40' },
  slot2: { order: 2, title: '2º Horário', start: '10:00', end: '11:40' },
  slot3: { order: 3, title: '3º Horário', start: '14:00', end: '15:40' },
  slot4: { order: 4, title: '4º Horário', start: '16:00', end: '17:40' },
  slot5: { order: 5, title: '5º Horário', start: '18:00', end: '19:40' }
};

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

function parseLessonEndMs(isoDate: string, horarioFim: string): number {
  const parts = isoDate.split('-').map(Number);
  const tParts = horarioFim.split(':').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
  const hh = Number.isFinite(tParts[0]) ? tParts[0] : 23;
  const mm = Number.isFinite(tParts[1]) ? tParts[1] : 59;
  return new Date(parts[0], parts[1] - 1, parts[2], hh, mm, 59, 999).getTime();
}

export function canUserViewHistoricoPermutas(user: User | null | undefined): boolean {
  if (!user) return false;
  const active = String(user.activeRole || user.role || '');
  if (active === 'Armeiro' || active === 'Administrador' || active === 'Geral') return true;
  if (Array.isArray(user.roles)) {
    return user.roles.some((r) => r === 'Armeiro' || r === 'Administrador' || r === 'Geral');
  }
  return false;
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
  cursoId: string;
  cursoNome: string;
  cursoModulo: string;
  cursoAno: number;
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
  sala: string;
  teachersPresent: LessonTeacherSlot[];
  otherTeachers: LessonTeacherSlot[];
  myPost: TeacherLevel;
  teacher02OnLesson: LessonTeacherSlot | null;
  assignedToMe: boolean;
  canRequestPermuta: boolean;
  myPendingPermuta: GestaoCursosPermuta | null;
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
      const statusLabel =
        p.status === 'DEFERIDA'
          ? 'DEFERIDA'
          : p.status === 'INDEFERIDA'
          ? 'INDEFERIDA'
          : 'PENDENTE DE ASSINATURAS';
      const statusColor =
        p.status === 'DEFERIDA'
          ? '#047857'
          : p.status === 'INDEFERIDA'
          ? '#b91c1c'
          : '#b45309';

      const roster = presentTeachersByKey?.get(p.aulaChave) || [];
      const rosterHtml =
        roster.length > 0
          ? roster
              .map(
                (t) =>
                  `<span class="roster-chip"><strong>Posto ${escapeHtmlText(t.post)}:</strong> ${escapeHtmlText(t.nome)} (Nível ${escapeHtmlText(t.teacherLevel)})</span>`
              )
              .join(' ')
          : '<span style="color:#64748b;">Conforme escala oficial da equipe vinculada à aula.</span>';

      const postoSol = p.postoSolicitante || '03';
      const postoSub = p.postoSubstituto || postoSol;
      const isPromocao02 = p.postoSolicitante === '01' && p.modoSubstituicao01 === 'PROMOVER_02';

      const chainHtml = isPromocao02
        ? `
          <div class="box box-highlight">
            <div class="box-title">Cadeia de Substituição — Professor 01 (Promoção do 02)</div>
            <p style="margin:4px 0 0;font-size:12px;line-height:1.5;">
              <strong>1. Professor 01 (Solicitante que sai):</strong> ${escapeHtmlText(p.solicitanteNome)} ${p.solicitanteMasp ? `(MASP: ${escapeHtmlText(formatMasp(p.solicitanteMasp))})` : ''}<br/>
              <strong>2. Professor 02 da aula que assume como 01:</strong> ${escapeHtmlText(p.professor02PromovidoNome || 'Não informado')}<br/>
              <strong>3. Professor Substituto indicado para assumir como 02:</strong> ${escapeHtmlText(p.substitutoNome)} ${p.substitutoMasp ? `(MASP: ${escapeHtmlText(formatMasp(p.substitutoMasp))})` : ''}
            </p>
          </div>
        `
        : `
          <div class="grid-2">
            <div class="box">
              <div class="box-title">Professor Solicitante (Sai — Posto ${escapeHtmlText(postoSol)})</div>
              <div class="box-value">${escapeHtmlText(p.solicitanteNome)}</div>
              <div class="box-sub">MASP: ${escapeHtmlText(p.solicitanteMasp ? formatMasp(p.solicitanteMasp) : 'Não informado')}</div>
            </div>
            <div class="box">
              <div class="box-title">Professor Substituto (Assume — Posto ${escapeHtmlText(postoSub)})</div>
              <div class="box-value">${escapeHtmlText(p.substitutoNome)}</div>
              <div class="box-sub">MASP: ${escapeHtmlText(p.substitutoMasp ? formatMasp(p.substitutoMasp) : 'Não informado')}</div>
            </div>
          </div>
        `;

      return `
        <section class="permuta-page">
          <header class="doc-header">
            <div class="header-left">
              <div class="org-title">ACADEMIA DE POLÍCIA CIVIL DE MINAS GERAIS — ACADEPOL</div>
              <div class="doc-title">TERMO DE SOLICITAÇÃO E REGISTRO DE PERMUTA DE AULA</div>
              <div class="doc-sub">Regime de Escala Docente — Cursos de Formação Técnico-Profissional (CFTP)</div>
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
                <td><strong>Curso / Módulo:</strong> ${escapeHtmlText(p.cursoModulo || p.cursoNome || 'CFTP')} ${p.cursoAno ? `(${escapeHtmlText(p.cursoAno)})` : ''}</td>
                <td><strong>Disciplina:</strong> ${escapeHtmlText(p.disciplinaNome || p.siglaDisciplina || '—')} (${escapeHtmlText(p.siglaDisciplina || '—')})</td>
              </tr>
              <tr>
                <td><strong>Turma:</strong> ${escapeHtmlText(formatCftpTurmaDisplay(p.turmaCodigo, p.cursoId))}</td>
                <td><strong>Número da Aula:</strong> Aula ${escapeHtmlText(p.numeroAula)}</td>
              </tr>
              <tr>
                <td><strong>Data da Aula:</strong> ${escapeHtmlText(formatIsoToBrDate(p.dataAula))}</td>
                <td><strong>Horário / Sala:</strong> ${escapeHtmlText(p.horarioInicio || '—')} às ${escapeHtmlText(p.horarioFim || '—')}${p.salaAula ? ` — ${escapeHtmlText(p.salaAula)}` : ''}</td>
              </tr>
            </table>
          </div>

          ${chainHtml}

          <div class="box">
            <div class="box-title">Professores Previstos / Presentes na Aula</div>
            <div style="margin-top:6px;font-size:11.5px;line-height:1.6;">${rosterHtml}</div>
          </div>

          ${
            p.motivo
              ? `<div class="box">
                   <div class="box-title">Motivo / Observação da Solicitação</div>
                   <div style="margin-top:4px;font-size:12px;">${escapeHtmlText(p.motivo)}</div>
                 </div>`
              : ''
          }

          ${
            p.status === 'INDEFERIDA'
              ? `<div class="box" style="border-color:#fca5a5;background:#fef2f2;">
                   <div class="box-title" style="color:#b91c1c;">Registro de Indeferimento</div>
                   <div style="margin-top:4px;font-size:12px;color:#7f1d1d;">
                     <strong>Indeferida por:</strong> ${escapeHtmlText(p.indeferidaPorNome || '—')} em ${escapeHtmlText(p.indeferidaEm ? formatTimestamp(p.indeferidaEm) : '—')}<br/>
                     <strong>Motivo:</strong> ${escapeHtmlText(p.indeferidaMotivo || '—')}
                   </div>
                 </div>`
              : ''
          }

          <div class="signatures-grid">
            <div class="sig-card">
              <div class="sig-role">1. Assinatura Eletrônica — Solicitante</div>
              <div class="sig-name">${escapeHtmlText(p.solicitanteNome)}</div>
              <div class="sig-meta">
                ${
                  p.assinaturaSolicitanteHash
                    ? `Assinado em ${escapeHtmlText(formatTimestamp(p.assinaturaSolicitanteEm || p.criadoEm))}<br/>Hash: <code>${escapeHtmlText(p.assinaturaSolicitanteHash.slice(0, 24))}</code>`
                    : 'Pendente de assinatura'
                }
              </div>
            </div>
            <div class="sig-card">
              <div class="sig-role">2. Assinatura Eletrônica — Substituto</div>
              <div class="sig-name">${escapeHtmlText(p.substitutoNome)}</div>
              <div class="sig-meta">
                ${
                  p.assinaturaSubstitutoHash
                    ? `Assinado em ${escapeHtmlText(formatTimestamp(p.assinaturaSubstitutoEm || ''))}<br/>Hash: <code>${escapeHtmlText(p.assinaturaSubstitutoHash.slice(0, 24))}</code>`
                    : 'Aguardando assinatura eletrônica do substituto'
                }
              </div>
            </div>
            <div class="sig-card">
              <div class="sig-role">3. Autorização Eletrônica — Setor MEAF</div>
              <div class="sig-name">${escapeHtmlText(p.assinaturaMeafNome || 'Aguardando validação MEAF')}</div>
              <div class="sig-meta">
                ${
                  p.assinaturaMeafHash
                    ? `Autorizado em ${escapeHtmlText(formatTimestamp(p.assinaturaMeafEm || ''))}<br/>Hash: <code>${escapeHtmlText(p.assinaturaMeafHash.slice(0, 24))}</code>`
                    : 'Aguardando assinatura eletrônica do setor MEAF'
                }
              </div>
            </div>
          </div>

          <footer class="doc-footer">
            <span>Permuta ${idx + 1} de ${items.length} • Documento válido exclusivamente para a aula especificada (não altera a composição da equipe)</span>
            <span>Emitido em ${escapeHtmlText(generatedAt)}</span>
          </footer>
        </section>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
  <html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtmlText(buildStandardDocumentTitle('Termo de Permuta de Aula', String(items.length)))}</title>
    <style>
      @page { size: A4 portrait; margin: 14mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; background: #fff; }
      .permuta-page {
        page-break-after: always;
        break-after: page;
        padding: 4px 2px;
        min-height: 255mm;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .permuta-page:last-child { page-break-after: auto; break-after: auto; }
      .doc-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 14px;
        border-bottom: 2px solid #0f172a;
        padding-bottom: 10px;
      }
      .org-title { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; color: #334155; }
      .doc-title { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 2px; }
      .doc-sub { font-size: 11px; color: #475569; margin-top: 2px; }
      .header-right { text-align: right; min-width: 170px; }
      .proto-label { font-size: 9px; font-weight: 700; color: #64748b; letter-spacing: 0.06em; }
      .proto-value { font-family: monospace; font-size: 14px; font-weight: 800; color: #0f172a; }
      .status-pill {
        display: inline-block;
        margin-top: 4px;
        padding: 2px 8px;
        border: 1.5px solid #0f172a;
        border-radius: 4px;
        font-size: 10px;
        font-weight: 800;
      }
      .box {
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 10px 12px;
        background: #f8fafc;
      }
      .box-highlight {
        border-color: #d97706;
        background: #fffbeb;
      }
      .box-title {
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #475569;
      }
      .box-value { font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 4px; }
      .box-sub { font-size: 11px; color: #475569; margin-top: 2px; }
      .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .info-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12px; }
      .info-table td { padding: 4px 6px 4px 0; vertical-align: top; }
      .roster-chip {
        display: inline-block;
        padding: 2px 7px;
        margin: 2px 4px 2px 0;
        border: 1px solid #cbd5e1;
        border-radius: 4px;
        background: #fff;
        font-size: 11px;
      }
      .signatures-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 10px;
        margin-top: 8px;
      }
      .sig-card {
        border: 1px solid #94a3b8;
        border-radius: 8px;
        padding: 10px;
        background: #ffffff;
        min-height: 92px;
      }
      .sig-role { font-size: 9.5px; font-weight: 800; text-transform: uppercase; color: #334155; }
      .sig-name { font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 6px; }
      .sig-meta { font-size: 10px; color: #475569; margin-top: 6px; line-height: 1.4; }
      .sig-meta code { font-family: monospace; font-size: 9.5px; color: #0f172a; }
      .doc-footer {
        margin-top: auto;
        padding-top: 10px;
        border-top: 1px solid #cbd5e1;
        display: flex;
        justify-content: space-between;
        font-size: 9.5px;
        color: #64748b;
      }
    </style>
  </head>
  <body>${pagesHtml}</body>
  </html>`;
}

export const PainelPermutasAulas: React.FC<PainelPermutasAulasProps> = ({
  currentUser,
  cftpCourses,
  equipesCftpList,
  designacoesCftpList,
  turmasCftpList,
  initialTab = 'solicitar',
  onRefresh
}) => {
  const [syncTick, setSyncTick] = useState(0);
  useEffect(() => {
    const unsub = storage.subscribe(() => setSyncTick((t) => t + 1));
    return unsub;
  }, []);
  void syncTick;

  const allUsers = storage.getAllUsers();
  const allUnscopedTeachers = storage.getProfessorUsersUnscoped();
  const units = storage.getAllUnits();
  const permutas = storage.getGestaoCursosPermutas();
  const aulaSessoes = storage.getGestaoCursosAulasSessoes();

  const canViewHistorico = canUserViewHistoricoPermutas(currentUser);
  const currentUserUnit = units.find((u) => u.id === currentUser.unitId);
  const isMeafUser =
    currentUser.unitId === 'unit-acad-meaf' ||
    isMeafUnitObj(currentUserUnit);

  const [activeTab, setActiveTab] = useState<'solicitar' | 'assinaturas' | 'historico'>(
    initialTab === 'historico' && !canViewHistorico ? 'solicitar' : initialTab
  );

  useEffect(() => {
    if (initialTab === 'historico' && !canViewHistorico) {
      setActiveTab('solicitar');
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, canViewHistorico]);

  // --- Estado: Solicitar Permuta (suporta seleção múltipla + lógica professor 01) ---
  const [reqCourseId, setReqCourseId] = useState<string>('TODOS');
  const [reqSearch, setReqSearch] = useState<string>('');
  const [selectedLessonKeys, setSelectedLessonKeys] = useState<string[]>([]);
  const [modoSubstituicao01, setModoSubstituicao01] = useState<'SUBSTITUIR_01' | 'PROMOVER_02'>('SUBSTITUIR_01');
  const [customProf02ByLesson, setCustomProf02ByLesson] = useState<Record<string, { userId?: string; nome: string }>>({});
  const [selectedSubstituteId, setSelectedSubstituteId] = useState<string>('');
  const [reqMotivo, setReqMotivo] = useState<string>('');
  const [reqPassword, setReqPassword] = useState<string>('');
  const [submittingReq, setSubmittingReq] = useState<boolean>(false);
  const [lastCreatedPermutas, setLastCreatedPermutas] = useState<GestaoCursosPermuta[]>([]);

  // --- Estado: Modal Assinar / Indeferir ---
  const [actionModal, setActionModal] = useState<{
    permuta: GestaoCursosPermuta;
    acao: 'ASSINAR' | 'INDEFERIR';
  } | null>(null);
  const [actionPassword, setActionPassword] = useState<string>('');
  const [actionMotivoIndef, setActionMotivoIndef] = useState<string>('');
  const [submittingAction, setSubmittingAction] = useState<boolean>(false);

  // --- Estado: Histórico de Permutas (Armeiro & Admin) ---
  const [histFilterMode, setHistFilterMode] = useState<'USUARIO' | 'TURMA'>('USUARIO');
  const [histUserId, setHistUserId] = useState<string>('TODOS');
  const [histAno, setHistAno] = useState<string>('TODOS');
  const [histModulo, setHistModulo] = useState<string>('TODOS');
  const [histTurma, setHistTurma] = useState<string>('TODAS');
  const [histStatus, setHistStatus] = useState<'TODOS' | 'DEFERIDA' | 'PENDENTE' | 'INDEFERIDA'>('TODOS');

  const userLookupById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of allUsers) map.set(u.id, u);
    for (const u of allUnscopedTeachers) map.set(u.id, u);
    return map;
  }, [allUsers, allUnscopedTeachers]);

  const userLookupByNormName = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of allUsers) {
      const k = normPersonName(u.name);
      if (k) map.set(k, u);
    }
    for (const u of allUnscopedTeachers) {
      const k = normPersonName(u.name);
      if (k && !map.has(k)) map.set(k, u);
    }
    return map;
  }, [allUsers, allUnscopedTeachers]);

  const closedSessionKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of aulaSessoes) {
      if (s.status === 'ENCERRADA') {
        if (s.aulaChave) set.add(s.aulaChave);
        set.add(`${s.dataAula}|${normCftpTurmaKey(s.turmaCodigo)}|${Number(s.numeroAula)}`);
      }
    }
    return set;
  }, [aulaSessoes]);

  // --- Aulas FUTURAS/EM ANDAMENTO em que o usuário está vinculado como professor OU possui permuta deferida/pendente ---
  const { upcomingVisibleLessons, rosterMapByAulaChave } = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    const nowMs = Date.now();
    const list: ScheduledSwappableLesson[] = [];
    const rosterMap = new Map<string, LessonTeacherSlot[]>();
    const seen = new Set<string>();

    const matchesUser = (id?: string | null, nome?: string | null) =>
      Boolean(
        (uid && id && String(id).trim() === uid) ||
          (uNameNorm && nome && normPersonName(nome) === uNameNorm)
      );

    for (const course of cftpCourses) {
      const rawRows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];
      const courseAno = Number((course.startDate || '').slice(0, 4)) || new Date().getFullYear();
      const courseModulo = String(course.module || course.name || '').trim();

      const sortedRows = rawRows
        .map((r) => ({
          r,
          iso: normalizeIso(r.data),
          slotId: normalizeSlotId(r.horario),
          turmaKey: normCftpTurmaKey(r.turma),
          sigla: String(r.sigla || '').trim().toUpperCase()
        }))
        .filter((x) => x.iso && x.turmaKey && x.sigla)
        .sort(
          (a, b) =>
            a.iso.localeCompare(b.iso) ||
            SLOT_DEF[a.slotId].order - SLOT_DEF[b.slotId].order ||
            a.turmaKey.localeCompare(b.turmaKey)
        );

      const seqCounter = new Map<string, number>();

      for (const item of sortedRows) {
        const seqKey = `${item.turmaKey}|${item.sigla}`;
        const aulaNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, aulaNum);

        const dedupKey = `${course.id}|${item.iso}|${item.slotId}|${item.turmaKey}|${item.sigla}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const turmaObj = turmasCftpList.find(
          (t) => t.cursoId === course.id && normCftpTurmaKey(t.turma) === item.turmaKey
        );
        const turmaCodigo = turmaObj?.turma || String(item.r.turma || '').trim();
        const slotMeta = SLOT_DEF[item.slotId];

        const matchedDesigs = designacoesCftpList.filter((d) => {
          if (d.cursoId !== course.id) return false;
          if (normCftpTurmaKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeIso(d.primeiraAula || '');
          const u = normalizeIso(d.ultimaAula || '');
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        // Montar escala inicial de professores da aula com posto 01..04
        const rosterSlots: LessonTeacherSlot[] = [];
        const seenNames = new Set<string>();
        for (const d of matchedDesigs) {
          const eq = equipesCftpList.find((e) => e.id === d.equipeId);
          const rawSlots = [
            { post: '01' as TeacherLevel, id: eq?.equipe01Id, nome: d.equipe01 || eq?.equipe01 },
            { post: '02' as TeacherLevel, id: eq?.equipe02Id, nome: d.equipe02 || eq?.equipe02 },
            { post: '03' as TeacherLevel, id: eq?.equipe03Id, nome: d.equipe03 || eq?.equipe03 },
            { post: '04' as TeacherLevel, id: eq?.equipe04Id, nome: d.equipe04 || eq?.equipe04 },
            { post: '04' as TeacherLevel, id: eq?.equipe05Id, nome: d.equipe05 || eq?.equipe05 },
            { post: '04' as TeacherLevel, id: eq?.equipe06Id, nome: d.equipe06 || eq?.equipe06 }
          ];
          for (const rs of rawSlots) {
            const cleanNome = String(rs.nome || '').trim();
            if (!cleanNome) continue;
            const normN = normPersonName(cleanNome);
            if (seenNames.has(normN)) continue;
            seenNames.add(normN);
            const matchedUser = (rs.id ? userLookupById.get(rs.id) : undefined) || userLookupByNormName.get(normN);
            rosterSlots.push({
              post: rs.post,
              userId: matchedUser?.id || rs.id || undefined,
              nome: matchedUser?.name || cleanNome,
              teacherLevel: normalizeTeacherLevel(matchedUser?.teacherLevel),
              isMe: matchesUser(matchedUser?.id || rs.id, matchedUser?.name || cleanNome)
            });
          }
        }

        // Permutas associadas a esta aula
        const permutasForLesson = permutas.filter((p) => {
          if (p.aulaChave === dedupKey) return true;
          return (
            p.dataAula === item.iso &&
            normCftpTurmaKey(p.turmaCodigo) === item.turmaKey &&
            Number(p.numeroAula) === aulaNum &&
            (!p.siglaDisciplina || String(p.siglaDisciplina).trim().toUpperCase() === item.sigla) &&
            (!p.cursoId || p.cursoId === course.id)
          );
        });

        const approvedForLesson = permutasForLesson.filter((p) => p.status === 'DEFERIDA');
        const pendingForLesson = permutasForLesson.filter((p) => p.status === 'PENDENTE');

        // Aplica permutas deferidas sobre a escala de professores presentes
        let assignedToMe = rosterSlots.some((s) => s.isMe);
        let cededByMe = false;
        let assumedByMe = false;

        for (const perm of approvedForLesson) {
          const isSol = matchesUser(perm.solicitanteUserId, perm.solicitanteNome);
          const isSub = matchesUser(perm.substitutoUserId, perm.substitutoNome);
          if (isSol) {
            assignedToMe = false;
            cededByMe = true;
          }
          if (isSub) {
            assignedToMe = true;
            assumedByMe = true;
            cededByMe = false;
          }

          const subUserObj =
            (perm.substitutoUserId ? userLookupById.get(perm.substitutoUserId) : undefined) ||
            userLookupByNormName.get(normPersonName(perm.substitutoNome));

          const solIdx = rosterSlots.findIndex(
            (s) =>
              (perm.solicitanteUserId && s.userId === perm.solicitanteUserId) ||
              normPersonName(s.nome) === normPersonName(perm.solicitanteNome)
          );

          if (perm.postoSolicitante === '01' && perm.modoSubstituicao01 === 'PROMOVER_02') {
            // 02 sobe para 01 e substituto entra no posto 02
            if (solIdx >= 0) rosterSlots.splice(solIdx, 1);
            const prof02Idx = rosterSlots.findIndex(
              (s) =>
                (perm.professor02PromovidoUserId && s.userId === perm.professor02PromovidoUserId) ||
                (perm.professor02PromovidoNome &&
                  normPersonName(s.nome) === normPersonName(perm.professor02PromovidoNome)) ||
                s.post === '02'
            );
            if (prof02Idx >= 0) {
              rosterSlots[prof02Idx] = { ...rosterSlots[prof02Idx], post: '01' };
            }
            rosterSlots.push({
              post: '02',
              userId: subUserObj?.id || perm.substitutoUserId || undefined,
              nome: subUserObj?.name || perm.substitutoNome,
              teacherLevel: normalizeTeacherLevel(subUserObj?.teacherLevel),
              isMe: matchesUser(subUserObj?.id || perm.substitutoUserId, subUserObj?.name || perm.substitutoNome)
            });
          } else {
            const targetPost: TeacherLevel =
              perm.postoSubstituto ||
              (solIdx >= 0 ? rosterSlots[solIdx].post : normalizeTeacherLevel(subUserObj?.teacherLevel));
            const nextSlot: LessonTeacherSlot = {
              post: targetPost,
              userId: subUserObj?.id || perm.substitutoUserId || undefined,
              nome: subUserObj?.name || perm.substitutoNome,
              teacherLevel: normalizeTeacherLevel(subUserObj?.teacherLevel),
              isMe: matchesUser(subUserObj?.id || perm.substitutoUserId, subUserObj?.name || perm.substitutoNome)
            };
            if (solIdx >= 0) {
              rosterSlots[solIdx] = nextSlot;
            } else {
              rosterSlots.push(nextSlot);
            }
          }
        }

        rosterSlots.sort((a, b) => Number(a.post) - Number(b.post));
        rosterMap.set(dedupKey, rosterSlots);

        // Aulas já encerradas ou que já passaram NÃO devem aparecer em Permutas
        const lessonEndMs = parseLessonEndMs(item.iso, slotMeta.end);
        const isClosedSession =
          closedSessionKeys.has(dedupKey) ||
          closedSessionKeys.has(`${item.iso}|${item.turmaKey}|${aulaNum}`);
        if (isClosedSession || (lessonEndMs > 0 && lessonEndMs <= nowMs)) {
          continue;
        }

        // Mostrar SOMENTE aulas em que o usuário está vinculado como professor OU tenha permuta deferida/pendente
        const myPendingPermuta =
          pendingForLesson.find(
            (p) =>
              matchesUser(p.solicitanteUserId, p.solicitanteNome) ||
              matchesUser(p.substitutoUserId, p.substitutoNome) ||
              matchesUser(p.professor02PromovidoUserId, p.professor02PromovidoNome)
          ) || null;
        const myApprovedPermuta =
          approvedForLesson.find(
            (p) =>
              matchesUser(p.solicitanteUserId, p.solicitanteNome) ||
              matchesUser(p.substitutoUserId, p.substitutoNome) ||
              matchesUser(p.professor02PromovidoUserId, p.professor02PromovidoNome)
          ) || null;

        if (!assignedToMe && !myPendingPermuta && !myApprovedPermuta) {
          continue;
        }

        const mySlot = rosterSlots.find((s) => s.isMe);
        const myPost: TeacherLevel = mySlot?.post || normalizeTeacherLevel(currentUser.teacherLevel);
        const otherTeachers = rosterSlots.filter((s) => !s.isMe);
        const teacher02OnLesson =
          otherTeachers.find((s) => s.post === '02') ||
          otherTeachers.find((s) => s.teacherLevel === '02' || s.teacherLevel === '01') ||
          null;

        const hasPendingRequestedByMe = pendingForLesson.some((p) =>
          matchesUser(p.solicitanteUserId, p.solicitanteNome)
        );
        const canRequestPermuta = assignedToMe && !hasPendingRequestedByMe;

        list.push({
          key: dedupKey,
          aulaChave: dedupKey,
          cursoId: course.id,
          cursoNome: course.name,
          cursoModulo: courseModulo,
          cursoAno: Number(item.iso.slice(0, 4)) || courseAno,
          turmaId: turmaObj?.id,
          turmaCodigo,
          turmaKey: item.turmaKey,
          sigla: item.sigla,
          disciplina: String(item.r.disciplina || item.sigla).trim(),
          numeroAula: aulaNum,
          isoDate: item.iso,
          brDate: formatIsoToBrDate(item.iso),
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          sala: String(item.r.sala || '').trim(),
          teachersPresent: rosterSlots,
          otherTeachers,
          myPost,
          teacher02OnLesson,
          assignedToMe,
          canRequestPermuta,
          myPendingPermuta,
          myApprovedPermuta,
          cededByMe,
          assumedByMe
        });
      }
    }

    list.sort(
      (a, b) =>
        a.isoDate.localeCompare(b.isoDate) ||
        a.slotOrder - b.slotOrder ||
        a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true })
    );

    return { upcomingVisibleLessons: list, rosterMapByAulaChave: rosterMap };
  }, [
    currentUser,
    cftpCourses,
    designacoesCftpList,
    equipesCftpList,
    turmasCftpList,
    permutas,
    closedSessionKeys,
    userLookupById,
    userLookupByNormName
  ]);

  const filteredMyLessons = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return upcomingVisibleLessons.filter((l) => {
      if (reqCourseId !== 'TODOS' && l.cursoId !== reqCourseId) return false;
      if (q) {
        const teachersStr = l.teachersPresent.map((t) => t.nome).join(' ');
        const hay = `${l.brDate} ${l.turmaCodigo} aula ${l.numeroAula} ${l.sigla} ${l.cursoNome} ${teachersStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [upcomingVisibleLessons, reqCourseId, reqSearch]);

  const selectedLessons = useMemo(
    () => upcomingVisibleLessons.filter((l) => selectedLessonKeys.includes(l.key) && l.canRequestPermuta),
    [upcomingVisibleLessons, selectedLessonKeys]
  );

  // Limpa chaves inválidas caso a lista mude
  useEffect(() => {
    const validSet = new Set(upcomingVisibleLessons.filter((l) => l.canRequestPermuta).map((l) => l.key));
    setSelectedLessonKeys((prev) => {
      const next = prev.filter((k) => validSet.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [upcomingVisibleLessons]);

  const selectedHasPost01 = useMemo(
    () => selectedLessons.some((l) => l.myPost === '01'),
    [selectedLessons]
  );

  // Calcula qual posto mais rigoroso o professor substituto precisa atender entre todas as aulas selecionadas
  const requiredSubstitutePost = useMemo<TeacherLevel>(() => {
    if (selectedLessons.length === 0) {
      return normalizeTeacherLevel(currentUser.teacherLevel);
    }
    let minPost = 4;
    for (const l of selectedLessons) {
      const reqPost =
        l.myPost === '01'
          ? modoSubstituicao01 === 'PROMOVER_02'
            ? 2
            : 1
          : Number(l.myPost);
      if (reqPost < minPost) minPost = reqPost;
    }
    return String(minPost).padStart(2, '0') as TeacherLevel;
  }, [selectedLessons, modoSubstituicao01, currentUser.teacherLevel]);

  // Matéria vinculada do usuário ou da(s) aula(s) selecionada(s)
  const requesterSubjectCode = useMemo(() => {
    const firstSelected = selectedLessons[0];
    return normalizeSubjectCode(
      currentUser.teacherSubject || firstSelected?.sigla || '',
      firstSelected?.disciplina || ''
    );
  }, [currentUser.teacherSubject, selectedLessons]);

  // TODOS os usuários do sistema que fazem parte da matéria vinculada (filtrados pela hierarquia numérica 01/02/03/04)
  const allSubjectSystemTeachers = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    const mergedMap = new Map<string, User>();
    for (const u of allUnscopedTeachers) mergedMap.set(u.id, u);
    for (const u of allUsers) {
      if (u.isTeacher && !mergedMap.has(u.id)) mergedMap.set(u.id, u);
    }

    return Array.from(mergedMap.values())
      .filter((u) => {
        if (!u.isTeacher) return false;
        if (u.id === uid || normPersonName(u.name) === uNameNorm) return false;
        if (requesterSubjectCode) {
          const uSubj = normalizeSubjectCode(u.teacherSubject, u.teacherSubject);
          if (uSubj !== requesterSubjectCode) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const lvlCmp = Number(normalizeTeacherLevel(a.teacherLevel)) - Number(normalizeTeacherLevel(b.teacherLevel));
        if (lvlCmp !== 0) return lvlCmp;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  }, [allUnscopedTeachers, allUsers, currentUser, requesterSubjectCode]);

  const eligibleSubstitutes = useMemo(
    () =>
      allSubjectSystemTeachers.filter((u) =>
        canTeacherLevelAssumePost(u.teacherLevel, requiredSubstitutePost)
      ),
    [allSubjectSystemTeachers, requiredSubstitutePost]
  );

  // Se o substituto selecionado deixar de ser elegível após trocar o modo 01 -> 02 ou selecionar outra aula, limpa a seleção
  useEffect(() => {
    if (selectedSubstituteId && !eligibleSubstitutes.some((u) => u.id === selectedSubstituteId)) {
      setSelectedSubstituteId('');
    }
  }, [eligibleSubstitutes, selectedSubstituteId]);

  const toggleLessonSelection = (lesson: ScheduledSwappableLesson) => {
    if (!lesson.canRequestPermuta) return;
    setSelectedLessonKeys((prev) =>
      prev.includes(lesson.key) ? prev.filter((k) => k !== lesson.key) : [...prev, lesson.key]
    );
  };

  // --- Permutas pendentes de assinatura para o usuário logado ---
  const pendingToSignList = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    return permutas.filter((p) => {
      if (p.status !== 'PENDENTE') return false;
      const needsSubSign = p.substitutoUserId === uid && !p.assinaturaSubstitutoHash;
      const needsMeafSign =
        isMeafUser &&
        !p.assinaturaMeafHash &&
        p.solicitanteUserId !== uid &&
        (p.substitutoUserId !== uid || Boolean(p.assinaturaSubstitutoHash));
      return needsSubSign || needsMeafSign;
    });
  }, [permutas, currentUser.id, isMeafUser]);

  const myOwnPendingList = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    return permutas.filter((p) => {
      if (p.status !== 'PENDENTE') return false;
      const isInvolved =
        p.solicitanteUserId === uid ||
        p.substitutoUserId === uid ||
        normPersonName(p.solicitanteNome) === uNameNorm ||
        normPersonName(p.substitutoNome) === uNameNorm;
      return isInvolved && !pendingToSignList.some((x) => x.id === p.id);
    });
  }, [permutas, currentUser, pendingToSignList]);

  // --- Histórico de Permutas (filtros Armeiro / Admin) ---
  const historicoYears = useMemo(() => {
    const ys = new Set<number>();
    for (const c of cftpCourses) {
      const y = Number((c.startDate || '').slice(0, 4));
      if (y >= 2000) ys.add(y);
    }
    for (const p of permutas) {
      const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
      if (y >= 2000) ys.add(y);
    }
    return Array.from(ys).sort((a, b) => b - a);
  }, [cftpCourses, permutas]);

  const historicoModulos = useMemo(() => {
    const mods = new Set<string>();
    for (const c of cftpCourses) {
      const y = Number((c.startDate || '').slice(0, 4));
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      const label = String(c.module || c.name || '').trim();
      if (label) mods.add(label);
    }
    for (const p of permutas) {
      const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      const label = String(p.cursoModulo || p.cursoNome || '').trim();
      if (label) mods.add(label);
    }
    return Array.from(mods).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [cftpCourses, permutas, histAno]);

  const historicoTurmas = useMemo(() => {
    const turmasSet = new Set<string>();
    for (const t of turmasCftpList) {
      const crs = cftpCourses.find((c) => c.id === t.cursoId);
      const y = Number((crs?.startDate || '').slice(0, 4));
      const mod = String(crs?.module || crs?.name || '').trim();
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      if (histModulo !== 'TODOS' && mod !== histModulo) continue;
      if (t.turma) turmasSet.add(t.turma.trim());
    }
    for (const p of permutas) {
      const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
      const mod = String(p.cursoModulo || p.cursoNome || '').trim();
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      if (histModulo !== 'TODOS' && mod !== histModulo) continue;
      if (p.turmaCodigo) turmasSet.add(p.turmaCodigo.trim());
    }
    return Array.from(turmasSet).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [turmasCftpList, cftpCourses, permutas, histAno, histModulo]);

  const historicoUsersOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; masp?: string }>();
    for (const u of allUnscopedTeachers) {
      if (u.isTeacher) {
        map.set(u.id, { id: u.id, name: u.name, masp: u.masp });
      }
    }
    for (const p of permutas) {
      if (p.solicitanteUserId && !map.has(p.solicitanteUserId)) {
        map.set(p.solicitanteUserId, {
          id: p.solicitanteUserId,
          name: p.solicitanteNome,
          masp: p.solicitanteMasp || undefined
        });
      }
      if (p.substitutoUserId && !map.has(p.substitutoUserId)) {
        map.set(p.substitutoUserId, {
          id: p.substitutoUserId,
          name: p.substitutoNome,
          masp: p.substitutoMasp || undefined
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [allUnscopedTeachers, permutas]);

  const filteredHistorico = useMemo(() => {
    return permutas.filter((p) => {
      if (histStatus !== 'TODOS' && p.status !== histStatus) return false;
      if (histFilterMode === 'USUARIO') {
        if (histUserId !== 'TODOS') {
          const target = historicoUsersOptions.find((u) => u.id === histUserId);
          const targetNorm = target ? normPersonName(target.name) : '';
          const matchSol =
            p.solicitanteUserId === histUserId ||
            (targetNorm && normPersonName(p.solicitanteNome) === targetNorm);
          const matchSub =
            p.substitutoUserId === histUserId ||
            (targetNorm && normPersonName(p.substitutoNome) === targetNorm);
          if (!matchSol && !matchSub) return false;
        }
      } else {
        const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
        const mod = String(p.cursoModulo || p.cursoNome || '').trim();
        if (histAno !== 'TODOS' && String(y) !== histAno) return false;
        if (histModulo !== 'TODOS' && mod !== histModulo) return false;
        if (histTurma !== 'TODAS' && normCftpTurmaKey(p.turmaCodigo) !== normCftpTurmaKey(histTurma)) {
          return false;
        }
      }
      return true;
    });
  }, [permutas, histStatus, histFilterMode, histUserId, historicoUsersOptions, histAno, histModulo, histTurma]);

  // --- Impressão: 1 permuta por folha ---
  const handlePrintPermutas = (items: GestaoCursosPermuta[]) => {
    if (!items || items.length === 0) {
      showTopAlert('Nenhuma permuta selecionada para impressão.', 'warning');
      return;
    }
    const html = buildPermutasOnePerPageHtml(items, rosterMapByAulaChave);
    const title =
      items.length === 1
        ? buildStandardDocumentTitle('Permuta de Aula', items[0].protocolo)
        : buildStandardDocumentTitle('Permutas de Aula', `${items.length}_folhas`);
    printDocumentInPage(html, title);
  };

  // --- Handlers ---
  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedLessons.length === 0) {
      showTopAlert('Selecione ao menos uma aula futura que deseja permutar.', 'warning');
      return;
    }
    if (!selectedSubstituteId) {
      showTopAlert('Selecione o professor substituto que assumirá a(s) aula(s).', 'warning');
      return;
    }
    if (!reqPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para confirmar a solicitação.', 'warning');
      return;
    }

    // Valida se todas as aulas de posto 01 em modo PROMOVER_02 possuem professor 02 definido
    if (selectedHasPost01 && modoSubstituicao01 === 'PROMOVER_02') {
      for (const lesson of selectedLessons) {
        if (lesson.myPost === '01') {
          const chosen02 = customProf02ByLesson[lesson.key] || lesson.teacher02OnLesson;
          if (!chosen02 || !chosen02.nome) {
            showTopAlert(
              `A aula da Turma ${lesson.turmaCodigo} (${lesson.brDate}) não possui professor 02 identificado para subir para 01. Escolha o professor 02 ou selecione "Substituir diretamente por outro professor 01".`,
              'warning'
            );
            return;
          }
        }
      }
    }

    setSubmittingReq(true);
    const created: GestaoCursosPermuta[] = [];
    const errors: string[] = [];

    try {
      for (const lesson of selectedLessons) {
        const isPost01Lesson = lesson.myPost === '01';
        const chosen02 = isPost01Lesson
          ? customProf02ByLesson[lesson.key] || lesson.teacher02OnLesson
          : null;
        const postoSub: TeacherLevel = isPost01Lesson
          ? modoSubstituicao01 === 'PROMOVER_02'
            ? '02'
            : '01'
          : lesson.myPost;

        const res = await storage.criarPermutaAula({
          password: reqPassword,
          substitutoUserId: selectedSubstituteId,
          postoSolicitante: lesson.myPost,
          modoSubstituicao01: isPost01Lesson ? modoSubstituicao01 : undefined,
          professor02PromovidoUserId:
            isPost01Lesson && modoSubstituicao01 === 'PROMOVER_02' ? chosen02?.userId : undefined,
          professor02PromovidoNome:
            isPost01Lesson && modoSubstituicao01 === 'PROMOVER_02' ? chosen02?.nome : undefined,
          postoSubstituto: postoSub,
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
          created.push(res.permuta);
        } else {
          errors.push(`Turma ${lesson.turmaCodigo} (${lesson.brDate}): ${res.error || 'Erro ao solicitar.'}`);
        }
      }

      if (created.length > 0) {
        setLastCreatedPermutas(created);
        showTopAlert(
          created.length === 1
            ? `Permuta ${created[0].protocolo} registrada! Aguardando assinatura eletrônica do substituto e do setor MEAF.`
            : `${created.length} permutas registradas com sucesso! Clique em "Imprimir Permutas" para emitir 1 permuta por folha.`,
          'success'
        );
        setSelectedLessonKeys([]);
        setSelectedSubstituteId('');
        setReqMotivo('');
        setReqPassword('');
        setCustomProf02ByLesson({});
        if (onRefresh) await onRefresh();
      }

      if (errors.length > 0) {
        showTopAlert(errors.join(' | '), 'error');
      }
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    if (!actionPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para confirmar.', 'warning');
      return;
    }
    if (actionModal.acao === 'INDEFERIR' && !actionMotivoIndef.trim()) {
      showTopAlert('Informe o motivo do indeferimento.', 'warning');
      return;
    }

    setSubmittingAction(true);
    try {
      const res = await storage.assinarOuIndeferirPermuta(actionModal.permuta.id, {
        password: actionPassword,
        acao: actionModal.acao,
        motivoIndeferimento: actionModal.acao === 'INDEFERIR' ? actionMotivoIndef.trim() : undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao processar assinatura da permuta.', 'error');
        return;
      }
      const st = res.permuta?.status;
      showTopAlert(
        st === 'DEFERIDA'
          ? `Permuta ${res.permuta?.protocolo} DEFERIDA! A carga horária e a escala da aula foram atualizadas automaticamente.`
          : st === 'INDEFERIDA'
          ? `Permuta ${res.permuta?.protocolo} indeferida com registro em histórico.`
          : `Assinatura registrada na permuta ${res.permuta?.protocolo}. Aguardando a outra assinatura obrigatória.`,
        'success'
      );
      setActionModal(null);
      setActionPassword('');
      setActionMotivoIndef('');
      if (onRefresh) await onRefresh();
    } finally {
      setSubmittingAction(false);
    }
  };

  const renderStatusBadge = (status: GestaoCursosPermuta['status']) => {
    if (status === 'DEFERIDA') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" /> Deferida
        </span>
      );
    }
    if (status === 'INDEFERIDA') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-red-500/15 border border-red-500/40 text-red-300 text-[11px] font-bold">
          <XCircle className="w-3 h-3" /> Indeferida
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
        <Clock className="w-3 h-3" /> Aguardando Deferimento
      </span>
    );
  };

  const renderPermutaChainSummary = (p: GestaoCursosPermuta) => {
    if (p.postoSolicitante === '01' && p.modoSubstituicao01 === 'PROMOVER_02') {
      return (
        <div className="space-y-0.5 text-slate-300">
          <div>
            Sai <strong className="font-mono text-amber-300">[01]</strong>:{' '}
            <strong className="text-red-300">{p.solicitanteNome}</strong>
          </div>
          <div>
            Sobe <strong className="font-mono text-sky-300">[02 → 01]</strong>:{' '}
            <strong className="text-sky-200">{p.professor02PromovidoNome || 'Prof. 02 da aula'}</strong>
          </div>
          <div>
            Assume <strong className="font-mono text-emerald-300">[02]</strong>:{' '}
            <strong className="text-emerald-300">{p.substitutoNome}</strong>
          </div>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-2 text-slate-300">
        <span>
          Sai{p.postoSolicitante ? ` [${p.postoSolicitante}]` : ''}:{' '}
          <strong className="text-red-300">{p.solicitanteNome}</strong>
        </span>
        <span className="text-slate-500">→</span>
        <span>
          Assume{p.postoSubstituto ? ` [${p.postoSubstituto}]` : ''}:{' '}
          <strong className="text-emerald-300">{p.substitutoNome}</strong>
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Navegação Interna */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">
                Permutas e Trocas de Professores
              </h3>
              <p className="text-xs text-slate-400">
                Apenas aulas futuras vinculadas a você (ou com permuta deferida/pendente) • Numérica:{' '}
                <strong className="font-mono text-amber-300">
                  Professor {normalizeTeacherLevel(currentUser.teacherLevel)}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('solicitar')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'solicitar'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Solicitar Permuta</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('assinaturas')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'assinaturas'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Assinaturas Pendentes</span>
              {pendingToSignList.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black font-mono ${
                    activeTab === 'assinaturas'
                      ? 'bg-slate-950 text-amber-400'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {pendingToSignList.length}
                </span>
              )}
            </button>

            {canViewHistorico && (
              <button
                type="button"
                onClick={() => setActiveTab('historico')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                  activeTab === 'historico'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Histórico de Permutas</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Banner de Impressão imediata após solicitar uma ou mais permutas */}
      {lastCreatedPermutas.length > 0 && (
        <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-emerald-100">
            <strong className="text-emerald-300">
              {lastCreatedPermutas.length === 1
                ? `Permuta ${lastCreatedPermutas[0].protocolo} emitida!`
                : `${lastCreatedPermutas.length} permutas emitidas com sucesso!`}
            </strong>{' '}
            Ao imprimir, cada permuta será emitida em uma folha separada (1 permuta por página).
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePrintPermutas(lastCreatedPermutas)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir ({lastCreatedPermutas.length} folha{lastCreatedPermutas.length > 1 ? 's' : ''})</span>
            </button>
            <button
              type="button"
              onClick={() => setLastCreatedPermutas([])}
              className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 text-slate-300"
              title="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: SOLICITAR PERMUTA */}
      {activeTab === 'solicitar' && (
        <form
          onSubmit={handleSubmitRequest}
          className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h4 className="text-sm font-extrabold text-slate-100">
                1. Selecione uma ou mais aulas futuras para permutar
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Exibe somente aulas que ainda vão acontecer em que você está escalado ou possui permuta deferida/aguardando deferimento. Aulas encerradas não ficam visíveis.
              </p>
            </div>
            {selectedLessons.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold">
                  {selectedLessons.length} aula(s) selecionada(s)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedLessonKeys([])}
                  className="text-xs text-slate-400 hover:text-white underline"
                >
                  Limpar
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Filtrar por Curso CFTP
              </label>
              <select
                value={reqCourseId}
                onChange={(e) => setReqCourseId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="TODOS">Todos os Cursos CFTP</option>
                {cftpCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.module || c.name} — {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-7">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Buscar por data, turma, aula ou professor presente
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="Ex.: 15/04/2026, IP-01, Aula 3 ou nome de professor..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {filteredMyLessons.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
              Nenhuma aula futura encontrada para <strong className="text-slate-200">{currentUser.name}</strong> com os filtros atuais.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1">
              {filteredMyLessons.map((lesson) => {
                const isSelected = selectedLessonKeys.includes(lesson.key);
                const permToPrint = lesson.myPendingPermuta || lesson.myApprovedPermuta;
                return (
                  <div
                    key={lesson.key}
                    onClick={() => lesson.canRequestPermuta && toggleLessonSelection(lesson)}
                    className={`rounded-2xl border p-3.5 transition space-y-2 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 text-white cursor-pointer ring-1 ring-amber-400/40'
                        : lesson.canRequestPermuta
                        ? 'bg-slate-950/80 border-slate-800 text-slate-200 hover:border-amber-500/50 cursor-pointer'
                        : 'bg-slate-950/50 border-slate-800/80 text-slate-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {lesson.canRequestPermuta ? (
                          isSelected ? (
                            <CheckSquare className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500 shrink-0" />
                          )
                        ) : (
                          <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <span className="font-mono text-xs font-extrabold text-amber-300 truncate">
                          {lesson.brDate} • {lesson.horarioInicio}–{lesson.horarioFim}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                          Posto {lesson.myPost}
                        </span>
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                          {lesson.sigla}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-bold text-white">
                        Turma {formatCftpTurmaDisplay(lesson.turmaCodigo, lesson.cursoId)} — Aula {lesson.numeroAula}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {lesson.cursoModulo || lesson.cursoNome}
                        {lesson.sala ? ` • ${lesson.sala}` : ''}
                      </div>
                    </div>

                    {/* Outros professores presentes na aula */}
                    <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Users className="w-3 h-3 text-cyan-400" />
                        <span>Outros professores presentes:</span>
                      </div>
                      {lesson.otherTeachers.length === 0 ? (
                        <div className="text-[11px] text-slate-500 italic">Nenhum outro professor escalado</div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {lesson.otherTeachers.map((t, i) => (
                            <span
                              key={`${lesson.key}-t-${i}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-200"
                            >
                              <strong className="font-mono text-amber-300">{t.post}:</strong>
                              <span className="truncate max-w-[140px]">{t.nome}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Badges de Permuta Pendente ou Deferida */}
                    {(lesson.myPendingPermuta || lesson.myApprovedPermuta) && (
                      <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                        <div className="text-[10px] font-bold">
                          {lesson.myPendingPermuta ? (
                            <span className="text-amber-300">
                              ⏳ Aguardando deferimento ({lesson.myPendingPermuta.protocolo})
                            </span>
                          ) : lesson.cededByMe ? (
                            <span className="text-emerald-300">
                              ✓ Permuta deferida (cedida para {lesson.myApprovedPermuta?.substitutoNome})
                            </span>
                          ) : (
                            <span className="text-cyan-300">
                              ✓ Assumida via permuta deferida
                            </span>
                          )}
                        </div>
                        {permToPrint && (
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              handlePrintPermutas([permToPrint]);
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                            title="Imprimir permuta (1 por folha)"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Imprimir</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Passo 2: Indicar Professor Substituto e Assinar Solicitação */}
          <div className="border-t border-slate-800 pt-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-slate-100">
                2. Indicar Professor Substituto e Assinar Solicitação
              </h4>
              <span className="text-[11px] font-mono text-slate-400">
                Regra: 01 → 01–04 • 02 → 02–04 • 03 → 03–04 • 04 → 04
              </span>
            </div>

            {/* Pergunta obrigatória quando o professor da permuta ocupa o posto 01 */}
            {selectedHasPost01 && (
              <div className="rounded-2xl bg-amber-950/35 border border-amber-500/40 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-extrabold text-amber-200">
                      Você ocupa o posto de Professor 01 em {selectedLessons.filter((l) => l.myPost === '01').length} aula(s) selecionada(s). Como deseja realizar a substituição?
                    </div>
                    <p className="text-[11px] text-amber-200/80 mt-0.5">
                      Escolha se será substituído diretamente por outro professor 01, ou se o professor 02 da aula assumirá como 01 e você indicará um substituto (01 ou 02) para o posto 02.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModoSubstituicao01('SUBSTITUIR_01')}
                    className={`text-left rounded-xl border p-3 transition ${
                      modoSubstituicao01 === 'SUBSTITUIR_01'
                        ? 'bg-amber-500/20 border-amber-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-extrabold">
                      Substituir diretamente por outro Professor 01
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Lista apenas professores da matéria com numérica 01.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModoSubstituicao01('PROMOVER_02')}
                    className={`text-left rounded-xl border p-3 transition ${
                      modoSubstituicao01 === 'PROMOVER_02'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-extrabold">
                      O Professor 02 da aula assume como 01 e indico substituto para 02
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Permite indicar professores da matéria com numérica 01 ou 02 para o posto 02.
                    </div>
                  </button>
                </div>

                {modoSubstituicao01 === 'PROMOVER_02' && (
                  <div className="space-y-2 pt-1">
                    {selectedLessons
                      .filter((l) => l.myPost === '01')
                      .map((l) => {
                        const effective02 = customProf02ByLesson[l.key] || l.teacher02OnLesson;
                        return (
                          <div
                            key={`prom02-${l.key}`}
                            className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-slate-300">
                              <strong className="text-amber-300">{l.brDate}</strong> • Turma{' '}
                              <strong>{formatCftpTurmaDisplay(l.turmaCodigo, l.cursoId)}</strong> (Aula {l.numeroAula}):
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-slate-400">Prof. 02 que sobe p/ 01:</span>
                              {l.otherTeachers.length > 0 ? (
                                <select
                                  value={effective02?.nome || ''}
                                  onChange={(ev) => {
                                    const picked = l.otherTeachers.find((t) => t.nome === ev.target.value);
                                    if (picked) {
                                      setCustomProf02ByLesson((prev) => ({
                                        ...prev,
                                        [l.key]: { userId: picked.userId, nome: picked.nome }
                                      }));
                                    }
                                  }}
                                  className="bg-slate-900 border border-sky-500/40 rounded-lg px-2.5 py-1 text-xs text-sky-200 font-semibold focus:outline-none"
                                >
                                  {!effective02 && <option value="">Selecione o Prof. 02...</option>}
                                  {l.otherTeachers.map((t, i) => (
                                    <option key={i} value={t.nome}>
                                      [{t.post}] {t.nome} (Numérica {t.teacherLevel})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-rose-300 text-[11px] font-semibold">
                                  Nenhum Prof. 02 escalado nesta aula
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  {selectedHasPost01 && modoSubstituicao01 === 'PROMOVER_02'
                    ? `Professor Substituto para assumir como 02 (${requesterSubjectCode || 'Matéria'} — Numérica ≤ 02)`
                    : `Professor Substituto para posto ${requiredSubstitutePost} (${requesterSubjectCode || 'Matéria'} — Numérica ≤ ${requiredSubstitutePost})`}
                </label>
                <select
                  value={selectedSubstituteId}
                  onChange={(e) => setSelectedSubstituteId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  required
                >
                  <option value="">
                    {eligibleSubstitutes.length > 0
                      ? `Selecione entre ${eligibleSubstitutes.length} professor(es) habilitado(s)...`
                      : `Nenhum professor da matéria ${requesterSubjectCode || ''} com numérica ≤ ${requiredSubstitutePost}`}
                  </option>
                  {eligibleSubstitutes.map((u) => {
                    const lvl = normalizeTeacherLevel(u.teacherLevel);
                    return (
                      <option key={u.id} value={u.id}>
                        [Prof {lvl}] {u.name} ({formatMasp(u.masp)}) — {u.teacherSubject || requesterSubjectCode}
                      </option>
                    );
                  })}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Exibindo todos os usuários do sistema vinculados à matéria{' '}
                  <strong className="text-amber-300">{requesterSubjectCode || 'da aula'}</strong> habilitados para o posto{' '}
                  <strong className="font-mono text-amber-300">{requiredSubstitutePost}</strong> ({eligibleSubstitutes.length} de {allSubjectSystemTeachers.length} docente(s) da matéria).
                </p>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Sua Senha Eletrônica (Assinatura do Solicitante)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={reqPassword}
                    onChange={(e) => setReqPassword(e.target.value)}
                    placeholder="Digite sua senha de acesso ao sistema"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Motivo / Observação (Opcional)
                </label>
                <input
                  type="text"
                  value={reqMotivo}
                  onChange={(e) => setReqMotivo(e.target.value)}
                  placeholder="Ex.: Serviço operacional / ajuste de escala com o professor substituto..."
                  maxLength={500}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-xs text-slate-400">
                {selectedLessons.length > 0 ? (
                  <span>
                    Selecionadas:{' '}
                    <strong className="text-amber-300">
                      {selectedLessons.length === 1
                        ? `${selectedLessons[0].brDate} (${selectedLessons[0].horarioInicio}–${selectedLessons[0].horarioFim}) — Turma ${formatCftpTurmaDisplay(selectedLessons[0].turmaCodigo, selectedLessons[0].cursoId)}, Aula ${selectedLessons[0].numeroAula}`
                        : `${selectedLessons.length} aulas selecionadas (será gerada 1 permuta por aula / 1 por folha na impressão)`}
                    </strong>
                  </span>
                ) : (
                  <span>Selecione uma ou mais aulas acima para habilitar o envio.</span>
                )}
              </div>
              <button
                type="submit"
                disabled={
                  submittingReq ||
                  selectedLessons.length === 0 ||
                  !selectedSubstituteId ||
                  !reqPassword.trim()
                }
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs inline-flex items-center gap-2 transition"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submittingReq
                    ? 'Registrando...'
                    : selectedLessons.length > 1
                    ? `Assinar e Solicitar ${selectedLessons.length} Permutas`
                    : 'Assinar e Solicitar Permuta'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: ASSINATURAS PENDENTES */}
      {activeTab === 'assinaturas' && (
        <div className="space-y-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-white">
                  Permutas Aguardando Sua Assinatura Eletrônica
                </h4>
                <p className="text-xs text-slate-400">
                  {isMeafUser
                    ? 'Como integrante do setor MEAF, você visualiza também todas as permutas pendentes de validação pelo MEAF.'
                    : 'Permutas em que você foi indicado como professor substituto.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {pendingToSignList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handlePrintPermutas(pendingToSignList)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                    title="Imprimir todas (1 permuta por folha)"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-400" />
                    <span>Imprimir Todas (1/folha)</span>
                  </button>
                )}
                <span className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold">
                  {pendingToSignList.length} pendente(s)
                </span>
              </div>
            </div>

            {pendingToSignList.length === 0 ? (
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
                Nenhuma permuta aguardando sua assinatura eletrônica no momento.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingToSignList.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-slate-950/80 border border-amber-500/35 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-amber-300">{p.protocolo}</span>
                        {renderStatusBadge(p.status)}
                        <span className="text-slate-400 font-mono">
                          {formatIsoToBrDate(p.dataAula)}
                          {p.horarioInicio ? ` • ${p.horarioInicio}–${p.horarioFim || ''}` : ''}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white">
                        Turma {formatCftpTurmaDisplay(p.turmaCodigo, p.cursoId)} — Aula {p.numeroAula} ({p.siglaDisciplina || 'CFTP'})
                        {p.cursoModulo ? ` • ${p.cursoModulo}` : ''}
                      </div>
                      {renderPermutaChainSummary(p)}
                      {p.motivo && (
                        <p className="text-[11px] text-slate-400">Motivo: {p.motivo}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                        <span
                          className={
                            p.assinaturaSubstitutoHash ? 'text-emerald-400 font-bold' : 'text-amber-300 font-semibold'
                          }
                        >
                          {p.assinaturaSubstitutoHash
                            ? `✓ Substituto assinou (${formatTimestamp(p.assinaturaSubstitutoEm || '')})`
                            : '⏳ Aguardando assinatura do Substituto'}
                        </span>
                        <span
                          className={
                            p.assinaturaMeafHash ? 'text-emerald-400 font-bold' : 'text-amber-300 font-semibold'
                          }
                        >
                          {p.assinaturaMeafHash
                            ? `✓ Setor MEAF assinou (${p.assinaturaMeafNome})`
                            : '⏳ Aguardando assinatura do Setor MEAF'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePrintPermutas([p])}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs inline-flex items-center gap-1.5 transition"
                        title="Imprimir esta permuta"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionModal({ permuta: p, acao: 'ASSINAR' });
                          setActionPassword('');
                          setActionMotivoIndef('');
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Assinar Eletronicamente</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionModal({ permuta: p, acao: 'INDEFERIR' });
                          setActionPassword('');
                          setActionMotivoIndef('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 font-bold text-xs inline-flex items-center gap-1.5 transition"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Indeferir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {myOwnPendingList.length > 0 && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider">
                  Minhas Solicitações em Andamento (Aguardando Demais Assinaturas)
                </h4>
                <button
                  type="button"
                  onClick={() => handlePrintPermutas(myOwnPendingList)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Imprimir Minhas ({myOwnPendingList.length} folha{myOwnPendingList.length > 1 ? 's' : ''})</span>
                </button>
              </div>
              <div className="space-y-2.5">
                {myOwnPendingList.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-300">{p.protocolo}</span>
                        {renderStatusBadge(p.status)}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-400">
                          {formatIsoToBrDate(p.dataAula)} • Turma {formatCftpTurmaDisplay(p.turmaCodigo, p.cursoId)} (Aula {p.numeroAula})
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePrintPermutas([p])}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                          title="Imprimir esta permuta"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {renderPermutaChainSummary(p)}
                    <div className="flex flex-wrap gap-3 text-[11px]">
                      <span className={p.assinaturaSubstitutoHash ? 'text-emerald-400' : 'text-amber-300'}>
                        {p.assinaturaSubstitutoHash ? '✓ Substituto assinou' : '⏳ Pendente: Substituto'}
                      </span>
                      <span className={p.assinaturaMeafHash ? 'text-emerald-400' : 'text-amber-300'}>
                        {p.assinaturaMeafHash ? `✓ MEAF assinou (${p.assinaturaMeafNome})` : '⏳ Pendente: Setor MEAF'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: HISTÓRICO DE PERMUTAS (SOMENTE ARMEIRO E ADMINISTRADOR) */}
      {activeTab === 'historico' && canViewHistorico && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-amber-400" />
                <span>Histórico Completo de Permutas e Trocas de Professores</span>
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Exibe todas as permutas formais e trocas pontuais feitas em &ldquo;Confirmar Professores&rdquo;.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filteredHistorico.length > 0 && (
                <button
                  type="button"
                  onClick={() => handlePrintPermutas(filteredHistorico)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Imprimir Filtradas ({filteredHistorico.length} folha{filteredHistorico.length > 1 ? 's' : ''})</span>
                </button>
              )}

              {/* Alternar filtro por Usuário ou por Turma do CFTP */}
              <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setHistFilterMode('USUARIO')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                    histFilterMode === 'USUARIO'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Por Usuário</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistFilterMode('TURMA')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                    histFilterMode === 'TURMA'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Por Turma (CFTP)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Barra de Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {histFilterMode === 'USUARIO' ? (
              <div className="lg:col-span-8">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Filtrar por Professor / Usuário
                </label>
                <select
                  value={histUserId}
                  onChange={(e) => setHistUserId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="TODOS">Todos os Professores ({historicoUsersOptions.length})</option>
                  {historicoUsersOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.masp ? `(${formatMasp(u.masp)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Ano do CFTP
                  </label>
                  <select
                    value={histAno}
                    onChange={(e) => {
                      setHistAno(e.target.value);
                      setHistModulo('TODOS');
                      setHistTurma('TODAS');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODOS">Todos os Anos</option>
                    {historicoYears.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Módulo do CFTP
                  </label>
                  <select
                    value={histModulo}
                    onChange={(e) => {
                      setHistModulo(e.target.value);
                      setHistTurma('TODAS');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODOS">Todos os Módulos</option>
                    {historicoModulos.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Turma do Curso de Formação
                  </label>
                  <select
                    value={histTurma}
                    onChange={(e) => setHistTurma(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODAS">Todas as Turmas</option>
                    {historicoTurmas.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className={histFilterMode === 'USUARIO' ? 'lg:col-span-4' : 'lg:col-span-3'}>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                <Filter className="w-3 h-3" /> Status
              </label>
              <select
                value={histStatus}
                onChange={(e) => setHistStatus(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="TODOS">Todos ({permutas.length})</option>
                <option value="DEFERIDA">Deferidas</option>
                <option value="PENDENTE">Pendentes</option>
                <option value="INDEFERIDA">Indeferidas</option>
              </select>
            </div>
          </div>

          {/* Lista / Tabela do Histórico */}
          {filteredHistorico.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-8 text-center text-xs text-slate-400">
              Nenhum registro de permuta ou troca de professor encontrado para os filtros selecionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400 font-mono">
                    <th className="py-2.5 px-3">Protocolo / Tipo</th>
                    <th className="py-2.5 px-3">Data &amp; Horário</th>
                    <th className="py-2.5 px-3">CFTP / Turma / Aula</th>
                    <th className="py-2.5 px-3">Troca (Sai → Assume)</th>
                    <th className="py-2.5 px-3">Assinaturas</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Imprimir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredHistorico.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-950/60 align-top">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-amber-300">{p.protocolo}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {p.tipo === 'TROCA_AULA' ? 'Troca em Aula' : 'Permuta Formal'}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-100 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          {formatIsoToBrDate(p.dataAula)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {p.horarioInicio ? `${p.horarioInicio}–${p.horarioFim || ''}` : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-white">
                          Turma {formatCftpTurmaDisplay(p.turmaCodigo, p.cursoId)} • Aula {p.numeroAula}{' '}
                          <span className="font-mono text-cyan-300">({p.siglaDisciplina || 'CFTP'})</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.cursoModulo || p.cursoNome || 'CFTP'}
                          {p.cursoAno ? ` • ${p.cursoAno}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {renderPermutaChainSummary(p)}
                        {p.motivo && (
                          <div className="text-[10px] text-slate-400 mt-0.5 max-w-xs">{p.motivo}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[11px] space-y-0.5">
                        {p.tipo === 'TROCA_AULA' ? (
                          <div className="text-emerald-400">Confirmada ao iniciar/atualizar aula</div>
                        ) : (
                          <>
                            <div className={p.assinaturaSubstitutoHash ? 'text-emerald-400' : 'text-amber-300'}>
                              Substituto: {p.assinaturaSubstitutoHash ? '✓ Assinado' : 'Pendente'}
                            </div>
                            <div className={p.assinaturaMeafHash ? 'text-emerald-400' : 'text-amber-300'}>
                              MEAF: {p.assinaturaMeafHash ? `✓ ${p.assinaturaMeafNome || 'Assinado'}` : 'Pendente'}
                            </div>
                          </>
                        )}
                        {p.status === 'INDEFERIDA' && p.indeferidaMotivo && (
                          <div className="text-red-300">
                            Indeferida por {p.indeferidaPorNome}: {p.indeferidaMotivo}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">{renderStatusBadge(p.status)}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => handlePrintPermutas([p])}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                          title="Imprimir esta permuta (1 folha)"
                        >
                          <Printer className="w-3.5 h-3.5 text-amber-400" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL DE ASSINATURA ELETRÔNICA / INDEFERIMENTO */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAction}
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-white">
                  {actionModal.acao === 'ASSINAR'
                    ? 'Assinar Permuta Eletronicamente'
                    : 'Indeferir Solicitação de Permuta'}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Protocolo <strong className="font-mono text-amber-300">{actionModal.permuta.protocolo}</strong> — Turma{' '}
                  {formatCftpTurmaDisplay(actionModal.permuta.turmaCodigo, actionModal.permuta.cursoId)} ({formatIsoToBrDate(actionModal.permuta.dataAula)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
              {renderPermutaChainSummary(actionModal.permuta)}
              {actionModal.permuta.motivo && (
                <div className="text-slate-400 pt-1">Motivo: {actionModal.permuta.motivo}</div>
              )}
            </div>

            {actionModal.acao === 'INDEFERIR' && (
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Motivo do Indeferimento *
                </label>
                <textarea
                  value={actionMotivoIndef}
                  onChange={(e) => setActionMotivoIndef(e.target.value)}
                  rows={3}
                  required
                  placeholder="Informe o motivo do indeferimento..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-red-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Sua Senha Eletrônica *
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={actionPassword}
                  onChange={(e) => setActionPassword(e.target.value)}
                  required
                  autoFocus
                  placeholder="Digite sua senha de acesso"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingAction}
                className={`px-4 py-2 rounded-xl text-xs font-black transition inline-flex items-center gap-1.5 ${
                  actionModal.acao === 'ASSINAR'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-red-600 hover:bg-red-500 text-white'
                }`}
              >
                {actionModal.acao === 'ASSINAR' ? (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>{submittingAction ? 'Assinando...' : 'Confirmar Assinatura'}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" />
                    <span>{submittingAction ? 'Indeferindo...' : 'Confirmar Indeferimento'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
