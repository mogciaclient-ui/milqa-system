import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, stat, symlink, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveOpenAIKey } from '../scripts/setup-ai.mjs';

test('OpenAI setup preserves other settings, removes duplicate keys and restricts file permissions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'milqa-key-test-'));
  try {
    const path = join(dir, '.env.local');
    await writeFile(path, '# settings\r\nMILQA_APP_ORIGIN="https://example.invalid"\r\nOPENAI_API_KEY="old"\r\nexport OPENAI_API_KEY=duplicate\r\n');
    const key = 'sk-test_' + 'x'.repeat(30);
    await saveOpenAIKey(key, path);
    assert.equal(await readFile(path, 'utf8'), `# settings\r\nMILQA_APP_ORIGIN="https://example.invalid"\r\nOPENAI_API_KEY="${key}"\r\n`);
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    const before = await readFile(path, 'utf8');
    await assert.rejects(saveOpenAIKey('invalid\nOTHER=1', path));
    assert.equal(await readFile(path, 'utf8'), before);
    const link = join(dir, 'link'); await symlink(path, link);
    await assert.rejects(saveOpenAIKey(key, link));
    assert.equal((await readdir(dir)).some(name => name.includes('.setup-')), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
