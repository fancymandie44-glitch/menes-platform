'use strict';

let cache = { at: 0, value: null };

async function readShop() {
  const url = process.env.SHOP_STORE_URL || 'https://www.mymenes.com/api/store';
  if (cache.value && Date.now() - cache.at < 60000) return cache.value;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error('Boutique illisible.');
      error.status = 502;
      throw error;
    }
    const products = Array.isArray(body.products) ? body.products : [];
    const value = {
      readOnly: true,
      source: url,
      productCount: products.length,
      products: products.slice(0, 12).map((product) => ({
        id: product.id,
        name: product.name,
        price: product.price,
      })),
      note: 'Lecture seule. La boutique Netlify n’est pas modifiée.',
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (err) {
    if (err.status) throw err;
    const error = new Error('Boutique injoignable.');
    error.status = 503;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { readShop };
