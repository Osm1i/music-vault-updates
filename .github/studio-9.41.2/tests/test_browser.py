"""Mobile + desktop regression using a synthetic silent WAV and generated test cover."""
from pathlib import Path
import base64,io,json,threading,tempfile,wave,sys,os
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from patch_ibaila import patch
ROOT=Path(__file__).resolve().parents[1]
TRACKS=[dict(id=i,title=f'Test Song {i}',artist='Test Artist',album_artist='Test Artist',album='Test Album',path=f'/test/Music/Test Album/{i}.wav',format='wav',duration=20) for i in (1,2,3)]
ALBUM=dict(album='Test Album',album_artist='Test Artist',folder='/test/Music/Test Album',tracks=2,art_url='/api/art?folder=%2Ftest%2FMusic%2FTest%20Album&artist=Test%20Artist&album=Test%20Album')
buf=io.BytesIO()
with wave.open(buf,'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(8000);f.writeframes(b'\0\0'*8000*20)
WAV=buf.getvalue()
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xr1sAAAAASUVORK5CYII=')
class Handler(BaseHTTPRequestHandler):
    calls=[]
    checked=False
    def do_POST(self):
        Handler.calls.append(('POST',self.path)); body=self.rfile.read(int(self.headers.get('Content-Length',0)))
        if self.path.startswith('/api/queue'):
            Handler.last_payload=json.loads(body)
            return self.send_json({'added':len(Handler.last_payload['urls'])})
        if self.path.startswith('/api/updates/check'): Handler.checked=True
        self.send_json({'ok':True})
    def do_GET(self):
        path=urlparse(self.path).path; self.calls.append(('GET',path))
        q=parse_qs(urlparse(self.path).query)
        if path=='/':return self.out(page.read_bytes(),'text/html')
        if path.startswith('/static/'):
            f=ROOT/'static'/path.split('/')[-1]
            if f.is_file():return self.out(f.read_bytes(),'text/css' if path.endswith('css') else 'application/javascript')
        if path=='/api/lyrics/1':return self.send_json({'text':'[00:00.00]First cue\n[00:04.00]Second cue'})
        if path=='/api/family':return self.send_json({'active':'Osmii','members':[{'name':'Osmii'}]})
        if path=='/api/library':return self.send_json({'items':[ALBUM] if q.get('view')==['albums'] else TRACKS,'total':2})
        if path=='/api/library/recent-albums':return self.send_json({'items':[ALBUM,dict(ALBUM,album_artist='Test Artist, Guest',tracks=1)],'total':2})
        if path=='/api/album/tracks':return self.send_json({'items':TRACKS[1:] if 'Guest' in q.get('artist',[''])[0] else TRACKS[:2],'total':2})
        if path.startswith('/api/stream/'):return self.out(WAV,'audio/wav')
        if path=='/api/art':
            if q.get('member')!=['Osmii'] or 'folder' in q:return self.out(b'','image/png')
            return self.out(PNG,'image/png')
        if path.endswith('/history'):return self.send_json({'items':TRACKS})
        if path.endswith('/playlists'):return self.send_json({'playlists':[]})
        if path.endswith('/favorites'):return self.send_json({'items':[]})
        if path=='/api/status':return self.send_json({'jobs':[],'destination_ready':True})
        if path=='/api/updates/status':return self.send_json({'state':'ready' if self.checked else 'idle','checked_at':int(self.checked),'installed_version':'9.41.2','latest_version':'9.41.3','available':self.checked,'downloaded':self.checked,'message':'Verified release ready' if self.checked else 'Idle'})
        if path=='/api/music-videos' or path=='/api/music-video-playlists':return self.send_json({'items':[]})
        return self.send_json({})
    def send_json(self,data):self.out(json.dumps(data).encode(),'application/json')
    def out(self,data,ct):
        self.send_response(200);self.send_header('Content-Type',ct);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def log_message(self,*args):pass
with tempfile.TemporaryDirectory() as tmp:
    page=Path(tmp)/'index.html';page.write_text('<html><head></head><body><audio id="mvAudio"></audio><script>throw Error("old")</script></body></html>')
    patch(page,ROOT/'ibaila-shell.html')
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
            for width,height in [(390,844),(1440,900)]:
                Handler.checked=False
                b=browser.new_page(viewport={'width':width,'height':height},is_mobile=width==390,has_touch=width==390)
                errors=[];b.on('pageerror',lambda e:errors.append(str(e)))
                b.add_init_script("window.Worker=class {postMessage(samples){if(samples.length)setTimeout(()=>this.onmessage({data:{chunks:[{text:'Generated test cue',timestamp:[0,4]}]}}),30)} terminate(){}}")
                b.goto(f'http://127.0.0.1:{server.server_port}/')
                assert b.title()=='OC STUDIO'
                b.locator('#customize').click(timeout=10000)
                b.locator('#ib-profile-choices button').first.click()
                b.locator('#alias').fill('Studio Test')
                b.locator('#saveLook').click()
                b.locator('#customize').click()
                b.locator('#ib-profile-choices button').first.click()

                b.locator('#ib-home-recent .ib-album-card').first.wait_for()
                b.wait_for_function("document.querySelector('#ib-home-recent img').naturalWidth > 0")
                b.locator('#ib-page-home [data-action=youtube-audio]').click()
                field=b.locator('#ib-download-url')
                field.fill('https://example.org/invalid')
                b.locator('[data-action=submit-download]').click()
                assert 'Check link' in b.locator('#oc-link-feedback').inner_text()
                field.fill('https://youtu.be/TESTvideo01?si=share\nhttps://music.youtube.com/watch?v=TESTvideo01\nhttps://youtube.com/shorts/TESTvideo02')
                b.locator('[data-action=submit-download]').click()
                assert 'permission' in b.locator('#oc-link-feedback').inner_text()
                b.locator('#ib-download-rights').check()
                b.locator('[data-action=submit-download]').click()
                b.locator('#oc-downloads').wait_for(timeout=6000)
                assert Handler.last_payload==dict(member='Osmii',rights_confirmed=True,urls=['https://www.youtube.com/watch?v=TESTvideo01','https://www.youtube.com/watch?v=TESTvideo02'])
                assert any(method=='POST' and path.startswith('/api/start') for method,path in Handler.calls)
                b.locator('#oc-downloads button').click()
                print('PASS: URL validation, permission, duplicate removal, profile queue and start',width)
                b.locator('#ib-page-home [data-action="play-recent"]').click()
                b.wait_for_function("!document.querySelector('#mvAudio').paused && document.querySelector('#mvAudio').currentTime > 0")
                assert b.locator('#ib-mini-title').inner_text()=='Test Song 1'
                assert b.locator('#ib-home-recent .ib-album-card').count()==1
                b.locator('#ib-mini-player [data-action="open-player"]').first.click()
                b.locator('#ib-player-overlay [data-action=queue]').last.click()
                grips=b.locator('#ib-queue-list .grip')
                assert grips.count()==2
                start=grips.last.bounding_box()
                end=grips.first.bounding_box()
                b.mouse.move(start['x']+15,start['y']+18)
                b.mouse.down()
                b.mouse.move(end['x']+15,end['y']+4,steps=12)
                b.wait_for_function("!!document.querySelector('#ib-queue-list .over')",timeout=3000)
                b.mouse.up()
                b.wait_for_function("document.querySelectorAll('#ib-queue-list strong')[1].textContent==='Test Song 3'",timeout=4000)
                grips.last.click()
                assert b.locator('#ib-queue-list strong').nth(1).inner_text()=='Test Song 2'
                assert not b.locator('#mvAudio').evaluate('a=>a.paused')
                b.locator('#ib-queue-drawer [data-action=close-drawer]').click()
                b.locator('[data-pane=words]').click()
                b.locator('#lines button').first.wait_for(timeout=5000)
                b.locator('[data-pane=mix]').click()
                b.locator('#presets button').nth(1).click()
                assert 'preamp' in b.locator('#gain').inner_text()
                b.locator('#bypass').click()
                b.locator('[data-pane=film]').click()
                assert b.locator('#attach').is_visible()
                b.locator('[data-pane=art]').click()
                b.locator('#ib-player-overlay [data-action="next-track"]').last.click()
                b.wait_for_function("document.querySelector('#ib-now-title').textContent==='Test Song 2'")
                b.locator('[data-pane=words]').click()
                b.get_by_text('Generated test cue',exact=True).first.wait_for(state='attached',timeout=7000)
                b.locator('#ib-player-overlay [data-action="close-player"]').click()
                target=b.locator('.ib-mobile-nav [data-page="library"]' if width==390 else '.ib-sidebar [data-page="library"]')
                target.click()
                b.locator('#ib-page-library [data-action=youtube-audio]').click()
                assert field.input_value()==''
                b.locator('#ib-download-modal button.ib-modal-close').click()
                b.locator('[data-category="tracks"]').click()
                b.locator('#ib-library-results .ib-track-main').first.click()
                b.wait_for_function("document.querySelector('#ib-mini-title').textContent==='Test Song 1'")
                b.locator('.ib-mobile-nav [data-page="home"]' if width==390 else '.ib-sidebar [data-page="home"]').click()
                b.locator('#ib-page-home [data-action="update-now"]').click()
                b.locator('#mv-install-update').wait_for(state='visible',timeout=10000)
                b.locator('[data-action="close-update"]').last.click()
                assert not errors,errors
                assert b.evaluate("document.querySelectorAll('audio#mvAudio').length")==1
                assert not b.locator('#ibaila-legacy-runtime').count()
                b.close()
                print(f'PASS: {width}px home, cover, play, next, library taps, verified-update dialog')
            browser.close()
    finally:server.shutdown()
