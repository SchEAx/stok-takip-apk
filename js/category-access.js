/* GarageFlow category policy v1: identical in browser and API. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GarageCategoryAccess = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const whitespace = /[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;
  function clean(value) { return String(value == null ? '' : value).normalize('NFC').replace(whitespace, ' ').trim(); }
  function key(value) { return clean(value).toLocaleLowerCase('tr-TR'); }
  function cleanList(values) {
    const result = [], seen = new Set();
    for (const value of Array.isArray(values) ? values : []) {
      const label = clean(value), normalized = key(label);
      if (normalized && !seen.has(normalized)) { seen.add(normalized); result.push(label); }
    }
    return result;
  }
  function keys(user) { return cleanList(user && (user.allowed_categories || user.allowedCategories)).map(key); }
  function all(user) { return !!(user && (user.role === 'admin' || user.permissions && user.permissions.allCategories === true)); }
  function can(user, category) { return all(user) || (!!key(category) && keys(user).includes(key(category))); }
  return Object.freeze({ version: 1, clean, key, cleanList, keys, all, can });
}));
