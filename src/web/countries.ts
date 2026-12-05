// Countries that no longer exist, as TMDB still files their flims: drawn
// on today's map where they were, named as they were.
export const HISTORICAL_COUNTRIES: Readonly<
    Record<string, { readonly modern: string; readonly name: string }>
> = {
    SU: { modern: "RU", name: "URSS" },
    XC: { modern: "CZ", name: "Tchécoslovaquie" },
    YU: { modern: "RS", name: "Yougoslavie" },
    CS: { modern: "RS", name: "Serbie-et-Monténégro" },
    DD: { modern: "DE", name: "RDA" },
    XG: { modern: "DE", name: "RDA" },
    AN: { modern: "CW", name: "Antilles néerlandaises" },
};

export const modernCountry = (code: string) =>
    HISTORICAL_COUNTRIES[code]?.modern ?? code;
