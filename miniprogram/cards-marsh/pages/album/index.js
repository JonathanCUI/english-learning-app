const sets = require('../../../data/card-sets.js');
const { loadEconomy, drawCard, CARD_COST } = require('../../../utils/economy.js');

const tiers = { N: '普通', R: '稀有', SR: '史诗', SSR: '传说', UR: '神话' };

Page({
  data: {
    cost: CARD_COST, ownedOnly: false, panel: '', selected: null, flipped: false,
    fresh: false, busy: false, cards: [], tabs: [], remaining: 0, total: 0, count: 0
  },

  onLoad() {
    this.series = sets.find(item => this.route === 'cards-' + item.id + '/pages/album/index');
    const { id, title, subtitle, badge } = this.series;
    this.setData({ id, title, subtitle, badge });
  },

  onShow() {
    this.refresh();
  },

  onHide() {
    if (this.data.panel === 'confirm') this.closePanel();
  },

  refresh(economy = loadEconomy()) {
    const owned = new Set(economy.cardIds);
    const tabs = sets.map(set => ({
      id: set.id, title: set.title, total: set.cards.length,
      count: set.cards.filter(card => owned.has(card.id)).length
    }));
    const cards = this.series.cards.map(card => {
      const numberText = ('0' + card.number).slice(-2);
      return Object.assign({}, card, {
        numberText, owned: owned.has(card.id), tier: tiers[card.rarity],
        src: '/cards-' + this.series.id + '/art/' + numberText + '.jpg'
      });
    });
    const total = cards.length;
    const unseen = cards.filter(card => !card.owned);
    const remaining = unseen.length;
    const odds = Object.keys(tiers).map(key => {
      const left = unseen.filter(card => card.rarity === key).length;
      return { key, label: tiers[key], left, percent: remaining ? +(100 * left / remaining).toFixed(1) : 0 };
    });
    this.setData({
      coins: economy.coins, tabs, cards, total, remaining, count: total - remaining, odds,
      covers: [cards[total - 3], cards[total - 2], cards[total - 1]]
    });
  },

  switchSeries(event) {
    const id = event.currentTarget.dataset.id;
    if (this.switching || this.data.panel || id === this.data.id || !sets.some(set => set.id === id)) return;
    this.switching = true;
    wx.redirectTo({
      url: '/cards-' + id + '/pages/album/index',
      fail: () => {
        this.switching = false;
        wx.showToast({ title: '卡册加载失败，请重试', icon: 'none' });
      }
    });
  },

  filterCards(event) {
    this.setData({ ownedOnly: event.currentTarget.dataset.filter === 'owned' });
  },

  openCard(event) {
    const card = this.data.cards.find(item => item.id === event.currentTarget.dataset.id);
    if (!card || this.data.panel) return;
    if (!card.owned) {
      wx.showToast({ title: '收藏后可以翻开这张卡', icon: 'none' });
      return;
    }
    this.setData({ selected: card, panel: 'card', fresh: false, flipped: false });
  },

  askDraw() {
    if (this.data.panel || this.data.busy || !this.data.remaining || this.switching) return;
    this.setData({ panel: 'confirm' });
  },

  confirmDraw() {
    if (this.data.panel !== 'confirm' || this.data.busy || this.data.coins < CARD_COST || !this.data.remaining) return;
    this.setData({ busy: true });
    const result = drawCard(this.series.id);
    if (result.economy) this.refresh(result.economy);
    if (result.status === 'ok') {
      const selected = this.data.cards.find(card => card.id === result.card.id);
      this.setData({ busy: false, panel: 'card', selected, flipped: false, fresh: true });
    } else {
      const messages = { complete: '这套卡已经集齐啦', insufficient: '星光币不足，先去学习吧' };
      this.setData({ busy: false, panel: '' });
      wx.showToast({ title: messages[result.status] || '未能保存，没有扣币', icon: 'none' });
    }
  },

  flipCard() {
    this.setData({ flipped: !this.data.flipped });
  },

  closePanel() {
    if (!this.data.busy) this.setData({ panel: '', selected: null, flipped: false, fresh: false });
  },

  blockScroll() {}
});
