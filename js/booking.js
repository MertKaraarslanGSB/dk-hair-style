/* =========================================================================
 * booking.js — 4 Adımlı Etkileşimli Müşteri Randevu Sihirbazı
 *
 * Adım 1: Hizmet Seçimi (çoklu seçim + canlı 30 dk blok hesaplaması)
 * Adım 2: Tarih Seçimi (etkileşimli takvim, geçmiş/kapalı/dolu gün koruması)
 * Adım 3: Akıllı Saat Tablosu (30 dk blok sistemi, ardışık slot önizleme & kilit)
 * Adım 4: Müşteri Bilgileri & Onay (doğrulama, bilet özeti, .ics takvim kaydı)
 * ========================================================================= */
const Booking = (() => {
  'use strict';

  const { $, $$, escapeHtml } = Utils;

  const STEPS = [
    { num: 1, short: 'Hizmet', title: 'Hizmet Seçimi' },
    { num: 2, short: 'Tarih', title: 'Tarih Seçimi' },
    { num: 3, short: 'Saat', title: 'Saat Seçimi' },
    { num: 4, short: 'Onay', title: 'Bilgiler & Onay' }
  ];

  const nowInit = new Date();
  const wizard = {
    step: 1,
    selectedServiceIds: new Set(),
    calYear: nowInit.getFullYear(),
    calMonth: nowInit.getMonth(),
    selectedDate: null,
    selectedTime: null,
    lastCreatedAppointment: null
  };

  /** Seçili aktif hizmetleri ve toplam süre/ücret/blok bilgilerini döndürür. */
  function getSelectionMetrics() {
    const activeServices = Store.getServices({ onlyActive: true });
    const activeIds = new Set(activeServices.map((s) => s.id));

    // Silinmiş veya pasife alınmış hizmetleri seçimden temizle
    Array.from(wizard.selectedServiceIds).forEach((id) => {
      if (!activeIds.has(id)) wizard.selectedServiceIds.delete(id);
    });

    const chosen = activeServices.filter((s) => wizard.selectedServiceIds.has(s.id));
    const totalDuration = chosen.reduce((sum, s) => sum + Number(s.duration || 0), 0);
    const totalPrice = chosen.reduce((sum, s) => sum + Number(s.price || 0), 0);
    const blockCount = Slots.requiredBlocks(totalDuration);

    return { activeServices, chosen, totalDuration, totalPrice, blockCount };
  }

  /** Seçilen hizmet değiştiğinde tarih/saat geçerliliğini yeniden doğrular. */
  function revalidateDateTime() {
    const { totalDuration, blockCount } = getSelectionMetrics();
    if (!totalDuration) {
      wizard.selectedTime = null;
      return;
    }
    if (wizard.selectedDate) {
      const dayEval = Slots.evaluateDay(wizard.selectedDate, totalDuration);
      if (dayEval.isPastDay || dayEval.isClosedDay || dayEval.availableCount === 0) {
        wizard.selectedDate = null;
        wizard.selectedTime = null;
        return;
      }
    }
    if (wizard.selectedDate && wizard.selectedTime) {
      const check = Slots.canBook(wizard.selectedDate, wizard.selectedTime, blockCount);
      if (!check.ok) {
        wizard.selectedTime = null;
      }
    }
  }

  /* ---------- Adım Çubuğu (Stepper) ---------- */
  function renderStepper() {
    const el = $('#booking-stepper');
    if (!el) return;

    el.innerHTML = STEPS.map((s, idx) => {
      const isCurrent = wizard.step === s.num;
      const isDone = wizard.step > s.num;
      const canJump = s.num < wizard.step;
      const stateCls = isCurrent ? 'is-current' : (isDone ? 'is-done' : '');

      const dotInner = isDone
        ? Utils.icon('check', 'h-4 w-4')
        : `<span class="text-sm font-bold">${s.num}</span>`;

      const bar = idx < STEPS.length - 1
        ? `<div class="step-bar ${isDone ? 'is-filled' : ''}"><span></span></div>`
        : '';

      return `
        <button type="button" class="step-item ${stateCls}" data-goto-step="${s.num}" ${canJump ? '' : 'disabled'}>
          <span class="step-dot">${dotInner}</span>
          <span class="hidden sm:block">
            <span class="block text-[10px] uppercase tracking-widest text-zinc-500">Adım ${s.num}</span>
            <span class="block text-xs font-semibold">${s.short}</span>
          </span>
        </button>
        ${bar}`;
    }).join('');
  }

  /* ---------- Adım 1: Hizmet Seçimi ---------- */
  function renderStepServices() {
    const listEl = $('#booking-services');
    const infoEl = $('#booking-duration-info');
    if (!listEl || !infoEl) return;

    const { activeServices, chosen, totalDuration, blockCount } = getSelectionMetrics();

    if (!activeServices.length) {
      listEl.innerHTML = '<p class="col-span-full rounded-xl border border-white/10 p-6 text-center text-sm text-zinc-400">Aktif hizmet bulunamadı.</p>';
      infoEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = activeServices.map((svc) => {
      const selected = wizard.selectedServiceIds.has(svc.id);
      const svcBlocks = Slots.requiredBlocks(svc.duration);
      return `
        <button type="button" class="select-card ${selected ? 'is-selected' : ''}" data-toggle-service="${escapeHtml(svc.id)}" aria-pressed="${selected}">
          <span class="icon-badge !h-11 !w-11 shrink-0">${Utils.icon(svc.icon, 'h-5 w-5')}</span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="truncate font-semibold text-white">${escapeHtml(svc.name)}</span>
              <span class="shrink-0 font-bold text-gold-300">${Utils.formatPrice(svc.price)}</span>
            </div>
            <div class="mt-1 flex items-center gap-2 text-xs text-zinc-400">
              <span>${Utils.formatDuration(svc.duration)}</span>
              <span class="text-zinc-600">•</span>
              <span class="text-zinc-500">${svcBlocks} slot (${svcBlocks * 30} dk)</span>
            </div>
          </div>
          <span class="check-box">${Utils.icon('check', 'h-3.5 w-3.5')}</span>
        </button>`;
    }).join('');

    if (!chosen.length) {
      infoEl.innerHTML = `
        <div class="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3.5 text-xs text-zinc-400">
          ${Utils.icon('info', 'h-4 w-4 shrink-0 text-gold-400')}
          <span>Devam etmek için lütfen en az bir hizmet seçin. 30 dk'ya kadar işlemler <b>1 blok</b>, 30 dk üzeri işlemler (35–60 dk) <b>ardışık 2 blok</b> kapatır.</span>
        </div>`;
      return;
    }

    const maxBars = Math.max(2, blockCount);
    const barsHtml = Array.from({ length: maxBars }, (_, i) => `<i class="${i < blockCount ? 'on' : ''}"></i>`).join('');
    const ruleExplanation = blockCount === 1
      ? `Toplam işlem süresi <b>${totalDuration} dk</b> (30 dk ve altı) olduğu için takvimde <b>1 adet 30 dakikalık slot</b> ayrılacaktır.`
      : `Toplam işlem süresi <b>${totalDuration} dk</b> (30 dk üzeri) olduğu için seçeceğiniz saatten itibaren <b>ardışık ${blockCount} adet slot (toplam ${blockCount * 30} dk)</b> otomatik olarak rezerve edilecektir.`;

    infoEl.innerHTML = `
      <div class="flex flex-col justify-between gap-3 rounded-xl border border-gold-500/25 bg-gold-500/[0.06] px-4 py-3.5 sm:flex-row sm:items-center">
        <div class="flex items-start gap-3 text-xs leading-relaxed text-zinc-200">
          ${Utils.icon('clock', 'mt-0.5 h-4 w-4 shrink-0 text-gold-300')}
          <span>${ruleExplanation}</span>
        </div>
        <div class="flex shrink-0 items-center gap-2 self-end sm:self-center">
          <div class="block-bar" aria-hidden="true">${barsHtml}</div>
          <span class="text-xs font-bold text-gold-200">${blockCount * 30} dk</span>
        </div>
      </div>`;
  }

  /* ---------- Adım 2: Etkileşimli Takvim ---------- */
  function renderStepCalendar() {
    const wrap = $('#booking-calendar');
    if (!wrap) return;

    const { totalDuration } = getSelectionMetrics();
    const durationForCalc = totalDuration || 30;
    const today = Utils.todayKey();
    const todayDate = Utils.fromDateKey(today);

    const year = wizard.calYear;
    const month = wizard.calMonth;
    const canPrevMonth = year > todayDate.getFullYear() || (year === todayDate.getFullYear() && month > todayDate.getMonth());
    const maxFutureDate = new Date(todayDate.getFullYear(), todayDate.getMonth() + 3, 1);
    const canNextMonth = new Date(year, month + 1, 1) <= maxFutureDate;

    // Ayın ilk günü (Pazartesi = 0 .. Pazar = 6 indeksine dönüştür)
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const weekdays = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

    // Hızlı tarih çipleri (ilk 4 açık & müsait gün)
    const quickDays = [];
    for (let offset = 0; offset < 14 && quickDays.length < 4; offset++) {
      const key = Utils.addDays(today, offset);
      const ev = Slots.evaluateDay(key, durationForCalc);
      if (!ev.isClosedDay && ev.availableCount > 0) {
        const rel = Utils.relativeDay(key);
        quickDays.push({
          key,
          label: rel ? `${rel} (${Utils.formatDateShort(key)})` : Utils.formatDateShort(key),
          availableCount: ev.availableCount
        });
      }
    }

    let cellsHtml = '';
    for (let i = 0; i < startOffset; i++) {
      cellsHtml += '<div aria-hidden="true"></div>';
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = Utils.toDateKey(new Date(year, month, day));
      const isToday = dateKey === today;
      const isSelected = dateKey === wizard.selectedDate;
      const ev = Slots.evaluateDay(dateKey, durationForCalc);

      let disabled = false;
      let cls = ['cal-day'];
      let meta = '';
      let dot = '';

      if (isToday) cls.push('is-today');
      if (isSelected) cls.push('is-selected');

      if (ev.isPastDay) {
        disabled = true;
      } else if (ev.isClosedDay) {
        disabled = true;
        cls.push('is-closed');
        meta = '<span class="cal-meta">Kapalı</span>';
      } else if (ev.availableCount === 0) {
        disabled = true;
        cls.push('is-full');
        meta = '<span class="cal-meta">Dolu</span>';
      } else if (ev.availableCount <= 4) {
        cls.push('is-few');
        meta = `<span class="cal-meta">${ev.availableCount} saat</span>`;
        dot = '<span class="cal-dot"></span>';
      } else {
        meta = `<span class="cal-meta">${ev.availableCount} müsait</span>`;
      }

      cellsHtml += `
        <button type="button" class="${cls.join(' ')}" data-cal-date="${dateKey}" ${disabled ? 'disabled' : ''} aria-label="${Utils.formatDateLong(dateKey)}">
          <span>${day}</span>
          ${meta}
          ${dot}
        </button>`;
    }

    wrap.innerHTML = `
      ${quickDays.length ? `
        <div class="mb-5 flex flex-wrap items-center gap-2">
          <span class="text-xs text-zinc-500">Hızlı seçim:</span>
          ${quickDays.map((q) => `
            <button type="button" class="btn btn-ghost btn-sm ${wizard.selectedDate === q.key ? 'is-active' : ''}" data-cal-date="${q.key}">
              ${escapeHtml(q.label)}
            </button>`).join('')}
        </div>` : ''}

      <div class="rounded-2xl border border-white/5 bg-black/25 p-4 sm:p-5">
        <div class="mb-4 flex items-center justify-between">
          <button type="button" class="btn btn-ghost btn-icon" data-cal-nav="-1" ${canPrevMonth ? '' : 'disabled'} aria-label="Önceki ay">
            ${Utils.icon('chevron-left', 'h-4 w-4')}
          </button>
          <h4 class="font-display text-base font-semibold tracking-wider text-gold-200 sm:text-lg">
            ${Utils.MONTHS[month]} ${year}
          </h4>
          <button type="button" class="btn btn-ghost btn-icon" data-cal-nav="1" ${canNextMonth ? '' : 'disabled'} aria-label="Sonraki ay">
            ${Utils.icon('chevron-right', 'h-4 w-4')}
          </button>
        </div>

        <div class="cal-grid">
          ${weekdays.map((w) => `<div class="cal-weekday">${w}</div>`).join('')}
          ${cellsHtml}
        </div>
      </div>`;
  }

  /* ---------- Adım 3: Akıllı 30 Dakikalık Saat Tablosu ---------- */
  function renderStepSlots() {
    const subEl = $('#booking-slot-subtitle');
    const container = $('#booking-slots');
    if (!container || !subEl) return;

    const { totalDuration, blockCount } = getSelectionMetrics();
    if (!wizard.selectedDate) {
      subEl.textContent = 'Lütfen önce bir tarih seçin.';
      container.innerHTML = '';
      return;
    }

    const ev = Slots.evaluateDay(wizard.selectedDate, totalDuration || 30);
    const blockDesc = blockCount > 1
      ? `Seçiminiz (${totalDuration} dk) için başlangıç saatinden itibaren ardışık ${blockCount} slot (${blockCount * 30} dk) otomatik kapatılır.`
      : `Seçiminiz (${totalDuration} dk) için 1 adet 30 dakikalık slot ayrılır.`;

    subEl.innerHTML = `<b class="text-gold-200">${escapeHtml(Utils.formatDateLong(wizard.selectedDate))}</b> — ${blockDesc}`;

    if (ev.isClosedDay || !ev.slots.length) {
      container.innerHTML = '<div class="rounded-xl border border-white/10 p-8 text-center text-sm text-zinc-400">Seçilen tarihte dükkanımız kapalıdır.</div>';
      return;
    }

    if (ev.availableCount === 0) {
      container.innerHTML = `
        <div class="rounded-xl border border-red-500/25 bg-red-500/5 p-8 text-center">
          <p class="font-semibold text-red-300">Bu tarihte ${blockCount * 30} dakikalık işlem için uygun ardışık saat kalmadı.</p>
          <p class="mt-1 text-xs text-zinc-400">Lütfen geri dönerek farklı bir gün seçin.</p>
        </div>`;
      return;
    }

    const selectedCovered = wizard.selectedTime
      ? Slots.consecutiveSlots(wizard.selectedTime, blockCount)
      : [];
    const selectedSet = new Set(selectedCovered);

    const groups = [
      { key: 'morning', title: 'Sabah Saatleri (09:00 – 11:30)' },
      { key: 'afternoon', title: 'Öğleden Sonra (12:00 – 16:30)' },
      { key: 'evening', title: 'Akşam Saatleri (17:00 ve sonrası)' }
    ];

    container.innerHTML = groups.map((grp) => {
      const items = ev.slots.filter((s) => s.period === grp.key);
      if (!items.length) return '';

      const buttonsHtml = items.map((s) => {
        const isSelectedSlot = selectedSet.has(s.time);
        const selIndex = selectedCovered.indexOf(s.time);
        let subLabel = s.label;
        if (isSelectedSlot) {
          subLabel = blockCount > 1
            ? (selIndex === 0 ? 'Başlangıç' : `${selIndex + 1}. Blok`)
            : 'Seçildi';
        }

        const tooltip = {
          available: `${s.time} – ${s.endTime} (${blockCount * 30} dk)`,
          booked: `${s.time} saati dolu (önceden randevu alınmış)`,
          blocked: `${s.time} saati berber tarafından kapatılmış`,
          insufficient: `Ardışık ${blockCount * 30} dk için sonraki saat dolu/kapalı veya mesai bitimi`,
          past: `${s.time} saati geçti`
        }[s.state] || s.time;

        return `
          <button
            type="button"
            class="slot slot-${s.state} ${isSelectedSlot ? 'slot-selected' : ''}"
            data-slot-time="${s.time}"
            data-covered="${s.coveredTimes.join(',')}"
            title="${escapeHtml(tooltip)}"
            ${s.selectable ? '' : 'disabled'}
          >
            <span class="slot-time">${s.time}</span>
            <span class="slot-sub">${escapeHtml(subLabel)}</span>
          </button>`;
      }).join('');

      return `
        <div class="mb-6 last:mb-0">
          <div class="slot-group-title">${grp.title}</div>
          <div class="slot-grid">${buttonsHtml}</div>
        </div>`;
    }).join('');
  }

  /* ---------- Adım 4: Müşteri Bilgileri & Özet Kontrol ---------- */
  function renderStepConfirm() {
    const recapEl = $('#booking-recap');
    if (!recapEl) return;

    const { chosen, totalDuration, totalPrice, blockCount } = getSelectionMetrics();
    if (!chosen.length || !wizard.selectedDate || !wizard.selectedTime) {
      recapEl.innerHTML = '';
      return;
    }

    const endTime = Slots.slotEndTime(wizard.selectedTime, blockCount);
    const slotList = Slots.consecutiveSlots(wizard.selectedTime, blockCount).join(', ');

    recapEl.innerHTML = `
      <div class="rounded-2xl border border-gold-500/25 bg-gold-500/[0.05] p-4 sm:p-5">
        <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <span class="text-xs font-semibold uppercase tracking-widest text-gold-300">Randevu Özeti</span>
          <span class="badge badge-active">${blockCount} Blok · ${blockCount * 30} dk</span>
        </div>
        <div class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <span class="block text-xs text-zinc-500">Seçilen Hizmet(ler)</span>
            <span class="font-semibold text-white">${chosen.map((s) => escapeHtml(s.name)).join(' + ')}</span>
          </div>
          <div>
            <span class="block text-xs text-zinc-500">Tarih &amp; Saat Aralığı</span>
            <span class="font-semibold text-gold-200">${escapeHtml(Utils.formatDateLong(wizard.selectedDate))} · ${wizard.selectedTime} – ${endTime}</span>
          </div>
          <div>
            <span class="block text-xs text-zinc-500">Kapatılacak Slotlar</span>
            <span class="text-xs font-medium text-zinc-300">${slotList} (İşlem: ~${totalDuration} dk)</span>
          </div>
          <div>
            <span class="block text-xs text-zinc-500">Toplam Ücret</span>
            <span class="text-base font-extrabold text-gold-gradient">${Utils.formatPrice(totalPrice)}</span>
          </div>
        </div>
      </div>`;
  }

  /* ---------- Sağ Sütun Canlı Özet Kartı & Alt Butonlar ---------- */
  function renderSidebarAndFooter() {
    const summaryEl = $('#booking-summary');
    const prevBtn = $('#booking-prev');
    const nextBtn = $('#booking-next');
    const hintEl = $('#booking-hint');

    const { chosen, totalDuration, totalPrice, blockCount } = getSelectionMetrics();
    const endTime = wizard.selectedTime && blockCount
      ? Slots.slotEndTime(wizard.selectedTime, blockCount)
      : null;

    if (summaryEl) {
      summaryEl.innerHTML = `
        <div class="flex items-center justify-between border-b border-white/5 pb-4">
          <h3 class="font-display text-sm font-semibold tracking-[0.18em] text-gold-200">RANDEVU ÖZETİ</h3>
          ${blockCount ? `<span class="badge badge-active">${blockCount} Slot</span>` : ''}
        </div>

        <div class="mt-4 space-y-4 text-sm">
          <div>
            <span class="block text-xs uppercase tracking-wider text-zinc-500">Hizmetler</span>
            ${chosen.length
              ? `<ul class="mt-2 space-y-1.5">
                  ${chosen.map((s) => `
                    <li class="flex items-center justify-between gap-2 text-zinc-200">
                      <span class="truncate">${escapeHtml(s.name)} <small class="text-zinc-500">(${s.duration} dk)</small></span>
                      <span class="shrink-0 font-semibold text-gold-300">${Utils.formatPrice(s.price)}</span>
                    </li>`).join('')}
                 </ul>`
              : '<p class="mt-1 text-zinc-500">Henüz hizmet seçilmedi</p>'}
          </div>

          <div class="border-t border-white/5 pt-3">
            <span class="block text-xs uppercase tracking-wider text-zinc-500">Tarih</span>
            <p class="mt-1 font-medium ${wizard.selectedDate ? 'text-white' : 'text-zinc-500'}">
              ${wizard.selectedDate ? escapeHtml(Utils.formatDateLong(wizard.selectedDate)) : 'Seçilmedi'}
            </p>
          </div>

          <div class="border-t border-white/5 pt-3">
            <span class="block text-xs uppercase tracking-wider text-zinc-500">Saat &amp; Süre</span>
            <p class="mt-1 font-medium ${wizard.selectedTime ? 'text-gold-200' : 'text-zinc-500'}">
              ${wizard.selectedTime && endTime
                ? `${wizard.selectedTime} – ${endTime} <span class="text-xs text-zinc-400">(${blockCount}×30 dk blok)</span>`
                : (totalDuration ? `Yaklaşık ${totalDuration} dk (${blockCount} blok)` : 'Seçilmedi')}
            </p>
          </div>

          <div class="flex items-center justify-between border-t border-gold-500/20 pt-4">
            <span class="font-semibold text-zinc-300">Toplam Tutar</span>
            <span class="text-2xl font-extrabold text-gold-gradient">${Utils.formatPrice(totalPrice)}</span>
          </div>
        </div>`;
    }

    if (prevBtn) {
      prevBtn.disabled = wizard.step === 1;
      prevBtn.classList.toggle('invisible', wizard.step === 1);
    }

    if (nextBtn) {
      let canContinue = false;
      let labelHtml = '';
      let hintText = '';

      if (wizard.step === 1) {
        canContinue = chosen.length > 0;
        labelHtml = `Tarih Seçimine Geç ${Utils.icon('chevron-right', 'h-4 w-4')}`;
        hintText = chosen.length ? `${chosen.length} hizmet seçildi · ${totalDuration} dk` : 'En az 1 hizmet seçin';
      } else if (wizard.step === 2) {
        canContinue = Boolean(wizard.selectedDate);
        labelHtml = `Saat Seçimine Geç ${Utils.icon('chevron-right', 'h-4 w-4')}`;
        hintText = wizard.selectedDate ? Utils.formatDateLong(wizard.selectedDate) : 'Takvimden bir gün seçin';
      } else if (wizard.step === 3) {
        canContinue = Boolean(wizard.selectedTime);
        labelHtml = `Bilgileri Gir ${Utils.icon('chevron-right', 'h-4 w-4')}`;
        hintText = wizard.selectedTime ? `Seçilen saat: ${wizard.selectedTime} – ${endTime}` : 'Uygun bir saat kutusu seçin';
      } else {
        canContinue = true;
        labelHtml = `${Utils.icon('check', 'h-4 w-4')} Randevuyu Onayla`;
        hintText = 'Bilgilerinizi kontrol edip onaylayın';
      }

      nextBtn.disabled = !canContinue;
      nextBtn.classList.toggle('is-pulsing', wizard.step === 4);
      nextBtn.innerHTML = labelHtml;
      if (hintEl) hintEl.textContent = hintText;
    }
  }

  /** Aktif adımı ve ilgili tüm bileşenleri çizer. */
  function render({ animatePanel = false } = {}) {
    revalidateDateTime();
    renderStepper();

    $$('.step-panel').forEach((panel) => {
      const pNum = Number(panel.dataset.stepPanel);
      const active = pNum === wizard.step;
      panel.classList.toggle('hidden', !active);
      if (active && animatePanel) {
        panel.classList.remove('panel-enter');
        void panel.offsetWidth;
        panel.classList.add('panel-enter');
      }
    });

    if (wizard.step === 1) renderStepServices();
    else if (wizard.step === 2) renderStepCalendar();
    else if (wizard.step === 3) renderStepSlots();
    else if (wizard.step === 4) renderStepConfirm();

    renderSidebarAndFooter();
  }

  function goToStep(nextStep) {
    wizard.step = Math.max(1, Math.min(4, nextStep));
    render({ animatePanel: true });
  }

  /* ---------- Form Doğrulama ve Randevu Kaydı ---------- */
  function setFieldError(inputId, message) {
    const input = document.getElementById(inputId);
    const err = $(`[data-error-for="${inputId}"]`);
    if (input) input.classList.toggle('is-invalid', Boolean(message));
    if (err) {
      err.textContent = message || '';
      err.classList.toggle('hidden', !message);
    }
  }

  function submitBooking() {
    const nameInput = $('#customer-name');
    const phoneInput = $('#customer-phone');
    const noteInput = $('#customer-note');

    const rawName = String(nameInput?.value || '').trim().replace(/\s+/g, ' ');
    const rawPhone = String(phoneInput?.value || '').trim();
    const rawNote = String(noteInput?.value || '').trim();

    let valid = true;
    if (rawName.length < 3) {
      setFieldError('customer-name', 'Lütfen adınızı ve soyadınızı girin (en az 3 karakter).');
      valid = false;
    } else {
      setFieldError('customer-name', '');
    }

    if (!Utils.isValidPhone(rawPhone)) {
      setFieldError('customer-phone', 'Lütfen geçerli bir cep telefonu girin (Örn: 0532 123 45 67).');
      valid = false;
    } else {
      setFieldError('customer-phone', '');
    }

    if (!valid) {
      Utils.toast('Lütfen iletişim bilgilerinizi kontrol edin.', 'error');
      return;
    }

    const { chosen, totalDuration, totalPrice, blockCount } = getSelectionMetrics();
    if (!chosen.length || !wizard.selectedDate || !wizard.selectedTime) {
      Utils.toast('Eksik randevu bilgisi. Lütfen adımları kontrol edin.', 'error');
      goToStep(1);
      return;
    }

    // Son an çakışma denetimi
    const check = Slots.canBook(wizard.selectedDate, wizard.selectedTime, blockCount);
    if (!check.ok) {
      Utils.toast(check.reason, 'error');
      wizard.selectedTime = null;
      goToStep(3);
      return;
    }

    const created = Store.addAppointment({
      customerName: rawName,
      customerPhone: rawPhone,
      note: rawNote,
      serviceIds: chosen.map((s) => s.id),
      serviceNames: chosen.map((s) => s.name),
      totalDuration,
      totalPrice,
      date: wizard.selectedDate,
      startTime: wizard.selectedTime,
      endTime: check.endTime,
      blockCount,
      slots: check.slots
    });

    wizard.lastCreatedAppointment = created;
    showSuccessModal(created);

    // Formu ve sihirbazı yeni randevuya hazırla
    if (nameInput) nameInput.value = '';
    if (phoneInput) phoneInput.value = '';
    if (noteInput) noteInput.value = '';
    wizard.selectedServiceIds.clear();
    wizard.selectedDate = null;
    wizard.selectedTime = null;
    wizard.step = 1;
    render();
  }

  /** Başarılı randevu sonrası bilet görünümlü onay modalını açar. */
  function showSuccessModal(appt) {
    const ticket = $('#success-ticket');
    if (ticket) {
      ticket.innerHTML = `
        <div class="flex items-center justify-between">
          <span class="text-xs uppercase tracking-widest text-zinc-400">Randevu Kodu</span>
          <span class="font-mono text-sm font-bold text-gold-300">${escapeHtml(appt.id)}</span>
        </div>
        <div class="ticket-sep"></div>
        <div class="space-y-1">
          <div class="ticket-row"><span>Müşteri</span><span>${escapeHtml(appt.customerName)}</span></div>
          <div class="ticket-row"><span>Telefon</span><span>${escapeHtml(appt.customerPhone)}</span></div>
          <div class="ticket-row"><span>Hizmet(ler)</span><span>${appt.serviceNames.map(escapeHtml).join(', ')}</span></div>
          <div class="ticket-row"><span>Tarih</span><span>${escapeHtml(Utils.formatDateLong(appt.date))}</span></div>
          <div class="ticket-row"><span>Saat Aralığı</span><span class="!text-gold-200">${appt.startTime} – ${appt.endTime} (${appt.blockCount} blok)</span></div>
          <div class="ticket-row"><span>Toplam Tutar</span><span class="!text-gold-300">${Utils.formatPrice(appt.totalPrice)}</span></div>
        </div>`;
    }
    Utils.openModal('success-modal');
  }

  /** Oluşturulan randevu için .ics takvim dosyası indirir. */
  function downloadCalendarIcs() {
    const appt = wizard.lastCreatedAppointment;
    if (!appt) return;
    const settings = Store.getSettings();
    const dtCompact = appt.date.replace(/-/g, '');
    const startCompact = `${dtCompact}T${appt.startTime.replace(':', '')}00`;
    const endCompact = `${dtCompact}T${appt.endTime.replace(':', '')}00`;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//DK Hair Style//Randevu//TR',
      'BEGIN:VEVENT',
      `UID:${appt.id}@dkhairstyle.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${startCompact}`,
      `DTEND:${endCompact}`,
      `SUMMARY:${settings.shopName} - ${appt.serviceNames.join(', ')}`,
      `LOCATION:${settings.address}`,
      `DESCRIPTION:Randevu Kodu: ${appt.id} | Tutar: ${appt.totalPrice} TL | Tel: ${settings.phone}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${appt.id}-randevu.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    Utils.toast('Takvim dosyası indirildi.', 'info');
  }

  /** Vitrin hizmet kartından tıklanınca ilgili hizmeti seçip 1. adıma odaklanır. */
  function preselectService(serviceId) {
    wizard.selectedServiceIds.clear();
    wizard.selectedServiceIds.add(serviceId);
    wizard.step = 1;
    render({ animatePanel: true });
  }

  /* ---------- Olay Dinleyicileri ---------- */
  function bindEvents() {
    // Üst adım göstergesinden önceki adımlara dönüş
    $('#booking-stepper')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-goto-step]');
      if (!btn || btn.disabled) return;
      goToStep(Number(btn.dataset.gotoStep));
    });

    // Adım 1: Hizmet kartı seç/kaldır
    $('#booking-services')?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-toggle-service]');
      if (!card) return;
      const id = card.dataset.toggleService;
      if (wizard.selectedServiceIds.has(id)) {
        wizard.selectedServiceIds.delete(id);
      } else {
        wizard.selectedServiceIds.add(id);
      }
      render();
    });

    // Adım 2: Takvim ay değiştirme ve gün seçimi
    $('#booking-calendar')?.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-cal-nav]');
      if (nav && !nav.disabled) {
        const delta = Number(nav.dataset.calNav);
        const d = new Date(wizard.calYear, wizard.calMonth + delta, 1);
        wizard.calYear = d.getFullYear();
        wizard.calMonth = d.getMonth();
        renderStepCalendar();
        return;
      }

      const dayBtn = e.target.closest('[data-cal-date]');
      if (dayBtn && !dayBtn.disabled) {
        const picked = dayBtn.dataset.calDate;
        if (wizard.selectedDate !== picked) {
          wizard.selectedDate = picked;
          wizard.selectedTime = null;
          const d = Utils.fromDateKey(picked);
          wizard.calYear = d.getFullYear();
          wizard.calMonth = d.getMonth();
        }
        render();
      }
    });

    // Adım 3: Saat seçimi + çok bloklu işlemlerde ardışık kutu önizlemesi (hover)
    const slotsWrap = $('#booking-slots');
    if (slotsWrap) {
      slotsWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-slot-time]');
        if (!btn || btn.disabled) return;
        wizard.selectedTime = btn.dataset.slotTime;
        render();
      });

      slotsWrap.addEventListener('mouseover', (e) => {
        const btn = e.target.closest('.slot-available[data-covered]');
        $$('.slot.slot-preview', slotsWrap).forEach((el) => el.classList.remove('slot-preview'));
        if (!btn || btn.disabled) return;
        const covered = btn.dataset.covered.split(',');
        covered.forEach((t) => {
          const peer = slotsWrap.querySelector(`[data-slot-time="${t}"]`);
          if (peer && !peer.classList.contains('slot-selected')) peer.classList.add('slot-preview');
        });
      });

      slotsWrap.addEventListener('mouseleave', () => {
        $$('.slot.slot-preview', slotsWrap).forEach((el) => el.classList.remove('slot-preview'));
      });
    }

    // Adım 4: Canlı telefon maskesi ve hata temizleme
    const phoneInput = $('#customer-phone');
    phoneInput?.addEventListener('input', () => {
      phoneInput.value = Utils.formatPhone(phoneInput.value);
      if (Utils.isValidPhone(phoneInput.value)) setFieldError('customer-phone', '');
    });
    $('#customer-name')?.addEventListener('input', (e) => {
      if (e.target.value.trim().length >= 3) setFieldError('customer-name', '');
    });
    $('#booking-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (wizard.step === 4) submitBooking();
    });

    // İleri / Geri butonları
    $('#booking-prev')?.addEventListener('click', () => {
      if (wizard.step > 1) goToStep(wizard.step - 1);
    });

    $('#booking-next')?.addEventListener('click', () => {
      if (wizard.step < 4) {
        // Adım 2'ye ilk kez geçerken henüz gün seçilmemişse takvimi bugünün ayına hizala
        if (wizard.step === 1 && !wizard.selectedDate) {
          const t = Utils.fromDateKey(Utils.todayKey());
          wizard.calYear = t.getFullYear();
          wizard.calMonth = t.getMonth();
        }
        goToStep(wizard.step + 1);
      } else {
        submitBooking();
      }
    });

    // Takvime ekle (.ics)
    $('#success-ics')?.addEventListener('click', downloadCalendarIcs);
  }

  function init() {
    bindEvents();
    render();
  }

  return { init, render, preselectService };
})();
