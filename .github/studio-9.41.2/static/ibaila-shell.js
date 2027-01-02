/* OC STUDIO 9.41.2 | OC STUDIO */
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
    page: 'home', category: '', layout: 'grid', queueIndex: 0, homeTracks: [], albumRegistry: new Map(), trackRegistry: new Map(), categoryOffset: 0, categoryTotal: 0, categoryItems: [], profileEpoch: 0, searchTimer: 0,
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
    if (!node) return;
    node.hidden = !url;
    if (url && node.getAttribute('src') !== url) node.src = url;
    else if (!url) node.removeAttribute('src');
  };
  const sources = new Map(), embedded = new Map();
  function artUrl(item){
    if(!item)return '';
    const url=new URL('/api/art',location.origin);
    const supplied=item.art_url||item.cover_url||item.artwork_url;
    let direct='';
    if(typeof supplied==='string' && /^\/(api\/art[?]|static\/|api\/cover\/)/.test(supplied)){
      const source=new URL(supplied,location.origin);
      if(source.origin===location.origin){
        if(source.pathname==='/api/art')source.searchParams.forEach((v,k)=>url.searchParams.set(k,v));
        else direct=source.href;
      }
    }
    const p=url.searchParams;
    for(const [k,v] of Object.entries({folder:item.folder||item.path?.replace(/[\\/][^\\/]*$/,''),artist:item.album_artist||item.artist,album:item.album||(!item.id&&item.title)}))
      if(v&&!p.get(k))p.set(k,v);
    p.set('member',state.member); p.set('revision','9390');
    const key=direct||url.href;
    sources.set(key,{item,url,direct});
    return key;
  }
  // Read only a bounded prefix of a local track. ID3 and FLAC commonly carry
  // complete JPEG or PNG pictures before their audio frames.
  async function picture(item,epoch){
    let track=item.id && !item.tracks?item:state.homeTracks.find(t=>t.album===item.album&&
      (t.album_artist||t.artist)===(item.album_artist||item.artist)&&(!item.folder||t.path?.startsWith(item.folder+'/')));
    if(!track&&item.album){
      const q=new URLSearchParams({album:item.album,artist:item.album_artist||item.artist||''});
      if(item.folder)q.set('folder',item.folder);
      track=(await api('/api/album/tracks?'+q)).items?.[0];
    }
    if(!Number(track?.id)||epoch!==state.profileEpoch)return;
    const r=await fetch(profilePath('stream/'+Number(track.id)),{headers:{Range:'bytes=0-524287'}});
    if(!r.ok||!r.body)return;
    const reader=r.body.getReader(), bytes=new Uint8Array(524288);
    let n=0;
    try{
      while(n<bytes.length){
        const {value,done}=await reader.read(); if(done)break;
        const block=value.subarray(0,bytes.length-n);bytes.set(block,n);n+=block.length;
        if(n>=12&&!/^(ID3|fLaC|....ftyp)/s.test(String.fromCharCode(...bytes.slice(0,12))))return;
      }
    }finally{await reader.cancel()}
    const view=new DataView(bytes.buffer);
    for(let i=0;i+12<n;i++){
      const png=view.getUint32(i)===0x89504e47&&view.getUint32(i+4)===0x0d0a1a0a;
      if(!png&&view.getUint32(i)>>>8!==0xffd8ff)continue;
      for(let j=i+8;j+4<=n;j++){
        if(png?j+8<=n&&view.getUint32(j)===0x49454e44:view.getUint16(j)===0xffd9){
          if(epoch!==state.profileEpoch)return;
          return URL.createObjectURL(new Blob([bytes.slice(i,j+(png?8:2))],{type:png?'image/png':'image/jpeg'}));
        }
      }
      break;
    }
  }
  function clearArt(){
    sources.clear();
    for(const promise of embedded.values())promise.then(url=>{if(url)URL.revokeObjectURL(url)});
    embedded.clear();
  }
  app.addEventListener('load',event=>{
    const n=event.target;
    if(!(n instanceof HTMLImageElement))return;
    n.hidden=false;
    if(n.id==='ib-mini-art-img')$('ib-mini-art-fallback').hidden=true;
    if(n.id==='ib-now-art'){$('ib-now-art-fallback').hidden=true;sampleArtwork(n)}
    if(n.parentElement?.id==='ib-home-hero-art'){
      const c=document.createElement('canvas');c.width=c.height=1;
      const ctx=c.getContext('2d');ctx.drawImage(n,0,0,1,1);
      const [r,g,b]=ctx.getImageData(0,0,1,1).data;
      $('ib-home-hero').style.setProperty('--art', 'rgb('+[r,g,b].join(',')+')');
    }
  },true);
  app.addEventListener('error', async event=>{
    const node=event.target;
    if(!(node instanceof HTMLImageElement))return;
    const failed=node.src, info=sources.get(failed);
    if(info){
      const {item,url,direct}=info;
      if(direct===failed){sources.set(url.href,{item,url});node.src=url.href;return}
      const alt=new URL(url.href),p=alt.searchParams;
      if(p.has('folder')&&p.get('album')){
        p.delete('folder');sources.set(alt.href,{item,url:alt});node.src=alt.href;return;
      }
      const key=url.href;
      if(!embedded.has(key)&&embedded.size<64)embedded.set(key,picture(item,state.profileEpoch).catch(()=>null));
      const local=await embedded.get(key);
      if(node.src!==failed||!node.isConnected)return;
      if(local){node.src=local;return}
    }
    node.hidden=true;
    if(node.id==='ib-mini-art-img')$('ib-mini-art-fallback').hidden=false;
    if(node.id==='ib-now-art')$('ib-now-art-fallback').hidden=false;
  },true);
  function remember(items) { for (const item of items || []) if (item?.id) state.trackRegistry.set(Number(item.id), item); return items || []; }
  const norm=v=>String(v||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
  const lead=v=>norm(v).split(/,\s*|\s+(?:feat\.?|ft\.?|featuring|&|x|with)\s+/i)[0];
  function albumsTogether(items){
    const groups=new Map();
    for(const a of items){
      const title=norm(a.album||a.title),artist=lead(a.album_artist||a.artist);
      const k=JSON.stringify([title,artist,a.year||'',(!artist||!title||/^(single|unknown album|singles)$/.test(title))?a.folder||a.path||a.id:'']);
      const g=groups.get(k);
      if(!g)groups.set(k,{...a,parts:[a]});
      else if(!g.parts.some(b=>albumKey(b)===albumKey(a))){
        g.parts.push(a);g.tracks=Number(g.tracks||0)+Number(a.tracks||0);
        if((a.album_artist||a.artist||'').length<(g.album_artist||g.artist||'').length)g.album_artist=a.album_artist||a.artist;
      }
    }
    return [...groups.values()]
  }
  async function albumSongs(item){
    const chunks=await Promise.all((item.parts||[item]).map(async a=>{
      const q=new URLSearchParams({artist:a.album_artist||a.artist||'',album:a.album||a.title||''});
      if(a.folder||a.path)q.set('folder',a.folder||a.path.replace(/[\\/][^\\/]*$/,''));
      return (await api('/api/album/tracks?'+q)).items||[];
    }));
    const songs=[...new Map(chunks.flat().map(t=>[t.id||t.path,t])).values()];
    const num=t=>parseInt(t.track_number||t.track_no||t.track)||9999;
    return {items:songs.sort((a,b)=>(parseInt(a.disc)||1)-(parseInt(b.disc)||1)||num(a)-num(b))};
  }
  function albumKey(item) {
    const key = JSON.stringify([item.folder || item.path || '',item.album_artist || item.artist || '',item.album || item.title || '']);
    if(!state.albumRegistry.has(key)||(item.parts?.length||0)>=(state.albumRegistry.get(key)?.parts?.length||0))state.albumRegistry.set(key,item);
    return key;
  }
  function getAlbum(node) { return state.albumRegistry.get(node?.dataset.albumKey); }
  function getTrack(id) { return state.trackRegistry.get(Number(id)); }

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
    if (state.page === 'home' && state.recent.length) loadHome();
    if (state.page === 'search') $('ib-search-input')?.focus({ preventScroll: true });
  }

  function albumCard(item, index) {
    const title = item.album || item.title || 'Unknown Album';
    const artist = item.album_artist || item.artist || 'Unknown Artist';
    const image = artUrl(item);
    return `<article class="ib-album-card" data-album-key="${esc(albumKey(item))}" tabindex="0" role="button" aria-label="Open ${esc(title)}">
      <div class="ib-album-cover"><img src="${esc(image)}" alt="" loading="lazy"><span class="ib-album-fallback">♫</span>
        <button class="ib-card-play" data-action="play-album-card" data-album-key="${esc(albumKey(item))}" aria-label="Play ${esc(title)}">▶</button></div>
      <strong class="ib-album-title">${esc(title)}</strong><small class="ib-album-subtitle">${esc(artist)} · ${Number(item.tracks || 0)} songs</small></article>`;
  }

  function renderAlbums(target, items) {
    if (!target) return;
    target.innerHTML = items.length ? albumsTogether(items).map(albumCard).join('') : listEmpty('Your collection is waiting for its first album. Import music or scan your connected drive.');
  }

  function trackRow(track, index, opts = {}) {
    remember([track]); const id = Number(track.id || 0);
    const favourite = state.favorites.some(item => Number(item.id) === id);
    const img = artUrl(track);
    return `<div class="ib-track-row" data-track-id="${id}" data-track-index="${index}">
      <span class="ib-track-index">${String(index + 1).padStart(2, '0')}</span>
      <div class="ib-track-main" data-action="play-track"><img class="ib-track-art" src="${esc(img)}" alt="" loading="lazy">
        <div class="ib-track-meta"><strong>${esc(track.title || 'Unknown Track')}</strong><small>${esc(track.artist || track.album_artist || 'Unknown Artist')}</small></div></div>
      <span class="ib-track-album">${esc(track.album || '')}</span><span class="ib-track-duration">${duration(track.duration)}</span>
      <button class="ib-track-action ${favourite ? 'is-favorite' : ''}" data-action="favorite-track" title="Favorite" aria-label="Favorite">${favourite ? '♥' : '♡'}</button>
      <button class="ib-track-action" data-action="track-more" title="More actions" aria-label="More actions">•••</button></div>`;
  }

  function renderTracks(target, items, empty = 'No songs found.') {
    if (!target) return;
    target.innerHTML = items.length ? items.map((track, index) => trackRow(track, index)).join('') : listEmpty(empty);
  }

  // Resolve portraits in small batches. Keep local artwork when a name is ambiguous.
  async function portraits(target){
    const cards=[...target.querySelectorAll('.ib-artist-card')];
    const pending=new Map();
    for(const card of cards){
      const name=card.dataset.artist,primary=name.split(/,\s+|\s+feat\.?\s+/i)[0],slot=card.querySelector('.ib-artist-avatar');
      const track=state.homeTracks.find(t=>lead(t.artist)===lead(primary))||state.recent.find(t=>lead(t.album_artist||t.artist)===lead(primary));
      slot.textContent=primary.slice(0,1).toUpperCase();
      function put(src){
        const img=new Image();img.alt='';img.referrerPolicy='no-referrer';img.decoding='async';img.loading='lazy';img.src=src;slot.replaceChildren(img);
      }
      if(track)put(artUrl(track));
      const k='oc.photo.'+norm(primary);
      const cached=localStorage.getItem(k);
      if(cached?.startsWith('https://upload.wikimedia.org/'))put(cached);
      else if(primary&&!primary.includes('|')){
        if(!pending.has(primary))pending.set(primary,[]);
        pending.get(primary).push(put)
      }
    }
    const names=[...pending.keys()];
    for(let i=0;i<names.length&&cards[0]?.isConnected;i+=10){
      const batch=names.slice(i,i+10);
      const query=new URLSearchParams({action:'query',origin:'*',format:'json',formatversion:2,prop:'pageimages|description',piprop:'thumbnail',pithumbsize:420,pilimit:40,redirects:1,titles:batch.flatMap(n=>[n+' (rapper)',n+' (singer)',n,n+' (band)']).join('|')});
      try{
        const result=await fetch('https://en.wikipedia.org/w/api.php?'+query,{referrerPolicy:'no-referrer',credentials:'omit'});
        if(!result.ok)break;
        const {pages,redirects=[],normalized=[]}=(await result.json()).query;
        for(const name of batch){
          for(let title of [name+' (rapper)',name+' (singer)',name,name+' (band)']){
            for(const pairs of [normalized,redirects])title=pairs.find(r=>r.from===title)?.to||title;
            const page=pages.find(p=>p.title===title),src=page?.thumbnail?.source;
            if(!src?.startsWith('https://upload.wikimedia.org/')||!/rapper|musician|singer|band\b|vocalist|producer|musical|songwriter|DJ\b/i.test(page.description||''))continue;
            pending.get(name).forEach(put=>put(src));
            try{localStorage.setItem('oc.photo.'+norm(name),src)}catch{}
            break;
          }
        }
      }catch{break}
    }
  }
  const profileStyle=name=>{try{return JSON.parse(localStorage.getItem('oc.look.'+name))||{}}catch{return {}}};
  const editor=$('look'),photo=$('portraitFile');
  let editing='',image='',ticket=0;
  function applyLook(el,name){
    const v=profileStyle(name);
    if(v.pic?.startsWith('data:image/jpeg;base64,')){
      const img=new Image();img.src=v.pic;img.alt='';el.replaceChildren(img)
    }else el.textContent=v.mark||name.slice(0,1).toUpperCase();
    if(v.color)el.style.setProperty('background','linear-gradient(145deg,'+v.color+',#1c1339)','important');
    else el.style.removeProperty('background');
  }
  function decorate(){
    for(const b of $('ib-profile-choices').querySelectorAll('button')){
      const v=profileStyle(b.dataset.member);
      applyLook(b.querySelector('span'),b.dataset.member);
      b.querySelector('strong').textContent=v.alias||b.dataset.member;
      b.querySelector('small').textContent=v.note||'Listen';
    }
  }
  $('customize').onclick=()=>{
    const on=$('ib-profile-choices').classList.toggle('editing');
    $('customize').textContent=on?'Done editing':'Customize profiles';
  };
  function editLook(name){
    editing=name;ticket++;const v=profileStyle(name);image=v.pic||'';
    $('editTitle').textContent=name;$('alias').value=v.alias||name;$('tagline').value=v.note||'';
    $('mark').value=v.mark||'';$('tint').value=v.color||'#7362fe';$('density').value=v.density||'full';
    $('shot').textContent=image?'Photo selected':'Choose photo';photo.value='';editor.showModal()
  }
  photo.onchange=async()=>{
    const f=photo.files[0],id=++ticket;if(!f)return;
    try{
      const img=await createImageBitmap(f);if(id!==ticket){img.close();return}
      const c=document.createElement('canvas');c.width=c.height=240;const size=Math.min(img.width,img.height);
      c.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,240,240);img.close();
      image=c.toDataURL('image/jpeg',.82);$('shot').textContent='Photo selected';
    }catch{$('shot').textContent='Try JPEG or PNG'}
  };
  $('clearPic').onclick=()=>{ticket++;image='';photo.value='';$('shot').textContent='Choose photo'};
  $('saveLook').onclick=()=>{
    try{localStorage.setItem('oc.look.'+editing,JSON.stringify({pic:image,alias:$('alias').value.trim(),note:$('tagline').value,mark:$('mark').value,color:$('tint').value,density:$('density').value}))}
    catch{$('shot').textContent='Device storage full';return}
    editor.close();decorate();updateProfileBadge()
  };
  function renderArtists(items) {
    const target = $('ib-library-results');
    if (!target) return;
    target.innerHTML = items.length ? `<div class="ib-artist-grid">${items.map(item => `<button class="ib-artist-card" data-action="artist-open" data-artist="${esc(item.artist)}"><span class="ib-artist-avatar">♫</span><strong>${esc(item.artist)}</strong><small>${Number(item.tracks || 0)} songs · ${Number(item.albums || 0)} albums</small></button>`).join('')}</div>` : listEmpty('No artists found.');portraits(target);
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
      const epoch = state.profileEpoch;
      const [recent, tracks] = await Promise.all([api('/api/library/recent-albums?limit=20'), api('/api/library?view=tracks&limit=100')]);
      if (epoch !== state.profileEpoch) return;
      window.scanSongs?.(tracks);
      state.recent = albumsTogether(recent.items || []); state.homeTracks = remember(tracks.items);
      $('mv-home-count').textContent = `${Number(tracks.total || 0)} songs · ${state.member}`;
      renderAlbums($('ib-library-recent'), state.recent);
      $('sleeves').innerHTML=state.recent.slice(0,3).map(t=>`<img alt="" src="${esc(artUrl(t))}">`).join('');
      $('spinMix').disabled=!state.homeTracks.length;
      renderAlbums($('ib-home-recent'), state.recent.slice(0, 8));
      $('ib-library-summary').textContent = `${Number(recent.total || 0)} albums in ${state.member}'s library`;
      const [playlistData, status] = await Promise.all([
        api(`/api/personal/${encodeURIComponent(state.member)}/playlists`), api('/api/status')
      ]);
      state.playlists = playlistData.playlists || [];
      state.downloaded = (status.jobs || []).filter(job => String(job.status || '').toLowerCase() === 'complete');
      renderPlaylists();
      await loadFavorites();
    } catch (error) { toast(error.message); }
  }

  let slide=0;
  const heroBox=$('ib-home-hero');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const wave=heroBox.querySelector('svg');
  for(let i=0;i<32;i++){
    const path=document.createElementNS(wave.namespaceURI,'path');
    path.setAttribute('d',`M-50 ${150+i*4} C250 ${-170+i*13} 390 ${530-i*8} 650 ${140+i*3} S930 ${240-i*9} 1150 ${100+i*6}`);
    wave.append(path);
  }
  function spotlight(index){
    const count=Math.min(8,state.recent.length);
    slide=count?(index+count)%count:0;
    const hero=state.recent[slide];
    $('ib-switch').hidden=count<2;
    $('ib-position').textContent=(slide+1)+' / '+count;
    $('ib-home-hero-title').textContent=hero?.album||hero?.title||'Find your sound';
    $('ib-home-hero-subtitle').textContent=hero?[hero.album_artist||hero.artist,hero.tracks&&hero.tracks+' tracks'].filter(Boolean).join(' · '):'Upload your first album to get started.';
    const art=$('ib-home-hero-art');
    art.querySelector('img')?.remove();
    heroBox.style.removeProperty('--art');
    if(!hero)return;
    const image=new Image();image.alt='';art.prepend(image);image.src=artUrl(hero);
    if(!reduce.matches)for(const el of [art,$('ib-home-hero-title')])
      el.animate([{opacity:0,translate:'18px 0'},{opacity:1,translate:'0 0'}],{duration:440,easing:'ease-out'});
  }
  $('ib-prev').onclick=()=>spotlight(slide-1);
  $('ib-next').onclick=()=>spotlight(slide+1);
  async function playRecord(item){
    if(!item)return playTracks(state.homeTracks);
    const epoch=state.profileEpoch;
    const q=new URLSearchParams({album:item.album||item.title||'',artist:item.album_artist||item.artist||''});
    if(item.folder)q.set('folder',item.folder);
    try{
      const data=await albumSongs(item);
      if(epoch!==state.profileEpoch)return;
      if(data.items?.length)playTracks(remember(data.items));else toast('No tracks found for this album');
    }catch(e){toast(e.message)}
  }
  async function loadHome() {
    spotlight(0);
    try {
      
      const data = await api(`/api/personal/${encodeURIComponent(state.member)}/history`);
      state.history = remember(data.items);
      $('ib-home-history').innerHTML = state.history.length ? state.history.slice(0, 10).map(item => `<button class="ib-history-card" data-action="play-track-id" data-track-id="${Number(item.id)}"><img src="${esc(artUrl(item))}" alt=""><span><strong>${esc(item.title)}</strong><small>${esc(item.artist || item.album || '')}</small></span></button>`).join('') : listEmpty('Your listening history will appear here.');
    } catch (error) { toast(error.message); }
  }

  async function showCategory(category) {
    state.category = category; state.categoryOffset=0; state.categoryItems=[]; $('mv-load-more').hidden=true;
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
      const data = await api(`/api/library?view=${category}&limit=100&offset=0`);
      if(state.category!==category)return; state.categoryItems=data.items||[]; state.categoryOffset=state.categoryItems.length; state.categoryTotal=Number(data.total||0); $('mv-load-more').hidden=state.categoryOffset>=state.categoryTotal;
      if (category === 'artists') { state.artists = data.items || []; renderArtists(state.artists); }
      else if (category === 'albums') { state.albums = data.items || []; renderAlbums(target, state.albums); }
      else { state.tracks = remember(data.items); renderTracks(target, state.tracks, 'No tracks are available in this profile.'); }
    } catch (error) { target.innerHTML = listEmpty(error.message); }
  }

  function backToLibrary() {
    state.category = ''; $('mv-load-more').hidden=true;
    $('ib-library-results-section').hidden = true;
    $('ib-library-recent').parentElement.hidden = false;
  }

  async function openAlbum(item) {
    if (!item) return;
    state.currentAlbum = item;
    $('ib-album-title').textContent = item.album || item.title || 'Album';
    $('ib-album-artist').textContent = item.album_artist || item.artist || 'Unknown Artist';
    $('ib-album-count').textContent = `${Number(item.tracks || 0)} songs`;
    const cover=new Image(); cover.alt=''; $('ib-album-art').replaceChildren(cover); cover.src=artUrl(item);
    $('ib-album-tracks').innerHTML = listEmpty('Loading tracks…');
    $('ib-album-overlay').hidden = false;
    try {
      const params = new URLSearchParams({ artist: item.album_artist || item.artist || '', album: item.album || item.title || '' });
      if (item.folder || item.path) params.set('folder', item.folder || item.path.replace(/[\\/][^\\/]*$/, ''));
      params.set('member', state.member);
      const data=await albumSongs(item);if(state.currentAlbum!==item)return;
      state.albumTracks = remember(data.items);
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
      state.favorites = remember(data.items);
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

  let startup=true;
  async function openProfileModal() {
    try {
      const data = await api('/api/family');
      state.members = data.members || [];
      $('ib-profile-choices').innerHTML = state.members.map(member => `<button class="ib-profile-choice ${member.name === state.member ? 'active' : ''}" data-action="select-profile" data-member="${esc(member.name)}"><span style="background:${esc(member.color || '#b9a2ff')}">${esc((member.name || '?').slice(0,1).toUpperCase())}</span><strong>${esc(member.name)}</strong><small>${member.name === state.member ? 'Currently listening' : 'Tap to switch'}</small></button>`).join('');
      decorate();$('ib-profile-choices').classList.remove('editing');$('customize').textContent='Customize profiles';
      $('ib-profile-modal').hidden = false;
      $('ib-profile-modal').classList.toggle('first',startup);
      $('join').hidden=true;
      $('ib-profile-choices').querySelectorAll('button').forEach((b,i)=>b.style.setProperty('--i',i));
      if(startup)finishIntro();

    } catch (error) { toast(error.message); }
  }

  let choosing=false;
  async function selectProfile(name) {
    if(choosing)return;
    choosing=true;
    try {
      await post('/api/profile/active', { member: name });
      startup=false;stopDownloads();closeLinks();window.resetStudio?.(); closePlayer();closeQueue();$('ib-album-overlay').hidden=true;
      state.audio?.pause(); state.audio?.removeAttribute('src'); state.audio?.load(); state.current=null;state.queue=[];state.homeTracks=[];state.trackRegistry.clear();state.albumRegistry.clear();state.profileEpoch++; clearArt(); resetPlayer(); state.member = name;
      localStorage.setItem('mv_profile', name);
      $('ib-profile-modal').hidden = true;
      updateProfileBadge();
      state.recent = []; state.playlists = []; state.favorites = [];
      backToLibrary();setPage('home');
      await loadLibrary();
      await loadHome();
      if (state.page === 'profile') await loadProfileView();
      toast(`Now listening as ${name}`);
    } catch (error) { toast(error.message); } finally{choosing=false}
  }

  function updateProfileBadge() {
    const initial = (state.member || '?').slice(0, 1).toUpperCase();
    $('ib-profile-avatar').textContent = initial; $('ib-profile-name').textContent = state.member;
    $('ib-home-avatar').textContent = initial; $('ib-home-profile').textContent = state.member;
    const v=profileStyle(state.member);
    for(const id of ['ib-profile-avatar','ib-home-avatar'])applyLook($(id),state.member);
    $('ib-profile-name').textContent=$('ib-home-profile').textContent=v.alias||state.member;
    $('welcome').textContent=(v.alias||state.member)+'  /  OC RADIO';
    app.style.setProperty('--oc',v.color||'#72ffdb');app.classList.toggle('quiet',v.density==='quiet');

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

  function safePlay() {
    try { state.audio.play().catch(error => {
      if (error.name !== 'AbortError') toast(error.name === 'NotAllowedError' ? 'Tap Play again to allow audio.' : 'Unable to play this file. Check the music drive or try another track.');
      paint();
    }); } catch(error) { toast(error.message); }
  }
  function playTracks(items, index = 0, append = false) {
    if (!items?.length) { toast('There are no playable songs in this list.'); return; }
    remember(items);
    if (append && state.current) { state.queue.splice(state.queueIndex+1,0,...items); toast('Added to Up Next'); return; }
    state.queue = items.slice();
    playAt(index);
  }
  function playAt(index) {
    const track=state.queue[index];
    if(!track?.id || !state.audio) return;
    if(drag)release({pointerId:drag.id,type:'cancel'});
    state.queueIndex=index;
    if(!drawer.hidden&&list.querySelector('[data-slot]'))showQueue();
    window.primeNext?.(state.queue[index+1]);
    syncTrack(track);
    // No metadata/network await before play(): Safari requires the original tap.
    state.audio.src=profilePath('stream/'+Number(track.id));
    state.loggedTrack=null;
    safePlay();
    if ('mediaSession' in navigator && typeof MediaMetadata === 'function') {
      try { navigator.mediaSession.metadata=new MediaMetadata({title:track.title||'OC STUDIO',artist:track.artist||'',album:track.album||'',artwork:[{src:new URL(artUrl(track),location.origin).href}]}); } catch (_) {}
    }
    setImage($('ib-cover-left'),index>0?artUrl(state.queue[index-1]):'');
    setImage($('ib-cover-right'),index+1<state.queue.length?artUrl(state.queue[index+1]):'');
  }
  function playById(id, row) {
    const track=getTrack(id);
    if(!track) {toast('Track details are not ready. Try refreshing the list.');return;}
    const list = row?.closest('#ib-album-tracks') ? state.albumTracks :
      row?.closest('#ib-search-results') ? state.searchResults :
      row?.closest('#ib-favorites-list') ? state.favorites :
      row?.closest('#ib-library-results') ? state.tracks : state.history;
    const i=(list||[]).findIndex(t=>Number(t.id)===Number(id));
    playTracks(i>=0?list:[track],i>=0?i:0);
  }
  function nextTrack() { if(state.queueIndex+1<state.queue.length) playAt(state.queueIndex+1); else toast('End of queue'); }
  function previousTrack() { if(state.audio.currentTime>3) state.audio.currentTime=0; else if(state.queueIndex>0) playAt(state.queueIndex-1); else state.audio.currentTime=0; }
  function resetPlayer() {
    $('ib-mini-title').textContent='Choose something to play'; $('ib-mini-artist').textContent='Your music library';
    $('ib-now-title').textContent='Nothing playing'; $('ib-now-artist').textContent='Choose a track from your library';
    for(const id of ['ib-mini-art-img','ib-now-art','ib-cover-left','ib-cover-right'])setImage($(id),'');
    $('ib-mini-art-fallback').hidden=false; $('ib-now-art-fallback').hidden=false; state.currentLyrics=[]; $('ib-lyrics-current').textContent='Choose a track'; $('ib-lyrics-next').textContent=''; paint();
  }
  function openPlayer() { $('ib-player-overlay').hidden = false; paint(); }
  function closePlayer() { window.leaveStage?.(); $('ib-player-overlay').hidden = true; }
  const list=$('ib-queue-list'),drawer=$('ib-queue-drawer');
  let drag=null;
  function showQueue(){
    const tracks=state.queue;
    list.innerHTML=tracks.length?tracks.map((track,i)=>`<div data-slot="${i}" class="ib-queue-item ${i===state.queueIndex?'current':''}"><img loading="lazy" src="${esc(artUrl(track))}" alt=""><div><strong>${esc(track.title)}</strong><small>${esc(track.artist||'')}</small></div><button data-action="queue-play" data-index="${i}" aria-label="Play this song">▶</button>${i===state.queueIndex?'<b class="onair">LIVE</b>':`<button class="grip" aria-label="Move ${esc(track.title)}. Drag or use arrow keys. Tap to play next">☰</button>`}</div>`).join(''):listEmpty('Play a song to start a queue.');
    drawer.hidden=false;$('ib-drawer-backdrop').hidden=false;
  }
  function reorder(from,to){
    const order=state.queue.map((_,i)=>i);
    if(from===state.queueIndex||to<0||to>=order.length||from===to)return;
    order.splice(to,0,order.splice(from,1)[0]);
    state.queue=order.map(i=>state.queue[i]);state.queueIndex=order.indexOf(state.queueIndex);
    const i=state.queueIndex;
    setImage($('ib-cover-left'),i?artUrl(state.queue[i-1]):'');
    setImage($('ib-cover-right'),state.queue[i+1]?artUrl(state.queue[i+1]):'');
    showQueue();window.primeNext?.(state.queue[i+1]);
    list.children[to]?.querySelector('.grip')?.focus({preventScroll:true});
  }
  function position(){
    if(!drag)return;
    const {row,y,start,from}=drag;
    if(!drag.moved&&Math.abs(y-start)<5)return;
    drag.moved=true;
    const box=drawer.getBoundingClientRect();
    drawer.scrollTop+=y<box.top+64?-10:y>box.bottom-64?10:0;
    row.style.translate='0 '+(y-start+drawer.scrollTop-drag.scroll)+'px';
    const rows=Array.from(list.children);
    let to=from;
    for(let i=0;i<rows.length;i++){
      const r=rows[i].getBoundingClientRect();
      if(i<from&&y<r.top+r.height/2)to=Math.min(i,to);
      if(i>from&&y>r.top+r.height/2)to=i;
    }
    drag.to=to;
    rows.forEach((r,i)=>{r.classList.toggle('over',i===to&&to!==from);r.classList.toggle('below',i===to&&to>from)});
    drag.frame=requestAnimationFrame(position)
  }
  list.onpointerdown=e=>{
    const b=e.target.closest('.grip');if(!b||drag||e.button!==0)return;
    const row=b.parentElement,from=+row.dataset.slot;
    b.setPointerCapture(e.pointerId);row.classList.add('lifting');
    drag={row,from,to:from,start:e.clientY,y:e.clientY,id:e.pointerId,scroll:drawer.scrollTop};
  };
  list.onpointermove=e=>{if(drag?.id===e.pointerId){drag.y=e.clientY;if(!drag.frame)position()}};
  function release(e){
    if(drag?.id!==e.pointerId)return;
    const {from,to,moved,row,frame}=drag;drag=null;cancelAnimationFrame(frame);
    row.style.translate='';row.classList.remove('lifting');
    list.querySelector('.over')?.classList.remove('over','below');
    if(e.type==='pointerup')reorder(from,moved?to:state.queueIndex+(from>state.queueIndex?1:0));
  }
  list.onpointerup=list.onpointercancel=list.onlostpointercapture=release;
  list.onkeydown=e=>{
    if(!e.target.matches('.grip'))return;
    const i=+e.target.parentElement.dataset.slot;
    if(['ArrowUp','ArrowDown','Enter',' '].includes(e.key)){
      e.preventDefault();reorder(i,e.key==='ArrowUp'?i-1:e.key==='ArrowDown'?i+1:state.queueIndex+(i>state.queueIndex?1:0))
    }
  };
  function closeQueue() { $('ib-queue-drawer').hidden = true; $('ib-drawer-backdrop').hidden = true; }

  function loadLyrics(track){
    state.currentLyrics=[];$('ib-lyrics-current').textContent='';$('ib-lyrics-next').textContent='';
    window.followSong?.(track,list=>{state.currentLyrics=list;updateLyrics()});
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
      
    } catch (_) { /* Cross-origin artwork can be used without sampling. */ }
  }

  function startAudioVisuals() {
    if (state.reducedMotion) return;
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
    state.audio.addEventListener('ended', () => { paint(); if(state.queueIndex+1<state.queue.length) nextTrack(); });
    state.audio.addEventListener('playing',()=>{ const track=state.current; if(track?.id && state.loggedTrack!==track.id){state.loggedTrack=track.id;post(`/api/personal/${encodeURIComponent(state.member)}/played/${Number(track.id)}`,{}).catch(()=>{});} });
    state.audio.addEventListener('timeupdate', () => { reconcileTrack(); paint(); });
    state.audio.addEventListener('loadedmetadata', paint);
    state.audio.addEventListener('durationchange', paint);
    state.audio.addEventListener('error', () => { if(state.current) toast('Playback failed: check that the USB music drive is connected and the format is supported.'); });
    if ('mediaSession' in navigator) { for(const [action,fn] of Object.entries({play:safePlay,pause:()=>state.audio.pause(),nexttrack:nextTrack,previoustrack:previousTrack,seekto:d=>{if(Number.isFinite(d.seekTime))state.audio.currentTime=d.seekTime;}}))try{navigator.mediaSession.setActionHandler(action,fn);}catch(_){} }
  }

  async function search(query) {
    const term = query.trim();
    if (!term) { $('ib-search-results').innerHTML = listEmpty('Start typing to search your music.'); return; }
    $('ib-search-results').innerHTML = '<div class="ib-empty">Searching your library…</div>';
    try {
      const data = await api(`/api/library?view=tracks&limit=100&q=${encodeURIComponent(term)}`);
      state.searchResults = remember(data.items);
      renderTracks($('ib-search-results'), state.searchResults, 'No matches in this profile.');
    } catch (error) { $('ib-search-results').innerHTML = listEmpty(error.message); }
  }

  const inputURL=$('ib-download-url'),rights=$('ib-download-rights'),linkBox=$('ib-download-modal');
  const sendLink=linkBox.querySelector('[data-action="submit-download"]');
  const feedback=msg=>$('oc-link-feedback').textContent=msg;
  let sending=false,watch=0,fromVideo=false;
  function openLinks(origin){
    if(sending)return;
    fromVideo=origin==='video-audio';
    if(fromVideo)inputURL.value=$('ib-video-url').value.trim();
    rights.checked=false;
    $('oc-link-profile').textContent='Audio library · '+state.member;
    feedback('');linkBox.hidden=false;inputURL.focus();
  }
  function closeLinks(){
    if(sending)return;
    linkBox.hidden=true;rights.checked=false;inputURL.value='';feedback('');
  }
  function cleanLinks(raw){
    const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(!lines.length)throw Error('Paste a link first.');
    if(lines.length>20)throw Error('Add up to 20 links at a time.');
    const unique=new Set();
    for(let [i,line] of lines.entries()){
      const invalid=()=>{throw Error('Check link '+(i+1)+'. Paste a complete video or playlist URL.')};
      if(line.length>2048||/\s/.test(line))invalid();
      if(/^(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(line))line='https://'+line;
      let u;try{u=new URL(line)}catch{invalid()}
      if(!['https:','http:'].includes(u.protocol)||u.username||u.password)invalid();
      const host=u.hostname.toLowerCase();
      if(['youtube.com','music.youtube.com','m.youtube.com','www.youtube.com','youtu.be','www.youtu.be'].includes(host)){
        const [route,id]=u.pathname.split('/').filter(Boolean);
        const video=host.endsWith('youtu.be')?route:route==='watch'?u.searchParams.get('v'):['shorts','live','embed'].includes(route)?id:null;
        if(route==='playlist'&&u.searchParams.get('list'))unique.add('https://www.youtube.com/playlist?list='+encodeURIComponent(u.searchParams.get('list')));
        else if(/^[a-zA-Z0-9_-]{11}$/.test(video||''))unique.add('https://www.youtube.com/watch?v='+video);
        else invalid();
      }else if(linkBox.dataset.generic==='yes')unique.add(u.href);
      else invalid();
    }
    return [...unique];
  }
  inputURL.addEventListener('input',()=>{feedback('');rights.checked=false});
  async function submitDownload(){
    if(sending)return;
    let urls;try{urls=cleanLinks(inputURL.value)}catch(e){return feedback(e.message)}
    if(!rights.checked)return feedback('Please confirm you have permission to download this audio.');
    const epoch=state.profileEpoch;
    sending=true;sendLink.disabled=inputURL.disabled=rights.disabled=true;feedback('Adding to your queue…');
    try{
      const result=await post('/api/queue',{urls,rights_confirmed:true,member:state.member});
      if(epoch!==state.profileEpoch)return;
      if(result.error||result.ok===false||result.added==null)throw Error(result.error||result.message||'Check Downloads before retrying. The server did not confirm the import.');
      const added=Array.isArray(result.added)?result.added.length:Number(result.added);
      let msg=added?'Added '+added+' to the queue.':result.message||'No new jobs. Check for existing downloads.';
      if(added){
        try{const start=await post('/api/start',{});if(start.error||start.ok===false)throw Error(start.error||start.message)}
        catch(e){msg='Queued but could not start. Check music storage. '+e.message}
      }
      if(epoch!==state.profileEpoch)return;
      if(fromVideo&&added)$('ib-video-url').value='';
      sending=false;closeLinks();showQueueStatus(msg);
    }catch(e){feedback(e.message)}
    finally{sending=false;sendLink.disabled=inputURL.disabled=rights.disabled=false}
  }
  function stopDownloads(){watch++;$('oc-downloads').hidden=true}
  function showQueueStatus(msg=''){
    const token=++watch,epoch=state.profileEpoch,seen=new Set();
    $('oc-downloads').hidden=false;$('oc-receipt').textContent=msg;
    $('oc-jobs').textContent='Checking downloads…';
    async function refresh(){
      if(token!==watch||epoch!==state.profileEpoch)return;
      try{
        const data=await api('/api/status');
        if(token!==watch||epoch!==state.profileEpoch)return;
        const jobs=(data.jobs||[]).filter(j=>!j.submitted_by||j.submitted_by===state.member);
        let changed=false;
        for(const j of jobs){
          const id=j.id||j.source||j.title;
          if(/^(complete|completed|done)$/i.test(j.status)&&!seen.has(id)){seen.add(id);changed=true}
        }
        $('oc-jobs').innerHTML=jobs.map(j=>{
          const n=parseFloat(j.percent??j.progress);
          return `<article><strong>${esc(j.title||j.source||'Audio import')}</strong><small>${esc(j.status||'Queued')} ${esc(j.detail||'')}</small>${Number.isFinite(n)?'<progress max="100" value="'+Math.max(0,Math.min(100,n))+'"></progress>':''}</article>`;
        }).join('')||listEmpty('No downloads for this profile yet.');
        if(changed)loadLibrary().then(()=>{if(epoch===state.profileEpoch)spotlight(0)});
      }catch(e){if(token===watch)$('oc-jobs').textContent=e.message}
      if(token===watch)setTimeout(refresh,3500);
    }
    refresh()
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
    const name = $('join').querySelector('input').value;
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
      case 'close-profile': if(!startup)$('ib-profile-modal').hidden = true; break;
      case 'create-profile': if($('ib-profile-modal').hidden)await openProfileModal();$('join').hidden=false;$('join').querySelector('input').focus(); break;
      case 'select-profile': if($('ib-profile-choices').classList.contains('editing'))return editLook(element.dataset.member);selectProfile(element.dataset.member); break;
      case 'create-playlist': createPlaylist(); break;
      case 'artist-open': $('ib-search-input').value = element.dataset.artist; setPage('search'); search(element.dataset.artist); break;
      case 'open-playlist': openPlaylist(element.dataset.playlistId); break;
      case 'play-track': if(row) playById(trackId,row); break;
      case 'play-track-id': playById(trackId,element); break;
      case 'favorite-track': case 'favorite-current': await toggleFavorite(trackId || state.current?.id); break;
      case 'track-more': if (trackId) {
        const choice = window.prompt('Track actions:\n1. Add to playlist\n2. Play next\n3. Play now\nEnter a number:');
        if (choice === '1') await addTrackToPlaylist(trackId);
        else if (choice === '2') { const track=getTrack(trackId); if(track)playTracks([track],0,true); }
        else if (choice === '3') playById(trackId,row);
      } break;
      case 'play-album-card': playRecord(getAlbum(element)); break;
      case 'play-album': playTracks(state.albumTracks, 0); break;
      case 'shuffle-album': { const list = state.albumTracks.slice().sort(() => Math.random() - .5); playTracks(list, 0); break; }
      case 'close-album': $('ib-album-overlay').hidden = true; break;
      case 'play-recent': playRecord(state.recent[slide]); break;
      case 'play-favorites': playTracks(state.favorites, 0); break;
      case 'play-current-list': playCurrentList(false); break;
      case 'shuffle-current-list': playCurrentList(true); break;
      case 'open-player': openPlayer(); break;
      case 'close-player': closePlayer(); break;
      case 'toggle-play': if (!state.current) playTracks(state.homeTracks); else if (state.audio.paused) safePlay(); else state.audio.pause(); break;
      case 'next-track': nextTrack(); break;
      case 'previous-track': previousTrack(); break;
      case 'stop': state.audio.pause(); state.audio.removeAttribute('src'); state.audio.load(); state.current=null; state.queue=[];state.lastTrackId=0;resetPlayer(); break;
      case 'queue': showQueue(); break;
      case 'update-now': checkUpdate(); break;
      case 'close-update': $('mv-update-modal').hidden=true; break;
      case 'install-update': installUpdate(); break;
      case 'load-more': loadMore(); break;
      case 'download-queue': showQueueStatus();break;
      case 'hide-jobs': stopDownloads();break;
      case 'queue-play': { const i = Number(element.dataset.index); if (state.queue[i]) playAt(i); closeQueue(); break; }
      case 'close-drawer': closeQueue(); break;
      case 'history': setPage('home'); await loadHome(); break;
      case 'youtube-audio': case 'video-audio': case 'download-url':
        linkBox.dataset.generic=action==='download-url'?'yes':'no';
        $('ocLinkTitle').textContent=action==='download-url'?'Add music links':'Add YouTube audio';
        openLinks(action);break;
      case 'close-download': closeLinks(); break;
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

  async function loadMore() {
    const cat=state.category, btn=$('mv-load-more');
    if(btn.disabled||!['tracks','albums','artists'].includes(cat))return;
    btn.disabled=true;
    try{
      const data=await api(`/api/library?view=${cat}&limit=100&offset=${state.categoryOffset}`);
      if(state.category!==cat)return;
      state.categoryItems.push(...(data.items||[]));state.categoryOffset=state.categoryItems.length;
      if(cat==='tracks'){state.tracks=remember(state.categoryItems);renderTracks($('ib-library-results'),state.tracks);}
      if(cat==='albums'){state.albums=state.categoryItems;renderAlbums($('ib-library-results'),state.albums);}
      if(cat==='artists')renderArtists(state.categoryItems);
      btn.hidden=!(data.items||[]).length||state.categoryOffset>=Number(data.total||0);
    }catch(e){toast(e.message)}finally{btn.disabled=false}
  }
  let updateBusy=false,updateTimer=0;
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  function renderUpdate(s) {
    const mismatch=s.installed_version&&s.installed_version!=='9.41.2';
    $('mv-update-versions').textContent=`Open app 9.41.2 · Server ${s.installed_version||'unknown'} · Latest ${s.latest_version||'Checking…'}`;
    $('mv-update-message').textContent=mismatch&&!s.available?'The open app and server versions differ. Reopen OC STUDIO to check again.':s.message||s.state||'Checking…';
    $('mv-update-status').textContent=s.available&&s.downloaded?`Update ${s.latest_version} ready`:'v9.41.2';
    $('mv-update-notes').hidden=!s.notes; $('mv-update-notes').textContent=s.notes||'';
    $('mv-install-update').hidden=!(s.available&&s.downloaded);
  }
  async function checkUpdate() {
    $('mv-update-modal').hidden=false;
    if(updateBusy)return; updateBusy=true;
    $('mv-update-message').textContent='Checking the official release channel…';
    $('mv-install-update').hidden=true;
    try{
      const old=await api('/api/updates/status');
      await post('/api/updates/check',{});
      for(let i=0;i<80;i++){
        await sleep(1500);
        const status=await api('/api/updates/status'); renderUpdate(status);
        if(status.state==='error'||(status.available&&status.downloaded)||status.checked_at!==old.checked_at||status.updated_at!==old.updated_at&&/ready|available|installed|current|up.to.date/i.test(status.state))break;
      }
    }catch(e){$('mv-update-message').textContent=e.message;}finally{updateBusy=false}
  }
  async function installUpdate(){
    if(updateBusy)return;
    if(!confirm('Install the verified update? The server will restart briefly.'))return;
    state.audio?.pause();updateBusy=true;$('mv-install-update').disabled=true;
    try{
      const old=await api('/api/updates/status');
      if(!old.available||!old.downloaded)throw Error('No verified update ready. Check again.');
      await post('/api/updates/install',{});
      $('mv-update-message').textContent='Installing. Keep this page open…';
      for(let i=0;i<360;i++){
        await sleep(3000);
        let current;try{current=await api('/api/updates/status');}catch(_){continue;}
        renderUpdate(current);
        if(current.state==='error')throw Error(current.message||'Update failed.');
        if(current.installed_version===old.latest_version&&!current.available){
          const version=current.installed_version;
          if(!/^\d+\.\d+\.\d+$/.test(version))continue;
          try{
            const page=await fetch('/?verify='+Date.now(),{cache:'no-store'});
            if(page.ok&&(await page.text()).includes('ibaila-shell.js?v='+version+'"')){
              location.replace('/?build='+version);return;
            }
          }catch{}
          $('mv-update-message').textContent='Waiting for the server to serve the new interface…';
        }
      }
      $('mv-update-message').textContent='Still waiting for the server. Check update status again.';
    }catch(e){$('mv-update-message').textContent=e.message;}finally{updateBusy=false;$('mv-install-update').disabled=false}
  }
  function setMode(mode) {
    const value = mode === 'phone' ? 'phone' : 'desktop';
    app.dataset.mode = value; localStorage.setItem('mv_ibaila_mode', value);
    document.querySelectorAll('[data-mode]').forEach(button => button.classList.toggle('active', button.dataset.mode === value));
  }

  app.addEventListener('click', async (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl || !app.contains(actionEl)) {
      const album = event.target.closest('[data-album-key]');
      if (album && !event.target.closest('[data-action]')) openAlbum(getAlbum(album));
      return;
    }
    if (actionEl.tagName === 'BUTTON' || actionEl.tagName === 'A') event.preventDefault();
    const row = actionEl.closest('[data-track-id]');
    try { await handleAction(actionEl.dataset.action, actionEl, row); }
    catch (error) { toast(error.message || 'That action could not be completed.'); }
  });

  app.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-album-key]')) {
      event.preventDefault(); openAlbum(getAlbum(event.target));
    }
  });
  $('ib-global-search').addEventListener('focus', () => { setPage('search'); $('ib-search-input').focus({ preventScroll: true }); });
  $('ib-global-search').addEventListener('input', event => { $('ib-search-input').value = event.target.value; setPage('search'); clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => search(event.target.value), 220); });
  $('ib-search-input').addEventListener('input', event => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => search(event.target.value), 220); });
  $('ib-file-import').addEventListener('change', event => { importFiles(event.target.files); event.target.value = ''; });
  $('ib-seek').addEventListener('input', event => { if (state.audio?.duration) state.audio.currentTime = Number(event.target.value) / 1000 * state.audio.duration; });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPage('search'); $('ib-search-input').focus(); }
    if (event.key === 'Escape') { stopDownloads(); closePlayer(); closeQueue(); $('ib-album-overlay').hidden = true; if(!startup)$('ib-profile-modal').hidden = true; closeLinks(); }
  });

  const started=performance.now();
  function finishIntro(){
    if($('ib-profile-modal').hidden)return;
    const done=()=>{$('launch').hidden=true;$('ib-profile-modal').classList.add('revealed')};
    $('launch').querySelector('button').onclick=done;
    setTimeout(done,state.reducedMotion?0:Math.max(0,2050-performance.now()+started));
  }
  $('launch').querySelector('button').onclick=()=>{if(!$('ib-profile-modal').hidden)$('launch').hidden=true};
  window.showStage=openPlayer;window.hideStage=closePlayer;
  $('spinMix').onclick=async()=>{
    const epoch=state.profileEpoch,tracks=[...state.homeTracks],seen=new Set(tracks.map(t=>t.id));
    try{
      while(tracks.length&&epoch===state.profileEpoch){
        const r=await api('/api/library?view=tracks&limit=100&offset='+tracks.length);
        const more=(r.items||[]).filter(t=>!seen.has(t.id));if(!more.length)break;
        more.forEach(t=>seen.add(t.id));tracks.push(...more);if(tracks.length>=r.total)break
      }
    }catch{toast('Shuffling loaded songs')}
    if(epoch!==state.profileEpoch)return;
    for(let i=tracks.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[tracks[i],tracks[j]]=[tracks[j],tracks[i]]}
    playTracks(tracks)
  };
  function init() {
    document.body.className = 'ibaila-body';
    document.documentElement.classList.remove('mv89-boot', 'mv88-boot', 'mv922-android');
    document.documentElement.style.colorScheme = 'dark';
    setMode(localStorage.getItem('mv_ibaila_mode') || (window.innerWidth <= 760 ? 'phone' : 'desktop'));
    updateProfileBadge(); attachAudio(); setPage('home');
    $('join').onsubmit=e=>{e.preventDefault();createProfile()};
    openProfileModal().then(()=>{if($('ib-profile-modal').hidden){finishIntro();$('launch').querySelector('strong').textContent='Offline';$('launch').querySelector('button').textContent='Retry';$('launch').querySelector('button').onclick=()=>location.reload()}});
    // Existing worker URL is replaced on disk; retire its stale shell without caching the new page.
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/static/sw.js?v=9.41.2',{updateViaCache:'none'}).catch(()=>{});
    paint();
    if (window.ResizeObserver) new ResizeObserver(() => { if (window.innerWidth <= 760 && app.dataset.mode === 'desktop') app.dataset.narrow = '1'; else delete app.dataset.narrow; }).observe(app);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
