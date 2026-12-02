#!/usr/bin/env python3
"""Line up Play-mode tiles with real recordings (Messiah: Ottery St Mary Choral Society, 2018, CC0).

For each song the score (tiles + accompaniment from js/songs.js) is turned into a chroma sequence and
matched against the recording's chroma with subsequence dynamic time warping (librosa). That gives the
second in the recording at which every tile's note is sung/played. The recording is trimmed to the part
the tiles cover, saved as a small mono MP3 in audio/messiah/, and the tile times go to js/recordings.js.

Needs: pip install librosa numpy, and ffmpeg.   Run from the repository root:
    python3 tools/recordings/align_recordings.py <folder with the downloaded recordings>
"""
import json, os, subprocess, sys
import numpy as np
import librosa, mido

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SR, HOP = 22050, 1024
FPS = SR / HOP
# song id -> (recording file, source MIDI files whose notes make up that recording, index of the song's MIDI)
WA = ['messiah_CIchorus.mid', 'messiah_CJchorus.mid']        # Worthy is the Lamb and the Amen share one track
REC = {
    'hallelujah': ('Zm. Hallelujah.mp3', ['hallelujah_full.mid'], 0),
    'messiah-glory': ('D. And the glory of the Lord.mp3', ['messiah_ADchorus.mid'], 0),
    'messiah-pifa': ('L. Pastoral symphony.mp3', ['messiah_ANpifa.mid'], 0),
    'messiah-unto-us': ('K. For unto us a child is born.mp3', ['messiah_AMchorus.mid'], 0),
    'messiah-every-valley': ("C. Ev'ry valley shall be exalted.mp3", ['messiah_ACairTenor.mid'], 0),
    'messiah-worthy': ('Zr. Worthy is the Lamb.mp3', WA, 0),
    'messiah-overture': ('A. Overture.mp3', ['messiah_AAsinfonia.mid'], 0),
    'messiah-amen': ('Zr. Worthy is the Lamb.mp3', WA, 1),
}

def songs():
    txt = open(os.path.join(ROOT, 'js', 'songs.js'), encoding='utf-8').read()
    return {s['id']: s for s in json.loads(txt.split('=', 1)[1].rstrip().rstrip(';'))}

def midi_notes(path):
    """(start s, end s, pitch) of every note, in real seconds (tempo changes included), and the first tempo in bps."""
    m = mido.MidiFile(path)
    tempo0 = next((x.tempo for t in m.tracks for x in t if x.type == 'set_tempo'), 500000)
    now, on, out = 0.0, {}, []
    for msg in m:
        now += msg.time
        if msg.type == 'note_on' and msg.velocity > 0: on.setdefault((msg.channel, msg.note), []).append(now)
        elif msg.type in ('note_on', 'note_off') and on.get((msg.channel, msg.note)):
            out.append((on[(msg.channel, msg.note)].pop(0), now, msg.note))
    return out, 1e6 / tempo0, now

def chroma_of(notes, length):
    n = int(length * FPS) + 2
    C = np.zeros((12, n))
    for a, b, p in notes:
        i0 = int(a * FPS); i1 = max(i0 + 1, int(b * FPS))
        for i in range(i0, min(i1, n)):
            C[p % 12, i] += 1.0 / (1 + 0.15 * (i - i0))       # notes fade a little, like a real instrument
    C += 1e-3                                                  # silent frames: keep the cosine distance defined
    return C / np.linalg.norm(C, axis=0, keepdims=True)

CACHE = {}
def align_recording(folder, fname, mids):
    """Map score seconds -> recording seconds for a recording made of these MIDI files played one after another."""
    key = (fname, tuple(mids))
    if key in CACHE: return CACHE[key]
    notes, offsets, t = [], [], 0.0
    for f in mids:
        ns, bps0, length = midi_notes(os.path.join(ROOT, 'music', 'sources', f))
        offsets.append((t, bps0))
        notes += [(a + t, b + t, p) for a, b, p in ns]
        t += length + 1.0
    S = chroma_of(notes, t)
    y, _ = librosa.load(os.path.join(folder, fname), sr=SR, mono=True)
    A = librosa.feature.chroma_cqt(y=y, sr=SR, hop_length=HOP) + 1e-3
    A = A / np.linalg.norm(A, axis=0, keepdims=True)
    # start together, end where the score ends (a da capo or applause may follow in the recording)
    D = librosa.sequence.dtw(X=S, Y=A, metric='cosine', backtrack=False)
    N = S.shape[1]
    js = np.arange(A.shape[1]); score = D[-1] / (N + js); score[: N // 3] = np.inf
    jend = int(np.argmin(score))
    D2, wp = librosa.sequence.dtw(X=S, Y=A[:, : jend + 1], metric='cosine')
    wp = wp[::-1]
    m = {}
    for i, j in wp: m.setdefault(i, []).append(j)
    xs = np.array(sorted(m)) / FPS; ys = np.array([np.median(m[i]) for i in sorted(m)]) / FPS
    cost = D2[-1, -1] / len(wp)
    CACHE[key] = (xs, ys, offsets, cost, len(y) / SR)
    return CACHE[key]

def align(s, folder, spec):
    fname, mids, which = spec
    xs, ys, offsets, cost, dur = align_recording(folder, fname, mids)
    off, bps0 = offsets[which]
    score_t = [off + (s['rec']['t0'] + ob) / bps0 for ob in s['rec']['ob']]
    times = np.maximum.accumulate(np.interp(score_t, xs, ys))   # never go back in time
    return smooth(times, np.array(s['rec']['ob'])), cost, 0, dur

def smooth(t, ob, w=4, W=10):
    """Even out the local tempo (median over neighbouring notes) but stay anchored to the recording."""
    ds = np.diff(ob); dt = np.diff(t)
    r = np.where(ds > 1e-6, dt / np.maximum(ds, 1e-6), np.nan)
    rs = np.array([np.nanmedian(r[max(0, i - w): i + w + 1]) if np.isfinite(np.nanmedian(r[max(0, i - w): i + w + 1])) else 0.5 for i in range(len(r))])
    y = np.concatenate([[t[0]], t[0] + np.cumsum(rs * ds)])
    e = t - y
    k = np.ones(2 * W + 1) / (2 * W + 1)
    e = np.convolve(np.pad(e, W, mode='edge'), k, mode='valid')
    return np.maximum.accumulate(y + e)

def main(folder):
    allsongs, out = songs(), {}
    os.makedirs(os.path.join(ROOT, 'audio', 'messiah'), exist_ok=True)
    for sid, spec in REC.items():
        s, fname = allsongs[sid], spec[0]
        times, cost, shift, dur = align(s, folder, spec)
        start = max(0.0, times[0] - 1.5)
        last = s['ev'][-1]
        end = min(dur, times[-1] + max(3.0, last[1] * 60 / s['bpm'] + 1.5))
        dst = os.path.join(ROOT, 'audio', 'messiah', sid + '.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', '%.3f' % start, '-to', '%.3f' % end, '-i', os.path.join(folder, fname),
                        '-af', 'afade=t=in:d=0.4,afade=t=out:st=%.3f:d=1.2' % max(0, end - start - 1.2), '-ac', '1', '-b:a', '64k', dst], check=True)
        t = [round(x - start, 3) for x in times]
        gaps = np.diff(times); sgaps = np.diff(s['rec']['ob'])
        ratio = np.median(gaps[sgaps > 0] / sgaps[sgaps > 0])
        out[sid] = {'src': 'audio/messiah/%s.mp3' % sid, 't': t}
        print('%-22s cost=%.3f recording %.1f-%.1f s of %.0f, %.2f s per score beat, %d tiles' % (sid, cost, start, end, dur, ratio, len(t)))
    with open(os.path.join(ROOT, 'js', 'recordings.js'), 'w', encoding='utf-8') as f:
        f.write('/* Generated by tools/recordings/align_recordings.py. Real recordings for Play mode: Handel, Messiah,\n'
                '   Ottery St Mary Choral Society, cond. Malcolm Matthews, March 2018 (archive.org "HandelsMessiah", CC0).\n'
                '   t = second in the recording at which each tile\'s note sounds. */\n')
        f.write('window.PIANO_RECORDINGS = ' + json.dumps(out, separators=(',', ':')) + ';\n')

if __name__ == '__main__':
    main(sys.argv[1])
