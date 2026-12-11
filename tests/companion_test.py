import importlib.util, unittest, threading, urllib.request, urllib.error, json
from http.server import ThreadingHTTPServer
from pathlib import Path
spec=importlib.util.spec_from_file_location('bridge',Path(__file__).parents[1]/'companion/server.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
class Tests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.server=ThreadingHTTPServer(('127.0.0.1',0),bridge.make_handler());cls.port=cls.server.server_address[1];threading.Thread(target=cls.server.serve_forever,daemon=True).start()
 @classmethod
 def tearDownClass(cls):cls.server.shutdown();cls.server.server_close()
 def request(self,path,origin='https://seungyeoning.github.io',token=None,method='GET',data=None):
  req=urllib.request.Request(f'http://127.0.0.1:{self.port}{path}',method=method,data=json.dumps(data).encode() if data else None,headers={'Origin':origin,'X-Madi-Token':token if token is not None else bridge.TOKEN,'Content-Type':'application/json'})
  try:r=urllib.request.urlopen(req)
  except urllib.error.HTTPError as err:r=err
  return r.status,r.headers,r.read()
 def test_valid_link(self):self.assertEqual(bridge.youtube_id('https://youtu.be/AT9fh9a1Gj0?list=abc'),'AT9fh9a1Gj0')
 def test_external_url_rejected(self):
  for link in ['http://127.0.0.1/secret','https://youtube.com.evil.test/watch?v=AT9fh9a1Gj0','file:///etc/passwd']:
   with self.assertRaises(ValueError):bridge.youtube_id(link)
 def test_token_required(self):self.assertEqual(self.request('/health',token='wrong')[0],401)
 def test_unapproved_origin_rejected(self):self.assertEqual(self.request('/health',origin='https://evil.example')[0],403)
 def test_health(self):
  status,headers,body=self.request('/health');self.assertEqual(status,200);self.assertEqual(headers['Access-Control-Allow-Origin'],'https://seungyeoning.github.io');self.assertEqual(json.loads(body)['service'],'madi-companion')
 def test_invalid_request(self):self.assertEqual(self.request('/jobs',method='POST',data={'url':'file:///etc/passwd'})[0],400)
 def test_private_network_preflight(self):self.assertEqual(self.request('/health',method='OPTIONS')[1]['Access-Control-Allow-Private-Network'],'true')
 def test_does_not_expose_local_paths(self):
  bridge.JOBS['a'*32]={'status':'ready','path':'/private/hidden','title':'demo'};status,_,body=self.request('/jobs/'+'a'*32);self.assertEqual(status,200);self.assertNotIn(b'path',body)
if __name__=='__main__':unittest.main()
