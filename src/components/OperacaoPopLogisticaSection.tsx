import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  Unit,
  PopOperacional,
  PopLocalEncerramento,
  PopLocalEncerramentoTipo,
  POP_LOCAL_ENCERRAMENTO_TIPOS,
  OperacaoDistanciaTrecho,
  formatCoeLabelForReports
} from '../types';
import { storage } from '../services/storage';
import { PopMapPickerModal } from './PopMapPickerModal';
import {
  Link2,
  X,
  Search,
  Loader2,
  Phone,
  Flag,
  Route,
  Clock,
  MapPin,
  Map as MapIcon,
  Calendar,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Crosshair,
  RefreshCw,
  Hotel,
  Lock,
  Unlock,
  Plus,
  FileText
} from 'lucide-react';

export interface OperacaoPopLogisticaSectionProps {
  currentUser: User;
  activeUnit?: Unit | null;
  linkedPop: PopOperacional | null;
  onSelectPop: (pop: PopOperacional) => void;
  onUnlinkPop: () => void;
  showSaidaBaseInputs?: boolean;
  dataSaidaBase: string;
  horaSaidaBase: string;
  onChangeSaidaBase?: (data: string, hora: string) => void;
  dataTerminoOperacao: string;
  horaTerminoOperacao: string;
  onChangeTermino: (data: string, hora: string) => void;
  dataRetornoBase: string;
  horaRetornoBase: string;
  onChangeRetorno: (data: string, hora: string) => void;
  localEncerramento: PopLocalEncerramento | null;
  onChangeLocalEncerramento: (loc: PopLocalEncerramento | null) => void;
  localEncerramentoNaoListado?: boolean;
  localEncerramentoMotivoOutro?: string;
  onChangeLocalEncerramentoOutro?: (naoListado: boolean, motivo: string) => void;
  localEncerramentoReds?: string[];
  onChangeLocalEncerramentoReds?: (reds: string[]) => void;
  horariosDiferentesPop?: boolean;
  motivoAlteracaoHorariosPop?: string;
  onChangeHorariosDiferentesPop?: (diferente: boolean, motivo: string) => void;
  distanciaPercorridaKm: number | null;
  distanciaSugeridaKm: number | null;
  distanciaDetalhes: OperacaoDistanciaTrecho[];
  onChangeDistancia: (
    percorridaKm: number | null,
    sugeridaKm: number | null,
    detalhes: OperacaoDistanciaTrecho[]
  ) => void;
  onChangeTempo?: (tempoMin: number | null, horasDisponiveis: number | null) => void;
  beforeEncerramentoSlot?: React.ReactNode;
}

const formatDateBr = (iso?: string | null): string => {
  if (!iso) return '-';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const straight = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(straight * 1.25 * 10) / 10;
};

export const computeTravelMinutes = (
  dataSaida?: string,
  horaSaida?: string,
  dataRetorno?: string,
  horaRetorno?: string
): { minutes: number; hours: number; label: string } | null => {
  const ds = String(dataSaida || '').trim();
  const hs = String(horaSaida || '').trim();
  const dr = String(dataRetorno || '').trim();
  const hr = String(horaRetorno || '').trim();
  if (!ds || !hs || !dr || !hr) return null;
  const start = new Date(`${ds}T${hs.length === 5 ? `${hs}:00` : hs}`);
  const end = new Date(`${dr}T${hr.length === 5 ? `${hr}:00` : hr}`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;
  const diffMin = Math.round((end.getTime() - start.getTime()) / 60000);
  if (diffMin < 0) return null;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  const hours = Math.round((diffMin / 60) * 100) / 100;
  return {
    minutes: diffMin,
    hours,
    label: `${h}h ${String(m).padStart(2, '0')}min (${hours.toFixed(2).replace('.', ',')} h)`
  };
};

interface Waypoint {
  label: string;
  lat: number;
  lng: number;
}

export const OperacaoPopLogisticaSection: React.FC<OperacaoPopLogisticaSectionProps> = ({
  currentUser,
  activeUnit,
  linkedPop,
  onSelectPop,
  onUnlinkPop,
  showSaidaBaseInputs = false,
  dataSaidaBase,
  horaSaidaBase,
  onChangeSaidaBase,
  dataTerminoOperacao,
  horaTerminoOperacao,
  onChangeTermino,
  dataRetornoBase,
  horaRetornoBase,
  onChangeRetorno,
  localEncerramento,
  onChangeLocalEncerramento,
  localEncerramentoNaoListado = false,
  localEncerramentoMotivoOutro = '',
  onChangeLocalEncerramentoOutro,
  localEncerramentoReds = [],
  onChangeLocalEncerramentoReds,
  horariosDiferentesPop = false,
  motivoAlteracaoHorariosPop = '',
  onChangeHorariosDiferentesPop,
  distanciaPercorridaKm,
  distanciaSugeridaKm,
  distanciaDetalhes,
  onChangeDistancia,
  onChangeTempo,
  beforeEncerramentoSlot
}) => {
  const [showPopModal, setShowPopModal] = useState(false);
  const [loadingPops, setLoadingPops] = useState(false);
  const [openCitedPops, setOpenCitedPops] = useState<PopOperacional[]>([]);
  const [popSearchError, setPopSearchError] = useState<string | null>(null);
  const [popFilterText, setPopFilterText] = useState('');

  // Custom closing location & map picker
  const [customEncNome, setCustomEncNome] = useState('');
  const [customEncTipo, setCustomEncTipo] = useState<PopLocalEncerramentoTipo>('Todos');
  const [customEncEndereco, setCustomEncEndereco] = useState('');
  const [customEncLat, setCustomEncLat] = useState<number | null>(null);
  const [customEncLng, setCustomEncLng] = useState<number | null>(null);
  const [geocodingCustomEnc, setGeocodingCustomEnc] = useState(false);
  const [showEncMapPicker, setShowEncMapPicker] = useState(false);
  const [newEncReds, setNewEncReds] = useState('');
  const [encRedsError, setEncRedsError] = useState<string | null>(null);

  const handleAddEncReds = () => {
    const clean = newEncReds.replace(/[^0-9-]/g, '').slice(0, 25);
    if (!clean) {
      setEncRedsError('Informe um número de REDS válido.');
      return;
    }
    const current = Array.isArray(localEncerramentoReds) ? localEncerramentoReds : [];
    if (current.includes(clean)) {
      setEncRedsError('Este REDS já foi adicionado.');
      return;
    }
    if (current.length >= 50) {
      setEncRedsError('Limite máximo de 50 REDS por operação.');
      return;
    }
    onChangeLocalEncerramentoReds?.([...current, clean]);
    setNewEncReds('');
    setEncRedsError(null);
  };

  const handleRemoveEncReds = (redsToRemove: string) => {
    const current = Array.isArray(localEncerramentoReds) ? localEncerramentoReds : [];
    onChangeLocalEncerramentoReds?.(current.filter(r => r !== redsToRemove));
    setEncRedsError(null);
  };

  // Route calculation choices (hotel & target from POP)
  const [selectedHotelId, setSelectedHotelId] = useState<string>('');
  const [selectedAlvoId, setSelectedAlvoId] = useState<string>('ALL');
  const [baseCoordsOverride, setBaseCoordsOverride] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [geocodingBase, setGeocodingBase] = useState(false);
  const [calculatingRoute, setCalculatingRoute] = useState(false);

  const effectiveRole = currentUser.activeRole || currentUser.role;

  // Sincroniza hotel padrão quando vincula um POP
  useEffect(() => {
    if (linkedPop?.hospedagens && linkedPop.hospedagens.length > 0) {
      const firstWithCoord = linkedPop.hospedagens.find(h => h.lat != null && h.lng != null);
      setSelectedHotelId(firstWithCoord?.id || '');
    } else {
      setSelectedHotelId('');
    }
    setSelectedAlvoId('ALL');
  }, [linkedPop?.id]);

  // Calcula tempo integral automaticamente
  const travelInfo = useMemo(
    () => computeTravelMinutes(dataSaidaBase, horaSaidaBase, dataRetornoBase, horaRetornoBase),
    [dataSaidaBase, horaSaidaBase, dataRetornoBase, horaRetornoBase]
  );

  useEffect(() => {
    if (onChangeTempo) {
      onChangeTempo(travelInfo?.minutes ?? null, travelInfo?.hours ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travelInfo?.minutes, travelInfo?.hours]);

  const effectiveBaseCoords = useMemo(() => {
    if (baseCoordsOverride) return baseCoordsOverride;
    if (activeUnit?.lat != null && activeUnit?.lng != null) {
      return { lat: Number(activeUnit.lat), lng: Number(activeUnit.lng) };
    }
    return null;
  }, [activeUnit?.lat, activeUnit?.lng, baseCoordsOverride]);

  const openPopPicker = async () => {
    setShowPopModal(true);
    setLoadingPops(true);
    setPopSearchError(null);
    try {
      const res = await storage.listMyOpenCitedPops({
        userId: currentUser.id,
        unitId: activeUnit?.id || currentUser.unitId,
        departmentId: activeUnit?.departmentId || currentUser.departmentId,
        role: effectiveRole
      });
      if (!res.success) {
        setPopSearchError(res.error || 'Erro ao buscar POPs em aberto.');
        setOpenCitedPops([]);
      } else {
        setOpenCitedPops(res.data || []);
      }
    } finally {
      setLoadingPops(false);
    }
  };

  const filteredModalPops = useMemo(() => {
    const q = popFilterText.trim().toLowerCase();
    if (!q) return openCitedPops;
    return openCitedPops.filter(p => {
      const hay = `${p.codigoUnico || ''} ${p.popReferenciaCodigo || ''} ${p.tituloPop || ''} ${
        p.unidadeCriadoraNome || ''
      } ${(p.cidadesOperacao || []).map(c => c.municipio).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [openCitedPops, popFilterText]);

  const handleGeocodeBaseAddress = async () => {
    if (!activeUnit?.endereco) return;
    setGeocodingBase(true);
    try {
      const res = await storage.geocodeAddressForPop(activeUnit.endereco, {
        cidade: activeUnit.city || '',
        uf: activeUnit.state || 'MG',
        limit: 1
      });
      if (res.success && res.lat != null && res.lng != null) {
        setBaseCoordsOverride({ lat: res.lat, lng: res.lng });
      }
    } finally {
      setGeocodingBase(false);
    }
  };

  // Constrói cadeia de pontos na ordem exata:
  // Base -> Hotel (se houver) -> Briefing (se houver) -> Alvo(s) (se houver) -> Delegacia/Encerramento (se houver) -> Base
  const buildWaypoints = (): Waypoint[] => {
    const pts: Waypoint[] = [];
    if (effectiveBaseCoords) {
      pts.push({
        label: `Base (${activeUnit?.sigla || activeUnit?.name || 'Unidade'})`,
        lat: effectiveBaseCoords.lat,
        lng: effectiveBaseCoords.lng
      });
    }
    if (selectedHotelId && linkedPop?.hospedagens) {
      const hotel = linkedPop.hospedagens.find(h => h.id === selectedHotelId);
      if (hotel && hotel.lat != null && hotel.lng != null) {
        pts.push({
          label: `Hotel (${hotel.nome})`,
          lat: Number(hotel.lat),
          lng: Number(hotel.lng)
        });
      }
    }
    if (linkedPop?.briefingLat != null && linkedPop?.briefingLng != null) {
      pts.push({
        label: `Briefing (${linkedPop.cidadeBriefing || 'Local do Briefing'})`,
        lat: Number(linkedPop.briefingLat),
        lng: Number(linkedPop.briefingLng)
      });
    }
    if (linkedPop?.alvos && linkedPop.alvos.length > 0) {
      const validAlvos = linkedPop.alvos.filter(a => a.lat != null && a.lng != null);
      const chosenAlvos =
        selectedAlvoId === 'ALL'
          ? validAlvos
          : validAlvos.filter(a => a.id === selectedAlvoId);
      chosenAlvos.forEach((a, idx) => {
        pts.push({
          label: `Alvo #${idx + 1} (${a.cidade || a.endereco.slice(0, 28)})`,
          lat: Number(a.lat),
          lng: Number(a.lng)
        });
      });
    }
    if (localEncerramento && localEncerramento.lat != null && localEncerramento.lng != null) {
      pts.push({
        label: `Encerramento (${localEncerramento.nome || localEncerramento.tipoDescricao})`,
        lat: Number(localEncerramento.lat),
        lng: Number(localEncerramento.lng)
      });
    }
    if (effectiveBaseCoords && pts.length >= 2) {
      pts.push({
        label: `Base (${activeUnit?.sigla || activeUnit?.name || 'Unidade'})`,
        lat: effectiveBaseCoords.lat,
        lng: effectiveBaseCoords.lng
      });
    }
    return pts;
  };

  const recalculateDistances = async (preferApi: boolean) => {
    const waypoints = buildWaypoints();
    if (waypoints.length < 2) {
      onChangeDistancia(distanciaPercorridaKm, null, []);
      return;
    }

    setCalculatingRoute(true);
    try {
      const trechos: OperacaoDistanciaTrecho[] = [];
      for (let i = 0; i < waypoints.length - 1; i++) {
        const a = waypoints[i];
        const b = waypoints[i + 1];
        let km = haversineKm(a.lat, a.lng, b.lat, b.lng);
        let source: 'routes' | 'estimate' = 'estimate';

        if (preferApi) {
          try {
            const res = await storage.computeRouteDistancesForPop({
              destination: { lat: b.lat, lng: b.lng },
              origins: [{ id: `leg-${i}`, lat: a.lat, lng: a.lng }]
            });
            if (res.success && res.results.length > 0 && res.results[0].distanciaKm >= 0) {
              km = res.results[0].distanciaKm;
              source = res.results[0].source === 'google' ? 'routes' : 'estimate';
            }
          } catch {
            // fallback silencioso para estimativa rodoviária
          }
        }

        trechos.push({
          origem: a.label,
          destino: b.label,
          distanciaKm: Math.round(km * 10) / 10,
          source
        });
      }

      const soma = Math.round(trechos.reduce((acc, t) => acc + t.distanciaKm, 0) * 10) / 10;
      const nextPercorrida =
        distanciaPercorridaKm == null || distanciaPercorridaKm === distanciaSugeridaKm
          ? soma
          : distanciaPercorridaKm;
      onChangeDistancia(nextPercorrida, soma, trechos);
    } finally {
      setCalculatingRoute(false);
    }
  };

  // Recalcula automaticamente via estimativa zero-custo quando pontos mudam
  useEffect(() => {
    const waypoints = buildWaypoints();
    if (waypoints.length >= 2) {
      const trechos: OperacaoDistanciaTrecho[] = [];
      for (let i = 0; i < waypoints.length - 1; i++) {
        const a = waypoints[i];
        const b = waypoints[i + 1];
        trechos.push({
          origem: a.label,
          destino: b.label,
          distanciaKm: haversineKm(a.lat, a.lng, b.lat, b.lng),
          source: 'estimate'
        });
      }
      const soma = Math.round(trechos.reduce((acc, t) => acc + t.distanciaKm, 0) * 10) / 10;
      const nextPercorrida =
        distanciaPercorridaKm == null || distanciaPercorridaKm === distanciaSugeridaKm
          ? soma
          : distanciaPercorridaKm;
      onChangeDistancia(nextPercorrida, soma, trechos);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectiveBaseCoords?.lat,
    effectiveBaseCoords?.lng,
    linkedPop?.id,
    selectedHotelId,
    selectedAlvoId,
    localEncerramento?.id,
    localEncerramento?.lat,
    localEncerramento?.lng
  ]);

  const handleGeocodeCustomEnc = async () => {
    const q = (customEncEndereco || customEncNome).trim();
    if (!q) return;
    setGeocodingCustomEnc(true);
    try {
      const res = await storage.geocodeAddressForPop(q, {
        cidade: linkedPop?.cidadesOperacao?.[0]?.municipio || activeUnit?.city || '',
        uf: linkedPop?.cidadesOperacao?.[0]?.uf || activeUnit?.state || 'MG',
        limit: 1
      });
      if (res.success && res.lat != null && res.lng != null) {
        const nextLoc: PopLocalEncerramento = {
          id: `custom-enc-${Date.now()}`,
          nome: customEncNome.trim() || 'Local de Encerramento',
          endereco: res.formattedAddress || customEncEndereco.trim(),
          lat: Number(res.lat.toFixed(6)),
          lng: Number(res.lng.toFixed(6)),
          tipoDescricao: customEncTipo
        };
        setCustomEncEndereco(nextLoc.endereco);
        setCustomEncLat(nextLoc.lat ?? null);
        setCustomEncLng(nextLoc.lng ?? null);
        onChangeLocalEncerramento(nextLoc);
      }
    } finally {
      setGeocodingCustomEnc(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. BOTÃO COMUNICAR COM POP + BANNER POP VINCULADO + CONTATO LOGÍSTICA */}
      <div className="bg-slate-900/90 border border-amber-500/40 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <Link2 className="w-4 h-4" />
              <span>Integração com POP (Planejamento Operacional)</span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Vincule um POP em aberto que faça referência à sua unidade ou em que você esteja citado para herdar automaticamente os dados da operação. Ao salvar, o POP da equipe será encerrado seguindo a hierarquia Apoio → Gerência.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openPopPicker}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow inline-flex items-center gap-1.5 transition"
            >
              <Link2 className="w-4 h-4" />
              <span>Comunicar com POP</span>
            </button>
            {linkedPop && (
              <button
                type="button"
                onClick={onUnlinkPop}
                className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-300 border border-slate-700 text-xs font-bold"
                title="Desvincular POP"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {linkedPop && (
          <div className="bg-slate-950/90 border border-emerald-500/30 rounded-xl p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                    linkedPop.tipoPop === 'GERENCIA'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  }`}
                >
                  {linkedPop.tipoPop === 'GERENCIA' ? 'POP de Gerência' : 'POP de Apoio'}
                </span>
                {(linkedPop.codigoUnico || linkedPop.popReferenciaCodigo) && (
                  <span className="font-mono font-black text-amber-300">
                    {linkedPop.codigoUnico || `Ref.: ${linkedPop.popReferenciaCodigo}`}
                  </span>
                )}
                <span className="text-slate-200 font-bold">
                  {linkedPop.tituloPop || 'Planejamento Operacional'}
                </span>
              </div>
              <span className="text-[11px] text-emerald-300 font-semibold">
                {linkedPop.tipoPop === 'GERENCIA' && (linkedPop.apoiosAbertosCount || 0) > 0
                  ? `Gerência: aguardará encerramento de ${linkedPop.apoiosAbertosCount} POP(s) de Apoio`
                  : 'POP será encerrado ao concluir esta operação'}
              </span>
            </div>

            {linkedPop.contatoLogistica &&
              (linkedPop.contatoLogistica.name || linkedPop.contatoLogistica.telefone) && (
                <div className="bg-sky-950/40 border border-sky-500/30 rounded-lg p-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px]">
                  <span className="font-extrabold uppercase text-sky-400 inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    Contato para Logística:
                  </span>
                  <span className="text-slate-200">
                    <strong>Cargo:</strong> {linkedPop.contatoLogistica.cargo || '-'}
                  </span>
                  <span className="text-slate-200">
                    <strong>Nome:</strong> {linkedPop.contatoLogistica.name || '-'}
                  </span>
                  <span className="text-sky-300 font-bold">
                    <strong>Telefone:</strong> {linkedPop.contatoLogistica.telefone || '-'}
                  </span>
                </div>
              )}

            {Array.isArray(linkedPop.contatosLogisticaApoio) && linkedPop.contatosLogisticaApoio.length > 0 && (
              <div className="bg-cyan-950/35 border border-cyan-500/30 rounded-lg p-2.5 space-y-1 text-[11px]">
                <div className="font-extrabold uppercase text-cyan-400">
                  Contatos de Logística / Apoio ({linkedPop.contatosLogisticaApoio.length})
                </div>
                {linkedPop.contatosLogisticaApoio.map(c => (
                  <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-slate-200">
                    <span className="font-bold text-cyan-300">
                      {c.funcao === 'LOGISTICA_DEPARTAMENTO'
                        ? 'Logística Dept.'
                        : c.funcao === 'LOGISTICA_UNIDADE'
                        ? 'Logística Unidade'
                        : c.funcao === 'LOGISTICA_ALVO'
                        ? 'Logística Alvo'
                        : 'Chefe de Equipe'}
                    </span>
                    <span>
                      <strong>{c.cargo ? `${c.cargo} ` : ''}{c.name}</strong>
                    </span>
                    {c.telefone && <span className="text-sky-300 font-mono">{c.telefone}</span>}
                    {c.unitName && <span className="text-slate-400">({formatCoeLabelForReports(c.unitName)})</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {beforeEncerramentoSlot}

      {/* 2. TÉRMINO DA OPERAÇÃO, RETORNO PARA A BASE E TEMPO INTEGRAL DISPONÍVEL */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-extrabold uppercase tracking-wider text-cyan-400 flex items-center gap-2">
            <Clock className="w-4 h-4" />
            <span>Encerramento, Retorno à Base e Tempo Disponível</span>
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            {linkedPop && onChangeHorariosDiferentesPop && (
              <button
                type="button"
                onClick={() =>
                  onChangeHorariosDiferentesPop(
                    !horariosDiferentesPop,
                    !horariosDiferentesPop ? motivoAlteracaoHorariosPop : ''
                  )
                }
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1.5 transition ${
                  horariosDiferentesPop
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                }`}
              >
                {horariosDiferentesPop ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>
                  {horariosDiferentesPop
                    ? 'Horários/datas do POP liberados para edição'
                    : 'Informar horários / datas diferentes do POP'}
                </span>
              </button>
            )}
            {travelInfo && (
              <div className="px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-extrabold tabular-nums">
                Tempo Integral na Operação: {travelInfo.label}
              </div>
            )}
          </div>
        </div>

        {linkedPop && onChangeHorariosDiferentesPop && (
          <div className="space-y-2">
            {!horariosDiferentesPop ? (
              <p className="text-[11px] text-amber-200/85 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  As datas e horários iniciais herdados do POP permanecem bloqueados por padrão. Clique em <strong>&ldquo;Informar horários / datas diferentes do POP&rdquo;</strong> caso precise alterá-los mediante justificativa.
                </span>
              </p>
            ) : (
              <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-amber-300">
                    Justificativa para horários / datas diferentes do POP *
                  </label>
                  <span className="text-[10px] font-mono tabular-nums text-amber-300/80">
                    {(motivoAlteracaoHorariosPop || '').length} / 300
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={motivoAlteracaoHorariosPop}
                  onChange={e =>
                    onChangeHorariosDiferentesPop(true, e.target.value.slice(0, 300))
                  }
                  placeholder="Explique o motivo da divergência entre os horários/datas realizados e os previstos no POP..."
                  className="w-full bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-2 text-slate-100 text-xs focus:outline-none focus:border-amber-400"
                />
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {showSaidaBaseInputs && onChangeSaidaBase && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Data Saída da Base {linkedPop && !horariosDiferentesPop ? '(POP)' : ''}
                </label>
                <input
                  type="date"
                  value={dataSaidaBase}
                  disabled={Boolean(linkedPop && !horariosDiferentesPop)}
                  onChange={e => onChangeSaidaBase(e.target.value, horaSaidaBase)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Hora Saída da Base {linkedPop && !horariosDiferentesPop ? '(POP)' : ''}
                </label>
                <input
                  type="time"
                  value={horaSaidaBase}
                  disabled={Boolean(linkedPop && !horariosDiferentesPop)}
                  onChange={e => onChangeSaidaBase(dataSaidaBase, e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              Data Término da Operação *
            </label>
            <input
              type="date"
              value={dataTerminoOperacao}
              onChange={e => onChangeTermino(e.target.value, horaTerminoOperacao)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              Hora Término da Operação *
            </label>
            <input
              type="time"
              value={horaTerminoOperacao}
              onChange={e => onChangeTermino(dataTerminoOperacao, e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              Data Retorno para a Base (Opcional)
            </label>
            <input
              type="date"
              value={dataRetornoBase}
              onChange={e => onChangeRetorno(e.target.value, horaRetornoBase)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              Hora Retorno para a Base (Opcional)
            </label>
            <input
              type="time"
              value={horaRetornoBase}
              onChange={e => onChangeRetorno(dataRetornoBase, e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Caso a equipe ainda não tenha chegado à base ao salvar a sinopse, deixe a Data/Hora de Retorno em branco e atualize em até <strong className="text-amber-300">96 horas</strong> no <strong className="text-slate-200">Histórico de Operações</strong>.
        </p>
      </div>

      {/* 3. LOCAL DE ENCERRAMENTO (DELEGACIA / CENTRAL) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
            <Flag className="w-4 h-4" />
            <span>Local de Encerramento da Equipe</span>
          </h4>
          {linkedPop && (
            <span className="text-[11px] text-slate-400 font-semibold">
              Lista vinculada ao POP (seleção restrita)
            </span>
          )}
        </div>

        {linkedPop ? (
          <div className="space-y-3">
            {linkedPop.locaisEncerramentoSigilosos &&
              (linkedPop.locaisEncerramento || []).length === 0 && (
                <div className="bg-amber-950/35 border border-amber-500/35 rounded-xl px-3 py-2 text-[11px] text-amber-200">
                  Os locais de encerramento previstos no POP são liberados automaticamente 30 minutos após o horário do briefing.
                </div>
              )}

            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                Selecione a unidade de encerramento prevista no POP
              </label>
              <select
                value={
                  localEncerramentoNaoListado
                    ? '__NAO_LISTADO__'
                    : localEncerramento?.id || ''
                }
                onChange={e => {
                  const val = e.target.value;
                  if (val === '__NAO_LISTADO__') {
                    onChangeLocalEncerramento(null);
                    onChangeLocalEncerramentoOutro?.(true, localEncerramentoMotivoOutro || '');
                    return;
                  }
                  onChangeLocalEncerramentoOutro?.(false, '');
                  if (!val) {
                    onChangeLocalEncerramento(null);
                    return;
                  }
                  const found = (linkedPop.locaisEncerramento || []).find(l => l.id === val) || null;
                  onChangeLocalEncerramento(found);
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-semibold focus:outline-none focus:border-emerald-500"
              >
                <option value="">-- Selecione um local de encerramento do POP --</option>
                {(linkedPop.locaisEncerramento || []).map(loc => (
                  <option key={loc.id} value={loc.id}>
                    {loc.nome || 'Local de Encerramento'} — [{loc.tipoDescricao}]
                    {loc.endereco ? ` • ${loc.endereco}` : ''}
                  </option>
                ))}
                <option value="__NAO_LISTADO__">
                  Não foi encerrado em nenhuma dessas unidades
                </option>
              </select>
            </div>

            {localEncerramentoNaoListado && (
              <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-amber-300">
                    Justificativa do encerramento em outra unidade *
                  </label>
                  <span className="text-[10px] font-mono tabular-nums text-amber-300/80">
                    {(localEncerramentoMotivoOutro || '').length} / 300
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={localEncerramentoMotivoOutro}
                  onChange={e =>
                    onChangeLocalEncerramentoOutro?.(true, e.target.value.slice(0, 300))
                  }
                  placeholder="Informe onde a ocorrência foi encerrada e o motivo de não utilizar os locais previstos no POP..."
                  className="w-full bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-2 text-slate-100 text-xs focus:outline-none focus:border-amber-400"
                />
              </div>
            )}

            {!localEncerramentoNaoListado && localEncerramento && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-3 py-2 text-[11px]">
                <div>
                  <strong className="text-emerald-300">Selecionado:</strong>{' '}
                  <span className="text-slate-100 font-bold">{localEncerramento.nome}</span>{' '}
                  <span className="text-emerald-300">({localEncerramento.tipoDescricao})</span>
                  {localEncerramento.endereco ? ` — ${localEncerramento.endereco}` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => onChangeLocalEncerramento(null)}
                  className="text-red-400 hover:underline font-bold"
                >
                  Limpar
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-2.5 bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">
                    Nome da Delegacia / Local de Encerramento
                  </label>
                  <input
                    type="text"
                    value={customEncNome}
                    onChange={e => {
                      const val = e.target.value;
                      setCustomEncNome(val);
                      if (val.trim() || customEncEndereco.trim()) {
                        onChangeLocalEncerramento({
                          id: localEncerramento?.id || 'custom-enc',
                          nome: val,
                          endereco: customEncEndereco,
                          lat: customEncLat,
                          lng: customEncLng,
                          tipoDescricao: customEncTipo
                        });
                      }
                    }}
                    placeholder="Ex.: DEPLAN / Central de Flagrantes"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">
                    Descrição do Encerramento
                  </label>
                  <select
                    value={customEncTipo}
                    onChange={e => {
                      const nextTipo = e.target.value as PopLocalEncerramentoTipo;
                      setCustomEncTipo(nextTipo);
                      if (customEncNome.trim() || customEncEndereco.trim()) {
                        onChangeLocalEncerramento({
                          id: localEncerramento?.id || 'custom-enc',
                          nome: customEncNome || 'Local de Encerramento',
                          endereco: customEncEndereco,
                          lat: customEncLat,
                          lng: customEncLng,
                          tipoDescricao: nextTipo
                        });
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-semibold"
                  >
                    {POP_LOCAL_ENCERRAMENTO_TIPOS.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={customEncEndereco}
                  onChange={e => setCustomEncEndereco(e.target.value)}
                  placeholder="Endereço completo da delegacia / local de encerramento"
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                />
                <button
                  type="button"
                  disabled={geocodingCustomEnc}
                  onClick={handleGeocodeCustomEnc}
                  className="px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 font-bold inline-flex items-center justify-center gap-1"
                >
                  {geocodingCustomEnc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Localizar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEncMapPicker(true)}
                  className="px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 font-bold inline-flex items-center justify-center gap-1"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>Mapa</span>
                </button>
              </div>
            </div>

            {localEncerramento && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-3 py-2 text-[11px]">
                <div>
                  <strong className="text-emerald-300">Selecionado:</strong>{' '}
                  <span className="text-slate-100 font-bold">{localEncerramento.nome}</span>{' '}
                  <span className="text-emerald-300">({localEncerramento.tipoDescricao})</span>
                  {localEncerramento.endereco ? ` — ${localEncerramento.endereco}` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => onChangeLocalEncerramento(null)}
                  className="text-red-400 hover:underline font-bold"
                >
                  Limpar
                </button>
              </div>
            )}
          </>
        )}

        <div className="border-t border-slate-800/80 pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              <span>REDS do Encerramento (permite vários)</span>
            </label>
            <span className="text-[10px] font-mono tabular-nums text-slate-400">
              {localEncerramentoReds.length} adicionado{localEncerramentoReds.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={25}
              value={newEncReds}
              onChange={e => {
                setNewEncReds(e.target.value.replace(/[^0-9-]/g, '').slice(0, 25));
                if (encRedsError) setEncRedsError(null);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddEncReds();
                }
              }}
              placeholder="Ex.: 2026-012345678-001"
              className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-mono text-xs focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={handleAddEncReds}
              className="px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar REDS</span>
            </button>
          </div>

          {encRedsError && (
            <p className="text-[11px] text-amber-300 font-semibold">{encRedsError}</p>
          )}

          {localEncerramentoReds.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {localEncerramentoReds.map(redsItem => (
                <span
                  key={redsItem}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 font-mono text-[11px] font-semibold"
                >
                  <span>{redsItem}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveEncReds(redsItem)}
                    title={`Remover REDS ${redsItem}`}
                    className="text-emerald-300/80 hover:text-red-400 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <p className="text-[10px] text-slate-500">
            Aceita apenas números e traço (-), até 25 caracteres. Pressione Enter ou clique em Adicionar REDS para incluir mais de um.
          </p>
        </div>
      </div>

      {/* 4. DISTÂNCIA PERCORRIDA (KM) COM DETALHAMENTO DOS TRECHOS */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <Route className="w-4 h-4" />
              <span>Distância Percorrida (km) e Detalhamento do Trajeto</span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Trajeto considerado: Base → Hotel (se houver) → Briefing (se houver) → Alvo (se houver) → Delegacia de Encerramento (se houver) → Base.
            </p>
          </div>
          <button
            type="button"
            disabled={calculatingRoute}
            onClick={() => recalculateDistances(true)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-bold inline-flex items-center gap-1.5"
          >
            {calculatingRoute ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Recalcular Rota</span>
          </button>
        </div>

        {/* Status da Base (Unidade) */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <strong className="text-slate-200">Base ({activeUnit?.sigla || activeUnit?.name || 'Unidade'}):</strong>{' '}
              {activeUnit?.endereco ? (
                <span className="text-slate-300">{activeUnit.endereco}</span>
              ) : (
                <span className="text-amber-300">
                  Endereço completo da unidade ainda não cadastrado (cadastre em Departamentos e Unidades).
                </span>
              )}
            </div>
          </div>
          {activeUnit?.endereco && !effectiveBaseCoords && (
            <button
              type="button"
              disabled={geocodingBase}
              onClick={handleGeocodeBaseAddress}
              className="px-2.5 py-1 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 font-bold"
            >
              {geocodingBase ? 'Localizando...' : 'Localizar Coordenadas da Base'}
            </button>
          )}
        </div>

        {/* Seletores opcionais de Hotel / Alvo do POP para o cálculo */}
        {linkedPop &&
          ((linkedPop.hospedagens || []).length > 0 || (linkedPop.alvos || []).length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(linkedPop.hospedagens || []).length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1">
                    <Hotel className="w-3.5 h-3.5 text-amber-400" />
                    Hotel / Hospedagem utilizada no trajeto
                  </label>
                  <select
                    value={selectedHotelId}
                    onChange={e => setSelectedHotelId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                  >
                    <option value="">Sem pernoite / Não passou por hotel</option>
                    {linkedPop.hospedagens.map(h => (
                      <option key={h.id} value={h.id}>
                        {h.nome}
                        {h.lat == null ? ' (sem coordenadas)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {(linkedPop.alvos || []).length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1">
                    <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                    Alvo(s) considerado(s) no trajeto
                  </label>
                  <select
                    value={selectedAlvoId}
                    onChange={e => setSelectedAlvoId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                  >
                    <option value="ALL">Todos os alvos com coordenadas ({linkedPop.alvos.length})</option>
                    {linkedPop.alvos.map((a, idx) => (
                      <option key={a.id} value={a.id}>
                        Alvo #{idx + 1} — {a.endereco.slice(0, 50)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

        {/* Detalhamento trecho a trecho */}
        {distanciaDetalhes.length > 0 && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <div className="text-[10px] font-extrabold uppercase text-slate-400">
              Detalhamento dos Trechos
            </div>
            {distanciaDetalhes.map((t, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 text-[11px] border-b border-slate-800/70 pb-1 last:border-b-0 last:pb-0"
              >
                <span className="text-slate-300">
                  {i + 1}. <strong>{t.origem}</strong> → <strong>{t.destino}</strong>
                </span>
                <span className="font-mono font-bold text-amber-300 shrink-0">
                  {t.distanciaKm.toFixed(1).replace('.', ',')} km
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Sugestão vs Valor Informado */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
            <div className="text-[10px] uppercase font-bold text-amber-300">
              Distância Sugerida (Soma dos Trechos)
            </div>
            <div className="text-lg font-black text-amber-300 font-mono">
              {distanciaSugeridaKm != null
                ? `${distanciaSugeridaKm.toFixed(1).replace('.', ',')} km`
                : 'Aguardando pontos com coordenadas'}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-slate-300">
                Distância Percorrida Final (km) — editável (maior ou menor)
              </label>
              {distanciaSugeridaKm != null && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeDistancia(distanciaSugeridaKm, distanciaSugeridaKm, distanciaDetalhes)
                  }
                  className="text-[10px] font-bold text-cyan-300 hover:underline"
                >
                  Usar sugestão
                </button>
              )}
            </div>
            <input
              type="number"
              min={0}
              step={0.1}
              value={distanciaPercorridaKm ?? ''}
              onChange={e => {
                const raw = e.target.value;
                const parsed = raw === '' ? null : Number(raw);
                onChangeDistancia(
                  parsed != null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                  distanciaSugeridaKm,
                  distanciaDetalhes
                );
              }}
              placeholder="Ex.: 142.5"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-mono font-bold text-sm"
            />
          </div>
        </div>
      </div>

      {/* MODAL: COMUNICAR COM POP (LISTA TODOS OS POPS ABERTOS EM QUE O USUÁRIO ESTÁ CITADO) */}
      {showPopModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                  <Link2 className="w-4 h-4" />
                  <span>Comunicar com POP — POPs Abertos da Unidade ou em que Você está Citado</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Selecione um POP abaixo para herdar automaticamente as informações no formulário da operação.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPopModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={popFilterText}
                  onChange={e => setPopFilterText(e.target.value)}
                  placeholder="Filtrar por código POP, operação, unidade ou cidade..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {loadingPops ? (
                <div className="flex items-center justify-center py-10 text-slate-400 text-xs gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  <span>Buscando POPs abertos vinculados à sua unidade ou ao seu perfil...</span>
                </div>
              ) : popSearchError ? (
                <div className="bg-red-950/50 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{popSearchError}</span>
                </div>
              ) : filteredModalPops.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400 space-y-1">
                  <p className="font-bold text-slate-300">
                    Nenhum POP em aberto encontrado para sua unidade ou em que você esteja citado.
                  </p>
                  <p>
                    São exibidos POPs abertos que referenciam sua unidade ou em que você consta como criador, integrante de equipe, guia de alvo ou contato para logística.
                  </p>
                </div>
              ) : (
                filteredModalPops.map(pop => {
                  const isEmbargo = Boolean(pop.alvosSigilosos || pop.cidadesOperacaoSigilosas);
                  const cidadesStr = isEmbargo
                    ? `Briefing: ${pop.cidadeBriefing || '-'}/${pop.estadoBriefing || 'MG'} • Destino sigiloso`
                    : pop.cidadeOperacaoDesconhecida
                    ? 'Cidade sigilosa'
                    : (pop.cidadesOperacao || []).map(c => `${c.municipio}/${c.uf}`).join(', ') ||
                      (pop.cidadeBriefing ? `${pop.cidadeBriefing}/${pop.estadoBriefing || 'MG'}` : '-');
                  const totalMembers = new Set([
                    ...(pop.equipesUnidade || []).flatMap(eq => (eq.membros || []).map(m => m.userId)),
                    ...(pop.alvos || []).flatMap(a =>
                      (a.equipes || []).flatMap(eq => (eq.membros || []).map(m => m.userId))
                    )
                  ]).size;
                  return (
                    <div
                      key={pop.id}
                      className="bg-slate-950 border border-slate-800 hover:border-amber-500/50 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                              pop.tipoPop === 'GERENCIA'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            }`}
                          >
                            {pop.tipoPop === 'GERENCIA' ? 'POP de Gerência' : 'POP de Apoio'}
                          </span>
                          {pop.codigoUnico && (
                            <span className="font-mono text-xs font-black text-amber-300">
                              {pop.codigoUnico}
                            </span>
                          )}
                          {pop.popReferenciaCodigo && (
                            <span className="font-mono text-[11px] text-cyan-300">
                              Ref.: {pop.popReferenciaCodigo}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10px] font-bold">
                            {(pop.alvos || []).length} alvo(s) • {totalMembers} policial(is)
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-100">
                          {pop.tituloPop || `Operação — ${cidadesStr}`}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-amber-400" />
                            Briefing: {formatDateBr(pop.dataBriefing)} {pop.horaBriefing || ''}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-cyan-400" />
                            {cidadesStr}
                          </span>
                          <span>
                            {formatCoeLabelForReports(pop.unidadeCriadoraNome)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPop(pop);
                          setShowPopModal(false);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Selecionar e Herdar</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL MAPA PARA LOCAL DE ENCERRAMENTO CUSTOMIZADO */}
      {showEncMapPicker && (
        <PopMapPickerModal
          title="Marcar Local de Encerramento no Mapa"
          initialAddress={customEncEndereco || customEncNome}
          initialCity={linkedPop?.cidadesOperacao?.[0]?.municipio || activeUnit?.city || ''}
          initialUf={linkedPop?.cidadesOperacao?.[0]?.uf || activeUnit?.state || 'MG'}
          initialLat={customEncLat}
          initialLng={customEncLng}
          onClose={() => setShowEncMapPicker(false)}
          onConfirm={res => {
            setShowEncMapPicker(false);
            setCustomEncEndereco(res.formattedAddress);
            setCustomEncLat(res.lat);
            setCustomEncLng(res.lng);
            onChangeLocalEncerramento({
              id: localEncerramento?.id || `custom-enc-${Date.now()}`,
              nome: customEncNome.trim() || 'Local de Encerramento',
              endereco: res.formattedAddress,
              cidade: res.cidade,
              uf: res.uf,
              lat: Number(res.lat.toFixed(6)),
              lng: Number(res.lng.toFixed(6)),
              tipoDescricao: customEncTipo
            });
          }}
        />
      )}
    </div>
  );
};
