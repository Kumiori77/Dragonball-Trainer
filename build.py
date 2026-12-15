from pathlib import Path
import json
p=Path(__file__).resolve().parent
(p/'data.js').write_text('const CHARACTERS = '+json.dumps(json.loads((p/'characters.json').read_text()),ensure_ascii=False,separators=(',',':'))+';\n')
h=(p/'index.template.html').read_text()
for name,file in [('DATA','data.js'),('ENGINE','engine.js'),('UI','ui.js')]: h=h.replace('/*__'+name+'__*/',(p/file).read_text())
(p/'index.html').write_text(h)
