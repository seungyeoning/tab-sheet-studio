"""Opt-in live import check; never prints its connection token."""
import importlib.util,json,threading,time,urllib.request,sys
from pathlib import Path
from http.server import ThreadingHTTPServer
spec=importlib.util.spec_from_file_location('bridge',Path(__file__).parents[1]/'companion/server.py');b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
server=ThreadingHTTPServer(('127.0.0.1',0),b.make_handler());threading.Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_address[1]}'
def request(path,data=None):
 req=urllib.request.Request(origin+path,data=json.dumps(data).encode() if data else None,headers={'X-Madi-Token':b.TOKEN,'Origin':'https://seungyeoning.github.io','Content-Type':'application/json'})
 return urllib.request.urlopen(req)
try:
 job=json.load(request('/jobs',{'url':'https://www.youtube.com/watch?v=AT9fh9a1Gj0'}));last=''
 for _ in range(180):
  j=json.load(request('/jobs/'+job['id']))
  if j['status']!=last:print('Import status:',j['status'],flush=True);last=j['status']
  if j['status'] in ('ready','error'):break
  time.sleep(1)
 if j['status']!='ready':raise RuntimeError(j.get('message','Timed out'))
 with request('/media/'+job['id']) as r:
  assert int(r.headers['Content-Length'])>1000
  assert len(r.read(1024))==1024
 report={'import':'PASS','authenticated_media_read':'PASS','title':j.get('title')}
 Path('qa/companion-live.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False))
finally:server.shutdown();server.server_close();b.POOL.shutdown(wait=True)
