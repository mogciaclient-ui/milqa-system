import { randomUUID } from 'node:crypto';
import { lstat, readFile, open, rename, chmod, unlink } from 'node:fs/promises';
import { emitKeypressEvents } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const envPath = fileURLToPath(new URL('../.env.local', import.meta.url));

export async function saveOpenAIKey(key, path = envPath) {
  if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(key)) throw Error('OpenAIのAPIキーの形式を確認してください。');
  let previous = '';
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink()) throw Error('通常の .env.local ファイルにのみ保存できます。');
    previous = await readFile(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const newline = previous.includes('\r\n') ? '\r\n' : '\n';
  const lines = previous.split(/\r?\n/);
  let replaced = false;
  const result = lines.flatMap(line => {
    if (!/^\s*(?:export\s+)?OPENAI_API_KEY\s*=/.test(line)) return [line];
    if (replaced) return [];
    replaced = true;
    return [`OPENAI_API_KEY="${key}"`];
  });
  if (!replaced) {
    while (result.at(-1) === '') result.pop();
    if (result.length) result.push('');
    result.push('# OpenAI（サーバー専用）', `OPENAI_API_KEY="${key}"`, '');
  }
  const temporary = `${path}.setup-${randomUUID()}`;
  try {
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(result.join(newline)); await file.sync(); }
    finally { await file.close(); }
    await rename(temporary, path);
    await chmod(path, 0o600);
  } finally { await unlink(temporary).catch(() => {}); }
}

function hiddenKey() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('キーを非表示で入力するため、ターミナルで npm run setup:ai を実行してください。');
  return new Promise((resolve, reject) => {
    let value = '';
    const previousRaw = process.stdin.isRaw;
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    function finish(error) {
      process.stdin.removeListener('keypress', onKey);
      process.stdin.setRawMode(previousRaw);
      process.stdin.pause();
      process.stdout.write('\n');
      error ? reject(error) : resolve(value.trim());
      value = '';
    }
    function onKey(text, key = {}) {
      if (key.ctrl && key.name === 'c') return finish(Error('キャンセルしました。設定は変更していません。'));
      if (key.name === 'return' || key.name === 'enter') return finish();
      if (key.name === 'backspace') { value = value.slice(0, -1); return; }
      if (text && !key.ctrl && !key.meta && !/[\x00-\x20\x7f]/.test(text)) value += text;
    }
    process.stdin.on('keypress', onKey);
    process.stdout.write('OpenAI APIキー（入力は表示されません）: ');
  });
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log('npm run setup:ai\nOpenAI APIキーを非表示で入力し、既存の設定を保って .env.local に保存します。\n外部APIへの送信・モデル選択・本番設定の変更は行いません。');
    return;
  }
  console.log('OpenAIのローカル設定\nAPIキー: https://platform.openai.com/api-keys\n空欄のままEnterでキャンセルできます。');
  const key = await hiddenKey();
  if (!key) { console.log('設定は変更していません。'); return; }
  await saveOpenAIKey(key);
  console.log('OPENAI_API_KEY を .env.local に保存しました。\n文書作成の有効化設定やモデルは変更していません。');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.code ? '設定を保存できませんでした。ファイルの権限を確認してください。' : error.message); process.exitCode = 1; });
}
