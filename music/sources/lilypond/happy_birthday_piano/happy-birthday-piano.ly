\version "2.24.0"
\include "deutsch.ly"
\header {
  title = "Happy Birthday — Melody and 5 Variations"
  subtitle = "Melody · Bach · Mozart · Beethoven · Chopin · Schumann · Coda"
  composer = "Traditional"
  arranger = "arr. M. Männel; piano score of the trio version (cellist)"
  tagline = ##f
}
voiceconsts = {
  \key g \major
  \time 3/4
  \numericTimeSignature
  \compressEmptyMeasures
}
atem = \mark \markup \box \italic "a tempo"
espr = \markup \italic "espress."
lgmt = \mark \markup \box \italic "largamente"
pall = \mark \markup \box \italic "poco allargando"
rit  = \mark \markup \box \italic "rit."
introa = {           \tempo "1. Melody"                4=100 }
introb = { \bar "||" \tempo "2. \"J.S. Bach\""         4=145 \time 4/4 }
introc = { \bar "||" \tempo "3. \"W.A. Mozart\""       4=100 }
introd = { \bar "||" \tempo "4. \"L. van Beethoven\""  4=40 \key d \major }
introe = { \bar "||" \tempo "5. \"F. Chopin\""         4=90 \key g \minor \time 3/4 }
introf = { \bar "||" \tempo "6. \"R. Schumann\""       4=60 \key g \major }
introg = { \bar "||" \tempo "7. Coda"                  4=50 }
\include "v1.ily"
\include "v2.ily"
\include "v3.ily"
\score {
  \new PianoStaff <<
    \new Staff = "up" { \clef treble \va }
    \new Staff = "down" { \clef bass << \new Voice { \voiceOne \vb } \new Voice { \voiceTwo \vc } >> }
  >>
  \layout { }
  \midi { }
}
