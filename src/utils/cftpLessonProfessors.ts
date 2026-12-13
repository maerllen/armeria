import {
  CftpModuleScheduleRow,
  DesignacaoEquipeTurmaCftp,
  EquipeProfessoresCursoFormacao,
  ProfessorLotacao,
  User
} from '../types';
import { normCftpTurmaKey, normPersonName } from './cftpScheduleFormat';

export interface ResolvedCftpLessonProfessor {
  posto: '01' | '02' | '03' | '04' | '05' | '06';
  id?: string;
  nome: string;
  sigla: string;
  masp?: string;
  lotacao?: ProfessorLotacao | null;
}

export interface ResolvedCftpLessonTeamResult {
  equipeId?: string;
  equipeApelido?: string;
  fromDetailedSchedule: boolean;
  professores: ResolvedCftpLessonProfessor[];
}

export function normalizeCftpLessonIsoDate(raw?: string | null): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (br) {
    const y = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${y}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  return '';
}

export function normalizeCftpLessonSlotKey(raw?: string | null): string {
  const t = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!t) return '';
  if (t === 'slot1' || t.includes('1o') || t.includes('1º') || t.includes('1ª') || t.includes('08:') || t.includes('8:') || t.includes('07:') || t.includes('7:')) {
    return 'slot1';
  }
  if (t === 'slot2' || t.includes('2o') || t.includes('2º') || t.includes('2ª') || t.includes('10:') || t.includes('10h')) {
    return 'slot2';
  }
  if (t === 'slot3' || t.includes('3o') || t.includes('3º') || t.includes('3ª') || t.includes('14:') || t.includes('14h') || t.includes('13:')) {
    return 'slot3';
  }
  if (t === 'slot4' || t.includes('4o') || t.includes('4º') || t.includes('4ª') || t.includes('16:') || t.includes('16h') || t.includes('15:')) {
    return 'slot4';
  }
  if (t === 'slot5' || t.includes('5o') || t.includes('5º') || t.includes('5ª') || t.includes('18:') || t.includes('18h') || t.includes('19:')) {
    return 'slot5';
  }
  const m = t.match(/(\d{1,2})[:h](\d{2})/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  return t;
}

function buildFallbackSigla(name: string): string {
  const words = String(name || '')
    .replace(/^(Dr\.|Dra\.|Prof\.|Professor|Professora)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return (words[0]?.slice(0, 2) || '').toUpperCase();
}

/**
 * Resolve os professores efetivamente escalados para uma aula específica do CFTP
 * (data + turma + matéria + horário), priorizando:
 *  1) Escala detalhada por aula (eq.escalaAulas — inclui Professores do Interior,
 *     múltiplos Professores 01 por data e rodízio de 02/03/04);
 *  2) Professores sincronizados diretamente na linha do horário (row.professoresEscalados);
 *  3) Fallback para designações + equipe base (com suporte a eq.periodosProf01).
 */
export function resolveCftpLessonProfessors(params: {
  cursoId: string;
  isoDate: string;
  turmaRaw: string;
  materiaSigla: string;
  horarioRaw?: string;
  rowProfessoresEscalados?: CftpModuleScheduleRow['professoresEscalados'];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  allUsers: User[];
}): ResolvedCftpLessonTeamResult {
  const {
    cursoId,
    isoDate,
    turmaRaw,
    materiaSigla,
    horarioRaw,
    rowProfessoresEscalados,
    equipesCftpList,
    designacoesCftpList,
    allUsers
  } = params;

  const targetDate = normalizeCftpLessonIsoDate(isoDate);
  const targetTurmaKey = normCftpTurmaKey(turmaRaw);
  const targetMateria = String(materiaSigla || '').trim().toUpperCase();
  const targetSlotKey = normalizeCftpLessonSlotKey(horarioRaw);

  const profs: ResolvedCftpLessonProfessor[] = [];
  let equipeId: string | undefined;
  let equipeApelido: string | undefined;

  const pushProfessor = (
    posto: ResolvedCftpLessonProfessor['posto'],
    rawId?: string,
    rawNome?: string,
    rawSigla?: string,
    rawLotacao?: ProfessorLotacao | null
  ) => {
    const cleanNome = String(rawNome || '').trim();
    const cleanId = rawId ? String(rawId).trim() : undefined;
    if (!cleanNome && !cleanId) return;

    const matchedUser =
      (cleanId ? allUsers.find((u) => u.id === cleanId) : undefined) ||
      (cleanNome
        ? allUsers.find((u) => normPersonName(u.name) === normPersonName(cleanNome))
        : undefined);

    const resolvedName = matchedUser?.name || cleanNome;
    const resolvedId = matchedUser?.id || cleanId;
    if (!resolvedName) return;

    const alreadyAdded = profs.some(
      (p) =>
        (resolvedId && p.id && p.id === resolvedId) ||
        normPersonName(p.nome) === normPersonName(resolvedName)
    );
    if (alreadyAdded) return;

    const resolvedSigla = (
      String(rawSigla || '').trim() ||
      String(matchedUser?.professorSigla || matchedUser?.professor_sigla || '').trim() ||
      buildFallbackSigla(resolvedName)
    ).toUpperCase();

    profs.push({
      posto,
      id: resolvedId,
      nome: resolvedName,
      sigla: resolvedSigla,
      masp: matchedUser?.masp,
      lotacao: rawLotacao ?? matchedUser?.professorLotacao ?? null
    });
  };

  const matchedDesigs = (designacoesCftpList || []).filter((d) => {
    if (d.cursoId !== cursoId) return false;
    if (normCftpTurmaKey(d.turma) !== targetTurmaKey) return false;
    if (targetMateria && String(d.materia || '').trim().toUpperCase() !== targetMateria) return false;
    const p = normalizeCftpLessonIsoDate(d.primeiraAula || '');
    const u = normalizeCftpLessonIsoDate(d.ultimaAula || '');
    if (p && targetDate && targetDate < p) return false;
    if (u && targetDate && targetDate > u) return false;
    return true;
  });

  // 1. Escala detalhada por aula das equipes do curso (contempla Professores do Interior, múltiplos Prof 01 e rodízio 02/03/04)
  const candidateTeams = (equipesCftpList || []).filter((e) => {
    if (e.cursoId !== cursoId) return false;
    const eqMat = String(e.materia || '').trim().toUpperCase();
    if (targetMateria && eqMat && eqMat !== targetMateria) return false;
    const hasTurma =
      (Array.isArray(e.turmas) && e.turmas.some((t) => normCftpTurmaKey(t) === targetTurmaKey)) ||
      (Array.isArray(e.escalaAulas) &&
        e.escalaAulas.some((a) => normCftpTurmaKey(a.turma) === targetTurmaKey));
    return hasTurma || matchedDesigs.some((d) => d.equipeId === e.id);
  });

  let fromDetailedSchedule = false;
  for (const eq of candidateTeams) {
    const aulas = Array.isArray(eq.escalaAulas) ? eq.escalaAulas : [];
    const matchedAula =
      (targetSlotKey
        ? aulas.find(
            (a) =>
              normalizeCftpLessonIsoDate(a.data) === targetDate &&
              normCftpTurmaKey(a.turma) === targetTurmaKey &&
              normalizeCftpLessonSlotKey(a.horario) === targetSlotKey
          )
        : undefined) ||
      aulas.find(
        (a) =>
          normalizeCftpLessonIsoDate(a.data) === targetDate &&
          normCftpTurmaKey(a.turma) === targetTurmaKey
      );

    if (matchedAula) {
      fromDetailedSchedule = true;
      if (!equipeId) equipeId = eq.id;
      if (!equipeApelido) equipeApelido = eq.apelidoEquipe;
      pushProfessor('01', matchedAula.prof01Id, matchedAula.prof01Nome, matchedAula.prof01Sigla);
      pushProfessor('02', matchedAula.prof02Id, matchedAula.prof02Nome, matchedAula.prof02Sigla);
      pushProfessor('03', matchedAula.prof03Id, matchedAula.prof03Nome, matchedAula.prof03Sigla);
      pushProfessor('04', matchedAula.prof04Id, matchedAula.prof04Nome, matchedAula.prof04Sigla);
    }
  }

  // 2. Professores sincronizados diretamente na linha do horário do CFTP (HORARIO_MODULO_CFTP.PROFESSORES_ESCALADOS_JSON)
  if (!fromDetailedSchedule && Array.isArray(rowProfessoresEscalados) && rowProfessoresEscalados.length > 0) {
    fromDetailedSchedule = true;
    if (!equipeApelido) {
      equipeApelido = matchedDesigs[0]?.apelidoEquipe || candidateTeams[0]?.apelidoEquipe;
      equipeId = matchedDesigs[0]?.equipeId || candidateTeams[0]?.id;
    }
    for (const p of rowProfessoresEscalados) {
      pushProfessor(p.posto, p.id, p.nome, p.sigla, p.lotacao ?? null);
    }
  }

  // 3. Fallback: designações + equipe base (com suporte a períodos de múltiplos Professores 01)
  if (!fromDetailedSchedule) {
    const fallbackPairs: Array<{ eq?: EquipeProfessoresCursoFormacao; d?: DesignacaoEquipeTurmaCftp }> =
      matchedDesigs.length > 0
        ? matchedDesigs.map((d) => ({
            eq: (equipesCftpList || []).find((e) => e.id === d.equipeId),
            d
          }))
        : candidateTeams.map((eq) => ({ eq }));

    for (const { eq, d } of fallbackPairs) {
      if (!equipeId) equipeId = eq?.id || d?.equipeId;
      if (!equipeApelido) equipeApelido = d?.apelidoEquipe || eq?.apelidoEquipe;
      const matchedP01 = Array.isArray(eq?.periodosProf01)
        ? eq.periodosProf01.find((p) => {
            const ini = normalizeCftpLessonIsoDate(p.dataInicio);
            const fim = normalizeCftpLessonIsoDate(p.dataFim);
            return (!ini || !targetDate || targetDate >= ini) && (!fim || !targetDate || targetDate <= fim);
          })
        : undefined;

      pushProfessor(
        '01',
        matchedP01?.prof01Id || eq?.equipe01Id,
        matchedP01?.prof01Nome || d?.equipe01 || eq?.equipe01,
        matchedP01?.prof01Sigla
      );
      pushProfessor('02', eq?.equipe02Id, d?.equipe02 || eq?.equipe02);
      pushProfessor('03', eq?.equipe03Id, d?.equipe03 || eq?.equipe03);
      pushProfessor('04', eq?.equipe04Id, d?.equipe04 || eq?.equipe04);
      pushProfessor('05', eq?.equipe05Id, d?.equipe05 || eq?.equipe05);
      pushProfessor('06', eq?.equipe06Id, d?.equipe06 || eq?.equipe06);
    }
  }

  return {
    equipeId,
    equipeApelido,
    fromDetailedSchedule,
    professores: profs
  };
}
