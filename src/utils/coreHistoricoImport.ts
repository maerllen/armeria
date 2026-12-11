import * as XLSX from 'xlsx';
import {
  AcionamentoViaOperacao,
  DetalheAdicionalOperacao,
  EquipeEmpregadaOperacao,
  EquipeUnidade,
  OperadorOperacaoPolicial,
  TipoAtendimentoAdministrativoSub,
  TipoAtendimentoEscoltaSub,
  TipoAtendimentoEstruturadoOperacao,
  TipoAtendimentoExplosivosSub,
  User,
  formatTipoAtendimentoEstruturadoResumo
} from '../types';

export interface ParsedCoreHistoricoOperator {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  unitId?: string;
  numeroOperador?: string;
  matchedUser: boolean;
  rawToken: string;
  signed: boolean;
  autoSigned: boolean;
}

export interface ParsedCoreHistoricoTeam {
  id: string;
  nome: string;
  matchedExisting: boolean;
}

export interface ParsedCoreHistoricoRow {
  rowNumber: number;
  importHash: string;
  dataOperacao: string; // YYYY-MM-DD
  dataSaidaBase: string; // YYYY-MM-DD
  horaSaidaBase: string; // HH:mm
  horaOperacao: string; // HH:mm
  estadoOperacao: string; // UF
  municipioOperacao: string;
  enderecoFato: string;
  unidadeSolicitante: string;
  acionamentoVia: AcionamentoViaOperacao;
  acionamentoOutrosDescricao: string;
  acionamentoObservacoes: string;
  departamentosApoio: string[];
  tipoAtendimento: string;
  tiposAtendimentoEstruturado: TipoAtendimentoEstruturadoOperacao;
  sinopse: string;
  reds: string;
  equipes: ParsedCoreHistoricoTeam[];
  operadores: ParsedCoreHistoricoOperator[];
  detalhesAdicionais: DetalheAdicionalOperacao;
  generoHistorico: string;
  tipoHistorico: string;
  houveFlagrante: boolean | null;
  utilizouDrone: boolean | null;
  quantidadePresosHistorico: number | null;
  emailRegistroHistorico: string;
  dataHoraCarimboHistorico: string | null; // YYYY-MM-DD HH:mm:ss
  operadoresRawHistorico: string;
  warnings: string[];
}

export interface ParsedCoreHistoricoSheet {
  sheetName: string;
  totalRowsRead: number;
  validRows: ParsedCoreHistoricoRow[];
  skippedEmptyRows: number;
  detectedColumns: Record<string, string>;
}

export interface ParsedCoreHistoricoWorkbook {
  fileName: string;
  sheets: ParsedCoreHistoricoSheet[];
  recommendedSheetName: string;
}

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
]);

const CITY_TYPO_FIXES: Record<string, string> = {
  caonas: 'Canoas',
  dourodos: 'Dourados',
  'alem paraiba': 'Além Paraíba',
  'teofilo otoni': 'Teófilo Otoni',
  divinopolis: 'Divinópolis',
  uberlandia: 'Uberlândia',
  unai: 'Unaí'
};

const normalizeStr = (val: unknown): string =>
  String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const cleanCellText = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
};

const normalizeOperatorNum = (raw?: string | null): string => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 1 ? `0${digits}` : digits;
};

/**
 * Deterministic 64-char hex fingerprint (works identically in browser & Node without WebCrypto).
 */
export function computeCoreHistoricoHash(parts: string[]): string {
  const input = parts.map(p => normalizeStr(p)).join('|');
  const seeds = [
    0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b,
    0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0x94d049bb
  ];
  const state = [...seeds];
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    for (let s = 0; s < state.length; s++) {
      let h = state[s] ^ (ch + s * 31 + i);
      h = Math.imul(h, 0x01000193 + s * 2);
      h ^= h >>> 13;
      state[s] = h >>> 0;
    }
  }
  return state.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function parseDateToIsoYmd(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = val.getUTCMonth() + 1;
    const d = val.getUTCDate();
    if (y >= 1990 && y <= 2100) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y >= 1990 && parsed.y <= 2100) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }

  const s = String(val).trim();
  if (!s) return '';

  // ISO YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const brMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (brMatch) {
    let a = Number(brMatch[1]);
    let b = Number(brMatch[2]);
    let y = Number(brMatch[3]);
    if (y < 100) y += 2000;
    // Handle both DD/MM/YYYY and rare MM/DD/YYYY (if b > 12 swap)
    if (b > 12 && a <= 12) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12 && y >= 1990 && y <= 2100) {
      return `${y}-${pad2(b)}-${pad2(a)}`;
    }
  }

  return '';
}

function parseTimestampToMysqlDatetime(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    if (y >= 1990 && y <= 2100) {
      return `${y}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())} ${pad2(
        val.getUTCHours()
      )}:${pad2(val.getUTCMinutes())}:${pad2(val.getUTCSeconds())}`;
    }
  }

  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y >= 1990 && parsed.y <= 2100) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)} ${pad2(parsed.H || 0)}:${pad2(
        parsed.M || 0
      )}:${pad2(Math.floor(parsed.S || 0))}`;
    }
  }

  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))} ${pad2(
      Number(isoMatch[4])
    )}:${pad2(Number(isoMatch[5]))}:${pad2(Number(isoMatch[6] || 0))}`;
  }

  const dOnly = parseDateToIsoYmd(val);
  if (dOnly) return `${dOnly} 00:00:00`;
  return null;
}

function parseBooleanSimNao(val: unknown): boolean | null {
  const n = normalizeStr(val);
  if (!n) return null;
  if (n === 'sim' || n === 's' || n === 'yes' || n === 'true' || n === '1') return true;
  if (n === 'nao' || n === 'n' || n === 'no' || n === 'false' || n === '0') return false;
  return null;
}

function parseQuantidadePresos(val: unknown): number | null {
  const s = String(val ?? '').trim();
  if (!s) return null;
  const n = normalizeStr(s);
  if (n === 'nao' || n === 'nenhum' || n === 'nenhuma' || n === '0' || n === '00' || n === '-') return 0;
  const numMatch = s.match(/\d+/);
  if (numMatch) {
    const num = parseInt(numMatch[0], 10);
    if (Number.isFinite(num) && num >= 0 && num <= 999) return num;
  }
  if (n === 'sim') return 1;
  return null;
}

function parseCidadeEstado(rawCidade: string): { municipio: string; uf: string } {
  const cleaned = rawCidade.replace(/\s+/g, ' ').trim();
  if (!cleaned) return { municipio: 'Belo Horizonte', uf: 'MG' };

  // Pattern: "Cidade/UF" or "Cidade - UF"
  const slashMatch = cleaned.match(/^(.+?)\s*[\/\-]\s*([A-Za-z]{2})$/);
  if (slashMatch) {
    const ufCand = slashMatch[2].toUpperCase();
    if (VALID_UFS.has(ufCand)) {
      const rawCity = slashMatch[1].trim();
      const fixed = CITY_TYPO_FIXES[normalizeStr(rawCity)] || rawCity;
      return { municipio: fixed.slice(0, 160), uf: ufCand };
    }
  }

  const fixed = CITY_TYPO_FIXES[normalizeStr(cleaned)] || cleaned;
  return { municipio: fixed.slice(0, 160), uf: 'MG' };
}

function parseRedsField(rawReds: string): { reds: string; extraObservation: string } {
  const cleaned = rawReds.replace(/\s+/g, ' ').trim();
  if (!cleaned) return { reds: '', extraObservation: '' };

  const norm = normalizeStr(cleaned);
  if (
    norm === 'nao ha' ||
    norm === 'nao houve' ||
    norm === 'sem reds' ||
    norm === 'nao informado' ||
    norm === 'nao' ||
    norm === 'n/a' ||
    norm === '-' ||
    norm === '.' ||
    norm === 'xxx'
  ) {
    return { reds: '', extraObservation: '' };
  }

  // Extract standard MG REDS (e.g. 2026-040800502-001 or 2025051036084-001)
  const stdMatch = cleaned.match(/\b(\d{4}[-.]?\d{7,10}(?:-\d{1,3})?)\b/);
  if (stdMatch) {
    const primary = stdMatch[1].replace(/\./g, '-').replace(/[^0-9-]/g, '').slice(0, 25);
    const hasExtra = cleaned.replace(/^n[º°o]?\s*/i, '').trim() !== stdMatch[1].trim();
    return {
      reds: primary,
      extraObservation: hasExtra ? `REDS original: ${cleaned}` : ''
    };
  }

  // Fallback: keep numeric/hyphen part if looks like a bulletin number
  const onlyChars = cleaned.replace(/[^0-9-]/g, '').slice(0, 25);
  if (onlyChars.length >= 8) {
    return {
      reds: onlyChars,
      extraObservation: cleaned !== onlyChars ? `REDS original: ${cleaned}` : ''
    };
  }

  return { reds: '', extraObservation: `REDS original: ${cleaned}` };
}

function mapGeneroTipoToStructured(
  rawGenero: string,
  rawTipo: string,
  rawSinopse: string
): {
  estruturado: TipoAtendimentoEstruturadoOperacao;
  tipoResumo: string;
  isCrise: boolean;
} {
  const genero = normalizeStr(rawGenero);
  const tipo = normalizeStr(rawTipo);
  const sinopse = normalizeStr(rawSinopse);

  const estruturado: TipoAtendimentoEstruturadoOperacao = {
    categorias: [],
    operacionalOpcoes: [],
    escoltaOpcoes: [],
    explosivosOpcoes: [],
    administrativoOpcoes: []
  };

  let isCrise = false;

  // 1. Escolta para incineração de drogas -> Administrativo
  if (tipo.includes('incineracao')) {
    estruturado.categorias = ['Administrativo'];
    estruturado.administrativoOpcoes = ['Escolta para incineração de drogas'];
  }
  // 2. Eventos / Administrativo
  else if (
    tipo.startsWith('eventos/') ||
    tipo.includes('velorio') ||
    tipo.includes('acao social') ||
    tipo.includes('acoes sociais') ||
    tipo.includes('acadepol') ||
    tipo.includes('palestra') ||
    tipo.includes('seminario') ||
    tipo.includes('inauguracao') ||
    tipo.includes('apresentacao') ||
    tipo.includes('simulacao') ||
    tipo.includes('entrega de armas') ||
    tipo.includes('entrega de viaturas') ||
    tipo.includes('outros orgaos')
  ) {
    estruturado.categorias = ['Administrativo'];
    const opts: TipoAtendimentoAdministrativoSub[] = [];
    if (tipo.includes('acoes sociais') || tipo.includes('acao social')) opts.push('Ações sociais');
    if (tipo.includes('entrega de armas')) opts.push('Entrega de armas');
    if (tipo.includes('entrega de viaturas')) opts.push('Entrega de viaturas');
    if (tipo.includes('acadepol')) opts.push('ACADEPOL');
    if (tipo.includes('apresentacao') || tipo.includes('demonstrac') || tipo.includes('simulacao')) {
      opts.push('Apresentação e demonstração da CORE');
    }
    if (tipo.includes('inauguracao')) opts.push('Inauguração de Unidades Policiais');
    if (tipo.includes('palestra') || tipo.includes('seminario')) {
      if (sinopse.includes('seminario')) opts.push('Seminários');
      if (sinopse.includes('palestra') || opts.length === 0) opts.push('Palestras');
    }
    if (tipo.includes('outros orgaos')) opts.push('Participações de eventos de outros órgãos');
    if (tipo.includes('velorio')) opts.push('Velório');
    if (opts.length === 0) opts.push('Ações sociais');
    estruturado.administrativoOpcoes = Array.from(new Set(opts));
  }
  // 3. Artefatos explosivos -> Operacional -> Explosivos
  else if (tipo.includes('explosivo') || tipo.includes('artefato')) {
    estruturado.categorias = ['Operacional'];
    estruturado.operacionalOpcoes = ['Explosivos'];
    const expOpts: TipoAtendimentoExplosivosSub[] = [];
    if (sinopse.includes('destruicao no local') || sinopse.includes('detonacao no local')) {
      expOpts.push('Destruição no local');
    } else if (
      sinopse.includes('destruicao') ||
      sinopse.includes('detonacao') ||
      sinopse.includes('desativacao') ||
      sinopse.includes('neutralizacao')
    ) {
      expOpts.push('Destruição');
    }
    if (sinopse.includes('transporte')) expOpts.push('Transporte');
    if (sinopse.includes('arrecadacao') || sinopse.includes('recolhimento')) expOpts.push('Arrecadação');
    if (expOpts.length === 0) expOpts.push('Destruição');
    estruturado.explosivosOpcoes = Array.from(new Set(expOpts));
  }
  // 4. Escoltas e segurança de eventos oficiais -> Operacional -> Escolta
  else if (
    tipo.includes('escolta') ||
    tipo.includes('seguranca de eventos oficiais') ||
    tipo.includes('dignitario')
  ) {
    estruturado.categorias = ['Operacional'];
    estruturado.operacionalOpcoes = ['Escolta'];
    const escOpts: TipoAtendimentoEscoltaSub[] = [];
    if (tipo.includes('seguranca de eventos oficiais')) escOpts.push('Segurança de eventos oficiais');
    if (tipo.includes('dignitario')) escOpts.push('Escolta de Dignitários');
    if (tipo.includes('armamento') || tipo.includes('armas')) escOpts.push('Escolta de armamentos');
    if (tipo.includes('preso')) escOpts.push('Escolta de presos');
    if (tipo.includes('bens') || tipo.includes('drogas')) {
      if (sinopse.includes('droga') || sinopse.includes('entorpecente') || sinopse.includes('incineracao')) {
        escOpts.push('Escolta de drogas apreendidas');
      } else {
        escOpts.push('Escolta de bens apreendidos');
      }
    }
    if (escOpts.length === 0) escOpts.push('Escolta de bens apreendidos');
    estruturado.escoltaOpcoes = Array.from(new Set(escOpts));
  }
  // 5. Gerenciamento de Crise -> Operacional -> Operação + flag crise
  else if (tipo.includes('gerenciamento de crise') || tipo.includes('crise')) {
    estruturado.categorias = ['Operacional'];
    estruturado.operacionalOpcoes = ['Operação'];
    isCrise = true;
  }
  // 6. Demais operações (Cumprimento de Mandados, Apoio, Incursão, Levantamento, Missão RS, etc.)
  else if (genero === 'eventos' && !tipo) {
    estruturado.categorias = ['Administrativo'];
    estruturado.administrativoOpcoes = ['Ações sociais'];
  } else {
    estruturado.categorias = ['Operacional'];
    estruturado.operacionalOpcoes = ['Operação'];
  }

  const tipoResumo = formatTipoAtendimentoEstruturadoResumo(estruturado) || 'Operacional • Operação';
  return { estruturado, tipoResumo, isCrise };
}

function buildDetalhesAdicionais(
  rawTipo: string,
  rawSinopse: string,
  qtdPresos: number | null,
  isCrise: boolean
): DetalheAdicionalOperacao {
  const detalhes: DetalheAdicionalOperacao = {};
  const tipo = normalizeStr(rawTipo);
  const sinopse = normalizeStr(rawSinopse);

  const hasMandadoPrisaoHint =
    (qtdPresos !== null && qtdPresos > 0) ||
    tipo.includes('mandado') ||
    /\b(mp|mandado de prisao|mandados de prisao)\b/.test(sinopse);

  if (hasMandadoPrisaoHint) {
    const presos = Math.max(0, qtdPresos ?? 0);
    detalhes.mandadoPrisao = {
      ativo: true,
      foragidoPreso: presos > 0,
      quantidadeAlvos: Math.max(1, presos),
      quantidadePresos: presos
    };
  }

  const hasMandadoBuscaHint =
    /\b(mba|busca e apreensao|mandado de busca|mandados de busca)\b/.test(sinopse);

  if (hasMandadoBuscaHint) {
    detalhes.mandadoBusca = {
      ativo: true,
      materialArrecadado: false,
      materiais: []
    };
  }

  if (isCrise) {
    let tipoCrise: 'DISTÚRBIO' | 'SUICÍDIO' | 'OUTROS' = 'OUTROS';
    if (sinopse.includes('suicid') || sinopse.includes('autoextermin')) {
      tipoCrise = 'SUICÍDIO';
    } else if (sinopse.includes('disturbio') || sinopse.includes('rebeliao') || sinopse.includes('motim')) {
      tipoCrise = 'DISTÚRBIO';
    }
    detalhes.gerenciamentoCrise = {
      ativo: true,
      tipo: tipoCrise,
      outrosDetalhes: tipoCrise === 'OUTROS' ? 'Gerenciamento de Crise (Histórico CORE)' : ''
    };
  }

  return detalhes;
}

function parseEquipesField(
  rawEquipe: string,
  existingTeams: EquipeUnidade[]
): ParsedCoreHistoricoTeam[] {
  const cleaned = rawEquipe.trim();
  if (!cleaned) return [];

  const tokens = cleaned
    .split(/[,;\/]+/)
    .map(t => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const result: ParsedCoreHistoricoTeam[] = [];

  for (const token of tokens) {
    const key = normalizeStr(token);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const matched = existingTeams.find(eq => normalizeStr(eq.nome) === key);
    if (matched) {
      result.push({ id: matched.id, nome: matched.nome, matchedExisting: true });
    } else {
      result.push({ id: '', nome: token.slice(0, 120), matchedExisting: false });
    }
  }

  return result;
}

function parseOperadoresField(
  rawOperadores: string,
  allUsers: User[],
  unitId?: string
): ParsedCoreHistoricoOperator[] {
  const cleaned = rawOperadores.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  // Build quick lookup maps by numeroOperador (unit first, then global)
  const unitUsers = unitId ? allUsers.filter(u => u.unitId === unitId) : allUsers;
  const byOpNumUnit = new Map<string, User>();
  const byOpNumAll = new Map<string, User>();

  for (const u of unitUsers) {
    const num = normalizeOperatorNum(u.numeroOperador);
    if (num && !byOpNumUnit.has(num)) byOpNumUnit.set(num, u);
  }
  for (const u of allUsers) {
    const num = normalizeOperatorNum(u.numeroOperador);
    if (num && !byOpNumAll.has(num)) byOpNumAll.set(num, u);
  }

  // Split by comma, semicolon, or " e "
  const rawTokens = cleaned
    .split(/[,;]+|\s+e\s+/i)
    .map(t => t.trim())
    .filter(Boolean);

  const seenIds = new Set<string>();
  const result: ParsedCoreHistoricoOperator[] = [];

  const pushUnique = (op: ParsedCoreHistoricoOperator) => {
    if (seenIds.has(op.userId)) return;
    seenIds.add(op.userId);
    result.push(op);
  };

  for (const token of rawTokens) {
    const normTok = normalizeStr(token);
    if (!normTok) continue;

    // 1. Pure number or "21 - Dadalti"
    const numPrefixMatch = token.match(/^(\d{1,3})(?:\s*[-–]\s*(.+))?$/);
    if (numPrefixMatch) {
      const num = normalizeOperatorNum(numPrefixMatch[1]);
      const nameHint = (numPrefixMatch[2] || '').trim();
      const matched = unitId ? byOpNumUnit.get(num) : (byOpNumUnit.get(num) || byOpNumAll.get(num));
      if (matched) {
        pushUnique({
          userId: matched.id,
          name: matched.name,
          masp: matched.masp || '',
          cargo: matched.cargo || '',
          unitId: matched.unitId,
          numeroOperador: num,
          matchedUser: true,
          rawToken: token,
          signed: true,
          autoSigned: true
        });
      } else {
        pushUnique({
          userId: `hist-op-${num}`,
          name: nameHint ? `Op. ${num} — ${nameHint} (Histórico)` : `Operador ${num} (Histórico)`,
          masp: '',
          cargo: 'Operador CORE (Histórico)',
          unitId,
          numeroOperador: num,
          matchedUser: false,
          rawToken: token,
          signed: true,
          autoSigned: true
        });
      }
      continue;
    }

    // 2. Generic "OUTRO"
    if (normTok === 'outro' || normTok === 'outros') {
      pushUnique({
        userId: 'hist-op-outro',
        name: 'Outro Operador (Histórico)',
        masp: '',
        cargo: 'Operador (Histórico)',
        unitId,
        matchedUser: false,
        rawToken: token,
        signed: true,
        autoSigned: true
      });
      continue;
    }

    // 3. Name token (e.g. "Kauan", "Victor", "Eber", "Henrique CAT", "André - SI")
    const baseName = normalizeStr(token.replace(/\s*[-–]\s*.*$/, '').replace(/\b(cat|si|core|coe)\b/gi, ''));
    let matchedByName: User | undefined;
    if (baseName.length >= 3) {
      const candidatesUnit = unitUsers.filter(u => {
        const uNorm = normalizeStr(u.name);
        return uNorm === baseName || uNorm.split(' ').includes(baseName);
      });
      if (candidatesUnit.length === 1) {
        matchedByName = candidatesUnit[0];
      } else if (candidatesUnit.length === 0) {
        const candidatesAll = allUsers.filter(u => {
          const uNorm = normalizeStr(u.name);
          return uNorm === baseName || uNorm.split(' ').includes(baseName);
        });
        if (candidatesAll.length === 1) {
          matchedByName = candidatesAll[0];
        }
      }
    }

    if (matchedByName) {
      pushUnique({
        userId: matchedByName.id,
        name: matchedByName.name,
        masp: matchedByName.masp || '',
        cargo: matchedByName.cargo || '',
        unitId: matchedByName.unitId,
        numeroOperador: matchedByName.numeroOperador || undefined,
        matchedUser: true,
        rawToken: token,
        signed: true,
        autoSigned: true
      });
    } else {
      const slug = normTok.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'op';
      pushUnique({
        userId: `hist-op-name-${slug}`,
        name: `${token} (Histórico)`,
        masp: '',
        cargo: 'Operador (Histórico)',
        unitId,
        matchedUser: false,
        rawToken: token,
        signed: true,
        autoSigned: true
      });
    }
  }

  return result;
}

interface ColumnIndexMap {
  carimbo: number;
  email: number;
  genero: number;
  tipo: number;
  unidadeSolicitante: number;
  reds: number;
  equipe: number;
  data: number;
  diaSemana: number;
  cidade: number;
  endereco: number;
  historico: number;
  prisao: number;
  operadores: number;
  flagrante: number;
  drone: number;
}

function detectHeaderColumns(headerRow: unknown[]): {
  map: ColumnIndexMap;
  detectedLabels: Record<string, string>;
  matchScore: number;
} {
  const map: ColumnIndexMap = {
    carimbo: -1,
    email: -1,
    genero: -1,
    tipo: -1,
    unidadeSolicitante: -1,
    reds: -1,
    equipe: -1,
    data: -1,
    diaSemana: -1,
    cidade: -1,
    endereco: -1,
    historico: -1,
    prisao: -1,
    operadores: -1,
    flagrante: -1,
    drone: -1
  };
  const detectedLabels: Record<string, string> = {};

  headerRow.forEach((cell, idx) => {
    const raw = cleanCellText(cell);
    const n = normalizeStr(raw);
    if (!n) return;

    if (map.carimbo === -1 && (n.includes('carimbo') || n.includes('timestamp') || n.includes('data/hora'))) {
      map.carimbo = idx;
      detectedLabels.carimbo = raw;
    } else if (map.email === -1 && (n.includes('e-mail') || n.includes('email'))) {
      map.email = idx;
      detectedLabels.email = raw;
    } else if (map.genero === -1 && n.includes('genero')) {
      map.genero = idx;
      detectedLabels.genero = raw;
    } else if (map.tipo === -1 && (n === 'tipo' || n.startsWith('tipo '))) {
      map.tipo = idx;
      detectedLabels.tipo = raw;
    } else if (
      map.unidadeSolicitante === -1 &&
      (n.includes('unidade solicitante') || n.includes('solicitante') || n.includes('orgao solicitante'))
    ) {
      map.unidadeSolicitante = idx;
      detectedLabels.unidadeSolicitante = raw;
    } else if (map.reds === -1 && (n.includes('reds') || n === 'bo')) {
      map.reds = idx;
      detectedLabels.reds = raw;
    } else if (map.equipe === -1 && n.includes('equipe')) {
      map.equipe = idx;
      detectedLabels.equipe = raw;
    } else if (map.diaSemana === -1 && n.includes('dia da semana')) {
      map.diaSemana = idx;
      detectedLabels.diaSemana = raw;
    } else if (map.data === -1 && (n === 'data' || n === 'data da operacao' || n === 'data operacao')) {
      map.data = idx;
      detectedLabels.data = raw;
    } else if (map.cidade === -1 && (n.includes('cidade') || n.includes('municipio'))) {
      map.cidade = idx;
      detectedLabels.cidade = raw;
    } else if (map.endereco === -1 && n.includes('endereco')) {
      map.endereco = idx;
      detectedLabels.endereco = raw;
    } else if (
      map.historico === -1 &&
      (n.includes('historico') || n.includes('sinopse') || n.includes('relato') || n.includes('descricao'))
    ) {
      map.historico = idx;
      detectedLabels.historico = raw;
    } else if (map.prisao === -1 && (n.includes('prisao') || n.includes('presos'))) {
      map.prisao = idx;
      detectedLabels.prisao = raw;
    } else if (map.operadores === -1 && (n.includes('operadores') || n.includes('operador'))) {
      map.operadores = idx;
      detectedLabels.operadores = raw;
    } else if (map.flagrante === -1 && n.includes('flagrante')) {
      map.flagrante = idx;
      detectedLabels.flagrante = raw;
    } else if (map.drone === -1 && n.includes('drone')) {
      map.drone = idx;
      detectedLabels.drone = raw;
    }
  });

  const matchScore = Object.keys(detectedLabels).length;
  return { map, detectedLabels, matchScore };
}

export function parseCoreHistoricoWorkbookFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  allUsers: User[],
  existingTeams: EquipeUnidade[],
  unitId?: string
): ParsedCoreHistoricoWorkbook {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheets: ParsedCoreHistoricoSheet[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: ''
    });

    if (!rawMatrix || rawMatrix.length < 2) {
      sheets.push({
        sheetName,
        totalRowsRead: 0,
        validRows: [],
        skippedEmptyRows: 0,
        detectedColumns: {}
      });
      continue;
    }

    // Find best header row in first 5 rows
    let headerIdx = 0;
    let bestDetection = detectHeaderColumns(rawMatrix[0] || []);
    for (let i = 1; i < Math.min(5, rawMatrix.length); i++) {
      const det = detectHeaderColumns(rawMatrix[i] || []);
      if (det.matchScore > bestDetection.matchScore) {
        bestDetection = det;
        headerIdx = i;
      }
    }

    const { map, detectedLabels } = bestDetection;
    const validRows: ParsedCoreHistoricoRow[] = [];
    let skippedEmptyRows = 0;

    const getCell = (row: unknown[], colIdx: number): unknown =>
      colIdx >= 0 && colIdx < row.length ? row[colIdx] : '';

    for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
      const row = rawMatrix[r] || [];
      const hasAnyValue = row.some(c => cleanCellText(c) !== '');
      if (!hasAnyValue) {
        skippedEmptyRows++;
        continue;
      }

      const rawData = getCell(row, map.data);
      const rawCarimbo = getCell(row, map.carimbo);
      const rawEmail = cleanCellText(getCell(row, map.email)).slice(0, 180);
      const rawGenero = cleanCellText(getCell(row, map.genero)).slice(0, 120);
      const rawTipo = cleanCellText(getCell(row, map.tipo)).slice(0, 180);
      const rawUnidadeSol = cleanCellText(getCell(row, map.unidadeSolicitante)).slice(0, 180);
      const rawReds = cleanCellText(getCell(row, map.reds));
      const rawEquipe = cleanCellText(getCell(row, map.equipe));
      const rawCidade = cleanCellText(getCell(row, map.cidade));
      const rawEndereco = cleanCellText(getCell(row, map.endereco)).slice(0, 400);
      const rawHistorico = cleanCellText(getCell(row, map.historico));
      const rawPrisao = getCell(row, map.prisao);
      const rawOperadores = cleanCellText(getCell(row, map.operadores));
      const rawFlagrante = getCell(row, map.flagrante);
      const rawDrone = getCell(row, map.drone);

      const dataHoraCarimboHistorico = parseTimestampToMysqlDatetime(rawCarimbo);
      let dataOperacao = parseDateToIsoYmd(rawData);
      if (!dataOperacao && dataHoraCarimboHistorico) {
        dataOperacao = dataHoraCarimboHistorico.slice(0, 10);
      }

      // Skip stray junk rows (e.g. a single stray word with no date, no tipo, no operadores)
      if (!dataOperacao && !rawTipo && !rawOperadores) {
        skippedEmptyRows++;
        continue;
      }

      const warnings: string[] = [];
      if (!dataOperacao) {
        warnings.push('Data da operação ausente — utilizando data atual na importação.');
        dataOperacao = new Date().toISOString().slice(0, 10);
      }

      const { municipio, uf } = parseCidadeEstado(rawCidade);
      const { reds, extraObservation } = parseRedsField(rawReds);
      const qtdPresos = parseQuantidadePresos(rawPrisao);
      const houveFlagrante = parseBooleanSimNao(rawFlagrante);
      const utilizouDrone = parseBooleanSimNao(rawDrone);

      const { estruturado, tipoResumo, isCrise } = mapGeneroTipoToStructured(
        rawGenero,
        rawTipo,
        rawHistorico
      );
      const detalhesAdicionais = buildDetalhesAdicionais(rawTipo, rawHistorico, qtdPresos, isCrise);
      const equipes = parseEquipesField(rawEquipe, existingTeams);
      const operadores = parseOperadoresField(rawOperadores, allUsers, unitId);

      // Map UNIDADE SOLICITANTE -> acionamentoVia + departamentosApoio + acionamentoObservacoes
      const unidSolNorm = normalizeStr(rawUnidadeSol);
      const hasMeaningfulSolicitante =
        Boolean(unidSolNorm) && unidSolNorm !== 'outra' && unidSolNorm !== 'nao informada';

      let acionamentoVia: AcionamentoViaOperacao = 'OUTROS';
      let acionamentoOutrosDescricao = '';
      if (unidSolNorm.includes('chefia')) {
        acionamentoVia = 'CHEFIA';
      } else if (/\bsei\b/.test(normalizeStr(rawHistorico))) {
        acionamentoVia = 'SEI';
      } else if (hasMeaningfulSolicitante) {
        acionamentoVia = 'OUTROS';
        acionamentoOutrosDescricao = rawUnidadeSol.slice(0, 250);
      } else {
        acionamentoVia = 'CEPOLC';
      }

      const obsParts: string[] = [];
      if (hasMeaningfulSolicitante) {
        obsParts.push(`Solicitante: ${rawUnidadeSol}`);
      }
      if (extraObservation) {
        obsParts.push(extraObservation);
      }
      const acionamentoObservacoes = obsParts.join(' • ').slice(0, 250);

      const departamentosApoio: string[] = hasMeaningfulSolicitante ? [rawUnidadeSol] : [];

      const sinopseFinal =
        rawHistorico ||
        [rawGenero, rawTipo, rawUnidadeSol].filter(Boolean).join(' — ') ||
        'Registro histórico importado da planilha CORE.';

      const enderecoClean =
        rawEndereco && !['xxx', '.', '-', 'nao informado'].includes(normalizeStr(rawEndereco))
          ? rawEndereco
          : '';

      const importHash = computeCoreHistoricoHash([
        dataOperacao,
        dataHoraCarimboHistorico || '',
        rawGenero,
        rawTipo,
        rawUnidadeSol,
        municipio,
        uf,
        enderecoClean,
        sinopseFinal.slice(0, 180),
        rawOperadores
      ]);

      validRows.push({
        rowNumber: r + 1,
        importHash,
        dataOperacao,
        dataSaidaBase: dataOperacao,
        horaSaidaBase: '00:00',
        horaOperacao: '00:00',
        estadoOperacao: uf,
        municipioOperacao: municipio,
        enderecoFato: enderecoClean,
        unidadeSolicitante: rawUnidadeSol,
        acionamentoVia,
        acionamentoOutrosDescricao,
        acionamentoObservacoes,
        departamentosApoio,
        tipoAtendimento: tipoResumo,
        tiposAtendimentoEstruturado: estruturado,
        sinopse: sinopseFinal.slice(0, 2000),
        reds,
        equipes,
        operadores,
        detalhesAdicionais,
        generoHistorico: rawGenero,
        tipoHistorico: rawTipo,
        houveFlagrante,
        utilizouDrone,
        quantidadePresosHistorico: qtdPresos,
        emailRegistroHistorico: rawEmail,
        dataHoraCarimboHistorico,
        operadoresRawHistorico: rawOperadores,
        warnings
      });
    }

    sheets.push({
      sheetName,
      totalRowsRead: Math.max(0, rawMatrix.length - (headerIdx + 1)),
      validRows,
      skippedEmptyRows,
      detectedColumns: detectedLabels
    });
  }

  // Pick the sheet with the most valid rows & header coverage
  const bestSheet = [...sheets].sort(
    (a, b) =>
      b.validRows.length * 10 +
      Object.keys(b.detectedColumns).length -
      (a.validRows.length * 10 + Object.keys(a.detectedColumns).length)
  )[0];

  return {
    fileName,
    sheets,
    recommendedSheetName: bestSheet?.sheetName || wb.SheetNames[0] || ''
  };
}

export function buildEquipesPayloadFromParsed(
  teams: ParsedCoreHistoricoTeam[]
): EquipeEmpregadaOperacao[] {
  return teams.map(t => ({
    id: t.id || `pending-${normalizeStr(t.nome).replace(/[^a-z0-9]+/g, '-')}`,
    nome: t.nome
  }));
}

export function buildOperadoresPayloadFromParsed(
  ops: ParsedCoreHistoricoOperator[]
): OperadorOperacaoPolicial[] {
  return ops.map(o => ({
    userId: o.userId,
    name: o.name,
    masp: o.masp,
    cargo: o.cargo,
    unitId: o.unitId,
    numeroOperador: o.numeroOperador,
    signed: true,
    autoSigned: true
  }));
}
