/* OC STUDIO 9.36 — profile-scoped video library, Studio and Settings screens. */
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
    const params=new URLSearchParams({autoplay:'1',playsinline:'1',cc_load_policy:'1',rel:'0',origin:location.origin});
    window.embedSaved(v);
    $('ib-video-frame').src='https://www.youtube-nocookie.com/embed/'+v.youtube_id+'?'+params.toString();

  }
  function closeVideo(){if($('ib-video-frame'))$('ib-video-frame').src='about:blank';$('ib-video-overlay').hidden=true;}

  function refreshStudio(){
    const now=new Date();
    if($('ib-studio-time'))$('ib-studio-time').textContent=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(now);
    if($('ib-studio-date'))$('ib-studio-date').textContent=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(now);
    const audio=$('mvAudio'),playing=!!audio&&!audio.paused;
    if($('ib-studio-title'))$('ib-studio-title').textContent=$('ib-mini-title')?.textContent||'Choose something to play';
    if($('ib-studio-artist'))$('ib-studio-artist').textContent=$('ib-mini-artist')?.textContent||'Your OC STUDIO library';
    if($('ib-studio-status'))$('ib-studio-status').textContent=playing?'PLAYING':(audio?.currentSrc?'PAUSED':'READY');
    if($('ib-studio-play'))$('ib-studio-play').textContent=playing?'Ⅱ':'▶';
    const mini=$('ib-mini-art-img'),art=$('ib-studio-art'),fallback=$('ib-studio-art-fallback');
    if(mini&&!mini.hidden&&mini.src){art.src=mini.src;art.hidden=false;fallback.hidden=true;}else{art.hidden=true;fallback.hidden=false;}
    const duration=audio?.duration||0,at=audio?.currentTime||0;
    if($('ib-studio-progress'))$('ib-studio-progress').style.width=duration?Math.min(100,at/duration*100)+'%':'0%';
  }
  function openStudio(){refreshStudio();if(!studioTimer)studioTimer=setInterval(refreshStudio,1000);if(!videos.length)loadVideos();}
  function setTheme(theme){
    const colors={gold:['#65f4d4','101,244,212'],purple:['#bba0ff','187,160,255'],emerald:['#82d4ac','130,212,172'],sunset:['#ed9d76','237,157,118']},v=colors[theme]||colors.gold;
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
    const target=$('ib-settings-status');target.innerHTML=empty('Checking OC STUDIO…');
    try{
      const s=await api('/api/status'),jobs=s.jobs||[],active=jobs.filter(j=>!['complete','completed','failed','cancelled'].includes(String(j.status||'').toLowerCase())).length;
      target.innerHTML='<article class="ib-settings-card"><span>SERVER</span><strong>Connected</strong><small>OC STUDIO API responded.</small></article><article class="ib-settings-card"><span>MUSIC STORAGE</span><strong>'+(s.destination_ready?'Ready':'Needs attention')+'</strong><small>'+esc(s.destination||'No destination reported')+'</small></article><article class="ib-settings-card"><span>DOWNLOAD QUEUE</span><strong>'+active+' active</strong><small>'+jobs.length+' jobs reported by server.</small></article><article class="ib-settings-card"><span>ACTIVE PROFILE</span><strong>'+esc(member())+'</strong><small>Profile-scoped listening data.</small></article>';
    }catch(err){target.innerHTML=empty('OC STUDIO status could not be loaded: '+err.message);}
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
  $('ib-studio-wallpaper')?.addEventListener('change',addWallpaper);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('ib-video-overlay')?.hidden)closeVideo();});
  document.addEventListener('click',e=>{if(e.target.closest('[data-action="select-profile"]'))setTimeout(()=>{if(member()!==activeMember){activeMember=member();videos=[];playlists=[];loadVideos();}},180);});
  window.addEventListener('storage',e=>{if(e.key==='mv_profile'&&member()!==activeMember){activeMember=member();videos=[];playlists=[];loadVideos();}});
  const theme=localStorage.getItem('mv_ibaila_theme');if(theme)setTheme(theme);
  const wallpaper=localStorage.getItem('mv_ibaila_wallpaper');if(wallpaper){app.style.backgroundImage='linear-gradient(180deg,rgba(3,4,3,.88),rgba(3,4,3,.96)),url("'+wallpaper+'")';app.style.backgroundSize='cover';app.style.backgroundPosition='center';}
})();



;(()=>{
 const db=new Promise((resolve,reject)=>{const req=indexedDB.open('musicvault-studio',1);req.onupgradeneeded=()=>req.result.createObjectStore('items');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
 db.catch(()=>{});
 async function store(k,v){const base=await db;return new Promise((resolve,reject)=>{const tx=base.transaction('items',v===undefined?'readonly':'readwrite'),s=tx.objectStore('items'),r=v===undefined?s.get(k):s.put(v,k);tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error)})}
 function recognize(){
   let model;
   self.onmessage=async e=>{
     try{
       if(!model){
         postMessage({progress:'Loading local speech model…'});
         const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
         env.allowLocalModels=false;env.backends.onnx.wasm.numThreads=1;
         model=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{device:'wasm',dtype:'q8'});
       }
       const samples=e.data,chunks=[];
       for(let start=0;start<samples.length;){
         const end=Math.min(samples.length,start+(start?26:12)*16000);
         const result=await model(samples.subarray(start,end),{return_timestamps:true,task:'transcribe'});
         for(const cue of result.chunks||[]){
           if(!cue.text.trim()||!Number.isFinite(cue.timestamp?.[0]))continue;
           const time=start/16000+cue.timestamp[0];
           if(time<end/16000)chunks.push({text:cue.text,timestamp:[time,null]})
         }
         start=end;
         if(end<samples.length)postMessage({progress:Math.round(end/samples.length*100)+'% processed',partial:chunks});
       }
       postMessage({chunks})
     }catch(e){postMessage({error:e.message})}
   }
 }
 const $=id=>document.getElementById(id), audio=$('mvAudio'),film=$('film'), snap=window.mvFocusTrack;
 const member=()=>snap().member, key=t=>JSON.stringify([member(),t.id]), motion=matchMedia('(prefers-reduced-motion:reduce)');
 let mode='art',external=false,url='',current='',publish,rows=[],lit=-1;
 $('embed').append($('ib-video-frame'));
 function pane(name){
   if(external&&name!=='film'){$('ib-video-frame').src='about:blank';external=false}
   mode=name;
   $('ib-player-overlay').classList.toggle('watching',external);
   $('embed').hidden=!external;
   $('movieName').hidden=!external;
   $('attach').hidden=external;
   film.hidden=external||!url;
   for(const [id,m] of Object.entries({'ib-coverflow':'art',lines:'words',cinema:'film',mix:'mix'}))$(id).hidden=name!==m;
   document.querySelectorAll('#modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pane===name));
   if(!motion.matches)$('stage').animate([{opacity:.15,transform:'scale(.94)'},{opacity:1,transform:'none'}],{duration:320});
   sync(true);highlight(true);
 }
 $('modes').onclick=e=>{if(e.target.dataset.pane)pane(e.target.dataset.pane)};
 window.leaveStage=()=>pane('art');
 window.embedSaved=v=>{external=true;$('movieName').textContent=v.title;window.showStage();pane('film')};
 $('saved').onclick=()=>{window.hideStage();document.querySelector('[data-action="open-videos"]').click()};
 document.addEventListener('click',e=>{if(e.target.closest('[data-focus]')){window.showStage();pane('words')}});
 function sync(force){
   if(mode!=='film'||external||!url||$('ib-player-overlay').hidden){film.pause();return}
   if(film.readyState&&(force||Math.abs(film.currentTime-audio.currentTime)>.32))film.currentTime=audio.currentTime;
   if(audio.paused)film.pause();else if(film.paused&&!film.ended)film.play().catch(()=>{});
 }
 film.onloadedmetadata=()=>sync(true);
 audio.addEventListener('play',()=>{if(external)pane('art');sync(true);ctx?.resume().catch(()=>{})});
 audio.addEventListener('pause',()=>film.pause());
 audio.addEventListener('seeked',()=>sync(true));
 audio.addEventListener('timeupdate',()=>{highlight();sync(false)});
 function attach(file){
   film.pause();if(url)URL.revokeObjectURL(url);url='';film.removeAttribute('src');
   if(file){url=URL.createObjectURL(file);film.src=url}
   film.hidden=!url||external;
 }
 $('attach').onclick=()=>{if(current)$('pick').click();else $('captionState').textContent='Choose a song first'};
 $('pick').onchange=e=>{const f=e.target.files[0];if(!f||!current)return;attach(f);e.target.value='';store(current+'film',f).catch(()=>$('captionState').textContent='Video paired for this session')};
 function highlight(force=false){
   if(mode!=='words')return;
   let i=rows.length-1;while(i>=0&&rows[i].time>audio.currentTime+.06)i--;
   if(!force&&i===lit)return;
   const panel=$('lines');panel.children[lit]?.classList.remove('sing');lit=i;
   const b=panel.children[i];if(b){b.classList.add('sing');panel.scrollTo({top:b.offsetTop-panel.clientHeight*.38,behavior:motion.matches?'instant':'smooth'})}
 }
 let lastRendered;
 function render(list,msg){lastRendered=current;
   rows=list;lit=-1;publish?.(list);$('captionState').textContent=msg;
   $('lines').replaceChildren(...list.map(l=>{const b=document.createElement('button');b.textContent=l.text;b.onclick=()=>{audio.currentTime=l.time};return b}));
   if(!list.length)$('lines').textContent=msg;
   highlight(true)
 }
 const auto=$('autoSub');auto.checked=localStorage.mv_auto_asr!=='0';
 let epoch=0, pending=new Map(),done=new Map(),busy=false,cancel,failed=0,job='',scanning=false;
 const api=async path=>{const r=await fetch('/api/'+path+(path.includes('?')?'&':'?')+'member='+encodeURIComponent(member()));if(!r.ok)throw Error('Library offline');return r};
 let warm=null,activeTrack,priority='',interrupt=false;
 const reading=new Map();
 function timed(t,k){
   if(!reading.has(k))reading.set(k,readTimed(t,k).finally(()=>reading.delete(k)));
   return reading.get(k)
 }
 window.primeNext=t=>{
   priority=t?key(t):'';
   if(!t||done.has(priority))return;
   const k=priority,n=epoch;
   timed(t,k).then(lines=>{if(epoch===n&&lines.length){done.set(k,lines);pending.delete(k)}}).catch(()=>{})
 };
 async function readTimed(t,k){
   const cache=await store(k+'lines').catch(()=>null);
   if(cache?.length)return cache.map(l=>({time:l.start,text:l.text}));
   const data=await Promise.race([api('lyrics/'+Number(t.id)).then(r=>r.json()),new Promise(resolve=>setTimeout(()=>resolve({}),4000))]).catch(()=>({}));
   const list=[];
   for(const line of String(data.text||data.syncedLyrics||'').split(/\r?\n/)){
     const text=line.replace(/\[[^\]]+\]/g,'').trim();
     for(const m of line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g))if(text)list.push({time:+m[1]*60+ +m[2],text})
   }
   return list.sort((a,b)=>a.time-b.time)
 }
 async function transcribe(t,n){
   const res=await api('stream/'+Number(t.id));
   if(+res.headers.get('content-length')>48000000)throw Error('Track too large');
   const buf=await new OfflineAudioContext(1,1,16000).decodeAudioData(await res.arrayBuffer());
   if(current!==job&&pending.has(current)){interrupt=true;pending.set(job,t);throw Error('Priority changed')}
   if(n!==epoch||!auto.checked)throw Error('Stopped');
   const samples=new Float32Array(buf.length);
   for(let c=0;c<buf.numberOfChannels;c++){const ch=buf.getChannelData(c);for(let i=0;i<ch.length;i++)samples[i]+=ch[i]/buf.numberOfChannels}
   return new Promise((resolve,reject)=>{
     const path=URL.createObjectURL(new Blob(['('+recognize.toString()+')()'],{type:'text/javascript'}));
     const w=warm??new Worker(path,{type:'module'});URL.revokeObjectURL(path);warm=w;
     const finish=list=>{clearTimeout(timer);if(!list){w.terminate();warm=null}w.onmessage=w.onerror=null;cancel=null;list?.length?resolve(list):reject(Error('No clear captions'))};
     const timer=setTimeout(()=>finish(),600000);cancel=()=>finish();
     w.onerror=cancel;w.onmessage=({data})=>{if(data.progress){
       if(job===current&&n===epoch){
         if(data.partial?.length)render(data.partial.map(c=>({time:c.timestamp[0],text:c.text.trim()})),data.progress);
         else $('captionState').textContent=data.progress;
       }
       return;
     }finish(data.chunks?.filter(l=>l.text.trim()&&Number.isFinite(l.timestamp?.[0])).map(l=>({time:l.timestamp[0],text:l.text.trim()})))};
     w.postMessage(samples,[samples.buffer])
   })
 }
 function status(){$('batch').textContent=done.size+' ready · '+(pending.size+Number(busy))+' queued · '+failed+' unavailable'}
 async function pump(){
   if(busy||!pending.size||document.hidden)return;
   const k=pending.has(current)?current:pending.has(priority)?priority:pending.keys().next().value,t=pending.get(k),n=epoch;
   activeTrack=t;interrupt=false;pending.delete(k);busy=true;job=k;status();
   try{
     let list=await timed(t,k).catch(()=>[]);
     if(n!==epoch)return;
     if(!list.length&&current&&current!==k&&pending.has(current)){pending.set(k,t);return}
     if(!list.length&&auto.checked){
       if(current===k)render([],'Listening for vocals…');
       list=await transcribe(t,n);
       if(n!==epoch)return;
       await store(k+'lines',list.map(l=>({text:l.text,start:l.time}))).catch(()=>{});
     }
     if(n!==epoch)return;
     if(!list.length)throw Error('Unavailable');
     done.set(k,list);if(current===k)render(list,'Synced · tap a line to jump');
   }catch{if(n===epoch&&!interrupt){failed++;if(current===k)render([],'Timed captions unavailable for this track')}}
   finally{busy=false;job='';status();setTimeout(pump,pending.has(current)?0:180)}
 }
 document.addEventListener('visibilitychange',pump);
 window.scanSongs=async data=>{
   if(scanning||!auto.checked)return;
   const n=epoch;scanning=true;
   try{let offset=0;const seen=new Set();
     while(n===epoch&&data?.items?.length){
       const fresh=data.items.filter(t=>t.id&&!seen.has(t.id));if(!fresh.length)break;
       for(const t of fresh){seen.add(t.id);const k=key(t);if(k!==job&&!done.has(k))pending.set(k,t)}
       status();setTimeout(pump,800);offset+=data.items.length;
       if(offset>=Number(data.total||0))break;
       data=await (await api('library?view=tracks&limit=100&offset='+offset)).json()
     }
   }catch{}finally{if(n===epoch)scanning=false}
 };
 auto.onchange=async()=>{localStorage.mv_auto_asr=auto.checked?'1':'0';if(!auto.checked){pending.clear();cancel?.();status()}else window.scanSongs(await (await api('library?view=tracks&limit=100')).json())};
 window.followSong=(t,callback)=>{
   const k=key(t);publish=callback;
   if(k!==current){current=k;attach(null);store(k+'film').then(f=>{if(k===current&&f&&!url)attach(f)}).catch(()=>{})}
   if(done.has(k))return render(done.get(k),'Synced · tap a line to jump');
   if(job===k&&lastRendered===k&&rows.length)return;
   render([],'Checking saved lines…');
   if(job!==k){pending.set(k,t);pump()}
   timed(t,k).catch(()=>[]).then(lines=>{
     if(k!==current)return;
     if(lines.length){done.set(k,lines);pending.delete(k);render(lines,'Synced · tap a line to jump')}
     else if(job&&job!==k&&cancel&&pending.has(k)){interrupt=true;pending.set(job,activeTrack);cancel()}
   })
 };
 window.resetStudio=()=>{epoch++;priority='';reading.clear();cancel?.();pending.clear();done.clear();current='';failed=0;scanning=false;attach(null);publish=null;render([],'Choose a song');flat()};
 // Connect the media element once, only on an explicit mixer gesture.
 let ctx,source,trim,filters,limiter,meter,enabled=false;
 const hz=[60,170,450,1200,3200,8500],sliders=hz.map(f=>{
   const label=document.createElement('label');label.innerHTML='<output>0</output><input type="range" min="-8" max="8" step=".5" value="0" aria-label="'+f+' Hz">'+(f>=1000?f/1000+'k':f);
   $('bands').append(label);const s=label.querySelector('input');s.oninput=()=>adjust(true);return s
 });
 for(const [name,values] of Object.entries({Flat:[0,0,0,0,0,0],Low:[4,2,-1,0,0,1],Vocal:[-2,-1,0,2,2,1],Air:[1,0,-1,0,2,3]})){
   const b=document.createElement('button');b.textContent=name;b.onclick=()=>{sliders.forEach((s,i)=>s.value=values[i]);adjust(true)};$('presets').append(b)
 }
 function flat(){sliders.forEach(s=>s.value=0);adjust(false)}
 $('bypass').onclick=()=>adjust(!enabled);
 function adjust(on){
   try{
     if(!source&&on){
       ctx=new (window.AudioContext||window.webkitAudioContext)();
       trim=ctx.createGain();limiter=ctx.createDynamicsCompressor();meter=ctx.createAnalyser();meter.fftSize=256;
       limiter.threshold.value=-2;limiter.knee.value=2;limiter.ratio.value=16;limiter.attack.value=.003;limiter.release.value=.18;
       filters=hz.map(f=>{const b=ctx.createBiquadFilter();b.type='peaking';b.Q.value=1;b.frequency.value=f;return b});
       let tail=trim;for(const b of filters){tail.connect(b);tail=b}
       tail.connect(limiter);limiter.connect(meter);meter.connect(ctx.destination);
       source=ctx.createMediaElementSource(audio);source.connect(ctx.destination);
     }
     if(!source)return;
     ctx.resume().catch(()=>$('gain').textContent='Tap to resume audio');
     const gains=sliders.map(s=>on?+s.value:0);
     const freqs=Float32Array.from({length:160},(_,i)=>24*Math.pow(Math.min(18000,ctx.sampleRate*.49)/24,i/159));
     const response=new Float32Array(160),a=new Float32Array(160),phase=new Float32Array(160);
     const probe=ctx.createBiquadFilter();probe.type='peaking';probe.Q.value=1;
     filters.forEach((f,i)=>{
       sliders[i].previousElementSibling.textContent=sliders[i].value;
       probe.frequency.value=hz[i];probe.gain.value=gains[i];probe.getFrequencyResponse(freqs,a,phase);
       a.forEach((v,j)=>response[j]+=20*Math.log10(Math.max(.001,v)))
     });
     $('response').setAttribute('d',Array.from(response,(v,j)=>(j?'L':'M')+j*300/159+' '+(32-v*2.6)).join(' '));
     const cut=Math.max(0,...response)+1.5,t=ctx.currentTime;
     trim.gain.setTargetAtTime(10**(-cut/20),t,.005);
     filters.forEach((f,i)=>f.gain.setTargetAtTime(gains[i],t,.025));
     if(enabled!==on){source.disconnect();source.connect(on?trim:ctx.destination)}
     enabled=on;$('bypass').textContent=on?'Bypass':'Enable EQ';
     $('gain').textContent=on?'−'+cut.toFixed(1)+' dB preamp · peak control':'Original audio';
   }catch{try{source?.disconnect();source?.connect(ctx.destination)}catch{}enabled=false;$('gain').textContent='EQ unavailable · original audio'}
 }
 // Project a twisting ribbon of light. Limit resolution and draw only visible surfaces.
 const band=new Uint8Array(128);
 let previous=0,frame=0;
 function draw(ms){
   if(document.hidden)return;
   const intro=!$('launch').hidden,profiles=!$('ib-profile-modal').hidden;
   const canvas=intro?$('launch').querySelector('canvas'):profiles?$('ib-profile-modal').querySelector('canvas'):!$('ib-player-overlay').hidden?$('sky'):null;
   if(!canvas)return;
   if(!quiet())frame=requestAnimationFrame(draw);
   if(!quiet()&&ms-previous<33)return;
   previous=ms;
   const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
   const ratio=Math.min(1.5,1150/Math.max(w,h));
   if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
   const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
   const t=motion.matches?0:ms*.0007,scale=Math.min(w,h);
   if(enabled)meter.getByteFrequencyData(band);
   const energy=enabled?band[2]/255:0;
   c.translate(w/2,h*(profiles&&!intro?.34:.46));c.rotate(.25*Math.sin(t));
   c.globalCompositeOperation='lighter';
   for(let j=0;j<38;j++){
     const p=j/38;c.beginPath();c.strokeStyle='hsla('+(163+150*p)+',96%,64%,.33)';
     for(let i=0;i<=144;i++){
       const a=i*Math.PI/72,r=scale*(.34+.048*Math.sin(a*5+t*3+p*5)+.09*p+energy*.07);
       const x=Math.cos(a)*r,y=Math.sin(a)*r;
       c.lineTo(x*Math.cos(t+p*1.4)+y*.45,y+.08*scale*Math.cos(a*3+t+p*6))
     }c.stroke()
   }
   for(let i=0;i<95;i++){
     const a=i*2.4+t*.13,r=scale*(.49+(i%21)/26);c.fillStyle='rgba(200,255,255,'+(.45+.4*Math.sin(i+t*3))+')';c.fillRect(Math.cos(a)*r,Math.sin(a)*r,1+i%2,1+i%2)
   }
 }
 function redraw(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
 const observer=new MutationObserver(redraw);
 for(const id of ['launch','ib-profile-modal','ib-player-overlay'])observer.observe($(id),{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',redraw);window.addEventListener('resize',redraw);motion.addEventListener('change',redraw);redraw();
 const scopes=new Set(),quiet=()=>$('ibaila-app').classList.contains('quiet')||motion.matches;
 let raf=0,stamp=0;
 function paintWaves(ms){
   raf=0;if(document.hidden||!scopes.size)return;
   if(!quiet())raf=requestAnimationFrame(paintWaves);
   if(ms-stamp<40&&!quiet())return;stamp=ms;
   const t=quiet()?0:ms*.0025;
   if(enabled)meter.getByteFrequencyData(band);
   for(const el of scopes){
     if(!$('ib-player-overlay').hidden&&!el.closest('#ib-player-overlay'))continue;
     const w=el.clientWidth,h=el.clientHeight;if(!w||!h)continue;
     if(el.width!==w*2||el.height!==h*2){el.width=w*2;el.height=h*2}
     const c=el.getContext('2d');c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,w,h);
     const g=c.createLinearGradient(0,0,w,0);
     g.addColorStop(0,'#49dfff');g.addColorStop(.35,'#87ffd4');g.addColorStop(.7,'#ab8fff');g.addColorStop(1,'#ff6bbd');
     c.strokeStyle=g;c.lineCap='round';
     const N=Math.min(170,Math.floor(w/4));
     for(let i=0;i<N;i++){
       const x=i/N,level=enabled&&!audio.paused?band[Math.floor(x*90)]/255:.52+.24*Math.cos(x*19+t)+.21*Math.sin(x*34-t*1.5);
       const height=h*(audio.paused?.25:.46)*Math.sin(x*Math.PI)*level;
       c.lineWidth=2;c.globalAlpha=.94;c.beginPath();c.moveTo(x*w,h*.5-height);c.lineTo(x*w,h*.5+height+1);c.stroke()
     }
     for(let j=0;j<6;j++){
       c.globalAlpha=.65-j*.08;c.lineWidth=1;c.beginPath();
       for(let i=0;i<=110;i++){
         const x=i/110;
         c.lineTo(x*w,h*(.5+.34*Math.sin(x*10+t+j*.28)*Math.sin(x*Math.PI)*Math.cos(x*4-t*.47)))
       }c.stroke()
     }
   }
 }
 function waves(){cancelAnimationFrame(raf);raf=requestAnimationFrame(paintWaves)}
 const visible=new IntersectionObserver(entries=>{for(const e of entries)e.isIntersecting?scopes.add(e.target):scopes.delete(e.target);waves()});
 document.querySelectorAll('.scope').forEach(c=>visible.observe(c));
 document.addEventListener('visibilitychange',waves);motion.addEventListener('change',waves);
 new MutationObserver(()=>{waves();redraw()}).observe($('ibaila-app'),{attributes:true,attributeFilter:['class']});
 pane('art');
})();
