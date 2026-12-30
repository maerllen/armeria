import crypto from 'crypto';
import type { Router, Request, Response } from 'express';

interface WebAuthnRouteDeps {
  getPool: () => any;
  insertAuditLog: (
    moduleName: string,
    action: string,
    details: string,
    user: any,
    ip?: string
  ) => Promise<void>;
  hashPassword: (plain: string) => string;
  loadFormattedUserById: (pool: any, userId: string) => Promise<any | null>;
}

const EPHEMERAL_BIOMETRIC_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

interface StoredChallenge {
  challenge: string;
  type: 'register' | 'login';
  userId?: string;
  rpId: string;
  expiresAt: number;
}

const challengeStore = new Map<string, StoredChallenge>();

function purgeExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, item] of challengeStore.entries()) {
    if (item.expiresAt <= now) {
      challengeStore.delete(key);
    }
  }
}

function toBase64Url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const clean = String(input || '')
    .trim()
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padLen = (4 - (clean.length % 4)) % 4;
  return Buffer.from(clean + '='.repeat(padLen), 'base64');
}

function timingSafeStrEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function resolveRequestRpId(req: Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || 'efapp.com.br')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostNoPort = rawHost.replace(/:\d+$/, '');
  if (!hostNoPort) return 'efapp.com.br';
  return hostNoPort;
}

function isOriginValidForRpId(origin: string, expectedRpId: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    if (!isLocal && parsed.protocol !== 'https:') return false;
    return host === expectedRpId || host.endsWith(`.${expectedRpId}`);
  } catch {
    return false;
  }
}

export function issueBiometricEnrollToken(userId: string, masp: string): string {
  const exp = Date.now() + 15 * 60 * 1000; // 15 min
  const payload = toBase64Url(
    Buffer.from(JSON.stringify({ uid: String(userId), masp: String(masp || ''), exp }), 'utf8')
  );
  const sig = toBase64Url(
    crypto.createHmac('sha256', EPHEMERAL_BIOMETRIC_SECRET).update(payload).digest()
  );
  return `${payload}.${sig}`;
}

export function verifyBiometricEnrollToken(
  token: string,
  expectedUserId?: string
): { valid: boolean; userId?: string; masp?: string } {
  try {
    const raw = String(token || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 2) return { valid: false };
    const [payload, sig] = parts;
    const expectedSig = toBase64Url(
      crypto.createHmac('sha256', EPHEMERAL_BIOMETRIC_SECRET).update(payload).digest()
    );
    if (!timingSafeStrEqual(sig, expectedSig)) return { valid: false };
    const decoded = JSON.parse(fromBase64Url(payload).toString('utf8'));
    if (!decoded || typeof decoded.uid !== 'string' || typeof decoded.exp !== 'number') {
      return { valid: false };
    }
    if (decoded.exp < Date.now()) return { valid: false };
    if (expectedUserId && decoded.uid !== expectedUserId) return { valid: false };
    return { valid: true, userId: decoded.uid, masp: decoded.masp };
  } catch {
    return { valid: false };
  }
}

let webauthnSchemaReady = false;
async function ensureWebAuthnSchema(pool: any): Promise<void> {
  if (webauthnSchemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`USUARIOS_BIOMETRIA\` (
      \`ID\` VARCHAR(64) NOT NULL,
      \`USUARIO_ID\` VARCHAR(64) NOT NULL,
      \`MASP\` VARCHAR(32) NOT NULL,
      \`CREDENTIAL_ID\` VARCHAR(512) NOT NULL,
      \`PUBLIC_KEY_SPKI_B64\` TEXT NOT NULL,
      \`PUBLIC_KEY_ALG\` INT NOT NULL DEFAULT -7,
      \`SIGN_COUNT\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`DEVICE_LABEL\` VARCHAR(160) DEFAULT NULL,
      \`CRIADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`ULTIMO_USO_EM\` DATETIME DEFAULT NULL,
      PRIMARY KEY (\`ID\`),
      UNIQUE KEY \`uk_usuarios_biometria_cred\` (\`CREDENTIAL_ID\`(255)),
      KEY \`idx_usuarios_biometria_uid\` (\`USUARIO_ID\`),
      KEY \`idx_usuarios_biometria_masp\` (\`MASP\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  webauthnSchemaReady = true;
}

export function registerWebAuthnRoutes(apiRouter: Router, deps: WebAuthnRouteDeps): void {
  const { getPool, insertAuditLog, hashPassword, loadFormattedUserById } = deps;

  async function authenticateEnrollRequest(
    pool: any,
    body: any
  ): Promise<{ ok: boolean; user?: any; error?: string }> {
    const userId = String(body?.userId || '').trim();
    const enrollToken = String(body?.biometricEnrollToken || '').trim();
    const password = String(body?.password || '').trim();

    if (enrollToken) {
      const check = verifyBiometricEnrollToken(enrollToken, userId || undefined);
      if (check.valid && check.userId) {
        const user = await loadFormattedUserById(pool, check.userId);
        if (user && user.hasSystemAccess) {
          return { ok: true, user };
        }
      }
    }

    if (userId && password) {
      const [rows]: any = await pool.query(
        'SELECT ID_USUARIOS as id, MASP_USUARIOS as masp, SENHA_USUARIOS as password, TEM_ACESSO_SISTEMA_USUARIOS as hasAccess FROM USUARIOS WHERE ID_USUARIOS = ? LIMIT 1',
        [userId]
      );
      if (rows && rows.length > 0 && rows[0].hasAccess) {
        const dbPass = String(rows[0].password || '');
        const cleanMasp = String(rows[0].masp || '').replace(/\D/g, '');
        const hashed = hashPassword(password);
        const legacy = crypto.createHash('sha256').update(password).digest('hex');
        const matches =
          dbPass === hashed ||
          dbPass === legacy ||
          dbPass === password ||
          password === cleanMasp;
        if (matches) {
          const user = await loadFormattedUserById(pool, rows[0].id);
          if (user) return { ok: true, user };
        }
      }
    }

    return {
      ok: false,
      error: 'Sessão expirada para cadastro biométrico. Informe sua senha ou faça login novamente.'
    };
  }

  // 1. Gerar opções de cadastro biométrico (WebAuthn Platform Authenticator)
  apiRouter.post('/auth/webauthn/register-options', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureWebAuthnSchema(pool);
      purgeExpiredChallenges();

      const auth = await authenticateEnrollRequest(pool, req.body || {});
      if (!auth.ok || !auth.user) {
        return res.status(401).json({ success: false, error: auth.error });
      }

      const rpId = resolveRequestRpId(req);
      const challenge = toBase64Url(crypto.randomBytes(32));
      const challengeKey = `reg:${auth.user.id}:${challenge}`;
      challengeStore.set(challengeKey, {
        challenge,
        type: 'register',
        userId: auth.user.id,
        rpId,
        expiresAt: Date.now() + 2 * 60 * 1000
      });

      const [existingRows]: any = await pool.query(
        'SELECT CREDENTIAL_ID FROM USUARIOS_BIOMETRIA WHERE USUARIO_ID = ?',
        [auth.user.id]
      );

      return res.json({
        success: true,
        challengeKey,
        options: {
          challenge,
          rp: {
            name: 'ARMARIA — Aula Mobile',
            id: rpId
          },
          user: {
            id: toBase64Url(Buffer.from(String(auth.user.id), 'utf8')),
            name: String(auth.user.masp || auth.user.id),
            displayName: String(auth.user.name || 'Professor')
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 }
          ],
          timeout: 60000,
          attestation: 'none',
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'preferred',
            requireResidentKey: false,
            userVerification: 'required'
          },
          excludeCredentials: (existingRows || []).map((r: any) => ({
            type: 'public-key',
            id: String(r.CREDENTIAL_ID)
          }))
        }
      });
    } catch (err: any) {
      console.error('Erro em POST /auth/webauthn/register-options:', err);
      return res.status(500).json({ success: false, error: err.message || 'Erro ao iniciar cadastro biométrico.' });
    }
  });

  // 2. Verificar e salvar chave pública biométrica do dispositivo
  apiRouter.post('/auth/webauthn/register-verify', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureWebAuthnSchema(pool);
      purgeExpiredChallenges();

      const body = req.body || {};
      const auth = await authenticateEnrollRequest(pool, body);
      if (!auth.ok || !auth.user) {
        return res.status(401).json({ success: false, error: auth.error });
      }

      const challengeKey = String(body.challengeKey || '').trim();
      const stored = challengeStore.get(challengeKey);
      challengeStore.delete(challengeKey);
      if (!stored || stored.type !== 'register' || stored.userId !== auth.user.id || stored.expiresAt < Date.now()) {
        return res.status(400).json({ success: false, error: 'Desafio biométrico expirado. Tente novamente.' });
      }

      const credentialId = String(body.credentialId || '').trim();
      const clientDataJSONB64 = String(body.clientDataJSON || '').trim();
      const publicKeySpkiB64 = String(body.publicKeySpki || '').trim();
      const publicKeyAlg = Number(body.publicKeyAlgorithm ?? -7);
      const authenticatorDataB64 = String(body.authenticatorData || '').trim();
      const deviceLabel = String(body.deviceLabel || 'Celular / Biometria').trim().slice(0, 150);

      if (!credentialId || credentialId.length > 500 || !clientDataJSONB64 || !publicKeySpkiB64) {
        return res.status(400).json({
          success: false,
          error: 'Dados biométricos incompletos enviados pelo navegador.'
        });
      }

      // Validar clientDataJSON
      const clientDataRaw = fromBase64Url(clientDataJSONB64);
      const clientData = JSON.parse(clientDataRaw.toString('utf8'));
      if (clientData.type !== 'webauthn.create') {
        return res.status(400).json({ success: false, error: 'Tipo de credencial WebAuthn inválido.' });
      }
      if (!timingSafeStrEqual(String(clientData.challenge || ''), stored.challenge)) {
        return res.status(400).json({ success: false, error: 'Desafio WebAuthn divergente.' });
      }
      if (!isOriginValidForRpId(String(clientData.origin || ''), stored.rpId)) {
        return res.status(400).json({ success: false, error: 'Origem da requisição incompatível com o domínio.' });
      }

      // Validar authenticatorData se fornecido
      let signCount = 0;
      if (authenticatorDataB64) {
        const authData = fromBase64Url(authenticatorDataB64);
        if (authData.length >= 37) {
          const expectedRpHash = crypto.createHash('sha256').update(stored.rpId).digest();
          const actualRpHash = authData.subarray(0, 32);
          if (!crypto.timingSafeEqual(expectedRpHash, actualRpHash)) {
            return res.status(400).json({ success: false, error: 'Domínio da credencial biométrica divergente.' });
          }
          const flags = authData[32];
          if ((flags & 0x01) === 0) {
            return res.status(400).json({ success: false, error: 'Presença do usuário não confirmada na biometria.' });
          }
          signCount = authData.readUInt32BE(33);
        }
      }

      // Validar que a chave pública SPKI é válida para verificação futura
      const spkiDer = fromBase64Url(publicKeySpkiB64);
      try {
        crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
      } catch {
        return res.status(400).json({ success: false, error: 'Chave pública biométrica inválida.' });
      }

      const id = `bio-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      await pool.query(
        `INSERT INTO USUARIOS_BIOMETRIA
          (ID, USUARIO_ID, MASP, CREDENTIAL_ID, PUBLIC_KEY_SPKI_B64, PUBLIC_KEY_ALG, SIGN_COUNT, DEVICE_LABEL, CRIADO_EM)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
          PUBLIC_KEY_SPKI_B64 = VALUES(PUBLIC_KEY_SPKI_B64),
          PUBLIC_KEY_ALG = VALUES(PUBLIC_KEY_ALG),
          SIGN_COUNT = VALUES(SIGN_COUNT),
          DEVICE_LABEL = VALUES(DEVICE_LABEL)`,
        [
          id,
          auth.user.id,
          String(auth.user.masp || '').replace(/\D/g, ''),
          credentialId,
          spkiDer.toString('base64'),
          publicKeyAlg === -257 ? -257 : -7,
          signCount,
          deviceLabel
        ]
      );

      await insertAuditLog(
        'Login',
        'Cadastro Biometria',
        `Usuário ${auth.user.name} (MASP ${auth.user.masp}) vinculou autenticação biométrica no dispositivo (${deviceLabel}).`,
        auth.user,
        req.ip
      );

      return res.json({
        success: true,
        credentialId,
        masp: auth.user.masp,
        userName: auth.user.name
      });
    } catch (err: any) {
      console.error('Erro em POST /auth/webauthn/register-verify:', err);
      return res.status(500).json({ success: false, error: err.message || 'Erro ao salvar biometria.' });
    }
  });

  // 3. Gerar desafio de login biométrico
  apiRouter.post('/auth/webauthn/login-options', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureWebAuthnSchema(pool);
      purgeExpiredChallenges();

      const body = req.body || {};
      const cleanMasp = String(body.maspDigits || '').replace(/\D/g, '').trim();
      const hintCredentialId = String(body.credentialId || '').trim();

      let credRows: any[] = [];
      if (hintCredentialId) {
        const [rows]: any = await pool.query(
          'SELECT CREDENTIAL_ID FROM USUARIOS_BIOMETRIA WHERE CREDENTIAL_ID = ? LIMIT 5',
          [hintCredentialId]
        );
        credRows = rows || [];
      }
      if (credRows.length === 0 && cleanMasp) {
        const [rows]: any = await pool.query(
          'SELECT CREDENTIAL_ID FROM USUARIOS_BIOMETRIA WHERE MASP = ? ORDER BY ULTIMO_USO_EM DESC, CRIADO_EM DESC LIMIT 10',
          [cleanMasp]
        );
        credRows = rows || [];
      }

      if ((hintCredentialId || cleanMasp) && credRows.length === 0) {
        return res.json({
          success: true,
          hasBiometrics: false,
          options: null
        });
      }

      const rpId = resolveRequestRpId(req);
      const challenge = toBase64Url(crypto.randomBytes(32));
      const challengeKey = `log:${challenge}`;
      challengeStore.set(challengeKey, {
        challenge,
        type: 'login',
        rpId,
        expiresAt: Date.now() + 2 * 60 * 1000
      });

      return res.json({
        success: true,
        hasBiometrics: true,
        challengeKey,
        options: {
          challenge,
          rpId,
          timeout: 60000,
          userVerification: 'required',
          allowCredentials: credRows.map((r: any) => ({
            type: 'public-key',
            id: String(r.CREDENTIAL_ID)
          }))
        }
      });
    } catch (err: any) {
      console.error('Erro em POST /auth/webauthn/login-options:', err);
      return res.status(500).json({ success: false, error: err.message || 'Erro ao iniciar login biométrico.' });
    }
  });

  // 4. Validar assinatura biométrica (WebAuthn assertion) e autenticar usuário
  apiRouter.post('/auth/webauthn/login-verify', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureWebAuthnSchema(pool);
      purgeExpiredChallenges();

      const body = req.body || {};
      const challengeKey = String(body.challengeKey || '').trim();
      const stored = challengeStore.get(challengeKey);
      challengeStore.delete(challengeKey);

      if (!stored || stored.type !== 'login' || stored.expiresAt < Date.now()) {
        return res.status(400).json({ success: false, error: 'Desafio biométrico expirado. Tente novamente.' });
      }

      const credentialId = String(body.credentialId || '').trim();
      const clientDataJSONB64 = String(body.clientDataJSON || '').trim();
      const authenticatorDataB64 = String(body.authenticatorData || '').trim();
      const signatureB64 = String(body.signature || '').trim();

      if (!credentialId || !clientDataJSONB64 || !authenticatorDataB64 || !signatureB64) {
        return res.status(400).json({ success: false, error: 'Assinatura biométrica incompleta.' });
      }

      const [credRows]: any = await pool.query(
        'SELECT * FROM USUARIOS_BIOMETRIA WHERE CREDENTIAL_ID = ? LIMIT 1',
        [credentialId]
      );
      if (!credRows || credRows.length === 0) {
        return res.status(401).json({
          success: false,
          error: 'Biometria não reconhecida neste servidor. Faça login com MASP e senha para reativar.'
        });
      }
      const cred = credRows[0];

      // 1. Verificar clientDataJSON
      const clientDataRaw = fromBase64Url(clientDataJSONB64);
      const clientData = JSON.parse(clientDataRaw.toString('utf8'));
      if (clientData.type !== 'webauthn.get') {
        return res.status(401).json({ success: false, error: 'Tipo de autenticação biométrica inválido.' });
      }
      if (!timingSafeStrEqual(String(clientData.challenge || ''), stored.challenge)) {
        return res.status(401).json({ success: false, error: 'Desafio biométrico inválido.' });
      }
      if (!isOriginValidForRpId(String(clientData.origin || ''), stored.rpId)) {
        return res.status(401).json({ success: false, error: 'Origem da autenticação biométrica inválida.' });
      }

      // 2. Verificar authenticatorData
      const authDataBuf = fromBase64Url(authenticatorDataB64);
      if (authDataBuf.length < 37) {
        return res.status(401).json({ success: false, error: 'Dados do autenticador biométrico inválidos.' });
      }
      const expectedRpHash = crypto.createHash('sha256').update(stored.rpId).digest();
      const actualRpHash = authDataBuf.subarray(0, 32);
      if (!crypto.timingSafeEqual(expectedRpHash, actualRpHash)) {
        return res.status(401).json({ success: false, error: 'Domínio da biometria não confere.' });
      }
      const flags = authDataBuf[32];
      if ((flags & 0x01) === 0) {
        return res.status(401).json({ success: false, error: 'Verificação biométrica do usuário não confirmada.' });
      }
      const newSignCount = authDataBuf.readUInt32BE(33);
      const oldSignCount = Number(cred.SIGN_COUNT || 0);
      if (oldSignCount > 0 && newSignCount > 0 && newSignCount <= oldSignCount) {
        return res.status(401).json({
          success: false,
          error: 'Contador de segurança da credencial biométrica inconsistente. Entre com MASP e senha.'
        });
      }

      // 3. Verificar assinatura criptográfica com a chave pública SPKI armazenada
      const clientDataHash = crypto.createHash('sha256').update(clientDataRaw).digest();
      const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
      const signatureBuf = fromBase64Url(signatureB64);
      const spkiDer = Buffer.from(String(cred.PUBLIC_KEY_SPKI_B64), 'base64');
      const publicKey = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });

      const verifier = crypto.createVerify('SHA256');
      verifier.update(signedPayload);
      verifier.end();
      const isSignatureValid = verifier.verify(publicKey, signatureBuf);

      if (!isSignatureValid) {
        return res.status(401).json({ success: false, error: 'Assinatura biométrica rejeitada.' });
      }

      // 4. Carregar usuário e verificar permissão ativa
      const formattedUser = await loadFormattedUserById(pool, String(cred.USUARIO_ID));
      if (!formattedUser || !formattedUser.hasSystemAccess) {
        return res.status(403).json({
          success: false,
          error: 'Usuário sem permissão de acesso ao sistema.'
        });
      }
      if (!String(formattedUser.unitId || '').trim() && !String(formattedUser.departmentId || '').trim()) {
        return res.status(403).json({
          success: false,
          error: 'Usuário sem unidade, favor solicitar acesso junto a sua unidade.'
        });
      }

      await pool.query(
        'UPDATE USUARIOS_BIOMETRIA SET SIGN_COUNT = ?, ULTIMO_USO_EM = NOW() WHERE ID = ?',
        [Math.max(oldSignCount, newSignCount), cred.ID]
      );

      const biometricEnrollToken = issueBiometricEnrollToken(formattedUser.id, formattedUser.masp);

      await insertAuditLog(
        'Login',
        'Login Biometria',
        `Usuário ${formattedUser.name} (MASP ${formattedUser.masp}) efetuou login via Biometria (Aula Mobile).`,
        formattedUser,
        req.ip
      );

      return res.json({
        success: true,
        user: formattedUser,
        biometricEnrollToken
      });
    } catch (err: any) {
      console.error('Erro em POST /auth/webauthn/login-verify:', err);
      return res.status(500).json({ success: false, error: err.message || 'Erro ao autenticar com biometria.' });
    }
  });
}
