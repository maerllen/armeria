/**
 * Calendário de Feriados Bancários (Nacionais + Estaduais por UF + Principais Municipais)
 * e utilitários de cálculo de dias úteis para Férias Regulamentares e Férias-Prêmio.
 *
 * Módulo puro em TypeScript (sem dependências de Node ou DOM), compartilhado entre
 * frontend e backend.
 */

export interface HolidayLocationContext {
  estado?: string | null;
  cidade?: string | null;
}

const normalizeKey = (val?: string | null): string =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

const formatDateIso = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const addDaysIso = (dateStr: string, delta: number): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + delta * 86400000);
  return formatDateIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
};

const computeEasterUtc = (year: number): { month: number; day: number } => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
};

interface FixedHoliday {
  month: number;
  day: number;
  name: string;
}

/**
 * Feriados estaduais oficiais (por UF).
 * Observação: 21/04 (Tiradentes / Data Magna de MG) e 20/11 (Consciência Negra)
 * já constam nos feriados nacionais.
 */
const STATE_HOLIDAYS: Record<string, FixedHoliday[]> = {
  AC: [
    { month: 1, day: 23, name: 'Dia do Evangélico (AC)' },
    { month: 6, day: 15, name: 'Aniversário do Acre (AC)' },
    { month: 9, day: 5, name: 'Dia da Amazônia (AC)' },
    { month: 11, day: 17, name: 'Tratado de Petrópolis (AC)' }
  ],
  AL: [
    { month: 6, day: 24, name: 'São João (AL)' },
    { month: 6, day: 29, name: 'São Pedro (AL)' },
    { month: 9, day: 16, name: 'Emancipação Política de Alagoas (AL)' }
  ],
  AP: [
    { month: 3, day: 19, name: 'Dia de São José (AP)' },
    { month: 9, day: 13, name: 'Criação do Território Federal (AP)' }
  ],
  AM: [
    { month: 9, day: 5, name: 'Elevação do Amazonas à Província (AM)' }
  ],
  BA: [
    { month: 7, day: 2, name: 'Independência da Bahia (BA)' }
  ],
  CE: [
    { month: 3, day: 19, name: 'Dia de São José (CE)' },
    { month: 3, day: 25, name: 'Data Magna do Ceará (CE)' }
  ],
  DF: [
    { month: 11, day: 30, name: 'Dia do Evangélico (DF)' }
  ],
  ES: [], // Nossa Senhora da Penha é móvel (8 dias após Páscoa), adicionada dinamicamente
  GO: [],
  MA: [
    { month: 7, day: 28, name: 'Adesão do Maranhão à Independência (MA)' }
  ],
  MT: [],
  MS: [
    { month: 10, day: 11, name: 'Criação do Estado de MS (MS)' }
  ],
  MG: [
    // Tiradentes (21/04) já é nacional; mantemos sem duplicidade
  ],
  PA: [
    { month: 8, day: 15, name: 'Adesão do Grão-Pará à Independência (PA)' }
  ],
  PB: [
    { month: 8, day: 5, name: 'Fundação do Estado da Paraíba (PB)' }
  ],
  PR: [],
  PE: [
    { month: 3, day: 6, name: 'Data Magna de Pernambuco (PE)' },
    { month: 6, day: 24, name: 'São João (PE)' }
  ],
  PI: [
    { month: 10, day: 19, name: 'Dia do Piauí (PI)' }
  ],
  RJ: [
    { month: 4, day: 23, name: 'Dia de São Jorge (RJ)' }
  ],
  RN: [
    { month: 10, day: 3, name: 'Mártires de Cunhaú e Uruaçu (RN)' }
  ],
  RS: [
    { month: 9, day: 20, name: 'Revolução Farroupilha (RS)' }
  ],
  RO: [
    { month: 1, day: 4, name: 'Criação do Estado de Rondônia (RO)' },
    { month: 6, day: 18, name: 'Dia do Evangélico (RO)' }
  ],
  RR: [
    { month: 10, day: 5, name: 'Criação de Roraima (RR)' }
  ],
  SC: [
    { month: 8, day: 11, name: 'Data Magna de Santa Catarina (SC)' }
  ],
  SP: [
    { month: 7, day: 9, name: 'Revolução Constitucionalista de 1932 (SP)' }
  ],
  SE: [
    { month: 7, day: 8, name: 'Emancipação Política de Sergipe (SE)' }
  ],
  TO: [
    { month: 9, day: 8, name: 'Nossa Senhora da Natividade (TO)' },
    { month: 10, day: 5, name: 'Criação do Tocantins (TO)' }
  ]
};

/**
 * Feriados municipais bancários (chave: `UF|CIDADE_NORMALIZADA`).
 * Cobre Belo Horizonte, principais municípios de Minas Gerais e capitais brasileiras.
 */
const MUNICIPAL_HOLIDAYS: Record<string, FixedHoliday[]> = {
  // === MINAS GERAIS (Principais municípios e sedes regionais) ===
  'MG|BELO HORIZONTE': [
    { month: 8, day: 15, name: 'Assunção de Nossa Senhora (BH)' },
    { month: 12, day: 8, name: 'Imaculada Conceição (BH)' },
    { month: 12, day: 12, name: 'Aniversário de Belo Horizonte' }
  ],
  'MG|CONTAGEM': [
    { month: 8, day: 30, name: 'Aniversário de Contagem' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Contagem)' }
  ],
  'MG|BETIM': [
    { month: 12, day: 17, name: 'Aniversário de Betim' },
    { month: 7, day: 16, name: 'Nossa Senhora do Carmo (Betim)' }
  ],
  'MG|UBERLANDIA': [
    { month: 8, day: 15, name: 'Nossa Senhora da Abadia (Uberlândia)' },
    { month: 8, day: 31, name: 'Aniversário de Uberlândia' }
  ],
  'MG|JUIZ DE FORA': [
    { month: 5, day: 31, name: 'Aniversário de Juiz de Fora' },
    { month: 6, day: 13, name: 'Santo Antônio (Juiz de Fora)' }
  ],
  'MG|MONTES CLAROS': [
    { month: 7, day: 3, name: 'Aniversário de Montes Claros' },
    { month: 8, day: 15, name: 'Nossa Senhora da Aparecida / Assunção (Montes Claros)' }
  ],
  'MG|RIBEIRAO DAS NEVES': [
    { month: 12, day: 12, name: 'Aniversário de Ribeirão das Neves' },
    { month: 8, day: 5, name: 'Nossa Senhora das Neves' }
  ],
  'MG|UBERABA': [
    { month: 3, day: 2, name: 'Aniversário de Uberaba' },
    { month: 8, day: 15, name: 'Nossa Senhora da Abadia (Uberaba)' }
  ],
  'MG|GOVERNADOR VALADARES': [
    { month: 1, day: 30, name: 'Aniversário de Governador Valadares' },
    { month: 6, day: 13, name: 'Santo Antônio (Governador Valadares)' }
  ],
  'MG|IPATINGA': [
    { month: 4, day: 29, name: 'Aniversário de Ipatinga' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Ipatinga)' }
  ],
  'MG|SETE LAGOAS': [
    { month: 6, day: 13, name: 'Santo Antônio (Sete Lagoas)' },
    { month: 11, day: 24, name: 'Aniversário de Sete Lagoas' }
  ],
  'MG|DIVINOPOLIS': [
    { month: 6, day: 1, name: 'Aniversário de Divinópolis' },
    { month: 6, day: 13, name: 'Santo Antônio (Divinópolis)' }
  ],
  'MG|SANTA LUZIA': [
    { month: 12, day: 13, name: 'Dia de Santa Luzia' }
  ],
  'MG|POCOS DE CALDAS': [
    { month: 11, day: 6, name: 'Aniversário de Poços de Caldas' }
  ],
  'MG|PATOS DE MINAS': [
    { month: 5, day: 24, name: 'Aniversário de Patos de Minas' },
    { month: 6, day: 13, name: 'Santo Antônio (Patos de Minas)' }
  ],
  'MG|POUSO ALEGRE': [
    { month: 10, day: 19, name: 'Aniversário de Pouso Alegre' }
  ],
  'MG|TEOFILO OTONI': [
    { month: 9, day: 7, name: 'Aniversário de Teófilo Otoni' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Teófilo Otoni)' }
  ],
  'MG|VARGINHA': [
    { month: 10, day: 7, name: 'Aniversário de Varginha' }
  ],
  'MG|CONSELHEIRO LAFAIETE': [
    { month: 9, day: 19, name: 'Aniversário de Conselheiro Lafaiete' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Conselheiro Lafaiete)' }
  ],
  'MG|BARBACENA': [
    { month: 8, day: 14, name: 'Aniversário de Barbacena' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Barbacena)' }
  ],
  'MG|SABARA': [
    { month: 7, day: 17, name: 'Aniversário de Sabará' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição (Sabará)' }
  ],
  'MG|NOVA LIMA': [
    { month: 2, day: 5, name: 'Aniversário de Nova Lima' },
    { month: 8, day: 15, name: 'Nossa Senhora do Pilar (Nova Lima)' }
  ],
  'MG|PASSOS': [
    { month: 5, day: 14, name: 'Aniversário de Passos' }
  ],
  'MG|ARAGUARI': [
    { month: 8, day: 28, name: 'Aniversário de Araguari' }
  ],
  'MG|ITABIRA': [
    { month: 10, day: 9, name: 'Aniversário de Itabira' }
  ],
  'MG|LAVRAS': [
    { month: 7, day: 26, name: 'Sant’Ana (Lavras)' },
    { month: 10, day: 13, name: 'Aniversário de Lavras' }
  ],
  'MG|MURIAE': [
    { month: 9, day: 6, name: 'Aniversário de Muriaé' }
  ],
  'MG|UNAÍ': [
    { month: 1, day: 15, name: 'Aniversário de Unaí' }
  ],
  'MG|UNAI': [
    { month: 1, day: 15, name: 'Aniversário de Unaí' }
  ],
  'MG|PARACATU': [
    { month: 10, day: 20, name: 'Aniversário de Paracatu' }
  ],
  'MG|CURVELO': [
    { month: 3, day: 13, name: 'Aniversário de Curvelo' },
    { month: 6, day: 13, name: 'Santo Antônio (Curvelo)' }
  ],
  'MG|DIAMANTINA': [
    { month: 3, day: 6, name: 'Aniversário de Diamantina' },
    { month: 6, day: 13, name: 'Santo Antônio (Diamantina)' }
  ],
  'MG|OURO PRETO': [
    { month: 7, day: 8, name: 'Aniversário de Ouro Preto' },
    { month: 8, day: 15, name: 'Nossa Senhora do Pilar (Ouro Preto)' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Ouro Preto)' }
  ],

  // === DEMAIS CAPITAIS BRASILEIRAS ===
  'SP|SAO PAULO': [
    { month: 1, day: 25, name: 'Aniversário de São Paulo' }
  ],
  'RJ|RIO DE JANEIRO': [
    { month: 1, day: 20, name: 'São Sebastião (Rio de Janeiro)' },
    { month: 3, day: 1, name: 'Aniversário do Rio de Janeiro' }
  ],
  'BA|SALVADOR': [
    { month: 6, day: 24, name: 'São João (Salvador)' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição da Praia (Salvador)' }
  ],
  'PE|RECIFE': [
    { month: 6, day: 24, name: 'São João (Recife)' },
    { month: 7, day: 16, name: 'Nossa Senhora do Carmo (Recife)' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição (Recife)' }
  ],
  'CE|FORTALEZA': [
    { month: 4, day: 13, name: 'Aniversário de Fortaleza' },
    { month: 8, day: 15, name: 'Nossa Senhora da Assunção (Fortaleza)' }
  ],
  'PR|CURITIBA': [
    { month: 9, day: 8, name: 'Nossa Senhora da Luz dos Pinhais (Curitiba)' }
  ],
  'RS|PORTO ALEGRE': [
    { month: 2, day: 2, name: 'Nossa Senhora dos Navegantes (Porto Alegre)' }
  ],
  'AM|MANAUS': [
    { month: 10, day: 24, name: 'Aniversário de Manaus' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição (Manaus)' }
  ],
  'PA|BELEM': [
    { month: 1, day: 12, name: 'Aniversário de Belém' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Belém)' }
  ],
  'GO|GOIANIA': [
    { month: 5, day: 24, name: 'Nossa Senhora Auxiliadora (Goiânia)' },
    { month: 10, day: 24, name: 'Aniversário de Goiânia' }
  ],
  'ES|VITORIA': [
    { month: 9, day: 8, name: 'Nossa Senhora da Vitória' }
  ],
  'SC|FLORIANOPOLIS': [
    { month: 3, day: 23, name: 'Aniversário de Florianópolis' }
  ],
  'MA|SAO LUIS': [
    { month: 9, day: 8, name: 'Aniversário de São Luís' },
    { month: 12, day: 8, name: 'Imaculada Conceição (São Luís)' }
  ],
  'RN|NATAL': [
    { month: 1, day: 6, name: 'Santos Reis (Natal)' },
    { month: 11, day: 21, name: 'Nossa Senhora da Apresentação (Natal)' }
  ],
  'PB|JOAO PESSOA': [
    { month: 6, day: 24, name: 'São João (João Pessoa)' },
    { month: 8, day: 5, name: 'Aniversário de João Pessoa' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição (João Pessoa)' }
  ],
  'AL|MACEIO': [
    { month: 8, day: 27, name: 'Nossa Senhora dos Prazeres (Maceió)' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Maceió)' }
  ],
  'SE|ARACAJU': [
    { month: 3, day: 17, name: 'Aniversário de Aracaju' },
    { month: 6, day: 24, name: 'São João (Aracaju)' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição (Aracaju)' }
  ],
  'PI|TERESINA': [
    { month: 8, day: 16, name: 'Aniversário de Teresina' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Teresina)' }
  ],
  'MS|CAMPO GRANDE': [
    { month: 6, day: 13, name: 'Santo Antônio (Campo Grande)' },
    { month: 8, day: 26, name: 'Aniversário de Campo Grande' }
  ],
  'MT|CUIABA': [
    { month: 4, day: 8, name: 'Aniversário de Cuiabá' },
    { month: 12, day: 8, name: 'Imaculada Conceição (Cuiabá)' }
  ],
  'TO|PALMAS': [
    { month: 3, day: 19, name: 'São José (Palmas)' },
    { month: 5, day: 20, name: 'Aniversário de Palmas' }
  ],
  'RO|PORTO VELHO': [
    { month: 10, day: 2, name: 'Aniversário de Porto Velho' }
  ],
  'AC|RIO BRANCO': [
    { month: 12, day: 28, name: 'Aniversário de Rio Branco' }
  ],
  'RR|BOA VISTA': [
    { month: 7, day: 9, name: 'Aniversário de Boa Vista' }
  ],
  'AP|MACAPA': [
    { month: 2, day: 4, name: 'Aniversário de Macapá' }
  ]
};

const locationHolidaysCache = new Map<string, Map<string, string>>();

export function getBankHolidaysForLocation(
  year: number,
  location?: HolidayLocationContext
): Map<string, string> {
  const uf = normalizeKey(location?.estado).slice(0, 2);
  const city = normalizeKey(location?.cidade);
  const cacheKey = `${year}|${uf}|${city}`;
  const cached = locationHolidaysCache.get(cacheKey);
  if (cached) return cached;

  const map = new Map<string, string>();
  const add = (mo: number, dy: number, name: string) => {
    const key = formatDateIso(year, mo, dy);
    if (!map.has(key)) map.set(key, name);
  };

  // 1. Feriados Nacionais Bancários Fixos
  add(1, 1, 'Confraternização Universal');
  add(4, 21, 'Tiradentes');
  add(5, 1, 'Dia do Trabalho');
  add(9, 7, 'Independência do Brasil');
  add(10, 12, 'Nossa Senhora Aparecida');
  add(11, 2, 'Finados');
  add(11, 15, 'Proclamação da República');
  add(11, 20, 'Dia da Consciência Negra');
  add(12, 25, 'Natal');

  // 2. Feriados Bancários Móveis (Calendário FEBRABAN / Páscoa)
  const easter = computeEasterUtc(year);
  const easterStr = formatDateIso(year, easter.month, easter.day);
  map.set(addDaysIso(easterStr, -48), 'Carnaval (Segunda-feira)');
  map.set(addDaysIso(easterStr, -47), 'Carnaval (Terça-feira)');
  map.set(addDaysIso(easterStr, -2), 'Sexta-Feira Santa');
  map.set(addDaysIso(easterStr, 60), 'Corpus Christi');

  // 3. Feriados Estaduais (UF)
  if (uf) {
    if (uf === 'ES') {
      const penha = addDaysIso(easterStr, 8);
      if (!map.has(penha)) map.set(penha, 'Nossa Senhora da Penha (ES)');
    }
    const stList = STATE_HOLIDAYS[uf] || [];
    for (const h of stList) {
      add(h.month, h.day, h.name);
    }
  }

  // 4. Feriados Municipais (UF|CIDADE)
  if (city) {
    const exactKey = `${uf || 'MG'}|${city}`;
    let munList = MUNICIPAL_HOLIDAYS[exactKey];
    if (!munList && !uf) {
      const matchedKey = Object.keys(MUNICIPAL_HOLIDAYS).find((k) => k.endsWith(`|${city}`));
      if (matchedKey) munList = MUNICIPAL_HOLIDAYS[matchedKey];
    }
    if (munList) {
      for (const h of munList) {
        add(h.month, h.day, h.name);
      }
    }
  }

  locationHolidaysCache.set(cacheKey, map);
  return map;
}

export function getLocationHolidayLabel(location?: HolidayLocationContext): string {
  const uf = String(location?.estado || '').trim().toUpperCase();
  const city = String(location?.cidade || '').trim();
  if (city && uf) return `${city}/${uf}`;
  if (uf) return uf;
  if (city) return city;
  return 'Calendário Nacional';
}

export function getCargoSigla(cargo?: string | null): string {
  const norm = normalizeKey(cargo);
  if (!norm) return 'POL';
  if (norm.includes('DELEGADO')) return 'DEL';
  if (norm.includes('INVESTIGADOR')) return 'INV';
  if (norm.includes('ESCRIVAO') || norm.includes('ESCRIV')) return 'ESC';
  if (norm.includes('PERITO')) return 'PER';
  if (norm.includes('MEDICO') || norm.includes('LEGISTA')) return 'MED';
  if (norm.includes('ANALISTA')) return 'ANA';
  if (norm.includes('TECNICO')) return 'TEC';
  if (norm.includes('AGENTE')) return 'AGT';
  if (norm.includes('INSPETOR')) return 'INSP';
  if (norm.includes('OFICIAL')) return 'OFI';
  if (norm.includes('AUXILIAR')) return 'AUX';
  if (norm.includes('ESTAGIARIO')) return 'EST';
  return norm.replace(/\s+/g, '').slice(0, 3) || 'POL';
}
