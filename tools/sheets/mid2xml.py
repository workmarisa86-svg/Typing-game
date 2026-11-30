import sys
from music21 import converter, stream
src, out = sys.argv[1], sys.argv[2]
s = converter.parse(src, quantizePost=True, quarterLengthDivisors=(4, 3))
parts = [p for p in s.parts if p.flatten().notes]
sc = stream.Score(); [sc.insert(0, p) for p in parts[:2]]
sc.write('musicxml', out)
print(len(parts), [len(p.flatten().notes) for p in parts])
