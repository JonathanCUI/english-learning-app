const assert = require('assert');
const { CARD_COST, drawCard, loadEconomy, saveEconomy } = require('../miniprogram/utils/economy.js');
const cardSets = require('../miniprogram/data/card-sets.js');
const shop = require('../miniprogram/data/shop.js');
const createPage = require('../miniprogram/pages/index/page-config.js');

module.exports = function verifyCardEconomy() {
  const previousWx = global.wx;
  const key = 'starlightEconomyV1';
  const storage = { starlightCoins: 99, purchasedShopItems: [shop[0].name] };
  const writes = [];
  const blocked = new Set();
  const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  global.wx = {
    getStorageSync: name => copy(storage[name]),
    setStorageSync(name, value) {
      if (blocked.has(name)) throw new Error('模拟存储空间不足');
      writes.push(name);
      storage[name] = copy(value);
    },
    showModal(options) { options.success({ confirm: true }); options.complete(); },
    showToast() {}
  };
  try {
    assert.strictEqual(CARD_COST, 100);
    const first = cardSets[0];
    const cards = cardSets.flatMap(series => series.cards);
    assert.strictEqual(cards.length, 300);
    assert.strictEqual(new Set(cards.map(card => card.id)).size, cards.length);
    assert.ok(cards.every(card => typeof card.id === 'string' && card.id));
    assert.deepStrictEqual(loadEconomy(), {
      coins: 99, purchasedItems: [shop[0].name], cardIds: [], perfectRecords: {}
    });
    assert.strictEqual(drawCard('invalid-id').status, 'invalid');
    assert.strictEqual(drawCard(first.id).status, 'insufficient');
    assert.strictEqual(writes.length, 0);

    // Existing V1 users already have purchases and records, but no cardIds.
    const record = 'grade1|上学期|unit1|quiz';
    const records = { [record]: { ms: 20000, total: 12 } };
    // Snapshot of the 1.1.9 entries, not just a count: every ID must still
    // point to the same hero, rarity, English word, gloss and story.
    const legacy = cardSets.flatMap(set => set.cards.slice(0, set.firstCount));
    const snapshot = legacy.map(c => [c.id, c.name, c.rarity, c.word, c.meaning, c.story]);
    assert.strictEqual(require('crypto').createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),
      'c42afb0152c3f8d325dce4cab5f83f3ca699c523b59191252a26d0fc8d59147a', '旧版卡片身份或内容变化');
    const previous = { coins: 4123, purchasedItems: [shop[0].name], perfectRecords: records,
      cardIds: legacy.map(c => c.id) };
    storage[key] = copy(previous);
    const upgraded = createPage();
    upgraded.setData = changes => Object.assign(upgraded.data, changes);
    upgraded.refreshShop('all');
    assert.strictEqual(upgraded.data.albumCount, 100);
    assert.strictEqual(upgraded.data.albumTotal, 300);
    assert.deepStrictEqual(loadEconomy(), previous);
    assert.strictEqual(writes.length, 0);
    const added = drawCard('marsh', () => 0.99999);
    assert.strictEqual(added.card.id, 'marsh-108');
    assert.deepStrictEqual(loadEconomy(), { ...previous, coins: 4023, cardIds: previous.cardIds.concat('marsh-108') });
    writes.length = 0;
    storage[key] = { coins: cards.length * CARD_COST, purchasedItems: [shop[0].name], perfectRecords: records };
    const original = loadEconomy();
    blocked.add(key);
    assert.deepStrictEqual(drawCard(first.id), { status: 'error', card: null, economy: original });
    assert.deepStrictEqual(loadEconomy(), original);
    assert.strictEqual(writes.length, 0, '主存档写入失败时不能覆盖兼容副本');
    blocked.clear();

    const earned = [];
    for (const series of cardSets) {
      const remaining = series.cards.slice();
      while (remaining.length) {
        // Exercise both ends and the middle of each shrinking pool.
        const roll = [0, 0.999999, 0.5][earned.length % 3];
        const [expected] = remaining.splice(Math.floor(roll * remaining.length), 1);
        const result = drawCard(series.id, () => roll);
        assert.strictEqual(result.status, 'ok');
        assert.strictEqual(result.card.id, expected.id);
        earned.push(expected.id);
        assert.deepStrictEqual(result.economy, {
          ...original, coins: original.coins - earned.length * CARD_COST, cardIds: earned
        });
        assert.deepStrictEqual(loadEconomy(), result.economy);
      }
      const count = writes.length;
      assert.strictEqual(drawCard(series.id).status, 'complete');
      assert.strictEqual(writes.length, count, '已集齐系列不能再扣币');
    }
    assert.strictEqual(writes.filter(name => name === key).length, cards.length, '每次抽卡应只提交一次');
    assert.strictEqual(storage.starlightCoins, 0);

    const page = createPage();
    page.setData = (changes, done) => { Object.assign(page.data, changes); if (done) done(); };
    page.addCoins(100);
    const purchase = { currentTarget: { dataset: { name: shop[1].name } } };
    page.purchaseShopItem(purchase);
    page.purchaseShopItem(purchase);
    page.data.view = 'quiz';
    page._timedRun = { mode: 'quiz', key: record, total: 12, startedAt: 1000, endedAt: 11000 };
    page.settleRecord(12, 12);
    page.settleRecord(12, 12);
    assert.deepStrictEqual(loadEconomy(), {
      coins: 100 - shop[1].price + 50,
      purchasedItems: [shop[0].name, shop[1].name],
      perfectRecords: { [record]: { ms: 10000, total: 12 } },
      cardIds: earned
    });

    // A failed legacy write must not turn a committed draw into a retry.
    delete storage[key];
    saveEconomy(100, [shop[0].name]);
    blocked.add('starlightCoins');
    const warn = console.warn;
    try {
      console.warn = () => {};
      assert.strictEqual(drawCard(first.id, () => 0).status, 'ok');
    } finally {
      console.warn = warn;
    }
    assert.strictEqual(storage.starlightCoins, 100);
    assert.strictEqual(loadEconomy().coins, 0);
    assert.deepStrictEqual(loadEconomy().cardIds, [first.cards[0].id]);
    assert.strictEqual(drawCard(first.id).status, 'insufficient');
  } finally {
    if (previousWx === undefined) delete global.wx;
    else global.wx = previousWx;
  }
  console.log('1.1.9 旧卡兼容、300 张不重复、原子扣币、失败保护及收藏和纪录恢复检查通过');
};
