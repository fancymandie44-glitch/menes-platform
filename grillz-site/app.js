// MENES — Site interactions

(function () {
  'use strict';

  // Nav scroll effect
  const nav = document.getElementById('nav');
  window.addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', window.scrollY > 40);
  });

  // Mobile menu
  const navToggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');

  navToggle.addEventListener('click', () => {
    navLinks.classList.toggle('open');
  });

  navLinks.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => navLinks.classList.remove('open'));
  });

  // Scroll reveal
  const revealEls = document.querySelectorAll('.reveal');
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  revealEls.forEach((el) => observer.observe(el));

  const timespreeCta = document.getElementById('timespreeCta');
  if (timespreeCta) {
    const url = timespreeCta.getAttribute('data-timespree') || '';
    if (url) {
      timespreeCta.href = url;
      timespreeCta.target = '_blank';
      timespreeCta.rel = 'noopener';
    }
  }

  // Karat tab filtering (mobile highlight)
  document.querySelectorAll('.karat-tabs').forEach((tabGroup) => {
    const targetId = tabGroup.dataset.target;
    const table = document.getElementById(targetId);
    if (!table) return;

    tabGroup.querySelectorAll('.karat-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        tabGroup.querySelectorAll('.karat-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');

        const karat = tab.dataset.karat;
        table.querySelectorAll('[data-karat]').forEach((cell) => {
          const isMatch = cell.dataset.karat === karat;
          cell.style.opacity = isMatch ? '1' : '0.35';
          cell.style.fontWeight = isMatch ? '700' : '400';
        });
      });
    });
  });

  const form = document.getElementById('orderForm');
  const formNote = document.getElementById('formNote');
  const orderSummary = document.getElementById('orderSummary');
  const submitBtn = form.querySelector('button[type="submit"]');

  function goToOrder() {
    const target = document.getElementById('contact');
    if (!target) return;
    const top = target.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top, behavior: 'smooth' });
    document.getElementById('notes')?.focus({ preventScroll: true });
  }

  document.querySelectorAll('[data-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const block = btn.closest('.pricing-block');
      const karat =
        btn.dataset.karat ||
        block?.querySelector('.karat-tab.active')?.dataset.karat ||
        '';
      const row = btn.closest('tr');
      let price = btn.dataset.price || '';
      if (row && karat) {
        const cell = row.querySelector(`td[data-karat="${karat}"]`);
        if (cell) price = cell.textContent.replace(/\s+/g, ' ').trim();
      }
      const config = btn.dataset.config || '';
      const collection = btn.dataset.collection || '';
      const collectionEl = document.getElementById('collection');
      const karatEl = document.getElementById('karat');
      const configEl = document.getElementById('config');
      const priceEl = document.getElementById('price');
      if (collectionEl) collectionEl.value = collection;
      if (karatEl && [...karatEl.options].some((o) => o.value === karat)) karatEl.value = karat;
      if (configEl) configEl.value = config;
      if (priceEl) priceEl.value = price;
      if (orderSummary) {
        orderSummary.hidden = false;
        orderSummary.textContent = [config, karat, price].filter(Boolean).join(' · ');
      }
      goToOrder();
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const data = new FormData(form);
    const name = data.get('name');
    const phone = data.get('phone');
    const email = data.get('email');
    const collection = data.get('collection');
    const karat = data.get('karat');
    const config = data.get('config') || 'Non spécifié';
    const price = data.get('price') || '';
    const notes = String(data.get('notes') || '').trim();
    const message = notes || '—';

    submitBtn.disabled = true;
    submitBtn.textContent = 'Envoi en cours...';
    formNote.textContent = '';
    formNote.className = 'form-note';

    const payload = {
      name,
      phone,
      email,
      collection,
      karat,
      config: price ? `${config} (${price})` : config,
      price,
      message,
      notes,
      source: 'grillz-site',
    };

    async function postJson(url) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      return response.ok && result.ok !== false;
    }

    async function postNetlifyForm() {
      const params = new URLSearchParams();
      params.set('form-name', 'grillz-order');
      Object.entries({
        name,
        phone,
        email,
        collection,
        karat,
        config: payload.config,
        price,
        message,
        notes,
        source: 'grillz-site',
      }).forEach(([key, value]) => params.set(key, value == null ? '' : String(value)));
      const response = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      return response.ok;
    }

    try {
      const localOk = await postJson('/api/lead');
      const formOk = localOk ? false : await postNetlifyForm();
      const remoteOk = localOk || formOk
        ? false
        : await postJson((window.MENES_CONFIG?.API_BASE || 'https://boutiquemenes.netlify.app') + '/api/lead');

      if (!localOk && !formOk && !remoteOk) {
        throw new Error('envoi');
      }

      form.reset();
      if (orderSummary) {
        orderSummary.hidden = true;
        orderSummary.textContent = '';
      }
      formNote.textContent = 'Commande envoyée. Nous vous répondons sous 24 h.';
      formNote.className = 'form-note success';
    } catch {
      formNote.innerHTML = 'Envoi impossible. Écrivez-nous à <a href="mailto:muccimenes@gmail.com">muccimenes@gmail.com</a> ou Instagram @menes_jewelry.';
      formNote.className = 'form-note error';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Envoyer la commande';
    }
  });

  // Smooth anchor offset for fixed nav
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href');
      if (id === '#') return;
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      const offset = 72;
      const top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top, behavior: 'smooth' });
    });
  });
})();
