/* Music Vault 9.36 — profile-scoped video library, Studio and Settings screens. */
(() => {
  'use strict';
  if (window.__ibailaFeatures936) return;
  window.__ibailaFeatures936 = true;
  const app = document.getElementById('ibaila-app');
  if (!app) return;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const member = () => String(localStorage.getItem('mv_profile') || 'Owner').trim() || 'Owner';
  let activeMember = member(), videos = [], playlists = [], studioTimer = null;
  async function api(path, options = {}) {
    const sep = path.includes('?') ? '&' : '?';
    const url = path.includes('member=') ? path : path + sep + 'member=' + encodeURIComponent(member());
    const res = await fetch(url, { credentials:'same-origin', cache:'no-store', ...options });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
    return data;
  }
  const post = (path, payload) => api(path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...payload, member:member()})});
  const notify = message => { const n=$('ib-toast'); if(n){n.textContent=message;n.hidden=false;clearTimeout(notify.timer);notify.timer=setTimeout(()=>n.hidden=true,2800);} };
  const empty = message => '<div class="ib-empty">' + esc(message) + '</div>';

  function showPage(page) {
    app.querySelectorAll('.ib-page').forEach(n => { n.hidden = n.dataset.view !== page; });
    app.querySelectorAll('[data-action="page"]').forEach(n => n.classList.toggle('active', n.dataset.page === page));
    app.querySelectorAll('[data-action="open-videos"],[data-action="open-studio"],[data-action="open-settings"]').forEach(n => {
      n.classList.toggle('active', (page==='videos' && n.dataset.action==='open-videos') || (page==='studio' && n.dataset.action==='open-studio') || (page==='settings' && n.dataset.action==='open-settings'));
    });
    $('ib-main')?.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    if(page==='videos') loadVideos();
    if(page==='studio') openStudio();
    if(page==='settings') loadSettings();
  }

  function renderVideo(v) {
    const opts=playlists.map(p=>'<option value="'+Number(p.id)+'">'+esc(p.name)+'</option>').join('');
    return '<article class="ib-video-card"><button class="ib-video-thumb" data-action="watch-saved-video" data-video-id="'+Number(v.id)+'"><img loading="lazy" src="'+esc(v.thumbnail_url)+'" alt=""><span>▶</span></button><div class="ib-video-card-copy"><strong>'+esc(v.title)+'</strong><small>'+esc(v.channel)+'</small><div class="ib-video-card-actions"><button class="ib-ghost-button" data-action="watch-saved-video" data-video-id="'+Number(v.id)+'">Watch</button><button class="ib-text-link" data-action="delete-saved-video" data-video-id="'+Number(v.id)+'">Remove</button></div><div class="ib-video-add-to-playlist"><select data-video-playlist-select="'+Number(v.id)+'"><option value="">Add to playlist…</option>'+opts+'</select><button class="ib-square-mini" data-action="add-video-playlist" data-video-id="'+Number(v.id)+'">＋</button></div></div></article>';
  }
  function renderPlaylist(p) {
    const items=(p.videos||[]).map(v=>'<button class="ib-video-playlist-item" data-action="watch-saved-video" data-video-id="'+Number(v.id)+'">▶ '+esc(v.title)+'</button>').join('');
    return '<article class="ib-video-playlist-card"><div><strong>'+esc(p.name)+'</strong><small>'+Number(p.total||0)+' videos · '+esc(member())+'</small></div><button class="ib-text-link" data-action="delete-video-playlist" data-playlist-id="'+Number(p.id)+'">Delete</button><div class="ib-video-playlist-items">'+(items||'<span>No videos in this playlist yet.</span>')+'</div></article>';
  }
  async function loadVideos() {
    try {
      const [v,p]=await Promise.all([api('/api/music-videos'),api('/api/music-video-playlists')]);
      videos=v.items||[]; playlists=p.items||[];
      if($('ib-video-count')) $('ib-video-count').textContent=videos.length+' saved videos for '+member();
      if($('ib-video-list')) $('ib-video-list').innerHTML=videos.length?videos.map(renderVideo).join(''):empty('No saved videos yet. Paste a YouTube link to add your first one.');
      if($('ib-video-playlists')) $('ib-video-playlists').innerHTML=playlists.length?playlists.map(renderPlaylist).join(''):empty('No video playlists yet. Create one, then add saved videos.');
      if($('ib-studio-videos')) $('ib-studio-videos').innerHTML=videos.slice(0,3).map(v=>'<button class="ib-studio-video-chip" data-action="watch-saved-video" data-video-id="'+Number(v.id)+'"><img src="'+esc(v.thumbnail_url)+'" alt=""><span>'+esc(v.title)+'</span></button>').join('')||empty('Add a YouTube video to start your collection.');
    } catch(e) {
      if($('ib-video-list')) $('ib-video-list').innerHTML=empty(e.message+'. Music Videos may require the video-library update.');
      if($('ib-video-playlists')) $('ib-video-playlists').innerHTML=empty('Video playlists are unavailable.');
    }
  }
  async function addVideo(e) {
    e.preventDefault();
    const input=$('ib-video-url'), button=$('ib-video-form').querySelector('button[type="submit"]'), url=input.value.trim();
    if(!url)return;
    button.disabled=true;button.textContent='Saving…';
    try{const result=await post('/api/music-videos',{url});input.value='';await loadVideos();notify(result.duplicate?'That video is already saved to this profile.':'Video saved to this profile.');}
    catch(err){notify(err.message);}
    finally{button.disabled=false;button.textContent='＋ Save video';}
  }
  async function createPlaylist(e) {
    e.preventDefault();const input=$('ib-video-playlist-name'),name=input.value.trim();if(!name)return;
    try{await post('/api/music-video-playlists',{name});input.value='';await loadVideos();notify('Video playlist created.');}
    catch(err){notify(err.message);}
  }
  async function deleteVideo(id) {
    try{await api('/api/music-videos/'+Number(id),{method:'DELETE'});await loadVideos();notify('Video removed from this profile.');}
    catch(err){notify(err.message);}
  }
  async function addToPlaylist(id) {
    const picker=app.querySelector('[data-video-playlist-select="'+Number(id)+'"]'),playlistId=Number(picker?.value||0);
    if(!playlistId)return notify('Choose a video playlist first.');
    try{await post('/api/music-video-playlists/'+playlistId+'/items',{video_id:Number(id)});await loadVideos();notify('Video added to playlist.');}
    catch(err){notify(err.message);}
  }
  async function deletePlaylist(id) {
    try{await api('/api/music-video-playlists/'+Number(id),{method:'DELETE'});await loadVideos();notify('Video playlist deleted.');}
    catch(err){notify(err.message);}
  }
  function watchVideo(id) {
    const v=videos.find(x=>Number(x.id)===Number(id));
    if(!v||!/^[A-Za-z0-9_-]{11}$/.test(String(v.youtube_id||'')))return notify('This saved video has an invalid YouTube ID.');
    const audio=$('mvAudio');if(audio&&!audio.paused)audio.pause();
    $('ib-video-player-title').textContent=v.title||'Music Video';
    const params=new URLSearchParams({autoplay:'1',playsinline:'1',rel:'0',origin:location.origin});
    $('ib-video-frame').src='https://www.youtube-nocookie.com/embed/'+v.youtube_id+'?'+params.toString();
    $('ib-video-overlay').hidden=false;
  }
  function closeVideo(){if($('ib-video-frame'))$('ib-video-frame').src='about:blank';$('ib-video-overlay').hidden=true;}

  function refreshStudio(){
    const now=new Date();
    if($('ib-studio-time'))$('ib-studio-time').textContent=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(now);
    if($('ib-studio-date'))$('ib-studio-date').textContent=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(now);
    const audio=$('mvAudio'),playing=!!audio&&!audio.paused;
    if($('ib-studio-title'))$('ib-studio-title').textContent=$('ib-mini-title')?.textContent||'Choose something to play';
    if($('ib-studio-artist'))$('ib-studio-artist').textContent=$('ib-mini-artist')?.textContent||'Your Music Vault library';
    if($('ib-studio-status'))$('ib-studio-status').textContent=playing?'PLAYING':(audio?.currentSrc?'PAUSED':'READY');
    if($('ib-studio-play'))$('ib-studio-play').textContent=playing?'Ⅱ':'▶';
    const mini=$('ib-mini-art-img'),art=$('ib-studio-art'),fallback=$('ib-studio-art-fallback');
    if(mini&&!mini.hidden&&mini.src){art.src=mini.src;art.hidden=false;fallback.hidden=true;}else{art.hidden=true;fallback.hidden=false;}
    const duration=audio?.duration||0,at=audio?.currentTime||0;
    if($('ib-studio-progress'))$('ib-studio-progress').style.width=duration?Math.min(100,at/duration*100)+'%':'0%';
  }
  function openStudio(){refreshStudio();if(!studioTimer)studioTimer=setInterval(refreshStudio,1000);if(!videos.length)loadVideos();}
  function setTheme(theme){
    const colors={gold:['#ddc36f','221,195,111'],purple:['#bba0ff','187,160,255'],emerald:['#82d4ac','130,212,172'],sunset:['#ed9d76','237,157,118']},v=colors[theme]||colors.gold;
    document.documentElement.style.setProperty('--ib-gold',v[0]);document.documentElement.style.setProperty('--ib-accent',v[0]);document.documentElement.style.setProperty('--ib-accent-rgb',v[1]);
    localStorage.setItem('mv_ibaila_theme',theme in colors?theme:'gold');
    app.querySelectorAll('[data-theme]').forEach(n=>n.classList.toggle('active',n.dataset.theme===theme));
  }
  function clearWallpaper(){localStorage.removeItem('mv_ibaila_wallpaper');app.style.backgroundImage='';app.style.backgroundSize='';app.style.backgroundPosition='';notify('Studio wallpaper removed.');}
  function addWallpaper(e){
    const file=e.target.files?.[0];if(!file)return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>1400000){notify('Choose a JPG, PNG or WebP image under 1.4 MB.');e.target.value='';return;}
    const reader=new FileReader();
    reader.onload=()=>{try{const data=String(reader.result||'');localStorage.setItem('mv_ibaila_wallpaper',data);app.style.backgroundImage='linear-gradient(180deg,rgba(3,4,3,.88),rgba(3,4,3,.96)),url("'+data+'")';app.style.backgroundSize='cover';app.style.backgroundPosition='center';notify('Studio wallpaper saved on this device.');}catch(_){notify('Unable to save wallpaper; try a smaller image.');}e.target.value='';};
    reader.onerror=()=>notify('Could not read that image.');reader.readAsDataURL(file);
  }
  async function loadSettings(){
    const target=$('ib-settings-status');target.innerHTML=empty('Checking Music Vault…');
    try{
      const s=await api('/api/status'),jobs=s.jobs||[],active=jobs.filter(j=>!['complete','completed','failed','cancelled'].includes(String(j.status||'').toLowerCase())).length;
      target.innerHTML='<article class="ib-settings-card"><span>SERVER</span><strong>Connected</strong><small>Music Vault API responded.</small></article><article class="ib-settings-card"><span>MUSIC STORAGE</span><strong>'+(s.destination_ready?'Ready':'Needs attention')+'</strong><small>'+esc(s.destination||'No destination reported')+'</small></article><article class="ib-settings-card"><span>DOWNLOAD QUEUE</span><strong>'+active+' active</strong><small>'+jobs.length+' jobs reported by server.</small></article><article class="ib-settings-card"><span>ACTIVE PROFILE</span><strong>'+esc(member())+'</strong><small>Profile-scoped listening data.</small></article>';
    }catch(err){target.innerHTML=empty('Music Vault status could not be loaded: '+err.message);}
  }
  async function searchProviders(e){
    e.preventDefault();const value=$('ib-provider-query').value.trim();if(!value)return;
    const q=encodeURIComponent(value),links={Spotify:'https://open.spotify.com/search/'+q,YouTube:'https://www.youtube.com/results?search_query='+q,SoundCloud:'https://soundcloud.com/search?q='+q,'Apple Music':'https://music.apple.com/us/search?term='+q};
    $('ib-provider-links').innerHTML=Object.entries(links).map(([n,u])=>'<a href="'+u+'" target="_blank" rel="noopener noreferrer">'+esc(n)+' results ↗</a>').join('');
  }
  function onClick(e){
    const n=e.target.closest('[data-action]');if(!n||!app.contains(n))return;const a=n.dataset.action;
    if(a==='open-videos'){e.preventDefault();showPage('videos');}
    else if(a==='open-studio'){e.preventDefault();showPage('studio');}
    else if(a==='open-settings'){e.preventDefault();showPage('settings');}
    else if(a==='watch-saved-video'){e.preventDefault();watchVideo(n.dataset.videoId);}
    else if(a==='delete-saved-video'){e.preventDefault();deleteVideo(n.dataset.videoId);}
    else if(a==='add-video-playlist'){e.preventDefault();addToPlaylist(n.dataset.videoId);}
    else if(a==='delete-video-playlist'){e.preventDefault();deletePlaylist(n.dataset.playlistId);}
    else if(a==='close-video'){e.preventDefault();closeVideo();}
    else if(a==='refresh-videos'){e.preventDefault();loadVideos();}
    else if(a==='studio-theme'){e.preventDefault();setTheme(n.dataset.theme);}
    else if(a==='clear-studio-wallpaper'){e.preventDefault();clearWallpaper();}
    else if(a==='refresh-settings'){e.preventDefault();loadSettings();}
  }
  app.addEventListener('click',onClick);
  $('ib-video-form')?.addEventListener('submit',addVideo);
  $('ib-video-playlist-form')?.addEventListener('submit',createPlaylist);
  $('ib-provider-form')?.addEventListener('submit',searchProviders);
  $('ib-studio-wallpaper')?.addEventListener('change',addWallpaper);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('ib-video-overlay')?.hidden)closeVideo();});
  document.addEventListener('click',e=>{if(e.target.closest('[data-action="select-profile"]'))setTimeout(()=>{if(member()!==activeMember){activeMember=member();videos=[];playlists=[];loadVideos();}},180);});
  window.addEventListener('storage',e=>{if(e.key==='mv_profile'&&member()!==activeMember){activeMember=member();videos=[];playlists=[];loadVideos();}});
  const theme=localStorage.getItem('mv_ibaila_theme');if(theme)setTheme(theme);
  const wallpaper=localStorage.getItem('mv_ibaila_wallpaper');if(wallpaper){app.style.backgroundImage='linear-gradient(180deg,rgba(3,4,3,.88),rgba(3,4,3,.96)),url("'+wallpaper+'")';app.style.backgroundSize='cover';app.style.backgroundPosition='center';}
})();
