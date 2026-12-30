/**
 * Serviço 100% gratuito (Open-Meteo, sem chave de API e sem custo) para previsão
 * climática da Escala de Plantão com o maior alcance disponível:
 *  - Camada 1: Previsão horária (31 dias anteriores + 16 dias futuros) com recorte Diurno/Noturno real
 *  - Camada 2: Previsão estendida por ensemble GFS Seamless (até 35 dias futuros)
 *  - Camada 3: Tendência sazonal ECMWF SEAS5 (até ~215 dias / ~7 meses futuros)
 */

export type WeatherConditionKind =
  | 'CLEAR'
  | 'PARTLY_CLOUDY'
  | 'CLOUDY'
  | 'RAIN'
  | 'STORM';

export type WeatherSourceTier = 'HOURLY' | 'ENSEMBLE' | 'SEASONAL';

export interface ShiftWeatherCondition {
  kind: WeatherConditionKind;
  label: string;
  tempMin?: number;
  tempMax?: number;
  rainProbPct?: number;
  precipMm?: number;
  cloudCoverPct?: number;
  source: WeatherSourceTier;
  sourceLabel: string;
}

export interface DayWeatherForecast {
  dateStr: string; // YYYY-MM-DD
  day: ShiftWeatherCondition;
  night: ShiftWeatherCondition;
}

export interface PlantaoWeatherDataset {
  locationLabel: string;
  latitude: number;
  longitude: number;
  fetchedAt: number;
  minDateStr: string | null;
  maxDateStr: string | null;
  byDate: Record<string, DayWeatherForecast>;
}

interface ResolvedLocation {
  label: string;
  latitude: number;
  longitude: number;
}

const DEFAULT_LOCATION: ResolvedLocation = {
  label: 'Belo Horizonte - MG',
  latitude: -19.9208,
  longitude: -43.9378
};

const CACHE_VERSION = 'v1';
const CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3 horas

const memoryDatasetCache = new Map<string, PlantaoWeatherDataset>();
const memoryLocationCache = new Map<string, ResolvedLocation>();
const inFlightDatasets = new Map<string, Promise<PlantaoWeatherDataset>>();

function normalizeCityQuery(rawCity?: string | null): string {
  const cleaned = String(rawCity || '')
    .replace(/\s*[-/,]\s*(MG|Minas Gerais|BR|Brasil)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

function getLocationCacheKey(cityName?: string | null): string {
  const norm = normalizeCityQuery(cityName).toLowerCase();
  return norm || 'belo horizonte';
}

function readLocalStorageJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalStorageJson(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

async function resolveLocationFree(cityName?: string | null): Promise<ResolvedLocation> {
  const cleaned = normalizeCityQuery(cityName);
  const cacheKey = getLocationCacheKey(cleaned);

  const memHit = memoryLocationCache.get(cacheKey);
  if (memHit) return memHit;

  if (!cleaned || /^belo\s+horizonte$/i.test(cleaned)) {
    memoryLocationCache.set(cacheKey, DEFAULT_LOCATION);
    return DEFAULT_LOCATION;
  }

  const storageKey = `plantao_weather_geo_${CACHE_VERSION}_${cacheKey}`;
  const stored = readLocalStorageJson<ResolvedLocation>(storageKey);
  if (stored && Number.isFinite(stored.latitude) && Number.isFinite(stored.longitude)) {
    memoryLocationCache.set(cacheKey, stored);
    return stored;
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      cleaned
    )}&count=8&language=pt&format=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Geocoding HTTP ${res.status}`);
    const json = (await res.json()) as {
      results?: Array<{
        name: string;
        latitude: number;
        longitude: number;
        country_code?: string;
        admin1?: string;
      }>;
    };
    const results = Array.isArray(json.results) ? json.results : [];
    const best =
      results.find(
        (r) =>
          r.country_code === 'BR' &&
          typeof r.admin1 === 'string' &&
          /minas\s+gerais/i.test(r.admin1)
      ) ||
      results.find((r) => r.country_code === 'BR') ||
      results[0];

    if (best && Number.isFinite(best.latitude) && Number.isFinite(best.longitude)) {
      const ufLabel =
        best.admin1 && /minas\s+gerais/i.test(best.admin1)
          ? 'MG'
          : best.admin1 || best.country_code || '';
      const resolved: ResolvedLocation = {
        label: ufLabel ? `${best.name} - ${ufLabel}` : best.name,
        latitude: best.latitude,
        longitude: best.longitude
      };
      memoryLocationCache.set(cacheKey, resolved);
      writeLocalStorageJson(storageKey, resolved);
      return resolved;
    }
  } catch {
    // Fallback silencioso para Belo Horizonte - MG
  }

  memoryLocationCache.set(cacheKey, DEFAULT_LOCATION);
  return DEFAULT_LOCATION;
}

function addDaysIso(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function isStormWmo(code: number): boolean {
  return code === 95 || code === 96 || code === 99;
}

function isRainWmo(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    code === 71 ||
    code === 73 ||
    code === 75 ||
    code === 77 ||
    code === 85 ||
    code === 86
  );
}

function isOvercastWmo(code: number): boolean {
  return code === 3 || code === 45 || code === 48;
}

function isPartlyCloudyWmo(code: number): boolean {
  return code === 2;
}

interface HourlyBucket {
  codes: number[];
  rainProbs: number[];
  precips: number[];
  clouds: number[];
  temps: number[];
}

function createBucket(): HourlyBucket {
  return { codes: [], rainProbs: [], precips: [], clouds: [], temps: [] };
}

function classifyHourlyBucket(
  bucket: HourlyBucket,
  period: 'D' | 'N'
): ShiftWeatherCondition | null {
  if (
    bucket.codes.length === 0 &&
    bucket.clouds.length === 0 &&
    bucket.precips.length === 0
  ) {
    return null;
  }

  const hasStorm = bucket.codes.some(isStormWmo);
  const hasRainCode = bucket.codes.some(isRainWmo);
  const hasOvercast = bucket.codes.some(isOvercastWmo);
  const hasPartly = bucket.codes.some(isPartlyCloudyWmo);

  const totalPrecip = bucket.precips.reduce((acc, v) => acc + v, 0);
  const maxRainProb =
    bucket.rainProbs.length > 0 ? Math.max(...bucket.rainProbs) : undefined;
  const avgCloud =
    bucket.clouds.length > 0
      ? bucket.clouds.reduce((acc, v) => acc + v, 0) / bucket.clouds.length
      : undefined;
  const tempMin =
    bucket.temps.length > 0 ? Math.round(Math.min(...bucket.temps)) : undefined;
  const tempMax =
    bucket.temps.length > 0 ? Math.round(Math.max(...bucket.temps)) : undefined;

  let kind: WeatherConditionKind = 'CLEAR';
  let label = period === 'D' ? 'Sol claro' : 'Céu limpo';

  if (hasStorm) {
    kind = 'STORM';
    label = 'Tempestade';
  } else if (
    hasRainCode ||
    totalPrecip >= 0.8 ||
    (typeof maxRainProb === 'number' && maxRainProb >= 55 && totalPrecip >= 0.2)
  ) {
    kind = 'RAIN';
    label = 'Chuva';
  } else if (
    (typeof avgCloud === 'number' && avgCloud >= 68) ||
    (hasOvercast && (typeof avgCloud !== 'number' || avgCloud >= 52))
  ) {
    kind = 'CLOUDY';
    label = 'Nublado';
  } else if (
    (typeof avgCloud === 'number' && avgCloud >= 30) ||
    hasPartly
  ) {
    kind = 'PARTLY_CLOUDY';
    label = period === 'D' ? 'Sol entre nuvens' : 'Parcialmente nublado';
  }

  return {
    kind,
    label,
    tempMin,
    tempMax,
    rainProbPct:
      typeof maxRainProb === 'number' ? Math.round(maxRainProb) : undefined,
    precipMm:
      bucket.precips.length > 0 ? Math.round(totalPrecip * 10) / 10 : undefined,
    cloudCoverPct:
      typeof avgCloud === 'number' ? Math.round(avgCloud) : undefined,
    source: 'HOURLY',
    sourceLabel: 'Previsão horária'
  };
}

function parseHourlyForecastResponse(json: any): Record<string, DayWeatherForecast> {
  const result: Record<string, DayWeatherForecast> = {};
  const hourly = json?.hourly;
  if (!hourly || !Array.isArray(hourly.time)) return result;

  const times: string[] = hourly.time;
  const codes: Array<number | null> = hourly.weather_code || [];
  const rainProbs: Array<number | null> = hourly.precipitation_probability || [];
  const precips: Array<number | null> = hourly.precipitation || [];
  const clouds: Array<number | null> = hourly.cloud_cover || [];
  const temps: Array<number | null> = hourly.temperature_2m || [];

  const dayBuckets = new Map<string, HourlyBucket>();
  const nightBuckets = new Map<string, HourlyBucket>();

  const ensureBucket = (map: Map<string, HourlyBucket>, dateStr: string) => {
    let b = map.get(dateStr);
    if (!b) {
      b = createBucket();
      map.set(dateStr, b);
    }
    return b;
  };

  for (let i = 0; i < times.length; i++) {
    const iso = times[i];
    if (!iso || iso.length < 13) continue;
    const dateStr = iso.slice(0, 10);
    const hour = Number(iso.slice(11, 13));
    if (!Number.isFinite(hour)) continue;

    let targetBucket: HourlyBucket;
    if (hour >= 7 && hour <= 18) {
      targetBucket = ensureBucket(dayBuckets, dateStr);
    } else if (hour >= 19) {
      targetBucket = ensureBucket(nightBuckets, dateStr);
    } else {
      // Madrugada (00h–06h) pertence ao plantão noturno iniciado no dia anterior
      const prevDateStr = addDaysIso(dateStr, -1);
      targetBucket = ensureBucket(nightBuckets, prevDateStr);
    }

    const code = codes[i];
    const rp = rainProbs[i];
    const pr = precips[i];
    const cl = clouds[i];
    const tp = temps[i];

    if (typeof code === 'number' && Number.isFinite(code)) targetBucket.codes.push(code);
    if (typeof rp === 'number' && Number.isFinite(rp)) targetBucket.rainProbs.push(rp);
    if (typeof pr === 'number' && Number.isFinite(pr)) targetBucket.precips.push(pr);
    if (typeof cl === 'number' && Number.isFinite(cl)) targetBucket.clouds.push(cl);
    if (typeof tp === 'number' && Number.isFinite(tp)) targetBucket.temps.push(tp);
  }

  const allDates = new Set<string>([...dayBuckets.keys(), ...nightBuckets.keys()]);
  for (const dateStr of allDates) {
    const dBucket = dayBuckets.get(dateStr);
    const nBucket = nightBuckets.get(dateStr);
    const dayCond = dBucket ? classifyHourlyBucket(dBucket, 'D') : null;
    const nightCond = nBucket ? classifyHourlyBucket(nBucket, 'N') : null;
    if (!dayCond && !nightCond) continue;

    result[dateStr] = {
      dateStr,
      day:
        dayCond ||
        ({
          ...nightCond!,
          label:
            nightCond!.kind === 'CLEAR'
              ? 'Sol claro'
              : nightCond!.kind === 'PARTLY_CLOUDY'
              ? 'Sol entre nuvens'
              : nightCond!.label
        } as ShiftWeatherCondition),
      night:
        nightCond ||
        ({
          ...dayCond!,
          label:
            dayCond!.kind === 'CLEAR'
              ? 'Céu limpo'
              : dayCond!.kind === 'PARTLY_CLOUDY'
              ? 'Parcialmente nublado'
              : dayCond!.label
        } as ShiftWeatherCondition)
    };
  }

  return result;
}

function collectEnsembleMemberArrays(
  dailyObj: Record<string, any>,
  basePrefix: string
): Array<Array<number | null>> {
  const arrays: Array<Array<number | null>> = [];
  for (const key of Object.keys(dailyObj)) {
    if (key === basePrefix || key.startsWith(`${basePrefix}_member`)) {
      if (Array.isArray(dailyObj[key])) {
        arrays.push(dailyObj[key]);
      }
    }
  }
  return arrays;
}

function parseDailyEnsembleResponse(
  json: any,
  tier: 'ENSEMBLE' | 'SEASONAL'
): Record<string, DayWeatherForecast> {
  const result: Record<string, DayWeatherForecast> = {};
  const daily = json?.daily;
  if (!daily || !Array.isArray(daily.time)) return result;

  const times: string[] = daily.time;
  const precipArrays = collectEnsembleMemberArrays(daily, 'precipitation_sum');
  const cloudArrays = collectEnsembleMemberArrays(daily, 'cloud_cover_mean');
  const tMaxArrays = collectEnsembleMemberArrays(daily, 'temperature_2m_max');
  const tMinArrays = collectEnsembleMemberArrays(daily, 'temperature_2m_min');
  const codeArrays = collectEnsembleMemberArrays(daily, 'weather_code');

  const sourceLabel =
    tier === 'ENSEMBLE'
      ? 'Previsão estendida (até 35 dias)'
      : 'Tendência sazonal (até 7 meses)';

  for (let i = 0; i < times.length; i++) {
    const dateStr = times[i];
    if (!dateStr || dateStr.length < 10) continue;

    const precipVals: number[] = [];
    for (const arr of precipArrays) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) precipVals.push(v);
    }

    const cloudVals: number[] = [];
    for (const arr of cloudArrays) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) cloudVals.push(v);
    }

    const tMaxVals: number[] = [];
    for (const arr of tMaxArrays) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) tMaxVals.push(v);
    }

    const tMinVals: number[] = [];
    for (const arr of tMinArrays) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) tMinVals.push(v);
    }

    const codeVals: number[] = [];
    for (const arr of codeArrays) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) codeVals.push(v);
    }

    if (precipVals.length === 0 && cloudVals.length === 0 && codeVals.length === 0) {
      continue;
    }

    const meanPrecip =
      precipVals.length > 0
        ? precipVals.reduce((a, b) => a + b, 0) / precipVals.length
        : 0;
    const rainyMembers = precipVals.filter((v) => v >= 1.0).length;
    const rainProbPct =
      precipVals.length > 0 ? Math.round((rainyMembers / precipVals.length) * 100) : undefined;
    const meanCloud =
      cloudVals.length > 0
        ? Math.round(cloudVals.reduce((a, b) => a + b, 0) / cloudVals.length)
        : undefined;
    const tempMax =
      tMaxVals.length > 0
        ? Math.round(tMaxVals.reduce((a, b) => a + b, 0) / tMaxVals.length)
        : undefined;
    const tempMin =
      tMinVals.length > 0
        ? Math.round(tMinVals.reduce((a, b) => a + b, 0) / tMinVals.length)
        : undefined;

    const stormRatio =
      codeVals.length > 0
        ? codeVals.filter(isStormWmo).length / codeVals.length
        : 0;

    let kind: WeatherConditionKind = 'CLEAR';
    let dayLabel = tier === 'ENSEMBLE' ? 'Sol claro' : 'Tendência de sol claro';
    let nightLabel = tier === 'ENSEMBLE' ? 'Céu limpo' : 'Tendência de céu limpo';

    if (stormRatio >= 0.35) {
      kind = 'STORM';
      dayLabel = tier === 'ENSEMBLE' ? 'Tempestade' : 'Tendência de tempestade';
      nightLabel = dayLabel;
    } else if (
      (typeof rainProbPct === 'number' && rainProbPct >= (tier === 'ENSEMBLE' ? 45 : 48)) ||
      meanPrecip >= (tier === 'ENSEMBLE' ? 3.0 : 3.5)
    ) {
      kind = 'RAIN';
      dayLabel = tier === 'ENSEMBLE' ? 'Chuva' : 'Tendência de chuva';
      nightLabel = dayLabel;
    } else if (typeof meanCloud === 'number' && meanCloud >= 68) {
      kind = 'CLOUDY';
      dayLabel = tier === 'ENSEMBLE' ? 'Nublado' : 'Tendência nublada';
      nightLabel = dayLabel;
    } else if (
      (typeof meanCloud === 'number' && meanCloud >= 35) ||
      (typeof rainProbPct === 'number' && rainProbPct >= 28)
    ) {
      kind = 'PARTLY_CLOUDY';
      dayLabel = 'Sol entre nuvens';
      nightLabel = 'Parcialmente nublado';
    }

    const baseMetrics = {
      kind,
      tempMin,
      tempMax,
      rainProbPct,
      precipMm: precipVals.length > 0 ? Math.round(meanPrecip * 10) / 10 : undefined,
      cloudCoverPct: meanCloud,
      source: tier,
      sourceLabel
    } as const;

    result[dateStr] = {
      dateStr,
      day: { ...baseMetrics, label: dayLabel },
      night: { ...baseMetrics, label: nightLabel }
    };
  }

  return result;
}

/**
 * Busca previsão climática gratuita (Open-Meteo) combinando:
 *  - Previsão horária (passado recente + 16 dias)
 *  - Ensemble estendido (até 35 dias)
 *  - Sazonal (até ~7 meses)
 * Com cache em memória e localStorage (3h).
 */
export async function fetchPlantaoWeatherForecast(
  cityName?: string | null
): Promise<PlantaoWeatherDataset> {
  const cacheKey = getLocationCacheKey(cityName);
  const now = Date.now();

  const memHit = memoryDatasetCache.get(cacheKey);
  if (memHit && now - memHit.fetchedAt < CACHE_TTL_MS) {
    return memHit;
  }

  const storageKey = `plantao_weather_data_${CACHE_VERSION}_${cacheKey}`;
  const stored = readLocalStorageJson<PlantaoWeatherDataset>(storageKey);
  if (
    stored &&
    stored.byDate &&
    typeof stored.fetchedAt === 'number' &&
    now - stored.fetchedAt < CACHE_TTL_MS &&
    Object.keys(stored.byDate).length > 0
  ) {
    memoryDatasetCache.set(cacheKey, stored);
    return stored;
  }

  const existingPromise = inFlightDatasets.get(cacheKey);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<PlantaoWeatherDataset> => {
    const loc = await resolveLocationFree(cityName);
    const lat = loc.latitude.toFixed(4);
    const lon = loc.longitude.toFixed(4);
    const tz = encodeURIComponent('America/Sao_Paulo');

    const hourlyUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=${tz}&past_days=31&forecast_days=16&hourly=weather_code,precipitation_probability,precipitation,cloud_cover,temperature_2m`;
    const ensembleUrl = `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${lat}&longitude=${lon}&timezone=${tz}&forecast_days=35&models=gfs_seamless&daily=precipitation_sum,cloud_cover_mean,weather_code,temperature_2m_max,temperature_2m_min`;
    const seasonalUrl = `https://seasonal-api.open-meteo.com/v1/seasonal?latitude=${lat}&longitude=${lon}&timezone=${tz}&forecast_days=215&daily=precipitation_sum,cloud_cover_mean,temperature_2m_max,temperature_2m_min`;

    const fetchJson = async (url: string) => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      } finally {
        window.clearTimeout(timer);
      }
    };

    const [hourlyJson, ensembleJson, seasonalJson] = await Promise.all([
      fetchJson(hourlyUrl),
      fetchJson(ensembleUrl),
      fetchJson(seasonalUrl)
    ]);

    const merged: Record<string, DayWeatherForecast> = {};

    // Aplica do horizonte mais longo para o mais preciso para que camadas mais precisas prevaleçam
    if (seasonalJson) {
      Object.assign(merged, parseDailyEnsembleResponse(seasonalJson, 'SEASONAL'));
    }
    if (ensembleJson) {
      Object.assign(merged, parseDailyEnsembleResponse(ensembleJson, 'ENSEMBLE'));
    }
    if (hourlyJson) {
      Object.assign(merged, parseHourlyForecastResponse(hourlyJson));
    }

    const sortedDates = Object.keys(merged).sort();
    const dataset: PlantaoWeatherDataset = {
      locationLabel: loc.label,
      latitude: loc.latitude,
      longitude: loc.longitude,
      fetchedAt: Date.now(),
      minDateStr: sortedDates.length > 0 ? sortedDates[0] : null,
      maxDateStr: sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null,
      byDate: merged
    };

    if (sortedDates.length > 0) {
      memoryDatasetCache.set(cacheKey, dataset);
      writeLocalStorageJson(storageKey, dataset);
    }

    return dataset;
  })();

  inFlightDatasets.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightDatasets.delete(cacheKey);
  }
}

export function getShiftWeatherCondition(
  dataset: PlantaoWeatherDataset | null | undefined,
  dateStr: string | null | undefined,
  period: 'D' | 'N'
): ShiftWeatherCondition | null {
  if (!dataset || !dateStr) return null;
  const dayForecast = dataset.byDate[dateStr];
  if (!dayForecast) return null;
  return period === 'D' ? dayForecast.day : dayForecast.night;
}

export function formatWeatherTooltipLine(
  condition: ShiftWeatherCondition | null | undefined,
  locationLabel?: string | null
): string | null {
  if (!condition) return null;
  const parts: string[] = [condition.label];
  if (typeof condition.rainProbPct === 'number' && condition.rainProbPct > 0) {
    parts.push(`${condition.rainProbPct}% chuva`);
  }
  if (typeof condition.tempMin === 'number' && typeof condition.tempMax === 'number') {
    parts.push(
      condition.tempMin === condition.tempMax
        ? `${condition.tempMax}°C`
        : `${condition.tempMin}°–${condition.tempMax}°C`
    );
  }
  const cityPrefix = locationLabel ? ` (${locationLabel})` : '';
  return `Clima${cityPrefix}: ${parts.join(' • ')} [${condition.sourceLabel}]`;
}

/**
 * Gera SVG inline da condição climática para impressão (printPlantaoEscala).
 */
export function renderWeatherConditionSvgHtml(
  condition: ShiftWeatherCondition | null | undefined,
  period: 'D' | 'N',
  size = 11
): string {
  if (!condition) return '';
  const titleSafe = condition.label.replace(/[<>&"]/g, '');

  switch (condition.kind) {
    case 'CLEAR': {
      if (period === 'D') {
        // Sol claro dourado (preenchido com raios)
        return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="#d97706" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="${titleSafe}"><title>${titleSafe}</title><circle cx="12" cy="12" r="4.5" fill="#f59e0b" stroke="#d97706"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>`;
      }
      // Céu limpo noturno (estrelas nítidas)
      return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="#0284c7" aria-label="${titleSafe}"><title>${titleSafe}</title><path d="M12 2l1.6 4.4L18 8l-4.4 1.6L12 14l-1.6-4.4L6 8l4.4-1.6L12 2z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z" opacity="0.85"/><circle cx="6.5" cy="17.5" r="1.4" opacity="0.75"/></svg>`;
    }
    case 'PARTLY_CLOUDY': {
      if (period === 'D') {
        return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-label="${titleSafe}"><title>${titleSafe}</title><circle cx="16.5" cy="7.5" r="3.2" fill="#f59e0b" stroke="#d97706" stroke-width="1.6"/><path d="M16.5 2v1.3M21.8 7.5h-1.3M20.2 3.8l-.9.9" stroke="#d97706" stroke-width="1.6"/><path d="M7.5 19h9.2a3.8 3.8 0 0 0 .5-7.55A5.2 5.2 0 0 0 7.2 10.6a3.7 3.7 0 0 0 .3 8.4Z" fill="#e2e8f0" stroke="#475569" stroke-width="1.9"/></svg>`;
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-label="${titleSafe}"><title>${titleSafe}</title><path d="M18.5 3.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" fill="#0284c7"/><path d="M7.5 19h9.2a3.8 3.8 0 0 0 .5-7.55A5.2 5.2 0 0 0 7.2 10.6a3.7 3.7 0 0 0 .3 8.4Z" fill="#cbd5e1" stroke="#475569" stroke-width="1.9"/></svg>`;
    }
    case 'CLOUDY':
      return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="#cbd5e1" stroke="#475569" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-label="${titleSafe}"><title>${titleSafe}</title><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A5.6 5.6 0 0 0 7.1 9.5a4.2 4.2 0 0 0-.1 9Z"/></svg>`;
    case 'RAIN':
      return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-label="${titleSafe}"><title>${titleSafe}</title><path d="M6.8 14.5h10.7a3.6 3.6 0 0 0 .5-7.15A5.1 5.1 0 0 0 7.9 6.6a3.8 3.8 0 0 0-1.1 7.9Z" fill="#bae6fd" stroke="#0369a1" stroke-width="1.8"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" stroke="#0284c7" stroke-width="2.1"/></svg>`;
    case 'STORM':
      return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-label="${titleSafe}"><title>${titleSafe}</title><path d="M6.8 14h10.7a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 7.9 6.3 3.7 3.7 0 0 0 6.8 14Z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.8"/><path d="M13 13.5l-2.4 4.2h2.2l-1.4 3.8 4-5h-2.3l1.3-3z" fill="#f59e0b" stroke="#b45309" stroke-width="0.9"/><path d="M7.8 17l-.8 2.6" stroke="#0284c7" stroke-width="1.9"/></svg>`;
  }
}
