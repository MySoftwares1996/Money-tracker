/*
 * Asset-class definitions: the fields each class has, which ones show on the
 * holding card, and when CAGR is meaningful. Forms and lists are generated from this.
 */

const OTHER_TYPES = [
  'PPF', 'NPS', 'Fixed Deposit (FD)', 'Recurring Deposit (RD)', 'Corporate FD',
  'Bonds / Debentures', 'NSC', 'KVP', 'Sukanya Samriddhi (SSY)',
  'Senior Citizen Savings (SCSS)', 'Post Office MIS', 'Post Office Time Deposit',
  'REIT / InvIT', 'Crypto', 'Unlisted / Pre-IPO shares', 'ULIP / Endowment policy',
  'Savings / Cash', 'P2P lending', 'Chit fund', 'Loan given', 'Gratuity', 'Other',
];

/** Types funded by repeated contributions, where a simple CAGR would understate returns. */
const CONTRIBUTORY = ['PPF', 'NPS', 'Recurring Deposit (RD)', 'Sukanya Samriddhi (SSY)', 'ULIP / Endowment policy', 'Savings / Cash', 'Chit fund', 'Gratuity'];

/** The price-source fields stay out of the form until a refresh needs help, or you have already set them. */
const needsPriceHelp = (it) => !!(it && (it.priceIssue || it.priceMode === 'Manual only' || (it.symbol && !it.symbolAuto)));
const fundNeedsHelp = (it) => !!(it && (it.priceIssue || it.schemeCode));

const CATEGORIES = [
  {
    id: 'stocks', label: 'Stocks', tab: 'Stocks', icon: 'stocks', singular: 'stock', titleKey: 'name', colorKey: 'c1', cagr: () => true,
    blurb: 'Equity shares held in your demat accounts.',
    fields: [
      { key: 'name', label: 'Company / symbol', short: 'Stock', type: 'text', required: true, card: true, placeholder: 'e.g. RELIANCE' },
      { key: 'symbol', label: 'Price symbol', type: 'text', showWhen: needsPriceHelp, placeholder: 'e.g. INFY, or 543976.BO', hint: 'NSE ticker, or the 6-digit BSE code with .BO. You can list several separated by commas' },
      { key: 'priceMode', label: 'Live price', type: 'select', showWhen: needsPriceHelp, options: ['Automatic', 'Manual only'], hint: 'Choose Manual only if the free feed shows a wrong price for this stock' },
      { key: 'exchange', more: true, label: 'Exchange', type: 'select', options: ['NSE', 'BSE', 'NASDAQ', 'NYSE', 'Other'], card: true },
      { key: 'qty', label: 'Quantity', short: 'Qty', type: 'number', required: true, card: true, step: 'any' },
      { key: 'avgPrice', label: 'Avg. buy price (₹)', short: 'Avg price', type: 'number', required: true, card: true, money: true, step: 'any' },
      { key: 'currentPrice', label: 'Current price (₹)', short: 'Price', type: 'number', card: true, money: true, inline: true, step: 'any', hint: 'Blank = use buy price' },
      { key: 'sector', more: true, label: 'Sector', type: 'text', card: true },
      { key: 'buyDate', more: true, label: 'First buy date', type: 'date' },
      { key: 'broker', more: true, label: 'Broker / demat', type: 'text' },
      { key: 'lots', more: true, label: 'Purchase history', type: 'lots', hint: 'Every buy with its date. Quantity and average price are worked out from these, and XIRR is calculated.' },
      { key: 'notes', more: true, label: 'Notes', type: 'textarea' },
    ],
  },
  {
    id: 'mf', label: 'Mutual Funds', tab: 'Funds', icon: 'funds', singular: 'mutual fund', titleKey: 'scheme', colorKey: 'c2', cagr: (it) => it.mode === 'Lump sum',
    blurb: 'SIP and lump-sum mutual fund investments.',
    fields: [
      { key: 'scheme', label: 'Scheme name', short: 'Scheme', type: 'text', required: true, card: true, placeholder: 'e.g. Parag Parikh Flexi Cap – Direct Growth' },
      { key: 'schemeCode', label: 'AMFI scheme code', type: 'text', showWhen: fundNeedsHelp, placeholder: 'Optional, for live NAV (from mfapi.in)' },
      { key: 'amc', more: true, label: 'AMC', type: 'text' },
      { key: 'fundType', more: true, label: 'Category', type: 'select', card: true, options: ['Equity – Large cap', 'Equity – Mid cap', 'Equity – Small cap', 'Equity – Flexi / Multi cap', 'ELSS (tax saver)', 'Index fund / ETF', 'Hybrid', 'Debt', 'Liquid / Overnight', 'International', 'Other'] },
      { key: 'mode', more: true, label: 'Mode', type: 'select', options: ['SIP', 'Lump sum', 'SIP + Lump sum'], card: true },
      { key: 'invested', label: 'Amount invested (₹)', type: 'number', required: true, money: true, step: 'any' },
      { key: 'units', label: 'Units held', short: 'Units', type: 'number', card: true, step: 'any' },
      { key: 'nav', label: 'Current NAV (₹)', short: 'NAV', type: 'number', card: true, money: true, inline: true, step: 'any', hint: 'Value = units × NAV' },
      { key: 'sipAmount', more: true, label: 'Monthly SIP (₹)', type: 'number', money: true, step: 'any' },
      { key: 'sipDay', more: true, label: 'SIP date (day of month)', type: 'number', min: 1, max: 31 },
      { key: 'folio', more: true, label: 'Folio number', type: 'text' },
      { key: 'lots', label: 'Purchase history', type: 'lots', hint: 'Each purchase with its date, amount, units and NAV. Used for XIRR and the purchase-wise view.' },
      { key: 'startDate', more: true, label: 'Start date', type: 'date' },
      { key: 'notes', more: true, label: 'Notes', type: 'textarea' },
    ],
  },
  {
    id: 'metals', label: 'Gold & Silver', tab: 'Gold', icon: 'gold', singular: 'gold / silver holding', titleKey: 'description', colorKey: 'c3', cagr: () => true,
    blurb: 'Physical, digital and paper gold, silver and platinum. Set today\'s rates once and every holding is revalued.',
    fields: [
      { key: 'description', label: 'Description', type: 'text', required: true, card: true, placeholder: 'e.g. Wedding necklace' },
      { key: 'metal', label: 'Metal', type: 'select', options: ['Gold', 'Silver', 'Platinum'], required: true, card: true },
      { key: 'form', more: true, label: 'Form', type: 'select', card: true, options: ['Jewellery', 'Coin / Bar', 'Digital gold', 'Sovereign Gold Bond (SGB)', 'Gold / Silver ETF', 'Gold / Silver mutual fund'] },
      { key: 'purity', label: 'Purity', type: 'select', card: true, options: ['Fine (24K / 999)', '22K (916)', '18K (750)', '14K (585)', 'Sterling silver (925)'] },
      { key: 'grossWeight', label: 'Gross weight (g)', short: 'g gross', type: 'number', card: true, step: 'any', hint: 'Total weight including stones or other parts' },
      { key: 'netWeight', label: 'Net weight (g)', short: 'g net', type: 'number', card: true, step: 'any', hint: 'Metal only. Value is worked out on this; if blank, gross weight is used' },
      { key: 'purchasePrice', label: 'Total purchase cost (₹)', type: 'number', money: true, step: 'any', hint: 'Optional. Without it the gain is not shown' },
      { key: 'currentValue', more: true, label: 'Current value override (₹)', type: 'number', money: true, step: 'any', hint: 'Optional. Leave blank to value at net weight × rate × purity' },
      { key: 'purchaseDate', more: true, label: 'Purchase date', type: 'date' },
      { key: 'location', more: true, label: 'Kept at / platform', type: 'text', placeholder: 'e.g. Bank locker, RBI Retail Direct' },
      { key: 'notes', more: true, label: 'Notes', type: 'textarea' },
    ],
  },
  {
    id: 'property', label: 'Property', tab: 'Property', icon: 'property', singular: 'property', titleKey: 'name', colorKey: 'c4', cagr: () => true,
    blurb: 'Houses, flats, plots and land. Home loans are subtracted to give net equity.',
    fields: [
      { key: 'name', label: 'Property name', short: 'Property', type: 'text', required: true, card: true, placeholder: 'e.g. 2BHK, Whitefield' },
      { key: 'propType', more: true, label: 'Type', type: 'select', card: true, options: ['Residential – Flat', 'Residential – House / Villa', 'Plot / Land', 'Agricultural land', 'Commercial', 'Under construction'] },
      { key: 'location', more: true, label: 'Location', type: 'text', card: true },
      { key: 'purchasePrice', label: 'Purchase price (₹)', type: 'number', required: true, money: true, step: 'any' },
      { key: 'otherCosts', more: true, label: 'Stamp duty, registration & other costs (₹)', type: 'number', money: true, step: 'any' },
      { key: 'marketValue', label: 'Current market value (₹)', short: 'Market value', type: 'number', money: true, inline: true, card: true, step: 'any' },
      { key: 'loanOutstanding', more: true, label: 'Loan outstanding (₹)', type: 'number', money: true, step: 'any' },
      { key: 'emi', more: true, label: 'Monthly EMI (₹)', type: 'number', money: true, step: 'any' },
      { key: 'rent', more: true, label: 'Monthly rental income (₹)', type: 'number', money: true, step: 'any' },
      { key: 'purchaseDate', more: true, label: 'Purchase date', type: 'date' },
      { key: 'notes', more: true, label: 'Notes', type: 'textarea' },
    ],
    
  },
  {
    id: 'epf', label: 'EPFO', tab: 'EPF', icon: 'epf', singular: 'EPF account', titleKey: 'employer', colorKey: 'c5',
    blurb: 'Employees\' Provident Fund (incl. VPF). Copy figures from your EPFO passbook. EPS (pension) is shown for reference but not counted in value.',
    fields: [
      { key: 'employer', label: 'Employer / establishment', short: 'Employer', type: 'text', required: true, card: true },
      { key: 'uan', more: true, label: 'UAN', type: 'text', card: true },
      { key: 'memberId', more: true, label: 'Member ID', type: 'text' },
      { key: 'employeeShare', label: 'Employee share incl. VPF (₹)', short: 'Your share', type: 'number', required: true, money: true, card: true, step: 'any' },
      { key: 'employerShare', label: 'Employer share (₹)', short: 'Employer share', type: 'number', money: true, card: true, step: 'any' },
      { key: 'interest', label: 'Interest earned (₹)', short: 'Interest', type: 'number', money: true, card: true, step: 'any', hint: 'Total interest credited so far' },
      { key: 'epsBalance', more: true, label: 'Pension (EPS) contribution (₹)', type: 'number', money: true, step: 'any' },
      { key: 'monthlyEmployee', more: true, label: 'Monthly employee contribution (₹)', type: 'number', money: true, step: 'any' },
      { key: 'monthlyEmployer', more: true, label: 'Monthly employer contribution (₹)', type: 'number', money: true, step: 'any' },
      { key: 'rate', more: true, label: 'Interest rate (% p.a.)', type: 'number', step: 'any', placeholder: '8.25' },
      { key: 'joinDate', more: true, label: 'Date of joining', type: 'date' },
      { key: 'asOn', more: true, label: 'Passbook as on', short: 'As on', type: 'date', card: true },
      { key: 'status', more: true, label: 'Status', type: 'select', options: ['Active', 'Previous employer – not transferred', 'Transferred', 'Withdrawn'], card: true },
      { key: 'notes', more: true, label: 'Notes', type: 'textarea' },
    ],
  },
  {
    id: 'others', label: 'Others', tab: 'Others', icon: 'others', singular: 'investment', titleKey: 'name', colorKey: 'c6', cagr: (it) => !it.monthly && !CONTRIBUTORY.includes(it.type),
    blurb: 'PPF, NPS, FD, RD, bonds, small-savings schemes, crypto, REITs, insurance policies, cash and anything else.',
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true, card: true, placeholder: 'e.g. SBI PPF' },
      { key: 'type', label: 'Type', type: 'select', options: OTHER_TYPES, required: true, card: true },
      { key: 'institution', more: true, label: 'Bank / institution', short: 'Institution', type: 'text', card: true },
      { key: 'invested', label: 'Amount invested (₹)', type: 'number', required: true, money: true, step: 'any' },
      { key: 'currentValue', label: 'Current value (₹)', short: 'Value', type: 'number', money: true, inline: true, step: 'any', hint: 'FD / NSC / KVP / bonds: leave blank to estimate from rate & start date' },
      { key: 'rate', more: true, label: 'Interest rate (% p.a.)', short: 'Rate', type: 'number', card: true, step: 'any' },
      { key: 'startDate', more: true, label: 'Start date', type: 'date' },
      { key: 'maturityDate', more: true, label: 'Maturity date', short: 'Matures', type: 'date', card: true },
      { key: 'monthly', more: true, label: 'Monthly contribution (₹)', type: 'number', money: true, step: 'any', hint: 'For RD, NPS, PPF etc.' },
      { key: 'accountNo', more: true, label: 'Account / policy no.', type: 'text' },
      { key: 'nominee', more: true, label: 'Nominee', type: 'text' },
      { key: 'notes', more: true, label: 'Notes', type: 'textarea' },
    ],
  },
];

/** Icons the bottom tab bar can draw (see src/components/TabIcon.js), including the Dashboard's. */
const TAB_ICONS = ['dashboard', 'stocks', 'funds', 'gold', 'property', 'epf', 'others', 'camera', 'plus', 'restore'];

module.exports = { CATEGORIES, OTHER_TYPES, CONTRIBUTORY, TAB_ICONS };
