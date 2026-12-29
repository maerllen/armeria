import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  Department,
  Unit,
  PopOperacional,
  PopLocalEncerramento,
  OperacaoDistanciaTrecho,
  RelatorioOperacaoPolicial,
  MunicipioOperacaoPolicial,
  ViaturaOperacaoPolicial,
  ViaturaOperacaoPolicialOperador,
  EquipeEmpregadaIntegranteOperacao,
  EquipeEmpregadaOperacao,
  OperadorOperacaoPolicial,
  AcionamentoViaOperacao,
  TipoAtendimentoOperacao,
  TipoAtendimentoCategoriaCore,
  TipoAtendimentoOperacionalSub,
  TipoAtendimentoEscoltaSub,
  TipoAtendimentoExplosivosSub,
  TipoAtendimentoAdministrativoSub,
  TipoAtendimentoEstruturadoOperacao,
  TIPOS_ATENDIMENTO_CATEGORIAS_CORE,
  TIPOS_ATENDIMENTO_OPERACIONAL_OPCOES,
  TIPOS_ATENDIMENTO_ESCOLTA_OPCOES,
  TIPOS_ATENDIMENTO_EXPLOSIVOS_OPCOES,
  TIPOS_ATENDIMENTO_ADMINISTRATIVO_OPCOES,
  formatTipoAtendimentoEstruturadoResumo,
  MaterialArrecadadoBusca,
  TipoCriseOperacao,
  TipoArmaApreendidaBusca,
  TipoDrogaApreendidaBusca,
  UnidadeDrogaBusca,
  TipoVeiculoApreendidoBusca,
  AtuacaoSuicidioOperacao,
  ArmaApreendidaBuscaItem,
  DrogaApreendidaBuscaItem,
  VeiculoApreendidoBuscaItem,
  ArmaFogoUtilizadaOperacao,
  ArmaEletricaUtilizadaOperacao,
  AeronaveNaoTripuladaOperacao,
  Material,
  TipoMaterial,
  isCoeUnitName,
  getEquivalentUnitIds,
  formatCoeLabelForReports,
  getSystemLogo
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
import { TopLayerAlert } from './TopLayerAlert';
import { OperacaoPopLogisticaSection } from './OperacaoPopLogisticaSection';
import {
  Shield,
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
  Zap,
  FileText,
  Radio,
  Skull,
  ChevronDown,
  ChevronRight,
  UserCheck,
  RotateCcw
} from 'lucide-react';

export function formatEquipeOuIntegranteResumo(
  equipes?: EquipeEmpregadaOperacao[],
  integrantes?: EquipeEmpregadaIntegranteOperacao[]
): string {
  const teamParts = (equipes || []).map(eq => eq.nome).filter(Boolean);
  const memberParts = (integrantes || []).map(m => `Integrante ${m.name}`).filter(Boolean);
  if (teamParts.length > 0 && memberParts.length > 0) {
    return `${teamParts.join(', ')} e ${memberParts.join(', ')}`;
  }
  if (teamParts.length > 0) return teamParts.join(', ');
  if (memberParts.length > 0) return memberParts.join(', ');
  return '';
}

interface RelatorioOperacoesPolicialFormProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  allUsers: User[];
  activeUnitId?: string;
  activeUnitName: string;
  activeDeptId?: string;
  activeDeptName: string;
  editingReportExternal?: RelatorioOperacaoPolicial | null;
  onClearExternalEdit?: () => void;
  popPrefill?: PopOperacional | null;
  onClearPopPrefill?: () => void;
  onSaved?: () => void;
  dataVersion?: number;
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SINOPSE = 1000;
const MAX_DESC_CURTA = 250;
const MAX_DESC_FUGA = 500;
const MAX_SINOPSE_OBITO = 600;

const MATERIAIS_BUSCA_OPCOES: MaterialArrecadadoBusca[] = [
  'ARMA',
  'DROGA',
  'ELETRÔNICOS',
  'VEÍCULOS',
  'MENOR',
  'OUTROS'
];

const TIPOS_ARMA_BUSCA_OPCOES: TipoArmaApreendidaBusca[] = [
  'Pistola',
  'Revolver',
  'Espingarda',
  'Carabina',
  'Fuzil',
  'Metralhadora',
  'Artesanal'
];

const TIPOS_DROGA_BUSCA_OPCOES: TipoDrogaApreendidaBusca[] = [
  'MACONHA',
  'COCAINA',
  'SINTÉTICA',
  'DESCONHECIDA'
];

const TIPOS_VEICULO_BUSCA_OPCOES: TipoVeiculoApreendidoBusca[] = [
  'Carro',
  'Moto',
  'Caminhonete',
  'Embarcação'
];

const TIPOS_CRISE_OPCOES: TipoCriseOperacao[] = ['DISTÚRBIO', 'SUICÍDIO', 'OUTROS'];

const ATUACOES_SUICIDIO_OPCOES: AtuacaoSuicidioOperacao[] = [
  'Negociador',
  'Arma de incapacitação',
  'Outros'
];

export const formatMandadoPrisaoResumo = (
  mp?: RelatorioOperacaoPolicial['detalhesAdicionais']['mandadoPrisao']
): string => {
  if (!mp?.ativo) return '';
  if (typeof mp.quantidadeAlvos === 'number' && mp.quantidadeAlvos > 0) {
    const alvos = mp.quantidadeAlvos;
    const presos = typeof mp.quantidadePresos === 'number' ? mp.quantidadePresos : mp.foragidoPreso ? alvos : 0;
    const foragidos = Math.max(0, alvos - presos);
    const presosTxt = `${presos} ${presos === 1 ? 'preso' : 'presos'}`;
    if (foragidos === 0) {
      return `Alvos: ${alvos} — ${presosTxt} (todos presos)`;
    }
    const foragTxt = `${foragidos} ${foragidos === 1 ? 'permanece foragido' : 'permanecem foragidos'}`;
    let extra = '';
    if (mp.foragidoNoLocalChegada) {
      const fug = mp.quantidadeFugiram || foragidos;
      extra = ` • No local na chegada: SIM (${fug} ${fug === 1 ? 'fugiu' : 'fugiram'}${
        mp.descricaoFuga ? `: ${mp.descricaoFuga}` : ''
      })`;
    } else if (mp.foragidoNoLocalChegada === false) {
      extra = ' • No local na chegada: NÃO';
    }
    return `Alvos: ${alvos} — ${presosTxt} — ${foragTxt}${extra}`;
  }
  return `Foragido preso: ${mp.foragidoPreso ? 'SIM' : 'NÃO'}`;
};

export const formatMandadoBuscaResumo = (
  mb?: RelatorioOperacaoPolicial['detalhesAdicionais']['mandadoBusca']
): string => {
  if (!mb?.ativo) return '';
  if (!mb.materialArrecadado) return 'Material arrecadado: NÃO';
  const partes: string[] = [];
  for (const m of mb.materiais || []) {
    if (m === 'ARMA') {
      const list = (mb.armasArrecadadas || []).map(a => `${a.quantidade} ${a.tipo}`);
      partes.push(list.length > 0 ? `ARMA (${list.join(', ')})` : 'ARMA');
    } else if (m === 'DROGA') {
      const list = (mb.drogasArrecadadas || []).map(
        d => `${d.quantidade} ${d.unidade === 't' ? 't' : 'kg'} de ${d.tipo}`
      );
      partes.push(list.length > 0 ? `DROGA (${list.join(', ')})` : 'DROGA');
    } else if (m === 'VEÍCULOS') {
      const list = (mb.veiculosArrecadados || []).map(v => `${v.quantidade} ${v.tipo}`);
      partes.push(list.length > 0 ? `VEÍCULOS (${list.join(', ')})` : 'VEÍCULOS');
    } else if (m === 'OUTROS') {
      partes.push(mb.outrosDetalhes ? `OUTROS (${mb.outrosDetalhes})` : 'OUTROS');
    } else {
      partes.push(m);
    }
  }
  return partes.length > 0 ? `Material arrecadado: SIM — ${partes.join(' • ')}` : 'Material arrecadado: SIM';
};

export const formatGerenciamentoCriseResumo = (
  gc?: RelatorioOperacaoPolicial['detalhesAdicionais']['gerenciamentoCrise']
): string => {
  if (!gc?.ativo) return '';
  if (gc.tipo === 'SUICÍDIO') {
    const consumado = gc.suicidioConsumado ? 'SIM' : 'NÃO';
    const atuacao = gc.atuacaoAdotada
      ? ` • Atuação adotada: ${gc.atuacaoAdotada}${
          gc.atuacaoAdotada === 'Outros' && gc.atuacaoOutrosDescricao ? ` (${gc.atuacaoOutrosDescricao})` : ''
        }`
      : '';
    return `Tipo: SUICÍDIO • Consumado: ${consumado}${atuacao}`;
  }
  return `Tipo: ${gc.tipo}${gc.outrosDetalhes ? ` (${gc.outrosDetalhes})` : ''}`;
};

const getTodayBrasilia = (): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

export const parsePolOpTimestampMs = (val?: string | null): number => {
  if (!val) return Date.now();
  const str = String(val).trim();
  const normalized = str.includes('T') ? str : str.replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? Date.now() : parsed;
};

export const getPolOpRemainingEditMs = (createdAt?: string | null, nowMs: number = Date.now()): number => {
  const createdMs = parsePolOpTimestampMs(createdAt);
  return Math.max(0, createdMs + THREE_DAYS_MS - nowMs);
};

export const formatRemainingCountdown = (remainingMs: number): string => {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return days > 0 ? `${days}d ${pad(hours)}:${pad(mins)}:${pad(secs)}` : `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
};

export const isPolOpOperatorEffectivelySigned = (
  op: OperadorOperacaoPolicial,
  createdAt?: string | null
): { signed: boolean; autoSigned: boolean } => {
  if (op.signed) {
    return { signed: true, autoSigned: Boolean(op.autoSigned) };
  }
  const elapsed = Date.now() - parsePolOpTimestampMs(createdAt);
  if (elapsed >= THIRTY_DAYS_MS) {
    return { signed: true, autoSigned: true };
  }
  return { signed: false, autoSigned: false };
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

export function printRelatorioOperacaoPolicial(
  rel: RelatorioOperacaoPolicial,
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
  const unitLabel = issuerUnitObj?.name || rel.unitName || unitObj?.name || fallbackUnitName || 'Unidade Policial';
  const deptLabel = issuerDeptObj?.name || deptObj?.name || fallbackDeptName || 'Polícia Civil de Minas Gerais';

  const municipiosTodos = [
    `${rel.municipioOperacao}/${rel.estadoOperacao}`,
    ...(!rel.apenasUmMunicipio ? (rel.outrosMunicipios || []).map(m => `${m.municipio}/${m.uf}`) : [])
  ];

  const docTitle = buildStandardDocumentTitle(
    `Sinopse de Operação — ${rel.municipioOperacao}/${rel.estadoOperacao}`,
    unitLabel,
    formatDateBr(rel.dataOperacao)
  );
  const filename = buildStandardDocumentFilename(
    `Sinopse_Operacao_${rel.municipioOperacao}_${unitLabel}`,
    rel.dataOperacao
  );

  const viaturasHtml =
    (rel.viaturas || []).length > 0
      ? (rel.viaturas || [])
          .map(v => {
            const opsVtr = Array.isArray(v.operadores) ? v.operadores : [];
            const opsText =
              opsVtr.length > 0
                ? `<div style="margin-top:2px;margin-left:10px;font-size:10.5px;font-weight:500;color:#334155;">Componentes (${opsVtr.length}/${Number(v.ocupacaoMaxima) || 5}): ${opsVtr
                    .map(op => {
                      const numOp = op.numeroOperador ? ` [Op. ${escapeHtmlText(op.numeroOperador)}]` : '';
                      const extTag = op.isExterno ? ' (Externo)' : '';
                      return `${escapeHtmlText(op.name)}${numOp}${extTag}`;
                    })
                    .join(', ')}</div>`
                : '';
            return `<div style="margin-bottom:4px;"><strong>${escapeHtmlText(v.placa)}</strong>${
              v.descricao ? ` — ${escapeHtmlText(v.descricao)}` : ''
            }${opsText}</div>`;
          })
          .join('')
      : 'Nenhuma viatura informada';

  const tipoAtendimentoDisplay = formatTipoAtendimentoEstruturadoResumo(
    rel.tiposAtendimentoEstruturado,
    rel.tipoAtendimento
  );

  const equipeOuIntegranteResumo = formatEquipeOuIntegranteResumo(
    rel.equipesEmpregadas,
    rel.integrantesEmpregados
  );
  const equipesDetalhesHtml = (rel.equipesEmpregadas || [])
    .map(eq => {
      const members = Array.isArray(eq.integrantes) ? eq.integrantes : [];
      const removed = Array.isArray(eq.integrantesRemovidos) ? eq.integrantesRemovidos : [];
      if (members.length === 0 && removed.length === 0) return '';
      const activeNames = members
        .map(m => {
          const maspTxt = m.masp ? ` (MASP ${escapeHtmlText(formatMasp(m.masp))})` : '';
          const subTxt = m.substituidoDeNome
            ? ` [em substituição a ${escapeHtmlText(m.substituidoDeNome)}]`
            : m.adicionadoManual
            ? ' [incluído]'
            : '';
          return `${escapeHtmlText(m.name)}${maspTxt}${subTxt}`;
        })
        .join(', ');
      const removedTxt =
        removed.length > 0
          ? ` — Retirado(s): ${removed.map(r => escapeHtmlText(r.name)).join(', ')}`
          : '';
      return `<div style="margin-top:3px;font-size:10.5px;color:#334155;"><strong>${escapeHtmlText(eq.nome)}:</strong> ${activeNames || 'Sem integrantes ativos'}${removedTxt}</div>`;
    })
    .filter(Boolean)
    .join('');
  const integrantesAvulsosDetalhesHtml =
    (rel.integrantesEmpregados || []).length > 0
      ? `<div style="margin-top:3px;font-size:10.5px;color:#334155;"><strong>Integrante(s) avulso(s):</strong> ${(rel.integrantesEmpregados || [])
          .map(m => `${escapeHtmlText(m.name)}${m.masp ? ` (MASP ${escapeHtmlText(formatMasp(m.masp))})` : ''}`)
          .join(', ')}</div>`
      : '';

  const equipesEmpregadasHtml = equipeOuIntegranteResumo
    ? `
        <div class="info-box full">
          <div class="info-label">Equipe ou Integrante</div>
          <div class="info-value">${escapeHtmlText(equipeOuIntegranteResumo)}</div>
          ${equipesDetalhesHtml}
          ${integrantesAvulsosDetalhesHtml}
        </div>
      `
    : '';

  const redsHtml = rel.reds
    ? `
        <div class="info-box">
          <div class="info-label">REDS</div>
          <div class="info-value" style="font-family:monospace;">${escapeHtmlText(rel.reds)}</div>
        </div>
      `
    : '';

  const apoioHtml =
    rel.tipoAtendimento === 'Operação prevista' || rel.tipoAtendimento === 'Operação extraordinária'
      ? `
        <div class="info-box full">
          <div class="info-label">Departamento(s) de Apoio</div>
          <div class="info-value">${(rel.departamentosApoio || []).map(d => escapeHtmlText(d)).join(' • ') || '-'}</div>
          ${
            rel.tipoAtendimento === 'Operação extraordinária' && rel.descricaoApoio
              ? `<div style="margin-top:4px;font-size:11px;color:#334155;"><strong>Descrição do Apoio:</strong> ${escapeHtmlText(rel.descricaoApoio)}</div>`
              : ''
          }
        </div>
      `
      : rel.tipoAtendimento === 'Emergencial' && rel.descricaoEmergencia
      ? `
        <div class="info-box full">
          <div class="info-label">Descrição da Emergência</div>
          <div class="info-value" style="font-weight:500;">${escapeHtmlText(rel.descricaoEmergencia)}</div>
        </div>
      `
      : '';

  const det = rel.detalhesAdicionais || {};
  const detalhesLinhas: string[] = [];
  if (det.mandadoPrisao?.ativo) {
    detalhesLinhas.push(
      `<li><strong>Mandado de Prisão:</strong> ${escapeHtmlText(formatMandadoPrisaoResumo(det.mandadoPrisao))}</li>`
    );
  }
  if (det.mandadoBusca?.ativo) {
    detalhesLinhas.push(
      `<li><strong>Mandado de Busca:</strong> ${escapeHtmlText(formatMandadoBuscaResumo(det.mandadoBusca))}</li>`
    );
  }
  if (det.gerenciamentoCrise?.ativo) {
    detalhesLinhas.push(
      `<li><strong>Gerenciamento de Crise:</strong> ${escapeHtmlText(formatGerenciamentoCriseResumo(det.gerenciamentoCrise))}</li>`
    );
  }
  if (rel.enderecoFato) {
    detalhesLinhas.push(
      `<li><strong>Endereço do Fato:</strong> ${escapeHtmlText(rel.enderecoFato)}</li>`
    );
  }
  if (rel.unidadeSolicitante) {
    detalhesLinhas.push(
      `<li><strong>Unidade Solicitante:</strong> ${escapeHtmlText(rel.unidadeSolicitante)}</li>`
    );
  }
  if (rel.houveFlagrante !== null && rel.houveFlagrante !== undefined) {
    detalhesLinhas.push(
      `<li><strong>Houve Flagrante:</strong> ${rel.houveFlagrante ? 'SIM' : 'NÃO'}</li>`
    );
  }
  const antPrint = det.aeronavesNaoTripuladas;
  if (antPrint?.ativo && Array.isArray(antPrint.itens) && antPrint.itens.length > 0) {
    const droneItemsStr = antPrint.itens
      .map(it => {
        const parts = [escapeHtmlText(it.nome)];
        if (it.numeroSerie) parts.push(`Nº Série: ${escapeHtmlText(it.numeroSerie)}`);
        if (it.localGuarda) parts.push(`Cofre: ${escapeHtmlText(it.localGuarda)}`);
        const pilotParts = [escapeHtmlText(it.pilotoNome || 'N/I')];
        if (it.pilotoMasp) pilotParts.push(`MASP: ${escapeHtmlText(formatMasp(it.pilotoMasp))}`);
        if (it.pilotoUnitName) {
          pilotParts.push(
            it.pilotoExterno
              ? `${escapeHtmlText(it.pilotoUnitName)} (Outra Unidade)`
              : escapeHtmlText(it.pilotoUnitName)
          );
        }
        return `${parts.join(' • ')} — <strong>Piloto:</strong> ${pilotParts.join(' • ')}`;
      })
      .join('<br/>');
    detalhesLinhas.push(
      `<li><strong>Aeronaves Não Tripuladas (SIM):</strong><div style="margin-top:3px;padding-left:8px;">${droneItemsStr}</div></li>`
    );
  } else if (rel.utilizouDrone !== null && rel.utilizouDrone !== undefined) {
    detalhesLinhas.push(
      `<li><strong>Aeronaves Não Tripuladas:</strong> ${rel.utilizouDrone ? 'SIM' : 'NÃO'}</li>`
    );
  }

  const detalhesHtml =
    detalhesLinhas.length > 0
      ? `<div class="section-title">Detalhes Adicionais</div><ul class="clean-list">${detalhesLinhas.join('')}</ul>`
      : '';

  let armasHtml = '';
  if (rel.utilizouArmaFogoOuEletrica) {
    const fogoRows = (rel.armasFogo || [])
      .map(
        a => `
        <li>
          <strong>[${a.origem === 'ACERVO' ? 'Acervo' : 'Fora do Acervo'}]</strong>
          ${escapeHtmlText(a.marca)} ${escapeHtmlText(a.modelo)} • Nº Série: <strong>${escapeHtmlText(a.numeroSerie)}</strong> • Calibre: ${escapeHtmlText(a.calibre)} • Disparos: <strong>${Number(a.quantidadeTiros || 0)}</strong>
        </li>`
      )
      .join('');
    const eletRows = (rel.armasEletricas || [])
      .map(
        e => `
        <li>
          <strong>${escapeHtmlText(e.tipo || 'Equipamento')}</strong> — ${escapeHtmlText(e.nome)}${
            e.numeroSerie ? ` • Nº Série: ${escapeHtmlText(e.numeroSerie)}` : ''
          }${
            e.acautelado && e.usuarioCautelaNome
              ? ` • Acautelado para: ${escapeHtmlText(e.usuarioCautelaNome)}`
              : ' • Disponível na unidade'
          }
        </li>`
      )
      .join('');
    armasHtml = `
      <div class="section-title">Emprego de Arma de Fogo / Incapacitação Elétrica</div>
      ${fogoRows ? `<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:4px;">Armas de Fogo</div><ul class="clean-list">${fogoRows}</ul>` : ''}
      ${eletRows ? `<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;margin:8px 0 4px;">Armas de Incapacitação Elétrica</div><ul class="clean-list">${eletRows}</ul>` : ''}
    `;
  }

  const qtdObitosPrint = rel.houveObito ? Math.max(1, Number(rel.quantidadeObitos) || 1) : 0;
  const mesmaSinopsePrint = rel.mesmaSinopseObito !== false;
  const obitoSinopsesList = Array.isArray(rel.sinopsesObitos) ? rel.sinopsesObitos : [];
  const obitoHtml = rel.houveObito
    ? `
      <div class="section-title" style="color:#991b1b;border-color:#fca5a5;">
        Registro de Óbito no Atendimento / Em Decorrência Dele — Quantidade: ${qtdObitosPrint}
      </div>
      ${
        !mesmaSinopsePrint && obitoSinopsesList.length > 0
          ? obitoSinopsesList
              .map(
                (txt, idx) => `
              <div style="margin-bottom:8px;">
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#991b1b;margin-bottom:3px;">
                  Sinopse — Óbito ${idx + 1}
                </div>
                <div class="desc-box" style="border-color:#fca5a5;background:#fef2f2;min-height:42px;">${escapeHtmlText(txt)}</div>
              </div>`
              )
              .join('')
          : `<div class="desc-box" style="border-color:#fca5a5;background:#fef2f2;">${escapeHtmlText(rel.sinopseObito || '')}</div>`
      }
    `
    : `
      <div class="info-box full" style="margin-top:10px;">
        <div class="info-label">Óbito no atendimento ou em decorrência dele?</div>
        <div class="info-value">NÃO</div>
      </div>
    `;

  const operadoresList = rel.operadores || [];
  // Assinaturas: sem bordas, linha horizontal acima do nome para assinatura física + dados abaixo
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
          return `
            <div class="sig-card">
              <div class="sig-line"></div>
              <div class="sig-name">${escapeHtmlText(op.name)}${
                op.numeroOperador ? ` <span style="font-family:monospace;font-size:11px;color:#334155;">[Op. ${escapeHtmlText(op.numeroOperador)}]</span>` : ''
              }</div>
              <div class="sig-cargo">${escapeHtmlText(op.cargo || 'Policial Civil')}</div>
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
        .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 12px; }
        .info-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
        .info-box.full { grid-column: 1 / -1; }
        .info-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 2px; }
        .info-value { font-size: 12px; font-weight: 700; color: #0f172a; }
        .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 14px 0 8px; }
        .desc-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #ffffff; white-space: pre-wrap; min-height: 64px; font-size: 12px; }
        .clean-list { margin: 4px 0 8px 18px; padding: 0; font-size: 11.5px; }
        .clean-list li { margin-bottom: 4px; }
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
          <h1>Polícia Civil de Minas Gerais — Sinopse de Operação</h1>
          <p>${escapeHtmlText(deptLabel)} • Unidade: ${escapeHtmlText(unitLabel)}</p>
          <p>Data Saída Base: ${escapeHtmlText(formatDateBr(rel.dataSaidaBase || rel.dataOperacao))} • Hora Saída Base: ${escapeHtmlText(rel.horaSaidaBase)} • Data Operação: ${escapeHtmlText(formatDateBr(rel.dataOperacao))} • Horário do Briefing: ${escapeHtmlText(rel.horaOperacao)}</p>
        </div>
      </div>

      <div class="meta-grid">
        <div class="info-box">
          <div class="info-label">Município(s) da Operação</div>
          <div class="info-value">${municipiosTodos.map(m => escapeHtmlText(m)).join(' • ')}</div>
        </div>
        <div class="info-box">
          <div class="info-label">Acionamento Via</div>
          <div class="info-value">${escapeHtmlText(rel.acionamentoVia)}${
            rel.acionamentoVia === 'OUTROS' && rel.acionamentoOutrosDescricao
              ? ` — ${escapeHtmlText(rel.acionamentoOutrosDescricao)}`
              : ''
          }</div>
          ${
            rel.acionamentoObservacoes
              ? `<div style="margin-top:3px;font-size:10.5px;color:#334155;"><strong>Observações:</strong> ${escapeHtmlText(rel.acionamentoObservacoes)}</div>`
              : ''
          }
        </div>
        <div class="info-box ${redsHtml ? '' : 'full'}">
          <div class="info-label">Tipo de Atendimento</div>
          <div class="info-value">${escapeHtmlText(tipoAtendimentoDisplay)}</div>
        </div>
        ${redsHtml}
        <div class="info-box full">
          <div class="info-label">Viatura(s) Empregada(s) e Componentes</div>
          <div class="info-value" style="font-weight:600;font-size:11px;">${viaturasHtml}</div>
        </div>
        ${equipesEmpregadasHtml}
        ${apoioHtml}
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

      <div class="section-title">Sinopse da Operação</div>
      <div class="desc-box">${escapeHtmlText(rel.sinopse)}</div>

      ${detalhesHtml}
      ${armasHtml}
      ${obitoHtml}
      ${assinaturasHtml}
    </body>
    </html>
  `;

  printDocumentInPage(html, filename);
}

export const RelatorioOperacoesPolicialForm: React.FC<RelatorioOperacoesPolicialFormProps> = ({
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

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedbackState] = useState<{ id: number; type: 'success' | 'error'; message: string } | null>(null);
  const setFeedback = (fb: { type: 'success' | 'error'; message: string } | null) => {
    setFeedbackState(fb ? { ...fb, id: Date.now() + Math.random() } : null);
  };
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Editing target & POP vinculado
  const [editingReport, setEditingReport] = useState<RelatorioOperacaoPolicial | null>(null);
  const [linkedPopId, setLinkedPopId] = useState<string>('');
  const [linkedPopCodigo, setLinkedPopCodigo] = useState<string>('');
  const [linkedPopObj, setLinkedPopObj] = useState<PopOperacional | null>(null);

  // Término, Retorno à Base, Local de Encerramento e Distância Percorrida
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

  // 1. Data e Horários (ordem: Data Saída Base, Hora Saída Base, Data Operação, Horário do Briefing)
  const [dataSaidaBase, setDataSaidaBase] = useState<string>(() => getTodayBrasilia());
  const [horaSaidaBase, setHoraSaidaBase] = useState<string>('06:00');
  const [dataOperacao, setDataOperacao] = useState<string>(() => getTodayBrasilia());
  const [horaOperacao, setHoraOperacao] = useState<string>('06:00');

  // 2. Localização (Estado padrão MG + Município + Outros municípios)
  const [estadoOperacao, setEstadoOperacao] = useState<string>('MG');
  const [municipiosPrimarios, setMunicipiosPrimarios] = useState<string[]>(() => getCachedMunicipiosPorUF('MG'));
  const [loadingMunPrimario, setLoadingMunPrimario] = useState<boolean>(false);
  const [municipioOperacao, setMunicipioOperacao] = useState<string>('');
  const [apenasUmMunicipio, setApenasUmMunicipio] = useState<boolean>(true);
  const [outrosMunicipios, setOutrosMunicipios] = useState<MunicipioOperacaoPolicial[]>([]);
  const [extraUf, setExtraUf] = useState<string>('MG');
  const [municipiosExtra, setMunicipiosExtra] = useState<string[]>(() => getCachedMunicipiosPorUF('MG'));
  const [loadingMunExtra, setLoadingMunExtra] = useState<boolean>(false);
  const [extraMunicipio, setExtraMunicipio] = useState<string>('');

  // 3. Viaturas e Operadores da Unidade (associados por viatura, respeitando ocupação máxima)
  const [viaturasSelecionadas, setViaturasSelecionadas] = useState<ViaturaOperacaoPolicial[]>([]);
  const [operadoresSelecionados, setOperadoresSelecionados] = useState<OperadorOperacaoPolicial[]>(() => [
    {
      userId: currentUser.id,
      name: currentUser.name,
      masp: currentUser.masp || '',
      cargo: currentUser.cargo || '',
      unitId: currentUser.unitId || effectiveUnitId,
      unitName: activeUnitName,
      numeroOperador: currentUser.numeroOperador || undefined,
      isCreator: true,
      signed: true,
      signedAt: new Date().toISOString()
    }
  ]);
  const [operatorSearch, setOperatorSearch] = useState<string>('');
  const [viaturaOperatorSearches, setViaturaOperatorSearches] = useState<Record<string, string>>({});

  // 4. Acionamento & Tipo de Atendimento (multi-seleção estruturada)
  const [acionamentoVia, setAcionamentoVia] = useState<AcionamentoViaOperacao>('CEPOLC');
  const [acionamentoOutrosDescricao, setAcionamentoOutrosDescricao] = useState<string>('');
  const [acionamentoObservacoes, setAcionamentoObservacoes] = useState<string>('');
  const [tiposAtendimentoEstruturado, setTiposAtendimentoEstruturado] = useState<TipoAtendimentoEstruturadoOperacao>({
    categorias: ['Operacional'],
    operacionalOpcoes: ['Operação'],
    escoltaOpcoes: [],
    explosivosOpcoes: [],
    administrativoOpcoes: []
  });
  const [tipoAtendimento, setTipoAtendimento] = useState<TipoAtendimentoOperacao>('Operacional');
  const [departamentosApoio, setDepartamentosApoio] = useState<string[]>([]);
  const [descricaoApoio, setDescricaoApoio] = useState<string>('');
  const [descricaoEmergencia, setDescricaoEmergencia] = useState<string>('');

  // 5. Sinopse, REDS e Equipe ou Integrante
  const [sinopse, setSinopse] = useState<string>('');
  const [reds, setReds] = useState<string>('');
  const [equipesEmpregadas, setEquipesEmpregadas] = useState<EquipeEmpregadaOperacao[]>([]);
  const [integrantesEmpregados, setIntegrantesEmpregados] = useState<EquipeEmpregadaIntegranteOperacao[]>([]);
  const [selecaoEquipeOuIntegranteModo, setSelecaoEquipeOuIntegranteModo] = useState<'EQUIPE' | 'INTEGRANTE'>('EQUIPE');
  const [integranteSearchTerm, setIntegranteSearchTerm] = useState<string>('');
  const [editingTeamMemberKey, setEditingTeamMemberKey] = useState<string | null>(null);
  const [addMemberToTeamByTeamId, setAddMemberToTeamByTeamId] = useState<Record<string, string>>({});
  const [expandedTeamIds, setExpandedTeamIds] = useState<Record<string, boolean>>({});

  // 6. Detalhe Adicional (múltiplo)
  const [hasMandadoPrisao, setHasMandadoPrisao] = useState<boolean>(false);
  const [quantidadeAlvosStr, setQuantidadeAlvosStr] = useState<string>('1');
  const [quantidadePresosStr, setQuantidadePresosStr] = useState<string>('1');
  const [foragidoNoLocalChegada, setForagidoNoLocalChegada] = useState<boolean>(false);
  const [quantidadeFugiramStr, setQuantidadeFugiramStr] = useState<string>('1');
  const [descricaoFuga, setDescricaoFuga] = useState<string>('');

  const [hasMandadoBusca, setHasMandadoBusca] = useState<boolean>(false);
  const [materialArrecadado, setMaterialArrecadado] = useState<boolean>(false);
  const [materiaisBusca, setMateriaisBusca] = useState<MaterialArrecadadoBusca[]>([]);
  const [armasBusca, setArmasBusca] = useState<ArmaApreendidaBuscaItem[]>([]);
  const [armaBuscaTipoDraft, setArmaBuscaTipoDraft] = useState<TipoArmaApreendidaBusca>('Pistola');
  const [armaBuscaQtdDraft, setArmaBuscaQtdDraft] = useState<string>('1');
  const [drogasBusca, setDrogasBusca] = useState<DrogaApreendidaBuscaItem[]>([]);
  const [drogaBuscaTipoDraft, setDrogaBuscaTipoDraft] = useState<TipoDrogaApreendidaBusca>('MACONHA');
  const [drogaBuscaQtdDraft, setDrogaBuscaQtdDraft] = useState<string>('');
  const [drogaBuscaUnidadeDraft, setDrogaBuscaUnidadeDraft] = useState<UnidadeDrogaBusca>('kg');
  const [veiculosBusca, setVeiculosBusca] = useState<VeiculoApreendidoBuscaItem[]>([]);
  const [veiculoBuscaTipoDraft, setVeiculoBuscaTipoDraft] = useState<TipoVeiculoApreendidoBusca>('Carro');
  const [veiculoBuscaQtdDraft, setVeiculoBuscaQtdDraft] = useState<string>('1');
  const [materiaisBuscaOutros, setMateriaisBuscaOutros] = useState<string>('');

  const [hasGerenciamentoCrise, setHasGerenciamentoCrise] = useState<boolean>(false);
  const [tipoCrise, setTipoCrise] = useState<TipoCriseOperacao>('DISTÚRBIO');
  const [suicidioConsumado, setSuicidioConsumado] = useState<boolean>(false);
  const [atuacaoSuicidio, setAtuacaoSuicidio] = useState<AtuacaoSuicidioOperacao>('Negociador');
  const [atuacaoSuicidioOutros, setAtuacaoSuicidioOutros] = useState<string>('');
  const [tipoCriseOutros, setTipoCriseOutros] = useState<string>('');

  // 6B. Aeronaves não tripuladas (cofre Materiais da unidade + piloto por MASP de qualquer unidade)
  const [utilizouAeronaveNaoTripulada, setUtilizouAeronaveNaoTripulada] = useState<boolean>(false);
  const [aeronavesNaoTripuladas, setAeronavesNaoTripuladas] = useState<AeronaveNaoTripuladaOperacao[]>([]);
  const [dronePilotSearchByMatId, setDronePilotSearchByMatId] = useState<Record<string, string>>({});

  // 7. Uso de Arma de Fogo ou Incapacitação Elétrica
  const [utilizouArma, setUtilizouArma] = useState<boolean>(false);
  const [utilizouArmaFogo, setUtilizouArmaFogo] = useState<boolean>(false);
  const [armasFogo, setArmasFogo] = useState<ArmaFogoUtilizadaOperacao[]>([]);
  const [armaOrigemDraft, setArmaOrigemDraft] = useState<'ACERVO' | 'FORA_DO_ACERVO'>('ACERVO');
  const [weaponSearchDraft, setWeaponSearchDraft] = useState<string>('');
  const [selectedWeaponIdDraft, setSelectedWeaponIdDraft] = useState<string>('');
  const [foraMarcaDraft, setForaMarcaDraft] = useState<string>('');
  const [foraModeloDraft, setForaModeloDraft] = useState<string>('');
  const [foraSerieDraft, setForaSerieDraft] = useState<string>('');
  const [foraCalibreDraft, setForaCalibreDraft] = useState<string>('');
  const [tirosDraft, setTirosDraft] = useState<string>('0');

  const [utilizouArmaEletrica, setUtilizouArmaEletrica] = useState<boolean>(false);
  const [armasEletricas, setArmasEletricas] = useState<ArmaEletricaUtilizadaOperacao[]>([]);
  const [electricSearch, setElectricSearch] = useState<string>('');

  // 8. Óbito
  const [houveObito, setHouveObito] = useState<boolean>(false);
  const [quantidadeObitosStr, setQuantidadeObitosStr] = useState<string>('1');
  const [mesmaSinopseObito, setMesmaSinopseObito] = useState<boolean>(true);
  const [sinopseObito, setSinopseObito] = useState<string>('');
  const [sinopsesObitos, setSinopsesObitos] = useState<string[]>(['']);

  // Tick every second for 3-day countdown
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Load primary state municipalities when estadoOperacao changes
  useEffect(() => {
    let active = true;
    const cached = getCachedMunicipiosPorUF(estadoOperacao);
    setMunicipiosPrimarios(cached);
    setLoadingMunPrimario(estadoOperacao !== 'MG');
    fetchMunicipiosPorUF(estadoOperacao)
      .then(list => {
        if (active) setMunicipiosPrimarios(list);
      })
      .finally(() => {
        if (active) setLoadingMunPrimario(false);
      });
    return () => {
      active = false;
    };
  }, [estadoOperacao]);

  // Load extra state municipalities when extraUf changes
  useEffect(() => {
    let active = true;
    const cached = getCachedMunicipiosPorUF(extraUf);
    setMunicipiosExtra(cached);
    setLoadingMunExtra(extraUf !== 'MG');
    fetchMunicipiosPorUF(extraUf)
      .then(list => {
        if (active) setMunicipiosExtra(list);
      })
      .finally(() => {
        if (active) setLoadingMunExtra(false);
      });
    return () => {
      active = false;
    };
  }, [extraUf]);

  // Load external editing report when triggered from "Meus Relatórios"
  useEffect(() => {
    if (editingReportExternal) {
      populateFormForEdit(editingReportExternal);
      if (onClearExternalEdit) onClearExternalEdit();
    }
  }, [editingReportExternal]);

  // Helper reutilizável para herdar dados de um POP (via popPrefill ou botão "Comunicar com POP")
  const applyPopToForm = (sourcePop: PopOperacional) => {
    setEditingReport(null);
    const popCode = sourcePop.codigoUnico || sourcePop.popReferenciaCodigo || sourcePop.id;
    setLinkedPopId(sourcePop.id);
    setLinkedPopCodigo(popCode);
    setLinkedPopObj(sourcePop);

    const dataOp = String(sourcePop.dataBriefing || sourcePop.dataSaidaUnidade || getTodayBrasilia()).slice(0, 10);
    const dataSaida = String(sourcePop.dataSaidaUnidade || dataOp).slice(0, 10);
    const horaSaida = String(sourcePop.horaSaidaUnidade || sourcePop.horaBriefing || '06:00').slice(0, 5);
    const horaBrf = String(sourcePop.horaBriefing || sourcePop.horaSaidaUnidade || '06:00').slice(0, 5);
    setDataSaidaBase(dataSaida);
    setHoraSaidaBase(horaSaida);
    setDataOperacao(dataOp);
    setHoraOperacao(horaBrf);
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
      setEstadoOperacao(String(validCities[0].uf || 'MG').toUpperCase());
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
      setEstadoOperacao(String(sourcePop.estadoBriefing || (sourcePop as any).ufBriefing || 'MG').toUpperCase());
      setMunicipioOperacao(sourcePop.cidadeBriefing);
      setApenasUmMunicipio(true);
      setOutrosMunicipios([]);
    }

    const origem = sourcePop.origemDemanda;
    if (origem === 'CEPOLC') {
      setAcionamentoVia('CEPOLC');
      setAcionamentoOutrosDescricao('');
      setAcionamentoObservacoes(sourcePop.origemDemandaDescricao || '');
    } else if (origem === 'SEI') {
      setAcionamentoVia('SEI');
      setAcionamentoOutrosDescricao('');
      setAcionamentoObservacoes(sourcePop.origemDemandaDescricao || '');
    } else if (origem) {
      setAcionamentoVia('OUTROS');
      setAcionamentoOutrosDescricao(
        `${origem}${sourcePop.origemDemandaDescricao ? `: ${sourcePop.origemDemandaDescricao}` : ''}`.slice(0, 200)
      );
      setAcionamentoObservacoes(sourcePop.origemDemandaDescricao || '');
    }

    const deptsApoioPop = Array.from(
      new Set([
        ...(sourcePop.departamentosOperacao || []),
        ...(sourcePop.departamentosApoio || []).map(d => d.departmentName || (d as any).departmentCode || '').filter(Boolean)
      ])
    );
    if (deptsApoioPop.length > 0) {
      setDepartamentosApoio(deptsApoioPop);
    }

    // Map viaturas from POP (top-level + viaturas designadas nos alvos)
    const catalogViaturas = storage.getViaturas();
    const rawPopVtrs = [
      ...(sourcePop.viaturas || []),
      ...(sourcePop.alvos || []).flatMap(a =>
        (a.equipes || []).flatMap(eq => eq.viaturas || [])
      )
    ];
    const seenVtrPlates = new Set<string>();
    const mappedViaturas: ViaturaOperacaoPolicial[] = rawPopVtrs
      .filter(v => {
        if (!v || !v.placa) return false;
        const key = String(v.placa).trim().toUpperCase();
        if (seenVtrPlates.has(key)) return false;
        seenVtrPlates.add(key);
        return true;
      })
      .map(v => {
        const cat = catalogViaturas.find(c => c.id === v.id || c.placa === v.placa);
        return {
          id: cat?.id || v.id || `pop-vtr-${v.placa}`,
          placa: v.placa,
          descricao: v.descricao || cat?.descricao || '',
          ocupacaoMaxima: Math.max(1, Number(cat?.ocupacaoMaxima) || 5),
          operadores: []
        };
      });
    setViaturasSelecionadas(mappedViaturas);

    // Map operadores from POP teams (equipesUnidade + alvos.equipes + alvos.guia)
    const opsMap = new Map<string, OperadorOperacaoPolicial>();
    opsMap.set(currentUser.id, {
      userId: currentUser.id,
      name: currentUser.name,
      masp: currentUser.masp || '',
      cargo: currentUser.cargo || '',
      unitId: currentUser.unitId || effectiveUnitId,
      unitName: activeUnitName,
      numeroOperador: currentUser.numeroOperador || undefined,
      isCreator: true,
      signed: true,
      signedAt: new Date().toISOString()
    });
    const addMember = (m?: { userId?: string; name?: string; masp?: string; cargo?: string }) => {
      if (!m?.userId || opsMap.has(m.userId)) return;
      const foundUser = allUsers.find(u => u.id === m.userId);
      opsMap.set(m.userId, {
        userId: m.userId,
        name: foundUser?.name || m.name || '',
        masp: foundUser?.masp || m.masp || '',
        cargo: foundUser?.cargo || m.cargo || '',
        unitId: foundUser?.unitId || effectiveUnitId,
        unitName: activeUnitName,
        numeroOperador: foundUser?.numeroOperador || undefined,
        isCreator: false,
        signed: false
      });
    };
    const popTeamList = [
      ...(sourcePop.equipesUnidade || []),
      ...((sourcePop as any).equipesParticipantes || [])
    ];
    for (const eq of popTeamList) {
      for (const m of eq.membros || []) addMember(m);
    }
    for (const a of sourcePop.alvos || []) {
      if (a.guia) addMember(a.guia);
      for (const eq of a.equipes || []) {
        for (const m of eq.membros || []) addMember(m);
      }
    }
    setOperadoresSelecionados(Array.from(opsMap.values()));

    const tiposDemandaList =
      Array.isArray(sourcePop.tiposDemanda) && sourcePop.tiposDemanda.length > 0
        ? sourcePop.tiposDemanda
        : sourcePop.tipoDemanda
        ? String(sourcePop.tipoDemanda)
            .split(/[,;|]/)
            .map(s => s.trim())
            .filter(Boolean)
        : [];
    const hasBuscaFromAlvos = (sourcePop.alvos || []).some(a => a.possuiMandadoBusca === true);
    const hasPrisaoFromAlvos = (sourcePop.alvos || []).some(a =>
      (a.pessoas || []).some(
        p => p.tipoMandado === 'COM_MANDADO_PRISAO' || p.tipoMandado === 'MANDADO_APREENSAO_MENOR'
      )
    );
    if (tiposDemandaList.includes('Mandado de busca') || hasBuscaFromAlvos) {
      setHasMandadoBusca(true);
    }
    if (tiposDemandaList.includes('Cumprimento de mandado de prisão') || hasPrisaoFromAlvos) {
      setHasMandadoPrisao(true);
    }

    const demandaLabel = tiposDemandaList.join(', ');
    const popTitle = sourcePop.tituloPop || (sourcePop as any).titulo || '';
    const sinopseParts = [
      popTitle ? `Operação (${popCode}): ${popTitle}.` : `Operação vinculada ao POP ${popCode}.`,
      demandaLabel ? `Demanda(s): ${demandaLabel}.` : '',
      sourcePop.observacoes || '',
      sourcePop.informacoesComplementares || ''
    ]
      .map(s => s.trim())
      .filter(Boolean);
    setSinopse(sinopseParts.join(' ').slice(0, MAX_SINOPSE));

    setFeedback({
      type: 'success',
      message: `Dados herdados do POP ${popCode}. Revise os campos editáveis, informe o término e retorno à base e finalize a operação.`
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Prefill operational report directly from closed POP
  useEffect(() => {
    if (!popPrefill) return;
    applyPopToForm(popPrefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popPrefill?.id]);

  const allOpReports = useMemo(() => storage.getRelatoriosOperacoesPolicial(), [dataVersion, nowMs > 0]);

  // Editable reports within 3-day window where current user is cited (including inside viaturas[].operadores)
  const editableReports3Days = useMemo(() => {
    return allOpReports.filter(rel => {
      const rem = getPolOpRemainingEditMs(rel.createdAt, nowMs);
      if (rem <= 0) return false;
      const isCited =
        rel.criadorId === currentUser.id ||
        (rel.operadores || []).some(op => op.userId === currentUser.id) ||
        (rel.viaturas || []).some(v => (v.operadores || []).some(op => op.userId === currentUser.id));
      return isCited;
    });
  }, [allOpReports, nowMs, currentUser.id]);

  // Selected municipality keys (to prevent duplicates!)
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

  const equivalentUnitIds = useMemo(
    () => getEquivalentUnitIds(effectiveUnitId, units),
    [effectiveUnitId, units]
  );
  const isCoreUnit = isCoeUnitName(activeUnitName) || isCoeUnitName(activeUnitObj?.sigla);

  // Equipes cadastradas na unidade ativa (módulo Usuários)
  const unitEquipes = useMemo(() => {
    if (!effectiveUnitId) return [];
    return storage
      .getEquipesUnidade()
      .filter(eq => equivalentUnitIds.has(eq.unitId))
      .sort((a, b) => {
        const ordA = Number(a.ordemExibicao ?? 0);
        const ordB = Number(b.ordemExibicao ?? 0);
        if (ordA !== ordB) return ordA - ordB;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [effectiveUnitId, equivalentUnitIds, dataVersion]);

  // Todas as equipes cadastradas na unidade do usuário (excluindo apenas cabeçalhos de setor sem integrantes)
  const selectableUnitEquipes = useMemo(() => {
    return unitEquipes.filter(eq => eq.tipoCadastro !== 'SETOR' || (eq.membros || []).length > 0);
  }, [unitEquipes]);

  // Todos os usuários pertencentes exclusivamente à unidade do usuário (para seleção em "Equipe ou integrante")
  const strictUnitUsers = useMemo(() => {
    const allUnfiltered = storage.getAllUsersUnfiltered();
    const basePool = allUnfiltered.length > 0 ? allUnfiltered : allUsers;
    const byId = new Map<string, User>();
    for (const u of basePool) {
      if (!u?.id) continue;
      if (!effectiveUnitId || equivalentUnitIds.has(u.unitId || '')) {
        byId.set(u.id, u);
      }
    }
    return Array.from(byId.values()).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, effectiveUnitId, equivalentUnitIds, dataVersion]);

  const filteredStrictUnitUsers = useMemo(() => {
    const q = normalizeText(integranteSearchTerm);
    if (!q) return strictUnitUsers;
    const qDigits = integranteSearchTerm.replace(/\D/g, '');
    return strictUnitUsers.filter(u => {
      const hay = normalizeText(`${u.name || ''} ${u.masp || ''} ${u.cargo || ''} ${u.numeroOperador || ''}`);
      if (hay.includes(q)) return true;
      if (qDigits && String(u.masp || '').replace(/\D/g, '').includes(qDigits)) return true;
      return false;
    });
  }, [strictUnitUsers, integranteSearchTerm]);

  // Detecta integrantes que aparecem simultaneamente em duas ou mais equipes selecionadas
  const duplicateTeamMembersInfo = useMemo(() => {
    const userTeamsMap = new Map<
      string,
      { userId: string; name: string; masp: string; teams: Array<{ id: string; nome: string }> }
    >();
    const teamNamesByUserId = new Map<string, string[]>();

    for (const eq of equipesEmpregadas) {
      const members = Array.isArray(eq.integrantes) ? eq.integrantes : [];
      const seenInThisTeam = new Set<string>();
      for (const m of members) {
        const uid = String(m.userId || '').trim();
        if (!uid || seenInThisTeam.has(uid)) continue;
        seenInThisTeam.add(uid);
        const existing = userTeamsMap.get(uid);
        if (existing) {
          existing.teams.push({ id: eq.id, nome: eq.nome });
        } else {
          userTeamsMap.set(uid, {
            userId: uid,
            name: m.name || 'Policial',
            masp: m.masp || '',
            teams: [{ id: eq.id, nome: eq.nome }]
          });
        }
        const names = teamNamesByUserId.get(uid) || [];
        names.push(eq.nome);
        teamNamesByUserId.set(uid, names);
      }
    }

    const conflicts: Array<{
      userId: string;
      name: string;
      masp: string;
      teams: Array<{ id: string; nome: string }>;
    }> = [];
    const conflictingUserIds = new Set<string>();
    const conflictingTeamIds = new Set<string>();
    const otherTeamsByTeamAndUser = new Map<string, string[]>();

    for (const entry of userTeamsMap.values()) {
      if (entry.teams.length >= 2) {
        conflicts.push(entry);
        conflictingUserIds.add(entry.userId);
        for (const t of entry.teams) {
          conflictingTeamIds.add(t.id);
          const others = entry.teams.filter(o => o.id !== t.id).map(o => o.nome);
          otherTeamsByTeamAndUser.set(`${t.id}::${entry.userId}`, others);
        }
      }
    }

    return {
      conflicts,
      conflictingUserIds,
      conflictingTeamIds,
      otherTeamsByTeamAndUser,
      teamNamesByUserId
    };
  }, [equipesEmpregadas]);

  const conflictingTeamIdsKey = useMemo(
    () => Array.from(duplicateTeamMembersInfo.conflictingTeamIds).sort().join('|'),
    [duplicateTeamMembersInfo.conflictingTeamIds]
  );

  // Equipes iniciam minimizadas por padrão; apenas equipes sinalizadas com duplicidade abrem automaticamente
  useEffect(() => {
    if (!conflictingTeamIdsKey) return;
    const ids = conflictingTeamIdsKey.split('|').filter(Boolean);
    setExpandedTeamIds(prev => {
      let changed = false;
      const next = { ...prev };
      for (const id of ids) {
        if (next[id] !== true) {
          next[id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [conflictingTeamIdsKey]);

  const handleAddEquipeEmpregada = (eqId: string) => {
    if (!eqId) return;
    const found = selectableUnitEquipes.find(eq => eq.id === eqId);
    if (!found || equipesEmpregadas.some(x => x.id === found.id)) return;
    const userById = new Map<string, User>(strictUnitUsers.map(u => [u.id, u]));
    const allUnfiltered = storage.getAllUsersUnfiltered();
    for (const u of allUnfiltered.length > 0 ? allUnfiltered : allUsers) {
      if (u?.id && !userById.has(u.id)) userById.set(u.id, u);
    }
    const members: EquipeEmpregadaIntegranteOperacao[] = (found.membros || []).map(m => {
      const u = userById.get(m.userId);
      return {
        userId: m.userId,
        name: m.userName || u?.name || 'Policial',
        masp: m.userMasp || u?.masp || '',
        cargo: m.userCargo || u?.cargo || '',
        numeroOperador: m.numeroOperador || u?.numeroOperador || undefined
      };
    });
    setEquipesEmpregadas(prev => [
      ...prev,
      {
        id: found.id,
        nome: found.nome,
        unitId: found.unitId,
        abreviacao: found.abreviacao || undefined,
        integrantes: members,
        integrantesRemovidos: [],
        alteradaNaOperacao: false
      }
    ]);
    // Inicia minimizada por padrão (caso haja duplicidade com outra equipe já selecionada, será expandida automaticamente)
    setExpandedTeamIds(prev => ({ ...prev, [found.id]: false }));
  };

  const handleRemoveEquipeEmpregada = (eqId: string) => {
    setEquipesEmpregadas(prev => prev.filter(x => x.id !== eqId));
    setExpandedTeamIds(prev => {
      const next = { ...prev };
      delete next[eqId];
      return next;
    });
  };

  const handleRemoveMemberFromEquipeOp = (teamId: string, userId: string) => {
    setEquipesEmpregadas(prev =>
      prev.map(eq => {
        if (eq.id !== teamId) return eq;
        const currentMembers = Array.isArray(eq.integrantes) ? eq.integrantes : [];
        const target = currentMembers.find(m => m.userId === userId);
        if (!target) return eq;
        const nextMembers = currentMembers.filter(m => m.userId !== userId);
        const existingRemoved = Array.isArray(eq.integrantesRemovidos) ? eq.integrantesRemovidos : [];
        const nextRemoved =
          !target.adicionadoManual && !existingRemoved.some(r => r.userId === target.userId)
            ? [...existingRemoved, { userId: target.userId, name: target.name, masp: target.masp }]
            : existingRemoved;
        return {
          ...eq,
          integrantes: nextMembers,
          integrantesRemovidos: nextRemoved,
          alteradaNaOperacao: true
        };
      })
    );
    if (editingTeamMemberKey === `${teamId}::${userId}`) {
      setEditingTeamMemberKey(null);
    }
  };

  const handleRestoreRemovedMemberInEquipeOp = (teamId: string, userId: string) => {
    setEquipesEmpregadas(prev =>
      prev.map(eq => {
        if (eq.id !== teamId) return eq;
        const existingRemoved = Array.isArray(eq.integrantesRemovidos) ? eq.integrantesRemovidos : [];
        const removedItem = existingRemoved.find(r => r.userId === userId);
        if (!removedItem) return eq;
        const u = strictUnitUsers.find(usr => usr.id === userId);
        const currentMembers = Array.isArray(eq.integrantes) ? eq.integrantes : [];
        if (currentMembers.some(m => m.userId === userId)) return eq;
        return {
          ...eq,
          integrantes: [
            ...currentMembers,
            {
              userId: removedItem.userId,
              name: u?.name || removedItem.name,
              masp: u?.masp || removedItem.masp || '',
              cargo: u?.cargo || '',
              numeroOperador: u?.numeroOperador || undefined
            }
          ],
          integrantesRemovidos: existingRemoved.filter(r => r.userId !== userId),
          alteradaNaOperacao: true
        };
      })
    );
  };

  const handleReplaceMemberInEquipeOp = (teamId: string, oldUserId: string, newUserId: string) => {
    if (!newUserId || newUserId === oldUserId) {
      setEditingTeamMemberKey(null);
      return;
    }
    const replacement = strictUnitUsers.find(u => u.id === newUserId);
    if (!replacement) return;
    setEquipesEmpregadas(prev =>
      prev.map(eq => {
        if (eq.id !== teamId) return eq;
        const currentMembers = Array.isArray(eq.integrantes) ? eq.integrantes : [];
        if (currentMembers.some(m => m.userId === newUserId)) return eq;
        return {
          ...eq,
          integrantes: currentMembers.map(m =>
            m.userId === oldUserId
              ? {
                  userId: replacement.id,
                  name: replacement.name,
                  masp: replacement.masp || '',
                  cargo: replacement.cargo || '',
                  numeroOperador: replacement.numeroOperador || undefined,
                  substituidoDeUserId: m.substituidoDeUserId || m.userId,
                  substituidoDeNome: m.substituidoDeNome || m.name
                }
              : m
          ),
          alteradaNaOperacao: true
        };
      })
    );
    setEditingTeamMemberKey(null);
  };

  const handleAddExtraMemberToEquipeOp = (teamId: string) => {
    const newUserId = addMemberToTeamByTeamId[teamId] || '';
    if (!newUserId) return;
    const foundUser = strictUnitUsers.find(u => u.id === newUserId);
    if (!foundUser) return;
    setEquipesEmpregadas(prev =>
      prev.map(eq => {
        if (eq.id !== teamId) return eq;
        const currentMembers = Array.isArray(eq.integrantes) ? eq.integrantes : [];
        if (currentMembers.some(m => m.userId === foundUser.id)) return eq;
        return {
          ...eq,
          integrantes: [
            ...currentMembers,
            {
              userId: foundUser.id,
              name: foundUser.name,
              masp: foundUser.masp || '',
              cargo: foundUser.cargo || '',
              numeroOperador: foundUser.numeroOperador || undefined,
              adicionadoManual: true
            }
          ],
          integrantesRemovidos: (eq.integrantesRemovidos || []).filter(r => r.userId !== foundUser.id),
          alteradaNaOperacao: true
        };
      })
    );
    setAddMemberToTeamByTeamId(prev => ({ ...prev, [teamId]: '' }));
  };

  const handleToggleIntegranteAvulso = (u: User) => {
    setIntegrantesEmpregados(prev => {
      if (prev.some(m => m.userId === u.id)) {
        return prev.filter(m => m.userId !== u.id);
      }
      return [
        ...prev,
        {
          userId: u.id,
          name: u.name,
          masp: u.masp || '',
          cargo: u.cargo || '',
          numeroOperador: u.numeroOperador || undefined
        }
      ];
    });
  };

  // Aeronaves não tripuladas cadastradas no cofre (MATERIAIS) relacionados à unidade
  const unitDroneMaterials = useMemo(() => {
    const unitMats = storage.getMateriaisByUnit(effectiveUnitId);
    const tiposMap = new Map<string, TipoMaterial>(
      storage.getTiposMateriais().map(t => [t.id, t])
    );
    const isUnmannedAircraft = (m: Material): boolean => {
      const tipo = m.tipoMaterialId ? tiposMap.get(m.tipoMaterialId) : undefined;
      const hay = normalizeText(
        `${m.tipoMaterialNome || ''} ${tipo?.nome || ''} ${tipo?.categoria || ''} ${m.nome || ''}`
      );
      if (!hay) return false;
      return (
        hay.includes('nao tripulad') ||
        hay.includes('aeronave') ||
        hay.includes('drone') ||
        /\b(rpa|rpas|vant|vants|arp|uav)\b/.test(hay)
      );
    };
    return unitMats
      .filter(isUnmannedAircraft)
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
  }, [effectiveUnitId, dataVersion]);

  const availableUnitDroneMaterials = useMemo(() => {
    const selectedIds = new Set(aeronavesNaoTripuladas.map(a => a.materialId));
    return unitDroneMaterials.filter(m => !selectedIds.has(m.id));
  }, [unitDroneMaterials, aeronavesNaoTripuladas]);

  // Pool de pilotos elegíveis (policiais da unidade e de outras unidades, buscáveis por MASP ou nome)
  const allPilotCandidates = useMemo(() => {
    const allUnfiltered = storage.getAllUsersUnfiltered();
    const basePool = allUnfiltered.length > 0 ? allUnfiltered : allUsers;
    const unitNameById = new Map(units.map(u => [u.id, u.name]));
    const byId = new Map<string, User & { unitDisplayName: string; isExterno: boolean }>();
    for (const u of basePool) {
      if (!u?.id) continue;
      byId.set(u.id, {
        ...u,
        unitDisplayName: unitNameById.get(u.unitId || '') || 'Unidade não informada',
        isExterno: Boolean(effectiveUnitId && u.unitId && u.unitId !== effectiveUnitId)
      });
    }
    return Array.from(byId.values()).sort((a, b) => {
      if (a.isExterno !== b.isExterno) return a.isExterno ? 1 : -1;
      return (a.name || '').localeCompare(b.name || '', 'pt-BR');
    });
  }, [allUsers, units, effectiveUnitId, dataVersion]);

  const getFilteredPilotsForDrone = (materialId: string) => {
    const rawQuery = (dronePilotSearchByMatId[materialId] || '').trim();
    if (!rawQuery) {
      return allPilotCandidates.filter(u => !u.isExterno).slice(0, 25);
    }
    const qNorm = normalizeText(rawQuery);
    const qDigits = rawQuery.replace(/\D/g, '');
    const scored: Array<{ user: (typeof allPilotCandidates)[number]; score: number }> = [];
    for (const u of allPilotCandidates) {
      const rawMasp = String(u.masp || '');
      const maspDigits = rawMasp.replace(/\D/g, '');
      const hay = normalizeText(
        `${rawMasp} ${formatMasp(rawMasp)} ${maspDigits} ${u.name || ''} ${u.cargo || ''} ${u.unitDisplayName}`
      );
      let score = -1;
      if (qDigits.length > 0 && maspDigits === qDigits) {
        score = 0;
      } else if (qDigits.length > 0 && maspDigits.startsWith(qDigits)) {
        score = 1;
      } else if (qDigits.length > 0 && maspDigits.includes(qDigits)) {
        score = 2;
      } else if (hay.includes(qNorm)) {
        score = u.isExterno ? 4 : 3;
      }
      if (score >= 0) {
        scored.push({ user: u, score });
      }
    }
    return scored
      .sort((a, b) => {
        if (a.score !== b.score) return a.score - b.score;
        if (a.user.isExterno !== b.user.isExterno) return a.user.isExterno ? 1 : -1;
        return (a.user.name || '').localeCompare(b.user.name || '', 'pt-BR');
      })
      .slice(0, 30)
      .map(s => s.user);
  };

  // Pool completo de operadores elegíveis da unidade: policiais lotados na unidade + membros externos das equipes da unidade
  const eligibleUnitOperators = useMemo(() => {
    const allUnfiltered = storage.getAllUsersUnfiltered();
    const basePool = allUnfiltered.length > 0 ? allUnfiltered : allUsers;
    const byId = new Map<string, User & { isExterno?: boolean; originUnitName?: string }>();

    const unitNameById = new Map(units.map(u => [u.id, u.name]));

    for (const u of basePool) {
      if (!u?.id) continue;
      if (!effectiveUnitId || u.unitId === effectiveUnitId) {
        byId.set(u.id, { ...u, isExterno: false, originUnitName: unitNameById.get(u.unitId || '') || activeUnitName });
      }
    }

    // Adiciona membros externos vinculados a qualquer equipe desta unidade
    for (const eq of unitEquipes) {
      for (const m of eq.membros || []) {
        if (!m?.userId || byId.has(m.userId)) continue;
        const found = basePool.find(u => u.id === m.userId);
        if (found) {
          byId.set(found.id, {
            ...found,
            isExterno: found.unitId !== effectiveUnitId,
            originUnitName: m.userOriginUnitName || unitNameById.get(found.unitId || '') || 'Outra Unidade'
          });
        } else {
          byId.set(m.userId, {
            id: m.userId,
            name: m.userName || 'Policial',
            masp: m.userMasp || '',
            phone: '',
            cargo: (m.userCargo || 'INVESTIGADOR') as User['cargo'],
            departmentId: '',
            unitId: m.userOriginUnitId || '',
            numeroOperador: m.numeroOperador,
            password: '',
            mustChangePassword: false,
            createdAt: m.createdAt || '',
            role: 'Policial',
            roles: ['Policial'],
            canMoveAmmunition: false,
            canMoveWeapons: false,
            hasSystemAccess: true,
            courses: [],
            isExterno: m.isExterno !== false,
            originUnitName: m.userOriginUnitName || unitNameById.get(m.userOriginUnitId || '') || 'Outra Unidade'
          });
        }
      }
    }

    // Garante que o usuário atual (ex.: membro externo ou Admin Geral) apareça se aplicável
    if (currentUser?.id && !byId.has(currentUser.id)) {
      byId.set(currentUser.id, {
        ...currentUser,
        isExterno: Boolean(effectiveUnitId && currentUser.unitId && currentUser.unitId !== effectiveUnitId),
        originUnitName: unitNameById.get(currentUser.unitId || '') || activeUnitName
      });
    }

    return Array.from(byId.values()).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [allUsers, units, effectiveUnitId, activeUnitName, unitEquipes, currentUser, dataVersion]);

  // Unit viaturas available (excluding already selected)
  const availableViaturas = useMemo(() => {
    const selectedIds = new Set(viaturasSelecionadas.map(v => v.id));
    return storage
      .getViaturas()
      .filter(v => (!effectiveUnitId || v.unitId === effectiveUnitId) && !selectedIds.has(v.id))
      .sort((a, b) => a.placa.localeCompare(b.placa, 'pt-BR'));
  }, [viaturasSelecionadas, effectiveUnitId, dataVersion]);

  const matchesOperatorSearch = (
    u: User & { isExterno?: boolean; originUnitName?: string },
    rawQuery: string
  ): boolean => {
    const q = normalizeText(rawQuery);
    if (!q) return true;
    const rawMasp = String(u.masp || '');
    const maspDigits = rawMasp.replace(/\D/g, '');
    const qDigits = rawQuery.replace(/\D/g, '');
    const hay = normalizeText(
      `${u.name} ${rawMasp} ${formatMasp(rawMasp)} ${maspDigits} ${u.cargo || ''} ${u.numeroOperador || ''} ${u.originUnitName || ''}`
    );
    if (hay.includes(q)) return true;
    if (qDigits.length > 0 && maspDigits.includes(qDigits)) return true;
    return false;
  };

  // Unit operators available for optional additional operators (excluding already in operadoresSelecionados)
  const availableUnitOperators = useMemo(() => {
    const selectedIds = new Set(operadoresSelecionados.map(o => o.userId));
    return eligibleUnitOperators.filter(u => {
      if (!u?.id || selectedIds.has(u.id)) return false;
      return matchesOperatorSearch(u, operatorSearch);
    });
  }, [eligibleUnitOperators, operadoresSelecionados, operatorSearch]);

  // Available support departments (excluding already selected)
  const availableDeptsApoio = useMemo(() => {
    const selected = new Set(departamentosApoio.map(d => formatCoeLabelForReports(d)));
    return DEPARTAMENTOS_APOIO_OPERACAO.filter(d => !selected.has(formatCoeLabelForReports(d)));
  }, [departamentosApoio]);

  // Mapa de armas de fogo depositadas/acauteladas para os policiais relacionados na equipe/operação
  const teamDepositedWeaponsInfo = useMemo(() => {
    const holderByWeaponId = new Map<string, string>();
    const teamUserIds = new Set<string>();
    const teamUserNames = new Set<string>();
    const teamUserMaspDigits = new Set<string>();
    const userDisplayNameById = new Map<string, string>();

    const allUnfiltered = storage.getAllUsersUnfiltered();
    const userById = new Map<string, User>();
    for (const u of allUnfiltered.length > 0 ? allUnfiltered : allUsers) {
      if (u?.id) userById.set(u.id, u);
    }

    const addOfficer = (uid?: string, name?: string, masp?: string) => {
      const cleanId = String(uid || '').trim();
      const dbUser = cleanId ? userById.get(cleanId) : undefined;
      const finalName = String(name || dbUser?.name || '').trim();
      const finalMasp = String(masp || dbUser?.masp || '').replace(/\D/g, '');
      if (cleanId) {
        teamUserIds.add(cleanId);
        if (finalName) userDisplayNameById.set(cleanId, finalName);
      }
      if (finalName) {
        teamUserNames.add(normalizeText(finalName));
      }
      if (finalMasp.length >= 4) {
        teamUserMaspDigits.add(finalMasp);
      }
    };

    // 1. Operadores participantes da operação
    for (const op of operadoresSelecionados) {
      addOfficer(op.userId, op.name, op.masp);
    }
    // 2. Operadores alocados nas viaturas selecionadas
    for (const v of viaturasSelecionadas) {
      for (const vo of v.operadores || []) {
        addOfficer(vo.userId, vo.name, vo.masp);
      }
    }
    // 3. Integrantes das Equipes / Integrantes Empregados selecionados
    if (equipesEmpregadas.length > 0) {
      const unitEqById = new Map<string, (typeof unitEquipes)[number]>(unitEquipes.map(eq => [eq.id, eq]));
      for (const eq of equipesEmpregadas) {
        if (Array.isArray(eq.integrantes)) {
          for (const m of eq.integrantes) {
            addOfficer(m.userId, m.name, m.masp);
          }
        } else {
          const orig = unitEqById.get(eq.id);
          if (orig) {
            for (const m of orig.membros || []) {
              addOfficer(m.userId, m.userName, m.userMasp);
            }
          }
        }
      }
    }
    for (const m of integrantesEmpregados) {
      addOfficer(m.userId, m.name, m.masp);
    }

    const teamCount = Math.max(teamUserIds.size, teamUserNames.size);
    const matchesOfficer = (uid?: string, name?: string, masp?: string): boolean => {
      if (teamCount === 0) return false;
      const cleanId = String(uid || '').trim();
      if (cleanId && teamUserIds.has(cleanId)) return true;
      const cleanMasp = String(masp || '').replace(/\D/g, '');
      if (cleanMasp.length >= 4 && teamUserMaspDigits.has(cleanMasp)) return true;
      const normName = normalizeText(name || '');
      if (normName && teamUserNames.has(normName)) return true;
      return false;
    };

    if (teamCount === 0) {
      return { holderByWeaponId, teamCount: 0, matchesOfficer, userDisplayNameById };
    }

    // A. Cautelas ativas de armas (ACAUTELAR_ARMAS)
    for (const c of storage.getCautelasArmas()) {
      if (
        (c.status === 'AUTORIZADA' || c.status === 'DEVOLUCAO_PENDENTE') &&
        c.weaponId &&
        matchesOfficer(c.requesterId, c.requesterName, c.requesterMasp)
      ) {
        holderByWeaponId.set(
          c.weaponId,
          c.requesterName || userDisplayNameById.get(c.requesterId) || 'Policial da Equipe'
        );
      }
    }

    // B. Saídas/depósitos diretos em andamento (weaponCustodyHistory sem returnDate ou locationNote)
    const allWeapons = storage.getAllWeaponsForLookup();
    for (const w of allWeapons) {
      if (holderByWeaponId.has(w.id)) continue;
      if (w.status !== 'Com o Policial' && w.status !== 'Acautelada') continue;

      const openRecord = storage.getWeaponCustodyHistory(w.id).find(h => !h.returnDate);
      if (openRecord && matchesOfficer(undefined, openRecord.custodyUserName, undefined)) {
        holderByWeaponId.set(w.id, openRecord.custodyUserName);
        continue;
      }

      const locNote = String(w.locationNote || '').trim();
      if (locNote) {
        const noteDigits = locNote.replace(/\D/g, '');
        const normNote = normalizeText(locNote);
        let matchedName = '';
        for (const mDigits of teamUserMaspDigits) {
          if (noteDigits.includes(mDigits)) {
            const foundUser = Array.from(userById.values()).find(
              u => String(u.masp || '').replace(/\D/g, '') === mDigits
            );
            matchedName = foundUser?.name || `MASP ${mDigits}`;
            break;
          }
        }
        if (!matchedName) {
          for (const uId of teamUserIds) {
            const uName = userDisplayNameById.get(uId) || '';
            const normUName = normalizeText(uName);
            if (normUName.length >= 4 && normNote.includes(normUName)) {
              matchedName = uName;
              break;
            }
          }
        }
        if (matchedName) {
          holderByWeaponId.set(w.id, matchedName);
        }
      }
    }

    return { holderByWeaponId, teamCount, matchesOfficer, userDisplayNameById };
  }, [operadoresSelecionados, viaturasSelecionadas, equipesEmpregadas, integrantesEmpregados, unitEquipes, allUsers, dataVersion]);

  // Limpa seleção de arma se o policial portador for removido da equipe/operação
  useEffect(() => {
    if (selectedWeaponIdDraft && !teamDepositedWeaponsInfo.holderByWeaponId.has(selectedWeaponIdDraft)) {
      setSelectedWeaponIdDraft('');
    }
  }, [selectedWeaponIdDraft, teamDepositedWeaponsInfo]);

  // Armas de fogo do acervo — exibe SOMENTE armas depositadas/acauteladas para os policiais relacionados na equipe
  const filteredAcervoWeapons = useMemo(() => {
    const allW = storage.getAllWeaponsForLookup();
    const q = normalizeText(weaponSearchDraft);
    const baseList = allW.filter(w => teamDepositedWeaponsInfo.holderByWeaponId.has(w.id));
    return baseList
      .filter(w => {
        if (!q) return true;
        const holder = teamDepositedWeaponsInfo.holderByWeaponId.get(w.id) || '';
        const hay = normalizeText(
          `${w.serialNumber} ${w.manufacturer} ${w.model} ${w.caliber} ${w.type} ${w.status || ''} ${w.maintenanceReason || ''} ${holder} ${(w as { observations?: string; description?: string }).observations || ''} ${(w as { observations?: string; description?: string }).description || ''}`
        );
        return hay.includes(q);
      })
      .sort((a, b) => (a.serialNumber || '').localeCompare(b.serialNumber || '', 'pt-BR'));
  }, [weaponSearchDraft, teamDepositedWeaponsInfo, dataVersion]);

  // Armas de incapacitação elétrica — exibe APENAS materiais compatíveis com eletrochoque, Taser, Spark, elétrica ou similares que estejam depositados/acautelados para algum membro da equipe
  const unitElectricOptions = useMemo<ArmaEletricaUtilizadaOperacao[]>(() => {
    if (teamDepositedWeaponsInfo.teamCount === 0) {
      return [];
    }

    const allMaterials = storage.getMateriaisByUnit(undefined);
    const matMap = new Map(allMaterials.map(m => [m.id, m]));
    const tiposMap = new Map<string, TipoMaterial>(
      storage.getTiposMateriais().map(t => [t.id, t])
    );

    const isElectricalIncapacitationMaterial = (
      tipo?: string,
      nome?: string,
      tipoObj?: TipoMaterial,
      observacoes?: string
    ): boolean => {
      const t = normalizeText(
        `${tipo || ''} ${nome || ''} ${tipoObj?.nome || ''} ${tipoObj?.categoria || ''} ${observacoes || ''}`
      );
      if (!t) return false;
      return (
        t.includes('eletrochoque') ||
        t.includes('eletro choque') ||
        t.includes('taser') ||
        t.includes('spark') ||
        t.includes('eletric') ||
        t.includes('incapacit') ||
        t.includes('choque') ||
        t.includes('stun') ||
        t.includes('condor') ||
        t.includes('neuromuscular') ||
        t.includes('dardo energizado') ||
        t.includes('dardos energizados') ||
        /\b(aie|aim|cew|ced|z2|x26|x26p|x2|t7|t10)\b/.test(t)
      );
    };

    const activeStatuses = new Set(['AUTORIZADA', 'Em Uso', 'DEVOLUCAO_PENDENTE']);
    const activeCautelas = storage
      .getAllCautelasMateriaisForUnit(undefined)
      .filter(c => activeStatuses.has(c.status));

    const selectedKeys = new Set(armasEletricas.map(a => a.key));
    const items: ArmaEletricaUtilizadaOperacao[] = [];

    // Exibe SOMENTE armas de incapacitação elétrica depositadas/acauteladas para algum membro da equipe
    for (const c of activeCautelas) {
      const holderName = c.usuarioInternoNome || c.usuarioExternoNome || '';
      const holderMasp = c.usuarioInternoMasp || c.usuarioExternoDocumento || '';
      if (!teamDepositedWeaponsInfo.matchesOfficer(c.usuarioInternoId, holderName, holderMasp)) {
        continue;
      }

      const mat = matMap.get(c.materialId);
      const tipoObj = mat?.tipoMaterialId ? tiposMap.get(mat.tipoMaterialId) : undefined;
      const tipoLabel = c.tipoMaterialNome || mat?.tipoMaterialNome || 'Material';
      const nomeLabel = c.materialNome || mat?.nome || 'Equipamento';
      if (!isElectricalIncapacitationMaterial(tipoLabel, nomeLabel, tipoObj, mat?.observacoes)) {
        continue;
      }
      const key = `caut:${c.id}`;
      if (selectedKeys.has(key)) continue;
      const resolvedHolderName =
        holderName ||
        (c.usuarioInternoId ? teamDepositedWeaponsInfo.userDisplayNameById.get(c.usuarioInternoId) : '') ||
        'Policial da Equipe';
      items.push({
        key,
        materialId: c.materialId,
        tipo: tipoLabel,
        nome: nomeLabel,
        numeroSerie: mat?.numeroSerie || undefined,
        acautelado: true,
        cautelaId: c.id,
        usuarioCautelaNome: resolvedHolderName,
        usuarioCautelaMasp: holderMasp
      });
    }

    const q = normalizeText(electricSearch);
    const filtered = q
      ? items.filter(it =>
          normalizeText(
            `${it.tipo} ${it.nome} ${it.numeroSerie || ''} ${it.usuarioCautelaNome || ''} ${it.usuarioCautelaMasp || ''}`
          ).includes(q)
        )
      : items;

    return filtered.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [armasEletricas, electricSearch, teamDepositedWeaponsInfo, dataVersion]);

  const resetForm = () => {
    setEditingReport(null);
    setLinkedPopId('');
    setLinkedPopCodigo('');
    if (onClearPopPrefill) onClearPopPrefill();
    setDataSaidaBase(getTodayBrasilia());
    setHoraSaidaBase('06:00');
    setDataOperacao(getTodayBrasilia());
    setHoraOperacao('06:00');
    setEstadoOperacao('MG');
    setMunicipioOperacao('');
    setApenasUmMunicipio(true);
    setOutrosMunicipios([]);
    setExtraUf('MG');
    setExtraMunicipio('');
    setViaturasSelecionadas([]);
    setOperadoresSelecionados([
      {
        userId: currentUser.id,
        name: currentUser.name,
        masp: currentUser.masp || '',
        cargo: currentUser.cargo || '',
        unitId: currentUser.unitId || effectiveUnitId,
        unitName: activeUnitName,
        numeroOperador: currentUser.numeroOperador || undefined,
        isCreator: true,
        signed: true,
        signedAt: new Date().toISOString()
      }
    ]);
    setOperatorSearch('');
    setViaturaOperatorSearches({});
    setAcionamentoVia('CEPOLC');
    setAcionamentoOutrosDescricao('');
    setAcionamentoObservacoes('');
    setTiposAtendimentoEstruturado({
      categorias: ['Operacional'],
      operacionalOpcoes: ['Operação'],
      escoltaOpcoes: [],
      explosivosOpcoes: [],
      administrativoOpcoes: []
    });
    setTipoAtendimento('Operacional');
    setDepartamentosApoio([]);
    setDescricaoApoio('');
    setDescricaoEmergencia('');
    setSinopse('');
    setReds('');
    setEquipesEmpregadas([]);
    setIntegrantesEmpregados([]);
    setSelecaoEquipeOuIntegranteModo('EQUIPE');
    setIntegranteSearchTerm('');
    setEditingTeamMemberKey(null);
    setAddMemberToTeamByTeamId({});
    setExpandedTeamIds({});
    setHasMandadoPrisao(false);
    setQuantidadeAlvosStr('1');
    setQuantidadePresosStr('1');
    setForagidoNoLocalChegada(false);
    setQuantidadeFugiramStr('1');
    setDescricaoFuga('');
    setHasMandadoBusca(false);
    setMaterialArrecadado(false);
    setMateriaisBusca([]);
    setArmasBusca([]);
    setArmaBuscaTipoDraft('Pistola');
    setArmaBuscaQtdDraft('1');
    setDrogasBusca([]);
    setDrogaBuscaTipoDraft('MACONHA');
    setDrogaBuscaQtdDraft('');
    setDrogaBuscaUnidadeDraft('kg');
    setVeiculosBusca([]);
    setVeiculoBuscaTipoDraft('Carro');
    setVeiculoBuscaQtdDraft('1');
    setMateriaisBuscaOutros('');
    setHasGerenciamentoCrise(false);
    setTipoCrise('DISTÚRBIO');
    setSuicidioConsumado(false);
    setAtuacaoSuicidio('Negociador');
    setAtuacaoSuicidioOutros('');
    setTipoCriseOutros('');
    setUtilizouAeronaveNaoTripulada(false);
    setAeronavesNaoTripuladas([]);
    setDronePilotSearchByMatId({});
    setUtilizouArma(false);
    setUtilizouArmaFogo(false);
    setArmasFogo([]);
    setArmaOrigemDraft('ACERVO');
    setWeaponSearchDraft('');
    setSelectedWeaponIdDraft('');
    setForaMarcaDraft('');
    setForaModeloDraft('');
    setForaSerieDraft('');
    setForaCalibreDraft('');
    setTirosDraft('0');
    setUtilizouArmaEletrica(false);
    setArmasEletricas([]);
    setElectricSearch('');
    setHouveObito(false);
    setQuantidadeObitosStr('1');
    setMesmaSinopseObito(true);
    setSinopseObito('');
    setSinopsesObitos(['']);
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
  };

  const populateFormForEdit = (rel: RelatorioOperacaoPolicial) => {
    setFeedback(null);
    setEditingReport(rel);
    setLinkedPopId(rel.popId || '');
    setLinkedPopCodigo(rel.popCodigo || '');
    setLinkedPopObj(null);
    const dataOpClean = String(rel.dataOperacao || getTodayBrasilia()).slice(0, 10);
    setDataSaidaBase(String(rel.dataSaidaBase || dataOpClean).slice(0, 10));
    setHoraSaidaBase(rel.horaSaidaBase || '06:00');
    setDataOperacao(dataOpClean);
    setHoraOperacao(rel.horaOperacao || '06:00');
    setDataTerminoOperacao(String(rel.dataTerminoOperacao || dataOpClean).slice(0, 10));
    setHoraTerminoOperacao(rel.horaTerminoOperacao || '');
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
    setApenasUmMunicipio(rel.apenasUmMunicipio !== false);
    setOutrosMunicipios(Array.isArray(rel.outrosMunicipios) ? rel.outrosMunicipios : []);
    const allViaturasCatalog = storage.getViaturas();
    setViaturasSelecionadas(
      Array.isArray(rel.viaturas)
        ? rel.viaturas.map(v => {
            const cat = allViaturasCatalog.find(c => c.id === v.id);
            return {
              ...v,
              ocupacaoMaxima: Math.max(1, Number(v.ocupacaoMaxima || cat?.ocupacaoMaxima) || 5),
              operadores: Array.isArray(v.operadores) ? v.operadores : []
            };
          })
        : []
    );
    setOperadoresSelecionados(Array.isArray(rel.operadores) ? rel.operadores : []);
    setOperatorSearch('');
    setViaturaOperatorSearches({});
    setAcionamentoVia(rel.acionamentoVia || 'CEPOLC');
    setAcionamentoOutrosDescricao(rel.acionamentoOutrosDescricao || '');
    setAcionamentoObservacoes(rel.acionamentoObservacoes || '');
    if (rel.tiposAtendimentoEstruturado && Array.isArray(rel.tiposAtendimentoEstruturado.categorias) && rel.tiposAtendimentoEstruturado.categorias.length > 0) {
      const cats = [...rel.tiposAtendimentoEstruturado.categorias];
      const opSubs = [...(rel.tiposAtendimentoEstruturado.operacionalOpcoes || [])];
      setTiposAtendimentoEstruturado({
        categorias: cats,
        operacionalOpcoes: cats.includes('Operacional') && opSubs.length === 0 ? ['Operação'] : opSubs,
        escoltaOpcoes: [...(rel.tiposAtendimentoEstruturado.escoltaOpcoes || [])],
        explosivosOpcoes: [...(rel.tiposAtendimentoEstruturado.explosivosOpcoes || [])],
        administrativoOpcoes: [...(rel.tiposAtendimentoEstruturado.administrativoOpcoes || [])]
      });
    } else {
      setTiposAtendimentoEstruturado({
        categorias: ['Operacional'],
        operacionalOpcoes: ['Operação'],
        escoltaOpcoes: [],
        explosivosOpcoes: [],
        administrativoOpcoes: []
      });
    }
    setTipoAtendimento(rel.tipoAtendimento || 'Operacional');
    setDepartamentosApoio(Array.isArray(rel.departamentosApoio) ? rel.departamentosApoio : []);
    setDescricaoApoio(rel.descricaoApoio || '');
    setDescricaoEmergencia(rel.descricaoEmergencia || '');
    setSinopse(rel.sinopse || '');
    setReds(rel.reds || '');
    const loadedEquipes = Array.isArray(rel.equipesEmpregadas)
      ? rel.equipesEmpregadas.map(eq => {
          if (Array.isArray(eq.integrantes)) return eq;
          const orig = unitEquipes.find(uEq => uEq.id === eq.id);
          return {
            ...eq,
            integrantes: orig
              ? (orig.membros || []).map(m => ({
                  userId: m.userId,
                  name: m.userName || 'Policial',
                  masp: m.userMasp || '',
                  cargo: m.userCargo || '',
                  numeroOperador: m.numeroOperador || undefined
                }))
              : []
          };
        })
      : [];
    setEquipesEmpregadas(loadedEquipes);
    setIntegrantesEmpregados(Array.isArray(rel.integrantesEmpregados) ? rel.integrantesEmpregados : []);
    setSelecaoEquipeOuIntegranteModo(
      loadedEquipes.length === 0 && Array.isArray(rel.integrantesEmpregados) && rel.integrantesEmpregados.length > 0
        ? 'INTEGRANTE'
        : 'EQUIPE'
    );
    // Por padrão, todas as equipes iniciam minimizadas (salvo se houver duplicidade, que expande automaticamente)
    setExpandedTeamIds({});

    const det = rel.detalhesAdicionais || {};
    setHasMandadoPrisao(Boolean(det.mandadoPrisao?.ativo));
    const alvosEdit = Math.max(1, Math.min(99, Number(det.mandadoPrisao?.quantidadeAlvos) || 1));
    const presosEdit =
      det.mandadoPrisao?.quantidadePresos !== undefined
        ? Math.max(0, Math.min(alvosEdit, Number(det.mandadoPrisao.quantidadePresos) || 0))
        : det.mandadoPrisao?.foragidoPreso !== false
        ? alvosEdit
        : 0;
    setQuantidadeAlvosStr(String(alvosEdit));
    setQuantidadePresosStr(String(presosEdit));
    setForagidoNoLocalChegada(Boolean(det.mandadoPrisao?.foragidoNoLocalChegada));
    setQuantidadeFugiramStr(String(Math.max(1, Number(det.mandadoPrisao?.quantidadeFugiram) || Math.max(1, alvosEdit - presosEdit))));
    setDescricaoFuga(det.mandadoPrisao?.descricaoFuga || '');

    setHasMandadoBusca(Boolean(det.mandadoBusca?.ativo));
    setMaterialArrecadado(Boolean(det.mandadoBusca?.materialArrecadado));
    setMateriaisBusca(Array.isArray(det.mandadoBusca?.materiais) ? det.mandadoBusca!.materiais : []);
    setArmasBusca(Array.isArray(det.mandadoBusca?.armasArrecadadas) ? det.mandadoBusca!.armasArrecadadas! : []);
    setDrogasBusca(Array.isArray(det.mandadoBusca?.drogasArrecadadas) ? det.mandadoBusca!.drogasArrecadadas! : []);
    setVeiculosBusca(Array.isArray(det.mandadoBusca?.veiculosArrecadados) ? det.mandadoBusca!.veiculosArrecadados! : []);
    setMateriaisBuscaOutros(det.mandadoBusca?.outrosDetalhes || '');

    setHasGerenciamentoCrise(Boolean(det.gerenciamentoCrise?.ativo));
    setTipoCrise(det.gerenciamentoCrise?.tipo || 'DISTÚRBIO');
    setSuicidioConsumado(Boolean(det.gerenciamentoCrise?.suicidioConsumado));
    setAtuacaoSuicidio(det.gerenciamentoCrise?.atuacaoAdotada || 'Negociador');
    setAtuacaoSuicidioOutros(det.gerenciamentoCrise?.atuacaoOutrosDescricao || '');
    setTipoCriseOutros(det.gerenciamentoCrise?.outrosDetalhes || '');

    const antEdit = det.aeronavesNaoTripuladas;
    const hasDroneEdit = Boolean(antEdit?.ativo || (antEdit === undefined && rel.utilizouDrone === true));
    setUtilizouAeronaveNaoTripulada(hasDroneEdit);
    setAeronavesNaoTripuladas(Array.isArray(antEdit?.itens) ? antEdit!.itens : []);
    setDronePilotSearchByMatId({});

    setUtilizouArma(Boolean(rel.utilizouArmaFogoOuEletrica));
    setUtilizouArmaFogo(Boolean(rel.utilizouArmaFogo));
    setArmasFogo(Array.isArray(rel.armasFogo) ? rel.armasFogo : []);
    setUtilizouArmaEletrica(Boolean(rel.utilizouArmaEletrica));
    setArmasEletricas(Array.isArray(rel.armasEletricas) ? rel.armasEletricas : []);

    const hasOb = Boolean(rel.houveObito);
    const qtdOb = hasOb ? Math.max(1, Math.min(99, Number(rel.quantidadeObitos) || 1)) : 1;
    const mesmaOb = rel.mesmaSinopseObito !== false;
    setHouveObito(hasOb);
    setQuantidadeObitosStr(String(qtdOb));
    setMesmaSinopseObito(mesmaOb);
    setSinopseObito(rel.sinopseObito || '');
    setSinopsesObitos(
      !mesmaOb && Array.isArray(rel.sinopsesObitos) && rel.sinopsesObitos.length > 0
        ? Array.from({ length: qtdOb }, (_, i) => rel.sinopsesObitos?.[i] || '')
        : Array.from({ length: qtdOb }, () => '')
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddOutroMunicipio = () => {
    if (!extraUf || !extraMunicipio) return;
    const key = `${extraUf}|${extraMunicipio.toLowerCase()}`;
    if (selectedMunicipioKeys.has(key)) return;
    setOutrosMunicipios(prev => [...prev, { uf: extraUf, municipio: extraMunicipio }]);
    setExtraMunicipio('');
  };

  const handleAddViatura = (viaturaId: string) => {
    if (!viaturaId) return;
    const v = storage.getViaturas().find(item => item.id === viaturaId);
    if (!v || viaturasSelecionadas.some(x => x.id === v.id)) return;
    setViaturasSelecionadas(prev => [
      ...prev,
      {
        id: v.id,
        placa: v.placa,
        descricao: v.descricao,
        ocupacaoMaxima: Math.max(1, Number(v.ocupacaoMaxima) || 5),
        operadores: []
      }
    ]);
  };

  const handleAddOperatorToViatura = (viaturaId: string, userId: string) => {
    if (!viaturaId || !userId) return;
    const u = eligibleUnitOperators.find(item => item.id === userId);
    if (!u) return;

    let added = false;
    setViaturasSelecionadas(prev =>
      prev.map(v => {
        if (v.id !== viaturaId) return v;
        const currentOps = Array.isArray(v.operadores) ? v.operadores : [];
        const maxCap = Math.max(1, Number(v.ocupacaoMaxima) || 5);
        if (currentOps.length >= maxCap) return v;
        if (currentOps.some(op => op.userId === u.id)) return v;
        added = true;
        const nextOp: ViaturaOperacaoPolicialOperador = {
          userId: u.id,
          name: u.name,
          masp: u.masp || '',
          cargo: u.cargo || '',
          unitId: u.unitId || effectiveUnitId,
          unitName: u.originUnitName || activeUnitName,
          numeroOperador: u.numeroOperador || undefined,
          isExterno: Boolean(u.isExterno)
        };
        return { ...v, operadores: [...currentOps, nextOp] };
      })
    );

    if (added) {
      setOperadoresSelecionados(prev => {
        if (prev.some(op => op.userId === u.id)) return prev;
        return [
          ...prev,
          {
            userId: u.id,
            name: u.name,
            masp: u.masp || '',
            cargo: u.cargo || '',
            unitId: u.unitId || effectiveUnitId,
            unitName: u.originUnitName || activeUnitName,
            numeroOperador: u.numeroOperador || undefined,
            isCreator: false,
            signed: false,
            signedAt: null
          }
        ];
      });
    }
  };

  const handleRemoveOperatorFromViatura = (viaturaId: string, userId: string) => {
    setViaturasSelecionadas(prev => {
      const updated = prev.map(v =>
        v.id === viaturaId
          ? { ...v, operadores: (v.operadores || []).filter(op => op.userId !== userId) }
          : v
      );
      const stillInAnotherViatura = updated.some(v => (v.operadores || []).some(op => op.userId === userId));
      if (!stillInAnotherViatura) {
        setOperadoresSelecionados(ops => ops.filter(op => op.userId !== userId || op.isCreator));
      }
      return updated;
    });
  };

  const handleRemoveViatura = (viaturaId: string) => {
    setViaturasSelecionadas(prev => {
      const removing = prev.find(v => v.id === viaturaId);
      const remaining = prev.filter(v => v.id !== viaturaId);
      if (removing?.operadores?.length) {
        const remainingIds = new Set(remaining.flatMap(v => (v.operadores || []).map(op => op.userId)));
        const removedIds = new Set(removing.operadores.map(op => op.userId));
        setOperadoresSelecionados(ops =>
          ops.filter(op => op.isCreator || !removedIds.has(op.userId) || remainingIds.has(op.userId))
        );
      }
      return remaining;
    });
    setViaturaOperatorSearches(prev => {
      if (!(viaturaId in prev)) return prev;
      const next = { ...prev };
      delete next[viaturaId];
      return next;
    });
  };

  const handleAddOperator = (u: User & { isExterno?: boolean; originUnitName?: string }) => {
    if (operadoresSelecionados.some(op => op.userId === u.id)) return;
    setOperadoresSelecionados(prev => [
      ...prev,
      {
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        unitId: u.unitId || effectiveUnitId,
        unitName: u.originUnitName || activeUnitName,
        numeroOperador: u.numeroOperador || undefined,
        isCreator: false,
        signed: false,
        signedAt: null
      }
    ]);
  };

  // Helpers multi-seleção Tipo de Atendimento (permite mais de uma opção em cada nível)
  const toggleTipoCategoria = (cat: TipoAtendimentoCategoriaCore) => {
    setTiposAtendimentoEstruturado(prev => {
      const exists = prev.categorias.includes(cat);
      const nextCats = exists ? prev.categorias.filter(c => c !== cat) : [...prev.categorias, cat];
      const hasOperacional = nextCats.includes('Operacional');
      return {
        categorias: nextCats,
        operacionalOpcoes: hasOperacional
          ? prev.operacionalOpcoes.length > 0
            ? prev.operacionalOpcoes
            : ['Operação']
          : [],
        escoltaOpcoes: hasOperacional ? prev.escoltaOpcoes : [],
        explosivosOpcoes: hasOperacional ? prev.explosivosOpcoes : [],
        administrativoOpcoes: nextCats.includes('Administrativo') ? prev.administrativoOpcoes : []
      };
    });
  };

  const toggleOperacionalSub = (sub: TipoAtendimentoOperacionalSub) => {
    setTiposAtendimentoEstruturado(prev => {
      const exists = prev.operacionalOpcoes.includes(sub);
      const nextSubs = exists
        ? prev.operacionalOpcoes.filter(s => s !== sub)
        : [...prev.operacionalOpcoes, sub];
      return {
        ...prev,
        operacionalOpcoes: nextSubs,
        escoltaOpcoes: nextSubs.includes('Escolta') ? prev.escoltaOpcoes : [],
        explosivosOpcoes: nextSubs.includes('Explosivos') ? prev.explosivosOpcoes : []
      };
    });
  };

  const toggleEscoltaSub = (sub: TipoAtendimentoEscoltaSub) => {
    setTiposAtendimentoEstruturado(prev => ({
      ...prev,
      escoltaOpcoes: prev.escoltaOpcoes.includes(sub)
        ? prev.escoltaOpcoes.filter(s => s !== sub)
        : [...prev.escoltaOpcoes, sub]
    }));
  };

  const toggleExplosivosSub = (sub: TipoAtendimentoExplosivosSub) => {
    setTiposAtendimentoEstruturado(prev => ({
      ...prev,
      explosivosOpcoes: prev.explosivosOpcoes.includes(sub)
        ? prev.explosivosOpcoes.filter(s => s !== sub)
        : [...prev.explosivosOpcoes, sub]
    }));
  };

  const toggleAdministrativoSub = (sub: TipoAtendimentoAdministrativoSub) => {
    setTiposAtendimentoEstruturado(prev => ({
      ...prev,
      administrativoOpcoes: prev.administrativoOpcoes.includes(sub)
        ? prev.administrativoOpcoes.filter(s => s !== sub)
        : [...prev.administrativoOpcoes, sub]
    }));
  };

  const handleAddArmaFogo = () => {
    setFeedback(null);
    const shots = Math.max(0, Math.floor(Number(tirosDraft) || 0));
    if (armaOrigemDraft === 'ACERVO') {
      const w = filteredAcervoWeapons.find(item => item.id === selectedWeaponIdDraft);
      if (!w) {
        setFeedback({ type: 'error', message: 'Selecione uma arma depositada para os policiais da equipe.' });
        return;
      }
      setArmasFogo(prev => [
        ...prev,
        {
          id: `af-${Date.now()}-${prev.length}`,
          origem: 'ACERVO',
          weaponId: w.id,
          marca: w.manufacturer || '',
          modelo: w.model || '',
          numeroSerie: w.serialNumber || '',
          calibre: w.caliber || '',
          quantidadeTiros: shots
        }
      ]);
      setSelectedWeaponIdDraft('');
      setWeaponSearchDraft('');
      setTirosDraft('0');
    } else {
      if (!foraMarcaDraft.trim() || !foraModeloDraft.trim() || !foraSerieDraft.trim() || !foraCalibreDraft.trim()) {
        setFeedback({
          type: 'error',
          message: 'Para arma fora do acervo, preencha Marca, Modelo, Número de Série e Calibre.'
        });
        return;
      }
      setArmasFogo(prev => [
        ...prev,
        {
          id: `af-${Date.now()}-${prev.length}`,
          origem: 'FORA_DO_ACERVO',
          marca: foraMarcaDraft.trim(),
          modelo: foraModeloDraft.trim(),
          numeroSerie: foraSerieDraft.trim().toUpperCase(),
          calibre: foraCalibreDraft.trim(),
          quantidadeTiros: shots
        }
      ]);
      setForaMarcaDraft('');
      setForaModeloDraft('');
      setForaSerieDraft('');
      setForaCalibreDraft('');
      setTirosDraft('0');
    }
  };

  const handleSave = async (shouldPrint: boolean) => {
    setFeedback(null);

    if (!dataSaidaBase || !horaSaidaBase || !dataOperacao || !horaOperacao) {
      setFeedback({
        type: 'error',
        message: 'Preencha Data da Saída da Base, Hora da Saída da Base, Data da Operação e Horário do Briefing.'
      });
      return;
    }
    if (!municipioOperacao) {
      setFeedback({ type: 'error', message: 'Selecione o município da operação.' });
      return;
    }
    if (!apenasUmMunicipio && outrosMunicipios.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Adicione ao menos um outro município ou altere para operação em apenas um município.'
      });
      return;
    }
    for (const v of viaturasSelecionadas) {
      const maxCap = Math.max(1, Number(v.ocupacaoMaxima) || 5);
      if ((v.operadores || []).length > maxCap) {
        setFeedback({
          type: 'error',
          message: `A viatura ${v.placa} ultrapassou a ocupação máxima de ${maxCap} pessoa(s).`
        });
        return;
      }
    }
    if (acionamentoVia === 'OUTROS' && !acionamentoOutrosDescricao.trim()) {
      setFeedback({ type: 'error', message: 'Informe a Descrição de Outros no acionamento.' });
      return;
    }
    if (tiposAtendimentoEstruturado.categorias.length === 0) {
      setFeedback({ type: 'error', message: 'Selecione ao menos um Tipo de Atendimento (Operacional e/ou Administrativo).' });
      return;
    }
    if (
      tiposAtendimentoEstruturado.categorias.includes('Operacional') &&
      tiposAtendimentoEstruturado.operacionalOpcoes.length === 0
    ) {
      setFeedback({
        type: 'error',
        message: 'Selecione ao menos uma opção em Operacional (Operação, Escolta e/ou Explosivos).'
      });
      return;
    }
    if (
      tiposAtendimentoEstruturado.operacionalOpcoes.includes('Escolta') &&
      tiposAtendimentoEstruturado.escoltaOpcoes.length === 0
    ) {
      setFeedback({ type: 'error', message: 'Selecione ao menos um tipo de Escolta.' });
      return;
    }
    if (
      tiposAtendimentoEstruturado.operacionalOpcoes.includes('Explosivos') &&
      tiposAtendimentoEstruturado.explosivosOpcoes.length === 0
    ) {
      setFeedback({ type: 'error', message: 'Selecione ao menos um tipo de atendimento com Explosivos.' });
      return;
    }
    if (
      tiposAtendimentoEstruturado.categorias.includes('Administrativo') &&
      tiposAtendimentoEstruturado.administrativoOpcoes.length === 0
    ) {
      setFeedback({ type: 'error', message: 'Selecione ao menos uma opção em Administrativo.' });
      return;
    }
    if (!sinopse.trim()) {
      setFeedback({ type: 'error', message: 'Preencha a Sinopse da operação.' });
      return;
    }
    if (reds && !/^[0-9-]{1,25}$/.test(reds)) {
      setFeedback({ type: 'error', message: 'O campo REDS aceita apenas números e traço (-), com até 25 caracteres.' });
      return;
    }
    if (duplicateTeamMembersInfo.conflicts.length > 0) {
      const conflictSummary = duplicateTeamMembersInfo.conflicts
        .map(c => `${c.name} (${c.teams.map(t => t.nome).join(' e ')})`)
        .join('; ');
      setExpandedTeamIds(prev => {
        const next = { ...prev };
        for (const tid of duplicateTeamMembersInfo.conflictingTeamIds) {
          next[tid] = true;
        }
        return next;
      });
      setFeedback({
        type: 'error',
        message: `Não é possível salvar o relatório com o mesmo policial em duas ou mais equipes ao mesmo tempo. Retire obrigatoriamente de uma das equipes: ${conflictSummary}.`
      });
      return;
    }
    const alvosNum = Math.max(1, Math.min(99, parseInt(quantidadeAlvosStr || '0', 10) || 0));
    const presosNum = Math.max(0, Math.min(alvosNum, parseInt(quantidadePresosStr || '0', 10) || 0));
    const foragidosRestantes = Math.max(0, alvosNum - presosNum);
    const fugiramNum = Math.max(1, Math.min(Math.max(1, foragidosRestantes), parseInt(quantidadeFugiramStr || '1', 10) || 1));

    if (hasMandadoPrisao) {
      if (!quantidadeAlvosStr || parseInt(quantidadeAlvosStr, 10) < 1) {
        setFeedback({ type: 'error', message: 'Informe quantos eram os alvos no Mandado de Prisão (1 a 99).' });
        return;
      }
      if (quantidadePresosStr === '' || parseInt(quantidadePresosStr, 10) > alvosNum) {
        setFeedback({ type: 'error', message: 'A quantidade de presos não pode ser maior que a quantidade de alvos.' });
        return;
      }
      if (foragidosRestantes > 0 && foragidoNoLocalChegada && !descricaoFuga.trim()) {
        setFeedback({
          type: 'error',
          message: 'Descreva como ocorreu a fuga do(s) foragido(s) (até 500 caracteres).'
        });
        return;
      }
    }

    if (hasMandadoBusca && materialArrecadado) {
      if (materiaisBusca.length === 0) {
        setFeedback({ type: 'error', message: 'Selecione ao menos um tipo de material arrecadado no Mandado de Busca.' });
        return;
      }
      if (materiaisBusca.includes('ARMA') && armasBusca.length === 0) {
        setFeedback({ type: 'error', message: 'Adicione ao menos um tipo e quantidade de arma apreendida no Mandado de Busca.' });
        return;
      }
      if (materiaisBusca.includes('DROGA') && drogasBusca.length === 0) {
        setFeedback({ type: 'error', message: 'Adicione ao menos um tipo, quantidade e unidade de droga apreendida no Mandado de Busca.' });
        return;
      }
      if (materiaisBusca.includes('VEÍCULOS') && veiculosBusca.length === 0) {
        setFeedback({ type: 'error', message: 'Adicione ao menos um tipo e quantidade de veículo apreendido no Mandado de Busca.' });
        return;
      }
    }

    if (
      hasGerenciamentoCrise &&
      tipoCrise === 'SUICÍDIO' &&
      atuacaoSuicidio === 'Outros' &&
      !atuacaoSuicidioOutros.trim()
    ) {
      setFeedback({
        type: 'error',
        message: 'Descreva a atuação adotada em Outros no Gerenciamento de Crise (até 250 caracteres).'
      });
      return;
    }

    if (utilizouAeronaveNaoTripulada) {
      if (aeronavesNaoTripuladas.length === 0) {
        setFeedback({
          type: 'error',
          message: 'Selecione ao menos uma aeronave não tripulada cadastrada no cofre de materiais da unidade.'
        });
        return;
      }
      const missingPilot = aeronavesNaoTripuladas.find(it => !it.pilotoId || !it.pilotoNome);
      if (missingPilot) {
        setFeedback({
          type: 'error',
          message: `Selecione o piloto (pelo MASP) para a aeronave não tripulada "${missingPilot.nome}".`
        });
        return;
      }
    }

    if (utilizouArma && !utilizouArmaFogo && !utilizouArmaEletrica) {
      setFeedback({
        type: 'error',
        message: 'Selecione se foi utilizada Arma de Fogo e/ou Arma de Incapacitação Elétrica.'
      });
      return;
    }
    if (utilizouArma && utilizouArmaFogo && armasFogo.length === 0) {
      setFeedback({ type: 'error', message: 'Adicione ao menos uma arma de fogo utilizada.' });
      return;
    }
    if (utilizouArma && utilizouArmaEletrica && armasEletricas.length === 0) {
      setFeedback({ type: 'error', message: 'Selecione ao menos uma arma de incapacitação elétrica.' });
      return;
    }

    const qtdObitosNum = houveObito ? Math.max(1, Math.min(99, parseInt(quantidadeObitosStr || '1', 10) || 1)) : 0;
    const sinopsesObitosTrim = Array.from({ length: qtdObitosNum }, (_, i) => (sinopsesObitos[i] || '').trim());
    if (houveObito) {
      if (!quantidadeObitosStr || parseInt(quantidadeObitosStr, 10) < 1) {
        setFeedback({ type: 'error', message: 'Informe a quantidade de mortos (1 a 99).' });
        return;
      }
      if (mesmaSinopseObito) {
        if (!sinopseObito.trim()) {
          setFeedback({ type: 'error', message: 'Informe a sinopse sobre o momento do óbito.' });
          return;
        }
      } else {
        const emptyIdx = sinopsesObitosTrim.findIndex(s => !s);
        if (emptyIdx !== -1) {
          setFeedback({
            type: 'error',
            message: `Preencha a sinopse individual do Óbito ${emptyIdx + 1}.`
          });
          return;
        }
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

    const tipoAtendimentoResumo = formatTipoAtendimentoEstruturadoResumo(
      tiposAtendimentoEstruturado,
      tipoAtendimento
    );

    const payload: Partial<RelatorioOperacaoPolicial> = {
      dataSaidaBase,
      dataOperacao,
      horaSaidaBase,
      horaOperacao,
      estadoOperacao,
      municipioOperacao,
      apenasUmMunicipio,
      outrosMunicipios: apenasUmMunicipio ? [] : outrosMunicipios,
      viaturas: viaturasSelecionadas,
      operadores: operadoresSelecionados,
      acionamentoVia,
      acionamentoOutrosDescricao: acionamentoVia === 'OUTROS' ? acionamentoOutrosDescricao.trim() : '',
      acionamentoObservacoes: acionamentoObservacoes.trim().slice(0, MAX_DESC_CURTA),
      tipoAtendimento: tipoAtendimentoResumo,
      tiposAtendimentoEstruturado,
      departamentosApoio: [],
      descricaoApoio: '',
      descricaoEmergencia: '',
      sinopse: sinopse.trim(),
      reds: reds.replace(/[^0-9-]/g, '').slice(0, 25),
      equipesEmpregadas,
      integrantesEmpregados,
      detalhesAdicionais: {
        ...(hasMandadoPrisao
          ? {
              mandadoPrisao: {
                ativo: true,
                foragidoPreso: presosNum >= alvosNum,
                quantidadeAlvos: alvosNum,
                quantidadePresos: presosNum,
                ...(foragidosRestantes > 0 ? { foragidoNoLocalChegada } : {}),
                ...(foragidosRestantes > 0 && foragidoNoLocalChegada
                  ? { quantidadeFugiram: fugiramNum, descricaoFuga: descricaoFuga.trim() }
                  : {})
              }
            }
          : {}),
        ...(hasMandadoBusca
          ? {
              mandadoBusca: {
                ativo: true,
                materialArrecadado,
                materiais: materialArrecadado ? materiaisBusca : [],
                armasArrecadadas: materialArrecadado && materiaisBusca.includes('ARMA') ? armasBusca : [],
                drogasArrecadadas: materialArrecadado && materiaisBusca.includes('DROGA') ? drogasBusca : [],
                veiculosArrecadados: materialArrecadado && materiaisBusca.includes('VEÍCULOS') ? veiculosBusca : [],
                outrosDetalhes:
                  materialArrecadado && materiaisBusca.includes('OUTROS') ? materiaisBuscaOutros.trim() : ''
              }
            }
          : {}),
        ...(hasGerenciamentoCrise
          ? {
              gerenciamentoCrise: {
                ativo: true,
                tipo: tipoCrise,
                ...(tipoCrise === 'SUICÍDIO'
                  ? {
                      suicidioConsumado,
                      atuacaoAdotada: atuacaoSuicidio,
                      atuacaoOutrosDescricao: atuacaoSuicidio === 'Outros' ? atuacaoSuicidioOutros.trim() : ''
                    }
                  : {}),
                outrosDetalhes: tipoCrise === 'OUTROS' ? tipoCriseOutros.trim() : ''
              }
            }
          : {}),
        ...(utilizouAeronaveNaoTripulada
          ? {
              aeronavesNaoTripuladas: {
                ativo: true,
                itens: aeronavesNaoTripuladas
              }
            }
          : {})
      },
      utilizouDrone: utilizouAeronaveNaoTripulada,
      utilizouArmaFogoOuEletrica: utilizouArma,
      utilizouArmaFogo: utilizouArma && utilizouArmaFogo,
      armasFogo: utilizouArma && utilizouArmaFogo ? armasFogo : [],
      utilizouArmaEletrica: utilizouArma && utilizouArmaEletrica,
      armasEletricas: utilizouArma && utilizouArmaEletrica ? armasEletricas : [],
      houveObito,
      quantidadeObitos: qtdObitosNum,
      mesmaSinopseObito: houveObito ? mesmaSinopseObito : true,
      sinopseObito: houveObito && mesmaSinopseObito ? sinopseObito.trim() : '',
      sinopsesObitos: houveObito && !mesmaSinopseObito ? sinopsesObitosTrim : [],
      departmentId: effectiveDeptId || undefined,
      unitId: effectiveUnitId || undefined,
      unitName: activeUnitName || undefined,
      popId: linkedPopId || undefined,
      popCodigo: linkedPopCodigo || undefined,
      dataTerminoOperacao: dataTerminoOperacao || undefined,
      horaTerminoOperacao: horaTerminoOperacao || undefined,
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
        ? await storage.updateRelatorioOperacaoPolicial(editingReport.id, payload)
        : await storage.saveRelatorioOperacaoPolicial(payload);

      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao salvar relatório de operação.' });
        return;
      }

      const savedData = res.data;
      const popClosureMsg = (savedData as any)?.popClosureResult?.message;
      setFeedback({
        type: 'success',
        message: editingReport
          ? 'Relatório de operação atualizado com sucesso!'
          : popClosureMsg
          ? `Operação salva com sucesso! ${popClosureMsg}`
          : 'Relatório de operação salvo com sucesso!'
      });
      resetForm();
      if (onSaved) onSaved();
      if (shouldPrint && savedData) {
        printRelatorioOperacaoPolicial(savedData, units, departments, activeUnitName, activeDeptName, currentUser);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await storage.deleteRelatorioOperacaoPolicial(id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao excluir relatório de operação.' });
        return;
      }
      setConfirmDeleteId(null);
      if (editingReport?.id === id) resetForm();
      setFeedback({ type: 'success', message: 'Relatório de operação excluído com sucesso.' });
      if (onSaved) onSaved();
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleMaterialBusca = (m: MaterialArrecadadoBusca) => {
    setMateriaisBusca(prev => {
      const removing = prev.includes(m);
      if (removing) {
        if (m === 'ARMA') setArmasBusca([]);
        if (m === 'DROGA') setDrogasBusca([]);
        if (m === 'VEÍCULOS') setVeiculosBusca([]);
        if (m === 'OUTROS') setMateriaisBuscaOutros('');
        return prev.filter(x => x !== m);
      }
      return [...prev, m];
    });
  };

  const handleAddArmaBusca = () => {
    const qtd = Math.max(1, Math.min(9999, parseInt(armaBuscaQtdDraft || '1', 10) || 1));
    setArmasBusca(prev => {
      const idx = prev.findIndex(item => item.tipo === armaBuscaTipoDraft);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantidade: copy[idx].quantidade + qtd };
        return copy;
      }
      return [...prev, { tipo: armaBuscaTipoDraft, quantidade: qtd }];
    });
    setArmaBuscaQtdDraft('1');
  };

  const handleAddDrogaBusca = () => {
    const parsed = parseFloat(drogaBuscaQtdDraft.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFeedback({ type: 'error', message: 'Informe uma quantidade válida de droga apreendida (maior que 0).' });
      return;
    }
    setFeedback(null);
    const rounded = Math.round(parsed * 1000) / 1000;
    setDrogasBusca(prev => [
      ...prev,
      { tipo: drogaBuscaTipoDraft, quantidade: rounded, unidade: drogaBuscaUnidadeDraft }
    ]);
    setDrogaBuscaQtdDraft('');
  };

  const handleAddVeiculoBusca = () => {
    const qtd = Math.max(1, Math.min(9999, parseInt(veiculoBuscaQtdDraft || '1', 10) || 1));
    setVeiculosBusca(prev => {
      const idx = prev.findIndex(item => item.tipo === veiculoBuscaTipoDraft);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantidade: copy[idx].quantidade + qtd };
        return copy;
      }
      return [...prev, { tipo: veiculoBuscaTipoDraft, quantidade: qtd }];
    });
    setVeiculoBuscaQtdDraft('1');
  };

  const handleQuantidadeAlvosChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setQuantidadeAlvosStr(digits);
    // Inicialmente o número de presos acompanha o número de alvos, podendo ser alterado depois
    setQuantidadePresosStr(digits);
    setForagidoNoLocalChegada(false);
    setQuantidadeFugiramStr('1');
    setDescricaoFuga('');
  };

  const handleQuantidadePresosChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    if (digits === '') {
      setQuantidadePresosStr('');
      return;
    }
    const maxAlvos = Math.max(0, parseInt(quantidadeAlvosStr || '0', 10) || 0);
    const val = Math.min(maxAlvos, parseInt(digits, 10) || 0);
    setQuantidadePresosStr(String(val));
    const rem = Math.max(0, maxAlvos - val);
    if (rem === 0) {
      setForagidoNoLocalChegada(false);
      setDescricaoFuga('');
    } else {
      setQuantidadeFugiramStr(String(rem));
    }
  };

  const handleQuantidadeObitosChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setQuantidadeObitosStr(digits);
    const n = Math.max(1, Math.min(99, parseInt(digits || '1', 10) || 1));
    setSinopsesObitos(prev => Array.from({ length: n }, (_, i) => prev[i] || ''));
  };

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

      {/* Relatórios Editáveis (Janela de 3 dias a contar da criação) */}
      {editableReports3Days.length > 0 && (
        <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <Clock className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                Relatórios de Operações Disponíveis para Edição — Prazo 3 Dias ({editableReports3Days.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Qualquer operador citado pode editar ou excluir durante 3 dias a contar da criação
            </span>
          </div>

          <div className="space-y-2">
            {editableReports3Days.map(rel => {
              const remMs = getPolOpRemainingEditMs(rel.createdAt, nowMs);
              const isEditingThis = editingReport?.id === rel.id;
              return (
                <div
                  key={rel.id}
                  className={`bg-slate-950/70 border rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    isEditingThis ? 'border-cyan-400' : 'border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-100">{formatDateBr(rel.dataOperacao)}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                        {rel.municipioOperacao}/{rel.estadoOperacao}
                        {!rel.apenasUmMunicipio && rel.outrosMunicipios.length > 0
                          ? ` +${rel.outrosMunicipios.length}`
                          : ''}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold">
                        {rel.tipoAtendimento}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono text-[10px] font-bold">
                        Restante: {formatRemainingCountdown(remMs)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-1">{rel.sinopse}</p>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => populateFormForEdit(rel)}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center space-x-1 transition"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>{isEditingThis ? 'Editando' : 'Editar'}</span>
                    </button>

                    {confirmDeleteId === rel.id ? (
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleDelete(rel.id)}
                          className="px-2.5 py-1.5 rounded-lg font-bold text-[11px] bg-red-600 hover:bg-red-500 text-white"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg font-bold text-[11px] bg-slate-800 text-slate-300"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rel.id)}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 transition"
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

      {/* Formulário Sinopse de Operação — Tela Limpa & Progressiva */}
      <div
        className={`bg-slate-900 border rounded-2xl p-5 sm:p-6 shadow-xl space-y-6 ${
          editingReport ? 'border-cyan-500/60' : 'border-slate-800'
        }`}
      >
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-3">
            <div
              className={`p-2.5 rounded-xl border ${
                editingReport
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
              }`}
            >
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-100 uppercase tracking-wide font-mono">
                  {editingReport ? 'Editando Sinopse de Operação' : 'Sinopse de Operação'}
                </h2>
                {editingReport && (
                  <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold uppercase">
                    Modo Edição
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Unidade {activeUnitName} • Preencha os campos abaixo; opções adicionais aparecem conforme suas escolhas.
              </p>
            </div>
          </div>

          {editingReport && (
            <div className="flex items-center gap-2 self-start">
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs flex items-center space-x-1.5 border border-slate-700 transition"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar Edição</span>
              </button>
            </div>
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
          horaSaidaBase={horaSaidaBase}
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
          beforeEncerramentoSlot={
            /* DADOS GERAIS DA OPERAÇÃO (Data/Hora Saída da Base, Data da Operação, Horário do Briefing e Local da Operação) */
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-4 text-xs">
              <h4 className="font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <FileText className="w-4 h-4" />
                <span>Dados gerais da operação</span>
              </h4>

              {/* Data da Saída da Base, Hora da Saída da Base, Data da Operação e Horário do Briefing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-400 uppercase">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Data da Saída da Base *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}</span>
                  </label>
                  <input
                    type="date"
                    value={dataSaidaBase}
                    disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                    onChange={e => setDataSaidaBase(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-400 uppercase">
                    <Clock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Hora da Saída da Base *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}</span>
                  </label>
                  <input
                    type="time"
                    value={horaSaidaBase}
                    disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                    onChange={e => setHoraSaidaBase(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-400 uppercase">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    <span>Data da Operação *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}</span>
                  </label>
                  <input
                    type="date"
                    value={dataOperacao}
                    disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                    onChange={e => setDataOperacao(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-400 uppercase">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Horário do Briefing *{linkedPopObj && !horariosDiferentesPop ? ' (POP)' : ''}</span>
                  </label>
                  <input
                    type="time"
                    value={horaOperacao}
                    disabled={Boolean(linkedPopObj && !horariosDiferentesPop)}
                    onChange={e => setHoraOperacao(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Local da Operação (Estado + Município + Outros municípios) */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs">
                <div className="flex items-center space-x-2 text-amber-400 font-bold uppercase text-[11px] tracking-wider">
                  <MapPin className="w-4 h-4" />
                  <span>Local da Operação</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                      Estado da Operação *
                    </label>
                    <select
                      value={estadoOperacao}
                      onChange={e => {
                        setEstadoOperacao(e.target.value);
                        setMunicipioOperacao('');
                      }}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-amber-500"
                    >
                      {ESTADOS_BR.map(uf => (
                        <option key={uf.sigla} value={uf.sigla}>
                          {uf.sigla} — {uf.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                      Município ({estadoOperacao}) *
                    </label>
                    <select
                      value={municipioOperacao}
                      disabled={loadingMunPrimario}
                      onChange={e => setMunicipioOperacao(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-50"
                    >
                      <option value="">
                        {loadingMunPrimario ? 'Carregando municípios...' : 'Selecione o município...'}
                      </option>
                      {municipiosPrimarios.map(city => {
                        const alreadyInExtras = outrosMunicipios.some(
                          m => m.uf === estadoOperacao && m.municipio.toLowerCase() === city.toLowerCase()
                        );
                        return (
                          <option key={city} value={city} disabled={alreadyInExtras}>
                            {city}{alreadyInExtras ? ' (já selecionado)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                      Operação apenas em um município? *
                    </label>
                    <select
                      value={apenasUmMunicipio ? 'SIM' : 'NAO'}
                      onChange={e => {
                        const isOne = e.target.value === 'SIM';
                        setApenasUmMunicipio(isOne);
                        if (isOne) setOutrosMunicipios([]);
                      }}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-amber-500"
                    >
                      <option value="SIM">
                        Sim, somente {municipioOperacao || 'o município selecionado'}
                      </option>
                      <option value="NAO">Não, teve outro(s) município(s)</option>
                    </select>
                  </div>
                </div>

                {!apenasUmMunicipio && (
                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                          Outro Estado
                        </label>
                        <select
                          value={extraUf}
                          onChange={e => {
                            setExtraUf(e.target.value);
                            setExtraMunicipio('');
                          }}
                          className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
                        >
                          {ESTADOS_BR.map(uf => (
                            <option key={uf.sigla} value={uf.sigla}>
                              {uf.sigla} — {uf.nome}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-5">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                          Outro Município ({extraUf})
                        </label>
                        <select
                          value={extraMunicipio}
                          disabled={loadingMunExtra}
                          onChange={e => setExtraMunicipio(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-400 disabled:opacity-50"
                        >
                          <option value="">
                            {loadingMunExtra ? 'Carregando municípios...' : 'Selecione o município...'}
                          </option>
                          {municipiosExtra.map(city => {
                            const used = selectedMunicipioKeys.has(`${extraUf}|${city.toLowerCase()}`);
                            return (
                              <option key={city} value={city} disabled={used}>
                                {city}{used ? ' (já selecionado)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          disabled={!extraMunicipio}
                          onClick={handleAddOutroMunicipio}
                          className="w-full py-2 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs flex items-center justify-center space-x-1.5 transition disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar</span>
                        </button>
                      </div>
                    </div>

                    {outrosMunicipios.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {outrosMunicipios.map(m => (
                          <span
                            key={`${m.uf}|${m.municipio}`}
                            className="inline-flex items-center space-x-1.5 bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <MapPin className="w-3 h-3 text-cyan-400" />
                            <span>{m.municipio} / {m.uf}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setOutrosMunicipios(prev =>
                                  prev.filter(x => !(x.uf === m.uf && x.municipio === m.municipio))
                                )
                              }
                              className="hover:text-red-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          }
        />

        {/* 3. Viaturas Associadas a Operadores da Unidade */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="flex items-center space-x-1.5 text-[11px] font-bold text-amber-400 uppercase">
                <Car className="w-4 h-4" />
                <span>Viaturas e Operadores da Unidade</span>
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Selecione cada viatura empregada e busque os policiais por nome ou MASP para associá-los (respeitando a ocupação máxima; o digitador pode estar ou não em alguma viatura).
              </p>
            </div>
            <span className="text-[10px] font-mono text-slate-400 shrink-0">
              {viaturasSelecionadas.length} viatura(s) • {operadoresSelecionados.length} operador(es)
            </span>
          </div>

          <select
            value=""
            onChange={e => handleAddViatura(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-amber-500"
          >
            <option value="">
              {availableViaturas.length > 0
                ? '+ Adicionar viatura da unidade...'
                : 'Nenhuma viatura disponível para adicionar'}
            </option>
            {availableViaturas.map(v => (
              <option key={v.id} value={v.id}>
                {v.placa} — {v.descricao} (Máx. {Math.max(1, Number(v.ocupacaoMaxima) || 5)} ocupantes)
              </option>
            ))}
          </select>

          {viaturasSelecionadas.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {viaturasSelecionadas.map(v => {
                const opsVtr = Array.isArray(v.operadores) ? v.operadores : [];
                const maxCap = Math.max(1, Number(v.ocupacaoMaxima) || 5);
                const isFull = opsVtr.length >= maxCap;
                const assignedIdsThisVtr = new Set(opsVtr.map(o => o.userId));
                const assignedInOtherVtr = new Set(
                  viaturasSelecionadas
                    .filter(other => other.id !== v.id)
                    .flatMap(other => (other.operadores || []).map(o => o.userId))
                );
                const digitadorId = editingReport?.criadorId || currentUser.id;
                const vtrSearchRaw = viaturaOperatorSearches[v.id] || '';
                const candidates = eligibleUnitOperators.filter(
                  u => !assignedIdsThisVtr.has(u.id) && matchesOperatorSearch(u, vtrSearchRaw)
                );

                return (
                  <div
                    key={v.id}
                    className="bg-slate-900/90 border border-amber-500/35 rounded-xl p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                      <div className="flex items-center space-x-2 min-w-0">
                        <Car className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-amber-200 text-xs">{v.placa}</span>
                          {v.descricao && (
                            <span className="text-slate-300 text-[11px] ml-1.5 truncate">• {v.descricao}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                            isFull
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-slate-950 border-slate-700 text-slate-300'
                          }`}
                        >
                          {opsVtr.length} / {maxCap} ocup.
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveViatura(v.id)}
                          className="text-slate-400 hover:text-red-400 p-1"
                          title="Remover viatura"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {opsVtr.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {opsVtr.map(op => (
                          <span
                            key={op.userId}
                            className="inline-flex items-center space-x-1.5 bg-slate-950 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <span>{op.name}</span>
                            {op.numeroOperador && (
                              <span className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px] font-bold">
                                Op. {op.numeroOperador}
                              </span>
                            )}
                            {op.userId === digitadorId && (
                              <span className="px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase">
                                Digitador
                              </span>
                            )}
                            {op.isExterno && (
                              <span className="px-1 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-bold uppercase">
                                Externo
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveOperatorFromViatura(v.id, op.userId)}
                              className="text-slate-400 hover:text-red-400"
                              title="Remover operador desta viatura"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 italic">
                        Nenhum operador associado a esta viatura ainda.
                      </p>
                    )}

                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          disabled={isFull}
                          value={vtrSearchRaw}
                          onChange={e =>
                            setViaturaOperatorSearches(prev => ({
                              ...prev,
                              [v.id]: e.target.value
                            }))
                          }
                          placeholder={
                            isFull
                              ? `Ocupação máxima atingida (${maxCap} pessoas)`
                              : `Buscar policial por nome, MASP ou nº de operador para ${v.placa}...`
                          }
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-8 py-2 text-xs focus:outline-none focus:border-cyan-400 disabled:opacity-50"
                        />
                        {vtrSearchRaw && !isFull && (
                          <button
                            type="button"
                            onClick={() =>
                              setViaturaOperatorSearches(prev => ({ ...prev, [v.id]: '' }))
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                            title="Limpar busca"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {!isFull && vtrSearchRaw.trim().length > 0 && (
                        candidates.length > 0 ? (
                          <div className="max-h-40 overflow-y-auto bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                            {candidates.map(u => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  handleAddOperatorToViatura(v.id, u.id);
                                  setViaturaOperatorSearches(prev => ({ ...prev, [v.id]: '' }));
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-cyan-500/10 flex items-center justify-between gap-2 transition"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-100 flex flex-wrap items-center gap-1.5">
                                    <span className="truncate">{u.name}</span>
                                    {u.numeroOperador && (
                                      <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">
                                        Op. {u.numeroOperador}
                                      </span>
                                    )}
                                    {u.id === digitadorId && (
                                      <span className="text-[9px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 uppercase">
                                        Digitador
                                      </span>
                                    )}
                                    {u.isExterno && (
                                      <span className="text-[9px] px-1 py-0.5 rounded bg-purple-500/20 text-purple-300 uppercase">
                                        Externo ({u.originUnitName || 'Outra Unidade'})
                                      </span>
                                    )}
                                    {assignedInOtherVtr.has(u.id) && (
                                      <span className="text-[9px] px-1 py-0.5 rounded bg-slate-800 text-amber-300 border border-amber-500/30">
                                        já em outra viatura
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {u.cargo || 'Policial'} • MASP: {u.masp ? formatMasp(u.masp) : 'N/A'}
                                  </span>
                                </div>
                                <Plus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-950/70 border border-slate-800 rounded-lg">
                            Nenhum policial disponível encontrado para "{vtrSearchRaw}".
                          </div>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Consolidado de Operadores da Operação (assinaturas e operadores sem viatura) */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5 text-[10px] font-bold text-cyan-400 uppercase">
                <Users className="w-3.5 h-3.5" />
                <span>Operadores Participantes / Assinaturas ({operadoresSelecionados.length})</span>
              </span>
              <span className="text-[10px] text-slate-400">
                Preenchido automaticamente pelas viaturas (você também pode incluir operadores sem viatura)
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {operadoresSelecionados.map(op => (
                <span
                  key={op.userId}
                  className="inline-flex items-center space-x-1.5 bg-slate-900 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                >
                  <span>{op.name}</span>
                  {op.numeroOperador && (
                    <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">
                      Op. {op.numeroOperador}
                    </span>
                  )}
                  {op.isCreator && (
                    <span className="text-[9px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 uppercase">
                      Digitador
                    </span>
                  )}
                  {!op.isCreator && (
                    <button
                      type="button"
                      onClick={() => {
                        setOperadoresSelecionados(prev => prev.filter(x => x.userId !== op.userId));
                        setViaturasSelecionadas(prev =>
                          prev.map(v => ({
                            ...v,
                            operadores: (v.operadores || []).filter(o => o.userId !== op.userId)
                          }))
                        );
                      }}
                      className="text-slate-400 hover:text-red-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={operatorSearch}
                onChange={e => setOperatorSearch(e.target.value)}
                placeholder="Adicionar operador adicional (sem viatura) por nome, MASP ou nº de operador..."
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
              />
            </div>

            {operatorSearch.trim().length > 0 && availableUnitOperators.length > 0 && (
              <div className="max-h-36 overflow-y-auto bg-slate-900/70 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                {availableUnitOperators.map(u => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      handleAddOperator(u);
                      setOperatorSearch('');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-cyan-500/10 flex items-center justify-between gap-2 transition"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-100 block truncate">
                        {u.name}
                        {u.numeroOperador ? ` [Op. ${u.numeroOperador}]` : ''}
                        {u.isExterno ? ` — Externo (${u.originUnitName || 'Outra Unidade'})` : ''}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {u.cargo || 'Policial'} • MASP: {u.masp ? formatMasp(u.masp) : 'N/A'}
                      </span>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 4. Acionamento & Tipo de Atendimento (Multi-seleção em cada nível) */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex items-center space-x-2 text-amber-400 font-bold uppercase text-[11px] tracking-wider">
            <Radio className="w-4 h-4" />
            <span>Acionamento e Tipo de Atendimento</span>
          </div>

          {/* Acionamento Via + Observações (para todas as opções) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-[10px] font-bold text-slate-400 uppercase">
                Acionamento via *
              </label>
              <select
                value={acionamentoVia}
                onChange={e => {
                  const next = e.target.value as AcionamentoViaOperacao;
                  setAcionamentoVia(next);
                  if (next !== 'OUTROS') setAcionamentoOutrosDescricao('');
                }}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="CEPOLC">CEPOLC</option>
                <option value="CHEFIA">CHEFIA</option>
                <option value="SEI">SEI</option>
                <option value="OUTROS">OUTROS</option>
              </select>

              {acionamentoVia === 'OUTROS' && (
                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-amber-300 uppercase">
                      Descrição de Outros *
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      {acionamentoOutrosDescricao.length} / {MAX_DESC_CURTA}
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={MAX_DESC_CURTA}
                    value={acionamentoOutrosDescricao}
                    onChange={e => setAcionamentoOutrosDescricao(e.target.value.slice(0, MAX_DESC_CURTA))}
                    placeholder="Descreva a origem do acionamento..."
                    className="w-full bg-slate-900 border border-amber-500/40 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-400 uppercase">
                  Observações (não obrigatório)
                </label>
                <span className="text-[10px] font-mono text-slate-400">
                  {acionamentoObservacoes.length} / {MAX_DESC_CURTA}
                </span>
              </div>
              <input
                type="text"
                maxLength={MAX_DESC_CURTA}
                value={acionamentoObservacoes}
                onChange={e => setAcionamentoObservacoes(e.target.value.slice(0, MAX_DESC_CURTA))}
                placeholder={`Observações sobre o acionamento via ${acionamentoVia} (opcional)...`}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          {/* Tipo de Atendimento — Multi-seleção hierárquica */}
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="block text-[10px] font-bold text-slate-300 uppercase">
                Tipo de Atendimento * (pode selecionar mais de uma opção em cada nível)
              </label>
              <span className="text-[10px] text-cyan-300 font-semibold">
                {formatTipoAtendimentoEstruturadoResumo(tiposAtendimentoEstruturado, 'Selecione...')}
              </span>
            </div>

            {/* Nível 1: Operacional / Administrativo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              <select
                value=""
                onChange={e => {
                  const val = e.target.value as TipoAtendimentoCategoriaCore;
                  if (val && !tiposAtendimentoEstruturado.categorias.includes(val)) {
                    toggleTipoCategoria(val);
                  }
                }}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="">+ Selecionar Tipo de Atendimento...</option>
                {TIPOS_ATENDIMENTO_CATEGORIAS_CORE.map(cat => (
                  <option
                    key={cat}
                    value={cat}
                    disabled={tiposAtendimentoEstruturado.categorias.includes(cat)}
                  >
                    {cat}{tiposAtendimentoEstruturado.categorias.includes(cat) ? ' (selecionado)' : ''}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap gap-2">
                {TIPOS_ATENDIMENTO_CATEGORIAS_CORE.map(cat => {
                  const active = tiposAtendimentoEstruturado.categorias.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleTipoCategoria(cat)}
                      className={`px-3.5 py-2 rounded-xl border font-bold text-xs transition ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {active ? '✓ ' : ''}{cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nível 2 — Operacional (Operação, Escolta, Explosivos) */}
            {tiposAtendimentoEstruturado.categorias.includes('Operacional') && (
              <div className="bg-slate-900/80 border border-amber-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-amber-300 uppercase">
                    Operacional — Selecione uma ou mais opções *
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {tiposAtendimentoEstruturado.operacionalOpcoes.length} selecionada(s)
                  </span>
                </div>

                <select
                  value=""
                  onChange={e => {
                    const val = e.target.value as TipoAtendimentoOperacionalSub;
                    if (val && !tiposAtendimentoEstruturado.operacionalOpcoes.includes(val)) {
                      toggleOperacionalSub(val);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-400"
                >
                  <option value="">+ Selecionar opção Operacional...</option>
                  {TIPOS_ATENDIMENTO_OPERACIONAL_OPCOES.map(opt => (
                    <option
                      key={opt}
                      value={opt}
                      disabled={tiposAtendimentoEstruturado.operacionalOpcoes.includes(opt)}
                    >
                      {opt}{tiposAtendimentoEstruturado.operacionalOpcoes.includes(opt) ? ' (selecionado)' : ''}
                    </option>
                  ))}
                </select>

                <div className="flex flex-wrap gap-1.5">
                  {TIPOS_ATENDIMENTO_OPERACIONAL_OPCOES.map(opt => {
                    const active = tiposAtendimentoEstruturado.operacionalOpcoes.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleOperacionalSub(opt)}
                        className={`px-3 py-1.5 rounded-lg border font-bold text-[11px] transition ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {active ? '✓ ' : ''}{opt}
                      </button>
                    );
                  })}
                </div>

                {tiposAtendimentoEstruturado.operacionalOpcoes.length === 1 &&
                  tiposAtendimentoEstruturado.operacionalOpcoes[0] === 'Operação' && (
                    <p className="text-[11px] text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                      Com <strong className="text-amber-300">Operação</strong> selecionada, não é necessário informar subopções adicionais — as demais informações abaixo complementarão o relatório.
                    </p>
                  )}

                {/* Nível 3 — Escolta */}
                {tiposAtendimentoEstruturado.operacionalOpcoes.includes('Escolta') && (
                  <div className="bg-slate-950/80 border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
                    <span className="block text-[10px] font-bold text-cyan-300 uppercase">
                      Escolta — Selecione uma ou mais opções *
                    </span>
                    <select
                      value=""
                      onChange={e => {
                        const val = e.target.value as TipoAtendimentoEscoltaSub;
                        if (val && !tiposAtendimentoEstruturado.escoltaOpcoes.includes(val)) {
                          toggleEscoltaSub(val);
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
                    >
                      <option value="">+ Selecionar tipo de Escolta...</option>
                      {TIPOS_ATENDIMENTO_ESCOLTA_OPCOES.map(opt => (
                        <option
                          key={opt}
                          value={opt}
                          disabled={tiposAtendimentoEstruturado.escoltaOpcoes.includes(opt)}
                        >
                          {opt}{tiposAtendimentoEstruturado.escoltaOpcoes.includes(opt) ? ' (selecionado)' : ''}
                        </option>
                      ))}
                    </select>

                    {tiposAtendimentoEstruturado.escoltaOpcoes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tiposAtendimentoEstruturado.escoltaOpcoes.map(opt => (
                          <span
                            key={opt}
                            className="inline-flex items-center space-x-1.5 bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <span>{opt}</span>
                            <button
                              type="button"
                              onClick={() => toggleEscoltaSub(opt)}
                              className="hover:text-red-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Nível 3 — Explosivos */}
                {tiposAtendimentoEstruturado.operacionalOpcoes.includes('Explosivos') && (
                  <div className="bg-slate-950/80 border border-orange-500/30 rounded-xl p-3 space-y-2.5">
                    <span className="block text-[10px] font-bold text-orange-300 uppercase">
                      Explosivos — Selecione uma ou mais opções *
                    </span>
                    <select
                      value=""
                      onChange={e => {
                        const val = e.target.value as TipoAtendimentoExplosivosSub;
                        if (val && !tiposAtendimentoEstruturado.explosivosOpcoes.includes(val)) {
                          toggleExplosivosSub(val);
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-orange-400"
                    >
                      <option value="">+ Selecionar tipo de atendimento com Explosivos...</option>
                      {TIPOS_ATENDIMENTO_EXPLOSIVOS_OPCOES.map(opt => (
                        <option
                          key={opt}
                          value={opt}
                          disabled={tiposAtendimentoEstruturado.explosivosOpcoes.includes(opt)}
                        >
                          {opt}{tiposAtendimentoEstruturado.explosivosOpcoes.includes(opt) ? ' (selecionado)' : ''}
                        </option>
                      ))}
                    </select>

                    {tiposAtendimentoEstruturado.explosivosOpcoes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tiposAtendimentoEstruturado.explosivosOpcoes.map(opt => (
                          <span
                            key={opt}
                            className="inline-flex items-center space-x-1.5 bg-orange-500/15 border border-orange-500/40 text-orange-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <span>{opt}</span>
                            <button
                              type="button"
                              onClick={() => toggleExplosivosSub(opt)}
                              className="hover:text-red-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Nível 2 — Administrativo */}
            {tiposAtendimentoEstruturado.categorias.includes('Administrativo') && (
              <div className="bg-slate-900/80 border border-indigo-500/30 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-indigo-300 uppercase">
                    Administrativo — Selecione uma ou mais opções *
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {tiposAtendimentoEstruturado.administrativoOpcoes.length} selecionada(s)
                  </span>
                </div>

                <select
                  value=""
                  onChange={e => {
                    const val = e.target.value as TipoAtendimentoAdministrativoSub;
                    if (val && !tiposAtendimentoEstruturado.administrativoOpcoes.includes(val)) {
                      toggleAdministrativoSub(val);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-indigo-400"
                >
                  <option value="">+ Selecionar opção Administrativa...</option>
                  {TIPOS_ATENDIMENTO_ADMINISTRATIVO_OPCOES.map(opt => (
                    <option
                      key={opt}
                      value={opt}
                      disabled={tiposAtendimentoEstruturado.administrativoOpcoes.includes(opt)}
                    >
                      {opt}{tiposAtendimentoEstruturado.administrativoOpcoes.includes(opt) ? ' (selecionado)' : ''}
                    </option>
                  ))}
                </select>

                {tiposAtendimentoEstruturado.administrativoOpcoes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tiposAtendimentoEstruturado.administrativoOpcoes.map(opt => (
                      <span
                        key={opt}
                        className="inline-flex items-center space-x-1.5 bg-indigo-500/15 border border-indigo-500/40 text-indigo-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <span>{opt}</span>
                        <button
                          type="button"
                          onClick={() => toggleAdministrativoSub(opt)}
                          className="hover:text-red-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 5. Sinopse da Operação (1000 caracteres), REDS e Equipes Empregadas */}
        <div className="space-y-4 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center space-x-1.5 text-[11px] font-bold text-slate-200 uppercase tracking-wider">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Sinopse da Operação *</span>
              </label>
              <span
                className={`font-mono text-[11px] font-bold ${
                  sinopse.length >= MAX_SINOPSE ? 'text-red-400' : 'text-slate-400'
                }`}
              >
                {sinopse.length} / {MAX_SINOPSE} caracteres
              </span>
            </div>
            <textarea
              rows={4}
              maxLength={MAX_SINOPSE}
              value={sinopse}
              onChange={e => setSinopse(e.target.value.slice(0, MAX_SINOPSE))}
              placeholder="Descreva os detalhes e o desenrolar da operação..."
              className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl p-3.5 text-xs focus:outline-none focus:border-amber-500 resize-y"
            />
          </div>

          <div className="space-y-4">
            {/* REDS */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-300 uppercase">
                  REDS
                </label>
                <span className="text-[10px] font-mono text-slate-400">
                  {reds.length} / 25
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={25}
                value={reds}
                onChange={e => setReds(e.target.value.replace(/[^0-9-]/g, '').slice(0, 25))}
                placeholder="Ex.: 2026-012345678-001"
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500"
              />
              <p className="text-[10px] text-slate-500">
                Aceita apenas números e traço (-), até 25 caracteres.
              </p>
            </div>

            {/* Equipe ou integrante */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-200 uppercase tracking-wider">
                    <Users className="w-4 h-4 text-cyan-400" />
                    <span>Equipe ou integrante</span>
                  </label>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Escolha por <strong>Equipe</strong> (todas da unidade, podendo ajustar integrantes apenas para esta operação) e/ou por <strong>Integrante</strong> (policiais da unidade), combinando livremente.
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-slate-900 border border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSelecaoEquipeOuIntegranteModo('EQUIPE')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 ${
                      selecaoEquipeOuIntegranteModo === 'EQUIPE'
                        ? 'bg-cyan-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Equipe ({equipesEmpregadas.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelecaoEquipeOuIntegranteModo('INTEGRANTE')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 ${
                      selecaoEquipeOuIntegranteModo === 'INTEGRANTE'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Integrante ({integrantesEmpregados.length})</span>
                  </button>
                </div>
              </div>

              {/* Modo EQUIPE */}
              {selecaoEquipeOuIntegranteModo === 'EQUIPE' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value=""
                      onChange={e => {
                        const eqId = e.target.value;
                        if (eqId) handleAddEquipeEmpregada(eqId);
                      }}
                      className="flex-1 min-w-[240px] bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
                    >
                      <option value="">
                        {selectableUnitEquipes.length > 0
                          ? '+ Selecionar equipe da unidade (pode adicionar mais de uma)...'
                          : 'Nenhuma equipe cadastrada nesta unidade (módulo Usuários)'}
                      </option>
                      {selectableUnitEquipes
                        .filter(eq => !equipesEmpregadas.some(sel => sel.id === eq.id))
                        .map(eq => (
                          <option key={eq.id} value={eq.id}>
                            {eq.nome}
                            {eq.abreviacao ? ` (${eq.abreviacao})` : ''} — {(eq.membros || []).length} integrante(s)
                          </option>
                        ))}
                    </select>
                  </div>

                  {selectableUnitEquipes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectableUnitEquipes.map(eq => {
                        const isSelected = equipesEmpregadas.some(sel => sel.id === eq.id);
                        return (
                          <button
                            key={eq.id}
                            type="button"
                            onClick={() =>
                              isSelected ? handleRemoveEquipeEmpregada(eq.id) : handleAddEquipeEmpregada(eq.id)
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition inline-flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/50 hover:text-white'
                            }`}
                          >
                            <Users className="w-3 h-3" />
                            <span>{eq.nome}</span>
                            <span className="text-[10px] opacity-75">({(eq.membros || []).length})</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Modo INTEGRANTE */}
              {selecaoEquipeOuIntegranteModo === 'INTEGRANTE' && (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={integranteSearchTerm}
                      onChange={e => setIntegranteSearchTerm(e.target.value)}
                      placeholder="Filtrar policiais desta unidade por nome, MASP ou cargo..."
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  {filteredStrictUnitUsers.length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic">
                      Nenhum policial encontrado nesta unidade para o filtro informado.
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pr-1">
                      {filteredStrictUnitUsers.map(u => {
                        const isSelected = integrantesEmpregados.some(m => m.userId === u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => handleToggleIntegranteAvulso(u)}
                            className={`text-left px-2.5 py-2 rounded-lg border transition flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-amber-500/40 hover:text-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold truncate">{u.name}</div>
                              <div className="text-[10px] text-slate-400 font-mono truncate">
                                MASP {formatMasp(u.masp)} {u.cargo ? `• ${u.cargo}` : ''}
                              </div>
                            </div>
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Resumo combinado + edição de integrantes por equipe selecionada */}
              {(equipesEmpregadas.length > 0 || integrantesEmpregados.length > 0) && (
                <div className="pt-3 border-t border-slate-800 space-y-3">
                  <div className="bg-slate-900/90 border border-cyan-500/30 rounded-xl px-3 py-2 text-[11px] text-slate-200">
                    <span className="font-extrabold uppercase text-[10px] text-cyan-300 mr-2">
                      Composição selecionada:
                    </span>
                    <span className="font-semibold text-white">
                      {formatEquipeOuIntegranteResumo(equipesEmpregadas, integrantesEmpregados)}
                    </span>
                  </div>

                  {/* Alerta obrigatório de integrante duplicado em mais de uma equipe */}
                  {duplicateTeamMembersInfo.conflicts.length > 0 && (
                    <div className="bg-rose-500/15 border-2 border-rose-500/75 rounded-xl p-3 space-y-2.5">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 text-xs">
                          <div className="font-black uppercase tracking-wider text-rose-200">
                            Conflito Obrigatório: Policial em Mais de Uma Equipe ({duplicateTeamMembersInfo.conflicts.length})
                          </div>
                          <p className="text-[11px] font-medium text-rose-100 leading-relaxed">
                            Não é permitido salvar o relatório com o mesmo usuário em duas equipes ao mesmo tempo. Remova obrigatoriamente o(s) integrante(s) sinalizado(s) de uma das equipes abaixo:
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        {duplicateTeamMembersInfo.conflicts.map(conflict => (
                          <div
                            key={conflict.userId}
                            className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/90 border border-rose-500/50 rounded-lg px-2.5 py-2"
                          >
                            <div className="text-[11px] text-slate-200">
                              <span className="font-bold text-slate-100">{conflict.name}</span>
                              {conflict.masp && (
                                <span className="ml-1.5 text-[10px] font-mono text-slate-400">
                                  MASP {formatMasp(conflict.masp)}
                                </span>
                              )}
                              <span className="block sm:inline sm:ml-2 text-[10px] font-semibold text-rose-200">
                                Presente em: {conflict.teams.map(t => t.nome).join(' • ')}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {conflict.teams.map(team => (
                                <button
                                  key={`${conflict.userId}::${team.id}`}
                                  type="button"
                                  onClick={() => handleRemoveMemberFromEquipeOp(team.id, conflict.userId)}
                                  className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold inline-flex items-center gap-1 transition"
                                  title={`Retirar ${conflict.name} da equipe ${team.nome}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Retirar de {team.nome}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cartões editáveis de cada equipe selecionada */}
                  {equipesEmpregadas.length > 0 && (
                    <div className="space-y-2">
                      {equipesEmpregadas.map(eq => {
                        const members = Array.isArray(eq.integrantes) ? eq.integrantes : [];
                        const removed = Array.isArray(eq.integrantesRemovidos) ? eq.integrantesRemovidos : [];
                        const hasTeamConflict = duplicateTeamMembersInfo.conflictingTeamIds.has(eq.id);
                        const teamConflictCount = members.filter(m =>
                          duplicateTeamMembersInfo.conflictingUserIds.has(String(m.userId || '').trim())
                        ).length;
                        // Por padrão as equipes iniciam minimizadas, exceto quando sinalizadas por duplicidade
                        const isExpanded = expandedTeamIds[eq.id] === true;
                        const activeIds = new Set(members.map(m => m.userId));
                        const availableToAdd = strictUnitUsers.filter(u => !activeIds.has(u.id));

                        return (
                          <div
                            key={eq.id}
                            className={`rounded-xl border overflow-hidden ${
                              hasTeamConflict
                                ? 'border-2 border-rose-500/80 bg-rose-500/10'
                                : 'border-cyan-500/35 bg-slate-900/80'
                            }`}
                          >
                            <div
                              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${
                                hasTeamConflict ? 'bg-rose-500/15' : 'bg-slate-950/70'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTeamIds(prev => ({ ...prev, [eq.id]: !isExpanded }))
                                }
                                className="flex items-center gap-2 text-left flex-1 min-w-0"
                              >
                                {isExpanded ? (
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      hasTeamConflict ? 'text-rose-400' : 'text-cyan-400'
                                    }`}
                                  />
                                ) : (
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      hasTeamConflict ? 'text-rose-400' : 'text-cyan-400'
                                    }`}
                                  />
                                )}
                                <Users
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    hasTeamConflict ? 'text-rose-400' : 'text-cyan-400'
                                  }`}
                                />
                                <span
                                  className={`font-bold text-xs truncate ${
                                    hasTeamConflict ? 'text-rose-200' : 'text-cyan-200'
                                  }`}
                                >
                                  {eq.nome}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-300">
                                  {members.length} integrante(s)
                                </span>
                                {hasTeamConflict && (
                                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>
                                      Duplicidade obrigatória ({teamConflictCount})
                                    </span>
                                  </span>
                                )}
                                {eq.alteradaNaOperacao && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold text-amber-200">
                                    Ajustada p/ operação
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveEquipeEmpregada(eq.id)}
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                                title="Remover equipe"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="p-3 space-y-2 border-t border-slate-800">
                                {members.length === 0 ? (
                                  <p className="text-[11px] text-slate-500 italic">
                                    Nenhum integrante mantido nesta equipe para a operação.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {members.map(m => {
                                      const rowKey = `${eq.id}::${m.userId}`;
                                      const isReplacing = editingTeamMemberKey === rowKey;
                                      const otherTeamsWithUser =
                                        duplicateTeamMembersInfo.otherTeamsByTeamAndUser.get(rowKey) || [];
                                      const isDuplicateMember = otherTeamsWithUser.length > 0;
                                      return (
                                        <div
                                          key={m.userId}
                                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 border ${
                                            isDuplicateMember
                                              ? 'bg-rose-500/15 border-rose-500/75'
                                              : 'bg-slate-950/70 border-slate-800'
                                          }`}
                                        >
                                          <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              {isDuplicateMember && (
                                                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                              )}
                                              <span className="font-semibold text-slate-100 text-[11px]">
                                                {m.name}
                                              </span>
                                              {m.masp && (
                                                <span className="text-[10px] font-mono text-slate-400">
                                                  MASP {formatMasp(m.masp)}
                                                </span>
                                              )}
                                              {isDuplicateMember && (
                                                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                                                  Também em: {otherTeamsWithUser.join(', ')} — remover de uma equipe
                                                </span>
                                              )}
                                              {m.substituidoDeNome && (
                                                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200 text-[9px] font-bold">
                                                  Subst. {m.substituidoDeNome}
                                                </span>
                                              )}
                                              {m.adicionadoManual && (
                                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[9px] font-bold">
                                                  Incluído
                                                </span>
                                              )}
                                            </div>
                                          </div>

                                          {isReplacing ? (
                                            <div className="flex items-center gap-1.5">
                                              <select
                                                defaultValue=""
                                                onChange={e =>
                                                  handleReplaceMemberInEquipeOp(eq.id, m.userId, e.target.value)
                                                }
                                                className="bg-slate-900 border border-sky-500/60 text-slate-100 rounded-lg px-2 py-1 text-[11px] focus:outline-none"
                                              >
                                                <option value="">Trocar por policial da unidade...</option>
                                                {availableToAdd.map(u => {
                                                  const teamsOfU =
                                                    duplicateTeamMembersInfo.teamNamesByUserId.get(u.id) || [];
                                                  const alreadyInOtherTeam = teamsOfU.length > 0;
                                                  return (
                                                    <option
                                                      key={u.id}
                                                      value={u.id}
                                                      disabled={alreadyInOtherTeam}
                                                    >
                                                      {u.name} — MASP {formatMasp(u.masp)}
                                                      {alreadyInOtherTeam
                                                        ? ` (já em ${teamsOfU.join(', ')})`
                                                        : ''}
                                                    </option>
                                                  );
                                                })}
                                              </select>
                                              <button
                                                type="button"
                                                onClick={() => setEditingTeamMemberKey(null)}
                                                className="p-1 text-slate-400 hover:text-white"
                                                title="Cancelar alteração"
                                              >
                                                <X className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          ) : (
                                            <div className="flex items-center gap-1">
                                              <button
                                                type="button"
                                                onClick={() => setEditingTeamMemberKey(rowKey)}
                                                className="px-2 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 text-[10px] font-bold inline-flex items-center gap-1 transition"
                                                title="Alterar / substituir este integrante apenas nesta operação"
                                              >
                                                <Edit className="w-3 h-3" />
                                                <span>Alterar</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleRemoveMemberFromEquipeOp(eq.id, m.userId)}
                                                className={`px-2 py-1 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 transition ${
                                                  isDuplicateMember
                                                    ? 'bg-rose-600 hover:bg-rose-500 border-rose-500 text-white shadow-sm'
                                                    : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-200'
                                                }`}
                                                title="Retirar / excluir este integrante desta operação"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                                <span>{isDuplicateMember ? 'Retirar desta equipe' : 'Retirar'}</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {removed.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <span className="text-[10px] font-bold text-rose-300 uppercase">
                                      Retirados nesta operação:
                                    </span>
                                    {removed.map(r => (
                                      <button
                                        key={r.userId}
                                        type="button"
                                        onClick={() => handleRestoreRemovedMemberInEquipeOp(eq.id, r.userId)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-200 hover:bg-rose-500/20 text-[10px] transition"
                                        title="Clique para restaurar integrante na equipe"
                                      >
                                        <span className="line-through">{r.name}</span>
                                        <RotateCcw className="w-2.5 h-2.5" />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {availableToAdd.length > 0 && (
                                  <div className="flex items-center gap-2 pt-1">
                                    <select
                                      value={addMemberToTeamByTeamId[eq.id] || ''}
                                      onChange={e =>
                                        setAddMemberToTeamByTeamId(prev => ({
                                          ...prev,
                                          [eq.id]: e.target.value
                                        }))
                                      }
                                      className="flex-1 bg-slate-950 border border-slate-700 text-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-cyan-400"
                                    >
                                      <option value="">+ Incluir outro policial da unidade nesta equipe...</option>
                                      {availableToAdd.map(u => {
                                        const teamsOfU =
                                          duplicateTeamMembersInfo.teamNamesByUserId.get(u.id) || [];
                                        const alreadyInOtherTeam = teamsOfU.length > 0;
                                        return (
                                          <option
                                            key={u.id}
                                            value={u.id}
                                            disabled={alreadyInOtherTeam}
                                          >
                                            {u.name} — MASP {formatMasp(u.masp)}
                                            {alreadyInOtherTeam ? ` (já em ${teamsOfU.join(', ')})` : ''}
                                          </option>
                                        );
                                      })}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!addMemberToTeamByTeamId[eq.id]}
                                      onClick={() => handleAddExtraMemberToEquipeOp(eq.id)}
                                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-[11px] inline-flex items-center gap-1 disabled:opacity-40"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Incluir</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Integrantes individuais selecionados */}
                  {integrantesEmpregados.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold uppercase text-amber-300">
                        Integrantes individuais selecionados ({integrantesEmpregados.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {integrantesEmpregados.map(m => (
                          <span
                            key={m.userId}
                            className="inline-flex items-center space-x-1.5 bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <UserCheck className="w-3 h-3 text-amber-400" />
                            <span>
                              Integrante {m.name}
                              {m.masp ? ` (${formatMasp(m.masp)})` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setIntegrantesEmpregados(prev => prev.filter(x => x.userId !== m.userId))
                              }
                              className="hover:text-red-400"
                              title="Remover integrante"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 6. Detalhe Adicional (múltipla escolha progressiva) */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-200 uppercase tracking-wider">
              Detalhe Adicional (opcional — selecione um ou mais)
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHasMandadoPrisao(prev => !prev)}
              className={`px-3.5 py-2 rounded-xl border font-bold text-xs transition ${
                hasMandadoPrisao
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              MANDADO DE PRISÃO
            </button>
            <button
              type="button"
              onClick={() => setHasMandadoBusca(prev => !prev)}
              className={`px-3.5 py-2 rounded-xl border font-bold text-xs transition ${
                hasMandadoBusca
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              MANDADO DE BUSCA
            </button>
            <button
              type="button"
              onClick={() => setHasGerenciamentoCrise(prev => !prev)}
              className={`px-3.5 py-2 rounded-xl border font-bold text-xs transition ${
                hasGerenciamentoCrise
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              GERENCIAMENTO DE CRISE
            </button>
          </div>

          {hasMandadoPrisao && (() => {
            const alvosVal = Math.max(0, parseInt(quantidadeAlvosStr || '0', 10) || 0);
            const presosVal = Math.max(0, Math.min(alvosVal, parseInt(quantidadePresosStr || '0', 10) || 0));
            const foragidosRestantes = Math.max(0, alvosVal - presosVal);

            return (
              <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-300">Mandado de Prisão</span>
                  {alvosVal > 0 && quantidadePresosStr !== '' && (
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        foragidosRestantes > 0
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {foragidosRestantes > 0
                        ? `${presosVal} ${presosVal === 1 ? 'preso' : 'presos'} — ${foragidosRestantes} ${
                            foragidosRestantes === 1 ? 'permanece foragido' : 'permanecem foragidos'
                          }`
                        : `${presosVal} ${presosVal === 1 ? 'preso' : 'presos'} — Todos os alvos capturados`}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                      Quantos eram os alvos? (máx. 2 dígitos) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={quantidadeAlvosStr}
                      onChange={e => handleQuantidadeAlvosChange(e.target.value)}
                      placeholder="Ex.: 3"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                      Quantos foram presos? *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={quantidadePresosStr}
                      onChange={e => handleQuantidadePresosChange(e.target.value)}
                      placeholder="Ex.: 2"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 font-mono text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {alvosVal > 0 && quantidadePresosStr !== '' && foragidosRestantes > 0 && (
                  <div className="pt-2.5 border-t border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-semibold text-amber-200">
                        O(s) foragido(s) estava(m) no local na hora da chegada da equipe?
                      </span>
                      <select
                        value={foragidoNoLocalChegada ? 'SIM' : 'NAO'}
                        onChange={e => {
                          const yes = e.target.value === 'SIM';
                          setForagidoNoLocalChegada(yes);
                          if (yes) {
                            setQuantidadeFugiramStr(String(foragidosRestantes));
                          } else {
                            setDescricaoFuga('');
                          }
                        }}
                        className="bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs font-bold"
                      >
                        <option value="NAO">NÃO</option>
                        <option value="SIM">SIM</option>
                      </select>
                    </div>

                    {foragidoNoLocalChegada && (
                      <div className="space-y-2.5 bg-slate-950/60 border border-amber-500/30 rounded-xl p-3">
                        <div className="sm:max-w-[240px]">
                          <label className="block text-[10px] font-bold text-amber-300 uppercase mb-1">
                            Quantos fugiram? (máx. {foragidosRestantes}) *
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            value={quantidadeFugiramStr}
                            onChange={e => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                              if (!digits) {
                                setQuantidadeFugiramStr('');
                                return;
                              }
                              const num = Math.max(1, Math.min(foragidosRestantes, parseInt(digits, 10) || 1));
                              setQuantidadeFugiramStr(String(num));
                            }}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 font-mono text-xs focus:outline-none focus:border-amber-400"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] font-bold text-amber-300 uppercase">
                              Explicação de como ocorreu a fuga *
                            </label>
                            <span
                              className={`font-mono text-[10px] font-bold ${
                                descricaoFuga.length >= MAX_DESC_FUGA ? 'text-red-400' : 'text-slate-400'
                              }`}
                            >
                              {descricaoFuga.length} / {MAX_DESC_FUGA}
                            </span>
                          </div>
                          <textarea
                            rows={3}
                            maxLength={MAX_DESC_FUGA}
                            value={descricaoFuga}
                            onChange={e => setDescricaoFuga(e.target.value.slice(0, MAX_DESC_FUGA))}
                            placeholder="Explique as circunstâncias da fuga no momento da chegada da equipe..."
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg p-2.5 text-xs focus:outline-none focus:border-amber-400 resize-y"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {hasMandadoBusca && (
            <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-bold text-amber-300">Mandado de Busca — Material arrecadado?</span>
                <select
                  value={materialArrecadado ? 'SIM' : 'NAO'}
                  onChange={e => {
                    const yes = e.target.value === 'SIM';
                    setMaterialArrecadado(yes);
                    if (!yes) {
                      setMateriaisBusca([]);
                      setArmasBusca([]);
                      setDrogasBusca([]);
                      setVeiculosBusca([]);
                      setMateriaisBuscaOutros('');
                    }
                  }}
                  className="bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs font-bold"
                >
                  <option value="NAO">NÃO</option>
                  <option value="SIM">SIM</option>
                </select>
              </div>

              {materialArrecadado && (
                <div className="space-y-3 pt-2.5 border-t border-slate-800">
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Qual material arrecadado? (pode selecionar mais de um)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {MATERIAIS_BUSCA_OPCOES.map(opt => {
                      const active = materiaisBusca.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleMaterialBusca(opt)}
                          className={`px-3 py-1.5 rounded-lg border font-bold text-[11px] transition ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {/* ARMA — Tipo + Quantidade (múltiplos tipos) */}
                  {materiaisBusca.includes('ARMA') && (
                    <div className="bg-slate-950/70 border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
                      <span className="block text-[10px] font-bold uppercase text-cyan-300">
                        Armas Arrecadadas — Tipo e Quantidade (pode adicionar mais de um tipo)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-6">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Tipo</label>
                          <select
                            value={armaBuscaTipoDraft}
                            onChange={e => setArmaBuscaTipoDraft(e.target.value as TipoArmaApreendidaBusca)}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs"
                          >
                            {TIPOS_ARMA_BUSCA_OPCOES.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Quantidade</label>
                          <input
                            type="number"
                            min={1}
                            max={9999}
                            value={armaBuscaQtdDraft}
                            onChange={e => setArmaBuscaQtdDraft(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="button"
                            onClick={handleAddArmaBusca}
                            className="w-full py-1.5 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs flex items-center justify-center space-x-1 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar</span>
                          </button>
                        </div>
                      </div>
                      {armasBusca.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {armasBusca.map(a => (
                            <span
                              key={a.tipo}
                              className="inline-flex items-center space-x-1.5 bg-slate-900 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <span>{a.quantidade} {a.tipo}</span>
                              <button
                                type="button"
                                onClick={() => setArmasBusca(prev => prev.filter(x => x.tipo !== a.tipo))}
                                className="hover:text-red-400"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* DROGA — Tipo + Quantidade + Unidade (kg / t) */}
                  {materiaisBusca.includes('DROGA') && (
                    <div className="bg-slate-950/70 border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
                      <span className="block text-[10px] font-bold uppercase text-cyan-300">
                        Drogas Arrecadadas — Tipo, Quantidade e Unidade de Medida
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Tipo</label>
                          <select
                            value={drogaBuscaTipoDraft}
                            onChange={e => setDrogaBuscaTipoDraft(e.target.value as TipoDrogaApreendidaBusca)}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs"
                          >
                            {TIPOS_DROGA_BUSCA_OPCOES.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Quantidade</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={drogaBuscaQtdDraft}
                            onChange={e => setDrogaBuscaQtdDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
                            placeholder="Ex.: 2,5"
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Unidade</label>
                          <select
                            value={drogaBuscaUnidadeDraft}
                            onChange={e => setDrogaBuscaUnidadeDraft(e.target.value as UnidadeDrogaBusca)}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs"
                          >
                            <option value="kg">Quilos (kg)</option>
                            <option value="t">Toneladas (t)</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            onClick={handleAddDrogaBusca}
                            className="w-full py-1.5 px-2.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs flex items-center justify-center space-x-1 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Incluir</span>
                          </button>
                        </div>
                      </div>
                      {drogasBusca.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {drogasBusca.map((d, idx) => (
                            <span
                              key={`${d.tipo}-${idx}`}
                              className="inline-flex items-center space-x-1.5 bg-slate-900 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <span>
                                {d.quantidade} {d.unidade === 't' ? 'tonelada(s)' : 'kg'} — {d.tipo}
                              </span>
                              <button
                                type="button"
                                onClick={() => setDrogasBusca(prev => prev.filter((_, i) => i !== idx))}
                                className="hover:text-red-400"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* VEÍCULOS — Tipo + Quantidade */}
                  {materiaisBusca.includes('VEÍCULOS') && (
                    <div className="bg-slate-950/70 border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
                      <span className="block text-[10px] font-bold uppercase text-cyan-300">
                        Veículos Arrecadados — Tipo e Quantidade
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-6">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Tipo</label>
                          <select
                            value={veiculoBuscaTipoDraft}
                            onChange={e => setVeiculoBuscaTipoDraft(e.target.value as TipoVeiculoApreendidoBusca)}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs"
                          >
                            {TIPOS_VEICULO_BUSCA_OPCOES.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Quantidade</label>
                          <input
                            type="number"
                            min={1}
                            max={9999}
                            value={veiculoBuscaQtdDraft}
                            onChange={e => setVeiculoBuscaQtdDraft(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="button"
                            onClick={handleAddVeiculoBusca}
                            className="w-full py-1.5 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs flex items-center justify-center space-x-1 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar</span>
                          </button>
                        </div>
                      </div>
                      {veiculosBusca.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {veiculosBusca.map(v => (
                            <span
                              key={v.tipo}
                              className="inline-flex items-center space-x-1.5 bg-slate-900 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <span>{v.quantidade} {v.tipo}</span>
                              <button
                                type="button"
                                onClick={() => setVeiculosBusca(prev => prev.filter(x => x.tipo !== v.tipo))}
                                className="hover:text-red-400"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {materiaisBusca.includes('OUTROS') && (
                    <input
                      type="text"
                      maxLength={250}
                      value={materiaisBuscaOutros}
                      onChange={e => setMateriaisBuscaOutros(e.target.value.slice(0, 250))}
                      placeholder="Especifique brevemente os outros materiais arrecadados..."
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {hasGerenciamentoCrise && (
            <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-bold text-amber-300">Gerenciamento de Crise — Qual tipo?</span>
                <select
                  value={tipoCrise}
                  onChange={e => {
                    const val = e.target.value as TipoCriseOperacao;
                    setTipoCrise(val);
                    if (val !== 'OUTROS') setTipoCriseOutros('');
                    if (val !== 'SUICÍDIO') {
                      setSuicidioConsumado(false);
                      setAtuacaoSuicidio('Negociador');
                      setAtuacaoSuicidioOutros('');
                    }
                  }}
                  className="bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs font-bold"
                >
                  {TIPOS_CRISE_OPCOES.map(t => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {tipoCrise === 'SUICÍDIO' && (
                <div className="pt-2.5 border-t border-slate-800 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                        Consumado? *
                      </label>
                      <select
                        value={suicidioConsumado ? 'SIM' : 'NAO'}
                        onChange={e => setSuicidioConsumado(e.target.value === 'SIM')}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-xs font-bold"
                      >
                        <option value="NAO">NÃO</option>
                        <option value="SIM">SIM</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                        Atuação adotada? *
                      </label>
                      <select
                        value={atuacaoSuicidio}
                        onChange={e => {
                          const val = e.target.value as AtuacaoSuicidioOperacao;
                          setAtuacaoSuicidio(val);
                          if (val !== 'Outros') setAtuacaoSuicidioOutros('');
                        }}
                        className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-xs font-bold"
                      >
                        {ATUACOES_SUICIDIO_OPCOES.map(opt => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {atuacaoSuicidio === 'Outros' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold text-amber-300 uppercase">
                          Descrição da Atuação Adotada *
                        </label>
                        <span className="text-[10px] font-mono text-slate-400">
                          {atuacaoSuicidioOutros.length} / {MAX_DESC_CURTA}
                        </span>
                      </div>
                      <input
                        type="text"
                        maxLength={MAX_DESC_CURTA}
                        value={atuacaoSuicidioOutros}
                        onChange={e => setAtuacaoSuicidioOutros(e.target.value.slice(0, MAX_DESC_CURTA))}
                        placeholder="Ex.: parente convenceu a vítima a se submeter à condução ao hospital"
                        className="w-full bg-slate-950 border border-amber-500/40 text-slate-100 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  )}
                </div>
              )}

              {tipoCrise === 'OUTROS' && (
                <input
                  type="text"
                  maxLength={250}
                  value={tipoCriseOutros}
                  onChange={e => setTipoCriseOutros(e.target.value.slice(0, 250))}
                  placeholder="Especifique o tipo de gerenciamento de crise..."
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-lg px-3 py-1.5 text-xs"
                />
              )}
            </div>
          )}
        </div>

        {/* 6B. Aeronaves não tripuladas? */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-center space-x-2 text-[11px] font-bold text-slate-200 uppercase tracking-wider">
              <Radio className="w-4 h-4 text-cyan-400" />
              <span>Aeronaves não tripuladas?</span>
            </span>
            <select
              value={utilizouAeronaveNaoTripulada ? 'SIM' : 'NAO'}
              onChange={e => {
                const yes = e.target.value === 'SIM';
                setUtilizouAeronaveNaoTripulada(yes);
                if (!yes) {
                  setAeronavesNaoTripuladas([]);
                  setDronePilotSearchByMatId({});
                }
              }}
              className="bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="NAO">NÃO</option>
              <option value="SIM">SIM</option>
            </select>
          </div>

          {utilizouAeronaveNaoTripulada && (
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-cyan-300 uppercase">
                  Selecionar Aeronave Não Tripulada (Cofre • Materiais da Unidade {activeUnitName}) *
                </label>
                <select
                  value=""
                  onChange={e => {
                    const matId = e.target.value;
                    if (!matId) return;
                    const mat = unitDroneMaterials.find(m => m.id === matId);
                    if (!mat || aeronavesNaoTripuladas.some(a => a.materialId === mat.id)) return;
                    setAeronavesNaoTripuladas(prev => [
                      ...prev,
                      {
                        id: mat.id,
                        materialId: mat.id,
                        nome: mat.nome,
                        tipoMaterialNome: mat.tipoMaterialNome || undefined,
                        numeroSerie: mat.numeroSerie || undefined,
                        localGuarda: mat.localGuarda || undefined,
                        pilotoId: '',
                        pilotoNome: '',
                        pilotoMasp: ''
                      }
                    ]);
                  }}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
                >
                  <option value="">
                    {availableUnitDroneMaterials.length > 0
                      ? '+ Selecionar aeronave não tripulada cadastrada no cofre da unidade...'
                      : unitDroneMaterials.length > 0
                      ? 'Todas as aeronaves não tripuladas da unidade já foram selecionadas'
                      : 'Nenhuma aeronave não tripulada cadastrada no cofre de materiais desta unidade'}
                  </option>
                  {availableUnitDroneMaterials.map(mat => (
                    <option key={mat.id} value={mat.id}>
                      {mat.nome}
                      {mat.tipoMaterialNome ? ` • ${mat.tipoMaterialNome}` : ''}
                      {mat.numeroSerie ? ` • Nº Série: ${mat.numeroSerie}` : ''}
                      {mat.localGuarda ? ` • Cofre: ${mat.localGuarda}` : ''}
                    </option>
                  ))}
                </select>
                {unitDroneMaterials.length === 0 && (
                  <p className="text-[11px] text-amber-300">
                    Nenhuma aeronave não tripulada encontrada nos materiais do cofre desta unidade. Cadastre o equipamento em Cofre / Materiais vinculado à unidade {activeUnitName}.
                  </p>
                )}
              </div>

              {aeronavesNaoTripuladas.length > 0 && (
                <div className="space-y-3">
                  {aeronavesNaoTripuladas.map(item => {
                    const pilotSearch = dronePilotSearchByMatId[item.materialId] || '';
                    const pilotCandidates = !item.pilotoId
                      ? getFilteredPilotsForDrone(item.materialId)
                      : [];
                    return (
                      <div
                        key={item.materialId}
                        className="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Radio className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                              <span className="font-bold text-slate-100 text-xs">{item.nome}</span>
                              {item.tipoMaterialNome && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[10px] font-semibold">
                                  {item.tipoMaterialNome}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 mt-0.5 font-mono">
                              {item.numeroSerie ? `Nº Série: ${item.numeroSerie}` : 'Sem nº de série'}
                              {item.localGuarda ? ` • Cofre: ${item.localGuarda}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setAeronavesNaoTripuladas(prev =>
                                prev.filter(a => a.materialId !== item.materialId)
                              );
                              setDronePilotSearchByMatId(prev => {
                                const copy = { ...prev };
                                delete copy[item.materialId];
                                return copy;
                              });
                            }}
                            className="p-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 transition shrink-0"
                            title="Remover aeronave não tripulada"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="pt-2 border-t border-slate-800 space-y-2">
                          <label className="block text-[10px] font-bold text-slate-300 uppercase">
                            Piloto da Aeronave Não Tripulada (desta unidade ou de outra unidade — busque pelo MASP) *
                          </label>

                          {item.pilotoId ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                              <div className="min-w-0">
                                <p className="font-bold text-emerald-200 text-xs">
                                  {item.pilotoNome}
                                  {item.pilotoExterno && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[9px] font-bold uppercase">
                                      Outra Unidade
                                    </span>
                                  )}
                                </p>
                                <p className="text-[10px] text-slate-300 font-mono">
                                  MASP: {item.pilotoMasp ? formatMasp(item.pilotoMasp) : 'N/I'}
                                  {item.pilotoCargo ? ` • ${item.pilotoCargo}` : ''}
                                  {item.pilotoUnitName ? ` • ${item.pilotoUnitName}` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setAeronavesNaoTripuladas(prev =>
                                    prev.map(a =>
                                      a.materialId === item.materialId
                                        ? {
                                            ...a,
                                            pilotoId: '',
                                            pilotoNome: '',
                                            pilotoMasp: '',
                                            pilotoCargo: undefined,
                                            pilotoUnitId: undefined,
                                            pilotoUnitName: undefined,
                                            pilotoExterno: false
                                          }
                                        : a
                                    )
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold transition"
                              >
                                Trocar piloto
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={pilotSearch}
                                  onChange={e =>
                                    setDronePilotSearchByMatId(prev => ({
                                      ...prev,
                                      [item.materialId]: e.target.value
                                    }))
                                  }
                                  placeholder="Digite o MASP do piloto (da unidade ou de outra unidade) ou parte do nome..."
                                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
                                />
                              </div>

                              <div className="max-h-40 overflow-y-auto bg-slate-950/90 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                                {pilotCandidates.length === 0 ? (
                                  <div className="p-3 text-center text-[11px] text-slate-400">
                                    Nenhum policial encontrado para o MASP/nome informado.
                                  </div>
                                ) : (
                                  pilotCandidates.map(u => (
                                    <button
                                      key={u.id}
                                      type="button"
                                      onClick={() => {
                                        setAeronavesNaoTripuladas(prev =>
                                          prev.map(a =>
                                            a.materialId === item.materialId
                                              ? {
                                                  ...a,
                                                  pilotoId: u.id,
                                                  pilotoNome: u.name,
                                                  pilotoMasp: u.masp || '',
                                                  pilotoCargo: u.cargo || undefined,
                                                  pilotoUnitId: u.unitId || undefined,
                                                  pilotoUnitName: u.unitDisplayName,
                                                  pilotoExterno: u.isExterno
                                                }
                                              : a
                                          )
                                        );
                                        setDronePilotSearchByMatId(prev => ({
                                          ...prev,
                                          [item.materialId]: ''
                                        }));
                                      }}
                                      className="w-full text-left px-3 py-2 hover:bg-cyan-500/10 flex items-center justify-between gap-2 transition"
                                    >
                                      <div className="min-w-0">
                                        <p className="font-bold text-slate-100 text-[11px] truncate">
                                          {u.name}
                                          {u.isExterno && (
                                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-bold">
                                              Outra Unidade
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-[10px] text-slate-400 font-mono truncate">
                                          MASP: {u.masp ? formatMasp(u.masp) : 'N/I'}
                                          {u.cargo ? ` • ${u.cargo}` : ''}
                                          {` • ${u.unitDisplayName}`}
                                        </p>
                                      </div>
                                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-bold shrink-0">
                                        Selecionar
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                              {!pilotSearch && (
                                <p className="text-[10px] text-slate-500">
                                  Exibindo policiais da unidade {activeUnitName}. Digite o MASP acima para localizar pilotos de qualquer outra unidade.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 7. Emprego de Arma de Fogo ou Arma de Incapacitação Elétrica */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-center space-x-2 text-[11px] font-bold text-slate-200 uppercase tracking-wider">
              <Crosshair className="w-4 h-4 text-amber-400" />
              <span>Foi utilizada arma de fogo ou de incapacitação elétrica?</span>
            </span>
            <select
              value={utilizouArma ? 'SIM' : 'NAO'}
              onChange={e => {
                const yes = e.target.value === 'SIM';
                setUtilizouArma(yes);
                if (!yes) {
                  setUtilizouArmaFogo(false);
                  setArmasFogo([]);
                  setUtilizouArmaEletrica(false);
                  setArmasEletricas([]);
                }
              }}
              className="bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="NAO">NÃO</option>
              <option value="SIM">SIM</option>
            </select>
          </div>

          {utilizouArma && (
            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setUtilizouArmaFogo(prev => !prev)}
                  className={`px-3.5 py-2 rounded-xl border font-bold text-xs flex items-center space-x-1.5 transition ${
                    utilizouArmaFogo
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Arma de Fogo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUtilizouArmaEletrica(prev => !prev)}
                  className={`px-3.5 py-2 rounded-xl border font-bold text-xs flex items-center space-x-1.5 transition ${
                    utilizouArmaEletrica
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Arma de Incapacitação Elétrica</span>
                </button>
              </div>

              {/* Subpainel: Arma de Fogo */}
              {utilizouArmaFogo && (
                <div className="bg-slate-900/90 border border-amber-500/30 rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 uppercase text-[11px]">
                      Registro de Arma de Fogo Utilizada
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setArmaOrigemDraft('ACERVO')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          armaOrigemDraft === 'ACERVO'
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700'
                        }`}
                      >
                        Do Acervo
                      </button>
                      <button
                        type="button"
                        onClick={() => setArmaOrigemDraft('FORA_DO_ACERVO')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          armaOrigemDraft === 'FORA_DO_ACERVO'
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700'
                        }`}
                      >
                        Fora do Acervo
                      </button>
                    </div>
                  </div>

                  {armaOrigemDraft === 'ACERVO' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-7">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                            Armas Depositadas para os Policiais da Equipe ({filteredAcervoWeapons.length})
                          </label>
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={weaponSearchDraft}
                              onChange={e => setWeaponSearchDraft(e.target.value)}
                              placeholder="Digite nº de série, marca, modelo, calibre ou policial portador..."
                              className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-amber-400"
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                            Qtd. Tiros *
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            value={tirosDraft}
                            onChange={e => setTirosDraft(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="button"
                            disabled={!selectedWeaponIdDraft}
                            onClick={handleAddArmaFogo}
                            className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Incluir Arma</span>
                          </button>
                        </div>
                      </div>

                      {/* Lista ao vivo das armas depositadas para os policiais relacionados na equipe */}
                      <div className="max-h-48 overflow-y-auto bg-slate-950/80 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                        {filteredAcervoWeapons.length === 0 ? (
                          <div className="p-3.5 text-center text-slate-400 text-xs">
                            {teamDepositedWeaponsInfo.teamCount === 0
                              ? 'Selecione os policiais da equipe (viaturas/operadores ou equipes empregadas) para listar as armas depositadas para eles.'
                              : 'Nenhuma arma de fogo depositada/acautelada encontrada para os policiais relacionados nesta equipe.'}
                          </div>
                        ) : (
                          filteredAcervoWeapons.map(w => {
                            const isSelected = selectedWeaponIdDraft === w.id;
                            const holderName = teamDepositedWeaponsInfo.holderByWeaponId.get(w.id);
                            const descExtra = (w as any).observations || (w as any).description || w.location || '';
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => setSelectedWeaponIdDraft(w.id)}
                                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
                                  isSelected
                                    ? 'bg-amber-500/20 border-l-2 border-amber-400'
                                    : 'hover:bg-amber-500/10'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono font-bold text-amber-300 text-xs">
                                      Nº {w.serialNumber}
                                    </span>
                                    <span className="font-bold text-slate-100">
                                      {w.manufacturer} {w.model}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">
                                      {w.caliber}
                                    </span>
                                    {w.type && (
                                      <span className="text-[10px] text-slate-400">• {w.type}</span>
                                    )}
                                  </div>
                                  {holderName && (
                                    <span className="text-[10px] text-emerald-300 font-semibold block truncate mt-0.5">
                                      Depositada para: {holderName}
                                    </span>
                                  )}
                                  {descExtra && (
                                    <span className="text-[10px] text-slate-400 block truncate mt-0.5">
                                      {descExtra}
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                    isSelected
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {isSelected ? 'Selecionada' : 'Selecionar'}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>

                      <p className="text-[10px] text-amber-300/90">
                        * Exibe somente armas do acervo depositadas/acauteladas para os policiais relacionados na equipe. Selecione uma arma acima, informe a quantidade de tiros e clique em &ldquo;Incluir Arma&rdquo;.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Marca *</label>
                        <input
                          type="text"
                          value={foraMarcaDraft}
                          onChange={e => setForaMarcaDraft(e.target.value)}
                          placeholder="Ex.: Glock"
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Modelo *</label>
                        <input
                          type="text"
                          value={foraModeloDraft}
                          onChange={e => setForaModeloDraft(e.target.value)}
                          placeholder="Ex.: G17"
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Nº de Série *</label>
                        <input
                          type="text"
                          value={foraSerieDraft}
                          onChange={e => setForaSerieDraft(e.target.value.toUpperCase())}
                          placeholder="ABC1234"
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Calibre *</label>
                        <input
                          type="text"
                          value={foraCalibreDraft}
                          onChange={e => setForaCalibreDraft(e.target.value)}
                          placeholder="Ex.: 9mm"
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Tiros</label>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={tirosDraft}
                          onChange={e => setTirosDraft(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-2 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <button
                          type="button"
                          onClick={handleAddArmaFogo}
                          className="w-full py-2 px-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center"
                          title="Incluir arma"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {armasFogo.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-800">
                      {armasFogo.map(a => (
                        <div
                          key={a.id}
                          className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                a.origem === 'ACERVO'
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                              }`}
                            >
                              {a.origem === 'ACERVO' ? 'Acervo' : 'Fora do Acervo'}
                            </span>
                            <span className="font-bold text-slate-100">
                              {a.marca} {a.modelo}
                            </span>
                            <span className="font-mono text-amber-300">Nº {a.numeroSerie}</span>
                            <span className="text-slate-400">({a.calibre})</span>
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px] font-bold">
                              {a.quantidadeTiros} tiro(s)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setArmasFogo(prev => prev.filter(x => x.id !== a.id))}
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

              {/* Subpainel: Arma de Incapacitação Elétrica */}
              {utilizouArmaEletrica && (
                <div className="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-cyan-300 uppercase text-[11px] block">
                        Armas de Incapacitação Elétrica Depositadas para a Equipe (Eletrochoque / Taser / Spark / Similares)
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Exibe apenas armas de eletrochoque, Taser, Spark, elétrica ou similares atualmente depositadas/acauteladas para os policiais relacionados na equipe.
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-cyan-300 font-bold">
                      {armasEletricas.length} selecionado(s)
                    </span>
                  </div>

                  {armasEletricas.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {armasEletricas.map(item => (
                        <span
                          key={item.key}
                          className="inline-flex items-center space-x-1.5 bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                        >
                          <Zap className="w-3 h-3 text-cyan-400" />
                          <span>
                            {item.tipo}: {item.nome}
                            {item.numeroSerie ? ` (Nº ${item.numeroSerie})` : ''}
                            {item.acautelado && item.usuarioCautelaNome ? ` — Depositada para: ${item.usuarioCautelaNome}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => setArmasEletricas(prev => prev.filter(x => x.key !== item.key))}
                            className="hover:text-red-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={electricSearch}
                      onChange={e => setElectricSearch(e.target.value)}
                      placeholder="Filtrar por tipo, nome, número de série ou policial da equipe..."
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="max-h-52 overflow-y-auto bg-slate-950/80 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                    {unitElectricOptions.length === 0 ? (
                      <div className="p-4 text-center text-slate-400 text-xs">
                        {teamDepositedWeaponsInfo.teamCount === 0
                          ? 'Selecione ao menos um policial em Operadores, Viaturas ou Equipe ou Integrante para listar as armas de incapacitação elétrica depositadas para a equipe.'
                          : 'Nenhuma arma de incapacitação elétrica (Eletrochoque, Taser, Spark ou similar) depositada/acautelada para os policiais da equipe.'}
                      </div>
                    ) : (
                      unitElectricOptions.map(item => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setArmasEletricas(prev => [...prev, item])}
                          className="w-full text-left px-3 py-2 hover:bg-cyan-500/10 flex items-center justify-between gap-2 transition"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold uppercase">
                                Depositada
                              </span>
                              <span className="text-slate-400 font-semibold">{item.tipo}</span>
                              <span className="font-bold text-slate-100">{item.nome}</span>
                              {item.numeroSerie && (
                                <span className="font-mono text-amber-300 text-[10px]">
                                  Nº {item.numeroSerie}
                                </span>
                              )}
                            </div>
                            {item.usuarioCautelaNome && (
                              <span className="text-[10px] text-emerald-300 block mt-0.5">
                                Depositada para: <strong>{item.usuarioCautelaNome}</strong>
                                {item.usuarioCautelaMasp ? ` (MASP: ${formatMasp(item.usuarioCautelaMasp)})` : ''}
                              </span>
                            )}
                          </div>
                          <Plus className="w-4 h-4 text-cyan-400 shrink-0" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 8. Óbito no atendimento ou em decorrência dele? */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-center space-x-2 text-[11px] font-bold text-slate-200 uppercase tracking-wider">
              <Skull className="w-4 h-4 text-red-400" />
              <span>Óbito no atendimento ou em decorrência dele?</span>
            </span>
            <select
              value={houveObito ? 'SIM' : 'NAO'}
              onChange={e => {
                const yes = e.target.value === 'SIM';
                setHouveObito(yes);
                if (!yes) {
                  setQuantidadeObitosStr('1');
                  setMesmaSinopseObito(true);
                  setSinopseObito('');
                  setSinopsesObitos(['']);
                }
              }}
              className="bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="NAO">NÃO</option>
              <option value="SIM">SIM</option>
            </select>
          </div>

          {houveObito && (
            <div className="space-y-3 pt-2.5 border-t border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-red-300 uppercase mb-1">
                    Quantidade de mortos *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={quantidadeObitosStr}
                    onChange={e => handleQuantidadeObitosChange(e.target.value)}
                    placeholder="Ex.: 2"
                    className="w-full bg-slate-900 border border-red-500/40 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs focus:outline-none focus:border-red-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-red-300 uppercase mb-1">
                    Mesma sinopse? *
                  </label>
                  <select
                    value={mesmaSinopseObito ? 'SIM' : 'NAO'}
                    onChange={e => {
                      const same = e.target.value === 'SIM';
                      setMesmaSinopseObito(same);
                      if (!same) {
                        const n = Math.max(1, Math.min(99, parseInt(quantidadeObitosStr || '1', 10) || 1));
                        setSinopsesObitos(prev => Array.from({ length: n }, (_, i) => prev[i] || ''));
                      }
                    }}
                    className="w-full bg-slate-900 border border-red-500/40 text-slate-100 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-red-400"
                  >
                    <option value="SIM">SIM</option>
                    <option value="NAO">NÃO</option>
                  </select>
                </div>
              </div>

              {mesmaSinopseObito ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-red-300 uppercase">
                      Sinopse sobre o momento do óbito *
                    </label>
                    <span
                      className={`font-mono text-[10px] font-bold ${
                        sinopseObito.length >= MAX_SINOPSE_OBITO ? 'text-red-400' : 'text-slate-400'
                      }`}
                    >
                      {sinopseObito.length} / {MAX_SINOPSE_OBITO} caracteres
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={MAX_SINOPSE_OBITO}
                    value={sinopseObito}
                    onChange={e => setSinopseObito(e.target.value.slice(0, MAX_SINOPSE_OBITO))}
                    placeholder="Faça uma breve sinopse sobre o momento e as circunstâncias do(s) óbito(s)..."
                    className="w-full bg-slate-900 border border-red-500/40 text-slate-100 rounded-xl p-3 text-xs focus:outline-none focus:border-red-400 resize-y"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {Array.from(
                    { length: Math.max(1, Math.min(99, parseInt(quantidadeObitosStr || '1', 10) || 1)) },
                    (_, idx) => {
                      const val = sinopsesObitos[idx] || '';
                      return (
                        <div key={idx} className="space-y-1.5 bg-slate-900/60 border border-red-500/30 rounded-xl p-3">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] font-bold text-red-300 uppercase">
                              Sinopse — Óbito {idx + 1} *
                            </label>
                            <span
                              className={`font-mono text-[10px] font-bold ${
                                val.length >= MAX_SINOPSE_OBITO ? 'text-red-400' : 'text-slate-400'
                              }`}
                            >
                              {val.length} / {MAX_SINOPSE_OBITO} caracteres
                            </span>
                          </div>
                          <textarea
                            rows={3}
                            maxLength={MAX_SINOPSE_OBITO}
                            value={val}
                            onChange={e => {
                              const nextText = e.target.value.slice(0, MAX_SINOPSE_OBITO);
                              setSinopsesObitos(prev => {
                                const n = Math.max(1, Math.min(99, parseInt(quantidadeObitosStr || '1', 10) || 1));
                                const copy = Array.from({ length: n }, (_, i) => prev[i] || '');
                                copy[idx] = nextText;
                                return copy;
                              });
                            }}
                            placeholder={`Descreva o momento e as circunstâncias do Óbito ${idx + 1}...`}
                            className="w-full bg-slate-950 border border-red-500/40 text-slate-100 rounded-xl p-3 text-xs focus:outline-none focus:border-red-400 resize-y"
                          />
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Aviso bloqueante junto aos botões de salvar caso haja policial duplicado em equipes */}
        {duplicateTeamMembersInfo.conflicts.length > 0 && (
          <div className="bg-rose-500/15 border-2 border-rose-500/75 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-rose-100">
              <strong className="font-black uppercase text-rose-200">Salvamento bloqueado: </strong>
              há {duplicateTeamMembersInfo.conflicts.length} policial(is) em mais de uma equipe selecionada em{' '}
              <strong>Equipe ou integrante</strong>. Remova-o(s) de uma das equipes para liberar o salvamento.
            </div>
          </div>
        )}

        {/* Botões finais */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-800">
          {editingReport && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={resetForm}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 transition"
            >
              Cancelar
            </button>
          )}

          <button
            type="button"
            disabled={isSubmitting || duplicateTeamMembersInfo.conflicts.length > 0}
            onClick={() => handleSave(false)}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 font-bold text-xs rounded-xl transition flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" />
            <span>{editingReport ? 'Salvar Alterações' : 'Salvar Relatório'}</span>
          </button>

          <button
            type="button"
            disabled={isSubmitting || duplicateTeamMembersInfo.conflicts.length > 0}
            onClick={() => handleSave(true)}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow transition flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4" />
            <span>{editingReport ? 'Salvar e Imprimir' : 'Salvar e Imprimir Relatório'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
