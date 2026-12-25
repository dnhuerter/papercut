// Guesses from the words alone. A host greets, introduces and reports about others; someone in a
// recording talks about themselves, the way people talk. German and English. Often wrong, so only a hint.

type Clue = [points: number, words: RegExp];

const HOST: Clue[] = [
  [3, /\b(willkommen (zu|bei|zurück)|welcome (to|back)|(neuen?|dieser|nächsten|letzten) (folge|episode)|(this|next|last) episode)\b/i],
  [3, /\b(danke fürs (zu)?hören|bis zum nächsten mal|thanks for listening|thank you for listening|mehr dazu)\b/i],
  [2, /\b(heute|diesmal|jetzt) (geht|dreht) (es|sich)\b|\b(today|this time),? (we|it's|I)\b|^today: /i],
  [2, /\b(podcast|ihr hört|you're listening|unser(e|er|em|en)? (sendung|show|host)|nach der (werbung|pause)|after the break)\b/i],
  [2, /\b(erzählt|erklärt|sagt|meint|berichtet|erinnert sich|findet|glaubt|says|explains|recalls|remembers|tells (me|us)|told (me|us))\b/i],
  [2, /^(das|hier|dies) (ist|war|sind|waren) \p{Lu}\p{L}+ \p{Lu}|^(that|this) (is|was) \p{Lu}\p{L}+ \p{Lu}/iu],
  [1, /(^|[.!?] )(er|sie|he|she|they|sein|seine|ihre|his|her) /i],
  [1, /\p{Lu}\p{L}+ (hat|ist|war|hatte|wurde|has|is|was|had|started) /u],
  [1, /\b(ihr|euch|euer|eure)\b/],
  [1, /:$/],
];

const QUOTE: Clue[] = [
  [3, /\b(ähm?|öhm?|hm+|uhm?|um|er+m)\b/i],
  [2, /\b(weißt du|sag ich mal|keine ahnung|na ?ja|sozusagen|quasi|irgendwie|you know|i mean|kind of|sort of)\b/i],
  [1, /\b(halt|eben|einfach|total|krass|gell|like|just|actually|basically|really)\b/i],
  [1, /^(ja|nein|nee|also|genau|klar|yes|yeah|no|well|honestly|so)\b[,.!?…]/i],
  [2, /, (ne|nicht|oder|weißte|right|you know)\?$/i],
  [1, /\b(hab|gibt's|geht's|war's|ist's|so'n|nix|gonna|wanna)\b/i],
  [1, /\b(ich|mir|mich|mein|meine|meinem|meiner|I|my|me|I'm|I've)\b/],
  [1, /\b(wir haben|wir waren|wir sind|bei uns|we had|we were|for us)\b/i],
  [1, /\b(ich|I)\b.*\b(ich|I)\b/],
];

const points = (text: string, clues: Clue[]) => clues.reduce((sum, [n, words]) => sum + (words.test(text) ? n : 0), 0);

/** Above 0 it sounds like the host, below 0 like someone in a recording. */
export const styleScore = (text: string) => points(text, HOST) - points(text, QUOTE);
