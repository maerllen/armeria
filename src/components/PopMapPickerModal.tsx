import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { storage } from '../services/storage';
import { PopGeocodeCandidate } from '../types';
import {
  MapPin,
  Search,
  X,
  CheckCircle2,
  Loader2,
  Layers,
  Crosshair
} from 'lucide-react';

export interface PopMapPickerModalProps {
  title: string;
  initialAddress?: string;
  initialCity?: string;
  initialUf?: string;
  initialLat?: number | null;
  initialLng?: number | null;
  onClose: () => void;
  onConfirm: (result: {
    lat: number;
    lng: number;
    formattedAddress: string;
    cidade?: string;
    uf?: string;
  }) => void;
}

const DEFAULT_LAT = -19.9167;
const DEFAULT_LNG = -43.9345;

const createPinIcon = () =>
  L.divIcon({
    className: 'pop-leaflet-pin',
    html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#f59e0b;border:3px solid #0f172a;transform:rotate(-45deg);box-shadow:0 3px 10px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#0f172a;"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28]
  });

export const PopMapPickerModal: React.FC<PopMapPickerModalProps> = ({
  title,
  initialAddress = '',
  initialCity = '',
  initialUf = 'MG',
  initialLat = null,
  initialLng = null,
  onClose,
  onConfirm
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);

  const hasInitialCoords =
    initialLat != null &&
    initialLng != null &&
    Number.isFinite(Number(initialLat)) &&
    Number.isFinite(Number(initialLng));

  const [lat, setLat] = useState<number | null>(hasInitialCoords ? Number(initialLat) : null);
  const [lng, setLng] = useState<number | null>(hasInitialCoords ? Number(initialLng) : null);
  const [resolvedAddress, setResolvedAddress] = useState<string>(initialAddress || '');
  const [resolvedCity, setResolvedCity] = useState<string>(initialCity || '');
  const [resolvedUf, setResolvedUf] = useState<string>(initialUf || 'MG');

  const [searchQuery, setSearchQuery] = useState<string>(initialAddress || '');
  const [searching, setSearching] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [candidates, setCandidates] = useState<PopGeocodeCandidate[]>([]);
  const [searchError, setSearchError] = useState<string>('');
  const [layerMode, setLayerMode] = useState<'street' | 'satellite'>('street');

  const placeOrMoveMarker = (newLat: number, newLng: number, zoom?: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([newLat, newLng]);
    } else {
      const m = L.marker([newLat, newLng], {
        draggable: true,
        icon: createPinIcon()
      }).addTo(map);
      m.on('dragend', () => {
        const pos = m.getLatLng();
        handlePointSelected(pos.lat, pos.lng, true);
      });
      markerRef.current = m;
    }
    if (zoom != null) {
      map.setView([newLat, newLng], zoom, { animate: true });
    } else {
      map.panTo([newLat, newLng], { animate: true });
    }
  };

  const handlePointSelected = async (
    pickedLat: number,
    pickedLng: number,
    shouldReverse = true
  ) => {
    const cleanLat = Number(pickedLat.toFixed(6));
    const cleanLng = Number(pickedLng.toFixed(6));
    setLat(cleanLat);
    setLng(cleanLng);
    placeOrMoveMarker(cleanLat, cleanLng);

    if (shouldReverse) {
      setReversing(true);
      try {
        const res = await storage.reverseGeocodeForPop(cleanLat, cleanLng);
        if (res.success && res.formattedAddress) {
          setResolvedAddress(res.formattedAddress);
          if (res.cidade) setResolvedCity(res.cidade);
          if (res.uf) setResolvedUf(res.uf);
        }
      } finally {
        setReversing(false);
      }
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const startLat = hasInitialCoords ? Number(initialLat) : DEFAULT_LAT;
    const startLng = hasInitialCoords ? Number(initialLng) : DEFAULT_LNG;
    const startZoom = hasInitialCoords ? 17 : 12;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: startZoom,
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

    streetLayer.addTo(map);
    streetLayerRef.current = streetLayer;
    satLayerRef.current = satLayer;
    mapInstanceRef.current = map;

    if (hasInitialCoords) {
      placeOrMoveMarker(startLat, startLng, 17);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      handlePointSelected(e.latlng.lat, e.latlng.lng, true);
    });

    // Ajusta dimensões após renderização no modal
    setTimeout(() => {
      map.invalidateSize();
    }, 150);

    // Se ainda não possui coordenadas mas temos endereço ou cidade, centraliza automaticamente
    if (!hasInitialCoords && (initialAddress.trim() || initialCity.trim())) {
      const autoQuery = initialAddress.trim() || `${initialCity.trim()}, ${initialUf || 'MG'}`;
      storage
        .geocodeAddressForPop(autoQuery, {
          cidade: initialCity,
          uf: initialUf,
          limit: 5
        })
        .then(res => {
          if (res.success && res.lat != null && res.lng != null && mapInstanceRef.current) {
            const zoom = initialAddress.trim() ? 16 : 13;
            mapInstanceRef.current.setView([res.lat, res.lng], zoom);
            if (initialAddress.trim()) {
              setLat(Number(res.lat.toFixed(6)));
              setLng(Number(res.lng.toFixed(6)));
              placeOrMoveMarker(res.lat, res.lng, zoom);
              if (res.formattedAddress) setResolvedAddress(res.formattedAddress);
              if (res.candidates && res.candidates.length > 1) {
                setCandidates(res.candidates);
              }
            }
          }
        })
        .catch(() => {});
    }

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      streetLayerRef.current = null;
      satLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setSearchError('');
    setCandidates([]);
    try {
      const res = await storage.geocodeAddressForPop(q, {
        cidade: resolvedCity || initialCity,
        uf: resolvedUf || initialUf,
        limit: 5
      });
      if (!res.success || res.lat == null || res.lng == null) {
        setSearchError(res.error || 'Endereço não localizado. Clique diretamente no mapa para marcar o ponto exato.');
        return;
      }
      const list: PopGeocodeCandidate[] =
        res.candidates && res.candidates.length > 0
          ? res.candidates
          : [{ lat: res.lat, lng: res.lng, formattedAddress: res.formattedAddress || q }];
      setCandidates(list);
      const first = list[0];
      setLat(Number(first.lat.toFixed(6)));
      setLng(Number(first.lng.toFixed(6)));
      setResolvedAddress(first.formattedAddress);
      if (first.city) setResolvedCity(first.city);
      if (first.state) setResolvedUf(first.state);
      placeOrMoveMarker(first.lat, first.lng, 17);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectCandidate = (c: PopGeocodeCandidate) => {
    setLat(Number(c.lat.toFixed(6)));
    setLng(Number(c.lng.toFixed(6)));
    setResolvedAddress(c.formattedAddress);
    if (c.city) setResolvedCity(c.city);
    if (c.state) setResolvedUf(c.state);
    placeOrMoveMarker(c.lat, c.lng, 18);
    setCandidates([]);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl text-xs">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="font-extrabold text-sm text-slate-100 truncate">{title}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLayerMode(m => (m === 'street' ? 'satellite' : 'street'))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>{layerMode === 'street' ? 'Ver Satélite' : 'Ver Ruas'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barra de busca no mapa */}
        <div className="p-3 border-b border-slate-800 space-y-2 bg-slate-900">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearch();
                }
              }}
              placeholder="Buscar logradouro completo, número, bairro, cidade (Ex: Av. Afonso Pena, 1500, Centro, Belo Horizonte)"
              className="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
            />
            <button
              type="button"
              disabled={searching}
              onClick={handleSearch}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold inline-flex items-center gap-1.5"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Localizar</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              Clique em qualquer ponto do mapa ou arraste o marcador para definir o local exato e preencher o logradouro completo.
            </span>
          </div>

          {searchError && (
            <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
              {searchError}
            </div>
          )}

          {candidates.length > 1 && (
            <div className="space-y-1 max-h-32 overflow-y-auto bg-slate-950 border border-slate-700 rounded-xl p-2">
              <div className="text-[10px] font-bold uppercase text-slate-400 px-1">
                Selecione o endereço exato encontrado ({candidates.length}):
              </div>
              {candidates.map((c, idx) => (
                <button
                  key={`${c.lat}-${c.lng}-${idx}`}
                  type="button"
                  onClick={() => handleSelectCandidate(c)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-amber-500/15 text-slate-200 hover:text-amber-200 transition flex items-center justify-between gap-2"
                >
                  <span className="truncate">{c.formattedAddress}</span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {c.lat.toFixed(5)}, {c.lng.toFixed(5)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Mapa Leaflet interativo */}
        <div className="relative flex-1 min-h-[320px] sm:min-h-[380px] bg-slate-950">
          <div ref={mapContainerRef} className="w-full h-full min-h-[320px] sm:min-h-[380px]" />
        </div>

        {/* Rodapé com endereço resolvido + coordenadas + confirmar */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-950/90 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
            <div className="md:col-span-8">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Endereço Completo Selecionado {reversing ? '(obtendo logradouro...)' : ''}
              </label>
              <input
                type="text"
                value={resolvedAddress}
                onChange={e => setResolvedAddress(e.target.value)}
                placeholder="Logradouro completo (pode complementar nº / apartamento / referência)"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Coordenadas Exatas
              </label>
              <div className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-emerald-300">
                {lat != null && lng != null
                  ? `${lat.toFixed(6)}, ${lng.toFixed(6)}`
                  : 'Clique no mapa para marcar'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={lat == null || lng == null}
              onClick={() => {
                if (lat == null || lng == null) return;
                onConfirm({
                  lat,
                  lng,
                  formattedAddress: resolvedAddress.trim() || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
                  cidade: resolvedCity,
                  uf: resolvedUf
                });
              }}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-extrabold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirmar Localização</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
