/* =========================================================================
 * landing.js — Karşılama & Vitrin Görünümü
 * Hizmet kartlarını, çalışma saatlerini, iletişim bilgilerini, haritayı,
 * üst menü geçişlerini ve scroll animasyonlarını yönetir.
 * ========================================================================= */
const Landing = (() => {
  'use strict';

  const { $, $$, escapeHtml } = Utils;
  let lastMapAddress = '';
  let revealObserver = null;

  /** Vitrin hizmet & fiyat kartlarını oluşturur. */
  function renderServices() {
    const grid = $('#services-grid');
    if (!grid) return;

    const services = Store.getServices({ onlyActive: true });
    if (!services.length) {
      grid.innerHTML = `
        <div class="card col-span-full p-10 text-center text-zinc-400">
          Şu anda görüntülenecek aktif hizmet bulunmuyor.
        </div>`;
      return;
    }

    grid.innerHTML = services.map((svc, i) => {
      const blocks = Slots.requiredBlocks(svc.duration);
      const blockBadge = blocks > 1
        ? `${blocks} Blok · ${blocks * 30} dk ayrılır`
        : '1 Blok · 30 dk ayrılır';

      return `
        <article class="card card-hover reveal group relative flex flex-col justify-between p-6 sm:p-7" style="transition-delay:${(i % 3) * 70}ms">
          <div>
            <div class="flex items-start justify-between gap-4">
              <span class="icon-badge transition-transform duration-300 group-hover:scale-105">
                ${Utils.icon(svc.icon, 'h-5 w-5')}
              </span>
              <span class="rounded-full border border-gold-500/25 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-200">
                ${Utils.formatDuration(svc.duration)}
              </span>
            </div>
            <h3 class="mt-5 text-xl font-bold text-white transition-colors group-hover:text-gold-200">
              ${escapeHtml(svc.name)}
            </h3>
            <p class="mt-2 text-sm leading-relaxed text-zinc-400">
              ${escapeHtml(svc.description || 'Temiz işçilik ve özenli kesim.')}
            </p>
          </div>

          <div class="mt-6 border-t border-white/5 pt-5">
            <div class="flex items-end justify-between gap-3">
              <div>
                <span class="block text-[11px] uppercase tracking-wider text-zinc-500">${blockBadge}</span>
                <span class="mt-0.5 block text-2xl font-extrabold text-gold-gradient">${Utils.formatPrice(svc.price)}</span>
              </div>
              <button type="button" class="btn btn-outline btn-sm" data-pick-service="${escapeHtml(svc.id)}">
                Randevu Al ${Utils.icon('arrow-right', 'h-4 w-4')}
              </button>
            </div>
          </div>
        </article>`;
    }).join('');

    observeReveals(grid);
  }

  /** Çalışma günlerini kısa özet metnine çevirir (örn: Pzt – Cmt · 09:00 – 21:00). */
  function buildShortHoursText(settings) {
    const days = [...(settings.workDays || [])].sort((a, b) => ((a || 7) - (b || 7)));
    if (!days.length) return 'Geçici olarak kapalı';
    if (days.length === 7) return `Her gün · ${settings.openTime} – ${settings.closeTime}`;
    const labels = days.map((d) => Utils.DAY_SHORT[d]);
    const isMonToSat = days.length === 6 && !days.includes(0);
    const dayPart = isMonToSat ? 'Pzt – Cmt' : labels.join(', ');
    return `${dayPart} · ${settings.openTime} – ${settings.closeTime}`;
  }

  /** İletişim, çalışma saatleri ve alt bilgi alanlarını günceller. */
  function renderShopInfo() {
    const settings = Store.getSettings();
    const formattedPhone = Utils.formatPhone(settings.phone);
    const digits = Utils.phoneDigits(settings.phone);
    const intlDigits = digits.startsWith('0') ? `90${digits.slice(1)}` : (digits.startsWith('90') ? digits : `90${digits}`);
    const hoursShort = buildShortHoursText(settings);

    $$('[data-bind="address"]').forEach((el) => { el.textContent = settings.address; });
    $$('[data-bind="phone"]').forEach((el) => { el.textContent = formattedPhone; });
    $$('[data-bind="hoursShort"]').forEach((el) => { el.textContent = hoursShort; });

    $$('[data-bind-href="tel"]').forEach((el) => { el.setAttribute('href', `tel:+${intlDigits}`); });
    $$('[data-bind-href="whatsapp"]').forEach((el) => {
      const msg = encodeURIComponent(`Merhaba ${settings.shopName}, randevu hakkında bilgi almak istiyorum.`);
      el.setAttribute('href', `https://wa.me/${intlDigits}?text=${msg}`);
    });
    $$('[data-bind-href="instagram"]').forEach((el) => {
      const handle = String(settings.instagram || 'dkhairstyle').replace(/^@/, '').trim();
      el.setAttribute('href', `https://instagram.com/${encodeURIComponent(handle)}`);
    });

    const dirLink = $('#info-directions');
    if (dirLink) {
      dirLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}`;
    }

    const mapFrame = $('#info-map');
    if (mapFrame && settings.address && settings.address !== lastMapAddress) {
      lastMapAddress = settings.address;
      mapFrame.src = `https://maps.google.com/maps?q=${encodeURIComponent(settings.address)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
    }

    // Canlı Açık / Kapalı rozeti
    const openBadge = $('#info-open-status');
    if (openBadge) {
      const openNow = Slots.isShopOpenNow(settings);
      openBadge.innerHTML = openNow
        ? '<span class="badge badge-completed"><i class="pulse-dot"></i> Şu An Açık</span>'
        : '<span class="badge badge-muted">Şu An Kapalı</span>';
    }

    // Haftalık saat tablosu (Pazartesi -> Pazar sırasıyla)
    const hoursList = $('#info-hours');
    if (hoursList) {
      const todayDow = new Date().getDay();
      const orderedDays = [1, 2, 3, 4, 5, 6, 0];
      hoursList.innerHTML = orderedDays.map((dow) => {
        const isOpen = settings.workDays.includes(dow);
        const isToday = dow === todayDow;
        return `
          <li class="hours-row ${isToday ? 'is-today' : ''}">
            <span>${Utils.DAY_NAMES[dow]}${isToday ? ' (Bugün)' : ''}</span>
            <span class="${isOpen ? '' : 'closed'}">${isOpen ? `${settings.openTime} – ${settings.closeTime}` : 'Kapalı'}</span>
          </li>`;
      }).join('');
    }

    const yearEl = $('#year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  }

  /** Görünüm alanına giren .reveal öğelerini yumuşakça görünür yapar. */
  function observeReveals(root = document) {
    const items = $$('.reveal:not(.is-visible)', root);
    if (!items.length) return;

    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });
    }

    items.forEach((el) => revealObserver.observe(el));
  }

  /** Navbar kaydırma efekti, aktif menü bağlantısı ve mobil menü davranışları. */
  function initNavigation() {
    const navbar = $('#navbar');
    const toggleBtn = $('#menu-toggle');
    const mobileMenu = $('#mobile-menu');

    const closeMobileMenu = () => {
      if (!mobileMenu || mobileMenu.classList.contains('hidden')) return;
      mobileMenu.classList.add('hidden');
      navbar?.classList.remove('menu-open');
      toggleBtn?.setAttribute('aria-expanded', 'false');
    };

    toggleBtn?.addEventListener('click', () => {
      const willOpen = mobileMenu.classList.contains('hidden');
      mobileMenu.classList.toggle('hidden', !willOpen);
      navbar?.classList.toggle('menu-open', willOpen);
      toggleBtn.setAttribute('aria-expanded', String(willOpen));
    });

    mobileMenu?.addEventListener('click', (e) => {
      if (e.target.closest('a')) closeMobileMenu();
    });

    const onScroll = () => {
      if (!navbar) return;
      navbar.classList.toggle('nav-scrolled', window.scrollY > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // Bölüm bazlı aktif menü vurgusu
    const sections = ['hizmetler', 'hakkimizda', 'randevu', 'iletisim']
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const navLinks = $$('.nav-link');

    if ('IntersectionObserver' in window && sections.length) {
      const secObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const targetHref = `#${entry.target.id}`;
          navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === targetHref));
        });
      }, { rootMargin: '-35% 0px -55% 0px' });
      sections.forEach((s) => secObserver.observe(s));
    }

    // Hizmet kartından doğrudan "Randevu Al" tıklaması
    $('#services-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-service]');
      if (!btn) return;
      const serviceId = btn.dataset.pickService;
      if (typeof Booking !== 'undefined') {
        Booking.preselectService(serviceId);
      }
      document.getElementById('randevu')?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  function refresh() {
    renderServices();
    renderShopInfo();
  }

  function init() {
    initNavigation();
    refresh();
    observeReveals(document);
  }

  return { init, refresh, observeReveals };
})();
