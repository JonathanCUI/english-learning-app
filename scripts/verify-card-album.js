const assert = require('assert');
const sets = require('../miniprogram/data/card-sets.js');
const { subpackages } = require('../miniprogram/app.json');
const { CARD_COST, loadEconomy } = require('../miniprogram/utils/economy.js');

module.exports = function verifyCardAlbum() {
  const path = require.resolve('../miniprogram/cards-journey/pages/album/index.js');
  const previous = { wx: global.wx, Page: global.Page, cached: require.cache[path] };
  const key = 'starlightEconomyV1';
  const storage = { [key]: { coins: CARD_COST - 1, cardIds: [] } };
  const routes = subpackages.filter(pkg => pkg.root.startsWith('cards-'))
    .map(pkg => pkg.root + '/' + pkg.pages[0]);
  const copy = value => value === undefined ? value : JSON.parse(JSON.stringify(value));
  const tap = id => ({ currentTarget: { dataset: { id } } });
  let config, redirect, toast, writes = 0;
  global.Page = definition => { config = definition; };
  global.wx = {
    getStorageSync: name => copy(storage[name]),
    setStorageSync(name, value) {
      if (name === key) writes++;
      storage[name] = copy(value);
    },
    showToast({ title }) { toast = title; },
    redirectTo(options) {
      assert.ok(!redirect, '切换系列时重复跳转');
      redirect = options;
    }
  };

  function load(route) {
    assert.ok(routes.includes(route), '未注册的卡册路由：' + route);
    const page = { ...config, route, data: copy(config.data) };
    page.setData = (changes, done) => { Object.assign(page.data, changes); if (done) done(); };
    page.onLoad();
    page.onShow();
    return page;
  }

  function verifyState(data, series) {
    const saved = loadEconomy();
    assert.strictEqual(data.coins, saved.coins);
    assert.strictEqual(data.total, series.cards.length);
    assert.strictEqual(data.count, series.cards.filter(card => saved.cardIds.includes(card.id)).length);
    assert.strictEqual(data.remaining, data.total - data.count);
    for (const card of data.cards) {
      assert.strictEqual(card.owned, saved.cardIds.includes(card.id));
      assert.strictEqual(card.src, '/cards-' + series.id + '/art/' + String(card.number).padStart(2, '0') + '.jpg');
    }
    for (const tab of data.tabs) {
      const set = sets.find(item => item.id === tab.id);
      assert.strictEqual(tab.count, set.cards.filter(card => saved.cardIds.includes(card.id)).length);
      assert.strictEqual(tab.total, set.cards.length);
    }
    assert.deepStrictEqual(data.odds.map(row => row.key), ['N', 'R', 'SR', 'SSR', 'UR']);
    for (const row of data.odds) {
      const left = series.cards.filter(card => card.rarity === row.key && !saved.cardIds.includes(card.id)).length;
      assert.strictEqual(row.left, left);
      assert.strictEqual(row.percent, data.remaining ? Number((100 * left / data.remaining).toFixed(1)) : 0);
    }
  }

  try {
    delete require.cache[path];
    require(path);
    assert.strictEqual(routes.length, 4);
    let page = load('cards-journey/pages/album/index');
    page.askDraw();
    page.confirmDraw();
    assert.strictEqual(page.data.coins, CARD_COST - 1);
    assert.strictEqual(writes, 0, '余额不足不能抽卡');
    page.closePanel();

    const total = sets.reduce((count, set) => count + set.cards.length, 0);
    const budget = (total + 1) * CARD_COST;
    storage[key].coins = budget;
    page.onShow();
    page.confirmDraw();
    page.askDraw();
    assert.strictEqual(page.data.panel, 'confirm');
    page.closePanel();
    page.confirmDraw();
    page.askDraw();
    page.onHide();
    page.onShow();
    page.confirmDraw();
    assert.strictEqual(page.data.panel, '');
    assert.strictEqual(writes, 0, '取消或离开确认框后，过期点击不得扣币');
    assert.strictEqual(page.data.coins, budget);

    page.askDraw();
    storage[key].coins = 0;
    page.confirmDraw();
    assert.ok(!page.data.busy && !page.data.panel);
    assert.strictEqual(page.data.coins, 0, '确认时要以最新余额为准');
    assert.strictEqual(writes, 0);
    storage[key].coins = budget;
    page.onShow();

    for (const [i, series] of sets.entries()) {
      const data = page.data;
      const next = sets[(i + 1) % sets.length].id;
      assert.strictEqual(data.id, series.id);
      assert.strictEqual(data.title, series.title);
      assert.strictEqual(data.cost, CARD_COST);
      assert.strictEqual(data.tabs.length, sets.length);
      assert.strictEqual(data.count, 0);
      assert.strictEqual(data.cards.length, series.cards.length);
      verifyState(data, series);
      const shown = [];
      for (let index = 0; index < data.ranges.length; index++) {
        page.changePage({ currentTarget: { dataset: { page: index } } });
        assert.ok(data.visibleCards.length <= 30);
        shown.push(...data.visibleCards.map(c => c.id));
      }
      assert.deepStrictEqual(shown, series.cards.map(c => c.id));
      toast = '';
      page.openCard(tap(series.cards[0].id));
      assert.ok(toast && !data.selected && !data.panel, '未获得的卡片不能翻开');
      page.switchSeries(tap(series.id));
      assert.ok(!redirect);
      page.filterCards({ currentTarget: { dataset: { filter: 'owned' } } });
      assert.ok(data.ownedOnly);
      assert.strictEqual(data.visibleCards.length, 0);
      for (let n = 1; n <= series.cards.length; n++) {
        page.askDraw();
        page.askDraw();
        assert.strictEqual(data.panel, 'confirm');
        page.switchSeries(tap(next));
        assert.ok(!redirect, '抽卡确认期间不能切换系列');
        const before = writes;
        page.confirmDraw();
        page.confirmDraw();
        assert.strictEqual(writes, before + 1, '连续点击只能抽一次');
        assert.strictEqual(data.coins, budget - writes * CARD_COST);
        assert.strictEqual(data.count, n);
        assert.ok(data.panel === 'card' && data.fresh && data.selected.owned && !data.busy);
        verifyState(data, series);
        const drawn = data.selected;
        if (n === 1) {
          const before = loadEconomy();
          page.onArtError(tap(drawn.id));
          assert.deepStrictEqual(data.missingArt, {});
          page.onArtError(tap(drawn.id));
          assert.strictEqual(data.missingArt[drawn.id], true);
          page.retryArt(tap(drawn.id));
          assert.deepStrictEqual(data.missingArt, {});
          assert.deepStrictEqual(loadEconomy(), before, '重试加载图片不应触发交易');
        }
        page.closePanel();
        page.openCard(tap(drawn.id));
        assert.ok(!data.fresh && !data.flipped && data.selected.id === drawn.id);
        page.flipCard();
        assert.ok(data.flipped && data.selected.word && data.selected.meaning && data.selected.story);
        page.flipCard();
        assert.strictEqual(data.flipped, false);
        page.closePanel();
      }
      assert.ok(!data.remaining && data.badge && data.badge === series.badge);
      const commits = writes;
      page.askDraw();
      page.confirmDraw();
      assert.strictEqual(writes, commits, '集齐后还有余额也不能再扣币');
      assert.ok(!data.panel && data.coins === budget - writes * CARD_COST);
      page.switchSeries(tap(next));
      redirect.fail();
      redirect = null;
      page.switchSeries(tap(next));
      page.switchSeries(tap(next));
      assert.strictEqual(redirect.url, '/cards-' + next + '/pages/album/index');
      page = load(redirect.url.slice(1));
      redirect = null;
    }
    assert.strictEqual(writes, total);
    assert.strictEqual(page.data.coins, CARD_COST);
    assert.ok(page.data.tabs.every(tab => tab.count === tab.total));
    verifyState(page.data, sets[0]);
    storage[key].cardIds = sets[0].cards.slice(0, sets[0].firstCount).map(c => c.id);
    page.onShow();
    assert.ok(page.data.firstComplete && page.data.remaining, '首册集齐的徽章应保留');
  } finally {
    if (previous.cached) require.cache[path] = previous.cached;
    else delete require.cache[path];
    if (previous.wx === undefined) delete global.wx;
    else global.wx = previous.wx;
    if (previous.Page === undefined) delete global.Page;
    else global.Page = previous.Page;
  }
  console.log('四套卡册路由、抽卡确认、余额、动态概率、翻卡和集齐徽章检查通过');
};
