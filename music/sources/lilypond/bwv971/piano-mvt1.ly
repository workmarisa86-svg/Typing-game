\version "2.25.12"

\include "defs.ily"
\include "outline.ily"
\include "piano.ily"

instrument = "Piano"

\include "header.ily"

\pageBreak \allowPageTurn

\score
{
  \new PianoStaff
  <<
    \new Staff=upper << \rightMvtI \outlineMvtI >>
    \new Staff=lower \leftMvtI
  >>
  \layout {}
  \midi {}
}
