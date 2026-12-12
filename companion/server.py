#!/usr/bin/env python3
"""MADI loopback-only YouTube importer. No external server, cookie access or arbitrary URLs."""
import argparse, json, os, re, secrets, shutil, socket, sys, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from concurrent.futures import ThreadPoolExecutor

CACHE = Path(__file__).resolve().parent / '.cache'
ORIGINS = {'https://seungyeoning.github.io', 'http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173'}
TOKEN = secrets.token_urlsafe(24)
JOBS = {}; LOCK = threading.Lock(); POOL = ThreadPoolExecutor(max_workers=1)
MAX_BYTES = 500 * 1024 * 1024

def youtube_id(url):
    u = urlparse(url)
    if u.scheme not in ('https', 'http'): raise ValueError('유튜브 HTTPS 링크를 입력해주세요.')
    host = (u.hostname or '').lower().removeprefix('www.')
    if host == 'youtu.be': vid = u.path.strip('/').split('/')[0]
    elif host in ('youtube.com', 'm.youtube.com', 'music.youtube.com'):
        vid = parse_qs(u.query).get('v', [''])[0]
        if not vid:
            match = re.match(r'^/(?:shorts|embed|live)/([\w-]{11})(?:/|$)', u.path)
            vid = match[1] if match else ''
    else: raise ValueError('유튜브 영상 링크만 지원합니다.')
    if not re.fullmatch(r'[\w-]{11}', vid): raise ValueError('영상 ID가 올바르지 않습니다.')
    return vid

def update(job_id, **values):
    with LOCK: JOBS[job_id].update(values)

def process(job_id, vid):
    try:
        from yt_dlp import YoutubeDL
        path = CACHE / job_id; path.mkdir(parents=True)
        def hook(data):
            total = data.get('total_bytes') or data.get('total_bytes_estimate') or 0
            if total > MAX_BYTES or data.get('downloaded_bytes', 0) > MAX_BYTES: raise ValueError('영상이 500MB를 넘습니다. 짧은 영상이나 파일 모드를 사용해주세요.')
            if data['status'] == 'downloading':
                percent = min(99, round(data.get('downloaded_bytes',0) / total * 100)) if total else 0
                update(job_id, message=f'영상 받는 중 {percent}%')
        class Quiet:
            def debug(self, message): pass
            def warning(self, message): pass
            def error(self, message): pass
        opts = {'format': 'bestvideo[height<=1080][vcodec^=avc1]/bestvideo[height<=1080][ext=webm]/best[height<=1080][ext=mp4]',
                'outtmpl': str(path / 'video.%(ext)s'), 'noplaylist': True,
                'max_filesize': MAX_BYTES, 'socket_timeout': 25, 'retries': 2,
                'progress_hooks': [hook], 'logger': Quiet(), 'quiet': True,
                'js_runtimes': {'node': {}}, 'writeinfojson': False,
                'match_filter': lambda info, **kwargs: '60분 이하의 영상을 사용해주세요.' if (info.get('duration') or 0)>3600 else None}
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(f'https://www.youtube.com/watch?v={vid}', download=True)
            if not info: raise ValueError('영상을 가져오지 못했습니다.')
            filename = Path(ydl.prepare_filename(info))
        if not filename.is_file() or filename.stat().st_size > MAX_BYTES: raise ValueError('영상 파일이 없거나 크기 제한을 초과했습니다.')
        update(job_id, status='ready', title=info.get('title','YouTube 영상'), path=str(filename), message='영상 준비 완료')
    except Exception as exc:
        # Sanitized error: no signed Google video URL or local path in browser responses.
        message = str(exc)
        if '500MB' not in message and '60분' not in message:
            message = '유튜브에서 영상을 가져오지 못했습니다. 로그인·지역 제한 또는 접속 제한일 수 있습니다. yt-dlp를 업데이트하거나 탭 캡처를 사용해주세요.'
        update(job_id, status='error', message=message)

def make_handler():
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args): pass
        def allowed(self):
            # Block DNS rebinding and every unapproved web origin.
            host = self.headers.get('Host','').split(':')[0]
            origin = self.headers.get('Origin','')
            return host in ('127.0.0.1','localhost') and (not origin or origin in ORIGINS)
        def headers_common(self):
            origin=self.headers.get('Origin','')
            if origin in ORIGINS: self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary','Origin')
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff')
        def respond(self, code, value):
            body=json.dumps(value,ensure_ascii=False).encode()
            self.send_response(code); self.headers_common(); self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        def auth(self):
            if not self.allowed(): self.respond(403,{'error':'허용되지 않은 사이트입니다.'});return False
            if not secrets.compare_digest(self.headers.get('X-Madi-Token',''),TOKEN): self.respond(401,{'error':'연결 코드가 올바르지 않습니다.'});return False
            return True
        def do_OPTIONS(self):
            if not self.allowed(): self.respond(403,{'error':'Origin blocked'});return
            self.send_response(204);self.headers_common();self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS');self.send_header('Access-Control-Allow-Headers','Content-Type, X-Madi-Token');self.send_header('Access-Control-Allow-Private-Network','true');self.end_headers()
        def do_POST(self):
            if not self.auth(): return
            if self.path != '/jobs': self.respond(404,{'error':'Not found'});return
            try:
                length=int(self.headers.get('Content-Length','0'))
                if not 0<length<4096: raise ValueError('요청 크기가 올바르지 않습니다.')
                body=json.loads(self.rfile.read(length));vid=youtube_id(body.get('url',''))
            except (ValueError,TypeError,AttributeError): self.respond(400,{'error':'유효한 유튜브 영상 링크를 넣어주세요.'});return
            with LOCK:
                if any(j['status']=='working' for j in JOBS.values()): self.respond(409,{'error':'다른 영상을 처리하고 있습니다. 완료 후 다시 시도해주세요.'});return
                # Bound retained local jobs and prevent disk accumulation.
                if len(JOBS)>=6:
                    old=next(iter(JOBS));JOBS.pop(old);shutil.rmtree(CACHE/old,ignore_errors=True)
                job_id=uuid.uuid4().hex;JOBS[job_id]={'status':'working','message':'유튜브에 연결하는 중'}
            POOL.submit(process,job_id,vid);self.respond(202,{'id':job_id})
        def do_GET(self):
            if not self.auth():return
            if self.path=='/health':self.respond(200,{'service':'madi-companion','version':1});return
            match=re.fullmatch(r'/(jobs|media)/([0-9a-f]{32})',self.path)
            if not match:self.respond(404,{'error':'Not found'});return
            with LOCK:job=JOBS.get(match[2],{}).copy()
            if not job:self.respond(404,{'error':'작업을 찾지 못했습니다.'});return
            if match[1]=='jobs':self.respond(200,{k:v for k,v in job.items() if k!='path'});return
            if job.get('status')!='ready':self.respond(409,{'error':'아직 영상이 준비되지 않았습니다.'});return
            path=Path(job['path']);self.send_response(200);self.headers_common();self.send_header('Content-Type','video/webm' if path.suffix=='.webm' else 'video/mp4');self.send_header('Content-Length',str(path.stat().st_size));self.end_headers()
            try:
                with path.open('rb') as f:shutil.copyfileobj(f,self.wfile)
            except (BrokenPipeError,ConnectionResetError):pass
    return Handler

if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8767)
    parser.add_argument('--open', action='store_true', help='Open the paired studio in the default browser')
    args = parser.parse_args()
    CACHE.mkdir(parents=True,exist_ok=True)
    for item in CACHE.iterdir():
        if item.is_dir() and time.time()-item.stat().st_mtime>86400:shutil.rmtree(item,ignore_errors=True)
    server=ThreadingHTTPServer(('127.0.0.1',args.port),make_handler())
    link = f'https://seungyeoning.github.io/tab-sheet-studio/#connect={TOKEN}&port={server.server_port}'
    opened = False
    if args.open:
        import webbrowser
        try:
            opened = webbrowser.open(link)
        except (OSError, webbrowser.Error):
            pass
    if opened:
        print('마디에서 유튜브 링크를 붙여넣으세요. 이 창은 열어두세요.', flush=True)
    else:
        print(f'마디 연결 링크\n{link}\n브라우저에서 위 링크를 여세요.', flush=True)
    print('종료하려면 Ctrl+C를 누르세요.', flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close();POOL.shutdown(wait=False,cancel_futures=True)
