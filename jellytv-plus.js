/*
 * Jelly TV+ — Apple TV-style hero carousel for the Jellyfin home screen.
 * https://github.com/sawlemon/jellytv-plus
 *
 * Loaded by the JavaScript Injector plugin. Styling lives in jellytv-plus.css (.jtv-hero*).
 * Shows the most recently added movies/shows that have backdrop art, then Jellyfin's own
 * rows follow (Continue Watching, Recently Added …). The "My Media" library tiles are hidden.
 * Written without optional chaining / nullish coalescing so older TV browsers can parse it.
 */
(function () {
  'use strict';
  if (window.__jellyTvPlusHero) return;
  window.__jellyTvPlusHero = true;

  var LIMIT = 8;
  var INTERVAL_MS = 8000;
  var NEW_DAYS = 21;

  var state = { items: null, loading: false, index: 0, timer: null, root: null, userId: null };

  function api() { return window.ApiClient; }
  function isTv() { return document.documentElement.classList.contains('layout-tv'); }

  function homePage() {
    var page = document.getElementById('indexPage');
    if (!page || page.classList.contains('hide')) return null;
    var tab = page.querySelector('#homeTab');
    if (!tab || !tab.classList.contains('is-active')) return null;
    return tab;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function img(item, type, maxWidth) {
    var client = api();
    if (type === 'Backdrop') {
      if (item.BackdropImageTags && item.BackdropImageTags.length) {
        return client.getScaledImageUrl(item.Id, { type: 'Backdrop', index: 0, tag: item.BackdropImageTags[0], maxWidth: maxWidth, quality: 90 });
      }
      return null;
    }
    if (item.ImageTags && item.ImageTags[type]) {
      return client.getScaledImageUrl(item.Id, { type: type, tag: item.ImageTags[type], maxWidth: maxWidth, quality: 90 });
    }
    return null;
  }

  var ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.6v14.8c0 .8.9 1.3 1.6.9l11.8-7.4c.6-.4.6-1.4 0-1.8L8.6 3.7C7.9 3.3 7 3.8 7 4.6z"/></svg>';
  var ICON_PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v15M4.5 12h15" stroke-width="2.4" stroke-linecap="round" fill="none"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';

  function metaLine(item) {
    var parts = [item.Type === 'Series' ? 'TV Show' : 'Movie'];
    (item.Genres || []).slice(0, 2).forEach(function (g) { parts.push(g); });
    var html = parts.map(esc).join(' · ');
    if (item.OfficialRating) html += ' <span class="jtv-hero-rating">' + esc(item.OfficialRating) + '</span>';
    var quality = window.__jellyTvPlusQualityLabels ? window.__jellyTvPlusQualityLabels(item) : [];
    quality.forEach(function (l) {
      html += ' <span class="jtv-hero-rating jtv-hero-quality' + (l.hdr ? ' is-hdr' : '') + '"' +
        (l.text === 'DV' ? ' title="Dolby Vision"' : '') + '>' + esc(l.text === 'DV' ? 'Dolby Vision' : l.text) + '</span>';
    });
    return html;
  }

  function caption(item) {
    var bits = [];
    if (item.ProductionYear) bits.push(item.ProductionYear);
    if (item.Type === 'Series' && item.ChildCount) bits.push(item.ChildCount + (item.ChildCount === 1 ? ' Season' : ' Seasons'));
    if (item.Type !== 'Series' && item.RunTimeTicks) {
      var mins = Math.round(item.RunTimeTicks / 600000000);
      bits.push(mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm');
    }
    return bits.join(' · ');
  }

  function isNew(item) {
    var d = Date.parse(item.DateCreated);
    return d && (Date.now() - d) < NEW_DAYS * 86400000;
  }

  function playLabel(item) {
    var ud = item.UserData || {};
    return ud.PlaybackPositionTicks > 0 ? 'Resume' : 'Play';
  }

  function slideHtml(item, i) {
    var logo = img(item, 'Logo', 900);
    var fav = item.UserData && item.UserData.IsFavorite;
    return '' +
      '<article class="jtv-hero-slide' + (i === 0 ? ' is-active' : '') + '" data-index="' + i + '" data-id="' + esc(item.Id) + '" aria-hidden="' + (i === 0 ? 'false' : 'true') + '">' +
        '<div class="jtv-hero-bg" style="background-image:url(\'' + esc(img(item, 'Backdrop', 2560)) + '\')"></div>' +
        '<div class="jtv-hero-scrim"></div>' +
        '<div class="jtv-hero-info">' +
          (isNew(item) ? '<span class="jtv-hero-badge">New</span>' : '') +
          (logo
            ? '<img class="jtv-hero-logo" src="' + esc(logo) + '" alt="' + esc(item.Name) + '">'
            : '<h2 class="jtv-hero-title">' + esc(item.Name) + '</h2>') +
          '<div class="jtv-hero-meta">' + metaLine(item) + '</div>' +
          (item.Overview ? '<p class="jtv-hero-overview">' + esc(item.Overview) + '</p>' : '') +
          '<p class="jtv-hero-caption">' + (isNew(item) ? '<span class="jtv-hero-caption-new">New · </span>' : '') + esc(caption(item)) + '</p>' +
          '<div class="jtv-hero-actions">' +
            '<button type="button" class="jtv-hero-play" data-action="play">' + ICON_PLAY + '<span>' + playLabel(item) + '</span></button>' +
            '<button type="button" class="jtv-hero-fav' + (fav ? ' is-fav' : '') + '" data-action="fav" aria-label="' + (fav ? 'Remove from Favorites' : 'Add to Favorites') + '">' + (fav ? ICON_CHECK : ICON_PLUS) + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function render(tab) {
    var items = state.items;
    var root = document.createElement('section');
    root.className = 'jtv-hero';
    root.setAttribute('aria-roledescription', 'carousel');
    root.setAttribute('aria-label', 'Recently added');
    root.style.setProperty('--jtv-hero-interval', INTERVAL_MS + 'ms');
    root.innerHTML =
      '<div class="jtv-hero-slides">' + items.map(slideHtml).join('') + '</div>' +
      (items.length > 1
        ? '<div class="jtv-hero-dots" role="tablist">' + items.map(function (it, i) {
            return '<button type="button" class="jtv-hero-dot' + (i === 0 ? ' is-active' : '') + '" data-index="' + i + '" aria-label="' + esc(it.Name) + '"><i></i></button>';
          }).join('') + '</div>'
        : '');
    tab.insertBefore(root, tab.firstChild);
    state.root = root;
    state.index = 0;
    bind(root);
    offset();
    enrichSeriesLabels();
    restart();
  }

  function offset() {
    var root = state.root;
    if (!root) return;
    // measure the page box (absolutely positioned, so the hero's negative margin can't collapse into it)
    var page = root.closest('.page') || root.parentNode;
    var top = page.getBoundingClientRect().top + window.pageYOffset;
    root.style.marginTop = (-top) + 'px';
  }

  function go(i) {
    var root = state.root;
    if (!root || !state.items) return;
    var n = state.items.length;
    state.index = (i + n) % n;
    var slides = root.querySelectorAll('.jtv-hero-slide');
    var dots = root.querySelectorAll('.jtv-hero-dot');
    for (var k = 0; k < slides.length; k++) {
      var on = k === state.index;
      slides[k].classList.toggle('is-active', on);
      slides[k].setAttribute('aria-hidden', on ? 'false' : 'true');
    }
    for (var d = 0; d < dots.length; d++) {
      dots[d].classList.remove('is-active');
      // restart the progress animation
      void dots[d].offsetWidth;
      dots[d].classList.toggle('is-active', d === state.index);
    }
    restart();
  }

  function restart() {
    clearTimeout(state.timer);
    if (!state.items || state.items.length < 2) return;
    state.timer = setTimeout(function () {
      if (document.hidden || !homePage()) { restart(); return; }
      go(state.index + 1);
    }, INTERVAL_MS);
  }

  function currentItem(el) {
    var slide = el.closest('.jtv-hero-slide');
    return slide ? state.items[Number(slide.getAttribute('data-index'))] : null;
  }

  function openDetails(item) {
    window.location.hash = '#/details?id=' + item.Id + '&serverId=' + api().serverId();
  }

  // open the item page and press Jellyfin's own Play button (resume, next-up, versions all handled)
  function playViaDetails(item) {
    openDetails(item);
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      var page = document.querySelector('.itemDetailPage:not(.hide)');
      var btn = page && page.querySelector('.mainDetailButtons .btnPlay:not(.hide)');
      if (btn && location.hash.indexOf(item.Id) !== -1) { clearInterval(t); btn.click(); }
      else if (tries > 40) clearInterval(t);
    }, 150);
  }

  function play(item) {
    var client = api();
    if (!(client.isWebSocketOpen && client.isWebSocketOpen())) { playViaDetails(item); return; }
    var userId = client.getCurrentUserId();
    var target = Promise.resolve({ id: item.Id, ticks: (item.UserData && item.UserData.PlaybackPositionTicks) || 0 });
    if (item.Type === 'Series') {
      target = client.getNextUpEpisodes({ SeriesId: item.Id, UserId: userId, Limit: 1, Fields: 'UserData' }).then(function (r) {
        var ep = r.Items && r.Items[0];
        if (ep) return { id: ep.Id, ticks: (ep.UserData && ep.UserData.PlaybackPositionTicks) || 0 };
        return client.getEpisodes(item.Id, { UserId: userId, Limit: 1 }).then(function (e) {
          return e.Items && e.Items[0] ? { id: e.Items[0].Id, ticks: 0 } : null;
        });
      });
    }
    target.then(function (t) {
      if (!t) { openDetails(item); return; }
      // ask the server to start playback on this very browser session
      return client.getSessions({ DeviceId: client.deviceId() }).then(function (sessions) {
        var app = client.appName ? decodeURIComponent(client.appName()) : '';
        var me = (sessions || []).filter(function (s) { return s.SupportsRemoteControl && (!app || s.Client === app); })[0] ||
          (sessions || []).filter(function (s) { return s.SupportsRemoteControl; })[0];
        if (!me) throw new Error('no session');
        return client.sendPlayCommand(me.Id, { ItemIds: t.id, PlayCommand: 'PlayNow', StartPositionTicks: t.ticks });
      });
    }).catch(function () { playViaDetails(item); });
  }

  function toggleFav(btn, item) {
    var client = api();
    var next = !(item.UserData && item.UserData.IsFavorite);
    client.updateFavoriteStatus(client.getCurrentUserId(), item.Id, next).then(function () {
      item.UserData = item.UserData || {};
      item.UserData.IsFavorite = next;
      btn.classList.toggle('is-fav', next);
      btn.innerHTML = next ? ICON_CHECK : ICON_PLUS;
      btn.setAttribute('aria-label', next ? 'Remove from Favorites' : 'Add to Favorites');
    });
  }

  function bind(root) {
    root.addEventListener('click', function (e) {
      var dot = e.target.closest('.jtv-hero-dot');
      if (dot) { go(Number(dot.getAttribute('data-index'))); return; }
      var item = currentItem(e.target);
      if (!item) return;
      var btn = e.target.closest('button[data-action]');
      if (btn && btn.getAttribute('data-action') === 'play') { e.preventDefault(); play(item); return; }
      if (btn && btn.getAttribute('data-action') === 'fav') { e.preventDefault(); toggleFav(btn, item); return; }
      if (e.target.closest('.jtv-hero-logo, .jtv-hero-title, .jtv-hero-bg, .jtv-hero-scrim, .jtv-hero-overview')) openDetails(item);
    });
    var x0 = null;
    root.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) go(state.index + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  // "Play S1, E3" / "Resume S1, E3" like Apple's hero buttons
  function enrichSeriesLabels() {
    var client = api();
    state.items.forEach(function (item, i) {
      if (item.Type !== 'Series') return;
      client.getNextUpEpisodes({ SeriesId: item.Id, UserId: client.getCurrentUserId(), Limit: 1, Fields: 'UserData' }).then(function (r) {
        var ep = r.Items && r.Items[0];
        if (!ep || !state.root) return;
        var label = state.root.querySelector('.jtv-hero-slide[data-index="' + i + '"] .jtv-hero-play span');
        var resume = ep.UserData && ep.UserData.PlaybackPositionTicks > 0;
        if (label) label.textContent = (resume ? 'Resume' : 'Play') + ' S' + (ep.ParentIndexNumber || 1) + ', E' + (ep.IndexNumber || 1);
      }).catch(function () {});
    });
  }

  function load() {
    var client = api();
    state.loading = true;
    state.userId = client.getCurrentUserId();
    return client.getItems(state.userId, {
      SortBy: 'DateCreated',
      SortOrder: 'Descending',
      IncludeItemTypes: 'Movie,Series',
      Recursive: true,
      Limit: 24,
      ImageTypes: 'Backdrop',
      EnableImageTypes: 'Backdrop,Logo,Primary',
      Fields: 'Overview,Genres,DateCreated,ProductionYear,OfficialRating,RunTimeTicks,ChildCount,MediaSources',
      EnableUserData: true
    }).then(function (r) {
      state.items = (r.Items || []).filter(function (it) { return it.BackdropImageTags && it.BackdropImageTags.length; }).slice(0, LIMIT);
      state.loading = false;
      return state.items;
    }, function () { state.loading = false; state.items = []; });
  }

  function hideLibraryTiles(tab) {
    var cards = tab.querySelectorAll('.card[data-type="CollectionFolder"]');
    for (var i = 0; i < cards.length; i++) {
      var sec = cards[i].closest('.verticalSection');
      if (sec) sec.classList.add('jtv-hidden-section');
    }
  }

  function tick() {
    var client = api();
    var tab = homePage();
    document.documentElement.classList.toggle('jtv-home', !!tab);
    if (!tab || !client || isTv()) return;
    hideLibraryTiles(tab);
    if (client.getCurrentUserId() !== state.userId && !state.loading) {
      state.items = null;
      if (state.root) { state.root.remove(); state.root = null; }
    }
    if (state.items === null) {
      if (!state.loading) load().then(function () { tick(); });
      return;
    }
    if (!state.items.length) return;
    if (!state.root || !tab.contains(state.root)) {
      if (state.root) state.root.remove();
      render(tab);
    }
  }

  function onScroll() {
    var root = state.root;
    var past = !!root && document.documentElement.classList.contains('jtv-home') &&
      window.pageYOffset > root.offsetHeight - 140;
    document.documentElement.classList.toggle('jtv-hero-scrolled', past);
  }

  window.addEventListener('hashchange', function () { setTimeout(tick, 50); });
  window.addEventListener('resize', offset);
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) restart(); });
  new MutationObserver(function () { tick(); }).observe(document.body, { childList: true, subtree: false });
  setInterval(tick, 1000);
  tick();
})();

/* In-app navigation for Jellyfin's React header. The player keeps its own Back button. */
(function () {
  'use strict';
  if (window.__jellyTvPlusBack) return;
  window.__jellyTvPlusBack = true;

  var selector = '.MuiAppBar-root > .MuiToolbar-root:first-child';
  var button = document.createElement('button');
  button.type = 'button';
  button.className = 'jtv-back';
  button.setAttribute('aria-label', 'Back');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  button.addEventListener('click', function () {
    // React Router's index counts app entries, unlike history.length, which includes other sites.
    if (history.state && history.state.idx > 0) history.back();
    else location.replace('#/home');
  });

  function update() {
    var route = location.hash.slice(1).split('?')[0];
    var toolbar = document.querySelector(selector);
    if (!toolbar || document.documentElement.classList.contains('layout-tv') ||
        !route || /^\/(?:home|login|selectserver|addserver|forgotpassword|resetpassword|wizard)?(?:\/|$)/i.test(route)) {
      button.remove();
    } else if (button.parentNode !== toolbar) {
      toolbar.prepend(button);
    }
    scheduleMeasure();
  }

  // Jellyfin pins its A–Z bar below its own app bar; publish the real height for the CSS (--jtv-appbar-h)
  var measureTimer = null;
  function scheduleMeasure() {
    if (!measureTimer) measureTimer = setTimeout(measure, 150);
  }
  function measure() {
    measureTimer = null;
    var bar = document.querySelector('.MuiAppBar-root');
    if (bar) document.documentElement.style.setProperty('--jtv-appbar-h', Math.round(bar.getBoundingClientRect().height) + 'px');
  }

  // The HTML player is mounted before Jellyfin opens /video and registers its stop-on-Back handler.
  // If the user leaves during that gap, use a full navigation to cancel the old playback request.
  // Keep the native exit (and resume reporting) when Jellyfin has already opened the player.
  var videoRoute = /^#\/video(?:[/?]|$)/;
  var startupPage = '';
  var lastRoute = location.hash;
  function pictureInPicture(video) {
    return document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
  }
  function playbackNavigation() {
    var hash = location.hash;
    if (hash === lastRoute) return;
    var previous = lastRoute;
    lastRoute = hash;
    if (document.documentElement.classList.contains('layout-tv')) return;
    var video = document.querySelector('video.htmlvideoplayer');
    if (!video || pictureInPicture(video) || videoRoute.test(hash)) { startupPage = ''; return; }
    if (startupPage === previous) {
      startupPage = '';
      video.pause();
      location.reload();
    } else if (/^#\/video(?:[/?]|$)/.test(previous)) {
      // Allow Jellyfin's normal stop first. Reload only if the same player was left behind.
      setTimeout(function () {
        if (!videoRoute.test(location.hash) && video.isConnected && !pictureInPicture(video)) {
          video.pause();
          location.reload();
        }
      }, 1000);
    }
  }

  window.addEventListener('hashchange', playbackNavigation);
  window.addEventListener('popstate', playbackNavigation);
  window.addEventListener('hashchange', update);
  window.addEventListener('popstate', update);
  window.addEventListener('resize', scheduleMeasure);
  new MutationObserver(function () {
    // React Router can change the hash with pushState, which emits neither navigation event.
    playbackNavigation();
    if (!videoRoute.test(lastRoute)) {
      startupPage = document.querySelector('.videoPlayerContainer-onTop video.htmlvideoplayer') ? lastRoute : '';
    }
    update();
  }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  update();
})();

/*
 * Quality badges under movie titles (4K, 1080p, DV = Dolby Vision, HDR10 …), styled by .jtv-quality in jellytv-plus.css.
 * Reads the video stream of each Movie card's item from the server and adds pills after the year line.
 */
(function () {
  'use strict';
  if (window.__jellyTvPlusQuality) return;
  window.__jellyTvPlusQuality = true;

  var BATCH = 50;
  var DELAY_MS = 200;
  var RETRY_MS = 60000;

  var cache = new Map();
  var inflight = {};
  var retryAt = {};
  var timer = null;
  var userId = null;

  function api() { return window.ApiClient; }
  function isTv() { return document.documentElement.classList.contains('layout-tv'); }
  function key(id) { return String(id).replace(/-/g, '').toLowerCase(); }

  function resolutionLabel(w, h) {
    if (w >= 3200 || h >= 2000) return '4K';
    if (w >= 1700 || h >= 1000) return '1080p';
    if (w >= 1200 || h >= 700) return '720p';
    return 'SD';
  }

  // DOVIInvalid means broken Dolby Vision metadata, so it falls back to the plain range
  function rangeLabel(s) {
    var t = String(s.VideoRangeType || '');
    if (t === 'DOVIInvalid') t = s.VideoRange === 'HDR' ? 'HDR' : 'SDR';
    if (!t || t === 'Unknown') t = String(s.VideoRange || 'SDR');
    if (t === 'SDR' || t === 'Unknown') return '';
    if (t.indexOf('DOVI') === 0) return 'DV';
    if (t === 'HDR10Plus') return 'HDR10+';
    if (t === 'HDR10') return 'HDR10';
    if (t === 'HLG') return 'HLG';
    return 'HDR';
  }

  // best video stream across all versions of the item (most pixels wins)
  function labelsFor(item) {
    var best = null;
    var bestPixels = -1;
    (item.MediaSources || []).forEach(function (src) {
      (src.MediaStreams || []).forEach(function (s) {
        if (s.Type !== 'Video') return;
        var px = (s.Width || 0) * (s.Height || 0);
        if (px > bestPixels) { best = s; bestPixels = px; }
      });
    });
    if (!best || !best.Width) return [];
    var labels = [{ text: resolutionLabel(best.Width || 0, best.Height || 0), hdr: false }];
    var range = rangeLabel(best);
    if (range) labels.push({ text: range, hdr: true });
    return labels;
  }
  window.__jellyTvPlusQualityLabels = labelsFor;

  function apply(card, id, labels) {
    var existing = card.querySelector('.jtv-quality');
    if (card.getAttribute('data-jtv-quality') === id && (existing || !labels.length)) return;
    if (existing) existing.remove();
    card.setAttribute('data-jtv-quality', id);
    if (!labels.length) return;
    var host = card.querySelector('.cardText-secondary');
    if (!host) {
      var first = card.querySelector('.cardText-first');
      if (!first || !first.parentNode) return;
      host = document.createElement('div');
      host.className = 'cardText cardText-secondary';
      first.parentNode.insertBefore(host, first.nextSibling);
    }
    var hasText = host.textContent.replace(/[\s\u00a0]/g, '') !== '';
    if (!hasText) host.textContent = '';
    var wrap = document.createElement('span');
    wrap.className = 'jtv-quality' + (hasText ? '' : ' jtv-quality-solo');
    labels.forEach(function (l) {
      var pill = document.createElement('span');
      pill.className = 'jtv-pill' + (l.hdr ? ' jtv-pill-hdr' : '');
      pill.textContent = l.text;
      if (l.text === 'DV') pill.title = 'Dolby Vision';
      wrap.appendChild(pill);
    });
    host.appendChild(wrap);
  }

  function fetchBatch(client, uid, ids) {
    ids.forEach(function (id) { inflight[id] = true; });
    client.getItems(uid, { Ids: ids.join(','), Fields: 'MediaSources', EnableImages: false, EnableUserData: false }).then(function (r) {
      var seen = {};
      (r.Items || []).forEach(function (it) {
        seen[key(it.Id)] = true;
        cache.set(key(it.Id), labelsFor(it));
      });
      ids.forEach(function (id) {
        delete inflight[id];
        if (!seen[id]) cache.set(id, []);
      });
      schedule();
    }, function () {
      ids.forEach(function (id) {
        delete inflight[id];
        retryAt[id] = Date.now() + RETRY_MS;
      });
    });
  }

  function run() {
    timer = null;
    var client = api();
    if (isTv() || !client || !client.getCurrentUserId) return;
    var uid = client.getCurrentUserId();
    if (!uid) return;
    if (uid !== userId) { cache = new Map(); userId = uid; }
    var cards = document.querySelectorAll('.card[data-id][data-type="Movie"]');
    var need = [];
    var now = Date.now();
    for (var i = 0; i < cards.length; i++) {
      var id = key(cards[i].getAttribute('data-id'));
      var labels = cache.get(id);
      if (labels !== undefined) { apply(cards[i], id, labels); continue; }
      if (inflight[id] || (retryAt[id] && retryAt[id] > now) || need.indexOf(id) !== -1) continue;
      need.push(id);
    }
    for (var b = 0; b < need.length; b += BATCH) fetchBatch(client, uid, need.slice(b, b + BATCH));
  }

  function schedule() {
    if (timer || isTv()) return;
    timer = setTimeout(run, DELAY_MS);
  }

  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();

/*
 * Subtitle size default. Jellyfin 12.2 renders "Normal" text subtitles at 1.36em and keeps
 * the chosen size only in browser localStorage (localplayersubtitleappearance3), not per user
 * on the server, so every device falls back to Normal. Seed "small" (1em) on first load; a
 * device where someone later picks a size in Settings keeps that choice.
 */
(function () {
  'use strict';
  if (window.__jellyTvPlusSubtitles) return;
  window.__jellyTvPlusSubtitles = true;

  var KEY = 'localplayersubtitleappearance3';
  try {
    if (!localStorage.getItem(KEY)) {
      localStorage.setItem(KEY, JSON.stringify({ textSize: 'small' }));
    }
  } catch (e) {
    /* storage unavailable: keep Jellyfin defaults */
  }
})();

/*
 * Phone tab bar. Below 600px the CSS turns Jellyfin's navigation drawer into an always-visible
 * bottom tab bar, but Jellyfin still treats that drawer as closed. A tap on a tab also reaches the
 * handler that toggles the drawer, which would leave it "open" behind the bar: page scroll locked,
 * focus trapped in the bar, the app hidden from screen readers. On a phone the tap is passed to
 * the tab's link only, and a drawer that opens some other way is closed again.
 */
(function () {
  'use strict';
  if (window.__jellyTvPlusTabBar) return;
  window.__jellyTvPlusTabBar = true;

  var COOLDOWN_MS = 600; // longer than Jellyfin's drawer animation, so closing is not read as opening
  var closedAt = 0;

  function phone() {
    return !document.documentElement.classList.contains('layout-tv') && window.matchMedia('(max-width: 600px)').matches;
  }

  // Jellyfin keeps the drawer mounted on every page while signed in, below its "md" breakpoint
  function drawer() {
    var modal = document.querySelector('.MuiDrawer-modal');
    var paper = modal && modal.querySelector('.MuiDrawer-paper');
    if (!paper || !paper.querySelector('a[href="#/home"]')) return null;
    // Jellyfin wraps the tab list in a div whose click and keydown handlers toggle the drawer
    return { modal: modal, paper: paper, wrapper: paper.querySelector('[role="presentation"]') };
  }

  function reactProps(el) {
    if (!el) return null;
    var keys = Object.keys(el);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('__reactProps$') === 0) return el[keys[i]];
    }
    return null;
  }

  // React reads an element's handlers from its props when the event reaches it, after this capture listener
  function silence(wrapper, name) {
    var props = reactProps(wrapper);
    if (!props || typeof props[name] !== 'function') return false;
    props[name] = function () {};
    return true;
  }

  ['click', 'keydown'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (!phone()) return;
      var p = drawer();
      if (!p || !p.paper.contains(e.target)) return;
      if (silence(p.wrapper, type === 'click' ? 'onClick' : 'onKeyDown')) return;
      // no React props to lean on: keep the event from Jellyfin and follow the link ourselves
      e.stopPropagation();
      if (type !== 'click') return;
      var link = e.target.closest('a[href]');
      if (!link) return;
      e.preventDefault();
      location.hash = link.getAttribute('href').slice(1);
    }, true);
  });

  function isOpen(p) {
    var backdrop = p.modal.querySelector('.MuiBackdrop-root');
    return !!backdrop && backdrop.style.visibility !== 'hidden';
  }

  // clicking the backdrop is how Jellyfin's own drawer closes
  function close(p) {
    var backdrop = p.modal.querySelector('.MuiBackdrop-root');
    if (backdrop) backdrop.click();
    closedAt = Date.now();
    setTimeout(settle, COOLDOWN_MS + 50);
  }

  function dialogOpen(modal) {
    var modals = document.body.querySelectorAll(':scope > .MuiModal-root:not([aria-hidden="true"])');
    for (var i = 0; i < modals.length; i++) {
      if (modals[i] !== modal) return true;
    }
    return false;
  }

  function settle() {
    var p = drawer();
    if (!p || !phone() || Date.now() - closedAt < COOLDOWN_MS) return;
    if (isOpen(p)) { close(p); return; }
    // the bar is always on screen, so Jellyfin's closed-drawer flag must not hide it from screen readers
    if (p.modal.getAttribute('aria-hidden') === 'true' && !dialogOpen(p.modal)) p.modal.setAttribute('aria-hidden', 'false');
  }

  new MutationObserver(settle).observe(document.body, { childList: true, attributes: true, attributeFilter: ['style'] });
  window.addEventListener('hashchange', settle);
  window.addEventListener('resize', settle);
  document.addEventListener('pointerdown', settle, true);
  document.addEventListener('keydown', settle, true);
  document.addEventListener('touchstart', settle, true);
  settle();
})();
