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
  const { schemaVersion, campaign } = data.catalog || {};
  requireValid(schemaVersion === 1, 'catalog.json: schemaVersion 必须为 1');

  const configured = new Set();
  const ids = new Set();
  const chapterGameIds = new Set();
  for (const [file, chapters] of Object.entries(data)) {
    if (file === 'catalog' || file === 'week-two') continue;
    requireValid(chapters && typeof chapters === 'object' && !Array.isArray(chapters), `${file}.json: 缺少章节对象`);
    for (const [name, chapter] of Object.entries(chapters)) {
      const label = `${file}.json · ${name}`;
      requireValid(!configured.has(name), `${label}: 重复的章节`);
      configured.add(name);
      requireValid(Array.isArray(chapter?.games) && Array.isArray(chapter.sprintOnly ?? []) && chapter.boss,
        `${label}: 需要 games、boss，sprintOnly 可以省略`);
      requireValid(chapter.games.length === (name === 'intro' ? 12 : 24),
        `${label}: 战役存档 V1 要求入门 12 关、其他章 24 关。`);
      const ordinary = [...chapter.games, ...(chapter.sprintOnly ?? [])];
      for (const entry of [...ordinary, chapter.boss]) {
        requireValid(typeof entry?.id === 'string' && /^[a-z][a-z0-9-]*$/.test(entry.id),
          `${label}: 关卡 ID 只能使用小写字母、数字和连字符，并以字母开头`);
        requireValid(!ids.has(entry.id), `${label}: 重复的关卡 ID ${entry.id}`);
        requireValid(['title', 'winLine', 'loseLine'].every(key => typeof entry[key] === 'string' && entry[key].trim()),
          `${label} · ${entry.id}: 缺少标题或结算文案`);
        ids.add(entry.id);
      }
      chapter.games.forEach(entry => chapterGameIds.add(entry.id));
    }
  }
  requireValid(Array.isArray(campaign) && campaign.length === 20
    && new Set(campaign.map(stage => stage?.id)).size === campaign.length,
    'catalog.json: 第一周需要 20 个不同的关卡');
  for (const stage of campaign) {
    const finale = stage?.id === 'endless-descent';
    const art = stage?.presentation;
    requireValid(Array.isArray(art?.guide?.steps) && art.guide.steps.length > 0 &&
      [art.action, art.prompt, art.tip, art.guide.goal, art.guide.result, ...art.guide.steps]
        .every(line => typeof line === 'string' && line.trim()),
      `catalog.json · ${stage?.id} 缺少战役图示说明`);
    requireValid((chapterGameIds.has(stage?.id) || (finale && stage === campaign.at(-1))) && [0, 1, 2].includes(stage.tier)
      && Number.isSafeInteger(stage.duration) && stage.duration > 0
      && (stage.instruction === undefined || (typeof stage.instruction === 'string' && stage.instruction.trim()))
      && (stage.openingLesson === undefined || (stage.id === 'lamp-blanket' && stage.openingLesson === 'two-tap')),
    `catalog.json · 战役关卡 ${stage?.id} 必须引用已有普通关（末关可为无限下落）并提供有效难度和时长`);
  }
  requireValid(campaign.at(-1)?.id === 'endless-descent' && campaign.at(-1).duration === 1000,
    'catalog.json: 第一周末关须为无限下落，使用 1000 毫秒的时钟单位');
  const weekly = data['week-two'];
  requireValid(weekly?.schemaVersion === 1 && weekly.id === 'week-02' &&
    weekly.status === 'campaign' && weekly.finale?.id === 'endless-flight' &&
    weekly.finale.tier === 0 && weekly.finale.duration === 1000 &&
    ['title', 'theme'].every(key => typeof weekly[key] === 'string' && weekly[key].trim()),
    'week-two.json: 第二周需提供主题及使用 1000 毫秒时钟的飞行末关');
  requireValid(Array.isArray(weekly.games) && weekly.games.length === 19,
    'week-two.json: 第二周恰好需要 19 个小官卡');
  const weeklyTypes = new Set();
  for (const game of weekly.games) {
    requireValid(typeof game?.id === 'string' && /^w2-[a-z0-9-]+$/.test(game.id) && !ids.has(game.id),
      `week-two.json: 无效或重复的关卡 ID ${game?.id}`);
    requireValid(typeof game.type === 'string' && game.type.trim() && !weeklyTypes.has(game.type),
      `week-two.json · ${game.id}: 19 关必须使用 19 个独立玩法`);
    requireValid(['title', 'action', 'prompt', 'tip', 'mechanic', 'winLine', 'loseLine'].every(key =>
      typeof game[key] === 'string' && game[key].trim()) &&
      Number.isInteger(game.duration) && game.duration >= 5000 && game.duration <= 8000 &&
      game.params && typeof game.params === 'object' && !Array.isArray(game.params),
      `week-two.json · ${game.id}: 缺少文案、参数或 5 至 8 秒的时长`);
    ids.add(game.id);
    weeklyTypes.add(game.type);
    const guide = game.guide;
    requireValid(Array.isArray(guide?.steps) && guide.steps.length > 0 &&
      [guide.goal, ...guide.steps, guide.result].every(line => typeof line === 'string' && line.trim()),
      `week-two.json · ${game.id}: 需要目标、逐次点击说明和通关结果`);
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
    const { chapters, campaignStages: baseStages } = await load('catalog.js');
    const { campaignStages } = await load('campaign-route.js');
    const { weekTwo, weekTwoGames } = await load('night-market.js');
    const { sprintTiers, sprintBlockSize } = await load('sprint.js');
    const { getSprintBlock, sprintDeck } = await load('sprint-course.js');
    requireValid(chapters.length === configured.size && chapters.every(chapter => configured.has(chapter.id)),
      'JSON 章节须与历史关卡目录一致');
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
    }
    const deckSize = sprintDeck.length;
    const bossCount = sprintTiers[0].bosses.length;
    requireValid(sprintTiers.every(({ ordinary, bosses }) => ordinary.length === deckSize && bosses.length === bossCount
      && ordinary.every((stage, index) => stage.game.id === sprintDeck[index].game.id)
      && bosses.every((stage, index) => stage.game.id === sprintTiers[0].bosses[index].game.id))
      && deckSize >= 3 * sprintBlockSize && bossCount > 0, '冲分各档须使用同一套战役关卡');
    const shared = new Set(campaignStages);
    const sampleBlocks = Math.ceil(deckSize * sprintTiers.length / sprintBlockSize);
    for (const seed of [0, 1, 42, 20261209, 0xffffffff]) {
      const drawn = new Set();
      for (let index = 0; index < sampleBlocks; index++) {
        const block = getSprintBlock(index, seed);
        requireValid(block.stages.every(stage => shared.has(stage)) && block.rounds.length === 12
          && new Set(block.rounds.map(game => game.id)).size === 12 && block.boss.campaignMotor,
          `冲分第 ${index + 1} 组须复用 11 个不同的战役小关及 1 个关底（种子 ${seed}）`);
        block.stages.forEach(stage => drawn.add(stage));
      }
      requireValid(drawn.size === shared.size, `冲分须覆盖全部战役关卡（种子 ${seed}）`);
    }
    requireValid(weekTwoGames.length === 19 && baseStages.length === 40 &&
      baseStages.at(-1).game.id === weekTwo.finale.id && baseStages.at(-1).game.endless &&
      baseStages.at(-1).duration === 1000,
      '第二周须包含 19 个独立小官卡和第 40 关无尽飞行');
    for (const game of weekTwoGames) {
      requireValid(['create', 'step', 'tap', 'timeout', 'draw'].every(key => typeof game[key] === 'function'),
        `第二周 · ${game.id}: 缺少可运行的玩法方法`);
      for (const sample of [0, 0.37, 0.999999]) {
        const state = game.create(() => sample, { duration: game.duration, tier: 0 });
        requireValid(state && typeof state === 'object' && game.prompt,
          `第二周 · ${game.id}: 初始状态或提示无效`);
      }
    }
    return {
      campaign: campaignStages.length,
      sprint: deckSize,
      bosses: bossCount,
      weekTwo: weekTwoGames.length,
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
  console.log(`关卡配置校验通过：战役 ${counts.campaign} 关，冲分题库 ${counts.sprint} 关，${counts.bosses} 个 Boss；第二周 ${counts.weekTwo} 个小官卡和无尽飞行。`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
