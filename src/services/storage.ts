import {
  User,
  Department,
  Unit,
  EquipeEscalaTipo,
  EquipeTipoCadastro,
  EquipeTipoNome,
  EquipeSubequipe,
  FeriasTipo,
  UsuarioFerias,
  UsuarioFeriasColetivaRegistro,
  UsuarioAfastamento,
  PlantaoBinomio,
  PlantaoGrupoLivre,
  PlantaoEscalaModoExibicao,
  PlantaoRemanejamentoFerias,
  PlantaoEscalaConfig,
  RelatorioPlantaoConfig,
  RelatorioPlantaoEquipeApoio,
  RelatorioPlantaoEscalaEspecial,
  RelatorioPlantaoImagem,
  RelatorioPlantaoImportWarning,
  RelatorioPlantaoIntegrante,
  RelatorioPlantaoNumeroPreview,
  RelatorioPlantaoOrigem,
  RelatorioPlantaoRecord,
  RelatorioPlantaoReserva,
  RelatorioPlantaoSinopseModo,
  RelatorioPlantaoTopicoItem,
  RelatorioPlantaoTurno,
  RelatorioPlantaoViaturaItem,
  VaultSpace,
  Caliber,
  AmmunitionStock,
  AmmunitionMovement,
  Weapon,
  Movement,
  Course,
  AuditLog,
  AcademyCourse,
  CftpAdequacaoDetalhesResponse,
  CftpAdequacaoResumo,
  WeaponBox,
  WeaponBoxReplacement,
  CourseClass,
  CourseMovement,
  LessonPlan,
  CftpLessonWeapon,
  AvailableWeaponType,
  AlunoTurma,
  AlunoAula,
  CalendarRecord,
  EquipeCalendario,
  ProfessorEquipe,
  AuxiliarTabelaEquipe,
  EquipeProfessoresCursoFormacao,
  CctCalendarioAula,
  DisponibilidadeProfessorInteriorCftp,
  TurmaCftp,
  AlunoTurmaCftp,
  DesignacaoEquipeTurmaCftp,
  Certificado,
  WeaponTransfer,
  WeaponTransferItem,
  TipoMaterial,
  Material,
  CautelaMaterial,
  WeaponMaintenance,
  ExternalWorkshop,
  WeaponShotRecord,
  WeaponCustodyMovement,
  Explosivo,
  MovimentacaoExplosivo,
  TipoExplosivo,
  SubtipoExplosivo,
  FabricanteExplosivo,
  isUserExplosivista,
  CanilFisico,
  Cachorro,
  ProdutoVeterinario,
  MovimentacaoVeterinaria,
  RelatorioTreinamentoCanil,
  TopicoTreinamentoCanilConfig,
  DetalhesCompletosCachorro,
  RelatorioOperacaoCanil,
  RelatorioTreinamentoPolicial,
  RelatorioOperacaoPolicial,
  RelatorioOperacaoCat,
  ViaturaUnidade,
  AeronaveUnidade,
  EquipeUnidade,
  CautelaArma,
  CautelaMunicao,
  AmmoTransfer,
  ExplosivoTransfer,
  MaterialTransfer,
  UserRole,
  CategoriaDesempenho,
  DesempenhoMarcador,
  DesempenhoAtividade,
  DesempenhoGrupo,
  DesempenhoResultado,
  GestaoCursosCaixa,
  GestaoCursosRemessa,
  GestaoCursosPaneArma,
  GestaoCursosDefeitoTipo,
  GestaoCursosAulaSessao,
  GestaoCursosPermuta,
  GestaoCursosHoraAula,
  GestaoCursosFolhaConfig,
  GestaoCursosFolhaParametroAnual,
  FolhaHourLimits,
  setActiveFolhaHourLimitsMap,
  getActiveFolhaHourLimits,
  TeacherLevel,
  LessonExamType,
  LessonExamShotSpec,
  LessonExamTimeRule,
  PopOperacional,
  PopHospedagem
} from '../types';
import { isCourseExpired } from '../utils/masks';
import {
  buildUnitOperatorLookupFromFrontendState,
  hydrateRelatorioOperacaoOperators
} from '../utils/historicalOperatorHydration';

export interface AppState {
  currentUser: User | null;
  users: User[];
  departments: Department[];
  units: Unit[];
  vaultSpaces: VaultSpace[];
  calibers: Caliber[];
  ammoStocks: AmmunitionStock[];
  ammoMovements: AmmunitionMovement[];
  weapons: Weapon[];
  weaponTransfers: WeaponTransfer[];
  ammoTransfers: AmmoTransfer[];
  movements: Movement[];
  courses: Course[];
  availableWeaponTypes: AvailableWeaponType[];
  auditLogs: AuditLog[];
  academyCourses: AcademyCourse[];
  weaponBoxes: WeaponBox[];
  weaponBoxReplacements: WeaponBoxReplacement[];
  courseClasses: CourseClass[];
  courseMovements: CourseMovement[];
  lessonPlans: LessonPlan[];
  calendarRecords: CalendarRecord[];
  equipesCalendario: EquipeCalendario[];
  auxiliarTabelaEquipe?: AuxiliarTabelaEquipe[];
  equipesProfessoresCftp?: EquipeProfessoresCursoFormacao[];
  disponibilidadesProfInteriorCftp?: DisponibilidadeProfessorInteriorCftp[];
  turmasCftp?: TurmaCftp[];
  alunosTurmaCftp?: AlunoTurmaCftp[];
  designacoesEquipeCftp?: DesignacaoEquipeTurmaCftp[];
  certificados: Certificado[];
  tiposMateriais: TipoMaterial[];
  materiais: Material[];
  cautelasMateriais: CautelaMaterial[];
  explosivos: Explosivo[];
  movimentacoesExplosivos: MovimentacaoExplosivo[];
  tiposExplosivos: TipoExplosivo[];
  subtiposExplosivos: SubtipoExplosivo[];
  fabricantesExplosivos: FabricanteExplosivo[];
  canisFisicos: CanilFisico[];
  cachorros: Cachorro[];
  produtosVeterinarios: ProdutoVeterinario[];
  movimentacoesVeterinarias: MovimentacaoVeterinaria[];
  relatoriosTreinamentoCanil: RelatorioTreinamentoCanil[];
  topicosTreinamentoCanil: TopicoTreinamentoCanilConfig[];
  relatoriosOperacoesCanil: RelatorioOperacaoCanil[];
  relatoriosTreinamentoPolicial: RelatorioTreinamentoPolicial[];
  relatoriosOperacoesPolicial: RelatorioOperacaoPolicial[];
  relatoriosOperacoesCat: RelatorioOperacaoCat[];
  viaturas: ViaturaUnidade[];
  aeronaves: AeronaveUnidade[];
  equipesUnidade: EquipeUnidade[];
  cautelasArmas: CautelaArma[];
  cautelasMunicoes: CautelaMunicao[];
  explosivoTransfers: ExplosivoTransfer[];
  materialTransfers: MaterialTransfer[];
  weaponCustodyHistory: WeaponCustodyMovement[];
  gestaoCursosCaixas: GestaoCursosCaixa[];
  gestaoCursosRemessas: GestaoCursosRemessa[];
  gestaoCursosPanes: GestaoCursosPaneArma[];
  gestaoCursosAulasSessoes: GestaoCursosAulaSessao[];
  gestaoCursosPermutas: GestaoCursosPermuta[];
  gestaoCursosHorasAula: GestaoCursosHoraAula[];
  gestaoCursosFolhaConfig: GestaoCursosFolhaConfig[];
  gestaoCursosFolhaParametrosAnuais: GestaoCursosFolhaParametroAnual[];
}

class StorageService {
  private hydratedPolOpCache: {
    rawReportsRef: RelatorioOperacaoPolicial[] | null;
    usersRef: User[] | null;
    equipesRef: EquipeUnidade[] | null;
    unitsRef: Unit[] | null;
    result: RelatorioOperacaoPolicial[];
  } = {
    rawReportsRef: null,
    usersRef: null,
    equipesRef: null,
    unitsRef: null,
    result: []
  };

  private state: AppState = {
    currentUser: null,
    users: [],
    departments: [],
    units: [],
    vaultSpaces: [],
    calibers: [],
    ammoStocks: [],
    ammoMovements: [],
    weapons: [],
    weaponTransfers: [],
    ammoTransfers: [],
    explosivoTransfers: [],
    materialTransfers: [],
    movements: [],
    courses: [],
    availableWeaponTypes: [],
    auditLogs: [],
    academyCourses: [],
    weaponBoxes: [],
    weaponBoxReplacements: [],
    courseClasses: [],
    courseMovements: [],
    lessonPlans: [],
    calendarRecords: [],
    equipesCalendario: [],
    auxiliarTabelaEquipe: [],
    equipesProfessoresCftp: [],
    disponibilidadesProfInteriorCftp: [],
    turmasCftp: [],
    alunosTurmaCftp: [],
    designacoesEquipeCftp: [],
    certificados: [],
    tiposMateriais: [],
    materiais: [],
    cautelasMateriais: [],
    explosivos: [],
    movimentacoesExplosivos: [],
    tiposExplosivos: [],
    subtiposExplosivos: [],
    fabricantesExplosivos: [],
    canisFisicos: [],
    cachorros: [],
    produtosVeterinarios: [],
    movimentacoesVeterinarias: [],
    relatoriosTreinamentoCanil: [],
    topicosTreinamentoCanil: [],
    relatoriosOperacoesCanil: [],
    relatoriosTreinamentoPolicial: [],
    relatoriosOperacoesPolicial: [],
    relatoriosOperacoesCat: [],
    viaturas: [],
    aeronaves: [],
    equipesUnidade: [],
    cautelasArmas: [],
    cautelasMunicoes: [],
    weaponCustodyHistory: [],
    gestaoCursosCaixas: [],
    gestaoCursosRemessas: [],
    gestaoCursosPanes: [],
    gestaoCursosAulasSessoes: [],
    gestaoCursosPermutas: [],
    gestaoCursosHorasAula: [],
    gestaoCursosFolhaConfig: [],
    gestaoCursosFolhaParametrosAnuais: []
  };

  private realtimeClientId: string =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `rt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  private stateListeners = new Set<() => void>();
  private realtimeSource: EventSource | null = null;
  private realtimeUserId: string | null = null;
  private realtimeReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private realtimeReconnectDelay = 2000;
  private realtimeLastEventSeq = 0;
  private realtimeDisconnectedAt = 0;
  private pendingRealtimeDomains = new Set<string>();
  private realtimeFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private isRealtimeFlushing = false;
  private visibilityListener: (() => void) | null = null;
  private biometricEnrollToken: string | null = null;

  constructor() {
    // Expose tab client ID so mutating fetch calls tag their origin without redundant self-refresh
    if (typeof window !== 'undefined') {
      (window as any).__ARMARIA_RT_CLIENT_ID = this.realtimeClientId;
    }
    // Session state restored from sessionStorage if present (only session user reference)
    try {
      const savedUser = sessionStorage.getItem('armeria_session_user');
      if (savedUser) {
        this.state.currentUser = JSON.parse(savedUser);
      }
    } catch {
      this.state.currentUser = null;
    }
  }

  public subscribe(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private notifyListeners() {
    for (const listener of this.stateListeners) {
      try {
        listener();
      } catch (err) {
        console.error('[StorageService] Listener error:', err);
      }
    }
  }

  public startRealtimeSync(userId: string) {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined' || !userId) return;
    if (this.realtimeUserId === userId && this.realtimeSource && this.realtimeSource.readyState !== EventSource.CLOSED) {
      return;
    }
    this.stopRealtimeSync();
    this.realtimeUserId = userId;
    this.realtimeReconnectDelay = 2000;

    const openStream = () => {
      if (!this.realtimeUserId) return;
      if (this.realtimeSource) {
        try {
          this.realtimeSource.close();
        } catch {}
        this.realtimeSource = null;
      }

      const params = new URLSearchParams({
        userId: this.realtimeUserId,
        clientId: this.realtimeClientId
      });
      if (this.realtimeLastEventSeq > 0) {
        params.set('lastEventId', String(this.realtimeLastEventSeq));
      }

      const source = new EventSource(`/api/realtime/stream?${params.toString()}`);
      this.realtimeSource = source;

      source.addEventListener('connected', (evt: MessageEvent) => {
        this.realtimeReconnectDelay = 2000;
        try {
          const payload = JSON.parse(evt.data || '{}');
          if (typeof payload.seq === 'number' && payload.seq > this.realtimeLastEventSeq) {
            this.realtimeLastEventSeq = payload.seq;
          }
        } catch {}
        if (this.realtimeDisconnectedAt > 0 && Date.now() - this.realtimeDisconnectedAt > 8000) {
          this.queueRealtimeDomains(['gestao-cursos', 'weapons', 'ammo', 'materials']);
        }
        this.realtimeDisconnectedAt = 0;
      });

      source.addEventListener('data-change', (evt: MessageEvent) => {
        try {
          const payload = JSON.parse(evt.data || '{}');
          if (typeof payload.seq === 'number' && payload.seq > this.realtimeLastEventSeq) {
            this.realtimeLastEventSeq = payload.seq;
          }
          if (payload.sourceClientId && payload.sourceClientId === this.realtimeClientId) {
            return;
          }
          if (Array.isArray(payload.domains) && payload.domains.length > 0) {
            this.queueRealtimeDomains(payload.domains);
          }
        } catch {}
      });

      source.onerror = () => {
        if (!this.realtimeDisconnectedAt) {
          this.realtimeDisconnectedAt = Date.now();
        }
        try {
          source.close();
        } catch {}
        if (this.realtimeSource === source) {
          this.realtimeSource = null;
        }
        if (!this.realtimeUserId) return;
        if (this.realtimeReconnectTimer) clearTimeout(this.realtimeReconnectTimer);
        const delay = this.realtimeReconnectDelay;
        this.realtimeReconnectDelay = Math.min(15000, Math.round(this.realtimeReconnectDelay * 1.8));
        this.realtimeReconnectTimer = setTimeout(() => {
          this.realtimeReconnectTimer = null;
          openStream();
        }, delay);
      };
    };

    openStream();

    this.visibilityListener = () => {
      if (document.visibilityState === 'visible' && this.realtimeUserId) {
        if (!this.realtimeSource || this.realtimeSource.readyState === EventSource.CLOSED) {
          if (this.realtimeReconnectTimer) {
            clearTimeout(this.realtimeReconnectTimer);
            this.realtimeReconnectTimer = null;
          }
          this.realtimeReconnectDelay = 2000;
          openStream();
        }
      }
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  public stopRealtimeSync() {
    this.realtimeUserId = null;
    if (this.realtimeReconnectTimer) {
      clearTimeout(this.realtimeReconnectTimer);
      this.realtimeReconnectTimer = null;
    }
    if (this.realtimeFlushTimer) {
      clearTimeout(this.realtimeFlushTimer);
      this.realtimeFlushTimer = null;
    }
    this.pendingRealtimeDomains.clear();
    if (this.realtimeSource) {
      try {
        this.realtimeSource.close();
      } catch {}
      this.realtimeSource = null;
    }
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  private queueRealtimeDomains(domains: string[]) {
    for (const d of domains) {
      if (d) this.pendingRealtimeDomains.add(d);
    }
    if (this.realtimeFlushTimer) return;
    this.realtimeFlushTimer = setTimeout(() => {
      this.realtimeFlushTimer = null;
      void this.flushRealtimeQueue();
    }, 150);
  }

  private async flushRealtimeQueue() {
    if (this.isRealtimeFlushing || this.pendingRealtimeDomains.size === 0) return;
    const batch = Array.from(this.pendingRealtimeDomains);
    this.pendingRealtimeDomains.clear();
    this.isRealtimeFlushing = true;
    try {
      await this.refreshDomains(batch);
    } finally {
      this.isRealtimeFlushing = false;
      if (this.pendingRealtimeDomains.size > 0) {
        this.queueRealtimeDomains([]);
      }
    }
  }

  // Selective lightweight refresh: fetches ONLY the endpoints affected by real-time changes
  public async refreshDomains(domains: string[]): Promise<void> {
    if (!domains || domains.length === 0) return;
    const fetchSync = (url: string) =>
      fetch(url, { headers: { 'x-skip-preloader': 'true' } }).then((r) => (r.ok ? r.json() : null));

    const endpointMap: Record<string, Array<{ url: string; apply: (data: any) => void }>> = {
      'gestao-cursos': [
        { url: '/api/gestao-cursos/caixas', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosCaixas = d; } },
        { url: '/api/gestao-cursos/remessas', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosRemessas = d; } },
        { url: '/api/gestao-cursos/panes', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosPanes = d; } },
        { url: '/api/gestao-cursos/aulas-sessoes', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosAulasSessoes = d; } },
        { url: '/api/gestao-cursos/permutas', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosPermutas = d; } },
        { url: '/api/gestao-cursos/horas-aula', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosHorasAula = d; } },
        {
          url: '/api/gestao-cursos/folha-config',
          apply: (d) => {
            if (Array.isArray(d)) {
              this.state.gestaoCursosFolhaConfig = d;
              this.syncActiveFolhaHourLimits();
            }
          }
        },
        {
          url: '/api/gestao-cursos/folha-limites',
          apply: (d) => {
            if (Array.isArray(d)) {
              this.state.gestaoCursosFolhaParametrosAnuais = d;
              this.syncActiveFolhaHourLimits();
            }
          }
        }
      ],
      weapons: [
        { url: '/api/weapons', apply: (d) => { if (Array.isArray(d)) this.state.weapons = d; } },
        { url: '/api/movements', apply: (d) => { if (Array.isArray(d)) this.state.movements = d; } },
        { url: '/api/cautelas-armas', apply: (d) => { if (Array.isArray(d)) this.state.cautelasArmas = d; } },
        { url: '/api/weapon-transfers', apply: (d) => { if (Array.isArray(d)) this.state.weaponTransfers = d; } },
        { url: '/api/weapons-custody-history', apply: (d) => { if (Array.isArray(d)) this.state.weaponCustodyHistory = d; } },
        { url: '/api/weapon-boxes', apply: (d) => { if (Array.isArray(d)) this.state.weaponBoxes = d; } },
        { url: '/api/weapon-box-replacements', apply: (d) => { if (Array.isArray(d)) this.state.weaponBoxReplacements = d; } },
        { url: '/api/available-weapon-types', apply: (d) => { if (Array.isArray(d)) this.state.availableWeaponTypes = d; } }
      ],
      ammo: [
        { url: '/api/ammo-stocks', apply: (d) => { if (Array.isArray(d)) this.state.ammoStocks = d; } },
        { url: '/api/ammo-movements', apply: (d) => { if (Array.isArray(d)) this.state.ammoMovements = d; } },
        { url: '/api/cautelas-municoes', apply: (d) => { if (Array.isArray(d)) this.state.cautelasMunicoes = d; } },
        { url: '/api/ammo-transfers', apply: (d) => { if (Array.isArray(d)) this.state.ammoTransfers = d; } },
        { url: '/api/calibers', apply: (d) => { if (Array.isArray(d)) this.state.calibers = d; } }
      ],
      materials: [
        { url: '/api/tipos-materiais', apply: (d) => { if (Array.isArray(d)) this.state.tiposMateriais = d; } },
        { url: '/api/materiais', apply: (d) => { if (Array.isArray(d)) this.state.materiais = d; } },
        { url: '/api/cautelas-materiais', apply: (d) => { if (Array.isArray(d)) this.state.cautelasMateriais = d; } },
        {
          url: '/api/material-transfers',
          apply: (d) => {
            if (Array.isArray(d)) {
              this.state.materialTransfers = d;
              try {
                localStorage.setItem('pcmg_material_transfers', JSON.stringify(d));
              } catch {}
            }
          }
        }
      ],
      courses: [
        { url: '/api/courses', apply: (d) => { if (Array.isArray(d)) this.state.courses = d; } },
        { url: '/api/academy-courses', apply: (d) => { if (Array.isArray(d)) this.state.academyCourses = d; } },
        { url: '/api/course-classes', apply: (d) => { if (Array.isArray(d)) this.state.courseClasses = d; } },
        { url: '/api/course-movements', apply: (d) => { if (Array.isArray(d)) this.state.courseMovements = d; } },
        { url: '/api/lesson-plans', apply: (d) => { if (Array.isArray(d)) this.state.lessonPlans = d; } },
        { url: '/api/certificados', apply: (d) => { if (Array.isArray(d)) this.state.certificados = d; } }
      ],
      calendar: [
        { url: '/api/calendario-aulas', apply: (d) => { if (Array.isArray(d)) this.state.calendarRecords = d; } },
        { url: '/api/equipes-calendario', apply: (d) => { if (Array.isArray(d)) this.state.equipesCalendario = d; } },
        { url: '/api/auxiliar-tabela-equipe', apply: (d) => { if (Array.isArray(d)) this.state.auxiliarTabelaEquipe = d; } },
        { url: '/api/equipe-professores-cftp', apply: (d) => { if (Array.isArray(d)) this.state.equipesProfessoresCftp = d; } },
        { url: '/api/disponibilidade-prof-interior-cftp', apply: (d) => { if (Array.isArray(d)) this.state.disponibilidadesProfInteriorCftp = d; } },
        { url: '/api/turmas-cftp', apply: (d) => { if (Array.isArray(d)) this.state.turmasCftp = d; } },
        { url: '/api/alunos-turma-cftp', apply: (d) => { if (Array.isArray(d)) this.state.alunosTurmaCftp = d; } },
        { url: '/api/designacoes-equipe-cftp', apply: (d) => { if (Array.isArray(d)) this.state.designacoesEquipeCftp = d; } }
      ],
      users: [
        { url: '/api/users', apply: (d) => { if (Array.isArray(d)) this.state.users = d; } },
        { url: '/api/departments', apply: (d) => { if (Array.isArray(d)) this.state.departments = d; } },
        { url: '/api/units', apply: (d) => { if (Array.isArray(d)) this.state.units = d; } },
        { url: '/api/equipes-unidade', apply: (d) => { if (Array.isArray(d)) this.state.equipesUnidade = d; } },
        { url: '/api/vault-spaces', apply: (d) => { if (Array.isArray(d)) this.state.vaultSpaces = d; } },
        { url: '/api/audit-logs', apply: (d) => { if (Array.isArray(d)) this.state.auditLogs = d; } }
      ],
      explosivos: [
        { url: '/api/explosivos', apply: (d) => { if (Array.isArray(d)) this.state.explosivos = d; } },
        { url: '/api/movimentacoes-explosivos', apply: (d) => { if (Array.isArray(d)) this.state.movimentacoesExplosivos = d; } },
        { url: '/api/tipos-explosivos', apply: (d) => { if (Array.isArray(d)) this.state.tiposExplosivos = d; } },
        { url: '/api/subtipos-explosivos', apply: (d) => { if (Array.isArray(d)) this.state.subtiposExplosivos = d; } },
        { url: '/api/fabricantes-explosivos', apply: (d) => { if (Array.isArray(d)) this.state.fabricantesExplosivos = d; } }
      ],
      canil: [
        { url: '/api/canis-fisicos', apply: (d) => { if (Array.isArray(d)) this.state.canisFisicos = d; } },
        { url: '/api/cachorros', apply: (d) => { if (Array.isArray(d)) this.state.cachorros = d; } },
        { url: '/api/produtos-veterinarios', apply: (d) => { if (Array.isArray(d)) this.state.produtosVeterinarios = d; } },
        { url: '/api/movimentacoes-veterinarias', apply: (d) => { if (Array.isArray(d)) this.state.movimentacoesVeterinarias = d; } },
        { url: '/api/relatorios-treinamento-canil', apply: (d) => { if (Array.isArray(d)) this.state.relatoriosTreinamentoCanil = d; } },
        { url: '/api/topicos-treinamento-canil', apply: (d) => { if (Array.isArray(d)) this.state.topicosTreinamentoCanil = d; } },
        { url: '/api/relatorios-operacoes-canil', apply: (d) => { if (Array.isArray(d)) this.state.relatoriosOperacoesCanil = d; } },
        { url: '/api/relatorios-treinamento-policial', apply: (d) => { if (Array.isArray(d)) this.state.relatoriosTreinamentoPolicial = d; } },
        { url: '/api/relatorios-operacoes-policial', apply: (d) => { if (Array.isArray(d)) this.state.relatoriosOperacoesPolicial = d; } },
        { url: '/api/relatorios-operacoes-cat', apply: (d) => { if (Array.isArray(d)) this.state.relatoriosOperacoesCat = d; } }
      ],
      frota: [
        { url: '/api/viaturas', apply: (d) => { if (Array.isArray(d)) this.state.viaturas = d; } },
        { url: '/api/aeronaves', apply: (d) => { if (Array.isArray(d)) this.state.aeronaves = d; } }
      ]
    };

    const uniqueTasks = new Map<string, (data: any) => void>();
    for (const domain of domains) {
      const entries = endpointMap[domain];
      if (!entries) continue;
      for (const entry of entries) {
        if (!uniqueTasks.has(entry.url)) {
          uniqueTasks.set(entry.url, entry.apply);
        }
      }
    }

    if (uniqueTasks.size === 0) return;

    try {
      const entries = Array.from(uniqueTasks.entries());
      const results = await Promise.all(entries.map(([url]) => fetchSync(url).catch(() => null)));
      entries.forEach(([, apply], idx) => {
        if (results[idx] !== null) {
          apply(results[idx]);
        }
      });

      if (domains.includes('users') && this.state.currentUser) {
        const updatedUser = this.state.users.find((u) => u.id === this.state.currentUser?.id);
        if (updatedUser) {
          const currentActiveRole = this.state.currentUser.activeRole || updatedUser.role;
          this.state.currentUser = {
            ...updatedUser,
            activeRole: currentActiveRole
          };
          sessionStorage.setItem('armeria_session_user', JSON.stringify(this.state.currentUser));
        }
      }

      this.notifyListeners();
    } catch (err) {
      console.error('[StorageService] Error during selective realtime refresh:', err);
    }
  }

  // Ultra-fast lightweight refresh specifically for Mobile Lesson Portal (only lesson-related domains)
  public async refreshLessonPortalFast(): Promise<void> {
    const fetchSync = (url: string) =>
      fetch(url, { headers: { 'x-skip-preloader': 'true' } }).then((r) => (r.ok ? r.json() : null));

    const tasks: Array<{ url: string; apply: (d: any) => void }> = [
      { url: '/api/gestao-cursos/remessas', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosRemessas = d; } },
      { url: '/api/gestao-cursos/aulas-sessoes', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosAulasSessoes = d; } },
      { url: '/api/gestao-cursos/panes', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosPanes = d; } },
      { url: '/api/gestao-cursos/permutas', apply: (d) => { if (Array.isArray(d)) this.state.gestaoCursosPermutas = d; } },
      { url: '/api/academy-courses', apply: (d) => { if (Array.isArray(d)) this.state.academyCourses = d; } },
      { url: '/api/lesson-plans', apply: (d) => { if (Array.isArray(d)) this.state.lessonPlans = d; } },
      { url: '/api/turmas-cftp', apply: (d) => { if (Array.isArray(d)) this.state.turmasCftp = d; } },
      { url: '/api/alunos-turma-cftp', apply: (d) => { if (Array.isArray(d)) this.state.alunosTurmaCftp = d; } },
      { url: '/api/designacoes-equipe-cftp', apply: (d) => { if (Array.isArray(d)) this.state.designacoesEquipeCftp = d; } },
      { url: '/api/equipe-professores-cftp', apply: (d) => { if (Array.isArray(d)) this.state.equipesProfessoresCftp = d; } },
      { url: '/api/users', apply: (d) => { if (Array.isArray(d)) this.state.users = d; } },
      { url: '/api/units', apply: (d) => { if (Array.isArray(d)) this.state.units = d; } }
    ];

    try {
      const results = await Promise.all(tasks.map((t) => fetchSync(t.url).catch(() => null)));
      tasks.forEach((t, idx) => {
        if (results[idx] !== null) t.apply(results[idx]);
      });

      if (this.state.currentUser && this.state.users.length > 0) {
        const updatedUser = this.state.users.find((u) => u.id === this.state.currentUser?.id);
        if (updatedUser) {
          const currentActiveRole = this.state.currentUser.activeRole || updatedUser.role;
          this.state.currentUser = {
            ...updatedUser,
            activeRole: currentActiveRole
          };
          sessionStorage.setItem('armeria_session_user', JSON.stringify(this.state.currentUser));
        }
      }

      this.notifyListeners();
    } catch (err) {
      console.error('[StorageService] Error during fast lesson portal refresh:', err);
    }
  }

  // --- REFRESH DATA FROM MYSQL BACKEND SERVER ---
  public async refreshFromServer(): Promise<AppState> {
    try {
      const fetchSync = (url: string) => fetch(url, { headers: { 'x-skip-preloader': 'true' } }).then(r => r.ok ? r.json() : []);

      const [
        usersRes,
        deptsRes,
        unitsRes,
        vaultsRes,
        calibersRes,
        coursesRes,
        availableWeaponTypesRes,
        ammoStocksRes,
        ammoMovsRes,
        weaponsRes,
        movsRes,
        auditLogsRes,
        academyCoursesRes,
        weaponBoxesRes,
        weaponBoxRepsRes,
        courseClassesRes,
        courseMovsRes,
        lessonPlansRes,
        calendarRecordsRes,
        equipesCalendarioRes,
        auxiliarTabelaEquipeRes,
        equipesProfessoresCftpRes,
        disponibilidadesProfInteriorCftpRes,
        turmasCftpRes,
        alunosTurmaCftpRes,
        designacoesEquipeCftpRes,
        certificadosRes,
        weaponTransfersRes,
        ammoTransfersRes,
        tiposMateriaisRes,
        materiaisRes,
        cautelasMateriaisRes,
        explosivosRes,
        movimentacoesExplosivosRes,
        tiposExplosivosRes,
        subtiposExplosivosRes,
        fabricantesExplosivosRes,
        canisFisicosRes,
        cachorrosRes,
        produtosVeterinariosRes,
        movimentacoesVeterinariasRes,
        relatoriosTreinamentoCanilRes,
        topicosTreinamentoCanilRes,
        relatoriosOperacoesCanilRes,
        relatoriosTreinamentoPolicialRes,
        relatoriosOperacoesPolicialRes,
        relatoriosOperacoesCatRes,
        viaturasRes,
        aeronavesRes,
        equipesUnidadeRes,
        cautelasArmasRes,
        cautelasMunicoesRes,
        materialTransfersRes,
        weaponCustodyHistoryRes,
        gestaoCursosCaixasRes,
        gestaoCursosRemessasRes,
        gestaoCursosPanesRes,
        gestaoCursosAulasSessoesRes,
        gestaoCursosPermutasRes,
        gestaoCursosHorasAulaRes,
        gestaoCursosFolhaConfigRes,
        gestaoCursosFolhaLimitesRes
      ] = await Promise.all([
        fetchSync('/api/users'),
        fetchSync('/api/departments'),
        fetchSync('/api/units'),
        fetchSync('/api/vault-spaces'),
        fetchSync('/api/calibers'),
        fetchSync('/api/courses'),
        fetchSync('/api/available-weapon-types'),
        fetchSync('/api/ammo-stocks'),
        fetchSync('/api/ammo-movements'),
        fetchSync('/api/weapons'),
        fetchSync('/api/movements'),
        fetchSync('/api/audit-logs'),
        fetchSync('/api/academy-courses'),
        fetchSync('/api/weapon-boxes'),
        fetchSync('/api/weapon-box-replacements'),
        fetchSync('/api/course-classes'),
        fetchSync('/api/course-movements'),
        fetchSync('/api/lesson-plans'),
        fetchSync('/api/calendario-aulas'),
        fetchSync('/api/equipes-calendario'),
        fetchSync('/api/auxiliar-tabela-equipe'),
        fetchSync('/api/equipe-professores-cftp'),
        fetchSync('/api/disponibilidade-prof-interior-cftp'),
        fetchSync('/api/turmas-cftp'),
        fetchSync('/api/alunos-turma-cftp'),
        fetchSync('/api/designacoes-equipe-cftp'),
        fetchSync('/api/certificados'),
        fetchSync('/api/weapon-transfers'),
        fetchSync('/api/ammo-transfers'),
        fetchSync('/api/tipos-materiais'),
        fetchSync('/api/materiais'),
        fetchSync('/api/cautelas-materiais'),
        fetchSync('/api/explosivos'),
        fetchSync('/api/movimentacoes-explosivos'),
        fetchSync('/api/tipos-explosivos'),
        fetchSync('/api/subtipos-explosivos'),
        fetchSync('/api/fabricantes-explosivos'),
        fetchSync('/api/canis-fisicos'),
        fetchSync('/api/cachorros'),
        fetchSync('/api/produtos-veterinarios'),
        fetchSync('/api/movimentacoes-veterinarias'),
        fetchSync('/api/relatorios-treinamento-canil'),
        fetchSync('/api/topicos-treinamento-canil'),
        fetchSync('/api/relatorios-operacoes-canil'),
        fetchSync('/api/relatorios-treinamento-policial'),
        fetchSync('/api/relatorios-operacoes-policial'),
        fetchSync('/api/relatorios-operacoes-cat'),
        fetchSync('/api/viaturas'),
        fetchSync('/api/aeronaves'),
        fetchSync('/api/equipes-unidade'),
        fetchSync('/api/cautelas-armas'),
        fetchSync('/api/cautelas-municoes'),
        fetchSync('/api/material-transfers'),
        fetchSync('/api/weapons-custody-history'),
        fetchSync('/api/gestao-cursos/caixas'),
        fetchSync('/api/gestao-cursos/remessas'),
        fetchSync('/api/gestao-cursos/panes'),
        fetchSync('/api/gestao-cursos/aulas-sessoes'),
        fetchSync('/api/gestao-cursos/permutas'),
        fetchSync('/api/gestao-cursos/horas-aula'),
        fetchSync('/api/gestao-cursos/folha-config'),
        fetchSync('/api/gestao-cursos/folha-limites')
      ]);

      this.state.users = usersRes || [];
      this.state.departments = deptsRes || [];
      this.state.units = unitsRes || [];
      this.state.vaultSpaces = vaultsRes || [];
      this.state.calibers = calibersRes || [];
      this.state.courses = coursesRes || [];
      this.state.availableWeaponTypes = availableWeaponTypesRes || [];
      this.state.ammoStocks = ammoStocksRes || [];
      this.state.ammoMovements = ammoMovsRes || [];
      this.state.weapons = weaponsRes || [];
      this.state.movements = movsRes || [];
      this.state.auditLogs = auditLogsRes || [];
      this.state.academyCourses = academyCoursesRes || [];
      this.state.weaponBoxes = weaponBoxesRes || [];
      this.state.weaponBoxReplacements = weaponBoxRepsRes || [];
      this.state.courseClasses = courseClassesRes || [];
      this.state.courseMovements = courseMovsRes || [];
      this.state.lessonPlans = lessonPlansRes || [];
      this.state.calendarRecords = calendarRecordsRes || [];
      this.state.equipesCalendario = equipesCalendarioRes || [];
      this.state.auxiliarTabelaEquipe = auxiliarTabelaEquipeRes || [];
      this.state.equipesProfessoresCftp = equipesProfessoresCftpRes || [];
      this.state.disponibilidadesProfInteriorCftp = disponibilidadesProfInteriorCftpRes || [];
      this.state.turmasCftp = turmasCftpRes || [];
      this.state.alunosTurmaCftp = alunosTurmaCftpRes || [];
      this.state.designacoesEquipeCftp = designacoesEquipeCftpRes || [];
      this.state.certificados = certificadosRes || [];
      this.state.weaponTransfers = weaponTransfersRes || [];
      this.state.ammoTransfers = ammoTransfersRes || [];
      this.state.tiposMateriais = tiposMateriaisRes || [];
      this.state.materiais = materiaisRes || [];
      this.state.cautelasMateriais = cautelasMateriaisRes || [];
      this.state.explosivos = explosivosRes || [];
      this.state.movimentacoesExplosivos = movimentacoesExplosivosRes || [];
      this.state.tiposExplosivos = tiposExplosivosRes || [];
      this.state.subtiposExplosivos = subtiposExplosivosRes || [];
      this.state.fabricantesExplosivos = fabricantesExplosivosRes || [];
      this.state.canisFisicos = canisFisicosRes || [];
      this.state.cachorros = cachorrosRes || [];
      this.state.produtosVeterinarios = produtosVeterinariosRes || [];
      this.state.movimentacoesVeterinarias = movimentacoesVeterinariasRes || [];
      this.state.relatoriosTreinamentoCanil = relatoriosTreinamentoCanilRes || [];
      this.state.topicosTreinamentoCanil = topicosTreinamentoCanilRes || [];
      this.state.relatoriosOperacoesCanil = relatoriosOperacoesCanilRes || [];
      this.state.relatoriosTreinamentoPolicial = relatoriosTreinamentoPolicialRes || [];
      this.state.relatoriosOperacoesPolicial = relatoriosOperacoesPolicialRes || [];
      this.state.relatoriosOperacoesCat = relatoriosOperacoesCatRes || [];
      this.state.viaturas = viaturasRes || [];
      this.state.aeronaves = aeronavesRes || [];
      this.state.equipesUnidade = Array.isArray(equipesUnidadeRes) ? equipesUnidadeRes : [];
      this.state.cautelasArmas = cautelasArmasRes || [];
      this.state.cautelasMunicoes = cautelasMunicoesRes || [];
      this.state.weaponCustodyHistory = weaponCustodyHistoryRes || [];
      this.state.gestaoCursosCaixas = Array.isArray(gestaoCursosCaixasRes) ? gestaoCursosCaixasRes : [];
      this.state.gestaoCursosRemessas = Array.isArray(gestaoCursosRemessasRes) ? gestaoCursosRemessasRes : [];
      this.state.gestaoCursosPanes = Array.isArray(gestaoCursosPanesRes) ? gestaoCursosPanesRes : [];
      this.state.gestaoCursosAulasSessoes = Array.isArray(gestaoCursosAulasSessoesRes) ? gestaoCursosAulasSessoesRes : [];
      this.state.gestaoCursosPermutas = Array.isArray(gestaoCursosPermutasRes) ? gestaoCursosPermutasRes : [];
      this.state.gestaoCursosHorasAula = Array.isArray(gestaoCursosHorasAulaRes) ? gestaoCursosHorasAulaRes : [];
      this.state.gestaoCursosFolhaConfig = Array.isArray(gestaoCursosFolhaConfigRes) ? gestaoCursosFolhaConfigRes : [];
      this.state.gestaoCursosFolhaParametrosAnuais = Array.isArray(gestaoCursosFolhaLimitesRes) ? gestaoCursosFolhaLimitesRes : [];
      this.syncActiveFolhaHourLimits();

      try {
        const rawExpTrf = localStorage.getItem('pcmg_explosivo_transfers');
        this.state.explosivoTransfers = rawExpTrf ? JSON.parse(rawExpTrf) : [];
      } catch {
        this.state.explosivoTransfers = [];
      }
      if (Array.isArray(materialTransfersRes)) {
        this.state.materialTransfers = materialTransfersRes;
        try {
          localStorage.setItem('pcmg_material_transfers', JSON.stringify(materialTransfersRes));
        } catch {}
      } else {
        try {
          const rawMatTrf = localStorage.getItem('pcmg_material_transfers');
          this.state.materialTransfers = rawMatTrf ? JSON.parse(rawMatTrf) : [];
        } catch {
          this.state.materialTransfers = [];
        }
      }

      // Refresh current user reference if logged in, keeping activeRole if user had selected one
      if (this.state.currentUser) {
        const updatedUser = this.state.users.find(u => u.id === this.state.currentUser?.id);
        if (updatedUser) {
          const currentActiveRole = this.state.currentUser.activeRole || updatedUser.role;
          this.state.currentUser = {
            ...updatedUser,
            activeRole: currentActiveRole
          };
          sessionStorage.setItem('armeria_session_user', JSON.stringify(this.state.currentUser));
        }
      }
    } catch (err) {
      console.error('[StorageService] Error refreshing from MySQL server:', err);
    }
    return this.state;
  }

  // --- AUTHENTICATION ---
  public async login(
    masp: string,
    pass: string,
    chosenRole?: string,
    options?: { fastLessonMode?: boolean }
  ): Promise<{ success: boolean; user: User | null; error?: string; isDbError?: boolean }> {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(options?.fastLessonMode ? { 'x-skip-preloader': 'true' } : {})
        },
        body: JSON.stringify({ maspDigits: masp, passwordDigits: pass, chosenRole })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          user: null,
          error: data.error || 'MASP ou senha incorretos.',
          isDbError: Boolean(data.isDbError)
        };
      }

      this.state.currentUser = data.user;
      this.biometricEnrollToken = typeof data.biometricEnrollToken === 'string' ? data.biometricEnrollToken : null;
      sessionStorage.setItem('armeria_session_user', JSON.stringify(data.user));
      if (options?.fastLessonMode) {
        await this.refreshLessonPortalFast();
      } else {
        await this.refreshFromServer();
      }
      return { success: true, user: data.user };
    } catch (err: any) {
      return {
        success: false,
        user: null,
        error: err.message || 'Erro de conexão com o servidor.',
        isDbError: true
      };
    }
  }

  // --- BIOMETRIC AUTHENTICATION (WebAuthn Platform Authenticator) ---
  private bufToBase64Url(buf: ArrayBuffer | Uint8Array): string {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  private base64UrlToUint8Array(base64url: string): Uint8Array {
    const clean = String(base64url || '').replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (clean.length % 4)) % 4;
    const binary = atob(clean + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  public async isBiometricSupported(): Promise<boolean> {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      typeof PublicKeyCredential === 'undefined' ||
      !navigator.credentials
    ) {
      return false;
    }
    try {
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
      return true;
    } catch {
      return false;
    }
  }

  public getSavedBiometricHint(): { credentialId: string; masp: string; userName: string } | null {
    try {
      const raw = localStorage.getItem('armeria_bio_hint');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.credentialId === 'string' && parsed.credentialId.trim()) {
        return {
          credentialId: parsed.credentialId.trim(),
          masp: String(parsed.masp || ''),
          userName: String(parsed.userName || '')
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  public clearSavedBiometricHint(): void {
    try {
      localStorage.removeItem('armeria_bio_hint');
    } catch {
      // ignore
    }
  }

  public async registerDeviceBiometrics(
    passwordFallback?: string
  ): Promise<{ success: boolean; error?: string }> {
    const user = this.state.currentUser;
    if (!user) {
      return { success: false, error: 'Faça login antes de ativar a biometria.' };
    }
    const supported = await this.isBiometricSupported();
    if (!supported) {
      return {
        success: false,
        error: 'Este aparelho ou navegador não suporta autenticação biométrica neste endereço.'
      };
    }

    try {
      const optRes = await fetch('/api/auth/webauthn/register-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          userId: user.id,
          biometricEnrollToken: this.biometricEnrollToken || undefined,
          password: passwordFallback || undefined
        })
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.success || !optData.options) {
        return { success: false, error: optData.error || 'Não foi possível iniciar o cadastro biométrico.' };
      }

      const opts = optData.options;
      const publicKeyOptions: PublicKeyCredentialCreationOptions = {
        challenge: this.base64UrlToUint8Array(opts.challenge) as BufferSource,
        rp: opts.rp,
        user: {
          id: this.base64UrlToUint8Array(opts.user.id) as BufferSource,
          name: opts.user.name,
          displayName: opts.user.displayName
        },
        pubKeyCredParams: opts.pubKeyCredParams,
        timeout: opts.timeout || 60000,
        attestation: 'none',
        authenticatorSelection: opts.authenticatorSelection,
        excludeCredentials: (opts.excludeCredentials || []).map((c: any) => ({
          type: 'public-key' as const,
          id: this.base64UrlToUint8Array(c.id) as BufferSource
        }))
      };

      const credential = (await navigator.credentials.create({
        publicKey: publicKeyOptions
      })) as PublicKeyCredential | null;

      if (!credential) {
        return { success: false, error: 'Cadastro biométrico cancelado.' };
      }

      const response = credential.response as AuthenticatorAttestationResponse;
      const publicKeySpkiBuf =
        typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
      const authenticatorDataBuf =
        typeof response.getAuthenticatorData === 'function' ? response.getAuthenticatorData() : null;
      const publicKeyAlgorithm =
        typeof response.getPublicKeyAlgorithm === 'function' ? response.getPublicKeyAlgorithm() : -7;

      if (!publicKeySpkiBuf) {
        return {
          success: false,
          error: 'Seu navegador não exportou a chave biométrica. Atualize o navegador do celular e tente novamente.'
        };
      }

      const credentialId = this.bufToBase64Url(credential.rawId);
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const deviceLabel = /iPhone|iPad/i.test(ua)
        ? 'iPhone / Face ID ou Touch ID'
        : /Android/i.test(ua)
          ? 'Android / Biometria'
          : 'Dispositivo com Biometria';

      const verifyRes = await fetch('/api/auth/webauthn/register-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          userId: user.id,
          biometricEnrollToken: this.biometricEnrollToken || undefined,
          password: passwordFallback || undefined,
          challengeKey: optData.challengeKey,
          credentialId,
          clientDataJSON: this.bufToBase64Url(response.clientDataJSON),
          publicKeySpki: this.bufToBase64Url(publicKeySpkiBuf),
          publicKeyAlgorithm,
          authenticatorData: authenticatorDataBuf ? this.bufToBase64Url(authenticatorDataBuf) : undefined,
          deviceLabel
        })
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        return { success: false, error: verifyData.error || 'Erro ao salvar biometria no servidor.' };
      }

      // Persist ONLY non-secret device hint so return visits prompt biometrics automatically
      try {
        localStorage.setItem(
          'armeria_bio_hint',
          JSON.stringify({
            credentialId,
            masp: user.masp,
            userName: user.name
          })
        );
      } catch {
        // ignore
      }

      return { success: true };
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        return { success: false, error: 'Leitura biométrica cancelada ou não autorizada.' };
      }
      if (err?.name === 'InvalidStateError') {
        return { success: false, error: 'A biometria deste aparelho já está vinculada à sua conta.' };
      }
      return { success: false, error: err?.message || 'Não foi possível ativar a biometria.' };
    }
  }

  public async loginWithDeviceBiometrics(
    hint?: { credentialId?: string; maspDigits?: string },
    fastLessonMode = true
  ): Promise<{ success: boolean; user: User | null; error?: string }> {
    const supported = await this.isBiometricSupported();
    if (!supported) {
      return {
        success: false,
        user: null,
        error: 'Biometria indisponível neste navegador.'
      };
    }

    const savedHint = this.getSavedBiometricHint();
    const credentialId = hint?.credentialId || savedHint?.credentialId || '';
    const maspDigits = hint?.maspDigits || savedHint?.masp || '';

    try {
      const optRes = await fetch('/api/auth/webauthn/login-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({ credentialId: credentialId || undefined, maspDigits: maspDigits || undefined })
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.success) {
        return { success: false, user: null, error: optData.error || 'Erro ao preparar login biométrico.' };
      }
      if (!optData.hasBiometrics || !optData.options) {
        if (savedHint && credentialId === savedHint.credentialId) {
          this.clearSavedBiometricHint();
        }
        return {
          success: false,
          user: null,
          error: 'Nenhuma biometria cadastrada para este aparelho. Entre com MASP e senha.'
        };
      }

      const opts = optData.options;
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: this.base64UrlToUint8Array(opts.challenge) as BufferSource,
          rpId: opts.rpId,
          timeout: opts.timeout || 60000,
          userVerification: 'required',
          allowCredentials: (opts.allowCredentials || []).map((c: any) => ({
            type: 'public-key' as const,
            id: this.base64UrlToUint8Array(c.id) as BufferSource
          }))
        }
      })) as PublicKeyCredential | null;

      if (!assertion) {
        return { success: false, user: null, error: 'Autenticação biométrica cancelada.' };
      }

      const response = assertion.response as AuthenticatorAssertionResponse;
      const usedCredentialId = this.bufToBase64Url(assertion.rawId);

      const verifyRes = await fetch('/api/auth/webauthn/login-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          challengeKey: optData.challengeKey,
          credentialId: usedCredentialId,
          clientDataJSON: this.bufToBase64Url(response.clientDataJSON),
          authenticatorData: this.bufToBase64Url(response.authenticatorData),
          signature: this.bufToBase64Url(response.signature)
        })
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success || !verifyData.user) {
        return {
          success: false,
          user: null,
          error: verifyData.error || 'Falha ao validar biometria.'
        };
      }

      this.state.currentUser = verifyData.user;
      this.biometricEnrollToken =
        typeof verifyData.biometricEnrollToken === 'string' ? verifyData.biometricEnrollToken : null;
      sessionStorage.setItem('armeria_session_user', JSON.stringify(verifyData.user));

      try {
        localStorage.setItem(
          'armeria_bio_hint',
          JSON.stringify({
            credentialId: usedCredentialId,
            masp: verifyData.user.masp,
            userName: verifyData.user.name
          })
        );
      } catch {
        // ignore
      }

      if (fastLessonMode) {
        await this.refreshLessonPortalFast();
      } else {
        await this.refreshFromServer();
      }

      return { success: true, user: verifyData.user };
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        return { success: false, user: null, error: 'Leitura biométrica cancelada.' };
      }
      return { success: false, user: null, error: err?.message || 'Erro no login biométrico.' };
    }
  }

  public loginLocalFallback(masp: string): { success: boolean; user: User | null; error?: string } {
    const cleanMasp = masp.replace(/\D/g, '');
    let user = this.state.users.find(u => (u.masp || '').replace(/\D/g, '') === cleanMasp);
    
    if (!user) {
      // Create local master user fallback if not present
      if (cleanMasp === '1255748' || cleanMasp === '2222222' || cleanMasp === '3333333' || cleanMasp === '4444444') {
        const formattedFallbackMasp =
          cleanMasp.length === 8
            ? `${cleanMasp[0]}.${cleanMasp.slice(1, 4)}.${cleanMasp.slice(4, 7)}-${cleanMasp[7]}`
            : cleanMasp.length === 7
            ? `${cleanMasp.slice(0, 3)}.${cleanMasp.slice(3, 6)}-${cleanMasp[6]}`
            : cleanMasp;
        user = {
          id: `usr-fallback-${cleanMasp}`,
          masp: formattedFallbackMasp,
          password: cleanMasp,
          name: cleanMasp === '1255748' ? 'Administrador Geral Master (Modo Local)' : `Policial MASP ${cleanMasp}`,
          phone: '31999998888',
          cargo: 'Delegado',
          role: 'Geral',
          departmentId: 'dept-coe',
          unitId: 'unit-coe-insp',
          canMoveAmmunition: true,
          canMoveWeapons: true,
          canManageCanilAndAnimals: true,
          canRegisterCanilMeds: true,
          canAdministerCanilMeds: true,
          canViewAllCanilReports: true,
          hasSystemAccess: true,
          mustChangePassword: false,
          courses: [],
          createdAt: new Date().toISOString()
        };
      }
    }

    if (user) {
      this.state.currentUser = user;
      sessionStorage.setItem('armeria_session_user', JSON.stringify(user));
      return { success: true, user };
    }

    return { success: false, user: null, error: 'MASP não encontrado no ambiente local.' };
  }

  public logout() {
    this.state.currentUser = null;
    this.biometricEnrollToken = null;
    sessionStorage.removeItem('armeria_session_user');
  }

  public getCurrentUser(): User | null {
    return this.state.currentUser;
  }

  public setCurrentUser(user: User | null): void {
    this.state.currentUser = user;
    if (user) {
      sessionStorage.setItem('armeria_session_user', JSON.stringify(user));
    } else {
      sessionStorage.removeItem('armeria_session_user');
    }
  }

  public getAllUsersUnfiltered(): User[] {
    return this.state.users;
  }

  public getAllUsers(currentUser?: User | null): User[] {
    return this.getUsers(currentUser);
  }

  public async addAuditLog(action: string, details: string, description?: string): Promise<void> {
    // Audit log placeholder
  }

  public async resetToSeedData(): Promise<void> {
    await fetch('/api/seed', { method: 'POST' });
    await this.refreshFromServer();
  }

  public async changePassword(userId: string, newPass: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, newPassword: newPass })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao alterar senha.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Erro ao comunicar com o servidor.' };
    }
  }

  public async resetUserPassword(userId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetPassword: true, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao resetar senha do usuário.' };
      
      // Update local state fallback if matching
      const targetUser = this.state.users.find(u => u.id === userId);
      if (targetUser) {
        targetUser.password = (targetUser.masp || '').replace(/\D/g, '');
        targetUser.mustChangePassword = true;
      }
      
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Erro ao comunicar com o servidor.' };
    }
  }

  // --- DEPARTMENTS ---
  public getAllDepartments(): Department[] {
    return this.state.departments || [];
  }

  public getDepartments(currentUser?: User | null): Department[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    if (actor.role === 'Geral') return this.state.departments;
    return this.state.departments.filter(d => d.id === actor.departmentId);
  }

  public async addDepartment(data: {
    name: string;
    code: string;
    logoUrl?: string;
    cidade?: string;
    estado?: string;
    tipoEstrutura?: Department['tipoEstrutura'];
    possuiAeronaves?: boolean;
    possuiCanil?: boolean;
    possuiPlantao?: boolean;
    tipoPlantao?: Department['tipoPlantao'];
    chefeDepartamentoId?: string | null;
    coordenadorId?: string | null;
    subcoordenadorId?: string | null;
    coordenadorOperacionalId?: string | null;
    coordenadorAdministrativoId?: string | null;
    inspetorId?: string | null;
  }): Promise<Department> {
    const res = await fetch('/api/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const dept = await res.json();
    if (!res.ok) throw new Error(dept.error || 'Erro ao criar departamento.');
    await this.refreshFromServer();
    return dept;
  }

  public async updateDepartment(
    id: string,
    name: string,
    code: string,
    logoUrl?: string,
    extra?: {
      cidade?: string;
      estado?: string;
      tipoEstrutura?: Department['tipoEstrutura'];
      possuiAeronaves?: boolean;
      possuiCanil?: boolean;
      possuiPlantao?: boolean;
      tipoPlantao?: Department['tipoPlantao'];
      chefeDepartamentoId?: string | null;
      coordenadorId?: string | null;
      subcoordenadorId?: string | null;
      coordenadorOperacionalId?: string | null;
      coordenadorAdministrativoId?: string | null;
      inspetorId?: string | null;
    }
  ): Promise<Department> {
    const res = await fetch(`/api/departments/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, code, logoUrl, ...(extra || {}), actor: this.state.currentUser })
    });
    const dept = await res.json();
    if (!res.ok) throw new Error(dept.error || 'Erro ao atualizar departamento.');
    await this.refreshFromServer();
    return dept;
  }

  public async deleteDepartment(id: string): Promise<boolean> {
    const res = await fetch(`/api/departments/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir departamento.');
    await this.refreshFromServer();
    return true;
  }

  // --- SCOPE HELPERS ---
  private getEffectiveRole(actor?: User | null): string {
    return actor?.activeRole || actor?.role || '';
  }

  private hasDepartmentScope(actor?: User | null): boolean {
    if (!actor) return false;
    const role = this.getEffectiveRole(actor);
    return role === 'Administrador' || (role === 'Armeiro' && actor.managementScope === 'department');
  }

  private getDepartmentUnitIds(departmentId?: string): Set<string> {
    if (!departmentId) return new Set<string>();
    return new Set(
      (this.state.units || [])
        .filter(u => u.departmentId === departmentId)
        .map(u => u.id)
    );
  }

  private belongsToDepartment(
    unitId?: string,
    departmentId?: string,
    targetDeptId?: string,
    deptUnitIds?: Set<string>
  ): boolean {
    if (!targetDeptId) return false;
    if (departmentId && departmentId === targetDeptId) return true;
    if (unitId && deptUnitIds && deptUnitIds.has(unitId)) return true;
    return false;
  }

  // --- UNITS ---
  public getAllUnits(): Unit[] {
    return this.state.units || [];
  }

  public getUnits(currentUser?: User | null): Unit[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    if (role === 'Geral') return this.state.units;
    if (this.hasDepartmentScope(actor)) {
      return this.state.units.filter(u => u.departmentId === actor.departmentId);
    }
    if (
      !actor.unitId &&
      (actor.nivelVinculo === 'DEPARTAMENTO' || actor.nivelVinculo === 'SEDE_COORDENADORIA') &&
      actor.departmentId
    ) {
      return this.state.units.filter(u => u.departmentId === actor.departmentId);
    }
    return this.state.units.filter(u => u.id === actor.unitId || (actor.unitId && u.parentUnitId === actor.unitId));
  }

  public async addUnit(data: {
    name: string;
    departmentId: string;
    logoUrl?: string;
    parentUnitId?: string | null;
    tipoUnidade?: Unit['tipoUnidade'];
    sigla?: string;
    endereco?: string;
    cidade?: string;
    estado?: string;
    lat?: number | null;
    lng?: number | null;
    possuiAeronaves?: boolean;
    possuiCanil?: boolean;
    possuiPlantao?: boolean;
    tipoPlantao?: Unit['tipoPlantao'];
    ordemExibicao?: number;
    delegadoTitularId?: string | null;
    subinspetorId?: string | null;
    coordenadorId?: string | null;
    subcoordenadorId?: string | null;
  }): Promise<Unit> {
    const res = await fetch('/api/units', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const unit = await res.json();
    if (!res.ok) throw new Error(unit.error || 'Erro ao criar unidade.');
    await this.refreshFromServer();
    return unit;
  }

  public async updateUnit(
    id: string,
    name: string,
    departmentId: string,
    logoUrl?: string,
    extra?: {
      parentUnitId?: string | null;
      tipoUnidade?: Unit['tipoUnidade'];
      sigla?: string;
      endereco?: string;
      cidade?: string;
      estado?: string;
      lat?: number | null;
      lng?: number | null;
      possuiAeronaves?: boolean;
      possuiCanil?: boolean;
      possuiPlantao?: boolean;
      tipoPlantao?: Unit['tipoPlantao'];
      ordemExibicao?: number;
      delegadoTitularId?: string | null;
      subinspetorId?: string | null;
      coordenadorId?: string | null;
      subcoordenadorId?: string | null;
    }
  ): Promise<Unit> {
    const res = await fetch(`/api/units/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, departmentId, logoUrl, ...(extra || {}), actor: this.state.currentUser })
    });
    const unit = await res.json();
    if (!res.ok) throw new Error(unit.error || 'Erro ao atualizar unidade.');
    await this.refreshFromServer();
    return unit;
  }

  public async reorderUnits(orderedUnitIds: string[], departmentId?: string): Promise<boolean> {
    const res = await fetch('/api/units/reorder', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedUnitIds, departmentId, actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar ordem das unidades.');
    await this.refreshFromServer();
    return true;
  }

  public async deleteUnit(id: string): Promise<boolean> {
    const res = await fetch(`/api/units/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir unidade.');
    await this.refreshFromServer();
    return true;
  }

  // --- USERS ---
  public getAllUsersForLookup(): User[] {
    return this.state.users || [];
  }

  public getUsers(currentUser?: User | null): User[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);

    let list: User[] = [];
    if (role === 'Geral') {
      list = this.state.users;
    } else if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      list = this.state.users.filter(u =>
        this.belongsToDepartment(u.unitId, u.departmentId, actor.departmentId, deptUnits)
      );
    } else if (
      !actor.unitId &&
      (actor.nivelVinculo === 'DEPARTAMENTO' || actor.nivelVinculo === 'SEDE_COORDENADORIA') &&
      actor.departmentId
    ) {
      list = this.state.users.filter(
        u =>
          u.departmentId === actor.departmentId &&
          (!u.unitId || u.nivelVinculo === 'DEPARTAMENTO' || u.nivelVinculo === 'SEDE_COORDENADORIA')
      );
    } else {
      const childIds = new Set(
        (this.state.units || []).filter(u => actor.unitId && u.parentUnitId === actor.unitId).map(u => u.id)
      );
      list = this.state.users.filter(u => u.unitId === actor.unitId || (u.unitId && childIds.has(u.unitId)));
    }

    // Apenas usuários com perfil Geral podem ver usuários com perfil Geral
    if (role !== 'Geral') {
      list = list.filter(u => u.role !== 'Geral');
    }

    return list;
  }

  public getProfessorUsersUnscoped(): User[] {
    return (this.state.users || []).filter(u => Boolean(u.isTeacher));
  }

  public getUsersForFormacao(currentUser?: User | null): User[] {
    const scoped = this.getUsers(currentUser);
    const seen = new Set(scoped.map(u => u.id));
    const merged = [...scoped];
    for (const u of this.state.users || []) {
      if (Boolean(u.isTeacher) && !seen.has(u.id)) {
        seen.add(u.id);
        merged.push(u);
      }
    }
    return merged;
  }

  public async addUser(data: Omit<User, 'id' | 'password' | 'createdAt' | 'mustChangePassword'>): Promise<User> {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const user = await res.json();
    if (!res.ok) throw new Error(user.error || 'Erro ao cadastrar policial.');
    await this.refreshFromServer();
    return user;
  }

  public async importUsersFromExcel(
    rows: Array<{
      name: string;
      masp: string;
      cargo: string;
      unitName?: string;
      unitId?: string;
    }>
  ): Promise<{
    success: boolean;
    importedCount: number;
    importedUsers: Array<{ id: string; name: string; masp: string; cargo: string; unitId: string; unitName: string }>;
    alreadyRegisteredCount: number;
    alreadyRegisteredUsers: Array<{ name: string; existingName: string; masp: string; cargo: string; unitName: string }>;
  }> {
    const res = await fetch('/api/users/import-excel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ users: rows, actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao importar planilha de usuários.');
    await this.refreshFromServer();
    return data;
  }

  public async updateUser(id: string, updates: Partial<User>): Promise<boolean> {
    const res = await fetch(`/api/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...updates, actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar policial.');
    await this.refreshFromServer();
    return true;
  }

  public async updateTeacherLevel(
    userId: string,
    teacherLevel: '01' | '02' | '03' | '04'
  ): Promise<{ success: boolean; teacherLevel?: '01' | '02' | '03' | '04'; error?: string }> {
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(userId)}/teacher-level`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({ teacherLevel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Erro ao atualizar numérica do professor.' };
      }
      const nextLevel = (data.teacherLevel || teacherLevel) as TeacherLevel;
      this.state.users = this.state.users.map((u) =>
        u.id === userId ? { ...u, teacherLevel: nextLevel } : u
      );
      if (this.state.currentUser && this.state.currentUser.id === userId) {
        this.state.currentUser = { ...this.state.currentUser, teacherLevel: nextLevel };
      }
      this.notifyListeners();
      return { success: true, teacherLevel: nextLevel };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de conexão ao atualizar numérica.' };
    }
  }

  public async searchUserByMasp(masp: string): Promise<{ success: boolean; user?: any; error?: string }> {
    try {
      const clean = String(masp || '').replace(/\D/g, '').trim();
      if (!clean) return { success: false, error: 'Informe o MASP.' };
      const res = await fetch(`/api/users/search-by-masp/${encodeURIComponent(clean)}`, {
        headers: { 'x-skip-preloader': 'true' }
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Usuário não encontrado.' };
      return { success: true, user: data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao buscar usuário por MASP.' };
    }
  }

  public async addAcadepolProfessorByMasp(payload: {
    masp: string;
    subject: 'MEAF' | 'TAP' | 'DP';
    teacherLevel: '01' | '02' | '03';
    professorSigla: string;
    professorLotacao?: 'RMBH' | 'Interior';
  }): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/users/acadepol-add-professor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao adicionar professor.' };
      await this.refreshDomains(['users']);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de conexão ao adicionar professor.' };
    }
  }

  public async unlinkProfessorFromSubject(
    userId: string,
    subject: 'MEAF' | 'TAP' | 'DP'
  ): Promise<{ success: boolean; isTeacher?: boolean; remainingSubjects?: string[]; error?: string }> {
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(userId)}/professor-unlink-subject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao desvincular professor da matéria.' };
      this.state.users = this.state.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              isTeacher: Boolean(data.isTeacher),
              teacherSubject: data.teacherSubject || undefined,
              teacherSubjects: Array.isArray(data.teacherSubjects) ? data.teacherSubjects : [],
              professorConfigPorMateria: data.professorConfigPorMateria || {}
            }
          : u
      );
      if (this.state.currentUser && this.state.currentUser.id === userId) {
        const updated = this.state.users.find((u) => u.id === userId);
        if (updated) this.state.currentUser = { ...this.state.currentUser, ...updated };
      }
      this.notifyListeners();
      await this.refreshDomains(['users']);
      return {
        success: true,
        isTeacher: Boolean(data.isTeacher),
        remainingSubjects: Array.isArray(data.teacherSubjects) ? data.teacherSubjects : []
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de conexão ao desvincular professor.' };
    }
  }

  public async updateProfessorAcadepolConfig(
    userId: string,
    payload: {
      subject?: 'MEAF' | 'TAP' | 'DP';
      teacherLevel?: '01' | '02' | '03';
      professorSigla?: string;
      professorLotacao?: 'RMBH' | 'Interior';
      professorAtivoCftp?: boolean;
      professorAtivoItinerante?: boolean;
      professorAtivoCta?: boolean;
      teacherSubjects?: ('MEAF' | 'TAP' | 'DP')[];
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(userId)}/professor-acadepol`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar configuração do professor.' };
      this.state.users = this.state.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              teacherLevel: (data.teacherLevel || u.teacherLevel) as TeacherLevel,
              professorSigla: data.professorSigla ?? u.professorSigla,
              professor_sigla: data.professorSigla ?? u.professor_sigla,
              professorLotacao: data.professorLotacao ?? u.professorLotacao,
              professorAtivoCftp: data.professorAtivoCftp ?? u.professorAtivoCftp,
              professorAtivoItinerante: data.professorAtivoItinerante ?? u.professorAtivoItinerante,
              professorAtivoCta: data.professorAtivoCta ?? u.professorAtivoCta,
              professorConfigPorMateria: data.professorConfigPorMateria ?? u.professorConfigPorMateria,
              teacherSubjects: data.teacherSubjects ?? u.teacherSubjects,
              teacherSubject: data.teacherSubject ?? u.teacherSubject
            }
          : u
      );
      if (this.state.currentUser && this.state.currentUser.id === userId) {
        const updated = this.state.users.find((u) => u.id === userId);
        if (updated) this.state.currentUser = { ...this.state.currentUser, ...updated };
      }
      this.notifyListeners();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de conexão ao salvar configuração do professor.' };
    }
  }

  public async updateProfessorSelfPreferences(payload: {
    professorDisponivelCftp?: boolean;
    professorDisponivelItinerante?: boolean;
    professorDisponivelCta?: boolean;
    prefiroNaoTrabalharCom?: string[];
    professorConfigPorMateria?: Partial<
      Record<
        'MEAF' | 'TAP' | 'DP',
        {
          disponivelCftp?: boolean;
          disponivelItinerante?: boolean;
          disponivelCta?: boolean;
          prefiroNaoTrabalharCom?: string[];
          horariosIndisponiveisCftp?: Record<string, string[]>;
          dispostoExcederHonorariosMensais?: boolean;
          dispostoExcederHonorariosAnuais?: boolean;
        }
      >
    >;
  }): Promise<{ success: boolean; error?: string }> {
    const current = this.state.currentUser;
    if (!current?.id) return { success: false, error: 'Sessão de usuário não identificada.' };
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(current.id)}/professor-self-preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({ ...payload, actor: current })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar preferências do professor.' };
      const patch = {
        professorDisponivelCftp: data.professorDisponivelCftp ?? current.professorDisponivelCftp,
        professorDisponivelItinerante: data.professorDisponivelItinerante ?? current.professorDisponivelItinerante,
        professorDisponivelCta: data.professorDisponivelCta ?? current.professorDisponivelCta,
        prefiroNaoTrabalharCom: data.prefiroNaoTrabalharCom ?? current.prefiroNaoTrabalharCom,
        professorConfigPorMateria: data.professorConfigPorMateria ?? current.professorConfigPorMateria
      };
      this.state.currentUser = { ...current, ...patch };
      this.state.users = this.state.users.map((u) => (u.id === current.id ? { ...u, ...patch } : u));
      try {
        localStorage.setItem('armaria_current_user', JSON.stringify(this.state.currentUser));
      } catch {}
      this.notifyListeners();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar preferências do professor.' };
    }
  }

  public async updateMyProfilePhoto(
    fotoUrl: string | null
  ): Promise<{ success: boolean; fotoUrl?: string | null; error?: string }> {
    const current = this.state.currentUser;
    if (!current || !current.id) {
      return { success: false, error: 'Sessão de usuário não identificada.' };
    }
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(current.id)}/photo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fotoUrl, actor: current })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Erro ao salvar foto do perfil.' };
      }
      const nextFoto = data.fotoUrl ?? null;
      this.state.currentUser = { ...current, fotoUrl: nextFoto };
      this.state.users = this.state.users.map(u =>
        u.id === current.id ? { ...u, fotoUrl: nextFoto } : u
      );
      try {
        sessionStorage.setItem('armeria_session_user', JSON.stringify(this.state.currentUser));
      } catch {
        // ignore storage quota errors
      }
      await this.refreshFromServer();
      return { success: true, fotoUrl: nextFoto };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de conexão ao salvar foto.' };
    }
  }

  public async deleteUser(id: string): Promise<boolean> {
    const res = await fetch(`/api/users/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir policial.');
    await this.refreshFromServer();
    return true;
  }

  public async unlinkUserFromUnit(id: string): Promise<boolean> {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}/desvincular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao desvincular usuário.');
    await this.refreshFromServer();
    return true;
  }

  public async linkUserToUnit(
    id: string,
    payload: { unitId?: string; departmentId?: string }
  ): Promise<{ success: boolean; unitId: string; departmentId: string; unitName: string; departmentName: string }> {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}/vincular-unidade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: payload.unitId || '',
        departmentId: payload.departmentId || '',
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao incluir policial na unidade.');
    await this.refreshFromServer();
    return data;
  }

  public async lookupUserByMasp(masp: string): Promise<{
    id: string;
    masp: string;
    name: string;
    cargo: string;
    departmentId: string;
    unitId: string;
    unitName: string;
    departmentName: string;
    isUnlinked: boolean;
    hasSystemAccess: boolean;
    isTeacher: boolean;
  } | null> {
    const digits = String(masp || '').replace(/\D/g, '').trim();
    if (!digits) return null;
    try {
      const res = await fetch(`/api/users/search-by-masp/${encodeURIComponent(digits)}`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  // --- COURSES ---
  public getCourses(): Course[] {
    return this.state.courses;
  }

  public async addCourse(data: Partial<Course> & { name: string }): Promise<Course> {
    const res = await fetch('/api/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const course = await res.json();
    if (!res.ok) throw new Error(course.error || 'Erro ao adicionar curso.');
    await this.refreshFromServer();
    return course;
  }

  public async updateCourse(id: string, data: Partial<Course>): Promise<Course> {
    const res = await fetch('/api/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, id, actor: this.state.currentUser })
    });
    const course = await res.json();
    if (!res.ok) throw new Error(course.error || 'Erro ao atualizar curso.');
    await this.refreshFromServer();
    return course;
  }

  public async deleteCourse(id: string): Promise<boolean> {
    const res = await fetch(`/api/courses/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir curso.');
    await this.refreshFromServer();
    return true;
  }

  // --- AVAILABLE WEAPON TYPES ---
  public getAvailableWeaponTypes(): AvailableWeaponType[] {
    return this.state.availableWeaponTypes || [];
  }

  public async addOrUpdateAvailableWeaponType(data: { id?: string; name: string; models: string[] }): Promise<AvailableWeaponType> {
    const res = await fetch('/api/available-weapon-types', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao salvar tipo de arma disponível.');
    await this.refreshFromServer();
    return result;
  }

  public async deleteAvailableWeaponType(id: string): Promise<boolean> {
    const res = await fetch(`/api/available-weapon-types/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir tipo de arma disponível.');
    await this.refreshFromServer();
    return true;
  }

  // --- VAULT SPACES ---
  public getVaultSpaces(currentUser?: User | null): VaultSpace[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    if (role === 'Geral') return this.state.vaultSpaces;
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      return this.state.vaultSpaces.filter(v =>
        this.belongsToDepartment(v.unitId, v.departmentId, actor.departmentId, deptUnits)
      );
    }
    return this.state.vaultSpaces.filter(v => v.unitId === actor.unitId);
  }

  public async addVaultSpace(data: Omit<VaultSpace, 'id' | 'createdAt'>): Promise<VaultSpace> {
    const res = await fetch('/api/vault-spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const space = await res.json();
    if (!res.ok) throw new Error(space.error || 'Erro ao criar local no cofre.');
    await this.refreshFromServer();
    return space;
  }

  public async updateVaultSpace(id: string, data: Partial<Omit<VaultSpace, 'id' | 'createdAt'>>): Promise<VaultSpace> {
    const res = await fetch(`/api/vault-spaces/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const space = await res.json();
    if (!res.ok) throw new Error(space.error || 'Erro ao atualizar local do cofre.');
    await this.refreshFromServer();
    const updated = this.state.vaultSpaces.find(v => v.id === id);
    if (!updated) throw new Error('Local do cofre não encontrado.');
    return updated;
  }

  public async deleteVaultSpace(id: string): Promise<boolean> {
    const res = await fetch(`/api/vault-spaces/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir local do cofre.');
    await this.refreshFromServer();
    return true;
  }

  // --- CALIBERS / CADASTRO DE MUNIÇÃO ---
  public getCalibers(): Caliber[] {
    return this.state.calibers;
  }

  public async addCaliber(name: string, fabricante?: string, tipo?: string, peso?: string): Promise<Caliber> {
    const res = await fetch('/api/calibers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, fabricante, tipo, peso, actor: this.state.currentUser })
    });
    const caliber = await res.json();
    if (!res.ok) throw new Error(caliber.error || 'Erro ao cadastrar munição/calibre.');
    await this.refreshFromServer();
    return caliber;
  }

  public async updateCaliber(id: string, name: string, fabricante?: string, tipo?: string, peso?: string): Promise<Caliber> {
    const res = await fetch(`/api/calibers/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, fabricante, tipo, peso, actor: this.state.currentUser })
    });
    const caliber = await res.json();
    if (!res.ok) throw new Error(caliber.error || 'Erro ao atualizar munição/calibre.');
    await this.refreshFromServer();
    return caliber;
  }

  public async deleteCaliber(id: string): Promise<boolean> {
    const res = await fetch(`/api/calibers/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir calibre.');
    await this.refreshFromServer();
    return true;
  }

  // --- AMMUNITION ---
  public getAmmoStocks(currentUser?: User | null): AmmunitionStock[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    if (role === 'Geral') return this.state.ammoStocks;
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      const deptVaultIds = new Set(
        this.state.vaultSpaces
          .filter(v => this.belongsToDepartment(v.unitId, v.departmentId, actor.departmentId, deptUnits))
          .map(v => v.id)
      );
      return this.state.ammoStocks.filter(s =>
        this.belongsToDepartment(s.unitId, s.departmentId, actor.departmentId, deptUnits) ||
        (s.vaultSpaceId ? deptVaultIds.has(s.vaultSpaceId) : false)
      );
    }
    const unitVaultIds = new Set(
      this.state.vaultSpaces.filter(v => v.unitId === actor.unitId).map(v => v.id)
    );
    return this.state.ammoStocks.filter(
      s => s.unitId === actor.unitId || (s.vaultSpaceId ? unitVaultIds.has(s.vaultSpaceId) : false)
    );
  }

  public getAmmoMovements(currentUser?: User | null): AmmunitionMovement[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    if (role === 'Geral') return this.state.ammoMovements;
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      return this.state.ammoMovements.filter(m =>
        this.belongsToDepartment(m.unitId, m.departmentId, actor.departmentId, deptUnits)
      );
    }
    return this.state.ammoMovements.filter(m => m.unitId === actor.unitId || (!m.unitId && m.departmentId === actor.departmentId));
  }

  public async addAmmoMovement(data: {
    type: 'Entrada' | 'Saída';
    caliberId: string;
    quantity: number;
    vaultSpaceId: string;
    recipientOrReason: string;
    fabricante?: string;
    tipoMunicao?: string;
    pesoMunicao?: string;
    loteMunicao?: string;
    anoFabricacao?: number | string;
    destinacao?: string;
    responsibleType?: 'SISTEMA' | 'FORA_DO_SISTEMA';
    responsibleUserId?: string;
    responsibleName?: string;
    responsibleMasp?: string;
    observation?: string;
    observacao?: string;
    observacaoEstoqueMunicao?: string;
    stockObservation?: string;
  }): Promise<AmmunitionMovement> {
    const res = await fetch('/api/ammo-movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const mov = await res.json();
    if (!res.ok) throw new Error(mov.error || 'Erro ao registrar movimentação de munição.');
    await this.refreshFromServer();
    return mov;
  }

  public recordAmmoMovement(data: {
    type: 'Entrada' | 'Saída';
    caliberId: string;
    quantity: number;
    vaultSpaceId: string;
    recipientOrReason: string;
    fabricante?: string;
    tipoMunicao?: string;
    pesoMunicao?: string;
    loteMunicao?: string;
    anoFabricacao?: number | string;
    destinacao?: string;
    responsibleType?: 'SISTEMA' | 'FORA_DO_SISTEMA';
    responsibleUserId?: string;
    responsibleName?: string;
    responsibleMasp?: string;
    observation?: string;
    observacao?: string;
    observacaoEstoqueMunicao?: string;
    stockObservation?: string;
  }) {
    return this.addAmmoMovement(data);
  }

  public async returnUnusedAmmo(id: string, returnQuantity: number): Promise<boolean> {
    const res = await fetch(`/api/ammo-movements/${id}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnQuantity, actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao registrar devolução de munição.');
    await this.refreshFromServer();
    return true;
  }

  public async updateAmmoStock(
    id: string,
    data: { 
      quantity: number; 
      caliberId?: string; 
      fabricante?: string;
      tipoMunicao?: string;
      pesoMunicao?: string;
      loteMunicao?: string;
      anoFabricacao?: number | string;
      destinacao?: string;
      additionalInfo?: string;
      observacao?: string;
      observacaoEstoqueMunicao?: string;
      targetVaultSpaceId?: string;
      transferQuantity?: number;
      transferObservation?: string;
    },
    actorUser?: User
  ): Promise<boolean> {
    const actor = actorUser || this.state.currentUser;
    const res = await fetch(`/api/ammo-stocks/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor })
    });
    const resData = await res.json();
    if (!res.ok) throw new Error(resData.error || 'Erro ao alterar dados de estoque de munição.');
    await this.refreshFromServer();
    return true;
  }

  public async deleteAmmoStock(id: string, actorUser?: User): Promise<boolean> {
    const actor = actorUser || this.state.currentUser;
    const res = await fetch(`/api/ammo-stocks/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir registro de estoque.');
    this.state.ammoStocks = this.state.ammoStocks.filter(s => s.id !== id);
    await this.refreshFromServer();
    return true;
  }

  public async deleteAmmoMovement(id: string, actorUser?: User): Promise<boolean> {
    const actor = actorUser || this.state.currentUser;
    const res = await fetch(`/api/ammo-movements/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir lançamento de movimentação de munição.');
    this.state.ammoMovements = this.state.ammoMovements.filter(m => m.id !== id);
    await this.refreshFromServer();
    return true;
  }

  // --- WEAPONS ---
  public getWeapons(currentUser?: User | null): Weapon[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);

    if (role === 'Geral') {
      return this.state.weapons;
    }
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      return this.state.weapons.filter(w =>
        (!w.departmentId && !w.unitId) ||
        this.belongsToDepartment(w.unitId, w.departmentId, actor.departmentId, deptUnits)
      );
    }
    // Policial or Armeiro scoped to unit: vê todas as armas da sua unidade
    return this.state.weapons.filter(w =>
      !w.unitId ? (!actor.departmentId || w.departmentId === actor.departmentId) : w.unitId === actor.unitId
    );
  }

  public getAllWeapons(): Weapon[] {
    return this.state.weapons || [];
  }

  public getAllWeaponsForAdmin(currentUser?: User | null): Weapon[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    if (role === 'Geral') return this.state.weapons;
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      return this.state.weapons.filter(w =>
        this.belongsToDepartment(w.unitId, w.departmentId, actor.departmentId, deptUnits)
      );
    }
    return this.state.weapons.filter(w => w.unitId === actor.unitId);
  }

  public async addWeapon(data: Omit<Weapon, 'id' | 'createdAt' | 'status'>): Promise<Weapon> {
    const res = await fetch('/api/weapons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const weap = await res.json();
    if (!res.ok) throw new Error(weap.error || 'Erro ao cadastrar arma.');
    await this.refreshFromServer();
    return weap;
  }

  public async updateWeapon(id: string, updates: Partial<Weapon>): Promise<boolean> {
    const res = await fetch(`/api/weapons/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...updates, actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar arma.');
    await this.refreshFromServer();
    return true;
  }

  public async deleteWeapon(id: string): Promise<boolean> {
    const res = await fetch(`/api/weapons/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir arma.');
    await this.refreshFromServer();
    return true;
  }

  // --- WEAPON SHOTS / DISPAROS ---
  public async addWeaponShots(
    weaponId: string,
    shotCount: number,
    reason: string,
    officerName: string,
    officerMasp?: string
  ): Promise<{ newTotal: number }> {
    const res = await fetch(`/api/weapons/${weaponId}/add-shots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shotCount,
        reason,
        officerName,
        officerMasp,
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao registrar disparos.');
    await this.refreshFromServer();
    return data;
  }

  public async getWeaponShots(weaponId: string): Promise<WeaponShotRecord[]> {
    const res = await fetch(`/api/weapons/${weaponId}/shots`);
    if (!res.ok) return [];
    return await res.json();
  }

  // --- WEAPON CUSTODY EXITS / RETURNS (DAR SAÍDA / DAR ENTRADA) ---
  public getWeaponCustodyHistory(weaponId: string): WeaponCustodyMovement[] {
    return (this.state.weaponCustodyHistory || [])
      .filter(h => h.weaponId === weaponId)
      .sort((a, b) => new Date(b.exitDate).getTime() - new Date(a.exitDate).getTime());
  }

  public async fetchWeaponCustodyHistory(weaponId: string): Promise<WeaponCustodyMovement[]> {
    try {
      const res = await fetch(`/api/weapons/${encodeURIComponent(weaponId)}/custody-history`, {
        headers: { 'x-skip-preloader': 'true' }
      });
      if (!res.ok) return this.getWeaponCustodyHistory(weaponId);
      const data: WeaponCustodyMovement[] = await res.json();
      const others = (this.state.weaponCustodyHistory || []).filter(h => h.weaponId !== weaponId);
      this.state.weaponCustodyHistory = [...data, ...others];
      return data;
    } catch {
      return this.getWeaponCustodyHistory(weaponId);
    }
  }

  public async darSaidaArma(
    weaponId: string,
    overrides?: { custodyUserName?: string; authorizerUserName?: string }
  ): Promise<{ status: Weapon['status']; record: WeaponCustodyMovement }> {
    const res = await fetch(`/api/weapons/${encodeURIComponent(weaponId)}/dar-saida`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        custodyUserName: overrides?.custodyUserName,
        authorizerUserName: overrides?.authorizerUserName,
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao registrar saída da arma.');

    const target = this.state.weapons.find(w => w.id === weaponId);
    if (target) {
      target.status = 'Com o Policial';
    }
    if (data.record) {
      this.state.weaponCustodyHistory = [data.record, ...(this.state.weaponCustodyHistory || [])];
    }

    await this.refreshFromServer();
    return { status: 'Com o Policial', record: data.record };
  }

  public async darEntradaArma(
    weaponId: string,
    shotsFired: number
  ): Promise<{ status: Weapon['status']; shotCount: number; shotsAdded: number; record?: WeaponCustodyMovement }> {
    const cleanShots = Math.max(0, parseInt(String(shotsFired || 0), 10) || 0);
    const res = await fetch(`/api/weapons/${encodeURIComponent(weaponId)}/dar-entrada`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shotsFired: cleanShots,
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao registrar entrada da arma.');

    const target = this.state.weapons.find(w => w.id === weaponId);
    if (target) {
      target.status = 'Acautelada';
      if (cleanShots > 0) {
        target.shotCount = (target.shotCount || 0) + cleanShots;
      }
    }
    if (data.record) {
      this.state.weaponCustodyHistory = (this.state.weaponCustodyHistory || []).map(h =>
        h.id === data.record.id ? data.record : h
      );
      if (!this.state.weaponCustodyHistory.some(h => h.id === data.record.id)) {
        this.state.weaponCustodyHistory.unshift(data.record);
      }
    }

    await this.refreshFromServer();
    return {
      status: 'Acautelada',
      shotCount: data.shotCount ?? (target?.shotCount || 0),
      shotsAdded: cleanShots,
      record: data.record
    };
  }

  // --- WEAPON MAINTENANCE ---
  public async getMaintenances(weaponId?: string): Promise<WeaponMaintenance[]> {
    const url = weaponId ? `/api/maintenances?weaponId=${encodeURIComponent(weaponId)}` : '/api/maintenances';
    const res = await fetch(url);
    if (!res.ok) return [];
    return await res.json();
  }

  public async sendWeaponToMaintenance(weaponId: string, payload: {
    type: 'Interna' | 'Externa';
    sentDate: string;
    sentArmorerName: string;
    sentDescription: string;
    workshopName?: string;
    workshopCep?: string;
    workshopStreet?: string;
    workshopNumber?: string;
    workshopComplement?: string;
    workshopNeighborhood?: string;
    workshopCity?: string;
    workshopState?: string;
    workshopArmorerName?: string;
    workshopCredenciamentoPf?: string;
    saveWorkshop?: boolean;
  }): Promise<{ id: string }> {
    const res = await fetch(`/api/weapons/${weaponId}/maintenance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao enviar arma para manutenção.');
    await this.refreshFromServer();
    return data;
  }

  public async receiveWeaponFromMaintenance(maintenanceId: string, payload: {
    returnDate: string;
    returnArmorerName: string;
    returnServiceDescription: string;
    targetVaultSpaceId?: string;
  }): Promise<{
    success: boolean;
    manutencaoId?: string;
    paneConcluida?: boolean;
    tirosAdicionados?: number;
    totalShotsAfter?: number;
  }> {
    const res = await fetch(`/api/maintenances/${encodeURIComponent(maintenanceId)}/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao receber arma da manutenção.');
    await this.refreshFromServer();
    return data;
  }

  // --- EXTERNAL WORKSHOPS ---
  public async getExternalWorkshops(): Promise<ExternalWorkshop[]> {
    const res = await fetch('/api/external-workshops');
    if (!res.ok) return [];
    return await res.json();
  }

  public async saveExternalWorkshop(workshop: Partial<ExternalWorkshop>): Promise<ExternalWorkshop> {
    const res = await fetch('/api/external-workshops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...workshop,
        actor: this.state.currentUser
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar armeria externa.');
    return data;
  }

  public async deleteExternalWorkshop(id: string): Promise<boolean> {
    const res = await fetch(`/api/external-workshops/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao excluir armeria.');
    return true;
  }

  // --- WEAPON TRANSFERS BETWEEN UNITS ---
  public getWeaponTransfers(currentUser?: User | null, unitIdFilter?: string): WeaponTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const allowedRoles = ['Geral', 'Administrador', 'Armeiro', 'Policial'];
    if (!allowedRoles.includes(role)) return [];

    const allTransfers = this.state.weaponTransfers || [];
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();

    let scoped = allTransfers;
    if (role !== 'Geral') {
      if (isDeptScoped && actor.departmentId) {
        scoped = allTransfers.filter(t =>
          this.belongsToDepartment(t.originUnitId, t.originDepartmentId, actor.departmentId, deptUnits) ||
          this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits) ||
          t.destinationArmorerId === actor.id ||
          t.transferredByUserId === actor.id
        );
      } else if (actor.unitId) {
        scoped = allTransfers.filter(
          t => t.originUnitId === actor.unitId || t.destinationUnitId === actor.unitId
        );
      } else {
        scoped = allTransfers.filter(
          t => t.destinationArmorerId === actor.id || t.transferredByUserId === actor.id
        );
      }
    }

    if (unitIdFilter && unitIdFilter !== 'ALL') {
      return scoped.filter(
        t => t.originUnitId === unitIdFilter || t.destinationUnitId === unitIdFilter
      );
    }

    return scoped;
  }

  public getPendingIncomingTransfers(currentUser?: User | null): WeaponTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();
    const transfers = this.getWeaponTransfers(actor);
    return transfers.filter(t => {
      if (t.status !== 'Pendente') return false;
      if (t.destinationArmorerId && t.destinationArmorerId === actor.id) return true;
      if (role === 'Geral') return true;
      if (isDeptScoped && actor.departmentId) {
        return this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits);
      }
      if (actor.unitId) {
        return t.destinationUnitId === actor.unitId;
      }
      return false;
    });
  }

  public async transferWeapons(data: {
    originDepartmentId?: string;
    originDepartmentName?: string;
    originUnitId?: string;
    originUnitName?: string;
    destinationDepartmentId: string;
    destinationDepartmentName: string;
    destinationUnitId: string;
    destinationUnitName: string;
    destinationArmorerId?: string;
    destinationArmorerName?: string;
    destinationArmorerMasp?: string;
    destinationVaultSpaceId?: string;
    destinationVaultSpaceCode?: string;
    receiverOrTransporterName: string;
    receiverOrTransporterMasp: string;
    receiverOrTransporterCargo?: string;
    reason: string;
    weapons: {
      weaponId: string;
      serialNumber: string;
      type: string;
      model: string;
      manufacturer: string;
      caliber: string;
      magazineQuantity: number;
      originVaultCode?: string;
    }[];
    observation?: string;
  }): Promise<WeaponTransfer> {
    const res = await fetch('/api/weapon-transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao realizar transferência de armas.');
    await this.refreshFromServer();
    return result.transfer;
  }

  public async receiveWeaponTransfer(
    transferId: string,
    destinationVaultSpaceId: string,
    observation?: string
  ): Promise<WeaponTransfer | null> {
    const res = await fetch(`/api/weapon-transfers/${transferId}/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destinationVaultSpaceId,
        observation,
        actor: this.state.currentUser
      })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao receber armamento.');
    await this.refreshFromServer();
    return result.transfer || (this.state.weaponTransfers.find(t => t.id === transferId) || null);
  }

  public async undoWeaponTransfer(
    transferId: string,
    reason?: string
  ): Promise<boolean> {
    const res = await fetch(`/api/weapon-transfers/${transferId}/undo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason,
        actor: this.state.currentUser
      })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao desfazer transferência.');
    await this.refreshFromServer();
    return true;
  }

  public getPendingOutgoingTransfers(currentUser?: User | null): WeaponTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();
    const transfers = this.getWeaponTransfers(actor);
    return transfers.filter(t => {
      if (t.status !== 'Pendente') return false;
      if (role === 'Geral') return true;
      if (t.transferredByUserId === actor.id) return true;
      if (isDeptScoped && actor.departmentId) {
        return this.belongsToDepartment(t.originUnitId, t.originDepartmentId, actor.departmentId, deptUnits);
      }
      return t.originUnitId === actor.unitId;
    });
  }

  // --- AMMO TRANSFERS BETWEEN UNITS ---
  public getAmmoTransfers(currentUser?: User | null, unitIdFilter?: string): AmmoTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const allowedRoles = ['Geral', 'Administrador', 'Armeiro', 'Policial'];
    if (!allowedRoles.includes(role)) return [];

    const allTransfers = this.state.ammoTransfers || [];
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();

    let scoped = allTransfers;
    if (role !== 'Geral') {
      if (isDeptScoped && actor.departmentId) {
        scoped = allTransfers.filter(t =>
          this.belongsToDepartment(t.originUnitId, t.originDepartmentId, actor.departmentId, deptUnits) ||
          this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits) ||
          t.destinationArmorerId === actor.id ||
          t.transferredByUserId === actor.id
        );
      } else if (actor.unitId) {
        scoped = allTransfers.filter(
          t => t.originUnitId === actor.unitId || t.destinationUnitId === actor.unitId
        );
      } else {
        scoped = allTransfers.filter(
          t => t.destinationArmorerId === actor.id || t.transferredByUserId === actor.id
        );
      }
    }

    if (unitIdFilter && unitIdFilter !== 'ALL') {
      return scoped.filter(
        t => t.originUnitId === unitIdFilter || t.destinationUnitId === unitIdFilter
      );
    }

    return scoped;
  }

  public getPendingIncomingAmmoTransfers(currentUser?: User | null): AmmoTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();
    const transfers = this.getAmmoTransfers(actor);
    return transfers.filter(t => {
      if (t.status !== 'Pendente') return false;
      if (t.destinationArmorerId && t.destinationArmorerId === actor.id) return true;
      if (role === 'Geral') return true;
      if (isDeptScoped && actor.departmentId) {
        return this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits);
      }
      if (actor.unitId) {
        return t.destinationUnitId === actor.unitId;
      }
      return false;
    });
  }

  public async transferAmmo(data: {
    originDepartmentId?: string;
    originDepartmentName?: string;
    originUnitId?: string;
    originUnitName?: string;
    destinationDepartmentId: string;
    destinationDepartmentName: string;
    destinationUnitId: string;
    destinationUnitName: string;
    destinationArmorerId?: string;
    destinationArmorerName?: string;
    destinationArmorerMasp?: string;
    receiverOrTransporterName: string;
    receiverOrTransporterMasp: string;
    receiverOrTransporterCargo?: string;
    reason: string;
    items: {
      caliberId: string;
      caliberName: string;
      fabricante?: string;
      tipoMunicao?: string;
      pesoMunicao?: string;
      loteMunicao?: string;
      anoFabricacao?: number | string;
      destinacao?: string;
      quantity: number;
      originVaultSpaceId?: string;
      originVaultCode?: string;
    }[];
    observation?: string;
  }): Promise<AmmoTransfer> {
    const res = await fetch('/api/ammo-transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao realizar transferência de munições.');
    await this.refreshFromServer();
    return result;
  }

  public async receiveAmmoTransfer(
    transferId: string,
    destinationVaultSpaceId: string,
    observation?: string
  ): Promise<boolean> {
    const res = await fetch(`/api/ammo-transfers/${transferId}/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destinationVaultSpaceId,
        observation,
        actor: this.state.currentUser
      })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao dar recibo nas munições.');
    await this.refreshFromServer();
    return true;
  }

  public async undoAmmoTransfer(transferId: string): Promise<boolean> {
    const res = await fetch(`/api/ammo-transfers/${transferId}/undo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao desfazer transferência de munições.');
    await this.refreshFromServer();
    return true;
  }

  // --- EXPLOSIVO TRANSFERS BETWEEN UNITS ---
  public getExplosivoTransfers(currentUser?: User | null, unitIdFilter?: string): ExplosivoTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const list = this.state.explosivoTransfers || [];
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();

    let scoped = list;
    if (role !== 'Geral') {
      if (isDeptScoped && actor.departmentId) {
        scoped = list.filter(t =>
          this.belongsToDepartment(t.originUnitId, t.originDepartmentId, actor.departmentId, deptUnits) ||
          this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits) ||
          t.destinationArmorerId === actor.id ||
          t.transferredByUserId === actor.id
        );
      } else if (actor.unitId) {
        scoped = list.filter(
          t => t.originUnitId === actor.unitId || t.destinationUnitId === actor.unitId
        );
      } else {
        scoped = list.filter(
          t => t.destinationArmorerId === actor.id || t.transferredByUserId === actor.id
        );
      }
    }

    if (unitIdFilter && unitIdFilter !== 'ALL') {
      return scoped.filter(
        t => t.originUnitId === unitIdFilter || t.destinationUnitId === unitIdFilter
      );
    }

    return scoped;
  }

  public getPendingIncomingExplosivoTransfers(currentUser?: User | null): ExplosivoTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();
    const transfers = this.getExplosivoTransfers(actor);
    return transfers.filter(t => {
      if (t.status !== 'Pendente') return false;
      if (t.destinationArmorerId && t.destinationArmorerId === actor.id) return true;
      if (role === 'Geral') return true;
      if (isDeptScoped && actor.departmentId) {
        return this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits);
      }
      if (actor.unitId) {
        return t.destinationUnitId === actor.unitId;
      }
      return false;
    });
  }

  public async transferExplosivo(data: {
    originDepartmentId?: string;
    originDepartmentName?: string;
    originUnitId?: string;
    originUnitName?: string;
    destinationDepartmentId: string;
    destinationDepartmentName: string;
    destinationUnitId: string;
    destinationUnitName: string;
    destinationArmorerId?: string;
    destinationArmorerName?: string;
    destinationArmorerMasp?: string;
    receiverOrTransporterName: string;
    receiverOrTransporterMasp: string;
    receiverOrTransporterCargo?: string;
    reason: string;
    explosivoId: string;
    quantidade: number;
    observation?: string;
  }): Promise<ExplosivoTransfer> {
    const actor = this.state.currentUser;
    if (!actor) throw new Error('Usuário não autenticado.');

    const exp = this.state.explosivos.find(e => e.id === data.explosivoId);
    if (!exp) throw new Error('Material explosivo não encontrado.');
    if (exp.quantidade < data.quantidade) {
      throw new Error(`Quantidade solicitada (${data.quantidade}) maior que o saldo em estoque (${exp.quantidade}).`);
    }

    const updatedQty = exp.quantidade - data.quantidade;
    await this.saveExplosivo({
      ...exp,
      quantidade: updatedQty
    });

    const transferId = `TRF-EXP-${Date.now()}`;
    const newTransfer: ExplosivoTransfer = {
      id: transferId,
      protocolNumber: `TRF-EXP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`,
      transferDate: new Date().toISOString(),
      originDepartmentId: data.originDepartmentId || exp.departmentId || actor.departmentId || '',
      originDepartmentName: data.originDepartmentName || this.state.departments.find(d => d.id === exp.departmentId)?.name || '',
      originUnitId: data.originUnitId || exp.unitId || actor.unitId || '',
      originUnitName: data.originUnitName || this.state.units.find(u => u.id === exp.unitId)?.name || '',
      destinationDepartmentId: data.destinationDepartmentId,
      destinationDepartmentName: data.destinationDepartmentName,
      destinationUnitId: data.destinationUnitId,
      destinationUnitName: data.destinationUnitName,
      destinationArmorerId: data.destinationArmorerId,
      destinationArmorerName: data.destinationArmorerName,
      destinationArmorerMasp: data.destinationArmorerMasp,
      transferredByUserId: actor.id,
      transferredByUserName: actor.name,
      transferredByUserMasp: actor.masp,
      transferredByUserRole: actor.role,
      receiverOrTransporterName: data.receiverOrTransporterName,
      receiverOrTransporterMasp: data.receiverOrTransporterMasp,
      receiverOrTransporterCargo: data.receiverOrTransporterCargo,
      reason: data.reason,
      explosivoId: exp.id,
      nomeExplosivo: exp.nome,
      tipoNome: exp.tipo,
      subtipoNome: exp.subtipo,
      quantidade: data.quantidade,
      unidadeMedida: exp.unidadeMedida,
      lote: exp.lote,
      originVaultCode: exp.localArmazenamento,
      observation: data.observation,
      status: 'Pendente',
      createdAt: new Date().toISOString()
    };

    if (!this.state.explosivoTransfers) this.state.explosivoTransfers = [];
    this.state.explosivoTransfers.unshift(newTransfer);
    try {
      localStorage.setItem('pcmg_explosivo_transfers', JSON.stringify(this.state.explosivoTransfers));
    } catch {}

    await this.saveMovimentacaoExplosivo({
      explosivoId: exp.id,
      nomeExplosivo: exp.nome,
      tipoMovimentacao: 'Transferência',
      quantidade: data.quantidade,
      unidadeMedida: exp.unidadeMedida,
      motivo: `Transferência para a unidade: ${data.destinationUnitName} (${data.reason})`,
      responsavelNome: data.receiverOrTransporterName,
      responsavelMasp: data.receiverOrTransporterMasp,
      localOrigemDestino: `${data.destinationUnitName} - Destinatário: ${data.destinationArmorerName || 'Armeiro'}`,
      dataMovimentacao: new Date().toISOString().slice(0, 10),
      observacoes: data.observation
    });

    return newTransfer;
  }

  public async receiveExplosivoTransfer(
    transferId: string,
    destinationVaultSpaceId: string,
    observation?: string
  ): Promise<boolean> {
    const actor = this.state.currentUser;
    if (!actor) throw new Error('Usuário não autenticado.');

    const transfer = (this.state.explosivoTransfers || []).find(t => t.id === transferId);
    if (!transfer) throw new Error('Transferência de explosivo não encontrada.');
    if (transfer.status !== 'Pendente') throw new Error('Esta transferência já foi recebida ou cancelada.');

    const vault = this.state.vaultSpaces.find(v => v.id === destinationVaultSpaceId);
    const vaultCode = vault ? vault.code : 'Paiol Principal';

    transfer.status = 'Recebido';
    transfer.receivedAt = new Date().toISOString();
    transfer.receivedByUserId = actor.id;
    transfer.receivedByUserName = actor.name;
    transfer.receivedByUserMasp = actor.masp;
    transfer.destinationVaultSpaceId = destinationVaultSpaceId;
    transfer.destinationVaultSpaceCode = vaultCode;
    if (observation) {
      transfer.observation = (transfer.observation ? transfer.observation + ' | ' : '') + `Recibo: ${observation}`;
    }

    try {
      localStorage.setItem('pcmg_explosivo_transfers', JSON.stringify(this.state.explosivoTransfers));
    } catch {}

    const destExp = this.state.explosivos.find(e =>
      e.unitId === transfer.destinationUnitId &&
      (e.nome || '').trim().toLowerCase() === (transfer.nomeExplosivo || '').trim().toLowerCase() &&
      (e.lote || '').trim().toLowerCase() === (transfer.lote || '').trim().toLowerCase()
    );

    if (destExp) {
      await this.saveExplosivo({
        ...destExp,
        quantidade: destExp.quantidade + transfer.quantidade,
        vaultSpaceId: destinationVaultSpaceId,
        localArmazenamento: vaultCode
      });
    } else {
      const originalExp = this.state.explosivos.find(e => e.id === transfer.explosivoId);
      await this.saveExplosivo({
        nome: transfer.nomeExplosivo,
        tipo: transfer.tipoNome || originalExp?.tipo || 'Outros',
        subtipo: transfer.subtipoNome || originalExp?.subtipo || '',
        quantidade: transfer.quantidade,
        unidadeMedida: transfer.unidadeMedida || 'kg',
        lote: transfer.lote || 'LOTE-TRF',
        fabricante: originalExp?.fabricante || 'CBC',
        dataFabricacao: originalExp?.dataFabricacao,
        dataValidade: originalExp?.dataValidade,
        classeRisco: originalExp?.classeRisco || '1.1D',
        localArmazenamento: vaultCode,
        vaultSpaceId: destinationVaultSpaceId,
        status: 'Operacional',
        departmentId: transfer.destinationDepartmentId,
        unitId: transfer.destinationUnitId,
        observacoes: `Recebido via Transferência ${transfer.protocolNumber || transfer.id} da unidade ${transfer.originUnitName}`
      });
    }

    await this.refreshFromServer();
    return true;
  }

  // --- MATERIAL TRANSFERS BETWEEN UNITS ---
  public getMaterialTransfers(currentUser?: User | null, unitIdFilter?: string): MaterialTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const list = this.state.materialTransfers || [];
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();

    let scoped = list;
    if (role !== 'Geral') {
      if (isDeptScoped && actor.departmentId) {
        scoped = list.filter(t =>
          this.belongsToDepartment(t.originUnitId, t.originDepartmentId, actor.departmentId, deptUnits) ||
          this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits) ||
          t.destinationArmorerId === actor.id ||
          t.transferredByUserId === actor.id
        );
      } else if (actor.unitId) {
        scoped = list.filter(
          t => t.originUnitId === actor.unitId || t.destinationUnitId === actor.unitId
        );
      } else {
        scoped = list.filter(
          t => t.destinationArmorerId === actor.id || t.transferredByUserId === actor.id
        );
      }
    }

    if (unitIdFilter && unitIdFilter !== 'ALL') {
      return scoped.filter(
        t => t.originUnitId === unitIdFilter || t.destinationUnitId === unitIdFilter
      );
    }

    return scoped;
  }

  public getPendingIncomingMaterialTransfers(currentUser?: User | null): MaterialTransfer[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    const isDeptScoped = this.hasDepartmentScope(actor);
    const deptUnits = isDeptScoped ? this.getDepartmentUnitIds(actor.departmentId) : new Set<string>();
    const transfers = this.getMaterialTransfers(actor);
    return transfers.filter(t => {
      if (t.status !== 'Pendente') return false;
      if (t.destinationArmorerId && t.destinationArmorerId === actor.id) return true;
      if (role === 'Geral') return true;
      if (isDeptScoped && actor.departmentId) {
        return this.belongsToDepartment(t.destinationUnitId, t.destinationDepartmentId, actor.departmentId, deptUnits);
      }
      if (actor.unitId) {
        return t.destinationUnitId === actor.unitId;
      }
      return false;
    });
  }

  public async transferMaterial(data: {
    originDepartmentId?: string;
    originDepartmentName?: string;
    originUnitId?: string;
    originUnitName?: string;
    destinationDepartmentId: string;
    destinationDepartmentName: string;
    destinationUnitId: string;
    destinationUnitName: string;
    destinationArmorerId?: string;
    destinationArmorerName?: string;
    destinationArmorerMasp?: string;
    receiverOrTransporterName: string;
    receiverOrTransporterMasp: string;
    receiverOrTransporterCargo?: string;
    reason: string;
    materialId: string;
    quantidade: number;
    observation?: string;
  }): Promise<MaterialTransfer> {
    const actor = this.state.currentUser;
    if (!actor) throw new Error('Usuário não autenticado.');

    const mat = this.state.materiais.find(m => m.id === data.materialId);
    if (!mat) throw new Error('Material não encontrado.');
    if (mat.quantidadeDisponivel < data.quantidade) {
      throw new Error(`Quantidade disponível insuficiente (${mat.quantidadeDisponivel}).`);
    }

    const transferId = `TRF-MAT-${Date.now()}`;
    const proto = `TRF-MAT-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
    const newTransfer: MaterialTransfer = {
      id: transferId,
      protocolNumber: proto,
      transferDate: new Date().toISOString(),
      originDepartmentId: data.originDepartmentId || mat.departamentoId || actor.departmentId || '',
      originDepartmentName: data.originDepartmentName || this.state.departments.find(d => d.id === mat.departamentoId)?.name || '',
      originUnitId: data.originUnitId || mat.unidadeId || actor.unitId || '',
      originUnitName: data.originUnitName || this.state.units.find(u => u.id === mat.unidadeId)?.name || '',
      destinationDepartmentId: data.destinationDepartmentId,
      destinationDepartmentName: data.destinationDepartmentName,
      destinationUnitId: data.destinationUnitId,
      destinationUnitName: data.destinationUnitName,
      destinationArmorerId: data.destinationArmorerId,
      destinationArmorerName: data.destinationArmorerName,
      destinationArmorerMasp: data.destinationArmorerMasp,
      transferredByUserId: actor.id,
      transferredByUserName: actor.name,
      transferredByUserMasp: actor.masp,
      transferredByUserRole: actor.role,
      receiverOrTransporterName: data.receiverOrTransporterName,
      receiverOrTransporterMasp: data.receiverOrTransporterMasp,
      receiverOrTransporterCargo: data.receiverOrTransporterCargo,
      reason: data.reason,
      materialId: mat.id,
      nomeMaterial: mat.nome,
      tipoNome: mat.tipoMaterialNome,
      numeroSerie: mat.numeroSerie,
      quantidade: data.quantidade,
      originVaultCode: mat.localGuarda,
      observation: data.observation,
      status: 'Pendente',
      createdAt: new Date().toISOString()
    };

    const res = await fetch('/api/material-transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTransfer)
    });
    const resData = await res.json();
    if (!res.ok) {
      throw new Error(resData.error || 'Erro ao registrar transferência de material.');
    }

    await this.refreshFromServer();
    return { ...newTransfer, id: resData.id || transferId, protocolNumber: resData.protocolNumber || proto };
  }

  public async receiveMaterialTransfer(
    transferId: string,
    destinationVaultSpaceId: string,
    observation?: string
  ): Promise<boolean> {
    const actor = this.state.currentUser;
    if (!actor) throw new Error('Usuário não autenticado.');

    const res = await fetch(`/api/material-transfers/${transferId}/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destinationVaultSpaceId,
        observation,
        actor: {
          id: actor.id,
          name: actor.name,
          masp: actor.masp,
          role: actor.activeRole || actor.role
        }
      })
    });
    const resData = await res.json();
    if (!res.ok) {
      throw new Error(resData.error || 'Erro ao confirmar recebimento da transferência de material.');
    }

    await this.refreshFromServer();
    return true;
  }

  // --- WEAPON MOVEMENTS (CAUTELAS) ---
  public getMovements(currentUser?: User | null): Movement[] {
    const actor = currentUser || this.state.currentUser;
    if (!actor) return [];
    const role = this.getEffectiveRole(actor);
    if (role === 'Geral') return this.state.movements;
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      return this.state.movements.filter(m =>
        this.belongsToDepartment(m.unitId, m.departmentId, actor.departmentId, deptUnits)
      );
    }
    return this.state.movements.filter(m => m.unitId === actor.unitId);
  }

  public getWeaponMovementHistory(weaponId: string): Movement[] {
    return this.state.movements
      .filter(m => m.weaponId === weaponId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5);
  }

  public async requestWithdrawal(data: {
    weaponId: string;
    ammunitionCount: number;
    magazineCount: number;
  }): Promise<boolean> {
    const res = await fetch('/api/movements/request-withdrawal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao solicitar retirada.');
    await this.refreshFromServer();
    return true;
  }

  public async approveWithdrawal(movementId: string): Promise<boolean> {
    const res = await fetch(`/api/movements/${movementId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao aprovar retirada.');
    await this.refreshFromServer();
    return true;
  }

  public async requestReturn(data: {
    movementId: string;
    returnVaultSpaceId: string;
    returningAmmunitionCount: number;
    returningMagazineCount: number;
    divergenceJustification?: string;
  }): Promise<boolean> {
    const res = await fetch(`/api/movements/${data.movementId}/request-return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao solicitar devolução.');
    await this.refreshFromServer();
    return true;
  }

  public async confirmReceipt(movementId: string): Promise<boolean> {
    const res = await fetch(`/api/movements/${movementId}/confirm-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao confirmar recibo.');
    await this.refreshFromServer();
    return true;
  }

  public async deleteMovement(id: string): Promise<boolean> {
    const res = await fetch(`/api/movements/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: this.state.currentUser })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Erro ao excluir movimentação.');
    await this.refreshFromServer();
    return true;
  }

  // --- AUDIT LOGS ---
  public getAuditLogs(): AuditLog[] {
    return this.state.auditLogs;
  }

  // --- ACADEMIA DE POLÍCIA ---
  public getAcademyCourses(): AcademyCourse[] {
    return this.state.academyCourses;
  }

  public async saveAcademyCourse(
    courseData: Partial<AcademyCourse>
  ): Promise<{ success: boolean; error?: string; id?: string; adequacaoResumo?: CftpAdequacaoResumo | null }> {
    try {
      const method = courseData.id ? 'PUT' : 'POST';
      const url = courseData.id ? `/api/academy-courses/${courseData.id}` : '/api/academy-courses';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...courseData, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      await this.refreshFromServer();
      return {
        success: true,
        id: data.id || courseData.id,
        adequacaoResumo: data.adequacaoResumo || null
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getCftpAdequacaoDetalhes(
    courseId: string
  ): Promise<{ success: boolean; data?: CftpAdequacaoDetalhesResponse; error?: string }> {
    try {
      const actorId = this.state.currentUser?.id || '';
      const res = await fetch(
        `/api/cftp-adequacao/${encodeURIComponent(courseId)}?actorId=${encodeURIComponent(actorId)}`,
        { headers: { 'x-actor-id': actorId } }
      );
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async reprocessarCftpAdequacao(
    courseId: string,
    payload: {
      turmaPriorityOrder?: string[];
      preserveManualOverrides?: boolean;
      justificativa?: string;
      usarIA?: boolean;
      instrucoesIA?: string;
    } = {}
  ): Promise<{ success: boolean; summary?: CftpAdequacaoResumo; prioridadeTurmas?: string[]; error?: string }> {
    try {
      const res = await fetch(`/api/cftp-adequacao/${encodeURIComponent(courseId)}/reprocessar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      await this.refreshFromServer();
      return { success: true, summary: data.summary, prioridadeTurmas: data.prioridadeTurmas };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async otimizarCftpAdequacaoComIA(
    courseId: string,
    payload: {
      turmaPriorityOrder?: string[];
      preserveManualOverrides?: boolean;
      incluirOutrosCursosFuturos?: boolean;
      instrucoesIA?: string;
    } = {}
  ): Promise<{
    success: boolean;
    summary?: CftpAdequacaoResumo;
    otimizacaoIA?: CftpAdequacaoResumo['otimizacaoIA'];
    improved?: boolean;
    prioridadeTurmas?: string[];
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/cftp-adequacao/${encodeURIComponent(courseId)}/otimizar-ia`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      await this.refreshFromServer();
      return {
        success: true,
        summary: data.summary,
        otimizacaoIA: data.otimizacaoIA,
        improved: data.improved,
        prioridadeTurmas: data.prioridadeTurmas
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async salvarPrioridadesCftpAdequacao(
    courseId: string,
    payload: {
      prioridadeTurmas: string[];
      reprocessar?: boolean;
      preserveManualOverrides?: boolean;
      justificativa?: string;
    }
  ): Promise<{ success: boolean; summary?: CftpAdequacaoResumo; prioridadeTurmas?: string[]; error?: string }> {
    try {
      const res = await fetch(`/api/cftp-adequacao/${encodeURIComponent(courseId)}/prioridades`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      await this.refreshFromServer();
      return { success: true, summary: data.summary, prioridadeTurmas: data.prioridadeTurmas };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async aplicarAlteracaoManualCftpAdequacao(
    courseId: string,
    payload: { slotRowId: string; novaAulaNum: number; justificativa: string; forceConflict?: boolean }
  ): Promise<{ success: boolean; summary?: CftpAdequacaoResumo; code?: string; conflitos?: any[]; error?: string }> {
    try {
      const res = await fetch(`/api/cftp-adequacao/${encodeURIComponent(courseId)}/alteracao-manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) {
        return {
          success: false,
          error: data.error || `Erro HTTP ${res.status}`,
          code: data.code,
          conflitos: data.conflitos
        };
      }
      await this.refreshFromServer();
      return { success: true, summary: data.summary };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async reverterCftpAdequacao(
    courseId: string,
    payload: { slotRowId?: string; turma?: string; reverterCursoTodo?: boolean; justificativa: string }
  ): Promise<{ success: boolean; summary?: CftpAdequacaoResumo; error?: string }> {
    try {
      const res = await fetch(`/api/cftp-adequacao/${encodeURIComponent(courseId)}/reverter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      await this.refreshFromServer();
      return { success: true, summary: data.summary };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async decidirCftpAdequacao(
    courseId: string,
    payload: { slotRowId: string; decisao: 'APROVAR' | 'REJEITAR'; justificativa?: string }
  ): Promise<{ success: boolean; summary?: CftpAdequacaoResumo; error?: string }> {
    try {
      const res = await fetch(`/api/cftp-adequacao/${encodeURIComponent(courseId)}/decisao`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        return { success: false, error: `Resposta inválida do servidor (HTTP ${res.status}).` };
      }
      if (!res.ok) return { success: false, error: data.error || `Erro HTTP ${res.status}` };
      await this.refreshFromServer();
      return { success: true, summary: data.summary };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteAcademyCourse(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/academy-courses/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getWeaponBoxes(): WeaponBox[] {
    return this.state.weaponBoxes;
  }

  public getWeaponBoxReplacements(): WeaponBoxReplacement[] {
    return this.state.weaponBoxReplacements;
  }

  public async saveWeaponBox(boxData: Partial<WeaponBox>): Promise<{ success: boolean; error?: string }> {
    try {
      const method = boxData.id ? 'PUT' : 'POST';
      const url = boxData.id ? `/api/weapon-boxes/${boxData.id}` : '/api/weapon-boxes';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...boxData, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteWeaponBox(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/weapon-boxes/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async replaceWeaponInBox(
    boxId: string,
    oldWeaponId: string,
    oldWeaponDesc: string,
    newWeaponId: string,
    newWeaponDesc: string,
    reason: string,
    teacherName?: string,
    responsibleUserName?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/weapon-boxes/${boxId}/replace-weapon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          oldWeaponId,
          oldWeaponDesc,
          newWeaponId,
          newWeaponDesc,
          reason,
          teacherName,
          responsibleUserName,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getCourseClasses(): CourseClass[] {
    return this.state.courseClasses;
  }

  public async saveCourseClass(classData: Partial<CourseClass>): Promise<{ success: boolean; error?: string }> {
    try {
      const method = classData.id ? 'PUT' : 'POST';
      const url = classData.id ? `/api/course-classes/${classData.id}` : '/api/course-classes';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...classData, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCourseClass(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/course-classes/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getCourseMovements(): CourseMovement[] {
    return this.state.courseMovements;
  }

  public async darSaidaCurso(movementData: any): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const res = await fetch('/api/course-movements/saida', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...movementData, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async darRetornoCurso(
    movementId: string,
    ammoReturned: number,
    returnedByUserName?: string,
    options?: { ammoUsed?: number; returnedMaterials?: string; notes?: string }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/course-movements/${movementId}/retorno`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ammoReturned,
          ammoUsed: options?.ammoUsed,
          returnedMaterials: options?.returnedMaterials,
          notes: options?.notes,
          returnedByUserName,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateCourseMovement(id: string, movementData: any): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/course-movements/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...movementData, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCourseMovement(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/course-movements/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getLessonPlans(): LessonPlan[] {
    return this.state.lessonPlans;
  }

  public async saveLessonPlan(planData: Partial<LessonPlan>): Promise<{ success: boolean; error?: string }> {
    try {
      const method = planData.id ? 'PUT' : 'POST';
      const url = planData.id ? `/api/lesson-plans/${planData.id}` : '/api/lesson-plans';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...planData, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteLessonPlan(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const qs = this.state.currentUser?.id
        ? `?actorId=${encodeURIComponent(this.state.currentUser.id)}`
        : '';
      const res = await fetch(`/api/lesson-plans/${encodeURIComponent(id)}${qs}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- CATÁLOGO DE ARMAS PARA PLANO DE AULA CFTP ---
  public async getCftpLessonWeapons(): Promise<CftpLessonWeapon[]> {
    try {
      const res = await fetch('/api/cftp-planos-aula/armas');
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  public async createCftpLessonWeapon(payload: {
    tipoArma: string;
    calibre: string;
    modelo: string;
  }): Promise<{ success: boolean; weapon?: CftpLessonWeapon; error?: string }> {
    try {
      const res = await fetch('/api/cftp-planos-aula/armas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao cadastrar arma.' };
      return { success: true, weapon: data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCftpLessonWeapon(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const qs = this.state.currentUser?.id
        ? `?actorId=${encodeURIComponent(this.state.currentUser.id)}`
        : '';
      const res = await fetch(`/api/cftp-planos-aula/armas/${encodeURIComponent(id)}${qs}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir arma.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- ALUNO TURMA & ALUNO AULAS METHODS ---
  public async getAlunosTurma(turmaId?: string): Promise<AlunoTurma[]> {
    try {
      const url = turmaId ? `/api/aluno-turma?turmaId=${encodeURIComponent(turmaId)}` : '/api/aluno-turma';
      const res = await fetch(url);
      if (!res.ok) return [];
      return await res.json();
    } catch (err) {
      console.error('Error fetching alunos turma:', err);
      return [];
    }
  }

  public async addAlunosTurma(data: { turmaId: string; names?: string | string[]; name?: string; masp?: string }): Promise<{ success: boolean; count?: number; error?: string }> {
    try {
      const res = await fetch('/api/aluno-turma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, actor: this.state.currentUser })
      });
      const resData = await res.json();
      if (!res.ok) return { success: false, error: resData.error };
      await this.refreshFromServer();
      return { success: true, count: resData.count };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateAlunoTurma(id: string, data: Partial<AlunoTurma>): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/aluno-turma/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, actor: this.state.currentUser })
      });
      const resData = await res.json();
      if (!res.ok) return { success: false, error: resData.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteAlunoTurma(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/aluno-turma/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const resData = await res.json();
      if (!res.ok) return { success: false, error: resData.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async transferAlunoTurma(id: string, newClassId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/aluno-turma/${id}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newClassId, actor: this.state.currentUser })
      });
      const resData = await res.json();
      if (!res.ok) return { success: false, error: resData.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getAlunoAulas(alunoId: string): Promise<AlunoAula[]> {
    try {
      const res = await fetch(`/api/aluno-turma/${alunoId}/aulas`);
      if (!res.ok) return [];
      return await res.json();
    } catch (err) {
      console.error('Error fetching aluno aulas:', err);
      return [];
    }
  }

  public async saveAlunoAula(alunoId: string, aulaData: Partial<AlunoAula>): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/aluno-turma/${alunoId}/aulas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aulaData, actor: this.state.currentUser })
      });
      const resData = await res.json();
      if (!res.ok) return { success: false, error: resData.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteAlunoAula(aulaId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/aluno-turma/aulas/${aulaId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const resData = await res.json();
      if (!res.ok) return { success: false, error: resData.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- CALENDÁRIO DE AULAS METHODS ---
  public getCalendarRecords(): CalendarRecord[] {
    return this.state.calendarRecords;
  }

  public async importCalendarRecords(records: CalendarRecord[]): Promise<{ success: boolean; count?: number; error?: string }> {
    try {
      const res = await fetch('/api/calendario-aulas/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, count: data.count };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async saveCalendarRecord(rec: Partial<CalendarRecord>): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/calendario-aulas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rec, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCalendarRecord(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/calendario-aulas/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async clearAllCalendarRecords(): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/calendario-aulas/clear-all', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- EQUIPES CALENDÁRIO METHODS ---
  public getEquipesCalendario(): EquipeCalendario[] {
    return this.state.equipesCalendario || [];
  }

  public async saveEquipeCalendario(equipe: Partial<EquipeCalendario>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/equipes-calendario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...equipe, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteEquipeCalendario(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/equipes-calendario/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- AUXILIAR TABELA EQUIPE METHODS ---
  public getAuxiliarTabelaEquipe(): AuxiliarTabelaEquipe[] {
    return this.state.auxiliarTabelaEquipe || [];
  }

  public async saveAuxiliarTabelaEquipe(aux: Partial<AuxiliarTabelaEquipe>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/auxiliar-tabela-equipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aux, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteAuxiliarTabelaEquipe(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/auxiliar-tabela-equipe/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- EQUIPE PROFESSORES CURSO DE FORMAÇÃO (CFTP) ---
  public getEquipesProfessoresCftp(): EquipeProfessoresCursoFormacao[] {
    return this.state.equipesProfessoresCftp || [];
  }

  public async saveEquipeProfessoresCftp(
    equipe: Partial<EquipeProfessoresCursoFormacao>
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const method = equipe.id ? 'PUT' : 'POST';
      const url = equipe.id
        ? `/api/equipe-professores-cftp/${equipe.id}`
        : '/api/equipe-professores-cftp';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...equipe, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshDomains(['calendar', 'courses']);
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async saveEquipesProfessoresCftpBatch(payload: {
    cursoId: string;
    equipes: Array<Partial<EquipeProfessoresCursoFormacao>>;
    interiorDisponibilidade?: {
      id?: string;
      professorId: string;
      professorNome: string;
      professorSigla?: string;
      materia: 'MEAF' | 'TAP' | 'DP';
      periodos: Array<{ dataInicio: string; dataFim: string }>;
    };
    auditSummary?: string;
  }): Promise<{
    success: boolean;
    savedTeamsCount?: number;
    syncedScheduleCount?: number;
    interiorDispId?: string;
    interiorDeleted?: boolean;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/equipe-professores-cftp/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshDomains(['calendar', 'courses']);
      return {
        success: true,
        savedTeamsCount: data.savedTeamsCount,
        syncedScheduleCount: data.syncedScheduleCount,
        interiorDispId: data.interiorDispId,
        interiorDeleted: Boolean(data.interiorDeleted)
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteEquipeProfessoresCftp(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/equipe-professores-cftp/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshDomains(['calendar', 'courses']);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- CALENDÁRIO DE CAPACITAÇÃO CONTINUADA (CCT) - AGENDA GLOBAL ---
  public async getCctCalendarioAulas(): Promise<CctCalendarioAula[]> {
    try {
      const res = await fetch('/api/cct-calendario-aulas');
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  public async saveCctCalendarioAula(
    aula: Partial<CctCalendarioAula>
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/cct-calendario-aulas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aula, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCctCalendarioAula(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/cct-calendario-aulas/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- DISPONIBILIDADE PROFESSORES DO INTERIOR NO CFTP ---
  public getDisponibilidadesProfInteriorCftp(): DisponibilidadeProfessorInteriorCftp[] {
    return this.state.disponibilidadesProfInteriorCftp || [];
  }

  public async saveDisponibilidadeProfInteriorCftp(payload: {
    id?: string;
    cursoId: string;
    professorId: string;
    professorNome: string;
    professorSigla?: string;
    materia: 'MEAF' | 'TAP' | 'DP';
    periodos: Array<{ dataInicio: string; dataFim: string }>;
  }): Promise<{ success: boolean; id?: string; deleted?: boolean; error?: string }> {
    try {
      const res = await fetch('/api/disponibilidade-prof-interior-cftp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshDomains(['calendar']);
      return { success: true, id: data.id, deleted: Boolean(data.deleted) };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteDisponibilidadeProfInteriorCftp(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/disponibilidade-prof-interior-cftp/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshDomains(['calendar']);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- TURMAS E ALUNOS CURSO DE FORMAÇÃO (CFTP) ---
  public getTurmasCftp(): TurmaCftp[] {
    return this.state.turmasCftp || [];
  }

  public getAlunosTurmaCftp(): AlunoTurmaCftp[] {
    return this.state.alunosTurmaCftp || [];
  }

  public async saveTurmaCftpWithAlunos(payload: {
    cursoId: string;
    cftp: string;
    turma?: string;
    arquivoAlunosNome?: string;
    alunos?: Array<{ nomeCompleto: string; turma?: string; masp?: string }>;
  }): Promise<{ success: boolean; id?: string; insertedCount?: number; turmas?: string[]; turmasCount?: number; error?: string }> {
    try {
      const res = await fetch('/api/turmas-cftp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return {
        success: true,
        id: data.id,
        insertedCount: data.insertedCount,
        turmas: data.turmas,
        turmasCount: data.turmasCount
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateAlunoTurmaCftp(
    id: string,
    payload: { nomeCompleto: string; turma: string; masp?: string }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/alunos-turma-cftp/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteAlunoTurmaCftp(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/alunos-turma-cftp/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteTurmaCftp(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/turmas-cftp/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- DESIGNAÇÃO DE EQUIPE POR TURMA CFTP ---
  public getDesignacoesEquipeCftp(): DesignacaoEquipeTurmaCftp[] {
    return this.state.designacoesEquipeCftp || [];
  }

  public async saveDesignacaoEquipeCftp(
    payload: Partial<DesignacaoEquipeTurmaCftp> & { referenceDate?: string }
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const method = payload.id ? 'PUT' : 'POST';
      const url = payload.id
        ? `/api/designacoes-equipe-cftp/${payload.id}`
        : '/api/designacoes-equipe-cftp';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteDesignacaoEquipeCftp(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/designacoes-equipe-cftp/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- CERTIFICADOS METHODS ---
  public getCertificados(): Certificado[] {
    return this.state.certificados || [];
  }

  public async getCertificadoById(id: string): Promise<Certificado | null> {
    try {
      const res = await fetch(`/api/certificados/${id}`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  public async verificarCertificado(codigo: string): Promise<{ success: boolean; valid?: boolean; certificate?: Certificado; error?: string }> {
    try {
      const res = await fetch(`/api/certificados/verificar/${encodeURIComponent(codigo)}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, valid: false, error: data.error || 'Certificado não encontrado.' };
      }
      return { success: true, valid: data.valid, certificate: data.certificate };
    } catch (err: any) {
      return { success: false, valid: false, error: err.message || 'Erro ao consultar autenticidade do certificado.' };
    }
  }

  public async saveCertificado(cert: Partial<Certificado>): Promise<{ success: boolean; id?: string; codigoAutenticacao?: string; error?: string }> {
    try {
      const res = await fetch('/api/certificados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...cert, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id, codigoAutenticacao: data.codigoAutenticacao };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCertificado(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/certificados/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // =================================================================
  // MÉTODOS DO MÓDULO DE MATERIAIS
  // =================================================================

  public getTiposMateriais(): TipoMaterial[] {
    return this.state.tiposMateriais || [];
  }

  public async saveTipoMaterial(tipo: Partial<TipoMaterial>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/tipos-materiais', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tipo)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteTipoMaterial(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/tipos-materiais/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getMateriais(user?: User | null): Material[] {
    const list = this.state.materiais || [];
    const currentUser = user || this.state.currentUser;
    const role = this.getEffectiveRole(currentUser);
    if (!currentUser || role === 'Geral') {
      return list;
    }

    if (this.hasDepartmentScope(currentUser) && currentUser.departmentId) {
      const deptUnits = this.getDepartmentUnitIds(currentUser.departmentId);
      return list.filter(m =>
        this.belongsToDepartment(m.unidadeId, m.departamentoId, currentUser.departmentId, deptUnits)
      );
    }

    if (currentUser.unitId) {
      return list.filter(m => m.unidadeId === currentUser.unitId);
    }

    return list;
  }

  public getMateriaisByUnit(unitId?: string): Material[] {
    const list = this.state.materiais || [];
    if (!unitId) return list;
    const unitVaultIds = new Set(
      (this.state.vaultSpaces || [])
        .filter(v => v.unitId === unitId)
        .map(v => v.id)
    );
    return list.filter(
      m => m.unidadeId === unitId || (m.vaultSpaceId && unitVaultIds.has(m.vaultSpaceId))
    );
  }

  public async saveMaterial(material: Partial<Material>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const isEdit = Boolean(material.id && this.state.materiais.some(m => m.id === material.id));
      const url = isEdit ? `/api/materiais/${material.id}` : '/api/materiais';
      const method = isEdit ? 'PUT' : 'POST';

      const actor = this.state.currentUser;
      const payload = {
        ...material,
        criadoPorUsuarioId: actor?.id,
        criadoPorNome: actor?.name,
        updatedByUserId: actor?.id,
        updatedByName: actor?.name
      };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id || material.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteMaterial(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const params = new URLSearchParams({
        deletedByUserId: actor?.id || '',
        deletedByName: actor?.name || ''
      });
      const res = await fetch(`/api/materiais/${id}?${params.toString()}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getCautelasMateriais(user?: User | null): CautelaMaterial[] {
    const list = this.state.cautelasMateriais || [];
    const currentUser = user || this.state.currentUser;
    const role = this.getEffectiveRole(currentUser);
    if (!currentUser || role === 'Geral') {
      return list;
    }

    if (role === 'Policial') {
      const cleanDigits = (v?: string | null) => String(v || '').replace(/\D/g, '');
      const myMasp = cleanDigits(currentUser.masp);
      return list.filter(c =>
        c.usuarioInternoId === currentUser.id ||
        (myMasp && cleanDigits(c.usuarioInternoMasp) === myMasp)
      );
    }

    if (this.hasDepartmentScope(currentUser) && currentUser.departmentId) {
      const deptUnits = this.getDepartmentUnitIds(currentUser.departmentId);
      return list.filter(c =>
        this.belongsToDepartment(c.unidadeId, c.departamentoId, currentUser.departmentId, deptUnits)
      );
    }

    if (currentUser.unitId) {
      return list.filter(c => c.unidadeId === currentUser.unitId);
    }

    return list;
  }

  public async saveCautelaMaterial(cautela: Partial<CautelaMaterial>): Promise<{ success: boolean; id?: string; protocolo?: string; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const payload = {
        ...cautela,
        responsavelEntregaId: actor?.id || 'sistema',
        responsavelEntregaNome: actor?.name || 'Armeiro',
        responsavelEntregaMasp: actor?.masp || ''
      };

      const res = await fetch('/api/cautelas-materiais', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id, protocolo: data.protocolo };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async requestCautelaMaterial(params: {
    materialId: string;
    materialNome: string;
    tipoMaterialNome?: string;
    quantidade: number;
    tipoDestinatario?: 'interno' | 'externo';
    usuarioInternoId?: string;
    usuarioInternoNome?: string;
    usuarioInternoMasp?: string;
    usuarioInternoCargo?: string;
    dataPrevistaDevolucao?: string;
    finalidade: string;
    seraDevolvida?: boolean;
    directAuthorized?: boolean;
    observacoes?: string;
    departamentoId?: string;
    unidadeId?: string;
  }): Promise<{ success: boolean; id?: string; protocolo?: string; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const isDirect = Boolean(params.directAuthorized);
      const payload = {
        ...params,
        tipoDestinatario: params.tipoDestinatario || 'interno',
        enforceDepositEligible: true,
        directAuthorized: isDirect,
        responsavelEntregaId: isDirect ? (actor?.id || 'sistema') : 'pendente',
        responsavelEntregaNome: isDirect ? (actor?.name || 'Armeiro') : 'Aguardando Armeiro',
        responsavelEntregaMasp: isDirect ? (actor?.masp || '') : ''
      };

      const res = await fetch('/api/cautelas-materiais', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true, id: data.id, protocolo: data.protocolo };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async authorizeCautelaMaterial(
    id: string,
    params?: { materialId?: string; quantidade?: number; seraDevolvida?: boolean; notes?: string }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const res = await fetch(`/api/cautelas-materiais/${id}/autorizar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          materialId: params?.materialId,
          quantidade: params?.quantidade,
          seraDevolvida: params?.seraDevolvida,
          notes: params?.notes,
          armorerId: actor?.id || 'sistema',
          armorerName: actor?.name || 'Armeiro',
          armorerMasp: actor?.masp || ''
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async rejectCautelaMaterial(
    id: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const res = await fetch(`/api/cautelas-materiais/${id}/recusar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason,
          armorerId: actor?.id || 'sistema',
          armorerName: actor?.name || 'Armeiro',
          armorerMasp: actor?.masp || ''
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async returnCautelaMaterial(
    id: string,
    params: {
      status: 'Devolvido' | 'DEVOLVIDA' | 'Consumido' | 'CONSUMIDA' | 'Devolvido com Anomalia';
      foiConsumido?: boolean;
      returnedQuantity?: number;
      destinationVaultSpaceId?: string;
      relatoUsoAnomalias?: string;
      dataDevolucao?: string;
      pendingReceipt?: boolean;
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const payload = {
        ...params,
        responsavelRecebimentoId: params.pendingReceipt ? undefined : (actor?.id || 'sistema'),
        responsavelRecebimentoNome: params.pendingReceipt ? undefined : (actor?.name || 'Armeiro'),
        responsavelRecebimentoMasp: params.pendingReceipt ? undefined : (actor?.masp || '')
      };

      const res = await fetch(`/api/cautelas-materiais/${id}/devolucao`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCautelaMaterial(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const actor = this.state.currentUser;
      const params = new URLSearchParams({
        deletedByUserId: actor?.id || '',
        deletedByName: actor?.name || ''
      });
      const res = await fetch(`/api/cautelas-materiais/${id}?${params.toString()}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // =================================================================
  // MÉTODOS DO MÓDULO DE EXPLOSIVOS
  // =================================================================
  public getExplosivos(user?: User | null): Explosivo[] {
    const actor = user || this.state.currentUser;
    const list = this.state.explosivos || [];
    const role = this.getEffectiveRole(actor);
    if (!actor || role === 'Geral') {
      return list;
    }
    if (this.hasDepartmentScope(actor)) {
      const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
      return list.filter(e =>
        (!e.departmentId && !e.unitId) ||
        this.belongsToDepartment(e.unitId, e.departmentId, actor.departmentId, deptUnits)
      );
    }
    return list.filter(e => !e.unitId || e.unitId === actor.unitId);
  }

  public async saveExplosivo(exp: Partial<Explosivo>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/explosivos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...exp, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteExplosivo(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/explosivos/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getMovimentacoesExplosivos(userOrExplosivoId?: User | string | null, optionalExplosivoId?: string): MovimentacaoExplosivo[] {
    const list = this.state.movimentacoesExplosivos || [];
    let targetExplosivoId: string | undefined = undefined;
    let actor: User | null = null;

    if (typeof userOrExplosivoId === 'string') {
      targetExplosivoId = userOrExplosivoId;
    } else if (userOrExplosivoId && typeof userOrExplosivoId === 'object' && ('role' in userOrExplosivoId || 'id' in userOrExplosivoId)) {
      actor = userOrExplosivoId as User;
      targetExplosivoId = optionalExplosivoId;
    }

    let filtered = list;
    if (targetExplosivoId) {
      filtered = filtered.filter(m => m.explosivoId === targetExplosivoId);
    }

    const role = this.getEffectiveRole(actor);
    if (actor && role !== 'Geral') {
      if (this.hasDepartmentScope(actor) && actor.departmentId) {
        const deptUnits = this.getDepartmentUnitIds(actor.departmentId);
        filtered = filtered.filter(m =>
          (!m.departmentId && !m.unitId) ||
          this.belongsToDepartment(m.unitId, m.departmentId, actor.departmentId, deptUnits)
        );
      } else if (actor.unitId) {
        filtered = filtered.filter(m => !m.unitId || m.unitId === actor.unitId);
      } else if (actor.departmentId) {
        filtered = filtered.filter(m => !m.departmentId || m.departmentId === actor.departmentId);
      }
    }

    return filtered;
  }

  public getMovimentacoesExplosivosByVault(vaultIdOrCode: string): MovimentacaoExplosivo[] {
    const list = this.state.movimentacoesExplosivos || [];
    if (!vaultIdOrCode) return list;
    const term = vaultIdOrCode.toLowerCase().trim();
    return list.filter(m => 
      (m.cofreId && m.cofreId.toLowerCase() === term) ||
      (m.localCofre && m.localCofre.toLowerCase() === term) ||
      (m.localOrigemDestino && m.localOrigemDestino.toLowerCase().includes(term))
    );
  }

  public async saveMovimentacaoExplosivo(mov: Partial<MovimentacaoExplosivo>): Promise<{ success: boolean; id?: string; newQuantity?: number; error?: string }> {
    try {
      const res = await fetch('/api/movimentacoes-explosivos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...mov, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };

      const movRecord: MovimentacaoExplosivo = {
        id: data.id || mov.id || `mov-exp-${Date.now()}`,
        explosivoId: mov.explosivoId || '',
        nomeExplosivo: mov.nomeExplosivo || mov.explosivoNome || '',
        tipoMovimentacao: (mov.tipoMovimentacao as any) || 'Saída',
        quantidade: Number(mov.quantidade || 0),
        unidadeMedida: mov.unidadeMedida || 'kg',
        motivo: mov.motivo || '',
        responsavelNome: mov.responsavelNome || '',
        responsavelMasp: mov.responsavelMasp || '',
        responsavelId: mov.responsavelId || '',
        localOrigemDestino: mov.localOrigemDestino || '',
        cofreId: mov.cofreId || '',
        localCofre: mov.localCofre || '',
        dataMovimentacao: mov.dataMovimentacao || new Date().toISOString(),
        departmentId: mov.departmentId || '',
        unitId: mov.unitId || '',
        observacoes: mov.observacoes || ''
      };

      this.state.movimentacoesExplosivos = [
        movRecord,
        ...(this.state.movimentacoesExplosivos || []).filter(m => m.id !== movRecord.id)
      ];

      await this.refreshFromServer();
      return { success: true, id: data.id, newQuantity: data.newQuantity };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getTiposExplosivos(): TipoExplosivo[] {
    return this.state.tiposExplosivos || [];
  }

  public async saveTipoExplosivo(tipo: Partial<TipoExplosivo>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const isEdit = Boolean(tipo.id);
      const url = isEdit ? `/api/tipos-explosivos/${tipo.id}` : '/api/tipos-explosivos';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...tipo, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteTipoExplosivo(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/tipos-explosivos/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getSubtiposExplosivos(tipoIdOrNome?: string): SubtipoExplosivo[] {
    const all = this.state.subtiposExplosivos || [];
    if (!tipoIdOrNome) return all;
    const search = tipoIdOrNome.toLowerCase().trim();
    return all.filter(s => 
      (s.tipoId && s.tipoId.toLowerCase() === search) || 
      (s.tipoNome && s.tipoNome.toLowerCase() === search)
    );
  }

  public async saveSubtipoExplosivo(subtipo: Partial<SubtipoExplosivo>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const isEdit = Boolean(subtipo.id);
      const url = isEdit ? `/api/subtipos-explosivos/${subtipo.id}` : '/api/subtipos-explosivos';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...subtipo, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteSubtipoExplosivo(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/subtipos-explosivos/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getFabricantesExplosivos(): FabricanteExplosivo[] {
    return this.state.fabricantesExplosivos || [];
  }

  public async saveFabricanteExplosivo(fab: Partial<FabricanteExplosivo>): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const isEdit = Boolean(fab.id);
      const url = isEdit ? `/api/fabricantes-explosivos/${fab.id}` : '/api/fabricantes-explosivos';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fab, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteFabricanteExplosivo(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/fabricantes-explosivos/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- ROLE SWITCHING ---
  public switchActiveRole(role: UserRole): void {
    if (this.state.currentUser) {
      this.state.currentUser = {
        ...this.state.currentUser,
        activeRole: role
      };
      sessionStorage.setItem('armeria_session_user', JSON.stringify(this.state.currentUser));
    }
  }

  // --- MATERIAL VETERINÁRIO & CANIL K9 ---
  // Canis Físicos
  public getCanisFisicos(): CanilFisico[] {
    return this.state.canisFisicos || [];
  }

  public async saveCanilFisico(canil: Partial<CanilFisico>): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const isEdit = Boolean(canil.id);
      const url = isEdit ? `/api/canis-fisicos/${canil.id}` : '/api/canis-fisicos';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...canil, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id || canil.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCanilFisico(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/canis-fisicos/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Cachorros K9
  public getCachorros(): Cachorro[] {
    return this.state.cachorros || [];
  }

  public async saveCachorro(dog: Partial<Cachorro>): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const isEdit = Boolean(dog.id);
      const url = isEdit ? `/api/cachorros/${dog.id}` : '/api/cachorros';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...dog, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id || dog.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteCachorro(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/cachorros/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getDetalhesCompletosCachorro(
    cachorroId: string
  ): Promise<{ success: boolean; data?: DetalhesCompletosCachorro; error?: string }> {
    try {
      const res = await fetch(`/api/cachorros/${encodeURIComponent(cachorroId)}/detalhes-completos`);
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao carregar detalhes do animal.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateAnotacoesCondutorCachorro(
    cachorroId: string,
    anotacoesCondutor: string
  ): Promise<{ success: boolean; error?: string; anotacoesCondutor?: string }> {
    try {
      const res = await fetch(`/api/cachorros/${encodeURIComponent(cachorroId)}/anotacoes-condutor`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anotacoesCondutor, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar anotações do condutor.' };
      await this.refreshFromServer();
      return { success: true, anotacoesCondutor: data.anotacoesCondutor };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async saveVacinaCachorro(
    cachorroId: string,
    payload: {
      nomeVacina: string;
      dataAplicacao: string;
      proximaDose?: string;
      lote?: string;
      veterinario?: string;
      observacoes?: string;
    }
  ): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const res = await fetch(`/api/cachorros/${encodeURIComponent(cachorroId)}/vacinas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar vacina.' };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteVacinaCachorro(
    cachorroId: string,
    vacinaId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(
        `/api/cachorros/${encodeURIComponent(cachorroId)}/vacinas/${encodeURIComponent(vacinaId)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actor: this.state.currentUser })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir vacina.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async saveHistoricoMedicoCachorro(
    cachorroId: string,
    payload: {
      dataAtendimento: string;
      tipoAtendimento: string;
      diagnostico?: string;
      conduta?: string;
      veterinario?: string;
      observacoes?: string;
    }
  ): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const res = await fetch(`/api/cachorros/${encodeURIComponent(cachorroId)}/historico-medico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar histórico médico.' };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteHistoricoMedicoCachorro(
    cachorroId: string,
    histId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(
        `/api/cachorros/${encodeURIComponent(cachorroId)}/historico-medico/${encodeURIComponent(histId)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actor: this.state.currentUser })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir registro médico.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Tópicos Dinâmicos de Treinamento Canil K9
  public getTopicosTreinamentoCanil(): TopicoTreinamentoCanilConfig[] {
    return this.state.topicosTreinamentoCanil || [];
  }

  public async refreshTopicosTreinamentoCanil(): Promise<TopicoTreinamentoCanilConfig[]> {
    try {
      const res = await fetch('/api/topicos-treinamento-canil');
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          this.state.topicosTreinamentoCanil = rows;
          return rows;
        }
      }
    } catch {}
    return this.state.topicosTreinamentoCanil || [];
  }

  public async createTopicoTreinamentoCanil(
    nome: string
  ): Promise<{ success: boolean; error?: string; data?: TopicoTreinamentoCanilConfig }> {
    try {
      const res = await fetch('/api/topicos-treinamento-canil', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao cadastrar tópico.' };
      await this.refreshTopicosTreinamentoCanil();
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateTopicoTreinamentoCanil(
    id: string,
    nome: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/topicos-treinamento-canil/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao editar tópico.' };
      await this.refreshTopicosTreinamentoCanil();
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteTopicoTreinamentoCanil(
    id: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const qs = this.state.currentUser?.id
        ? `?actorId=${encodeURIComponent(this.state.currentUser.id)}`
        : '';
      const res = await fetch(`/api/topicos-treinamento-canil/${encodeURIComponent(id)}${qs}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir tópico.' };
      await this.refreshTopicosTreinamentoCanil();
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Produtos Veterinários (Remédios, Rações, Insumos)
  public getProdutosVeterinarios(): ProdutoVeterinario[] {
    return this.state.produtosVeterinarios || [];
  }

  public async saveProdutoVeterinario(prod: Partial<ProdutoVeterinario>): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const isEdit = Boolean(prod.id);
      const url = isEdit ? `/api/produtos-veterinarios/${prod.id}` : '/api/produtos-veterinarios';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...prod, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id || prod.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteProdutoVeterinario(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/produtos-veterinarios/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Movimentações & Administração Veterinária
  public getMovimentacoesVeterinarias(): MovimentacaoVeterinaria[] {
    return this.state.movimentacoesVeterinarias || [];
  }

  public async saveMovimentacaoVeterinaria(mov: Partial<MovimentacaoVeterinaria>): Promise<{ success: boolean; error?: string; id?: string }> {
    try {
      const res = await fetch('/api/movimentacoes-veterinarias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...mov, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Relatórios de Treinamento Canil K9
  public getRelatoriosTreinamentoCanil(): RelatorioTreinamentoCanil[] {
    return this.state.relatoriosTreinamentoCanil || [];
  }

  public async saveRelatorioTreinamentoCanil(
    rel: Partial<RelatorioTreinamentoCanil>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: RelatorioTreinamentoCanil }> {
    try {
      const res = await fetch('/api/relatorios-treinamento-canil', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar relatório de treinamento.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioTreinamentoCanil(
    id: string,
    rel: Partial<RelatorioTreinamentoCanil>
  ): Promise<{ success: boolean; error?: string; data?: RelatorioTreinamentoCanil }> {
    try {
      const res = await fetch(`/api/relatorios-treinamento-canil/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar relatório de treinamento.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async assinarRelatorioTreinamentoCanil(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-treinamento-canil/${id}/assinar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao assinar relatório.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioTreinamentoCanil(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-treinamento-canil/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir relatório.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Relatórios de Operações Canil K9
  public getRelatoriosOperacoesCanil(): RelatorioOperacaoCanil[] {
    return this.state.relatoriosOperacoesCanil || [];
  }

  public async saveRelatorioOperacaoCanil(
    rel: Partial<RelatorioOperacaoCanil>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: RelatorioOperacaoCanil }> {
    try {
      const res = await fetch('/api/relatorios-operacoes-canil', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar relatório de operação.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioOperacaoCanil(
    id: string,
    rel: Partial<RelatorioOperacaoCanil>
  ): Promise<{ success: boolean; error?: string; data?: RelatorioOperacaoCanil }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-canil/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar relatório de operação.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioOperacaoCanil(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-canil/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir relatório de operação.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Relatórios de Treinamento Policial (Unidades não-COC)
  public getRelatoriosTreinamentoPolicial(): RelatorioTreinamentoPolicial[] {
    return this.state.relatoriosTreinamentoPolicial || [];
  }

  public async saveRelatorioTreinamentoPolicial(
    rel: Partial<RelatorioTreinamentoPolicial>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: RelatorioTreinamentoPolicial }> {
    try {
      const res = await fetch('/api/relatorios-treinamento-policial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar relatório de treinamento.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioTreinamentoPolicial(
    id: string,
    rel: Partial<RelatorioTreinamentoPolicial>
  ): Promise<{ success: boolean; error?: string; data?: RelatorioTreinamentoPolicial }> {
    try {
      const res = await fetch(`/api/relatorios-treinamento-policial/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar relatório de treinamento.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async assinarRelatorioTreinamentoPolicial(
    id: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-treinamento-policial/${id}/assinar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao assinar relatório.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioTreinamentoPolicial(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-treinamento-policial/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir relatório.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Relatórios de Operações Policial (Sinopse — Unidades não-COC)
  public getRelatoriosOperacoesPolicial(): RelatorioOperacaoPolicial[] {
    const rawList = this.state.relatoriosOperacoesPolicial || [];
    const users = this.state.users || [];
    const equipes = this.state.equipesUnidade || [];
    const units = this.state.units || [];

    if (
      this.hydratedPolOpCache.rawReportsRef === rawList &&
      this.hydratedPolOpCache.usersRef === users &&
      this.hydratedPolOpCache.equipesRef === equipes &&
      this.hydratedPolOpCache.unitsRef === units
    ) {
      return this.hydratedPolOpCache.result;
    }

    const lookup = buildUnitOperatorLookupFromFrontendState(users, equipes, units);
    const hydratedList = rawList.map(rel => {
      const res = hydrateRelatorioOperacaoOperators(rel, lookup);
      if (res.changed) {
        return {
          ...res.report,
          operadoresSincronizacaoPendente: true
        };
      }
      return rel;
    });

    this.hydratedPolOpCache = {
      rawReportsRef: rawList,
      usersRef: users,
      equipesRef: equipes,
      unitsRef: units,
      result: hydratedList
    };
    return hydratedList;
  }

  public async syncRelatorioOperacaoPolicialOperadores(
    id: string
  ): Promise<{ success: boolean; updated?: boolean; data?: RelatorioOperacaoPolicial; error?: string }> {
    try {
      if (!id || !this.state.currentUser?.id) return { success: false };
      const res = await fetch(`/api/relatorios-operacoes-policial/${encodeURIComponent(id)}/sincronizar-operadores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Erro ao sincronizar operadores do histórico.' };
      }
      if (data.data && Array.isArray(this.state.relatoriosOperacoesPolicial)) {
        this.state.relatoriosOperacoesPolicial = this.state.relatoriosOperacoesPolicial.map(r =>
          r.id === id ? { ...data.data, operadoresSincronizacaoPendente: false } : r
        );
        this.hydratedPolOpCache.rawReportsRef = null;
      }
      return { success: true, updated: Boolean(data.updated), data: data.data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public getAllWeaponsForLookup(): Weapon[] {
    return this.state.weapons || [];
  }

  public getAllCautelasMateriaisForUnit(unitId?: string | null): CautelaMaterial[] {
    const list = this.state.cautelasMateriais || [];
    if (!unitId) return list;
    const unitMatIds = new Set(
      (this.state.materiais || []).filter(m => m.unidadeId === unitId).map(m => m.id)
    );
    return list.filter(c => c.unidadeId === unitId || unitMatIds.has(c.materialId));
  }

  public async saveRelatorioOperacaoPolicial(
    rel: Partial<RelatorioOperacaoPolicial>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: RelatorioOperacaoPolicial }> {
    try {
      const res = await fetch('/api/relatorios-operacoes-policial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar relatório de operação.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioOperacaoPolicial(
    id: string,
    rel: Partial<RelatorioOperacaoPolicial>
  ): Promise<{ success: boolean; error?: string; data?: RelatorioOperacaoPolicial }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-policial/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar relatório de operação.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async assinarRelatorioOperacaoPolicial(
    id: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-policial/${id}/assinar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao assinar relatório de operação.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioOperacaoPolicial(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-policial/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir relatório de operação.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async importarHistoricoOperacoesCore(params: {
    unitId: string;
    departmentId?: string;
    unitName?: string;
    autoCreateTeams?: boolean;
    rows: any[];
  }): Promise<{
    success: boolean;
    error?: string;
    importedCount?: number;
    skippedDuplicatesCount?: number;
    linkedOperatorsCount?: number;
    totalOperatorsCount?: number;
    createdTeams?: string[];
    errors?: string[];
  }> {
    try {
      const res = await fetch('/api/relatorios-operacoes-policial/importar-historico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Erro ao importar histórico de operações.' };
      }
      await this.refreshFromServer();
      return {
        success: true,
        importedCount: data.importedCount ?? 0,
        skippedDuplicatesCount: data.skippedDuplicatesCount ?? 0,
        linkedOperatorsCount: data.linkedOperatorsCount ?? 0,
        totalOperatorsCount: data.totalOperatorsCount ?? 0,
        createdTeams: Array.isArray(data.createdTeams) ? data.createdTeams : [],
        errors: Array.isArray(data.errors) ? data.errors : []
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Relatórios de Operações da Unidade CAT
  public getRelatoriosOperacoesCat(): RelatorioOperacaoCat[] {
    return this.state.relatoriosOperacoesCat || [];
  }

  public async saveRelatorioOperacaoCat(
    rel: Partial<RelatorioOperacaoCat>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: RelatorioOperacaoCat }> {
    try {
      const res = await fetch('/api/relatorios-operacoes-cat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar relatório de operação CAT.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioOperacaoCat(
    id: string,
    rel: Partial<RelatorioOperacaoCat>
  ): Promise<{ success: boolean; error?: string; data?: RelatorioOperacaoCat }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-cat/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rel, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar relatório de operação CAT.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async assinarRelatorioOperacaoCat(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-cat/${id}/assinar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao assinar relatório de operação CAT.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioOperacaoCat(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-operacoes-cat/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir relatório de operação CAT.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Viaturas da Unidade
  public getViaturas(): ViaturaUnidade[] {
    return this.state.viaturas || [];
  }

  public async saveViatura(
    viatura: Partial<ViaturaUnidade>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: ViaturaUnidade }> {
    try {
      const res = await fetch('/api/viaturas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...viatura, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao cadastrar viatura.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateViatura(
    id: string,
    viatura: Partial<ViaturaUnidade>
  ): Promise<{ success: boolean; error?: string; data?: ViaturaUnidade }> {
    try {
      const res = await fetch(`/api/viaturas/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...viatura, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar viatura.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteViatura(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/viaturas/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir viatura.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Equipes da Unidade (com suporte a membros internos e externos)
  public getEquipesUnidade(): EquipeUnidade[] {
    return this.state.equipesUnidade || [];
  }

  public async saveEquipeUnidade(payload: {
    nome: string;
    tipo?: EquipeTipoCadastro;
    tipoNome?: EquipeTipoNome | null;
    setorPaiId?: string | null;
    abreviacao?: string;
    concorreEscala?: boolean;
    escalaTipo?: EquipeEscalaTipo;
    subequipes?: EquipeSubequipe[];
    substitutoUserId?: string | null;
    unitId: string;
    departmentId?: string;
    chefeEquipeId?: string | null;
    segundoChefeEquipeId?: string | null;
    membroUserIds: string[];
  }): Promise<{ success: boolean; error?: string; data?: EquipeUnidade }> {
    try {
      const res = await fetch('/api/equipes-unidade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao criar equipe da unidade.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateEquipeUnidade(
    id: string,
    payload: {
      nome: string;
      tipo?: EquipeTipoCadastro;
      tipoNome?: EquipeTipoNome | null;
      setorPaiId?: string | null;
      abreviacao?: string;
      concorreEscala?: boolean;
      escalaTipo?: EquipeEscalaTipo;
      subequipes?: EquipeSubequipe[];
      substitutoUserId?: string | null;
      chefeEquipeId?: string | null;
      segundoChefeEquipeId?: string | null;
      membroUserIds: string[];
    }
  ): Promise<{ success: boolean; error?: string; data?: EquipeUnidade }> {
    try {
      const res = await fetch(`/api/equipes-unidade/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar equipe da unidade.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getPlantaoEscalas(unitId?: string): Promise<PlantaoEscalaConfig[]> {
    try {
      const qs = unitId ? `?unitId=${encodeURIComponent(unitId)}` : '';
      const res = await fetch(`/api/plantao-escalas${qs}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  public async savePlantaoEscala(payload: {
    unitId: string;
    nome: string;
    tipoEscala: EquipeEscalaTipo;
    equipeUnicaId?: string | null;
    substitutoUserId?: string | null;
    binomios?: PlantaoBinomio[];
    modoExibicao?: PlantaoEscalaModoExibicao;
    gruposLivres?: PlantaoGrupoLivre[];
    nomesEscalaPorUsuario?: Record<string, string>;
    remanejamentosFerias?: PlantaoRemanejamentoFerias[];
    dataInicio: string;
    horaInicioDiurno: string;
    horaInicioNoturno: string;
    competidorInicioId: string;
    ordemCompetidores: string[];
  }): Promise<{ success: boolean; error?: string; data?: PlantaoEscalaConfig }> {
    try {
      const res = await fetch('/api/plantao-escalas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar escala de plantão.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updatePlantaoEscala(
    id: string,
    payload: {
      nome: string;
      tipoEscala: EquipeEscalaTipo;
      equipeUnicaId?: string | null;
      substitutoUserId?: string | null;
      binomios?: PlantaoBinomio[];
      modoExibicao?: PlantaoEscalaModoExibicao;
      gruposLivres?: PlantaoGrupoLivre[];
      nomesEscalaPorUsuario?: Record<string, string>;
      remanejamentosFerias?: PlantaoRemanejamentoFerias[];
      dataInicio: string;
      horaInicioDiurno: string;
      horaInicioNoturno: string;
      competidorInicioId: string;
      ordemCompetidores: string[];
    }
  ): Promise<{ success: boolean; error?: string; data?: PlantaoEscalaConfig }> {
    try {
      const res = await fetch(`/api/plantao-escalas/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar escala de plantão.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deletePlantaoEscala(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/plantao-escalas/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir escala de plantão.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // --- MÓDULO RELATÓRIO DE PLANTÃO ---
  public async getRelatoriosPlantao(params?: {
    unitId?: string;
    ano?: number;
  }): Promise<{
    relatorios: RelatorioPlantaoRecord[];
    reservas: RelatorioPlantaoReserva[];
    config: RelatorioPlantaoConfig | null;
    topicos: RelatorioPlantaoTopicoItem[];
  }> {
    try {
      const qs = new URLSearchParams();
      if (params?.unitId) qs.set('unitId', params.unitId);
      if (params?.ano) qs.set('ano', String(params.ano));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await fetch(`/api/relatorios-plantao${suffix}`);
      if (!res.ok) return { relatorios: [], reservas: [], config: null, topicos: [] };
      const data = await res.json();
      return {
        relatorios: Array.isArray(data?.relatorios) ? data.relatorios : [],
        reservas: Array.isArray(data?.reservas) ? data.reservas : [],
        config: data?.config || null,
        topicos: Array.isArray(data?.topicos) ? data.topicos : []
      };
    } catch {
      return { relatorios: [], reservas: [], config: null, topicos: [] };
    }
  }

  public async addRelatorioPlantaoTopico(params: {
    unitId: string;
    titulo: string;
  }): Promise<{ success: boolean; error?: string; data?: RelatorioPlantaoTopicoItem }> {
    try {
      const res = await fetch('/api/relatorios-plantao/topicos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao inserir tópico.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioPlantaoTopico(
    id: string,
    titulo: string
  ): Promise<{ success: boolean; error?: string; data?: RelatorioPlantaoTopicoItem }> {
    try {
      const res = await fetch(`/api/relatorios-plantao/topicos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titulo, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao alterar tópico.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioPlantaoTopico(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-plantao/topicos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir tópico.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async extractRelatorioPlantaoWordDocument(params: {
    unitId: string;
    fileName: string;
    base64Data: string;
  }): Promise<{
    success: boolean;
    text?: string;
    images?: RelatorioPlantaoImagem[];
    warnings?: string[];
    error?: string;
  }> {
    try {
      const res = await fetch('/api/relatorios-plantao/extrair-documento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao ler o documento.' };
      return {
        success: true,
        text: String(data?.text || ''),
        images: Array.isArray(data?.images) ? data.images : [],
        warnings: Array.isArray(data?.warnings) ? data.warnings : []
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async previewRelatorioPlantaoNumero(params: {
    unitId: string;
    dataPlantao: string;
    turno: RelatorioPlantaoTurno;
  }): Promise<RelatorioPlantaoNumeroPreview | null> {
    try {
      const qs = new URLSearchParams({
        unitId: params.unitId,
        dataPlantao: params.dataPlantao,
        turno: params.turno
      });
      const res = await fetch(`/api/relatorios-plantao/preview-numero?${qs.toString()}`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  public async saveRelatorioPlantaoConfig(params: {
    unitId: string;
    ano: number;
    numeroInicial: number;
  }): Promise<{ success: boolean; error?: string; data?: RelatorioPlantaoConfig }> {
    try {
      const res = await fetch('/api/relatorios-plantao/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao configurar numeração inicial.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async createRelatorioPlantao(payload: {
    unitId: string;
    dataPlantao: string;
    turno: RelatorioPlantaoTurno;
    horaInicio: string;
    horaFim: string;
    importedNumeroSequencial?: number | null;
    importedAno?: number | null;
    equipeId?: string | null;
    equipeNome: string;
    equipeAbreviacao?: string;
    teveAlteracaoEquipe: boolean;
    chefeEfetivoId?: string | null;
    chefeEfetivoNome?: string | null;
    chefeEfetivoMasp?: string | null;
    chefeEfetivoMotivo?: string | null;
    integrantes: RelatorioPlantaoIntegrante[];
    participacaoExcepcionalEquipe?: boolean;
    equipesApoio?: RelatorioPlantaoEquipeApoio[];
    escalaEspecial?: RelatorioPlantaoEscalaEspecial | null;
    viaturasEmpregadasOuAlteracoes?: boolean;
    viaturas: RelatorioPlantaoViaturaItem[];
    topicos: string[];
    sinopseModo: RelatorioPlantaoSinopseModo;
    sinopseGeral: string;
    sinopsesPorTopico: Record<string, string>;
    imagensSinopse?: RelatorioPlantaoImagem[];
    encerrarAgora: boolean;
    origemRegistro?: RelatorioPlantaoOrigem;
    avisosImportacao?: RelatorioPlantaoImportWarning[];
  }): Promise<{ success: boolean; error?: string; data?: RelatorioPlantaoRecord }> {
    try {
      const res = await fetch('/api/relatorios-plantao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar relatório de plantão.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async createRelatoriosPlantaoLote(payload: {
    unitId: string;
    origemRegistro: 'IMPORTACAO_LOTE' | 'TRANSCRICAO_LOTE';
    encerrarAgora?: boolean;
    itens: Array<{
      dataPlantao: string;
      turno: RelatorioPlantaoTurno;
      horaInicio: string;
      horaFim: string;
      importedNumeroSequencial?: number | null;
      importedAno?: number | null;
      equipeId?: string | null;
      equipeNome: string;
      equipeAbreviacao?: string;
      teveAlteracaoEquipe: boolean;
      chefeEfetivoId?: string | null;
      chefeEfetivoNome?: string | null;
      chefeEfetivoMasp?: string | null;
      chefeEfetivoMotivo?: string | null;
      integrantes: RelatorioPlantaoIntegrante[];
      viaturasEmpregadasOuAlteracoes?: boolean;
      viaturas: RelatorioPlantaoViaturaItem[];
      topicos: string[];
      sinopseModo: RelatorioPlantaoSinopseModo;
      sinopseGeral: string;
      sinopsesPorTopico: Record<string, string>;
      imagensSinopse?: RelatorioPlantaoImagem[];
      avisosImportacao?: RelatorioPlantaoImportWarning[];
    }>;
  }): Promise<{
    success: boolean;
    error?: string;
    loteId?: string;
    created?: RelatorioPlantaoRecord[];
    skipped?: Array<{ dataPlantao: string; turno: string; motivo: string }>;
  }> {
    try {
      const res = await fetch('/api/relatorios-plantao/lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao importar lote de relatórios.' };
      return {
        success: true,
        loteId: data.loteId,
        created: Array.isArray(data.created) ? data.created : [],
        skipped: Array.isArray(data.skipped) ? data.skipped : []
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async darCienteRelatorioPlantao(
    id: string,
    equipeNome?: string
  ): Promise<{ success: boolean; error?: string; data?: RelatorioPlantaoRecord }> {
    try {
      const res = await fetch(`/api/relatorios-plantao/${encodeURIComponent(id)}/ciente`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipeNome: equipeNome || '', actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          error: data.error || 'Erro ao registrar ciente no relatório anterior.',
          data: data.relatorio
        };
      }
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateRelatorioPlantao(
    id: string,
    payload: {
      equipeId?: string | null;
      equipeNome: string;
      equipeAbreviacao?: string;
      teveAlteracaoEquipe: boolean;
      chefeEfetivoId?: string | null;
      chefeEfetivoNome?: string | null;
      chefeEfetivoMasp?: string | null;
      chefeEfetivoMotivo?: string | null;
      integrantes: RelatorioPlantaoIntegrante[];
      participacaoExcepcionalEquipe?: boolean;
      equipesApoio?: RelatorioPlantaoEquipeApoio[];
      escalaEspecial?: RelatorioPlantaoEscalaEspecial | null;
      viaturasEmpregadasOuAlteracoes?: boolean;
      viaturas: RelatorioPlantaoViaturaItem[];
      topicos: string[];
      sinopseModo: RelatorioPlantaoSinopseModo;
      sinopseGeral: string;
      sinopsesPorTopico: Record<string, string>;
      imagensSinopse?: RelatorioPlantaoImagem[];
      encerrarAgora: boolean;
      avisosImportacao?: RelatorioPlantaoImportWarning[];
    }
  ): Promise<{ success: boolean; error?: string; data?: RelatorioPlantaoRecord }> {
    try {
      const res = await fetch(`/api/relatorios-plantao/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar relatório de plantão.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteRelatorioPlantao(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/relatorios-plantao/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir relatório de plantão.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getUsuariosFerias(filters?: { userId?: string; unitId?: string; ano?: number }): Promise<UsuarioFerias[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.userId) params.set('userId', filters.userId);
      if (filters?.unitId) params.set('unitId', filters.unitId);
      if (filters?.ano) params.set('ano', String(filters.ano));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/usuarios-ferias${qs}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  public async saveUsuarioFerias(payload: {
    userId: string;
    tipo: FeriasTipo;
    anoReferencia: number;
    dataInicio: string;
    dataRetorno?: string;
    diasCorridos?: number;
    observacao?: string;
  }): Promise<{ success: boolean; error?: string; data?: UsuarioFerias }> {
    try {
      const res = await fetch('/api/usuarios-ferias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar férias.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateUsuarioFerias(
    id: string,
    payload: {
      tipo?: FeriasTipo;
      anoReferencia?: number;
      dataInicio?: string;
      dataRetorno?: string;
      diasCorridos?: number;
      observacao?: string;
    }
  ): Promise<{ success: boolean; error?: string; data?: UsuarioFerias }> {
    try {
      const res = await fetch(`/api/usuarios-ferias/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar férias.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async aprovarUsuarioFerias(
    id: string
  ): Promise<{ success: boolean; error?: string; data?: UsuarioFerias }> {
    try {
      const res = await fetch(`/api/usuarios-ferias/${encodeURIComponent(id)}/aprovar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao aprovar férias.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async aprovarFeriasUnidade(payload: {
    unitId: string;
    anoReferencia: number;
    tipo?: FeriasTipo;
  }): Promise<{ success: boolean; error?: string; approvedCount?: number }> {
    try {
      const res = await fetch('/api/usuarios-ferias/aprovar-unidade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao aprovar férias da unidade.' };
      return { success: true, approvedCount: Number(data.approvedCount || 0) };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async interpretarFeriasColetiva(payload: {
    unitId: string;
    anoReferencia: number;
    fileName: string;
    mimeType: string;
    fileBase64: string;
  }): Promise<{
    success: boolean;
    error?: string;
    rows?: Array<{
      tempId: string;
      userId: string;
      masp: string;
      carreiraSigla: string;
      nomeUsuario: string;
      periodo1InicioBr: string;
      periodo1RetornoBr: string;
      periodo2InicioBr: string;
      periodo2RetornoBr: string;
      confianca: string;
      observacao: string;
      matchStatus: 'MATCHED' | 'UNMATCHED';
    }>;
    locationLabel?: string;
    observacaoGeral?: string;
  }> {
    try {
      const res = await fetch('/api/usuarios-ferias/coletiva/interpretar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao interpretar a folha de férias coletiva.' };
      return {
        success: true,
        rows: Array.isArray(data.rows) ? data.rows : [],
        locationLabel: data.locationLabel,
        observacaoGeral: data.observacaoGeral
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async salvarFeriasColetiva(payload: {
    unitId: string;
    anoReferencia: number;
    arquivoOrigem?: string;
    items: Array<{
      userId: string;
      masp: string;
      carreiraSigla: string;
      nomeUsuario: string;
      ordemPeriodo: number;
      dataInicio: string;
      dataRetorno: string;
    }>;
  }): Promise<{
    success: boolean;
    error?: string;
    savedCount?: number;
    loteId?: string;
    skipped?: Array<{ nomeUsuario: string; reason: string }>;
  }> {
    try {
      const res = await fetch('/api/usuarios-ferias/coletiva/salvar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar ficha de férias coletiva.' };
      return {
        success: true,
        savedCount: Number(data.savedCount || 0),
        loteId: data.loteId,
        skipped: Array.isArray(data.skipped) ? data.skipped : []
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getFeriasColetivaRegistros(filters?: {
    unitId?: string;
    ano?: number;
  }): Promise<UsuarioFeriasColetivaRegistro[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.unitId) params.set('unitId', filters.unitId);
      if (filters?.ano) params.set('ano', String(filters.ano));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/usuarios-ferias/coletiva-registros${qs}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  public async deleteUsuarioFerias(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/usuarios-ferias/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir período de férias.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getUsuariosAfastamentos(filters?: { userId?: string; unitId?: string }): Promise<UsuarioAfastamento[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.userId) params.set('userId', filters.userId);
      if (filters?.unitId) params.set('unitId', filters.unitId);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/usuarios-afastamentos${qs}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  public async saveUsuarioAfastamento(payload: {
    userId: string;
    dataInicio: string;
    dataFim?: string | null;
    motivo: string;
    exibirNaEscala: boolean;
    podeParticiparPlantaoPatrimonial?: boolean;
  }): Promise<{ success: boolean; error?: string; data?: UsuarioAfastamento }> {
    try {
      const res = await fetch('/api/usuarios-afastamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar afastamento.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateUsuarioAfastamento(
    id: string,
    payload: {
      dataInicio?: string;
      dataFim?: string | null;
      motivo?: string;
      exibirNaEscala?: boolean;
      podeParticiparPlantaoPatrimonial?: boolean;
      ativo?: boolean;
    }
  ): Promise<{ success: boolean; error?: string; data?: UsuarioAfastamento }> {
    try {
      const res = await fetch(`/api/usuarios-afastamentos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar afastamento.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteUsuarioAfastamento(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/usuarios-afastamentos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir afastamento.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteEquipeUnidade(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/equipes-unidade/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir equipe da unidade.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async reorderEquipesUnidade(
    unitId: string,
    orderedIds: string[]
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/equipes-unidade/reordenar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitId, orderedIds, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao reordenar equipes da unidade.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Aeronaves da Unidade (Exclusivo Unidade CAT)
  public getAeronaves(): AeronaveUnidade[] {
    return this.state.aeronaves || [];
  }

  public async saveAeronave(
    aeronave: Partial<AeronaveUnidade>
  ): Promise<{ success: boolean; error?: string; id?: string; data?: AeronaveUnidade }> {
    try {
      const res = await fetch('/api/aeronaves', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aeronave, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao cadastrar aeronave.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateAeronave(
    id: string,
    aeronave: Partial<AeronaveUnidade>
  ): Promise<{ success: boolean; error?: string; data?: AeronaveUnidade }> {
    try {
      const res = await fetch(`/api/aeronaves/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aeronave, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar aeronave.' };
      await this.refreshFromServer();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteAeronave(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/aeronaves/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir aeronave.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // =========================================================
  // CAUTELA DE ARMAS
  // =========================================================
  public getCautelasArmas(): CautelaArma[] {
    return this.state.cautelasArmas || [];
  }

  public async requestCautelaArma(payload: any): Promise<{ success: boolean; error?: string; id?: string; acessoriosCautela?: CautelaArma['acessoriosCautela'] }> {
    const tempId = `caut-arma-${Date.now()}`;
    const newCautela: CautelaArma = {
      id: tempId,
      weaponId: payload.weaponId,
      weaponSerialNumber: payload.weaponSerialNumber,
      weaponModel: payload.weaponModel,
      weaponType: payload.weaponType,
      weaponCaliber: payload.weaponCaliber,
      magazineQuantity: payload.magazineQuantity || 2,
      vaultSpaceId: payload.vaultSpaceId,
      departmentId: payload.departmentId,
      unitId: payload.unitId,
      requesterId: payload.requesterId,
      requesterName: payload.requesterName,
      requesterMasp: payload.requesterMasp,
      requesterCargo: payload.requesterCargo,
      requesterPhone: payload.requesterPhone,
      isExternal: Boolean(payload.isExternal),
      externalDepartment: payload.externalDepartment,
      externalUnit: payload.externalUnit,
      reason: payload.reason,
      authorizationNotes: payload.authorizationNotes || payload.notes,
      status: payload.directAuthorized ? 'AUTORIZADA' : 'PENDENTE',
      requestDate: new Date().toISOString(),
      authorizedAt: payload.directAuthorized ? new Date().toISOString() : undefined,
      armorerId: payload.armorerId,
      armorerName: payload.armorerName,
      armorerMasp: payload.armorerMasp,
      ammoQuantity: payload.ammoQuantity,
      ammoDestinacao: payload.ammoDestinacao,
      ammoFabricante: payload.ammoFabricante || payload.ammunition?.fabricante,
      ammoTipo: payload.ammoTipo || payload.ammunition?.tipoMunicao,
      ammoPeso: payload.ammoPeso || payload.ammunition?.pesoMunicao,
      ammoLote: payload.ammoLote || payload.ammunition?.loteMunicao,
      hadShots: false,
      shotsFired: 0,
      isWorking: true,
      hadMalfunction: false,
      returnedMagazinesCount: payload.magazineQuantity || 2,
      createdAt: new Date().toISOString()
    };

    if (payload.ammunition && Number(payload.ammunition.quantity) > 0) {
      const tempMunId = `caut-mun-${Date.now()}`;
      newCautela.linkedAmmoCautelaId = tempMunId;
      const newMun: CautelaMunicao = {
        id: tempMunId,
        caliberId: payload.ammunition.caliberId,
        caliberName: payload.ammunition.caliberName || payload.weaponCaliber || 'Padrão',
        quantity: Number(payload.ammunition.quantity),
        fabricante: payload.ammunition.fabricante || 'CBC',
        tipoMunicao: payload.ammunition.tipoMunicao || 'Operacional',
        pesoMunicao: payload.ammunition.pesoMunicao,
        loteMunicao: payload.ammunition.loteMunicao,
        destinacao: payload.ammunition.destinacao || 'Defesa',
        vaultSpaceId: payload.ammunition.vaultSpaceId || payload.vaultSpaceId,
        departmentId: payload.departmentId,
        unitId: payload.unitId,
        linkedWeaponCautelaId: tempId,
        linkedWeaponSerialNumber: payload.weaponSerialNumber,
        weaponId: payload.weaponId,
        requesterId: payload.requesterId,
        requesterName: payload.requesterName,
        requesterMasp: payload.requesterMasp,
        requesterCargo: payload.requesterCargo,
        reason: payload.ammunition.reason || `Acautelamento em conjunto com ${payload.weaponModel} Nº ${payload.weaponSerialNumber}`,
        requestDate: new Date().toISOString(),
        status: payload.directAuthorized ? 'AUTORIZADA' : 'PENDENTE',
        armorerId: payload.armorerId,
        armorerName: payload.armorerName,
        armorerMasp: payload.armorerMasp,
        authorizedAt: payload.directAuthorized ? new Date().toISOString() : undefined,
        seraDevolvida: payload.ammunition.seraDevolvida !== undefined ? payload.ammunition.seraDevolvida : (payload.ammunition.destinacao === 'Defesa'),
        createdAt: new Date().toISOString()
      };
      if (!this.state.cautelasMunicoes) this.state.cautelasMunicoes = [];
      this.state.cautelasMunicoes.unshift(newMun);
    }

    if (!this.state.cautelasArmas) this.state.cautelasArmas = [];
    this.state.cautelasArmas.unshift(newCautela);

    // Atualização otimista imediata no estado local da arma
    const weap = (this.state.weapons || []).find(w => w.id === payload.weaponId);
    if (weap) {
      weap.status = payload.directAuthorized ? 'Acautelada' : 'Cautela Pendente';
      if (payload.directAuthorized) {
        weap.previousVaultSpaceId = payload.vaultSpaceId || weap.vaultSpaceId;
        (weap as any).locationNote = payload.isExternal
          ? `Acautelada (Externa) com ${payload.requesterName} (MASP: ${payload.requesterMasp})`
          : `Acautelada com ${payload.requesterName} (MASP: ${payload.requesterMasp})`;
      }
    }

    try {
      const res = await fetch('/api/cautelas-armas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: payload.actor || this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        await this.refreshFromServer();
        return { success: false, error: data.error };
      }
      if (data.id) {
        newCautela.id = data.id;
      }
      if (data.linkedAmmoCautelaId) {
        newCautela.linkedAmmoCautelaId = data.linkedAmmoCautelaId;
        const linkedMun = (this.state.cautelasMunicoes || []).find(m => m.id === newCautela.linkedAmmoCautelaId || m.linkedWeaponCautelaId === tempId);
        if (linkedMun) {
          linkedMun.id = data.linkedAmmoCautelaId;
          linkedMun.linkedWeaponCautelaId = data.id || tempId;
        }
      }
      await this.refreshFromServer();
      return { success: true, id: data.id || tempId, acessoriosCautela: data.acessoriosCautela || null };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async authorizeCautelaArma(
    id: string, 
    options?: string | { 
      withAmmo?: boolean;
      notes?: string; 
      armorerJustification?: string;
      vaultSpaceId?: string; 
      stockId?: string; 
      seraDevolvida?: boolean; 
      ammoQuantity?: number; 
      destinacao?: string; 
      caliberId?: string;
      caliberName?: string;
      fabricante?: string;
      tipoMunicao?: string;
      pesoMunicao?: string;
      loteMunicao?: string;
      anoFabricacao?: number | string;
      weaponId?: string; 
      weaponSerialNumber?: string; 
      weaponModel?: string;
      weaponCaliber?: string;
      departmentId?: string;
      unitId?: string;
      reason?: string;
      cautelaId?: string; 
      requesterId?: string;
      requesterName?: string; 
      requesterMasp?: string; 
      requesterCargo?: string;
      armorerId?: string;
      armorerName?: string;
      armorerMasp?: string;
      acessoriosCautela?: {
        retiradosArma?: string[];
        adicionadosCofre?: Array<{
          materialId: string;
          tipoAcessorio?: string;
          quantidade: number;
        }>;
      };
    }
  ): Promise<{ success: boolean; error?: string }> {
    const opts = typeof options === 'string' ? { notes: options } : (options || {});
    const shouldIncludeAmmo =
      opts.withAmmo !== undefined
        ? Boolean(opts.withAmmo && opts.ammoQuantity && Number(opts.ammoQuantity) > 0)
        : Boolean(opts.ammoQuantity && Number(opts.ammoQuantity) > 0);
    
    // Atualização otimista imediata no estado local
    const cleanId = id.replace(/^caut-weapon-sync-/, '').replace(/^caut-sync-/, '');
    const target = (this.state.cautelasArmas || []).find(c => 
      c.id === id || 
      c.id === cleanId || 
      c.id === `caut-sync-${cleanId}` ||
      c.weaponId === id || 
      c.weaponId === cleanId ||
      ((opts as any).weaponId && c.weaponId === (opts as any).weaponId)
    );

    if (target) {
      const prevLinkedAmmoId = target.linkedAmmoCautelaId;
      const previousWeaponId = target.weaponId;
      const chosenWeaponId = opts.weaponId || target.weaponId;

      if (chosenWeaponId && previousWeaponId && chosenWeaponId !== previousWeaponId) {
        const prevWeap = (this.state.weapons || []).find(w => w.id === previousWeaponId);
        if (prevWeap && (prevWeap.status || '').trim().toLowerCase() === 'cautela pendente') {
          prevWeap.status = 'No Cofre';
        }
        const swappedWeap = (this.state.weapons || []).find(w => w.id === chosenWeaponId);
        target.weaponId = chosenWeaponId;
        target.weaponSerialNumber = opts.weaponSerialNumber || swappedWeap?.serialNumber || target.weaponSerialNumber;
        target.weaponModel = opts.weaponModel || swappedWeap?.model || target.weaponModel;
        target.weaponCaliber = opts.weaponCaliber || swappedWeap?.caliber || target.weaponCaliber;
        if (swappedWeap?.type) target.weaponType = swappedWeap.type;
        if (swappedWeap?.vaultSpaceId) target.vaultSpaceId = swappedWeap.vaultSpaceId;
      }

      target.status = 'AUTORIZADA';
      target.authorizedAt = new Date().toISOString();
      target.armorerId = opts.armorerId || this.state.currentUser?.id;
      target.armorerName = opts.armorerName || this.state.currentUser?.name;
      target.armorerMasp = opts.armorerMasp || this.state.currentUser?.masp;
      if (opts.requesterId) target.requesterId = opts.requesterId;
      if (opts.requesterName) target.requesterName = opts.requesterName;
      if (opts.requesterMasp) target.requesterMasp = opts.requesterMasp;
      if (opts.requesterCargo) target.requesterCargo = (opts.requesterCargo as any);
      if (opts.notes && opts.notes.trim()) {
        target.authorizationNotes = opts.notes.trim();
      }
      const weap = (this.state.weapons || []).find(w => w.id === target.weaponId);
      if (weap) {
        weap.status = 'Acautelada';
        weap.previousVaultSpaceId = target.vaultSpaceId || weap.vaultSpaceId;
        const vault = (this.state.vaultSpaces || []).find(v => v.id === weap.previousVaultSpaceId);
        (weap as any).locationNote = `Acautelada com ${target.requesterName} (MASP: ${target.requesterMasp}) • Último cofre: ${vault?.code || 'N/A'}`;
      }

      if (shouldIncludeAmmo) {
        const resolvedDest = opts.destinacao || 'Defesa';
        const resolvedCalName = opts.caliberName || target.weaponCaliber || 'Padrão';
        const resolvedFab = opts.fabricante || target.ammoFabricante || 'CBC';
        const resolvedTipo = opts.tipoMunicao || target.ammoTipo || 'Operacional';
        const resolvedPeso = opts.pesoMunicao || target.ammoPeso || 'N/I';
        const resolvedLote = opts.loteMunicao || target.ammoLote || 'Lote Unidade';
        const resolvedSeraDev =
          opts.seraDevolvida !== undefined ? opts.seraDevolvida : resolvedDest === 'Defesa';
        const rescuedMotivo = opts.reason || target.reason || 'Serviço Ordinário';
        const ammoReason = `${rescuedMotivo} — Cautela conjunta com arma ${target.weaponModel} Nº ${target.weaponSerialNumber} (Destinação: ${resolvedDest})`;

        target.ammoQuantity = Number(opts.ammoQuantity);
        target.ammoDestinacao = resolvedDest;
        target.ammoCaliberName = resolvedCalName;
        target.ammoFabricante = resolvedFab;
        target.ammoTipo = resolvedTipo;
        target.ammoPeso = resolvedPeso;
        target.ammoLote = resolvedLote;
        target.ammoSeraDevolvida = resolvedSeraDev;
        
        const linkedMun = (this.state.cautelasMunicoes || []).find(m => 
          (prevLinkedAmmoId && m.id === prevLinkedAmmoId) || 
          (m as any).cautelaArmaId === target.id || 
          m.linkedWeaponCautelaId === target.id
        );

        if (linkedMun) {
          linkedMun.status = 'AUTORIZADA';
          linkedMun.authorizedAt = new Date().toISOString();
          linkedMun.armorerId = target.armorerId;
          linkedMun.armorerName = target.armorerName;
          linkedMun.armorerMasp = target.armorerMasp;
          linkedMun.caliberId = opts.caliberId || linkedMun.caliberId;
          linkedMun.caliberName = resolvedCalName;
          linkedMun.quantity = Number(opts.ammoQuantity);
          linkedMun.fabricante = resolvedFab;
          linkedMun.tipoMunicao = resolvedTipo;
          linkedMun.pesoMunicao = resolvedPeso;
          linkedMun.loteMunicao = resolvedLote;
          linkedMun.anoFabricacao = opts.anoFabricacao ?? linkedMun.anoFabricacao;
          linkedMun.destinacao = resolvedDest;
          linkedMun.vaultSpaceId = opts.vaultSpaceId || linkedMun.vaultSpaceId || target.vaultSpaceId;
          linkedMun.seraDevolvida = resolvedSeraDev;
          linkedMun.departmentId = opts.departmentId || target.departmentId || linkedMun.departmentId;
          linkedMun.unitId = opts.unitId || target.unitId || linkedMun.unitId;
          linkedMun.requesterId = target.requesterId;
          linkedMun.requesterName = target.requesterName;
          linkedMun.requesterMasp = target.requesterMasp;
          linkedMun.requesterCargo = target.requesterCargo;
          linkedMun.reason = ammoReason;
          linkedMun.linkedWeaponCautelaId = target.id;
          linkedMun.linkedWeaponSerialNumber = target.weaponSerialNumber;
          linkedMun.linkedWeaponModel = target.weaponModel;
          linkedMun.weaponId = target.weaponId;
          if (opts.armorerJustification) {
            linkedMun.observations = opts.armorerJustification;
          }
        } else {
          const newMunId = `caut-mun-${Date.now()}`;
          target.linkedAmmoCautelaId = newMunId;
          const newMun: CautelaMunicao = {
            id: newMunId,
            caliberId: opts.caliberId,
            caliberName: resolvedCalName,
            quantity: Number(opts.ammoQuantity),
            fabricante: resolvedFab,
            tipoMunicao: resolvedTipo,
            pesoMunicao: resolvedPeso,
            loteMunicao: resolvedLote,
            anoFabricacao: opts.anoFabricacao,
            destinacao: resolvedDest,
            vaultSpaceId: opts.vaultSpaceId || target.vaultSpaceId,
            departmentId: opts.departmentId || target.departmentId,
            unitId: opts.unitId || target.unitId,
            linkedWeaponCautelaId: target.id,
            linkedWeaponSerialNumber: target.weaponSerialNumber,
            linkedWeaponModel: target.weaponModel,
            weaponId: target.weaponId,
            requesterId: target.requesterId,
            requesterName: target.requesterName,
            requesterMasp: target.requesterMasp,
            requesterCargo: target.requesterCargo,
            reason: ammoReason,
            requestDate: target.requestDate || new Date().toISOString(),
            status: 'AUTORIZADA',
            armorerId: target.armorerId,
            armorerName: target.armorerName,
            armorerMasp: target.armorerMasp,
            authorizedAt: new Date().toISOString(),
            seraDevolvida: resolvedSeraDev,
            observations: opts.armorerJustification,
            createdAt: new Date().toISOString()
          };
          if (!this.state.cautelasMunicoes) this.state.cautelasMunicoes = [];
          this.state.cautelasMunicoes.unshift(newMun);
        }
      } else {
        // Armeiro não marcou "Acautelar munições junto com a arma?":
        // limpa vínculos de munição e descarta qualquer pré-solicitação pendente vinculada
        target.linkedAmmoCautelaId = undefined;
        target.ammoQuantity = 0;
        target.ammoFabricante = undefined;
        target.ammoTipo = undefined;
        target.ammoPeso = undefined;
        target.ammoLote = undefined;
        target.ammoDestinacao = undefined;

        if (this.state.cautelasMunicoes) {
          this.state.cautelasMunicoes = this.state.cautelasMunicoes.filter(m => {
            const isLinkedToThis =
              (prevLinkedAmmoId && m.id === prevLinkedAmmoId) ||
              (m as any).cautelaArmaId === target.id ||
              m.linkedWeaponCautelaId === target.id;
            return !(isLinkedToThis && m.status === 'PENDENTE');
          });
        }
      }
    }

    try {
      const actualId = target?.id || id;
      const res = await fetch(`/api/cautelas-armas/${actualId}/autorizar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          withAmmo: shouldIncludeAmmo,
          notes: opts.notes,
          armorerJustification: shouldIncludeAmmo ? opts.armorerJustification : undefined,
          vaultSpaceId: opts.vaultSpaceId,
          stockId: shouldIncludeAmmo ? opts.stockId : undefined,
          seraDevolvida: shouldIncludeAmmo ? opts.seraDevolvida : undefined,
          ammoQuantity: shouldIncludeAmmo ? opts.ammoQuantity : 0,
          destinacao: shouldIncludeAmmo ? opts.destinacao : undefined,
          caliberId: shouldIncludeAmmo ? opts.caliberId : undefined,
          caliberName: shouldIncludeAmmo ? opts.caliberName : undefined,
          fabricante: shouldIncludeAmmo ? opts.fabricante : undefined,
          tipoMunicao: shouldIncludeAmmo ? opts.tipoMunicao : undefined,
          pesoMunicao: shouldIncludeAmmo ? opts.pesoMunicao : undefined,
          loteMunicao: shouldIncludeAmmo ? opts.loteMunicao : undefined,
          anoFabricacao: shouldIncludeAmmo ? opts.anoFabricacao : undefined,
          weaponId: opts.weaponId || target?.weaponId,
          weaponSerialNumber: opts.weaponSerialNumber || target?.weaponSerialNumber,
          weaponModel: opts.weaponModel || target?.weaponModel,
          weaponCaliber: opts.weaponCaliber || target?.weaponCaliber,
          departmentId: opts.departmentId || target?.departmentId,
          unitId: opts.unitId || target?.unitId,
          reason: opts.reason || target?.reason,
          cautelaId: target?.id || id,
          requesterId: opts.requesterId || target?.requesterId,
          requesterName: opts.requesterName || target?.requesterName,
          requesterMasp: opts.requesterMasp || target?.requesterMasp,
          requesterCargo: opts.requesterCargo || target?.requesterCargo,
          armorerId: opts.armorerId || this.state.currentUser?.id,
          armorerName: opts.armorerName || this.state.currentUser?.name,
          armorerMasp: opts.armorerMasp || this.state.currentUser?.masp,
          acessoriosCautela: opts.acessoriosCautela,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: true }; // Local state already updated
    }
  }

  public async rejectCautelaArma(
    id: string, 
    notes?: string,
    extra?: { weaponId?: string; weaponSerialNumber?: string; cautelaId?: string; requesterName?: string; requesterMasp?: string }
  ): Promise<{ success: boolean; error?: string }> {
    // Atualização otimista imediata no estado local: a arma volta para o cofre de origem
    const cleanId = id.replace(/^caut-weapon-sync-/, '').replace(/^caut-sync-/, '');
    const target = (this.state.cautelasArmas || []).find(c => 
      c.id === id || 
      c.id === cleanId || 
      c.id === `caut-sync-${cleanId}` ||
      c.weaponId === id || 
      c.weaponId === cleanId ||
      (extra?.weaponId && c.weaponId === extra.weaponId)
    );

    if (target) {
      target.status = 'RECUSADA';
      target.authorizationNotes = notes || '';
      target.armorerId = this.state.currentUser?.id;
      target.armorerName = this.state.currentUser?.name;
      target.armorerMasp = this.state.currentUser?.masp;
      
      const weap = (this.state.weapons || []).find(w => w.id === target.weaponId);
      if (weap) {
        weap.status = 'No Cofre';
        weap.vaultSpaceId = target.vaultSpaceId || weap.previousVaultSpaceId || weap.vaultSpaceId;
        delete (weap as any).locationNote;
      }
      if (target.linkedAmmoCautelaId) {
        const ammo = (this.state.cautelasMunicoes || []).find(m => m.id === target.linkedAmmoCautelaId);
        if (ammo) ammo.status = 'RECUSADA';
      }
    }

    try {
      const actualId = target?.id || id;
      const res = await fetch(`/api/cautelas-armas/${actualId}/recusar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes,
          weaponId: extra?.weaponId || target?.weaponId,
          weaponSerialNumber: extra?.weaponSerialNumber || target?.weaponSerialNumber,
          cautelaId: target?.id || id,
          requesterName: target?.requesterName,
          requesterMasp: target?.requesterMasp,
          armorerId: this.state.currentUser?.id,
          armorerName: this.state.currentUser?.name,
          armorerMasp: this.state.currentUser?.masp,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: true }; // Local state updated
    }
  }

  public async updatePendingCautelaArma(
    id: string,
    updates: {
      weaponId: string;
      weaponSerialNumber: string;
      weaponModel: string;
      weaponType?: string;
      weaponCaliber?: string;
      magazineQuantity?: number;
      vaultSpaceId?: string;
      reason?: string;
      authorizationNotes?: string | null;
      originalWeaponId?: string;
      originalWeaponSerialNumber?: string;
      cautelaId?: string;
    }
  ): Promise<{ success: boolean; error?: string }> {
    const cleanId = id
      .replace(/^caut-active-/, '')
      .replace(/^caut-weapon-sync-/, '')
      .replace(/^caut-sync-/, '')
      .replace(/^caut-arma-/, '')
      .replace(/^caut-/, '');

    const target = (this.state.cautelasArmas || []).find(
      c =>
        c.id === id ||
        c.id === cleanId ||
        c.id === `caut-sync-${cleanId}` ||
        (updates.cautelaId && c.id === updates.cautelaId) ||
        (updates.originalWeaponId && c.weaponId === updates.originalWeaponId && c.status === 'PENDENTE')
    );

    try {
      const actualId = target?.id || id;
      const res = await fetch(`/api/cautelas-armas/${encodeURIComponent(actualId)}/editar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...updates,
          cautelaId: target?.id || updates.cautelaId || id,
          originalWeaponId: updates.originalWeaponId || target?.weaponId,
          originalWeaponSerialNumber: updates.originalWeaponSerialNumber || target?.weaponSerialNumber,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) {
        await this.refreshFromServer();
        return { success: false, error: data.error || 'Erro ao editar solicitação de cautela.' };
      }

      // Aplica também no estado local caso o refresh seja assíncrono/offline
      if (target) {
        const oldWId = target.weaponId;
        if (updates.weaponId && updates.weaponId !== oldWId) {
          const oldW = (this.state.weapons || []).find(w => w.id === oldWId);
          if (oldW) {
            oldW.status = 'No Cofre';
            oldW.vaultSpaceId = target.vaultSpaceId || oldW.previousVaultSpaceId || oldW.vaultSpaceId;
            delete (oldW as any).locationNote;
          }
          const newW = (this.state.weapons || []).find(w => w.id === updates.weaponId);
          if (newW) {
            newW.status = 'Cautela Pendente';
            target.vaultSpaceId = newW.vaultSpaceId;
          }
        }
        target.weaponId = updates.weaponId;
        target.weaponSerialNumber = updates.weaponSerialNumber;
        target.weaponModel = updates.weaponModel;
        if (updates.weaponType !== undefined) target.weaponType = updates.weaponType;
        if (updates.weaponCaliber !== undefined) target.weaponCaliber = updates.weaponCaliber;
        if (updates.magazineQuantity !== undefined) target.magazineQuantity = updates.magazineQuantity;
        target.reason = updates.reason || '';
        target.authorizationNotes = updates.authorizationNotes || undefined;
      }

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      if (target) {
        const st = (target.status || '').toUpperCase();
        if (st !== 'PENDENTE' && st !== 'CAUTELA PENDENTE') {
          return {
            success: false,
            error: 'Esta cautela já foi analisada pelo armeiro da unidade e não pode mais ser editada.'
          };
        }
        const oldWId = target.weaponId;
        if (updates.weaponId && updates.weaponId !== oldWId) {
          const oldW = (this.state.weapons || []).find(w => w.id === oldWId);
          if (oldW) {
            oldW.status = 'No Cofre';
            oldW.vaultSpaceId = target.vaultSpaceId || oldW.previousVaultSpaceId || oldW.vaultSpaceId;
            delete (oldW as any).locationNote;
          }
          const newW = (this.state.weapons || []).find(w => w.id === updates.weaponId);
          if (newW) {
            newW.status = 'Cautela Pendente';
            target.vaultSpaceId = newW.vaultSpaceId;
          }
        }
        target.weaponId = updates.weaponId;
        target.weaponSerialNumber = updates.weaponSerialNumber;
        target.weaponModel = updates.weaponModel;
        if (updates.weaponType !== undefined) target.weaponType = updates.weaponType;
        if (updates.weaponCaliber !== undefined) target.weaponCaliber = updates.weaponCaliber;
        if (updates.magazineQuantity !== undefined) target.magazineQuantity = updates.magazineQuantity;
        target.reason = updates.reason || '';
        target.authorizationNotes = updates.authorizationNotes || undefined;
        return { success: true };
      }
      return { success: false, error: err.message || 'Erro de comunicação ao editar cautela.' };
    }
  }

  public async updateActiveCautelaArma(
    id: string,
    updates: {
      weaponId: string;
      weaponSerialNumber: string;
      weaponModel: string;
      weaponType?: string;
      weaponCaliber?: string;
      magazineQuantity: number;
      reason: string;
      requesterId?: string;
      requesterName?: string;
      requesterMasp?: string;
      requesterCargo?: string;
      departmentId?: string;
      unitId?: string;
      withAmmo: boolean;
      ammoQuantity?: number;
      destinacao?: 'Treinamento' | 'Defesa' | 'Ensaio';
      stockId?: string;
      vaultSpaceId?: string;
      seraDevolvida?: boolean;
      caliberId?: string;
      caliberName?: string;
      fabricante?: string;
      tipoMunicao?: string;
      pesoMunicao?: string;
      loteMunicao?: string;
      anoFabricacao?: number | string;
      notes?: string;
      armorerJustification?: string;
      cautelaId?: string;
    }
  ): Promise<{ success: boolean; error?: string }> {
    const cleanId = id
      .replace(/^caut-active-/, '')
      .replace(/^caut-weapon-sync-/, '')
      .replace(/^caut-sync-/, '')
      .replace(/^caut-arma-/, '')
      .replace(/^caut-/, '');

    const target = (this.state.cautelasArmas || []).find(
      c =>
        c.id === id ||
        c.id === cleanId ||
        c.id === `caut-sync-${cleanId}` ||
        c.id === `caut-active-${cleanId}` ||
        (updates.cautelaId && c.id === updates.cautelaId)
    );

    if (target) {
      const refIso = target.authorizedAt || target.createdAt || target.requestDate;
      const authTimeMs = refIso ? new Date(refIso).getTime() : NaN;
      if (!Number.isFinite(authTimeMs) || Date.now() - authTimeMs > 15 * 60 * 1000) {
        return {
          success: false,
          error: 'O prazo máximo de 15 minutos após a autorização expirou. Esta cautela não pode mais ser alterada.'
        };
      }
    }

    try {
      const actualId = target?.id || id;
      const res = await fetch(`/api/cautelas-armas/${encodeURIComponent(actualId)}/editar-ativa`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...updates,
          cautelaId: target?.id || updates.cautelaId || id,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) {
        await this.refreshFromServer();
        return {
          success: false,
          error: data.error || 'Erro ao editar cautela ativa.'
        };
      }
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Erro de comunicação ao editar cautela ativa.'
      };
    }
  }

  public async cancelCautelaArma(
    id: string,
    extra?: { weaponId?: string; weaponSerialNumber?: string; cautelaId?: string; requesterName?: string; requesterMasp?: string }
  ): Promise<{ success: boolean; error?: string }> {
    const cleanId = id.replace(/^caut-active-/, '').replace(/^caut-weapon-sync-/, '').replace(/^caut-sync-/, '').replace(/^caut-arma-/, '').replace(/^caut-/, '');
    
    const targetIdx = (this.state.cautelasArmas || []).findIndex(c => 
      c.id === id || 
      c.id === cleanId || 
      c.id === `caut-sync-${cleanId}` ||
      c.weaponId === id || 
      c.weaponId === cleanId ||
      (extra?.weaponId && c.weaponId === extra.weaponId && c.status === 'PENDENTE')
    );

    const target = targetIdx !== -1 ? this.state.cautelasArmas[targetIdx] : undefined;

    try {
      const actualId = target?.id || id;
      const res = await fetch(`/api/cautelas-armas/${encodeURIComponent(actualId)}/cancelar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weaponId: extra?.weaponId || target?.weaponId,
          weaponSerialNumber: extra?.weaponSerialNumber || target?.weaponSerialNumber,
          cautelaId: target?.id || id,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) {
        await this.refreshFromServer();
        return { success: false, error: data.error };
      }

      // Atualização imediata no estado local após confirmação do servidor
      if (targetIdx !== -1) {
        this.state.cautelasArmas.splice(targetIdx, 1);
      }
      const weapId = target?.weaponId || extra?.weaponId || cleanId;
      const weap = (this.state.weapons || []).find(w => w.id === weapId || (target?.weaponSerialNumber && w.serialNumber === target.weaponSerialNumber));
      if (weap) {
        weap.status = 'No Cofre';
        weap.vaultSpaceId = target?.vaultSpaceId || weap.previousVaultSpaceId || weap.vaultSpaceId;
        delete (weap as any).locationNote;
      }
      if (target?.linkedAmmoCautelaId) {
        const munIdx = (this.state.cautelasMunicoes || []).findIndex(m => m.id === target?.linkedAmmoCautelaId);
        if (munIdx !== -1) {
          this.state.cautelasMunicoes.splice(munIdx, 1);
        }
      }

      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      // Fallback offline local caso ainda esteja pendente
      if (target && (target.status === 'PENDENTE' || (target.status as string) === 'Cautela Pendente')) {
        if (targetIdx !== -1) this.state.cautelasArmas.splice(targetIdx, 1);
        const weapId = target.weaponId || extra?.weaponId || cleanId;
        const weap = (this.state.weapons || []).find(w => w.id === weapId || (target.weaponSerialNumber && w.serialNumber === target.weaponSerialNumber));
        if (weap) {
          weap.status = 'No Cofre';
          weap.vaultSpaceId = target.vaultSpaceId || weap.previousVaultSpaceId || weap.vaultSpaceId;
          delete (weap as any).locationNote;
        }
        return { success: true };
      }
      return { success: false, error: err.message || 'Erro ao excluir solicitação de cautela.' };
    }
  }

  public async returnCautelaArma(
    id: string,
    returnData: any
  ): Promise<{ success: boolean; pendingReceipt?: boolean; shotsAdded?: number; newWeaponTotalShots?: number; error?: string }> {
    const cleanId = id.replace(/^caut-active-/, '').replace(/^caut-weapon-sync-/, '').replace(/^caut-sync-/, '').replace(/^caut-arma-/, '').replace(/^caut-/, '');
    const cautelasList = this.state.cautelasArmas || [];
    const target =
      cautelasList.find(
        c =>
          c.id === id ||
          c.id === cleanId ||
          (returnData?.cautelaId && c.id === returnData.cautelaId)
      ) ||
      cautelasList.find(
        c =>
          (c.status === 'DEVOLUCAO_PENDENTE' || c.status === 'AUTORIZADA') &&
          (c.weaponId === id ||
            c.weaponId === cleanId ||
            (returnData?.weaponId && c.weaponId === returnData.weaponId) ||
            (returnData?.weaponSerialNumber && c.weaponSerialNumber === returnData.weaponSerialNumber))
      );
    const weap = (this.state.weapons || []).find(w => 
      w.id === (target?.weaponId || returnData?.weaponId || cleanId) ||
      (target?.weaponSerialNumber && w.serialNumber?.trim().toUpperCase() === target.weaponSerialNumber.trim().toUpperCase()) ||
      (returnData?.weaponSerialNumber && w.serialNumber?.trim().toUpperCase() === String(returnData.weaponSerialNumber).trim().toUpperCase())
    );

    const effectiveRole = this.state.currentUser?.activeRole || this.state.currentUser?.role;
    const isPendingReceipt = Boolean(returnData?.pendingReceipt || effectiveRole === 'Policial');
    const wasAlreadyDevolvida = target?.status === 'DEVOLVIDA';

    const effectiveHadShots =
      returnData?.hadShots !== undefined
        ? Boolean(returnData.hadShots) || Number(returnData.shotsFired || 0) > 0
        : Boolean(target?.hadShots) || Number(target?.shotsFired || 0) > 0;
    const effectiveShotsFired = effectiveHadShots
      ? Math.max(0, Number(returnData?.shotsFired ?? target?.shotsFired ?? 0))
      : 0;

    const nowIso = new Date().toISOString();
    if (target) {
      target.status = isPendingReceipt ? 'DEVOLUCAO_PENDENTE' : 'DEVOLVIDA';
      if (!isPendingReceipt) {
        target.returnDate = nowIso;
        target.returnArmorerId = this.state.currentUser?.id;
        target.returnArmorerName = this.state.currentUser?.name;
        target.returnArmorerMasp = this.state.currentUser?.masp;
        const chosenWeaponVault = returnData.destinationVaultSpaceId || returnData.vaultSpaceId;
        if (chosenWeaponVault) {
          target.vaultSpaceId = chosenWeaponVault;
        }
      }
      target.hadShots = effectiveHadShots;
      target.shotsFired = effectiveShotsFired;
      target.isWorking = Boolean(returnData.isWorking);
      target.defectDescription = returnData.defectDescription || undefined;
      target.hadMalfunction = Boolean(returnData.hadMalfunction);
      target.malfunctionDescription = returnData.malfunctionDescription || undefined;
      target.returnedMagazinesCount = Number(returnData.returnedMagazinesCount ?? target.magazineQuantity ?? 1);
      if (returnData.returnedAmmoQuantity !== undefined && returnData.returnedAmmoQuantity !== null) {
        target.returnedAmmoQuantity = Number(returnData.returnedAmmoQuantity);
      }
      if (returnData.returnObservations !== undefined) {
        target.returnObservations = returnData.returnObservations;
      }
    }

    if (weap && !isPendingReceipt) {
      const destVault = returnData.destinationVaultSpaceId || returnData.vaultSpaceId || target?.vaultSpaceId || weap.previousVaultSpaceId || weap.vaultSpaceId;
      weap.vaultSpaceId = destVault;
      weap.previousVaultSpaceId = destVault;
      delete (weap as any).locationNote;
      weap.status = !returnData.isWorking ? 'Manutenção' : 'No Cofre';
      if (!wasAlreadyDevolvida && effectiveHadShots && effectiveShotsFired > 0) {
        weap.shotCount = Number(weap.shotCount || 0) + effectiveShotsFired;
      }
    }

    // Sincroniza a cautela de munições vinculada e o estoque do cofre de destino
    const linkedAmmoId = target?.linkedAmmoCautelaId || returnData?.linkedAmmoCautelaId;
    const linkedMun = (this.state.cautelasMunicoes || []).find(m =>
      (linkedAmmoId && (m.id === linkedAmmoId || m.id === `caut-mun-${String(linkedAmmoId).replace(/^caut-mun-/, '')}`)) ||
      (target?.id && (m.linkedWeaponCautelaId === target.id || (m as any).cautelaArmaId === target.id))
    );

    if (linkedMun) {
      if (isPendingReceipt) {
        if (linkedMun.seraDevolvida && returnData.returnedAmmoQuantity !== undefined && returnData.returnedAmmoQuantity !== null) {
          linkedMun.returnedQuantity = Math.max(0, Number(returnData.returnedAmmoQuantity));
        }
      } else {
        const isPassiva = Boolean(linkedMun.seraDevolvida || (returnData.forceReturnAmmoToVault && Number(returnData.returnedAmmoQuantity || 0) > 0));
        const retQty = isPassiva ? Math.max(0, Number(returnData.returnedAmmoQuantity ?? 0)) : 0;
        linkedMun.status = isPassiva ? 'DEVOLVIDA' : 'CONSUMIDA';
        linkedMun.returnedQuantity = retQty;
        linkedMun.returnedAt = nowIso;
        linkedMun.returnArmorerId = this.state.currentUser?.id;
        linkedMun.returnArmorerName = this.state.currentUser?.name;

        const ammoDestVault = returnData.ammoDestinationVaultSpaceId || linkedMun.vaultSpaceId;
        if (isPassiva && ammoDestVault) {
          linkedMun.vaultSpaceId = ammoDestVault;
        }

        if (isPassiva && retQty > 0 && ammoDestVault) {
          const norm = (s?: string) => (s || '').trim().toLowerCase();
          const matchingStock = (this.state.ammoStocks || []).find(s =>
            s.vaultSpaceId === ammoDestVault &&
            (s.caliberId === linkedMun.caliberId || norm((s as any).caliberName) === norm(linkedMun.caliberName)) &&
            (!linkedMun.loteMunicao || norm(s.loteMunicao) === norm(linkedMun.loteMunicao))
          );
          if (matchingStock) {
            matchingStock.quantity = Number(matchingStock.quantity || 0) + retQty;
          } else {
            const destVaultObj = (this.state.vaultSpaces || []).find(v => v.id === ammoDestVault);
            if (!this.state.ammoStocks) this.state.ammoStocks = [];
            this.state.ammoStocks.unshift({
              id: `stock-mun-ret-${Date.now()}`,
              caliberId: linkedMun.caliberId || linkedMun.caliberName || 'padrao',
              quantity: retQty,
              vaultSpaceId: ammoDestVault,
              departmentId: destVaultObj?.departmentId || linkedMun.departmentId || target?.departmentId,
              unitId: destVaultObj?.unitId || linkedMun.unitId || target?.unitId,
              fabricante: linkedMun.fabricante || 'CBC',
              tipoMunicao: linkedMun.tipoMunicao || 'Operacional',
              pesoMunicao: linkedMun.pesoMunicao,
              loteMunicao: linkedMun.loteMunicao || 'Devolução',
              anoFabricacao: linkedMun.anoFabricacao,
              destinacao: linkedMun.destinacao || 'Defesa',
              updatedAt: nowIso
            } as any);
          }
        }
      }
    }

    try {
      const actualId = target?.id || id;
      const res = await fetch(`/api/cautelas-armas/${encodeURIComponent(actualId)}/devolver`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...returnData,
          pendingReceipt: isPendingReceipt,
          actorRole: effectiveRole,
          weaponId: returnData?.weaponId || target?.weaponId || weap?.id,
          weaponSerialNumber: returnData?.weaponSerialNumber || target?.weaponSerialNumber || weap?.serialNumber,
          cautelaId: target?.id || id,
          requesterName: target?.requesterName || returnData?.requesterName,
          requesterMasp: target?.requesterMasp || returnData?.requesterMasp,
          returnArmorerId: isPendingReceipt ? undefined : this.state.currentUser?.id,
          returnArmorerName: isPendingReceipt ? undefined : this.state.currentUser?.name,
          returnArmorerMasp: isPendingReceipt ? undefined : this.state.currentUser?.masp,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return {
        success: true,
        pendingReceipt: Boolean(data.pendingReceipt ?? isPendingReceipt),
        shotsAdded: typeof data.shotsAdded === 'number' ? data.shotsAdded : (!isPendingReceipt ? effectiveShotsFired : 0),
        newWeaponTotalShots: typeof data.newWeaponTotalShots === 'number' ? data.newWeaponTotalShots : weap?.shotCount
      };
    } catch (err: any) {
      return {
        success: true,
        pendingReceipt: isPendingReceipt,
        shotsAdded: !isPendingReceipt ? effectiveShotsFired : 0,
        newWeaponTotalShots: weap?.shotCount
      };
    }
  }

  // =========================================================
  // CAUTELA DE MUNIÇÕES
  // =========================================================
  public getCautelasMunicoes(): CautelaMunicao[] {
    return (this.state.cautelasMunicoes || []).filter(c => Number(c.quantity || 0) > 0);
  }

  public async requestCautelaMunicao(payload: any): Promise<{
    success: boolean;
    error?: string;
    id?: string;
    totalQuantity?: number;
    previousQuantity?: number;
    addedQuantity?: number;
    wasSupplemented?: boolean;
  }> {
    try {
      const res = await fetch('/api/cautelas-municoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return {
        success: true,
        id: data.id,
        totalQuantity: data.totalQuantity,
        previousQuantity: data.previousQuantity,
        addedQuantity: data.addedQuantity,
        wasSupplemented: Boolean(data.wasSupplemented)
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async authorizeCautelaMunicao(
    id: string, 
    options?: string | { vaultSpaceId?: string; stockId?: string; seraDevolvida?: boolean; notes?: string; linkedWeaponCautelaId?: string }
  ): Promise<{
    success: boolean;
    error?: string;
    id?: string;
    totalQuantity?: number;
    previousQuantity?: number;
    addedQuantity?: number;
    wasSupplemented?: boolean;
  }> {
    const opts = typeof options === 'string' ? { vaultSpaceId: options } : (options || {});
    const target = (this.state.cautelasMunicoes || []).find(c => c.id === id);
    const linkedWeaponId = opts.linkedWeaponCautelaId || target?.linkedWeaponCautelaId;
    if (target) {
      target.status = 'AUTORIZADA';
      target.authorizedAt = new Date().toISOString();
      target.armorerId = this.state.currentUser?.id;
      target.armorerName = this.state.currentUser?.name;
      target.armorerMasp = this.state.currentUser?.masp;
      if (opts.seraDevolvida !== undefined) {
        target.seraDevolvida = opts.seraDevolvida;
      }
      if (linkedWeaponId) {
        const linkedWeapon = (this.state.cautelasArmas || []).find(w => w.id === linkedWeaponId);
        if (linkedWeapon && linkedWeapon.status === 'AUTORIZADA') {
          const prevActiveAmmo = (this.state.cautelasMunicoes || []).find(
            m =>
              m.id !== target.id &&
              (m.linkedWeaponCautelaId === linkedWeapon.id || (m as any).cautelaArmaId === linkedWeapon.id) &&
              m.status === 'AUTORIZADA'
          );
          const prevQty = prevActiveAmmo
            ? Number(prevActiveAmmo.quantity || 0)
            : linkedWeapon.linkedAmmoCautelaId && linkedWeapon.linkedAmmoCautelaId !== target.id
            ? Number(linkedWeapon.ammoQuantity || 0)
            : 0;
          const totalQty = prevQty > 0 ? prevQty + Number(target.quantity || 0) : Number(target.quantity || 0);
          if (prevActiveAmmo) {
            prevActiveAmmo.status = 'CONSOLIDADA';
          }
          target.quantity = totalQty;
          if (prevQty > 0) {
            target.seraDevolvida = Boolean(prevActiveAmmo?.seraDevolvida ?? linkedWeapon.ammoSeraDevolvida ?? target.seraDevolvida);
          }
          linkedWeapon.linkedAmmoCautelaId = target.id;
          linkedWeapon.ammoQuantity = totalQty;
          linkedWeapon.ammoCaliberName = target.caliberName;
          linkedWeapon.ammoFabricante = target.fabricante;
          linkedWeapon.ammoTipo = target.tipoMunicao;
          linkedWeapon.ammoPeso = target.pesoMunicao;
          linkedWeapon.ammoLote = target.loteMunicao;
          linkedWeapon.ammoDestinacao = target.destinacao;
          linkedWeapon.ammoSeraDevolvida = target.seraDevolvida;
        }
      }
    }

    try {
      const res = await fetch(`/api/cautelas-municoes/${id}/autorizar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vaultSpaceId: opts.vaultSpaceId,
          stockId: opts.stockId,
          seraDevolvida: opts.seraDevolvida,
          notes: opts.notes,
          linkedWeaponCautelaId: linkedWeaponId,
          armorerId: this.state.currentUser?.id,
          armorerName: this.state.currentUser?.name,
          armorerMasp: this.state.currentUser?.masp,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return {
        success: true,
        id: data.id || id,
        totalQuantity: data.totalQuantity,
        previousQuantity: data.previousQuantity,
        addedQuantity: data.addedQuantity,
        wasSupplemented: Boolean(data.wasSupplemented)
      };
    } catch (err: any) {
      return { success: true, id };
    }
  }

  public async rejectCautelaMunicao(id: string, notes?: string): Promise<{ success: boolean; error?: string }> {
    const target = (this.state.cautelasMunicoes || []).find(c => c.id === id);
    if (target) {
      target.status = 'RECUSADA';
      target.armorerId = this.state.currentUser?.id;
      target.armorerName = this.state.currentUser?.name;
      target.armorerMasp = this.state.currentUser?.masp;
      target.observations = notes || '';
      if (target.linkedWeaponCautelaId) {
        const linkedWeapon = (this.state.cautelasArmas || []).find(w => w.id === target.linkedWeaponCautelaId);
        if (linkedWeapon && linkedWeapon.linkedAmmoCautelaId === target.id) {
          linkedWeapon.linkedAmmoCautelaId = undefined;
          linkedWeapon.ammoQuantity = 0;
        }
      }
    }

    try {
      const res = await fetch(`/api/cautelas-municoes/${id}/recusar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes,
          armorerId: this.state.currentUser?.id,
          armorerName: this.state.currentUser?.name,
          armorerMasp: this.state.currentUser?.masp,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: true };
    }
  }

  public async returnCautelaMunicao(
    id: string,
    returnData: any
  ): Promise<{ success: boolean; error?: string; pendingReceipt?: boolean; shotsAddedToWeapon?: number }> {
    const actor = this.state.currentUser;
    const actorRole = actor ? (actor.activeRole || actor.role) : '';
    const isPendingReceipt = Boolean(returnData.pendingReceipt) || actorRole === 'Policial';

    const cleanId = id.replace(/^caut-mun-sync-/, '').replace(/^caut-mun-/, '').replace(/^caut-sync-/, '').replace(/^caut-/, '');
    const target = (this.state.cautelasMunicoes || []).find(
      c => c.id === id || c.id === cleanId || c.id === `caut-mun-${cleanId}`
    );

    if (target) {
      const returnedQty = Math.max(0, Number(returnData.returnedQuantity ?? target.returnedQuantity ?? 0));
      if (isPendingReceipt) {
        target.status = 'DEVOLUCAO_PENDENTE';
        target.returnedQuantity = returnedQty;
        const modeTag = target.linkedWeaponCautelaId
          ? (returnData.returnWithWeapon ? '[MODALIDADE_DEVOLUCAO: CONJUNTA_ARMA]' : '[MODALIDADE_DEVOLUCAO: SOMENTE_MUNICAO]')
          : '';
        const cleanObs = String(returnData.observations || '').trim();
        target.observations = [cleanObs, modeTag].filter(Boolean).join(' | ');

        if (returnData.returnWithWeapon && target.linkedWeaponCautelaId) {
          const linkedWeapon = (this.state.cautelasArmas || []).find(w => w.id === target.linkedWeaponCautelaId);
          if (linkedWeapon && linkedWeapon.status !== 'DEVOLVIDA') {
            linkedWeapon.status = 'DEVOLUCAO_PENDENTE';
            linkedWeapon.hadShots = Boolean(returnData.hadShots);
            linkedWeapon.shotsFired = Number(returnData.shotsFired || 0);
            linkedWeapon.returnedMagazinesCount = returnData.returnedMagazinesCount;
            linkedWeapon.returnedAmmoQuantity = returnedQty;
            target.linkedWeaponStatus = 'DEVOLUCAO_PENDENTE';
            target.linkedWeaponHadShots = Boolean(returnData.hadShots);
            target.linkedWeaponShotsFired = Number(returnData.shotsFired || 0);
            target.linkedWeaponReturnedMags = returnData.returnedMagazinesCount;
          }
        }
      } else {
        target.status = target.seraDevolvida || returnedQty > 0 ? 'DEVOLVIDA' : 'CONSUMIDA';
        target.returnedQuantity = returnedQty;
        target.returnedAt = new Date().toISOString();
        target.returnArmorerId = actor?.id;
        target.returnArmorerName = actor?.name;
        const destAmmoVault = returnData.ammoDestinationVaultSpaceId || returnData.destinationVaultSpaceId;
        if (destAmmoVault) {
          target.vaultSpaceId = destAmmoVault;
        }
        if (returnedQty > 0) {
          const destVault = destAmmoVault || target.vaultSpaceId;
          const matchingStock = (this.state.ammoStocks || []).find(
            s =>
              (s.caliberId === target.caliberId || (s as any).caliberName === target.caliberName) &&
              (destVault ? s.vaultSpaceId === destVault : true)
          );
          if (matchingStock) {
            matchingStock.quantity += returnedQty;
          }
        }
        if (returnData.returnWithWeapon && target.linkedWeaponCautelaId) {
          const linkedWeapon = (this.state.cautelasArmas || []).find(w => w.id === target.linkedWeaponCautelaId);
          const wasAlreadyDev = linkedWeapon?.status === 'DEVOLVIDA';
          if (linkedWeapon) {
            linkedWeapon.status = 'DEVOLVIDA';
            linkedWeapon.returnDate = new Date().toISOString();
            linkedWeapon.returnArmorerId = actor?.id;
            linkedWeapon.returnArmorerName = actor?.name;
            linkedWeapon.hadShots = Boolean(returnData.hadShots);
            linkedWeapon.shotsFired = Number(returnData.shotsFired || 0);
            target.linkedWeaponStatus = 'DEVOLVIDA';
          }
          const weap = (this.state.weapons || []).find(
            w => w.id === target.weaponId || (target.linkedWeaponSerialNumber && w.serialNumber === target.linkedWeaponSerialNumber)
          );
          if (weap) {
            weap.status = returnData.isWorking === false ? 'Manutenção' : 'No Cofre';
            if (returnData.weaponDestinationVaultSpaceId) {
              weap.vaultSpaceId = returnData.weaponDestinationVaultSpaceId;
            }
            if (!wasAlreadyDev && returnData.hadShots && Number(returnData.shotsFired || 0) > 0) {
              weap.shotCount = Number(weap.shotCount || 0) + Number(returnData.shotsFired || 0);
            }
          }
        } else if (target.linkedWeaponCautelaId) {
          // Devolução isolada somente das munições: limpa vínculo ativo da arma para permitir nova cautela de munição posteriormente
          const linkedWeapon = (this.state.cautelasArmas || []).find(w => w.id === target.linkedWeaponCautelaId);
          if (linkedWeapon && linkedWeapon.status === 'AUTORIZADA') {
            linkedWeapon.linkedAmmoCautelaId = undefined;
            linkedWeapon.ammoQuantity = 0;
            linkedWeapon.ammoFabricante = undefined;
            linkedWeapon.ammoTipo = undefined;
            linkedWeapon.ammoPeso = undefined;
            linkedWeapon.ammoLote = undefined;
            linkedWeapon.ammoDestinacao = undefined;
            linkedWeapon.ammoCaliberName = undefined;
            linkedWeapon.ammoSeraDevolvida = undefined;
          }
        }
      }
    }

    try {
      const res = await fetch(`/api/cautelas-municoes/${id}/devolver`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...returnData,
          pendingReceipt: isPendingReceipt,
          cautelaId: target?.id || id,
          returnArmorerId: actor?.id,
          returnArmorerName: actor?.name,
          returnArmorerMasp: actor?.masp,
          actor
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await this.refreshFromServer();
      return {
        success: true,
        pendingReceipt: Boolean(data.pendingReceipt ?? isPendingReceipt),
        shotsAddedToWeapon: data.shotsAddedToWeapon
      };
    } catch (err: any) {
      return { success: true, pendingReceipt: isPendingReceipt };
    }
  }

  // =========================================================
  // MÓDULO RELATÓRIOS — ÍNDICES DE DESEMPENHO (FÍSICO E TÁTICO)
  // =========================================================

  public async getDesempenhoMarcadores(params?: {
    categoria?: CategoriaDesempenho;
    includeInactive?: boolean;
  }): Promise<{ success: boolean; marcadores: DesempenhoMarcador[]; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      if (params?.categoria) qs.set('categoria', params.categoria);
      if (params?.includeInactive) qs.set('includeInactive', '1');
      const res = await fetch(`/api/desempenho/marcadores?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) return { success: false, marcadores: [], error: data.error };
      return { success: true, marcadores: Array.isArray(data.marcadores) ? data.marcadores : [] };
    } catch (err: any) {
      return { success: false, marcadores: [], error: err.message };
    }
  }

  public async createDesempenhoMarcador(
    payload: Partial<DesempenhoMarcador>
  ): Promise<{ success: boolean; marcador?: DesempenhoMarcador; error?: string }> {
    try {
      const res = await fetch('/api/desempenho/marcadores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, marcador: data.marcador };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateDesempenhoMarcador(
    id: string,
    payload: Partial<DesempenhoMarcador>
  ): Promise<{ success: boolean; marcador?: DesempenhoMarcador; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/marcadores/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, marcador: data.marcador };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteDesempenhoMarcador(id: string): Promise<{ success: boolean; archived?: boolean; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      const res = await fetch(`/api/desempenho/marcadores/${encodeURIComponent(id)}?${qs.toString()}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, archived: Boolean(data.archived) };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getDesempenhoAtividades(): Promise<{ success: boolean; atividades: DesempenhoAtividade[]; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      const res = await fetch(`/api/desempenho/atividades?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) return { success: false, atividades: [], error: data.error };
      return { success: true, atividades: Array.isArray(data.atividades) ? data.atividades : [] };
    } catch (err: any) {
      return { success: false, atividades: [], error: err.message };
    }
  }

  public async createDesempenhoAtividade(
    payload: {
      categoria: CategoriaDesempenho;
      nome: string;
      dataAtividade: string;
      horaAtividade: string;
      descricao: string;
      marcadoresIds: string[];
      departmentId?: string;
      unitId?: string;
    }
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/desempenho/atividades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateDesempenhoAtividade(
    id: string,
    payload: {
      categoria: CategoriaDesempenho;
      nome: string;
      dataAtividade: string;
      horaAtividade: string;
      descricao: string;
      marcadoresIds: string[];
    }
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/atividades/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteDesempenhoAtividade(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      const res = await fetch(`/api/desempenho/atividades/${encodeURIComponent(id)}?${qs.toString()}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getDesempenhoGrupos(status?: 'ABERTO' | 'ENCERRADO'): Promise<{
    success: boolean;
    grupos: DesempenhoGrupo[];
    error?: string;
  }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      if (status) qs.set('status', status);
      const res = await fetch(`/api/desempenho/grupos?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) return { success: false, grupos: [], error: data.error };
      return { success: true, grupos: Array.isArray(data.grupos) ? data.grupos : [] };
    } catch (err: any) {
      return { success: false, grupos: [], error: err.message };
    }
  }

  public async createDesempenhoGrupo(payload: {
    atividadeId: string;
    nomeGrupo?: string;
    modoLancamento: 'INDIVIDUAL' | 'COLETIVO';
    dataPrevista: string;
    horaPrevista: string;
    trimestre?: 1 | 2 | 3 | 4;
    participantesIds: string[];
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch('/api/desempenho/grupos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateDesempenhoGrupo(
    grupoId: string,
    payload: {
      atividadeId: string;
      nomeGrupo?: string;
      modoLancamento: 'INDIVIDUAL' | 'COLETIVO';
      dataPrevista: string;
      horaPrevista: string;
      trimestre?: 1 | 2 | 3 | 4;
      participantesIds: string[];
    }
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/grupos/${encodeURIComponent(grupoId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, id: data.id };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async updateDesempenhoGrupoTrimestre(
    grupoId: string,
    trimestre: 1 | 2 | 3 | 4
  ): Promise<{ success: boolean; trimestre?: 1 | 2 | 3 | 4; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/grupos/${encodeURIComponent(grupoId)}/trimestre`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trimestre, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, trimestre: data.trimestre };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async saveDesempenhoGrupoResultados(
    grupoId: string,
    resultados: Array<{
      usuarioId: string;
      marcadorId: string;
      valorMarca?: number | null;
      tempoSegundos?: number | null;
      notaObtida: number;
      resultadoApto?: 'APTO' | 'INAPTO' | null;
      ausente?: boolean;
      ausenciaInformada?: boolean | null;
      tirosEfetuados?: number | null;
      acertosTiros?: number | null;
      observacoes?: string | null;
    }>
  ): Promise<{ success: boolean; savedCount?: number; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/grupos/${encodeURIComponent(grupoId)}/resultados`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultados, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true, savedCount: data.savedCount };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async analyzeTafPdfWithAi(
    grupoId: string,
    pdfBase64: string
  ): Promise<{
    success: boolean;
    mode?: 'AI';
    modelUsed?: string;
    pagesDetected?: number;
    records?: Array<{
      policialNome: string;
      masp: string;
      pagina: number;
      bateriaOuUnidade?: string;
      resultados: Array<{
        exercicio: string;
        valorBruto: string;
        tipoValor: 'NUMERICO' | 'TEMPO' | 'APTO_INAPTO' | 'ILEGIVEL' | 'VAZIO';
        colunaOrigem: string;
        origemPontuacaoOuReferencia: boolean;
        observacao?: string;
      }>;
    }>;
    error?: string;
  }> {
    try {
      const res = await fetch(
        `/api/desempenho/grupos/${encodeURIComponent(grupoId)}/analisar-pdf-ia`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pdfBase64, actor: this.state.currentUser })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao analisar PDF por IA.' };
      return {
        success: true,
        mode: 'AI',
        modelUsed: data.modelUsed,
        pagesDetected: data.pagesDetected,
        records: Array.isArray(data.records) ? data.records : []
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de rede ao analisar PDF por IA.' };
    }
  }

  public async encerrarDesempenhoGrupo(grupoId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/grupos/${encodeURIComponent(grupoId)}/encerrar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async reabrirDesempenhoGrupo(grupoId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/desempenho/grupos/${encodeURIComponent(grupoId)}/reabrir`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteDesempenhoGrupo(grupoId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      const res = await fetch(`/api/desempenho/grupos/${encodeURIComponent(grupoId)}?${qs.toString()}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async getDesempenhoResultados(params?: {
    usuarioId?: string;
    categoria?: CategoriaDesempenho;
    marcadorId?: string;
    ano?: string;
    unitId?: string;
  }): Promise<{ success: boolean; resultados: DesempenhoResultado[]; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (this.state.currentUser?.id) qs.set('actorId', this.state.currentUser.id);
      if (params?.usuarioId) qs.set('usuarioId', params.usuarioId);
      if (params?.categoria) qs.set('categoria', params.categoria);
      if (params?.marcadorId) qs.set('marcadorId', params.marcadorId);
      if (params?.ano) qs.set('ano', params.ano);
      if (params?.unitId) qs.set('unitId', params.unitId);
      const res = await fetch(`/api/desempenho/resultados?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) return { success: false, resultados: [], error: data.error };
      return { success: true, resultados: Array.isArray(data.resultados) ? data.resultados : [] };
    } catch (err: any) {
      return { success: false, resultados: [], error: err.message };
    }
  }

  // --- GESTÃO DE CURSOS (MEAF - CAIXAS E REMESSAS COM DUPLA ASSINATURA) ---
  public getGestaoCursosCaixas(): GestaoCursosCaixa[] {
    return this.state.gestaoCursosCaixas || [];
  }

  public getGestaoCursosRemessas(): GestaoCursosRemessa[] {
    return this.state.gestaoCursosRemessas || [];
  }

  public async saveGestaoCursosCaixa(payload: {
    id?: string;
    nome: string;
    tipoCaixa: 'ARMAS' | 'MATERIAIS';
    tipoCurso: 'Formação' | 'Ensino Continuado';
    descricao?: string;
    weaponIds?: string[];
    materialItems?: Array<{ materialId: string; quantidade: number }>;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    try {
      const isEdit = Boolean(payload.id);
      const url = isEdit
        ? `/api/gestao-cursos/caixas/${encodeURIComponent(payload.id!)}`
        : '/api/gestao-cursos/caixas';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar caixa.' };
      await this.refreshFromServer();
      return { success: true, id: data.id || payload.id };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar caixa.' };
    }
  }

  public async deleteGestaoCursosCaixa(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/caixas/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir caixa.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao excluir caixa.' };
    }
  }

  public async createGestaoCursosRemessa(payload: {
    tipoCurso: 'Formação' | 'Ensino Continuado';
    cursoId?: string;
    cursoNome?: string;
    turmaId?: string;
    turmaCodigo: string;
    quantidadeAlunos: number;
    planoAulaId?: string;
    planoAulaNome?: string;
    numeroAula: number;
    tituloAula?: string;
    classificacaoAula?: string;
    professorUserId: string;
    professoresEquipeNomes?: string;
    dataAula?: string;
    horarioInicio?: string;
    horarioFim?: string;
    salaAula?: string;
    caixaIds: string[];
    municoes: Array<{
      estoqueMunicaoId: string;
      quantidadeEnviada: number;
      quantidadePrevista?: number;
      margem10Pct?: number;
      qtdArredondada?: number;
      margemExtraMeaf?: number;
    }>;
    observacoes?: string;
    remetentePassword: string;
  }): Promise<{ success: boolean; id?: string; protocolo?: string; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/remessas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao criar remessa.' };
      await this.refreshFromServer();
      return { success: true, id: data.id, protocolo: data.protocolo };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao criar remessa.' };
    }
  }

  public async assinarProfessorGestaoCursosRemessa(
    remessaId: string,
    payload: {
      professorMasp?: string;
      professorPassword: string;
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/assinar-professor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao assinar recebimento.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao assinar recebimento.' };
    }
  }

  public getGestaoCursosPanes(): GestaoCursosPaneArma[] {
    return this.state.gestaoCursosPanes || [];
  }

  public async emitirLoteAulasDoDiaMeaf(payload: {
    dataAula: string;
    remetentePassword: string;
    remessaArmasMateriais?: {
      cursoId?: string;
      cursoNome?: string;
      turmaId?: string;
      turmaCodigo: string;
      quantidadeAlunos: number;
      planoAulaId?: string;
      planoAulaNome?: string;
      numeroAula: number;
      tituloAula?: string;
      classificacaoAula?: string;
      horarioInicio?: string;
      horarioFim?: string;
      salaAula?: string;
      siglaDisciplina?: string;
      professorUserId: string;
      professoresEquipeNomes?: string;
      caixaIds: string[];
      observacoes?: string;
    } | null;
    remessasArmasMateriais?: Array<{
      cursoId?: string;
      cursoNome?: string;
      turmaId?: string;
      turmaCodigo: string;
      quantidadeAlunos: number;
      planoAulaId?: string;
      planoAulaNome?: string;
      numeroAula: number;
      tituloAula?: string;
      classificacaoAula?: string;
      horarioInicio?: string;
      horarioFim?: string;
      salaAula?: string;
      siglaDisciplina?: string;
      professorUserId: string;
      professoresEquipeNomes?: string;
      caixaIds: string[];
      observacoes?: string;
    }>;
    remessasMunicoes: Array<{
      cursoId?: string;
      cursoNome?: string;
      turmaId?: string;
      turmaCodigo: string;
      quantidadeAlunos: number;
      planoAulaId?: string;
      planoAulaNome?: string;
      numeroAula: number;
      tituloAula?: string;
      classificacaoAula?: string;
      horarioInicio?: string;
      horarioFim?: string;
      salaAula?: string;
      siglaDisciplina?: string;
      professorUserId: string;
      professoresEquipeNomes?: string;
      municoes: Array<{
        estoqueMunicaoId: string;
        quantidadeEnviada: number;
        quantidadePrevista?: number;
        margem10Pct?: number;
        qtdArredondada?: number;
        margemExtraMeaf?: number;
      }>;
      observacoes?: string;
    }>;
  }): Promise<{ success: boolean; remessaIds?: string[]; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/aulas-do-dia/emitir-lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao emitir recibos das aulas do dia.' };
      await this.refreshFromServer();
      return { success: true, remessaIds: data.remessaIds || [] };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao emitir recibos das aulas do dia.' };
    }
  }

  public async iniciarAulaRemessa(
    remessaId: string,
    payload: {
      professoresConfirmados: string;
      siblingRemessaIds?: string[];
      professorPassword?: string;
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/iniciar-aula`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao iniciar aula.' };
      await this.refreshDomains(['gestao-cursos']);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao iniciar aula.' };
    }
  }

  public async registrarPaneArmaRemessa(
    remessaId: string,
    payload: {
      numeroSerie: string;
      defeitoTipo: GestaoCursosDefeitoTipo;
      defeitoDescricao?: string;
      tirosNaAula: number;
    }
  ): Promise<{
    success: boolean;
    paneId?: string;
    caixaNome?: string;
    tirosAcumuladosTotal?: number;
    fraseRecibo?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/registrar-pane`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar pane.' };
      await this.refreshFromServer();
      return {
        success: true,
        paneId: data.paneId,
        caixaNome: data.caixaNome,
        tirosAcumuladosTotal: data.tirosAcumuladosTotal,
        fraseRecibo: data.fraseRecibo
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao registrar pane.' };
    }
  }

  public async fecharAulaRemessa(
    remessaId: string,
    payload: {
      professorPassword: string;
      tirosNaAulaPorArma: number;
      weaponRemessaId?: string;
      ammoRemessaIds?: string[];
      destinoArmas: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'NENHUM';
      localEntregaArmas?: 'COFRE_ESTANDE' | 'EM_MAOS';
      proximoProfessorArmasId?: string;
      proximaAulaInfo?: {
        numeroAula?: number;
        tituloAula?: string;
        dataAula?: string;
        horarioInicio?: string;
        horarioFim?: string;
        salaAula?: string;
        turmaCodigo?: string;
        professoresEquipeNomes?: string;
      };
      meafReceiverUserId?: string;
      sobrasMunicoes?: Array<{
        remessaMunicaoId: string;
        quantidadeUtilizada: number;
        quantidadeSobra: number;
        destino?: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF';
        proximoProfessorId?: string;
      }>;
      destinoSobra: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'SEM_SOBRA';
      proximoProfessorSobraId?: string;
      observacoesDevolucao?: string;
      isUltimaAulaDoDia?: boolean;
      panesNoEncerramento?: Array<{
        numeroSerie: string;
        defeitoTipo: GestaoCursosDefeitoTipo;
        defeitoDescricao?: string;
        tirosNaAula: number;
      }>;
    }
  ): Promise<{
    success: boolean;
    generatedRemessaIds?: string[];
    paneRemessaId?: string | null;
    pendingMeafReceipt?: boolean;
    pendingNextProfReceipt?: boolean;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/fechar-aula`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao fechar aula.' };
      await this.refreshDomains(['gestao-cursos']);
      return {
        success: true,
        generatedRemessaIds: data.generatedRemessaIds || [],
        paneRemessaId: data.paneRemessaId || null,
        pendingMeafReceipt: Boolean(data.pendingMeafReceipt),
        pendingNextProfReceipt: Boolean(data.pendingNextProfReceipt)
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao fechar aula.' };
    }
  }

  public async confirmarDevolucaoMeafRemessa(
    remessaId: string,
    payload: { meafPassword: string }
  ): Promise<{ success: boolean; provisorioVaultCode?: string; error?: string }> {
    try {
      const res = await fetch(
        `/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/confirmar-devolucao-meaf`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            actor: this.state.currentUser
          })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao confirmar recebimento MEAF.' };
      await this.refreshFromServer();
      return {
        success: true,
        provisorioVaultCode: data.provisorioVaultCode
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao confirmar recebimento MEAF.' };
    }
  }

  public async assumirMaterialEIniciarAula(payload: {
    password: string;
    pendingRemessaIds?: string[];
    claimFromRemessaIds?: string[];
    aulaInfo?: {
      tipoCurso?: string;
      cursoId?: string;
      cursoNome?: string;
      turmaId?: string;
      turmaCodigo: string;
      siglaDisciplina?: string;
      numeroAula: number;
      tituloAula?: string;
      classificacaoAula?: string;
      dataAula: string;
      horarioInicio?: string;
      horarioFim?: string;
      salaAula?: string;
      professoresEquipeNomes?: string;
      localEntrega?: 'SETOR_MEAF' | 'COFRE_ESTANDE' | 'EM_MAOS';
      quantidadeAlunos?: number;
      planoAulaId?: string;
      planoAulaNome?: string;
    };
  }): Promise<{
    success: boolean;
    signedRemessaIds?: string[];
    createdClaimRemessaIds?: string[];
    error?: string;
  }> {
    try {
      const res = await fetch('/api/gestao-cursos/remessas/assumir-aula-anterior', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao assinar recebimento dos materiais.' };
      await this.refreshDomains(['gestao-cursos']);
      return {
        success: true,
        signedRemessaIds: data.signedRemessaIds || [],
        createdClaimRemessaIds: data.createdClaimRemessaIds || []
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao assinar recebimento dos materiais.' };
    }
  }

  public async regularizarReciboPendenteRemessa(
    remessaId: string,
    payload: { password: string; observacoes?: string }
  ): Promise<{ success: boolean; status?: string; error?: string }> {
    try {
      const res = await fetch(
        `/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/regularizar-recibo-pendente`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            actor: this.state.currentUser
          })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao regularizar recibo pendente.' };
      await this.refreshDomains(['gestao-cursos']);
      return { success: true, status: data.status };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao regularizar recibo pendente.' };
    }
  }

  public async acaoSetorMeafRemessa(
    remessaId: string,
    payload: {
      meafPassword: string;
      acao: 'RECEBER' | 'DEVOLVER' | 'TRANSFERIR';
      tirosAulaAtual?: number;
      sobrasMunicoes?: Array<{ remessaMunicaoId: string; quantidadeSobra: number }>;
      observacoes?: string;
      destinoProfessorUserId?: string;
      destinoTurmaCodigo?: string;
      destinoNumeroAula?: number;
      destinoDataAula?: string;
      destinoHorarioInicio?: string;
      destinoHorarioFim?: string;
      destinoSalaAula?: string;
      destinoLocalEntrega?: 'SETOR_MEAF' | 'COFRE_ESTANDE' | 'EM_MAOS';
      destinoProfessoresEquipeNomes?: string;
    }
  ): Promise<{
    success: boolean;
    acao?: string;
    newRemessaId?: string;
    provisorioVaultCode?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(
        `/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/acao-setor-meaf`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            actor: this.state.currentUser
          })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao executar ação direta do setor MEAF.' };
      await this.refreshFromServer();
      return {
        success: true,
        acao: data.acao,
        newRemessaId: data.newRemessaId,
        provisorioVaultCode: data.provisorioVaultCode
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao executar ação direta do setor MEAF.' };
    }
  }

  public async realocarMunicaoProvisorioCftp(payload: {
    estoqueOrigemId: string;
    cofreDestinoId: string;
    quantidade: number;
  }): Promise<{ success: boolean; destinoCodigo?: string; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/provisorio-cftp/realocar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao realocar munição.' };
      await this.refreshFromServer();
      return { success: true, destinoCodigo: data.destinoCodigo };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao realocar munição.' };
    }
  }

  public async receberManutencaoPaneMeaf(
    paneId: string,
    payload: {
      manutencaoDescricao: string;
      cofreDestinoId?: string;
      meafPassword: string;
    }
  ): Promise<{
    success: boolean;
    manutencaoId?: string;
    tirosAdicionados?: number;
    totalShotsAfter?: number;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/gestao-cursos/panes/${encodeURIComponent(paneId)}/receber-manutencao`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao concluir manutenção da arma.' };
      await this.refreshFromServer();
      return {
        success: true,
        manutencaoId: data.manutencaoId,
        tirosAdicionados: data.tirosAdicionados,
        totalShotsAfter: data.totalShotsAfter
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao concluir manutenção da arma.' };
    }
  }

  public async cancelarGestaoCursosRemessa(remessaId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao cancelar remessa.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao cancelar remessa.' };
    }
  }

  public async deleteGestaoCursosRemessa(remessaId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/remessas/${encodeURIComponent(remessaId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir movimentação.' };
      await this.refreshFromServer();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao excluir movimentação.' };
    }
  }

  // ---- Sessões Compartilhadas de Aula (Chamada + Notas de Prova) ----

  public getGestaoCursosAulasSessoes(): GestaoCursosAulaSessao[] {
    return this.state.gestaoCursosAulasSessoes || [];
  }

  private upsertLocalAulaSessao(sessao?: GestaoCursosAulaSessao | null) {
    if (!sessao || !sessao.id) return;
    const list = [...(this.state.gestaoCursosAulasSessoes || [])];
    const idx = list.findIndex((s) => s.id === sessao.id || s.aulaChave === sessao.aulaChave);
    if (idx >= 0) {
      list[idx] = sessao;
    } else {
      list.unshift(sessao);
    }
    this.state.gestaoCursosAulasSessoes = list;
    this.notifyListeners();
  }

  public async abrirAulaSessao(payload: {
    aulaChave: string;
    cursoId?: string;
    cursoNome?: string;
    turmaId?: string;
    turmaCodigo: string;
    siglaDisciplina?: string;
    numeroAula: number;
    dataAula: string;
    horarioInicio?: string;
    horarioFim?: string;
    salaAula?: string;
    avaliacaoTipo?: LessonExamType;
    notaMaxima?: number | null;
    notaMinima?: number | null;
    provaTirosConfig?: LessonExamShotSpec[] | null;
    descricaoMapa?: string;
    tituloMapa?: string;
    professoresConfirmados?: string;
    professoresPrevistos?: string[];
    slotId?: string;
    cursoModulo?: string;
    cursoAno?: number;
    requisitosPrevistos?: {
      requiresWeapon?: boolean;
      weaponSummaryLabel?: string;
      weaponSpecs?: Array<{
        type?: string;
        manufacturer?: string;
        model?: string;
        caliber?: string;
        label?: string;
      }>;
      expectedCalibers?: string[];
      requiresAdditionalMagazines?: boolean;
      requiredMagazinesCount?: number;
      requiresAmmo?: boolean;
      municaoPrevista?: number;
    };
  }): Promise<{
    success: boolean;
    sessao?: GestaoCursosAulaSessao;
    createdNew?: boolean;
    code?: string;
    pendingRemessaIds?: string[];
    error?: string;
  }> {
    try {
      const res = await fetch('/api/gestao-cursos/aulas-sessoes/abrir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          code: data.code,
          pendingRemessaIds: data.pendingRemessaIds,
          error: data.error || 'Erro ao abrir aula.'
        };
      }
      if (data.sessao) this.upsertLocalAulaSessao(data.sessao);
      return { success: true, sessao: data.sessao, createdNew: Boolean(data.createdNew) };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao abrir aula.' };
    }
  }

  public async atualizarAlunosAulaSessao(
    sessaoId: string,
    updates: Array<{
      alunoId: string;
      expectedVersao?: number;
      presente?: boolean;
      justificativaFalta?: string | null;
      notaProva?: number | null;
      tirosLancados?: Array<{
        numeroTiro: number;
        notaInformada: number | null;
        tempoStatus: LessonExamTimeRule;
      }>;
      observacao?: string | null;
    }>
  ): Promise<{ success: boolean; conflict?: boolean; sessao?: GestaoCursosAulaSessao; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/aulas-sessoes/${encodeURIComponent(sessaoId)}/alunos`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-skip-preloader': 'true'
        },
        body: JSON.stringify({
          actor: this.state.currentUser,
          updates
        })
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.sessao) this.upsertLocalAulaSessao(data.sessao);
        return {
          success: false,
          conflict: Boolean(data.conflict),
          sessao: data.sessao,
          error: data.error || 'Erro ao atualizar alunos da aula.'
        };
      }
      if (data.sessao) this.upsertLocalAulaSessao(data.sessao);
      return { success: true, sessao: data.sessao };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao atualizar alunos da aula.' };
    }
  }

  public async sincronizarRecuperacaoAulaSessao(
    sessaoId: string
  ): Promise<{ success: boolean; hasPriorExam?: boolean; eligibleCount?: number; sessao?: GestaoCursosAulaSessao; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/aulas-sessoes/${encodeURIComponent(sessaoId)}/sincronizar-recuperacao`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao sincronizar alunos em recuperação.' };
      if (data.sessao) this.upsertLocalAulaSessao(data.sessao);
      return {
        success: true,
        hasPriorExam: Boolean(data.hasPriorExam),
        eligibleCount: Number(data.eligibleCount || 0),
        sessao: data.sessao
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao sincronizar alunos em recuperação.' };
    }
  }

  public async encerrarAulaSessao(
    sessaoId: string
  ): Promise<{
    success: boolean;
    sessao?: GestaoCursosAulaSessao;
    code?: string;
    unreturnedRemessaIds?: string[];
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/gestao-cursos/aulas-sessoes/${encodeURIComponent(sessaoId)}/encerrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          code: data.code,
          unreturnedRemessaIds: data.unreturnedRemessaIds,
          error: data.error || 'Erro ao encerrar aula.'
        };
      }
      if (data.sessao) this.upsertLocalAulaSessao(data.sessao);
      return { success: true, sessao: data.sessao };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao encerrar aula.' };
    }
  }

  public async atualizarProfessoresAulaSessao(
    sessaoId: string,
    professoresConfirmados: string[],
    novoProfessorUserId?: string,
    options?: { substituidoNome?: string; professoresPrevistos?: string[] }
  ): Promise<{ success: boolean; sessao?: GestaoCursosAulaSessao; error?: string }> {
    try {
      const res = await fetch(
        `/api/gestao-cursos/aulas-sessoes/${encodeURIComponent(sessaoId)}/professores`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
          body: JSON.stringify({
            actor: this.state.currentUser,
            professoresConfirmados,
            novoProfessorUserId: novoProfessorUserId || undefined,
            substituidoNome: options?.substituidoNome || undefined,
            professoresPrevistos: options?.professoresPrevistos || undefined
          })
        }
      );
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar professores presentes.' };
      if (data.sessao) this.upsertLocalAulaSessao(data.sessao);
      // Atualiza lista de permutas/trocas em segundo plano
      this.refreshDomains(['gestao-cursos']).catch(() => {});
      return { success: true, sessao: data.sessao };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao atualizar professores presentes.' };
    }
  }

  // ---- Permutas e Trocas de Professores de Aula ----

  public getGestaoCursosPermutas(): GestaoCursosPermuta[] {
    return this.state.gestaoCursosPermutas || [];
  }

  private upsertLocalPermuta(permuta?: GestaoCursosPermuta | null) {
    if (!permuta || !permuta.id) return;
    const list = [...(this.state.gestaoCursosPermutas || [])];
    const idx = list.findIndex((p) => p.id === permuta.id);
    if (idx >= 0) {
      list[idx] = permuta;
    } else {
      list.unshift(permuta);
    }
    this.state.gestaoCursosPermutas = list;
    this.notifyListeners();
  }

  public async refreshGestaoCursosPermutas(): Promise<GestaoCursosPermuta[]> {
    try {
      const res = await fetch('/api/gestao-cursos/permutas', {
        headers: { 'x-skip-preloader': 'true' }
      });
      if (!res.ok) return this.state.gestaoCursosPermutas || [];
      const data = await res.json();
      if (Array.isArray(data)) {
        this.state.gestaoCursosPermutas = data;
        this.notifyListeners();
        return data;
      }
      return this.state.gestaoCursosPermutas || [];
    } catch {
      return this.state.gestaoCursosPermutas || [];
    }
  }

  private async parsePermutaResponseJson(res: Response): Promise<any> {
    const rawText = await res.text();
    if (!rawText) return {};
    try {
      return JSON.parse(rawText);
    } catch {
      return {
        error: `Resposta inválida do servidor (HTTP ${res.status}). Tente novamente.`
      };
    }
  }

  public async criarPermutaAula(payload: {
    password: string;
    substitutoUserId: string;
    tipoCurso?: 'FORMACAO' | 'ITINERANTE';
    departamentoId?: string;
    departamentoNome?: string;
    periodoAula?: string;
    postoSolicitante?: '01' | '02' | '03' | '04';
    modoSubstituicao01?: 'SUBSTITUIR_01' | 'PROMOVER_02';
    professor02PromovidoUserId?: string;
    professor02PromovidoNome?: string;
    postoSubstituto?: '01' | '02' | '03' | '04';
    cursoId?: string;
    cursoNome?: string;
    cursoModulo?: string;
    cursoAno?: number;
    turmaId?: string;
    turmaCodigo: string;
    siglaDisciplina?: string;
    disciplinaNome?: string;
    numeroAula: number;
    dataAula: string;
    slotId?: string;
    horarioInicio?: string;
    horarioFim?: string;
    salaAula?: string;
    aulaChave: string;
    motivo?: string;
  }): Promise<{ success: boolean; permuta?: GestaoCursosPermuta; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/permutas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await this.parsePermutaResponseJson(res);
      if (!res.ok) return { success: false, error: data.error || 'Erro ao solicitar permuta.' };
      if (data.permuta) this.upsertLocalPermuta(data.permuta);
      return { success: true, permuta: data.permuta };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao solicitar permuta.' };
    }
  }

  public async darCientePermuta(
    permutaId: string
  ): Promise<{ success: boolean; permuta?: GestaoCursosPermuta; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/permutas/${encodeURIComponent(permutaId)}/ciente`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          actor: this.state.currentUser
        })
      });
      const data = await this.parsePermutaResponseJson(res);
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar ciência da permuta.' };
      if (data.permuta) this.upsertLocalPermuta(data.permuta);
      return { success: true, permuta: data.permuta };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao registrar ciência da permuta.' };
    }
  }

  public async recusarOuDevolverPermuta(
    permutaId: string,
    payload: {
      modo: 'DEVOLVER' | 'INDEFERIR';
      motivo: string;
    }
  ): Promise<{ success: boolean; permuta?: GestaoCursosPermuta; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/permutas/${encodeURIComponent(permutaId)}/recusar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await this.parsePermutaResponseJson(res);
      if (!res.ok) return { success: false, error: data.error || 'Erro ao processar recusa da permuta.' };
      if (data.permuta) this.upsertLocalPermuta(data.permuta);
      return { success: true, permuta: data.permuta };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao processar recusa da permuta.' };
    }
  }

  public async corrigirPermuta(
    permutaId: string,
    payload: {
      password: string;
      substitutoUserId: string;
      postoSolicitante?: '01' | '02' | '03' | '04';
      modoSubstituicao01?: 'SUBSTITUIR_01' | 'PROMOVER_02';
      professor02PromovidoUserId?: string;
      professor02PromovidoNome?: string;
      postoSubstituto?: '01' | '02' | '03' | '04';
      motivo?: string;
    }
  ): Promise<{ success: boolean; permuta?: GestaoCursosPermuta; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/permutas/${encodeURIComponent(permutaId)}/corrigir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await this.parsePermutaResponseJson(res);
      if (!res.ok) return { success: false, error: data.error || 'Erro ao corrigir permuta.' };
      if (data.permuta) this.upsertLocalPermuta(data.permuta);
      return { success: true, permuta: data.permuta };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao corrigir permuta.' };
    }
  }

  public async excluirPermuta(
    permutaId: string,
    payload: {
      password: string;
      motivo?: string;
    }
  ): Promise<{ success: boolean; permuta?: GestaoCursosPermuta; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/permutas/${encodeURIComponent(permutaId)}/excluir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await this.parsePermutaResponseJson(res);
      if (!res.ok) return { success: false, error: data.error || 'Erro ao excluir permuta.' };
      if (data.permuta) this.upsertLocalPermuta(data.permuta);
      return { success: true, permuta: data.permuta };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao excluir permuta.' };
    }
  }

  public async assinarOuIndeferirPermuta(
    permutaId: string,
    payload: {
      password: string;
      acao: 'ASSINAR' | 'INDEFERIR';
      motivoIndeferimento?: string;
    }
  ): Promise<{ success: boolean; permuta?: GestaoCursosPermuta; error?: string }> {
    try {
      const res = await fetch(`/api/gestao-cursos/permutas/${encodeURIComponent(permutaId)}/assinar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          ...payload,
          actor: this.state.currentUser
        })
      });
      const data = await this.parsePermutaResponseJson(res);
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar assinatura na permuta.' };
      if (data.permuta) this.upsertLocalPermuta(data.permuta);
      return { success: true, permuta: data.permuta };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao registrar assinatura na permuta.' };
    }
  }

  public getGestaoCursosHorasAula(): GestaoCursosHoraAula[] {
    return this.state.gestaoCursosHorasAula || [];
  }

  private syncActiveFolhaHourLimits(): void {
    setActiveFolhaHourLimitsMap(
      this.state.gestaoCursosFolhaParametrosAnuais,
      this.state.gestaoCursosFolhaConfig
    );
  }

  public getGestaoCursosFolhaConfig(): GestaoCursosFolhaConfig[] {
    return this.state.gestaoCursosFolhaConfig || [];
  }

  public getGestaoCursosFolhaParametrosAnuais(): GestaoCursosFolhaParametroAnual[] {
    return this.state.gestaoCursosFolhaParametrosAnuais || [];
  }

  public getFolhaHourLimitsForYear(ano?: number | string | null): FolhaHourLimits {
    this.syncActiveFolhaHourLimits();
    return getActiveFolhaHourLimits(ano);
  }

  public async saveFolhaHourLimits(payload: {
    ano: number;
    horasAulaMes: number;
    horasAulaAno: number;
  }): Promise<{ success: boolean; parametro?: GestaoCursosFolhaParametroAnual; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/folha-limites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar limites de horas-aula.' };
      if (data.parametro) {
        const list = Array.isArray(this.state.gestaoCursosFolhaParametrosAnuais)
          ? [...this.state.gestaoCursosFolhaParametrosAnuais]
          : [];
        const idx = list.findIndex((p) => Number(p.ano) === Number(data.parametro.ano));
        if (idx >= 0) list[idx] = data.parametro;
        else list.unshift(data.parametro);
        this.state.gestaoCursosFolhaParametrosAnuais = list;
        // Sincroniza também os meses já carregados em memória para o mesmo ano
        this.state.gestaoCursosFolhaConfig = (this.state.gestaoCursosFolhaConfig || []).map((c) =>
          Number(c.ano) === Number(data.parametro.ano)
            ? {
                ...c,
                horasAulaMes: Number(data.parametro.horasAulaMes),
                horasAulaAno: Number(data.parametro.horasAulaAno)
              }
            : c
        );
        this.syncActiveFolhaHourLimits();
      }
      await this.refreshDomains(['gestao-cursos']);
      return { success: true, parametro: data.parametro };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar limites de horas-aula.' };
    }
  }

  public async saveFolhaConfig(payload: {
    id?: string;
    ano: number;
    mes: number;
    diaFechamento: number;
    dataInicio: string;
    dataFim: string;
    horasAulaMes?: number;
    horasAulaAno?: number;
  }): Promise<{ success: boolean; config?: GestaoCursosFolhaConfig; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/folha-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar fechamento da folha.' };
      if (data.config) {
        const list = Array.isArray(this.state.gestaoCursosFolhaConfig)
          ? [...this.state.gestaoCursosFolhaConfig]
          : [];
        const idx = list.findIndex(
          (c) => Number(c.ano) === Number(data.config.ano) && Number(c.mes) === Number(data.config.mes)
        );
        if (idx >= 0) list[idx] = data.config;
        else list.unshift(data.config);
        this.state.gestaoCursosFolhaConfig = list;
        this.syncActiveFolhaHourLimits();
      }
      await this.refreshDomains(['gestao-cursos']);
      return { success: true, config: data.config };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar fechamento da folha.' };
    }
  }

  public async registerHoraAula(payload: {
    id?: string;
    professorId: string;
    professorNome: string;
    professorMasp?: string;
    materia: string;
    origem: 'CFTP' | 'ITINERANTE';
    descricaoAula?: string;
    turma?: string;
    dataAula: string;
    horario?: string;
    departamento?: string;
    cursoId?: string;
    cursoNome?: string;
    horas: number;
  }): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/gestao-cursos/horas-aula', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao registrar hora-aula.' };
      await this.refreshDomains(['gestao-cursos']);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao registrar hora-aula.' };
    }
  }

  // ============================================================================
  // MÓDULO POP (PLANEJAMENTO OPERACIONAL POLICIAL)
  // ============================================================================

  public async listPops(params: {
    unitId?: string;
    departmentId?: string;
    userId?: string;
    role?: string;
    citedOnly?: boolean;
    status?: 'ABERTO' | 'ENCERRADO';
  }): Promise<{ success: boolean; data: PopOperacional[]; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (params.unitId) qs.set('unitId', params.unitId);
      if (params.departmentId) qs.set('departmentId', params.departmentId);
      if (params.userId) qs.set('userId', params.userId);
      if (params.role) qs.set('role', params.role);
      if (params.citedOnly) qs.set('citedOnly', '1');
      if (params.status) qs.set('status', params.status);
      const res = await fetch(`/api/pops?${qs.toString()}`, {
        headers: { 'x-skip-preloader': 'true' }
      });
      const data = await res.json();
      if (!res.ok) return { success: false, data: [], error: data?.error || 'Erro ao carregar POPs.' };
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (err: any) {
      return { success: false, data: [], error: err?.message || 'Erro de conexão ao carregar POPs.' };
    }
  }

  public async listMyOpenCitedPops(params: {
    userId: string;
    unitId?: string;
    departmentId?: string;
    role?: string;
  }): Promise<{ success: boolean; data: PopOperacional[]; error?: string }> {
    return this.listPops({
      userId: params.userId,
      unitId: params.unitId,
      departmentId: params.departmentId,
      role: params.role,
      citedOnly: true,
      status: 'ABERTO'
    });
  }

  public async lookupPopByCodigo(
    codigo: string,
    params: { unitId?: string; departmentId?: string; userId?: string; role?: string }
  ): Promise<{
    success: boolean;
    pop?: PopOperacional;
    viewerHasAircraft?: boolean;
    viewerHasCanil?: boolean;
    error?: string;
  }> {
    try {
      const qs = new URLSearchParams();
      if (params.unitId) qs.set('unitId', params.unitId);
      if (params.departmentId) qs.set('departmentId', params.departmentId);
      if (params.userId) qs.set('userId', params.userId);
      if (params.role) qs.set('role', params.role);
      const res = await fetch(`/api/pops/lookup/${encodeURIComponent(codigo.trim())}?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) return { success: false, error: data?.error || 'POP não encontrado.' };
      return {
        success: true,
        pop: data.pop,
        viewerHasAircraft: Boolean(data.viewerHasAircraft),
        viewerHasCanil: Boolean(data.viewerHasCanil)
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao buscar POP.' };
    }
  }

  public async savePop(
    payload: Partial<PopOperacional>,
    editingId?: string | null
  ): Promise<{ success: boolean; data?: PopOperacional; error?: string }> {
    try {
      const url = editingId ? `/api/pops/${encodeURIComponent(editingId)}` : '/api/pops';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data?.error || 'Erro ao salvar POP.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar POP.' };
    }
  }

  public async designatePopUnitTeams(
    popId: string,
    assignments: Array<{
      alvoId: string;
      equipeId: string;
      equipeUnidadeId?: string;
      equipeNome?: string;
      membros: Array<{ userId: string; name: string; masp?: string; cargo?: string }>;
      viaturas: Array<{ id: string; placa: string; descricao: string }>;
      dataSaidaUnidade?: string;
      horaSaidaUnidade?: string;
    }>,
    extra?: {
      dataSaidaUnidade?: string;
      horaSaidaUnidade?: string;
      equipesUnidade?: Array<{
        id: string;
        nome: string;
        membros: Array<{ userId: string; name: string; masp?: string; cargo?: string }>;
      }>;
      viaturas?: Array<{ id: string; placa: string; descricao: string }>;
    }
  ): Promise<{ success: boolean; data?: PopOperacional; error?: string }> {
    try {
      const res = await fetch(`/api/pops/${encodeURIComponent(popId)}/designar-equipe-unidade`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignments,
          dataSaidaUnidade: extra?.dataSaidaUnidade,
          horaSaidaUnidade: extra?.horaSaidaUnidade,
          ...(extra?.equipesUnidade ? { equipesUnidade: extra.equipesUnidade } : {}),
          ...(extra?.viaturas ? { viaturas: extra.viaturas } : {}),
          actor: this.state.currentUser
        })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao salvar designação de equipe e viatura.' };
      }
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar designação de equipe e viatura.' };
    }
  }

  public async savePopTacticalAerialPoints(
    popId: string,
    payload: {
      pontosTaticosAereo?: PopOperacional['pontosTaticosAereo'];
      aeroportosHeliportos?: PopOperacional['aeroportosHeliportos'];
      pernoiteAeronave?: PopOperacional['pernoiteAeronave'];
    }
  ): Promise<{ success: boolean; data?: PopOperacional; error?: string }> {
    try {
      const res = await fetch(`/api/pops/${encodeURIComponent(popId)}/pontos-taticos-aereo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao salvar pontos táticos aerotáticos.' };
      }
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao salvar pontos táticos aerotáticos.' };
    }
  }

  public async updateOperationBaseArrival(
    tipo: 'POLICIAL' | 'CAT' | 'CANIL',
    reportId: string,
    payload: { dataRetornoBase: string; horaRetornoBase: string }
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const endpoint =
        tipo === 'POLICIAL'
          ? `/api/relatorios-operacoes-policial/${encodeURIComponent(reportId)}/retorno-base`
          : tipo === 'CAT'
          ? `/api/relatorios-operacoes-cat/${encodeURIComponent(reportId)}/retorno-base`
          : `/api/relatorios-operacoes-canil/${encodeURIComponent(reportId)}/retorno-base`;
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao registrar chegada na base.' };
      }
      const patchFields = {
        dataRetornoBase: data.dataRetornoBase ?? payload.dataRetornoBase,
        horaRetornoBase: data.horaRetornoBase ?? payload.horaRetornoBase,
        tempoViagemIntegralMin: data.tempoViagemIntegralMin ?? null,
        horasDisponiveisOperacao: data.horasDisponiveisOperacao ?? null,
        retornoBaseAtualizadoEm: data.retornoBaseAtualizadoEm ?? new Date().toISOString(),
        retornoBaseAtualizadoPorId: this.state.currentUser?.id,
        retornoBaseAtualizadoPorNome: this.state.currentUser?.name
      };
      if (tipo === 'POLICIAL') {
        this.state.relatoriosOperacoesPolicial = (this.state.relatoriosOperacoesPolicial || []).map(r =>
          r.id === reportId ? { ...r, ...patchFields } : r
        );
      } else if (tipo === 'CAT') {
        this.state.relatoriosOperacoesCat = (this.state.relatoriosOperacoesCat || []).map(r =>
          r.id === reportId ? { ...r, ...patchFields } : r
        );
      } else {
        this.state.relatoriosOperacoesCanil = (this.state.relatoriosOperacoesCanil || []).map(r =>
          r.id === reportId ? { ...r, ...patchFields } : r
        );
      }
      this.notifyListeners();
      return { success: true, data: patchFields };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de conexão ao registrar chegada na base.' };
    }
  }

  public async getPopEncerramentoResumo(
    popId: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const user = this.state.currentUser;
      const params = new URLSearchParams();
      if (user?.id) params.set('userId', user.id);
      if (user?.unitId) params.set('unitId', user.unitId);
      if (user?.departmentId) params.set('departmentId', user.departmentId);
      const role = user?.activeRole || user?.role;
      if (role) params.set('role', role);
      const res = await fetch(`/api/pops/${encodeURIComponent(popId)}/encerramento-resumo?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao carregar consolidação de encerramento.' };
      }
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao carregar consolidação de encerramento.' };
    }
  }

  public async encerrarPop(
    popId: string,
    payload?: { sinopseEncerramento?: string; resumoEncerramento?: any }
  ): Promise<{
    success: boolean;
    data?: PopOperacional & { parentGerenciaClosed?: boolean; allSupportsClosed?: boolean };
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/pops/${encodeURIComponent(popId)}/encerrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: this.state.currentUser,
          ...(payload?.sinopseEncerramento !== undefined
            ? { sinopseEncerramento: payload.sinopseEncerramento }
            : {}),
          ...(payload?.resumoEncerramento !== undefined
            ? { resumoEncerramento: payload.resumoEncerramento }
            : {})
        })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data?.error || 'Erro ao encerrar POP.' };
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao encerrar POP.' };
    }
  }

  public async deletePop(popId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/pops/${encodeURIComponent(popId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: this.state.currentUser })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data?.error || 'Erro ao excluir POP.' };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao excluir POP.' };
    }
  }

  public async getPopConsolidado(
    popId: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const user = this.state.currentUser;
      const params = new URLSearchParams();
      if (user?.id) params.set('userId', user.id);
      if (user?.unitId) params.set('unitId', user.unitId);
      if (user?.departmentId) params.set('departmentId', user.departmentId);
      const role = user?.activeRole || user?.role;
      if (role) params.set('role', role);
      const res = await fetch(`/api/pops/${encodeURIComponent(popId)}/consolidado?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao carregar POP consolidado do departamento.' };
      }
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao carregar POP consolidado do departamento.' };
    }
  }

  public async getPopMapsQuota(): Promise<{
    success: boolean;
    anoMes?: string;
    overallStatus?: 'OK' | 'ALERTA' | 'BLOQUEADO';
    items: Array<{
      sku: string;
      label: string;
      unitLabel: string;
      anoMes: string;
      used: number;
      safeLimit: number;
      googleFreeMonthly: number;
      remaining: number;
      percentUsed: number;
      status: 'OK' | 'ALERTA' | 'BLOQUEADO';
    }>;
  }> {
    try {
      const res = await fetch('/api/pop/maps-quota', {
        headers: { 'x-skip-preloader': 'true' }
      });
      const data = await res.json();
      if (!res.ok) return { success: false, items: [] };
      return {
        success: true,
        anoMes: data.anoMes,
        overallStatus: data.overallStatus,
        items: Array.isArray(data.items) ? data.items : []
      };
    } catch {
      return { success: false, items: [] };
    }
  }

  public async searchGooglePlacesForPop(params: {
    category: 'lodging' | 'hospital' | 'veterinary' | 'airport' | 'heliport';
    cidade: string;
    uf: string;
    query?: string;
  }): Promise<{ success: boolean; places: PopHospedagem[]; error?: string; quotaBlocked?: boolean; quota?: any }> {
    try {
      const res = await fetch('/api/pop/google-places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify(params)
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          places: [],
          error: data?.error || 'Erro na busca Google Places.',
          quotaBlocked: Boolean(data?.quotaBlocked),
          quota: data?.quota
        };
      }
      return {
        success: true,
        places: Array.isArray(data.places) ? data.places : [],
        quotaBlocked: Boolean(data?.quotaBlocked),
        quota: data?.quota
      };
    } catch (err: any) {
      return { success: false, places: [], error: err?.message || 'Erro na busca Google Places.' };
    }
  }

  public async geocodeAddressForPop(
    address: string,
    options?: { cidade?: string; uf?: string; limit?: number }
  ): Promise<{
    success: boolean;
    lat?: number;
    lng?: number;
    formattedAddress?: string;
    candidates?: Array<{
      lat: number;
      lng: number;
      formattedAddress: string;
      road?: string;
      houseNumber?: string;
      suburb?: string;
      city?: string;
      state?: string;
      postcode?: string;
    }>;
    source?: string;
    error?: string;
    quotaBlocked?: boolean;
    quota?: any;
  }> {
    try {
      const res = await fetch('/api/pop/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({
          address,
          cidade: options?.cidade || '',
          uf: options?.uf || '',
          limit: options?.limit || 5
        })
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          error: data?.error || 'Endereço não encontrado.',
          quotaBlocked: Boolean(data?.quotaBlocked),
          quota: data?.quota
        };
      }
      return {
        success: true,
        lat: Number(data.lat),
        lng: Number(data.lng),
        formattedAddress: data.formattedAddress,
        candidates: Array.isArray(data.candidates) ? data.candidates : [],
        source: data.source,
        quotaBlocked: Boolean(data?.quotaBlocked),
        quota: data?.quota
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao geocodificar endereço.' };
    }
  }

  public async reverseGeocodeForPop(
    lat: number,
    lng: number
  ): Promise<{
    success: boolean;
    formattedAddress?: string;
    cidade?: string;
    uf?: string;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/pop/reverse-geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify({ lat, lng })
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao obter endereço das coordenadas.' };
      }
      return {
        success: true,
        formattedAddress: data.formattedAddress || '',
        cidade: data.cidade || '',
        uf: data.uf || ''
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao obter endereço das coordenadas.' };
    }
  }

  public async computeRouteDistancesForPop(params: {
    destination: { lat: number; lng: number };
    origins: Array<{ id: string; lat: number; lng: number }>;
  }): Promise<{
    success: boolean;
    results: Array<{ id: string; distanciaKm: number; tempoMin: number; source: string }>;
    error?: string;
    quotaBlocked?: boolean;
    quota?: any;
  }> {
    try {
      const res = await fetch('/api/pop/route-distance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-skip-preloader': 'true' },
        body: JSON.stringify(params)
      });
      const data = await res.json();
      if (!res.ok) return { success: false, results: [], error: data?.error || 'Erro ao calcular rotas.' };
      return {
        success: true,
        results: Array.isArray(data.results) ? data.results : [],
        quotaBlocked: Boolean(data?.quotaBlocked),
        quota: data?.quota
      };
    } catch (err: any) {
      return { success: false, results: [], error: err?.message || 'Erro ao calcular rotas.' };
    }
  }
}

export const storage = new StorageService();



