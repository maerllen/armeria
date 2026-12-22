import React, { useState, useMemo } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  X,
  User as UserIcon,
  Home,
  MapPin,
  Crosshair,
  ShieldAlert,
  Car,
  Users,
  Navigation,
  MessageCircle,
  Dog,
  Check,
  Search,
  Lock,
  Upload,
  AlertTriangle,
  Building2,
  Compass,
  Radio
} from 'lucide-react';
import {
  PopAlvoEndereco,
  PopAlvoEnderecoItem,
  PopAlvoEquipe,
  PopAlvoInteligenciaTatica,
  PopOperadorDrone,
  PopAlvoPessoa,
  PopAlvoPrioridade,
  PopAlvoApreensaoTipo,
  PopAlvoTipoImovel,
  PopAlvoVeiculo,
  User,
  Unit,
  Department,
  EquipeUnidade,
  PopCidadeItem
} from '../types';
import {
  buildPopWhatsAppUrl,
  buildDroneOperatorWhatsAppUrl,
  PopWhatsAppViewerContext
} from '../utils/whatsappHelper';

const UFS_BR = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO'
];

const TIPO_IMOVEL_OPTIONS: Array<{ value: PopAlvoTipoImovel; label: string }> = [
  { value: 'CASA', label: 'Casa' },
  { value: 'CASA_GEMINADA', label: 'Casa Geminada' },
  { value: 'PREDIO', label: 'Prédio / Apartamento' },
  { value: 'COMERCIO', label: 'Comércio / Galpão' },
  { value: 'SITIO_CHACARA', label: 'Sítio / Chácara / Rural' },
  { value: 'OUTRO', label: 'Outro' }
];

const APREENSAO_OPTIONS: Array<{ value: PopAlvoApreensaoTipo; label: string }> = [
  { value: 'ELETRONICOS', label: 'Eletrônicos (celulares, notebooks, HDs)' },
  { value: 'ARMAS', label: 'Armas / Munições' },
  { value: 'INSTRUMENTOS_DIVERSOS', label: 'Instrumentos diversos (descrever)' }
];

const TIPO_IMOVEL_LABEL: Record<string, string> = {
  CASA: 'Casa',
  CASA_GEMINADA: 'Casa Geminada',
  PREDIO: 'Prédio / Apartamento',
  COMERCIO: 'Comércio / Galpão',
  SITIO_CHACARA: 'Sítio / Chácara',
  OUTRO: 'Outro'
};

const APREENSAO_LABEL: Record<string, string> = {
  ELETRONICOS: 'Eletrônicos',
  ARMAS: 'Armas',
  INSTRUMENTOS_DIVERSOS: 'Instrumentos diversos'
};

const createEmptyInteligencia = (): PopAlvoInteligenciaTatica => ({
  possuiArma: false,
  armaNivel: undefined,
  armaDescricao: '',
  interesseApreensao: [],
  apreensaoInstrumentosDescricao: '',
  presencaCriancas: false,
  presencaIdosos: false,
  presencaPcd: false,
  presencaAnimais: false,
  animaisDescricao: '',
  cercaEletrica: false,
  portaoDificilAcesso: false,
  observacoesVulneraveis: '',
  tipoImovel: undefined,
  andar: '',
  acessoDiferenciado: '',
  possuiRotasFuga: false,
  rotasFugaDescricao: '',
  precisaDrones: false,
  precisaPerimetro: false
});

const createEmptyPessoa = (): PopAlvoPessoa => ({
  id: `pes-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  nome: '',
  cpf: '',
  grauRisco: 'MEDIO',
  possuiMandadoBusca: false,
  tipoMandado: 'COM_MANDADO_PRISAO',
  possuiArma: false,
  armaNivel: undefined,
  armaDescricao: '',
  fotosAlvo: []
});

const createEmptyExtraAddress = (defaultCity = '', defaultUf = 'MG'): PopAlvoEnderecoItem => ({
  id: `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  rotulo: '',
  endereco: '',
  cidade: defaultCity,
  uf: defaultUf,
  lat: null,
  lng: null,
  possuiMandadoBusca: false,
  solicitarApoioCanino: false,
  informacoesComplementares: '',
  guia: null,
  fotosImovel: [],
  veiculos: [],
  inteligenciaTatica: createEmptyInteligencia(),
  equipes: []
});

const createEmptyAlvo = (
  prioridade: PopAlvoPrioridade,
  defaultCity = '',
  defaultUf = 'MG'
): PopAlvoEndereco => ({
  id: `alvo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  prioridadeAlvo: prioridade,
  endereco: '',
  cidade: defaultCity,
  uf: defaultUf,
  lat: null,
  lng: null,
  possuiMandadoBusca: prioridade === 'IMOVEL',
  solicitarApoioCanino: false,
  informacoesComplementares: '',
  guia: null,
  fotosImovel: [],
  veiculos: [],
  inteligenciaTatica: createEmptyInteligencia(),
  enderecosAdicionais: [],
  pessoas: [createEmptyPessoa()],
  equipes: []
});

const getHighestRisk = (alvo: PopAlvoEndereco): 'BAIXO' | 'MEDIO' | 'ALTO' => {
  const levels = [
    ...(alvo.pessoas || []).map((p) => p.grauRisco || 'MEDIO'),
    ...(alvo.periculosidades || [])
  ];
  if (levels.includes('ALTO')) return 'ALTO';
  if (levels.includes('MEDIO')) return 'MEDIO';
  return 'BAIXO';
};

const getMandadoLabel = (tipo?: string) => {
  if (tipo === 'COM_MANDADO_PRISAO' || tipo === 'PRISAO') return 'Mandado de Prisão';
  if (tipo === 'MANDADO_APREENSAO_MENOR' || tipo === 'APREENSAO_MENOR')
    return 'Mandado de Apreensão (Menor)';
  return 'Sem Mandado de Prisão';
};

interface PopAlvosBlocosEditorProps {
  alvos: PopAlvoEndereco[];
  mode: 'view' | 'edit';
  supportMode?: boolean;
  restrictTeamsToSupportScope?: boolean;
  supportCanAssignDepartmentUnits?: boolean;
  defaultSupportUnitId?: string;
  operationName?: string;
  viewerContext?: PopWhatsAppViewerContext | null;
  defaultCity?: string;
  defaultUf?: string;
  cidadesOperacao?: PopCidadeItem[];
  currentUser?: User | null;
  allUnits?: Unit[];
  allDepartments?: Department[];
  allUsers?: User[];
  unitOperationalTeams?: EquipeUnidade[];
  onChange?: (nextAlvos: PopAlvoEndereco[]) => void;
  onGeocodeAddress?: (
    uf: string,
    cidade: string,
    endereco: string
  ) => Promise<{ lat: number; lng: number; formattedAddress?: string } | null>;
  onOpenMapPicker?: (
    initialLat: number | null,
    initialLng: number | null,
    onPicked: (lat: number, lng: number, formattedAddress?: string) => void
  ) => void;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const PopAlvosBlocosEditor: React.FC<PopAlvosBlocosEditorProps> = ({
  alvos,
  mode,
  supportMode = false,
  restrictTeamsToSupportScope,
  supportCanAssignDepartmentUnits = true,
  defaultSupportUnitId = '',
  operationName = 'Operação Policial',
  viewerContext,
  defaultCity = '',
  defaultUf = 'MG',
  cidadesOperacao = [],
  currentUser,
  allUnits = [],
  allDepartments = [],
  allUsers = [],
  unitOperationalTeams = [],
  onChange,
  onGeocodeAddress,
  onOpenMapPicker,
  onNotify
}) => {
  const [editingDraft, setEditingDraft] = useState<PopAlvoEndereco | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [viewingAlvo, setViewingAlvo] = useState<{ alvo: PopAlvoEndereco; index: number } | null>(null);
  const [geocodingKey, setGeocodingKey] = useState<string | null>(null);
  const [showPriorityPicker, setShowPriorityPicker] = useState(false);

  const currentUnit = useMemo(
    () => allUnits.find((u) => u.id === currentUser?.unitId) || null,
    [allUnits, currentUser?.unitId]
  );
  const currentDeptId = currentUnit?.departmentId || currentUser?.departmentId || '';
  const currentDept = useMemo(
    () => allDepartments.find((d) => d.id === currentDeptId) || null,
    [allDepartments, currentDeptId]
  );

  // Units belonging to the user's department (used for Support POP allocation and same-dept allocation)
  const sameDeptUnits = useMemo(
    () =>
      allUnits
        .filter((u) => !currentDeptId || u.departmentId === currentDeptId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allUnits, currentDeptId]
  );

  // External departments (excluding user's own department)
  const externalDepartments = useMemo(
    () =>
      allDepartments
        .filter((d) => d.id !== currentDeptId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allDepartments, currentDeptId]
  );

  // Candidate guides: users in the creator's department / unit
  const candidateGuides = useMemo(() => {
    const unitIdsInDept = new Set(sameDeptUnits.map((u) => u.id));
    return allUsers
      .filter((u) => {
        if (!u || !u.id) return false;
        if (currentUser?.unitId && u.unitId === currentUser.unitId) return true;
        if (currentDeptId && (u.departmentId === currentDeptId || (u.unitId && unitIdsInDept.has(u.unitId)))) {
          return true;
        }
        return false;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allUsers, sameDeptUnits, currentUser?.unitId, currentDeptId]);

  const effectiveDefaultCity = defaultCity || cidadesOperacao?.[0]?.municipio || '';
  const effectiveDefaultUf = defaultUf || cidadesOperacao?.[0]?.uf || 'MG';

  const openNewTargetModal = (prioridade: PopAlvoPrioridade) => {
    setShowPriorityPicker(false);
    setEditingIndex(null);
    setEditingDraft(createEmptyAlvo(prioridade, effectiveDefaultCity, effectiveDefaultUf));
  };

  const openEditTargetModal = (alvo: PopAlvoEndereco, idx: number) => {
    const clone: PopAlvoEndereco = JSON.parse(JSON.stringify(alvo));
    if (!clone.prioridadeAlvo) clone.prioridadeAlvo = 'IMOVEL';
    if (!clone.inteligenciaTatica) clone.inteligenciaTatica = createEmptyInteligencia();
    if (!Array.isArray(clone.veiculos)) clone.veiculos = [];
    if (!Array.isArray(clone.enderecosAdicionais)) clone.enderecosAdicionais = [];
    if (!Array.isArray(clone.pessoas) || clone.pessoas.length === 0) {
      clone.pessoas = [createEmptyPessoa()];
    }
    if (!Array.isArray(clone.equipes)) clone.equipes = [];
    setEditingIndex(idx);
    setEditingDraft(clone);
  };

  const handleDeleteBlock = (idx: number) => {
    if (!onChange) return;
    const next = alvos.filter((_, i) => i !== idx);
    onChange(next);
  };

  const validateAndSaveDraft = () => {
    if (!editingDraft || !onChange) return;

    // Validate tactical intel requirements on primary & extra addresses (when not supportMode)
    if (!supportMode) {
      const checkIntel = (intel: PopAlvoInteligenciaTatica | undefined, label: string): string | null => {
        if (!intel) return null;
        if (intel.possuiArma && !intel.armaNivel) {
          return `${label}: ao informar que possui arma, selecione se é Suspeita ou Certeza.`;
        }
        if (
          Array.isArray(intel.interesseApreensao) &&
          intel.interesseApreensao.includes('INSTRUMENTOS_DIVERSOS') &&
          !String(intel.apreensaoInstrumentosDescricao || '').trim()
        ) {
          return `${label}: descreva os "Instrumentos diversos" de interesse para apreensão.`;
        }
        return null;
      };

      const errPrimary = checkIntel(editingDraft.inteligenciaTatica, 'Endereço Principal');
      if (errPrimary) {
        onNotify?.('error', errPrimary);
        return;
      }

      for (let i = 0; i < (editingDraft.pessoas || []).length; i++) {
        const p = editingDraft.pessoas[i];
        if (p.possuiArma && !p.armaNivel) {
          onNotify?.(
            'error',
            `Pessoa #${i + 1}${p.nome ? ` (${p.nome})` : ''}: ao informar que possui arma, selecione Suspeita ou Certeza.`
          );
          return;
        }
      }

      for (let i = 0; i < (editingDraft.enderecosAdicionais || []).length; i++) {
        const addr = editingDraft.enderecosAdicionais![i];
        const errExtra = checkIntel(addr.inteligenciaTatica, `Endereço Adicional #${i + 2}`);
        if (errExtra) {
          onNotify?.('error', errExtra);
          return;
        }
      }
    }

    const next = [...alvos];
    if (editingIndex === null) {
      next.push(editingDraft);
    } else {
      next[editingIndex] = editingDraft;
    }
    onChange(next);
    setEditingDraft(null);
    setEditingIndex(null);
  };

  const handlePhotoUpload = (
    files: FileList | null,
    onLoaded: (dataUrls: string[]) => void
  ) => {
    if (!files || files.length === 0) return;
    const readers: Promise<string>[] = [];
    Array.from(files)
      .slice(0, 6)
      .forEach((file) => {
        readers.push(
          new Promise((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
            r.onerror = () => resolve('');
            r.readAsDataURL(file);
          })
        );
      });
    Promise.all(readers).then((urls) => {
      const valid = urls.filter(Boolean);
      if (valid.length > 0) onLoaded(valid);
    });
  };

  const renderWhatsAppLink = (phone?: string | null, label?: string, recipientCargo?: string | null) => {
    if (!phone) return null;
    const url = buildPopWhatsAppUrl(phone, viewerContext, operationName, recipientCargo);
    if (!url) {
      return <span className="font-mono text-xs text-slate-300 tabular-nums">{phone}</span>;
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={`Abrir WhatsApp com ${label || phone}`}
        className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 underline decoration-emerald-500/40 font-mono text-xs tabular-nums transition"
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{phone}</span>
      </a>
    );
  };

  // Helper to render the reusable tactical intelligence panel for an address
  const renderTacticalIntelEditor = (
    intel: PopAlvoInteligenciaTatica,
    onUpdateIntel: (patch: Partial<PopAlvoInteligenciaTatica>) => void
  ) => {
    const selectedApreensoes = Array.isArray(intel.interesseApreensao) ? intel.interesseApreensao : [];
    const toggleApreensao = (item: PopAlvoApreensaoTipo) => {
      const next = selectedApreensoes.includes(item)
        ? selectedApreensoes.filter((x) => x !== item)
        : [...selectedApreensoes, item];
      onUpdateIntel({ interesseApreensao: next });
    };

    return (
      <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
          <ShieldAlert className="w-4 h-4" />
          Inteligência Tática, Riscos, Apreensão e Características do Imóvel
        </div>

        {/* Armamento */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Possui arma no imóvel / alvo?
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onUpdateIntel({ possuiArma: true, armaNivel: intel.armaNivel || 'SUSPEITA' })}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border transition ${
                  intel.possuiArma
                    ? 'bg-red-500/20 border-red-500 text-red-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Sim
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateIntel({ possuiArma: false, armaNivel: undefined, armaDescricao: '' })
                }
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border transition ${
                  !intel.possuiArma
                    ? 'bg-slate-800 border-slate-500 text-slate-100'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Não
              </button>
            </div>
          </div>

          {intel.possuiArma && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Grau de Confirmação (Obrigatório)
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateIntel({ armaNivel: 'SUSPEITA' })}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border transition ${
                      intel.armaNivel === 'SUSPEITA'
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Suspeita
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateIntel({ armaNivel: 'CERTEZA' })}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border transition ${
                      intel.armaNivel === 'CERTEZA'
                        ? 'bg-red-500/25 border-red-500 text-red-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Certeza
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Detalhes da Arma (opcional)
                </label>
                <input
                  type="text"
                  value={intel.armaDescricao || ''}
                  onChange={(e) => onUpdateIntel({ armaDescricao: e.target.value })}
                  placeholder="Ex.: Pistola 9mm, espingarda..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:border-amber-500 outline-none"
                />
              </div>
            </>
          )}
        </div>

        {/* Interesse em Apreensão de Objetos */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Interesse em Apreensão de Objetos
          </label>
          <div className="flex flex-wrap gap-2">
            {APREENSAO_OPTIONS.map((opt) => {
              const active = selectedApreensoes.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleApreensao(opt.value)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition ${
                    active
                      ? 'bg-sky-500/20 border-sky-500 text-sky-200 font-semibold'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  {opt.label}
                </button>
              );
            })}
          </div>
          {selectedApreensoes.includes('INSTRUMENTOS_DIVERSOS') && (
            <input
              type="text"
              value={intel.apreensaoInstrumentosDescricao || ''}
              onChange={(e) => onUpdateIntel({ apreensaoInstrumentosDescricao: e.target.value })}
              placeholder="Descreva os instrumentos diversos de interesse para apreensão (obrigatório)..."
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-sky-500/60 text-xs text-slate-100 focus:border-sky-400 outline-none"
            />
          )}
        </div>

        {/* Presença de Vulneráveis e Riscos no Imóvel */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Presença de Vulneráveis e Barreiras / Riscos
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {[
              { key: 'presencaCriancas', label: 'Crianças' },
              { key: 'presencaIdosos', label: 'Idosos' },
              { key: 'presencaPcd', label: 'PCD / Nec. Especiais' },
              { key: 'presencaAnimais', label: 'Animais (cachorros etc.)' },
              { key: 'cercaEletrica', label: 'Cerca elétrica' },
              { key: 'portaoDificilAcesso', label: 'Portão de difícil acesso' }
            ].map((item) => {
              const checked = Boolean((intel as any)[item.key]);
              return (
                <label
                  key={item.key}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition ${
                    checked
                      ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => onUpdateIntel({ [item.key]: e.target.checked } as any)}
                    className="rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-0"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>
          {intel.presencaAnimais && (
            <input
              type="text"
              value={intel.animaisDescricao || ''}
              onChange={(e) => onUpdateIntel({ animaisDescricao: e.target.value })}
              placeholder="Descreva os animais (ex.: 2 cães Pitbull no quintal)..."
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
            />
          )}
          <input
            type="text"
            value={intel.observacoesVulneraveis || ''}
            onChange={(e) => onUpdateIntel({ observacoesVulneraveis: e.target.value })}
            placeholder="Observações sobre vulneráveis, portões, câmeras ou obstáculos..."
            className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
          />
        </div>

        {/* Características do Imóvel e Necessidades Táticas */}
        <div className="space-y-3 pt-2 border-t border-slate-800/80">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Características do Imóvel e Necessidades Táticas
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Tipo de Imóvel</label>
              <select
                value={intel.tipoImovel || ''}
                onChange={(e) =>
                  onUpdateIntel({
                    tipoImovel: (e.target.value || undefined) as PopAlvoTipoImovel | undefined
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
              >
                <option value="">Selecionar tipo...</option>
                {TIPO_IMOVEL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Andar / Complemento</label>
              <input
                type="text"
                value={intel.andar || ''}
                onChange={(e) => onUpdateIntel({ andar: e.target.value })}
                placeholder="Ex.: 3º andar, Apto 302, Fundos..."
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Acesso Diferenciado</label>
              <input
                type="text"
                value={intel.acessoDiferenciado || ''}
                onChange={(e) => onUpdateIntel({ acessoDiferenciado: e.target.value })}
                placeholder="Ex.: Beco lateral, escadaria, guarita..."
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <label
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer ${
                intel.possuiRotasFuga
                  ? 'bg-red-500/15 border-red-500/60 text-red-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={Boolean(intel.possuiRotasFuga)}
                onChange={(e) => onUpdateIntel({ possuiRotasFuga: e.target.checked })}
                className="rounded border-slate-600 bg-slate-950 text-red-500"
              />
              <span>Possui rotas de fuga</span>
            </label>
            <label
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer ${
                intel.precisaDrones
                  ? 'bg-sky-500/15 border-sky-500/60 text-sky-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={Boolean(intel.precisaDrones)}
                onChange={(e) => onUpdateIntel({ precisaDrones: e.target.checked })}
                className="rounded border-slate-600 bg-slate-950 text-sky-500"
              />
              <span>Necessário uso de drones</span>
            </label>
            <label
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer ${
                intel.precisaPerimetro
                  ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={Boolean(intel.precisaPerimetro)}
                onChange={(e) => onUpdateIntel({ precisaPerimetro: e.target.checked })}
                className="rounded border-slate-600 bg-slate-950 text-amber-500"
              />
              <span>Necessário fazer perímetro</span>
            </label>
          </div>
          {intel.possuiRotasFuga && (
            <input
              type="text"
              value={intel.rotasFugaDescricao || ''}
              onChange={(e) => onUpdateIntel({ rotasFugaDescricao: e.target.value })}
              placeholder="Descreva as rotas de fuga (muro nos fundos, mata, telhados vizinhos...)..."
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-red-500/40 text-xs text-slate-100 outline-none"
            />
          )}
          {intel.precisaDrones && (
            <div className="bg-sky-500/10 border border-sky-500/40 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  <Radio className="w-3.5 h-3.5" />
                  <span>Operador de Drone em Solo (Segurança de Voo)</span>
                </div>
                <span className="text-[10px] text-sky-200/80">
                  Aparecerá no mapa aéreo com botão de contato rápido para baixar o drone
                </span>
              </div>

              {allUsers.length > 0 && (
                <div>
                  <label className="block text-[10px] uppercase text-slate-400 mb-1">
                    Selecionar policial cadastrado (opcional)
                  </label>
                  <select
                    value={intel.operadorDrone?.userId || ''}
                    onChange={(e) => {
                      const uid = e.target.value;
                      if (!uid) {
                        onUpdateIntel({
                          operadorDrone: intel.operadorDrone
                            ? { ...intel.operadorDrone, userId: undefined }
                            : null
                        });
                        return;
                      }
                      const u = allUsers.find((usr) => usr.id === uid);
                      if (!u) return;
                      const unitObj = allUnits.find((un) => un.id === u.unitId);
                      const deptObj = allDepartments.find(
                        (d) => d.id === (u.departmentId || unitObj?.departmentId)
                      );
                      const sigla =
                        [deptObj?.sigla, unitObj?.sigla].filter(Boolean).join('/') ||
                        unitObj?.name ||
                        deptObj?.name ||
                        '';
                      const nextOp: PopOperadorDrone = {
                        userId: u.id,
                        nome: u.name,
                        cargo: u.cargo || '',
                        telefone: u.telefone || '',
                        unidadeSigla: sigla,
                        observacao: intel.operadorDrone?.observacao || ''
                      };
                      onUpdateIntel({ operadorDrone: nextOp });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                  >
                    <option value="">-- Selecionar operador cadastrado ou digitar abaixo --</option>
                    {allUsers.map((u) => {
                      const unitObj = allUnits.find((un) => un.id === u.unitId);
                      return (
                        <option key={u.id} value={u.id}>
                          {u.name} {u.cargo ? `(${u.cargo})` : ''}
                          {unitObj?.sigla ? ` · ${unitObj.sigla}` : ''}
                          {u.telefone ? ` · ${u.telefone}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={intel.operadorDrone?.nome || ''}
                  onChange={(e) =>
                    onUpdateIntel({
                      operadorDrone: {
                        ...(intel.operadorDrone || { nome: '' }),
                        nome: e.target.value
                      }
                    })
                  }
                  placeholder="Nome do operador de drone em solo"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                />
                <input
                  type="text"
                  value={intel.operadorDrone?.cargo || ''}
                  onChange={(e) =>
                    onUpdateIntel({
                      operadorDrone: {
                        ...(intel.operadorDrone || { nome: '' }),
                        cargo: e.target.value
                      }
                    })
                  }
                  placeholder="Cargo (ex: Investigador)"
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                />
                <input
                  type="text"
                  value={intel.operadorDrone?.telefone || ''}
                  onChange={(e) =>
                    onUpdateIntel({
                      operadorDrone: {
                        ...(intel.operadorDrone || { nome: '' }),
                        telefone: e.target.value
                      }
                    })
                  }
                  placeholder="Telefone / WhatsApp com DDD"
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-sky-500/50 text-xs text-slate-100 font-mono outline-none"
                />
                <input
                  type="text"
                  value={intel.operadorDrone?.unidadeSigla || ''}
                  onChange={(e) =>
                    onUpdateIntel({
                      operadorDrone: {
                        ...(intel.operadorDrone || { nome: '' }),
                        unidadeSigla: e.target.value
                      }
                    })
                  }
                  placeholder="Unidade (sigla)"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                />
              </div>
              <input
                type="text"
                value={intel.operadorDrone?.observacao || ''}
                onChange={(e) =>
                  onUpdateIntel({
                    operadorDrone: {
                      ...(intel.operadorDrone || { nome: '' }),
                      observacao: e.target.value
                    }
                  })
                }
                placeholder="Observação do drone (ex: modelo, altitude estimada, frequência/canal de rádio)..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  // Helper to render Vehicles list editor
  const renderVehiclesEditor = (
    veiculos: PopAlvoVeiculo[],
    onUpdateVehicles: (next: PopAlvoVeiculo[]) => void
  ) => (
    <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
          <Car className="w-4 h-4 text-sky-400" />
          Veículos Alvo / Vinculados ({veiculos.length})
        </span>
        <button
          type="button"
          onClick={() =>
            onUpdateVehicles([
              ...veiculos,
              {
                id: `veh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                placa: '',
                modeloMarca: '',
                cor: '',
                observacao: ''
              }
            ])
          }
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-medium transition"
        >
          <Plus className="w-3.5 h-3.5" />
          Adicionar Veículo
        </button>
      </div>
      {veiculos.length === 0 ? (
        <p className="text-xs text-slate-500">Nenhum veículo vinculado a este alvo/endereço.</p>
      ) : (
        <div className="space-y-2">
          {veiculos.map((v, vIdx) => (
            <div
              key={v.id || vIdx}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-900/90 border border-slate-800 rounded-lg p-2.5"
            >
              <input
                type="text"
                value={v.placa || ''}
                onChange={(e) => {
                  const next = [...veiculos];
                  next[vIdx] = { ...v, placa: e.target.value.toUpperCase() };
                  onUpdateVehicles(next);
                }}
                placeholder="Placa (ABC1D23)"
                className="sm:col-span-2 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 outline-none"
              />
              <input
                type="text"
                value={v.modeloMarca || ''}
                onChange={(e) => {
                  const next = [...veiculos];
                  next[vIdx] = { ...v, modeloMarca: e.target.value };
                  onUpdateVehicles(next);
                }}
                placeholder="Marca / Modelo (ex.: Honda Civic)"
                className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
              />
              <input
                type="text"
                value={v.cor || ''}
                onChange={(e) => {
                  const next = [...veiculos];
                  next[vIdx] = { ...v, cor: e.target.value };
                  onUpdateVehicles(next);
                }}
                placeholder="Cor"
                className="sm:col-span-2 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
              />
              <input
                type="text"
                value={v.observacao || ''}
                onChange={(e) => {
                  const next = [...veiculos];
                  next[vIdx] = { ...v, observacao: e.target.value };
                  onUpdateVehicles(next);
                }}
                placeholder="Obs. (blindado, adesivo...)"
                className="sm:col-span-3 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={() => onUpdateVehicles(veiculos.filter((_, idx) => idx !== vIdx))}
                className="sm:col-span-1 p-1.5 rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                title="Remover veículo"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // Helper to render Team/Unit allocation per address
  const renderTeamsAllocationEditor = (
    equipes: PopAlvoEquipe[],
    onUpdateEquipes: (next: PopAlvoEquipe[]) => void
  ) => {
    const isSupportTeamScope = restrictTeamsToSupportScope ?? supportMode;
    const defaultSupportUnitObj =
      defaultSupportUnitId
        ? allUnits.find((u) => u.id === defaultSupportUnitId) || null
        : null;
    const addTeamSlot = (origem: 'UNIDADE' | 'DEPARTAMENTO' | 'EXTERNO') => {
      const preUnit =
        origem === 'UNIDADE'
          ? currentUnit
          : origem === 'DEPARTAMENTO' && isSupportTeamScope && defaultSupportUnitObj
          ? defaultSupportUnitObj
          : null;
      const base: PopAlvoEquipe = {
        id: `eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        origem,
        equipeNome:
          preUnit?.name ||
          (origem === 'UNIDADE'
            ? currentUnit?.name || 'Equipe da Unidade'
            : origem === 'DEPARTAMENTO'
            ? 'Unidade do Departamento'
            : 'Departamento Externo'),
        unitId: preUnit?.id || (origem === 'UNIDADE' ? currentUser?.unitId || '' : ''),
        unitName: preUnit?.name || (origem === 'UNIDADE' ? currentUnit?.name || '' : ''),
        departmentId: preUnit?.departmentId || (origem !== 'EXTERNO' ? currentDeptId : ''),
        departmentName:
          (preUnit?.departmentId
            ? allDepartments.find((d) => d.id === preUnit.departmentId)?.name
            : undefined) || (origem !== 'EXTERNO' ? currentDept?.name || '' : ''),
        quantidadePoliciais: isSupportTeamScope ? 4 : undefined,
        membros: []
      };
      onUpdateEquipes([...equipes, base]);
    };

    return (
      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-amber-400" />
            Equipes / Unidades neste Endereço ({equipes.length})
          </span>
          <div className="flex flex-wrap gap-1.5">
            {isSupportTeamScope ? (
              <button
                type="button"
                onClick={() => addTeamSlot(supportCanAssignDepartmentUnits ? 'DEPARTAMENTO' : 'UNIDADE')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-semibold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                {supportCanAssignDepartmentUnits ? 'Alocar Unidade do Departamento' : 'Equipe da Unidade'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => addTeamSlot('UNIDADE')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-medium transition"
                >
                  <Plus className="w-3 h-3" />
                  Equipe da Unidade
                </button>
                <button
                  type="button"
                  onClick={() => addTeamSlot('DEPARTAMENTO')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-medium transition"
                >
                  <Plus className="w-3 h-3" />
                  Unidade do Dept.
                </button>
                <button
                  type="button"
                  onClick={() => addTeamSlot('EXTERNO')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-medium transition"
                >
                  <Plus className="w-3 h-3" />
                  Depto. Externo
                </button>
              </>
            )}
          </div>
        </div>

        {equipes.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhuma equipe ou unidade designada neste endereço.</p>
        ) : (
          <div className="space-y-2">
            {equipes.map((eq, eqIdx) => (
              <div
                key={eq.id || eqIdx}
                className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {eq.origem === 'EXTERNO'
                      ? 'Departamento Externo (apenas nome do departamento)'
                      : eq.origem === 'DEPARTAMENTO'
                      ? 'Unidade do Departamento'
                      : 'Equipe da Unidade'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateEquipes(equipes.filter((_, i) => i !== eqIdx))}
                    className="text-red-400 hover:text-red-300 text-xs inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remover
                  </button>
                </div>

                {eq.origem === 'EXTERNO' && !isSupportTeamScope ? (
                  <select
                    value={eq.departmentId || ''}
                    onChange={(e) => {
                      const dept = externalDepartments.find((d) => d.id === e.target.value);
                      const next = [...equipes];
                      next[eqIdx] = {
                        ...eq,
                        departmentId: dept?.id || '',
                        departmentName: dept?.name || '',
                        unitId: '',
                        unitName: '',
                        equipeNome: dept ? (dept.code ? `${dept.code} - ${dept.name}` : dept.name) : ''
                      };
                      onUpdateEquipes(next);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
                  >
                    <option value="">Selecione o departamento externo...</option>
                    {externalDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code ? `${d.code} — ${d.name}` : d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-400 mb-0.5">
                        {eq.origem === 'UNIDADE' && !isSupportTeamScope && unitOperationalTeams.length > 0
                          ? 'Equipe Operacional / Unidade'
                          : 'Unidade'}
                      </label>
                      {eq.origem === 'UNIDADE' && !isSupportTeamScope && unitOperationalTeams.length > 0 ? (
                        <select
                          value={eq.equipeUnidadeId || ''}
                          onChange={(e) => {
                            const team = unitOperationalTeams.find((t) => t.id === e.target.value);
                            const next = [...equipes];
                            if (team) {
                              const members = (team.membros || []).map((m) => {
                                const found = allUsers.find((u) => u.id === m.userId);
                                return {
                                  userId: m.userId,
                                  name: found?.name || m.name || '',
                                  masp: found?.masp || m.masp || '',
                                  cargo: found?.cargo || m.cargo || ''
                                };
                              });
                              next[eqIdx] = {
                                ...eq,
                                equipeUnidadeId: team.id,
                                equipeNome: team.nome,
                                unitId: currentUser?.unitId || '',
                                unitName: currentUnit?.name || '',
                                departmentId: currentDeptId,
                                departmentName: currentDept?.name || '',
                                membros: members
                              };
                            } else {
                              next[eqIdx] = { ...eq, equipeUnidadeId: '' };
                            }
                            onUpdateEquipes(next);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
                        >
                          <option value="">Selecione uma equipe da unidade...</option>
                          {unitOperationalTeams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nome} ({t.membros?.length || 0} membros)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          value={
                            isSupportTeamScope && !supportCanAssignDepartmentUnits
                              ? currentUser?.unitId || eq.unitId || ''
                              : eq.unitId || ''
                          }
                          disabled={isSupportTeamScope && !supportCanAssignDepartmentUnits}
                          onChange={(e) => {
                            const allowedUnits =
                              isSupportTeamScope && !supportCanAssignDepartmentUnits
                                ? sameDeptUnits.filter((u) => u.id === currentUser?.unitId)
                                : sameDeptUnits;
                            const unit = allowedUnits.find((u) => u.id === e.target.value);
                            const dept = allDepartments.find((d) => d.id === unit?.departmentId);
                            const next = [...equipes];
                            next[eqIdx] = {
                              ...eq,
                              unitId: unit?.id || '',
                              unitName: unit?.name || '',
                              equipeNome: unit?.name || eq.equipeNome,
                              departmentId: unit?.departmentId || currentDeptId,
                              departmentName: dept?.name || currentDept?.name || ''
                            };
                            onUpdateEquipes(next);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none disabled:opacity-70"
                        >
                          <option value="">Selecione a unidade...</option>
                          {(isSupportTeamScope && !supportCanAssignDepartmentUnits
                            ? sameDeptUnits.filter((u) => u.id === currentUser?.unitId)
                            : sameDeptUnits
                          ).map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">
                        Qtd. Policiais
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={eq.quantidadePoliciais ?? ''}
                        onChange={(e) => {
                          const val = e.target.value ? Math.max(1, Number(e.target.value)) : undefined;
                          const next = [...equipes];
                          next[eqIdx] = { ...eq, quantidadePoliciais: val };
                          onUpdateEquipes(next);
                        }}
                        placeholder="Ex.: 4"
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 tabular-nums outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Helper to render tactical summary line on cards & viewer
  const getTacticalTags = (alvo: PopAlvoEndereco): string[] => {
    if (alvo.sigiloso) return [];
    const tags: string[] = [];
    const allIntels = [
      alvo.inteligenciaTatica,
      ...((alvo.enderecosAdicionais || []).map((a) => a.inteligenciaTatica))
    ].filter(Boolean) as PopAlvoInteligenciaTatica[];

    const personHasCerteza = (alvo.pessoas || []).some((p) => p.possuiArma && p.armaNivel === 'CERTEZA');
    const personHasSuspeita = (alvo.pessoas || []).some((p) => p.possuiArma && p.armaNivel === 'SUSPEITA');
    const intelCerteza = allIntels.some((i) => i.possuiArma && i.armaNivel === 'CERTEZA');
    const intelSuspeita = allIntels.some((i) => i.possuiArma && i.armaNivel === 'SUSPEITA');

    if (personHasCerteza || intelCerteza) tags.push('Arma: Certeza');
    else if (personHasSuspeita || intelSuspeita) tags.push('Arma: Suspeita');

    const apreensoes = new Set<string>();
    allIntels.forEach((i) => (i.interesseApreensao || []).forEach((a) => apreensoes.add(APREENSAO_LABEL[a] || a)));
    if (apreensoes.size > 0) tags.push(`Apreensão: ${Array.from(apreensoes).join(', ')}`);

    if (allIntels.some((i) => i.precisaDrones)) tags.push('Drones');
    if (allIntels.some((i) => i.precisaPerimetro)) tags.push('Perímetro');
    if (allIntels.some((i) => i.possuiRotasFuga)) tags.push('Rotas de Fuga');
    if (allIntels.some((i) => i.presencaCriancas)) tags.push('Crianças');
    if (allIntels.some((i) => i.presencaIdosos)) tags.push('Idosos');
    if (allIntels.some((i) => i.presencaPcd)) tags.push('PCD');
    if (allIntels.some((i) => i.presencaAnimais)) tags.push('Animais');
    if (allIntels.some((i) => i.cercaEletrica)) tags.push('Cerca Elétrica');
    if (allIntels.some((i) => i.portaoDificilAcesso)) tags.push('Portão Difícil');
    if (alvo.inteligenciaTatica?.tipoImovel) {
      tags.push(TIPO_IMOVEL_LABEL[alvo.inteligenciaTatica.tipoImovel] || alvo.inteligenciaTatica.tipoImovel);
    }
    return tags;
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-amber-400" />
            Blocos de Alvos ({alvos.length})
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'edit' && !supportMode
              ? 'Crie blocos com prioridade Pessoa (múltiplos endereços) ou Imóvel (múltiplas pessoas), veículos e inteligência tática.'
              : supportMode
              ? 'Clique em "Alocar Unidades" em cada bloco para atribuir unidades e quantidade de policiais.'
              : 'Clique em "Ver Detalhes" em qualquer bloco para consultar inteligência completa, veículos, rotas e guias.'}
          </p>
        </div>

        {mode === 'edit' && !supportMode && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowPriorityPicker((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Novo Bloco de Alvo
            </button>
            {showPriorityPicker && (
              <div className="absolute right-0 mt-2 w-72 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2 z-30 space-y-1.5">
                <p className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Escolha a Prioridade do Alvo
                </p>
                <button
                  type="button"
                  onClick={() => openNewTargetModal('PESSOA')}
                  className="w-full text-left p-2.5 rounded-lg hover:bg-slate-800 transition flex items-start gap-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-4 h-4 text-amber-400" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-100">Prioridade: Pessoa</p>
                    <p className="text-[11px] text-slate-400">
                      Com/sem mandado de prisão e múltiplos endereços para busca simultânea.
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openNewTargetModal('IMOVEL')}
                  className="w-full text-left p-2.5 rounded-lg hover:bg-slate-800 transition flex items-start gap-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <Home className="w-4 h-4 text-sky-400" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-100">Prioridade: Imóvel</p>
                    <p className="text-[11px] text-slate-400">
                      Mandado de busca (Sim/Não) e múltiplas pessoas alvo no mesmo endereço.
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Cofres-Style Blocks Grid */}
      {alvos.length === 0 ? (
        <div className="bg-slate-950/40 border border-dashed border-slate-700 rounded-2xl p-8 text-center">
          <Crosshair className="w-9 h-9 text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-300">Nenhum bloco de alvo cadastrado.</p>
          {mode === 'edit' && !supportMode && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => openNewTargetModal('PESSOA')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-semibold transition"
              >
                <UserIcon className="w-3.5 h-3.5" />
                + Novo Alvo (Prioridade Pessoa)
              </button>
              <button
                type="button"
                onClick={() => openNewTargetModal('IMOVEL')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 text-xs font-semibold transition"
              >
                <Home className="w-3.5 h-3.5" />
                + Novo Alvo (Prioridade Imóvel)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {alvos.map((alvo, idx) => {
            const isPessoa = alvo.prioridadeAlvo === 'PESSOA';
            const highestRisk = getHighestRisk(alvo);
            const primaryPerson = alvo.pessoas?.[0];
            const totalAddresses = 1 + (alvo.enderecosAdicionais?.length || 0);
            const totalPeople = Math.max(1, alvo.pessoas?.length || alvo.quantidadeAlvosNoEndereco || 0);
            const totalVehicles =
              (alvo.veiculos?.length || 0) +
              (alvo.enderecosAdicionais || []).reduce((acc, ad) => acc + (ad.veiculos?.length || 0), 0);
            const allEquipes = [
              ...(alvo.equipes || []),
              ...((alvo.enderecosAdicionais || []).flatMap((ad) => ad.equipes || []))
            ];
            const hasK9 =
              Boolean(alvo.solicitarApoioCanino) ||
              (alvo.enderecosAdicionais || []).some((ad) => Boolean(ad.solicitarApoioCanino));
            const hasDrone =
              Boolean(alvo.inteligenciaTatica?.precisaDrones) ||
              (alvo.enderecosAdicionais || []).some((ad) => Boolean(ad.inteligenciaTatica?.precisaDrones));
            const tacticalTags = getTacticalTags(alvo);

            const riskColor =
              highestRisk === 'ALTO'
                ? 'text-red-400'
                : highestRisk === 'MEDIO'
                ? 'text-amber-400'
                : 'text-emerald-400';

            const blockTitle = alvo.sigiloso
              ? isPessoa
                ? `Alvo Pessoa #${idx + 1} (Sigiloso)`
                : `Imóvel Alvo #${idx + 1} (Sigiloso)`
              : isPessoa
              ? primaryPerson?.nome || `Alvo Pessoa #${idx + 1}`
              : alvo.endereco || `Imóvel #${idx + 1}`;

            const blockSubtitle = alvo.sigiloso
              ? `Liberação: ${alvo.desbloqueioEm || '30 min após briefing'}`
              : isPessoa
              ? `${getMandadoLabel(primaryPerson?.tipoMandado)} · ${
                  alvo.endereco ? `${alvo.endereco}${alvo.cidade ? `, ${alvo.cidade}` : ''}` : 'Endereço não informado'
                }`
              : `${alvo.cidade ? `${alvo.cidade}/${alvo.uf || 'MG'} · ` : ''}${
                  alvo.possuiMandadoBusca ? 'Com Mandado de Busca' : 'Sem Mandado de Busca'
                }`;

            return (
              <div
                key={alvo.id || idx}
                className="bg-slate-900 border border-slate-700/80 rounded-2xl p-5 flex flex-col justify-between space-y-4 shadow-sm hover:border-slate-500/80 transition"
              >
                <div className="space-y-3">
                  {/* Top Header matching ModuloCofre */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
                          isPessoa
                            ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                            : 'bg-sky-500/15 border-sky-500/30 text-sky-400'
                        }`}
                      >
                        {isPessoa ? <UserIcon className="w-5 h-5" /> : <Home className="w-5 h-5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                          <span className="font-bold text-slate-200">
                            ALVO #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>·</span>
                          <span className={isPessoa ? 'text-amber-400 font-semibold' : 'text-sky-400 font-semibold'}>
                            {isPessoa ? 'PESSOA' : 'IMÓVEL'}
                          </span>
                        </div>
                        <h5 className="text-sm font-bold text-slate-100 truncate mt-0.5" title={blockTitle}>
                          {blockTitle}
                        </h5>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className={`text-[11px] font-bold uppercase tracking-wider ${riskColor}`}>
                        Risco {highestRisk}
                      </span>
                      {hasK9 && (
                        <div className="text-[11px] text-amber-300 flex items-center justify-end gap-1 mt-0.5">
                          <Dog className="w-3 h-3" />
                          <span>K9</span>
                        </div>
                      )}
                      {hasDrone && !alvo.sigiloso && (
                        <div className="text-[11px] text-sky-300 flex items-center justify-end gap-1 mt-0.5">
                          <Radio className="w-3 h-3" />
                          <span>Drone</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Subtitle / Embargo */}
                  <p className="text-xs text-slate-400 line-clamp-2 flex items-start gap-1.5">
                    {alvo.sigiloso ? (
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <span>{blockSubtitle}</span>
                  </p>

                  {/* Key Metrics Strip (Cofre-style tabular-nums) */}
                  <div className="pt-3 border-t border-slate-800/80 grid grid-cols-4 gap-2 text-center">
                    <div>
                      <p className="text-[10px] uppercase text-slate-500">Endereços</p>
                      <p className="text-sm font-bold text-slate-100 tabular-nums">{totalAddresses}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-slate-500">Pessoas</p>
                      <p className="text-sm font-bold text-slate-100 tabular-nums">{totalPeople}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-slate-500">Veículos</p>
                      <p className="text-sm font-bold text-slate-100 tabular-nums">{totalVehicles}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-slate-500">Equipes</p>
                      <p className="text-sm font-bold text-sky-400 tabular-nums">{allEquipes.length}</p>
                    </div>
                  </div>

                  {/* Clean Metadata Summary (no pill spam, dot-separated) */}
                  {tacticalTags.length > 0 && (
                    <p className="text-[11px] text-slate-300 leading-relaxed pt-2 border-t border-slate-800/60">
                      {tacticalTags.join(' · ')}
                    </p>
                  )}

                  {/* Assigned Teams Compact Summary */}
                  {allEquipes.length > 0 && (
                    <div className="text-[11px] text-slate-400 pt-2 border-t border-slate-800/60 space-y-0.5">
                      {allEquipes.slice(0, 3).map((eq, eIdx) => (
                        <div key={eq.id || eIdx} className="flex items-center justify-between gap-2 truncate">
                          <span className="truncate text-slate-300">
                            {eq.origem === 'EXTERNO'
                              ? eq.departmentName || eq.equipeNome
                              : eq.unitName || eq.equipeNome || eq.departmentName}
                          </span>
                          <span className="text-slate-500 shrink-0 tabular-nums">
                            {eq.membros && eq.membros.length > 0
                              ? `${eq.membros.length} pol.`
                              : eq.quantidadePoliciais
                              ? `${eq.quantidadePoliciais} vag.`
                              : ''}
                          </span>
                        </div>
                      ))}
                      {allEquipes.length > 3 && (
                        <p className="text-slate-500">+{allEquipes.length - 3} equipe(s)</p>
                      )}
                    </div>
                  )}

                  {/* Guide with clickable WhatsApp */}
                  {alvo.guia && !alvo.sigiloso && (
                    <div className="pt-2 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="text-slate-400 truncate">
                        Guia: <strong className="text-slate-200">{alvo.guia.name}</strong>
                      </span>
                      {renderWhatsAppLink(alvo.guia.telefone, alvo.guia.name, alvo.guia.cargo)}
                    </div>
                  )}
                </div>

                {/* Bottom Action Bar matching ModuloCofre */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setViewingAlvo({ alvo, index: idx })}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Ver Detalhes
                  </button>

                  {mode === 'edit' && (
                    <button
                      type="button"
                      onClick={() => openEditTargetModal(alvo, idx)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {supportMode ? 'Alocar Unidades' : 'Editar'}
                    </button>
                  )}

                  {mode === 'edit' && !supportMode && (
                    <button
                      type="button"
                      onClick={() => handleDeleteBlock(idx)}
                      className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 transition"
                      title="Excluir bloco de alvo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL DE VISUALIZAÇÃO DETALHADA DO BLOCO DE ALVO                    */}
      {/* =================================================================== */}
      {viewingAlvo && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-amber-400">
                  ALVO #{String(viewingAlvo.index + 1).padStart(2, '0')} · PRIORIDADE:{' '}
                  {viewingAlvo.alvo.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMÓVEL'}
                </p>
                <h3 className="text-lg font-bold text-slate-100 mt-0.5">
                  {viewingAlvo.alvo.sigiloso
                    ? 'Detalhes Protegidos por Sigilo Operacional'
                    : viewingAlvo.alvo.prioridadeAlvo === 'PESSOA'
                    ? viewingAlvo.alvo.pessoas?.[0]?.nome || `Alvo #${viewingAlvo.index + 1}`
                    : viewingAlvo.alvo.endereco || `Imóvel #${viewingAlvo.index + 1}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingAlvo(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {viewingAlvo.alvo.sigiloso && (
                <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3.5 text-amber-200 flex items-center gap-2.5">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    Dados sensíveis (endereço exato, nomes, CPF, fotos, veículos e inteligência tática) serão liberados em{' '}
                    <strong>{viewingAlvo.alvo.desbloqueioEm || '30 min após o início do briefing'}</strong>.
                  </span>
                </div>
              )}

              {/* Pessoas Alvo */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Pessoas Alvo ({viewingAlvo.alvo.pessoas?.length || 0})
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(viewingAlvo.alvo.pessoas || []).map((p, pIdx) => (
                    <div
                      key={p.id || pIdx}
                      className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-100 text-sm">
                          {p.nome || `Pessoa #${pIdx + 1}`}
                        </span>
                        <span
                          className={`font-bold uppercase text-[11px] ${
                            p.grauRisco === 'ALTO'
                              ? 'text-red-400'
                              : p.grauRisco === 'MEDIO'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          Risco {p.grauRisco}
                        </span>
                      </div>
                      {!viewingAlvo.alvo.sigiloso && (
                        <>
                          <p className="text-slate-400">
                            CPF: <span className="font-mono text-slate-200">{p.cpf || 'Não informado'}</span>
                          </p>
                          <p className="text-slate-300">
                            {getMandadoLabel(p.tipoMandado)}
                            {p.possuiMandadoBusca ? ' · Com Mandado de Busca' : ''}
                          </p>
                          {p.possuiArma && (
                            <p className="text-red-300 font-semibold">
                              Arma: {p.armaNivel === 'CERTEZA' ? 'CERTEZA' : 'SUSPEITA'}
                              {p.armaDescricao ? ` — ${p.armaDescricao}` : ''}
                            </p>
                          )}
                          {Array.isArray(p.fotosAlvo) && p.fotosAlvo.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1.5">
                              {p.fotosAlvo.map((url, fIdx) => (
                                <img
                                  key={fIdx}
                                  src={url}
                                  alt={`Foto alvo ${pIdx + 1}`}
                                  className="w-16 h-16 object-cover rounded-lg border border-slate-700"
                                />
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Render primary + additional addresses */}
              {[
                {
                  title:
                    (viewingAlvo.alvo.enderecosAdicionais?.length || 0) > 0
                      ? 'Endereço #1 (Principal)'
                      : 'Endereço do Alvo',
                  endereco: viewingAlvo.alvo.endereco,
                  cidade: viewingAlvo.alvo.cidade,
                  uf: viewingAlvo.alvo.uf,
                  lat: viewingAlvo.alvo.lat,
                  lng: viewingAlvo.alvo.lng,
                  possuiMandadoBusca: viewingAlvo.alvo.possuiMandadoBusca,
                  solicitarApoioCanino: viewingAlvo.alvo.solicitarApoioCanino,
                  informacoesComplementares: viewingAlvo.alvo.informacoesComplementares,
                  guia: viewingAlvo.alvo.guia,
                  fotosImovel: viewingAlvo.alvo.fotosImovel,
                  veiculos: viewingAlvo.alvo.veiculos,
                  inteligenciaTatica: viewingAlvo.alvo.inteligenciaTatica,
                  equipes: viewingAlvo.alvo.equipes,
                  sigiloso: viewingAlvo.alvo.sigiloso
                },
                ...((viewingAlvo.alvo.enderecosAdicionais || []).map((ad, aIdx) => ({
                  title: ad.rotulo || `Endereço Adicional #${aIdx + 2}`,
                  ...ad
                })))
              ].map((loc, lIdx) => (
                <div
                  key={lIdx}
                  className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <span className="font-bold text-slate-100 text-sm flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-amber-400" />
                      {loc.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {!loc.sigiloso && (
                        <span className="text-slate-300 font-medium">
                          {loc.possuiMandadoBusca ? 'Com Mandado de Busca' : 'Sem Mandado de Busca'}
                        </span>
                      )}
                      {loc.solicitarApoioCanino && (
                        <span className="text-amber-300 font-semibold inline-flex items-center gap-1">
                          <Dog className="w-3.5 h-3.5" /> Apoio Canino
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-slate-200">
                      {loc.sigiloso
                        ? 'Endereço sigiloso'
                        : `${loc.endereco || '—'}${loc.cidade ? ` — ${loc.cidade}/${loc.uf || 'MG'}` : ''}`}
                    </p>
                    {!loc.sigiloso && loc.lat != null && loc.lng != null && (
                      <div className="flex items-center gap-2">
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 font-medium"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          Google Maps
                        </a>
                        <a
                          href={`https://waze.com/ul?ll=${loc.lat},${loc.lng}&navigate=yes`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 font-medium"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          Waze
                        </a>
                      </div>
                    )}
                  </div>

                  {!loc.sigiloso && loc.guia && (
                    <div className="flex flex-wrap items-center gap-2 text-slate-300 bg-slate-900/90 border border-slate-800 rounded-lg px-3 py-2">
                      <span className="text-slate-400">Guia de Navegação:</span>
                      <strong className="text-slate-100">{loc.guia.name}</strong>
                      <span className="text-slate-500">({loc.guia.cargo})</span>
                      {renderWhatsAppLink(loc.guia.telefone, loc.guia.name, loc.guia.cargo)}
                    </div>
                  )}

                  {/* Tactical Intel View */}
                  {!loc.sigiloso && loc.inteligenciaTatica && (
                    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                        Inteligência Tática e Características do Imóvel
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-300">
                        <p>
                          <strong>Armas:</strong>{' '}
                          {loc.inteligenciaTatica.possuiArma
                            ? `Sim (${loc.inteligenciaTatica.armaNivel === 'CERTEZA' ? 'Certeza' : 'Suspeita'})${
                                loc.inteligenciaTatica.armaDescricao ? ` — ${loc.inteligenciaTatica.armaDescricao}` : ''
                              }`
                            : 'Não informado / Não possui'}
                        </p>
                        <p>
                          <strong>Tipo do Imóvel:</strong>{' '}
                          {loc.inteligenciaTatica.tipoImovel
                            ? TIPO_IMOVEL_LABEL[loc.inteligenciaTatica.tipoImovel]
                            : 'Não informado'}
                          {loc.inteligenciaTatica.andar ? ` · Andar: ${loc.inteligenciaTatica.andar}` : ''}
                        </p>
                        {loc.inteligenciaTatica.acessoDiferenciado && (
                          <p className="sm:col-span-2">
                            <strong>Acesso diferenciado:</strong> {loc.inteligenciaTatica.acessoDiferenciado}
                          </p>
                        )}
                        {Array.isArray(loc.inteligenciaTatica.interesseApreensao) &&
                          loc.inteligenciaTatica.interesseApreensao.length > 0 && (
                            <p className="sm:col-span-2">
                              <strong>Apreensão de Objetos:</strong>{' '}
                              {loc.inteligenciaTatica.interesseApreensao
                                .map((a) =>
                                  a === 'INSTRUMENTOS_DIVERSOS' &&
                                  loc.inteligenciaTatica?.apreensaoInstrumentosDescricao
                                    ? `Instrumentos diversos (${loc.inteligenciaTatica.apreensaoInstrumentosDescricao})`
                                    : APREENSAO_LABEL[a] || a
                                )
                                .join(', ')}
                            </p>
                          )}
                        <p className="sm:col-span-2">
                          <strong>Vulneráveis / Riscos:</strong>{' '}
                          {[
                            loc.inteligenciaTatica.presencaCriancas && 'Crianças',
                            loc.inteligenciaTatica.presencaIdosos && 'Idosos',
                            loc.inteligenciaTatica.presencaPcd && 'PCD',
                            loc.inteligenciaTatica.presencaAnimais &&
                              `Animais${
                                loc.inteligenciaTatica.animaisDescricao
                                  ? ` (${loc.inteligenciaTatica.animaisDescricao})`
                                  : ''
                              }`,
                            loc.inteligenciaTatica.cercaEletrica && 'Cerca elétrica',
                            loc.inteligenciaTatica.portaoDificilAcesso && 'Portão de difícil acesso'
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Nenhum sinalizado'}
                        </p>
                        {loc.inteligenciaTatica.observacoesVulneraveis && (
                          <p className="sm:col-span-2 text-slate-400">
                            Obs.: {loc.inteligenciaTatica.observacoesVulneraveis}
                          </p>
                        )}
                        <p className="sm:col-span-2">
                          <strong>Emprego Tático:</strong>{' '}
                          {[
                            loc.inteligenciaTatica.possuiRotasFuga &&
                              `Rotas de fuga${
                                loc.inteligenciaTatica.rotasFugaDescricao
                                  ? ` (${loc.inteligenciaTatica.rotasFugaDescricao})`
                                  : ''
                              }`,
                            loc.inteligenciaTatica.precisaDrones && 'Uso de Drones',
                            loc.inteligenciaTatica.precisaPerimetro && 'Montagem de Perímetro'
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Padrão'}
                        </p>
                      </div>
                      {loc.inteligenciaTatica.precisaDrones && (
                        <div className="mt-2 pt-2 border-t border-sky-500/30 flex flex-wrap items-center justify-between gap-2 text-sky-200 bg-sky-500/10 rounded-lg px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Radio className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span className="font-semibold text-sky-300">Operador de Drone em Solo:</span>
                            <span>
                              {loc.inteligenciaTatica.operadorDrone?.nome || 'Não informado'}
                              {loc.inteligenciaTatica.operadorDrone?.cargo
                                ? ` (${loc.inteligenciaTatica.operadorDrone.cargo})`
                                : ''}
                              {loc.inteligenciaTatica.operadorDrone?.unidadeSigla
                                ? ` · ${loc.inteligenciaTatica.operadorDrone.unidadeSigla}`
                                : ''}
                            </span>
                            {loc.inteligenciaTatica.operadorDrone?.observacao && (
                              <span className="text-sky-200/80">
                                — {loc.inteligenciaTatica.operadorDrone.observacao}
                              </span>
                            )}
                          </div>
                          {loc.inteligenciaTatica.operadorDrone?.telefone && (() => {
                            const droneUrl = buildDroneOperatorWhatsAppUrl(
                              loc.inteligenciaTatica.operadorDrone.telefone,
                              operationName,
                              `Alvo #${viewingAlvo.index + 1}`
                            );
                            return droneUrl ? (
                              <a
                                href={droneUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-mono font-semibold text-xs transition"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>{loc.inteligenciaTatica.operadorDrone.telefone}</span>
                              </a>
                            ) : (
                              <span className="font-mono text-xs text-slate-200">
                                {loc.inteligenciaTatica.operadorDrone.telefone}
                              </span>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Vehicles */}
                  {!loc.sigiloso && Array.isArray(loc.veiculos) && loc.veiculos.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                        Veículos Alvo ({loc.veiculos.length})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {loc.veiculos.map((v, vIdx) => (
                          <div
                            key={v.id || vIdx}
                            className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-200"
                          >
                            <span className="font-mono font-bold text-amber-300">{v.placa || 'S/ Placa'}</span>
                            {' · '}
                            <span>{v.modeloMarca || 'Modelo não inf.'}</span>
                            {v.cor ? ` · ${v.cor}` : ''}
                            {v.observacao && <p className="text-slate-400 text-[11px] mt-0.5">{v.observacao}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Teams */}
                  {Array.isArray(loc.equipes) && loc.equipes.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                        Equipes / Unidades Designadas ({loc.equipes.length})
                      </p>
                      <div className="space-y-1.5">
                        {loc.equipes.map((eq, eIdx) => (
                          <div
                            key={eq.id || eIdx}
                            className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 space-y-1"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-100">
                                {eq.origem === 'EXTERNO'
                                  ? `${eq.departmentName || eq.equipeNome} (Departamento Externo)`
                                  : `${eq.unitName || eq.equipeNome}${
                                      eq.departmentName ? ` · ${eq.departmentName}` : ''
                                    }`}
                              </span>
                              <span className="text-slate-400 tabular-nums">
                                {eq.membros && eq.membros.length > 0
                                  ? `${eq.membros.length} policial(is)`
                                  : eq.quantidadePoliciais
                                  ? `${eq.quantidadePoliciais} vaga(s)`
                                  : ''}
                              </span>
                            </div>
                            {eq.membros && eq.membros.length > 0 && (
                              <p className="text-slate-400">
                                {eq.membros.map((m) => `${m.name}${m.masp ? ` (${m.masp})` : ''}`).join(', ')}
                              </p>
                            )}
                            {eq.viaturas && eq.viaturas.length > 0 && (
                              <p className="text-slate-400">
                                Viaturas: {eq.viaturas.map((v) => v.placa).join(', ')}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!loc.sigiloso && loc.informacoesComplementares && (
                    <p className="text-slate-400">
                      <strong className="text-slate-300">Obs. do Imóvel:</strong> {loc.informacoesComplementares}
                    </p>
                  )}

                  {!loc.sigiloso && Array.isArray(loc.fotosImovel) && loc.fotosImovel.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {loc.fotosImovel.map((url, fIdx) => (
                        <img
                          key={fIdx}
                          src={url}
                          alt={`Foto imóvel ${fIdx + 1}`}
                          className="w-20 h-20 object-cover rounded-lg border border-slate-700"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL DE CRIAÇÃO / EDIÇÃO DO BLOCO DE ALVO                          */}
      {/* =================================================================== */}
      {editingDraft && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-6">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-100">
                  {supportMode
                    ? `Alocar Unidades — Alvo #${(editingIndex ?? 0) + 1}`
                    : editingIndex === null
                    ? 'Novo Bloco de Alvo'
                    : `Editar Bloco de Alvo #${editingIndex + 1}`}
                </h3>
                <p className="text-xs text-slate-400">
                  {supportMode
                    ? 'Informe as unidades do seu departamento e a quantidade de policiais para cada endereço deste alvo.'
                    : 'Configure prioridade, mandados, veículos, múltiplos endereços/pessoas e inteligência tática.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingDraft(null);
                  setEditingIndex(null);
                }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Priority Switcher (Gerência only) */}
              {!supportMode && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingDraft({ ...editingDraft, prioridadeAlvo: 'PESSOA' })}
                    className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                      editingDraft.prioridadeAlvo === 'PESSOA'
                        ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <UserIcon className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold">Prioridade: Pessoa</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Pessoa alvo (com/sem mandado de prisão) com 1 ou mais endereços onde pode ser localizada.
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDraft({ ...editingDraft, prioridadeAlvo: 'IMOVEL' })}
                    className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                      editingDraft.prioridadeAlvo !== 'PESSOA'
                        ? 'bg-sky-500/15 border-sky-500 text-slate-100'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Home className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold">Prioridade: Imóvel</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Imóvel com mandado de busca (Sim/Não) e 1 ou mais pessoas alvo vinculadas ao local.
                      </p>
                    </div>
                  </button>
                </div>
              )}

              {/* PESSOAS SECTION (Primary in PESSOA mode; multi-person in IMOVEL mode) */}
              {!supportMode && (
                <div className="bg-slate-950/50 border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <UserIcon className="w-4 h-4" />
                      {editingDraft.prioridadeAlvo === 'PESSOA'
                        ? 'Dados da Pessoa Alvo Principal'
                        : `Pessoas no Imóvel (${editingDraft.pessoas.length})`}
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingDraft({
                          ...editingDraft,
                          pessoas: [...editingDraft.pessoas, createEmptyPessoa()]
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Pessoa
                    </button>
                  </div>

                  <div className="space-y-3">
                    {editingDraft.pessoas.map((p, pIdx) => (
                      <div
                        key={p.id || pIdx}
                        className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-300">Pessoa #{pIdx + 1}</span>
                          {editingDraft.pessoas.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDraft({
                                  ...editingDraft,
                                  pessoas: editingDraft.pessoas.filter((_, i) => i !== pIdx)
                                })
                              }
                              className="text-red-400 hover:text-red-300 text-xs inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remover
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">Nome / Alcunha</label>
                            <input
                              type="text"
                              value={p.nome}
                              onChange={(e) => {
                                const next = [...editingDraft.pessoas];
                                next[pIdx] = { ...p, nome: e.target.value };
                                setEditingDraft({ ...editingDraft, pessoas: next });
                              }}
                              placeholder="Nome completo ou alcunha do alvo"
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">CPF</label>
                            <input
                              type="text"
                              value={p.cpf || ''}
                              onChange={(e) => {
                                const next = [...editingDraft.pessoas];
                                next[pIdx] = { ...p, cpf: e.target.value };
                                setEditingDraft({ ...editingDraft, pessoas: next });
                              }}
                              placeholder="000.000.000-00"
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Mandado de Prisão / Apreensão
                            </label>
                            <select
                              value={p.tipoMandado || 'SEM_MANDADO_PRISAO'}
                              onChange={(e) => {
                                const next = [...editingDraft.pessoas];
                                next[pIdx] = { ...p, tipoMandado: e.target.value as any };
                                setEditingDraft({ ...editingDraft, pessoas: next });
                              }}
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
                            >
                              <option value="COM_MANDADO_PRISAO">Com Mandado de Prisão</option>
                              <option value="MANDADO_APREENSAO_MENOR">Mandado de Apreensão (Menor)</option>
                              <option value="SEM_MANDADO_PRISAO">Sem Mandado de Prisão</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Periculosidade / Risco</label>
                            <select
                              value={p.grauRisco || 'MEDIO'}
                              onChange={(e) => {
                                const next = [...editingDraft.pessoas];
                                next[pIdx] = { ...p, grauRisco: e.target.value as any };
                                setEditingDraft({ ...editingDraft, pessoas: next });
                              }}
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
                            >
                              <option value="BAIXO">Baixo Risco</option>
                              <option value="MEDIO">Médio Risco</option>
                              <option value="ALTO">Alto Risco</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Alvo possui arma?
                            </label>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...editingDraft.pessoas];
                                  next[pIdx] = { ...p, possuiArma: true, armaNivel: p.armaNivel || 'SUSPEITA' };
                                  setEditingDraft({ ...editingDraft, pessoas: next });
                                }}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${
                                  p.possuiArma
                                    ? 'bg-red-500/20 border-red-500 text-red-200'
                                    : 'bg-slate-950 border-slate-700 text-slate-400'
                                }`}
                              >
                                Sim
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...editingDraft.pessoas];
                                  next[pIdx] = { ...p, possuiArma: false, armaNivel: undefined, armaDescricao: '' };
                                  setEditingDraft({ ...editingDraft, pessoas: next });
                                }}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${
                                  !p.possuiArma
                                    ? 'bg-slate-800 border-slate-500 text-slate-100'
                                    : 'bg-slate-950 border-slate-700 text-slate-400'
                                }`}
                              >
                                Não
                              </button>
                            </div>
                          </div>
                        </div>

                        {p.possuiArma && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">
                                Confirmação da Arma (Obrigatório)
                              </label>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...editingDraft.pessoas];
                                    next[pIdx] = { ...p, armaNivel: 'SUSPEITA' };
                                    setEditingDraft({ ...editingDraft, pessoas: next });
                                  }}
                                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${
                                    p.armaNivel === 'SUSPEITA'
                                      ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                                      : 'bg-slate-950 border-slate-700 text-slate-400'
                                  }`}
                                >
                                  Suspeita
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...editingDraft.pessoas];
                                    next[pIdx] = { ...p, armaNivel: 'CERTEZA' };
                                    setEditingDraft({ ...editingDraft, pessoas: next });
                                  }}
                                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${
                                    p.armaNivel === 'CERTEZA'
                                      ? 'bg-red-500/25 border-red-500 text-red-200'
                                      : 'bg-slate-950 border-slate-700 text-slate-400'
                                  }`}
                                >
                                  Certeza
                                </button>
                              </div>
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">Descrição da arma</label>
                              <input
                                type="text"
                                value={p.armaDescricao || ''}
                                onChange={(e) => {
                                  const next = [...editingDraft.pessoas];
                                  next[pIdx] = { ...p, armaDescricao: e.target.value };
                                  setEditingDraft({ ...editingDraft, pessoas: next });
                                }}
                                placeholder="Calibre / tipo..."
                                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
                              />
                            </div>
                          </div>
                        )}

                        {editingDraft.prioridadeAlvo !== 'PESSOA' && (
                          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(p.possuiMandadoBusca)}
                              onChange={(e) => {
                                const next = [...editingDraft.pessoas];
                                next[pIdx] = { ...p, possuiMandadoBusca: e.target.checked };
                                setEditingDraft({ ...editingDraft, pessoas: next });
                              }}
                              className="rounded border-slate-600 bg-slate-950 text-sky-500"
                            />
                            <span>Pessoa também vinculada a Mandado de Busca pessoal/domiciliar</span>
                          </label>
                        )}

                        {/* Fotos do alvo */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            Anexar Foto do Alvo
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              className="hidden"
                              onChange={(e) =>
                                handlePhotoUpload(e.target.files, (urls) => {
                                  const next = [...editingDraft.pessoas];
                                  next[pIdx] = {
                                    ...p,
                                    fotosAlvo: [...(p.fotosAlvo || []), ...urls]
                                  };
                                  setEditingDraft({ ...editingDraft, pessoas: next });
                                })
                              }
                            />
                          </label>
                          {(p.fotosAlvo || []).map((url, fIdx) => (
                            <div key={fIdx} className="relative group">
                              <img
                                src={url}
                                alt="Alvo"
                                className="w-12 h-12 object-cover rounded-lg border border-slate-700"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...editingDraft.pessoas];
                                  next[pIdx] = {
                                    ...p,
                                    fotosAlvo: (p.fotosAlvo || []).filter((_, i) => i !== fIdx)
                                  };
                                  setEditingDraft({ ...editingDraft, pessoas: next });
                                }}
                                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* PRIMARY ADDRESS SECTION */}
              <div className="bg-slate-950/50 border border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4" />
                    {editingDraft.prioridadeAlvo === 'PESSOA'
                      ? 'Endereço #1 (Principal para Localização)'
                      : 'Endereço do Imóvel Alvo'}
                  </h4>
                  {!supportMode && (
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingDraft.possuiMandadoBusca)}
                          onChange={(e) =>
                            setEditingDraft({ ...editingDraft, possuiMandadoBusca: e.target.checked })
                          }
                          className="rounded border-slate-600 bg-slate-950 text-sky-500"
                        />
                        <span>Mandado de Busca (Sim)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingDraft.solicitarApoioCanino)}
                          onChange={(e) =>
                            setEditingDraft({ ...editingDraft, solicitarApoioCanino: e.target.checked })
                          }
                          className="rounded border-slate-600 bg-slate-950 text-amber-500"
                        />
                        <Dog className="w-3.5 h-3.5" />
                        <span>Apoio Canino (K9)</span>
                      </label>
                    </div>
                  )}
                </div>

                {!supportMode ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-slate-400 mb-1">UF</label>
                        <select
                          value={editingDraft.uf || 'MG'}
                          onChange={(e) => setEditingDraft({ ...editingDraft, uf: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                        >
                          {UFS_BR.map((uf) => (
                            <option key={uf} value={uf}>
                              {uf}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] text-slate-400 mb-1">Cidade</label>
                        <input
                          type="text"
                          value={editingDraft.cidade || ''}
                          onChange={(e) => setEditingDraft({ ...editingDraft, cidade: e.target.value })}
                          placeholder="Município"
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Logradouro completo (Rua, Nº, Bairro)
                        </label>
                        <input
                          type="text"
                          value={editingDraft.endereco || ''}
                          onChange={(e) => setEditingDraft({ ...editingDraft, endereco: e.target.value })}
                          placeholder="Rua, número, bairro, ponto de referência..."
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onGeocodeAddress && (
                        <button
                          type="button"
                          disabled={geocodingKey === 'primary'}
                          onClick={async () => {
                            setGeocodingKey('primary');
                            try {
                              const geo = await onGeocodeAddress(
                                editingDraft.uf || 'MG',
                                editingDraft.cidade || '',
                                editingDraft.endereco || ''
                              );
                              if (geo) {
                                setEditingDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        lat: geo.lat,
                                        lng: geo.lng,
                                        endereco: geo.formattedAddress || prev.endereco
                                      }
                                    : prev
                                );
                              }
                            } finally {
                              setGeocodingKey(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-medium"
                        >
                          <Search className="w-3.5 h-3.5" />
                          {geocodingKey === 'primary' ? 'Localizando...' : 'Localizar Endereço'}
                        </button>
                      )}
                      {onOpenMapPicker && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenMapPicker(
                              editingDraft.lat ?? null,
                              editingDraft.lng ?? null,
                              (lat, lng, formattedAddress) =>
                                setEditingDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        lat,
                                        lng,
                                        endereco: formattedAddress || prev.endereco
                                      }
                                    : prev
                                )
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-medium"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Marcar no Mapa
                        </button>
                      )}
                      {editingDraft.lat != null && editingDraft.lng != null && (
                        <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                          GPS: {Number(editingDraft.lat).toFixed(5)}, {Number(editingDraft.lng).toFixed(5)}
                        </span>
                      )}
                    </div>

                    {/* Guide picker for primary address */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Guia de Navegação até este Endereço (Unidade/Dept.)
                        </label>
                        <select
                          value={editingDraft.guia?.userId || ''}
                          onChange={(e) => {
                            const u = candidateGuides.find((x) => x.id === e.target.value);
                            setEditingDraft({
                              ...editingDraft,
                              guia: u
                                ? {
                                    userId: u.id,
                                    name: u.name,
                                    masp: u.masp,
                                    cargo: u.cargo,
                                    telefone: u.phone || ''
                                  }
                                : null
                            });
                          }}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                        >
                          <option value="">Sem guia específico</option>
                          {candidateGuides.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.cargo} · {u.masp})
                            </option>
                          ))}
                        </select>
                      </div>
                      {editingDraft.guia && (
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Telefone / WhatsApp do Guia
                          </label>
                          <input
                            type="text"
                            value={editingDraft.guia.telefone || ''}
                            onChange={(e) =>
                              setEditingDraft({
                                ...editingDraft,
                                guia: editingDraft.guia
                                  ? { ...editingDraft.guia, telefone: e.target.value }
                                  : null
                              })
                            }
                            placeholder="(31) 99999-9999"
                            className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100 outline-none"
                          />
                        </div>
                      )}
                    </div>

                    {/* Tactical Intel Primary */}
                    {renderTacticalIntelEditor(
                      editingDraft.inteligenciaTatica || createEmptyInteligencia(),
                      (patch) =>
                        setEditingDraft({
                          ...editingDraft,
                          inteligenciaTatica: {
                            ...(editingDraft.inteligenciaTatica || createEmptyInteligencia()),
                            ...patch
                          }
                        })
                    )}

                    {/* Vehicles Primary */}
                    {renderVehiclesEditor(editingDraft.veiculos || [], (nextV) =>
                      setEditingDraft({ ...editingDraft, veiculos: nextV })
                    )}

                    {/* Fotos Imóvel + Obs */}
                    <div className="space-y-2">
                      <input
                        type="text"
                        maxLength={300}
                        value={editingDraft.informacoesComplementares || ''}
                        onChange={(e) =>
                          setEditingDraft({ ...editingDraft, informacoesComplementares: e.target.value })
                        }
                        placeholder="Informações complementares do imóvel (até 300 caracteres)..."
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          Fotos do Imóvel / Fachada
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(e) =>
                              handlePhotoUpload(e.target.files, (urls) =>
                                setEditingDraft({
                                  ...editingDraft,
                                  fotosImovel: [...(editingDraft.fotosImovel || []), ...urls]
                                })
                              )
                            }
                          />
                        </label>
                        {(editingDraft.fotosImovel || []).map((url, fIdx) => (
                          <div key={fIdx} className="relative">
                            <img
                              src={url}
                              alt="Imóvel"
                              className="w-12 h-12 object-cover rounded-lg border border-slate-700"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDraft({
                                  ...editingDraft,
                                  fotosImovel: (editingDraft.fotosImovel || []).filter((_, i) => i !== fIdx)
                                })
                              }
                              className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">
                    {editingDraft.sigiloso
                      ? 'Endereço protegido por sigilo operacional'
                      : `${editingDraft.endereco || '—'}${
                          editingDraft.cidade ? ` — ${editingDraft.cidade}/${editingDraft.uf || 'MG'}` : ''
                        }`}
                  </p>
                )}

                {/* Equipes / Unidades Primary */}
                {renderTeamsAllocationEditor(editingDraft.equipes || [], (nextEq) =>
                  setEditingDraft({ ...editingDraft, equipes: nextEq })
                )}
              </div>

              {/* MULTIPLE ADDRESSES SECTION (Highlighted in PESSOA mode, also available whenever extra addresses exist) */}
              {(editingDraft.prioridadeAlvo === 'PESSOA' ||
                (editingDraft.enderecosAdicionais && editingDraft.enderecosAdicionais.length > 0)) && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4" />
                        Endereços Adicionais para a Mesma Pessoa ({editingDraft.enderecosAdicionais?.length || 0})
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Permite direcionar unidades diferentes para endereços distintos em busca do mesmo alvo.
                      </p>
                    </div>
                    {!supportMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingDraft({
                            ...editingDraft,
                            enderecosAdicionais: [
                              ...(editingDraft.enderecosAdicionais || []),
                              createEmptyExtraAddress(effectiveDefaultCity, effectiveDefaultUf)
                            ]
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-semibold transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar Outro Endereço
                      </button>
                    )}
                  </div>

                  {(editingDraft.enderecosAdicionais || []).map((extraAddr, aIdx) => {
                    const updateExtra = (patch: Partial<PopAlvoEnderecoItem>) => {
                      const list = [...(editingDraft.enderecosAdicionais || [])];
                      list[aIdx] = { ...extraAddr, ...patch };
                      setEditingDraft({ ...editingDraft, enderecosAdicionais: list });
                    };
                    return (
                      <div
                        key={extraAddr.id || aIdx}
                        className="bg-slate-950/60 border border-slate-700/80 rounded-2xl p-4 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                          <span className="text-xs font-bold text-slate-200">
                            Endereço Adicional #{aIdx + 2}
                          </span>
                          <div className="flex items-center gap-3">
                            {!supportMode && (
                              <>
                                <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(extraAddr.possuiMandadoBusca)}
                                    onChange={(e) => updateExtra({ possuiMandadoBusca: e.target.checked })}
                                    className="rounded border-slate-600 bg-slate-950 text-sky-500"
                                  />
                                  <span>Mandado de Busca</span>
                                </label>
                                <label className="inline-flex items-center gap-1.5 text-xs text-amber-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(extraAddr.solicitarApoioCanino)}
                                    onChange={(e) => updateExtra({ solicitarApoioCanino: e.target.checked })}
                                    className="rounded border-slate-600 bg-slate-950 text-amber-500"
                                  />
                                  <span>K9</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingDraft({
                                      ...editingDraft,
                                      enderecosAdicionais: (editingDraft.enderecosAdicionais || []).filter(
                                        (_, i) => i !== aIdx
                                      )
                                    })
                                  }
                                  className="text-red-400 hover:text-red-300 text-xs inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remover
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {!supportMode ? (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                              <div className="sm:col-span-3">
                                <label className="block text-[11px] text-slate-400 mb-1">
                                  Rótulo (opcional)
                                </label>
                                <input
                                  type="text"
                                  value={extraAddr.rotulo || ''}
                                  onChange={(e) => updateExtra({ rotulo: e.target.value })}
                                  placeholder="Ex.: Casa da mãe, Trabalho"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] text-slate-400 mb-1">UF</label>
                                <select
                                  value={extraAddr.uf || 'MG'}
                                  onChange={(e) => updateExtra({ uf: e.target.value })}
                                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                                >
                                  {UFS_BR.map((uf) => (
                                    <option key={uf} value={uf}>
                                      {uf}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="sm:col-span-3">
                                <label className="block text-[11px] text-slate-400 mb-1">Cidade</label>
                                <input
                                  type="text"
                                  value={extraAddr.cidade || ''}
                                  onChange={(e) => updateExtra({ cidade: e.target.value })}
                                  placeholder="Município"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                                />
                              </div>
                              <div className="sm:col-span-4">
                                <label className="block text-[11px] text-slate-400 mb-1">Logradouro</label>
                                <input
                                  type="text"
                                  value={extraAddr.endereco || ''}
                                  onChange={(e) => updateExtra({ endereco: e.target.value })}
                                  placeholder="Rua, nº, bairro..."
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {onGeocodeAddress && (
                                <button
                                  type="button"
                                  disabled={geocodingKey === `extra-${aIdx}`}
                                  onClick={async () => {
                                    setGeocodingKey(`extra-${aIdx}`);
                                    try {
                                      const geo = await onGeocodeAddress(
                                        extraAddr.uf || 'MG',
                                        extraAddr.cidade || '',
                                        extraAddr.endereco || ''
                                      );
                                      if (geo) {
                                        updateExtra({
                                          lat: geo.lat,
                                          lng: geo.lng,
                                          endereco: geo.formattedAddress || extraAddr.endereco
                                        });
                                      }
                                    } finally {
                                      setGeocodingKey(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-medium"
                                >
                                  <Search className="w-3.5 h-3.5" />
                                  {geocodingKey === `extra-${aIdx}` ? 'Localizando...' : 'Localizar'}
                                </button>
                              )}
                              {onOpenMapPicker && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenMapPicker(
                                      extraAddr.lat ?? null,
                                      extraAddr.lng ?? null,
                                      (lat, lng, formattedAddress) =>
                                        updateExtra({
                                          lat,
                                          lng,
                                          endereco: formattedAddress || extraAddr.endereco
                                        })
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-medium"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  Marcar no Mapa
                                </button>
                              )}
                              {extraAddr.lat != null && extraAddr.lng != null && (
                                <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                                  GPS: {Number(extraAddr.lat).toFixed(5)}, {Number(extraAddr.lng).toFixed(5)}
                                </span>
                              )}
                            </div>

                            {/* Guide for extra address */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] text-slate-400 mb-1">Guia deste Endereço</label>
                                <select
                                  value={extraAddr.guia?.userId || ''}
                                  onChange={(e) => {
                                    const u = candidateGuides.find((x) => x.id === e.target.value);
                                    updateExtra({
                                      guia: u
                                        ? {
                                            userId: u.id,
                                            name: u.name,
                                            masp: u.masp,
                                            cargo: u.cargo,
                                            telefone: u.phone || ''
                                          }
                                        : null
                                    });
                                  }}
                                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
                                >
                                  <option value="">Sem guia específico</option>
                                  {candidateGuides.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name} ({u.cargo} · {u.masp})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              {extraAddr.guia && (
                                <div>
                                  <label className="block text-[11px] text-slate-400 mb-1">
                                    Telefone / WhatsApp do Guia
                                  </label>
                                  <input
                                    type="text"
                                    value={extraAddr.guia.telefone || ''}
                                    onChange={(e) =>
                                      updateExtra({
                                        guia: extraAddr.guia
                                          ? { ...extraAddr.guia, telefone: e.target.value }
                                          : null
                                      })
                                    }
                                    placeholder="(31) 99999-9999"
                                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100 outline-none"
                                  />
                                </div>
                              )}
                            </div>

                            {renderTacticalIntelEditor(
                              extraAddr.inteligenciaTatica || createEmptyInteligencia(),
                              (patch) =>
                                updateExtra({
                                  inteligenciaTatica: {
                                    ...(extraAddr.inteligenciaTatica || createEmptyInteligencia()),
                                    ...patch
                                  }
                                })
                            )}

                            {renderVehiclesEditor(extraAddr.veiculos || [], (nextV) =>
                              updateExtra({ veiculos: nextV })
                            )}
                          </>
                        ) : (
                          <p className="text-xs text-slate-400">
                            {extraAddr.sigiloso
                              ? extraAddr.rotulo || `Endereço Adicional #${aIdx + 2} (Sigiloso)`
                              : `${extraAddr.endereco || '—'}${
                                  extraAddr.cidade ? ` — ${extraAddr.cidade}/${extraAddr.uf || 'MG'}` : ''
                                }`}
                          </p>
                        )}

                        {renderTeamsAllocationEditor(extraAddr.equipes || [], (nextEq) =>
                          updateExtra({ equipes: nextEq })
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-end gap-3 bg-slate-900/95">
              <button
                type="button"
                onClick={() => {
                  setEditingDraft(null);
                  setEditingIndex(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={validateAndSaveDraft}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shadow-sm"
              >
                Salvar Bloco de Alvo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
