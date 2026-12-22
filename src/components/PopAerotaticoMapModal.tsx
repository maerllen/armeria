import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Department,
  PopAlvoEndereco,
  PopAlvoEquipe,
  PopCidadeItem,
  PopHospedagem,
  PopHospitalReferencia,
  PopLocalAereo,
  PopLocalEncerramento,
  PopOperadorDrone,
  PopPontoTaticoAereo,
  PopPontoTaticoAereoTipo,
  Unit
} from '../types';
import { storage } from '../services/storage';
import { buildDroneOperatorWhatsAppUrl } from '../utils/whatsappHelper';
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
  PawPrint,
  Building2,
  BedDouble,
  Radio
} from 'lucide-react';

export interface PopAerotaticoMapModalProps {
  popCode?: string;
  operationName?: string;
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
  hospedagens?: PopHospedagem[];
  locaisEncerramento?: PopLocalEncerramento[];
  aeroportosHeliportos?: PopLocalAereo[];
  pernoiteAeronave?: PopLocalAereo[];
  cidadeSugestaoPernoiteAereo?: PopCidadeItem | null;
  pontosTaticosAereo?: PopPontoTaticoAereo[];
  tempoVooBaseBriefingMin?: number | null;
  distanciaBaseBriefingKm?: number | null;
  units?: Unit[];
  departments?: Department[];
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
  },
  PONTO_OPERACIONAL: {
    label: 'Ponto Operacional / Livre',
    short: 'OP',
    color: '#06b6d4',
    bgClass: 'bg-cyan-500/15 border-cyan-500/40',
    textClass: 'text-cyan-300'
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
  const approxWidth = Math.max(28, Math.min(170, label.length * 7 + 14));
  return L.divIcon({
    className: 'pop-aero-badge-pin',
    html: `<div style="min-width:26px;max-width:170px;height:26px;padding:0 6px;border-radius:8px;background:${bg};border:2px solid ${border};color:${textColor};font-weight:800;font-size:11px;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,0.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(
      label
    )}</div>`,
    iconSize: [approxWidth, 26],
    iconAnchor: [Math.round(approxWidth / 2), 13]
  });
}

function makeDroneIcon() {
  return L.divIcon({
    className: 'pop-aero-drone-pin',
    html: `<div title="Drone em operação no alvo — clique para contato do operador em solo" style="width:30px;height:30px;border-radius:9999px;background:#0284c7;border:2px solid #facc15;color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 12px rgba(2,132,199,0.75);cursor:pointer;">
      <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="5" cy="5" r="2.5"></circle>
        <circle cx="19" cy="5" r="2.5"></circle>
        <circle cx="5" cy="19" r="2.5"></circle>
        <circle cx="19" cy="19" r="2.5"></circle>
        <path d="M7 7l3 3"></path>
        <path d="M17 7l-3 3"></path>
        <path d="M7 17l3-3"></path>
        <path d="M17 17l-3-3"></path>
        <rect x="9.5" y="9.5" width="5" height="5" rx="1"></rect>
      </svg>
    </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15]
  });
}

function buildDronePopupHtml(
  alvoLabel: string,
  op: PopOperadorDrone | null | undefined,
  operationName?: string
): string {
  const nome = op?.nome?.trim() || 'Operador não identificado';
  const cargo = op?.cargo?.trim() || '';
  const unidade = op?.unidadeSigla?.trim() || '';
  const telefone = op?.telefone?.trim() || '';
  const obs = op?.observacao?.trim() || '';
  const waUrl = telefone ? buildDroneOperatorWhatsAppUrl(telefone, operationName, alvoLabel) : null;
  const telDigits = telefone.replace(/\D/g, '');
  const telHref = telDigits.length >= 8 ? `tel:${telDigits}` : '';

  return `<div style="font-size:12px;line-height:1.45;min-width:220px;max-width:280px;">
    <div style="font-weight:800;color:#0369a1;margin-bottom:4px;">DRONE EM SOLO • ${escapeHtml(alvoLabel)}</div>
    <div style="font-size:11px;color:#b45309;font-weight:700;margin-bottom:6px;">Alerta de segurança de voo: contate o operador em solo para baixar o drone antes da aproximação da aeronave.</div>
    <div><strong>Operador:</strong> ${escapeHtml(nome)}${cargo ? ` (${escapeHtml(cargo)})` : ''}</div>
    ${unidade ? `<div><strong>Unidade:</strong> ${escapeHtml(unidade)}</div>` : ''}
    ${telefone ? `<div><strong>Telefone:</strong> <span style="font-family:monospace;">${escapeHtml(telefone)}</span></div>` : '<div style="color:#b91c1c;">Telefone do operador não cadastrado.</div>'}
    ${obs ? `<div style="color:#475569;margin-top:3px;"><em>${escapeHtml(obs)}</em></div>` : ''}
    ${
      waUrl || telHref
        ? `<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
            ${
              waUrl
                ? `<a href="${escapeHtml(
                    waUrl
                  )}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;padding:5px 10px;border-radius:6px;background:#16a34a;color:#ffffff;font-weight:700;text-decoration:none;font-size:11px;">WhatsApp (Baixar Drone)</a>`
                : ''
            }
            ${
              telHref
                ? `<a href="${escapeHtml(
                    telHref
                  )}" style="display:inline-flex;align-items:center;padding:5px 10px;border-radius:6px;background:#0f172a;color:#ffffff;font-weight:700;text-decoration:none;font-size:11px;">Ligar</a>`
                : ''
            }
          </div>`
        : ''
    }
  </div>`;
}

type DraftKind = 'TATICO' | 'POUSO' | 'PERNOITE';

export const PopAerotaticoMapModal: React.FC<PopAerotaticoMapModalProps> = ({
  popCode,
  operationName,
  briefing,
  alvos,
  hospitais = [],
  veterinarias = [],
  hospedagens = [],
  locaisEncerramento = [],
  aeroportosHeliportos = [],
  pernoiteAeronave = [],
  cidadeSugestaoPernoiteAereo = null,
  pontosTaticosAereo = [],
  tempoVooBaseBriefingMin = null,
  distanciaBaseBriefingKm = null,
  units = [],
  departments = [],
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

  const unitMap = useMemo(() => {
    const m = new Map<string, Unit>();
    (units || []).forEach(u => m.set(u.id, u));
    return m;
  }, [units]);

  const deptMap = useMemo(() => {
    const m = new Map<string, Department>();
    (departments || []).forEach(d => m.set(d.id, d));
    return m;
  }, [departments]);

  const resolveTeamSiglas = (equipes?: PopAlvoEquipe[] | null): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    (equipes || []).forEach(eq => {
      const u = eq.unitId ? unitMap.get(eq.unitId) : undefined;
      const d = eq.departmentId
        ? deptMap.get(eq.departmentId)
        : u?.departmentId
        ? deptMap.get(u.departmentId)
        : undefined;
      const eqLegacy = eq as unknown as {
        unitSigla?: string;
        departmentSigla?: string;
        unidadeNome?: string;
        departamentoNome?: string;
      };
      const label =
        u?.sigla?.trim() ||
        eqLegacy.unitSigla?.trim() ||
        d?.sigla?.trim() ||
        eqLegacy.departmentSigla?.trim() ||
        eq.unitName?.trim() ||
        eqLegacy.unidadeNome?.trim() ||
        eq.departmentName?.trim() ||
        eqLegacy.departamentoNome?.trim() ||
        eq.equipeNome?.trim() ||
        '';
      if (label && !seen.has(label.toUpperCase())) {
        seen.add(label.toUpperCase());
        out.push(label);
      }
    });
    return out;
  };

  const visibleTargets = useMemo(
    () =>
      (alvos || []).filter(
        a => !a.sigiloso && a.lat != null && a.lng != null && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng))
      ),
    [alvos]
  );

  const visibleDroneTargetsCount = useMemo(() => {
    let count = 0;
    visibleTargets.forEach(a => {
      if (a.inteligenciaTatica?.precisaDrones) count += 1;
      (a.enderecosAdicionais || []).forEach(ad => {
        if (ad.lat != null && ad.lng != null && ad.inteligenciaTatica?.precisaDrones) count += 1;
      });
    });
    return count;
  }, [visibleTargets]);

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
    visibleTargets.forEach(a => {
      pts.push([Number(a.lat), Number(a.lng)]);
      (a.enderecosAdicionais || []).forEach(ad => {
        if (ad.lat != null && ad.lng != null && Number.isFinite(Number(ad.lat)) && Number.isFinite(Number(ad.lng))) {
          pts.push([Number(ad.lat), Number(ad.lng)]);
        }
      });
    });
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
    hospedagens.forEach(h => {
      if (h.lat != null && h.lng != null) pts.push([Number(h.lat), Number(h.lng)]);
    });
    locaisEncerramento.forEach(e => {
      if (e.lat != null && e.lng != null) pts.push([Number(e.lat), Number(e.lng)]);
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
      const teamSiglas = resolveTeamSiglas(alvo.equipes);
      const pinText =
        teamSiglas.length > 0
          ? `A${idx + 1} · ${teamSiglas.slice(0, 2).join('/')}${teamSiglas.length > 2 ? `+${teamSiglas.length - 2}` : ''}`
          : `A${idx + 1}`;
      const riskBg =
        alvo.grauRisco === 'ALTO' ? '#dc2626' : alvo.grauRisco === 'MEDIO' ? '#d97706' : '#059669';
      const hasDrone = Boolean(alvo.inteligenciaTatica?.precisaDrones);
      const m = L.marker([lat, lng], {
        icon: makeBadgeIcon(pinText, riskBg, '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;max-width:270px;">
          <strong>Alvo ${idx + 1} (${escapeHtml(alvo.grauRisco || 'N/I')})</strong><br/>
          ${escapeHtml(alvo.endereco || '')}<br/>
          ${teamSiglas.length > 0 ? `<span><strong>Equipes (Siglas):</strong> ${escapeHtml(teamSiglas.join(' · '))}</span><br/>` : ''}
          ${hasDrone ? `<span style="color:#0369a1;font-weight:700;">Drone em operação no alvo (clique no ícone do drone para contato)</span><br/>` : ''}
          <span style="font-family:monospace;font-size:11px;">${lat.toFixed(6)}, ${lng.toFixed(6)}</span>
        </div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`alvo-${alvo.id || idx}`, m);

      if (hasDrone) {
        const dm = L.marker([lat + 0.00018, lng + 0.00022], {
          icon: makeDroneIcon(),
          zIndexOffset: 500
        }).bindPopup(
          buildDronePopupHtml(`Alvo ${idx + 1}`, alvo.inteligenciaTatica?.operadorDrone, operationName)
        );
        dm.addTo(layer);
        markerIndexRef.current.set(`drone-${alvo.id || idx}`, dm);
      }

      // Render additional addresses with coordinates
      (alvo.enderecosAdicionais || []).forEach((ad, aIdx) => {
        if (ad.lat == null || ad.lng == null || !Number.isFinite(Number(ad.lat)) || !Number.isFinite(Number(ad.lng))) {
          return;
        }
        const aLat = Number(ad.lat);
        const aLng = Number(ad.lng);
        const adSiglas = resolveTeamSiglas(ad.equipes);
        const adPin =
          adSiglas.length > 0
            ? `A${idx + 1}.${aIdx + 2} · ${adSiglas.slice(0, 2).join('/')}`
            : `A${idx + 1}.${aIdx + 2}`;
        const adHasDrone = Boolean(ad.inteligenciaTatica?.precisaDrones);
        const adm = L.marker([aLat, aLng], {
          icon: makeBadgeIcon(adPin, riskBg, '#ffffff')
        }).bindPopup(
          `<div style="font-size:12px;line-height:1.4;max-width:270px;">
            <strong>Alvo ${idx + 1} · ${escapeHtml(ad.rotulo || `End. #${aIdx + 2}`)}</strong><br/>
            ${escapeHtml(ad.endereco || '')}<br/>
            ${adSiglas.length > 0 ? `<span><strong>Equipes (Siglas):</strong> ${escapeHtml(adSiglas.join(' · '))}</span><br/>` : ''}
            <span style="font-family:monospace;font-size:11px;">${aLat.toFixed(6)}, ${aLng.toFixed(6)}</span>
          </div>`
        );
        adm.addTo(layer);
        markerIndexRef.current.set(`alvo-${alvo.id || idx}-ad-${aIdx}`, adm);

        if (adHasDrone) {
          const addm = L.marker([aLat + 0.00018, aLng + 0.00022], {
            icon: makeDroneIcon(),
            zIndexOffset: 500
          }).bindPopup(
            buildDronePopupHtml(
              `Alvo ${idx + 1} (${ad.rotulo || `End. #${aIdx + 2}`})`,
              ad.inteligenciaTatica?.operadorDrone,
              operationName
            )
          );
          addm.addTo(layer);
          markerIndexRef.current.set(`drone-${alvo.id || idx}-ad-${aIdx}`, addm);
        }
      });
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

    hospedagens.forEach((h, idx) => {
      if (h.lat == null || h.lng == null) return;
      const m = L.marker([Number(h.lat), Number(h.lng)], {
        icon: makeBadgeIcon('HOSP', '#7c3aed', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;max-width:250px;"><strong>Hospedagem: ${escapeHtml(
          h.nome || h.cidade || 'Pernoite'
        )}</strong><br/>${escapeHtml(h.endereco || '')}${
          h.cidade ? `<br/>${escapeHtml(h.cidade)}/${escapeHtml(h.uf || '')}` : ''
        }</div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`hospedagem-${h.id || idx}`, m);
    });

    locaisEncerramento.forEach((enc, idx) => {
      if (enc.lat == null || enc.lng == null) return;
      const m = L.marker([Number(enc.lat), Number(enc.lng)], {
        icon: makeBadgeIcon('ENC', '#0f766e', '#ffffff')
      }).bindPopup(
        `<div style="font-size:12px;line-height:1.4;max-width:250px;"><strong>Encerramento: ${escapeHtml(
          enc.nome || 'Delegacia / Plantão'
        )}</strong><br/>${escapeHtml(enc.endereco || '')}${
          enc.cidade ? `<br/>${escapeHtml(enc.cidade)}/${escapeHtml(enc.uf || '')}` : ''
        }</div>`
      );
      m.addTo(layer);
      markerIndexRef.current.set(`enc-${enc.id || idx}`, m);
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
  }, [
    briefingCoord,
    briefing,
    visibleTargets,
    hospitais,
    veterinarias,
    hospedagens,
    locaisEncerramento,
    localAeroportos,
    localPernoites,
    localPontos,
    operationName,
    unitMap,
    deptMap
  ]);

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
                {visibleDroneTargetsCount > 0 && (
                  <span className="text-sky-300 font-semibold"> • {visibleDroneTargetsCount} drone(s)</span>
                )}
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
                {
                  key: 'APOIO' as const,
                  label: `Apoio (${hospitais.length + veterinarias.length + hospedagens.length + locaisEncerramento.length})`
                }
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
                      const teamSiglas = resolveTeamSiglas(alvo.equipes);
                      const hasDrone = Boolean(alvo.inteligenciaTatica?.precisaDrones);
                      const droneOp = alvo.inteligenciaTatica?.operadorDrone;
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
                          {teamSiglas.length > 0 && (
                            <div className="text-[10px] text-amber-300 font-semibold">
                              Equipes: {teamSiglas.join(' · ')}
                            </div>
                          )}
                          {hasDrone && (
                            <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-[10px] text-sky-200">
                              <span className="inline-flex items-center gap-1 font-semibold truncate">
                                <Radio className="w-3 h-3 text-sky-300 shrink-0" />
                                <span className="truncate">
                                  Drone: {droneOp?.nome || 'Operador em solo'}
                                  {droneOp?.telefone ? ` · ${droneOp.telefone}` : ''}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  focusMarker(`drone-${alvo.id || idx}`, lat + 0.00018, lng + 0.00022);
                                }}
                                className="px-1.5 py-0.5 rounded bg-sky-500 text-slate-950 font-bold shrink-0"
                              >
                                Contato
                              </button>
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
                  {cidadeSugestaoPernoiteAereo?.municipio && (
                    <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-[11px] space-y-0.5">
                      <div className="text-[10px] font-extrabold uppercase text-indigo-300">
                        Cidade sugerida pela gerência para pernoite aéreo
                      </div>
                      <div className="font-bold text-slate-100">
                        {cidadeSugestaoPernoiteAereo.municipio}/{cidadeSugestaoPernoiteAereo.uf || 'MG'}
                      </div>
                    </div>
                  )}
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

                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <div className="text-[10px] font-extrabold uppercase text-violet-300 flex items-center gap-1">
                      <BedDouble className="w-3.5 h-3.5" /> Hospedagens / Pernoite ({hospedagens.length})
                    </div>
                    {hospedagens.length === 0 ? (
                      <div className="text-slate-500 text-[11px]">Nenhuma hospedagem cadastrada.</div>
                    ) : (
                      hospedagens.map((h, idx) => (
                        <div
                          key={h.id || idx}
                          onClick={() => {
                            if (h.lat != null && h.lng != null) {
                              focusMarker(`hospedagem-${h.id || idx}`, Number(h.lat), Number(h.lng));
                            }
                          }}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-violet-500/40 cursor-pointer"
                        >
                          <div className="font-bold text-slate-100">
                            {h.nome || h.cidade || `Hospedagem ${idx + 1}`}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {h.endereco || (h.cidade ? `${h.cidade}/${h.uf || ''}` : 'Sem endereço')}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <div className="text-[10px] font-extrabold uppercase text-teal-300 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5" /> Locais de Encerramento ({locaisEncerramento.length})
                    </div>
                    {locaisEncerramento.length === 0 ? (
                      <div className="text-slate-500 text-[11px]">Nenhum local de encerramento cadastrado.</div>
                    ) : (
                      locaisEncerramento.map((enc, idx) => (
                        <div
                          key={enc.id || idx}
                          onClick={() => {
                            if (enc.lat != null && enc.lng != null) {
                              focusMarker(`enc-${enc.id || idx}`, Number(enc.lat), Number(enc.lng));
                            }
                          }}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-teal-500/40 cursor-pointer"
                        >
                          <div className="font-bold text-slate-100">{enc.nome || `Local ${idx + 1}`}</div>
                          <div className="text-[11px] text-slate-400">
                            {enc.endereco || (enc.cidade ? `${enc.cidade}/${enc.uf || ''}` : 'Sem endereço')}
                          </div>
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
