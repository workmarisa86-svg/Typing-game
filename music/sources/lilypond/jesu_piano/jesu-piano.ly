\version "2.24.0"
\include "deutsch.ly"
\header {
  title = "Jesu, Joy of Man's Desiring"
  subtitle = "Jesus bleibet meine Freude, BWV 147 No. 10"
  composer = "Johann Sebastian Bach (1685-1750)"
  arranger = "piano score of the four-part arrangement by Maximilian Olschewski (cellist)"
  tagline = ##f
}
voiceconsts = {
  \key g \major
  \time 3/4
  \set Timing.beamExceptions = #'()
  \set Timing.baseMoment = #(ly:make-moment 1 4)
  \set Timing.beatStructure = #'(1 1 1)
}
rit = \mark \markup \box "rit."
\include "v1.ily"
\include "v2.ily"
\include "v3.ily"
\include "v4.ily"
\score {
  \new PianoStaff <<
    \new Staff = "up" { \clef treble \tempo "Andante" 4 = 70 << \new Voice { \voiceOne \va } \new Voice { \voiceTwo \vc } >> }
    \new Staff = "down" { \clef bass << \new Voice { \voiceOne \transpose c c, \vb } \new Voice { \voiceTwo \vd } >> }
  >>
  \layout { }
  \midi { }
}
