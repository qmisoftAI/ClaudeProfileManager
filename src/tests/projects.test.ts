import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CONNECTION_KEYS, localAddress, readConnection, withConnection } from '../model-connection';
import { listModels, memoryWarnings } from '../ollama';
import { protectedFolders, type Protected } from '../settings-create';
import { projectSettings } from '../settings-preview';
import sessionState from '../ui/session-state.js';
import { accountProblem, codeCandidates, openInCode, windowEnvironment } from '../vscode-open';
import { applyProject, planProject, projectConnection, projectInfo } from '../vscode-project';

const LOCAL = '.claude/settings.local.json', model = { address: 'http://127.0.0.1:11434', model: 'qwen3.5:9b', context: 65536 };
async function withProject(work: (project: string, guard: Protected) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(process.cwd(), '.test-project-'));
  try {
    const project = path.join(root, 'project'), home = path.join(root, 'home'), data = path.join(root, 'data');
    for (const folder of [project, path.join(home, '.claude'), data]) await mkdir(folder, { recursive: true });
    await work(project, protectedFolders(data, {}, home));
  } finally { await rm(root, { recursive: true, force: true }); }
}
const at = (project: string, file: string) => path.join(project, ...file.split('/'));
const read = (project: string, file: string) => readFile(at(project, file), 'utf8');

test('only addresses on this computer are accepted', () => {
  assert.equal(localAddress('localhost:11435'), 'http://127.0.0.1:11435'); assert.equal(localAddress('http://127.0.0.1/'), 'http://127.0.0.1:11434'); assert.equal(localAddress('http://[::1]:5'), 'http://[::1]:5');
  for (const value of ['http://192.168.0.2:11434', 'http://localhost.example.com', 'https://127.0.0.1', 'http://a@127.0.0.1', 'http://127.0.0.1/x', 'file:///x', '', null]) assert.equal(localAddress(value), null, String(value));
});
test('a local model is added to existing settings and taken out again without touching the rest', () => {
  const text = '{\r\n\t"permissions": { "allow": ["Bash(npm test)"] },\r\n\t"env": { "MY_VALUE": "1" }\r\n}\r\n';
  const added = withConnection(text, model)!, data = JSON.parse(added);
  assert.deepEqual(readConnection(data), { kind: 'local', address: model.address, model: model.model });
  assert.equal(data.env.MY_VALUE, '1'); assert.match(added, /\r\n\t"permissions"/); assert.equal(withConnection(added, model), null);
  assert.deepEqual(JSON.parse(withConnection(added, null)!), JSON.parse(text)); assert.equal(withConnection(text, null), null);
  for (const key of CONNECTION_KEYS) assert.ok(Object.hasOwn(data.env, key), key);
});
test('settings this app did not write are recognised, and the preview hides their values', () => {
  assert.equal(readConnection({ env: { ANTHROPIC_BASE_URL: 'https://gateway.example.com' } }).kind, 'custom');
  assert.equal(readConnection({ env: { ANTHROPIC_MODEL: 'opus' } }).kind, 'custom'); assert.equal(readConnection({ env: { OTHER: '1' } }).kind, 'claude');
  const fields = JSON.stringify(projectSettings({ env: { ANTHROPIC_BASE_URL: 'https://gateway.example.com', ANTHROPIC_AUTH_TOKEN: 'secret' } }).fields);
  assert.match(fields, /Own connection/); assert.doesNotMatch(fields, /gateway|secret/);
});
test('setup writes standard files only, switches to a local model and back', () => withProject(async (project, guard) => {
  let plan = await planProject(project, guard, model);
  assert.deepEqual(await readdir(project), [], 'planning writes nothing');
  // Required files are written even if the interface leaves them out; the ignore file always comes with the personal one.
  assert.deepEqual(await applyProject(plan, [], guard), { written: ['.claude/.gitignore', LOCAL], failed: [] });
  assert.equal((await projectConnection(project)).kind, 'local');
  plan = await planProject(project, guard, null);
  assert.deepEqual(plan.items.map(item => [item.file, item.action]), [['.claude/settings.json', 'new'], [LOCAL, 'change'], ['.vscode/extensions.json', 'new']]);
  await applyProject(plan, plan.items.map(item => item.file), guard);
  assert.equal((await projectConnection(project)).kind, 'claude'); assert.doesNotMatch(await read(project, LOCAL), /ANTHROPIC|ollama/);
  assert.deepEqual(JSON.parse(await read(project, '.vscode/extensions.json')), { recommendations: ['anthropic.claude-code'] });
  assert.deepEqual((await planProject(project, guard, null)).items, []);
  assert.deepEqual((await readdir(project)).sort(), ['.claude', '.vscode']); assert.deepEqual((await readdir(at(project, '.claude'))).sort(), ['.gitignore', 'settings.json', 'settings.local.json']);
}));
test('private values of an existing file are not shown, and a later change is not overwritten', () => withProject(async (project, guard) => {
  await mkdir(at(project, '.claude')); await writeFile(at(project, LOCAL), '{"env":{"MY_KEY":"private-value"}}');
  const plan = await planProject(project, guard, model); assert.doesNotMatch(JSON.stringify(plan.items), /private-value/);
  await writeFile(at(project, LOCAL), '{"env":{"MY_KEY":"changed"}}');
  assert.ok((await applyProject(plan, [], guard)).failed.includes(LOCAL)); assert.match(await read(project, LOCAL), /"changed"/);
}));
test('own connection settings and unreadable files are left alone', () => withProject(async (project, guard) => {
  await mkdir(at(project, '.claude'));
  for (const text of ['{"env":{"ANTHROPIC_BASE_URL":"https://gateway.example.com"}}', '{ // comment\n}']) {
    await writeFile(at(project, LOCAL), text); await assert.rejects(planProject(project, guard, model), /Nothing was changed/);
    const plan = await planProject(project, guard, null); assert.ok(!plan.items.some(item => item.file === LOCAL)); assert.ok(plan.notices.length); assert.equal(await read(project, LOCAL), text);
  }
}));
test('project info names rule files without their text', () => withProject(async project => {
  await mkdir(at(project, '.claude/rules'), { recursive: true }); await writeFile(at(project, 'CLAUDE.md'), 'private text'); await writeFile(at(project, '.claude/rules/a.md'), 'x');
  const info = await projectInfo(project); assert.deepEqual([info.instructions, info.ruleFiles, info.connection.kind], [['CLAUDE.md'], 1, 'claude']); assert.doesNotMatch(JSON.stringify(info), /private text/);
}));

async function withOllama(work: (address: string, asked: string[]) => Promise<void>): Promise<void> {
  const asked: string[] = [], chat = { capabilities: ['completion', 'tools'], model_info: { 'qwen.context_length': 262144, 'qwen.vision.context_length': 5 } };
  const shows: Record<string, unknown> = { 'good:9b': chat, 'busy:7b': chat, 'embed:latest': { capabilities: ['embedding'] }, 'plain:1b': { capabilities: ['completion'] }, 'small:1b': { ...chat, model_info: { 'x.context_length': 8192 } }, 'far:cloud': chat };
  const server = http.createServer((request, response) => {
    asked.push(`${request.method} ${request.url}`); let body = ''; request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      const data = request.url === '/api/tags' ? { models: [...Object.keys(shows).map(name => ({ name, size: 5e9, details: { parameter_size: '9B' } })), { name: '<b>odd</b>' }] }
        : request.url === '/api/ps' ? { models: [{ name: 'busy:7b', context_length: 131072 }] } : request.url === '/api/show' ? shows[JSON.parse(body).model] : null;
      response.writeHead(data ? 200 : 404); response.end(JSON.stringify(data));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await work(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked); } finally { server.closeAllConnections(); server.close(); }
}
test('listing models only reads metadata and marks what Claude Code cannot use', () => withOllama(async (address, asked) => {
  const list = await listModels(address, address), byName = Object.fromEntries(list.models.map(item => [item.name, item]));
  assert.deepEqual([...new Set(asked)].sort(), ['GET /api/ps', 'GET /api/tags', 'POST /api/show'], 'no call that loads a model');
  assert.equal(list.models.length, 6); assert.deepEqual(list.models.filter(item => !item.problem).map(item => item.name), ['busy:7b', 'good:9b']);
  assert.match(byName['far:cloud'].problem, /not on this computer/); assert.match(byName['plain:1b'].problem, /tools/); assert.match(byName['small:1b'].problem, /too small/);
  assert.equal(byName['good:9b'].context, 65536); assert.equal(byName['busy:7b'].context, 131072);
  assert.match(memoryWarnings(list, byName['good:9b'])[0], /busy:7b/); assert.match(memoryWarnings(list, byName['busy:7b'])[0], /loaded right now/);
}));
test('a model loaded in the usual Ollama is noticed when another one is chosen', () => withOllama(usual => withOllama(async address => {
  const list = await listModels(address, usual); assert.deepEqual(list.loaded.map(item => item.address), [address, usual]);
})));
test('a missing Ollama gives a clear message', async () => { await assert.rejects(listModels('http://127.0.0.1:1', 'http://127.0.0.1:1'), /No Ollama answered/); });

test('the account reaches only its own window', async () => {
  const env = { PATH: '/bin', ANTHROPIC_API_KEY: 'k', ELECTRON_RUN_AS_NODE: '1' };
  const added = windowEnvironment(env, '/data/a'); assert.equal(added.CLAUDE_CONFIG_DIR, '/data/a'); assert.equal(added.ANTHROPIC_API_KEY, ''); assert.equal(added.VSCODE_CLI, '1'); assert.ok(!('ELECTRON_RUN_AS_NODE' in added));
  // Empty, not missing: otherwise the window would inherit the account of the first one.
  const own = windowEnvironment(env, null); assert.equal(own.CLAUDE_CONFIG_DIR, ''); assert.equal(own.ANTHROPIC_API_KEY, 'k');
  const run = async (login: string | null, open: boolean) => {
    const starts: { args: string[]; login: string | undefined }[] = []; let up = open;
    await openInCode('/work/p', login, { find: async () => 'code', running: async () => up, wait: async () => undefined, start: async (_program, args, child) => { up = true; starts.push({ args, login: child.CLAUDE_CONFIG_DIR }); } }, env);
    return starts;
  };
  const project = { args: ['--new-window', '/work/p'], login: '/data/a' };
  assert.deepEqual(await run('/data/a', true), [project]); assert.deepEqual(await run('/data/a', false), [{ args: [], login: undefined }, project]);
  assert.deepEqual(await run(null, false), [{ ...project, login: '' }]);
});
test('a wrong, missing or unreadable sign-in is reported', () => {
  assert.equal(accountProblem({ signedIn: true, email: 'A@example.com' }, 'a@example.com'), ''); assert.equal(accountProblem({ signedIn: true, email: 'a@example.com' }, undefined), '');
  assert.match(accountProblem({ signedIn: true, email: 'b@example.com' }, 'a@example.com'), /expects a@example.com, but b@example.com/);
  assert.match(accountProblem({ signedIn: false, email: '' }, 'a@example.com'), /not signed in/); assert.match(accountProblem(null, 'a@example.com'), /could not be checked/); assert.match(accountProblem({ signedIn: true, email: '' }, 'a@example.com'), /did not say/);
});
test('VS Code is looked for as a program, never as a script on Windows', () => {
  const files = codeCandidates({ LOCALAPPDATA: 'C:\\L', ProgramFiles: 'C:\\P', Path: 'D:\\VS\\bin;\\\\server\\bin' }, 'win32');
  assert.deepEqual(files, ['C:\\L\\Programs\\Microsoft VS Code\\Code.exe', 'C:\\P\\Microsoft VS Code\\Code.exe', 'D:\\VS\\Code.exe']);
});
test('the project list keeps only folder and account', () => {
  const good = { folder: 'C:\\work', accountId: 'account:existing' };
  assert.deepEqual(sessionState.projectsFromStorage(JSON.stringify({ version: 1, projects: [{ ...good, email: 'x' }, good, { folder: '', accountId: 'account:existing' }, { folder: 'D:\\x', accountId: 'nobody' }] })), [good]);
  assert.deepEqual(sessionState.projectsFromStorage('broken'), []);
});
