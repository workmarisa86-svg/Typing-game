#!/usr/bin/env python3
"""Build the "Piano sheets": original scores (LilyPond sources in music/sources/lilypond) engraved to SVG
with a finger number on every note.

Fingerings: notes that already carry the editor's fingering in the source (Mozart K. 545) keep it. Every other
note gets the fingering computed by pianoplayer (https://github.com/marcomusy/pianoplayer) from the piece's MIDI.
A small LilyPond engraver (fing_head.ily) adds those numbers by matching each note's time and pitch, so the
engraving itself is the untouched original.

Needs: pip install pianoplayer music21 lilypond      Run from the repository root:
    python3 tools/sheets/build_sheets.py [id ...]
Output: sheets/<song id>/<page>.svg and js/sheets.js
"""
import glob, json, os, re, shutil, subprocess, sys, tempfile
from music21 import converter, articulations

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'music', 'sources')
LY = os.path.join(SRC, 'lilypond')
PY = sys.executable
BIN = os.path.dirname(shutil.which('pianoplayer') or os.path.join(os.path.dirname(PY), 'pianoplayer'))
LILY = (glob.glob(os.path.join(os.path.dirname(BIN), 'lib', 'python3*', 'site-packages', 'lilypond-binaries', 'bin', 'lilypond')) or [shutil.which('lilypond')])[0]

# song id, LilyPond folder, main file, MIDI used for the fingering ('' = compile the .ly), fingering kind
SHEETS = [('happy-birthday', 'happy_birthday_piano', 'happy-birthday-piano.ly', '', 'auto'),
          ('jesu-joy', 'jesu_piano', 'jesu-piano.ly', '', 'auto')]
SHEETS += [('invention-%d' % n, 'inv%d' % n, 'bach-invention-%02d.ly' % n, 'inv%d.mid' % n, 'auto') for n in range(1, 16)]
SHEETS += [('prelude-cm-847', 'bwv847', 'bwv847a.ly', 'bwv847.mid', 'auto'),
           ('fugue-cm-847', 'fugue847', 'fuga2.ly', 'fugue847.mid', 'auto'),
           ('italian-concerto', 'bwv971', 'piano-mvt1.ly', 'bwv971_mvt1.mid', 'auto'),
           ('k545-allegro', 'k545_1', 'K545-1.ly', 'k545_1.mid', 'mixed'),
           ('k545-andante', 'k545_2', 'K545-2.ly', 'k545_2.mid', 'mixed'),
           ('k545-rondo', 'k545_3', 'K545-3.ly', 'k545_3.mid', 'mixed')]

def run(cmd, cwd=None):
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)

def fingers(mid, work):
    """pianoplayer fingering for every note: {'<time*48>:<midi pitch>': [right-hand finger, left-hand finger]}"""
    xml, out = os.path.join(work, 'in.xml'), os.path.join(work, 'out.xml')
    subprocess.run([PY, os.path.join(HERE, 'mid2xml.py'), mid, xml], check=True, capture_output=True)
    subprocess.run([os.path.join(BIN, 'pianoplayer'), xml, '-o', out, '--quiet', '-z'], check=True, capture_output=True, timeout=3600)
    tab = {}
    for hand, p in enumerate(converter.parse(out).parts[:2]):
        for n in p.flatten().notes:
            fs = [a.fingerNumber for a in n.articulations if isinstance(a, articulations.Fingering)]
            ps = sorted(x.midi for x in n.pitches)
            for pm, f in (zip(ps, fs) if len(fs) == len(ps) else zip(ps[:1], fs[:1])):
                tab.setdefault('%d:%d' % (round(float(n.offset) * 48), pm), [0, 0])[hand] = f
    return tab

def minify(svg):
    """Each musical glyph is drawn many times with the same outline: define every outline once and <use> it."""
    ids = {}
    def repl(m):
        d = m.group(2)
        if d not in ids: ids[d] = 'g%d' % len(ids)
        return '<use%s xlink:href="#%s"%s/>' % (m.group(1), ids[d], m.group(3))
    svg = re.sub(r'<path([^>]*?) d="([^"]*)"([^>]*?)/>', repl, svg)
    defs = '<defs>' + ''.join('<path id="%s" d="%s"/>' % (i, d) for d, i in ids.items()) + '</defs>'
    svg = re.sub(r'(<svg[^>]*>)', lambda m: m.group(1) + defs, svg, count=1)
    return re.sub(r'>\s+<', '><', svg)

def build(sid, folder, main, mid, kind):
    work = tempfile.mkdtemp(prefix='sheet-')
    shutil.rmtree(work); shutil.copytree(os.path.join(LY, folder), work)
    for f in glob.glob(os.path.join(work, '*.ly')) + glob.glob(os.path.join(work, '*.ily')):
        t = open(f, encoding='utf-8', errors='replace').read()
        if '= #() ' in t: open(f, 'w', encoding='utf-8').write(t.replace('= #() ', "= #'() "))   # old syntax Guile 2 rejects
    if not mid:
        run([LILY, '-dno-print-pages', '-o', 'fing', main], cwd=work)
        mid = os.path.join(work, 'fing.midi')
    else:
        mid = os.path.join(SRC, mid)
    tab = fingers(mid, work)
    head = open(os.path.join(HERE, 'fing_head.ily')).read()
    head += '\n'.join('#(hash-set! fing-table "%s" \'(%d . %d))' % (k, v[0], v[1]) for k, v in tab.items()) + '\n'
    open(os.path.join(work, 'sheet.ly'), 'w').write('\\version "2.24.0"\n' + head + '\n\\include "%s"\n' % main)
    run([LILY, '-dbackend=svg', '-dno-point-and-click', '-o', 'sheet', 'sheet.ly'], cwd=work)
    pages = sorted(glob.glob(os.path.join(work, 'sheet*.svg')), key=lambda p: int(re.findall(r'(\d+)\.svg$', p)[0]) if re.findall(r'-(\d+)\.svg$', p) else 0)
    out = os.path.join(ROOT, 'sheets', sid)
    shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
    n = 0
    for p in pages:
        svg = open(p, encoding='utf-8').read()
        if svg.count('<path') + svg.count('<rect') < 20: continue      # skip a title-only page
        n += 1
        open(os.path.join(out, '%d.svg' % n), 'w', encoding='utf-8').write(minify(svg))
    shutil.rmtree(work)
    print('%-18s pages=%d fingers=%d' % (sid, n, len(tab)))
    return n

def write_index():
    songs = json.loads(open(os.path.join(ROOT, 'js', 'songs.js'), encoding='utf-8').read().split('=', 1)[1].rstrip().rstrip(';'))
    by = {s['id']: s for s in songs}
    items = []
    for sid, folder, main, mid, kind in SHEETS:
        d = os.path.join(ROOT, 'sheets', sid)
        if not os.path.isdir(d): continue
        s = by[sid]
        items.append({'id': sid, 'title': s['title'], 'titleEs': s['titleEs'], 'composer': s['composer'],
                      'pages': len(glob.glob(os.path.join(d, '*.svg'))), 'fingering': kind})
    with open(os.path.join(ROOT, 'js', 'sheets.js'), 'w', encoding='utf-8') as f:
        f.write('/* Generated by tools/sheets/build_sheets.py. Piano sheets: original scores with fingerings. See CREDITS.md. */\n')
        f.write('window.PIANO_SHEETS = ' + json.dumps(items, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(len(items), 'sheets')

if __name__ == '__main__':
    want = set(sys.argv[1:])
    for job in SHEETS:
        if not want or job[0] in want: build(*job)
    write_index()
