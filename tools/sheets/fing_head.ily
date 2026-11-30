#(define fing-table (make-hash-table 8192))
#(define (has-fing? ev)
   (any (lambda (a) (or (and (ly:stream-event? a) (ly:in-event-class? a 'fingering-event))
                        (and (ly:music? a) (music-is-of-type? a 'fingering-event))))
        (ly:event-property ev 'articulations '())))
#(define (fing-engraver context)
   (let ((notes '()) (had #f))
     (make-engraver
       (listeners
         ((note-event engraver event) (set! notes (cons event notes)))
         ((fingering-event engraver event) (set! had #t)))
       ((process-music engraver)
         (let ((mom (ly:context-current-moment context)))
           (if (and (not had) (eqv? 0 (ly:moment-grace mom)))
               (for-each
                 (lambda (event)
                   (let* ((p (ly:event-property event 'pitch))
                          (q (* 4 (ly:moment-main mom)))
                          (key (format #f "~a:~a" (round (* 48 q)) (+ 60 (ly:pitch-semitones p))))
                          (f (hash-ref fing-table key #f)))
                     (if (and f (not (has-fing? event)))
                         (ly:event-set-property! event 'articulations
                           (cons (ly:make-stream-event (ly:make-event-class 'fingering-event)
                                   (list (cons 'digit f) (cons 'origin (ly:event-property event 'origin))))
                                 (ly:event-property event 'articulations '()))))))
                 notes))))
       ((stop-translation-timestep engraver) (set! notes '()) (set! had #f)))))
\layout { \context { \Voice \consists #fing-engraver } }
