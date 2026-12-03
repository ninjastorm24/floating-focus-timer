import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AI_KEY_FILENAME,
  AiKeyStore,
  parseSetAiApiKeyInput,
  redactSecrets,
  type SafeStorageAdapter,
} from '../src/main/ai-planner-keys';
import { DEFAULT_GEMINI_MODEL } from '../src/shared/ai-planner-types';

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-ai-keys-'));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function createFakeSafeStorage(options: {
  available?: boolean;
  failEncrypt?: boolean;
  failDecrypt?: boolean;
} = {}): SafeStorageAdapter {
  const prefix = Buffer.from('ENC-V1:', 'utf8');
  return {
    isEncryptionAvailable: () => options.available ?? true,
    encryptString(plainText: string): Buffer {
      if (options.failEncrypt) throw new Error('DPAPI encrypt error');
      const raw = Buffer.from(plainText, 'utf8');
      const xor = Buffer.from(raw.map((byte) => byte ^ 0x5a));
      return Buffer.concat([prefix, xor]);
    },
    decryptString(encrypted: Buffer): string {
      if (options.failDecrypt) throw new Error('DPAPI decrypt error');
      if (encrypted.subarray(0, prefix.length).compare(prefix) !== 0) {
        throw new Error('Corrupt ciphertext');
      }
      const xor = encrypted.subarray(prefix.length);
      return Buffer.from(xor.map((byte) => byte ^ 0x5a)).toString('utf8');
    },
  };
}

test('encrypted key lifecycle: missing, save, opaque on disk, relaunch, replace and forget with cancel hook', () => {
  withTempDir((dir) => {
    const keyPath = join(dir, AI_KEY_FILENAME);
    const storage = createFakeSafeStorage();
    let forgetCalls = 0;

    const store = new AiKeyStore(keyPath, storage, {
      onForget: () => {
        forgetCalls++;
      },
    });

    deepStrictEqual(store.getStatus(), {
      configured: false,
      storageMode: 'none',
      encryptionAvailable: true,
      model: DEFAULT_GEMINI_MODEL,
    });
    strictEqual(store.getKey(), null);

    const firstKey = 'AIzaSyFakeTestKey000000000000001';
    const saved = store.setKey({ apiKey: `  ${firstKey}  ` });
    strictEqual(saved.ok, true);
    if (saved.ok) {
      deepStrictEqual(saved.status, {
        configured: true,
        storageMode: 'encrypted',
        encryptionAvailable: true,
        model: DEFAULT_GEMINI_MODEL,
      });
      strictEqual(JSON.stringify(saved.status).includes(firstKey), false);
    }

    ok(existsSync(keyPath));
    const onDisk = readFileSync(keyPath, 'utf8');
    strictEqual(onDisk.includes(firstKey), false);
    strictEqual(store.getKey(), firstKey);

    // Relaunch with a brand-new AiKeyStore instance pointing at the same profile
    const relaunched = new AiKeyStore(keyPath, storage);
    deepStrictEqual(relaunched.getStatus(), {
      configured: true,
      storageMode: 'encrypted',
      encryptionAvailable: true,
      model: DEFAULT_GEMINI_MODEL,
    });
    strictEqual(relaunched.getKey(), firstKey);

    // Replace existing key
    const secondKey = 'AIzaSyFakeTestKey000000000000002';
    const replaced = relaunched.setKey({ apiKey: secondKey });
    strictEqual(replaced.ok, true);
    strictEqual(relaunched.getKey(), secondKey);

    const afterReplaceRelaunch = new AiKeyStore(keyPath, storage);
    strictEqual(afterReplaceRelaunch.getKey(), secondKey);

    // Forget clears memory, deletes file, and triggers onForget cancel hook
    afterReplaceRelaunch.setOnForget(() => {
      forgetCalls++;
    });
    const forgotten = afterReplaceRelaunch.forgetKey();
    strictEqual(forgotten.ok, true);
    strictEqual(forgetCalls, 1);
    strictEqual(existsSync(keyPath), false);
    strictEqual(afterReplaceRelaunch.getKey(), null);
    deepStrictEqual(afterReplaceRelaunch.getStatus(), {
      configured: false,
      storageMode: 'none',
      encryptionAvailable: true,
      model: DEFAULT_GEMINI_MODEL,
    });

    const afterForgetRelaunch = new AiKeyStore(keyPath, storage);
    strictEqual(afterForgetRelaunch.getKey(), null);
    strictEqual(afterForgetRelaunch.getStatus().configured, false);
  });
});

test('unavailable encryption refuses plaintext disk write and supports explicit session-only fallback', () => {
  withTempDir((dir) => {
    const keyPath = join(dir, AI_KEY_FILENAME);
    const unavailableStorage = createFakeSafeStorage({ available: false });
    const store = new AiKeyStore(keyPath, unavailableStorage);

    const secret = 'AIzaSySessionOnlyKey000000000001';
    const refused = store.setKey({ apiKey: secret });
    strictEqual(refused.ok, false);
    if (!refused.ok) {
      strictEqual(refused.error.code, 'ENCRYPTION_UNAVAILABLE');
      strictEqual(refused.error.message.includes(secret), false);
    }
    strictEqual(existsSync(keyPath), false);
    strictEqual(store.getKey(), null);

    // Explicit session-only fallback works in memory only
    const sessionSaved = store.setKey({ apiKey: secret, sessionOnly: true });
    strictEqual(sessionSaved.ok, true);
    if (sessionSaved.ok) {
      deepStrictEqual(sessionSaved.status, {
        configured: true,
        storageMode: 'session',
        encryptionAvailable: false,
        model: DEFAULT_GEMINI_MODEL,
      });
    }
    strictEqual(existsSync(keyPath), false);
    strictEqual(store.getKey(), secret);

    // Relaunch has no persisted key
    const relaunched = new AiKeyStore(keyPath, unavailableStorage);
    strictEqual(relaunched.getKey(), null);
    deepStrictEqual(relaunched.getStatus(), {
      configured: false,
      storageMode: 'none',
      encryptionAvailable: false,
      model: DEFAULT_GEMINI_MODEL,
    });

    // Switching from an encrypted key to session-only deletes the persisted file
    const encStorage = createFakeSafeStorage({ available: true });
    const encStore = new AiKeyStore(keyPath, encStorage);
    strictEqual(encStore.setKey({ apiKey: 'AIzaSyEncryptedKey00000000000001' }).ok, true);
    ok(existsSync(keyPath));
    const switched = encStore.setKey({ apiKey: secret, sessionOnly: true });
    strictEqual(switched.ok, true);
    strictEqual(existsSync(keyPath), false);
    strictEqual(encStore.getStatus().storageMode, 'session');
    strictEqual(encStore.getKey(), secret);
  });
});

test('corrupt or undecryptable key files fail closed and storage errors preserve existing state', () => {
  withTempDir((dir) => {
    const keyPath = join(dir, AI_KEY_FILENAME);
    writeFileSync(keyPath, '{not valid json', 'utf8');

    const storage = createFakeSafeStorage();
    const store = new AiKeyStore(keyPath, storage);
    strictEqual(store.getStatus().configured, false);
    strictEqual(store.getKey(), null);

    // Undecryptable envelope also fails closed without throwing
    writeFileSync(
      keyPath,
      JSON.stringify({ version: 1, cipher: 'electron-safe-storage', data: Buffer.from('wrong').toString('base64') }),
      'utf8',
    );
    strictEqual(store.getStatus().configured, false);
    strictEqual(store.getKey(), null);

    // Recovery via setKey succeeds
    const validKey = 'AIzaSyRecoveredKey00000000000001';
    strictEqual(store.setKey({ apiKey: validKey }).ok, true);
    strictEqual(store.getKey(), validKey);

    // Failed encryption during replace preserves previous valid key and leaks no secret
    const failingStorage = createFakeSafeStorage({ failEncrypt: true });
    const failingStore = new AiKeyStore(keyPath, failingStorage);
    strictEqual(failingStore.getKey(), validKey);
    const badAttempt = failingStore.setKey({ apiKey: 'AIzaSyShouldNotReplace0000000001' });
    strictEqual(badAttempt.ok, false);
    if (!badAttempt.ok) {
      strictEqual(badAttempt.error.code, 'STORAGE_FAILED');
      strictEqual(badAttempt.error.message.includes('AIzaSyShouldNotReplace'), false);
    }
    strictEqual(failingStore.getKey(), validKey);
  });
});

test('strictly validates API key inputs and redacts secrets from arbitrary text', () => {
  strictEqual(parseSetAiApiKeyInput(null).ok, false);
  strictEqual(parseSetAiApiKeyInput([]).ok, false);
  strictEqual(parseSetAiApiKeyInput({}).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: '' }).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: '   ' }).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: 'key with space' }).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: 'line1\r\nHeader: evil' }).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: 'x'.repeat(513) }).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: 'valid-key', extra: true }).ok, false);
  strictEqual(parseSetAiApiKeyInput({ apiKey: 'valid-key', sessionOnly: 'yes' }).ok, false);

  const valid = parseSetAiApiKeyInput({ apiKey: '  AIzaSyValidKey1234567890123456  ', sessionOnly: true });
  strictEqual(valid.ok, true);
  if (valid.ok) {
    deepStrictEqual(valid.value, {
      apiKey: 'AIzaSyValidKey1234567890123456',
      sessionOnly: true,
    });
  }

  const leaked =
    'Request failed for https://example.test?key=my-secret-val header x-goog-api-key: another-secret and AIzaSySecretToken123456789012345';
  const cleaned = redactSecrets(leaked, ['custom-secret']);
  strictEqual(cleaned.includes('my-secret-val'), false);
  strictEqual(cleaned.includes('another-secret'), false);
  strictEqual(cleaned.includes('AIzaSySecretToken'), false);
  strictEqual(redactSecrets('failed custom-secret here', ['custom-secret']), 'failed [REDACTED] here');
});

test('persists selected Gemini model across relaunch and rejects invalid model identifiers', () => {
  withTempDir((dir) => {
    const keyPath = join(dir, AI_KEY_FILENAME);
    const storage = createFakeSafeStorage();
    const store = new AiKeyStore(keyPath, storage);

    strictEqual(store.getModel(), DEFAULT_GEMINI_MODEL);
    strictEqual(store.setModel('../bad').ok, false);
    strictEqual(store.setModel('').ok, false);
    strictEqual(store.setModel(123).ok, false);

    const updated = store.setModel('gemini-3.8-flash');
    strictEqual(updated.ok, true);
    if (updated.ok) {
      strictEqual(updated.status.model, 'gemini-3.8-flash');
    }

    const relaunched = new AiKeyStore(keyPath, storage);
    strictEqual(relaunched.getModel(), 'gemini-3.8-flash');
    strictEqual(relaunched.getStatus().model, 'gemini-3.8-flash');
  });
});
