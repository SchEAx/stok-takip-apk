/* Garage İstanbul — Turkish text entry, v1.0.0. No stored data or API hooks. */
(function () {
  'use strict';
  if (window.GarageTurkishUppercase) return;

  const composing = new WeakSet();
  const edited = new WeakSet();
  const capitalization = new WeakMap();
  const sensitiveAttributes = ['data-staff-username', 'data-staff-password', 'data-case-sensitive'];
  const sensitiveWords = /username|kullanici|password|passwd|sifre|secret|token|api.?key|endpoint|webhook|barcode|barkod|chassis|sasi|\bvin\b|plaka|\bplate\b|phone|telefon|\bemail\b|e.?posta|\burl\b|\buri\b|hostname|\bdomain\b|\biban\b|\blogin\b|\blogon\b|\bpin\b|\botp\b|\bhash\b/;
  const preservedText = /(?:https?:\/\/|ftps?:\/\/|www\.)[^\s<>"']+|(?:mailto:)?[a-z0-9.!#$%&'*+\/=\?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

  function upper(text) {
    const value = String(text == null ? '' : text);
    // Free-text notes may contain case-sensitive links or e-mail addresses.
    let result = '', previous = 0;
    preservedText.lastIndex = 0;
    for (let match; (match = preservedText.exec(value));) {
      result += value.slice(previous, match.index).toLocaleUpperCase('tr-TR') + match[0];
      previous = match.index + match[0].length;
    }
    return result + value.slice(previous).toLocaleUpperCase('tr-TR');
  }

  function eligible(field) {
    if (!field || !['INPUT', 'TEXTAREA'].includes(field.tagName) || field.disabled || field.readOnly) return false;
    if (field.tagName === 'INPUT' && !['text', 'search'].includes(field.type)) return false;
    if (field.closest('[data-tr-uppercase="off"], [data-case-sensitive]')) return false;
    if (sensitiveAttributes.some(name => field.hasAttribute(name))) return false;
    if (/^(?:numeric|decimal|tel|email|url)$/i.test(field.getAttribute('inputmode') || '')) return false;
    if (field.id === 'personnelNameInput') return false; // Ekran's name is a login identity.
    if (field.closest('#login-form, #loginBox, #loginScreen, #globalLoginForm, #personnelLoginModal')) return false;
    const autocomplete = (field.getAttribute('autocomplete') || '').toLowerCase();
    if (/username|password|one-time-code|email|tel|cc-/.test(autocomplete)) return false;
    // Product search inside the barcode linker contains words, not a barcode.
    if (field.id === 'operationBarcodeLinkSearchInput') return true;
    const meta = [field.id, field.name, field.getAttribute('data-form'), field.getAttribute('data-field')]
      .filter(Boolean).join(' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
    return !sensitiveWords.test(meta);
  }

  function normalize(field) {
    if (!eligible(field) || composing.has(field)) return false;
    const before = field.value;
    const after = upper(before);
    if (before === after) return false;
    const start = field.selectionStart, end = field.selectionEnd, direction = field.selectionDirection;
    const scrollTop = field.scrollTop, scrollLeft = field.scrollLeft;
    field.value = after;
    if (typeof start === 'number' && typeof end === 'number') {
      try { field.setSelectionRange(upper(before.slice(0, start)).length, upper(before.slice(0, end)).length, direction || 'none'); } catch (_) {}
    }
    field.scrollTop = scrollTop;
    field.scrollLeft = scrollLeft;
    return true;
  }

  // Capture before each app's normal input/onchange handlers read the new value.
  // Only fields actually edited by the user are converted; fetched records stay intact.
  window.addEventListener('input', function (event) {
    const field = event.target;
    if (!eligible(field)) return;
    edited.add(field);
    if (!event.isComposing && !composing.has(field)) normalize(field);
  }, true);
  window.addEventListener('change', function (event) {
    if (edited.has(event.target)) normalize(event.target);
  }, true);
  window.addEventListener('compositionstart', function (event) {
    if (eligible(event.target)) composing.add(event.target);
  }, true);
  window.addEventListener('compositionend', function (event) {
    const field = event.target;
    composing.delete(field);
    if (eligible(field)) {
      edited.add(field);
      if (normalize(field)) field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
  }, true);
  window.addEventListener('focusin', function (event) {
    const field = event.target;
    if (eligible(field)) {
      if (!capitalization.has(field)) capitalization.set(field, field.getAttribute('autocapitalize'));
      // Let tr-TR do the casing, not an English mobile keyboard (i -> I).
      field.setAttribute('autocapitalize', 'off');
    } else if (capitalization.has(field)) {
      const original = capitalization.get(field);
      if (original === null) field.removeAttribute('autocapitalize');
      else field.setAttribute('autocapitalize', original);
      capitalization.delete(field);
    }
  }, true);

  // Only the two existing KasaFlow warranty-note prompts use this text dialog.
  // Authentication and other browser dialogs are never intercepted.
  function promptText(message, defaultValue) {
    return new Promise(function (resolve) {
      const previousFocus = document.activeElement;
      const dialog = document.createElement('dialog');
      if (typeof dialog.showModal !== 'function') {
        const value = window.prompt(String(message || 'Not:'), String(defaultValue == null ? '' : defaultValue));
        resolve(value === null ? null : upper(value));
        return;
      }
      dialog.setAttribute('aria-label', 'Not düzenle');
      dialog.style.cssText = 'width:min(92vw,480px);box-sizing:border-box;border:1px solid #475569;border-radius:16px;padding:22px;background:#111827;color:#f8fafc;';
      const form = document.createElement('form');
      form.method = 'dialog';
      const label = document.createElement('label');
      label.textContent = String(message || 'Not:');
      label.style.cssText = 'display:block;font:600 15px/1.5 system-ui;margin-bottom:14px;';
      const input = document.createElement('textarea');
      input.rows = 4;
      input.value = String(defaultValue == null ? '' : defaultValue);
      input.setAttribute('aria-label', 'Not');
      input.style.cssText = 'display:block;box-sizing:border-box;width:100%;margin-top:10px;padding:12px;border:1px solid #64748b;border-radius:10px;background:#0b1220;color:#fff;font:16px/1.5 system-ui;';
      label.appendChild(input);
      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;';
      const cancel = document.createElement('button');
      cancel.type = 'button'; cancel.textContent = 'Vazgeç';
      const save = document.createElement('button');
      save.type = 'submit'; save.textContent = 'Kaydet';
      [cancel, save].forEach(function (button) {
        button.style.cssText = 'padding:10px 18px;border:1px solid #64748b;border-radius:10px;background:#334155;color:#fff;font:600 14px system-ui;cursor:pointer;';
      });
      save.style.background = '#0369a1';
      actions.append(cancel, save); form.append(label, actions); dialog.appendChild(form); document.body.appendChild(dialog);
      let finished = false;
      function finish(value) {
        if (finished) return;
        finished = true;
        dialog.close(); dialog.remove();
        if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        resolve(value);
      }
      form.addEventListener('submit', function (event) { event.preventDefault(); finish(input.value); });
      cancel.addEventListener('click', function () { finish(null); });
      dialog.addEventListener('cancel', function (event) { event.preventDefault(); finish(null); });
      dialog.showModal(); input.focus(); input.select();
    });
  }

  window.GarageTurkishUppercase = Object.freeze({ version: '1.0.0', upper, eligible, normalize, promptText });
}());
