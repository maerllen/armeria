import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  Department,
  Unit,
  TipoAeronave,
  TipoVooCat,
  TipoOperacaoSoloCat,
  OrigemPilotoDroneCat,
  TipoCapturaLocalizacaoCat,
  AeronaveOperacaoCat,
  ViaturaOperacaoCat,
  TripulanteOperacionalCat,
  EquipeSoloOperacaoCat,
  EmbarcadoExternoCat,
  TipoEmbarcadoExternoCat,
  DisparoOperacaoCat,
  CapturaLocalizacaoCatItem,
  MunicipioOperacaoPolicial,
  PopOperacional,
  PopLocalEncerramento,
  OperacaoDistanciaTrecho,
  RelatorioOperacaoCat,
  getSystemLogo,
  getUserCatHabilitacoes,
  userHasCatFuncaoForAeronave,
  isCoeDepartmentName,
  getEquivalentUnitIds,
  formatCoeLabelForReports
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  ESTADOS_BR,
  DEPARTAMENTOS_APOIO_OPERACAO,
  getCachedMunicipiosPorUF,
  fetchMunicipiosPorUF
} from '../data/estadosMunicipiosBR';
import {
  printDocumentInPage,
  buildStandardDocumentTitle,
  buildStandardDocumentFilename
} from '../utils/printHelper';
import {
  getPolOpRemainingEditMs,
  formatRemainingCountdown,
  isPolOpOperatorEffectivelySigned
} from './RelatorioOperacoesPolicialForm';
import { TopLayerAlert } from './TopLayerAlert';
import { OperacaoPopLogisticaSection } from './OperacaoPopLogisticaSection';
import {
  Plane,
  Calendar,
  Clock,
  MapPin,
  Car,
  Users,
  Plus,
  X,
  Save,
  Printer,
  Edit,
  Trash2,
  Search,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  FileText,
  Compass,
  UserPlus,
  Target
} from 'lucide-react';

interface RelatorioOperacoesCatFormProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  allUsers: User[];
  activeUnitId?: string;
  activeUnitName: string;
  activeDeptId?: string;
  activeDeptName: string;
  editingReportExternal?: RelatorioOperacaoCat | null;
  onClearExternalEdit?: () => void;
  popPrefill?: PopOperacional | null;
  onClearPopPrefill?: () => void;
  onSaved?: () => void;
  dataVersion?: number;
}

const MAX_SINOPSE_VOO = 1000;
const MAX_APOIO_VIATURA = 250;
const MAX_APOIO_LOGISTICO = 300;
const MAX_TIPO_VOO_OUTROS = 200;
const MAX_CAPTURA_DETALHES = 500;
const MAX_OBITO_DETALHES = 500;
const CAT_CHEFIA_VIP_LABEL = "CHEFIA/CONSELHO/SUPERINTENDÊNCIA/VIP's";

const TIPOS_VOO_CAT: TipoVooCat[] = [
  'APOIO OPERACIONAL',
  'APOIO EXTRAORDINÁRIO',
  'TRANSPORTE DE AUTORIDADES',
  'OUTROS TIPOS'
];

const TIPOS_OPERACAO_SOLO_CAT: TipoOperacaoSoloCat[] = [
  'Piloto de aeronave não tripulada',
  'Apoio logístico'
];

const TIPOS_CAPTURA_CAT: TipoCapturaLocalizacaoCat[] = [
  'Pessoa(s)',
  'Veículo(s)',
  'Embarcação(ões)',
  'Cativeiro(s)',
  'Ponto(s)',
  'Outros'
];

const getTodayBrasilia = (): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const formatDateBr = (isoDate?: string | null): string => {
  if (!isoDate) return '-';
  const clean = String(isoDate).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatDateTimeBr = (val?: string | null): string => {
  if (!val) return '-';
  const d = new Date(val.includes('T') ? val : val.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};

const normalizeText = (text?: string | null): string =>
  String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const escapeHtmlText = (str?: string | null): string =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const parseHHMMToMinutes = (val?: string | null): number => {
  const s = String(val || '').trim();
  const match = s.match(/^(\d{1,3}):(\d{1,2})$/);
  if (!match) return 0;
  const h = Math.max(0, parseInt(match[1], 10) || 0);
  const m = Math.max(0, Math.min(59, parseInt(match[2], 10) || 0));
  return h * 60 + m;
};

const formatMinutesToHHMM = (totalMin: number): string => {
  const safe = Math.max(0, Math.floor(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const normalizeHHMMInput = (raw: string): string => {
  const cleaned = raw.replace(/[^0-9:]/g, '');
  if (cleaned.includes(':')) {
    const [hPart, mPart = ''] = cleaned.split(':');
    return `${hPart.slice(0, 3)}:${mPart.slice(0, 2)}`;
  }
  const digits = cleaned.slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, digits.length - 2)}:${digits.slice(-2)}`;
};

const isValidHHMM = (val?: string | null): boolean => {
  const match = String(val || '').trim().match(/^(\d{1,3}):([0-5]\d)$/);
  return Boolean(match);
};

const parseHHMMToClockMinutes = (val?: string | null): number => {
  const m = String(val || '').trim().match(/^(\d{2}):(\d{2})$/);
  if (!m) return 0;
  return (parseInt(m[1], 10) || 0) * 60 + (parseInt(m[2], 10) || 0);
};

const catTimeRangesOverlap = (
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean => {
  const s1 = parseHHMMToClockMinutes(startA);
  let e1 = parseHHMMToClockMinutes(endA);
  const s2 = parseHHMMToClockMinutes(startB);
  let e2 = parseHHMMToClockMinutes(endB);
  if (e1 < s1) e1 += 1440;
  if (e2 < s2) e2 += 1440;
  if (s1 === e1 && s2 === e2) return s1 === s2;
  if (s1 === e1) return s1 >= s2 && s1 <= e2;
  if (s2 === e2) return s2 >= s1 && s2 <= e1;
  return s1 < e2 && s2 < e1;
};

const isUserOperadorAerotaticoForAeronave = (
  user?: User | null,
  aeronaveId?: string
): boolean => {
  if (!user) return false;
  const habs = getUserCatHabilitacoes(user);
  const opAero = habs.find(h => h.funcao === 'Operador Aerotático');
  if (!opAero) return false;
  if (aeronaveId && opAero.aeronaveIds.length > 0) {
    return opAero.aeronaveIds.includes(aeronaveId);
  }
  return true;
};

export const sumFlightHoursHHMM = (aeronaves: AeronaveOperacaoCat[]): string => {
  const totalMin = (aeronaves || []).reduce((acc, a) => acc + parseHHMMToMinutes(a.horasVoo), 0);
  return formatMinutesToHHMM(totalMin);
};

export const formatDronePilotOriginLabel = (s: EquipeSoloOperacaoCat): string => {
  if (s.desconhecido || s.origemDrone === 'DESCONHECIDO') return 'Desconhecido';
  if (s.origemDrone === 'VIATURA') {
    return s.viaturaPlaca ? `Componente da viatura (${s.viaturaPlaca})` : 'Componente da viatura de apoio';
  }
  if (s.origemDrone === 'CAT') return 'Integrante da Coordenação Aerotática';
  if (s.origemDrone === 'COE') {
    return `Coordenação de Operações Estratégicas${s.unitName ? ` — ${formatCoeLabelForReports(s.unitName)}` : ''}`;
  }
  if (s.origemDrone === 'EXTERNO') return 'Policial externo';
  return 'Piloto de aeronave não tripulada';
};

export const getCatOpSignerRoleLabel = (
  rel: RelatorioOperacaoCat,
  userId: string,
  fallbackCargo?: string
): string => {
  const roles: string[] = [];
  const addRole = (label: string) => {
    if (label && !roles.includes(label)) roles.push(label);
  };

  if (rel.comEmpregoAeronave) {
    if ((rel.aeronaves || []).some(a => a.pilotoId === userId)) {
      addRole('PILOTO');
    }
    if ((rel.aeronaves || []).some(a => a.copilotoId === userId)) {
      addRole('COPILOTO');
    }
    const isOpAeroCat =
      rel.teveTripulanteOperacional &&
      (rel.tripulantesOperacionais || []).some(t => t.userId === userId);
    const isOpAeroCoe =
      rel.teveTripulanteOutraUnidade &&
      (rel.tripulantesOutraUnidade || []).some(t => t.userId === userId);
    if (isOpAeroCat || isOpAeroCoe) {
      addRole('OPERADOR AEROTÁTICO');
    }
  }

  if (
    rel.teveEquipeSolo &&
    (rel.equipeSolo || []).some(
      s =>
        !s.desconhecido &&
        s.userId &&
        s.userId === userId &&
        (rel.comEmpregoAeronave || s.operacaoSolo === 'Piloto de aeronave não tripulada')
    )
  ) {
    addRole('PILOTO DE DRONE');
  }

  for (const v of rel.viaturas || []) {
    if ((v.operadores || []).some(o => o.userId === userId)) {
      addRole(`INTEGRANTE VIATURA (${v.placa})`);
    }
  }

  if (
    !rel.comEmpregoAeronave &&
    rel.teveEquipeSolo &&
    (rel.equipeSolo || []).some(s => s.userId === userId && s.operacaoSolo === 'Apoio logístico')
  ) {
    addRole('APOIO LOGÍSTICO');
  }

  if (
    rel.comEmpregoAeronave &&
    rel.teveEmbarcadoExterno &&
    (rel.embarcadosExternos || []).some(e => e.userId === userId)
  ) {
    addRole('EMBARCADO EXTERNO');
  }

  if (roles.length === 0) {
    if (userId === rel.criadorId) return 'OPERADOR DIGITADOR';
    return (fallbackCargo || 'POLICIAL CIVIL').toUpperCase();
  }

  return roles.join(' / ');
};

export function printRelatorioOperacaoCat(
  rel: RelatorioOperacaoCat,
  units: Unit[],
  departments: Department[],
  fallbackUnitName?: string,
  fallbackDeptName?: string,
  issuerUser?: User | null
) {
  const unitObj = units.find(u => u.id === rel.unitId);
  const deptObj = departments.find(d => d.id === (rel.departmentId || unitObj?.departmentId));
  const issuerUnitObj = (issuerUser?.unitId && units.find(u => u.id === issuerUser.unitId)) || unitObj;
  const issuerDeptObj =
    departments.find(d => d.id === (issuerUnitObj?.departmentId || issuerUser?.departmentId)) || deptObj;
  const logoUrl = getSystemLogo(issuerUnitObj, issuerDeptObj);
  const unitLabel = issuerUnitObj?.name || rel.unitName || unitObj?.name || fallbackUnitName || 'CAT — Coordenação Aerotática';
  const deptLabel = issuerDeptObj?.name || deptObj?.name || fallbackDeptName || 'Polícia Civil de Minas Gerais';

  const municipiosTodos = [
    `${rel.municipioOperacao}/${rel.estadoOperacao}`,
    ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
  ];

  const docTitle = buildStandardDocumentTitle(
    `Relatório de Operação CAT — ${rel.municipioOperacao}/${rel.estadoOperacao}`,
    unitLabel,
    formatDateBr(rel.dataOperacao)
  );
  const filename = buildStandardDocumentFilename(
    `Relatorio_Operacao_CAT_${rel.municipioOperacao}_${unitLabel}`,
    rel.dataOperacao
  );

  const vantPilotIds = new Set<string>(
    rel.teveEquipeSolo
      ? (rel.equipeSolo || [])
          .filter(s => !s.desconhecido && s.origemDrone !== 'EXTERNO' && s.origemDrone !== 'DESCONHECIDO')
          .map(s => s.userId)
          .filter(Boolean)
      : []
  );
  const formatVantSuffix = (userId?: string): string =>
    rel.comEmpregoAeronave && userId && vantPilotIds.has(userId)
      ? ' — <strong>Piloto de aeronave não tripulada</strong>'
      : '';

  const catTripulantesList =
    rel.comEmpregoAeronave && rel.teveTripulanteOperacional && Array.isArray(rel.tripulantesOperacionais)
      ? rel.tripulantesOperacionais
      : [];
  const coeTripulantesList =
    rel.comEmpregoAeronave && rel.teveTripulanteOutraUnidade && Array.isArray(rel.tripulantesOutraUnidade)
      ? rel.tripulantesOutraUnidade
      : [];

  const operadoresAerotaticosRowsHtml =
    catTripulantesList.length > 0 || coeTripulantesList.length > 0
      ? [
          ...catTripulantesList.map(
            t =>
              `<div style="margin:2px 0;"><strong>Operador Aerotático:</strong> ${escapeHtmlText(t.name)}${
                t.masp ? ` • MASP: ${escapeHtmlText(formatMasp(t.masp))}` : ''
              }${formatVantSuffix(t.userId)}</div>`
          ),
          ...coeTripulantesList.map(
            t =>
              `<div style="margin:2px 0;"><strong>Operador Aerotático (Coordenação de Operações Estratégicas${
                t.unitName ? ` — ${escapeHtmlText(formatCoeLabelForReports(t.unitName))}` : ''
              }):</strong> ${escapeHtmlText(t.name)}${
                t.masp ? ` • MASP: ${escapeHtmlText(formatMasp(t.masp))}` : ''
              }${formatVantSuffix(t.userId)}</div>`
          )
        ].join('')
      : '<span style="color:#64748b;">Nenhum operador aerotático registrado</span>';

  const aeronavesHtml =
    rel.comEmpregoAeronave && (rel.aeronaves || []).length > 0
      ? `
      <div class="section-title">Aeronave Empregada e Tripulação</div>
      <table class="data-table">
        <thead>
          <tr>
            <th>Tipo</th>
            <th>Prefixo</th>
            <th>Piloto</th>
            <th>Copiloto</th>
            <th>Horas de Voo</th>
          </tr>
        </thead>
        <tbody>
          ${(rel.aeronaves || [])
            .map(
              a => `
            <tr>
              <td><strong>${escapeHtmlText(a.tipo)}</strong></td>
              <td><strong>${escapeHtmlText(a.prefixo)}</strong>${a.descricao ? `<br/><span style="font-size:10px;color:#475569;">${escapeHtmlText(a.descricao)}</span>` : ''}</td>
              <td>${a.pilotoNome ? `${escapeHtmlText(a.pilotoNome)}${a.pilotoMasp ? `<br/><span style="font-size:10px;color:#475569;">MASP: ${escapeHtmlText(formatMasp(a.pilotoMasp))}</span>` : ''}` : 'Não informado'}</td>
              <td>${a.copilotoNome ? `${escapeHtmlText(a.copilotoNome)}${a.copilotoMasp ? `<br/><span style="font-size:10px;color:#475569;">MASP: ${escapeHtmlText(formatMasp(a.copilotoMasp))}</span>` : ''}` : 'Não informado'}</td>
              <td style="text-align:center;font-weight:700;">${escapeHtmlText(a.horasVoo || '00:00')}</td>
            </tr>
          `
            )
            .join('')}
          <tr>
            <th colspan="5">Operadores Aerotáticos</th>
          </tr>
          <tr>
            <td colspan="5">${operadoresAerotaticosRowsHtml}</td>
          </tr>
        </tbody>
      </table>
      <div style="text-align:right;font-size:11.5px;font-weight:700;margin-top:4px;color:#0f172a;">
        Horas Totais de Voo: ${escapeHtmlText(rel.horasTotaisVoo || sumFlightHoursHHMM(rel.aeronaves || []))}
      </div>
    `
      : '';

  const viaturasHtml =
    (rel.viaturas || []).length > 0
      ? `
      <div class="section-title">Viatura(s) Empregada(s)</div>
      <ul class="clean-list">
        ${(rel.viaturas || [])
          .map(v => {
            const opsListHtml =
              (v.operadores || []).length > 0
                ? `<div style="margin-left:10px;margin-top:2px;">${(v.operadores || [])
                    .map(
                      o =>
                        `<div style="margin:1px 0;">• ${escapeHtmlText(o.name)}${
                          o.masp ? ` (MASP ${escapeHtmlText(formatMasp(o.masp))})` : ''
                        }${formatVantSuffix(o.userId)}</div>`
                    )
                    .join('')}</div>`
                : ' <span>Não informado</span>';
            return `
              <li>
                <strong>${escapeHtmlText(v.placa)}</strong>${v.descricao ? ` — ${escapeHtmlText(v.descricao)}` : ''}
                <div style="font-size:11px;color:#334155;margin-top:2px;"><strong>Integrante(s):</strong>${opsListHtml}</div>
                <div style="font-size:11px;color:#334155;margin-top:2px;"><strong>Tipo de Apoio:</strong> ${escapeHtmlText(v.tipoApoio || 'Não informado')}</div>
              </li>
            `;
          })
          .join('')}
      </ul>
    `
      : '';

  const dronePilotsHtml =
    rel.comEmpregoAeronave && rel.teveEquipeSolo && (rel.equipeSolo || []).length > 0
      ? `
      <div class="section-title">Apoio de Aeronave Não Tripulada (Piloto de Drone)</div>
      <ul class="clean-list">
        ${(rel.equipeSolo || [])
          .map(s => {
            if (s.desconhecido || s.origemDrone === 'DESCONHECIDO') {
              return `<li><strong>DESCONHECIDO</strong> — <strong>Piloto de aeronave não tripulada</strong></li>`;
            }
            const origemTxt = formatDronePilotOriginLabel(s);
            return `<li><strong>${escapeHtmlText(s.name)}</strong>${
              s.masp ? ` (MASP: ${escapeHtmlText(formatMasp(s.masp))})` : ''
            } — <strong>Piloto de aeronave não tripulada</strong> <span style="color:#475569;">[${escapeHtmlText(origemTxt)}]</span></li>`;
          })
          .join('')}
      </ul>
    `
      : '';

  const hasExplicitDesembarque = catTripulantesList.some(t => typeof t.desembarcou === 'boolean');
  const operadoresDesembarcados =
    rel.comEmpregoAeronave && rel.tripulantesDesembarcaram
      ? hasExplicitDesembarque
        ? catTripulantesList.filter(t => t.desembarcou === true)
        : catTripulantesList
      : [];

  const equipeSoloSemAeronaveHtml =
    !rel.comEmpregoAeronave && rel.teveEquipeSolo && (rel.equipeSolo || []).length > 0
      ? `
      <div style="margin-bottom:6px;">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:3px;">
          Equipe CAT Solo — ${(rel.equipeSolo || []).length}
        </div>
        <ul class="clean-list">
          ${(rel.equipeSolo || [])
            .map(
              s =>
                `<li><strong>${escapeHtmlText(s.name)}</strong>${
                  s.masp ? ` (MASP: ${escapeHtmlText(formatMasp(s.masp))})` : ''
                } — <strong>${escapeHtmlText(s.operacaoSolo)}</strong>${
                  s.operacaoSolo === 'Apoio logístico' && s.apoioLogisticoDescricao
                    ? `: ${escapeHtmlText(s.apoioLogisticoDescricao)}`
                    : ''
                }</li>`
            )
            .join('')}
        </ul>
      </div>
    `
      : '';

  const equipeExtraSectionHtml = rel.comEmpregoAeronave
    ? operadoresDesembarcados.length > 0
      ? `
      <div class="section-title">Tripulação Operacional — Operadores Aerotáticos que Desembarcaram</div>
      <ul class="clean-list">
        ${operadoresDesembarcados
          .map(
            t =>
              `<li><strong>${escapeHtmlText(t.name)}</strong>${
                t.masp ? ` • MASP: ${escapeHtmlText(formatMasp(t.masp))}` : ''
              }${formatVantSuffix(t.userId)}</li>`
          )
          .join('')}
      </ul>
    `
      : ''
    : equipeSoloSemAeronaveHtml
    ? `<div class="section-title">Equipe</div>${equipeSoloSemAeronaveHtml}`
    : '';

  const embarcadosHtml =
    rel.comEmpregoAeronave && rel.teveEmbarcadoExterno && (rel.embarcadosExternos || []).length > 0
      ? `
      <div class="section-title">Embarcado(s) Externo(s) à Unidade (${(rel.embarcadosExternos || []).length})</div>
      <ul class="clean-list">
        ${(rel.embarcadosExternos || [])
          .map(e => {
            if (e.tipoEmbarcado === 'CHEFIA_VIP') {
              return `<li><strong>${escapeHtmlText(CAT_CHEFIA_VIP_LABEL)}</strong></li>`;
            }
            if (e.foraDoSistema) {
              return `<li><strong>${escapeHtmlText(e.name)}</strong> • MASP: ${escapeHtmlText(
                e.masp ? formatMasp(e.masp) : 'N/A'
              )} — <em>Policial de fora do sistema</em></li>`;
            }
            const origem = e.ehDaCoe
              ? `Coordenação de Operações Estratégicas${e.unitName ? ` / ${escapeHtmlText(formatCoeLabelForReports(e.unitName))}` : ''}`
              : `${escapeHtmlText(formatCoeLabelForReports(e.departmentName || 'Departamento'))}${
                  e.unitName ? ` / ${escapeHtmlText(formatCoeLabelForReports(e.unitName))}` : ''
                }`;
            return `<li><strong>${escapeHtmlText(e.name)}</strong>${
              e.cargo ? ` (${escapeHtmlText(e.cargo)})` : ''
            } • MASP: ${escapeHtmlText(e.masp ? formatMasp(e.masp) : 'N/A')} — ${origem}</li>`;
          })
          .join('')}
      </ul>
    `
      : '';

  const atuacaoAereaHtml = rel.comEmpregoAeronave
    ? `
      <div class="section-title">Desembarque e Participação da Aeronave</div>
      <div class="meta-grid">
        <div class="info-box">
          <div class="info-label">Os tripulantes desembarcaram na operação?</div>
          <div class="info-value">${rel.tripulantesDesembarcaram ? 'SIM' : 'NÃO'}</div>
        </div>
        <div class="info-box">
          <div class="info-label">Participou de captura de foragido ou localização?</div>
          <div class="info-value">${rel.participouCapturaLocalizacao ? 'SIM' : 'NÃO'}</div>
        </div>
      </div>
      ${
        rel.participouCapturaLocalizacao && (rel.capturasLocalizacoes || []).length > 0
          ? `<ul class="clean-list">
              ${(rel.capturasLocalizacoes || [])
                .map(
                  c =>
                    `<li><strong>${escapeHtmlText(c.tipo)}</strong> — Quantidade: <strong>${Number(
                      c.quantidade || 1
                    )}</strong>${
                      c.detalhes ? `<br/><span style="font-size:11px;color:#334155;">Detalhamento: ${escapeHtmlText(c.detalhes)}</span>` : ''
                    }</li>`
                )
                .join('')}
            </ul>`
          : ''
      }
    `
    : '';

  const obitosHtml =
    rel.teveDisparosCat && rel.teveObito
      ? `
      <div style="margin-top:8px;border:1px solid #fecaca;background:#fef2f2;border-radius:6px;padding:8px 10px;">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#991b1b;margin-bottom:4px;">
          Registro de Óbito(s) — Quantidade: ${Number(rel.quantidadeObitos || 0)}
        </div>
        ${(rel.obitosDetalhamentos || [])
          .map(
            (det, idx) => `
          <div style="font-size:11.5px;color:#0f172a;margin-top:4px;white-space:pre-wrap;">
            <strong>${
              rel.mesmoDetalhamentoObitos || (rel.obitosDetalhamentos || []).length === 1
                ? 'Detalhamento da ação:'
                : `Óbito #${idx + 1}:`
            }</strong> ${escapeHtmlText(det)}
          </div>
        `
          )
          .join('')}
      </div>
    `
      : rel.teveDisparosCat
      ? `<div style="margin-top:6px;font-size:11px;color:#334155;"><strong>Teve óbito?</strong> NÃO</div>`
      : '';

  const disparosHtml =
    rel.teveDisparosCat && (rel.disparosCat || []).length > 0
      ? `
      <div class="section-title">Disparos Realizados por Operadores da CAT</div>
      <ul class="clean-list">
        ${(rel.disparosCat || [])
          .map(
            d => `
          <li>
            <strong>[${d.origem === 'ACERVO' ? 'Acervo CAT' : 'Fora do Acervo'}]</strong>
            ${escapeHtmlText(d.marca)} ${escapeHtmlText(d.modelo)} • Nº Série: <strong>${escapeHtmlText(
              d.numeroSerie
            )}</strong> • Calibre: ${escapeHtmlText(d.calibre)} • Disparos: <strong>${Number(
              d.quantidadeTiros || 0
            )}</strong>
          </li>
        `
          )
          .join('')}
      </ul>
      ${obitosHtml}
    `
      : `
      <div class="info-box full" style="margin-top:10px;">
        <div class="info-label">Disparos na operação por parte dos operadores da CAT?</div>
        <div class="info-value">NÃO</div>
      </div>
    `;

  const operadoresList = rel.operadores || [];
  const assinaturasHtml = `
    <div class="section-title">Assinaturas</div>
    <div class="sig-grid">
      ${operadoresList
        .map(op => {
          const eff = isPolOpOperatorEffectivelySigned(op, rel.createdAt);
          const statusText = eff.signed
            ? eff.autoSigned
              ? '✓ Assinado (automático — prazo de 30 dias)'
              : `✓ Assinado eletronicamente${op.signedAt ? ` em ${escapeHtmlText(formatDateTimeBr(op.signedAt))}` : ''}`
            : 'Pendente de assinatura (prazo de 30 dias)';
          const roleLabel = getCatOpSignerRoleLabel(rel, op.userId, op.cargo);
          return `
            <div class="sig-card">
              <div class="sig-line"></div>
              <div class="sig-name">${escapeHtmlText(op.name)}</div>
              <div class="sig-cargo">${escapeHtmlText(roleLabel)}</div>
              <div class="sig-masp">MASP: ${escapeHtmlText(op.masp ? formatMasp(op.masp) : 'N/A')}</div>
              <div class="sig-status ${eff.signed ? 'signed' : 'pending'}">${statusText}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  const html = `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8" />
      <title>${escapeHtmlText(docTitle)}</title>
      <style>
        @page { size: A4; margin: 14mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 12px; line-height: 1.45; }
        .header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
        .header img { width: 54px; height: 54px; object-fit: contain; }
        .header-text h1 { margin: 0; font-size: 15px; text-transform: uppercase; letter-spacing: 0.4px; }
        .header-text p { margin: 2px 0 0; font-size: 11px; color: #475569; }
        .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 10px; }
        .info-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
        .info-box.full { grid-column: 1 / -1; }
        .info-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 2px; }
        .info-value { font-size: 12px; font-weight: 700; color: #0f172a; }
        .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 14px 0 8px; }
        .desc-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #ffffff; white-space: pre-wrap; min-height: 64px; font-size: 12px; }
        .clean-list { margin: 4px 0 8px 18px; padding: 0; font-size: 11.5px; }
        .clean-list li { margin-bottom: 5px; }
        .data-table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 4px; }
        .data-table th, .data-table td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
        .data-table th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #334155; }
        .sig-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px 20px; margin-top: 14px; }
        .sig-card { border: none; background: transparent; padding: 20px 10px 6px; page-break-inside: avoid; text-align: center; }
        .sig-line { border-top: 1px solid #0f172a; width: 88%; margin: 0 auto 6px; }
        .sig-name { font-size: 12.5px; font-weight: 700; color: #0f172a; }
        .sig-cargo { font-size: 11px; font-weight: 600; color: #334155; margin-top: 2px; }
        .sig-masp { font-size: 10.5px; font-family: monospace; color: #475569; margin-top: 2px; }
        .sig-status { font-size: 9.5px; font-weight: 700; margin-top: 4px; }
        .sig-status.signed { color: #047857; }
        .sig-status.pending { color: #b45309; }
      </style>
    </head>
    <body>
      <div class="header">
        <img src="${escapeHtmlText(logoUrl)}" alt="Brasão" />
        <div class="header-text">
          <h1>Polícia Civil de Minas Gerais — Relatório de Operação (CAT)</h1>
          <p>${escapeHtmlText(deptLabel)} • Unidade: ${escapeHtmlText(unitLabel)}</p>
          <p>
            Modalidade: <strong>${rel.comEmpregoAeronave ? 'Com Emprego de Aeronave' : 'Sem Emprego de Aeronave'}</strong>
            • Saída da Base: ${escapeHtmlText(formatDateBr(rel.dataSaidaBase))}${
              rel.horarioSaidaBase ? ` às ${escapeHtmlText(rel.horarioSaidaBase)}` : ''
            }
            • Operação: ${escapeHtmlText(formatDateBr(rel.dataOperacao))}
          </p>
        </div>
      </div>

      <div class="meta-grid">
        <div class="info-box">
          <div class="info-label">${
            rel.comEmpregoAeronave
              ? 'Horário Início / Término da Operação'
              : 'Horário Saída / Operação'
          }</div>
          <div class="info-value">${escapeHtmlText(rel.horarioDecolagem)} → ${escapeHtmlText(rel.horarioVooOperacao)}</div>
        </div>
        <div class="info-box">
          <div class="info-label">Município(s) da Operação</div>
          <div class="info-value">${municipiosTodos.map(m => escapeHtmlText(m)).join(' • ')}</div>
        </div>
        <div class="info-box full">
          <div class="info-label">Apoio a Outro(s) Departamento(s)</div>
          <div class="info-value">${
            rel.apoioOutroDepartamento && (rel.departamentosApoio || []).length > 0
              ? (rel.departamentosApoio || []).map(d => escapeHtmlText(d)).join(' • ')
              : 'NÃO'
          }</div>
        </div>
        ${
          rel.comEmpregoAeronave
            ? `
          <div class="info-box full">
            <div class="info-label">Tipo de Voo</div>
            <div class="info-value">${escapeHtmlText(rel.tipoVoo || 'APOIO OPERACIONAL')}${
              rel.tipoVoo === 'OUTROS TIPOS' && rel.tipoVooOutrosDescricao
                ? ` — ${escapeHtmlText(rel.tipoVooOutrosDescricao)}`
                : ''
            }</div>
          </div>
        `
            : ''
        }
        ${
          rel.popCodigo || rel.popId
            ? `<div class="info-box full" style="background:#fffbeb;border-color:#f59e0b;">
                <div class="info-label" style="color:#92400e;">POP Vinculado</div>
                <div class="info-value" style="font-family:monospace;color:#78350f;">${escapeHtmlText(rel.popCodigo || rel.popId || '')}</div>
              </div>`
            : ''
        }
        ${
          rel.dataTerminoOperacao || rel.dataRetornoBase || rel.tempoViagemIntegralMin != null
            ? `<div class="info-box">
                <div class="info-label">Término / Retorno à Base</div>
                <div class="info-value">${
                  rel.dataTerminoOperacao
                    ? `Término: ${escapeHtmlText(formatDateBr(rel.dataTerminoOperacao))} ${escapeHtmlText(rel.horaTerminoOperacao || '')}`
                    : ''
                }${
                  rel.dataRetornoBase
                    ? `${rel.dataTerminoOperacao ? ' • ' : ''}Retorno Base: ${escapeHtmlText(formatDateBr(rel.dataRetornoBase))} ${escapeHtmlText(rel.horaRetornoBase || '')}`
                    : ''
                }</div>
              </div>
              <div class="info-box">
                <div class="info-label">Tempo Integral Disponível</div>
                <div class="info-value">${
                  rel.tempoViagemIntegralMin != null
                    ? `${Math.floor(rel.tempoViagemIntegralMin / 60)}h ${String(rel.tempoViagemIntegralMin % 60).padStart(2, '0')}min (${Number(rel.horasDisponiveisOperacao ?? rel.tempoViagemIntegralMin / 60).toFixed(2).replace('.', ',')} h)`
                    : '-'
                }</div>
              </div>`
            : ''
        }
        ${
          rel.localEncerramento
            ? `<div class="info-box full">
                <div class="info-label">Local de Encerramento</div>
                <div class="info-value">${escapeHtmlText(rel.localEncerramento.nome || 'Local de Encerramento')} (${escapeHtmlText(rel.localEncerramento.tipoDescricao)})${
                  rel.localEncerramento.endereco ? ` — ${escapeHtmlText(rel.localEncerramento.endereco)}` : ''
                }</div>
              </div>`
            : ''
        }
        ${
          Array.isArray(rel.localEncerramentoReds) && rel.localEncerramentoReds.length > 0
            ? `<div class="info-box full">
                <div class="info-label">REDS do Encerramento (${rel.localEncerramentoReds.length})</div>
                <div class="info-value" style="font-family: monospace;">${rel.localEncerramentoReds.map(r => escapeHtmlText(r)).join(' • ')}</div>
              </div>`
            : ''
        }
        ${
          rel.distanciaPercorridaKm != null || (rel.distanciaDetalhes || []).length > 0
            ? `<div class="info-box full">
                <div class="info-label">Distância Percorrida (km)</div>
                <div class="info-value">${
                  rel.distanciaPercorridaKm != null
                    ? `${Number(rel.distanciaPercorridaKm).toFixed(1).replace('.', ',')} km`
                    : '-'
                }${
                  rel.distanciaSugeridaKm != null
                    ? ` (Sugerida pelo trajeto: ${Number(rel.distanciaSugeridaKm).toFixed(1).replace('.', ',')} km)`
                    : ''
                }</div>
                ${
                  (rel.distanciaDetalhes || []).length > 0
                    ? `<div style="margin-top:4px;font-size:10px;color:#334155;">${(rel.distanciaDetalhes || [])
                        .map(
                          t =>
                            `${escapeHtmlText(t.origem)} → ${escapeHtmlText(t.destino)}: <strong>${Number(t.distanciaKm).toFixed(1).replace('.', ',')} km</strong>`
                        )
                        .join(' | ')}</div>`
                    : ''
                }
              </div>`
            : ''
        }
      </div>

      ${aeronavesHtml}
      ${viaturasHtml}
      ${dronePilotsHtml}
      ${equipeExtraSectionHtml}
      ${embarcadosHtml}
      ${atuacaoAereaHtml}
      ${disparosHtml}

      <div class="section-title">${rel.comEmpregoAeronave ? 'Sinopse do Voo' : 'Sinopse da Operação'}</div>
      <div class="desc-box">${escapeHtmlText(rel.sinopseVoo)}</div>

      ${assinaturasHtml}
    </body>
    </html>
  `;

  printDocumentInPage(html, filename);
}

export const RelatorioOperacoesCatForm: React.FC<RelatorioOperacoesCatFormProps> = ({
  currentUser,
  departments,
  units,
  allUsers,
  activeUnitId,
  activeUnitName,
  activeDeptId,
  activeDeptName,
  editingReportExternal,
  onClearExternalEdit,
  popPrefill,
  onClearPopPrefill,
  onSaved,
  dataVersion = 0
}) => {
  const effectiveUnitId = activeUnitId || currentUser.unitId || '';
  const effectiveDeptId = activeDeptId || currentUser.departmentId || '';

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const [editingReport, setEditingReport] = useState<RelatorioOperacaoCat | null>(null);
  const [linkedPopId, setLinkedPopId] = useState<string>('');
  const [linkedPopCodigo, setLinkedPopCodigo] = useState<string>('');
  const [linkedPopObj, setLinkedPopObj] = useState<PopOperacional | null>(null);
  const [dataTerminoOperacao, setDataTerminoOperacao] = useState<string>(() => getTodayBrasilia());
  const [horaTerminoOperacao, setHoraTerminoOperacao] = useState<string>('');
  const [dataRetornoBase, setDataRetornoBase] = useState<string>('');
  const [horaRetornoBase, setHoraRetornoBase] = useState<string>('');
  const [localEncerramento, setLocalEncerramento] = useState<PopLocalEncerramento | null>(null);
  const [localEncerramentoNaoListado, setLocalEncerramentoNaoListado] = useState<boolean>(false);
  const [localEncerramentoMotivoOutro, setLocalEncerramentoMotivoOutro] = useState<string>('');
  const [localEncerramentoReds, setLocalEncerramentoReds] = useState<string[]>([]);
  const [horariosDiferentesPop, setHorariosDiferentesPop] = useState<boolean>(false);
  const [motivoAlteracaoHorariosPop, setMotivoAlteracaoHorariosPop] = useState<string>('');
  const [distanciaPercorridaKm, setDistanciaPercorridaKm] = useState<number | null>(null);
  const [distanciaSugeridaKm, setDistanciaSugeridaKm] = useState<number | null>(null);
  const [distanciaDetalhes, setDistanciaDetalhes] = useState<OperacaoDistanciaTrecho[]>([]);
  const [tempoViagemIntegralMin, setTempoViagemIntegralMin] = useState<number | null>(null);
  const [horasDisponiveisOperacao, setHorasDisponiveisOperacao] = useState<number | null>(null);
  const activeUnitObj = useMemo(
    () => units.find(u => u.id === effectiveUnitId) || null,
    [units, effectiveUnitId]
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedbackState] = useState<{ id: number; type: 'success' | 'error'; message: string } | null>(null);
  const setFeedback = (fb: { type: 'success' | 'error'; message: string } | null) => {
    setFeedbackState(fb ? { ...fb, id: Date.now() + Math.random() } : null);
  };
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // 1. Modalidade (TOPO ANTES DE DATA E HORA)
  const [comEmpregoAeronave, setComEmpregoAeronave] = useState<boolean>(true);

  // 2. Datas e Horários
  const [dataSaidaBase, setDataSaidaBase] = useState<string>(() => getTodayBrasilia());
  const [horarioSaidaBase, setHorarioSaidaBase] = useState<string>('06:00');
  const [dataOperacao, setDataOperacao] = useState<string>(() => getTodayBrasilia());
  const [horarioDecolagem, setHorarioDecolagem] = useState<string>('06:00'); // Início da Operação
  const [horarioVooOperacao, setHorarioVooOperacao] = useState<string>('07:00'); // Término da Operação

  // 3. Local da Operação (idêntico às demais unidades)
  const [estadoOperacao, setEstadoOperacao] = useState<string>('MG');
  const [municipioOperacao, setMunicipioOperacao] = useState<string>('');
  const [apenasUmMunicipio, setApenasUmMunicipio] = useState<boolean>(true);
  const [outrosMunicipios, setOutrosMunicipios] = useState<MunicipioOperacaoPolicial[]>([]);
  const [extraUfDraft, setExtraUfDraft] = useState<string>('MG');
  const [extraMunDraft, setExtraMunDraft] = useState<string>('');
  const [municipiosCache, setMunicipiosCache] = useState<Record<string, string[]>>(() => ({
    MG: getCachedMunicipiosPorUF('MG')
  }));
  const [loadingUf, setLoadingUf] = useState<Record<string, boolean>>({});
  const [apoioOutroDepartamento, setApoioOutroDepartamento] = useState<boolean>(false);
  const [departamentosApoio, setDepartamentosApoio] = useState<string[]>([]);

  // 4. Aeronave (máximo 1 por relatório) e Viaturas
  const [aeronaveTipoDraft, setAeronaveTipoDraft] = useState<TipoAeronave | ''>('');
  const [aeronavesSelecionadas, setAeronavesSelecionadas] = useState<AeronaveOperacaoCat[]>([]);
  const [viaturasSelecionadas, setViaturasSelecionadas] = useState<ViaturaOperacaoCat[]>([]);

  // 5. Tripulante Operacional (CAT e COE) + Equipe CAT Solo / Apoio de Aeronave Não Tripulada
  const [teveTripulanteOperacional, setTeveTripulanteOperacional] = useState<boolean>(false);
  const [qtdTripulantesOp, setQtdTripulantesOp] = useState<number>(1);
  const [tripulantesOpSlots, setTripulantesOpSlots] = useState<string[]>(['']);

  const [teveTripulanteOutraUnidade, setTeveTripulanteOutraUnidade] = useState<boolean>(false);
  const [coeUnitDraft, setCoeUnitDraft] = useState<string>('');
  const [coeUserDraft, setCoeUserDraft] = useState<string>('');
  const [tripulantesOutraUnidade, setTripulantesOutraUnidade] = useState<TripulanteOperacionalCat[]>([]);

  const [teveEquipeSolo, setTeveEquipeSolo] = useState<boolean>(false);
  const [equipeSolo, setEquipeSolo] = useState<EquipeSoloOperacaoCat[]>([]);
  const [droneEhComponenteViatura, setDroneEhComponenteViatura] = useState<boolean>(true);
  const [droneEhDaCat, setDroneEhDaCat] = useState<boolean>(true);
  const [droneEhDaCoe, setDroneEhDaCoe] = useState<boolean>(true);
  const [droneCoeUnitDraft, setDroneCoeUnitDraft] = useState<string>('');
  const [droneCoeUserDraft, setDroneCoeUserDraft] = useState<string>('');
  const [droneNomeExternoDraft, setDroneNomeExternoDraft] = useState<string>('');
  const [droneMaspExternoDraft, setDroneMaspExternoDraft] = useState<string>('');
  const [droneDesconhecidoDraft, setDroneDesconhecidoDraft] = useState<boolean>(false);

  // 6. Tipo de Voo
  const [tipoVoo, setTipoVoo] = useState<TipoVooCat>('APOIO OPERACIONAL');
  const [tipoVooOutrosDescricao, setTipoVooOutrosDescricao] = useState<string>('');

  // 7. Embarcado Externo à Unidade (somente com emprego de aeronave)
  const [teveEmbarcadoExterno, setTeveEmbarcadoExterno] = useState<boolean>(false);
  const [embarcadosExternos, setEmbarcadosExternos] = useState<EmbarcadoExternoCat[]>([]);
  const [embTipoDraft, setEmbTipoDraft] = useState<TipoEmbarcadoExternoCat>('SISTEMA');
  const [embEhDaCoeDraft, setEmbEhDaCoeDraft] = useState<boolean>(true);
  const [embDeptIdDraft, setEmbDeptIdDraft] = useState<string>('');
  const [embUnitIdDraft, setEmbUnitIdDraft] = useState<string>('');
  const [embUserIdDraft, setEmbUserIdDraft] = useState<string>('');
  const [embNomeForaDraft, setEmbNomeForaDraft] = useState<string>('');
  const [embMaspForaDraft, setEmbMaspForaDraft] = useState<string>('');

  // 8. Desembarque & Captura / Localização
  const [tripulantesDesembarcaram, setTripulantesDesembarcaram] = useState<boolean>(false);
  const [tripulantesDesembarcadosIds, setTripulantesDesembarcadosIds] = useState<string[]>([]);
  const [participouCapturaLocalizacao, setParticipouCapturaLocalizacao] = useState<boolean>(false);
  const [capturasLocalizacoes, setCapturasLocalizacoes] = useState<CapturaLocalizacaoCatItem[]>([]);
  const [capturaTipoDraft, setCapturaTipoDraft] = useState<TipoCapturaLocalizacaoCat>('Pessoa(s)');
  const [capturaQtdDraft, setCapturaQtdDraft] = useState<string>('1');
  const [capturaDetalhesDraft, setCapturaDetalhesDraft] = useState<string>('');

  // 9. Disparos CAT + Óbitos
  const [teveDisparosCat, setTeveDisparosCat] = useState<boolean>(false);
  const [disparosCat, setDisparosCat] = useState<DisparoOperacaoCat[]>([]);
  const [disparoOrigemDraft, setDisparoOrigemDraft] = useState<'ACERVO' | 'FORA_ACERVO'>('ACERVO');
  const [weaponSearchDraft, setWeaponSearchDraft] = useState<string>('');
  const [selectedWeaponIdDraft, setSelectedWeaponIdDraft] = useState<string>('');
  const [disparoMarcaDraft, setDisparoMarcaDraft] = useState<string>('');
  const [disparoModeloDraft, setDisparoModeloDraft] = useState<string>('');
  const [disparoCalibreDraft, setDisparoCalibreDraft] = useState<string>('');
  const [disparoSerieDraft, setDisparoSerieDraft] = useState<string>('');
  const [disparoQtdTirosDraft, setDisparoQtdTirosDraft] = useState<string>('1');
  const [teveObito, setTeveObito] = useState<boolean>(false);
  const [quantidadeObitos, setQuantidadeObitos] = useState<number>(1);
  const [mesmoDetalhamentoObitos, setMesmoDetalhamentoObitos] = useState<boolean>(true);
  const [obitosDetalhamentos, setObitosDetalhamentos] = useState<string[]>(['']);

  // 10. Sinopse do Voo
  const [sinopseVoo, setSinopseVoo] = useState<string>('');

  // Fetch municípios dinamicamente (IBGE + fallback local)
  const ensureMunicipiosForUF = async (uf: string) => {
    const code = String(uf || '').toUpperCase();
    if (!code) return;
    if (municipiosCache[code] && municipiosCache[code].length > 30) return;
    const cached = getCachedMunicipiosPorUF(code);
    if (cached.length > 0 && !municipiosCache[code]) {
      setMunicipiosCache(prev => ({ ...prev, [code]: cached }));
    }
    setLoadingUf(prev => ({ ...prev, [code]: true }));
    try {
      const list = await fetchMunicipiosPorUF(code);
      setMunicipiosCache(prev => ({ ...prev, [code]: list }));
    } finally {
      setLoadingUf(prev => ({ ...prev, [code]: false }));
    }
  };

  useEffect(() => {
    ensureMunicipiosForUF(estadoOperacao);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estadoOperacao]);

  useEffect(() => {
    ensureMunicipiosForUF(extraUfDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extraUfDraft]);

  const equivalentCatUnitIds = useMemo(
    () => getEquivalentUnitIds(effectiveUnitId, units),
    [effectiveUnitId, units]
  );

  // Lookup lists
  const coeDepartmentId = useMemo(() => {
    const byCodeOrName = departments.find(d =>
      isCoeDepartmentName((d as { code?: string }).code, d.name)
    );
    if (byCodeOrName) return byCodeOrName.id;
    // Fallback: departamento ao qual a própria unidade Coordenação Aerotática pertence
    const ownUnit = units.find(u => u.id === effectiveUnitId);
    return ownUnit?.departmentId || effectiveDeptId || '';
  }, [departments, units, effectiveUnitId, effectiveDeptId]);

  const coeOtherUnits = useMemo(() => {
    return units
      .filter(u => !equivalentCatUnitIds.has(u.id) && coeDepartmentId && u.departmentId === coeDepartmentId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [units, equivalentCatUnitIds, coeDepartmentId]);

  const coeAllUnitsIds = useMemo(() => {
    const set = new Set<string>();
    for (const u of units) {
      if (coeDepartmentId && u.departmentId === coeDepartmentId) {
        set.add(u.id);
      }
    }
    return set;
  }, [units, coeDepartmentId]);

  const catUnitUsers = useMemo(() => {
    return allUsers
      .filter(u => u?.id && (!effectiveUnitId || (u.unitId && equivalentCatUnitIds.has(u.unitId))))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, effectiveUnitId, equivalentCatUnitIds]);

  const catAeronaves = useMemo(() => {
    return storage
      .getAeronaves()
      .filter(a => !effectiveUnitId || a.unitId === effectiveUnitId)
      .sort((a, b) => a.prefixo.localeCompare(b.prefixo, 'pt-BR'));
  }, [effectiveUnitId, dataVersion]);

  const selectedAeronave = aeronavesSelecionadas[0] || null;

  const availableAeronavesByTipo = useMemo(() => {
    if (!aeronaveTipoDraft) return [];
    return catAeronaves.filter(a => a.tipo === aeronaveTipoDraft);
  }, [catAeronaves, aeronaveTipoDraft]);

  // Conflitos de data e horário (data da operação + hora inicial + hora final) contra outros relatórios CAT
  const scheduleConflicts = useMemo(() => {
    const aeronavesMap = new Map<
      string,
      { reportId: string; municipio: string; inicio: string; fim: string }
    >();
    const crewMap = new Map<
      string,
      { reportId: string; municipio: string; inicio: string; fim: string }
    >();
    if (!comEmpregoAeronave || !dataOperacao || !horarioDecolagem || !horarioVooOperacao) {
      return { aeronaves: aeronavesMap, crew: crewMap };
    }
    const allReports = storage.getRelatoriosOperacoesCat();
    for (const r of allReports) {
      if (!r.comEmpregoAeronave) continue;
      if (editingReport && r.id === editingReport.id) continue;
      if (String(r.dataOperacao || '').slice(0, 10) !== String(dataOperacao).slice(0, 10)) continue;
      const rStart = r.horarioDecolagem || '06:00';
      const rEnd = r.horarioVooOperacao || '06:00';
      if (!catTimeRangesOverlap(horarioDecolagem, horarioVooOperacao, rStart, rEnd)) continue;

      const info = {
        reportId: r.id,
        municipio: `${r.municipioOperacao || ''}${r.estadoOperacao ? `/${r.estadoOperacao}` : ''}`,
        inicio: rStart,
        fim: rEnd
      };

      for (const a of r.aeronaves || []) {
        if (a.aeronaveId && !aeronavesMap.has(a.aeronaveId)) {
          aeronavesMap.set(a.aeronaveId, info);
        }
        if (a.pilotoId && !crewMap.has(a.pilotoId)) {
          crewMap.set(a.pilotoId, info);
        }
        if (a.copilotoId && !crewMap.has(a.copilotoId)) {
          crewMap.set(a.copilotoId, info);
        }
      }
      for (const t of r.tripulantesOperacionais || []) {
        if (t.userId && !crewMap.has(t.userId)) {
          crewMap.set(t.userId, info);
        }
      }
    }
    return { aeronaves: aeronavesMap, crew: crewMap };
  }, [comEmpregoAeronave, dataOperacao, horarioDecolagem, horarioVooOperacao, editingReport?.id, dataVersion]);

  const availableViaturas = useMemo(() => {
    const selectedIds = new Set(viaturasSelecionadas.map(v => v.id));
    return storage
      .getViaturas()
      .filter(v => (!effectiveUnitId || v.unitId === effectiveUnitId) && !selectedIds.has(v.id))
      .sort((a, b) => a.placa.localeCompare(b.placa, 'pt-BR'));
  }, [viaturasSelecionadas, effectiveUnitId, dataVersion]);

  // Ocupantes inseridos nas viaturas selecionadas (com placa da viatura)
  const viaturaOcupantesComPlaca = useMemo(() => {
    const map = new Map<
      string,
      { userId: string; name: string; masp: string; cargo?: string; viaturaPlaca: string }
    >();
    for (const v of viaturasSelecionadas) {
      for (const op of v.operadores || []) {
        if (op.userId && !map.has(op.userId)) {
          map.set(op.userId, { ...op, viaturaPlaca: v.placa });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [viaturasSelecionadas]);

  // Operadores Aerotáticos selecionados no relatório (modo COM aeronave)
  const selectedOperadoresAerotaticos = useMemo(() => {
    if (!comEmpregoAeronave || !teveTripulanteOperacional) return [];
    const seen = new Set<string>();
    const list: { userId: string; name: string; masp: string; cargo?: string }[] = [];
    for (const uid of tripulantesOpSlots) {
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      const u = allUsers.find(usr => usr.id === uid);
      if (u) {
        list.push({ userId: u.id, name: u.name, masp: u.masp || '', cargo: u.cargo || '' });
      }
    }
    return list;
  }, [comEmpregoAeronave, teveTripulanteOperacional, tripulantesOpSlots, allUsers]);

  // Departamentos de apoio disponíveis (excluindo os já selecionados)
  const availableDeptsApoio = useMemo(() => {
    const selected = new Set(departamentosApoio.map(d => formatCoeLabelForReports(d)));
    return DEPARTAMENTOS_APOIO_OPERACAO.filter(d => !selected.has(formatCoeLabelForReports(d)));
  }, [departamentosApoio]);

  // Usuários disponíveis da unidade COE selecionada para Piloto de Drone
  const droneCoeUsersForSelectedUnit = useMemo(() => {
    if (!droneCoeUnitDraft) return [];
    const alreadyIds = new Set(equipeSolo.map(s => s.userId).filter(Boolean));
    return allUsers
      .filter(u => u?.id && u.unitId === droneCoeUnitDraft && !alreadyIds.has(u.id))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, droneCoeUnitDraft, equipeSolo]);

  const isHorarioTerminoMenor = useMemo(() => {
    if (!comEmpregoAeronave || !horarioDecolagem || !horarioVooOperacao) return false;
    return parseHHMMToClockMinutes(horarioVooOperacao) < parseHHMMToClockMinutes(horarioDecolagem);
  }, [comEmpregoAeronave, horarioDecolagem, horarioVooOperacao]);

  // Sincroniza pilotos de drone marcados como "Componente da viatura" caso a viatura/integrante seja removido
  useEffect(() => {
    if (!comEmpregoAeronave) return;
    const validViaturaIds = new Set(viaturaOcupantesComPlaca.map(o => o.userId));
    setEquipeSolo(prev => {
      const next = prev.filter(item => {
        if (item.origemDrone === 'VIATURA') {
          return validViaturaIds.has(item.userId);
        }
        return true;
      });
      return next.length === prev.length ? prev : next;
    });
  }, [comEmpregoAeronave, viaturaOcupantesComPlaca]);

  // Sincroniza operadores que desembarcaram caso algum Operador Aerotático seja removido
  useEffect(() => {
    const validIds = new Set(selectedOperadoresAerotaticos.map(o => o.userId));
    setTripulantesDesembarcadosIds(prev => {
      const next = prev.filter(id => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectedOperadoresAerotaticos]);

  // Mapa de armas acauteladas para os usuários selecionados em EQUIPE CAT SOLO (usado no modo SEM aeronave)
  const soloAcauteladasInfo = useMemo(() => {
    const holderByWeaponId = new Map<string, string>();
    if (comEmpregoAeronave) {
      return { holderByWeaponId, soloCount: 0 };
    }
    const soloUserIds = new Set(equipeSolo.map(s => s.userId));
    const soloUserNames = new Set(equipeSolo.map(s => normalizeText(s.name)));
    if (soloUserIds.size === 0) {
      return { holderByWeaponId, soloCount: 0 };
    }

    // 1. Cautelas ativas em ACAUTELAR_ARMAS
    for (const c of storage.getCautelasArmas()) {
      if (
        (c.status === 'AUTORIZADA' || c.status === 'DEVOLUCAO_PENDENTE') &&
        c.weaponId &&
        soloUserIds.has(c.requesterId)
      ) {
        holderByWeaponId.set(c.weaponId, c.requesterName || 'Operador CAT');
      }
    }

    // 2. Saídas diretas em andamento (weaponCustodyHistory sem returnDate)
    for (const w of storage.getAllWeaponsForLookup()) {
      if (holderByWeaponId.has(w.id)) continue;
      if (w.status !== 'Com o Policial' && w.status !== 'Acautelada') continue;
      const openRecord = storage.getWeaponCustodyHistory(w.id).find(h => !h.returnDate);
      if (openRecord && soloUserNames.has(normalizeText(openRecord.custodyUserName))) {
        holderByWeaponId.set(w.id, openRecord.custodyUserName);
      }
    }

    return { holderByWeaponId, soloCount: soloUserIds.size };
  }, [comEmpregoAeronave, equipeSolo, dataVersion]);

  const filteredAcervoWeapons = useMemo(() => {
    const allW = storage.getAllWeaponsForLookup();
    const q = normalizeText(weaponSearchDraft);
    let baseList = allW;
    if (!comEmpregoAeronave) {
      baseList = allW.filter(w => soloAcauteladasInfo.holderByWeaponId.has(w.id));
    } else {
      const unitFiltered = effectiveUnitId ? allW.filter(w => w.unitId === effectiveUnitId) : allW;
      baseList = unitFiltered.length > 0 ? unitFiltered : allW;
    }
    return baseList
      .filter(w => {
        if (!q) return true;
        const holder = soloAcauteladasInfo.holderByWeaponId.get(w.id) || '';
        const hay = normalizeText(
          `${w.serialNumber} ${w.manufacturer} ${w.model} ${w.caliber} ${w.type} ${w.status || ''} ${w.maintenanceReason || ''} ${holder}`
        );
        return hay.includes(q);
      })
      .sort((a, b) => (a.serialNumber || '').localeCompare(b.serialNumber || '', 'pt-BR'));
  }, [weaponSearchDraft, effectiveUnitId, comEmpregoAeronave, soloAcauteladasInfo, dataVersion]);

  const selectedMunicipioKeys = useMemo(() => {
    const set = new Set<string>();
    if (estadoOperacao && municipioOperacao) {
      set.add(`${estadoOperacao}|${municipioOperacao.toLowerCase()}`);
    }
    for (const m of outrosMunicipios) {
      set.add(`${m.uf}|${m.municipio.toLowerCase()}`);
    }
    return set;
  }, [estadoOperacao, municipioOperacao, outrosMunicipios]);

  const municipiosEstadoPrincipal = useMemo(() => {
    return municipiosCache[estadoOperacao] || getCachedMunicipiosPorUF(estadoOperacao);
  }, [municipiosCache, estadoOperacao]);

  const municipiosEstadoExtraDisponiveis = useMemo(() => {
    const all = municipiosCache[extraUfDraft] || getCachedMunicipiosPorUF(extraUfDraft);
    return all.filter(m => !selectedMunicipioKeys.has(`${extraUfDraft}|${m.toLowerCase()}`));
  }, [municipiosCache, extraUfDraft, selectedMunicipioKeys]);

  // Relatórios CAT editáveis dentro dos últimos 3 dias
  const recentEditableReports = useMemo(() => {
    const all = storage.getRelatoriosOperacoesCat();
    return all.filter(r => {
      if (effectiveUnitId && r.unitId && r.unitId !== effectiveUnitId) return false;
      const isCreator = r.criadorId === currentUser.id;
      const isOperator = (r.operadores || []).some(o => o.userId === currentUser.id);
      if (!isCreator && !isOperator) return false;
      return getPolOpRemainingEditMs(r.createdAt, nowMs) > 0;
    });
  }, [dataVersion, effectiveUnitId, currentUser.id, nowMs]);

  const horasTotaisVooCalculado = useMemo(() => {
    return sumFlightHoursHHMM(aeronavesSelecionadas);
  }, [aeronavesSelecionadas]);

  // Populate form for edit
  const populateFormForEdit = (rel: RelatorioOperacaoCat) => {
    setFeedback(null);
    setEditingReport(rel);
    setLinkedPopId(rel.popId || '');
    setLinkedPopCodigo(rel.popCodigo || '');
    setLinkedPopObj(null);
    setComEmpregoAeronave(Boolean(rel.comEmpregoAeronave));
    setDataSaidaBase(String(rel.dataSaidaBase || getTodayBrasilia()).slice(0, 10));
    setHorarioSaidaBase(rel.horarioSaidaBase || rel.horarioDecolagem || '06:00');
    setDataOperacao(String(rel.dataOperacao || getTodayBrasilia()).slice(0, 10));
    setHorarioDecolagem(rel.horarioDecolagem || '06:00');
    setHorarioVooOperacao(rel.horarioVooOperacao || '07:00');
    setDataTerminoOperacao(String(rel.dataTerminoOperacao || rel.dataOperacao || getTodayBrasilia()).slice(0, 10));
    setHoraTerminoOperacao(rel.horaTerminoOperacao || rel.horarioVooOperacao || '');
    setDataRetornoBase(rel.dataRetornoBase ? String(rel.dataRetornoBase).slice(0, 10) : '');
    setHoraRetornoBase(rel.horaRetornoBase || '');
    setLocalEncerramento(rel.localEncerramento || null);
    setLocalEncerramentoNaoListado(Boolean(rel.localEncerramentoNaoListado));
    setLocalEncerramentoMotivoOutro(rel.localEncerramentoMotivoOutro || '');
    setLocalEncerramentoReds(Array.isArray(rel.localEncerramentoReds) ? [...rel.localEncerramentoReds] : []);
    setHorariosDiferentesPop(Boolean(rel.horariosDiferentesPop));
    setMotivoAlteracaoHorariosPop(rel.motivoAlteracaoHorariosPop || '');
    setDistanciaPercorridaKm(rel.distanciaPercorridaKm ?? null);
    setDistanciaSugeridaKm(rel.distanciaSugeridaKm ?? null);
    setDistanciaDetalhes(Array.isArray(rel.distanciaDetalhes) ? rel.distanciaDetalhes : []);
    setTempoViagemIntegralMin(rel.tempoViagemIntegralMin ?? null);
    setHorasDisponiveisOperacao(rel.horasDisponiveisOperacao ?? null);
    setEstadoOperacao(rel.estadoOperacao || 'MG');
    setMunicipioOperacao(rel.municipioOperacao || '');
    setApenasUmMunicipio(Boolean(rel.apenasUmMunicipio));
    setOutrosMunicipios(Array.isArray(rel.outrosMunicipios) ? rel.outrosMunicipios : []);
    const relDeptsApoio = Array.isArray(rel.departamentosApoio) ? rel.departamentosApoio : [];
    setApoioOutroDepartamento(Boolean(rel.apoioOutroDepartamento) && relDeptsApoio.length > 0);
    setDepartamentosApoio(relDeptsApoio);
    setAeronaveTipoDraft('');
    setAeronavesSelecionadas(
      Array.isArray(rel.aeronaves) && rel.aeronaves.length > 0 ? [rel.aeronaves[0]] : []
    );
    setViaturasSelecionadas(Array.isArray(rel.viaturas) ? rel.viaturas : []);
    setTipoVoo(rel.tipoVoo || 'APOIO OPERACIONAL');
    setTipoVooOutrosDescricao(rel.tipoVooOutrosDescricao || '');

    const trips = Array.isArray(rel.tripulantesOperacionais) ? rel.tripulantesOperacionais : [];
    setTeveTripulanteOperacional(Boolean(rel.teveTripulanteOperacional) && trips.length > 0);
    setQtdTripulantesOp(Math.max(1, rel.quantidadeTripulantesOperacionais || trips.length || 1));
    setTripulantesOpSlots(trips.length > 0 ? trips.map(t => t.userId) : ['']);

    const tripsCoe = Array.isArray(rel.tripulantesOutraUnidade) ? rel.tripulantesOutraUnidade : [];
    setTeveTripulanteOutraUnidade(Boolean(rel.teveTripulanteOutraUnidade) && tripsCoe.length > 0);
    setTripulantesOutraUnidade(tripsCoe);

    const solo = Array.isArray(rel.equipeSolo) ? rel.equipeSolo : [];
    setTeveEquipeSolo(Boolean(rel.teveEquipeSolo) && solo.length > 0);
    setEquipeSolo(solo);

    const embs = Array.isArray(rel.embarcadosExternos) ? rel.embarcadosExternos : [];
    setTeveEmbarcadoExterno(Boolean(rel.comEmpregoAeronave) && Boolean(rel.teveEmbarcadoExterno) && embs.length > 0);
    setEmbarcadosExternos(Boolean(rel.comEmpregoAeronave) ? embs : []);

    setTripulantesDesembarcaram(Boolean(rel.tripulantesDesembarcaram));
    if (Boolean(rel.tripulantesDesembarcaram) && trips.length > 0) {
      const hasExplicit = trips.some(t => typeof t.desembarcou === 'boolean');
      setTripulantesDesembarcadosIds(
        hasExplicit ? trips.filter(t => t.desembarcou === true).map(t => t.userId) : trips.map(t => t.userId)
      );
    } else {
      setTripulantesDesembarcadosIds([]);
    }
    setParticipouCapturaLocalizacao(Boolean(rel.participouCapturaLocalizacao));
    setCapturasLocalizacoes(Array.isArray(rel.capturasLocalizacoes) ? rel.capturasLocalizacoes : []);

    const disps = Array.isArray(rel.disparosCat) ? rel.disparosCat : [];
    setTeveDisparosCat(Boolean(rel.teveDisparosCat) && disps.length > 0);
    setDisparosCat(disps);

    const hasObito = Boolean(rel.teveDisparosCat) && Boolean(rel.teveObito);
    const qObitos = Math.max(1, Number(rel.quantidadeObitos) || 1);
    const sameObito = rel.mesmoDetalhamentoObitos === undefined ? true : Boolean(rel.mesmoDetalhamentoObitos);
    const dets = Array.isArray(rel.obitosDetalhamentos) ? rel.obitosDetalhamentos : [];
    setTeveObito(hasObito);
    setQuantidadeObitos(qObitos);
    setMesmoDetalhamentoObitos(qObitos <= 1 ? true : sameObito);
    setObitosDetalhamentos(
      hasObito && dets.length > 0
        ? dets
        : Array.from({ length: sameObito || qObitos <= 1 ? 1 : qObitos }, () => '')
    );

    setSinopseVoo(rel.sinopseVoo || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (editingReportExternal) {
      populateFormForEdit(editingReportExternal);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingReportExternal?.id]);

  const applyPopToForm = (sourcePop: PopOperacional) => {
    setEditingReport(null);
    const popCode = sourcePop.codigoUnico || sourcePop.popReferenciaCodigo || sourcePop.id;
    setLinkedPopId(sourcePop.id);
    setLinkedPopCodigo(popCode);
    setLinkedPopObj(sourcePop);

    const dataOp = String(sourcePop.dataBriefing || sourcePop.dataSaidaUnidade || getTodayBrasilia()).slice(0, 10);
    const dataSaida = String(sourcePop.dataSaidaUnidade || dataOp).slice(0, 10);
    const horaSaida = String(sourcePop.horaSaidaUnidade || sourcePop.horaBriefing || '06:00').slice(0, 5);
    const horaIni = String(sourcePop.horaBriefing || sourcePop.horaSaidaUnidade || '06:00').slice(0, 5);
    setDataSaidaBase(dataSaida);
    setHorarioSaidaBase(horaSaida);
    setDataOperacao(dataOp);
    setHorarioDecolagem(horaIni);
    setDataTerminoOperacao(dataOp);
    setDataRetornoBase('');
    setHoraRetornoBase('');
    if (Array.isArray(sourcePop.locaisEncerramento) && sourcePop.locaisEncerramento.length === 1) {
      setLocalEncerramento(sourcePop.locaisEncerramento[0]);
    } else {
      setLocalEncerramento(null);
    }
    setLocalEncerramentoNaoListado(false);
    setLocalEncerramentoMotivoOutro('');
    setLocalEncerramentoReds([]);
    setHorariosDiferentesPop(false);
    setMotivoAlteracaoHorariosPop('');

    const validCities = (sourcePop.cidadesOperacao || []).filter(c => c && c.municipio);
    if (validCities.length > 0) {
      const uf0 = String(validCities[0].uf || 'MG').toUpperCase();
      setEstadoOperacao(uf0);
      ensureMunicipiosForUF(uf0);
      setMunicipioOperacao(validCities[0].municipio);
      if (validCities.length > 1) {
        setApenasUmMunicipio(false);
        setOutrosMunicipios(
          validCities.slice(1).map(c => ({ uf: String(c.uf || 'MG').toUpperCase(), municipio: c.municipio }))
        );
      } else {
        setApenasUmMunicipio(true);
        setOutrosMunicipios([]);
      }
    } else if (sourcePop.cidadeBriefing) {
      const ufB = String(sourcePop.estadoBriefing || (sourcePop as any).ufBriefing || 'MG').toUpperCase();
      setEstadoOperacao(ufB);
      ensureMunicipiosForUF(ufB);
      setMunicipioOperacao(sourcePop.cidadeBriefing);
      setApenasUmMunicipio(true);
      setOutrosMunicipios([]);
    }

    const deptsApoioPop = Array.from(
      new Set([
        ...(sourcePop.departamentosOperacao || []),
        ...(sourcePop.departamentosApoio || []).map(d => d.departmentName || (d as any).departmentCode || '').filter(Boolean)
      ])
    );
    if (deptsApoioPop.length > 0) {
      setApoioOutroDepartamento(true);
      setDepartamentosApoio(deptsApoioPop);
    }

    const popAircrafts = sourcePop.aeronaves || [];
    if (popAircrafts.length > 0) {
      setComEmpregoAeronave(true);
      const firstAir = popAircrafts[0];
      const catalogAir = storage.getAeronaves().find(a => a.id === firstAir.id || a.prefixo === firstAir.prefixo);
      if (catalogAir) {
        setAeronavesSelecionadas([
          {
            aeronaveId: catalogAir.id,
            tipo: catalogAir.tipo,
            prefixo: catalogAir.prefixo,
            descricao: catalogAir.descricao || '',
            horasVoo: '01:00'
          }
        ]);
      }
    }

    const rawPopVtrs = [
      ...(sourcePop.viaturas || []),
      ...(sourcePop.alvos || []).flatMap(a =>
        (a.equipes || []).flatMap(eq => eq.viaturas || [])
      )
    ];
    const seenVtrPlates = new Set<string>();
    const popVtrs = rawPopVtrs
      .filter(v => {
        if (!v || !v.placa) return false;
        const key = String(v.placa).trim().toUpperCase();
        if (seenVtrPlates.has(key)) return false;
        seenVtrPlates.add(key);
        return true;
      })
      .map(v => ({
        id: v.id || `pop-vtr-${v.placa}`,
        placa: v.placa,
        descricao: v.descricao || '',
        operadores: [],
        tipoApoio: 'Apoio operacional (POP)'
      }));
    setViaturasSelecionadas(popVtrs);

    const demandaLabel =
      Array.isArray(sourcePop.tiposDemanda) && sourcePop.tiposDemanda.length > 0
        ? sourcePop.tiposDemanda.join(', ')
        : sourcePop.tipoDemanda || '';
    const popTitle = sourcePop.tituloPop || (sourcePop as any).titulo || '';
    const sinopseParts = [
      popTitle ? `Operação (${popCode}): ${popTitle}.` : `Operação vinculada ao POP ${popCode}.`,
      demandaLabel ? `Demanda(s): ${demandaLabel}.` : '',
      sourcePop.observacoes || '',
      sourcePop.informacoesComplementares || ''
    ]
      .map(s => s.trim())
      .filter(Boolean);
    setSinopseVoo(sinopseParts.join(' ').slice(0, MAX_SINOPSE_VOO));

    setFeedback({
      type: 'success',
      message: `Dados herdados do POP ${popCode}. Revise os campos editáveis, informe término e retorno à base e finalize a operação.`
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Prefill operational CAT report directly from closed POP
  useEffect(() => {
    if (!popPrefill) return;
    applyPopToForm(popPrefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popPrefill?.id]);

  const resetForm = () => {
    setEditingReport(null);
    setLinkedPopId('');
    setLinkedPopCodigo('');
    setLinkedPopObj(null);
    setDataTerminoOperacao(getTodayBrasilia());
    setHoraTerminoOperacao('');
    setDataRetornoBase(getTodayBrasilia());
    setHoraRetornoBase('');
    setLocalEncerramento(null);
    setLocalEncerramentoNaoListado(false);
    setLocalEncerramentoMotivoOutro('');
    setLocalEncerramentoReds([]);
    setHorariosDiferentesPop(false);
    setMotivoAlteracaoHorariosPop('');
    setDistanciaPercorridaKm(null);
    setDistanciaSugeridaKm(null);
    setDistanciaDetalhes([]);
    setTempoViagemIntegralMin(null);
    setHorasDisponiveisOperacao(null);
    if (onClearPopPrefill) onClearPopPrefill();
    if (onClearExternalEdit) onClearExternalEdit();
    setComEmpregoAeronave(true);
    setDataSaidaBase(getTodayBrasilia());
    setHorarioSaidaBase('06:00');
    setDataOperacao(getTodayBrasilia());
    setHorarioDecolagem('06:00');
    setHorarioVooOperacao('07:00');
    setEstadoOperacao('MG');
    setMunicipioOperacao('');
    setApenasUmMunicipio(true);
    setOutrosMunicipios([]);
    setExtraUfDraft('MG');
    setExtraMunDraft('');
    setApoioOutroDepartamento(false);
    setDepartamentosApoio([]);
    setAeronaveTipoDraft('');
    setAeronavesSelecionadas([]);
    setViaturasSelecionadas([]);
    setTeveTripulanteOperacional(false);
    setQtdTripulantesOp(1);
    setTripulantesOpSlots(['']);
    setTeveTripulanteOutraUnidade(false);
    setCoeUnitDraft('');
    setCoeUserDraft('');
    setTripulantesOutraUnidade([]);
    setTeveEquipeSolo(false);
    setEquipeSolo([]);
    setDroneEhComponenteViatura(true);
    setDroneEhDaCat(true);
    setDroneEhDaCoe(true);
    setDroneCoeUnitDraft('');
    setDroneCoeUserDraft('');
    setDroneNomeExternoDraft('');
    setDroneMaspExternoDraft('');
    setDroneDesconhecidoDraft(false);
    setTipoVoo('APOIO OPERACIONAL');
    setTipoVooOutrosDescricao('');
    setTeveEmbarcadoExterno(false);
    setEmbarcadosExternos([]);
    setEmbTipoDraft('SISTEMA');
    setEmbEhDaCoeDraft(true);
    setEmbDeptIdDraft('');
    setEmbUnitIdDraft('');
    setEmbUserIdDraft('');
    setEmbNomeForaDraft('');
    setEmbMaspForaDraft('');
    setTripulantesDesembarcaram(false);
    setTripulantesDesembarcadosIds([]);
    setParticipouCapturaLocalizacao(false);
    setCapturasLocalizacoes([]);
    setCapturaTipoDraft('Pessoa(s)');
    setCapturaQtdDraft('1');
    setCapturaDetalhesDraft('');
    setTeveDisparosCat(false);
    setDisparosCat([]);
    setDisparoOrigemDraft('ACERVO');
    setWeaponSearchDraft('');
    setSelectedWeaponIdDraft('');
    setDisparoMarcaDraft('');
    setDisparoModeloDraft('');
    setDisparoCalibreDraft('');
    setDisparoSerieDraft('');
    setDisparoQtdTirosDraft('1');
    setTeveObito(false);
    setQuantidadeObitos(1);
    setMesmoDetalhamentoObitos(true);
    setObitosDetalhamentos(['']);
    setSinopseVoo('');
  };

  // Helpers para handlers
  const handleAddOutroMunicipio = () => {
    if (!extraUfDraft || !extraMunDraft) return;
    const key = `${extraUfDraft}|${extraMunDraft.toLowerCase()}`;
    if (selectedMunicipioKeys.has(key)) return;
    setOutrosMunicipios(prev => [...prev, { uf: extraUfDraft, municipio: extraMunDraft }]);
    setExtraMunDraft('');
  };

  const handleAddAeronave = (aeronaveId: string) => {
    if (!aeronaveId) return;
    const found = catAeronaves.find(a => a.id === aeronaveId);
    if (!found) return;
    const conflict = scheduleConflicts.aeronaves.get(found.id);
    if (conflict) {
      setFeedback({
        type: 'error',
        message: `A aeronave ${found.prefixo} já se encontra em outro relatório na data ${formatDateBr(
          dataOperacao
        )} (${conflict.inicio} às ${conflict.fim}${conflict.municipio ? ` — ${conflict.municipio}` : ''}).`
      });
      return;
    }
    setFeedback(null);
    setAeronavesSelecionadas([
      {
        aeronaveId: found.id,
        tipo: found.tipo,
        prefixo: found.prefixo,
        descricao: found.descricao || '',
        horasVoo: ''
      }
    ]);
    // Limpa tripulantes selecionados que não estejam habilitados para a nova aeronave
    setTripulantesOpSlots(prev => prev.map(() => ''));
  };

  const handleUpdateAeronaveField = (aeronaveId: string, patch: Partial<AeronaveOperacaoCat>) => {
    setAeronavesSelecionadas(prev =>
      prev.map(a => (a.aeronaveId === aeronaveId ? { ...a, ...patch } : a))
    );
  };

  const handleSelectPilotoForAeronave = (aeronaveId: string, userId: string) => {
    if (!userId) {
      handleUpdateAeronaveField(aeronaveId, {
        pilotoId: undefined,
        pilotoNome: undefined,
        pilotoMasp: undefined,
        pilotoCargo: undefined
      });
      return;
    }
    const u = allUsers.find(usr => usr.id === userId);
    if (!u) return;
    handleUpdateAeronaveField(aeronaveId, {
      pilotoId: u.id,
      pilotoNome: u.name,
      pilotoMasp: u.masp || '',
      pilotoCargo: u.cargo || ''
    });
  };

  const handleSelectCopilotoForAeronave = (aeronaveId: string, userId: string) => {
    if (!userId) {
      handleUpdateAeronaveField(aeronaveId, {
        copilotoId: undefined,
        copilotoNome: undefined,
        copilotoMasp: undefined,
        copilotoCargo: undefined
      });
      return;
    }
    const u = allUsers.find(usr => usr.id === userId);
    if (!u) return;
    handleUpdateAeronaveField(aeronaveId, {
      copilotoId: u.id,
      copilotoNome: u.name,
      copilotoMasp: u.masp || '',
      copilotoCargo: u.cargo || ''
    });
  };

  const handleAddViatura = (viaturaId: string) => {
    if (!viaturaId) return;
    const found = storage.getViaturas().find(v => v.id === viaturaId);
    if (!found) return;
    if (viaturasSelecionadas.some(v => v.id === found.id)) return;
    setViaturasSelecionadas(prev => [
      ...prev,
      {
        id: found.id,
        placa: found.placa,
        descricao: found.descricao || '',
        operadores: [],
        tipoApoio: ''
      }
    ]);
  };

  const handleAddOperadorToViatura = (viaturaId: string, userId: string) => {
    if (!userId) return;
    const u = catUnitUsers.find(usr => usr.id === userId);
    if (!u) return;
    setViaturasSelecionadas(prev =>
      prev.map(v => {
        if (v.id !== viaturaId) return v;
        if (v.operadores.some(o => o.userId === u.id)) return v;
        return {
          ...v,
          operadores: [
            ...v.operadores,
            { userId: u.id, name: u.name, masp: u.masp || '', cargo: u.cargo || '' }
          ]
        };
      })
    );
  };

  const handleRemoveOperadorFromViatura = (viaturaId: string, userId: string) => {
    setViaturasSelecionadas(prev =>
      prev.map(v =>
        v.id === viaturaId ? { ...v, operadores: v.operadores.filter(o => o.userId !== userId) } : v
      )
    );
  };

  const handleChangeQtdTripulantesOp = (newQtyRaw: number) => {
    const qty = Math.max(1, Math.min(20, newQtyRaw || 1));
    setQtdTripulantesOp(qty);
    setTripulantesOpSlots(prev => {
      const next = [...prev];
      while (next.length < qty) next.push('');
      return next.slice(0, qty);
    });
  };

  const handleAddTripulanteCoe = () => {
    if (!coeUnitDraft || !coeUserDraft) return;
    if (tripulantesOutraUnidade.some(t => t.userId === coeUserDraft)) return;
    const u = allUsers.find(usr => usr.id === coeUserDraft);
    const unitObj = units.find(un => un.id === coeUnitDraft);
    if (!u) return;
    setTripulantesOutraUnidade(prev => [
      ...prev,
      {
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        unitId: unitObj?.id || u.unitId || '',
        unitName: unitObj?.name || '',
        origem: 'COE'
      }
    ]);
    setCoeUserDraft('');
  };

  const handleAddEquipeSolo = (userId: string) => {
    if (!userId) return;
    if (equipeSolo.some(s => s.userId === userId)) return;
    const u = catUnitUsers.find(usr => usr.id === userId);
    if (!u) return;
    setEquipeSolo(prev => [
      ...prev,
      {
        id: `solo-${u.id}`,
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        operacaoSolo: 'Piloto de aeronave não tripulada',
        apoioLogisticoDescricao: ''
      }
    ]);
  };

  const handleAddDroneFromViatura = (userId: string) => {
    if (!userId) return;
    if (equipeSolo.some(s => s.userId === userId)) {
      setFeedback({ type: 'error', message: 'Este integrante já foi adicionado como piloto de drone.' });
      return;
    }
    const found = viaturaOcupantesComPlaca.find(o => o.userId === userId);
    if (!found) return;
    setEquipeSolo(prev => [
      ...prev,
      {
        id: `drone-vtr-${found.userId}`,
        userId: found.userId,
        name: found.name,
        masp: found.masp || '',
        cargo: found.cargo || '',
        operacaoSolo: 'Piloto de aeronave não tripulada',
        origemDrone: 'VIATURA' as OrigemPilotoDroneCat,
        viaturaPlaca: found.viaturaPlaca,
        unitId: effectiveUnitId,
        unitName: activeUnitName,
        desconhecido: false
      }
    ]);
    setFeedback(null);
  };

  const handleAddDroneFromCat = (userId: string) => {
    if (!userId) return;
    if (equipeSolo.some(s => s.userId === userId)) {
      setFeedback({ type: 'error', message: 'Este integrante da CAT já foi adicionado como piloto de drone.' });
      return;
    }
    const u = catUnitUsers.find(usr => usr.id === userId);
    if (!u) return;
    setEquipeSolo(prev => [
      ...prev,
      {
        id: `drone-cat-${u.id}`,
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        operacaoSolo: 'Piloto de aeronave não tripulada',
        origemDrone: 'CAT' as OrigemPilotoDroneCat,
        unitId: effectiveUnitId,
        unitName: activeUnitName,
        desconhecido: false
      }
    ]);
    setFeedback(null);
  };

  const handleAddDroneFromCoe = () => {
    if (!droneCoeUnitDraft || !droneCoeUserDraft) {
      setFeedback({ type: 'error', message: 'Selecione a unidade da Coordenação de Operações Estratégicas e o policial piloto de drone.' });
      return;
    }
    if (equipeSolo.some(s => s.userId === droneCoeUserDraft)) {
      setFeedback({ type: 'error', message: 'Este policial da Coordenação de Operações Estratégicas já foi adicionado como piloto de drone.' });
      return;
    }
    const u = allUsers.find(usr => usr.id === droneCoeUserDraft);
    const unitObj = units.find(un => un.id === droneCoeUnitDraft);
    if (!u) return;
    setEquipeSolo(prev => [
      ...prev,
      {
        id: `drone-coe-${u.id}`,
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        operacaoSolo: 'Piloto de aeronave não tripulada',
        origemDrone: 'COE' as OrigemPilotoDroneCat,
        unitId: unitObj?.id || u.unitId || '',
        unitName: unitObj?.name || '',
        desconhecido: false
      }
    ]);
    setDroneCoeUserDraft('');
    setFeedback(null);
  };

  const handleAddDroneExternoOuDesconhecido = () => {
    if (droneDesconhecidoDraft) {
      if (equipeSolo.some(s => s.desconhecido || s.origemDrone === 'DESCONHECIDO')) {
        setFeedback({ type: 'error', message: 'A opção "DESCONHECIDO" já foi adicionada.' });
        return;
      }
      setEquipeSolo(prev => [
        ...prev,
        {
          id: `drone-desc-${Date.now()}`,
          userId: '',
          name: 'DESCONHECIDO',
          masp: '',
          cargo: '',
          operacaoSolo: 'Piloto de aeronave não tripulada',
          origemDrone: 'DESCONHECIDO' as OrigemPilotoDroneCat,
          desconhecido: true
        }
      ]);
      setDroneDesconhecidoDraft(false);
      setFeedback(null);
      return;
    }

    const nome = droneNomeExternoDraft.trim();
    const masp = droneMaspExternoDraft.trim();
    if (!nome || !masp) {
      setFeedback({
        type: 'error',
        message: 'Informe o nome completo e o MASP do policial ou marque a opção "DESCONHECIDO".'
      });
      return;
    }
    setEquipeSolo(prev => [
      ...prev,
      {
        id: `drone-ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: '',
        name: nome,
        masp,
        cargo: '',
        operacaoSolo: 'Piloto de aeronave não tripulada',
        origemDrone: 'EXTERNO' as OrigemPilotoDroneCat,
        desconhecido: false
      }
    ]);
    setDroneNomeExternoDraft('');
    setDroneMaspExternoDraft('');
    setFeedback(null);
  };

  const handleRemoveEquipeSoloAt = (idxToRemove: number) => {
    setEquipeSolo(prev => prev.filter((_, idx) => idx !== idxToRemove));
  };

  const handleChangeQuantidadeObitos = (newQtyRaw: number) => {
    const qty = Math.max(1, Math.min(99, newQtyRaw || 1));
    setQuantidadeObitos(qty);
    if (qty <= 1) {
      setMesmoDetalhamentoObitos(true);
      setObitosDetalhamentos(prev => [prev[0] || '']);
      return;
    }
    setObitosDetalhamentos(prev => {
      if (mesmoDetalhamentoObitos) return [prev[0] || ''];
      const next = [...prev];
      while (next.length < qty) next.push('');
      return next.slice(0, qty);
    });
  };

  const handleToggleMesmoDetalhamentoObitos = (same: boolean) => {
    setMesmoDetalhamentoObitos(same);
    if (same) {
      setObitosDetalhamentos(prev => [prev[0] || '']);
    } else {
      setObitosDetalhamentos(prev => {
        const next = [...prev];
        while (next.length < quantidadeObitos) next.push('');
        return next.slice(0, quantidadeObitos);
      });
    }
  };

  const handleAddEmbarcadoExterno = () => {
    if (embTipoDraft === 'CHEFIA_VIP') {
      if (embarcadosExternos.some(e => e.tipoEmbarcado === 'CHEFIA_VIP')) {
        setFeedback({
          type: 'error',
          message: `A opção "${CAT_CHEFIA_VIP_LABEL}" já foi adicionada.`
        });
        return;
      }
      setEmbarcadosExternos(prev => [
        ...prev,
        {
          id: `emb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tipoEmbarcado: 'CHEFIA_VIP',
          foraDoSistema: false,
          ehDaCoe: false,
          name: CAT_CHEFIA_VIP_LABEL,
          masp: ''
        }
      ]);
      setFeedback(null);
      return;
    }

    if (embTipoDraft === 'FORA_SISTEMA') {
      const nome = embNomeForaDraft.trim();
      const masp = embMaspForaDraft.trim();
      if (!nome || !masp) {
        setFeedback({ type: 'error', message: 'Informe o nome completo e o MASP do policial de fora do sistema.' });
        return;
      }
      setEmbarcadosExternos(prev => [
        ...prev,
        {
          id: `emb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tipoEmbarcado: 'FORA_SISTEMA',
          foraDoSistema: true,
          ehDaCoe: false,
          name: nome,
          masp
        }
      ]);
      setEmbNomeForaDraft('');
      setEmbMaspForaDraft('');
      setFeedback(null);
      return;
    }

    if (!embUserIdDraft) {
      setFeedback({ type: 'error', message: 'Selecione o policial embarcado antes de adicionar.' });
      return;
    }
    if (embarcadosExternos.some(e => e.tipoEmbarcado !== 'CHEFIA_VIP' && !e.foraDoSistema && e.userId === embUserIdDraft)) {
      setFeedback({ type: 'error', message: 'Este policial já foi adicionado aos embarcados externos.' });
      return;
    }
    const u = allUsers.find(usr => usr.id === embUserIdDraft);
    if (!u) return;
    const uUnit = units.find(un => un.id === u.unitId);
    const uDept = departments.find(d => d.id === (u.departmentId || uUnit?.departmentId));
    setEmbarcadosExternos(prev => [
      ...prev,
      {
        id: `emb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tipoEmbarcado: 'SISTEMA',
        foraDoSistema: false,
        ehDaCoe: embEhDaCoeDraft,
        departmentId: uDept?.id || u.departmentId || '',
        departmentName: uDept?.name || '',
        unitId: uUnit?.id || u.unitId || '',
        unitName: uUnit?.name || '',
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || ''
      }
    ]);
    setEmbUserIdDraft('');
    setFeedback(null);
  };

  const handleAddCaptura = () => {
    const qty = Math.max(1, parseInt(capturaQtdDraft, 10) || 1);
    const precisaDetalhes = capturaTipoDraft === 'Ponto(s)' || capturaTipoDraft === 'Outros';
    const detalhes = precisaDetalhes ? capturaDetalhesDraft.trim() : '';
    if (precisaDetalhes && !detalhes) {
      setFeedback({
        type: 'error',
        message: `Informe os detalhes para "${capturaTipoDraft}" (até ${MAX_CAPTURA_DETALHES} caracteres).`
      });
      return;
    }
    setCapturasLocalizacoes(prev => [
      ...prev,
      {
        tipo: capturaTipoDraft,
        quantidade: qty,
        ...(detalhes ? { detalhes: detalhes.slice(0, MAX_CAPTURA_DETALHES) } : {})
      }
    ]);
    setCapturaQtdDraft('1');
    setCapturaDetalhesDraft('');
    setFeedback(null);
  };

  const handleAddDisparo = () => {
    const qtd = Math.max(1, parseInt(disparoQtdTirosDraft, 10) || 0);
    if (qtd < 1) {
      setFeedback({ type: 'error', message: 'Informe a quantidade de tiros disparados (mínimo 1).' });
      return;
    }

    if (disparoOrigemDraft === 'ACERVO') {
      const w = filteredAcervoWeapons.find(item => item.id === selectedWeaponIdDraft);
      if (!w) {
        setFeedback({ type: 'error', message: 'Selecione uma arma do acervo da unidade.' });
        return;
      }
      setDisparosCat(prev => [
        ...prev,
        {
          id: `disp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          origem: 'ACERVO',
          weaponId: w.id,
          marca: w.manufacturer || '',
          modelo: w.model || '',
          calibre: w.caliber || '',
          numeroSerie: w.serialNumber || '',
          quantidadeTiros: qtd
        }
      ]);
      setSelectedWeaponIdDraft('');
      setWeaponSearchDraft('');
      setDisparoQtdTirosDraft('1');
      setFeedback(null);
      return;
    }

    if (!disparoMarcaDraft.trim() || !disparoModeloDraft.trim() || !disparoSerieDraft.trim()) {
      setFeedback({
        type: 'error',
        message: 'Para arma fora do acervo, informe marca, modelo e número de série.'
      });
      return;
    }
    setDisparosCat(prev => [
      ...prev,
      {
        id: `disp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        origem: 'FORA_ACERVO',
        marca: disparoMarcaDraft.trim(),
        modelo: disparoModeloDraft.trim(),
        calibre: disparoCalibreDraft.trim() || 'N/I',
        numeroSerie: disparoSerieDraft.trim(),
        quantidadeTiros: qtd
      }
    ]);
    setDisparoMarcaDraft('');
    setDisparoModeloDraft('');
    setDisparoCalibreDraft('');
    setDisparoSerieDraft('');
    setDisparoQtdTirosDraft('1');
    setFeedback(null);
  };

  const handleSave = async (shouldPrint: boolean) => {
    setFeedback(null);

    if (!dataSaidaBase || !dataOperacao) {
      setFeedback({ type: 'error', message: 'Informe a data da saída da base e a data da operação.' });
      return;
    }
    if ((comEmpregoAeronave && !horarioSaidaBase) || !horarioDecolagem || !horarioVooOperacao) {
      setFeedback({ type: 'error', message: 'Informe todos os horários da operação.' });
      return;
    }
    if (
      comEmpregoAeronave &&
      parseHHMMToClockMinutes(horarioVooOperacao) < parseHHMMToClockMinutes(horarioDecolagem)
    ) {
      setFeedback({
        type: 'error',
        message: 'O Horário do Término da Operação não pode ser menor que o Horário do Início da Operação.'
      });
      return;
    }
    if (!estadoOperacao || !municipioOperacao) {
      setFeedback({ type: 'error', message: 'Selecione o estado e o município principal da operação.' });
      return;
    }
    if (!apenasUmMunicipio && outrosMunicipios.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Adicione ao menos um município adicional ou marque que a operação ocorreu apenas em um município.'
      });
      return;
    }
    if (apoioOutroDepartamento && departamentosApoio.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Selecione ao menos um departamento de apoio ou marque "Não" em Apoio a outro departamento.'
      });
      return;
    }

    if (comEmpregoAeronave) {
      if (aeronavesSelecionadas.length === 0) {
        setFeedback({ type: 'error', message: 'Selecione a aeronave empregada na operação.' });
        return;
      }
      if (aeronavesSelecionadas.length > 1) {
        setFeedback({ type: 'error', message: 'Selecione apenas uma aeronave por relatório de operação CAT.' });
        return;
      }
      const a = aeronavesSelecionadas[0];
      const aeroConflict = scheduleConflicts.aeronaves.get(a.aeronaveId);
      if (aeroConflict) {
        setFeedback({
          type: 'error',
          message: `Conflito de agenda: a aeronave ${a.prefixo} já está em outro relatório na data ${formatDateBr(
            dataOperacao
          )} (${aeroConflict.inicio} às ${aeroConflict.fim}${aeroConflict.municipio ? ` — ${aeroConflict.municipio}` : ''}).`
        });
        return;
      }
      if (!a.pilotoId) {
        setFeedback({
          type: 'error',
          message: `Selecione o Piloto habilitado para a aeronave ${a.tipo} ${a.prefixo}.`
        });
        return;
      }
      const pilotoConflict = scheduleConflicts.crew.get(a.pilotoId);
      if (pilotoConflict) {
        setFeedback({
          type: 'error',
          message: `Conflito de agenda: o Piloto ${a.pilotoNome || ''} já consta em outro relatório no horário ${pilotoConflict.inicio} às ${pilotoConflict.fim}.`
        });
        return;
      }
      if (a.copilotoId) {
        const copilotoConflict = scheduleConflicts.crew.get(a.copilotoId);
        if (copilotoConflict) {
          setFeedback({
            type: 'error',
            message: `Conflito de agenda: o Copiloto ${a.copilotoNome || ''} já consta em outro relatório no horário ${copilotoConflict.inicio} às ${copilotoConflict.fim}.`
          });
          return;
        }
      }
      if (!isValidHHMM(a.horasVoo)) {
        setFeedback({
          type: 'error',
          message: `Informe as horas de voo no formato HH:mm para a aeronave ${a.tipo} ${a.prefixo} (ex.: 01:30).`
        });
        return;
      }
      if (tipoVoo === 'OUTROS TIPOS' && !tipoVooOutrosDescricao.trim()) {
        setFeedback({ type: 'error', message: 'Descreva o tipo de voo ao selecionar "OUTROS TIPOS".' });
        return;
      }
    }

    for (const v of viaturasSelecionadas) {
      if (!v.operadores || v.operadores.length === 0) {
        setFeedback({
          type: 'error',
          message: `Selecione ao menos um usuário que estava na viatura ${v.placa}.`
        });
        return;
      }
      if (!v.tipoApoio.trim()) {
        setFeedback({
          type: 'error',
          message: `Informe o tipo de apoio prestado pela viatura ${v.placa}.`
        });
        return;
      }
    }

    const tripulantesCatResolvidos: TripulanteOperacionalCat[] = [];
    if (comEmpregoAeronave && teveTripulanteOperacional) {
      const seen = new Set<string>();
      for (const uid of tripulantesOpSlots) {
        if (!uid) {
          setFeedback({
            type: 'error',
            message: 'Selecione todos os tripulantes operacionais indicados ou ajuste a quantidade.'
          });
          return;
        }
        const tripConflict = scheduleConflicts.crew.get(uid);
        if (tripConflict) {
          const usrObj = allUsers.find(usr => usr.id === uid);
          setFeedback({
            type: 'error',
            message: `Conflito de agenda: o Operador Aerotático ${usrObj?.name || ''} já consta em outro relatório no horário ${tripConflict.inicio} às ${tripConflict.fim}.`
          });
          return;
        }
        if (seen.has(uid)) continue;
        seen.add(uid);
        const u = allUsers.find(usr => usr.id === uid);
        if (u) {
          tripulantesCatResolvidos.push({
            userId: u.id,
            name: u.name,
            masp: u.masp || '',
            cargo: u.cargo || '',
            unitId: u.unitId || effectiveUnitId,
            unitName: activeUnitName,
            origem: 'CAT',
            desembarcou: Boolean(
              comEmpregoAeronave && tripulantesDesembarcaram && tripulantesDesembarcadosIds.includes(u.id)
            )
          });
        }
      }
    }

    if (
      comEmpregoAeronave &&
      tripulantesDesembarcaram &&
      tripulantesCatResolvidos.length > 0 &&
      !tripulantesCatResolvidos.some(t => t.desembarcou)
    ) {
      setFeedback({
        type: 'error',
        message: 'Selecione ao menos um Operador Aerotático que desceu da aeronave.'
      });
      return;
    }

    if (comEmpregoAeronave && teveTripulanteOutraUnidade && tripulantesOutraUnidade.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Adicione ao menos um tripulante de outra unidade (Coordenação de Operações Estratégicas) ou marque "Não".'
      });
      return;
    }

    if (teveEquipeSolo) {
      if (equipeSolo.length === 0) {
        setFeedback({
          type: 'error',
          message: comEmpregoAeronave
            ? 'Informe ao menos um Piloto de aeronave não tripulada ou marque "Não".'
            : 'Selecione ao menos um operador em EQUIPE CAT SOLO ou marque "Não".'
        });
        return;
      }
      if (!comEmpregoAeronave) {
        for (const s of equipeSolo) {
          if (s.operacaoSolo === 'Apoio logístico' && !(s.apoioLogisticoDescricao || '').trim()) {
            setFeedback({
              type: 'error',
              message: `Informe o tipo de apoio logístico prestado por ${s.name}.`
            });
            return;
          }
        }
      }
    }

    if (comEmpregoAeronave && teveEmbarcadoExterno && embarcadosExternos.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Adicione ao menos um embarcado externo ou marque "Não".'
      });
      return;
    }

    if (comEmpregoAeronave && participouCapturaLocalizacao && capturasLocalizacoes.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Adicione ao menos um item de captura/localização ou marque "Não".'
      });
      return;
    }

    if (teveDisparosCat && disparosCat.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Adicione ao menos uma arma com disparos ou marque "Não".'
      });
      return;
    }

    const expectedObitoCount = teveDisparosCat && teveObito
      ? (quantidadeObitos <= 1 || mesmoDetalhamentoObitos ? 1 : quantidadeObitos)
      : 0;
    const obitosDetalhamentosLimpos =
      teveDisparosCat && teveObito
        ? Array.from({ length: expectedObitoCount }, (_, i) =>
            String(obitosDetalhamentos[i] || '').trim().slice(0, MAX_OBITO_DETALHES)
          )
        : [];
    if (teveDisparosCat && teveObito) {
      if (quantidadeObitos < 1) {
        setFeedback({ type: 'error', message: 'Informe a quantidade de óbitos (mínimo 1).' });
        return;
      }
      if (obitosDetalhamentosLimpos.some(txt => !txt)) {
        setFeedback({
          type: 'error',
          message: 'Preencha o detalhamento da ação que resultou no(s) óbito(s) (até 500 caracteres).'
        });
        return;
      }
    }

    if (linkedPopObj && localEncerramentoNaoListado && !localEncerramentoMotivoOutro.trim()) {
      setFeedback({
        type: 'error',
        message: 'Informe a justificativa do encerramento em unidade não listada no POP (máx. 300 caracteres).'
      });
      return;
    }
    if (linkedPopObj && horariosDiferentesPop && !motivoAlteracaoHorariosPop.trim()) {
      setFeedback({
        type: 'error',
        message: 'Informe a justificativa para os horários / datas diferentes do POP (máx. 300 caracteres).'
      });
      return;
    }

    if (!sinopseVoo.trim()) {
      setFeedback({
        type: 'error',
        message: comEmpregoAeronave
          ? 'Preencha a Sinopse do Voo (até 1000 caracteres).'
          : 'Preencha a Sinopse da Operação (até 1000 caracteres).'
      });
      return;
    }

    const payload: Partial<RelatorioOperacaoCat> = {
      comEmpregoAeronave,
      dataSaidaBase,
      horarioSaidaBase: comEmpregoAeronave ? horarioSaidaBase : horarioDecolagem,
      dataOperacao,
      horarioDecolagem,
      horarioVooOperacao,
      estadoOperacao,
      municipioOperacao,
      apenasUmMunicipio,
      outrosMunicipios: apenasUmMunicipio ? [] : outrosMunicipios,
      apoioOutroDepartamento,
      departamentosApoio: apoioOutroDepartamento ? departamentosApoio : [],
      aeronaves: comEmpregoAeronave ? aeronavesSelecionadas.slice(0, 1) : [],
      horasTotaisVoo: comEmpregoAeronave ? horasTotaisVooCalculado : '00:00',
      viaturas: viaturasSelecionadas,
      tipoVoo: comEmpregoAeronave ? tipoVoo : undefined,
      tipoVooOutrosDescricao:
        comEmpregoAeronave && tipoVoo === 'OUTROS TIPOS' ? tipoVooOutrosDescricao.trim() : '',
      teveTripulanteOperacional: comEmpregoAeronave && teveTripulanteOperacional,
      quantidadeTripulantesOperacionais:
        comEmpregoAeronave && teveTripulanteOperacional ? tripulantesCatResolvidos.length : 0,
      tripulantesOperacionais: comEmpregoAeronave && teveTripulanteOperacional ? tripulantesCatResolvidos : [],
      teveTripulanteOutraUnidade: comEmpregoAeronave && teveTripulanteOutraUnidade,
      tripulantesOutraUnidade:
        comEmpregoAeronave && teveTripulanteOutraUnidade ? tripulantesOutraUnidade : [],
      teveEquipeSolo,
      equipeSolo: teveEquipeSolo ? equipeSolo : [],
      teveEmbarcadoExterno: comEmpregoAeronave && teveEmbarcadoExterno,
      embarcadosExternos: comEmpregoAeronave && teveEmbarcadoExterno ? embarcadosExternos : [],
      tripulantesDesembarcaram: comEmpregoAeronave && tripulantesDesembarcaram,
      participouCapturaLocalizacao: comEmpregoAeronave && participouCapturaLocalizacao,
      capturasLocalizacoes:
        comEmpregoAeronave && participouCapturaLocalizacao ? capturasLocalizacoes : [],
      teveDisparosCat,
      disparosCat: teveDisparosCat ? disparosCat : [],
      teveObito: teveDisparosCat && teveObito,
      quantidadeObitos: teveDisparosCat && teveObito ? quantidadeObitos : 0,
      mesmoDetalhamentoObitos:
        teveDisparosCat && teveObito ? (quantidadeObitos <= 1 ? true : mesmoDetalhamentoObitos) : true,
      obitosDetalhamentos: obitosDetalhamentosLimpos,
      sinopseVoo: sinopseVoo.trim().slice(0, MAX_SINOPSE_VOO),
      departmentId: effectiveDeptId,
      unitId: effectiveUnitId,
      unitName: activeUnitName,
      popId: linkedPopId || undefined,
      popCodigo: linkedPopCodigo || undefined,
      dataTerminoOperacao: dataTerminoOperacao || undefined,
      horaTerminoOperacao: horaTerminoOperacao || horarioVooOperacao || undefined,
      dataRetornoBase: dataRetornoBase || undefined,
      horaRetornoBase: horaRetornoBase || undefined,
      localEncerramento: localEncerramentoNaoListado ? null : localEncerramento || null,
      localEncerramentoNaoListado: Boolean(linkedPopObj && localEncerramentoNaoListado),
      localEncerramentoMotivoOutro:
        linkedPopObj && localEncerramentoNaoListado
          ? localEncerramentoMotivoOutro.trim().slice(0, 300)
          : '',
      localEncerramentoReds,
      horariosDiferentesPop: Boolean(linkedPopObj && horariosDiferentesPop),
      motivoAlteracaoHorariosPop:
        linkedPopObj && horariosDiferentesPop
          ? motivoAlteracaoHorariosPop.trim().slice(0, 300)
          : '',
      distanciaPercorridaKm: distanciaPercorridaKm ?? null,
      distanciaSugeridaKm: distanciaSugeridaKm ?? null,
      distanciaDetalhes,
      tempoViagemIntegralMin: tempoViagemIntegralMin ?? null,
      horasDisponiveisOperacao: horasDisponiveisOperacao ?? null
    };

    setIsSubmitting(true);
    try {
      const res = editingReport
        ? await storage.updateRelatorioOperacaoCat(editingReport.id, payload)
        : await storage.saveRelatorioOperacaoCat(payload);

      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao salvar relatório de operação CAT.' });
        return;
      }

      const savedId = editingReport
        ? editingReport.id
        : 'id' in res
        ? res.id
        : res.data?.id;
      const savedReport =
        res.data || storage.getRelatoriosOperacoesCat().find(r => r.id === savedId);
      const popClosureMsg = (res.data as any)?.popClosureResult?.message;

      setFeedback({
        type: 'success',
        message: editingReport
          ? 'Relatório de operação CAT atualizado com sucesso!'
          : popClosureMsg
          ? `Operação CAT registrada com sucesso! ${popClosureMsg}`
          : 'Relatório de operação CAT registrado com sucesso!'
      });

      resetForm();
      if (onSaved) onSaved();

      if (shouldPrint && savedReport) {
        printRelatorioOperacaoCat(savedReport, units, departments, activeUnitName, activeDeptName, currentUser);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRecent = async (id: string) => {
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await storage.deleteRelatorioOperacaoCat(id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao excluir relatório CAT.' });
        return;
      }
      setConfirmDeleteId(null);
      if (editingReport?.id === id) resetForm();
      if (onSaved) onSaved();
      setFeedback({ type: 'success', message: 'Relatório de operação CAT excluído com sucesso.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filtered users for Embarcado Externo
  const embCoeUsers = useMemo(() => {
    return allUsers
      .filter(u => u?.id && u.unitId && coeAllUnitsIds.has(u.unitId) && u.unitId !== effectiveUnitId)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, coeAllUnitsIds, effectiveUnitId]);

  const embUnitsForDept = useMemo(() => {
    if (!embDeptIdDraft) return [];
    return units
      .filter(u => u.departmentId === embDeptIdDraft && u.id !== effectiveUnitId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [units, embDeptIdDraft, effectiveUnitId]);

  const embUsersForUnit = useMemo(() => {
    if (!embUnitIdDraft) return [];
    return allUsers
      .filter(u => u?.id && u.unitId === embUnitIdDraft)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, embUnitIdDraft]);

  const coeUsersForSelectedUnit = useMemo(() => {
    if (!coeUnitDraft) return [];
    const already = new Set(tripulantesOutraUnidade.map(t => t.userId));
    return allUsers
      .filter(u => u?.id && u.unitId === coeUnitDraft && !already.has(u.id))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, coeUnitDraft, tripulantesOutraUnidade]);

  return (
    <div className="space-y-5">
      {/* Feedback (Alerta padrão do sistema — 3 segundos) */}
      {feedback && (
        <TopLayerAlert
          key={feedback.id}
          type={feedback.type}
          message={feedback.message}
          autoHideMs={3000}
          onClose={() => setFeedback(null)}
        />
      )}

      {/* Relatórios recentes editáveis (janela de 3 dias) */}
      {recentEditableReports.length > 0 && (
        <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <Clock className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">
                Relatórios de Operações CAT Recentes (Editáveis por 3 dias)
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">{recentEditableReports.length} registro(s)</span>
          </div>
          <div className="space-y-2">
            {recentEditableReports.map(r => {
              const remMs = getPolOpRemainingEditMs(r.createdAt, nowMs);
              const prefixos = (r.aeronaves || []).map(a => a.prefixo).join(', ');
              return (
                <div
                  key={r.id}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-100">{formatDateBr(r.dataOperacao)}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                        {r.municipioOperacao}/{r.estadoOperacao}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold">
                        {r.comEmpregoAeronave ? `Com Aeronave${prefixos ? ` (${prefixos})` : ''}` : 'Sem Aeronave'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono">
                        Edição: {formatRemainingCountdown(remMs)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => populateFormForEdit(r)}
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center space-x-1"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printRelatorioOperacaoCat(r, units, departments, activeUnitName, activeDeptName, currentUser)
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center space-x-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Imprimir</span>
                    </button>
                    {confirmDeleteId === r.id ? (
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleDeleteRecent(r.id)}
                          className="px-2 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px]"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-bold text-[11px]"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(r.id)}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30"
                        title="Excluir relatório"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* FORMULÁRIO PRINCIPAL CAT */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-black text-slate-100 uppercase tracking-wider flex items-center space-x-2">
              <Plane className="w-4 h-4 text-amber-400" />
              <span>
                {editingReport
                  ? 'Editar Relatório de Operação — Unidade CAT'
                  : 'Novo Relatório de Operação — Unidade CAT'}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Unidade: <strong className="text-slate-200">{activeUnitName}</strong> • Digitador:{' '}
              <strong className="text-slate-200">{currentUser.name}</strong> (MASP:{' '}
              {currentUser.masp ? formatMasp(currentUser.masp) : 'N/A'})
            </p>
          </div>
          {editingReport && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center space-x-1 self-start"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancelar Edição</span>
            </button>
          )}
        </div>

        {(linkedPopId || linkedPopCodigo) && (
          <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <span className="font-black text-amber-300 uppercase tracking-wide">
                  Vinculado ao POP: <span className="font-mono text-amber-200">{linkedPopCodigo || linkedPopId}</span>
                </span>
                <p className="text-[11px] text-amber-200/80">
                  Os dados do POP encerrado foram herdados automaticamente. Todos os campos permanecem editáveis antes de salvar.
                </p>
              </div>
            </div>
            {!editingReport && (
              <button
                type="button"
                onClick={() => {
                  setLinkedPopId('');
                  setLinkedPopCodigo('');
                  setLinkedPopObj(null);
                  setLocalEncerramentoNaoListado(false);
                  setLocalEncerramentoMotivoOutro('');
                  setHorariosDiferentesPop(false);
                  setMotivoAlteracaoHorariosPop('');
                  if (onClearPopPrefill) onClearPopPrefill();
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold"
              >
                Desvincular POP
              </button>
            )}
          </div>
        )}

        <OperacaoPopLogisticaSection
          currentUser={currentUser}
          activeUnit={activeUnitObj}
          linkedPop={linkedPopObj}
          onSelectPop={applyPopToForm}
          onUnlinkPop={() => {
            setLinkedPopId('');
            setLinkedPopCodigo('');
            setLinkedPopObj(null);
            setLocalEncerramentoNaoListado(false);
            setLocalEncerramentoMotivoOutro('');
            setHorariosDiferentesPop(false);
            setMotivoAlteracaoHorariosPop('');
            if (onClearPopPrefill) onClearPopPrefill();
          }}
          dataSaidaBase={dataSaidaBase}
          horaSaidaBase={comEmpregoAeronave ? horarioSaidaBase : horarioDecolagem}
          dataTerminoOperacao={dataTerminoOperacao}
          horaTerminoOperacao={horaTerminoOperacao}
          onChangeTermino={(d, h) => {
            setDataTerminoOperacao(d);
            setHoraTerminoOperacao(h);
          }}
          dataRetornoBase={dataRetornoBase}
          horaRetornoBase={horaRetornoBase}
          onChangeRetorno={(d, h) => {
            setDataRetornoBase(d);
            setHoraRetornoBase(h);
          }}
          localEncerramento={localEncerramento}
          onChangeLocalEncerramento={setLocalEncerramento}
          localEncerramentoNaoListado={localEncerramentoNaoListado}
          localEncerramentoMotivoOutro={localEncerramentoMotivoOutro}
          onChangeLocalEncerramentoOutro={(naoListado, motivo) => {
            setLocalEncerramentoNaoListado(naoListado);
            setLocalEncerramentoMotivoOutro(motivo);
          }}
          localEncerramentoReds={localEncerramentoReds}
          onChangeLocalEncerramentoReds={setLocalEncerramentoReds}
          horariosDiferentesPop={horariosDiferentesPop}
          motivoAlteracaoHorariosPop={motivoAlteracaoHorariosPop}
          onChangeHorariosDiferentesPop={(dif, motivo) => {
            setHorariosDiferentesPop(dif);
            setMotivoAlteracaoHorariosPop(motivo);
          }}
          distanciaPercorridaKm={distanciaPercorridaKm}
          distanciaSugeridaKm={distanciaSugeridaKm}
          distanciaDetalhes={distanciaDetalhes}
          onChangeDistancia={(perc, sug, det) => {
            setDistanciaPercorridaKm(perc);
            setDistanciaSugeridaKm(sug);
            setDistanciaDetalhes(det);
          }}
          onChangeTempo={(mins, hrs) => {
            setTempoViagemIntegralMin(mins);
            setHorasDisponiveisOperacao(hrs);
          }}
        />

        {/* =============================================================== */}
        {/* BLOCO 1 (TOPO ANTES DE DATA E HORA): EMPREGO DE AERONAVE         */}
        {/* =============================================================== */}
        <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-4 space-y-3">
          <label className="block text-[11px] font-black uppercase tracking-wider text-amber-300">
            Modalidade da Operação (Emprego de Aeronave)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                if (!comEmpregoAeronave) {
                  setComEmpregoAeronave(true);
                  setEquipeSolo([]);
                  setTeveEquipeSolo(false);
                }
              }}
              className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-center space-x-2 transition ${
                comEmpregoAeronave
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
              }`}
            >
              <Plane className="w-4 h-4" />
              <span>Com emprego de aeronave</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (comEmpregoAeronave) {
                  setComEmpregoAeronave(false);
                  setAeronavesSelecionadas([]);
                  setAeronaveTipoDraft('');
                  setTeveEmbarcadoExterno(false);
                  setEmbarcadosExternos([]);
                  setEquipeSolo([]);
                  setTeveEquipeSolo(true);
                }
              }}
              className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-center space-x-2 transition ${
                !comEmpregoAeronave
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
              }`}
            >
              <Car className="w-4 h-4" />
              <span>Sem emprego de aeronave</span>
            </button>
          </div>
          {!comEmpregoAeronave && (
            <p className="text-[11px] text-slate-400">
              Modo sem emprego de aeronave ativo: campos exclusivos de aeronave, pilotos, tripulação aérea, embarcados externos, tipo de voo e horas de voo permanecem ocultos.
            </p>
          )}
        </div>

        {/* =============================================================== */}
        {/* BLOCO 2: DATAS E HORÁRIOS                                       */}
        {/* =============================================================== */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
            <Calendar className="w-4 h-4 text-amber-400" />
            <span>Datas e Horários</span>
          </div>
          {comEmpregoAeronave ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Data da Saída da Base *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="date"
                  value={dataSaidaBase}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => setDataSaidaBase(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Hora da Saída da Base *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="time"
                  value={horarioSaidaBase}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => setHorarioSaidaBase(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Data da Operação *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="date"
                  value={dataOperacao}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => setDataOperacao(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Horário do Início da Operação *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="time"
                  value={horarioDecolagem}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => {
                    const nextStart = e.target.value;
                    setHorarioDecolagem(nextStart);
                    if (
                      nextStart &&
                      horarioVooOperacao &&
                      parseHHMMToClockMinutes(horarioVooOperacao) < parseHHMMToClockMinutes(nextStart)
                    ) {
                      setFeedback({
                        type: 'error',
                        message:
                          'O Horário do Término da Operação não pode ser menor que o Horário do Início da Operação.'
                      });
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Horário do Término da Operação *
                </label>
                <input
                  type="time"
                  min={horarioDecolagem || undefined}
                  value={horarioVooOperacao}
                  onChange={e => {
                    const nextEnd = e.target.value;
                    setHorarioVooOperacao(nextEnd);
                    if (
                      nextEnd &&
                      horarioDecolagem &&
                      parseHHMMToClockMinutes(nextEnd) < parseHHMMToClockMinutes(horarioDecolagem)
                    ) {
                      setFeedback({
                        type: 'error',
                        message:
                          'O Horário do Término da Operação não pode ser menor que o Horário do Início da Operação.'
                      });
                    }
                  }}
                  className={`w-full bg-slate-950 border ${
                    isHorarioTerminoMenor ? 'border-red-500 text-red-200' : 'border-slate-700 text-slate-100'
                  } rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500`}
                />
                {isHorarioTerminoMenor && (
                  <p className="text-[10px] text-red-400 mt-1 font-semibold">
                    Não pode ser menor que o Horário do Início ({horarioDecolagem}).
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Data da Saída da Base *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="date"
                  value={dataSaidaBase}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => setDataSaidaBase(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Data da Operação *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="date"
                  value={dataOperacao}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => setDataOperacao(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Horário de Saída da Base *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}
                </label>
                <input
                  type="time"
                  value={horarioDecolagem}
                  disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                  onChange={e => setHorarioDecolagem(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Horário da Operação *
                </label>
                <input
                  type="time"
                  value={horarioVooOperacao}
                  onChange={e => setHorarioVooOperacao(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* =============================================================== */}
        {/* BLOCO 3: LOCAL DA OPERAÇÃO (IDÊNTICO ÀS DEMAIS UNIDADES)        */}
        {/* =============================================================== */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
            <MapPin className="w-4 h-4 text-amber-400" />
            <span>Local da Operação</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Estado da Operação *
              </label>
              <select
                value={estadoOperacao}
                onChange={e => {
                  setEstadoOperacao(e.target.value);
                  setMunicipioOperacao('');
                }}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                {ESTADOS_BR.map(uf => (
                  <option key={uf.sigla} value={uf.sigla}>
                    {uf.sigla} — {uf.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Município da Operação * {loadingUf[estadoOperacao] ? '(carregando...)' : ''}
              </label>
              <select
                value={municipioOperacao}
                onChange={e => setMunicipioOperacao(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">Selecione o município...</option>
                {municipiosEstadoPrincipal.map(mun => (
                  <option key={mun} value={mun}>
                    {mun}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Operação apenas em um município?
              </label>
              <select
                value={apenasUmMunicipio ? 'SIM' : 'NAO'}
                onChange={e => {
                  const isSingle = e.target.value === 'SIM';
                  setApenasUmMunicipio(isSingle);
                  if (isSingle) setOutrosMunicipios([]);
                }}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="SIM">
                  Sim, somente {municipioOperacao || 'o município selecionado'}
                </option>
                <option value="NAO">Não, teve outro(s) município(s)</option>
              </select>
            </div>
          </div>

          {!apenasUmMunicipio && (
            <div className="pt-2 border-t border-slate-800 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Outro Estado
                  </label>
                  <select
                    value={extraUfDraft}
                    onChange={e => {
                      setExtraUfDraft(e.target.value);
                      setExtraMunDraft('');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  >
                    {ESTADOS_BR.map(uf => (
                      <option key={uf.sigla} value={uf.sigla}>
                        {uf.sigla} — {uf.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Outro Município {loadingUf[extraUfDraft] ? '(carregando...)' : ''}
                  </label>
                  <select
                    value={extraMunDraft}
                    onChange={e => setExtraMunDraft(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="">Selecione o município...</option>
                    {municipiosEstadoExtraDisponiveis.map(mun => (
                      <option key={mun} value={mun}>
                        {mun}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleAddOutroMunicipio}
                  disabled={!extraMunDraft}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5 disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar Município</span>
                </button>
              </div>

              {outrosMunicipios.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {outrosMunicipios.map((m, idx) => (
                    <span
                      key={`${m.uf}-${m.municipio}-${idx}`}
                      className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px] font-semibold"
                    >
                      <span>
                        {m.municipio}/{m.uf}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOutrosMunicipios(prev => prev.filter((_, i) => i !== idx))}
                        className="hover:text-red-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Apoio a outro departamento? (mesma lógica das demais unidades) */}
          <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Apoio a outro departamento?
                </label>
                <select
                  value={apoioOutroDepartamento ? 'SIM' : 'NAO'}
                  onChange={e => {
                    const yes = e.target.value === 'SIM';
                    setApoioOutroDepartamento(yes);
                    if (!yes) setDepartamentosApoio([]);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value="NAO">Não</option>
                  <option value="SIM">Sim</option>
                </select>
              </div>

              {apoioOutroDepartamento && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">
                    Departamento(s) do Estado Apoiado(s) (pode selecionar mais de um) *
                  </label>
                  <select
                    value=""
                    onChange={e => {
                      const val = e.target.value;
                      if (val && !departamentosApoio.includes(val)) {
                        setDepartamentosApoio(prev => [...prev, val]);
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="">+ Selecionar departamento de apoio...</option>
                    {availableDeptsApoio.map(dept => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {apoioOutroDepartamento && departamentosApoio.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {departamentosApoio.map(d => (
                  <span
                    key={d}
                    className="inline-flex items-center space-x-1.5 bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <span>{formatCoeLabelForReports(d)}</span>
                    <button
                      type="button"
                      onClick={() => setDepartamentosApoio(prev => prev.filter(x => x !== d))}
                      className="hover:text-red-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* =============================================================== */}
        {/* BLOCO 4: AERONAVE UTILIZADA & VIATURA UTILIZADA (MESMA DIV)     */}
        {/* =============================================================== */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-5">
          {/* Sub-bloco 4A: Aeronave Utilizada (somente com emprego de aeronave — apenas 1 por relatório) */}
          {comEmpregoAeronave && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-amber-300">
                  <Plane className="w-4 h-4" />
                  <span>Aeronave Utilizada (1 aeronave por relatório)</span>
                </div>
              </div>

              {catAeronaves.length === 0 ? (
                <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                  Nenhuma aeronave cadastrada para a unidade CAT. Cadastre aeronaves no módulo Departamentos e Unidades.
                </p>
              ) : !selectedAeronave ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Tipo da Aeronave *
                    </label>
                    <select
                      value={aeronaveTipoDraft}
                      onChange={e => setAeronaveTipoDraft(e.target.value as TipoAeronave | '')}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    >
                      <option value="">Selecione o tipo (Avião / Helicóptero)...</option>
                      <option value="AVIÃO">AVIÃO</option>
                      <option value="HELICÓPTERO">HELICÓPTERO</option>
                    </select>
                  </div>

                  {aeronaveTipoDraft && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Prefixo da Aeronave ({aeronaveTipoDraft}) *
                      </label>
                      <select
                        value=""
                        onChange={e => handleAddAeronave(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      >
                        <option value="">
                          {availableAeronavesByTipo.length === 0
                            ? 'Nenhum prefixo cadastrado para este tipo'
                            : 'Selecione o prefixo da aeronave...'}
                        </option>
                        {availableAeronavesByTipo.map(a => {
                          const conflict = scheduleConflicts.aeronaves.get(a.id);
                          return (
                            <option key={a.id} value={a.id} disabled={Boolean(conflict)}>
                              {a.prefixo} {a.descricao ? `— ${a.descricao}` : ''}
                              {conflict
                                ? ` (INDISPONÍVEL — em outro relatório ${conflict.inicio}–${conflict.fim})`
                                : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs">
                    <div className="flex items-center space-x-2">
                      <Plane className="w-4 h-4 text-amber-400" />
                      <span className="font-bold text-amber-200">{selectedAeronave.tipo}</span>
                      <span className="font-mono font-black text-slate-100">{selectedAeronave.prefixo}</span>
                      {selectedAeronave.descricao && (
                        <span className="text-slate-300 text-[11px]">— {selectedAeronave.descricao}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAeronavesSelecionadas([]);
                        setTripulantesOpSlots(['']);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-red-500/20 text-slate-300 hover:text-red-300 border border-slate-700 text-[11px] font-bold flex items-center space-x-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Trocar Aeronave</span>
                    </button>
                  </div>

                  {(() => {
                    const activeConflict = scheduleConflicts.aeronaves.get(selectedAeronave.aeronaveId);
                    if (!activeConflict) return null;
                    return (
                      <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-start space-x-2">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Aeronave já em uso neste horário:</strong> a aeronave{' '}
                          <strong>{selectedAeronave.prefixo}</strong> já se encontra em outro relatório na data{' '}
                          <strong>{formatDateBr(dataOperacao)}</strong> ({activeConflict.inicio} às{' '}
                          {activeConflict.fim}
                          {activeConflict.municipio ? ` — ${activeConflict.municipio}` : ''}). Troque a aeronave ou ajuste a data/horário da operação.
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Sub-bloco 4B: Viatura Utilizada (abaixo de Aeronave Utilizada, mesma div) */}
          <div className={`space-y-3 ${comEmpregoAeronave ? 'pt-4 border-t border-slate-800' : ''}`}>
            <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-cyan-300">
              <Car className="w-4 h-4" />
              <span>Viatura Utilizada</span>
            </div>

            <div className="text-xs">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Adicionar Viatura da Unidade (opcional — pode selecionar uma ou mais)
              </label>
              <select
                value=""
                onChange={e => handleAddViatura(e.target.value)}
                className="w-full sm:w-96 bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-500"
              >
                <option value="">
                  {availableViaturas.length === 0
                    ? 'Nenhuma viatura disponível para adicionar'
                    : 'Selecione uma viatura da unidade...'}
                </option>
                {availableViaturas.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.placa} {v.descricao ? `— ${v.descricao}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {viaturasSelecionadas.length > 0 && (
              <div className="space-y-3">
                {viaturasSelecionadas.map(v => {
                  const chosenOpIds = new Set(v.operadores.map(o => o.userId));
                  const availOpsForVtr = catUnitUsers.filter(u => !chosenOpIds.has(u.id));
                  return (
                    <div
                      key={v.id}
                      className="bg-slate-900 border border-cyan-500/30 rounded-xl p-3.5 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <Car className="w-4 h-4 text-cyan-400" />
                          <span className="font-mono font-bold text-slate-100">{v.placa}</span>
                          {v.descricao && <span className="text-slate-400">— {v.descricao}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setViaturasSelecionadas(prev => prev.filter(item => item.id !== v.id))
                          }
                          className="p-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400"
                          title="Remover viatura"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-400">
                            Usuário(s) que estava(m) na viatura *
                          </label>
                          <select
                            value=""
                            onChange={e => handleAddOperadorToViatura(v.id, e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-500"
                          >
                            <option value="">Selecionar operador da CAT na viatura...</option>
                            {availOpsForVtr.map(u => (
                              <option key={u.id} value={u.id}>
                                {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                              </option>
                            ))}
                          </select>
                          {v.operadores.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {v.operadores.map(o => (
                                <span
                                  key={o.userId}
                                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[11px] font-semibold"
                                >
                                  <span>{o.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveOperadorFromViatura(v.id, o.userId)}
                                    className="hover:text-red-300"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Tipo de apoio da viatura * ({v.tipoApoio.length}/{MAX_APOIO_VIATURA})
                          </label>
                          <input
                            type="text"
                            maxLength={MAX_APOIO_VIATURA}
                            value={v.tipoApoio}
                            onChange={e =>
                              setViaturasSelecionadas(prev =>
                                prev.map(item =>
                                  item.id === v.id ? { ...item, tipoApoio: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Ex.: Abastecimento em solo, apoio logístico, transporte de equipe..."
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* =============================================================== */}
        {/* BLOCO 5: EQUIPE                                                 */}
        {/* =============================================================== */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-5">
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
            <Users className="w-4 h-4 text-amber-400" />
            <span>
              {comEmpregoAeronave
                ? 'Piloto, Copiloto, Tripulação Operacional e Apoio de Aeronave Não Tripulada'
                : 'EQUIPE'}
            </span>
          </div>

          {/* 5A: Piloto e Copiloto da aeronave selecionada (somente com emprego de aeronave) */}
          {comEmpregoAeronave && (
            <div className="space-y-3">
              {!selectedAeronave ? (
                <p className="text-xs text-slate-400">
                  Selecione a aeronave acima para escolher o Piloto e o Copiloto habilitados.
                </p>
              ) : (() => {
                const a = selectedAeronave;
                const pilotosHabilitados = catUnitUsers.filter(
                  u =>
                    userHasCatFuncaoForAeronave(u, 'Piloto', a.aeronaveId) ||
                    u.id === a.pilotoId
                );
                const copilotosHabilitados = catUnitUsers.filter(
                  u =>
                    userHasCatFuncaoForAeronave(u, 'Copiloto', a.aeronaveId) ||
                    u.id === a.copilotoId
                );
                const pilotoActiveConflict = a.pilotoId ? scheduleConflicts.crew.get(a.pilotoId) : undefined;
                const copilotoActiveConflict = a.copilotoId ? scheduleConflicts.crew.get(a.copilotoId) : undefined;

                return (
                  <div
                    key={a.aeronaveId}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs"
                  >
                    <div className="flex items-center space-x-2 text-amber-300 font-bold">
                      <Plane className="w-3.5 h-3.5" />
                      <span>
                        {a.tipo} • {a.prefixo}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          Piloto (habilitado para {a.prefixo}) *
                        </label>
                        <select
                          value={a.pilotoId || ''}
                          onChange={e => handleSelectPilotoForAeronave(a.aeronaveId, e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                        >
                          <option value="">
                            {pilotosHabilitados.length === 0
                              ? 'Nenhum piloto habilitado para esta aeronave'
                              : 'Selecione o piloto...'}
                          </option>
                          {pilotosHabilitados.map(u => {
                            const conflict = scheduleConflicts.crew.get(u.id);
                            return (
                              <option key={u.id} value={u.id} disabled={Boolean(conflict)}>
                                {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                                {conflict
                                  ? ` — INDISPONÍVEL (em operação ${conflict.inicio}–${conflict.fim})`
                                  : ''}
                              </option>
                            );
                          })}
                        </select>
                        {pilotoActiveConflict && (
                          <p className="text-[11px] text-red-300">
                            Este piloto já consta em outro relatório neste horário ({pilotoActiveConflict.inicio}–{pilotoActiveConflict.fim}). Selecione outro piloto.
                          </p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          Copiloto (habilitado para {a.prefixo})
                        </label>
                        <select
                          value={a.copilotoId || ''}
                          onChange={e => handleSelectCopilotoForAeronave(a.aeronaveId, e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                        >
                          <option value="">
                            {copilotosHabilitados.length === 0
                              ? 'Nenhum copiloto habilitado para esta aeronave'
                              : 'Selecione o copiloto (opcional)...'}
                          </option>
                          {copilotosHabilitados.map(u => {
                            const conflict = scheduleConflicts.crew.get(u.id);
                            return (
                              <option key={u.id} value={u.id} disabled={Boolean(conflict)}>
                                {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                                {conflict
                                  ? ` — INDISPONÍVEL (em operação ${conflict.inicio}–${conflict.fim})`
                                  : ''}
                              </option>
                            );
                          })}
                        </select>
                        {copilotoActiveConflict && (
                          <p className="text-[11px] text-red-300">
                            Este copiloto já consta em outro relatório neste horário ({copilotoActiveConflict.inicio}–{copilotoActiveConflict.fim}). Selecione outro copiloto.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* 5B: Tripulante Operacional (CAT — estritamente Operador Aerotático — e COE) */}
          {comEmpregoAeronave && (
            <div className="pt-4 border-t border-slate-800 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Teve tripulante operacional?
                  </label>
                  <select
                    value={teveTripulanteOperacional ? 'SIM' : 'NAO'}
                    onChange={e => {
                      const yes = e.target.value === 'SIM';
                      setTeveTripulanteOperacional(yes);
                      if (!yes) {
                        setQtdTripulantesOp(1);
                        setTripulantesOpSlots(['']);
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="NAO">Não</option>
                    <option value="SIM">Sim</option>
                  </select>
                </div>

                {teveTripulanteOperacional && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Quantos tripulantes operacionais (CAT)?
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={qtdTripulantesOp}
                      onChange={e => handleChangeQtdTripulantesOp(parseInt(e.target.value, 10))}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                )}
              </div>

              {teveTripulanteOperacional && (() => {
                const operadoresAerotaticos = catUnitUsers.filter(u =>
                  isUserOperadorAerotaticoForAeronave(u, selectedAeronave?.aeronaveId)
                );

                return (
                  <div className="space-y-2">
                    {!selectedAeronave && (
                      <p className="text-[11px] text-amber-300/90">
                        Selecione a aeronave acima para filtrar os Operadores Aerotáticos habilitados para ela.
                      </p>
                    )}
                    {selectedAeronave && operadoresAerotaticos.length === 0 && (
                      <p className="text-[11px] text-amber-300/90">
                        Nenhum usuário com função de Operador Aerotático habilitado para {selectedAeronave.prefixo}.
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {tripulantesOpSlots.map((selectedUid, idx) => {
                        const otherChosen = new Set(
                          tripulantesOpSlots.filter((id, i) => i !== idx && Boolean(id))
                        );
                        const avail = catUnitUsers.filter(
                          u =>
                            !otherChosen.has(u.id) &&
                            (operadoresAerotaticos.some(b => b.id === u.id) || u.id === selectedUid)
                        );
                        const activeConflict = selectedUid ? scheduleConflicts.crew.get(selectedUid) : undefined;
                        return (
                          <div key={idx} className="space-y-1">
                            <label className="block text-[10px] font-bold uppercase text-slate-400">
                              Tripulante Operacional #{idx + 1} (Operador Aerotático) *
                            </label>
                            <select
                              value={selectedUid}
                              onChange={e => {
                                const val = e.target.value;
                                setTripulantesOpSlots(prev => prev.map((cur, i) => (i === idx ? val : cur)));
                              }}
                              className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                            >
                              <option value="">
                                {avail.length === 0
                                  ? 'Nenhum operador aerotático disponível'
                                  : 'Selecione o operador aerotático...'}
                              </option>
                              {avail.map(u => {
                                const conflict = scheduleConflicts.crew.get(u.id);
                                return (
                                  <option key={u.id} value={u.id} disabled={Boolean(conflict)}>
                                    {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                                    {conflict
                                      ? ` — INDISPONÍVEL (em operação ${conflict.inicio}–${conflict.fim})`
                                      : ''}
                                  </option>
                                );
                              })}
                            </select>
                            {activeConflict && (
                              <p className="text-[11px] text-red-300">
                                Este operador aerotático já consta em outro relatório neste horário ({activeConflict.inicio}–{activeConflict.fim}).
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Tripulante operacional de outra unidade da Coordenação de Operações Estratégicas */}
              <div className="space-y-3 pt-2 border-t border-slate-800/80">
                <div className="sm:w-96">
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Teve tripulante operacional de outra unidade (Coordenação de Operações Estratégicas)?
                  </label>
                  <select
                    value={teveTripulanteOutraUnidade ? 'SIM' : 'NAO'}
                    onChange={e => {
                      const yes = e.target.value === 'SIM';
                      setTeveTripulanteOutraUnidade(yes);
                      if (!yes) {
                        setTripulantesOutraUnidade([]);
                        setCoeUnitDraft('');
                        setCoeUserDraft('');
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="NAO">Não</option>
                    <option value="SIM">Sim</option>
                  </select>
                </div>

                {teveTripulanteOutraUnidade && (
                  <div className="space-y-2.5 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Unidade da Coordenação de Operações Estratégicas
                        </label>
                        <select
                          value={coeUnitDraft}
                          onChange={e => {
                            setCoeUnitDraft(e.target.value);
                            setCoeUserDraft('');
                          }}
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                        >
                          <option value="">Selecione a unidade da Coordenação de Operações Estratégicas...</option>
                          {coeOtherUnits.map(un => (
                            <option key={un.id} value={un.id}>
                              {un.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Policial da Unidade Selecionada
                        </label>
                        <select
                          value={coeUserDraft}
                          onChange={e => setCoeUserDraft(e.target.value)}
                          disabled={!coeUnitDraft}
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-50"
                        >
                          <option value="">Selecione o policial...</option>
                          {coeUsersForSelectedUnit.map(u => (
                            <option key={u.id} value={u.id}>
                              {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddTripulanteCoe}
                        disabled={!coeUserDraft}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5 disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Adicionar Tripulante</span>
                      </button>
                    </div>

                    {tripulantesOutraUnidade.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tripulantesOutraUnidade.map(t => (
                          <span
                            key={t.userId}
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px] font-semibold"
                          >
                            <span>
                              {t.name} {t.unitName ? `(${t.unitName})` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setTripulantesOutraUnidade(prev =>
                                  prev.filter(item => item.userId !== t.userId)
                                )
                              }
                              className="hover:text-red-300"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5C: COM aeronave = Apoio de aeronave não tripulada (ocupantes da viatura) | SEM aeronave = EQUIPE CAT SOLO */}
          <div className={`${comEmpregoAeronave ? 'pt-4 border-t border-slate-800' : ''} space-y-3 text-xs`}>
            <div className="sm:w-80">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                {comEmpregoAeronave ? 'Apoio de aeronave não tripulada?' : 'Teve equipe em solo?'}
              </label>
              <select
                value={teveEquipeSolo ? 'SIM' : 'NAO'}
                onChange={e => {
                  const yes = e.target.value === 'SIM';
                  setTeveEquipeSolo(yes);
                  if (!yes) setEquipeSolo([]);
                }}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="NAO">Não</option>
                <option value="SIM">Sim</option>
              </select>
            </div>

            {teveEquipeSolo && comEmpregoAeronave && (
              <div className="space-y-3 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
                {/* Passo 1: Componente da viatura de apoio ou policial de fora da viatura */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      O piloto de aeronave não tripulada é componente da viatura de apoio? *
                    </label>
                    <select
                      value={droneEhComponenteViatura ? 'SIM' : 'NAO'}
                      onChange={e => {
                        const isVtr = e.target.value === 'SIM';
                        setDroneEhComponenteViatura(isVtr);
                        if (isVtr) {
                          setDroneEhDaCat(true);
                          setDroneEhDaCoe(true);
                          setDroneCoeUnitDraft('');
                          setDroneCoeUserDraft('');
                          setDroneNomeExternoDraft('');
                          setDroneMaspExternoDraft('');
                          setDroneDesconhecidoDraft(false);
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    >
                      <option value="SIM">
                        {viaturasSelecionadas.length > 0
                          ? `Sim — Componente da viatura de apoio (${viaturasSelecionadas
                              .map(v => v.placa)
                              .join(', ')})`
                          : 'Sim — Componente da viatura de apoio (nenhuma viatura selecionada)'}
                      </option>
                      <option value="NAO">Não — Policial de fora da viatura</option>
                    </select>
                  </div>

                  {/* Ramo SIM: Selecionar somente entre os componentes da(s) viatura(s) selecionada(s) */}
                  {droneEhComponenteViatura && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Selecionar componente da viatura de apoio{' '}
                        {viaturasSelecionadas.length > 0
                          ? `(${viaturasSelecionadas.map(v => v.placa).join(', ')})`
                          : ''}{' '}
                        *
                      </label>
                      {viaturaOcupantesComPlaca.length === 0 ? (
                        <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                          {viaturasSelecionadas.length === 0
                            ? 'Nenhuma viatura selecionada acima. Adicione uma viatura e seus componentes ou selecione "Não — Policial de fora da viatura".'
                            : 'Nenhum componente selecionado na(s) viatura(s) acima. Informe os usuários da viatura primeiro.'}
                        </p>
                      ) : (
                        <select
                          value=""
                          onChange={e => handleAddDroneFromViatura(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                        >
                          <option value="">Selecione o componente da viatura...</option>
                          {viaturaOcupantesComPlaca
                            .filter(op => !equipeSolo.some(s => s.userId === op.userId))
                            .map(op => (
                              <option key={op.userId} value={op.userId}>
                                {op.name} {op.masp ? `(MASP ${formatMasp(op.masp)})` : ''} — Viatura{' '}
                                {op.viaturaPlaca}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  )}

                  {/* Ramo NÃO (fora da viatura): Pergunta se é da CAT */}
                  {!droneEhComponenteViatura && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        O policial é da CAT? *
                      </label>
                      <select
                        value={droneEhDaCat ? 'SIM' : 'NAO'}
                        onChange={e => {
                          const isCat = e.target.value === 'SIM';
                          setDroneEhDaCat(isCat);
                          if (isCat) {
                            setDroneEhDaCoe(true);
                            setDroneCoeUnitDraft('');
                            setDroneCoeUserDraft('');
                            setDroneNomeExternoDraft('');
                            setDroneMaspExternoDraft('');
                            setDroneDesconhecidoDraft(false);
                          }
                        }}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      >
                        <option value="SIM">Sim — Integrante da unidade CAT</option>
                        <option value="NAO">Não — Policial de fora da CAT</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Ramo fora da viatura + É DA CAT */}
                {!droneEhComponenteViatura && droneEhDaCat && (
                  <div className="sm:w-[28rem]">
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Selecionar integrante da CAT *
                    </label>
                    <select
                      value=""
                      onChange={e => handleAddDroneFromCat(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    >
                      <option value="">Selecione um integrante da unidade CAT...</option>
                      {catUnitUsers
                        .filter(u => !equipeSolo.some(s => s.userId === u.id))
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Ramo fora da viatura + NÃO É DA CAT -> Pergunta se é da COE */}
                {!droneEhComponenteViatura && !droneEhDaCat && (
                  <div className="space-y-3 pt-2 border-t border-slate-800/80">
                    <div className="sm:w-96">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        O policial é da Coordenação de Operações Estratégicas? *
                      </label>
                      <select
                        value={droneEhDaCoe ? 'SIM' : 'NAO'}
                        onChange={e => {
                          const isCoe = e.target.value === 'SIM';
                          setDroneEhDaCoe(isCoe);
                          if (isCoe) {
                            setDroneNomeExternoDraft('');
                            setDroneMaspExternoDraft('');
                            setDroneDesconhecidoDraft(false);
                          } else {
                            setDroneCoeUnitDraft('');
                            setDroneCoeUserDraft('');
                          }
                        }}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      >
                        <option value="SIM">Sim — Vinculado à Coordenação de Operações Estratégicas</option>
                        <option value="NAO">Não — Informar manualmente ou Desconhecido</option>
                      </select>
                    </div>

                    {/* É da Coordenação de Operações Estratégicas: Unidade + Usuário da unidade selecionada */}
                    {droneEhDaCoe ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Unidade vinculada à Coordenação de Operações Estratégicas *
                          </label>
                          <select
                            value={droneCoeUnitDraft}
                            onChange={e => {
                              setDroneCoeUnitDraft(e.target.value);
                              setDroneCoeUserDraft('');
                            }}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                          >
                            <option value="">Selecione a unidade da Coordenação de Operações Estratégicas...</option>
                            {coeOtherUnits.map(un => (
                              <option key={un.id} value={un.id}>
                                {un.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Policial da Unidade Selecionada (Coordenação de Operações Estratégicas) *
                          </label>
                          <select
                            value={droneCoeUserDraft}
                            onChange={e => setDroneCoeUserDraft(e.target.value)}
                            disabled={!droneCoeUnitDraft}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-50"
                          >
                            <option value="">Selecione o policial...</option>
                            {droneCoeUsersForSelectedUnit.map(u => (
                              <option key={u.id} value={u.id}>
                                {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={handleAddDroneFromCoe}
                          disabled={!droneCoeUserDraft}
                          className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5 disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Adicionar Piloto</span>
                        </button>
                      </div>
                    ) : (
                      /* NÃO é da COE: Nome e MASP ou checkbox DESCONHECIDO */
                      <div className="space-y-3">
                        <label className="inline-flex items-center space-x-2 cursor-pointer select-none px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 hover:border-amber-500/50">
                          <input
                            type="checkbox"
                            checked={droneDesconhecidoDraft}
                            onChange={e => {
                              const checked = e.target.checked;
                              setDroneDesconhecidoDraft(checked);
                              if (checked) {
                                setDroneNomeExternoDraft('');
                                setDroneMaspExternoDraft('');
                              }
                            }}
                            className="w-4 h-4 rounded accent-amber-500"
                          />
                          <span className="text-xs font-bold uppercase text-amber-300">
                            DESCONHECIDO
                          </span>
                        </label>

                        {!droneDesconhecidoDraft ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                Nome do Policial *
                              </label>
                              <input
                                type="text"
                                maxLength={200}
                                value={droneNomeExternoDraft}
                                onChange={e => setDroneNomeExternoDraft(e.target.value)}
                                placeholder="Nome completo do policial..."
                                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                MASP do Policial *
                              </label>
                              <input
                                type="text"
                                maxLength={32}
                                value={droneMaspExternoDraft}
                                onChange={e => setDroneMaspExternoDraft(e.target.value)}
                                placeholder="Ex.: 1234567-8"
                                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={handleAddDroneExternoOuDesconhecido}
                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Adicionar Piloto</span>
                            </button>
                          </div>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={handleAddDroneExternoOuDesconhecido}
                              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center space-x-1.5"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Adicionar Piloto como DESCONHECIDO</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Lista de Pilotos de Drone selecionados */}
                {equipeSolo.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase text-cyan-300">
                      Piloto(s) de Aeronave Não Tripulada Selecionado(s) ({equipeSolo.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {equipeSolo.map((s, idx) => (
                        <span
                          key={s.id || s.userId || `drone-${idx}`}
                          className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[11px]"
                        >
                          <span>
                            {s.desconhecido || s.origemDrone === 'DESCONHECIDO' ? (
                              <strong className="font-bold text-amber-300">DESCONHECIDO</strong>
                            ) : (
                              <>
                                {s.name} {s.masp ? `(MASP ${formatMasp(s.masp)})` : ''}
                              </>
                            )}{' '}
                            — <strong className="font-bold text-white">Piloto de aeronave não tripulada</strong>{' '}
                            <span className="text-slate-300">[{formatDronePilotOriginLabel(s)}]</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveEquipeSoloAt(idx)}
                            className="hover:text-red-300"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {teveEquipeSolo && !comEmpregoAeronave && (
              <div className="space-y-3">
                <div className="sm:w-96">
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    EQUIPE CAT SOLO
                  </label>
                  <select
                    value=""
                    onChange={e => handleAddEquipeSolo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="">Selecione um operador da unidade CAT...</option>
                    {catUnitUsers
                      .filter(u => !equipeSolo.some(s => s.userId === u.id))
                      .map(u => (
                        <option key={u.id} value={u.id}>
                          {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                        </option>
                      ))}
                  </select>
                </div>

                {equipeSolo.length > 0 && (
                  <div className="space-y-2.5">
                    {equipeSolo.map(s => (
                      <div
                        key={s.userId}
                        className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-slate-100">{s.name}</span>
                            {s.masp && (
                              <span className="ml-2 text-[11px] font-mono text-slate-400">
                                MASP: {formatMasp(s.masp)}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setEquipeSolo(prev => prev.filter(item => item.userId !== s.userId))
                            }
                            className="p-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                              Operação de solo *
                            </label>
                            <select
                              value={s.operacaoSolo}
                              onChange={e => {
                                const nextOp = e.target.value as TipoOperacaoSoloCat;
                                setEquipeSolo(prev =>
                                  prev.map(item =>
                                    item.userId === s.userId
                                      ? {
                                          ...item,
                                          operacaoSolo: nextOp,
                                          apoioLogisticoDescricao:
                                            nextOp === 'Apoio logístico'
                                              ? item.apoioLogisticoDescricao || ''
                                              : ''
                                        }
                                      : item
                                  )
                                );
                              }}
                              className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                            >
                              {TIPOS_OPERACAO_SOLO_CAT.map(opt => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>

                          {s.operacaoSolo === 'Apoio logístico' && (
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                                Tipo de apoio logístico * ({(s.apoioLogisticoDescricao || '').length}/
                                {MAX_APOIO_LOGISTICO})
                              </label>
                              <input
                                type="text"
                                maxLength={MAX_APOIO_LOGISTICO}
                                value={s.apoioLogisticoDescricao || ''}
                                onChange={e =>
                                  setEquipeSolo(prev =>
                                    prev.map(item =>
                                      item.userId === s.userId
                                        ? { ...item, apoioLogisticoDescricao: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="Descreva o tipo de apoio logístico prestado..."
                                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* =============================================================== */}
        {/* BLOCO 6: TIPO DE VOO (SOMENTE COM EMPREGO DE AERONAVE)          */}
        {/* =============================================================== */}
        {comEmpregoAeronave && (
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
              <Compass className="w-4 h-4 text-amber-400" />
              <span>Tipo de Voo</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Classificação do Voo *
                </label>
                <select
                  value={tipoVoo}
                  onChange={e => {
                    const next = e.target.value as TipoVooCat;
                    setTipoVoo(next);
                    if (next !== 'OUTROS TIPOS') setTipoVooOutrosDescricao('');
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                >
                  {TIPOS_VOO_CAT.map(tv => (
                    <option key={tv} value={tv}>
                      {tv}
                    </option>
                  ))}
                </select>
              </div>

              {tipoVoo === 'OUTROS TIPOS' && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Especifique o Tipo de Voo * ({tipoVooOutrosDescricao.length}/{MAX_TIPO_VOO_OUTROS})
                  </label>
                  <input
                    type="text"
                    maxLength={MAX_TIPO_VOO_OUTROS}
                    value={tipoVooOutrosDescricao}
                    onChange={e => setTipoVooOutrosDescricao(e.target.value)}
                    placeholder="Informe o tipo de voo..."
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* BLOCO 7: EMBARCADO EXTERNO À UNIDADE (SOMENTE COM AERONAVE)     */}
        {/* =============================================================== */}
        {comEmpregoAeronave && (
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
              <UserPlus className="w-4 h-4 text-amber-400" />
              <span>Embarcado Externo à Unidade</span>
            </div>

            <div className="sm:w-72">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Teve embarcado externo à unidade?
              </label>
              <select
                value={teveEmbarcadoExterno ? 'SIM' : 'NAO'}
                onChange={e => {
                  const yes = e.target.value === 'SIM';
                  setTeveEmbarcadoExterno(yes);
                  if (!yes) setEmbarcadosExternos([]);
                }}
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="NAO">Não</option>
                <option value="SIM">Sim</option>
              </select>
            </div>

            {teveEmbarcadoExterno && (
              <div className="space-y-3 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setEmbTipoDraft('SISTEMA')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                      embTipoDraft === 'SISTEMA'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700'
                    }`}
                  >
                    Policial cadastrado no sistema
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmbTipoDraft('FORA_SISTEMA')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                      embTipoDraft === 'FORA_SISTEMA'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700'
                    }`}
                  >
                    Policial de fora do sistema
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmbTipoDraft('CHEFIA_VIP')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                      embTipoDraft === 'CHEFIA_VIP'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700'
                    }`}
                  >
                    {CAT_CHEFIA_VIP_LABEL}
                  </button>
                </div>

                {embTipoDraft === 'CHEFIA_VIP' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5">
                    <span className="text-[11px] text-slate-300">
                      Registro de embarque para <strong>{CAT_CHEFIA_VIP_LABEL}</strong> (sem necessidade de informar nome).
                    </span>
                    <button
                      type="button"
                      onClick={handleAddEmbarcadoExterno}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                ) : embTipoDraft === 'SISTEMA' ? (
                  <div className="space-y-3">
                    <div className="sm:w-64">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Da Coordenação de Operações Estratégicas?
                      </label>
                      <select
                        value={embEhDaCoeDraft ? 'SIM' : 'NAO'}
                        onChange={e => {
                          setEmbEhDaCoeDraft(e.target.value === 'SIM');
                          setEmbDeptIdDraft('');
                          setEmbUnitIdDraft('');
                          setEmbUserIdDraft('');
                        }}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      >
                        <option value="SIM">Sim (Policial da Coordenação de Operações Estratégicas)</option>
                        <option value="NAO">Não (Outro Departamento / Unidade)</option>
                      </select>
                    </div>

                    {embEhDaCoeDraft ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Policial da Coordenação de Operações Estratégicas
                          </label>
                          <select
                            value={embUserIdDraft}
                            onChange={e => setEmbUserIdDraft(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                          >
                            <option value="">Selecione o policial da Coordenação de Operações Estratégicas...</option>
                            {embCoeUsers.map(u => {
                              const uName = units.find(un => un.id === u.unitId)?.name;
                              return (
                                <option key={u.id} value={u.id}>
                                  {u.name} {uName ? `(${uName})` : ''}{' '}
                                  {u.masp ? `— MASP ${formatMasp(u.masp)}` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddEmbarcadoExterno}
                          disabled={!embUserIdDraft}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5 disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Adicionar</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Departamento
                          </label>
                          <select
                            value={embDeptIdDraft}
                            onChange={e => {
                              setEmbDeptIdDraft(e.target.value);
                              setEmbUnitIdDraft('');
                              setEmbUserIdDraft('');
                            }}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                          >
                            <option value="">Selecione o departamento...</option>
                            {departments.map(d => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Unidade
                          </label>
                          <select
                            value={embUnitIdDraft}
                            onChange={e => {
                              setEmbUnitIdDraft(e.target.value);
                              setEmbUserIdDraft('');
                            }}
                            disabled={!embDeptIdDraft}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-50"
                          >
                            <option value="">Selecione a unidade...</option>
                            {embUnitsForDept.map(un => (
                              <option key={un.id} value={un.id}>
                                {un.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Usuário
                          </label>
                          <select
                            value={embUserIdDraft}
                            onChange={e => setEmbUserIdDraft(e.target.value)}
                            disabled={!embUnitIdDraft}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-50"
                          >
                            <option value="">Selecione o policial...</option>
                            {embUsersForUnit.map(u => (
                              <option key={u.id} value={u.id}>
                                {u.name} {u.masp ? `(MASP ${formatMasp(u.masp)})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddEmbarcadoExterno}
                          disabled={!embUserIdDraft}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5 disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Adicionar</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        value={embNomeForaDraft}
                        onChange={e => setEmbNomeForaDraft(e.target.value)}
                        placeholder="Nome do policial de fora do sistema"
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        MASP *
                      </label>
                      <input
                        type="text"
                        value={embMaspForaDraft}
                        onChange={e => setEmbMaspForaDraft(e.target.value)}
                        placeholder="Ex.: 123456-7"
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddEmbarcadoExterno}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                )}

                {embarcadosExternos.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    {embarcadosExternos.map(e => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2"
                      >
                        <div className="text-[11px] text-slate-200">
                          {e.tipoEmbarcado === 'CHEFIA_VIP' ? (
                            <span className="font-bold text-amber-300">{CAT_CHEFIA_VIP_LABEL}</span>
                          ) : (
                            <>
                              <span className="font-bold">{e.name}</span>
                              <span className="ml-2 font-mono text-slate-400">
                                MASP: {e.masp ? formatMasp(e.masp) : 'N/A'}
                              </span>
                              <span className="ml-2 px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-semibold">
                                {e.foraDoSistema
                                  ? 'Policial de fora do sistema'
                                  : e.ehDaCoe
                                  ? `Coordenação de Operações Estratégicas${e.unitName ? ` • ${formatCoeLabelForReports(e.unitName)}` : ''}`
                                  : `${formatCoeLabelForReports(e.departmentName || 'Outro Depto')}${e.unitName ? ` • ${formatCoeLabelForReports(e.unitName)}` : ''}`}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEmbarcadosExternos(prev => prev.filter(item => item.id !== e.id))
                          }
                          className="text-slate-400 hover:text-red-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* =============================================================== */}
        {/* BLOCO 8: DESEMBARQUE & CAPTURA / LOCALIZAÇÃO (COM AERONAVE)     */}
        {/* =============================================================== */}
        {comEmpregoAeronave && (
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4 text-xs">
            <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
              <Target className="w-4 h-4 text-amber-400" />
              <span>Desembarque e Participação da Aeronave</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Os tripulantes desembarcaram na operação?
                </label>
                <select
                  value={tripulantesDesembarcaram ? 'SIM' : 'NAO'}
                  onChange={e => {
                    const yes = e.target.value === 'SIM';
                    setTripulantesDesembarcaram(yes);
                    if (yes) {
                      setTripulantesDesembarcadosIds(prev =>
                        prev.length > 0 ? prev : selectedOperadoresAerotaticos.map(o => o.userId)
                      );
                    } else {
                      setTripulantesDesembarcadosIds([]);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value="NAO">Não</option>
                  <option value="SIM">Sim</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  A aeronave participou da captura de foragido ou localização de móvel ou imóvel?
                </label>
                <select
                  value={participouCapturaLocalizacao ? 'SIM' : 'NAO'}
                  onChange={e => {
                    const yes = e.target.value === 'SIM';
                    setParticipouCapturaLocalizacao(yes);
                    if (!yes) setCapturasLocalizacoes([]);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value="NAO">Não</option>
                  <option value="SIM">Sim</option>
                </select>
              </div>
            </div>

            {tripulantesDesembarcaram && (
              <div className="space-y-2 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
                <label className="block text-[10px] font-bold uppercase text-amber-300">
                  Operadores Aerotáticos que desceram da aeronave *
                </label>
                {selectedOperadoresAerotaticos.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    Nenhum Operador Aerotático selecionado na seção de tripulação acima.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {selectedOperadoresAerotaticos.map(op => {
                      const checked = tripulantesDesembarcadosIds.includes(op.userId);
                      return (
                        <label
                          key={op.userId}
                          className={`inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                            checked
                              ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setTripulantesDesembarcadosIds(prev =>
                                prev.includes(op.userId)
                                  ? prev.filter(id => id !== op.userId)
                                  : [...prev, op.userId]
                              )
                            }
                            className="accent-amber-500 rounded"
                          />
                          <span>
                            {op.name} {op.masp ? `(MASP ${formatMasp(op.masp)})` : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {participouCapturaLocalizacao && (
              <div className="space-y-3 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Tipo de Captura / Localização
                    </label>
                    <select
                      value={capturaTipoDraft}
                      onChange={e => {
                        setCapturaTipoDraft(e.target.value as TipoCapturaLocalizacaoCat);
                        setCapturaDetalhesDraft('');
                      }}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    >
                      {TIPOS_CAPTURA_CAT.map(tc => (
                        <option key={tc} value={tc}>
                          {tc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Quantidade
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={capturaQtdDraft}
                      onChange={e => setCapturaQtdDraft(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddCaptura}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar</span>
                  </button>
                </div>

                {(capturaTipoDraft === 'Ponto(s)' || capturaTipoDraft === 'Outros') && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Detalhamento ({capturaTipoDraft}) * ({capturaDetalhesDraft.length}/{MAX_CAPTURA_DETALHES})
                    </label>
                    <textarea
                      rows={2}
                      maxLength={MAX_CAPTURA_DETALHES}
                      value={capturaDetalhesDraft}
                      onChange={e => setCapturaDetalhesDraft(e.target.value)}
                      placeholder={`Descreva os detalhes sobre ${capturaTipoDraft.toLowerCase()}...`}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                )}

                {capturasLocalizacoes.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    {capturasLocalizacoes.map((c, idx) => (
                      <div
                        key={`${c.tipo}-${idx}`}
                        className="flex items-start justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2"
                      >
                        <div className="text-[11px] text-slate-200">
                          <span className="font-bold text-amber-300">{c.tipo}</span> — Quantidade:{' '}
                          <span className="font-bold">{c.quantidade}</span>
                          {c.detalhes && (
                            <p className="text-slate-400 mt-0.5 whitespace-pre-wrap">{c.detalhes}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCapturasLocalizacoes(prev => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-red-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* =============================================================== */}
        {/* BLOCO 9: DISPAROS NA OPERAÇÃO (OPERADORES DA CAT)               */}
        {/* =============================================================== */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
            <Crosshair className="w-4 h-4 text-amber-400" />
            <span>Disparos na Operação (Operadores da CAT)</span>
          </div>

          <div className="sm:w-80">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Teve disparos na operação por parte dos operadores da CAT?
            </label>
            <select
              value={teveDisparosCat ? 'SIM' : 'NAO'}
              onChange={e => {
                const yes = e.target.value === 'SIM';
                setTeveDisparosCat(yes);
                if (!yes) {
                  setDisparosCat([]);
                  setTeveObito(false);
                  setQuantidadeObitos(1);
                  setMesmoDetalhamentoObitos(true);
                  setObitosDetalhamentos(['']);
                }
              }}
              className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
            >
              <option value="NAO">Não</option>
              <option value="SIM">Sim</option>
            </select>
          </div>

          {teveDisparosCat && (
            <div className="space-y-3 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setDisparoOrigemDraft('ACERVO')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                    disparoOrigemDraft === 'ACERVO'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  {comEmpregoAeronave
                    ? 'Arma do Acervo (Unidade CAT)'
                    : 'Arma do Acervo (Acauteladas para EQUIPE CAT SOLO)'}
                </button>
                <button
                  type="button"
                  onClick={() => setDisparoOrigemDraft('FORA_ACERVO')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                    disparoOrigemDraft === 'FORA_ACERVO'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  Arma Fora do Acervo
                </button>
              </div>

              {disparoOrigemDraft === 'ACERVO' ? (
                <div className="space-y-2.5">
                  {!comEmpregoAeronave && soloAcauteladasInfo.soloCount === 0 && (
                    <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                      Selecione os operadores em <strong>EQUIPE CAT SOLO</strong> acima para listar as armas acauteladas para eles.
                    </p>
                  )}
                  {!comEmpregoAeronave &&
                    soloAcauteladasInfo.soloCount > 0 &&
                    soloAcauteladasInfo.holderByWeaponId.size === 0 && (
                      <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                        Nenhuma arma acautelada encontrada para os operadores selecionados em <strong>EQUIPE CAT SOLO</strong>.
                      </p>
                    )}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={weaponSearchDraft}
                      onChange={e => setWeaponSearchDraft(e.target.value)}
                      placeholder={
                        comEmpregoAeronave
                          ? 'Filtrar armas da unidade por série, marca, modelo ou calibre...'
                          : 'Filtrar armas acauteladas da EQUIPE CAT SOLO por série, modelo, calibre ou policial...'
                      }
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        {comEmpregoAeronave
                          ? `Arma do Acervo (${filteredAcervoWeapons.length})`
                          : `Armas Acauteladas — EQUIPE CAT SOLO (${filteredAcervoWeapons.length})`}
                      </label>
                      <select
                        value={selectedWeaponIdDraft}
                        onChange={e => setSelectedWeaponIdDraft(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      >
                        <option value="">
                          {filteredAcervoWeapons.length === 0
                            ? 'Nenhuma arma disponível'
                            : 'Selecione a arma...'}
                        </option>
                        {filteredAcervoWeapons.map(w => {
                          const holderName = soloAcauteladasInfo.holderByWeaponId.get(w.id);
                          return (
                            <option key={w.id} value={w.id}>
                              {w.serialNumber} — {w.manufacturer} {w.model} ({w.caliber})
                              {!comEmpregoAeronave && holderName ? ` • Acautelada: ${holderName}` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Qtd. Tiros *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={9999}
                        value={disparoQtdTirosDraft}
                        onChange={e => setDisparoQtdTirosDraft(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddDisparo}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Marca *
                    </label>
                    <input
                      type="text"
                      value={disparoMarcaDraft}
                      onChange={e => setDisparoMarcaDraft(e.target.value)}
                      placeholder="Ex.: Glock"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Modelo *
                    </label>
                    <input
                      type="text"
                      value={disparoModeloDraft}
                      onChange={e => setDisparoModeloDraft(e.target.value)}
                      placeholder="Ex.: G17"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Calibre
                    </label>
                    <input
                      type="text"
                      value={disparoCalibreDraft}
                      onChange={e => setDisparoCalibreDraft(e.target.value)}
                      placeholder="Ex.: 9mm"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Nº Série *
                    </label>
                    <input
                      type="text"
                      value={disparoSerieDraft}
                      onChange={e => setDisparoSerieDraft(e.target.value)}
                      placeholder="Número de série"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Qtd. Tiros *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={disparoQtdTirosDraft}
                      onChange={e => setDisparoQtdTirosDraft(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddDisparo}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar</span>
                  </button>
                </div>
              )}

              {disparosCat.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-800">
                  {disparosCat.map(d => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-[11px]"
                    >
                      <span className="text-slate-200">
                        <strong className="text-amber-300">
                          [{d.origem === 'ACERVO' ? 'Acervo' : 'Fora do Acervo'}]
                        </strong>{' '}
                        {d.marca} {d.modelo} • Nº Série: <strong>{d.numeroSerie}</strong> • Calibre:{' '}
                        {d.calibre} • <strong>{d.quantidadeTiros} tiro(s)</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setDisparosCat(prev => prev.filter(item => item.id !== d.id))}
                        className="text-slate-400 hover:text-red-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Pergunta "Teve óbito?" vinculada aos disparos realizados */}
              <div className="pt-3 border-t border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Teve óbito?
                    </label>
                    <select
                      value={teveObito ? 'SIM' : 'NAO'}
                      onChange={e => {
                        const yes = e.target.value === 'SIM';
                        setTeveObito(yes);
                        if (!yes) {
                          setQuantidadeObitos(1);
                          setMesmoDetalhamentoObitos(true);
                          setObitosDetalhamentos(['']);
                        } else if (obitosDetalhamentos.length === 0) {
                          setObitosDetalhamentos(['']);
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    >
                      <option value="NAO">Não</option>
                      <option value="SIM">Sim</option>
                    </select>
                  </div>

                  {teveObito && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Quantos óbitos? *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={quantidadeObitos}
                        onChange={e => handleChangeQuantidadeObitos(parseInt(e.target.value, 10))}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  )}

                  {teveObito && quantidadeObitos > 1 && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Formato do detalhamento
                      </label>
                      <select
                        value={mesmoDetalhamentoObitos ? 'UNICO' : 'INDIVIDUAL'}
                        onChange={e => handleToggleMesmoDetalhamentoObitos(e.target.value === 'UNICO')}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                      >
                        <option value="UNICO">Um detalhamento para todos os óbitos</option>
                        <option value="INDIVIDUAL">Um detalhamento para cada óbito</option>
                      </select>
                    </div>
                  )}
                </div>

                {teveObito && (
                  <div className="space-y-2.5">
                    {Array.from(
                      { length: quantidadeObitos <= 1 || mesmoDetalhamentoObitos ? 1 : quantidadeObitos },
                      (_, idx) => {
                        const val = obitosDetalhamentos[idx] || '';
                        const isSingle = quantidadeObitos <= 1 || mesmoDetalhamentoObitos;
                        return (
                          <div key={idx} className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="block text-[10px] font-bold uppercase text-red-300">
                                {isSingle
                                  ? 'Descreva a ação que resultou no(s) óbito(s) *'
                                  : `Detalhamento da ação — Óbito #${idx + 1} *`}
                              </label>
                              <span
                                className={`font-mono text-[10px] font-bold ${
                                  val.length >= MAX_OBITO_DETALHES ? 'text-amber-400' : 'text-slate-400'
                                }`}
                              >
                                {val.length} / {MAX_OBITO_DETALHES}
                              </span>
                            </div>
                            <textarea
                              rows={3}
                              maxLength={MAX_OBITO_DETALHES}
                              value={val}
                              onChange={e => {
                                const txt = e.target.value;
                                setObitosDetalhamentos(prev => {
                                  const next = [...prev];
                                  while (next.length <= idx) next.push('');
                                  next[idx] = txt;
                                  return next;
                                });
                              }}
                              placeholder="Descreva a ação que resultou no óbito (até 500 caracteres)..."
                              className="w-full bg-slate-950 border border-red-500/40 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-red-400"
                            />
                          </div>
                        );
                      }
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* =============================================================== */}
        {/* BLOCO 10: HORAS TOTAIS DE VOO (INDIVIDUAL POR AERONAVE + TOTAL) */}
        {/* =============================================================== */}
        {comEmpregoAeronave && (
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-slate-200">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Horas Totais de Voo</span>
              </div>
              {aeronavesSelecionadas.length > 0 && (
                <div className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 font-mono font-black text-xs">
                  Total Geral: {horasTotaisVooCalculado} h
                </div>
              )}
            </div>

            {aeronavesSelecionadas.length === 0 ? (
              <p className="text-slate-400">
                Selecione ao menos uma aeronave para informar as horas de voo individuais (formato HH:mm).
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {aeronavesSelecionadas.map(a => (
                  <div
                    key={a.aeronaveId}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5"
                  >
                    <label className="block text-[10px] font-bold uppercase text-amber-300">
                      {a.tipo} • {a.prefixo} (HH:mm) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Ex.: 01:45"
                      value={a.horasVoo}
                      onChange={e =>
                        handleUpdateAeronaveField(a.aeronaveId, {
                          horasVoo: normalizeHHMMInput(e.target.value)
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* =============================================================== */}
        {/* BLOCO 11: SINOPSE DO VOO                                        */}
        {/* =============================================================== */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <label className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center space-x-2">
              <FileText className="w-4 h-4 text-amber-400" />
              <span>{comEmpregoAeronave ? 'Sinopse do Voo *' : 'Sinopse da Operação *'}</span>
            </label>
            <span
              className={`font-mono text-[11px] font-bold ${
                sinopseVoo.length >= MAX_SINOPSE_VOO ? 'text-amber-400' : 'text-slate-400'
              }`}
            >
              {sinopseVoo.length} / {MAX_SINOPSE_VOO}
            </span>
          </div>
          <textarea
            rows={5}
            maxLength={MAX_SINOPSE_VOO}
            value={sinopseVoo}
            onChange={e => setSinopseVoo(e.target.value)}
            placeholder={
              comEmpregoAeronave
                ? 'Descreva a sinopse completa do voo e da operação aerotática (até 1000 caracteres)...'
                : 'Descreva a sinopse completa da operação (até 1000 caracteres)...'
            }
            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* =============================================================== */}
        {/* BOTÕES FINAIS                                                   */}
        {/* =============================================================== */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleSave(false)}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs rounded-xl border border-slate-700 transition flex items-center space-x-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4 text-amber-400" />
            <span>
              {isSubmitting
                ? 'Salvando...'
                : editingReport
                ? 'Salvar Alterações'
                : 'Salvar Relatório CAT'}
            </span>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleSave(true)}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow transition flex items-center space-x-2 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>{editingReport ? 'Salvar e Imprimir' : 'Salvar e Imprimir Relatório'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
