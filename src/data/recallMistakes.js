// Mistakes an opponent can really make: they look natural, and one move punishes them.
// Each answer was checked with Stockfish: every other move is clearly weaker.
const mistake = (courseId, setup, error, answer, usual, why) =>
  ({ id: `${courseId}|${setup} ${error}`, courseId, family: courseId.split(':')[0], setup: setup.split(' '), error, answer: answer.split(' '), usual, why })

export const RECALL_MISTAKES = [
  mistake('caro:von-hennig', 'e4 c6 d4 d5 Nc3 dxe4 Bc4 Nf6 f3 exf3', 'Qxf3', 'Qxd4', 'Nxf3', 'La donna in d1 difendeva d4: appena si sposta, il pedone è tuo.'),
  mistake('caro:fantasy', 'e4 c6 d4 d5 f3 dxe4 fxe4 e5', 'c3', 'Qh4+ g3 Qxe4+', 'Nf3', 'Con f3 il Bianco ha scoperto il suo re. Dopo g3 la donna prende in e4 con scacco e attacca anche la torre in h1.'),
  mistake('caro:fantasy', 'e4 c6 d4 d5 f3 dxe4 fxe4 e5', 'dxe5', 'Qh4+ g3 Qxe4+', 'Nf3', 'Prendere in e5 dimentica lo scacco in h4. Dopo g3 cadono il pedone in e4 e, sulla stessa diagonale, la torre in h1.'),
  mistake('caro:van-der-wiel', 'e4 c6 d4 d5 e5 Bf5 Nc3 e6 g4 Bg6', 'f4', 'Qh4+ Ke2 Qxg4+', 'Nge2', 'Troppe spinte di pedone: lo scacco porta il re bianco al centro e il pedone in g4 cade.'),
  mistake('caro:advance-bayonet', 'e4 c6 d4 d5 e5 Bf5 g4 Bd7 Nc3 e6 Be3 h5 a3 c5', 'Nge2', 'hxg4', 'dxc5', 'Il cavallo in e2 chiude la strada alla donna, che difendeva g4. Vinci il pedone e apri la torre.'),
  mistake('caro:von-hennig', 'e4 c6 d4 d5 Nc3 dxe4 Bc4 Nf6 f3 exf3 Nxf3 Bf5 O-O e6', 'Nh4', 'Bxc2 Qxc2 Qxd4+', 'Ng5', 'Il cavallo ha lasciato d4. Se la donna prende in c2, lo scacco in d4 attacca insieme il re, il cavallo in h4 e l’alfiere in c4.'),
  mistake('caro:accelerated-panov', 'e4 c6 c4 d5 exd5 cxd5', 'Nc3', 'd4', 'cxd5', 'Il pedone avanza attaccando il cavallo: guadagni un tempo e molto spazio al centro.'),

  mistake('kings-indian:smyslov', 'd4 Nf6 c4 g6 Nc3 Bg7 Nf3 d6 Bg5 h6', 'Qa4+', 'Bd7 Bxf6 Bxa4', 'Bh4', 'Pari lo scacco attaccando la donna, mentre l’alfiere in g5 è già in presa: il Bianco non può salvare tutti e due.'),
  mistake('kings-indian:smyslov', 'd4 Nf6 c4 g6 Nc3 Bg7 Nf3 d6 Bg5 h6 Bh4 g5', 'Nxg5', 'hxg5', 'Bg3', 'Il Bianco dà un cavallo per due pedoni, ma non ha abbastanza pezzi per attaccare. Prendi e sviluppati con calma.'),
  mistake('kings-indian:hungarian', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nge2 O-O Ng3 e5', 'f3', 'exd4', 'd5', 'Il cavallo in g3 non difende più d4. Se la donna riprende, il tuo cavallo si sposta e scopre l’alfiere in g7 contro di lei.'),
  mistake('kings-indian:gligoric', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 Be3 Ng4', 'Rc1', 'Nxe3', 'Bg5', 'L’alfiere in e3 era attaccato. Lo cambi, rovini i pedoni bianchi e il tuo alfiere in g7 resta senza rivale.'),
  mistake('kings-indian', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6', 'h3', 'exd4 Nxd4 Nxe4', 'd5', 'Il Bianco doveva chiudere il centro. Se ora prende in e4, tu prendi in d4: hai vinto un pedone.'),
  mistake('kings-indian:four-pawns', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4 O-O Nf3 c5 dxc5 Qa5', 'cxd6', 'Nxe4', 'Bd3', 'Il cavallo in c3 è inchiodato dalla donna, quindi non difende e4. Adesso lo attacca anche l’alfiere in g7.'),

  mistake('english', 'c4 e5 Nc3 Nf6 g3 d5 cxd5', 'Bb4', 'Qa4+ c6 Qxb4', 'Nxd5', 'Scacco al re e attacco all’alfiere in b4, che nessuno difende.'),
  mistake('english:bremen-smyslov', 'c4 e5 Nc3 Nf6 g3 Bb4 Bg2', 'd6', 'Qa4+ Nc6 Bxc6+ bxc6 Qxb4', 'O-O', 'Il cavallo para lo scacco e difende l’alfiere: toglilo di mezzo con un altro scacco, poi prendi in b4.'),
  mistake('english:anglo-indian', 'c4 Nf6 Nc3 e6 e4', 'Bc5', 'e5', 'd5', 'Il cavallo in f6 non ha case buone e deve tornare in g8: hai tutto il centro.'),
  mistake('english:hedgehog', 'c4 c5 Nf3 Nf6 g3 b6 Bg2', 'g6', 'Ne5', 'Bb7', 'Il cavallo si sposta e scopre l’alfiere in g2, che attacca la torre in a8.'),
  mistake('english:rubinstein', 'c4 c5 Nf3 Nf6 Nc3 d5 cxd5', 'Bf5', 'e4', 'Nxd5', 'Attacchi l’alfiere e tieni il pedone in più. Se il Nero cambia tutto in e4, lo scacco in a4 recupera il pezzo.'),
  mistake('english:four-knights-g3', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4 Bg2', 'd5', 'cxd5 Nxd5 Nxe5', 'O-O', 'Il cavallo prende in e5 e scopre l’alfiere in g2 contro d5: il Nero non riesce a difendere tutto.'),
  mistake('english:b6', 'c4 b6 Nc3 Bb7 e4 e6 Nf3', 'e5', 'Nxe5', 'Bb4', 'Il pedone in e5 non è difeso da nessuno: lo prendi e il cavallo sta bene al centro.'),
  mistake('english:rubinstein', 'c4 c5 Nf3 Nf6 Nc3 d5 cxd5 Nxd5 g3 Nc6 Bg2', 'e5', 'Nxe5', 'Nc7', 'Se il Nero riprende in e5, il cavallo in d5 resta attaccato due volte: recuperi il pezzo con un pedone in più.'),
  mistake('english:kramnik-shirov', 'c4 e5 Nc3 Bb4 Nd5 Be7 d4 d6 e4 Nf6 Nxe7', 'Bg4', 'f3', 'Qxe7', 'Il Nero doveva riprendere in e7. Attacchi l’alfiere in g4: lui può riprendere un pezzo solo, non salvarli tutti e due.'),
]
export const mistakesOf = family => RECALL_MISTAKES.filter(row => row.family === family)
