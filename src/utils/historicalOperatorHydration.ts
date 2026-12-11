import {
  EquipeUnidade,
  OperadorOperacaoPolicial,
  RelatorioOperacaoPolicial,
  Unit,
  User,
  ViaturaOperacaoPolicial,
  ViaturaOperacaoPolicialOperador
} from '../types';

export interface HydratableOperatorUser {
  id: string;
  name: string;
  masp: string;
  cargo: string;
  unitId?: string;
  unitName?: string;
  numeroOperador?: string;
}

export interface UnitTeamMemberLink {
  unitId: string;
  userId: string;
  numeroOperador?: string;
  userName?: string;
  userMasp?: string;
  userCargo?: string;
  userOriginUnitId?: string;
  userOriginUnitName?: string;
}

export interface UnitOperatorLookup {
  /** Map<unitId, Map<normalizedOpNum, HydratableOperatorUser>> */
  byUnitAndNumber: Map<string, Map<string, HydratableOperatorUser>>;
  realUserById: Map<string, HydratableOperatorUser>;
  realUserIds: Set<string>;
  unitNameById: Map<string, string>;
}

export function normalizeOperatorNumber(raw?: string | number | null): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const numVal = parseInt(digits, 10);
  if (!Number.isFinite(numVal)) return '';
  if (numVal >= 0 && numVal <= 99) return String(numVal).padStart(2, '0');
  return String(numVal);
}

export function extractOperatorNumberFromEntry(entry?: {
  userId?: string | null;
  name?: string | null;
  numeroOperador?: string | number | null;
}): string {
  if (!entry) return '';
  const direct = normalizeOperatorNumber(entry.numeroOperador);
  if (direct) return direct;

  const uid = String(entry.userId || '').trim();
  const uidMatch = uid.match(/^hist-op-(\d{1,3})$/i);
  if (uidMatch) {
    const n = normalizeOperatorNumber(uidMatch[1]);
    if (n) return n;
  }

  const name = String(entry.name || '').trim();
  const opPrefix = name.match(/^(?:operador|op\.?)\s*(\d{1,3})(?:\b|\s|[-–—(]|$)/i);
  if (opPrefix) {
    const n = normalizeOperatorNumber(opPrefix[1]);
    if (n) return n;
  }

  const leadingNum = name.match(/^(\d{1,3})(?:\s*[-–—]\s*.*)?$/);
  if (leadingNum) {
    const n = normalizeOperatorNumber(leadingNum[1]);
    if (n) return n;
  }

  return '';
}

export function extractOperatorNumbersFromRawHistorico(raw?: string | null): string[] {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const tokens = cleaned
    .split(/[,;]+|\s+e\s+/i)
    .map(t => t.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];

  for (const token of tokens) {
    const numMatch =
      token.match(/^(?:operador|op\.?)\s*(\d{1,3})(?:\b|\s|[-–—(]|$)/i) ||
      token.match(/^(\d{1,3})(?:\s*[-–—]\s*.*)?$/);
    if (!numMatch) continue;
    const norm = normalizeOperatorNumber(numMatch[1]);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }

  return result;
}

export function isPlaceholderHistoricalOperator(
  entry: { userId?: string | null; name?: string | null; masp?: string | null },
  realUserIds: Set<string>
): boolean {
  const uid = String(entry.userId || '').trim();
  if (!uid || uid.startsWith('hist-') || !realUserIds.has(uid)) {
    return true;
  }
  const hasMasp = Boolean(String(entry.masp || '').trim());
  const name = String(entry.name || '').trim();
  if (
    !hasMasp &&
    (/\((?:hist[oó]rico)\)/i.test(name) ||
      /^(?:operador|op\.?)\s*\d+/i.test(name) ||
      /^\d{1,3}$/.test(name))
  ) {
    return true;
  }
  return false;
}

export function buildUnitOperatorLookup(
  users: HydratableOperatorUser[],
  teamMembers: UnitTeamMemberLink[] = [],
  units: Array<{ id: string; name: string }> = []
): UnitOperatorLookup {
  const unitNameById = new Map<string, string>();
  for (const u of units) {
    if (u?.id) unitNameById.set(String(u.id), String(u.name || ''));
  }

  const realUserById = new Map<string, HydratableOperatorUser>();
  const realUserIds = new Set<string>();
  const byUnitAndNumber = new Map<string, Map<string, HydratableOperatorUser>>();

  const registerInUnit = (unitId: string, opNum: string, user: HydratableOperatorUser) => {
    if (!unitId || !opNum) return;
    let map = byUnitAndNumber.get(unitId);
    if (!map) {
      map = new Map<string, HydratableOperatorUser>();
      byUnitAndNumber.set(unitId, map);
    }
    if (!map.has(opNum)) {
      map.set(opNum, user);
    }
  };

  // Pass 1: primary unit members (highest priority for that unit)
  for (const raw of users) {
    if (!raw?.id) continue;
    const uid = String(raw.id);
    const unitId = raw.unitId ? String(raw.unitId) : undefined;
    const num = normalizeOperatorNumber(raw.numeroOperador);
    const hydratedUser: HydratableOperatorUser = {
      id: uid,
      name: String(raw.name || ''),
      masp: String(raw.masp || ''),
      cargo: String(raw.cargo || ''),
      unitId,
      unitName: raw.unitName || (unitId ? unitNameById.get(unitId) : undefined),
      numeroOperador: num || undefined
    };
    realUserById.set(uid, hydratedUser);
    realUserIds.add(uid);

    if (unitId && num) {
      registerInUnit(unitId, num, hydratedUser);
    }
  }

  // Pass 2: external members assigned to teams of a specific unit
  for (const m of teamMembers) {
    if (!m?.unitId || !m?.userId) continue;
    const unitId = String(m.unitId);
    const userId = String(m.userId);
    const real = realUserById.get(userId);
    const num = normalizeOperatorNumber(real?.numeroOperador || m.numeroOperador);
    if (!num) continue;

    const candidate: HydratableOperatorUser = real || {
      id: userId,
      name: String(m.userName || 'Policial'),
      masp: String(m.userMasp || ''),
      cargo: String(m.userCargo || ''),
      unitId: m.userOriginUnitId ? String(m.userOriginUnitId) : unitId,
      unitName:
        m.userOriginUnitName ||
        (m.userOriginUnitId ? unitNameById.get(String(m.userOriginUnitId)) : unitNameById.get(unitId)),
      numeroOperador: num
    };
    registerInUnit(unitId, num, candidate);
  }

  return {
    byUnitAndNumber,
    realUserById,
    realUserIds,
    unitNameById
  };
}

export function buildUnitOperatorLookupFromFrontendState(
  users: User[],
  equipesUnidade: EquipeUnidade[],
  units: Unit[]
): UnitOperatorLookup {
  const hydratableUsers: HydratableOperatorUser[] = (users || []).map(u => ({
    id: u.id,
    name: u.name || '',
    masp: u.masp || '',
    cargo: u.cargo || '',
    unitId: u.unitId,
    numeroOperador: u.numeroOperador
  }));

  const teamLinks: UnitTeamMemberLink[] = [];
  for (const eq of equipesUnidade || []) {
    if (!eq?.unitId) continue;
    for (const m of eq.membros || []) {
      if (!m?.userId) continue;
      teamLinks.push({
        unitId: eq.unitId,
        userId: m.userId,
        numeroOperador: m.numeroOperador,
        userName: m.userName,
        userMasp: m.userMasp,
        userCargo: m.userCargo,
        userOriginUnitId: m.userOriginUnitId,
        userOriginUnitName: m.userOriginUnitName
      });
    }
  }

  return buildUnitOperatorLookup(
    hydratableUsers,
    teamLinks,
    (units || []).map(u => ({ id: u.id, name: u.name }))
  );
}

export interface HydratePolOpResult {
  report: RelatorioOperacaoPolicial;
  changed: boolean;
  viaturasChanged: boolean;
  matchedCount: number;
}

export function hydrateRelatorioOperacaoOperators(
  report: RelatorioOperacaoPolicial,
  lookup: UnitOperatorLookup
): HydratePolOpResult {
  const unitId = String(report.unitId || '').trim();
  if (!unitId) {
    return { report, changed: false, viaturasChanged: false, matchedCount: 0 };
  }

  const unitOpMap = lookup.byUnitAndNumber.get(unitId);
  const fallbackUnitName = report.unitName || lookup.unitNameById.get(unitId) || undefined;
  let changed = false;
  let viaturasChanged = false;
  let matchedCount = 0;

  const resolveSingleOp = (op: OperadorOperacaoPolicial): OperadorOperacaoPolicial => {
    const opNum = extractOperatorNumberFromEntry(op);
    const isPlaceholder = isPlaceholderHistoricalOperator(op, lookup.realUserIds);

    if (isPlaceholder && opNum && unitOpMap?.has(opNum)) {
      const matched = unitOpMap.get(opNum)!;
      changed = true;
      matchedCount++;
      return {
        ...op,
        userId: matched.id,
        name: matched.name,
        masp: matched.masp || '',
        cargo: matched.cargo || '',
        unitId: matched.unitId || unitId,
        unitName: matched.unitName || fallbackUnitName,
        numeroOperador: opNum,
        isCreator: Boolean(op.isCreator || (report.criadorId && matched.id === report.criadorId))
      };
    }

    // If already linked to a real user in the system, backfill any missing profile fields
    const real = op.userId ? lookup.realUserById.get(String(op.userId)) : undefined;
    if (real) {
      const nextName =
        !String(op.name || '').trim() || /\(hist[oó]rico\)/i.test(String(op.name || ''))
          ? real.name
          : op.name;
      const nextMasp = String(op.masp || '').trim() ? op.masp : real.masp || '';
      const rawCargo = String(op.cargo || '').trim();
      const nextCargo =
        !rawCargo || /hist[oó]rico/i.test(rawCargo) ? real.cargo || rawCargo : rawCargo;
      const nextNum = opNum || real.numeroOperador || undefined;
      const nextUnitId = op.unitId || real.unitId || unitId;
      const nextUnitName = op.unitName || real.unitName || fallbackUnitName;

      if (
        nextName !== op.name ||
        nextMasp !== (op.masp || '') ||
        nextCargo !== (op.cargo || '') ||
        nextNum !== op.numeroOperador ||
        nextUnitId !== op.unitId ||
        nextUnitName !== op.unitName
      ) {
        changed = true;
        return {
          ...op,
          name: nextName,
          masp: nextMasp,
          cargo: nextCargo,
          unitId: nextUnitId,
          unitName: nextUnitName,
          numeroOperador: nextNum
        };
      }
    }

    return op;
  };

  const rawOps = Array.isArray(report.operadores) ? report.operadores : [];
  const processedOps: OperadorOperacaoPolicial[] = [];
  const indexByUserId = new Map<string, number>();

  const mergePush = (nextOp: OperadorOperacaoPolicial) => {
    const uid = String(nextOp.userId || '').trim();
    if (!uid) return;
    const existingIdx = indexByUserId.get(uid);
    if (existingIdx === undefined) {
      indexByUserId.set(uid, processedOps.length);
      processedOps.push(nextOp);
    } else {
      const existing = processedOps[existingIdx];
      const merged: OperadorOperacaoPolicial = {
        ...existing,
        name: existing.name || nextOp.name,
        masp: existing.masp || nextOp.masp,
        cargo: existing.cargo || nextOp.cargo,
        unitId: existing.unitId || nextOp.unitId,
        unitName: existing.unitName || nextOp.unitName,
        numeroOperador: existing.numeroOperador || nextOp.numeroOperador,
        isCreator: Boolean(existing.isCreator || nextOp.isCreator),
        signed: Boolean(existing.signed || nextOp.signed),
        autoSigned: Boolean(existing.autoSigned && nextOp.autoSigned),
        signedAt: existing.signedAt || nextOp.signedAt || null
      };
      processedOps[existingIdx] = merged;
      changed = true;
    }
  };

  for (const op of rawOps) {
    mergePush(resolveSingleOp(op));
  }

  // Fallback recovery: if an imported historical record has raw operator numbers in operadoresRawHistorico
  // that are not yet represented in operadores, resolve them strictly against the report's unit.
  if (report.operadoresRawHistorico && unitOpMap && unitOpMap.size > 0) {
    const existingNums = new Set(
      processedOps.map(o => extractOperatorNumberFromEntry(o)).filter(Boolean)
    );
    const shouldRecoverFromRaw =
      rawOps.length === 0 ||
      (rawOps.length === 1 &&
        Boolean(rawOps[0]?.isCreator) &&
        report.origemImportacao === 'IMPORTACAO_HISTORICO_XLSX');

    if (shouldRecoverFromRaw) {
      const rawNums = extractOperatorNumbersFromRawHistorico(report.operadoresRawHistorico);
      const signedAtFallback =
        report.dataHoraCarimboHistorico && /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}$/.test(report.dataHoraCarimboHistorico)
          ? report.dataHoraCarimboHistorico.replace(' ', 'T')
          : `${String(report.dataOperacao || '').slice(0, 10) || '2024-01-01'}T00:00:00`;

      for (const num of rawNums) {
        if (existingNums.has(num)) continue;
        const matched = unitOpMap.get(num);
        if (!matched) continue;
        existingNums.add(num);
        changed = true;
        matchedCount++;
        mergePush({
          userId: matched.id,
          name: matched.name,
          masp: matched.masp || '',
          cargo: matched.cargo || '',
          unitId: matched.unitId || unitId,
          unitName: matched.unitName || fallbackUnitName,
          numeroOperador: num,
          isCreator: Boolean(report.criadorId && matched.id === report.criadorId),
          signed: true,
          autoSigned: true,
          signedAt: signedAtFallback
        });
      }
    }
  }

  // Also hydrate any operator-number placeholders inside viaturas[].operadores
  const rawViaturas = Array.isArray(report.viaturas) ? report.viaturas : [];
  let nextViaturas: ViaturaOperacaoPolicial[] = rawViaturas;

  if (rawViaturas.length > 0) {
    let anyVtrChanged = false;
    const mappedViaturas = rawViaturas.map(v => {
      const vOps = Array.isArray(v.operadores) ? v.operadores : [];
      if (vOps.length === 0) return v;

      let thisVtrChanged = false;
      const seenVtrIds = new Set<string>();
      const nextVOps: ViaturaOperacaoPolicialOperador[] = [];

      for (const vo of vOps) {
        const opNum = extractOperatorNumberFromEntry(vo);
        const isPlaceholder = isPlaceholderHistoricalOperator(vo, lookup.realUserIds);

        let resolvedVo: ViaturaOperacaoPolicialOperador = vo;
        if (isPlaceholder && opNum && unitOpMap?.has(opNum)) {
          const matched = unitOpMap.get(opNum)!;
          thisVtrChanged = true;
          matchedCount++;
          resolvedVo = {
            ...vo,
            userId: matched.id,
            name: matched.name,
            masp: matched.masp || '',
            cargo: matched.cargo || '',
            unitId: matched.unitId || unitId,
            unitName: matched.unitName || fallbackUnitName,
            numeroOperador: opNum,
            isExterno: Boolean(matched.unitId && matched.unitId !== unitId)
          };
        }

        if (!seenVtrIds.has(resolvedVo.userId)) {
          seenVtrIds.add(resolvedVo.userId);
          nextVOps.push(resolvedVo);
        } else {
          thisVtrChanged = true;
        }
      }

      if (thisVtrChanged) {
        anyVtrChanged = true;
        return { ...v, operadores: nextVOps };
      }
      return v;
    });

    if (anyVtrChanged) {
      nextViaturas = mappedViaturas;
      viaturasChanged = true;
      changed = true;
    }
  }

  if (!changed) {
    return { report, changed: false, viaturasChanged: false, matchedCount: 0 };
  }

  return {
    report: {
      ...report,
      operadores: processedOps,
      viaturas: nextViaturas
    },
    changed: true,
    viaturasChanged,
    matchedCount
  };
}
