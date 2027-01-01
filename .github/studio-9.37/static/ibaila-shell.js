/* Music Vault 9.35 — complete iBaila-inspired interface replacement.
 * The old page remains only as an off-screen compatibility runtime for its
 * established audio engine, API helpers and service-worker/updater bindings.
 */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const app = $('ibaila-app');
  if (!app || app.dataset.bound === '1') return;
  app.dataset.bound = '1';

  const state = {
    member: localStorage.getItem('mv_profile') || 'Owner',
    members: [], settings: {}, playlists: [], tracks: [], albums: [], artists: [],
    recent: [], favorites: [], history: [], queue: [], current: null,
    currentAlbum: null, albumTracks: [], currentLyrics: [], lyricSource: '',
    page: 'library', category: '', layout: 'grid', searchTimer: 0,
    isPlaying: false, audio: null, raf: 0, analyser: null, audioContext: null,
    frequency: null, colorSample: '#7b8058', lastTrackId: 0, downloaded: [],
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false
  };

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const profilePath = (path) => `/api/${path.replace(/^\//, '')}${path.includes('?') ? '&' : '?'}member=${encodeURIComponent(state.member)}`;
  const api = async (path, options = {}) => {
    const url = path.startsWith('/api/') && !path.includes('member=') ? profilePath(path.slice(5)) : path;
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options });
    let data = {};
    try { data = await response.json(); } catch (_) { /* Preserve HTTP failure below. */ }
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  };
  const post = (path, payload) => api(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const artUrl = (item) => {
    if (!item) return '';
    if (item.art_url) return item.art_url;
    const p = new URLSearchParams();
    if (item.folder || item.path) p.set('folder', item.folder || item.path.replace(/[\\/][^\\/]*$/, ''));
    if (item.album_artist || item.artist) p.set('artist', item.album_artist || item.artist || '');
    if (item.album) p.set('album', item.album);
    p.set('member', state.member);
    return `/api/art?${p.toString()}`;
  };
  const duration = (seconds) => {
    const n = Number(seconds || 0);
    if (!Number.isFinite(n) || n < 0) return '0:00';
    return `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
  };
  const toast = (message) => {
    const node = $('ib-toast');
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 2800);
  };
  const listEmpty = (message) => `<div class="ib-empty">${esc(message)}</div>`;
  const setImage = (node, url) => {
    if (!node || !url) return;
    node.src = url;
    node.hidden = false;
    node.onerror = () => { node.hidden = true; };
  };

  function setPage(page) {
    const allowed = ['home', 'library', 'search', 'favorites', 'profile', 'more'];
    state.page = allowed.includes(page) ? page : 'library';
    document.querySelectorAll('.ib-page').forEach(el => { el.hidden = el.dataset.view !== state.page; });
    document.querySelectorAll('[data-action="page"]').forEach(el => {
      el.classList.toggle('active', el.dataset.page === state.page);
    });
    $('ib-main').scrollTo({ top: 0, behavior: state.reducedMotion ? 'auto' : 'smooth' });
    if (state.page === 'favorites') loadFavorites();
    if (state.page === 'profile') loadProfileView();
    if (state.page === 'home') loadHome();
    if (state.page === 'search') $('ib-search-input')?.focus({ preventScroll: true });
  }

  function albumCard(item, index) {
    const title = item.album || item.title || 'Unknown Album';
    const artist = item.album_artist || item.artist || 'Unknown Artist';
    const image = artUrl(item);
    return `<article class="ib-album-card" data-album-index="${index}" tabindex="0" role="button" aria-label="Open ${esc(title)}">
      <div class="ib-album-cover"><img src="${esc(image)}" alt="" loading="lazy" onerror="this.hidden=true"><span class="ib-album-fallback">♫</span>
        <button class="ib-card-play" data-action="play-album-card" data-album-index="${index}" aria-label="Play ${esc(title)}">▶</button></div>
      <strong class="ib-album-title">${esc(title)}</strong><small class="ib-album-subtitle">${esc(artist)} · ${Number(item.tracks || 0)} songs</small></article>`;
  }

  function renderAlbums(target, items) {
    if (!target) return;
    target.innerHTML = items.length ? items.map(albumCard).join('') : listEmpty('Your collection is waiting for its first album. Import music or scan your connected drive.');
  }

  function trackRow(track, index, opts = {}) {
    const id = Number(track.id || 0);
    const favourite = state.favorites.some(item => Number(item.id) === id);
    const img = artUrl(track);
    return `<div class="ib-track-row" data-track-id="${id}" data-track-index="${index}">
      <span class="ib-track-index">${String(index + 1).padStart(2, '0')}</span>
      <div class="ib-track-main" data-action="play-track"><img class="ib-track-art" src="${esc(img)}" alt="" loading="lazy" onerror="this.hidden=true">
        <div class="ib-track-meta"><strong>${esc(track.title || 'Unknown Track')}</strong><small>${esc(track.artist || track.album_artist || 'Unknown Artist')}</small></div></div>
      <span class="ib-track-album">${esc(track.album || '')}</span><span class="ib-track-duration">${duration(track.duration)}</span>
      <button class="ib-track-action ${favourite ? 'is-favorite' : ''}" data-action="favorite-track" title="Favorite" aria-label="Favorite">${favourite ? '♥' : '♡'}</button>
      <button class="ib-track-action" data-action="track-more" title="More actions" aria-label="More actions">•••</button></div>`;
  }

  function renderTracks(target, items, empty = 'No songs found.') {
    if (!target) return;
    target.innerHTML = items.length ? items.map((track, index) => trackRow(track, index)).join('') : listEmpty(empty);
  }

  function renderArtists(items) {
    const target = $('ib-library-results');
    if (!target) return;
    target.innerHTML = items.length ? `<div class="ib-artist-grid">${items.map(item => `<button class="ib-artist-card" data-action="artist-open" data-artist="${esc(item.artist)}"><span class="ib-artist-avatar">♫</span><strong>${esc(item.artist)}</strong><small>${Number(item.tracks || 0)} songs · ${Number(item.albums || 0)} albums</small></button>`).join('')}</div>` : listEmpty('No artists found.');
  }

  function renderPlaylists() {
    const side = $('ib-sidebar-playlists');
    if (side) side.innerHTML = state.playlists.length ? state.playlists.map(p => `<button class="ib-side-link" data-action="open-playlist" data-playlist-id="${Number(p.id)}"><span>▤</span>${esc(p.name)}</button>`).join('') : '<span class="ib-muted">Your playlists appear here.</span>';
    const target = $('ib-library-results');
    if (state.category === 'playlists' && target) {
      target.innerHTML = state.playlists.length ? `<div class="ib-playlist-grid">${state.playlists.map(p => `<button class="ib-playlist-tile" data-action="open-playlist" data-playlist-id="${Number(p.id)}"><span>♫</span><strong>${esc(p.name)}</strong><small>${Number(p.tracks || 0)} songs · ${esc(state.member)}</small></button>`).join('')}</div>` : listEmpty('No playlists yet. Create one to keep your favorite tracks together.');
    }
  }

  async function loadLibrary() {
    try {
      const [recent, albums] = await Promise.all([
        api('/api/library/recent-albums?limit=12'), api('/api/library?view=albums&limit=80')
      ]);
      state.recent = recent.items || [];
      state.albums = albums.items || [];
      renderAlbums($('ib-library-recent'), state.recent);
      renderAlbums($('ib-home-recent'), state.recent.slice(0, 8));
      $('ib-library-summary').textContent = `${Number(albums.total || 0)} albums in ${state.member}'s library`;
      const [playlistData, status] = await Promise.all([
        api(`/api/personal/${encodeURIComponent(state.member)}/playlists`), api('/api/status')
      ]);
      state.playlists = playlistData.playlists || [];
      state.downloaded = (status.jobs || []).filter(job => String(job.status || '').toLowerCase() === 'complete');
      renderPlaylists();
      await loadFavorites();
    } catch (error) { toast(error.message); }
  }

  async function loadHome() {
    try {
      if (!state.recent.length) await loadLibrary();
      const data = await api(`/api/personal/${encodeURIComponent(state.member)}/history`);
      state.history = data.items || [];
      $('ib-home-history').innerHTML = state.history.length ? state.history.slice(0, 10).map(item => `<button class="ib-history-card" data-action="play-track-id" data-track-id="${Number(item.id)}"><img src="${esc(artUrl(item))}" alt="" onerror="this.hidden=true"><span><strong>${esc(item.title)}</strong><small>${esc(item.artist || item.album || '')}</small></span></button>`).join('') : listEmpty('Your listening history will appear here.');
      const hero = state.recent[0];
      if (hero) {
        $('ib-home-hero-title').textContent = hero.album || 'Your music, in its own light.';
        $('ib-home-hero-subtitle').textContent = `${hero.album_artist || 'Your library'} · ${Number(hero.tracks || 0)} songs`;
        const art = $('ib-home-hero-art');
        art.querySelector('img')?.remove();
        const image = document.createElement('img'); image.alt = ''; image.src = artUrl(hero); image.onerror = () => image.remove(); art.prepend(image);
      }
    } catch (error) { toast(error.message); }
  }

  async function showCategory(category) {
    state.category = category;
    $('ib-library-results-section').hidden = false;
    $('ib-library-results-title').textContent = ({ playlists: 'Playlists', artists: 'Artists', albums: 'Albums', tracks: 'Songs', downloaded: 'Downloaded' })[category] || 'Library';
    $('ib-library-results-meta').textContent = category === 'downloaded' ? 'Completed downloads' : `From ${state.member}'s library`;
    $('ib-library-recent').parentElement.hidden = true;
    const target = $('ib-library-results'); target.innerHTML = '<div class="ib-empty">Loading your collection…</div>';
    if (category === 'playlists') { renderPlaylists(); return; }
    try {
      if (category === 'downloaded') {
        target.innerHTML = state.downloaded.length ? state.downloaded.map(job => `<div class="ib-download-row"><span>⇩</span><div><strong>${esc(job.title || job.source || 'Download')}</strong><small>Completed</small></div></div>`).join('') : listEmpty('No completed downloads are available for this profile yet.');
        return;
      }
      const data = await api(`/api/library?view=${category}&limit=200`);
      if (category === 'artists') { state.artists = data.items || []; renderArtists(state.artists); }
      else if (category === 'albums') { state.albums = data.items || []; renderAlbums(target, state.albums); }
      else { state.tracks = data.items || []; renderTracks(target, state.tracks, 'No tracks are available in this profile.'); }
    } catch (error) { target.innerHTML = listEmpty(error.message); }
  }

  function backToLibrary() {
    state.category = '';
    $('ib-library-results-section').hidden = true;
    $('ib-library-recent').parentElement.hidden = false;
  }

  async function openAlbum(item) {
    if (!item) return;
    state.currentAlbum = item;
    $('ib-album-title').textContent = item.album || item.title || 'Album';
    $('ib-album-artist').textContent = item.album_artist || item.artist || 'Unknown Artist';
    $('ib-album-count').textContent = `${Number(item.tracks || 0)} songs`;
    $('ib-album-art').style.backgroundImage = `url("${artUrl(item).replace(/["\\]/g, '')}")`;
    $('ib-album-tracks').innerHTML = listEmpty('Loading tracks…');
    $('ib-album-overlay').hidden = false;
    try {
      const params = new URLSearchParams({ artist: item.album_artist || item.artist || '', album: item.album || item.title || '' });
      if (item.folder || item.path) params.set('folder', item.folder || item.path.replace(/[\\/][^\\/]*$/, ''));
      params.set('member', state.member);
      const data = await api(`/api/album/tracks?${params}`);
      state.albumTracks = data.items || [];
      $('ib-album-count').textContent = `${state.albumTracks.length} songs`;
      $('ib-album-tracks').innerHTML = state.albumTracks.length ? state.albumTracks.map((track, index) => trackRow(track, index)).join('') : listEmpty('No playable tracks were found for this album.');
    } catch (error) { $('ib-album-tracks').innerHTML = listEmpty(error.message); }
  }

  async function openPlaylist(id) {
    const playlist = state.playlists.find(item => Number(item.id) === Number(id));
    if (!playlist) return;
    $('ib-library-results-section').hidden = false;
    $('ib-library-recent').parentElement.hidden = true;
    $('ib-library-results-title').textContent = playlist.name;
    $('ib-library-results-meta').textContent = `${Number(playlist.tracks || 0)} songs · Private to ${state.member}`;
    setPage('library');
    $('ib-library-results-section').hidden = false;
    const target = $('ib-library-results'); target.innerHTML = listEmpty('Loading playlist…');
    try {
      const data = await api(`/api/personal/${encodeURIComponent(state.member)}/playlists/${Number(id)}/tracks`);
      const tracks = data.items || [];
      target.innerHTML = tracks.length ? `<div class="ib-list-actions"><button class="ib-primary-button" data-action="play-current-list">▶ Play All</button><button class="ib-ghost-button" data-action="shuffle-current-list">⤨ Shuffle</button></div>${tracks.map((track, i) => trackRow(track, i)).join('')}` : listEmpty('This playlist is empty. Add songs from your library.');
      state.tracks = tracks;
    } catch (error) { target.innerHTML = listEmpty(error.message); }
  }

  async function loadFavorites() {
    try {
      const data = await api(`/api/personal/${encodeURIComponent(state.member)}/favorites`);
      state.favorites = data.items || [];
      renderTracks($('ib-favorites-list'), state.favorites, 'No favorites yet. Tap the heart on any track to save it here.');
    } catch (error) { $('ib-favorites-list').innerHTML = listEmpty(error.message); }
  }

  async function loadProfileView() {
    try {
      const [family, settings] = await Promise.all([
        api('/api/family'), api(`/api/profile/${encodeURIComponent(state.member)}/settings`)
      ]);
      state.members = family.members || [];
      state.settings = settings || {};
      $('ib-profile-heading').textContent = settings.name || state.member;
      $('ib-profile-detail').textContent = `${state.playlists.length} personal playlists · profile-scoped favorites and history`;
      $('ib-profile-orb').textContent = settings.avatar || state.member.slice(0, 1).toUpperCase();
      $('ib-profile-color').value = settings.color || '#d7bb69';
      $('ib-profile-theme').value = settings.theme || 'dark';
      $('ib-profile-list').innerHTML = state.members.map(member => `<button class="ib-profile-choice" data-action="select-profile" data-member="${esc(member.name)}"><span style="background:${esc(member.color || '#b9a2ff')}">${esc((member.name || '?').slice(0,1).toUpperCase())}</span><strong>${esc(member.name)}</strong><small>${member.name === state.member ? 'Current profile' : 'Switch profile'}</small></button>`).join('');
    } catch (error) { toast(error.message); }
  }

  async function openProfileModal() {
    try {
      const data = await api('/api/family');
      state.members = data.members || [];
      $('ib-profile-choices').innerHTML = state.members.map(member => `<button class="ib-profile-choice ${member.name === state.member ? 'active' : ''}" data-action="select-profile" data-member="${esc(member.name)}"><span style="background:${esc(member.color || '#b9a2ff')}">${esc((member.name || '?').slice(0,1).toUpperCase())}</span><strong>${esc(member.name)}</strong><small>${member.name === state.member ? 'Currently listening' : 'Tap to switch'}</small></button>`).join('');
      $('ib-profile-modal').hidden = false;
    } catch (error) { toast(error.message); }
  }

  async function selectProfile(name) {
    try {
      await post('/api/profile/active', { member: name });
      state.member = name;
      localStorage.setItem('mv_profile', name);
      $('ib-profile-modal').hidden = true;
      updateProfileBadge();
      state.recent = []; state.playlists = []; state.favorites = [];
      backToLibrary();
      await loadLibrary();
      await loadHome();
      if (state.page === 'profile') await loadProfileView();
      toast(`Now listening as ${name}`);
    } catch (error) { toast(error.message); }
  }

  function updateProfileBadge() {
    const initial = (state.member || '?').slice(0, 1).toUpperCase();
    $('ib-profile-avatar').textContent = initial; $('ib-profile-name').textContent = state.member;
    $('ib-home-avatar').textContent = initial; $('ib-home-profile').textContent = state.member;
  }

  async function toggleFavorite(trackId) {
    if (!trackId) return;
    try {
      await post(`/api/personal/${encodeURIComponent(state.member)}/favorites`, { track_id: Number(trackId) });
      await loadFavorites();
      if (state.current && Number(state.current.id) === Number(trackId)) paintFavorite();
      toast('Favorites updated');
    } catch (error) { toast(error.message); }
  }

  function paintFavorite() {
    const active = state.current && state.favorites.some(item => Number(item.id) === Number(state.current.id));
    document.querySelectorAll('[data-action="favorite-current"]').forEach(node => node.textContent = active ? '♥' : '♡');
  }

  async function createPlaylist() {
    const name = window.prompt('Name your playlist');
    if (!name || !name.trim()) return;
    try {
      const data = await post(`/api/personal/${encodeURIComponent(state.member)}/playlists`, { name: name.trim() });
      await loadLibrary();
      toast(`Created ${data.name}`);
      if (state.current) await addTrackToPlaylist(state.current.id, data.id);
    } catch (error) { toast(error.message); }
  }

  async function addTrackToPlaylist(trackId, preferredId = null) {
    if (!state.playlists.length) { await createPlaylist(); return; }
    let playlist = preferredId && state.playlists.find(p => Number(p.id) === Number(preferredId));
    if (!playlist) {
      const menu = state.playlists.map((p, i) => `${i + 1}. ${p.name}`).join('\n');
      const choice = Number(window.prompt(`Add to which playlist?\n${menu}\nEnter a number:`));
      playlist = state.playlists[choice - 1];
    }
    if (!playlist) return;
    try { await post(`/api/personal/${encodeURIComponent(state.member)}/playlists/${Number(playlist.id)}/tracks`, { track_id: Number(trackId) }); toast(`Added to ${playlist.name}`); await loadLibrary(); }
    catch (error) { toast(error.message); }
  }

  async function playTracks(items, index = 0, append = false) {
    if (!items?.length) { toast('There are no playable songs in this list.'); return; }
    if (typeof window.playTracks === 'function') {
      if (!append) { state.queue = items.slice(index); syncTrack(items[index]); }
      else state.queue.push(...items);
      window.playTracks(items, index, append);
      openPlayer();
    } else {
      const track = items[index];
      if (!track?.id) { toast('The Music Vault player is not ready.'); return; }
      try {
        const detail = await api(`/api/track/${Number(track.id)}`);
        state.queue = items.slice(index);
        state.current = detail.track;
        const audio = $('mvAudio');
        if (!audio) throw new Error('Audio playback element is unavailable.');
        audio.src = `/api/stream/${Number(track.id)}?member=${encodeURIComponent(state.member)}`;
        await audio.play();
        openPlayer();
      } catch (error) { toast(error.message); }
    }
  }

  function currentTrack() {
    const audio = state.audio;
    if (!audio) return;
    const legacyId = Number(window.currentTrack?.id || window.currentTrackId || 0);
    if (legacyId) return state.current;
    return state.current;
  }

  function openPlayer() { $('ib-player-overlay').hidden = false; paint(); }
  function closePlayer() { $('ib-player-overlay').hidden = true; }
  function showQueue() {
    const tracks = state.queue.length ? state.queue : (state.current ? [state.current] : []);
    $('ib-queue-list').innerHTML = tracks.length ? tracks.map((track, i) => `<div class="ib-queue-item ${state.current && Number(track.id) === Number(state.current.id) ? 'current' : ''}"><img src="${esc(artUrl(track))}" alt="" onerror="this.hidden=true"><div><strong>${esc(track.title)}</strong><small>${esc(track.artist || '')}</small></div><button data-action="queue-play" data-index="${i}" aria-label="Play this song">▶</button></div>`).join('') : listEmpty('Your queue is empty. Choose a track to start listening.');
    $('ib-queue-drawer').hidden = false; $('ib-drawer-backdrop').hidden = false;
  }
  function closeQueue() { $('ib-queue-drawer').hidden = true; $('ib-drawer-backdrop').hidden = true; }

  async function loadLyrics(track) {
    state.currentLyrics = []; state.lyricSource = '';
    $('ib-lyrics-current').textContent = 'Lyrics will appear here when available.';
    $('ib-lyrics-next').textContent = '';
    if (!track?.id) return;
    try {
      const data = await api(`/api/lyrics/${Number(track.id)}`);
      if(state.current?.id!==track.id)return;
      state.lyricSource = data.source || '';
      const text = String(data.text || '');
      const lines = text.split(/\r?\n/).map(line => {
        const match = line.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/);
        if (!match) return null;
        const fraction = match[3] ? Number(`0.${match[3]}`) : 0;
        return { time: Number(match[1]) * 60 + Number(match[2]) + fraction, text: match[4].trim() };
      }).filter(Boolean).sort((a,b) => a.time - b.time);
      state.currentLyrics = lines;
      if (!lines.length && text.trim()) $('ib-lyrics-current').textContent = text.trim().split(/\r?\n/)[0].slice(0, 180);
      else if (!lines.length) $('ib-lyrics-current').textContent = 'No synced lyrics are saved for this song yet.';
      updateLyrics();
    } catch (_) { /* Lyrics are optional; playback must remain uninterrupted. */ }
  }
  function updateLyrics() {
    if (!state.currentLyrics.length || !state.audio) return;
    const time = state.audio.currentTime || 0;
    let index = -1;
    for (let i = 0; i < state.currentLyrics.length; i++) { if (state.currentLyrics[i].time <= time + .08) index = i; else break; }
    $('ib-lyrics-current').textContent = index >= 0 ? state.currentLyrics[index].text : '♪';
    $('ib-lyrics-next').textContent = state.currentLyrics[index + 1]?.text || '';
  }

  window.mvFocusTrack=()=>({member:state.member,track:state.current,audio:state.audio,lyrics:state.currentLyrics});
  function syncTrack(track) {
    if (!track) return;
    state.current = track;
    window.dispatchEvent(new CustomEvent('mv-track-change'));
    state.lastTrackId = Number(track.id || 0);
    const title = track.title || 'Unknown Track', artist = track.artist || track.album_artist || 'Unknown Artist';
    $('ib-mini-title').textContent = title; $('ib-mini-artist').textContent = artist;
    $('ib-now-title').textContent = title; $('ib-now-artist').textContent = artist;
    setImage($('ib-mini-art-img'), artUrl(track)); $('ib-mini-art-fallback').hidden = true;
    setImage($('ib-now-art'), artUrl(track)); $('ib-now-art-fallback').hidden = true;
    const colorImage = $('ib-now-art'); sampleArtwork(colorImage);
    paintFavorite(); loadLyrics(track);
  }

  function paint() {
    const audio = state.audio;
    const playing = !!audio && !audio.paused && !audio.ended;
    state.isPlaying = playing;
    app.classList.toggle('ib-playing', playing);
    document.body.classList.toggle('ib-playing', playing);
    const glyph = playing ? 'Ⅱ' : '▶';
    document.querySelectorAll('[data-action="toggle-play"]').forEach(el => { el.textContent = glyph; el.setAttribute('aria-label', playing ? 'Pause' : 'Play'); });
    const durationValue = audio?.duration || Number(state.current?.duration || 0);
    const at = audio?.currentTime || 0;
    $('ib-time-current').textContent = duration(at); $('ib-time-total').textContent = duration(durationValue);
    $('ib-mini-progress-fill').style.width = durationValue > 0 ? `${Math.min(100, at / durationValue * 100)}%` : '0%';
    $('ib-seek').value = durationValue > 0 ? String(at / durationValue * 1000) : '0';
    updateLyrics();
    if (playing) startAudioVisuals(); else stopAudioVisuals();
  }

  function sampleArtwork(img) {
    if (!img || !img.complete || !img.naturalWidth) return;
    try {
      const canvas = document.createElement('canvas'); canvas.width = 12; canvas.height = 12;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(img, 0, 0, 12, 12);
      const pixels = context.getImageData(0, 0, 12, 12).data;
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < pixels.length; i += 4) { if (pixels[i+3] < 80) continue; r += pixels[i]; g += pixels[i+1]; b += pixels[i+2]; count++; }
      if (!count) return;
      r = Math.round(r/count); g = Math.round(g/count); b = Math.round(b/count);
      state.colorSample = `rgb(${r}, ${g}, ${b})`;
      document.documentElement.style.setProperty('--ib-dynamic-color', state.colorSample);
      document.documentElement.style.setProperty('--ib-accent-rgb', `${r}, ${g}, ${b}`);
    } catch (_) { /* Cross-origin artwork can be used without sampling. */ }
  }

  function startAudioVisuals() {
    if (state.reducedMotion) return;
    if (!state.analyser && state.audio && (state.audio.captureStream || state.audio.mozCaptureStream)) {
      try {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (Context) {
          state.audioContext = new Context();
          const stream = (state.audio.captureStream || state.audio.mozCaptureStream).call(state.audio);
          const source = state.audioContext.createMediaStreamSource(stream);
          state.analyser = state.audioContext.createAnalyser(); state.analyser.fftSize = 128;
          state.frequency = new Uint8Array(state.analyser.frequencyBinCount);
          source.connect(state.analyser);
        }
      } catch (_) { state.analyser = null; }
    }
    if (state.audioContext?.state === 'suspended') state.audioContext.resume().catch(() => {});
    if (state.raf) return;
    const pulse = () => {
      state.raf = 0;
      if (!state.audio || state.audio.paused) return;
      if (state.analyser && state.frequency) {
        state.analyser.getByteFrequencyData(state.frequency);
        let low = 0; for (let i = 0; i < Math.min(10, state.frequency.length); i++) low += state.frequency[i];
        const beat = Math.max(0.12, Math.min(1, low / (Math.min(10, state.frequency.length) * 255)));
        app.style.setProperty('--ib-beat', beat.toFixed(3));
        $('ib-visualizer').style.setProperty('--ib-audio-level', beat.toFixed(3));
      }
      state.raf = requestAnimationFrame(pulse);
    };
    state.raf = requestAnimationFrame(pulse);
  }
  function stopAudioVisuals() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0; app.style.setProperty('--ib-beat', '.12');
  }

  function attachAudio() {
    state.audio = $('mvAudio');
    if (!state.audio || state.audio.dataset.ibailaBound === '1') return;
    state.audio.dataset.ibailaBound = '1';
    const reconcileTrack = () => {
      const source = state.audio.currentSrc || state.audio.src || '';
      const match = String(source).match(/\/api\/stream\/(\d+)(?:[/?#]|$)/);
      const id = match ? Number(match[1]) : 0;
      if (id && id !== state.lastTrackId) {
        state.lastTrackId = id;
        api(`/api/track/${id}`).then(data => { if (Number(state.lastTrackId) === id && data.track) syncTrack(data.track); }).catch(() => {});
      }
    };
    state.audio.addEventListener('play', () => { reconcileTrack(); paint(); });
    state.audio.addEventListener('pause', paint);
    state.audio.addEventListener('ended', paint);
    state.audio.addEventListener('timeupdate', () => { reconcileTrack(); paint(); });
    state.audio.addEventListener('loadedmetadata', paint);
    state.audio.addEventListener('durationchange', paint);
    state.audio.addEventListener('error', () => toast('This track could not be played. Try another song.'));
  }

  async function search(query) {
    const term = query.trim();
    if (!term) { $('ib-search-results').innerHTML = listEmpty('Start typing to search your music.'); return; }
    $('ib-search-results').innerHTML = '<div class="ib-empty">Searching your library…</div>';
    try {
      const data = await api(`/api/library?view=tracks&limit=100&q=${encodeURIComponent(term)}`);
      state.searchResults = data.items || [];
      renderTracks($('ib-search-results'), state.searchResults, 'No matches in this profile.');
    } catch (error) { $('ib-search-results').innerHTML = listEmpty(error.message); }
  }

  async function submitDownload() {
    const url = $('ib-download-url').value.trim();
    if (!url) return toast('Paste a music URL first.');
    if (!$('ib-download-rights').checked) return toast('Confirm that you have permission to download this content.');
    try {
      const data = await post('/api/queue', { urls: [url], rights_confirmed: true, member: state.member });
      $('ib-download-modal').hidden = true; $('ib-download-url').value = ''; $('ib-download-rights').checked = false;
      if (data.added) await post('/api/start', {});
      toast(data.added ? 'Added to your download queue.' : 'This download is already queued.');
      showQueueStatus();
    } catch (error) { toast(error.message); }
  }

  async function showQueueStatus() {
    try {
      const data = await api('/api/status');
      const jobs = (data.jobs || []).filter(job => !job.submitted_by || job.submitted_by === state.member);
      $('ib-queue-list').innerHTML = jobs.length ? jobs.map(job => `<div class="ib-queue-item"><span class="ib-queue-job-icon">⇩</span><div><strong>${esc(job.title || job.source || 'Download')}</strong><small>${esc(job.status || 'Queued')}${job.detail ? ` · ${esc(job.detail)}` : ''}</small></div></div>`).join('') : listEmpty('No downloads in this profile queue.');
      $('ib-queue-drawer').hidden = false; $('ib-drawer-backdrop').hidden = false;
    } catch (error) { toast(error.message); }
  }

  async function importFiles(files) {
    if (!files?.length) return;
    const body = new FormData();
    [...files].forEach(file => body.append('files', file));
    body.append('member', state.member);
    try {
      const result = await api('/api/upload', { method: 'POST', body });
      toast(`${Number(result.added || 0)} item(s) added to the import queue.`);
      try { await post('/api/start', {}); } catch (_) { /* USB may need mounting before processing. */ }
      await loadLibrary();
    } catch (error) { toast(error.message); }
  }

  async function createProfile() {
    const name = window.prompt('Name the new profile');
    if (!name || !name.trim()) return;
    try {
      await post('/api/family', { name: name.trim(), color: '#d7bb69' });
      await selectProfile(name.trim());
    } catch (error) { toast(error.message); }
  }

  async function saveProfileSettings() {
    const settings = {
      name: state.member, color: $('ib-profile-color').value, avatar: state.settings.avatar || state.member.slice(0,1).toUpperCase(),
      theme: $('ib-profile-theme').value, autoplay: false, shuffle: !!state.settings.shuffle
    };
    try {
      const data = await post(`/api/profile/${encodeURIComponent(state.member)}/settings`, settings);
      state.settings = data; updateProfileBadge(); toast('Profile settings saved.');
      if (data.name !== state.member) await selectProfile(data.name);
    } catch (error) { toast(error.message); }
  }

  function playCurrentList(shuffle = false) {
    const rows = state.tracks || [];
    if (!rows.length) return toast('There are no songs in this list.');
    const list = rows.slice();
    if (shuffle) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    playTracks(list, 0, false);
  }

  async function handleAction(action, element, row) {
    const trackId = Number(row?.dataset.trackId || element.dataset.trackId || 0);
    switch (action) {
      case 'page': setPage(element.dataset.page); break;
      case 'library-category': backToLibrary(); showCategory(element.dataset.category); break;
      case 'library-home': backToLibrary(); break;
      case 'library-view': state.layout = state.layout === 'grid' ? 'list' : 'grid'; app.classList.toggle('ib-list-layout', state.layout === 'list'); break;
      case 'profile-dialog': openProfileModal(); break;
      case 'close-profile': $('ib-profile-modal').hidden = true; break;
      case 'create-profile': createProfile(); break;
      case 'select-profile': selectProfile(element.dataset.member); break;
      case 'create-playlist': createPlaylist(); break;
      case 'artist-open': $('ib-search-input').value = element.dataset.artist; setPage('search'); search(element.dataset.artist); break;
      case 'open-playlist': openPlaylist(element.dataset.playlistId); break;
      case 'play-track': if (row) { const data = await api(`/api/track/${trackId}`); playTracks([data.track], 0); } break;
      case 'play-track-id': { const data = await api(`/api/track/${trackId}`); playTracks([data.track], 0); break; }
      case 'favorite-track': case 'favorite-current': await toggleFavorite(trackId || state.current?.id); break;
      case 'track-more': if (trackId) {
        const choice = window.prompt('Track actions:\n1. Add to playlist\n2. Play next\n3. Play now\nEnter a number:');
        if (choice === '1') await addTrackToPlaylist(trackId);
        else if (choice === '2') { const data = await api(`/api/track/${trackId}`); await playTracks([data.track], 0, true); }
        else if (choice === '3') { const data = await api(`/api/track/${trackId}`); await playTracks([data.track], 0); }
      } break;
      case 'play-album-card': {
        const item = state.recent[Number(element.dataset.albumIndex)] || state.albums[Number(element.dataset.albumIndex)];
        if (item) { const params = new URLSearchParams({ artist: item.album_artist || '', album: item.album || '', folder: item.folder || item.path || '', member: state.member }); const data = await api(`/api/album/tracks?${params}`); playTracks(data.items || [], 0); }
        break;
      }
      case 'play-album': playTracks(state.albumTracks, 0); break;
      case 'shuffle-album': { const list = state.albumTracks.slice().sort(() => Math.random() - .5); playTracks(list, 0); break; }
      case 'close-album': $('ib-album-overlay').hidden = true; break;
      case 'play-recent': {
        const data = await api('/api/library?view=tracks&limit=100'); state.tracks = data.items || []; playTracks(state.tracks, 0); break;
      }
      case 'play-favorites': playTracks(state.favorites, 0); break;
      case 'play-current-list': playCurrentList(false); break;
      case 'shuffle-current-list': playCurrentList(true); break;
      case 'open-player': openPlayer(); break;
      case 'close-player': closePlayer(); break;
      case 'toggle-play': if (typeof window.togglePlayback === 'function') window.togglePlayback(); else if (state.audio) state.audio.paused ? state.audio.play() : state.audio.pause(); paint(); break;
      case 'next-track': window.nextTrack?.(); break;
      case 'previous-track': window.previousTrack?.(); break;
      case 'stop': if (window.mv923ClearPlayer) window.mv923ClearPlayer(); else if (state.audio) { state.audio.pause(); state.audio.removeAttribute('src'); state.audio.load(); } state.current = null; state.queue = []; state.lastTrackId = 0; paint(); break;
      case 'queue': showQueue(); break;
      case 'queue-play': { const i = Number(element.dataset.index); if (state.queue[i]) playTracks(state.queue, i); closeQueue(); break; }
      case 'close-drawer': closeQueue(); break;
      case 'history': setPage('home'); await loadHome(); break;
      case 'download-url': $('ib-download-modal').hidden = false; break;
      case 'close-download': $('ib-download-modal').hidden = true; break;
      case 'submit-download': submitDownload(); break;
      case 'import-files': $('ib-file-import').click(); break;
      case 'studio': openPlayer(); break;
      case 'videos': toast('Open Music Videos from your existing collection in More on the next screen.'); break;
      case 'settings': {
        try { const status = await api('/api/status'); toast(status.destination_ready ? `Music folder: ${status.destination}` : 'Connect or select a writable music folder in the existing storage settings.'); }
        catch (error) { toast(error.message); }
        break;
      }
      case 'edit-profile': setPage('profile'); break;
      case 'save-profile': saveProfileSettings(); break;
      case 'mode': setMode(element.dataset.mode); break;
      default: break;
    }
  }

  function setMode(mode) {
    const value = mode === 'phone' ? 'phone' : 'desktop';
    app.dataset.mode = value; localStorage.setItem('mv_ibaila_mode', value);
    document.querySelectorAll('[data-mode]').forEach(button => button.classList.toggle('active', button.dataset.mode === value));
  }

  app.addEventListener('click', async (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl || !app.contains(actionEl)) {
      const album = event.target.closest('[data-album-index]');
      if (album && !event.target.closest('[data-action]')) openAlbum(state.recent[Number(album.dataset.albumIndex)] || state.albums[Number(album.dataset.albumIndex)]);
      return;
    }
    event.preventDefault();
    const row = actionEl.closest('[data-track-id]');
    try { await handleAction(actionEl.dataset.action, actionEl, row); }
    catch (error) { toast(error.message || 'That action could not be completed.'); }
  });

  app.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-album-index]')) {
      event.preventDefault(); openAlbum(state.recent[Number(event.target.dataset.albumIndex)] || state.albums[Number(event.target.dataset.albumIndex)]);
    }
  });
  $('ib-global-search').addEventListener('focus', () => { setPage('search'); $('ib-search-input').focus({ preventScroll: true }); });
  $('ib-global-search').addEventListener('input', event => { $('ib-search-input').value = event.target.value; setPage('search'); clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => search(event.target.value), 220); });
  $('ib-search-input').addEventListener('input', event => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => search(event.target.value), 220); });
  $('ib-file-import').addEventListener('change', event => { importFiles(event.target.files); event.target.value = ''; });
  $('ib-seek').addEventListener('input', event => { if (state.audio?.duration) state.audio.currentTime = Number(event.target.value) / 1000 * state.audio.duration; });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPage('search'); $('ib-search-input').focus(); }
    if (event.key === 'Escape') { closePlayer(); closeQueue(); $('ib-album-overlay').hidden = true; $('ib-profile-modal').hidden = true; $('ib-download-modal').hidden = true; }
  });

  function init() {
    document.body.className = 'ibaila-body';
    document.documentElement.classList.remove('mv89-boot', 'mv88-boot', 'mv922-android');
    document.documentElement.style.colorScheme = 'dark';
    setMode(localStorage.getItem('mv_ibaila_mode') || (window.innerWidth <= 760 ? 'phone' : 'desktop'));
    updateProfileBadge(); attachAudio();
    loadLibrary().then(() => loadHome());
    // Preserve the app's selected profile when possible, but reconcile with the server.
    api('/api/family').then(data => {
      state.members = data.members || [];
      if (!state.members.some(member => member.name === state.member) && data.active) {
        state.member = data.active; localStorage.setItem('mv_profile', state.member); updateProfileBadge();
        state.recent = []; loadLibrary().then(loadHome);
      }
    }).catch(error => toast(error.message));
    paint();
    if (window.ResizeObserver) new ResizeObserver(() => { if (window.innerWidth <= 760 && app.dataset.mode === 'desktop') app.dataset.narrow = '1'; else delete app.dataset.narrow; }).observe(app);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

