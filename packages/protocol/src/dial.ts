// Which numbers On Hold will call (safety.md, "Who can be called"): the
// server checks every number at the moment it dials, and a refused number
// gets one plain line saying why. The rules live in the server; the reasons
// are shared here so every screen says the same thing.

export type DialRule =
  | 'not_a_number' // not a phone number at all
  | 'outside_us_canada' // outside +1, or a +1 number of another country
  | 'emergency_or_n11' // 911 and the other three-digit service codes
  | 'premium' // premium-rate numbers
  | 'special_use' // personal, government and other non-geographic codes
  | 'not_toll_free' // a typed number that is not toll-free
  | 'tax_benefits_bank' // tax, benefits and bank lines
  | 'not_on_list'; // a number that is not on the list of customer-service lines

export const DIAL_RULES: readonly DialRule[] = [
  'not_a_number',
  'outside_us_canada',
  'emergency_or_n11',
  'premium',
  'special_use',
  'not_toll_free',
  'tax_benefits_bank',
  'not_on_list',
];

export const DIAL_RULE_TEXT: Readonly<Record<DialRule, string>> = {
  not_a_number: 'That isn’t a phone number. Type a 10-digit US or Canadian number.',
  outside_us_canada: 'On Hold calls customer-service lines in the US and Canada only.',
  emergency_or_n11: 'On Hold never calls emergency or three-digit service numbers. For an emergency, dial 911 yourself.',
  premium: 'On Hold never calls premium-rate numbers.',
  special_use: 'That number isn’t a customer-service line, so On Hold won’t call it.',
  not_toll_free: 'Type a toll-free customer-service number (800, 833, 844, 855, 866, 877 or 888), or pick a company.',
  tax_benefits_bank: 'On Hold doesn’t call tax, benefits or bank lines.',
  not_on_list: 'That number isn’t on On Hold’s list of customer-service lines yet.',
};

// A start request with a number the user typed in place of a Company_Id.
// The server only looks the number up on its list: the number it dials
// always comes from the list, never from the browser.
export interface StartByNumberRequest {
  readonly number: string;
  readonly reason: string;
  readonly accountNumber?: string;
}

// A company the screens may offer: its name and Company_Id, never its number.
export interface ListedCompany {
  readonly id: string;
  readonly name: string;
  readonly fictional: boolean;
  readonly signInRequired: boolean;
}
