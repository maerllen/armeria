import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  PopAlvoEndereco,
  PopHospitalReferencia,
  PopLocalAereo,
  PopPontoTaticoAereo,
  PopPontoTaticoAereoTipo
} from '../types';
import { storage } from '../services/storage';
import {
  X,
  Layers,
  Crosshair,
  Plane,
  Trash2,
  Plus,
  Save,
  Loader2,
  MapPin,
  Copy,
  Check,
  Maximize2,
  Navigation,
  ShieldAlert,
  HeartPulse,
  PawPrint
} from 'lucide-react';

export interface PopAerotaticoMapModalProps {
  popCode?: string;
  briefing?: {
    endereco?: string;
    cidade?: string;
    uf?: string;
    lat?: number | null;
    lng?: number | null;
  };
  alvos: PopAlvoEndereco[];
  hospitais?: PopHospitalReferencia[];
  veterinarias?: PopHospitalReferencia[];
  aeroportosHeliportos?: PopLocalAereo[];
  pernoiteAeronave?: PopLocalAereo[];
  pontosTaticosAereo?: PopPontoTaticoAereo[];
  tempoVooBaseBriefingMin?: number | null;
  distanciaBaseBriefingKm?: number | null;
  canEdit?: boolean;
  saving?: boolean;
  onClose: () => void;
  onSave?: (payload: {
    pontosTaticosAereo: PopPontoTaticoAereo[];
    aeroportosHeliportos: PopLocalAereo[];
    pernoiteAeronave: PopLocalAereo[];
  }) => Promise<void> | void;
}

const DEFAULT_LAT = -19.9167;
const DEFAULT_LNG = -43.9345;
const CRUISE_KMH = 210;

const TACTICAL_TYPE_META: Record<
  PopPontoTaticoAereoTipo,
  { label: string; short: string; color: string; bgClass: string; textClass: string }
> = {
  POUSO_EMERGENCIA: {
    label: 'Pouso de Emergência',
    short: 'PE',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/15 border-amber-500/40',
    textClass: 'text-amber-300'
  },
  EMBARQUE_FERIDOS: {
    label: 'Embarque de Feridos',
    short: 'EF',
    color: '#ef4444',
    bgClass: 'bg-rose-500/15 border-rose-500/40',
    textClass: 'text-rose-300'
  },
  EXTRACAO_EMERGENCIA: {
    label: 'Extração de Emergência',
    short: 'EX',
    color: '#f97316',
    bgClass: 'bg-orange-500/15 border-orange-500/40',
    textClass: 'text-orange-300'
  },
  HOSPITAL_APOIO: {
    label: 'Hospital / Remoção Médica',
    short: 'HM',
    color: '#ec4899',
    bgClass: 'bg-pink-500/15 border-pink-500/40',
    textClass: 'text-pink-300'
  },
  VETERINARIA_APOIO: {
    label: 'Clínica Veterinária / Canil',
    short: 'VT',
    color: '#10b981',
    bgClass: 'bg-emerald-500/15 border-emerald-500/40',
    textClass: 'text-emerald-300'
  },
  PERNOITE_AERONAVE: {
    label: 'Pernoite da Aeronave',
    short: 'PA',
    color: '#6366f1',
    bgClass: 'bg-indigo-500/15 border-indigo-500/40',
    textClass: 'text-indigo-300'
  }
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function estimateFlightMinutes(km: number): number {
  if (!Number.isFinite(km) || km <= 0) return 0;
  return Math.max(1, Math.round((km / CRUISE_KMH) * 60));
}

function formatDuration(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return '—';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m} min`;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeBadgeIcon(label: string, bg: string, border = '#0f172a', textColor = '#ffffff') {
  return L.divIcon({
    className: 'pop-aero-badge-pin',
    html: `<div style="min-width:26px;height:26px;padding:0 5px;border-radius:8px;background:${bg};border:2px solid ${border};color:${textColor};font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,0.5);white-space:nowrap;">${escapeHtml(
      label
    )}</div>`,
    iconSize: [28, 26],
    iconAnchor: [14, 13]
  });
}

type DraftKind = 'TATICO' | 'POUSO' | 'PERNOITE';

export const PopAerotaticoMapModal: React.FC<PopAerotaticoMapModalProps> = ({
  popCode,
  briefing,
  alvos,
  hospitais = [],
  veterinarias = [],
  aeroportosHeliportos = [],
  pernoiteAeronave = [],
  pontosTaticosAereo = [],
  tempoVooBaseBriefingMin = null,
  distanciaBaseBriefingKm = null,
  canEdit = false,
  saving = false,
  onClose,
  onSave
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const draftMarkerRef = useRef<L.Marker | null>(null);
  const markerIndexRef = useRef<Map<string, L.Marker>>(new Map());

  const [layerMode, setLayerMode] = useState<'street' | 'satellite'>('satellite');
  const [sidebarTab, setSidebarTab] = useState<'ALVOS' | 'TATICOS' | 'POUSO' | 'APOIO'>('ALVOS');
  const [copiedKey, setCopiedKey] = useState<string>('');

  const [localPontos, setLocalPontos] = useState<PopPontoTaticoAereo[]>(() => [...pontosTaticosAereo]);
  const [localAeroportos, setLocalAeroportos] = useState<PopLocalAereo[]>(() => [...aeroportosHeliportos]);
  const [localPernoites, setLocalPernoites] = useState<PopLocalAereo[]>(() => [...pernoiteAeronave]);
  const [dirty, setDirty] = useState(false);

  // Draft point when user clicks on map
  const [draftCoord, setDraftCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [draftKind, setDraftKind] = useState<DraftKind>('TATICO');
  const [draftTaticoTipo, setDraftTaticoTipo] = useState<PopPontoTaticoAereoTipo>('POUSO_EMERGENCIA');
  const [draftPousoTipo, setDraftPousoTipo] = useState<PopLocalAereo['tipo']>('HELIPONTO');
  const [draftNome, setDraftNome] = useState('');
  const [draftEndereco, setDraftEndereco] = useState('');
  const [draftObs, setDraftObs] = useState('');
  const [reversing, setReversing] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  const visibleTargets = useMemo(
    () =>
      (alvos || []).filter(
        a => !a.sigiloso && a.lat != null && a.lng != null && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng))
      ),
    [alvos]
  );

  const briefingCoord = useMemo(() => {
    if (
      briefing?.lat != null &&
      briefing?.lng != null &&
      Number.isFinite(Number(briefing.lat)) &&
      Number.isFinite(Number(briefing.lng))
    ) {
      return { lat: Number(briefing.lat), lng: Number(briefing.lng) };
    }
    return null;
  }, [briefing]);

  const interTargetStats = useMemo(() => {
    const pairs: Array<{ from: number; to: number; km: number; min: number }> = [];
    for (let i = 0; i < visibleTargets.length; i++) {
      for (let j = i + 1; j < visibleTargets.length; j++) {
        const km = haversineKm(
          Number(visibleTargets[i].lat),
          Number(visibleTargets[i].lng),
          Number(visibleTargets[j].lat),
          Number(visibleTargets[j].lng)
        );
        pairs.push({ from: i + 1, to: j + 1, km, min: estimateFlightMinutes(km) });
      }
    }
    const maxPair = pairs.reduce<{ from: number; to: number; km: number; min: number } | null>(
      (acc, cur) => (!acc || cur.km > acc.km ? cur : acc),
      null
    );
    return { pairs, maxPair };
  }, [visibleTargets]);

  const handleCopyCoords = (key: string, lat: number, lng: number) => {
    const txt = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(prev => (prev === key ? '' : prev)), 1800);
  };

  const focusMarker = (markerKey: string, lat: number, lng: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
    const marker = markerIndexRef.current.get(markerKey);
    if (marker) {
      marker.openPopup();
    }
  };

  const fitAllBounds = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const pts: Array<[number, number]> = [];
    if (briefingCoord) pts.push([briefingCoord.lat, briefingCoord.lng]);
    visibleTargets.forEach(a => pts.push([Number(a.lat), Number(a.lng)]));
    localPontos.forEach(p => pts.push([Number(p.lat), Number(p.lng)]));
    localAeroportos.forEach(a => {
      if (a.lat != null && a.lng != null) pts.push([Number(a.lat), Number(a.lng)]);
    });
    localPernoites.forEach(p => {
      if (p.lat != null && p.lng != null) pts.push([Number(p.lat), Number(p.lng)]);
    });
    hospitais.forEach(h => {
      if (h.lat != null && h.lng != null) pts.push([Number(h.lat), Number(h.lng)]);
    });
    veterinarias.forEach(v => {
      if (v.lat != null && v.lng != null) pts.push([Number(v.lat), Number(v.lng)]);
    });
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [44, 44], maxZoom: 16 });
    } else if (pts.length === 1) {
      map.setView(pts[0], 14);
    }
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const firstTarget = visibleTargets[0];
    const startLat = briefingCoord?.lat ?? (firstTarget?.lat != null ? Number(firstTarget.lat) : DEFAULT_LAT);
    const startLng = briefingCoord?.lng ?? (firstTarget?.lng != null ? Number(firstTarget.lng) : DEFAULT_LNG);

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: 12,
      zoomControl: true
    });

    const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    });
    const satLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
      }
    );

    satLayer.addTo(map);
    streetLayerRef.current = streetLayer;
    satLayerRef.current = satLayer;
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    if (canEdit) {
      map.on('click', async (e: L.LeafletMouseEvent) => {
        const cleanLat = Number(e.latlng.lat.toFixed(6));
        const cleanLng = Number(e.latlng.lng.toFixed(6));
        setDraftCoord({ lat: cleanLat, lng: cleanLng });
        setDraftEndereco('');
        setReversing(true);
        try {
          const rev = await storage.reverseGeocodeForPop(cleanLat, cleanLng);
          if (rev.success && rev.formattedAddress) {
            setDraftEndereco(rev.formattedAddress);
          }
        } catch {
          // ignore reverse errors
        } finally {
          setReversing(false);
        }
      });
    }

    setTimeout(() => {
      map.invalidateSize();
      fitAllBounds();
    }, 180);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      draftMarkerRef.current = null;
      streetLayerRef.current = null;
      satLayerRef.current = null;
      markerIndexRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const street = streetLayerRef.current;
    const sat = satLayerRef.current;
    if (!map || !street || !sat) return;
    if (layerMode === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) street.addTo(map);
    }
  }, [layerMode]);

  // Render draft marker
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (draftMarkerRef.current) {
      map.removeLayer(draftMarkerRef.current);
      draftMarkerRef.current = null;
    }
    if (draftCoord) {
      const m = L.marker([draftCoord.lat, draftCoord.lng], {
        icon: makeBadgeIcon('NOVO', '#facc15', '#0f172a', '#0f172a')
      }).addTo(map);
      draftMarkerRef.current = m;
    }
  }, [draftCoord]);

  // Render all markers on layer group
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    markerIndexRef.current.clear();

    if (briefingCoord) {
      const m = L.marker([briefingCoord.lat, briefingCoord.lng], {
        icon: makeBadgeIcon('BRF', '#0284c7', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;"><strong>Briefing da Operação</strong><br/>${escapeHtml(
          briefing?.endereco || briefing?.cidade || ''
        )}<br/><span style="font-family:monospace;font-size:11px;">${briefingCoord.lat.toFixed(
          5
        )}, ${briefingCoord.lng.toFixed(5)}</span></div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set('briefing', m);
    }

    visibleTargets.forEach((alvo, idx) => {
      const lat = Number(alvo.lat);
      const lng = Number(alvo.lng);
      const teamSummary = (alvo.equipes || [])
        .map(e => e.unidadeNome || e.departamentoNome || e.equipeNome || '')
        .filter(Boolean)
        .join(', ');
      const riskBg =
        alvo.grauRisco === 'ALTO' ? '#dc2626' : alvo.grauRisco === 'MEDIO' ? '#d97706' : '#059669';
      const m = L.marker([lat, lng], {
        icon: makeBadgeIcon(`A${idx + 1}`, riskBg, '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;max-width:260px;">
          <strong>Alvo ${idx + 1} (${escapeHtml(alvo.grauRisco || 'N/I')})</strong><br/>
          ${escapeHtml(alvo.endereco || '')}<br/>
          ${teamSummary ? `<span><strong>Equipes:</strong> ${escapeHtml(teamSummary)}</span><br/>` : ''}
          <span style="font-family:monospace;font-size:11px;">${lat.toFixed(6)}, ${lng.toFixed(6)}</span>
        </div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`alvo-${alvo.id || idx}`, m);
    });

    hospitais.forEach((h, idx) => {
      if (h.lat == null || h.lng == null) return;
      const m = L.marker([Number(h.lat), Number(h.lng)], {
        icon: makeBadgeIcon('H', '#e11d48', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;"><strong>Hospital: ${escapeHtml(
          h.nome
        )}</strong><br/>${escapeHtml(h.endereco || '')}</div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`hosp-${idx}`, m);
    });

    veterinarias.forEach((v, idx) => {
      if (v.lat == null || v.lng == null) return;
      const m = L.marker([Number(v.lat), Number(v.lng)], {
        icon: makeBadgeIcon('VET', '#059669', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;"><strong>Clínica Vet: ${escapeHtml(
          v.nome
        )}</strong><br/>${escapeHtml(v.endereco || '')}</div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`vet-${idx}`, m);
    });

    localAeroportos.forEach((a, idx) => {
      if (a.lat == null || a.lng == null) return;
      const m = L.marker([Number(a.lat), Number(a.lng)], {
        icon: makeBadgeIcon('AIR', '#0891b2', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;"><strong>${escapeHtml(a.tipo)}: ${escapeHtml(
          a.nome
        )}</strong><br/>${escapeHtml(a.endereco || '')}</div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`air-${a.id || idx}`, m);
    });

    localPernoites.forEach((p, idx) => {
      if (p.lat == null || p.lng == null) return;
      const m = L.marker([Number(p.lat), Number(p.lng)], {
        icon: makeBadgeIcon('PA', '#4f46e5', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;"><strong>Pernoite Aeronave: ${escapeHtml(
          p.nome
        )}</strong><br/>${escapeHtml(p.endereco || '')}</div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`pernoite-${p.id || idx}`, m);
    });

    localPontos.forEach((p, idx) => {
      const meta = TACTICAL_TYPE_META[p.tipo] || TACTICAL_TYPE_META.POUSO_EMERGENCIA;
      const m = L.marker([Number(p.lat), Number(p.lng)], {
        icon: makeBadgeIcon(meta.short, meta.color, '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;max-width:240px;">
          <strong>${escapeHtml(meta.label)}: ${escapeHtml(p.nome)}</strong><br/>
          ${p.endereco ? `${escapeHtml(p.endereco)}<br/>` : ''}
          ${p.observacao ? `<em>${escapeHtml(p.observacao)}</em><br/>` : ''}
          <span style="font-family:monospace;font-size:11px;">${Number(p.lat).toFixed(6)}, ${Number(p.lng).toFixed(
          6
        )}</span>
        </div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`tatico-${p.id || idx}`, m);
    });
  }, [briefingCoord, briefing, visibleTargets, hospitais, veterinarias, localAeroportos, localPernoites, localPontos]);

  const handleAddDraftPoint = () => {
    if (!draftCoord) return;
    const nomeFinal =
      draftNome.trim() ||
      (draftKind === 'TATICO'
        ? TACTICAL_TYPE_META[draftTaticoTipo].label
        : draftKind === 'POUSO'
        ? `${draftPousoTipo} marcado no mapa`
        : 'Ponto de Pernoite da Aeronave');

    if (draftKind === 'TATICO') {
      const novo: PopPontoTaticoAereo = {
        id: `pta-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tipo: draftTaticoTipo,
        nome: nomeFinal,
        endereco: draftEndereco.trim() || undefined,
        lat: draftCoord.lat,
        lng: draftCoord.lng,
        observacao: draftObs.trim() || undefined
      };
      setLocalPontos(prev => [...prev, novo]);
      setSidebarTab('TATICOS');
    } else if (draftKind === 'POUSO') {
      const novo: PopLocalAereo = {
        id: `air-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome: nomeFinal,
        tipo: draftPousoTipo,
        endereco: draftEndereco.trim() || `${draftCoord.lat.toFixed(6)}, ${draftCoord.lng.toFixed(6)}`,
        lat: draftCoord.lat,
        lng: draftCoord.lng,
        observacao: draftObs.trim() || undefined,
        origem: 'MANUAL'
      };
      setLocalAeroportos(prev => [...prev, novo]);
      setSidebarTab('POUSO');
    } else {
      const novo: PopLocalAereo = {
        id: `pa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome: nomeFinal,
        tipo: 'PERNOITE_AERONAVE',
        endereco: draftEndereco.trim() || `${draftCoord.lat.toFixed(6)}, ${draftCoord.lng.toFixed(6)}`,
        lat: draftCoord.lat,
        lng: draftCoord.lng,
        observacao: draftObs.trim() || undefined,
        origem: 'MANUAL'
      };
      setLocalPernoites(prev => [...prev, novo]);
      setSidebarTab('POUSO');
    }

    setDirty(true);
    setDraftCoord(null);
    setDraftNome('');
    setDraftEndereco('');
    setDraftObs('');
  };

  const handleSaveAll = async () => {
    if (!onSave) return;
    setSaveMessage('');
    await onSave({
      pontosTaticosAereo: localPontos,
      aeroportosHeliportos: localAeroportos,
      pernoiteAeronave: localPernoites
    });
    setDirty(false);
    setSaveMessage('Pontos táticos e locais aéreos salvos no POP.');
    setTimeout(() => setSaveMessage(''), 3000);
  };

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden shadow-2xl text-xs">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Plane className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-100 truncate">
                Mapa Tático Aerotático {popCode ? `• ${popCode}` : ''}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                {visibleTargets.length} alvo(s) visível(is) • {localPontos.length} ponto(s) tático(s)
                {tempoVooBaseBriefingMin != null && (
                  <span className="text-cyan-300 font-semibold tabular-nums">
                    {' '}
                    • Voo Base→Briefing: {formatDuration(tempoVooBaseBriefingMin)}
                    {distanciaBaseBriefingKm != null ? ` (${distanciaBaseBriefingKm} km)` : ''}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fitAllBounds}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1.5"
            >
              <Maximize2 className="w-3.5 h-3.5 text-slate-300" />
              <span>Enquadrar Todos</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerMode(m => (m === 'street' ? 'satellite' : 'street'))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1.5"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>{layerMode === 'street' ? 'Satélite' : 'Ruas'}</span>
            </button>
            {canEdit && onSave && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveAll}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold inline-flex items-center gap-1.5"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{dirty ? 'Salvar Alterações' : 'Salvar Pontos'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {saveMessage && (
          <div className="px-4 py-2 bg-emerald-500/15 border-b border-emerald-500/30 text-emerald-200 font-semibold">
            {saveMessage}
          </div>
        )}

        {/* Body: Map + Tactical Sidebar */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Map column */}
          <div className="flex-1 flex flex-col min-h-[320px] relative bg-slate-950">
            <div ref={mapContainerRef} className="w-full h-full flex-1 min-h-[320px]" />

            {canEdit && !draftCoord && (
              <div className="absolute bottom-3 left-3 right-3 sm:right-auto z-[400] bg-slate-950/90 border border-slate-700/80 rounded-xl px-3 py-2 text-[11px] text-slate-200 flex items-center gap-2 shadow-lg">
                <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Clique em qualquer ponto do mapa para marcar pouso de emergência, embarque de feridos, extração,
                  heliponto ou pernoite da aeronave.
                </span>
              </div>
            )}

            {/* Inline point creation drawer */}
            {canEdit && draftCoord && (
              <div className="border-t border-slate-700 bg-slate-900 p-3 space-y-2.5 z-[400]">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Novo Ponto no Mapa</span>
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      ({draftCoord.lat.toFixed(6)}, {draftCoord.lng.toFixed(6)})
                    </span>
                    {reversing && <Loader2 className="w-3 h-3 animate-spin text-slate-400" />}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftCoord(null)}
                    className="text-slate-400 hover:text-white p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Categoria</label>
                    <select
                      value={draftKind}
                      onChange={e => setDraftKind(e.target.value as DraftKind)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                    >
                      <option value="TATICO">Ponto Tático Aéreo</option>
                      <option value="POUSO">Heliponto / Pista / Aeroporto</option>
                      <option value="PERNOITE">Pernoite da Aeronave</option>
                    </select>
                  </div>

                  {draftKind === 'TATICO' && (
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo Tático</label>
                      <select
                        value={draftTaticoTipo}
                        onChange={e => setDraftTaticoTipo(e.target.value as PopPontoTaticoAereoTipo)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                      >
                        {(Object.keys(TACTICAL_TYPE_META) as PopPontoTaticoAereoTipo[]).map(k => (
                          <option key={k} value={k}>
                            {TACTICAL_TYPE_META[k].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {draftKind === 'POUSO' && (
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Local</label>
                      <select
                        value={draftPousoTipo}
                        onChange={e => setDraftPousoTipo(e.target.value as PopLocalAereo['tipo'])}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                      >
                        <option value="HELIPONTO">Heliponto</option>
                        <option value="AERODROMO">Aeródromo / Pista</option>
                        <option value="AEROPORTO">Aeroporto</option>
                        <option value="CAMPO_POUSO">Campo de Pouso / Área Livre</option>
                      </select>
                    </div>
                  )}

                  <div className={draftKind === 'PERNOITE' ? 'sm:col-span-9' : 'sm:col-span-5'}>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Identificação / Nome do Ponto
                    </label>
                    <input
                      type="text"
                      value={draftNome}
                      onChange={e => setDraftNome(e.target.value)}
                      placeholder="Ex: Campo de futebol / Estádio / Área livre para extração"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Endereço / Referência Geográfica
                    </label>
                    <input
                      type="text"
                      value={draftEndereco}
                      onChange={e => setDraftEndereco(e.target.value)}
                      placeholder="Endereço ou ponto de referência"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Observações (obstáculos, fios, acesso, iluminação)
                    </label>
                    <input
                      type="text"
                      value={draftObs}
                      onChange={e => setDraftObs(e.target.value)}
                      placeholder="Opcional"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddDraftPoint}
                      className="w-full px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold inline-flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Marcar</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Tactical Panel */}
          <div className="w-full lg:w-[370px] border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900/95 flex flex-col min-h-0 max-h-[42vh] lg:max-h-none">
            {/* Tabs */}
            <div className="grid grid-cols-4 border-b border-slate-800 bg-slate-950/60">
              {[
                { key: 'ALVOS' as const, label: `Alvos (${visibleTargets.length})` },
                { key: 'TATICOS' as const, label: `Táticos (${localPontos.length})` },
                { key: 'POUSO' as const, label: `Pouso (${localAeroportos.length + localPernoites.length})` },
                { key: 'APOIO' as const, label: `Saúde (${hospitais.length + veterinarias.length})` }
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSidebarTab(t.key)}
                  className={`py-2.5 px-1 text-[11px] font-bold border-b-2 transition ${
                    sidebarTab === t.key
                      ? 'border-cyan-400 text-cyan-300 bg-slate-900'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {sidebarTab === 'ALVOS' && (
                <>
                  {interTargetStats.maxPair && (
                    <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] space-y-1">
                      <div className="font-bold text-slate-300">Resumo de Deslocamento Aéreo (210 km/h)</div>
                      <div className="text-slate-400 tabular-nums">
                        Maior distância entre alvos: <strong className="text-cyan-300">Alvo {interTargetStats.maxPair.from} ↔ Alvo {interTargetStats.maxPair.to}</strong> — {interTargetStats.maxPair.km} km ({formatDuration(interTargetStats.maxPair.min)})
                      </div>
                    </div>
                  )}

                  {briefingCoord && (
                    <div
                      onClick={() => focusMarker('briefing', briefingCoord.lat, briefingCoord.lng)}
                      className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 cursor-pointer hover:bg-sky-500/15 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sky-300">BRF • Briefing</span>
                        <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                          {briefingCoord.lat.toFixed(5)}, {briefingCoord.lng.toFixed(5)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                        {briefing?.endereco || briefing?.cidade || 'Ponto de Briefing'}
                      </div>
                    </div>
                  )}

                  {visibleTargets.length === 0 ? (
                    <div className="p-4 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
                      Nenhum alvo com coordenadas liberadas no momento.
                    </div>
                  ) : (
                    visibleTargets.map((alvo, idx) => {
                      const lat = Number(alvo.lat);
                      const lng = Number(alvo.lng);
                      const distBriefing = briefingCoord
                        ? haversineKm(briefingCoord.lat, briefingCoord.lng, lat, lng)
                        : null;
                      const key = `alvo-${alvo.id || idx}`;
                      return (
                        <div
                          key={key}
                          onClick={() => focusMarker(key, lat, lng)}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 cursor-pointer transition space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-slate-100">
                              Alvo {idx + 1}
                              <span
                                className={`ml-2 text-[10px] font-bold ${
                                  alvo.grauRisco === 'ALTO'
                                    ? 'text-rose-400'
                                    : alvo.grauRisco === 'MEDIO'
                                    ? 'text-amber-400'
                                    : 'text-emerald-400'
                                }`}
                              >
                                Risco {alvo.grauRisco || 'N/I'}
                              </span>
                            </span>
                            {distBriefing != null && (
                              <span className="text-[10px] text-cyan-300 font-mono tabular-nums">
                                {distBriefing} km • {formatDuration(estimateFlightMinutes(distBriefing))}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-300 leading-snug">{alvo.endereco}</div>
                          {(alvo.equipes || []).length > 0 && (
                            <div className="text-[10px] text-slate-400">
                              Equipes:{' '}
                              {(alvo.equipes || [])
                                .map(e => e.unidadeNome || e.departamentoNome || e.equipeNome)
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          )}
                          <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {lat.toFixed(6)}, {lng.toFixed(6)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleCopyCoords(key, lat, lng);
                                }}
                                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 inline-flex items-center gap-1"
                              >
                                {copiedKey === key ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedKey === key ? 'Copiado' : 'Coords'}</span>
                              </button>
                              <a
                                href={`https://www.google.com/maps?q=${lat},${lng}`}
                                target="_blank"
                                rel="noreferrer"
                                onClick={e => e.stopPropagation()}
                                className="px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 inline-flex items-center gap-1 font-semibold"
                              >
                                <Navigation className="w-3 h-3" />
                                <span>GPS</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              )}

              {sidebarTab === 'TATICOS' && (
                <>
                  {localPontos.length === 0 ? (
                    <div className="p-4 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl space-y-1">
                      <ShieldAlert className="w-5 h-5 mx-auto text-slate-500" />
                      <div>Nenhum ponto tático marcado ainda.</div>
                      {canEdit && (
                        <div className="text-[11px] text-slate-500">
                          Clique no mapa para adicionar áreas de pouso de emergência, embarque de feridos ou extração.
                        </div>
                      )}
                    </div>
                  ) : (
                    localPontos.map((p, idx) => {
                      const meta = TACTICAL_TYPE_META[p.tipo] || TACTICAL_TYPE_META.POUSO_EMERGENCIA;
                      const key = `tatico-${p.id || idx}`;
                      return (
                        <div
                          key={key}
                          onClick={() => focusMarker(key, Number(p.lat), Number(p.lng))}
                          className={`p-2.5 rounded-xl border cursor-pointer transition space-y-1 ${meta.bgClass}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className={`text-[10px] font-extrabold uppercase ${meta.textClass}`}>
                                {meta.label}
                              </div>
                              <div className="font-bold text-slate-100">{p.nome}</div>
                            </div>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setLocalPontos(prev => prev.filter(item => item.id !== p.id));
                                  setDirty(true);
                                }}
                                className="p-1 rounded text-rose-400 hover:bg-rose-500/20"
                                title="Remover ponto"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {p.endereco && <div className="text-[11px] text-slate-300">{p.endereco}</div>}
                          {p.observacao && <div className="text-[11px] text-slate-400 italic">{p.observacao}</div>}
                          <div className="flex items-center justify-between pt-1">
                            <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                              {Number(p.lat).toFixed(6)}, {Number(p.lng).toFixed(6)}
                            </span>
                            <a
                              href={`https://www.google.com/maps?q=${p.lat},${p.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              onClick={e => e.stopPropagation()}
                              className="px-1.5 py-0.5 rounded bg-slate-900/70 text-cyan-300 inline-flex items-center gap-1"
                            >
                              <Navigation className="w-3 h-3" />
                              <span>Navegar</span>
                            </a>
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              )}

              {sidebarTab === 'POUSO' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase text-cyan-300">
                      Helipontos / Pistas / Aeroportos ({localAeroportos.length})
                    </div>
                    {localAeroportos.length === 0 ? (
                      <div className="text-slate-500 text-[11px]">Nenhum local de pouso cadastrado.</div>
                    ) : (
                      localAeroportos.map((a, idx) => (
                        <div
                          key={a.id || idx}
                          onClick={() => {
                            if (a.lat != null && a.lng != null) focusMarker(`air-${a.id || idx}`, Number(a.lat), Number(a.lng));
                          }}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 cursor-pointer space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-bold text-cyan-400 uppercase">{a.tipo}</span>
                              <div className="font-bold text-slate-100">{a.nome}</div>
                            </div>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setLocalAeroportos(prev => prev.filter(item => item.id !== a.id));
                                  setDirty(true);
                                }}
                                className="p-1 rounded text-rose-400 hover:bg-rose-500/20"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {a.endereco && <div className="text-[11px] text-slate-400">{a.endereco}</div>}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <div className="text-[10px] font-extrabold uppercase text-indigo-300">
                      Pernoite da Aeronave ({localPernoites.length})
                    </div>
                    {localPernoites.length === 0 ? (
                      <div className="text-slate-500 text-[11px]">
                        Nenhum ponto de pernoite da aeronave definido.
                      </div>
                    ) : (
                      localPernoites.map((p, idx) => (
                        <div
                          key={p.id || idx}
                          onClick={() => {
                            if (p.lat != null && p.lng != null) focusMarker(`pernoite-${p.id || idx}`, Number(p.lat), Number(p.lng));
                          }}
                          className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 cursor-pointer space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-slate-100">{p.nome}</div>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setLocalPernoites(prev => prev.filter(item => item.id !== p.id));
                                  setDirty(true);
                                }}
                                className="p-1 rounded text-rose-400 hover:bg-rose-500/20"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {p.endereco && <div className="text-[11px] text-slate-300">{p.endereco}</div>}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {sidebarTab === 'APOIO' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase text-rose-300 flex items-center gap-1">
                      <HeartPulse className="w-3.5 h-3.5" /> Hospitais de Referência ({hospitais.length})
                    </div>
                    {hospitais.length === 0 ? (
                      <div className="text-slate-500 text-[11px]">Nenhum hospital liberado/cadastrado.</div>
                    ) : (
                      hospitais.map((h, idx) => (
                        <div
                          key={`${h.nome}-${idx}`}
                          onClick={() => {
                            if (h.lat != null && h.lng != null) focusMarker(`hosp-${idx}`, Number(h.lat), Number(h.lng));
                          }}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-rose-500/40 cursor-pointer"
                        >
                          <div className="font-bold text-slate-100">{h.nome}</div>
                          <div className="text-[11px] text-slate-400">{h.endereco}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <div className="text-[10px] font-extrabold uppercase text-emerald-300 flex items-center gap-1">
                      <PawPrint className="w-3.5 h-3.5" /> Clínicas Veterinárias ({veterinarias.length})
                    </div>
                    {veterinarias.length === 0 ? (
                      <div className="text-slate-500 text-[11px]">Nenhuma clínica veterinária cadastrada.</div>
                    ) : (
                      veterinarias.map((v, idx) => (
                        <div
                          key={`${v.nome}-${idx}`}
                          onClick={() => {
                            if (v.lat != null && v.lng != null) focusMarker(`vet-${idx}`, Number(v.lat), Number(v.lng));
                          }}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-500/40 cursor-pointer"
                        >
                          <div className="font-bold text-slate-100">{v.nome}</div>
                          <div className="text-[11px] text-slate-400">{v.endereco}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
