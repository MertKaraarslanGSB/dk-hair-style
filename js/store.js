/* =========================================================================
 * store.js — Uygulama Veri Katmanı (localStorage + Pub/Sub)
 * Hizmetler, randevular, manuel kapatılan saatler, dükkan ayarları ve
 * yönetici oturumu bu modül üzerinden yönetilir.
 * ========================================================================= */
const Store = (() => {
  'use strict';

  const STORAGE_KEY = 'dk_hair_style_db_v2';
  const LEGACY_STORAGE_KEY = 'dk_hair_style_db_v1';
  const SESSION_KEY = 'dk_hair_style_admin_auth';
  const listeners = new Set();

  /** Verilen tarihten itibaren dükkanın açık olduğu n'inci günü bulur. */
  function findOpenDay(fromKey, workDays, offsetOpenDays = 0) {
    let cursor = fromKey;
    let found = 0;
    for (let i = 0; i < 30; i++) {
      const day = Utils.fromDateKey(cursor).getDay();
      if (workDays.includes(day)) {
        if (found === offsetOpenDays) return cursor;
        found++;
      }
      cursor = Utils.addDays(cursor, 1);
    }
    return fromKey;
  }

  /** İlk açılış veya sıfırlama için varsayılan örnek veri setini üretir. */
  function createDefaultState() {
    const today = Utils.todayKey();
    const todayDow = Utils.fromDateKey(today).getDay();
    // Pazartesi–Cumartesi açık; eğer ilk açılış Pazar gününe denk gelirse bugün de açık olsun
    const workDays = todayDow === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6];

    const day1 = findOpenDay(today, workDays, 0);
    const day2 = findOpenDay(Utils.addDays(day1, 1), workDays, 0);
    const nowMin = Utils.nowMinutes();

    const services = [
      {
        id: 'svc-hair',
        name: 'Saç Kesimi',
        duration: 30,
        price: 250,
        icon: 'scissors',
        description: 'İstediğin modele uygun makas ve makine ile özenli saç kesimi, ense düzeltme.',
        active: true
      },
      {
        id: 'svc-beard',
        name: 'Sakal Tıraşı',
        duration: 20,
        price: 150,
        icon: 'brush',
        description: 'Makine ve ustura ile yüz tipine uygun sakal kısaltma ve net hat düzeltme.',
        active: true
      },
      {
        id: 'svc-combo',
        name: 'Saç & Sakal Kesimi',
        duration: 45,
        price: 350,
        icon: 'crown',
        description: 'Saç kesimi ve sakal tıraşı bir arada, baştan sona temiz ve düzgün görünüm.',
        active: true
      },
      {
        id: 'svc-wash-style',
        name: 'Saç Yıkama & Fön',
        duration: 20,
        price: 120,
        icon: 'wind',
        description: 'Ferahlatıcı saç yıkama ve günlük şekillendirme fönü.',
        active: true
      },
      {
        id: 'svc-kids',
        name: 'Çocuk Saç Kesimi',
        duration: 30,
        price: 200,
        icon: 'user',
        description: 'Çocuklar için sabırlı, rahat ve özenli saç kesimi.',
        active: true
      }
    ];

    const appointments = [
      {
        id: 'DK-1042',
        customerName: 'Emre Karahan',
        customerPhone: '0533 412 88 19',
        note: '',
        serviceIds: ['svc-hair'],
        serviceNames: ['Saç Kesimi'],
        totalDuration: 30,
        totalPrice: 250,
        date: day1,
        startTime: '11:00',
        endTime: '11:30',
        blockCount: 1,
        slots: ['11:00'],
        status: day1 === today && nowMin >= 11 * 60 + 30 ? 'completed' : 'active',
        createdAt: new Date().toISOString()
      },
      {
        id: 'DK-1048',
        customerName: 'Burak Demirci',
        customerPhone: '0542 695 30 42',
        note: 'Yanlar kısa, üstler makasla toparlansın lütfen.',
        serviceIds: ['svc-combo'],
        serviceNames: ['Saç & Sakal Kesimi'],
        totalDuration: 45,
        totalPrice: 350,
        date: day1,
        startTime: '14:00',
        endTime: '15:00',
        blockCount: 2,
        slots: ['14:00', '14:30'],
        status: 'active',
        createdAt: new Date().toISOString()
      },
      {
        id: 'DK-1053',
        customerName: 'Mert Aydın',
        customerPhone: '0505 874 16 55',
        note: 'Oğlum için çocuk tıraşı.',
        serviceIds: ['svc-kids'],
        serviceNames: ['Çocuk Saç Kesimi'],
        totalDuration: 30,
        totalPrice: 200,
        date: day1,
        startTime: '16:30',
        endTime: '17:00',
        blockCount: 1,
        slots: ['16:30'],
        status: 'active',
        createdAt: new Date().toISOString()
      },
      {
        id: 'DK-1061',
        customerName: 'Kerem Soylu',
        customerPhone: '0535 218 94 07',
        note: '',
        serviceIds: ['svc-combo'],
        serviceNames: ['Saç & Sakal Kesimi'],
        totalDuration: 45,
        totalPrice: 350,
        date: day2,
        startTime: '15:00',
        endTime: '16:00',
        blockCount: 2,
        slots: ['15:00', '15:30'],
        status: 'active',
        createdAt: new Date().toISOString()
      }
    ];

    return {
      version: 2,
      settings: {
        shopName: 'DK Hair Style',
        slogan: 'Saçınıza Değer Katın',
        openTime: '09:00',
        closeTime: '21:00',
        workDays,
        address: 'Atatürk Bulvarı, Prestij Cad. No: 24/A, Kadıköy / İstanbul',
        phone: '0532 480 24 34',
        instagram: 'dkhairstyle',
        pin: '1234'
      },
      services,
      appointments,
      // Örnek: berberin öğle molası için kapattığı 30 dk'lık slot
      blockedSlots: {
        [day1]: ['13:00']
      }
    };
  }

  /** localStorage'dan durumu yükler; bozuk veya eksikse varsayılanı kurar. */
  function loadState() {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const initial = createDefaultState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
        return initial;
      }
      const parsed = JSON.parse(raw);
      const fallback = createDefaultState();
      return {
        version: 2,
        settings: { ...fallback.settings, ...(parsed.settings || {}) },
        services: Array.isArray(parsed.services) && parsed.services.length ? parsed.services : fallback.services,
        appointments: Array.isArray(parsed.appointments) ? parsed.appointments : fallback.appointments,
        blockedSlots: parsed.blockedSlots && typeof parsed.blockedSlots === 'object' ? parsed.blockedSlots : {}
      };
    } catch (_) {
      return createDefaultState();
    }
  }

  let state = loadState();

  function persist(reason = 'update') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      /* Depolama kotası aşılırsa bellek içi durumla devam edilir */
    }
    listeners.forEach((fn) => {
      try { fn(reason, state); } catch (err) { console.error(err); }
    });
  }

  // Farklı sekmelerde açık olan vitrin / admin görünümlerini senkron tut
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      state = loadState();
      listeners.forEach((fn) => fn('external', state));
    }
  });

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /* ---------- Okuyucular (Getters) ---------- */
  const getSettings = () => ({ ...state.settings, workDays: [...state.settings.workDays] });
  const getServices = ({ onlyActive = false } = {}) =>
    state.services.filter((s) => !onlyActive || s.active !== false).map((s) => ({ ...s }));
  const getServiceById = (id) => {
    const found = state.services.find((s) => s.id === id);
    return found ? { ...found } : null;
  };
  const getAppointments = () => state.appointments.map((a) => ({ ...a, slots: [...(a.slots || [])], serviceIds: [...(a.serviceIds || [])], serviceNames: [...(a.serviceNames || [])] }));
  const getAppointmentsByDate = (dateKey) => getAppointments().filter((a) => a.date === dateKey);
  const getBlockedSlots = (dateKey) => [...(state.blockedSlots[dateKey] || [])];

  /* ---------- Hizmet İşlemleri ---------- */
  function saveService(payload) {
    const clean = {
      id: payload.id || Utils.uid('svc-'),
      name: String(payload.name || '').trim(),
      duration: Math.max(5, Math.min(180, Number(payload.duration) || 30)),
      price: Math.max(0, Number(payload.price) || 0),
      icon: payload.icon || 'scissors',
      description: String(payload.description || '').trim(),
      active: payload.active !== false
    };
    const idx = state.services.findIndex((s) => s.id === clean.id);
    if (idx >= 0) {
      state.services[idx] = clean;
    } else {
      state.services.push(clean);
    }
    persist('services');
    return clean;
  }

  function toggleServiceActive(id, active) {
    const svc = state.services.find((s) => s.id === id);
    if (!svc) return false;
    svc.active = Boolean(active);
    persist('services');
    return true;
  }

  function deleteService(id) {
    const before = state.services.length;
    state.services = state.services.filter((s) => s.id !== id);
    if (state.services.length !== before) {
      persist('services');
      return true;
    }
    return false;
  }

  /* ---------- Randevu İşlemleri ---------- */
  function addAppointment(appt) {
    const record = {
      id: appt.id || `DK-${Utils.uid('')}`,
      customerName: String(appt.customerName || '').trim(),
      customerPhone: Utils.formatPhone(appt.customerPhone),
      note: String(appt.note || '').trim(),
      serviceIds: [...(appt.serviceIds || [])],
      serviceNames: [...(appt.serviceNames || [])],
      totalDuration: Number(appt.totalDuration) || 30,
      totalPrice: Number(appt.totalPrice) || 0,
      date: appt.date,
      startTime: appt.startTime,
      endTime: appt.endTime,
      blockCount: Number(appt.blockCount) || 1,
      slots: [...(appt.slots || [])],
      status: 'active',
      createdAt: new Date().toISOString()
    };
    state.appointments.push(record);
    persist('appointments');
    return { ...record };
  }

  function updateAppointmentStatus(id, nextStatus) {
    const appt = state.appointments.find((a) => a.id === id);
    if (!appt) return null;
    appt.status = nextStatus;
    persist('appointments');
    return { ...appt };
  }

  function deleteAppointment(id) {
    const before = state.appointments.length;
    state.appointments = state.appointments.filter((a) => a.id !== id);
    if (state.appointments.length !== before) {
      persist('appointments');
      return true;
    }
    return false;
  }

  /* ---------- Manuel Slot Kapatma (Müsaitlik) ---------- */
  function toggleBlockedSlot(dateKey, slotTime) {
    const list = new Set(state.blockedSlots[dateKey] || []);
    let nowBlocked;
    if (list.has(slotTime)) {
      list.delete(slotTime);
      nowBlocked = false;
    } else {
      list.add(slotTime);
      nowBlocked = true;
    }
    if (list.size) {
      state.blockedSlots[dateKey] = Array.from(list).sort();
    } else {
      delete state.blockedSlots[dateKey];
    }
    persist('availability');
    return nowBlocked;
  }

  function setBlockedSlotsForDate(dateKey, slotTimes) {
    const unique = Array.from(new Set(slotTimes)).sort();
    if (unique.length) {
      state.blockedSlots[dateKey] = unique;
    } else {
      delete state.blockedSlots[dateKey];
    }
    persist('availability');
  }

  /* ---------- Ayarlar & Yönetici Girişi ---------- */
  function updateSettings(partial) {
    state.settings = { ...state.settings, ...partial };
    persist('settings');
    return getSettings();
  }

  function verifyPin(inputPin) {
    return String(inputPin || '').trim() === String(state.settings.pin || '1234');
  }

  function isAdminAuthenticated() {
    try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch (_) { return false; }
  }

  function setAdminAuthenticated(flag) {
    try {
      if (flag) sessionStorage.setItem(SESSION_KEY, '1');
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (_) { /* yoksay */ }
  }

  function resetToDefaults() {
    state = createDefaultState();
    persist('reset');
    return state;
  }

  return {
    subscribe,
    getSettings,
    getServices,
    getServiceById,
    getAppointments,
    getAppointmentsByDate,
    getBlockedSlots,
    saveService,
    toggleServiceActive,
    deleteService,
    addAppointment,
    updateAppointmentStatus,
    deleteAppointment,
    toggleBlockedSlot,
    setBlockedSlotsForDate,
    updateSettings,
    verifyPin,
    isAdminAuthenticated,
    setAdminAuthenticated,
    resetToDefaults
  };
})();
