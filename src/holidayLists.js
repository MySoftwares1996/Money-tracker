/**
 * Government holiday lists, as notified, for the Calendar (calendarExtras.js holidaysFor). Each row is
 * [month-day, name, tentative]: tentative marks a date that follows the moon and may move by a day when it is sighted.
 * A year that is not here has not been notified yet (each list comes out around December for the next year).
 *
 *   central: Department of Personnel & Training (DoPT), holidays for Central Government offices in Delhi / New Delhi:
 *            2026 - O.M. F.No.12/2/2023-JCA dated 03.07.2025, with Dr. B.R. Ambedkar's birthday declared by order
 *            dated 09.04.2026; 2027 - O.M. dated 16.07.2026.
 *   ap:      Government of Andhra Pradesh, G.O.Rt.No.2276 GA (Poll.B) Dept dated 04.12.2025 (general holidays, 2026).
 *   tg:      Government of Telangana, G.O.Rt.No.1715 GA (Spl.E) Dept dated 06.12.2025 (general holidays, 2026).
 * When a new list comes out, add its year here (and its new names to i18nNew.js).
 */
export const HOLIDAY_LISTS = {
  central: {
    label: 'Central govt',
    years: {
      2026: [
        ['01-26', 'Republic Day'], ['03-04', 'Holi'], ['03-21', 'Ramzan (Id-ul-Fitr)', true], ['03-26', 'Sri Rama Navami'], ['03-31', 'Mahavir Jayanti'],
        ['04-03', 'Good Friday'], ['04-14', 'Ambedkar Jayanti'], ['05-01', 'Buddha Purnima'], ['05-27', 'Bakrid (Id-ul-Zuha)', true],
        ['06-26', 'Muharram', true], ['08-15', 'Independence Day'], ['08-26', 'Milad-un-Nabi', true], ['09-04', 'Sri Krishna Ashtami (Janmashtami)'],
        ['10-02', 'Gandhi Jayanti'], ['10-20', 'Vijaya Dasami (Dussehra)'], ['11-08', 'Deepavali (Diwali)'], ['11-24', 'Guru Nanak Jayanti'], ['12-25', 'Christmas'],
      ],
      2027: [
        ['01-26', 'Republic Day'], ['03-10', 'Ramzan (Id-ul-Fitr)', true], ['03-23', 'Holi'], ['03-26', 'Good Friday'], ['04-15', 'Sri Rama Navami'],
        ['04-19', 'Mahavir Jayanti'], ['05-17', 'Bakrid (Id-ul-Zuha)', true], ['05-20', 'Buddha Purnima'], ['06-16', 'Muharram', true],
        ['08-15', 'Independence Day'], ['08-15', 'Milad-un-Nabi', true], ['08-25', 'Sri Krishna Ashtami (Janmashtami)'], ['10-02', 'Gandhi Jayanti'],
        ['10-09', 'Vijaya Dasami (Dussehra)'], ['10-29', 'Deepavali (Diwali)'], ['11-14', 'Guru Nanak Jayanti'], ['12-25', 'Christmas'],
      ],
    },
  },
  ap: {
    label: 'Andhra Pradesh',
    years: {
      2026: [
        ['01-14', 'Bhogi'], ['01-15', 'Makara Sankranti'], ['01-16', 'Kanuma'], ['01-26', 'Republic Day'], ['02-15', 'Maha Shivaratri'],
        ['03-03', 'Holi'], ['03-19', 'Ugadi'], ['03-20', 'Ramzan (Id-ul-Fitr)', true], ['03-27', 'Sri Rama Navami'], ['04-03', 'Good Friday'],
        ['04-05', 'Babu Jagjivan Ram Jayanti'], ['04-14', 'Ambedkar Jayanti'], ['05-27', 'Bakrid (Id-ul-Zuha)', true], ['06-25', 'Muharram', true],
        ['08-15', 'Independence Day'], ['08-25', 'Milad-un-Nabi', true], ['09-04', 'Sri Krishna Ashtami (Janmashtami)'], ['09-14', 'Vinayaka Chavithi'],
        ['10-02', 'Gandhi Jayanti'], ['10-18', 'Durgashtami'], ['10-20', 'Vijaya Dasami (Dussehra)'], ['11-08', 'Deepavali (Diwali)'], ['12-25', 'Christmas'],
      ],
    },
  },
  tg: {
    label: 'Telangana',
    years: {
      2026: [
        ['01-14', 'Bhogi'], ['01-15', 'Makara Sankranti'], ['01-26', 'Republic Day'], ['02-15', 'Maha Shivaratri'], ['03-03', 'Holi'],
        ['03-19', 'Ugadi'], ['03-21', 'Ramzan (Id-ul-Fitr)', true], ['03-22', 'Day after Ramzan', true], ['03-27', 'Sri Rama Navami'],
        ['04-03', 'Good Friday'], ['04-05', 'Babu Jagjivan Ram Jayanti'], ['04-14', 'Ambedkar Jayanti'], ['05-27', 'Bakrid (Id-ul-Zuha)', true],
        ['06-02', 'Telangana Formation Day'], ['06-26', 'Muharram', true], ['08-10', 'Bonalu'], ['08-15', 'Independence Day'],
        ['09-04', 'Sri Krishna Ashtami (Janmashtami)'], ['09-14', 'Vinayaka Chavithi'], ['10-02', 'Gandhi Jayanti'], ['10-18', 'Saddula Bathukamma'],
        ['10-20', 'Vijaya Dasami (Dussehra)'], ['10-21', 'Day after Vijaya Dasami'], ['11-08', 'Deepavali (Diwali)'], ['11-24', 'Kartika Purnima / Guru Nanak Jayanti'],
        ['12-25', 'Christmas'], ['12-26', 'Boxing Day'],
      ],
    },
  },
};

export const HOLIDAY_LIST_KEYS = Object.keys(HOLIDAY_LISTS);
/** What a new phone shows: the Central Government list (states are chosen on the Calendar). */
export const DEFAULT_LISTS = ['central'];
