/* =========================================================================
 * app.js — Uygulama Başlatıcısı (Entry Point)
 * İkonları, görsel varlıkları, modalları, vitrin, randevu sihirbazı ve
 * berber yönetim panelini başlatır; veri değişikliklerini senkronize eder.
 * ========================================================================= */
(() => {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    // 1) Statik ikon yer tutucularını ve görsel varlıkları hazırla
    Utils.hydrateIcons(document);
    Utils.hydrateAssets(document);
    Utils.initModals();

    // 2) Alt modülleri başlat
    Landing.init();
    Booking.init();
    Admin.init();

    // 3) Veri katmanı değiştiğinde ilgili ekranları canlı güncelle
    Store.subscribe((reason) => {
      if (reason === 'services' || reason === 'settings' || reason === 'reset' || reason === 'external') {
        Landing.refresh();
      }
      Booking.render();
      Admin.refreshAll();
    });

    // 4) Dakikada bir canlı "Şu An Açık" rozetini ve geçmiş saat durumunu tazele
    setInterval(() => {
      Landing.refresh();
      Booking.render();
    }, 60 * 1000);
  });
})();
