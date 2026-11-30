/* =========================================================================
 * slots.js — 30 Dakikalık Akıllı Blok & Çakışma Motoru
 *
 * KRİTİK MANTIK:
 * - Çalışma saatleri 30'ar dakikalık slotlara bölünür (09:00, 09:30, 10:00...).
 * - İşlem süresi <= 30 dk ise: 1 slot (30 dk) rezerve edilir.
 * - İşlem süresi > 30 dk ise (örn. 35–60 dk -> 2 slot, 65–90 dk -> 3 slot):
 *   seçilen başlangıç saatinden itibaren ardışık Math.ceil(süre / 30) adet
 *   slot otomatik olarak kapatılır.
 * - Başlangıç saatinden itibaren gereken ardışık slotlardan herhangi biri
 *   önceden alınmışsa, berber tarafından kapatılmışsa veya mesai bitimini
 *   aşıyorsa çakışmaya kesinlikle izin verilmez.
 * ========================================================================= */
const Slots = (() => {
  'use strict';

  const SLOT_MINUTES = 30;

  /** Toplam işlem süresinin (dk) kaç adet 30 dk'lık slot gerektirdiğini hesaplar. */
  function requiredBlocks(durationMinutes) {
    const d = Number(durationMinutes) || 0;
    if (d <= 0) return 0;
    return Math.max(1, Math.ceil(d / SLOT_MINUTES));
  }

  /** Başlangıç saatinden itibaren ardışık slot saatlerini üretir. Örn: ('14:00', 2) -> ['14:00', '14:30'] */
  function consecutiveSlots(startTime, blockCount) {
    const startMin = Utils.timeToMin(startTime);
    const count = Math.max(1, Number(blockCount) || 1);
    const result = [];
    for (let i = 0; i < count; i++) {
      result.push(Utils.minToTime(startMin + i * SLOT_MINUTES));
    }
    return result;
  }

  /** Başlangıç saati ve blok sayısına göre bitiş saatini döndürür. Örn: ('14:00', 2) -> '15:00' */
  function slotEndTime(startTime, blockCount) {
    return Utils.minToTime(Utils.timeToMin(startTime) + Math.max(1, Number(blockCount) || 1) * SLOT_MINUTES);
  }

  /** Açılış ve kapanış saatleri arasındaki tüm 30 dk'lık slot başlangıçlarını döndürür. */
  function generateDaySlots(settings = Store.getSettings()) {
    const openMin = Utils.timeToMin(settings.openTime || '09:00');
    const closeMin = Utils.timeToMin(settings.closeTime || '21:00');
    const list = [];
    for (let m = openMin; m + SLOT_MINUTES <= closeMin; m += SLOT_MINUTES) {
      list.push(Utils.minToTime(m));
    }
    return list;
  }

  /** Verilen tarihin dükkanın çalışma günlerinden biri olup olmadığını kontrol eder. */
  function isWorkDay(dateKey, settings = Store.getSettings()) {
    const dow = Utils.fromDateKey(dateKey).getDay();
    return Array.isArray(settings.workDays) && settings.workDays.includes(dow);
  }

  /** Saat dilimine göre günün bölümünü döndürür (gruplu gösterim için). */
  function getPeriod(slotTime) {
    const min = Utils.timeToMin(slotTime);
    if (min < 12 * 60) return 'morning';
    if (min < 17 * 60) return 'afternoon';
    return 'evening';
  }

  /**
   * Belirli bir gündeki dolu (randevulu) ve manuel kapatılmış slot haritasını çıkarır.
   * İptal edilmiş ('cancelled') randevular slotları meşgul etmez.
   */
  function getDayOccupancy(dateKey, { ignoreAppointmentId = null } = {}) {
    const bookedMap = new Map();
    const appointments = Store.getAppointmentsByDate(dateKey);

    appointments.forEach((appt) => {
      if (appt.status === 'cancelled') return;
      if (ignoreAppointmentId && appt.id === ignoreAppointmentId) return;
      const slots = Array.isArray(appt.slots) && appt.slots.length
        ? appt.slots
        : consecutiveSlots(appt.startTime, appt.blockCount || requiredBlocks(appt.totalDuration));
      slots.forEach((t) => bookedMap.set(t, appt));
    });

    const blockedSet = new Set(Store.getBlockedSlots(dateKey));
    return { bookedMap, blockedSet };
  }

  /**
   * Seçilen tarih ve işlem süresi için günün tüm 30 dk'lık slotlarını değerlendirir.
   * Hem takvim doluluk göstergesi hem de Adım 3 Akıllı Saat Tablosu bu fonksiyonu kullanır.
   */
  function evaluateDay(dateKey, durationMinutes = SLOT_MINUTES) {
    const settings = Store.getSettings();
    const today = Utils.todayKey();
    const isPastDay = dateKey < today;
    const isToday = dateKey === today;
    const nowMin = Utils.nowMinutes();
    const closedDay = !isWorkDay(dateKey, settings);
    const blockCount = Math.max(1, requiredBlocks(durationMinutes));

    const allTimes = generateDaySlots(settings);
    const validSet = new Set(allTimes);
    const { bookedMap, blockedSet } = getDayOccupancy(dateKey);

    if (closedDay) {
      return {
        dateKey,
        isClosedDay: true,
        isPastDay,
        blockCount,
        totalCount: allTimes.length,
        availableCount: 0,
        slots: []
      };
    }

    let availableCount = 0;

    const slots = allTimes.map((time) => {
      const startMin = Utils.timeToMin(time);
      const period = getPeriod(time);
      const bookedAppt = bookedMap.get(time) || null;
      const isBlocked = blockedSet.has(time);
      const isPastSlot = isPastDay || (isToday && startMin <= nowMin);
      const coveredTimes = consecutiveSlots(time, blockCount);
      const endTime = slotEndTime(time, blockCount);

      // 1) Randevulu slot -> kırmızı / Dolu
      if (bookedAppt) {
        return {
          time,
          endTime,
          period,
          state: 'booked',
          label: 'Dolu',
          selectable: false,
          coveredTimes: [time],
          appointment: bookedAppt
        };
      }

      // 2) Berber tarafından manuel kapatılmış slot -> kırmızı / Kapalı
      if (isBlocked) {
        return {
          time,
          endTime,
          period,
          state: 'blocked',
          label: 'Kapalı',
          selectable: false,
          coveredTimes: [time],
          appointment: null
        };
      }

      // 3) Geçmiş saat -> pasif
      if (isPastSlot) {
        return {
          time,
          endTime,
          period,
          state: 'past',
          label: 'Geçti',
          selectable: false,
          coveredTimes: [time],
          appointment: null
        };
      }

      // 4) Çoklu blok kontrolü: ardışık slotların tamamı mesai içinde ve boş mu?
      const fitsAllConsecutive = coveredTimes.every(
        (t) => validSet.has(t) && !bookedMap.has(t) && !blockedSet.has(t)
      );

      if (!fitsAllConsecutive) {
        return {
          time,
          endTime,
          period,
          state: 'insufficient',
          label: `${blockCount * 30} dk sığmaz`,
          selectable: false,
          coveredTimes,
          appointment: null
        };
      }

      // 5) Tamamen müsait!
      availableCount++;
      return {
        time,
        endTime,
        period,
        state: 'available',
        label: blockCount > 1 ? `${blockCount} blok` : 'Müsait',
        selectable: true,
        coveredTimes,
        appointment: null
      };
    });

    return {
      dateKey,
      isClosedDay: false,
      isPastDay,
      blockCount,
      totalCount: allTimes.length,
      availableCount,
      slots
    };
  }

  /**
   * Kayıt veya yeniden aktifleştirme öncesinde kesin çakışma kontrolü yapar.
   */
  function canBook(dateKey, startTime, blockCount, { ignoreAppointmentId = null, allowPast = false } = {}) {
    const settings = Store.getSettings();
    const today = Utils.todayKey();

    if (!dateKey || !startTime) {
      return { ok: false, reason: 'Lütfen tarih ve saat seçin.' };
    }
    if (!allowPast && dateKey < today) {
      return { ok: false, reason: 'Geçmiş bir tarihe randevu oluşturulamaz.' };
    }
    if (!isWorkDay(dateKey, settings)) {
      return { ok: false, reason: 'Seçilen günde dükkanımız kapalıdır.' };
    }

    const validSet = new Set(generateDaySlots(settings));
    const needed = consecutiveSlots(startTime, blockCount);
    const endTime = slotEndTime(startTime, blockCount);

    if (!allowPast && dateKey === today && Utils.timeToMin(startTime) <= Utils.nowMinutes()) {
      return { ok: false, reason: 'Seçilen saat geride kaldı. Lütfen ileri bir saat seçin.' };
    }

    const { bookedMap, blockedSet } = getDayOccupancy(dateKey, { ignoreAppointmentId });

    for (const slot of needed) {
      if (!validSet.has(slot)) {
        return { ok: false, reason: `Seçilen işlem süresi (${blockCount * 30} dk) kapanış saatini aşıyor.` };
      }
      if (bookedMap.has(slot)) {
        return { ok: false, reason: `${slot} saati başka bir randevu ile dolu olduğu için çakışma engellendi.` };
      }
      if (blockedSet.has(slot)) {
        return { ok: false, reason: `${slot} saati berber tarafından kapatılmış durumda.` };
      }
    }

    return { ok: true, slots: needed, endTime };
  }

  /** Dükkanın şu an açık olup olmadığını döndürür. */
  function isShopOpenNow(settings = Store.getSettings()) {
    const today = Utils.todayKey();
    if (!isWorkDay(today, settings)) return false;
    const now = Utils.nowMinutes();
    return now >= Utils.timeToMin(settings.openTime) && now < Utils.timeToMin(settings.closeTime);
  }

  /** Ayarlar ekranı için 06:00 – 23:30 arası 30 dk adımlı saat seçenekleri. */
  function getSelectableHourOptions() {
    const opts = [];
    for (let m = 6 * 60; m <= 23 * 60 + 30; m += SLOT_MINUTES) {
      opts.push(Utils.minToTime(m));
    }
    return opts;
  }

  return {
    SLOT_MINUTES,
    requiredBlocks,
    consecutiveSlots,
    slotEndTime,
    generateDaySlots,
    isWorkDay,
    getDayOccupancy,
    evaluateDay,
    canBook,
    isShopOpenNow,
    getSelectableHourOptions
  };
})();
