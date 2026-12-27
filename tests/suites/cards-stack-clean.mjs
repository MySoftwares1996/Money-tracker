import { readFileSync } from 'node:fs';
import { WALLET, walletTops } from '../../src/cardsWalletCore.js';

export async function run({ ck, section }) {
  section('Cards: the same stack with clean strips');
  const src = readFileSync(new URL('../../src/CardsWallet.js', import.meta.url), 'utf8');
  ck('each strip is 58 tall, so the title row is never cut', WALLET.peek === 58 && walletTops(3, -1)[1] - walletTops(3, -1)[0] === 58);
  ck('the strip shows the last four digits beside the name', src.includes('{`•• ${lines.last4}`}'));
  ck('the long name shrinks a little before it is cut', /adjustsFontSizeToFit minimumFontScale=\{0\.78\}[^>]*>\{lines\.title\}/.test(src));
  ck('CREDIT / DEBIT sits beside the chip, not half-hidden under the title', src.indexOf('{lines.kind.toUpperCase()}') > src.indexOf('backgroundColor: CARD_FACE.chip'));
  ck('no big circle drawing an arc on every strip', !src.includes('borderRadius: 85'));
  ck('a soft shadow keeps the layers apart', src.includes('top: 0, height: FACE_SHADOW'));
  ck('nothing is painted outside a face view (Android left copies of cards while the stack moved)', !/top: -\d+, height: \d+/.test(src) && src.includes('top: -FACE_SHADOW, height: WALLET.faceH + FACE_SHADOW, paddingTop: FACE_SHADOW'));
}
