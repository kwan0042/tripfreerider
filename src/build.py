#!/usr/bin/env python3
"""Build index.html (the page Vercel serves) from src/.  Run from anywhere:  python3 src/build.py"""
import os
H = os.path.dirname(os.path.abspath(__file__))
R = lambda n: open(os.path.join(H, n), encoding='utf-8').read()

page = R('page.html')
data = (R('data.js') + '\n' + R('todo.js') +
        "\nfor(const k in TODO)if(Object.prototype.hasOwnProperty.call(P,k))P[k].do=TODO[k];"
        "\nfor(const k in XFIX)if(Object.prototype.hasOwnProperty.call(P,k))P[k].x=XFIX[k];\n")
sort = R('Sortable.min.js').strip()
shim = R('shim.js')
for s in (sort, shim):
    assert '</script' not in s.lower()

t = (page.replace('__ICE__', R('iceland.json').strip(), 1)
         .replace('__DATA__', data, 1)
         .replace('__GLAC__', R('glac.js'), 1)
         .replace('__SORT__', sort, 1))

# copy that only made sense inside Claude
EDITS = [
    ('改好㩒「儲存」，同行嘅人同 Claude 就睇到你哋嘅版本', '改好㩒「儲存」，同行嘅人就睇到你哋嘅版本'),
    ('要喺 Claude 登入咗先用到共享資訊。', '要入行程密碼先用到共享資訊。'),
    ('雲端儲存用唔到（要喺 Claude 登入咗先得）。改動已經存喺呢部機。', '雲端儲存用唔到。改動已經存喺呢部機。'),
    ('已儲存。返去同 Claude 講「睇我嘅行程」就得。', '已儲存，同行嘅人會見到。'),
    ('所有可以打開呢頁嘅人都睇到，唔好放密碼或者信用卡號碼。', '有行程密碼嘅人都睇到，唔好放護照號碼、密碼或者信用卡號碼。'),
    ('<title>冰島環島九日行程</title>', '<title>冰島環島九日行程</title>\n<meta name="robots" content="noindex, nofollow">'),
    # the shim must run before the page script reads window.claude
    ('<body>', '<body>\n<script>\n' + shim + '\n</script>'),
]
for a, b in EDITS:
    assert t.count(a) == 1, (t.count(a), a)
    t = t.replace(a, b)

out = os.path.join(H, '..', 'index.html')
open(out, 'w', encoding='utf-8').write(t)
print('wrote', os.path.normpath(out), len(t.encode()), 'bytes')
