/**
 * ISO 3166-1 alpha-2 codes accepted by the API (backend/app/skydiver/directory/countries.py).
 * A unit test keeps the two lists equal. Names come from Intl.DisplayNames, not stored text.
 */
export const COUNTRY_CODES: readonly string[] = `
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ
EC EE EG EH ER ES ET
FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU
ID IE IL IM IN IO IQ IR IS IT
JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ
LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ
OM
PA PE PF PG PH PK PL PM PN PR PS PT PW PY
QA
RE RO RS RU RW
SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ
UA UG UM US UY UZ
VA VC VE VG VI VN VU
WF WS
YE YT
ZA ZM ZW
`
	.trim()
	.split(/\s+/);

const names = new Intl.DisplayNames(['en'], { type: 'region' });

export function countryName(code: string): string {
	return names.of(code) ?? code;
}

/** Codes sorted by English display name, for selects. */
export const COUNTRY_OPTIONS: readonly { code: string; name: string }[] = COUNTRY_CODES.map(
	(code) => ({ code, name: countryName(code) })
).sort((a, b) => a.name.localeCompare(b.name, 'en'));

export function isCountryCode(value: string): boolean {
	return COUNTRY_CODES.includes(value);
}

/**
 * Country options for the board: the countries with upcoming listings, plus the selected one
 * so a shared link keeps its filter. Without a coverage list (API unavailable), every country.
 */
export function coverageOptions(
	covered: readonly string[] | null,
	selected = ''
): readonly { code: string; name: string }[] {
	if (covered === null) return COUNTRY_OPTIONS;
	const keep = new Set(covered);
	if (selected) keep.add(selected);
	return COUNTRY_OPTIONS.filter((option) => keep.has(option.code));
}

/** Most countries named one by one in the board's introduction; more are counted instead. */
export const COVERAGE_NAMED_MAX = 8;

/**
 * Where the board's events are, from the covered countries (the API's list, not prose): " in
 * France, Portugal and Spain", " in 12 countries", or '' when the list is unknown or empty.
 */
export function coverageText(covered: readonly string[] | null): string {
	if (!covered || covered.length === 0) return '';
	if (covered.length > COVERAGE_NAMED_MAX) return ` in ${covered.length} countries`;
	const sorted = covered.map(countryName).sort((a, b) => a.localeCompare(b, 'en'));
	return ` in ${new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(sorted)}`;
}
