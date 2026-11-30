/* =========================================================================
 * admin.js — Berber Yönetim Paneli
 *
 * - PIN korumalı yönetici girişi (varsayılan PIN: 1234)
 * - Randevu Takip Ekranı (tarih/durum/arama filtresi, Tamamlandı/İptal aksiyonları)
 * - Manuel Slot Kapatma / Müsaitlik Yönetimi (tek tıkla 30 dk kutu aç/kapat)
 * - Hizmet & Fiyat Yönetimi (yeni hizmet ekleme, süre/fiyat düzenleme, silme)
 * - Çalışma Saatleri, Dükkan Bilgileri, PIN Değiştirme & Sıfırlama
 * ========================================================================= */
const Admin = (() => {
  'use strict';

  const { $, $$, escapeHtml } = Utils;

  const SERVICE_ICONS = [
    { value: 'scissors', label: 'Makas (Saç Kesimi)' },
    { value: 'brush', label: 'Fırça (Sakal Tıraşı)' },
    { value: 'crown', label: 'Taç (Saç & Sakal Kesimi)' },
    { value: 'wind', label: 'Fön (Saç Yıkama & Fön)' },
    { value: 'user', label: 'Kullanıcı (Çocuk Saç Kesimi)' },
    { value: 'star', label: 'Yıldız (Diğer Hizmet)' }
  ];

  const ui = {
    activeTab: 'appointments',
    filterDate: '', // '' = Tüm tarihler (hızlı butonlarla Bugün / Yarın seçilebilir)
    filterStatus: 'all',
    filterSearch: '',
    availDate: Utils.todayKey(),
    editingServiceId: null
  };

  /* ---------- Görünüm Geçişleri (Vitrin <-> Yönetim Paneli) ---------- */
  function isPanelVisible() {
    const view = $('#admin-view');
    return Boolean(view && !view.classList.contains('hidden'));
  }

  function openPanel() {
    $('#site-view')?.classList.add('hidden');
    $('#admin-view')?.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    refreshAll();
  }

  function closePanel() {
    $('#admin-view')?.classList.add('hidden');
    $('#site-view')?.classList.remove('hidden');
    Landing.refresh();
    Booking.render();
  }

  function requestAdminAccess() {
    if (Store.isAdminAuthenticated()) {
      openPanel();
      return;
    }
    const pinInput = $('#login-pin');
    const errEl = $('#login-error');
    if (pinInput) pinInput.value = '';
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    Utils.openModal('login-modal');
    setTimeout(() => pinInput?.focus(), 80);
  }

  /* ---------- Üst Başlık & Özet İstatistikler ---------- */
  function renderHeaderAndStats() {
    const today = Utils.todayKey();
    const settings = Store.getSettings();
    const todayLabel = $('#admin-today');
    if (todayLabel) {
      todayLabel.textContent = `${Utils.formatDateLong(today)} · Çalışma Saatleri: ${settings.openTime} – ${settings.closeTime}`;
    }

    const statsEl = $('#admin-stats');
    if (!statsEl) return;

    const all = Store.getAppointments();
    const todayAppts = all.filter((a) => a.date === today && a.status !== 'cancelled');
    const pendingCount = all.filter((a) => a.status === 'active').length;
    const completedList = all.filter((a) => a.status === 'completed');
    const completedRevenue = completedList.reduce((s, a) => s + Number(a.totalPrice || 0), 0);
    const expectedRevenue = all
      .filter((a) => a.status !== 'cancelled')
      .reduce((s, a) => s + Number(a.totalPrice || 0), 0);

    const cards = [
      {
        icon: 'calendar',
        label: 'Bugünkü Randevular',
        value: todayAppts.length,
        sub: `${all.filter((a) => a.date === today && a.status === 'active').length} bekleyen`
      },
      {
        icon: 'clock',
        label: 'Bekleyen Randevu',
        value: pendingCount,
        sub: 'Aktif rezervasyon'
      },
      {
        icon: 'check-circle',
        label: 'Tamamlanan',
        value: completedList.length,
        sub: `Tahsilat: ${Utils.formatPrice(completedRevenue)}`
      },
      {
        icon: 'wallet',
        label: ' Beklenen Ciro',
        value: Utils.formatPrice(expectedRevenue),
        sub: 'İptaller hariç toplam'
      }
    ];

    statsEl.innerHTML = cards.map((c) => `
      <div class="card flex items-center gap-3.5 p-4 sm:p-5">
        <span class="icon-badge !h-11 !w-11 shrink-0">${Utils.icon(c.icon, 'h-5 w-5')}</span>
        <div class="min-w-0">
          <span class="block truncate text-xs text-zinc-400">${escapeHtml(c.label)}</span>
          <strong class="mt-0.5 block truncate text-xl font-extrabold text-white sm:text-2xl">${escapeHtml(c.value)}</strong>
          <span class="block truncate text-[11px] text-zinc-500">${escapeHtml(c.sub)}</span>
        </div>
      </div>`).join('');
  }

  /* ---------- Sekme 1: Randevu Takip Ekranı ---------- */
  function syncQuickDateButtons() {
    const today = Utils.todayKey();
    const tomorrow = Utils.addDays(today, 1);
    $$('[data-quick-date]').forEach((btn) => {
      const mode = btn.dataset.quickDate;
      const active =
        (mode === 'today' && ui.filterDate === today) ||
        (mode === 'tomorrow' && ui.filterDate === tomorrow) ||
        (mode === 'all' && !ui.filterDate);
      btn.classList.toggle('is-active', active);
    });
  }

  function statusBadgeHtml(status) {
    if (status === 'completed') {
      return '<span class="badge badge-completed">Tamamlandı</span>';
    }
    if (status === 'cancelled') {
      return '<span class="badge badge-cancelled">İptal Edildi</span>';
    }
    return '<span class="badge badge-active"><i class="pulse-dot"></i> Bekliyor</span>';
  }

  function renderAppointmentsTab() {
    const dateInput = $('#filter-date');
    const statusSelect = $('#filter-status');
    if (dateInput && dateInput.value !== ui.filterDate) dateInput.value = ui.filterDate;
    if (statusSelect && statusSelect.value !== ui.filterStatus) statusSelect.value = ui.filterStatus;
    syncQuickDateButtons();

    const summaryEl = $('#admin-appointments-summary');
    const listEl = $('#admin-appointments-list');
    if (!listEl) return;

    const q = ui.filterSearch.trim().toLocaleLowerCase('tr-TR');
    const qDigits = Utils.phoneDigits(ui.filterSearch);

    const filtered = Store.getAppointments()
      .filter((a) => {
        if (ui.filterDate && a.date !== ui.filterDate) return false;
        if (ui.filterStatus !== 'all' && a.status !== ui.filterStatus) return false;
        if (q) {
          const inName = a.customerName.toLocaleLowerCase('tr-TR').includes(q);
          const inCode = a.id.toLocaleLowerCase('tr-TR').includes(q);
          const inServices = (a.serviceNames || []).join(' ').toLocaleLowerCase('tr-TR').includes(q);
          const inPhone = qDigits.length >= 2 && Utils.phoneDigits(a.customerPhone).includes(qDigits);
          if (!inName && !inCode && !inServices && !inPhone) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));

    if (summaryEl) {
      const dateText = ui.filterDate ? Utils.formatDateLong(ui.filterDate) : 'Tüm Tarihler';
      const totalVal = filtered
        .filter((a) => a.status !== 'cancelled')
        .reduce((s, a) => s + Number(a.totalPrice || 0), 0);
      summaryEl.innerHTML = `
        <span><b class="text-zinc-200">${escapeHtml(dateText)}</b> — ${filtered.length} randevu listeleniyor</span>
        <span>Toplam (iptaller hariç): <b class="text-gold-300">${Utils.formatPrice(totalVal)}</b></span>`;
    }

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="card p-10 text-center">
          <span class="icon-badge mx-auto">${Utils.icon('calendar', 'h-5 w-5')}</span>
          <p class="mt-4 font-semibold text-white">Eşleşen randevu bulunamadı</p>
          <p class="mt-1 text-xs text-zinc-500">Farklı bir tarih veya durum filtresi seçebilirsiniz.</p>
        </div>`;
      return;
    }

    // Tarih başlıklarına göre grupla
    let lastDate = '';
    const htmlParts = [];

    filtered.forEach((a) => {
      if (a.date !== lastDate) {
        lastDate = a.date;
        const rel = Utils.relativeDay(a.date);
        const heading = rel ? `${rel} — ${Utils.formatDateLong(a.date)}` : Utils.formatDateLong(a.date);
        htmlParts.push(`<div class="date-divider">${escapeHtml(heading)}</div>`);
      }

      const digits = Utils.phoneDigits(a.customerPhone);
      const intl = digits.startsWith('0') ? `90${digits.slice(1)}` : `90${digits}`;
      const endTime = a.endTime || Slots.slotEndTime(a.startTime, a.blockCount || 1);
      const blockCount = a.blockCount || Slots.requiredBlocks(a.totalDuration);

      let actionsHtml = '';
      if (a.status === 'active') {
        actionsHtml = `
          <button type="button" class="btn btn-success btn-sm" data-appt-action="complete" data-appt-id="${escapeHtml(a.id)}">
            ${Utils.icon('check', 'h-3.5 w-3.5')} Tamamlandı
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-appt-action="cancel" data-appt-id="${escapeHtml(a.id)}">
            ${Utils.icon('x', 'h-3.5 w-3.5')} İptal
          </button>`;
      } else if (a.status === 'completed') {
        actionsHtml = `
          <button type="button" class="btn btn-ghost btn-sm" data-appt-action="activate" data-appt-id="${escapeHtml(a.id)}">
            ${Utils.icon('undo', 'h-3.5 w-3.5')} Bekleyene Al
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-appt-action="cancel" data-appt-id="${escapeHtml(a.id)}">
            ${Utils.icon('x', 'h-3.5 w-3.5')} İptal
          </button>`;
      } else {
        actionsHtml = `
          <button type="button" class="btn btn-outline btn-sm" data-appt-action="activate" data-appt-id="${escapeHtml(a.id)}">
            ${Utils.icon('undo', 'h-3.5 w-3.5')} Geri Aç
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-appt-action="delete" data-appt-id="${escapeHtml(a.id)}" title="Kaydı Sil">
            ${Utils.icon('trash', 'h-3.5 w-3.5')}
          </button>`;
      }

      htmlParts.push(`
        <article class="card flex flex-col justify-between gap-4 p-4 sm:p-5 lg:flex-row lg:items-center ${a.status === 'cancelled' ? 'opacity-65' : ''}">
          <div class="flex items-start gap-4">
            <div class="time-pill shrink-0">
              <span class="text-base font-extrabold text-gold-200">${escapeHtml(a.startTime)}</span>
              <span class="text-[11px] text-zinc-400">${escapeHtml(endTime)}</span>
              <span class="mt-1 rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400">${blockCount} slot</span>
            </div>

            <div class="min-w-0 space-y-1.5">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-bold text-white">${escapeHtml(a.customerName)}</h3>
                ${statusBadgeHtml(a.status)}
                <span class="font-mono text-[11px] text-zinc-500">#${escapeHtml(a.id)}</span>
              </div>

              <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300">
                <a href="tel:+${intl}" class="inline-flex items-center gap-1.5 font-medium hover:text-gold-300">
                  ${Utils.icon('phone', 'h-3.5 w-3.5 text-gold-400')} ${escapeHtml(a.customerPhone)}
                </a>
                <a href="https://wa.me/${intl}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300">
                  ${Utils.icon('message', 'h-3.5 w-3.5')} WhatsApp
                </a>
                <span class="text-zinc-500">•</span>
                <span>~${a.totalDuration} dk</span>
                <span class="font-bold text-gold-300">${Utils.formatPrice(a.totalPrice)}</span>
              </div>

              <div class="flex flex-wrap gap-1.5 pt-0.5">
                ${(a.serviceNames || []).map((name) => `<span class="chip">${escapeHtml(name)}</span>`).join('')}
              </div>

              ${a.note ? `<p class="rounded-lg border border-white/5 bg-black/25 px-3 py-1.5 text-xs italic text-zinc-400">“${escapeHtml(a.note)}”</p>` : ''}
            </div>
          </div>

          <div class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/5 pt-3 lg:border-t-0 lg:pt-0">
            ${actionsHtml}
          </div>
        </article>`);
    });

    listEl.innerHTML = htmlParts.join('');
  }

  /* ---------- Sekme 2: Manuel Slot Kapatma (Müsaitlik Yönetimi) ---------- */
  function renderAvailabilityTab() {
    const dateInput = $('#avail-date');
    const labelEl = $('#avail-date-label');
    const gridEl = $('#avail-grid');
    if (!gridEl) return;

    if (dateInput && dateInput.value !== ui.availDate) {
      dateInput.value = ui.availDate;
    }

    const rel = Utils.relativeDay(ui.availDate);
    if (labelEl) {
      labelEl.textContent = rel
        ? `${rel} — ${Utils.formatDateLong(ui.availDate)}`
        : Utils.formatDateLong(ui.availDate);
    }

    const settings = Store.getSettings();
    if (!Slots.isWorkDay(ui.availDate, settings)) {
      gridEl.innerHTML = `
        <div class="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-8 text-center">
          <p class="font-semibold text-amber-200">Bu gün dükkanın genel kapalı günü olarak ayarlı.</p>
          <p class="mt-1 text-xs text-zinc-400">Çalışma günlerini değiştirmek için "Ayarlar" sekmesini kullanabilirsiniz.</p>
        </div>`;
      return;
    }

    const allSlots = Slots.generateDaySlots(settings);
    const { bookedMap, blockedSet } = Slots.getDayOccupancy(ui.availDate);

    gridEl.innerHTML = `
      <div class="slot-grid">
        ${allSlots.map((time) => {
          const appt = bookedMap.get(time);
          const isBlocked = blockedSet.has(time);

          if (appt) {
            return `
              <button type="button" class="aslot aslot-booked" data-avail-booked="${escapeHtml(appt.customerName)}" data-avail-time="${time}" title="Randevulu: ${escapeHtml(appt.customerName)} (${appt.startTime} – ${appt.endTime})">
                <span class="slot-time">${time}</span>
                <span class="aslot-sub">${escapeHtml(appt.customerName.split(' ')[0])}</span>
              </button>`;
          }

          if (isBlocked) {
            return `
              <button type="button" class="aslot aslot-blocked" data-avail-toggle="${time}" title="Müşterilere kapalı — açmak için tıklayın">
                <span class="slot-time">${time}</span>
                <span class="aslot-sub">Kapalı</span>
              </button>`;
          }

          return `
            <button type="button" class="aslot aslot-open" data-avail-toggle="${time}" title="Müşterilere açık — kapatmak için tıklayın">
              <span class="slot-time">${time}</span>
              <span class="aslot-sub">Açık</span>
            </button>`;
        }).join('')}
      </div>`;
  }

  /* ---------- Sekme 3: Hizmet & Fiyat Yönetimi ---------- */
  function renderServicesTab() {
    const listEl = $('#admin-services-list');
    if (!listEl) return;

    const services = Store.getServices({ onlyActive: false });
    if (!services.length) {
      listEl.innerHTML = '<div class="card col-span-full p-8 text-center text-sm text-zinc-400">Henüz kayıtlı hizmet bulunmuyor.</div>';
      return;
    }

    listEl.innerHTML = services.map((svc) => {
      const blocks = Slots.requiredBlocks(svc.duration);
      const isActive = svc.active !== false;
      return `
        <div class="card flex flex-col justify-between gap-4 p-5 ${isActive ? '' : 'opacity-60'}">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3.5">
              <span class="icon-badge !h-11 !w-11 shrink-0">${Utils.icon(svc.icon, 'h-5 w-5')}</span>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="font-bold text-white">${escapeHtml(svc.name)}</h3>
                  ${isActive ? '' : '<span class="badge badge-muted">Pasif</span>'}
                </div>
                <p class="mt-1 text-xs leading-relaxed text-zinc-400">${escapeHtml(svc.description || 'Açıklama girilmemiş.')}</p>
              </div>
            </div>
            <label class="flex items-center gap-2 text-xs text-zinc-400" title="Müşterilere göster/gizle">
              <input type="checkbox" class="toggle" data-svc-toggle="${escapeHtml(svc.id)}" ${isActive ? 'checked' : ''} />
            </label>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-4">
            <div class="flex items-center gap-3 text-sm">
              <span class="text-lg font-extrabold text-gold-300">${Utils.formatPrice(svc.price)}</span>
              <span class="text-zinc-600">•</span>
              <span class="text-zinc-300">${svc.duration} dk</span>
              <span class="chip">${blocks} slot (${blocks * 30} dk)</span>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" class="btn btn-outline btn-sm" data-svc-edit="${escapeHtml(svc.id)}">
                ${Utils.icon('edit', 'h-3.5 w-3.5')} Düzenle
              </button>
              <button type="button" class="btn btn-danger btn-sm" data-svc-delete="${escapeHtml(svc.id)}" aria-label="Hizmeti sil">
                ${Utils.icon('trash', 'h-3.5 w-3.5')}
              </button>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  function updateServiceBlockHint() {
    const dur = Number($('#svc-duration')?.value) || 0;
    const hint = $('#svc-block-hint');
    if (!hint) return;
    if (dur <= 0) {
      hint.textContent = 'Süre girildiğinde kaç adet 30 dakikalık blok kapatılacağı burada gösterilir.';
      return;
    }
    const blocks = Slots.requiredBlocks(dur);
    hint.innerHTML = blocks === 1
      ? `<b>${dur} dk</b> işlem süresi (30 dk ve altı) takvimde <b>1 adet 30 dakikalık slot</b> kapatır.`
      : `<b>${dur} dk</b> işlem süresi (30 dk üzeri) takvimde ardışık <b>${blocks} adet slot (toplam ${blocks * 30} dk)</b> kapatır.`;
  }

  function openServiceModal(serviceId = null) {
    ui.editingServiceId = serviceId;
    const svc = serviceId ? Store.getServiceById(serviceId) : null;

    const iconSelect = $('#svc-icon');
    if (iconSelect && !iconSelect.options.length) {
      iconSelect.innerHTML = SERVICE_ICONS.map((ic) => `<option value="${ic.value}">${ic.label}</option>`).join('');
    }

    $('#service-modal-title').textContent = svc ? 'Hizmeti Düzenle' : 'Yeni Hizmet Ekle';
    $('#svc-name').value = svc ? svc.name : '';
    $('#svc-duration').value = svc ? svc.duration : 30;
    $('#svc-price').value = svc ? svc.price : 250;
    $('#svc-icon').value = svc ? svc.icon : 'scissors';
    $('#svc-desc').value = svc ? svc.description : '';
    $('#svc-active').checked = svc ? svc.active !== false : true;

    updateServiceBlockHint();
    Utils.openModal('service-modal');
    setTimeout(() => $('#svc-name')?.focus(), 80);
  }

  /* ---------- Sekme 4: Çalışma Saatleri & Dükkan Ayarları ---------- */
  function renderSettingsTab() {
    const settings = Store.getSettings();
    const hourOptions = Slots.getSelectableHourOptions();

    const openSel = $('#set-open');
    const closeSel = $('#set-close');
    if (openSel) {
      openSel.innerHTML = hourOptions.slice(0, -2).map((t) => `<option value="${t}">${t}</option>`).join('');
      openSel.value = settings.openTime;
    }
    if (closeSel) {
      closeSel.innerHTML = hourOptions.slice(2).map((t) => `<option value="${t}">${t}</option>`).join('');
      closeSel.value = settings.closeTime;
    }

    const workdaysWrap = $('#set-workdays');
    if (workdaysWrap) {
      const ordered = [1, 2, 3, 4, 5, 6, 0];
      workdaysWrap.innerHTML = ordered.map((dow) => {
        const checked = settings.workDays.includes(dow);
        return `
          <label class="day-chip">
            <input type="checkbox" value="${dow}" ${checked ? 'checked' : ''} />
            <span>${Utils.DAY_SHORT[dow]}</span>
          </label>`;
      }).join('');
    }

    const addrEl = $('#set-address');
    const phoneEl = $('#set-phone');
    const instaEl = $('#set-instagram');
    if (addrEl) addrEl.value = settings.address || '';
    if (phoneEl) phoneEl.value = Utils.formatPhone(settings.phone || '');
    if (instaEl) instaEl.value = settings.instagram || '';
  }

  function switchTab(tabName) {
    ui.activeTab = tabName;
    $$('[data-admin-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.adminTab === tabName);
    });
    $$('[data-admin-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.adminPanel !== tabName);
    });
    refreshAll();
  }

  function refreshAll() {
    if (!isPanelVisible()) return;
    renderHeaderAndStats();
    if (ui.activeTab === 'appointments') renderAppointmentsTab();
    else if (ui.activeTab === 'availability') renderAvailabilityTab();
    else if (ui.activeTab === 'services') renderServicesTab();
    else if (ui.activeTab === 'settings') renderSettingsTab();
  }

  /* ---------- Olay Dinleyicileri ---------- */
  function bindEvents() {
    // Vitrin üzerindeki yönetici kilit butonları
    document.addEventListener('click', (e) => {
      if (e.target.closest('.js-admin-lock')) {
        requestAdminAccess();
      }
    });

    // Siteye Dön & Çıkış butonları
    $('#admin-view a[href="#top"]')?.addEventListener('click', (e) => {
      e.preventDefault();
      closePanel();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    $('#admin-logout')?.addEventListener('click', () => {
      Store.setAdminAuthenticated(false);
      closePanel();
      Utils.toast('Yönetici oturumu kapatıldı.', 'info');
    });

    // PIN Giriş Formu
    $('#login-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const pinInput = $('#login-pin');
      const errEl = $('#login-error');
      const val = pinInput?.value || '';

      if (Store.verifyPin(val)) {
        Store.setAdminAuthenticated(true);
        Utils.closeModal('login-modal');
        openPanel();
        Utils.toast('Yönetim paneline giriş yapıldı.', 'success');
      } else {
        if (errEl) {
          errEl.textContent = 'Hatalı PIN kodu girdiniz. Tekrar deneyin.';
          errEl.classList.remove('hidden');
        }
        const card = $('#login-modal .card');
        if (card) {
          card.classList.remove('shake');
          void card.offsetWidth;
          card.classList.add('shake');
        }
        pinInput?.select();
      }
    });

    // Sekme geçişleri
    $$('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.adminTab));
    });

    // Randevu filtreleri
    $('#filter-date')?.addEventListener('change', (e) => {
      ui.filterDate = e.target.value || '';
      renderAppointmentsTab();
    });
    $('#filter-status')?.addEventListener('change', (e) => {
      ui.filterStatus = e.target.value;
      renderAppointmentsTab();
    });
    $('#filter-search')?.addEventListener('input', (e) => {
      ui.filterSearch = e.target.value;
      renderAppointmentsTab();
    });
    $$('[data-quick-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.quickDate;
        const today = Utils.todayKey();
        ui.filterDate = mode === 'today' ? today : (mode === 'tomorrow' ? Utils.addDays(today, 1) : '');
        renderAppointmentsTab();
      });
    });

    // Randevu aksiyonları (Tamamlandı / İptal / Geri Aç / Sil)
    $('#admin-appointments-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-appt-action]');
      if (!btn) return;
      const action = btn.dataset.apptAction;
      const id = btn.dataset.apptId;
      const appt = Store.getAppointments().find((a) => a.id === id);
      if (!appt) return;

      if (action === 'complete') {
        Store.updateAppointmentStatus(id, 'completed');
        Utils.toast(`${appt.customerName} randevusu tamamlandı olarak işaretlendi.`, 'success');
      } else if (action === 'cancel') {
        const ok = await Utils.confirmDialog({
          title: 'Randevu İptal Edilsin mi?',
          message: `${appt.customerName} (${appt.startTime} – ${appt.endTime}) randevusu iptal edilecek ve ilgili saatler müşterilere tekrar açılacaktır.`,
          confirmText: 'İptal Et',
          danger: true
        });
        if (!ok) return;
        Store.updateAppointmentStatus(id, 'cancelled');
        Utils.toast('Randevu iptal edildi, saat blokları serbest bırakıldı.', 'info');
      } else if (action === 'activate') {
        // İptal edilmiş randevuyu geri açarken çakışma kontrolü yap
        const blockCount = appt.blockCount || Slots.requiredBlocks(appt.totalDuration);
        const check = Slots.canBook(appt.date, appt.startTime, blockCount, {
          ignoreAppointmentId: appt.id,
          allowPast: true
        });
        if (!check.ok) {
          Utils.toast(check.reason, 'error');
          return;
        }
        Store.updateAppointmentStatus(id, 'active');
        Utils.toast('Randevu tekrar bekleyen durumuna alındı.', 'success');
      } else if (action === 'delete') {
        const ok = await Utils.confirmDialog({
          title: 'Kayıt Silinsin mi?',
          message: `${appt.customerName} adına ait randevu kaydı kalıcı olarak silinecek.`,
          confirmText: 'Sil',
          danger: true
        });
        if (!ok) return;
        Store.deleteAppointment(id);
        Utils.toast('Randevu kaydı silindi.', 'info');
      }
    });

    // Müsaitlik (Manuel Slot Kapatma) kontrolleri
    $('#avail-date')?.addEventListener('change', (e) => {
      if (e.target.value) {
        ui.availDate = e.target.value;
        renderAvailabilityTab();
      }
    });
    $('#avail-prev')?.addEventListener('click', () => {
      ui.availDate = Utils.addDays(ui.availDate, -1);
      renderAvailabilityTab();
    });
    $('#avail-next')?.addEventListener('click', () => {
      ui.availDate = Utils.addDays(ui.availDate, 1);
      renderAvailabilityTab();
    });
    $('#avail-today')?.addEventListener('click', () => {
      ui.availDate = Utils.todayKey();
      renderAvailabilityTab();
    });

    $('#avail-grid')?.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-avail-toggle]');
      if (toggleBtn) {
        const time = toggleBtn.dataset.availToggle;
        const nowBlocked = Store.toggleBlockedSlot(ui.availDate, time);
        Utils.toast(
          nowBlocked ? `${time} saati müşterilere kapatıldı.` : `${time} saati tekrar randevuya açıldı.`,
          nowBlocked ? 'info' : 'success',
          2200
        );
        return;
      }
      const bookedBtn = e.target.closest('[data-avail-booked]');
      if (bookedBtn) {
        Utils.toast(
          `${bookedBtn.dataset.availTime} saatinde ${bookedBtn.dataset.availBooked} adına aktif randevu var.`,
          'info'
        );
      }
    });

    $('#avail-block-all')?.addEventListener('click', async () => {
      const settings = Store.getSettings();
      if (!Slots.isWorkDay(ui.availDate, settings)) return;
      const ok = await Utils.confirmDialog({
        title: 'Tüm Günü Kapat',
        message: `${Utils.formatDateLong(ui.availDate)} tarihindeki tüm boş saatler müşterilere kapatılacak. Mevcut randevular korunur.`,
        confirmText: 'Tümünü Kapat',
        danger: true
      });
      if (!ok) return;
      const allSlots = Slots.generateDaySlots(settings);
      const { bookedMap } = Slots.getDayOccupancy(ui.availDate);
      const toBlock = allSlots.filter((t) => !bookedMap.has(t));
      Store.setBlockedSlotsForDate(ui.availDate, toBlock);
      Utils.toast('Günün tüm boş saatleri kapatıldı.', 'info');
    });

    $('#avail-open-all')?.addEventListener('click', () => {
      Store.setBlockedSlotsForDate(ui.availDate, []);
      Utils.toast('Seçili gündeki tüm manuel kapatmalar kaldırıldı.', 'success');
    });

    // Hizmetler sekmesi
    $('#add-service-btn')?.addEventListener('click', () => openServiceModal(null));
    $('#svc-duration')?.addEventListener('input', updateServiceBlockHint);

    $('#admin-services-list')?.addEventListener('change', (e) => {
      const toggle = e.target.closest('[data-svc-toggle]');
      if (!toggle) return;
      Store.toggleServiceActive(toggle.dataset.svcToggle, toggle.checked);
      Utils.toast(toggle.checked ? 'Hizmet müşterilere açıldı.' : 'Hizmet vitrinden gizlendi.', 'info');
    });

    $('#admin-services-list')?.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-svc-edit]');
      if (editBtn) {
        openServiceModal(editBtn.dataset.svcEdit);
        return;
      }
      const delBtn = e.target.closest('[data-svc-delete]');
      if (delBtn) {
        const svc = Store.getServiceById(delBtn.dataset.svcDelete);
        if (!svc) return;
        const ok = await Utils.confirmDialog({
          title: 'Hizmet Silinsin mi?',
          message: `"${svc.name}" hizmeti listeden kalıcı olarak kaldırılacak.`,
          confirmText: 'Sil',
          danger: true
        });
        if (!ok) return;
        Store.deleteService(svc.id);
        Utils.toast('Hizmet silindi.', 'info');
      }
    });

    $('#service-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = String($('#svc-name')?.value || '').trim();
      const duration = Number($('#svc-duration')?.value);
      const price = Number($('#svc-price')?.value);
      const icon = $('#svc-icon')?.value || 'scissors';
      const description = String($('#svc-desc')?.value || '').trim();
      const active = Boolean($('#svc-active')?.checked);

      if (name.length < 2) {
        Utils.toast('Lütfen geçerli bir hizmet adı girin.', 'error');
        $('#svc-name')?.focus();
        return;
      }
      if (!Number.isFinite(duration) || duration < 5 || duration > 180) {
        Utils.toast('Hizmet süresi 5 ile 180 dakika arasında olmalıdır.', 'error');
        $('#svc-duration')?.focus();
        return;
      }
      if (!Number.isFinite(price) || price < 0) {
        Utils.toast('Lütfen geçerli bir fiyat girin.', 'error');
        $('#svc-price')?.focus();
        return;
      }

      Store.saveService({
        id: ui.editingServiceId,
        name,
        duration,
        price,
        icon,
        description,
        active
      });
      Utils.closeModal('service-modal');
      Utils.toast(ui.editingServiceId ? 'Hizmet bilgileri güncellendi.' : 'Yeni hizmet eklendi.', 'success');
    });

    // Ayarlar: Çalışma saatleri
    $('#settings-hours-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const openTime = $('#set-open')?.value || '09:00';
      const closeTime = $('#set-close')?.value || '21:00';
      if (Utils.timeToMin(closeTime) - Utils.timeToMin(openTime) < 60) {
        Utils.toast('Kapanış saati açılış saatinden en az 1 saat sonra olmalıdır.', 'error');
        return;
      }
      const workDays = $$('#set-workdays input:checked').map((cb) => Number(cb.value));
      if (!workDays.length) {
        Utils.toast('En az bir çalışma günü seçmelisiniz.', 'error');
        return;
      }
      Store.updateSettings({ openTime, closeTime, workDays });
      Utils.toast('Çalışma saatleri ve günleri kaydedildi.', 'success');
    });

    // Ayarlar: Dükkan bilgileri
    $('#set-phone')?.addEventListener('input', (e) => {
      e.target.value = Utils.formatPhone(e.target.value);
    });
    $('#settings-info-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const address = String($('#set-address')?.value || '').trim();
      const phone = String($('#set-phone')?.value || '').trim();
      const instagram = String($('#set-instagram')?.value || '').replace(/^@/, '').trim();
      if (!address) {
        Utils.toast('Lütfen dükkan adresini girin.', 'error');
        return;
      }
      if (!Utils.isValidPhone(phone)) {
        Utils.toast('Lütfen geçerli bir telefon numarası girin.', 'error');
        return;
      }
      Store.updateSettings({ address, phone: Utils.formatPhone(phone), instagram });
      Utils.toast('Dükkan iletişim bilgileri güncellendi.', 'success');
    });

    // Ayarlar: PIN değiştir
    $('#settings-pin-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const cur = String($('#pin-current')?.value || '').trim();
      const next = String($('#pin-new')?.value || '').trim();
      const conf = String($('#pin-confirm')?.value || '').trim();

      if (!Store.verifyPin(cur)) {
        Utils.toast('Mevcut PIN kodunu hatalı girdiniz.', 'error');
        return;
      }
      if (!/^\d{4,8}$/.test(next)) {
        Utils.toast('Yeni PIN 4 ile 8 hane arasında rakamlardan oluşmalıdır.', 'error');
        return;
      }
      if (next !== conf) {
        Utils.toast('Yeni PIN ve tekrarı birbiriyle eşleşmiyor.', 'error');
        return;
      }
      Store.updateSettings({ pin: next });
      $('#pin-current').value = '';
      $('#pin-new').value = '';
      $('#pin-confirm').value = '';
      Utils.toast('Yönetici PIN kodu başarıyla güncellendi.', 'success');
    });

    // Ayarlar: Örnek verilere sıfırla
    $('#reset-data-btn')?.addEventListener('click', async () => {
      const ok = await Utils.confirmDialog({
        title: 'Örnek Verilere Sıfırla',
        message: 'Tüm randevular, özel hizmetler ve ayarlar silinerek başlangıçtaki örnek veriler geri yüklenecek. Onaylıyor musunuz?',
        confirmText: 'Sıfırla',
        danger: true
      });
      if (!ok) return;
      Store.resetToDefaults();
      Utils.toast('Veriler varsayılan örnek duruma sıfırlandı.', 'info');
    });
  }

  function init() {
    bindEvents();
  }

  return { init, openPanel, closePanel, refreshAll, isPanelVisible };
})();
