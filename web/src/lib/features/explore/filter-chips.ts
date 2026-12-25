import { countryName } from '#lib/countries.ts';
import { boardHref, type BoardFilters } from './listing-filters.ts';
import { AUDIENCE_LABEL, CATEGORY_LABEL, DISCIPLINE_LABEL, formatDay } from './listings.ts';

/**
 * Each active filter (other than the search text) as a chip that removes just that filter.
 * The dates keep the board's overlap rule: "from" = ending on or after, "to" = starting by.
 */
export function filterChips(filters: BoardFilters): { key: string; label: string; href: string }[] {
	return [
		['country', filters.country && countryName(filters.country)],
		['from', filters.from && `Available from ${formatDay(filters.from)}`],
		['to', filters.to && `Available until ${formatDay(filters.to)}`],
		['category', filters.category && CATEGORY_LABEL[filters.category]],
		['discipline', filters.discipline && DISCIPLINE_LABEL[filters.discipline]],
		['audience', filters.audience && AUDIENCE_LABEL[filters.audience]]
	]
		.filter(([, label]) => label)
		.map(([key, label]) => ({
			key: key as string,
			label: label as string,
			href: boardHref({ ...filters, [key as string]: '' })
		}));
}
