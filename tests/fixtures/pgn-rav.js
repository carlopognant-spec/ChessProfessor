export const nestedPgn = `[Event "RAV integrity"]
[White "Main"]
[Black "Line"]
[Result "1-0"]

{Initial comment} 1. e4! $1 {main e4 [%clk 0:10:00]} ({Queen pawn} 1. d4 d5 (1... Nf6!? $5 {Indian} 2. c4) 2. c4) (1. c4 e5) e5 2. Nf3 (2. Bc4 Bc5 (2... Nf6)) Nc6 3. Bb5 a6 1-0`

export const pgnCases = [
  ['mainline', '1. e4 e5 2. Nf3 Nc6 *'],
  ['simple variation', '1. e4 (1. d4 d5) e5 *'],
  ['siblings', '1. e4 (1. d4 d5) (1. c4 e5) e5 *'],
  ['nested annotations', nestedPgn],
  ['semicolon and final comments', '1. e4 ;first comment\ne5 {before result} * {after result}'],
  ['BOM and EOF comment whitespace', '\uFEFF 1. e4 ;payload  '],
  ['FEN black to move', '[SetUp "1"]\n[FEN "7k/8/8/8/8/8/8/K7 b - - 0 40"]\n[Result "*"]\n\n40... Kh7 (40... Kg8 41. Ka2) 41. Ka2 *'],
]

// Compare chess positions, branch order and annotations, not PGN spacing.
export function documentStructure(document) {
  return { headers: document.headers, result: document.result, baseFen: document.baseFen, root: document.root }
}
