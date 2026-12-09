import { cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'content/games');
const destination = path.join(root, 'pages/index/game-data.generated.js');
const args = process.argv.slice(2);
const checkOnly = args[0] === '--check';

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function validateSources(data) {
  const { schemaVersion, practice, sprint, campaign } = data.catalog || {};
  requireValid(schemaVersion === 1, 'catalog.json: schemaVersion 必须为 1');
  requireValid(Array.isArray(sprint?.opening) && sprint.opening.length === 11,
    'catalog.json: 冲分开场需要 11 个小关');
  for (const entry of sprint.opening) {
    requireValid(typeof entry?.id === 'string' && Number.isInteger(entry.duration) && entry.duration > 0,
      'catalog.json: 开场条目必须包含关卡 ID 和正整数时长');
  }
  requireValid(new Set(sprint.opening.map(game => game.id)).size === 11, 'catalog.json: 开场 ID 重复');
  const disabled = sprint.disabled ?? [];
  requireValid(Array.isArray(disabled) && disabled.every(id => typeof id === 'string') &&
    new Set(disabled).size === disabled.length, 'catalog.json: disabled 必须是无重复的 ID 数组');

  const configured = new Set();
  const ids = new Set();
  const ordinaryIds = new Set();
  const chapterGameIds = new Set();
  for (const [file, chapters] of Object.entries(data)) {
    if (file === 'catalog') continue;
    requireValid(chapters && typeof chapters === 'object' && !Array.isArray(chapters), `${file}.json: 缺少章节对象`);
    for (const [name, chapter] of Object.entries(chapters)) {
      const label = `${file}.json · ${name}`;
      requireValid(!configured.has(name), `${label}: 重复的章节`);
      configured.add(name);
      requireValid(Array.isArray(chapter?.games) && Array.isArray(chapter.sprintOnly ?? []) && chapter.boss,
        `${label}: 需要 games、boss，sprintOnly 可以省略`);
      requireValid(chapter.games.length === (name === 'intro' ? 12 : 24),
        `${label}: 战役存档 V1 要求入门 12 关、其他章 24 关。可用 sprintOnly 单独扩展冲分。`);
      const ordinary = [...chapter.games, ...(chapter.sprintOnly ?? [])];
      for (const entry of [...ordinary, chapter.boss]) {
        requireValid(typeof entry?.id === 'string' && /^[a-z][a-z0-9-]*$/.test(entry.id),
          `${label}: 关卡 ID 只能使用小写字母、数字和连字符，并以字母开头`);
        requireValid(!ids.has(entry.id), `${label}: 重复的关卡 ID ${entry.id}`);
        requireValid(['title', 'winLine', 'loseLine'].every(key => typeof entry[key] === 'string' && entry[key].trim()),
          `${label} · ${entry.id}: 缺少标题或结算文案`);
        ids.add(entry.id);
      }
      ordinary.forEach(entry => ordinaryIds.add(entry.id));
      chapter.games.forEach(entry => chapterGameIds.add(entry.id));
      const lesson = practice?.[name];
      const validTypes = list => Array.isArray(list) && list.length === 3 &&
        list.every(type => typeof type === 'string' && type.trim());
      requireValid(validTypes(lesson?.types) && (lesson.expert === undefined || validTypes(lesson.expert)),
        `catalog.json · ${name}: Boss 预习需要三个玩法名称`);
    }
  }
  requireValid(disabled.every(id => ordinaryIds.has(id)), 'catalog.json: 停用项须指向已有普通关');
  requireValid(Array.isArray(campaign) && campaign.length >= 1 && campaign.length <= 24
    && new Set(campaign.map(stage => stage?.id)).size === campaign.length,
    'catalog.json: 战役需要 1 至 24 个不同的关卡');
  for (const stage of campaign) {
    requireValid(chapterGameIds.has(stage?.id) && [0, 1, 2].includes(stage.tier)
      && Number.isSafeInteger(stage.duration) && stage.duration > 0
      && (stage.instruction === undefined || (typeof stage.instruction === 'string' && stage.instruction.trim()))
      && (stage.openingLesson === undefined || (stage.id === 'lamp-blanket' && stage.openingLesson === 'two-tap')),
    `catalog.json · 战役关卡 ${stage?.id} 必须引用已有普通关并提供有效难度和时长`);
  }
  return configured;
}

async function checkRuntime(moduleText, configured) {
  // Verify in isolation. A bad edit cannot overwrite the last valid runtime catalog.
  const sandbox = await mkdtemp(path.join(tmpdir(), 'maya-game-data-'));
  try {
    await cp(path.dirname(destination), sandbox, {
      recursive: true,
      filter: file => path.extname(file) !== '.ink' && path.basename(file) !== path.basename(destination),
    });
    await writeFile(path.join(sandbox, path.basename(destination)), moduleText);
    const load = name => import(pathToFileURL(path.join(sandbox, name)).href);
    const { chapters, campaignStages } = await load('catalog.js');
    const { sprintPool } = await load('sprint.js');
    const { sprintPracticeGames } = await load('sprint-lessons.js');
    const { getSprintBlock, sprintBlockProgress } = await load('sprint-course.js');
    requireValid(chapters.length === configured.size && chapters.every(chapter => configured.has(chapter.id)),
      'JSON 章节须与冲分目录一致');
    for (const chapter of chapters) {
      const games = [...chapter.games, ...(chapter.sprintOnly ?? []), chapter.boss];
      for (const game of games) {
        for (const tier of [0, 1, 2]) {
          try {
            const state = game.create(() => 0.37, { tier, difficulty: tier / 2, duration: 5000 });
            requireValid(state && typeof state === 'object' && (game.instruction?.(state) || game.prompt), '缺少有效初始状态或提示');
          } catch (error) {
            throw new Error(`${chapter.id} · ${game.id}（难度 ${tier}）: ${error.message}`, { cause: error });
          }
        }
      }
      for (const tier of [0, 1, 2]) sprintPracticeGames(chapter, tier, new Set(), () => 0.37);
    }
    const deckSize = chapters.flatMap(sprintPool).length;
    const sampleBlocks = 4 + Math.ceil(deckSize * 3 / 8);
    for (const seed of [0, 1, 42, 20261209, 0xffffffff]) {
      for (let index = 0; index < sampleBlocks; index++) {
        const block = getSprintBlock(index, seed);
        requireValid(block.rounds.length === 12 && new Set(block.rounds.map(game => game.id)).size === 12,
          `冲分第 ${index + 1} 大关的 11 个小关及 Boss 必须互不重复（种子 ${seed}）`);
      }
    }
    requireValid(sprintBlockProgress(sampleBlocks).maxSpeed, '冲分路线无法进入最高难度');
    return {
      campaign: campaignStages.length,
      sprint: deckSize,
      bosses: chapters.length,
    };
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
}

try {
  requireValid(args.length === 0 || (args.length === 1 && checkOnly), '用法: node scripts/build-game-data.mjs [--check]');
  const data = Object.create(null);
  const files = (await readdir(source)).filter(file => file.endsWith('.json')).sort();
  for (const file of files) {
    try {
      data[path.basename(file, '.json')] = JSON.parse(await readFile(path.join(source, file), 'utf8'));
    } catch (error) {
      throw new Error(`content/games/${file}: ${error.message}`, { cause: error });
    }
  }
  const configured = validateSources(data);
  const moduleText = '// Generated by scripts/build-game-data.mjs from content/games/*.json.\n' +
    '// Edit the JSON sources and rerun the script.\n' +
    `export const gameData = ${JSON.stringify(data, null, 2)};\n`;
  const counts = await checkRuntime(moduleText, configured);
  const current = await readFile(destination, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (current !== moduleText) {
    requireValid(!checkOnly, '运行时关卡目录未同步。请运行 node scripts/build-game-data.mjs');
    const staging = await mkdtemp(path.join(path.dirname(destination), '.game-data-'));
    try {
      const file = path.join(staging, path.basename(destination));
      await writeFile(file, moduleText);
      await rename(file, destination);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
  console.log(`关卡配置校验通过：战役 ${counts.campaign} 关，冲分题库 ${counts.sprint} 关，${counts.bosses} 个 Boss。`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
