(() => {
  // 1. Release filter & search
  const filterBtns = Array.from(document.querySelectorAll('[data-release-filter]'));
  const releaseCards = Array.from(document.querySelectorAll('.release-card'));
  const releaseSearch = document.getElementById('releaseSearch');
  let activeFilter = 'all';

  function applyReleaseFilters() {
    const q = (releaseSearch ? releaseSearch.value : '').trim().toLowerCase();
    for (const card of releaseCards) {
      const kind = card.getAttribute('data-kind') || 'internal';
      const text = (card.textContent || '').toLowerCase();
      const matchesFilter =
        activeFilter === 'all' ||
        (activeFilter === 'visual' && kind === 'visual') ||
        (activeFilter === 'internal' && kind === 'internal');
      const matchesQuery = !q || text.includes(q);
      card.classList.toggle('is-hidden', !(matchesFilter && matchesQuery));
    }
  }

  for (const btn of filterBtns) {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-release-filter') || 'all';
      filterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      applyReleaseFilters();
    });
  }
  if (releaseSearch) {
    releaseSearch.addEventListener('input', applyReleaseFilters);
  }

  // 2. FAQ search & category filter
  const faqSearch = document.getElementById('faqSearch');
  const faqCatBtns = Array.from(document.querySelectorAll('[data-faq-cat]'));
  const faqItems = Array.from(document.querySelectorAll('.faq-item'));
  let activeFaqCat = 'all';

  function applyFaqFilters() {
    const q = (faqSearch ? faqSearch.value : '').trim().toLowerCase();
    for (const item of faqItems) {
      const cat = item.getAttribute('data-cat') || 'general';
      const text = (item.textContent || '').toLowerCase();
      const okCat = activeFaqCat === 'all' || cat === activeFaqCat;
      const okQuery = !q || text.includes(q);
      item.classList.toggle('is-hidden', !(okCat && okQuery));
    }
  }

  for (const btn of faqCatBtns) {
    btn.addEventListener('click', () => {
      activeFaqCat = btn.getAttribute('data-faq-cat') || 'all';
      faqCatBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      applyFaqFilters();
    });
  }
  if (faqSearch) {
    faqSearch.addEventListener('input', applyFaqFilters);
  }

  // 3. Screenshot Lightbox
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxCap = document.getElementById('lightboxCaption');
  const lightboxClose = document.getElementById('lightboxClose');

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  document.querySelectorAll('.shot-figure').forEach((fig) => {
    fig.addEventListener('click', () => {
      const img = fig.querySelector('img');
      const cap = fig.querySelector('figcaption span');
      if (!img || !lightbox || !lightboxImg) return;
      lightboxImg.src = img.src;
      lightboxImg.alt = img.alt || '';
      if (lightboxCap) lightboxCap.textContent = cap ? cap.textContent : img.alt;
      lightbox.classList.add('is-open');
      document.body.style.overflow = 'hidden';
    });
  });

  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  if (lightbox) {
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) closeLightbox();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox();
  });

  // 4. Community Comments Box (local preview + ready for future backend endpoint)
  const commentsForm = document.getElementById('commentsForm');
  const commentsFeed = document.getElementById('commentsFeed');
  const STORAGE_KEY = 'moodm_gh_comments_preview_v1';

  function loadComments() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveComments(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 50)));
    } catch {
      // ignore quota errors
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderComments() {
    if (!commentsFeed) return;
    const items = loadComments();
    if (!items.length) {
      commentsFeed.innerHTML =
        '<p style="color: var(--text-soft); font-size: 13.5px; margin: 6px 0 0;">Aún no hay comentarios guardados en este navegador. Sé el primero en dejar una pregunta o sugerencia.</p>';
      return;
    }
    commentsFeed.innerHTML = items
      .map(
        (c) => `
      <article class="comment-item">
        <div class="comment-meta">
          <div>
            <strong>${escapeHtml(c.author)}</strong>
            <span class="comment-tag">${escapeHtml(c.topic)}</span>
          </div>
          <span style="color: var(--text-soft); font-size: 12px;">${escapeHtml(c.date)}</span>
        </div>
        <p class="comment-text">${escapeHtml(c.body)}</p>
      </article>`,
      )
      .join('');
  }

  if (commentsForm) {
    renderComments();
    commentsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const authorEl = document.getElementById('commentAuthor');
      const topicEl = document.getElementById('commentTopic');
      const bodyEl = document.getElementById('commentBody');
      const statusEl = document.getElementById('commentStatus');

      const author = (authorEl?.value || '').trim() || 'Anónimo';
      const topic = (topicEl?.value || 'Pregunta').trim();
      const body = (bodyEl?.value || '').trim();
      if (!body) return;

      const entry = {
        author,
        topic,
        body,
        date: new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }),
      };

      // Hook prepared for future backend (Cloudflare Workers / GitHub Discussions)
      const endpoint = window.MOODM_COMMENTS_ENDPOINT;
      if (typeof endpoint === 'string' && endpoint.startsWith('https://')) {
        try {
          await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(entry),
          });
        } catch {
          // fallback to local preview below
        }
      }

      const next = [entry, ...loadComments()];
      saveComments(next);
      renderComments();
      if (bodyEl) bodyEl.value = '';
      if (statusEl) {
        statusEl.textContent = 'Comentario guardado en vista previa local. Cuando se active el backend comunitario se sincronizarán los comentarios públicos.';
      }
    });
  }

  // 5. Support Ticket Builder (soporte.html)
  const supportForm = document.getElementById('supportForm');
  if (supportForm) {
    supportForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const os = (document.getElementById('supOs')?.value || 'Windows 11').trim();
      const cat = (document.getElementById('supCategory')?.value || 'Problema técnico').trim();
      const ver = (document.getElementById('supVersion')?.value || 'v15.13.9').trim();
      const desc = (document.getElementById('supDesc')?.value || '').trim();
      if (!desc) return;

      const title = `[Soporte · ${cat}] ${desc.slice(0, 65)}`;
      const body = [
        `### Solicitud de soporte Moodm`,
        `- **Sistema operativo:** ${os}`,
        `- **Versión de Moodm:** ${ver}`,
        `- **Categoría:** ${cat}`,
        ``,
        `### Descripción`,
        desc,
      ].join('\n');

      const issueUrl = `https://github.com/oficialmoodm/moodm/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
      window.open(issueUrl, '_blank', 'noopener,noreferrer');
    });
  }
})();
