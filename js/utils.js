/* =========================================================================
 * utils.js — Ortak yardımcı fonksiyonlar
 * DOM kısayolları, tarih/saat biçimlendirme, ikonlar, görsel yükleme,
 * modal yönetimi, onay penceresi ve bildirimler (toast).
 * ========================================================================= */
const Utils = (() => {
  'use strict';

  /* ---------- DOM kısayolları ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /** Kullanıcı girdisini HTML'e güvenle basmak için kaçış (XSS koruması). */
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Tarih & saat ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const DAY_NAMES = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const DAY_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  /** Date -> 'YYYY-MM-DD' (yerel saat; toISOString UTC'ye kaydırdığı için kullanılmaz). */
  const toDateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  /** 'YYYY-MM-DD' -> Date (yerel gece yarısı). */
  const fromDateKey = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayKey = () => toDateKey(new Date());
  const addDays = (key, n) => { const d = fromDateKey(key); d.setDate(d.getDate() + n); return toDateKey(d); };
  /** '09:30' -> 570 */
  const timeToMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  /** 570 -> '09:30' */
  const minToTime = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const nowMinutes = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };

  /** '2026-11-24' -> '24 Kasım 2026, Salı' */
  function formatDateLong(key) {
    const d = fromDateKey(key);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${DAY_NAMES[d.getDay()]}`;
  }
  /** '2026-11-24' -> '24 Kas Sal' */
  function formatDateShort(key) {
    const d = fromDateKey(key);
    return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${DAY_SHORT[d.getDay()]}`;
  }
  /** Bugün / Yarın / Dün etiketi (yoksa boş). */
  function relativeDay(key) {
    const t = todayKey();
    if (key === t) return 'Bugün';
    if (key === addDays(t, 1)) return 'Yarın';
    if (key === addDays(t, -1)) return 'Dün';
    return '';
  }

  /* ---------- Sayı, süre, telefon ---------- */
  const formatPrice = (n) => `${Number(n || 0).toLocaleString('tr-TR')} ₺`;
  function formatDuration(min) {
    if (min < 60) return `${min} dk`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h} sa ${m} dk` : `${h} saat`;
  }
  const phoneDigits = (raw) => String(raw || '').replace(/\D/g, '');

  /** Telefonu '0555 555 55 55' biçimine getirir (yazarken maske olarak da kullanılır). */
  function formatPhone(raw) {
    let d = phoneDigits(raw);
    if (d.startsWith('90') && d.length > 11) d = d.slice(2);
    if (d && d[0] !== '0') d = '0' + d;
    d = d.slice(0, 11);
    return [d.slice(0, 4), d.slice(4, 7), d.slice(7, 9), d.slice(9, 11)].filter(Boolean).join(' ');
  }
  /** Türkiye cep telefonu doğrulaması: 05XX XXX XX XX */
  const isValidPhone = (raw) => /^05\d{9}$/.test(phoneDigits(formatPhone(raw)));

  /** Kısa, okunabilir benzersiz kimlik üretir. Örn: DK-K3F9A2 */
  function uid(prefix = '') {
    const t = Date.now().toString(36).toUpperCase().slice(-4);
    const r = Math.random().toString(36).slice(2, 5).toUpperCase();
    return `${prefix}${t}${r}`;
  }

  /* ---------- SVG ikon seti (Lucide tarzı, çizgisel) ---------- */
  const ICONS = {
    scissors: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    brush: '<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
    sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/>',
    crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/>',
    wind: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/>',
    droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'map-pin': '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    instagram: '<rect width="20" height="20" x="2" y="2" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><path d="M17.5 6.5h.01"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    tag: '<path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><path d="M7 7h.01"/>',
    wallet: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>'
  };

  /** İkon SVG'si döndürür. */
  function icon(name, cls = 'w-5 h-5') {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.scissors}</svg>`;
  }

  /** HTML'deki <i data-icon="..."> yer tutucularını gerçek SVG ile değiştirir. */
  function hydrateIcons(root = document) {
    $$('[data-icon]', root).forEach((el) => {
      el.outerHTML = icon(el.dataset.icon, el.getAttribute('class') || 'w-5 h-5');
    });
  }

  /* ---------- Görsel varlıkları (logo / banner) ----------
   * Varsayılan yollar 'logo.png' ve 'banner.png'dir. Dosya farklı uzantıyla
   * kaydedilmişse (örn. logo.png.jpeg) sırayla alternatifler denenir. */
  const ASSETS = {
    logo: ['logo.png', 'logo.png.jpeg', 'logo.jpg', 'logo.jpeg', 'logo.webp'],
    banner: ['banner.png', 'banner.png.jpeg', 'banner.jpg', 'banner.jpeg', 'banner.webp']
  };
  const assetCache = {};

  const probeImage = (src) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });

  function resolveAsset(name) {
    if (!assetCache[name]) {
      assetCache[name] = (async () => {
        for (const src of ASSETS[name] || []) {
          if (await probeImage(src)) return src;
        }
        return null;
      })();
    }
    return assetCache[name];
  }

  function hydrateAssets(root = document) {
    $$('img[data-asset]', root).forEach((img) => {
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('is-loaded');
        return;
      }
      resolveAsset(img.dataset.asset).then((src) => {
        if (!src) return;
        img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
        if (img.getAttribute('src') !== src) img.src = src;
        if (img.complete && img.naturalWidth > 0) img.classList.add('is-loaded');
      });
    });
    $$('[data-asset-bg]', root).forEach((el) => {
      resolveAsset(el.dataset.assetBg).then((src) => { if (src) el.style.backgroundImage = `url("${src}")`; });
    });
    // Sekme simgesi (favicon)
    resolveAsset('logo').then((src) => { const link = $('link[rel="icon"]'); if (src && link) link.href = src; });
  }

  /* ---------- Modal yönetimi ---------- */
  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.remove('hidden');
    requestAnimationFrame(() => requestAnimationFrame(() => m.classList.add('is-open')));
    document.body.classList.add('overflow-hidden');
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m || m.classList.contains('hidden')) return;
    m.classList.remove('is-open');
    m.dispatchEvent(new CustomEvent('modal:close'));
    setTimeout(() => {
      m.classList.add('hidden');
      if (!$('.modal.is-open')) document.body.classList.remove('overflow-hidden');
    }, 280);
  }

  function initModals() {
    // [data-close-modal] olan herhangi bir öğe en yakın modalı kapatır
    document.addEventListener('click', (e) => {
      const closer = e.target.closest('[data-close-modal]');
      if (!closer) return;
      const m = closer.closest('.modal');
      if (m) closeModal(m.id);
    });
    // ESC tuşu en üstteki modalı kapatır
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = $$('.modal.is-open');
      if (open.length) closeModal(open[open.length - 1].id);
    });
  }

  /** Şık onay penceresi. Promise<boolean> döndürür. */
  function confirmDialog({ title = 'Emin misiniz?', message = '', confirmText = 'Onayla', danger = false } = {}) {
    const modal = $('#confirm-modal');
    const ok = $('#confirm-ok');
    const badge = $('#confirm-icon');
    $('#confirm-title').textContent = title;
    $('#confirm-message').textContent = message;
    ok.textContent = confirmText;
    ok.className = `btn ${danger ? 'btn-danger-solid' : 'btn-gold'}`;
    badge.classList.toggle('!text-red-300', danger);
    badge.classList.toggle('!border-red-500/30', danger);
    badge.classList.toggle('!bg-red-500/10', danger);
    openModal('confirm-modal');
    setTimeout(() => ok.focus(), 50);

    return new Promise((resolve) => {
      const finish = (value) => {
        ok.removeEventListener('click', onOk);
        modal.removeEventListener('modal:close', onClose);
        resolve(value);
      };
      const onOk = () => { finish(true); closeModal('confirm-modal'); };
      const onClose = () => finish(false);
      ok.addEventListener('click', onOk);
      modal.addEventListener('modal:close', onClose);
    });
  }

  /* ---------- Bildirim (toast) ---------- */
  function toast(message, type = 'success', duration = 3600) {
    const container = $('#toast-container');
    if (!container) return;
    const iconName = { success: 'check-circle', error: 'alert', info: 'info' }[type] || 'info';
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `${icon(iconName, 'w-5 h-5 shrink-0')}<span>${escapeHtml(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      el.addEventListener('animationend', () => el.remove(), { once: true });
    }, duration);
  }

  return {
    $, $$, escapeHtml,
    DAY_NAMES, DAY_SHORT, MONTHS,
    toDateKey, fromDateKey, todayKey, addDays, timeToMin, minToTime, nowMinutes,
    formatDateLong, formatDateShort, relativeDay,
    formatPrice, formatDuration, formatPhone, phoneDigits, isValidPhone, uid,
    icon, hydrateIcons, resolveAsset, hydrateAssets,
    openModal, closeModal, initModals, confirmDialog, toast
  };
})();
