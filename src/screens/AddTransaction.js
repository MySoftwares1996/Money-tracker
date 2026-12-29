import { isBillPayment } from '../cardAccountCore';
import { editPicked, usePhotoEditEnabled } from '../photoEdit';
import { partyPrefill } from '../senderNameCore';
import { learnAccount } from '../smsAccount';
import { rememberSourceAccount } from '../statementReconcile';
import { quiet } from '../errorLog';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, KeyboardAvoidingView, ScrollView, ActivityIndicator, AppState, Linking } from 'react-native';
import { GlassSwitch as Switch, isGlassLook } from '../glass';
import { alertTr } from '../alertTr';
import KeyboardScroll from '../KeyboardScroll';
import * as ImagePicker from 'expo-image-picker';
import NativeTools from '../../modules/native-tools';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Small, Btn, Row, Field, Segmented, OptionPicker, Sheet, P, Backdrop, glassBox, Chips, Screen, DateTimeField } from '../ui';
import { IosSegmented, IosButton, IosGroup, IosRow } from '../iosKit';
import { IosPickRow, InlineInput, MiniTile, BlueRow, SplitHow } from '../addTxnIosParts';
import { defaultAccountId } from '../defaultAccount';
import { findPayeeUpi, rememberPayeeUpi, planTxnUpi, PAID_BY_UPI } from '../txnUpiCore';
import PayUpiSheet from '../PayUpiSheet';
import RepayMatch from '../RepayMatchSheet';
import RefundPick from '../RefundPick';
import LoanPick from '../LoanPick';
import { Chip, ChipRow } from '../kit/Chip';
import { usualEntries } from '../usualEntries';
import CategoryPathSheet, { pathText } from '../CategoryPathSheet';
import { dayKeyOf } from '../screenTimeCore';
import { adoptEntry, rememberHandled } from '../repayMatch';
import { saveLoan, loanFromEntry, entryLoanDir } from '../loanActions';
import { deleteFile } from '../attachments';
import { SOURCES, isRetired } from '../optionSources';
import { useTheme, blend, BRAND, keyboardLook } from '../theme';
import { useStore, uid, monthKey, inr } from '../store';
import { parseAmountInput, splitBudget, mainPcts, isSavingsMain } from '../expenseInsights';
import { deleteExpenseTxns, restoreExpenseTxns, smsKey } from '../sms';
import { setPendingUndo } from '../undoStore';
import { findMatchingEntry } from '../expenseCheck';
import { splitGroup, partsFromGroup, splitRemaining, splitProblem, buildSplitRows, spreadParts, firstOfNextMonth, nearMonthEnd } from '../expenseSplit';
import { parsePeople, buildShared, shareProblem, splitShares } from '../billSplit';
import { cleanGroups } from '../expensesStageBCore';
import { payeeRulesOf, suggestForPayee, parseQuickEntry, findRefundTarget, asRefundOf, syncRefundCategories } from '../expenseSmart';
import { ocrRows, parseReceipt, receiptToParts } from '../receiptScan';
import { checkDailyLimit, checkBudgets } from '../ExpenseExtras';
import { limitLeftFor } from '../expenseMore';
import { parseAmountExpr, isAmountSum, findDuplicate, unusualAmount, rememberAccount, ruleFor, parsePaymentShot } from '../expensePlus';
import { tr, trf } from '../i18n';
import { SuccessOverlay, useKitPlan } from '../kit';
import { SqueezeBox, AmountTick } from '../ExpensesMotion';
import { SAVED_MS } from '../expensesMotionCore';
import { isLinked, LINK_TOOL } from '../links';
import { savingsCategorySource, isSavingsCategory, investTarget, investmentDraftFrom } from '../savingsCategories';
import { incomeWithLoan, spendWithLoan, loanDirFor, loanDraftFrom } from '../loanCategories';
import { panel } from '../panelStyle';
import { UiGlyph } from '../uiIcons';

/** An entry kept by another tool (src/links.js): shown, and changed in that tool, so the two never disagree. */
function LinkedEntry({ navigation, x }) {
  const t = useTheme();
  const { data } = useStore();
  const tool = LINK_TOOL[x.link.src];
  const nameOf = (id) => (data.expenses.accounts || []).find((a) => a.id === id)?.name;
  const from = nameOf(x.account); const to = nameOf(x.toAccount);
  return (
    <Screen>
      <View>
        <View style={{ ...glassBox(t, { radius: 20 }), padding: 16 }}>
          <Text style={{ color: t.text, fontSize: t.fs(18), fontWeight: '800' }}>{x.party}</Text>
          <Text style={{ color: t.text, fontSize: t.fs(26), fontWeight: '800', marginTop: 6 }}>{inr(Math.abs(Number(x.amount) || 0))}</Text>
          <Small style={{ marginTop: 4 }}>{new Date(x.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</Small>
          {!!from && <Small style={{ marginTop: 6 }}>{trf('Out of {account}', { account: from })}</Small>}
          {!!to && <Small style={{ marginTop: 6 }}>{trf('Into {account}', { account: to })}</Small>}
          <Small style={{ marginTop: 6 }}>{x.type === 'spend' ? (isSavingsMain(x.main) ? trf('Filed under Savings: {category}.', { category: tr(x.category || 'Investment') }) : trf('Counted as spending in {category}.', { category: tr(x.category || 'Bills') })) : tr('Not counted as spending or income: it is money moving between your accounts and the tool.')}</Small>
        </View>
        <P style={{ marginTop: 14 }}>{trf('This entry is kept by {tool}. Change or delete it there, and it changes here too.', { tool: tr(tool.name) })}</P>
        <Btn title={trf('Open {tool}', { tool: tr(tool.name) })} onPress={() => navigation.navigate('Expenses', { openTool: tool.route, at: Date.now() })} style={{ marginTop: 6 }} />
      </View>
    </Screen>
  );
}

export default function AddTransaction({ navigation, route }) {
  const edit = route.params?.edit;
  if (isLinked(edit)) return <LinkedEntry navigation={navigation} x={edit} />;
  return <AddTransactionForm navigation={navigation} route={route} />;
}

function AddTransactionForm({ navigation, route }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data, update } = useStore();
  const photoEdit = usePhotoEditEnabled();
  const ex = data.expenses;
  const edit = route.params?.edit;
  const prefill = route.params?.prefill;
  const seed = edit || prefill || {};
  // Editing one part of a split payment opens the whole payment: its total and all its parts.
  const group = edit?.splitId ? splitGroup(data.expenses.txns || [], edit) : (edit ? [edit] : []);

  const TYPES = [
    { key: 'spend', label: 'Spend' }, 
    { key: 'income', label: 'Income' }, 
    { key: 'transfer', label: 'Transfer' },
    { key: 'billpay', label: 'Bill payment' }
  ];

  const [type, setType] = useState(seed.type || 'spend');
  // A refund is saved as a negative spend in the refunded payment's category; it is edited as a positive amount.
  const isRefundRow = !!seed.refundOf;
  const [amount, setAmount] = useState(seed.shared && seed.shared.paidBy !== 'me' && seed.shared.total ? String(seed.shared.total) : isRefundRow ? String(Math.abs(Number(seed.amount) || 0)) : edit?.splitId ? String(Math.round(group.reduce((sum, g) => sum + (Number(g.amount) || 0), 0) * 100) / 100) : seed.amount ? String(seed.amount) : '');
  const [at, setAt] = useState(seed.at || new Date().toISOString());
  // Counted in the next month (paid at a month's end for the next one): the date is the 1st of next month, paidAt the real day.
  const [paidAt, setPaidAt] = useState(seed.paidAt || null);
  const [spreadN, setSpreadN] = useState('');
  const [party, setParty] = useState(partyPrefill(seed));
  // No default values: nothing is chosen until you choose it.
  // Payment mode is no longer asked; one read from a bank message (or set before) is kept.
  const mode = seed.mode || null;
  const [account, setAccount] = useState(seed.account || (edit || seed.accountHint ? null : defaultAccountId(ex)));
  const [toAccount, setToAccount] = useState(seed.toAccount || null);
  // A bill payment is a transfer to a card (or a bill account): saved as a transfer, marked billPay, and worded as a bill payment.
  const [billPay, setBillPay] = useState(isBillPayment({ ...seed, type: seed.type === 'transfer' || seed.cardPay ? 'transfer' : seed.type }, ex.accounts));
  const typeKey = type === 'transfer' && billPay ? 'billpay' : type;
  const catKey = type === 'income' ? 'incomeCategories' : 'spendCategories';
  const pickType = (key) => {
    if (key === typeKey) return;
    setBillPay(key === 'billpay'); setType(key === 'billpay' ? 'transfer' : key); setCategory(null);
  };
  const [isExpense, setIsExpense] = useState(seed.isExpense !== false);
  const [main, setMain] = useState(seed.main || null);
  const [category, setCategory] = useState(seed.category && seed.category !== 'Unknown' ? seed.category : null);
  const [sub, setSub] = useState(seed.sub || null);
  const [superSub, setSuperSub] = useState(seed.superSub || null);
  const [more, setMore] = useState(false);       // a new entry shows the amount and the category; the rest opens with "More"
  const [pathOpen, setPathOpen] = useState(false);       // the one-field category path (src/CategoryPathSheet.js)   // the fourth level, under the sub-category
  const [tags, setTags] = useState(seed.tags || []);
  const [refundPick, setRefundPick] = useState(null);   // the payment a credit marked Refund was chosen to give back
  const [note, setNote] = useState(seed.note || '');         // the Notes box under Details
  const [repeats, setRepeats] = useState(seed.repeats || false);
  // One payment shared between categories: a part per category, each with its own amount.
  const emptyPart = () => ({ key: uid(), main: null, category: null, sub: null, tags: [], amount: '' });
  const [loanTarget, setLoanTarget] = useState(null);      // a new entry that settles a loan, or starts one (src/LoanPick.js)
  const splitAsked = !!route.params?.split && seed.type === 'spend' && !edit?.splitId && !seed.refundOf;   // the list's "Split" swipe: open with the split started
  const [splitOn, setSplitOn] = useState(!!edit?.splitId || splitAsked);
  const [parts, setParts] = useState(() => (edit?.splitId ? partsFromGroup(group)
    : splitAsked ? [{ ...emptyPart(), main: seed.main || null, category: seed.category || null, sub: seed.sub || null, superSub: seed.superSub || null, tags: seed.tags || [] }, emptyPart()]
    : [emptyPart(), emptyPart()]));
  const setPart = (i, patch) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const splitting = type === 'spend' && splitOn;
  // Sharing the bill with people (billSplit.js): names typed with commas, and who paid. Editing shows the whole bill.
  const [peopleText, setPeopleText] = useState((seed.shared?.with || []).join(', '));
  const [paidBy, setPaidBy] = useState(seed.shared?.paidBy || 'me');
  const [groupId, setGroupId] = useState(seed.shared?.group || null);          // optional: the Split-with group this bill belongs to
  // How the bill is divided: equal, or the amounts / percentages / shares typed for each person (billSplit.js splitShares).
  const [splitMode, setSplitMode] = useState(seed.shared?.split?.mode || 'equal');
  const [splitVals, setSplitVals] = useState(seed.shared?.split?.values || {});
  const groupList = cleanGroups(data.expenses?.splitGroups);
  const people = parsePeople(peopleText);
  const payer = people.find((p) => p.toLowerCase() === String(paidBy).toLowerCase()) || 'me';
  const sharing = type === 'spend' && !splitting && people.length > 0 && !seed.refundOf;
  const splitSpec = { mode: splitMode, values: splitVals };
  const splitRes = splitShares(parseAmountExpr(amount) || 0, people, splitSpec);
  const setSplitVal = (who, v) => setSplitVals((m) => ({ ...m, [who]: v.replace(/[^0-9.]/g, '') }));
  const addPerson = (name) => { const n = parsePeople([...people, name]); if (n.length !== people.length) setPeopleText(n.join(', ')); };
  const left = splitRemaining(parseAmountExpr(amount) || 0, parts, parseAmountInput);
  // After "Save + another", the form is a new manual entry: it must not carry the pasted SMS again.
  const [seedUsed, setSeedUsed] = useState(false);
  // Payee memory: what was last chosen for each payee (expenseSmart.js).
  const rules = payeeRulesOf(ex.txns || []);   // shared and remembered until an entry changes (src/expenseSmart.js)
  const [remembered, setRemembered] = useState(false);
  const savedFavourites = ex.favourites || [];
  // One-tap chips: the ones you saved, then the spends you repeat most (src/usualEntries.js).
  const favourites = savedFavourites;
  const usual = React.useMemo(() => { const skip = savedFavourites.map((f) => f.label); const u = usualEntries(ex.txns, { count: 4, skip }); return u.length ? u : usualEntries(ex.txns, { count: 4, min: 1, skip }); }, [ex.txns, ex.favourites]); // eslint-disable-line react-hooks/exhaustive-deps
  const [quickOpen, setQuickOpen] = useState(false);
  // The compact Add screen keeps tags, expense, monthly, split with and favourite behind one More row (open at once when editing an entry that uses them).
  const [quickText, setQuickText] = useState('');
  const [busy, setBusy] = useState(null);       // 'scan' | 'listen' while working
  const fromSeedSms = seed.source === 'sms' && !seedUsed;
  const fromSeedStmt = seed.source === 'statement' && !seedUsed;     // a line added from a statement (src/statementReconcile.js)

  // Leaving with unsaved changes asks first (as in NoteEdit): the form as opened - or as reset by "Save + another" - is
  // kept to compare with, and saving or deleting leaves without asking.
  const formNow = JSON.stringify([type, amount, at, party, account, toAccount, isExpense, main, category, sub, superSub, tags, repeats, splitOn, parts, peopleText, paidBy, note, groupId, splitMode, splitVals]);
  const first = React.useRef(formNow);
  const done = React.useRef(false);
  const [resetAt, setResetAt] = useState(0);
  React.useEffect(() => { if (resetAt) first.current = formNow; }, [resetAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = formNow !== first.current;

  React.useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (!dirty || done.current) return;
    e.preventDefault();
    alertTr('Discard changes?', 'This entry has not been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
    ]);
  }), [navigation, dirty]);

  // Receipts are no longer added here; an entry's existing ones are kept with it as they were.
  // A split payment's receipts are on its first part; gathered from every part so none is lost whichever part was tapped.
  const attachments = edit?.splitId ? group.flatMap((g) => g.attachments || []) : (seed.attachments || []);
  // The date is the moment the entry is made (or, when editing, the date it already has).

  // Every list below comes from optionSources.js - the same lists the rest of
  // the app reads. This screen used to keep its own copies
  // (spendCategories / incomeCategories), so categories created here never
  // appeared anywhere else.
  const nameOf = (id) => ex.accounts.find((a) => a.id === id)?.name;
  // Spend and income each choose from their own category list.
  // Under main category Savings only savings and investment categories are offered (src/savingsCategories.js).
  const savingsMode = type === 'spend' && isSavingsMain(main);
  // "Loan" (income) and "Loan given" (spend) are always offered; picking one opens Loans (src/loanCategories.js).
  const categorySource = type === 'income' ? incomeWithLoan : savingsMode ? savingsCategorySource : spendWithLoan;

  // Savings: a category that is not a savings one is cleared, and an investment one (Stocks, Mutual Fund, SIP...) opens the
  // Investment tracker with what is typed so far; saving it there records the investment and this entry under Savings
  // (src/links.js). A new entry only: editing one never jumps away.
  const sentToInvest = React.useRef(false);
  React.useEffect(() => {
    if (!savingsMode || !category) return;
    if (!isSavingsCategory(category) && !savingsCategorySource.read(data).some((o) => o.value === category)) { setCategory(null); return; }
    if (edit || splitOn || sentToInvest.current || !investTarget(category)) return;
    sentToInvest.current = true; done.current = true;
    const amt = parseAmountExpr(amount);
    const draft = investmentDraftFrom({ amount: amt > 0 ? amt : '', at, account: account || defaultAccountId(ex), main, category, note, party }, data.investments?.assetTypes || []);
    navigation.replace('Investment', { fromExpense: draft, at: Date.now() });
  }, [savingsMode, category]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the main category or category changes

  // A loan: an income in "Loan" (borrowed) or a spend in "Loan given" (lent) opens Loans with what is typed so far; saving it there
  // records the loan and the money arriving in or leaving the account here (src/links.js). A new entry only.
  React.useEffect(() => {
    const dir = loanDirFor(type, category);
    if (!dir || edit || splitOn || sentToInvest.current) return;
    sentToInvest.current = true; done.current = true;
    const amt = parseAmountExpr(amount);
    navigation.replace('Loans', { fromExpense: loanDraftFrom({ dir, amount: amt > 0 ? amt : '', at, account: account || defaultAccountId(ex), party, note }), at: Date.now() });
  }, [type, category]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the type or category changes
  // The account last used for a category is chosen again when that category is picked (until you pick an account yourself).
  const accountTouched = React.useRef(!!seed.account);
  const pickAccount = (v) => { accountTouched.current = true; setAccount(v); };
  React.useEffect(() => {
    if (edit || type === 'transfer' || !category || accountTouched.current) return;
    const m = ex.categoryAccounts?.[category];
    if (m?.account && (ex.accounts || []).some((a) => a.id === m.account)) setAccount(m.account);
  }, [category, type]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the category or type changes
  const amountSize = t.fs(Math.max(20, 32 - Math.max(0, String(amount || '').length - 8) * 1.6));
  const tone = t.ios ? (type === 'spend' ? t.iosTok.red : type === 'income' ? t.iosTok.green : t.iosTok.blue) : type === 'spend' ? t.danger : type === 'income' ? t.ok : t.accent;
  // iOS: the quick-entry pills and the small round buttons are flat grey fills instead of glass.
  const pill = (radius) => (t.ios ? { backgroundColor: t.iosTok.fill, borderRadius: radius } : glassBox(t, { radius }));

  const amountRef = React.useRef(null);

  // ---- Pay with UPI: open the phone's UPI apps with the payee, amount and note filled in; the entry is saved only after "Did the payment go through?" ----
  const [upiSheet, setUpiSheet] = useState(null);       // { id } while the payee's UPI id is being asked
  const upiWait = useRef(null);                          // { amount, party } while a payment is out with a UPI app
  const askedUpi = useRef(false);
  const handleSaveRef = useRef(null);
  const kitPlan = useKitPlan();
  const [saved, setSaved] = useState(null);        // { caption, back }: the green check shown for a moment after a save (iOS look, never with reduce motion)
  const startUpiPay = (typedUpi, nameOverride) => {
    const amt = parseAmountExpr(amount);
    const who = (nameOverride || party || '').trim();
    const upi = typedUpi || findPayeeUpi(data, who);
    const plan = planTxnUpi({ type, amount: amt, name: who, upi, note: note || category || '' });
    if (plan.error) {
      if (plan.code === 'no-upi' || plan.code === 'name') return setUpiSheet({ id: typedUpi || '' });     // ask who gets the money (id, phone, contact or QR)
      return alertTr('Enter an amount first');
    }
    if (typedUpi) update((db) => rememberPayeeUpi(db, who, typedUpi));
    setUpiSheet(null);
    upiWait.current = { amount: amt, party: who };
    askedUpi.current = false;
    Linking.openURL(plan.link).catch((e) => { quiet('AddTransaction')(e); upiWait.current = null; alertTr('No UPI app opened', 'This phone has no UPI app, or it could not be opened. You can still Save the entry.'); });
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !upiWait.current || askedUpi.current) return;
      askedUpi.current = true;
      const w = upiWait.current;
      alertTr('Did the payment go through?', `${inr(w.amount)} · ${w.party}`, [
        { text: 'Yes, it went through', onPress: () => { upiWait.current = null; handleSaveRef.current(false, false, null, true, true); } },
        { text: 'No, not paid', style: 'cancel', onPress: () => { upiWait.current = null; } },
        { text: 'Ask me later', onPress: () => { askedUpi.current = false; } },
      ]);
    });
    return () => sub.remove();
  }, []);

  const handleSave = (addAnother = false, confirmed = false, refundTarget = null, sure = false, upiPaid = false) => {
    const amt = parseAmountExpr(amount);   // "1,250" was rejected by Number()
    if (!amt || amt <= 0) return alertTr('Enter an amount first');
    // A money-back credit: offered to be taken off the payment it refunds instead of counting as income.
    if (type === 'income' && category === 'Refund' && !isRefundRow && !confirmed && !refundPick) {
      const target = findRefundTarget((ex.txns || []).filter((x) => !group.some((g) => g.id === x.id)), { type, amount: amt, at, party });
      if (target) {
        const when = new Date(target.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        return alertTr('Refund of a payment?', trf('{party} · {amount} on {when} ({category}). Take this {refund} off that payment\'s category instead of counting it as income?', { party: target.party, amount: inr(target.amount), when, category: tr(target.category || 'no category'), refund: inr(amt) }), [
          { text: 'Keep as income', onPress: () => handleSave(addAnother, true, null, false, upiPaid) },
          { text: 'Take it off', onPress: () => handleSave(addAnother, true, target, false, upiPaid) },
        ]);
      }
    }
    // Spend/Income no longer ask which account - default to the first one
    // automatically. Transfer still genuinely needs both ends chosen.
    // A message that names a bank but matched none of the person's accounts is never saved to the first account (Cash) by itself: it asks.
    if (type !== 'transfer' && !account && fromSeedSms && seed.accountHint) return alertTr('Choose an account', trf('The message is from {bank}. Choose which of your accounts it is.', { bank: seed.accountHint }));
    const effectiveAccount = type === 'transfer' ? account : (account || defaultAccountId(ex));
    if (type === 'transfer' && !account) return alertTr('Choose an account', 'Pick which account this was paid from or into.');
    if (type === 'transfer' && !toAccount) return alertTr('Choose the account it went to');
    if (type === 'transfer' && account === toAccount) return alertTr('Pick two different accounts');
    // Before saving: the same entry already saved a moment ago, or an amount far above what this category usually costs.
    if (!sure) {
      const dup = !edit && findDuplicate(ex.txns || [], { type, amount: amt, party, at });
      const odd = type === 'spend' && !splitting && (!edit || Number(edit.amount) !== amt) && unusualAmount(ex.txns || [], { category, amount: amt });
      if (dup || odd) {
        const msg = dup
          ? trf('{party} · {amount} was saved at {time}. Save it again?', { party: dup.party || tr('An entry'), amount: inr(dup.amount), time: new Date(dup.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })
          : odd.usual > 0 && category ? trf('{amount} is about {times}× what {category} usually costs you ({usual}). Is the amount right?', { amount: inr(amt), times: odd.times, category, usual: inr(odd.usual) }) : trf('{amount} is a large amount. Is it right?', { amount: inr(amt) });
        return alertTr(dup ? 'Already saved?' : 'Check the amount', msg, [
          { text: 'Go back', style: 'cancel' },
          { text: 'Save anyway', onPress: () => handleSave(addAnother, confirmed, refundTarget, true, upiPaid) },
        ]);
      }
    }

    // The row is rebuilt from the form, so what only the pasted bank message knows has to be carried across by hand:
    // the message text, the card digits, and the fingerprint of the original message (so pasting it again is recognised).
    const fromSms = fromSeedSms ? {
      raw: seed.raw, accountLast4: seed.accountLast4, sender: seed.sender,
      smsKey: seed.smsKey || (edit ? smsKey(edit) : undefined),
      ...(seed.smsKeys && seed.smsKeys.length ? { smsKeys: seed.smsKeys } : {}),
    } : fromSeedStmt ? {
      // A statement line keeps its UTR and PhonePe id (the next reconcile is then a sure match) and the card / account it was paid by.
      raw: seed.raw, accountLast4: seed.accountLast4, sender: seed.sender, utr: seed.utr, stmtTxnId: seed.stmtTxnId, via: seed.via,
    } : {};
    if (sharing) {
      const shareErr = shareProblem(amt, people, payer, splitSpec);
      if (shareErr) return alertTr('Split with people', shareErr);
    }
    if (splitting) {
      const problem = splitProblem(amt, parts, parseAmountInput);
      if (problem) return alertTr('Split does not add up', problem);
    }
    const newId = edit && !addAnother ? edit.id : uid();
    // An edited entry keeps its receipts; a new copy made from it ("add another") does not share them.
    const keptAttachments = !seedUsed && !(edit && addAnother) ? attachments : [];         // "save and add another" must not reuse the id of the one being edited

    // needsReview: false: a bank message waiting for review is saved as a normal entry.
    const row = type === 'transfer'
      ? {
        ...fromSms, id: newId, type: 'transfer', amount: amt, at,
        account, toAccount, mode, note, ...(billPay || isBillPayment({ type: 'transfer', toAccount }, ex.accounts) ? { billPay: true } : {}),
        party: `${nameOf(account)} → ${nameOf(toAccount)}`,
        isExpense: false, category: 'Transfer', sub: null, tags, attachments: keptAttachments, source: seedUsed ? 'manual' : (seed.source || 'manual'), needsReview: false
      }
      : {
        ...fromSms, id: newId, type, amount: amt, at, party: party.trim() || 'Unknown', mode: upiPaid ? 'UPI' : mode, account: effectiveAccount,
        isExpense: type === 'spend' ? isExpense : false,
        // Main category, sub-category, tags and "Monthly" are asked for spends only; picked before switching to
        // Income they used to be saved on the income entry too.
        ...(type === 'spend' ? { main, sub, superSub: superSub || null, tags, repeats } : { main: null, sub: null, superSub: null, tags: [], repeats: false }),
        category: category || null, note: upiPaid ? [note, PAID_BY_UPI].filter(Boolean).join(' · ') : note, attachments: keptAttachments,
        source: seedUsed ? 'manual' : (seed.source || 'manual'), needsReview: false
      };

    // Shared with people: only the optional `shared` field is added (a paid-by-someone-else bill counts just your share).
    if (sharing) { const b = buildShared(amt, people, payer, splitSpec); row.amount = b.amount; row.shared = groupId && groupList.some((g) => g.id === groupId) ? { ...b.shared, group: groupId } : b.shared; }

    // A refund (linked now, or edited) stays a negative spend in its payment's category.
    const chosenRefund = refundTarget || (type === 'income' && category === 'Refund' && !isRefundRow ? refundPick : null);
    if (chosenRefund) Object.assign(row, asRefundOf(row, chosenRefund));
    else if (isRefundRow && type === 'spend') Object.assign(row, { amount: -Math.abs(row.amount), refundOf: seed.refundOf });

    // A new entry - or a bank SMS being saved - that matches a payment already saved (same amount within 3 days) is
    // asked about first: the same payment typed in and then saved again from its SMS was counted twice in Spent.
    const isNew = !edit || addAnother || edit.needsReview;
    const match = isNew && type !== 'transfer' && !row.refundOf ? findMatchingEntry((ex.txns || []).filter((x) => !group.some((g) => g.id === x.id)), row, { excludeId: edit?.id }) : null;
    if (match && !confirmed) {
      const when = new Date(match.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      return alertTr('Already saved?', trf(type === 'income' ? '{party} · {amount} on {when} looks like the same money in. Saving this too counts it twice.' : '{party} · {amount} on {when} looks like the same payment. Saving this too counts it twice.', { party: match.party || tr('An entry'), amount: inr(match.splitId ? match.splitTotal : match.amount), when: match.splitId ? `${when} (${tr('a split payment')})` : when }), [
        { text: 'Don\'t save', style: 'cancel', onPress: () => { if (edit?.needsReview) alertTr('Tip', 'Delete this bank message from the review list if it is the same payment.'); } },
        { text: 'Save anyway', onPress: () => handleSave(addAnother, true, null, false, upiPaid) },
      ]);
    }

    if (paidAt && type !== 'transfer') row.paidAt = paidAt; else delete row.paidAt;
    // A split is saved as one entry per part (see expenseSplit.js); otherwise the one row.
    const rows = splitting
      ? buildSplitRows({ ...row, main: null, category: null, sub: null, superSub: null }, parts, { total: amt, parse: parseAmountInput, firstId: newId })
      : [row];
    const replacing = edit && !addAnother ? new Set(group.map((g) => g.id)) : null;
    // A new income or spend marked as a loan: it becomes the payment on that loan (or a new loan); the account moves exactly as before.
    const withLoan = (nd) => {
      if (!loanTarget || !isNew || splitting || sharing || (type !== 'income' && type !== 'spend') || rows.length !== 1) return nd;
      if (loanTarget.kind !== 'newloan') return adoptEntry(nd, row.id, loanTarget).db;
      // The bank message it came from is remembered as handled, so the next read does not bring it back to review.
      const without = rememberHandled({ ...nd, expenses: { ...nd.expenses, txns: nd.expenses.txns.filter((x) => x.id !== row.id) } }, row);
      const made = saveLoan(without, { dir: type === 'income' ? 'borrowed' : 'lent', person: row.party, principal: row.amount, rate: '0', unit: 'month', type: 'simple', start: dayKeyOf(new Date(row.at)), due: '', account: row.account, note: row.note || '' });
      return made.db || nd;
    };

    update((db) => {
      // Editing: the new rows go where the payment was, and any other parts of the old split are removed
      // (also when Split was turned off, or parts were taken away).
      let txns;
      if (replacing) {
        txns = [];
        let placed = false;
        for (const x of db.expenses.txns) {
          if (!replacing.has(x.id)) { txns.push(x); continue; }
          if (!placed) { txns.push(...rows); placed = true; }
        }
        if (!placed) txns = [...rows, ...txns];
      } else txns = [...rows, ...db.expenses.txns];
      // A refund linked to this payment while it was still waiting for review takes its category now.
      let expenses = { ...db.expenses, txns: syncRefundCategories(txns) };
      // The account used for this category, offered next time (a spend or income with a category and an account).
      if (row.type !== 'transfer' && row.category && row.account) expenses = { ...expenses, categoryAccounts: rememberAccount(expenses.categoryAccounts, row.category, row.account, row.mode) };

      // Salary logged for a month with no budget set yet -> that month's budget is the salary, split
      // by the budget sheet's percentages. Only fires when nothing
      // has been budgeted for that month yet, so it never overwrites a
      // deliberate manual adjustment.
      if (row.type === 'income' && row.category === 'Salary') {
        const mk = monthKey(new Date(row.at));
        const alreadyBudgeted = Number(db.expenses.budgets[mk] || 0) > 0;
        if (!alreadyBudgeted) {
          const salaryThisMonth = txns
            .filter((x) => x.type === 'income' && !x.needsReview && x.category === 'Salary' && monthKey(new Date(x.at)) === mk)
            .reduce((s, x) => s + Number(x.amount || 0), 0);
          if (salaryThisMonth > 0) {
            expenses = {
              ...expenses,
              budgets: { ...expenses.budgets, [mk]: Math.round(salaryThisMonth) },
              // Split by your own percentages (Needs 40 / Wants 20 / Savings 40 unless changed).
              mainCategoryBudgets: {
                ...expenses.mainCategoryBudgets,
                [mk]: splitBudget(Math.round(salaryThisMonth), mainPcts(expenses.mainCategoryPcts, expenses.mainCategories || [])),
              },
            };
          }
        }
      }

      // A message's account, once chosen, is remembered for the next message of that bank and these digits (src/smsAccount.js).
      if (fromSeedSms && effectiveAccount && row.type !== 'transfer') {
        const map = learnAccount(db.settings?.smsAccountMap, { sender: seed.sender, raw: seed.raw, accountLast4: seed.accountLast4 }, effectiveAccount);
        return withLoan({ ...db, expenses, settings: { ...db.settings, smsAccountMap: map } });
      }
      // A statement line's account, once chosen here, is remembered for that card / bank account on the next statement.
      if (fromSeedStmt && seed.via && effectiveAccount && row.type !== 'transfer') {
        return withLoan({ ...db, expenses, settings: { ...db.settings, stmtAccountMap: rememberSourceAccount(db.settings?.stmtAccountMap, seed.via, effectiveAccount) } });
      }
      return withLoan({ ...db, expenses });
    });

    // A photo added this session now belongs to the saved transaction - keep
    // it. One that was on the original entry but got removed in this editing
    // session is no longer referenced by anything - delete it now, the same
    // moment the removal itself is committed.
    // A new entry is checked here at once; an edited one (a bigger amount) is checked by the app as soon as it is saved (App.js).
    if (!replacing) checkDailyLimit({ ...ex, txns: [...rows, ...(ex.txns || [])] }, update).catch(quiet('AddTransaction'));
    if (!replacing) checkBudgets({ ...ex, txns: [...rows, ...(ex.txns || [])] }, update).catch(quiet('AddTransaction'));
    if (addAnother) {
      setAmount(''); setParty(''); setTags([]); setSeedUsed(true); setAt(new Date().toISOString()); setPaidAt(null); setRemembered(false);
      setParts([emptyPart(), emptyPart()]);
      setPeopleText(''); setPaidBy('me'); setSplitMode('equal'); setSplitVals({});
      setResetAt(Date.now());
      if (t.ios && kitPlan.animate) setSaved({ caption: `${tr('Saved')} · ${inr(amt)}`, back: false });
    } else {
      done.current = true;
      if (t.ios && kitPlan.animate) setSaved({ caption: `${tr('Saved')} · ${inr(amt)}`, back: true });
      else navigation.goBack();
    }
  };

  /* ---------- filling the form for you ---------- */

  // Payee memory: a payee seen before brings back the category, main category, sub-category and tags chosen for it last.
  const applyRemembered = (name = party) => {
    if (type === 'transfer' || splitting || category) return;
    const hit = suggestForPayee(rules, name, type);
    if (!hit) {
      // No payee memory: a category rule ("contains petrol -> Fuel") on the payee or the note.
      const rule = ruleFor(ex.categoryRules || [], { party: name, note, type });
      if (rule && !isRetired(ex, catKey, rule.category)) { setCategory(rule.category); if (type === 'spend' && !main && rule.main && !isRetired(ex, 'mainCategories', rule.main)) setMain(rule.main); setRemembered(true); }
      return;
    }
    // A name from before a new category structure is not brought back (src/optionSources.js startNewCategories).
    setCategory(isRetired(ex, catKey, hit.category) ? null : hit.category);
    if (type === 'spend') { if (!main && !isRetired(ex, 'mainCategories', hit.main)) setMain(hit.main); if (!sub && !isRetired(ex, 'subCategoryList', hit.sub)) setSub(hit.sub); if (!tags.length && hit.tags?.length) setTags(hit.tags); }
    setRemembered(true);
  };

  const applyFavourite = (f) => {
    setType('spend'); setSplitOn(false);
    if (f.amount) setAmount(String(f.amount));
    setParty(f.party || ''); setMain(isRetired(ex, 'mainCategories', f.main) ? null : f.main || null); setCategory(isRetired(ex, 'spendCategories', f.category) ? null : f.category || null); setSub(isRetired(ex, 'subCategoryList', f.sub) ? null : f.sub || null); setTags(f.tags || []);
    if (f.account) setAccount(f.account);
  };
  handleSaveRef.current = handleSave;       // the "Did the payment go through?" answer saves with the latest form
  const saveFavourite = () => {
    const amt = parseAmountExpr(amount);
    if (!category && !party.trim()) return alertTr('Choose a category or payee first', 'A favourite remembers the amount, payee, category and tags.');
    const label = `${party.trim() || category}${amt > 0 ? ` ₹${amt}` : ''}`;
    const fav = { id: uid(), label, amount: amt > 0 ? amt : null, party: party.trim(), main, category, sub, tags, account };
    update((db) => ({ ...db, expenses: { ...db.expenses, favourites: [...(db.expenses.favourites || []).filter((x) => x.label !== label), fav].slice(-12) } }));
    alertTr('Saved as a favourite', trf('"{label}" is now a one-tap button at the top of this screen.', { label }));
  };
  const removeFavourite = (f) => alertTr('Remove this favourite?', f.label, [
    { text: 'Keep' },
    { text: 'Remove', style: 'destructive', onPress: () => update((db) => ({ ...db, expenses: { ...db.expenses, favourites: (db.expenses.favourites || []).filter((x) => x.id !== f.id) } })) },
  ]);

  // "200 for tea at office", typed, or spoken with the phone's speech recogniser (or the keyboard's microphone).
  const applyQuick = (text) => {
    const q = parseQuickEntry(text, { categories: ex.spendCategories || [], incomeCategories: ex.incomeCategories || [], rules, accounts: ex.accounts || [] });
    if (!q) return alertTr('No amount heard', `"${text}"\n\n${tr('Say or type the amount first, e.g. "200 for tea at office".')}`);
    setType(q.type); setSplitOn(false);
    setAmount(String(q.amount));
    if (q.party) setParty(q.party);
    else if (q.label && !party.trim()) setParty(q.label);   // "250 tea" -> Paid to: Tea
    if (q.daysAgo) setAt(new Date(Date.now() - q.daysAgo * 86400000).toISOString());
    if (q.account) setAccount(q.account);
    setCategory(q.category || null);
    if (q.type === 'spend') { setMain(q.main || null); setTags(q.tags || []); }
    setQuickOpen(false); setQuickText('');
    if (!q.category) alertTr('Choose the category', trf(q.party ? 'Filled {amount} to {party}. "{what}" did not match a category - pick one below.' : 'Filled {amount}. "{what}" did not match a category - pick one below.', { amount: inr(q.amount), party: q.party, what: q.what || text }));
  };
  const listen = async () => {
    if (!NativeTools?.listenSpeech) { setQuickOpen(true); return; }
    try {
      setBusy('listen');
      const heard = await NativeTools.listenSpeech('Say the amount and what for, e.g. "200 for tea at office"');
      if (heard) applyQuick(heard);
    } catch (e) {
      setQuickOpen(true);
    } finally {
      setBusy(null);
    }
  };

  // A photo of the bill: read on the phone, its total and items split by category.
  // A UPI app's "paid" screenshot (PhonePe, Google Pay, Paytm ...) read on the phone into the amount and the payee.
  const readShot = async () => {
    if (!NativeTools?.recognizeText) return alertTr('Not available', 'Reading bills needs the installed app (not Expo Go).');
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      setBusy('shot');
      const ocr = await NativeTools.recognizeText(res.assets[0].uri);
      const shot = parsePaymentShot(ocrRows(ocr?.lines || []));
      if (!(shot.amount > 0)) return alertTr('No amount found', 'Pick the screenshot of the payment done screen, with the amount in view.');
      setType(shot.income ? 'income' : 'spend');
      setAmount(String(shot.amount));
      if (shot.at) setAt(shot.at);
      if (shot.ref && !note.trim()) setNote([shot.app, `UTR ${shot.ref}`].filter(Boolean).join(' · '));
      if (shot.party) { setParty(shot.party); setRemembered(false); if (!shot.income) setTimeout(() => applyRemembered(shot.party), 0); }
      alertTr(shot.failed ? 'This payment may have failed' : 'Screenshot read', shot.failed ? tr('The screenshot says failed or pending. Save it only if the money really went.') : trf(shot.income ? '{amount}{to}. Check it and save.' : '{amount}{to}. Check it and save.', { amount: inr(shot.amount), to: shot.party ? ` ${tr(shot.income ? 'from' : 'to')} ${shot.party}` : '' }));
    } catch (e) {
      alertTr('Could not read the screenshot', e?.message || 'Try again.');
    } finally { setBusy(null); }
  };

  const scanBill = () => {
    if (!NativeTools?.recognizeText) return alertTr('Not available', 'Reading bills needs the installed app (not Expo Go).');
    const run = async (fromCamera) => {
      try {
        if (fromCamera) {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) return alertTr('Camera permission needed', 'Allow the camera to photograph the bill, or pick a photo from the gallery.');
        }
        const res = fromCamera
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        if (res.canceled || !res.assets?.[0]?.uri) return;
        // Straightening and cropping a crumpled bill makes it far easier to read.
        const [shot] = await editPicked([{ uri: res.assets[0].uri, mimeType: 'image/jpeg', name: 'bill.jpg' }], { enabled: photoEdit });
        setBusy('scan');
        const ocr = await NativeTools.recognizeText(shot.uri);
        const bill = parseReceipt(ocrRows(ocr?.lines || []));
        if (!(bill.total > 0)) return alertTr('No total found', 'The bill could not be read. Try a sharper, straight photo in good light, with the whole bill in view.');
        const cats = ex.spendCategories || [];
        const split = receiptToParts(bill, cats, category);
        setType('spend');
        setAmount(String(bill.total));
        if (!party.trim() && bill.shop) setParty(bill.shop);
        if (split.length >= 2) {
          setParts(split.map((p) => ({ key: uid(), main: null, category: p.category, sub: null, tags: [], amount: String(p.amount) })));
          setSplitOn(true);
        } else {
          setSplitOn(false);
          if (split[0]?.category) setCategory(split[0].category);
        }
        alertTr('Bill read', `${trf(bill.items.length === 1 ? '{n} item, total {total}.' : '{n} items, total {total}.', { n: bill.items.length, total: inr(bill.total) })}${split.length >= 2 ? ` ${trf('Split into {n} categories.', { n: split.length })}` : ''} ${tr('Check the amounts and categories before saving.')}${Math.abs(bill.total - bill.itemSum) > 0.5 && bill.items.length ? `\n\n${trf('The items add up to {sum}; the difference (tax, discount or rounding) is in the largest part.', { sum: inr(bill.itemSum) })}` : ''}`);
      } catch (e) {
        alertTr('Could not read the bill', e?.message || 'Try again.');
      } finally {
        setBusy(null);
      }
    };
    alertTr('Scan a bill', 'Photograph the shop bill, or pick a photo of it. It is read on this phone; nothing is uploaded.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Gallery', onPress: () => run(false) },
      { text: 'Camera', onPress: () => run(true) },
    ]);
  };

  // Opened from the new Daily Expenses Home: "Say it" / "Scan" start straight away (once).
  const autoDone = useRef(false);
  useEffect(() => {
    const auto = route.params?.auto;
    if (!auto || autoDone.current || edit) return;
    autoDone.current = true;
    if (auto === 'listen') listen(); else if (auto === 'scan') scanBill(); else if (auto === 'shot') readShot();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Undo is offered on the list it goes back to; the receipt photos are removed only once that chance has passed.
  const remove = () => alertTr(group.length > 1 ? 'Delete this split payment' : 'Delete entry', group.length > 1 ? trf('All {n} parts are deleted.', { n: group.length }) : 'Delete this entry?', [
    { text: 'Keep' },
    {
      text: 'Delete', style: 'destructive', onPress: () => {
        const gone = group.map((g) => (data.expenses.txns || []).find((x) => x.id === g.id) || g);   // as saved, not as half-edited
        update((db) => deleteExpenseTxns(db, gone.map((g) => g.id)));
        setPendingUndo('Expenses', {
          message: 'Entry deleted',
          undo: () => update((db) => restoreExpenseTxns(db, gone)),
          commit: () => gone.forEach((g) => (g.attachments || []).forEach((a) => deleteFile(a.uri))),
        });
        done.current = true;
        navigation.goBack();
      },
    },
  ]);


  // A render function, not a component: called as col(...), never <col />.
  const col = (node) => <View style={{ flex: 1 }}>{node}</View>;

  // A switch with its label above it, one third of a row.
  const toggle = (label, value, onChange, color) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Small numberOfLines={1} style={{ marginBottom: 2 }}>{label}</Small>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ false: t.border, true: color }} />
    </View>
  );

  /* ---------- the iOS style: the same state and handlers, drawn as an iOS form ---------- */
  if (t.ios) {
    const k = t.iosTok;
    const quickOn = type !== 'transfer' && !isRefundRow;
    const onType = pickType;
    const lim = type === 'spend' && isExpense && !isRefundRow && !splitting ? limitLeftFor(ex, { category, main, amount: parseAmountExpr(amount) || 0, at, editingId: edit?.id || null }) : null;
    const limText = lim ? (lim.over ? trf('{name}: {amt} over this month\'s limit of {limit}', { name: lim.name, amt: inr(-lim.left), limit: inr(lim.limit) }) : trf('{name}: {amt} left this month', { name: lim.name, amt: inr(lim.left) })) : undefined;
    const payeeLabel = type === 'spend' ? 'Paid to' : 'Received from';
    const startSplit = () => {
      // Start the split from what is already chosen: the first part takes this category.
      setParts((ps) => [{ ...ps[0], main: ps[0].main || main, category: ps[0].category || category, sub: ps[0].sub || sub, superSub: ps[0].superSub || superSub, tags: ps[0].tags?.length ? ps[0].tags : tags }, ...ps.slice(1)]);
      setSplitOn(true);
    };
    const putTheRest = () => {
      // Put what is left in the last part that has no amount yet, else add it to the last part.
      const empty = parts.findIndex((p) => !(parseAmountInput(p.amount) > 0));
      const i = empty >= 0 ? empty : parts.length - 1;
      setPart(i, { amount: String(Math.round(((parseAmountInput(parts[i].amount) || 0) + left) * 100) / 100) });
    };
    const spread = () => {
      const ps = spreadParts(parseAmountExpr(amount), spreadN, at, { main: parts[0]?.main || main, category: parts[0]?.category || category, sub: parts[0]?.sub || sub, superSub: parts[0]?.superSub || superSub, tags: parts[0]?.tags || tags });
      if (!ps.length) return alertTr(tr('Enter the amount and 2 to 60 months'));
      setParts(ps.map((p) => ({ ...p, key: uid() })));
    };
    const toggleNextMonth = () => { if (paidAt) { setAt(paidAt); setPaidAt(null); } else { setPaidAt(at); setAt(firstOfNextMonth(at)); } };
    const monthName = (d) => new Date(d).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const folded = !edit && !fromSeedSms && type !== 'transfer' && !splitting && !!account && !more;   // hides date, note, account and the extras until "More"
    const sectionGap = { marginBottom: 12 };
    const tight = { marginBottom: 14 };       // one even gap between the groups (Design 2.0), instead of spreading them over the screen       // the groups sit close together (no captions, a small gap) so the whole entry uses the screen without wasted space
    // The compact single screen: the extras (tags, expense, monthly, split with, favourite) sit behind one More row.
    const moreShown = type !== 'transfer' && (type === 'spend' || (!splitting && (paidAt || nearMonthEnd(new Date(at), 7))));

    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: isGlassLook(t) ? 'transparent' : k.bg }} edges={['left', 'right']}>
        <Backdrop />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: k.inset, paddingTop: 6, paddingBottom: 16, flexGrow: 1 }} keyboardShouldPersistTaps="handled">

            {/* 0. A type-or-say box on top (new entries): "250 tea hdfc yesterday" fills the form below; the line under it says what was understood. */}
            {!edit && quickOn && (
              <View style={{ marginBottom: 8 }}>
                <View style={{ ...panel(t), flexDirection: 'row', alignItems: 'center', paddingLeft: k.inset, minHeight: 46 }}>
                  <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr('Type or say it')} value={quickText} onChangeText={setQuickText} returnKeyType="done" onSubmitEditing={() => quickText.trim() && applyQuick(quickText)}
                    placeholder={tr('Type or say it: 250 tea hdfc yesterday')} placeholderTextColor={k.secondary} style={{ flex: 1, color: k.label, fontSize: t.fs(15), paddingVertical: 8 }} />
                  {!!quickText.trim() && <Pressable accessibilityRole="button" accessibilityLabel={tr('Use')} onPress={() => applyQuick(quickText)} hitSlop={8} style={{ paddingHorizontal: 10, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: k.blue, fontSize: t.fs(15), fontWeight: '600' }}>{tr('Use')}</Text></Pressable>}
                  <Pressable accessibilityRole="button" accessibilityLabel={tr('Say it')} onPress={listen} disabled={!!busy} hitSlop={6} style={{ width: 46, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><UiGlyph name="mic" size={20} color={k.blue} /></Pressable>
                </View>
                {!!quickText.trim() && (() => {
                  const q = parseQuickEntry(quickText, { categories: ex.spendCategories || [], incomeCategories: ex.incomeCategories || [], rules, accounts: ex.accounts || [] });
                  return <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 4, marginHorizontal: k.inset }}>{q ? `${tr('I read')}: ${[q.party || q.what, inr(q.amount), q.category, q.accountName, q.daysAgo ? (q.daysAgo === 1 ? tr('yesterday') : trf('{n} days ago', { n: q.daysAgo })) : ''].filter(Boolean).join(' · ')}` : tr('Write the amount first, e.g. "250 tea".')}</Text>;
                })()}
              </View>
            )}

            {/* 1. Spend | Income | Transfer */}
            <Row style={{ alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <View style={{ flex: 1 }}>
                <IosSegmented accessibilityLabel="Type" options={TYPES.map(({ key, label }) => [key, label])} value={typeKey} onChange={onType} oneLine />
              </View>
              {!!edit && (
                <Pressable accessibilityRole="button" onPress={remove} hitSlop={10} accessibilityLabel={tr('Delete entry')}
                  style={{ ...pill(22), width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: t.fs(17) }}>🗑️</Text>
                </Pressable>
              )}
            </Row>

            {/* 2. Amount: a small caption, then the big centred figure (the rupee sign in the type's colour). Tapping it focuses the box. */}
            <View style={{ alignItems: 'center', marginTop: 0, marginBottom: 2 }}>
              <View style={{ alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: 52 }}>
                {/* The figure is centred in the full width with room on both sides; its size shrinks with its length so nothing is cut. */}
                <AmountTick text={amount}>
                <Pressable accessible={false} accessibilityRole="button" accessibilityLabel={tr('Amount')} onPress={() => amountRef.current && amountRef.current.focus()} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: amountSize, color: tone, fontWeight: '700' }}>₹</Text>
                  <TextInput keyboardAppearance={keyboardLook()} ref={amountRef} accessibilityLabel="0"
                    value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={k.secondary}
                    autoFocus={!edit && !seed.amount} numberOfLines={1}
                    style={{ minWidth: amountSize, width: Math.ceil(Math.max(1, String(amount || '').length) * amountSize * 0.62) + 14, maxWidth: '100%', fontSize: amountSize, fontWeight: '700', color: k.label, paddingVertical: 0, paddingHorizontal: 4, textAlign: 'center' }}
                  />
                </Pressable>
                </AmountTick>
                {/* Sums: type 120+45+30 (the + button adds the sign the number keypad lacks); the total is saved. */}
                <Pressable accessibilityRole="button" accessibilityLabel={tr('Add another amount')} onPress={() => setAmount((a) => (a && !/[+-]$/.test(a) ? `${a}+` : a))} hitSlop={6}
                  style={{ position: 'absolute', right: 0, minWidth: 40, minHeight: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', ...pill(16) }}>
                  <Text style={{ color: k.blue, fontWeight: '700', fontSize: t.fs(18) }}>+</Text>
                </Pressable>
              </View>
              {isAmountSum(amount) && Number.isFinite(parseAmountExpr(amount)) && <Text accessibilityLiveRegion="polite" style={{ color: k.secondary, fontWeight: '600', fontSize: t.fs(14) }}>= {inr(parseAmountExpr(amount))}</Text>}
            </View>

            {(fromSeedSms || fromSeedStmt) && (
              // The bank message (or statement line) it came from, as a small message card under the amount.
              <View accessible accessibilityLabel={`${tr(fromSeedStmt ? 'From the statement' : 'From the bank message')}: ${seed.raw}`}
                style={{ flexDirection: 'row', alignItems: 'flex-start', backgroundColor: blend(k.blue, k.dark ? 0.18 : 0.07, k.bg), borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginTop: 4, marginBottom: 14 }}>
                <Text style={{ fontSize: t.fs(15), marginRight: 8 }}>{fromSeedStmt ? '🧾' : '📩'}</Text>
                <Text numberOfLines={3} style={{ flex: 1, color: k.secondary, fontSize: t.fs(13), lineHeight: t.fs(18) }}>{seed.raw}</Text>
              </View>
            )}
            {isRefundRow && <Small style={{ marginBottom: 6 }}>↩️ A refund: this amount is taken off {category || 'the payment\'s category'}, not counted as income.</Small>}

            {/* 4. DETAILS: payee, date, category, main category; then the Notes box */}
            {(() => {
              const dateRow = (
                <View style={{ paddingHorizontal: k.inset, paddingTop: 2, paddingBottom: 2 }}>
                  <DateTimeField flat label={tr('Date')} value={at} onChange={(v) => v && setAt(new Date(v).toISOString())} />
                </View>
              );
              return type !== 'transfer' ? (
                <IosGroup style={tight}>
                  <IosRow title={payeeLabel} subtitle={remembered ? `🧠 Category filled from the last time you paid ${party.trim() || 'them'}.` : undefined}
                    right={<InlineInput label={tr(payeeLabel)} value={party} onChangeText={(v) => { setParty(v); setRemembered(false); }} onEndEditing={() => applyRemembered()}
                      placeholder={type === 'spend' ? 'Shop, person or bill' : 'Employer, friend...'} />} />
                  {!folded && dateRow}
                  {!splitting && (
                    // One field for the whole path (src/CategoryPathSheet.js): category, main category, sub-category and super sub-category, step by step.
                    <IosRow title="Category" value={pathText({ category, main: type === 'spend' ? main : '', sub: type === 'spend' ? sub : '', superSub: type === 'spend' ? superSub : '' }) || tr('Choose')} valueColor={category ? k.label : k.blue} onPress={() => setPathOpen(true)}
                      a11y={{ label: `${tr('Category')}, ${pathText({ category, main, sub, superSub }) || tr('Choose')}` }} />
                  )}
                  {!!limText && !splitting && <Text style={{ color: lim && lim.over ? k.red : k.secondary, fontSize: t.fs(12), paddingHorizontal: k.inset, paddingBottom: 6 }}>{limText}</Text>}
                  {type === 'spend' && splitting && <IosRow title="Split into categories" switchValue={splitOn} onSwitch={setSplitOn} />}
                  {type === 'spend' && !splitting && !isRefundRow && !folded && <BlueRow title="Split into categories" icon="scissors" onPress={startSplit} last />}
                  {!folded && <IosPickRow title="Account" source={SOURCES.account} value={account} onChange={pickAccount} placeholder={fromSeedSms && seed.accountHint ? trf('Choose your {bank} account', { bank: seed.accountHint }) : (ex.accounts.find((a) => a.id === defaultAccountId(ex))?.name || 'Choose')} />}
                  {folded && <IosRow title="More" value={tr('Account, date, note, split')} onPress={() => setMore(true)} a11y={{ label: tr('More: account, date, note, split') }} />}
                </IosGroup>
              ) : (
                // A transfer: the two accounts and the date together.
                <IosGroup style={tight}>
                  <IosPickRow title="From account" source={SOURCES.account} value={account} onChange={pickAccount} />
                  <IosPickRow title="To account" source={SOURCES.account} value={toAccount} onChange={setToAccount} />
                  {dateRow}
                </IosGroup>
              );
            })()}

            {/* The Notes box with the quick tiles (Say it, Type it, UPI shot, Scan bill) beside it, in one row */}
            {!folded && <Row style={{ gap: 6, alignItems: 'center', ...sectionGap }}>
              <View style={{ flex: 1, ...panel(t), paddingHorizontal: k.inset, paddingVertical: 6, minHeight: 44, justifyContent: 'center' }}>
                <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr('Note')} value={note} onChangeText={setNote} multiline placeholder={tr('Add a note…')} placeholderTextColor={k.secondary}
                  style={{ color: k.label, fontSize: t.fs(14), maxHeight: 60, textAlignVertical: 'center', padding: 0 }} />
              </View>
              {quickOn && (
                <>
                  <MiniTile icon="mic" label="Say it" onPress={listen} disabled={!!busy} busy={busy === 'listen'} />
                  <MiniTile icon="keyboard" label="Type it" onPress={() => setQuickOpen(true)} disabled={!!busy} />
                  {(type === 'spend' || type === 'income') && <MiniTile icon="receipt" label="UPI shot" a11yLabel={tr('Payment screenshot')} onPress={readShot} disabled={!!busy} busy={busy === 'shot'} />}
                  {type === 'spend' && <MiniTile icon="camera" label="Scan bill" onPress={scanBill} disabled={!!busy} busy={busy === 'scan'} />}
                </>
              )}
            </Row>}
            {!edit && type === 'spend' && usual.length > 0 && (
              <ChipRow wrap style={sectionGap}>{usual.map((f) => <Chip key={f.id} label={f.label} accessibilityLabel={`${tr('Your usual')}: ${f.label}`} onPress={() => applyFavourite(f)} />)}</ChipRow>
            )}
            {!edit && type === 'spend' && favourites.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={sectionGap} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
                {favourites.map((f) => (
                  <Pressable accessibilityRole="button" key={f.id} onPress={() => applyFavourite(f)} onLongPress={() => removeFavourite(f)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 99, backgroundColor: k.group }}>
                    <Text style={{ color: k.label, fontWeight: '600', fontSize: t.fs(13) }} numberOfLines={1}>⭐ {f.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            {/* A split payment: a group per part, then spreading and adding parts. */}
            {splitting && parts.map((p, i) => (
              <IosGroup key={p.key} title={`${tr('Part')} ${i + 1}`}>
                <IosPickRow title="Category" source={categorySource} value={p.category} onChange={(v) => setPart(i, { category: v })} />
                <IosRow title="Amount" right={<InlineInput label={tr('Amount')} keyboardType="decimal-pad" value={p.amount} onChangeText={(v) => setPart(i, { amount: v })} placeholder="0" />} />
                <IosPickRow title="Main category" source={SOURCES.mainCategory} value={p.main} onChange={(v) => setPart(i, { main: v })} parents="main" ctx={{ category: p.category }} />
                <IosPickRow title="Sub-category" source={SOURCES.subCategoryList} value={p.sub} onChange={(v) => setPart(i, { sub: v, superSub: null })} parents="sub" ctx={{ category: p.category, main: p.main }} />
                <IosPickRow title="Super sub-category" source={SOURCES.superSubList} value={p.superSub} onChange={(v) => setPart(i, { superSub: v })} parents="super" ctx={{ category: p.category, main: p.main, sub: p.sub }} />
                <IosPickRow title="Tags" source={SOURCES.tag} value={p.tags || []} onChange={(v) => setPart(i, { tags: v })} multi placeholder="None" />
                {/* Each part can be on its own day, in another month too. */}
                <View style={{ paddingHorizontal: k.inset, paddingTop: 10 }}>
                  <DateTimeField label={tr('Date')} mode="date" value={p.at || at} onChange={(v) => v && setPart(i, { at: new Date(v).toISOString() })} />
                </View>
                {parts.length > 2 && <IosRow title="Remove" destructive chevron={false} onPress={() => setParts((ps) => ps.filter((_, j) => j !== i))} a11y={{ label: `Remove part ${i + 1}` }} />}
              </IosGroup>
            ))}
            {splitting && (
              <IosGroup>
                {/* Spread over months: equal parts, one a month from this date (a yearly fee or premium counted month by month). */}
                <IosRow title="Spread over (months)" right={<InlineInput label={tr('Spread over (months)')} keyboardType="number-pad" value={spreadN} onChangeText={(v) => setSpreadN(v.replace(/[^0-9]/g, '').slice(0, 2))} placeholder="12" />} />
                <BlueRow title="Spread" onPress={spread} />
                <BlueRow title="＋ Add part" onPress={() => setParts((ps) => [...ps, { ...emptyPart(), amount: left > 0 ? String(left) : '' }])} />
                <IosRow title="Split into categories" subtitle={Math.abs(left) < 0.005 ? '✓ Fully split' : left > 0 ? `${inr(left)} left to assign` : `${inr(-left)} too much`} subtitleColor={Math.abs(left) < 0.005 ? k.green : k.red} />
                {left > 0.004 && <BlueRow title={`Put the rest in ${parts.some((p) => !(parseAmountInput(p.amount) > 0)) ? 'the empty part' : 'the last part'}`} onPress={putTheRest} last />}
              </IosGroup>
            )}

            <CategoryPathSheet visible={pathOpen} onClose={() => setPathOpen(false)} value={{ category, main, sub, superSub }} categorySource={categorySource} levels={type === 'spend' ? 4 : 1}
              onChange={(v) => { setCategory(v.category || null); if (type === 'spend') { setMain(v.main || null); setSub(v.sub || null); setSuperSub(v.superSub || null); } }} />

            {/* A new entry that is a loan: pick the loan it settles, or start one (src/LoanPick.js). */}
            {(!edit || edit.needsReview) && !splitting && !sharing && !seed.refundOf && (type === 'income' || type === 'spend') && (parseAmountExpr(amount) || 0) > 0 && (
              <LoanPick draft={{ type, amount: parseAmountExpr(amount) || 0, at, account: account || defaultAccountId(ex), party, category, main }} value={loanTarget} onChange={setLoanTarget} />
            )}

            {/* A credit marked Refund: choose which payment it gives back (src/RefundPick.js). */}
            {type === 'income' && category === 'Refund' && !isRefundRow && !splitting && (parseAmountExpr(amount) || 0) > 0 && (
              <RefundPick txns={(ex.txns || []).filter((x) => !group.some((g) => g.id === x.id))} refund={{ id: edit?.id, amount: parseAmountExpr(amount) || 0, at, party }} value={refundPick} onChange={setRefundPick} />
            )}

            {/* Someone paying back: match this entry to a loan or a shared bill (src/RepayMatchSheet.js). An entry still under review already
                has "Is this a loan?" above, which does the same: one question, not two. */}
            {!!edit && !edit.needsReview && !edit.link && !edit.splitId && (type === 'income' || type === 'spend' || (type === 'transfer' && !!edit.account !== !!edit.toAccount)) && <RepayMatch txn={edit} onLeave={() => navigation.goBack()} />}

            {/* An existing entry in "Loan given" (or "Loan") that is not in Loans yet: add it there (src/loanActions.js loanFromEntry). */}
            {!!edit && entryLoanDir({ ...edit, type, category }) && (
              <IosGroup style={tight}>
                <IosRow title={tr(type === 'income' ? 'Is this money you borrowed?' : 'Is this money you lent?')} subtitle={tr('Add it to Loans so it shows under Receivables and payments can be tracked. The entry stays in the same account.')}
                  right={<Text style={{ color: t.iosTok.blue, fontSize: t.fs(15), fontWeight: '600' }}>{tr('Add to Loans')} ›</Text>}
                  onPress={() => {
                    const r = loanFromEntry(data, edit.id);
                    if (r.error) return alertTr('Cannot add to Loans', r.error);
                    update(() => r.db);
                    done.current = true;
                    navigation.replace('Loans', { at: Date.now() });
                  }} a11y={{ label: tr('Add to Loans') }} />
              </IosGroup>
            )}

            {/* Everything else sits on this same screen (tags, expense, monthly, split with, favourite): no More row, no sheet. */}
            {moreShown && !folded && (
              <>
              <IosGroup style={tight} footer={type === 'spend' && !isExpense ? 'Not counted: kept in the list but left out of totals.' : undefined}>
                {type === 'spend' && !splitting && <IosPickRow title="Tags" source={SOURCES.tag} value={tags} onChange={setTags} multi placeholder="None" />}
                {type === 'spend' && <IosRow title="Expense" switchValue={isExpense} onSwitch={setIsExpense} />}
                {type === 'spend' && <IosRow title="Monthly" switchValue={repeats} onSwitch={setRepeats} />}
                {type === 'spend' && !splitting && !isRefundRow && (
                  <IosRow title="Split with" right={<InlineInput label={tr('Split with (names, separated by commas)')} value={peopleText} onChangeText={setPeopleText} placeholder="Ravi, Asha" autoCapitalize="words" />} />
                )}
                {type === 'spend' && !splitting && !isRefundRow && groupList.length > 0 && (
                  <View style={{ paddingHorizontal: k.inset, paddingVertical: 10 }}>
                    <Text style={{ color: k.secondary, fontSize: t.fs(13), marginBottom: 6 }}>{tr('Group')}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {groupList.map((g) => {
                        const on = groupId === g.id;
                        return (
                          <Pressable key={g.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={g.name}
                            onPress={() => { if (on) { setGroupId(null); return; } setGroupId(g.id); setPeopleText(g.members.join(', ')); }}
                            style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? k.blue : k.fill }}>
                            <Text style={{ color: on ? k.onBlue : k.label, fontSize: t.fs(13.5), fontWeight: '700' }}>{g.name}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}
                {type === 'spend' && !splitting && !isRefundRow && people.length > 0 && (
                  <View style={{ paddingHorizontal: k.inset, paddingVertical: 10 }}>
                    <Text style={{ color: k.secondary, fontSize: t.fs(13), marginBottom: 6 }}>{tr('Who paid')}</Text>
                    <IosSegmented accessibilityLabel="Who paid" value={payer} onChange={setPaidBy} options={[{ key: 'me', label: 'I paid' }, ...people.map((p) => ({ key: p, label: p }))]} />
                  </View>
                )}
                {type === 'spend' && !splitting && !isRefundRow && people.length > 0 && (
                  <SplitHow people={people} mode={splitMode} onMode={setSplitMode} values={splitVals} onValue={setSplitVal} res={splitRes}
                    total={parseAmountExpr(amount) || 0} onAddPerson={addPerson} />
                )}
                {type !== 'transfer' && !splitting && (paidAt || nearMonthEnd(new Date(at), 7)) && (
                  <IosRow onPress={toggleNextMonth}
                    title={paidAt ? trf('Counted in {month}', { month: monthName(at) }) : trf('Count in next month ({month})', { month: monthName(firstOfNextMonth(at)) })}
                    subtitle={paidAt
                      ? trf('Paid on {date}. Tap to count it in the month it was paid.', { date: new Date(paidAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) })
                      : tr('For a month-end payment that belongs to next month (rent, school fee). It keeps the day it was paid.')} />
                )}
                {type === 'spend' && !splitting && !isRefundRow && <BlueRow title="☆ Save as a favourite (one tap next time)" onPress={saveFavourite} last />}
              </IosGroup>
              </>
            )}
          </KeyboardScroll>

          {/* 6. Save, fixed above the keyboard / bottom */}
          <View style={{ backgroundColor: isGlassLook(t) ? 'transparent' : k.bg, paddingHorizontal: k.inset, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 8) }}>
            {/* Spend: Pay with UPI | Save | Save & add in ONE line; the others: Save | Save & add. */}
            <Row style={{ gap: 6, alignItems: 'center' }}>
              {type === 'spend' && !edit && !splitting && (
                <View style={{ flex: 1.25 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Pay with UPI')} ${inr(parseAmountExpr(amount) || 0)}`} onPress={() => startUpiPay()}
                    style={({ pressed }) => ({ alignSelf: 'stretch', minHeight: 44, paddingHorizontal: 6, borderRadius: 999, backgroundColor: k.green, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: k.onBlue, fontWeight: '600', fontSize: t.fs(14) }}>{`📲 ${parseAmountExpr(amount) > 0 ? trf('Pay {amount}', { amount: inr(parseAmountExpr(amount)) }) : tr('Pay with UPI')}`}</Text>
                  </Pressable>
                </View>
              )}
              {/* Three buttons in one line: 15 pt names (small), and Save & add gets the most room, so "Save & add" is never cut to "Save …". */}
              <SqueezeBox style={{ flex: 0.9 }}><IosButton small style={{ alignSelf: 'stretch', paddingHorizontal: 6 }} title={edit ? 'Save changes' : 'Save'} onPress={() => handleSave(false)} /></SqueezeBox>
              {!edit && <SqueezeBox style={{ flex: 1.3 }}><IosButton small style={{ alignSelf: 'stretch', paddingHorizontal: 6 }} kind="plain" title="Save & add" onPress={() => handleSave(true)} /></SqueezeBox>}
            </Row>
          </View>
        </KeyboardAvoidingView>

        <SuccessOverlay visible={!!saved} caption={saved ? saved.caption : ''} ms={SAVED_MS} onDone={() => { const sv = saved; setSaved(null); if (sv && sv.back) navigation.goBack(); }} />
        <PayUpiSheet visible={!!upiSheet} name={party.trim()} amount={parseAmountExpr(amount) || 0} initialUpi={upiSheet?.id || ''} onClose={() => setUpiSheet(null)}
          onChoose={(id, who) => { if (who && !party.trim()) setParty(who); startUpiPay(id, party.trim() || who); }} />

        <Sheet visible={quickOpen} onClose={() => setQuickOpen(false)} title="Type it">
          <Field label="Entry" value={quickText} onChangeText={setQuickText} autoFocus placeholder="Tea 20 cash" returnKeyType="done" onSubmitEditing={() => applyQuick(quickText)} />
          <Small style={{ marginBottom: 10 }}>{(() => {
            const q = quickText.trim() ? parseQuickEntry(quickText, { categories: ex.spendCategories || [], incomeCategories: ex.incomeCategories || [], rules, accounts: ex.accounts || [] }) : null;
            if (!q) return tr('Write it the way you would say it, e.g. "Tea 20 cash yesterday".');
            return `${tr('I read')}: ${[q.party || q.what, inr(q.amount), q.category, q.accountName, q.daysAgo ? (q.daysAgo === 1 ? tr('yesterday') : trf('{n} days ago', { n: q.daysAgo })) : ''].filter(Boolean).join(' · ')}`;
          })()}</Small>
          <Row style={{ gap: 8 }}>
            <View style={{ flex: 1 }}><Btn title="Cancel" kind="ghost" onPress={() => { setQuickOpen(false); setQuickText(''); }} /></View>
            <View style={{ flex: 1.4 }}><Btn title="Use" onPress={() => applyQuick(quickText)} /></View>
          </Row>
        </Sheet>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['left', 'right']}>
      <Backdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* Every choice is a dropdown, two to a row; it scrolls only when a split has many parts. */}
        <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">

          <Row style={{ alignItems: 'center', gap: 8, marginBottom: 8 }}>
            {t.ios ? (
              <View style={{ flex: 1 }}>
                <IosSegmented accessibilityLabel="Type" options={TYPES.map(({ key, label }) => [key, label])} value={typeKey} onChange={pickType} oneLine />
              </View>
            ) : (
            <Row style={{ ...glassBox(t, { radius: 99 }), flex: 1, padding: 4 }}>
              {TYPES.map(({ key, label }) => {
                const on = typeKey === key;
                const c = key === 'spend' ? t.danger : key === 'income' ? t.ok : t.accent;
                return (
                  <Pressable accessibilityRole="button" key={key} onPress={() => pickType(key)} style={{
                    flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 99,
                    backgroundColor: on ? c : 'transparent',
                  }}>
                    <Text numberOfLines={1} style={{ color: on ? BRAND.white : t.textDim, fontWeight: '700', fontSize: t.fs(14) }}>{label}</Text>
                  </Pressable>
                );
              })}
            </Row>
            )}
            {!!edit && (
              <Pressable accessibilityRole="button" onPress={remove} hitSlop={10} accessibilityLabel={tr('Delete entry')}
                style={{ ...pill(22), width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: t.fs(17) }}>🗑️</Text>
              </Pressable>
            )}
          </Row>

          {/* Amount: big and centred. */}
          <View style={{ alignItems: 'center', marginTop: 14, marginBottom: 16 }}>
            <Text style={{ color: t.textDim, fontSize: t.fs(13) }}>{tr('Amount')}</Text>
            <Row style={{ alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Text style={{ fontSize: t.fs(40), color: tone, fontWeight: '800' }}>₹</Text>
              <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel="0"
                value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={t.border}
                autoFocus={!edit && !seed.amount}
                style={{ minWidth: 80, fontSize: t.fs(52), fontWeight: '800', color: t.text, paddingVertical: 2, letterSpacing: -1, textAlign: 'center' }}
              />
            </Row>
            <View style={{ height: 3, width: 96, borderRadius: 2, backgroundColor: tone, marginTop: 2 }} />
            {/* Sums: type 120+45+30 (the + button adds the sign the number keypad lacks); the total is saved. */}
            <Row style={{ alignItems: 'center', gap: 10, marginTop: 6 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={tr('Add another amount')} onPress={() => setAmount((a) => (a && !/[+-]$/.test(a) ? `${a}+` : a))} hitSlop={6}
                style={{ minWidth: 44, minHeight: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', ...pill(18) }}>
                <Text style={{ color: t.ios ? t.iosTok.blue : t.accentText, fontWeight: '800', fontSize: t.fs(18) }}>+</Text>
              </Pressable>
              {isAmountSum(amount) && Number.isFinite(parseAmountExpr(amount)) && <Text accessibilityLiveRegion="polite" style={{ color: t.textDim, fontWeight: '700', fontSize: t.fs(15) }}>= {inr(parseAmountExpr(amount))}</Text>}
            </Row>
          </View>

          {(fromSeedSms || fromSeedStmt) && <Small numberOfLines={2} style={{ marginBottom: 6, fontStyle: 'italic' }}>{fromSeedStmt ? '🧾' : '📩'} {seed.raw}</Small>}
          {isRefundRow && <Small style={{ marginBottom: 6, color: t.okText }}>↩️ A refund: this amount is taken off {category || 'the payment\'s category'}, not counted as income.</Small>}

          {/* Faster entry: say or type it, scan the bill, or one tap on a favourite. */}
          {type !== 'transfer' && !isRefundRow && (
            <Row style={{ gap: 8, marginBottom: 10 }}>
              <Pressable accessibilityRole="button" onPress={listen} disabled={!!busy} style={{ ...pill(99), flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40 }}>
                {busy === 'listen' ? <ActivityIndicator size="small" color={t.accent} /> : <Text style={{ fontSize: t.fs(15) }}>🎤</Text>}
                <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(13) }}>Say it</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setQuickOpen(true)} disabled={!!busy} style={{ ...pill(99), flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40 }}>
                <Text style={{ fontSize: t.fs(15) }}>⌨️</Text>
                <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(13) }}>Type it</Text>
              </Pressable>
              {(type === 'spend' || type === 'income') && (
                <Pressable accessibilityRole="button" accessibilityLabel={tr('Payment screenshot')} onPress={readShot} disabled={!!busy} style={{ ...pill(99), flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40 }}>
                  {busy === 'shot' ? <ActivityIndicator size="small" color={t.accent} /> : <Text style={{ fontSize: t.fs(15) }}>🧾</Text>}
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(13) }} numberOfLines={1}>{tr('UPI shot')}</Text>
                </Pressable>
              )}
              {type === 'spend' && (
                <Pressable accessibilityRole="button" onPress={scanBill} disabled={!!busy} style={{ ...pill(99), flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40 }}>
                  {busy === 'scan' ? <ActivityIndicator size="small" color={t.accent} /> : <Text style={{ fontSize: t.fs(15) }}>📷</Text>}
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(13) }}>Scan bill</Text>
                </Pressable>
              )}
            </Row>
          )}
          {!edit && type === 'spend' && favourites.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
              {favourites.map((f) => (
                <Pressable accessibilityRole="button" key={f.id} onPress={() => applyFavourite(f)} onLongPress={() => removeFavourite(f)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 99, backgroundColor: blend(t.accent, 0.12, t.surface), borderWidth: 1, borderColor: t.accent }}>
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(13) }} numberOfLines={1}>⭐ {f.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {type === 'transfer' ? (
            <Row style={{ gap: 10 }}>
              {col(<OptionPicker label={billPay ? 'Paid from' : 'From account'} source={SOURCES.account} value={account} onChange={pickAccount} placeholder="Choose" />)}
              {col(<OptionPicker label={billPay ? 'Card or bill paid' : 'To account'} source={SOURCES.account} value={toAccount} onChange={(v) => { setToAccount(v); if (isBillPayment({ type: 'transfer', toAccount: v }, ex.accounts)) setBillPay(true); }} placeholder="Choose" />)}
            </Row>
          ) : (
            <>
              <Field label={type === 'spend' ? 'Paid to' : 'Received from'} value={party} onChangeText={(v) => { setParty(v); setRemembered(false); }}
                onEndEditing={() => applyRemembered()}
                placeholder={type === 'spend' ? 'Shop, person or bill' : 'Employer, friend...'} />
              {remembered && <Small style={{ marginTop: -8, marginBottom: 8, color: t.accentText }}>🧠 Category filled from the last time you paid {party.trim() || 'them'}.</Small>}
              {type === 'spend' ? (
                <>
                  <Row style={{ gap: 10, alignItems: 'flex-end' }}>
                    {col(<OptionPicker label="Account" source={SOURCES.account} value={account} onChange={pickAccount} placeholder={fromSeedSms && seed.accountHint ? trf('Choose your {bank} account', { bank: seed.accountHint }) : (ex.accounts[0]?.name || 'Choose')} />)}
                    {splitting
                      ? <View style={{ flex: 1, marginBottom: 12 }}>{toggle('Split into categories', splitOn, setSplitOn, t.accent)}</View>
                      : col(<OptionPicker label="Main category" source={SOURCES.mainCategory} value={main} onChange={setMain} placeholder="Choose" />)}
                  </Row>
                  {splitting ? (
                    <View style={{ marginBottom: 6 }}>
                      {parts.map((p, i) => (
                        <View key={p.key} style={{ ...glassBox(t, { radius: 22 }), padding: 12, paddingBottom: 2, marginBottom: 10 }}>
                          <Row style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <Text style={{ color: t.textDim, fontWeight: '700', fontSize: t.fs(12) }}>Part {i + 1}</Text>
                            {parts.length > 2 && (
                              <Pressable accessibilityRole="button" onPress={() => setParts((ps) => ps.filter((_, j) => j !== i))} hitSlop={10} accessibilityLabel={`Remove part ${i + 1}`}>
                                <Text style={{ color: t.dangerText, fontWeight: '700' }}>✕ Remove</Text>
                              </Pressable>
                            )}
                          </Row>
                          <Row style={{ gap: 10 }}>
                            {col(<OptionPicker label="Category" source={categorySource} value={p.category} onChange={(v) => setPart(i, { category: v })} placeholder="Choose" />)}
                            {col(<Field label="Amount" keyboardType="decimal-pad" value={p.amount} onChangeText={(v) => setPart(i, { amount: v })} placeholder="0" />)}
                          </Row>
                          <Row style={{ gap: 10 }}>
                            {col(<OptionPicker label="Main category" source={SOURCES.mainCategory} value={p.main} onChange={(v) => setPart(i, { main: v })} placeholder="Choose" />)}
                            {col(<OptionPicker label="Sub-category" source={SOURCES.subCategoryList} value={p.sub} onChange={(v) => setPart(i, { sub: v, superSub: null })} placeholder="Choose" />)}
                          </Row>
                          <Row style={{ gap: 10 }}>
                            {col(<OptionPicker label="Super sub-category" source={SOURCES.superSubList} value={p.superSub} onChange={(v) => setPart(i, { superSub: v })} placeholder="Choose" />)}
                          </Row>
                          <OptionPicker label="Tags" source={SOURCES.tag} value={p.tags || []} onChange={(v) => setPart(i, { tags: v })} multi placeholder="None" />
                          {/* Each part can be on its own day, in another month too. */}
                          <DateTimeField label={tr('Date')} mode="date" value={p.at || at} onChange={(v) => v && setPart(i, { at: new Date(v).toISOString() })} />
                        </View>
                      ))}
                      {/* Spread over months: equal parts, one a month from this date (a yearly fee or premium counted month by month). */}
                      <Row style={{ gap: 10, alignItems: 'flex-end', marginBottom: 8 }}>
                        <View style={{ flex: 1 }}><Field label="Spread over (months)" keyboardType="number-pad" value={spreadN} onChangeText={(v) => setSpreadN(v.replace(/[^0-9]/g, '').slice(0, 2))} placeholder="12" /></View>
                        <Btn kind="soft" title="Spread" style={{ marginBottom: 12 }} onPress={() => {
                          const ps = spreadParts(parseAmountExpr(amount), spreadN, at, { main: parts[0]?.main || main, category: parts[0]?.category || category, sub: parts[0]?.sub || sub, tags: parts[0]?.tags || tags });
                          if (!ps.length) return alertTr(tr('Enter the amount and 2 to 60 months'));
                          setParts(ps.map((p) => ({ ...p, key: uid() })));
                        }} />
                      </Row>
                      <Row style={{ alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Btn kind="soft" title="＋ Add part" onPress={() => setParts((ps) => [...ps, { ...emptyPart(), amount: left > 0 ? String(left) : '' }])} />
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ color: Math.abs(left) < 0.005 ? t.ok : t.danger, fontWeight: '800' }}>
                            {Math.abs(left) < 0.005 ? '✓ Fully split' : left > 0 ? `${inr(left)} left to assign` : `${inr(-left)} too much`}
                          </Text>
                          {left > 0.004 && (
                            <Pressable accessibilityRole="button" onPress={() => {
                              // Put what is left in the last part that has no amount yet, else add it to the last part.
                              const empty = parts.findIndex((p) => !(parseAmountInput(p.amount) > 0));
                              const i = empty >= 0 ? empty : parts.length - 1;
                              setPart(i, { amount: String(Math.round(((parseAmountInput(parts[i].amount) || 0) + left) * 100) / 100) });
                            }} hitSlop={8}>
                              <Text style={{ color: t.accentText, fontWeight: '700', fontSize: t.fs(12) }}>Put the rest in {parts.some((p) => !(parseAmountInput(p.amount) > 0)) ? 'the empty part' : 'the last part'}</Text>
                            </Pressable>
                          )}
                        </View>
                      </Row>
                    </View>
                  ) : (
                    <>
                      <Row style={{ gap: 10 }}>
                        {col(<OptionPicker label="Category" source={categorySource} value={category} onChange={setCategory} placeholder="Choose" />)}
                        {col(<OptionPicker label="Sub-category" source={SOURCES.subCategoryList} value={sub} onChange={setSub} placeholder="Choose" />)}
                      </Row>
                      {(() => {
                        // What is left of this category's limit (else of its Needs / Wants limit) this month, after this entry.
                        if (type !== 'spend' || !isExpense || isRefundRow) return null;
                        const l = limitLeftFor(ex, { category, main, amount: parseAmountExpr(amount) || 0, at, editingId: edit?.id || null });
                        if (!l) return null;
                        return (
                          <Text accessibilityLiveRegion="polite" style={{ color: l.over ? t.dangerText : t.textDim, fontWeight: l.over ? '700' : '500', fontSize: t.fs(13), marginTop: -4, marginBottom: 10 }}>
                            {l.over ? trf('{name}: {amt} over this month\'s limit of {limit}', { name: l.name, amt: inr(-l.left), limit: inr(l.limit) }) : trf('{name}: {amt} left this month', { name: l.name, amt: inr(l.left) })}
                          </Text>
                        );
                      })()}
                    </>
                  )}
                  {!splitting && !isRefundRow && (
                    <Pressable accessibilityRole="button" onPress={() => {
                      // Start the split from what is already chosen: the first part takes this category.
                      setParts((ps) => [{ ...ps[0], main: ps[0].main || main, category: ps[0].category || category, sub: ps[0].sub || sub, tags: ps[0].tags?.length ? ps[0].tags : tags }, ...ps.slice(1)]);
                      setSplitOn(true);
                    }} hitSlop={6} style={{ alignSelf: 'flex-start', marginTop: -4, marginBottom: 10 }}>
                      <Text style={{ color: t.accentText, fontWeight: '700' }}>✂️ Split into categories</Text>
                    </Pressable>
                  )}
                  <Row style={{ gap: 10, alignItems: 'flex-end' }}>
                    {/* Split: each part has its own tags (above), so the payment-wide picker is hidden. */}
                    {!splitting && <View style={{ flex: 1.3 }}><OptionPicker label="Tags" source={SOURCES.tag} value={tags} onChange={setTags} multi placeholder="None" /></View>}
                    <View style={{ flex: 1.7, flexDirection: 'row', marginBottom: 12 }}>
                      {toggle('Expense', isExpense, setIsExpense, t.ok)}
                      {toggle('Monthly', repeats, setRepeats, t.accent)}
                    </View>
                  </Row>
                  {!splitting && !isRefundRow && (
                    <View style={{ marginBottom: 8 }}>
                      <Field label="Split with (names, separated by commas)" value={peopleText} onChangeText={setPeopleText} placeholder="Ravi, Asha" autoCapitalize="words" />
                      {people.length > 0 && (
                        <>
                          <Small style={{ marginBottom: 6 }}>Who paid</Small>
                          <Segmented style={{ marginBottom: 6 }} value={payer} onChange={setPaidBy}
                            options={[{ key: 'me', label: 'I paid' }, ...people.map((p) => ({ key: p, label: p }))]} />
                          <Small>{trf('Equal split between {n} people: {amt} each.', { n: people.length + 1, amt: inr(buildShared(parseAmountExpr(amount) || 0, people, 'me').shared?.shares.me || 0) })}</Small>
                        </>
                      )}
                    </View>
                  )}
                  {!isExpense && <Small style={{ color: t.warnText, marginTop: -6 }}>Not counted: kept in the list but left out of totals.</Small>}
                  {!splitting && !isRefundRow && (
                    <Pressable accessibilityRole="button" onPress={saveFavourite} hitSlop={6} style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                      <Text style={{ color: t.accentText, fontWeight: '700' }}>☆ Save as a favourite (one tap next time)</Text>
                    </Pressable>
                  )}
                </>
              ) : (
                <Row style={{ gap: 10 }}>
                  {col(<OptionPicker label="Account" source={SOURCES.account} value={account} onChange={pickAccount} placeholder={fromSeedSms && seed.accountHint ? trf('Choose your {bank} account', { bank: seed.accountHint }) : (ex.accounts[0]?.name || 'Choose')} />)}
                  {col(<OptionPicker label="Category" source={categorySource} value={category} onChange={setCategory} placeholder="Choose" />)}
                </Row>
              )}
            </>
          )}
          {type !== 'transfer' && !splitting && (paidAt || nearMonthEnd(new Date(at), 7)) && (
            <Pressable accessibilityRole="button" onPress={() => {
              if (paidAt) { setAt(paidAt); setPaidAt(null); } else { setPaidAt(at); setAt(firstOfNextMonth(at)); }
            }} style={{ ...glassBox(t, { radius: 16 }), padding: 12, marginTop: 4, marginBottom: 8, minHeight: 48, justifyContent: 'center' }}>
              <Text style={{ color: t.text, fontWeight: '700' }}>{paidAt
                ? trf('Counted in {month}', { month: new Date(at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) })
                : trf('Count in next month ({month})', { month: new Date(firstOfNextMonth(at)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) })}</Text>
              <Small>{paidAt
                ? trf('Paid on {date}. Tap to count it in the month it was paid.', { date: new Date(paidAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) })
                : tr('For a month-end payment that belongs to next month (rent, school fee). It keeps the day it was paid.')}</Small>
            </Pressable>
          )}
        </KeyboardScroll>

        <View style={{
          backgroundColor: t.bg, paddingHorizontal: 12, paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 12) + 8, flexDirection: 'row', alignItems: 'center', gap: 10,
        }}>
          {!edit && (
            t.ios
              ? <IosButton style={{ flex: 1 }} kind="plain" title="Save & add another" onPress={() => handleSave(true)} />
              : <Btn style={{ flex: 1, minHeight: 56, borderRadius: 18 }} kind="soft" title="Save & add another" onPress={() => handleSave(true)} />
          )}
          {t.ios
            ? <IosButton style={{ flex: 1.3 }} title={edit ? 'Save changes' : 'Save'} onPress={() => handleSave(false)} />
            : <Btn style={{ flex: 1.3, minHeight: 56, borderRadius: 18 }} kind={type === 'spend' ? 'ok' : 'primary'} title={edit ? '✓ Save changes' : '✓ Save'} onPress={() => handleSave(false)} />}
        </View>
      </KeyboardAvoidingView>

      <Sheet visible={quickOpen} onClose={() => setQuickOpen(false)} title="Say or type it">
        <P dim>Write it the way you would say it. Tap the 🎤 on your keyboard to speak instead of typing.</P>
        <Field label="Entry" value={quickText} onChangeText={setQuickText} autoFocus placeholder="200 for tea at office" returnKeyType="done" onSubmitEditing={() => applyQuick(quickText)} />
        <Small style={{ marginBottom: 10 }}>Examples: "spent 1.5k on petrol" · "450 to Ravi for vegetables" · "received 5000 salary"</Small>
        <Btn title="Fill in" onPress={() => applyQuick(quickText)} />
      </Sheet>
    </SafeAreaView>
  );
}
