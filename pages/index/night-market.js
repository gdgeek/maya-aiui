import { gameData } from './game-data.generated.js';
import { endlessFlight } from './endless-flight.js';
import { campaignCap, campaignCart, campaignCloth, campaignDough, campaignGrill, campaignLantern, setupFactories } from './night-market-setup.js';
import { campaignBag, campaignRice, campaignBowls, campaignPan, campaignRain, campaignStraw, kitchenFactories } from './night-market-kitchen.js';
import { campaignSwat } from './campaign-swat.js';
import { campaignBridge, campaignBubble, campaignCandles, campaignCarton, campaignQueue, campaignReceipt, closingFactories } from './night-market-closing.js';

const factories = { ...setupFactories, ...kitchenFactories, ...closingFactories };
const source = gameData['week-two'];
if (!source || source.schemaVersion !== 1 || source.games?.length !== 19) {
  throw new TypeError('week-two.json: 第二周必须配置 19 个小官卡');
}
if (new Set(source.games.map(game => game.id)).size !== 19 ||
    new Set(source.games.map(game => game.type)).size !== 19) {
  throw new TypeError('week-two.json: 第二周小官卡 ID 和玩法均须各不相同');
}

export const weekTwoGames = source.games.map(spec => {
  if (!Object.hasOwn(factories, spec.type)) throw new TypeError(`week-two.json: 未实现玩法 ${spec.type}`);
  return factories[spec.type](spec);
});

if (source.finale?.id !== endlessFlight.id) throw new TypeError('week-two.json: 第二周末关配置不匹配');
export const weekTwo = {
  id: source.id, title: source.title, theme: source.theme, status: source.status,
  ordinaryCount: weekTwoGames.length, finale: source.finale, games: weekTwoGames,
};
const chapter = { id: weekTwo.id, title: weekTwo.title, motion: 'hop' };
// The live campaign route uses these themed variants. Keep the original
// factories available for older previews and the original game catalog.
const campaignVersions = new Map([
  ['w2-shim', campaignBridge], ['w2-mosquito', campaignSwat],
  ['w2-lantern', campaignLantern], ['w2-queue', campaignQueue],
  ['w2-cart', campaignCart], ['w2-bubble', campaignBubble],
  ['w2-cloth', campaignCloth], ['w2-grill', campaignGrill], ['w2-dough', campaignDough], ['w2-bag', campaignBag], ['w2-receipt', campaignReceipt], ['w2-label', campaignCandles],
  ['w2-cap', campaignCap], ['w2-rice', campaignRice], ['w2-bowls', campaignBowls], ['w2-pan', campaignPan], ['w2-straw', campaignStraw],
  ['w2-rain', campaignRain], ['w2-carton', campaignCarton],
]);
export const weekTwoStages = [
  ...weekTwoGames.map((game, index) => ({
    chapter, game: campaignVersions.get(game.id)?.(source.games[index]) ?? game,
    tier: 0, duration: game.duration,
  })),
  { chapter: { id: 'endless', title: '无限挑战', motion: 'dash' }, game: endlessFlight,
    tier: source.finale.tier, duration: source.finale.duration },
];
