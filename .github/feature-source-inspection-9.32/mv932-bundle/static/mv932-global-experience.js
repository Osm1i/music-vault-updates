/* Music Vault 9.32 — Responsive Studio + YouTube Music Videos for phone, tablet and desktop. */
(() => {
  'use strict';
  if (window.__mv932GlobalExperience) return;
  window.__mv932GlobalExperience = true;

  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const member = () => String(window.activeProfile || localStorage.getItem('mv_profile') || 'Owner').trim() || 'Owner';
  const api = async (url, options = {}) => {
    const response = await fetch(url, options);
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  };
  const toast = message => {
    if (typeof window.toast === 'function') window.toast(message);
    else console.info('[Music Vault]', message);
  };

  let savedVideos = [];
  let savedPlaylists = [];
  let loadedForMember = '';
  let clockTimer = null;
  let playerTimer = null;
  let lastMember = member();

  function goPage(name) {
    if (typeof window.mvGoPage === 'function') window.mvGoPage(name);
    else {
      document.querySelectorAll('.page').forEach(page => page.classList.toggle('active', page.id === `page-${name}`));
      document.querySelectorAll('[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === name));
    }
    const crumb = $('#crumb');
    if (crumb) crumb.textContent = name === 'studio' ? 'Music Vault / Studio' : name === 'videos' ? 'Music Vault / Videos' : crumb.textContent;
    if (name === 'studio') openStudio();
    if (name === 'videos') openVideos();
  }

  function studioMarkup() {
    return `
      <section class="page mv932-page mv932-studio-page" id="page-studio" aria-label="Music Vault Studio">
        <div class="mv932-studio-shell">
          <header class="mv932-studio-head">
            <div class="mv932-wordmark"><span class="mv932-vault-icon">♫</span><span><b>MUSIC VAULT</b><small>YOUR MUSIC. YOUR SPACE.</small></span></div>
            <div class="mv932-head-tools">
              <div class="mv932-theme-picks" role="group" aria-label="Studio theme">
                <button type="button" data-mv932-theme="gold" aria-label="Gold theme" title="Gold"></button>
                <button type="button" data-mv932-theme="purple" aria-label="Purple theme" title="Purple"></button>
                <button type="button" data-mv932-theme="emerald" aria-label="Emerald theme" title="Emerald"></button>
                <button type="button" data-mv932-theme="sunset" aria-label="Sunset theme" title="Sunset"></button>
              </div>
              <button class="mv932-quiet-button" type="button" data-mv932-action="wallpaper">▧ Wallpaper</button>
              <input id="mv932-wallpaper-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden>
            </div>
          </header>

          <section class="mv932-hero">
            <div class="mv932-hero-copy">
              <div class="mv932-kicker">YOUR PERSONAL SOUND SPACE</div>
              <div class="mv932-date" id="mv932-date"></div>
              <div class="mv932-clock" id="mv932-clock">--:--</div>
              <p>One place for your library, your discoveries and the videos you love.</p>
              <div class="mv932-hero-actions">
                <button class="mv932-primary-button" type="button" data-mv932-action="videos">▶ Open Music Videos</button>
                <button class="mv932-quiet-button" type="button" data-mv932-action="home">Back to Listen Now</button>
              </div>
            </div>
            <div class="mv932-hero-art" aria-hidden="true"><div class="mv932-disc"><span>♫</span></div><div class="mv932-orbit mv932-orbit-a"></div><div class="mv932-orbit mv932-orbit-b"></div><div class="mv932-wave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
          </section>

          <div class="mv932-dashboard-grid">
            <article class="mv932-card mv932-now-card">
              <div class="mv932-card-heading"><div><span class="mv932-kicker">NOW PLAYING</span><h2>Your soundtrack</h2></div><span class="mv932-state" id="mv932-audio-state">READY</span></div>
              <div class="mv932-now-content">
                <div class="mv932-art-frame"><img id="mv932-now-art" alt="Current album artwork"><span id="mv932-art-fallback">♫</span></div>
                <div class="mv932-now-meta"><strong id="mv932-now-title">Choose something to play</strong><span id="mv932-now-artist">Your library · Music Vault Player</span>
                  <div class="mv932-now-controls"><button type="button" data-mv932-action="previous" aria-label="Previous track">◀|</button><button type="button" class="mv932-play-control" data-mv932-action="toggle" aria-label="Play or pause">▶</button><button type="button" data-mv932-action="next" aria-label="Next track">|▶</button><button type="button" class="mv932-quiet-button" data-mv932-action="expand">Expand player ↗</button></div>
                </div>
              </div>
              <div class="mv932-progress"><i id="mv932-progress"></i></div>
              <div class="mv932-card-foot"><span>Connected to your existing Music Vault audio player</span><span class="mv932-visualizer" id="mv932-visualizer"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></div>
            </article>

            <article class="mv932-card mv932-search-card">
              <div class="mv932-card-heading"><div><span class="mv932-kicker">ONE SEARCH · FOUR SERVICES</span><h2>Find your next track</h2></div><span class="mv932-search-glyph">⌕</span></div>
              <form class="mv932-search-form" id="mv932-search-form"><input id="mv932-search-query" type="search" placeholder="Song, artist or album…" autocomplete="off" aria-label="Search across music services"><button class="mv932-primary-button" type="submit">Search</button></form>
              <div class="mv932-providers" id="mv932-providers">
                <a href="#" target="_blank" rel="noopener noreferrer" data-mv932-provider="Spotify" aria-disabled="true"><b>◉</b><span>Spotify</span><small>Search results ↗</small></a>
                <a href="#" target="_blank" rel="noopener noreferrer" data-mv932-provider="YouTube" aria-disabled="true"><b>▶</b><span>YouTube</span><small>Search results ↗</small></a>
                <a href="#" target="_blank" rel="noopener noreferrer" data-mv932-provider="SoundCloud" aria-disabled="true"><b>☁</b><span>SoundCloud</span><small>Search results ↗</small></a>
                <a href="#" target="_blank" rel="noopener noreferrer" data-mv932-provider="Apple Music" aria-disabled="true"><b>♫</b><span>Apple Music</span><small>Search results ↗</small></a>
              </div>
              <p class="mv932-note" id="mv932-search-note">Enter a search, then choose a service. Sign-in, subscriptions and playback stay with each provider.</p>
            </article>
          </div>

          <article class="mv932-card mv932-video-showcase">
            <div class="mv932-card-heading"><div><span class="mv932-kicker">YOUR SAVED COLLECTION</span><h2>Music Videos</h2><p>Keep your favorite YouTube performances and official videos together.</p></div><button class="mv932-quiet-button" type="button" data-mv932-action="videos">View all videos ↗</button></div>
            <div class="mv932-video-preview" id="mv932-video-preview"><div class="mv932-empty">Your saved YouTube videos will appear here.</div></div>
            <div class="mv932-card-foot"><span>Video links stay separate from your downloaded audio library.</span><button type="button" class="mv932-text-button" data-mv932-action="add-video">＋ Add a YouTube link</button></div>
          </article>
          <footer class="mv932-footer"><span>MUSIC VAULT · STUDIO 9.32</span><span>Responsive on phone, tablet and desktop</span></footer>
        </div>
      </section>`;
  }

  function videosMarkup() {
    return `
      <section class="page mv932-page mv932-videos-page" id="page-videos" aria-label="Music Videos">
        <div class="mv932-videos-shell">
          <header class="mv932-videos-heading"><div><span class="mv932-kicker">YOUR PERSONAL COLLECTION</span><h1>Music Videos</h1><p>Save YouTube links, organize your favorites and watch them inside Music Vault.</p></div><button type="button" class="mv932-quiet-button" data-mv932-action="studio">✦ Open Studio</button></header>
          <article class="mv932-card mv932-add-card">
            <form id="mv932-add-form" class="mv932-add-form"><label for="mv932-video-url"><span class="mv932-kicker">ADD A YOUTUBE VIDEO</span><strong>Paste a video link</strong></label><div class="mv932-add-controls"><input id="mv932-video-url" type="url" placeholder="https://www.youtube.com/watch?v=… or https://youtu.be/…" autocomplete="off" required><button class="mv932-primary-button" type="submit">＋ Save video</button></div></form>
            <p class="mv932-note">Supports YouTube watch, youtu.be, Shorts, live and embed links. Music Vault saves the link and available metadata; it does not download the video or convert it to audio.</p>
          </article>
          <section class="mv932-card mv932-playlist-section"><div class="mv932-card-heading"><div><span class="mv932-kicker">ORGANIZE YOUR WATCHLIST</span><h2>Video Playlists</h2></div></div><form class="mv932-playlist-form" id="mv932-playlist-form"><input id="mv932-playlist-name" type="text" maxlength="80" placeholder="Name a playlist — Late Night, Live Sets…"><button class="mv932-quiet-button" type="submit">＋ Create playlist</button></form><div class="mv932-playlists" id="mv932-playlists"><div class="mv932-empty">Your video playlists will appear here.</div></div></section>
          <section class="mv932-video-library-section"><div class="mv932-section-heading"><div><span class="mv932-kicker">SAVED TO THIS PROFILE</span><h2>All Videos</h2></div><span class="mv932-count" id="mv932-video-count">0 VIDEOS</span></div><div class="mv932-video-library" id="mv932-video-list"><div class="mv932-empty">Loading your videos…</div></div></section>
        </div>
      </section>`;
  }

  function createVideoPlayer() {
    if ($('#mv932-video-player')) return;
    const player = document.createElement('section');
    player.className = 'mv932-video-player';
    player.id = 'mv932-video-player';
    player.setAttribute('aria-hidden', 'true');
    player.innerHTML = `<div class="mv932-video-player-shell"><div class="mv932-video-player-head"><div><span class="mv932-kicker">NOW WATCHING</span><strong id="mv932-video-player-title">Music Video</strong></div><button type="button" class="mv932-quiet-button" data-mv932-action="close-video">✕ Close video</button></div><div class="mv932-video-frame"><iframe id="mv932-youtube-frame" title="YouTube music video player" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="mv932-note">Playback is provided by YouTube. Some videos may be region-restricted, age-restricted, unavailable for embedding or require YouTube sign-in.</p></div>`;
    document.body.appendChild(player);
    player.addEventListener('click', event => { if (event.target === player || event.target.closest('[data-mv932-action="close-video"]')) closeVideo(); });
  }

  function createEntryPoints() {
    const main = $('.main');
    if (!main) return false;
    const footer = $('.footnote', main);
    if (!$('#page-studio')) {
      const holder = document.createElement('div'); holder.innerHTML = studioMarkup();
      footer ? footer.before(holder.firstElementChild) : main.append(holder.firstElementChild);
    }
    if (!$('#page-videos')) {
      const holder = document.createElement('div'); holder.innerHTML = videosMarkup();
      footer ? footer.before(holder.firstElementChild) : main.append(holder.firstElementChild);
    }
    createVideoPlayer();

    const topActions = $('.topactions');
    if (topActions && !$('#mv932-top-studio')) {
      const button = document.createElement('button'); button.type = 'button'; button.id = 'mv932-top-studio'; button.className = 'btn subtle mv932-top-link'; button.textContent = '✦ Studio'; button.addEventListener('click', () => goPage('studio')); topActions.append(button);
    }
    if (topActions && !$('#mv932-top-videos')) {
      const button = document.createElement('button'); button.type = 'button'; button.id = 'mv932-top-videos'; button.className = 'btn subtle mv932-top-link'; button.textContent = '▶ Videos'; button.addEventListener('click', () => goPage('videos')); topActions.append(button);
    }

    const toolbar = $('.mv81-toolbar');
    if (toolbar && !$('#mv932-home-shortcuts')) {
      const shortcuts = document.createElement('div'); shortcuts.id = 'mv932-home-shortcuts'; shortcuts.className = 'mv932-home-shortcuts';
      shortcuts.innerHTML = `<button type="button" class="mv932-home-shortcut" data-mv932-action="studio"><span>✦</span><span><b>Music Studio</b><small>Clock · Player · Search</small></span><i>↗</i></button><button type="button" class="mv932-home-shortcut" data-mv932-action="videos"><span>▶</span><span><b>Music Videos</b><small>Save and watch YouTube links</small></span><i>↗</i></button>`;
      toolbar.after(shortcuts);
      shortcuts.addEventListener('click', handlePageActions);
    }

    const sidebar = $('.sidebar');
    const sideBottom = $('.sidebottom', sidebar || document);
    if (sidebar && !$('#mv932-sidebar-links')) {
      const group = document.createElement('div'); group.className = 'navgroup mv932-sidebar-links'; group.id = 'mv932-sidebar-links';
      group.innerHTML = `<div class="navlabel">MUSIC EXPERIENCE</div><button class="navbtn" type="button" data-page="studio"><span class="navico">✦</span>Music Studio</button><button class="navbtn" type="button" data-page="videos"><span class="navico">▶</span>Music Videos</button>`;
      if (sideBottom) sideBottom.before(group); else sidebar.append(group);
      group.querySelector('[data-page="studio"]').addEventListener('click', () => goPage('studio'));
      group.querySelector('[data-page="videos"]').addEventListener('click', () => goPage('videos'));
    }

    const home = $('#page-home');
    if (home && !$('#mv932-home-video-card')) {
      const block = document.createElement('section'); block.id = 'mv932-home-video-card'; block.className = 'mv932-home-video-card';
      block.innerHTML = `<div><span class="mv932-kicker">NEW IN MUSIC VAULT</span><strong>Watch music, not just listen.</strong><p>Save YouTube music videos, build video playlists and play them inside Music Vault.</p></div><button type="button" class="mv932-primary-button" data-mv932-action="videos">Open Videos ↗</button>`;
      const after = $('.listen-feature', home) || $('.listen-heading', home) || $('.mv81-toolbar', home);
      after ? after.after(block) : home.prepend(block);
      block.addEventListener('click', handlePageActions);
    }

    $('#page-studio')?.addEventListener('click', handlePageActions);
    $('#page-videos')?.addEventListener('click', handleVideosActions);
    $('#mv932-search-form')?.addEventListener('submit', prepareProviderSearch);
    $('#mv932-add-form')?.addEventListener('submit', addVideo);
    $('#mv932-playlist-form')?.addEventListener('submit', createPlaylist);
    $('#mv932-wallpaper-file')?.addEventListener('change', applyWallpaperFile);
    return true;
  }

  function openStudio() {
    refreshClock(); refreshNowPlaying(); refreshVideoPreview(); restoreTheme(); restoreWallpaper();
    if (!clockTimer) clockTimer = setInterval(refreshClock, 1000);
    if (!playerTimer) playerTimer = setInterval(refreshNowPlaying, 1200);
  }
  function openVideos() { loadVideos(); }

  function refreshClock() {
    const now = new Date();
    const time = $('#mv932-clock'); const date = $('#mv932-date');
    if (time) time.textContent = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit'}).format(now);
    if (date) date.textContent = new Intl.DateTimeFormat(undefined, {weekday:'long', month:'long', day:'numeric'}).format(now);
  }

  function refreshNowPlaying() {
    const title = $('#miniTitle')?.textContent?.trim() || 'Choose something to play';
    const artist = $('#miniArtist')?.textContent?.trim() || 'Your library · Music Vault Player';
    const sourceArt = $('#miniArt');
    const art = $('#mv932-now-art');
    const fallback = $('#mv932-art-fallback');
    const audio = $('#mvAudio');
    if ($('#mv932-now-title')) $('#mv932-now-title').textContent = title;
    if ($('#mv932-now-artist')) $('#mv932-now-artist').textContent = artist;
    if (art && sourceArt && !sourceArt.hidden && sourceArt.src) {
      art.src = sourceArt.src; art.hidden = false; if (fallback) fallback.hidden = true;
    } else if (art) { art.removeAttribute('src'); art.hidden = true; if (fallback) fallback.hidden = false; }
    const playing = Boolean(audio && !audio.paused);
    if ($('#mv932-audio-state')) $('#mv932-audio-state').textContent = playing ? 'PLAYING' : (audio && audio.currentSrc ? 'PAUSED' : 'READY');
    if ($('#mv932-progress') && audio && Number.isFinite(audio.duration) && audio.duration > 0) $('#mv932-progress').style.width = `${Math.max(0, Math.min(100, audio.currentTime / audio.duration * 100))}%`;
    $('#mv932-visualizer')?.classList.toggle('is-playing', playing);
    const toggle = $('[data-mv932-action="toggle"]', $('#page-studio') || document);
    if (toggle) { toggle.textContent = playing ? 'Ⅱ' : '▶'; toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
  }

  function installAudioListeners() {
    const audio = $('#mvAudio');
    if (!audio || audio.dataset.mv932Bound) return;
    audio.dataset.mv932Bound = '1';
    ['play','pause','timeupdate','loadedmetadata','ended','emptied'].forEach(event => audio.addEventListener(event, refreshNowPlaying));
  }

  function videoCard(video) {
    const options = savedPlaylists.map(playlist => `<option value="${Number(playlist.id)}">${esc(playlist.name)}</option>`).join('');
    const playlistControl = savedPlaylists.length ? `<div class="mv932-video-actions"><select aria-label="Choose playlist" data-mv932-playlist-select="${Number(video.id)}"><option value="">Add to playlist…</option>${options}</select><button type="button" class="mv932-small-button" data-mv932-add-playlist="${Number(video.id)}">＋</button></div>` : '';
    return `<article class="mv932-video-card"><button type="button" class="mv932-video-thumb" data-mv932-watch="${esc(video.youtube_id)}" data-mv932-title="${esc(video.title)}"><img loading="lazy" src="${esc(video.thumbnail_url)}" alt=""><span>▶</span></button><div class="mv932-video-meta"><strong>${esc(video.title)}</strong><small>${esc(video.channel)}</small><div class="mv932-video-actions"><button type="button" class="mv932-primary-button" data-mv932-watch="${esc(video.youtube_id)}" data-mv932-title="${esc(video.title)}">Watch video</button><button type="button" class="mv932-small-button" data-mv932-delete="${Number(video.id)}">Remove</button></div>${playlistControl}</div></article>`;
  }

  function playlistCard(playlist) {
    const videos = playlist.videos || [];
    const preview = videos.slice(0,3).map(video => `<button type="button" data-mv932-watch="${esc(video.youtube_id)}" data-mv932-title="${esc(video.title)}">▶ ${esc(video.title)}</button>`).join('');
    return `<article class="mv932-playlist-card"><div class="mv932-playlist-head"><div><strong>${esc(playlist.name)}</strong><small>${Number(playlist.total)} videos</small></div><button type="button" class="mv932-small-button" data-mv932-delete-playlist="${Number(playlist.id)}">Delete</button></div><div class="mv932-playlist-items">${preview || '<span>No videos in this playlist yet.</span>'}</div></article>`;
  }

  async function loadVideos() {
    const list = $('#mv932-video-list');
    if (list) list.innerHTML = '<div class="mv932-empty">Loading your videos…</div>';
    const who = member();
    try {
      const [videos, playlists] = await Promise.all([
        api('/api/music-videos?member=' + encodeURIComponent(who)),
        api('/api/music-video-playlists?member=' + encodeURIComponent(who))
      ]);
      savedVideos = Array.isArray(videos.items) ? videos.items : [];
      savedPlaylists = Array.isArray(playlists.items) ? playlists.items : [];
      loadedForMember = who;
      renderVideos();
    } catch (error) {
      if (list) list.innerHTML = `<div class="mv932-empty">${esc(error.message)}<br><small>Music Videos are unavailable until the update is installed.</small></div>`;
      if ($('#mv932-playlists')) $('#mv932-playlists').innerHTML = '<div class="mv932-empty">Could not load playlists.</div>';
    }
  }

  function renderVideos() {
    const list = $('#mv932-video-list');
    if (list) list.innerHTML = savedVideos.length ? savedVideos.map(videoCard).join('') : '<div class="mv932-empty">No saved videos yet. Paste a YouTube link above to add your first one.</div>';
    const playlists = $('#mv932-playlists');
    if (playlists) playlists.innerHTML = savedPlaylists.length ? savedPlaylists.map(playlistCard).join('') : '<div class="mv932-empty">No video playlists yet. Create one, then add saved videos to it.</div>';
    const count = $('#mv932-video-count');
    if (count) count.textContent = `${savedVideos.length} ${savedVideos.length === 1 ? 'VIDEO' : 'VIDEOS'}`;
    refreshVideoPreview();
  }

  async function refreshVideoPreview() {
    const root = $('#mv932-video-preview');
    if (!root) return;
    if (loadedForMember !== member()) { savedVideos = []; loadedForMember = ''; }
    if (!loadedForMember) {
      try {
        const data = await api('/api/music-videos?member=' + encodeURIComponent(member()));
        savedVideos = Array.isArray(data.items) ? data.items : [];
        loadedForMember = member();
      } catch (_) { root.innerHTML = '<div class="mv932-empty">Your video collection will appear here after the update is installed.</div>'; return; }
    }
    root.innerHTML = savedVideos.slice(0,3).map(video => `<button type="button" class="mv932-video-preview-card" data-mv932-watch="${esc(video.youtube_id)}" data-mv932-title="${esc(video.title)}"><img loading="lazy" src="${esc(video.thumbnail_url)}" alt=""><span>▶</span><strong>${esc(video.title)}</strong><small>${esc(video.channel)}</small></button>`).join('') || '<div class="mv932-empty">Add a YouTube music video to start your collection.</div>';
  }

  async function addVideo(event) {
    event.preventDefault();
    const input = $('#mv932-video-url');
    const url = input?.value?.trim();
    if (!url) return;
    const submit = $('#mv932-add-form button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Saving…'; }
    try {
      const result = await api('/api/music-videos', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url, member:member()})});
      if (input) input.value = '';
      await loadVideos();
      toast(result.duplicate ? 'That video is already saved to this profile.' : 'YouTube video saved to this profile.');
    } catch (error) { toast(error.message); }
    finally { if (submit) { submit.disabled = false; submit.textContent = '＋ Save video'; } }
  }

  async function deleteVideo(id) {
    try {
      await api(`/api/music-videos/${Number(id)}?member=${encodeURIComponent(member())}`, {method:'DELETE'});
      savedVideos = savedVideos.filter(video => Number(video.id) !== Number(id)); renderVideos(); toast('Video removed from this profile.');
    } catch (error) { toast(error.message); }
  }

  async function createPlaylist(event) {
    event.preventDefault();
    const input = $('#mv932-playlist-name'); const name = input?.value?.trim();
    if (!name) return toast('Enter a name for the video playlist.');
    try {
      await api('/api/music-video-playlists', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name, member:member()})});
      input.value = ''; await loadVideos(); toast('Video playlist created.');
    } catch (error) { toast(error.message); }
  }

  async function addVideoToPlaylist(videoId) {
    const picker = $(`[data-mv932-playlist-select="${Number(videoId)}"]`);
    const playlistId = Number(picker?.value || 0);
    if (!playlistId) return toast('Choose a video playlist first.');
    try {
      await api(`/api/music-video-playlists/${playlistId}/items`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({video_id:Number(videoId), member:member()})});
      await loadVideos(); toast('Video added to playlist.');
    } catch (error) { toast(error.message); }
  }

  async function deletePlaylist(id) {
    try {
      await api(`/api/music-video-playlists/${Number(id)}?member=${encodeURIComponent(member())}`, {method:'DELETE'});
      await loadVideos(); toast('Video playlist deleted.');
    } catch (error) { toast(error.message); }
  }

  function watchVideo(videoId, title) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || ''))) return toast('That YouTube video ID is not valid.');
    const audio = $('#mvAudio');
    if (audio && !audio.paused) audio.pause();
    const player = $('#mv932-video-player');
    const frame = $('#mv932-youtube-frame');
    const heading = $('#mv932-video-player-title');
    if (heading) heading.textContent = title || 'Music Video';
    const params = new URLSearchParams({autoplay:'1', playsinline:'1', rel:'0', enablejsapi:'1', origin:location.origin});
    frame.src = `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
    player.classList.add('is-open'); player.setAttribute('aria-hidden', 'false');
  }

  function closeVideo() {
    const frame = $('#mv932-youtube-frame');
    if (frame) frame.src = 'about:blank';
    const player = $('#mv932-video-player');
    if (player) { player.classList.remove('is-open'); player.setAttribute('aria-hidden', 'true'); }
  }

  function prepareProviderSearch(event) {
    event.preventDefault();
    const query = $('#mv932-search-query')?.value?.trim();
    if (!query) return toast('Enter a song, artist or album to search.');
    const encoded = encodeURIComponent(query);
    const urls = {
      Spotify: `https://open.spotify.com/search/${encoded}`,
      YouTube: `https://www.youtube.com/results?search_query=${encoded}`,
      SoundCloud: `https://soundcloud.com/search?q=${encoded}`,
      'Apple Music': `https://music.apple.com/us/search?term=${encoded}`
    };
    document.querySelectorAll('[data-mv932-provider]').forEach(link => {
      const provider = link.dataset.mv932Provider;
      link.href = urls[provider] || '#';
      link.setAttribute('aria-disabled', 'false');
      link.classList.add('is-ready');
    });
    if ($('#mv932-search-note')) $('#mv932-search-note').textContent = `Results for “${query}” are ready. Choose any platform above to open its results.`;
  }

  function handlePageActions(event) {
    const watch = event.target.closest('[data-mv932-watch]');
    if (watch) { watchVideo(watch.dataset.mv932Watch, watch.dataset.mv932Title); return; }
    const action = event.target.closest('[data-mv932-action]')?.dataset.mv932Action;
    if (!action) return;
    if (action === 'studio') goPage('studio');
    else if (action === 'videos' || action === 'add-video') goPage('videos');
    else if (action === 'home') goPage('home');
    else if (action === 'wallpaper') $('#mv932-wallpaper-file')?.click();
    else if (action === 'toggle') $('#miniPlay')?.click();
    else if (action === 'previous') $('.player-controls button[aria-label="Previous"]')?.click();
    else if (action === 'next') $('.player-controls button[aria-label="Next"]')?.click();
    else if (action === 'expand') window.openNowPlaying?.();
    else if (action === 'close-video') closeVideo();
  }

  function handleVideosActions(event) {
    const watch = event.target.closest('[data-mv932-watch]');
    if (watch) { watchVideo(watch.dataset.mv932Watch, watch.dataset.mv932Title); return; }
    const remove = event.target.closest('[data-mv932-delete]');
    if (remove) { deleteVideo(remove.dataset.mv932Delete); return; }
    const add = event.target.closest('[data-mv932-add-playlist]');
    if (add) { addVideoToPlaylist(add.dataset.mv932AddPlaylist); return; }
    const removePlaylist = event.target.closest('[data-mv932-delete-playlist]');
    if (removePlaylist) { deletePlaylist(removePlaylist.dataset.mv932DeletePlaylist); return; }
  }

  function setTheme(theme) {
    const valid = ['gold','purple','emerald','sunset'].includes(theme) ? theme : 'gold';
    document.documentElement.dataset.mv932Theme = valid;
    try { localStorage.setItem('mv932_theme', valid); } catch (_) {}
  }
  function restoreTheme() {
    let theme = 'gold';
    try { theme = localStorage.getItem('mv932_theme') || 'gold'; } catch (_) {}
    setTheme(theme);
  }

  function restoreWallpaper() {
    let stored = '';
    try { stored = localStorage.getItem('mv932_wallpaper') || ''; } catch (_) {}
    const hero = $('.mv932-hero');
    if (stored && hero) { hero.classList.add('has-wallpaper'); hero.style.setProperty('--mv932-wallpaper', `url("${stored}")`); }
  }

  function applyWallpaperFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      toast('Choose a JPG, PNG, WebP or AVIF image under 2 MB.'); event.target.value = ''; return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const dataUrl = String(reader.result || '');
        localStorage.setItem('mv932_wallpaper', dataUrl);
        const hero = $('.mv932-hero');
        hero?.classList.add('has-wallpaper'); hero?.style.setProperty('--mv932-wallpaper', `url("${dataUrl}")`);
        toast('Studio wallpaper saved on this device.');
      } catch (_) { toast('Could not save the wallpaper. Try a smaller image.'); }
      event.target.value = '';
    };
    reader.onerror = () => toast('Could not read that image.');
    reader.readAsDataURL(file);
  }

  function handleGlobalKeys(event) {
    if (event.key === 'Escape' && $('#mv932-video-player')?.classList.contains('is-open')) closeVideo();
  }

  function hookProfileChanges() {
    const original = window.selectProfile;
    if (typeof original === 'function' && !original.__mv932Wrapped) {
      const wrapped = async function (...args) {
        const result = await original.apply(this, args);
        lastMember = member(); savedVideos = []; savedPlaylists = []; loadedForMember = '';
        document.dispatchEvent(new CustomEvent('musicvault:profile-changed', {detail:{member:lastMember}}));
        if ($('#page-videos')?.classList.contains('active')) loadVideos();
        if ($('#page-studio')?.classList.contains('active')) refreshVideoPreview();
        return result;
      };
      wrapped.__mv932Wrapped = true;
      window.selectProfile = wrapped;
    }
    document.addEventListener('musicvault:profile-changed', () => { savedVideos = []; savedPlaylists = []; loadedForMember = ''; });
    window.addEventListener('storage', event => {
      if (event.key === 'mv_profile' && member() !== lastMember) { lastMember = member(); savedVideos = []; savedPlaylists = []; loadedForMember = ''; if ($('#page-videos')?.classList.contains('active')) loadVideos(); }
    });
  }

  function init() {
    if (!createEntryPoints()) return;
    document.body.classList.add('mv932-enabled');
    restoreTheme(); restoreWallpaper(); installAudioListeners(); hookProfileChanges();
    document.addEventListener('keydown', handleGlobalKeys);
    document.addEventListener('click', event => {
      const theme = event.target.closest('[data-mv932-theme]');
      if (theme) setTheme(theme.dataset.mv932Theme);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshClock(); refreshNowPlaying(); } });
    refreshClock(); refreshNowPlaying();
    if (!clockTimer) clockTimer = setInterval(refreshClock, 1000);
    if (!playerTimer) playerTimer = setInterval(refreshNowPlaying, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
