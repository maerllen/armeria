import React, { useMemo, useState } from 'react';
import {
  User,
  Unit,
  PopOperacional,
  PopAlvoEquipeMembro,
  PopViaturaItem,
  PopAlvoGrauRisco,
  formatCoeLabelForReports,
  canUserManagePops
} from '../types';
import { storage } from '../services/storage';
import {
  X,
  Users,
  Car,
  ShieldAlert,
  AlertTriangle,
  Lock,
  CheckCircle2,
  Loader2,
  Crosshair,
  Plus,
  MapPin,
  Calendar,
  Clock
} from 'lucide-react';

interface PopDesignarEquipeUnidadeModalProps {
  pop: PopOperacional;
  currentUser: User;
  effectiveUnitId: string;
  activeUnitName: string;
  units: Unit[];
  allUsers: User[];
  onClose: () => void;
  onSaved: (updatedPop: PopOperacional) => void;
}

interface SlotDraft {
  alvoId: string;
  alvoIdx: number;
  extraAddrLabel?: string;
  equipeId: string;
  unitId: string;
  unitName: string;
  quantidadePoliciais: number;
  equipeUnidadeId: string;
  equipeNome: string;
  membros: PopAlvoEquipeMembro[];
  viaturas: PopViaturaItem[];
}

const RISCO_LABELS: Record<PopAlvoGrauRisco, { label: string; cls: string }> = {
  BAIXO: { label: 'Baixo', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  MEDIO: { label: 'Médio', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  ALTO: { label: 'Alto', cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
  EXTREMO: { label: 'Extremo', cls: 'bg-red-500/20 text-red-300 border-red-500/40' }
};

function haversineRoadKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const straight = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(straight * 1.25 * 10) / 10;
}

export const PopDesignarEquipeUnidadeModal: React.FC<PopDesignarEquipeUnidadeModalProps> = ({
  pop,
  currentUser,
  effectiveUnitId,
  activeUnitName,
  units,
  allUsers,
  onClose,
  onSaved
}) => {
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isDeptManagerOfSupport =
    isGeral ||
    Boolean(pop.viewerIsFullPowerManager) ||
    (currentUser.id && pop.criadorId === currentUser.id) ||
    Boolean(pop.viewerCanEditFull && canUserManagePops(currentUser));
  const userHasMultiUnitAccess = useMemo(() => {
    if (isGeral) return true;
    const normOcup = String(currentUser.ocupacaoEstrategica || '').toLowerCase().trim();
    const isInsp =
      normOcup.includes('inspetor') &&
      !normOcup.includes('subinspetor') &&
      !normOcup.includes('sub inspetor');
    const nivel = String(currentUser.nivelVinculo || 'UNIDADE').toUpperCase();
    const scope = String(currentUser.managementScope || 'unit').toLowerCase();
    return Boolean(
      isInsp ||
        scope === 'department' ||
        ['DEPARTAMENTO', 'SEDE_COORDENADORIA', 'DIVISAO', 'REGIONAL'].includes(nivel)
    );
  }, [isGeral, currentUser.ocupacaoEstrategica, currentUser.nivelVinculo, currentUser.managementScope]);

  const allEquipesCatalog = useMemo(() => storage.getEquipesUnidade(), []);
  const allViaturasCatalog = useMemo(() => storage.getViaturas(), []);

  // Constrói lista inicial de slots editáveis para a unidade do usuário (ou todas se gestor/Geral)
  const [drafts, setDrafts] = useState<SlotDraft[]>(() => {
    const list: SlotDraft[] = [];
    (pop.alvos || []).forEach((alvo, alvoIdx) => {
      const pushSlot = (eq: any, extraAddrLabel?: string) => {
        const matchesMyUnit = Boolean(effectiveUnitId && eq.unitId === effectiveUnitId);
        if (!matchesMyUnit && !isDeptManagerOfSupport) return;
        if (!eq.unitId && !isGeral) return;
        list.push({
          alvoId: alvo.id,
          alvoIdx,
          extraAddrLabel,
          equipeId: eq.id,
          unitId: eq.unitId || effectiveUnitId,
          unitName: eq.unitName || activeUnitName || 'Unidade',
          quantidadePoliciais: Math.max(0, Number(eq.quantidadePoliciais || 0)),
          equipeUnidadeId: eq.equipeUnidadeId || '',
          equipeNome: eq.equipeNome || eq.unitName || '',
          membros: Array.isArray(eq.membros) ? [...eq.membros] : [],
          viaturas: Array.isArray(eq.viaturas) ? [...eq.viaturas] : []
        });
      };
      (alvo.equipes || []).forEach(eq => pushSlot(eq));
      (alvo.enderecosAdicionais || []).forEach((ad, adIdx) => {
        const label = ad.sigiloso
          ? `Endereço Adicional #${adIdx + 2} (Sigiloso)`
          : `${ad.rotulo ? `${ad.rotulo}: ` : ''}${ad.endereco || `Endereço #${adIdx + 2}`}`;
        (ad.equipes || []).forEach(eq => pushSlot(eq, label));
      });
    });
    return list;
  });

  const [memberSearch, setMemberSearch] = useState<Record<string, string>>({});
  const [includeOtherUnitsMap, setIncludeOtherUnitsMap] = useState<Record<string, boolean>>({});
  const allPopAlvoEquipes = useMemo(
    () =>
      (pop.alvos || []).flatMap(a => [
        ...(a.equipes || []),
        ...((a.enderecosAdicionais || []).flatMap(ad => ad.equipes || []))
      ]),
    [pop.alvos]
  );
  const [dataSaidaUnidade, setDataSaidaUnidade] = useState<string>(() => {
    const firstSlotDate = allPopAlvoEquipes.find(
      eq => eq.unitId === effectiveUnitId && eq.dataSaidaUnidade
    )?.dataSaidaUnidade;
    return firstSlotDate || pop.dataSaidaUnidade || '';
  });
  const [horaSaidaUnidade, setHoraSaidaUnidade] = useState<string>(() => {
    const firstSlotTime = allPopAlvoEquipes.find(
      eq => eq.unitId === effectiveUnitId && eq.horaSaidaUnidade
    )?.horaSaidaUnidade;
    return firstSlotTime || pop.horaSaidaUnidade || '';
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Estado fallback para POP de Apoio sem slots pré-alocados por alvo (designa equipe da unidade + viatura + saída)
  const fallbackOwnerUnitId = effectiveUnitId || pop.unidadeCriadoraId || '';
  const fallbackOwnerUnitName = activeUnitName || pop.unidadeCriadoraNome || 'Unidade';
  const [fallbackTeamName, setFallbackTeamName] = useState<string>(
    () => pop.equipesUnidade?.[0]?.nome || fallbackOwnerUnitName
  );
  const [fallbackMembers, setFallbackMembers] = useState<PopAlvoEquipeMembro[]>(() =>
    Array.isArray(pop.equipesUnidade?.[0]?.membros) ? [...pop.equipesUnidade[0].membros] : []
  );
  const [fallbackViaturas, setFallbackViaturas] = useState<PopViaturaItem[]>(() =>
    Array.isArray(pop.viaturas) ? [...pop.viaturas] : []
  );
  const [fallbackMemberSearch, setFallbackMemberSearch] = useState('');

  const unitLabelById = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of units) m.set(u.id, u.sigla || u.name);
    return m;
  }, [units]);

  const slotKey = (d: Pick<SlotDraft, 'alvoId' | 'equipeId'>) => `${d.alvoId}::${d.equipeId}`;

  const updateDraft = (key: string, updater: (d: SlotDraft) => SlotDraft) => {
    setDrafts(prev => prev.map(d => (slotKey(d) === key ? updater(d) : d)));
  };

  // Helper para consultar distância entre dois alvos (mesmo quando sigilosos!)
  const getDistanceBetweenAlvos = (alvoAId: string, alvoBId: string): number | null => {
    const serverPair = (pop.distanciasEntreAlvos || []).find(
      p =>
        (p.alvoAId === alvoAId && p.alvoBId === alvoBId) ||
        (p.alvoAId === alvoBId && p.alvoBId === alvoAId)
    );
    if (serverPair && Number.isFinite(serverPair.distanciaKm)) {
      return serverPair.distanciaKm;
    }
    const alvoA = (pop.alvos || []).find(a => a.id === alvoAId);
    const alvoB = (pop.alvos || []).find(a => a.id === alvoBId);
    if (
      alvoA?.lat != null &&
      alvoA?.lng != null &&
      alvoB?.lat != null &&
      alvoB?.lng != null
    ) {
      return haversineRoadKm(Number(alvoA.lat), Number(alvoA.lng), Number(alvoB.lat), Number(alvoB.lng));
    }
    return null;
  };

  // Detecta alerta quando uma unidade utiliza a mesma equipe, mesma viatura ou mesmos policiais em 2+ endereços diferentes
  const multiAddressAlerts = useMemo(() => {
    const alerts: Array<{
      key: string;
      alvoAIdx: number;
      alvoBIdx: number;
      unitName: string;
      distanciaKm: number | null;
      reasons: string[];
    }> = [];

    for (let i = 0; i < drafts.length; i++) {
      const a = drafts[i];
      for (let j = i + 1; j < drafts.length; j++) {
        const b = drafts[j];
        if (a.alvoId === b.alvoId) continue;
        if (a.unitId && b.unitId && a.unitId !== b.unitId) continue;

        const reasons: string[] = [];
        if (a.equipeUnidadeId && b.equipeUnidadeId && a.equipeUnidadeId === b.equipeUnidadeId) {
          reasons.push(`mesma equipe (${a.equipeNome || 'Equipe'})`);
        }
        const overlappingMembers = a.membros.filter(ma =>
          b.membros.some(mb => mb.userId === ma.userId)
        );
        if (overlappingMembers.length > 0) {
          const names = overlappingMembers.slice(0, 3).map(m => m.name).join(', ');
          reasons.push(
            `${overlappingMembers.length} policial(is) em comum (${names}${
              overlappingMembers.length > 3 ? '...' : ''
            })`
          );
        }
        const overlappingVtrs = a.viaturas.filter(va =>
          b.viaturas.some(vb => vb.placa.toUpperCase() === va.placa.toUpperCase())
        );
        if (overlappingVtrs.length > 0) {
          reasons.push(
            `mesma viatura (${overlappingVtrs.map(v => v.placa).join(', ')})`
          );
        }

        if (reasons.length > 0) {
          alerts.push({
            key: `${a.alvoId}-${b.alvoId}-${a.unitId}`,
            alvoAIdx: a.alvoIdx,
            alvoBIdx: b.alvoIdx,
            unitName: a.unitName,
            distanciaKm: getDistanceBetweenAlvos(a.alvoId, b.alvoId),
            reasons
          });
        }
      }
    }
    return alerts;
  }, [drafts, pop.alvos, pop.distanciasEntreAlvos]);

  // Verifica se a mesma unidade está em 2+ endereços diferentes (aviso informativo de orientação)
  const distinctAlvosCountForUnit = useMemo(() => {
    const set = new Set(drafts.map(d => d.alvoId));
    return set.size;
  }, [drafts]);

  const handleSave = async () => {
    setErrorMsg(null);

    // Fallback: POP de Apoio sem slots pré-alocados por alvo (designa equipe da unidade + viatura + data/hora de saída)
    if (drafts.length === 0) {
      if (fallbackMembers.length === 0) {
        setErrorMsg('Selecione ao menos um policial para compor a equipe da unidade.');
        return;
      }
      setSaving(true);
      try {
        const res = await storage.designatePopUnitTeams(pop.id, [], {
          dataSaidaUnidade: dataSaidaUnidade || undefined,
          horaSaidaUnidade: horaSaidaUnidade || undefined,
          equipesUnidade: [
            {
              id: pop.equipesUnidade?.[0]?.id || `eq-unit-${Date.now()}`,
              nome: fallbackTeamName.trim() || fallbackOwnerUnitName,
              membros: fallbackMembers
            }
          ],
          viaturas: fallbackViaturas
        });
        if (!res.success || !res.data) {
          setErrorMsg(res.error || 'Não foi possível salvar a designação da equipe.');
          return;
        }
        onSaved(res.data);
      } finally {
        setSaving(false);
      }
      return;
    }

    // Valida quantidade de policiais exigida em cada slot
    for (const d of drafts) {
      if (d.quantidadePoliciais > 0 && d.membros.length !== d.quantidadePoliciais) {
        setErrorMsg(
          `Alvo #${d.alvoIdx + 1} (${formatCoeLabelForReports(d.unitName)}): é obrigatório selecionar exatamente ${d.quantidadePoliciais} policial(is) (selecionados: ${d.membros.length}).`
        );
        return;
      }
      if (d.membros.length === 0) {
        setErrorMsg(
          `Alvo #${d.alvoIdx + 1} (${formatCoeLabelForReports(d.unitName)}): selecione ao menos um policial na equipe.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const res = await storage.designatePopUnitTeams(
        pop.id,
        drafts.map(d => ({
          alvoId: d.alvoId,
          equipeId: d.equipeId,
          equipeUnidadeId: d.equipeUnidadeId,
          equipeNome: d.equipeNome || d.unitName,
          membros: d.membros,
          viaturas: d.viaturas,
          dataSaidaUnidade: dataSaidaUnidade || undefined,
          horaSaidaUnidade: horaSaidaUnidade || undefined
        })),
        {
          dataSaidaUnidade: dataSaidaUnidade || undefined,
          horaSaidaUnidade: horaSaidaUnidade || undefined
        }
      );
      if (!res.success || !res.data) {
        setErrorMsg(res.error || 'Não foi possível salvar a designação.');
        return;
      }
      onSaved(res.data);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl text-xs">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-cyan-500 text-slate-950 font-black uppercase text-[10px]">
                Designar Equipe e Viatura
              </span>
              {pop.popReferenciaCodigo && (
                <span className="font-mono text-xs font-bold text-amber-300">
                  Ref.: {pop.popReferenciaCodigo}
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-bold text-[10px]">
                {distinctAlvosCountForUnit} endereço(s) destinado(s)
              </span>
            </div>
            <h3 className="text-base font-extrabold text-slate-100">
              {pop.tituloPop || 'POP de Apoio — Designação de Equipe e Viatura'}
            </h3>
            <p className="text-slate-400">
              Briefing: <strong className="text-slate-200">{pop.dataBriefing || '-'} às {pop.horaBriefing || '-'}</strong>
              {pop.enderecoBriefing || pop.cidadeBriefing ? (
                <> • Local: <strong className="text-slate-200">{pop.enderecoBriefing || `${pop.cidadeBriefing}/${pop.estadoBriefing || 'MG'}`}</strong></>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Banner de Sigilo antes de Briefing + 30 min */}
        {pop.alvosSigilosos && (
          <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3.5 flex items-start gap-2.5 text-amber-200">
            <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-extrabold text-amber-300">
                Sigilo Operacional Ativo — Dados dos Alvos Protegidos
              </div>
              <p className="text-[11px] leading-relaxed">
                Endereço, cidade, nomes, CPF e fotos dos alvos ficam restritos à unidade gerenciadora até <strong>30 minutos após o horário do briefing</strong>{' '}
                ({pop.desbloqueioSigiloEm || 'horário do briefing + 30 min'}). Até lá, são exibidos apenas a quantidade de endereços, quantidade de alvos por endereço e suas periculosidades.
              </p>
            </div>
          </div>
        )}

        {/* Orientação para múltiplos endereços */}
        {distinctAlvosCountForUnit > 1 && (
          <div className="bg-sky-950/40 border border-sky-500/30 rounded-xl p-3 flex items-start gap-2 text-sky-200 text-[11px]">
            <MapPin className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>
              Sua unidade possui <strong>{distinctAlvosCountForUnit} endereços diferentes</strong> atribuídos nesta operação. Recomenda-se designar <strong>uma ou mais equipes distintas por endereço</strong>.
            </span>
          </div>
        )}

        {/* ALERTA CRÍTICO: mesma equipe/policial/viatura em 2+ endereços diferentes com distância */}
        {multiAddressAlerts.length > 0 && (
          <div className="bg-red-950/60 border-2 border-red-500/60 rounded-xl p-4 space-y-2 text-red-100">
            <div className="flex items-center gap-2 font-black text-red-300 text-xs uppercase">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>Alerta: Mesma Equipe / Policial / Viatura em Endereços Diferentes</span>
            </div>
            <p className="text-[11px] text-red-200">
              Para múltiplos endereços de alvo, recomenda-se preferencialmente designar <strong>uma equipe distinta (ou mais) para cada endereço</strong>. Verifique o deslocamento abaixo antes de confirmar:
            </p>
            <ul className="space-y-1.5 text-[11px]">
              {multiAddressAlerts.map(al => (
                <li
                  key={al.key}
                  className="bg-red-950/80 border border-red-500/40 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    <strong>Alvo #{al.alvoAIdx + 1}</strong> e <strong>Alvo #{al.alvoBIdx + 1}</strong> ({formatCoeLabelForReports(al.unitName)}):{' '}
                    {al.reasons.join(' • ')}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 font-mono font-extrabold">
                    {al.distanciaKm != null
                      ? `Distância entre os alvos: ${al.distanciaKm.toFixed(1).replace('.', ',')} km`
                      : 'Distância entre os alvos indisponível (sem coordenadas)'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-950/60 border border-red-500/50 rounded-xl p-3 text-red-200 font-semibold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Aviso pós-designação */}
        {pop.supportTeamAlreadyDesignated && (
          <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-3 flex items-center gap-2 text-emerald-200 text-[11px]">
            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              <strong>Equipe já designada:</strong> a partir da designação da equipe, somente os integrantes da equipe designada e gestores autorizados podem visualizar e movimentar este POP de Apoio.
            </span>
          </div>
        )}

        {/* Data e Hora de Saída da Unidade */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5 mb-1">
              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
              <span>Data de Saída da Unidade</span>
            </label>
            <input
              type="date"
              value={dataSaidaUnidade}
              onChange={e => setDataSaidaUnidade(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5 mb-1">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Horário de Saída da Unidade</span>
            </label>
            <input
              type="time"
              value={horaSaidaUnidade}
              onChange={e => setHoraSaidaUnidade(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono tabular-nums"
            />
          </div>
        </div>

        {drafts.length === 0 ? (
          (() => {
            const unitEquipes = allEquipesCatalog.filter(
              e => !fallbackOwnerUnitId || e.unitId === fallbackOwnerUnitId
            );
            const unitViaturas = allViaturasCatalog.filter(
              v => !fallbackOwnerUnitId || v.unitId === fallbackOwnerUnitId
            );
            const selectedIds = new Set(fallbackMembers.map(m => m.userId));
            const q = fallbackMemberSearch.trim().toLowerCase();
            const availableUnitUsers = allUsers
              .filter(u => !fallbackOwnerUnitId || u.unitId === fallbackOwnerUnitId)
              .filter(u => !selectedIds.has(u.id))
              .filter(u =>
                !q
                  ? true
                  : `${u.name || ''} ${u.masp || ''} ${u.cargo || ''}`.toLowerCase().includes(q)
              )
              .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));

            return (
              <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <div className="font-extrabold text-cyan-300">
                      Designação da Equipe e Viatura — {formatCoeLabelForReports(fallbackOwnerUnitName)}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Após salvar a equipe designada, apenas os integrantes da equipe e gestores autorizados poderão movimentar este POP de Apoio.
                    </p>
                  </div>
                </div>

                {unitEquipes.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 font-semibold mb-1">
                        Importar Equipe Cadastrada da Unidade (opcional)
                      </label>
                      <select
                        value=""
                        onChange={e => {
                          const eq = unitEquipes.find(x => x.id === e.target.value);
                          if (!eq) return;
                          setFallbackTeamName(eq.nome || fallbackOwnerUnitName);
                          setFallbackMembers(
                            (eq.membros || []).map(m => {
                              const u = allUsers.find(x => x.id === m.userId);
                              return {
                                userId: m.userId,
                                name: u?.name || m.name || '',
                                masp: u?.masp || m.masp || '',
                                cargo: u?.cargo || m.cargo || ''
                              };
                            })
                          );
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                      >
                        <option value="">Selecionar equipe cadastrada...</option>
                        {unitEquipes.map(eq => (
                          <option key={eq.id} value={eq.id}>
                            {eq.nome} ({(eq.membros || []).length} integrantes)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 font-semibold mb-1">
                        Nome / Identificação da Equipe
                      </label>
                      <input
                        type="text"
                        value={fallbackTeamName}
                        onChange={e => setFallbackTeamName(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                      />
                    </div>
                  </div>
                )}

                {/* Viaturas */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                      <Car className="w-3.5 h-3.5" />
                      <span>Viaturas da Unidade ({fallbackViaturas.length})</span>
                    </span>
                    <select
                      value=""
                      onChange={e => {
                        const vtr = unitViaturas.find(v => v.id === e.target.value);
                        if (!vtr) return;
                        if (fallbackViaturas.some(x => x.placa.toUpperCase() === vtr.placa.toUpperCase())) return;
                        setFallbackViaturas(prev => [
                          ...prev,
                          { id: vtr.id, placa: vtr.placa, descricao: vtr.descricao || '' }
                        ]);
                      }}
                      className="bg-slate-900 border border-cyan-500/40 rounded-lg px-2.5 py-1 text-slate-100 font-semibold"
                    >
                      <option value="">+ Adicionar viatura da unidade...</option>
                      {unitViaturas.map(v => (
                        <option key={v.id} value={v.id}>
                          {v.placa} {v.descricao ? `— ${v.descricao}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  {fallbackViaturas.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {fallbackViaturas.map(v => (
                        <span
                          key={v.placa}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-bold"
                        >
                          <Car className="w-3 h-3" />
                          <span>
                            {v.placa}
                            {v.descricao ? ` (${v.descricao})` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFallbackViaturas(prev => prev.filter(x => x.placa !== v.placa))
                            }
                            className="text-red-300 hover:text-red-200"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Policiais da Unidade */}
                <div className="space-y-2 bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3">
                  <div className="font-bold text-emerald-300 inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>Integrantes da Equipe ({fallbackMembers.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={fallbackMemberSearch}
                      onChange={e => setFallbackMemberSearch(e.target.value)}
                      placeholder="Filtrar policial da unidade por nome, MASP ou cargo..."
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                    <select
                      value=""
                      onChange={e => {
                        const u = availableUnitUsers.find(x => x.id === e.target.value);
                        if (!u) return;
                        setFallbackMembers(prev => [
                          ...prev,
                          {
                            userId: u.id,
                            name: u.name,
                            masp: u.masp || '',
                            cargo: u.cargo || ''
                          }
                        ]);
                      }}
                      className="bg-slate-950 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold"
                    >
                      <option value="">
                        + Adicionar policial ({availableUnitUsers.length} disponíveis)...
                      </option>
                      {availableUnitUsers.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                          {u.masp ? ` (MASP ${u.masp})` : ''}
                          {u.cargo ? ` • ${u.cargo}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  {fallbackMembers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {fallbackMembers.map(m => (
                        <span
                          key={m.userId}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-semibold"
                        >
                          <span>
                            {m.name}
                            {m.masp ? ` (${m.masp})` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFallbackMembers(prev => prev.filter(x => x.userId !== m.userId))
                            }
                            className="text-red-300 hover:text-red-200"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          <div className="space-y-4">
            {drafts.map(draft => {
              const key = slotKey(draft);
              const alvo = (pop.alvos || []).find(a => a.id === draft.alvoId);
              const slotUnitEquipes = allEquipesCatalog.filter(e => !draft.unitId || e.unitId === draft.unitId);
              const slotUnitViaturas = allViaturasCatalog.filter(v => !draft.unitId || v.unitId === draft.unitId);
              const includeOtherUnits = Boolean(includeOtherUnitsMap[key]);
              const slotCandidateUsers = (includeOtherUnits
                ? allUsers
                : allUsers.filter(u => !draft.unitId || u.unitId === draft.unitId)
              )
                .slice()
                .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));

              const q = (memberSearch[key] || '').trim().toLowerCase();
              const selectedIds = new Set(draft.membros.map(m => m.userId));
              const availableUsers = slotCandidateUsers.filter(u => {
                if (selectedIds.has(u.id)) return false;
                if (!q) return true;
                const uLabel = unitLabelById.get(u.unitId) || '';
                return `${u.name || ''} ${u.masp || ''} ${u.cargo || ''} ${uLabel}`.toLowerCase().includes(q);
              });

              const qtdExigida = draft.quantidadePoliciais;
              const qtyOk = qtdExigida === 0 ? draft.membros.length > 0 : draft.membros.length === qtdExigida;
              const qtdAlvosEnd =
                alvo?.quantidadeAlvosNoEndereco || Math.max(1, (alvo?.pessoas || []).length);
              const riscos: PopAlvoGrauRisco[] =
                (alvo?.periculosidades && alvo.periculosidades.length > 0
                  ? alvo.periculosidades
                  : (alvo?.pessoas || []).map(p => p.grauRisco || 'MEDIO')) || ['MEDIO'];

              return (
                <div
                  key={key}
                  className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  {/* Cabeçalho do Alvo */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-black text-rose-300">
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>
                            Endereço Alvo #{draft.alvoIdx + 1}
                            {draft.extraAddrLabel
                              ? ` · ${draft.extraAddrLabel}`
                              : alvo?.sigiloso
                              ? ' (Sigiloso)'
                              : `: ${alvo?.endereco || '-'}`}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-bold text-[10px]">
                          Unidade: {formatCoeLabelForReports(draft.unitName)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                        <span>
                          <strong>Qtd. alvos neste endereço:</strong> {qtdAlvosEnd}
                        </span>
                        <span className="text-slate-600">•</span>
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <strong>Periculosidade(s):</strong>
                          {riscos.map((r, rIdx) => {
                            const meta = RISCO_LABELS[r] || RISCO_LABELS.MEDIO;
                            return (
                              <span
                                key={`${key}-r-${rIdx}`}
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold uppercase ${meta.cls}`}
                              >
                                {meta.label}
                              </span>
                            );
                          })}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg border font-extrabold text-[11px] ${
                        qtyOk
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {qtdExigida > 0
                        ? `Policiais: ${draft.membros.length} / ${qtdExigida} exigido(s)`
                        : `Policiais selecionados: ${draft.membros.length}`}
                    </span>
                  </div>

                  {/* Seleção rápida de Equipe Cadastrada da Unidade */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Equipe Cadastrada da Unidade (opcional — preenche integrantes)
                      </label>
                      <select
                        value={draft.equipeUnidadeId}
                        onChange={e => {
                          const found = slotUnitEquipes.find(x => x.id === e.target.value);
                          updateDraft(key, cur => ({
                            ...cur,
                            equipeUnidadeId: found?.id || '',
                            equipeNome: found?.nome || cur.unitName,
                            membros: found
                              ? (found.membros || []).map(m => ({
                                  userId: m.userId,
                                  name: m.userName,
                                  masp: m.userMasp,
                                  cargo: m.userCargo
                                }))
                              : cur.membros
                          }));
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                      >
                        <option value="">Selecionar equipe pronta ou montar abaixo...</option>
                        {slotUnitEquipes.map(ue => (
                          <option key={ue.id} value={ue.id}>
                            {ue.nome} ({ue.membros?.length || 0} integrante(s)
                            {ue.chefeEquipeNome ? ` • Chefe: ${ue.chefeEquipeNome}` : ''})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Identificação da Equipe (ex.: Equipe Alpha)
                      </label>
                      <input
                        type="text"
                        value={draft.equipeNome}
                        onChange={e => updateDraft(key, cur => ({ ...cur, equipeNome: e.target.value }))}
                        placeholder="Ex.: Equipe 01 / Alpha"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Viaturas da Unidade */}
                  <div className="space-y-2 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                        <Car className="w-3.5 h-3.5" />
                        <span>Viatura(s) Designada(s) ({draft.viaturas.length})</span>
                      </span>
                      <select
                        value=""
                        onChange={e => {
                          const vtr = slotUnitViaturas.find(v => v.id === e.target.value);
                          if (!vtr) return;
                          updateDraft(key, cur => {
                            if (cur.viaturas.some(x => x.placa.toUpperCase() === vtr.placa.toUpperCase())) {
                              return cur;
                            }
                            return {
                              ...cur,
                              viaturas: [
                                ...cur.viaturas,
                                { id: vtr.id, placa: vtr.placa, descricao: vtr.descricao || '' }
                              ]
                            };
                          });
                        }}
                        className="bg-slate-950 border border-cyan-500/40 rounded-lg px-2.5 py-1 text-slate-100 font-semibold"
                      >
                        <option value="">+ Adicionar viatura da unidade...</option>
                        {slotUnitViaturas.map(v => (
                          <option key={v.id} value={v.id}>
                            {v.placa} {v.descricao ? `— ${v.descricao}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {draft.viaturas.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {draft.viaturas.map(v => (
                          <span
                            key={`${key}-v-${v.placa}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-bold"
                          >
                            <Car className="w-3 h-3" />
                            <span>
                              {v.placa}
                              {v.descricao ? ` (${v.descricao})` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(key, cur => ({
                                  ...cur,
                                  viaturas: cur.viaturas.filter(x => x.placa !== v.placa)
                                }))
                              }
                              className="text-red-300 hover:text-red-200"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Seleção Individual de Policiais da Unidade */}
                  <div className="space-y-2 bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300 inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          Integrantes da Equipe ({draft.membros.length}
                          {qtdExigida > 0 ? ` / ${qtdExigida}` : ''})
                        </span>
                      </span>
                      {qtdExigida > 0 && draft.membros.length !== qtdExigida && (
                        <span className="text-[10px] font-bold text-amber-300">
                          {draft.membros.length < qtdExigida
                            ? `Faltam ${qtdExigida - draft.membros.length} policial(is)`
                            : `Remova ${draft.membros.length - qtdExigida} policial(is)`}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        {userHasMultiUnitAccess
                          ? 'Você pode selecionar uma equipe cadastrada acima e remover ou acrescentar policiais livremente (inclusive de outras equipes/unidades).'
                          : 'Selecione uma equipe cadastrada acima ou acrescente policiais da sua unidade.'}
                      </span>
                      {userHasMultiUnitAccess && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-cyan-300 font-semibold select-none">
                          <input
                            type="checkbox"
                            checked={includeOtherUnits}
                            onChange={e =>
                              setIncludeOtherUnitsMap(prev => ({ ...prev, [key]: e.target.checked }))
                            }
                            className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                          />
                          <span>Incluir policiais de outras equipes/unidades</span>
                        </label>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={memberSearch[key] || ''}
                        onChange={e =>
                          setMemberSearch(prev => ({ ...prev, [key]: e.target.value }))
                        }
                        placeholder={
                          includeOtherUnits
                            ? 'Filtrar policial por nome, MASP, cargo ou unidade...'
                            : 'Filtrar policial da unidade por nome, MASP ou cargo...'
                        }
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                      />
                      <select
                        value=""
                        disabled={qtdExigida > 0 && draft.membros.length >= qtdExigida}
                        onChange={e => {
                          const u = slotCandidateUsers.find(x => x.id === e.target.value);
                          if (!u) return;
                          updateDraft(key, cur => ({
                            ...cur,
                            membros: [
                              ...cur.membros,
                              {
                                userId: u.id,
                                name: u.name,
                                masp: u.masp || '',
                                cargo: u.cargo || ''
                              }
                            ]
                          }));
                        }}
                        className="bg-slate-950 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold disabled:opacity-50"
                      >
                        <option value="">
                          {qtdExigida > 0 && draft.membros.length >= qtdExigida
                            ? `Limite atingido (${qtdExigida}/${qtdExigida})`
                            : `+ Adicionar policial (${availableUsers.length} disponíveis)...`}
                        </option>
                        {availableUsers.map(u => {
                          const otherUnitTag =
                            includeOtherUnits && u.unitId !== draft.unitId
                              ? ` [${unitLabelById.get(u.unitId) || 'Outra unidade'}]`
                              : '';
                          return (
                            <option key={u.id} value={u.id}>
                              {u.name}
                              {u.masp ? ` (MASP ${u.masp})` : ''}
                              {u.cargo ? ` • ${u.cargo}` : ''}
                              {otherUnitTag}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {draft.membros.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {draft.membros.map(m => (
                          <span
                            key={`${key}-m-${m.userId}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-semibold"
                          >
                            <span>
                              {m.name}
                              {m.masp ? ` (${m.masp})` : ''}
                              {m.cargo ? ` • ${m.cargo}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(key, cur => ({
                                  ...cur,
                                  membros: cur.membros.filter(x => x.userId !== m.userId)
                                }))
                              }
                              className="text-red-300 hover:text-red-200"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || (drafts.length === 0 && fallbackMembers.length === 0)}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold inline-flex items-center gap-1.5 shadow"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>Salvar Equipe e Viatura</span>
          </button>
        </div>
      </div>
    </div>
  );
};
