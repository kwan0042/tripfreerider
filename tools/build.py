"""Build the static site from src/app/ into the repo root (Vercel serves the root as-is, no build step there).
Outputs: index.html, assets/app.<hash>.js, assets/app.<hash>.css, sw.js, manifest.webmanifest, icon.svg.
Run: python3 tools/build.py   (then commit the outputs).
     python3 tools/build.py /some/dir   builds into another folder instead (for local testing)."""
import hashlib, os, glob, shutil, sys
S = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'app')
R = sys.argv[1] if len(sys.argv) > 1 else os.path.join(S, '..', '..')
ORDER = ['core.js', 'services.js', 'p_home.js', 'p_plan.js', 'p_prep.js', 'p_book.js']
js = '\n'.join(open(os.path.join(S, f), encoding='utf-8').read() for f in ORDER if os.path.exists(os.path.join(S, f)))
js = "(() => {\n" + js + "\nwindow.TFR = { T, App, MB, FX, D, LS, MY, rpc, routeSig, dayPoints, OFF, RCPT, mergeDoc };\n})();\n"
css = '\n'.join(open(os.path.join(S, f), encoding='utf-8').read() for f in ['app.css', 'plan.css', 'prep.css', 'book.css'] if os.path.exists(os.path.join(S, f)))
hj = hashlib.sha256(js.encode()).hexdigest()[:10]; hc = hashlib.sha256(css.encode()).hexdigest()[:10]
A = os.path.join(R, 'assets'); os.makedirs(A, exist_ok=True)
for f in glob.glob(os.path.join(A, 'app.*')): os.remove(f)
jn, cn = 'app.%s.js' % hj, 'app.%s.css' % hc
open(os.path.join(A, jn), 'w', encoding='utf-8').write(js)
open(os.path.join(A, cn), 'w', encoding='utf-8').write(css)
sub = lambda t: t.replace('{{JS}}', jn).replace('{{CSS}}', cn).replace('{{VERSION}}', 'tfr-' + hj + hc)
for f in ['index.html', 'sw.js']:
    open(os.path.join(R, f), 'w', encoding='utf-8').write(sub(open(os.path.join(S, f), encoding='utf-8').read()))
for f in ['manifest.webmanifest', 'icon.svg']:
    shutil.copy(os.path.join(S, f), os.path.join(R, f))
print('built', jn, len(js), cn, len(css))
