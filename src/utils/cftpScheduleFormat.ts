import { AcademyCourse, GestaoCursosRemessa } from '../types';

export interface CftpSlotDefinition {
  id: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  order: number;
  title: string;
  start: string;
  end: string;
  description: string; // e.g. "2º Horário - 10h às 11h40min"
}

export const CFTP_SLOT_DEFINITIONS: CftpSlotDefinition[] = [
  {
    id: 'slot1',
    order: 1,
    title: '1º Horário',
    start: '08:00',
    end: '09:40',
    description: '1º Horário - 08h às 09h40min'
  },
  {
    id: 'slot2',
    order: 2,
    title: '2º Horário',
    start: '10:00',
    end: '11:40',
    description: '2º Horário - 10h às 11h40min'
  },
  {
    id: 'slot3',
    order: 3,
    title: '3º Horário',
    start: '14:00',
    end: '15:40',
    description: '3º Horário - 14h às 15h40min'
  },
  {
    id: 'slot4',
    order: 4,
    title: '4º Horário',
    start: '16:00',
    end: '17:40',
    description: '4º Horário - 16h às 17h40min'
  },
  {
    id: 'slot5',
    order: 5,
    title: '5º Horário',
    start: '18:00',
    end: '19:40',
    description: '5º Horário - 18h às 19h40min'
  }
];

export function normCftpTurmaKey(raw?: string | null): string {
  const noAccent = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  const compact = noAccent.replace(/[\s\-_]+/g, '');
  if (!compact) return '';
  const m = compact.match(/^([A-Z]{1,6})0*(\d{1,3})([A-Z]*)$/);
  if (m) {
    const num = parseInt(m[2], 10);
    if (!isNaN(num) && num > 0) {
      return `${m[1]}${String(num).padStart(2, '0')}${m[3] || ''}`;
    }
  }
  return compact;
}

export function normPersonName(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normText(v?: string | null): string {
  return normCftpTurmaKey(v);
}

export function formatIsoToBrDate(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[1]}/${br[2]}/${br[3]}`;
  return s;
}

export function normalizeDateToIso(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

export function formatHourHumanPt(raw?: string | null): string {
  if (!raw) return '';
  const clean = String(raw).trim();
  const m = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return clean;
  const hh = m[1].padStart(2, '0');
  const mm = m[2];
  return mm === '00' ? `${hh}h` : `${hh}h${mm}min`;
}

export function resolveCftpSlotFromRaw(
  rawHora?: string | null,
  rawEnd?: string | null
): CftpSlotDefinition | null {
  const h = String(rawHora || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (!h) return null;

  if (h.includes('5o') || h.includes('5º') || h.includes('5°') || h.includes('5a') || h.includes('5ª') || h.startsWith('18:') || h.includes('18h') || h.startsWith('19:')) {
    return CFTP_SLOT_DEFINITIONS[4];
  }
  if (h.includes('4o') || h.includes('4º') || h.includes('4°') || h.includes('4a') || h.includes('4ª') || h.startsWith('16:') || h.includes('16h') || h.startsWith('17:')) {
    return CFTP_SLOT_DEFINITIONS[3];
  }
  if (h.includes('3o') || h.includes('3º') || h.includes('3°') || h.includes('3a') || h.includes('3ª') || h.startsWith('14:') || h.includes('14h') || h.startsWith('15:')) {
    return CFTP_SLOT_DEFINITIONS[2];
  }
  if (h.includes('2o') || h.includes('2º') || h.includes('2°') || h.includes('2a') || h.includes('2ª') || h.startsWith('10:') || h.includes('10h') || h.startsWith('11:')) {
    return CFTP_SLOT_DEFINITIONS[1];
  }
  if (h.includes('1o') || h.includes('1º') || h.includes('1°') || h.includes('1a') || h.includes('1ª') || h.startsWith('08:') || h.startsWith('8:') || h.includes('08h') || h.includes('8h') || h.startsWith('09:')) {
    return CFTP_SLOT_DEFINITIONS[0];
  }

  // Fallback for custom times
  if (rawEnd) {
    return {
      id: 'slot1',
      order: 1,
      title: 'Horário',
      start: String(rawHora).trim(),
      end: String(rawEnd).trim(),
      description: `${formatHourHumanPt(rawHora)} às ${formatHourHumanPt(rawEnd)}`
    };
  }
  return null;
}

/**
 * Formata data e horário de aula CFTP com descrição completa, no padrão:
 * "01/12/2026 2º Horário - 10h às 11h40min"
 */
export function formatCftpDateAndSlotDescription(
  dataAula?: string | null,
  horarioInicio?: string | null,
  horarioFim?: string | null
): string {
  const brDate = formatIsoToBrDate(dataAula);
  const slot = resolveCftpSlotFromRaw(horarioInicio, horarioFim);

  let slotText = '';
  if (slot) {
    // Se vier horário customizado diferente do padrão do slot, preserva a faixa real junto com o título do horário
    const startClean = String(horarioInicio || '').trim();
    const endClean = String(horarioFim || '').trim();
    if (startClean && endClean && (startClean !== slot.start || endClean !== slot.end)) {
      slotText = `${slot.title} - ${formatHourHumanPt(startClean)} às ${formatHourHumanPt(endClean)}`;
    } else {
      slotText = slot.description;
    }
  } else if (horarioInicio && horarioFim) {
    slotText = `${formatHourHumanPt(horarioInicio)} às ${formatHourHumanPt(horarioFim)}`;
  } else if (horarioInicio) {
    slotText = formatHourHumanPt(horarioInicio);
  }

  return [brDate, slotText].filter(Boolean).join(' ').trim();
}

/**
 * Tenta localizar data, horário e sala de uma aula na grade do curso (moduleSchedule)
 * quando a remessa não trouxe esses dados preenchidos.
 */
export function lookupCourseLessonSchedule(
  courses: AcademyCourse[],
  cursoId?: string | null,
  turmaCodigo?: string | null,
  numeroAula?: number | null,
  siglaDisciplina?: string | null
): { dataAula: string; horarioInicio: string; horarioFim: string; salaAula?: string } | null {
  if (!cursoId || !turmaCodigo || !numeroAula) return null;
  const course = courses.find((c) => c.id === cursoId);
  if (!course || !Array.isArray(course.moduleSchedule) || course.moduleSchedule.length === 0) {
    return null;
  }

  const targetTurma = normText(turmaCodigo);
  const targetSigla = siglaDisciplina ? normText(siglaDisciplina) : '';

  const rows = course.moduleSchedule
    .map((r) => {
      const iso = normalizeDateToIso(r.data);
      const slot = resolveCftpSlotFromRaw(r.horario) || CFTP_SLOT_DEFINITIONS[0];
      return {
        raw: r,
        iso,
        slot,
        turmaKey: normText(r.turma),
        siglaKey: normText(r.sigla)
      };
    })
    .filter((x) => x.iso && x.turmaKey === targetTurma)
    .sort((a, b) => a.iso.localeCompare(b.iso) || a.slot.order - b.slot.order);

  if (rows.length === 0) return null;

  // Filtrar por sigla se informada, senão tentar priorizar disciplinas de tiro/armamento ou contar sequencialmente
  const filtered = targetSigla
    ? rows.filter((x) => x.siglaKey === targetSigla)
    : rows;

  const pool = filtered.length > 0 ? filtered : rows;
  const targetIdx = Math.max(0, Number(numeroAula) - 1);
  const chosen = pool[targetIdx] || pool[0];
  if (!chosen) return null;

  return {
    dataAula: chosen.iso,
    horarioInicio: chosen.slot.start,
    horarioFim: chosen.slot.end,
    salaAula: chosen.raw.sala ? String(chosen.raw.sala).trim() : undefined
  };
}

/**
 * Retorna a string completa de Data e Horário com Descrição para um recibo CFTP,
 * combinando dados da própria remessa ou inferindo da grade do curso se ausentes.
 */
export function resolveRemessaCftpScheduleLabel(
  remessa: GestaoCursosRemessa,
  courses: AcademyCourse[] = []
): {
  fullLabel: string;
  salaAula: string;
} {
  let dataAula = remessa.dataAula || '';
  let horarioInicio = remessa.horarioInicio || '';
  let horarioFim = remessa.horarioFim || '';
  let salaAula = remessa.salaAula || '';

  if ((!dataAula || !horarioInicio) && courses.length > 0) {
    const inferred = lookupCourseLessonSchedule(
      courses,
      remessa.cursoId,
      remessa.turmaCodigo,
      remessa.numeroAula,
      remessa.siglaDisciplina
    );
    if (inferred) {
      if (!dataAula) dataAula = inferred.dataAula;
      if (!horarioInicio) horarioInicio = inferred.horarioInicio;
      if (!horarioFim) horarioFim = inferred.horarioFim;
      if (!salaAula && inferred.salaAula) salaAula = inferred.salaAula;
    }
  }

  // Fallback para data da assinatura/criação caso a aula não esteja agendada no calendário
  if (!dataAula && (remessa.assinaturaRemetenteEm || remessa.createdAt)) {
    dataAula = normalizeDateToIso(remessa.assinaturaRemetenteEm || remessa.createdAt);
  }

  const fullLabel = formatCftpDateAndSlotDescription(dataAula, horarioInicio, horarioFim);
  return {
    fullLabel: fullLabel || 'Conforme grade CFTP',
    salaAula
  };
}
