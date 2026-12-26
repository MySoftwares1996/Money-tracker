import fs from 'node:fs';
import { idLikeParty, shortId, isVpaParty } from '../../src/expenseSmart.js';
import { friendlyPayee } from '../../src/senderNameCore.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Review cards: an unnamed UPI code and the rounded swipe card');
  ck('a long UPI code is not a name', idLikeParty('129b25e73f4a46eaba94d506d@ybl') && idLikeParty('129b25e73f4a46eaba94d506d1'));
  ck('real names and normal UPI ids stay as they are', !idLikeParty('Zepto') && !idLikeParty('ravi.kumar@okaxis') && !idLikeParty('Sandula Venkatesham') && !idLikeParty('9876543210@ybl') && !idLikeParty('ACHAM VIKAS'));
  ck('shown short', shortId('129b25e73f4a46eaba94d506d@ybl') === '129b25…506d');
  ck('in lists it reads "UPI payee 129b25…506d"', friendlyPayee({ party: '129b25e73f4a46eaba94d506d@ybl' }) === 'UPI payee 129b25…506d' && friendlyPayee({ party: 'Zepto' }) === 'Zepto');
  ck('the code is still a UPI id, so a name you give it is remembered', isVpaParty('129b25e73f4a46eaba94d506d@ybl'));
  const card = src('src/QuickReviewCard.js');
  ck('the review card says "Unnamed UPI payee" with the short id', /Unnamed UPI payee/.test(card) && /shortId\(row\.party\)/.test(card));
  const sw = src('src/kit/SwipeRow.js');
  ck('a swipe card is clipped to its corners with no square fill behind it', /radius \? \{ borderRadius: radius \}/.test(sw) && /isGlassLook\(t\) \|\| radius \? 'transparent' : k\.group/.test(sw) && /radius=\{cardBox\(L\)\.borderRadius\}/.test(card));
  ck('its shadow is drawn outside the clip', /shadowOpacity: 0, elevation: 0/.test(card));
}
