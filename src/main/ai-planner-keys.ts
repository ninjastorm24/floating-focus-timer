import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  AI_PLANNER_LIMITS,
  DEFAULT_GEMINI_MODEL,
  type AiKeyActionResult,
  type AiKeyStatus,
  type AiKeyStorageMode,
  type SetAiApiKeyInput,
} from '../shared/ai-planner-types';

export const AI_KEY_FILENAME = 'gemini-api-key.enc';
export const AI_CONFIG_FILENAME = 'ai-planner-config.json';

const KEY_ENVELOPE_VERSION = 1;
const KEY_ENVELOPE_CIPHER = 'electron-safe-storage';
const CONFIG_VERSION = 1;
const PRINTABLE_ASCII_NO_SPACE = /^[\x21-\x7E]+$/;
const VALID_MODEL_ID = /^[a-z0-9][a-z0-9.-]{1,63}$/;

export interface SafeStorageAdapter {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

interface EncryptedKeyEnvelope {
  readonly version: number;
  readonly cipher: string;
  readonly data: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function redactSecrets(text: string, secrets: readonly string[] = []): string {
  let sanitized = text;
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (!trimmed) continue;
    sanitized = sanitized.split(trimmed).join('[REDACTED]');
    const encoded = encodeURIComponent(trimmed);
    if (encoded !== trimmed) {
      sanitized = sanitized.split(encoded).join('[REDACTED]');
    }
  }
  sanitized = sanitized.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED]');
  sanitized = sanitized.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  sanitized = sanitized.replace(/(x-goog-api-key\s*[:=]\s*)([^\s,;'"`]+)/gi, '$1[REDACTED]');
  return sanitized;
}

export function parseSetAiApiKeyInput(
  raw: unknown,
): { ok: true; value: Required<SetAiApiKeyInput> } | { ok: false; message: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, message: 'API key payload must be an object.' };
  }
  const keys = Object.keys(raw);
  if (keys.length === 0 || keys.length > 2 || !keys.every((k) => k === 'apiKey' || k === 'sessionOnly')) {
    return { ok: false, message: 'API key payload contains invalid fields.' };
  }
  if (typeof raw.apiKey !== 'string') {
    return { ok: false, message: 'Enter a Gemini API key.' };
  }
  if (raw.sessionOnly !== undefined && typeof raw.sessionOnly !== 'boolean') {
    return { ok: false, message: 'Invalid storage option for API key.' };
  }
  const trimmed = raw.apiKey.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Enter a Gemini API key.' };
  }
  if (trimmed.length > AI_PLANNER_LIMITS.maxApiKeyChars) {
    return { ok: false, message: 'Gemini API key exceeds the maximum supported length.' };
  }
  if (!PRINTABLE_ASCII_NO_SPACE.test(trimmed)) {
    return { ok: false, message: 'Gemini API key contains unsupported whitespace or control characters.' };
  }
  return {
    ok: true,
    value: {
      apiKey: trimmed,
      sessionOnly: raw.sessionOnly === true,
    },
  };
}

function parseEncryptedEnvelope(rawContent: string): Buffer | null {
  try {
    const parsed: unknown = JSON.parse(rawContent);
    if (!isPlainRecord(parsed)) return null;
    if (
      parsed.version !== KEY_ENVELOPE_VERSION ||
      parsed.cipher !== KEY_ENVELOPE_CIPHER ||
      typeof parsed.data !== 'string' ||
      parsed.data.length === 0
    ) {
      return null;
    }
    const buffer = Buffer.from(parsed.data, 'base64');
    if (buffer.length === 0) return null;
    return buffer;
  } catch {
    return null;
  }
}

export function isValidGeminiModelId(value: unknown): value is string {
  return typeof value === 'string' && VALID_MODEL_ID.test(value.trim());
}

export interface AiKeyStoreOptions {
  readonly model?: string;
  readonly configPath?: string;
  readonly onForget?: () => void;
}

export class AiKeyStore {
  private model: string;
  private readonly configPath: string;
  private onForget?: () => void;
  private cachedKey: string | null = null;
  private mode: AiKeyStorageMode = 'none';

  constructor(
    private readonly filePath: string,
    private readonly storage: SafeStorageAdapter,
    options: AiKeyStoreOptions = {},
  ) {
    this.configPath = options.configPath ?? join(dirname(filePath), AI_CONFIG_FILENAME);
    this.model = this.loadPersistedModel() ?? options.model ?? DEFAULT_GEMINI_MODEL;
    this.onForget = options.onForget;
  }

  private loadPersistedModel(): string | null {
    if (!existsSync(this.configPath)) return null;
    try {
      const raw = readFileSync(this.configPath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (isPlainRecord(parsed) && parsed.version === CONFIG_VERSION && isValidGeminiModelId(parsed.model)) {
        return parsed.model.trim();
      }
    } catch {
      // Fall back cleanly to default model
    }
    return null;
  }

  private writeModelAtomically(model: string): void {
    const dir = dirname(this.configPath);
    mkdirSync(dir, { recursive: true });
    const tempPath = `${this.configPath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      writeFileSync(
        tempPath,
        JSON.stringify({ version: CONFIG_VERSION, model }),
        { encoding: 'utf8', mode: 0o600 },
      );
      renameSync(tempPath, this.configPath);
    } catch (error) {
      try {
        rmSync(tempPath, { force: true });
      } catch {
        // Best-effort cleanup
      }
      throw error;
    }
  }

  getModel(): string {
    return this.model;
  }

  setModel(rawModel: unknown): AiKeyActionResult {
    if (!isValidGeminiModelId(rawModel)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Choose a valid Gemini model identifier.',
        },
      };
    }
    const normalized = rawModel.trim();
    try {
      this.writeModelAtomically(normalized);
    } catch {
      return {
        ok: false,
        error: {
          code: 'STORAGE_FAILED',
          message: 'Could not save the selected Gemini model.',
        },
      };
    }
    this.model = normalized;
    return {
      ok: true,
      status: this.getStatus(),
    };
  }

  setOnForget(handler: (() => void) | undefined): void {
    this.onForget = handler;
  }

  private isEncryptionAvailable(): boolean {
    try {
      return this.storage.isEncryptionAvailable() === true;
    } catch {
      return false;
    }
  }

  private tryLoadPersistedKey(encryptionAvailable: boolean): string | null {
    if (!encryptionAvailable || !existsSync(this.filePath)) {
      return null;
    }
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const encrypted = parseEncryptedEnvelope(raw);
      if (!encrypted) return null;
      const decrypted = this.storage.decryptString(encrypted).trim();
      if (
        decrypted.length === 0 ||
        decrypted.length > AI_PLANNER_LIMITS.maxApiKeyChars ||
        !PRINTABLE_ASCII_NO_SPACE.test(decrypted)
      ) {
        return null;
      }
      this.cachedKey = decrypted;
      this.mode = 'encrypted';
      return decrypted;
    } catch {
      return null;
    }
  }

  private writeEncryptedAtomically(apiKey: string): void {
    const encrypted = this.storage.encryptString(apiKey);
    const envelope: EncryptedKeyEnvelope = {
      version: KEY_ENVELOPE_VERSION,
      cipher: KEY_ENVELOPE_CIPHER,
      data: encrypted.toString('base64'),
    };
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      writeFileSync(tempPath, JSON.stringify(envelope), { encoding: 'utf8', mode: 0o600 });
      renameSync(tempPath, this.filePath);
    } catch (error) {
      try {
        rmSync(tempPath, { force: true });
      } catch {
        // Best-effort cleanup of temp file
      }
      throw error;
    }
  }

  private removePersistedFile(): void {
    if (!existsSync(this.filePath)) return;
    rmSync(this.filePath, { force: false });
  }

  getStatus(): AiKeyStatus {
    const encryptionAvailable = this.isEncryptionAvailable();
    if (this.cachedKey !== null) {
      return {
        configured: true,
        storageMode: this.mode,
        encryptionAvailable,
        model: this.model,
      };
    }
    const loaded = this.tryLoadPersistedKey(encryptionAvailable);
    return {
      configured: loaded !== null,
      storageMode: loaded !== null ? 'encrypted' : 'none',
      encryptionAvailable,
      model: this.model,
    };
  }

  getKey(): string | null {
    if (this.cachedKey !== null) {
      return this.cachedKey;
    }
    return this.tryLoadPersistedKey(this.isEncryptionAvailable());
  }

  setKey(rawInput: unknown): AiKeyActionResult {
    const parsed = parseSetAiApiKeyInput(rawInput);
    if (!parsed.ok) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: parsed.message,
        },
      };
    }

    const { apiKey, sessionOnly } = parsed.value;
    const encryptionAvailable = this.isEncryptionAvailable();

    if (sessionOnly) {
      try {
        this.removePersistedFile();
      } catch {
        return {
          ok: false,
          error: {
            code: 'STORAGE_FAILED',
            message: 'Could not clear the previously saved Gemini API key.',
          },
        };
      }
      this.cachedKey = apiKey;
      this.mode = 'session';
      return {
        ok: true,
        status: {
          configured: true,
          storageMode: 'session',
          encryptionAvailable,
          model: this.model,
        },
      };
    }

    if (!encryptionAvailable) {
      return {
        ok: false,
        error: {
          code: 'ENCRYPTION_UNAVAILABLE',
          message:
            process.platform === 'darwin'
              ? 'macOS Keychain encryption is unavailable. Use session-only mode to keep the key in memory for this session only.'
              : 'Windows credential encryption is unavailable. Use session-only mode to keep the key in memory for this session only.',
        },
      };
    }

    try {
      this.writeEncryptedAtomically(apiKey);
    } catch {
      return {
        ok: false,
        error: {
          code: 'STORAGE_FAILED',
          message: 'Could not save the Gemini API key to encrypted local storage.',
        },
      };
    }

    this.cachedKey = apiKey;
    this.mode = 'encrypted';
    return {
      ok: true,
      status: {
        configured: true,
        storageMode: 'encrypted',
        encryptionAvailable,
        model: this.model,
      },
    };
  }

  forgetKey(): AiKeyActionResult {
    this.cachedKey = null;
    this.mode = 'none';
    this.onForget?.();

    try {
      this.removePersistedFile();
    } catch {
      return {
        ok: false,
        error: {
          code: 'STORAGE_FAILED',
          message: 'Could not remove the saved Gemini API key from local storage.',
        },
      };
    }

    return {
      ok: true,
      status: {
        configured: false,
        storageMode: 'none',
        encryptionAvailable: this.isEncryptionAvailable(),
        model: this.model,
      },
    };
  }

  resetModel(): void {
    this.model = DEFAULT_GEMINI_MODEL;
    if (existsSync(this.configPath)) {
      rmSync(this.configPath, { force: true });
    }
  }
}
