import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FileUp,
  Layers,
  Loader2,
  Lock,
  Plus,
  Printer,
  ShieldCheck,
  Sun,
  Upload,
  Users,
  UserX,
  X
} from 'lucide-react';
import {
  Department,
  EquipeUnidade,
  Unit,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  UsuarioFeriasColetivaRegistro,
  getEquipeCitationName,
  getUserHierarchyOrderRank,
  parseMaspNumeric
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import { getCargoSigla, getLocationHolidayLabel } from '../utils/feriadosBancarios';
import { buildStandardDocumentTitle, escapeHtmlText, printDocumentInPage } from '../utils/printHelper';
import {
  HolidayLocationContext,
  countBusinessDaysBetween,
  detectFeriasTeamConflicts,
  diffDaysDateStr,
  formatDateBr
} from '../utils/plantaoSchedule';

interface PainelFeriasUnidadeProps {
  unit: Unit;
  department?: Department;
  users: User[];
  equipes: EquipeUnidade[];
  feriasList: UsuarioFerias[];
  afastamentosList: UsuarioAfastamento[];
  canManage: boolean;
  onOpenUserModal: (user: User, tab?: 'FERIAS' | 'AFASTAMENTO') => void;
  onRefresh: () => void;
}

interface EditableCollectiveRow {
  tempId: string;
  userId: string;
  masp: string;
  carreiraSigla: string;
  nomeUsuario: string;
  periodo1InicioBr: string;
  periodo1RetornoBr: string;
  periodo2InicioBr: string;
  periodo2RetornoBr: string;
  confianca: string;
  observacao: string;
  matchStatus: 'MATCHED' | 'UNMATCHED';
  include: boolean;
}

function dayMonthBrToIso(ddmm: string, year: number): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(String(ddmm || '').trim());
  if (!m) return null;
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(dd) || !Number.isInteger(mm) || dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;
  const dt = new Date(Date.UTC(year, mm - 1, dd));
  if (dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return null;
  return `${String(year).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

interface FeriasGroupSection {
  id: string;
  kind: 'SETOR_DIRETO' | 'EQUIPE_NO_SETOR' | 'EQUIPE' | 'SEM_SETOR';
  setorNome?: string;
  equipeNome?: string;
  title: string;
  subtitle?: string;
  equipeObj?: EquipeUnidade | null;
  users: User[];
}

function isDelegadoCargo(cargo?: string | null): boolean {
  const norm = String(cargo || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return norm.includes('delegad');
}

function getStrategicBadgeLabel(
  user: User,
  ctx?: { equipe?: EquipeUnidade | null; unit?: Unit | null; department?: Department | null }
): string {
  const direct = String(user.ocupacaoEstrategica || '').trim();
  if (direct) return direct;
  if (ctx?.department?.chefeDepartamentoId === user.id) return 'Chefe de Departamento';
  if (ctx?.department?.coordenadorId === user.id) return 'Coordenador';
  if (ctx?.department?.subcoordenadorId === user.id) return 'Subcoordenador';
  if (ctx?.department?.coordenadorAdministrativoId === user.id) return 'Coordenador Administrativo';
  if (ctx?.department?.coordenadorOperacionalId === user.id) return 'Coordenador Operacional';
  if (ctx?.department?.inspetorId === user.id) return 'Inspetor';
  if (ctx?.unit?.coordenadorId === user.id) return 'Coordenador de Coordenação';
  if (ctx?.unit?.subcoordenadorId === user.id) return 'Subcoordenador de Coordenação';
  if (ctx?.unit?.delegadoTitularId === user.id) return 'Delegado Titular';
  if (ctx?.unit?.subinspetorId === user.id) return 'Subinspetor';
  if (ctx?.equipe?.chefeEquipeId === user.id) return 'Chefe de Equipe';
  if (ctx?.equipe?.segundoChefeEquipeId === user.id) return '2º Chefe de Equipe';
  return '';
}

function compareUsersForFerias(
  a: User,
  b: User,
  ctx?: { equipe?: EquipeUnidade | null; unit?: Unit | null; department?: Department | null }
): number {
  // 1. Delegados sempre primeiro; demais cargos depois
  const delA = isDelegadoCargo(a.cargo) ? 0 : 1;
  const delB = isDelegadoCargo(b.cargo) ? 0 : 1;
  if (delA !== delB) return delA - delB;

  // 2. Dentro de cada grupo/faixa, quem possui ocupação estratégica aparece primeiro
  const rankA = getUserHierarchyOrderRank(a, ctx);
  const rankB = getUserHierarchyOrderRank(b, ctx);
  const hasStratA = rankA < 100 || Boolean(String(a.ocupacaoEstrategica || '').trim()) ? 0 : 1;
  const hasStratB = rankB < 100 || Boolean(String(b.ocupacaoEstrategica || '').trim()) ? 0 : 1;
  if (hasStratA !== hasStratB) return hasStratA - hasStratB;
  if (hasStratA === 0 && rankA !== rankB) return rankA - rankB;

  // 3. Do menor MASP para o maior MASP
  const maspA = parseMaspNumeric(a.masp);
  const maspB = parseMaspNumeric(b.masp);
  if (maspA !== maspB) return maspA - maspB;

  // 4. Desempate alfabético
  return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
}

export const PainelFeriasUnidade: React.FC<PainelFeriasUnidadeProps> = ({
  unit,
  department,
  users,
  equipes,
  feriasList,
  afastamentosList,
  canManage,
  onOpenUserModal,
  onRefresh
}) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [subTab, setSubTab] = useState<'USUARIOS' | 'COLETIVAS'>('USUARIOS');
  const [searchText, setSearchText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);

  // Coletiva registros history
  const [coletivaRegistros, setColetivaRegistros] = useState<UsuarioFeriasColetivaRegistro[]>([]);
  const [loadingColetivas, setLoadingColetivas] = useState(false);

  // Print modal
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printYear, setPrintYear] = useState<number>(currentYear);

  // Collective import modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importYear, setImportYear] = useState<number>(currentYear);
  const [importFileName, setImportFileName] = useState('');
  const [interpreting, setInterpreting] = useState(false);
  const [savingColetiva, setSavingColetiva] = useState(false);
  const [importError, setImportError] = useState('');
  const [importObsGeral, setImportObsGeral] = useState('');
  const [collectiveRows, setCollectiveRows] = useState<EditableCollectiveRow[]>([]);

  const location: HolidayLocationContext = useMemo(
    () => ({
      estado: unit.estado || department?.estado || undefined,
      cidade: unit.cidade || department?.cidade || undefined
    }),
    [unit.estado, unit.cidade, department?.estado, department?.cidade]
  );
  const locationLabel = getLocationHolidayLabel(location);

  const allUsersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const loadColetivaRegistros = async () => {
    setLoadingColetivas(true);
    try {
      const list = await storage.getFeriasColetivaRegistros({
        unitId: unit.id,
        ano: selectedYear
      });
      setColetivaRegistros(list);
    } finally {
      setLoadingColetivas(false);
    }
  };

  useEffect(() => {
    loadColetivaRegistros();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit.id, selectedYear, feriasList.length]);

  const yearFerias = useMemo(
    () => feriasList.filter((f) => Number(f.anoReferencia) === Number(selectedYear)),
    [feriasList, selectedYear]
  );

  const pendingCount = useMemo(
    () => yearFerias.filter((f) => f.statusAprovacao !== 'APROVADA').length,
    [yearFerias]
  );

  const todayIso = new Date().toISOString().slice(0, 10);

  const feriasAllSections = useMemo<FeriasGroupSection[]>(() => {
    const sections: FeriasGroupSection[] = [];
    const assignedUserIds = new Set<string>();

    const resolveMembers = (eq: EquipeUnidade, excludeIds?: Set<string>): User[] => {
      const seen = new Set<string>();
      const list: User[] = [];
      for (const m of eq.membros || []) {
        if (!m.userId || seen.has(m.userId)) continue;
        if (excludeIds && excludeIds.has(m.userId)) continue;
        const found = allUsersById.get(m.userId);
        if (!found) continue;
        seen.add(m.userId);
        list.push(found);
      }
      list.sort((a, b) => compareUsersForFerias(a, b, { equipe: eq, unit, department }));
      return list;
    };

    const setores = equipes.filter((e) => e.tipo === 'SETOR');
    const setorIdSet = new Set(setores.map((s) => s.id));

    // 1. Setores e suas equipes internas
    for (const setor of setores) {
      const childEquipes = equipes.filter((e) => e.tipo !== 'SETOR' && e.setorPaiId === setor.id);
      const childMemberIds = new Set<string>();
      for (const ce of childEquipes) {
        for (const m of ce.membros || []) {
          if (m.userId && allUsersById.has(m.userId)) {
            childMemberIds.add(m.userId);
          }
        }
      }

      const directMembers = resolveMembers(setor, childEquipes.length > 0 ? childMemberIds : undefined);
      for (const u of directMembers) assignedUserIds.add(u.id);

      if (directMembers.length > 0) {
        sections.push({
          id: `setor-dir-${setor.id}`,
          kind: 'SETOR_DIRETO',
          setorNome: setor.nome,
          title: `Setor: ${setor.nome}`,
          subtitle: childEquipes.length > 0 ? 'Servidores vinculados diretamente ao setor' : 'Setor da unidade',
          equipeObj: setor,
          users: directMembers
        });
      }

      for (const childEq of childEquipes) {
        const eqMembers = resolveMembers(childEq);
        for (const u of eqMembers) assignedUserIds.add(u.id);
        if (eqMembers.length > 0) {
          const childEqDisplay = getEquipeCitationName(childEq);
          sections.push({
            id: `setor-${setor.id}-eq-${childEq.id}`,
            kind: 'EQUIPE_NO_SETOR',
            setorNome: setor.nome,
            equipeNome: childEqDisplay,
            title: `Setor: ${setor.nome} — Equipe: ${childEqDisplay}`,
            subtitle: `Equipe vinculada ao setor ${setor.nome}`,
            equipeObj: childEq,
            users: eqMembers
          });
        }
      }
    }

    // 2. Equipes independentes (sem setor pai)
    const independentEquipes = equipes.filter(
      (e) => e.tipo !== 'SETOR' && (!e.setorPaiId || !setorIdSet.has(e.setorPaiId))
    );
    for (const eq of independentEquipes) {
      const eqMembers = resolveMembers(eq);
      for (const u of eqMembers) assignedUserIds.add(u.id);
      if (eqMembers.length > 0) {
        const eqDisplay = getEquipeCitationName(eq);
        sections.push({
          id: `eq-${eq.id}`,
          kind: 'EQUIPE',
          equipeNome: eqDisplay,
          title: `Equipe: ${eqDisplay}`,
          subtitle: 'Equipe da unidade',
          equipeObj: eq,
          users: eqMembers
        });
      }
    }

    // 3. Usuários sem setor ou equipe vinculada
    const unassignedUsers = users
      .filter((u) => !assignedUserIds.has(u.id))
      .sort((a, b) => compareUsersForFerias(a, b, { equipe: null, unit, department }));

    if (unassignedUsers.length > 0) {
      sections.push({
        id: 'sem-setor-equipe',
        kind: 'SEM_SETOR',
        title: 'Sem Setor / Equipe Vinculada',
        subtitle: 'Policiais da unidade sem vínculo de setor ou equipe',
        equipeObj: null,
        users: unassignedUsers
      });
    }

    return sections;
  }, [equipes, users, allUsersById, unit, department]);

  const filteredSections = useMemo<FeriasGroupSection[]>(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return feriasAllSections;
    const out: FeriasGroupSection[] = [];
    for (const sec of feriasAllSections) {
      const sectionMatches =
        sec.title.toLowerCase().includes(q) ||
        String(sec.setorNome || '').toLowerCase().includes(q) ||
        String(sec.equipeNome || '').toLowerCase().includes(q);
      if (sectionMatches) {
        out.push(sec);
        continue;
      }
      const matchedUsers = sec.users.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          String(u.masp || '').toLowerCase().includes(q) ||
          String(u.cargo || '').toLowerCase().includes(q) ||
          String(u.ocupacaoEstrategica || '').toLowerCase().includes(q)
      );
      if (matchedUsers.length > 0) {
        out.push({ ...sec, users: matchedUsers });
      }
    }
    return out;
  }, [feriasAllSections, searchText]);

  const handleAprovarIndividual = async (id: string) => {
    setFeedback(null);
    setApprovingId(id);
    try {
      const res = await storage.aprovarUsuarioFerias(id);
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Erro ao aprovar férias.' });
        return;
      }
      setFeedback({ type: 'ok', text: 'Férias aprovadas com sucesso.' });
      onRefresh();
    } finally {
      setApprovingId(null);
    }
  };

  const handleAprovarTodas = async () => {
    setFeedback(null);
    setApprovingAll(true);
    try {
      const res = await storage.aprovarFeriasUnidade({
        unitId: unit.id,
        anoReferencia: selectedYear
      });
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Erro ao aprovar férias da unidade.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `${res.approvedCount || 0} registro(s) de férias de ${selectedYear} aprovado(s).`
      });
      onRefresh();
    } finally {
      setApprovingAll(false);
    }
  };

  const triggerPrintSheet = () => {
    const printableSections = feriasAllSections.filter((sec) => sec.users.length > 0);
    const totalSheets = printableSections.length || 1;

    const pagesHtml = printableSections
      .map((sec, idx) => {
        const badgeLine =
          sec.kind === 'EQUIPE_NO_SETOR'
            ? `SETOR: <strong>${escapeHtmlText(sec.setorNome || '')}</strong> &nbsp;&bull;&nbsp; EQUIPE: <strong>${escapeHtmlText(sec.equipeNome || '')}</strong>`
            : sec.kind === 'SETOR_DIRETO'
            ? `SETOR: <strong>${escapeHtmlText(sec.setorNome || '')}</strong>`
            : sec.kind === 'EQUIPE'
            ? `EQUIPE: <strong>${escapeHtmlText(sec.equipeNome || '')}</strong>`
            : `<strong>${escapeHtmlText(sec.title)}</strong>`;

        const rowsHtml = sec.users
          .map(
            (u) => `
              <tr>
                <td style="border:1px solid #000;padding:7px 6px;font-family:monospace;white-space:nowrap;">${escapeHtmlText(formatMasp(u.masp))}</td>
                <td style="border:1px solid #000;padding:7px 6px;text-align:center;font-weight:700;">${escapeHtmlText(getCargoSigla(u.cargo))}</td>
                <td style="border:1px solid #000;padding:7px 6px;">${escapeHtmlText(u.name)}</td>
                <td style="border:1px solid #000;padding:7px 6px;text-align:center;color:#64748b;font-family:monospace;">___ / ___</td>
                <td style="border:1px solid #000;padding:7px 6px;text-align:center;color:#64748b;font-family:monospace;">___ / ___</td>
                <td style="border:1px solid #000;padding:7px 6px;text-align:center;color:#64748b;font-family:monospace;">___ / ___</td>
                <td style="border:1px solid #000;padding:7px 6px;text-align:center;color:#64748b;font-family:monospace;">___ / ___</td>
              </tr>`
          )
          .join('');

        return `
          <section class="print-page">
            <div style="border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px;">
              <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
                <h1>Pedido de Férias Regulamentares — Ano ${printYear}</h1>
                <span style="font-size:10px;font-weight:700;color:#334155;">Folha ${idx + 1} de ${totalSheets}</span>
              </div>
              <p>Unidade: <strong>${escapeHtmlText(unit.name)}</strong> (${escapeHtmlText(locationLabel)}) &bull; Preencher manualmente com dia e mês no formato <strong>XX/XX</strong>.</p>
            </div>
            <div class="group-banner">
              <span>${badgeLine}</span>
              <span style="font-size:10px;color:#334155;">${sec.users.length} servidor(es)</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:95px;text-align:left;">MASP</th>
                  <th style="width:55px;text-align:center;">Cargo</th>
                  <th style="text-align:left;">Nome</th>
                  <th style="width:82px;text-align:center;">Data Saída</th>
                  <th style="width:82px;text-align:center;">Data Retorno</th>
                  <th style="width:82px;text-align:center;">Data Saída</th>
                  <th style="width:82px;text-align:center;">Data Retorno</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </section>
        `;
      })
      .join('');

    const html = `
      <!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>Pedido de Férias ${printYear} - ${escapeHtmlText(unit.name)}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; margin: 0; padding: 0; }
            h1 { font-size: 15px; margin: 0 0 4px 0; text-transform: uppercase; }
            p { font-size: 11px; margin: 0; color: #1e293b; }
            .print-page { page-break-after: always; break-after: page; }
            .print-page:last-child { page-break-after: auto; break-after: auto; }
            .group-banner {
              display: flex;
              justify-content: space-between;
              align-items: center;
              background: #f1f5f9;
              border: 1px solid #000;
              padding: 6px 10px;
              margin-bottom: 8px;
              font-size: 11px;
              text-transform: uppercase;
            }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; break-inside: avoid; }
            th { border: 1px solid #000; background: #e2e8f0; padding: 7px 6px; font-weight: 700; text-transform: uppercase; font-size: 10px; }
          </style>
        </head>
        <body>
          ${pagesHtml}
        </body>
      </html>
    `;
    setShowPrintModal(false);
    printDocumentInPage(html, buildStandardDocumentTitle('Pedido de Férias', String(printYear), unit.name));
  };

  const handleCollectiveFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError('');
    setImportObsGeral('');
    setImportFileName(file.name);

    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    if (!mimeType.startsWith('image/') && mimeType !== 'application/pdf') {
      setImportError('Envie uma imagem (JPG, PNG, WEBP) ou arquivo PDF da folha impressa.');
      return;
    }

    setInterpreting(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
        reader.readAsDataURL(file);
      });

      const res = await storage.interpretarFeriasColetiva({
        unitId: unit.id,
        anoReferencia: importYear,
        fileName: file.name,
        mimeType,
        fileBase64: base64
      });

      if (!res.success) {
        setImportError(res.error || 'Falha ao interpretar a imagem/PDF.');
        return;
      }

      const mapped: EditableCollectiveRow[] = (res.rows || []).map((r) => ({
        ...r,
        include: Boolean(r.periodo1InicioBr && r.periodo1RetornoBr) || Boolean(r.periodo2InicioBr && r.periodo2RetornoBr)
      }));
      setCollectiveRows(mapped);
      setImportObsGeral(res.observacaoGeral || '');
      if (mapped.length === 0) {
        setImportError('Nenhuma linha preenchida foi detectada na imagem. Você pode adicionar linhas manualmente abaixo.');
      }
    } catch (err: any) {
      setImportError(err?.message || 'Erro ao processar arquivo.');
    } finally {
      setInterpreting(false);
    }
  };

  const handleBindRowToUser = (tempId: string, newUserId: string) => {
    const matched = users.find((u) => u.id === newUserId);
    setCollectiveRows((prev) =>
      prev.map((row) =>
        row.tempId !== tempId
          ? row
          : {
              ...row,
              userId: matched ? matched.id : '',
              masp: matched ? String(matched.masp || '') : row.masp,
              carreiraSigla: matched ? getCargoSigla(matched.cargo) : row.carreiraSigla,
              nomeUsuario: matched ? matched.name : row.nomeUsuario,
              matchStatus: matched ? 'MATCHED' : 'UNMATCHED'
            }
      )
    );
  };

  const handleUpdateCollectiveField = (
    tempId: string,
    field: keyof EditableCollectiveRow,
    value: string | boolean
  ) => {
    setCollectiveRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row))
    );
  };

  const handleAddManualRow = () => {
    setCollectiveRows((prev) => [
      ...prev,
      {
        tempId: `manual-${Date.now()}`,
        userId: '',
        masp: '',
        carreiraSigla: '',
        nomeUsuario: '',
        periodo1InicioBr: '',
        periodo1RetornoBr: '',
        periodo2InicioBr: '',
        periodo2RetornoBr: '',
        confianca: 'MANUAL',
        observacao: '',
        matchStatus: 'UNMATCHED',
        include: true
      }
    ]);
  };

  const handleSaveColetiva = async () => {
    setImportError('');
    const items: Array<{
      userId: string;
      masp: string;
      carreiraSigla: string;
      nomeUsuario: string;
      ordemPeriodo: number;
      dataInicio: string;
      dataRetorno: string;
    }> = [];

    for (const row of collectiveRows) {
      if (!row.include) continue;
      if (row.periodo1InicioBr && row.periodo1RetornoBr) {
        const ini = dayMonthBrToIso(row.periodo1InicioBr, importYear);
        const ret = dayMonthBrToIso(row.periodo1RetornoBr, importYear);
        if (!ini || !ret) {
          setImportError(`Data inválida no 1º período de ${row.nomeUsuario || 'servidor'}. Use o formato DD/MM.`);
          return;
        }
        items.push({
          userId: row.userId,
          masp: row.masp,
          carreiraSigla: row.carreiraSigla,
          nomeUsuario: row.nomeUsuario,
          ordemPeriodo: 1,
          dataInicio: ini,
          dataRetorno: ret
        });
      }
      if (row.periodo2InicioBr && row.periodo2RetornoBr) {
        const ini = dayMonthBrToIso(row.periodo2InicioBr, importYear);
        const ret = dayMonthBrToIso(row.periodo2RetornoBr, importYear);
        if (!ini || !ret) {
          setImportError(`Data inválida no 2º período de ${row.nomeUsuario || 'servidor'}. Use o formato DD/MM.`);
          return;
        }
        items.push({
          userId: row.userId,
          masp: row.masp,
          carreiraSigla: row.carreiraSigla,
          nomeUsuario: row.nomeUsuario,
          ordemPeriodo: 2,
          dataInicio: ini,
          dataRetorno: ret
        });
      }
    }

    if (items.length === 0) {
      setImportError('Selecione ao menos um período válido (DD/MM → DD/MM) antes de salvar.');
      return;
    }

    setSavingColetiva(true);
    try {
      const res = await storage.salvarFeriasColetiva({
        unitId: unit.id,
        anoReferencia: importYear,
        arquivoOrigem: importFileName || undefined,
        items
      });
      if (!res.success) {
        setImportError(res.error || 'Erro ao salvar ficha de férias coletiva.');
        return;
      }
      const skipMsg =
        res.skipped && res.skipped.length > 0
          ? ` (${res.skipped.length} ignorado(s): ${res.skipped.map((s) => `${s.nomeUsuario}: ${s.reason}`).join('; ')})`
          : '';
      setFeedback({
        type: 'ok',
        text: `Ficha coletiva de ${importYear} salva! ${res.savedCount || 0} período(s) lançado(s)${skipMsg}.`
      });
      setSelectedYear(importYear);
      setShowImportModal(false);
      setCollectiveRows([]);
      onRefresh();
      await loadColetivaRegistros();
    } finally {
      setSavingColetiva(false);
    }
  };

  const computePeriodPreview = (iniBr: string, retBr: string) => {
    const ini = dayMonthBrToIso(iniBr, importYear);
    const ret = dayMonthBrToIso(retBr, importYear);
    if (!ini || !ret || ret <= ini) return null;
    return {
      ini,
      ret,
      uteis: countBusinessDaysBetween(ini, ret, location),
      corridos: diffDaysDateStr(ret, ini)
    };
  };

  return (
    <div className="space-y-4">
      {/* Header & Actions */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2">
              <Sun className="w-5 h-5" />
              <span>Gestão de Férias da Unidade — {unit.name}</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Férias Regulamentares (até <strong>25 dias úteis/ano</strong>) e Férias-Prêmio (<strong>15 ou 30 dias corridos</strong> — sem importação coletiva).
              Calendário bancário: <strong className="text-slate-200">{locationLabel}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-100 focus:outline-none focus:border-amber-500"
            >
              {[currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                <option key={yr} value={yr}>
                  Ano {yr}
                </option>
              ))}
            </select>

            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPrintYear(selectedYear >= currentYear ? selectedYear : currentYear);
                    setShowPrintModal(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Printer className="w-4 h-4 text-amber-400" />
                  <span>Imprimir pedido de férias</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportYear(selectedYear >= currentYear ? selectedYear : currentYear);
                    setImportError('');
                    setCollectiveRows([]);
                    setImportFileName('');
                    setImportObsGeral('');
                    setShowImportModal(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 transition shadow"
                >
                  <FileUp className="w-4 h-4" />
                  <span>Lançar férias coletiva</span>
                </button>
              </>
            )}

            {canManage && pendingCount > 0 && (
              <button
                type="button"
                disabled={approvingAll}
                onClick={handleAprovarTodas}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition shadow disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{approvingAll ? 'Aprovando...' : `Aprovado (${pendingCount} pendente${pendingCount > 1 ? 's' : ''})`}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('USUARIOS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === 'USUARIOS'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Férias por Usuário ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('COLETIVAS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === 'COLETIVAS'
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Fichas Coletivas ({coletivaRegistros.length})</span>
            </button>
          </div>

          {subTab === 'USUARIOS' && (
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar servidor por nome, MASP ou cargo..."
              className="w-full sm:w-64 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          )}
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs flex items-center gap-2 border ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                : 'bg-red-500/10 border-red-500/40 text-red-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Main Content */}
      {subTab === 'USUARIOS' ? (
        <div className="space-y-4">
          {filteredSections.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 italic">
              Nenhum servidor encontrado com o filtro informado.
            </div>
          ) : (
            filteredSections.map((section) => (
              <div
                key={section.id}
                className={`bg-slate-900 rounded-2xl overflow-hidden border ${
                  section.kind === 'SETOR_DIRETO' || section.kind === 'EQUIPE_NO_SETOR'
                    ? 'border-violet-500/35'
                    : section.kind === 'EQUIPE'
                    ? 'border-cyan-500/30'
                    : 'border-slate-800'
                }`}
              >
                <div className="bg-slate-950/80 px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {section.kind === 'SETOR_DIRETO' || section.kind === 'EQUIPE_NO_SETOR' ? (
                      <span className="p-1.5 rounded-lg bg-violet-500/15 border border-violet-500/35 text-violet-300">
                        <Layers className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                        <Users className="w-3.5 h-3.5" />
                      </span>
                    )}

                    {section.setorNome && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-violet-500/20 border border-violet-500/40 text-violet-200">
                        Setor: {section.setorNome}
                      </span>
                    )}
                    {section.equipeNome && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-cyan-500/15 border border-cyan-500/35 text-cyan-200">
                        Equipe: {section.equipeNome}
                      </span>
                    )}
                    {section.kind === 'SEM_SETOR' && (
                      <span className="text-xs font-bold text-slate-200">{section.title}</span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-800 text-slate-300">
                      {section.users.length} servidor(es)
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Ordem: Delegados &rarr; Demais cargos (Ocupação Estratégica primeiro &bull; menor para maior MASP)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="py-2.5 px-4">Servidor / MASP / Cargo</th>
                        <th className="py-2.5 px-4">Saldo Regulamentar ({selectedYear})</th>
                        <th className="py-2.5 px-4">Períodos Lançados ({selectedYear})</th>
                        <th className="py-2.5 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {section.users.map((usr) => {
                        const userFerias = yearFerias.filter((f) => f.userId === usr.id);
                        const regUsed = userFerias
                          .filter((f) => f.tipo === 'REGULAMENTAR')
                          .reduce((acc, f) => acc + Number(f.diasUteis || 0), 0);
                        const regSaldo = Math.max(0, 25 - regUsed);
                        const premUsed = userFerias
                          .filter((f) => f.tipo === 'PREMIO')
                          .reduce((acc, f) => acc + Number(f.diasCorridos || 0), 0);
                        const premSaldo = Math.max(0, 30 - premUsed);
                        const activeAfast = afastamentosList.find(
                          (a) =>
                            a.ativo &&
                            a.userId === usr.id &&
                            a.dataInicio <= todayIso &&
                            (!a.dataFim || a.dataFim >= todayIso)
                        );
                        const strategicLabel = getStrategicBadgeLabel(usr, {
                          equipe: section.equipeObj,
                          unit,
                          department
                        });

                        return (
                          <tr key={`${section.id}-${usr.id}`} className="hover:bg-slate-800/30 transition">
                            <td className="py-3 px-4 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-100">{usr.name}</span>
                                {strategicLabel && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[9px] font-bold uppercase tracking-wider">
                                    {strategicLabel}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {formatMasp(usr.masp)} • {getCargoSigla(usr.cargo)} ({usr.cargo})
                              </div>
                              {activeAfast && (
                                <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                                  <UserX className="w-3 h-3" />
                                  <span>
                                    Afastado{' '}
                                    {activeAfast.podeParticiparPlantaoPatrimonial
                                      ? '(liberado plantão patrimonial)'
                                      : '(NÃO pode plantão patrimonial)'}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 align-top space-y-1">
                              <div>
                                <div className="font-mono font-bold text-amber-300">
                                  Reg.: {regUsed} / 25 úteis
                                </div>
                                <div className="text-[10px] text-emerald-400 font-semibold">
                                  Restam {regSaldo} dia(s) útil(eis)
                                </div>
                              </div>
                              {premUsed > 0 && (
                                <div className="pt-1 border-t border-slate-800/80">
                                  <div className="font-mono font-bold text-cyan-300">
                                    Prêmio: {premUsed} / 30 corr.
                                  </div>
                                  <div className="text-[10px] text-cyan-400/80">
                                    Restam {premSaldo} dia(s)
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 align-top">
                              {userFerias.length === 0 ? (
                                <span className="text-[11px] text-slate-500 italic">Nenhum período lançado</span>
                              ) : (
                                <div className="space-y-1.5">
                                  {userFerias.map((f) => {
                                    const isApproved = f.statusAprovacao === 'APROVADA';
                                    const conflict = detectFeriasTeamConflicts({
                                      targetUser: { id: usr.id, name: usr.name, masp: usr.masp },
                                      equipes,
                                      feriasList: yearFerias,
                                      allUsersById,
                                      candidateStart: f.dataInicio,
                                      candidateReturn: f.dataRetorno,
                                      excludeFeriasId: f.id
                                    });
                                    return (
                                      <div
                                        key={f.id}
                                        className={`p-2 rounded-lg border text-[11px] space-y-1 ${
                                          isApproved
                                            ? 'bg-emerald-950/20 border-emerald-500/40'
                                            : 'bg-slate-950 border-slate-800'
                                        }`}
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                                f.tipo === 'PREMIO'
                                                  ? 'bg-cyan-500/20 text-cyan-300'
                                                  : 'bg-amber-500/20 text-amber-300'
                                              }`}
                                            >
                                              {f.tipo === 'PREMIO' ? 'Prêmio' : 'Regulamentar'}
                                            </span>
                                            <span className="font-mono font-bold text-slate-100">
                                              {formatDateBr(f.dataInicio)} → {formatDateBr(f.dataRetorno)}
                                            </span>
                                            <span className="font-mono text-slate-400">
                                              ({f.diasUteis} úteis / {f.diasCorridos} corridos • {f.anoReferencia})
                                            </span>
                                            <span
                                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase inline-flex items-center gap-1 ${
                                                isApproved
                                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                                  : 'bg-slate-800 text-amber-200 border border-slate-700'
                                              }`}
                                            >
                                              {isApproved ? <ShieldCheck className="w-2.5 h-2.5" /> : <Lock className="w-2.5 h-2.5 opacity-50" />}
                                              {isApproved ? 'Férias Aprovada' : 'Previsão de Férias'}
                                            </span>
                                          </div>
                                          {canManage && !isApproved && (
                                            <button
                                              type="button"
                                              disabled={approvingId === f.id}
                                              onClick={() => handleAprovarIndividual(f.id)}
                                              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition disabled:opacity-50"
                                            >
                                              {approvingId === f.id ? '...' : 'Aprovado'}
                                            </button>
                                          )}
                                        </div>
                                        {conflict.hasConflict && (
                                          <div className="text-[10px] text-amber-300 flex items-start gap-1">
                                            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                            <span>{conflict.message}</span>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right align-top">
                              <button
                                type="button"
                                onClick={() => onOpenUserModal(usr, 'FERIAS')}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Gerenciar</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
              Registros Salvos de Férias Coletivas — Ano {selectedYear}
            </span>
          </div>
          {loadingColetivas ? (
            <div className="p-6 text-xs text-slate-400 italic text-center">Carregando registros coletivos...</div>
          ) : coletivaRegistros.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 italic text-center">
              Nenhuma ficha de férias coletiva importada para {selectedYear} nesta unidade.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">MASP</th>
                    <th className="py-2.5 px-3">Carreira</th>
                    <th className="py-2.5 px-4">Nome</th>
                    <th className="py-2.5 px-3">Período</th>
                    <th className="py-2.5 px-3">Dias Úteis</th>
                    <th className="py-2.5 px-3">Dias Corridos</th>
                    <th className="py-2.5 px-4">Importado por</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {coletivaRegistros.map((reg) => (
                    <tr key={reg.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono">{formatMasp(reg.masp)}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300">{reg.carreiraSigla}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-100">{reg.nomeUsuario}</td>
                      <td className="py-2.5 px-3 font-mono">
                        {formatDateBr(reg.dataInicio)} → {formatDateBr(reg.dataRetorno)} ({reg.ordemPeriodo}º)
                      </td>
                      <td className="py-2.5 px-3 font-mono text-emerald-300 font-bold">{reg.diasUteis}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">{reg.diasCorridos}</td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-400">
                        {reg.importadoPorNome || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Selecionar Ano para Imprimir Pedido de Férias */}
      {showPrintModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Imprimir Pedido de Férias</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Escolha o ano de referência para a folha impressa de preenchimento manual (MASP, Sigla do Cargo, Nome e campos <strong>XX/XX</strong> para Saída e Retorno). Cada <strong>Setor</strong> ou <strong>Equipe</strong> será impresso em uma folha separada, ordenado por Delegados, ocupação estratégica e menor para maior MASP.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {[currentYear, currentYear + 1].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setPrintYear(yr)}
                  className={`py-2.5 rounded-xl border text-xs font-bold transition ${
                    printYear === yr
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/50'
                  }`}
                >
                  Ano {yr} {yr === currentYear ? '(Atual)' : '(Próximo)'}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={triggerPrintSheet}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Folha ({printYear})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Lançar Férias Coletiva (OCR + Revisão Manual antes de Salvar) */}
      {showImportModal && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-5xl shadow-2xl my-6 overflow-hidden">
            <div className="bg-slate-950/80 px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-indigo-300 flex items-center gap-2">
                  <FileUp className="w-5 h-5" />
                  <span>Lançar Férias Coletiva (Regulamentares) — {unit.name}</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Importe a foto ou PDF da folha manuscrita. Revise e corrija qualquer número interpretado antes de salvar no ano de referência.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-300">Ano da Ficha:</span>
                  {[currentYear, currentYear + 1].map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setImportYear(yr)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        importYear === yr
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-900 border border-slate-700 text-slate-400'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                  <span className="text-[11px] text-slate-400 ml-2">
                    Feriados: <strong className="text-slate-200">{locationLabel}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddManualRow}
                    disabled={interpreting}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Adicionar linha manual</span>
                  </button>
                  <label className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
                    {interpreting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    <span>{interpreting ? 'Lendo manuscritos...' : 'Importar Imagem ou PDF'}</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      disabled={interpreting}
                      onChange={handleCollectiveFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {importError && (
                <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {importObsGeral && (
                <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl px-3.5 py-2 text-xs text-sky-200">
                  <strong>Observação da leitura:</strong> {importObsGeral}
                </div>
              )}

              {collectiveRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">
                      Revise e corrija os dados antes de salvar ({collectiveRows.length} linha(s)):
                    </span>
                    <button
                      type="button"
                      onClick={handleAddManualRow}
                      className="text-[11px] font-bold text-amber-400 hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar linha
                    </button>
                  </div>
                  <div className="overflow-x-auto border border-slate-800 rounded-xl">
                    <table className="w-full text-left text-[11px] text-slate-300">
                      <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="py-2 px-2 text-center">Inc.</th>
                          <th className="py-2 px-2">Servidor (Vincular)</th>
                          <th className="py-2 px-2">1º Saída (DD/MM)</th>
                          <th className="py-2 px-2">1º Retorno (DD/MM)</th>
                          <th className="py-2 px-2">2º Saída (DD/MM)</th>
                          <th className="py-2 px-2">2º Retorno (DD/MM)</th>
                          <th className="py-2 px-2">Cálculo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {collectiveRows.map((row) => {
                          const p1 = computePeriodPreview(row.periodo1InicioBr, row.periodo1RetornoBr);
                          const p2 = computePeriodPreview(row.periodo2InicioBr, row.periodo2RetornoBr);
                          const totalUteis = (p1?.uteis || 0) + (p2?.uteis || 0);
                          const totalCorridos = (p1?.corridos || 0) + (p2?.corridos || 0);
                          return (
                            <tr key={row.tempId} className={!row.userId ? 'bg-amber-950/20' : ''}>
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={row.include}
                                  onChange={(e) => handleUpdateCollectiveField(row.tempId, 'include', e.target.checked)}
                                />
                              </td>
                              <td className="py-2 px-2 min-w-[210px]">
                                <select
                                  value={row.userId}
                                  onChange={(e) => handleBindRowToUser(row.tempId, e.target.value)}
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
                                >
                                  <option value="">-- Selecione: {row.nomeUsuario || row.masp || 'Não vinculado'} --</option>
                                  {users.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {formatMasp(u.masp)} | {getCargoSigla(u.cargo)} | {u.name}
                                    </option>
                                  ))}
                                </select>
                                {row.observacao && (
                                  <div className="text-[10px] text-amber-300 mt-0.5">{row.observacao}</div>
                                )}
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  maxLength={5}
                                  value={row.periodo1InicioBr}
                                  onChange={(e) => handleUpdateCollectiveField(row.tempId, 'periodo1InicioBr', e.target.value)}
                                  placeholder="DD/MM"
                                  className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 font-mono text-center text-slate-100"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  maxLength={5}
                                  value={row.periodo1RetornoBr}
                                  onChange={(e) => handleUpdateCollectiveField(row.tempId, 'periodo1RetornoBr', e.target.value)}
                                  placeholder="DD/MM"
                                  className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 font-mono text-center text-slate-100"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  maxLength={5}
                                  value={row.periodo2InicioBr}
                                  onChange={(e) => handleUpdateCollectiveField(row.tempId, 'periodo2InicioBr', e.target.value)}
                                  placeholder="DD/MM"
                                  className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 font-mono text-center text-slate-100"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  maxLength={5}
                                  value={row.periodo2RetornoBr}
                                  onChange={(e) => handleUpdateCollectiveField(row.tempId, 'periodo2RetornoBr', e.target.value)}
                                  placeholder="DD/MM"
                                  className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 font-mono text-center text-slate-100"
                                />
                              </td>
                              <td className="py-2 px-2 font-mono whitespace-nowrap">
                                <span className={totalUteis > 25 ? 'text-red-400 font-bold' : 'text-emerald-300 font-bold'}>
                                  {totalUteis} úteis
                                </span>
                                <span className="text-slate-400"> / {totalCorridos} corr.</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingColetiva || collectiveRows.length === 0}
                  onClick={handleSaveColetiva}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{savingColetiva ? 'Salvando...' : `Salvar Ficha de Férias (${importYear})`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
