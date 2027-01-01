from pathlib import Path
import sys,tempfile,re,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from patch_ibaila import patch,MARKER
ROOT=Path(__file__).resolve().parents[1]
class TestClean(unittest.TestCase):
    def test_remove_all_legacy(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'index.html'
            p.write_text('<html><head><script>legacy()</script><link rel="manifest" href="/static/manifest.webmanifest"><style>bad</style></head><body><div id="ibaila-app">Old</div><div id="ibaila-legacy-runtime" inert><audio id="mvAudio"></audio><script src="/static/mv932-global-experience.js"></script></div><script src="/static/ibaila-shell.js?v=9.37.2"></script></body></html>')
            self.assertTrue(patch(p,ROOT/'ibaila-shell.html'))
            result=p.read_text()
            self.assertIn(MARKER,result)
            for old in ['legacy()','ibaila-legacy-runtime','mv932-global-experience','9.37.2','<style>bad']:
                self.assertNotIn(old,result)
            self.assertEqual(result.count('id="mvAudio"'),1)
            self.assertEqual(result.count('<script '),2)
            self.assertEqual(result.count('id="ibaila-app"'),1)
            self.assertIn('data-action="update-now"',result)
            self.assertIn('/static/manifest.webmanifest',result)
            self.assertFalse(patch(p,ROOT/'ibaila-shell.html'))
    def test_invalid_template(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'index.html';p.write_text('<html>broken</html>')
            with self.assertRaises(SystemExit):patch(p,ROOT/'ibaila-shell.html')
            self.assertEqual(p.read_text(),'<html>broken</html>')
if __name__=='__main__':unittest.main()
