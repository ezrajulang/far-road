"""Builds docs/index.html from src/. Run: python3 build.py"""
from pathlib import Path
root = Path(__file__).parent
site = 'https://ezrajulang.github.io/far-road/'  # used only for the link preview picture
order = ['core', 'gfx', 'batch', 'land', 'mk', 'roads', 'rider', 'bike', 'cars', 'vehicles', 'audio', 'fx', 'ride', 'crash', 'main', 'extras']
page = (root / 'src/page.html').read_text().replace('%SITE%', site)
js = '\n'.join((root / f'src/{n}.js').read_text() for n in order)
assert '</script' not in js
out = page + f'<script src="lib/three.min.js"></script>\n<script>\n{{\n{js}\n}}\n</script>\n</body>\n</html>\n'
(root / 'docs/index.html').write_text(out)
print(len(out), 'characters')
