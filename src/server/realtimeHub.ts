import type { Express, NextFunction, Request, Response } from 'express';
import type { Pool } from 'mysql2/promise';

export type RealtimeDomain =
  | 'gestao-cursos'
  | 'weapons'
  | 'ammo'
  | 'materials'
  | 'courses'
  | 'calendar'
  | 'users'
  | 'explosivos'
  | 'canil'
  | 'frota';

interface RealtimeClient {
  id: string;
  userId: string;
  clientId: string;
  res: Response;
  connectedAt: number;
}

interface RealtimeChangeEvent {
  seq: number;
  domains: RealtimeDomain[];
  sourceClientId: string;
  ts: number;
}

const MAX_TOTAL_CLIENTS = 300;
const MAX_CLIENTS_PER_USER = 8;
const HEARTBEAT_INTERVAL_MS = 25000;
const EVENT_HISTORY_LIMIT = 60;

const clients = new Map<string, RealtimeClient>();
const recentEvents: RealtimeChangeEvent[] = [];
let eventSeq = 0;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function ensureHeartbeatStarted() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    if (clients.size === 0) return;
    for (const [id, client] of clients.entries()) {
      try {
        if (client.res.writableEnded || client.res.destroyed) {
          clients.delete(id);
          continue;
        }
        client.res.write(': ping\n\n');
      } catch {
        clients.delete(id);
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }
}

export function resolveAffectedDomains(apiPath: string): RealtimeDomain[] {
  const path = (apiPath || '').toLowerCase();
  const domains = new Set<RealtimeDomain>();

  if (path.startsWith('/gestao-cursos')) {
    domains.add('gestao-cursos');
    if (path.includes('remessas') || path.includes('emitir-lote') || path.includes('devolucao') || path.includes('assinar')) {
      domains.add('weapons');
      domains.add('ammo');
      domains.add('materials');
    }
    if (path.includes('panes') || path.includes('caixas')) {
      domains.add('weapons');
    }
  } else if (
    path.startsWith('/weapons') ||
    path.startsWith('/weapon-boxes') ||
    path.startsWith('/weapon-transfers') ||
    path.startsWith('/movements') ||
    path.startsWith('/cautelas-armas') ||
    path.startsWith('/available-weapon-types')
  ) {
    domains.add('weapons');
    if (path.startsWith('/weapons') || path.startsWith('/movements')) {
      domains.add('gestao-cursos');
    }
  } else if (
    path.startsWith('/ammo-') ||
    path.startsWith('/cautelas-municoes') ||
    path.startsWith('/calibers')
  ) {
    domains.add('ammo');
    if (path.startsWith('/ammo-')) {
      domains.add('gestao-cursos');
    }
  } else if (
    path.startsWith('/materiais') ||
    path.startsWith('/tipos-materiais') ||
    path.startsWith('/cautelas-materiais') ||
    path.startsWith('/material-transfers')
  ) {
    domains.add('materials');
    domains.add('gestao-cursos');
  } else if (
    path.startsWith('/academy-courses') ||
    path.startsWith('/courses') ||
    path.startsWith('/course-classes') ||
    path.startsWith('/course-movements') ||
    path.startsWith('/lesson-plans') ||
    path.startsWith('/certificados')
  ) {
    domains.add('courses');
    domains.add('calendar');
  } else if (
    path.startsWith('/calendario-aulas') ||
    path.startsWith('/equipes-calendario') ||
    path.startsWith('/auxiliar-tabela-equipe') ||
    path.startsWith('/equipe-professores-cftp') ||
    path.startsWith('/turmas-cftp') ||
    path.startsWith('/alunos-turma-cftp') ||
    path.startsWith('/designacoes-equipe-cftp')
  ) {
    domains.add('calendar');
    domains.add('courses');
  } else if (
    path.startsWith('/users') ||
    path.startsWith('/departments') ||
    path.startsWith('/units') ||
    path.startsWith('/vault-spaces') ||
    path.startsWith('/audit-logs')
  ) {
    domains.add('users');
  } else if (
    path.startsWith('/explosivos') ||
    path.startsWith('/movimentacoes-explosivos') ||
    path.startsWith('/tipos-explosivos') ||
    path.startsWith('/subtipos-explosivos') ||
    path.startsWith('/fabricantes-explosivos')
  ) {
    domains.add('explosivos');
  } else if (
    path.startsWith('/canis-fisicos') ||
    path.startsWith('/cachorros') ||
    path.startsWith('/produtos-veterinarios') ||
    path.startsWith('/movimentacoes-veterinarias') ||
    path.startsWith('/relatorios-') ||
    path.startsWith('/topicos-treinamento-canil')
  ) {
    domains.add('canil');
  } else if (path.startsWith('/viaturas') || path.startsWith('/aeronaves')) {
    domains.add('frota');
  } else {
    // Fallback to the primary operational domains without forcing a heavy 55-endpoint reload
    domains.add('gestao-cursos');
    domains.add('weapons');
    domains.add('ammo');
    domains.add('materials');
  }

  return Array.from(domains);
}

export function broadcastRealtimeChange(params: {
  domains: RealtimeDomain[];
  sourceClientId?: string;
}) {
  if (!params.domains || params.domains.length === 0) return;
  eventSeq += 1;
  const event: RealtimeChangeEvent = {
    seq: eventSeq,
    domains: Array.from(new Set(params.domains)),
    sourceClientId: (params.sourceClientId || '').slice(0, 80),
    ts: Date.now()
  };

  recentEvents.push(event);
  if (recentEvents.length > EVENT_HISTORY_LIMIT) {
    recentEvents.shift();
  }

  if (clients.size === 0) return;

  const frame = `id: ${event.seq}\nevent: data-change\ndata: ${JSON.stringify(event)}\n\n`;
  for (const [id, client] of clients.entries()) {
    try {
      if (client.res.writableEnded || client.res.destroyed) {
        clients.delete(id);
        continue;
      }
      client.res.write(frame);
    } catch {
      clients.delete(id);
    }
  }
}

export function realtimeMutationMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = (req.method || 'GET').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return next();
  }

  const reqPath = req.path || '';
  if (
    reqPath.startsWith('/auth/login') ||
    reqPath.startsWith('/health') ||
    reqPath.startsWith('/db/') ||
    reqPath.startsWith('/realtime')
  ) {
    return next();
  }

  const sourceClientId =
    typeof req.headers['x-realtime-client-id'] === 'string'
      ? req.headers['x-realtime-client-id'].trim().slice(0, 80)
      : '';

  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const domains = resolveAffectedDomains(reqPath);
      broadcastRealtimeChange({ domains, sourceClientId });
    }
  });

  next();
}

export function registerRealtimeStreamRoute(app: Express, getPool: () => Pool) {
  ensureHeartbeatStarted();

  app.get('/api/realtime/stream', async (req: Request, res: Response) => {
    const rawUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const rawClientId = typeof req.query.clientId === 'string' ? req.query.clientId.trim().slice(0, 80) : '';

    if (!rawUserId || rawUserId.length > 120) {
      return res.status(401).json({ error: 'Sessão inválida para sincronização em tempo real.' });
    }

    try {
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT ID FROM USUARIOS WHERE ID = ? LIMIT 1',
        [rawUserId]
      );
      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(401).json({ error: 'Usuário não autorizado para sincronização em tempo real.' });
      }
    } catch {
      return res.status(503).json({ error: 'Serviço temporariamente indisponível.' });
    }

    // Enforce global and per-user caps (evict oldest connection for same user if over per-user cap)
    const userConnections = Array.from(clients.values())
      .filter((c) => c.userId === rawUserId)
      .sort((a, b) => a.connectedAt - b.connectedAt);

    if (userConnections.length >= MAX_CLIENTS_PER_USER) {
      const oldest = userConnections[0];
      try {
        oldest.res.end();
      } catch {}
      clients.delete(oldest.id);
    }

    if (clients.size >= MAX_TOTAL_CLIENTS) {
      return res.status(503).json({ error: 'Limite de conexões simultâneas atingido.' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const connId = `${rawUserId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const client: RealtimeClient = {
      id: connId,
      userId: rawUserId,
      clientId: rawClientId,
      res,
      connectedAt: Date.now()
    };
    clients.set(connId, client);

    res.write(`retry: 4000\nevent: connected\ndata: ${JSON.stringify({ seq: eventSeq, ts: Date.now() })}\n\n`);

    // Catch up missed events if client reconnected with Last-Event-ID
    const lastIdRaw = req.headers['last-event-id'] || req.query.lastEventId;
    const lastSeq = Number(lastIdRaw || 0);
    if (Number.isFinite(lastSeq) && lastSeq > 0 && lastSeq < eventSeq) {
      const missedDomains = new Set<RealtimeDomain>();
      for (const ev of recentEvents) {
        if (ev.seq > lastSeq && ev.sourceClientId !== rawClientId) {
          ev.domains.forEach((d) => missedDomains.add(d));
        }
      }
      if (missedDomains.size > 0) {
        const catchup: RealtimeChangeEvent = {
          seq: eventSeq,
          domains: Array.from(missedDomains),
          sourceClientId: '',
          ts: Date.now()
        };
        res.write(`id: ${eventSeq}\nevent: data-change\ndata: ${JSON.stringify(catchup)}\n\n`);
      }
    }

    const cleanup = () => {
      clients.delete(connId);
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
  });
}
