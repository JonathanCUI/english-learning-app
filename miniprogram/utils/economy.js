const shopCatalog = require('../data/shop.js');

const KEY = 'starlightEconomyV1';
const CARD_COST = 100;

function normalizedCoins(value) {
  const coins = Number(value);
  return Number.isFinite(coins) && coins > 0 ? Math.floor(coins) : 0;
}

function uniqueIds(value) {
  return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && id))] : [];
}

function normalizedPurchases(value) {
  return uniqueIds(value).filter(name => shopCatalog.some(item => item.name === name));
}

function loadEconomy() {
  const saved = wx.getStorageSync(KEY) || {};
  return {
    coins: normalizedCoins(saved.coins === undefined ? wx.getStorageSync('starlightCoins') : saved.coins),
    purchasedItems: normalizedPurchases(saved.purchasedItems || wx.getStorageSync('purchasedShopItems')),
    perfectRecords: saved.perfectRecords || {},
    cardIds: uniqueIds(saved.cardIds)
  };
}

function commit(economy) {
  // This single write commits both the charge and the item. Older builds
  // read the two mirrors, but a mirror failure must not prompt a retry.
  wx.setStorageSync(KEY, economy);
  for (const [key, value] of [['starlightCoins', economy.coins], ['purchasedShopItems', economy.purchasedItems]]) {
    try {
      wx.setStorageSync(key, value);
    } catch (error) {
      console.warn('旧版存档同步失败', key, error);
    }
  }
  return economy;
}

function saveEconomy(coins, purchasedItems, perfectRecords) {
  const current = loadEconomy();
  return commit({
    coins: normalizedCoins(coins),
    purchasedItems: normalizedPurchases(purchasedItems),
    perfectRecords: perfectRecords || current.perfectRecords,
    cardIds: current.cardIds
  });
}

function drawCard(seriesId, random = Math.random) {
  let economy = null;
  try {
    economy = loadEconomy();
    const series = require('../data/card-sets.js').find(item => item.id === seriesId);
    if (!series) return { status: 'invalid', card: null, economy };
    const owned = new Set(economy.cardIds);
    const remaining = series.cards.filter(card => !owned.has(card.id));
    if (!remaining.length) return { status: 'complete', card: null, economy };
    if (economy.coins < CARD_COST) return { status: 'insufficient', card: null, economy };

    const card = remaining[Math.floor(random() * remaining.length)];
    const saved = commit(Object.assign({}, economy, {
      coins: economy.coins - CARD_COST,
      cardIds: economy.cardIds.concat(card.id)
    }));
    return { status: 'ok', card, economy: saved };
  } catch (error) {
    return { status: 'error', card: null, economy };
  }
}

module.exports = { loadEconomy, saveEconomy, drawCard, CARD_COST };
