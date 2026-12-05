// The pin under a profile's name (docs/features/profiles.md): a city of
// the country whose films they like best, drawn once per member -- the
// same city every time, a different one from a friend's. Cinema cities
// first where a country has them; a country missing here shows alone.

const CITIES: Readonly<Record<string, ReadonlyArray<string>>> = {
    US: [
        "Los Angeles",
        "New York",
        "Chicago",
        "San Francisco",
        "Austin",
        "La Nouvelle-Orléans",
        "Seattle",
        "Baltimore",
    ],
    FR: [
        "Paris",
        "Lyon",
        "Marseille",
        "Cannes",
        "Bordeaux",
        "Lille",
        "Nantes",
        "Annecy",
    ],
    GB: [
        "Londres",
        "Manchester",
        "Édimbourg",
        "Glasgow",
        "Liverpool",
        "Brighton",
        "Bristol",
    ],
    IT: [
        "Rome",
        "Milan",
        "Naples",
        "Turin",
        "Venise",
        "Florence",
        "Bologne",
        "Palerme",
    ],
    JP: ["Tokyo", "Osaka", "Kyoto", "Sapporo", "Yokohama", "Nagoya", "Fukuoka"],
    DE: ["Berlin", "Munich", "Hambourg", "Cologne", "Francfort", "Leipzig"],
    DK: ["Copenhague", "Aarhus", "Odense", "Aalborg"],
    SE: ["Stockholm", "Göteborg", "Malmö", "Uppsala"],
    NO: ["Oslo", "Bergen", "Trondheim", "Tromsø"],
    FI: ["Helsinki", "Tampere", "Turku"],
    IS: ["Reykjavik", "Akureyri"],
    BE: ["Bruxelles", "Liège", "Anvers", "Gand", "Charleroi"],
    NL: ["Amsterdam", "Rotterdam", "Utrecht", "La Haye"],
    LU: ["Luxembourg"],
    CH: ["Genève", "Zurich", "Lausanne", "Locarno", "Bâle"],
    AT: ["Vienne", "Salzbourg", "Graz"],
    ES: [
        "Madrid",
        "Barcelone",
        "Séville",
        "Valence",
        "Bilbao",
        "Saint-Sébastien",
    ],
    PT: ["Lisbonne", "Porto", "Coimbra"],
    IE: ["Dublin", "Cork", "Galway"],
    GR: ["Athènes", "Thessalonique", "Héraklion"],
    PL: ["Varsovie", "Cracovie", "Łódź", "Gdańsk", "Wrocław"],
    CZ: ["Prague", "Brno", "Karlovy Vary"],
    HU: ["Budapest", "Debrecen", "Szeged"],
    RO: ["Bucarest", "Cluj-Napoca", "Timișoara"],
    RS: ["Belgrade", "Novi Sad"],
    HR: ["Zagreb", "Split", "Dubrovnik"],
    RU: ["Moscou", "Saint-Pétersbourg", "Novossibirsk", "Kazan"],
    UA: ["Kyiv", "Odessa", "Lviv", "Kharkiv"],
    GE: ["Tbilissi", "Batoumi"],
    TR: ["Istanbul", "Ankara", "Izmir"],
    IL: ["Tel Aviv", "Jérusalem", "Haïfa"],
    IR: ["Téhéran", "Ispahan", "Chiraz"],
    EG: ["Le Caire", "Alexandrie"],
    MA: ["Casablanca", "Marrakech", "Tanger", "Ouarzazate"],
    TN: ["Tunis", "Sfax"],
    DZ: ["Alger", "Oran"],
    SN: ["Dakar", "Saint-Louis"],
    NG: ["Lagos", "Abuja"],
    ZA: ["Le Cap", "Johannesburg", "Durban"],
    IN: ["Mumbai", "Chennai", "Calcutta", "Delhi", "Hyderabad"],
    CN: ["Pékin", "Shanghai", "Chongqing", "Xi'an"],
    HK: ["Hong Kong", "Kowloon", "Mong Kok", "Tsim Sha Tsui"],
    TW: ["Taipei", "Kaohsiung", "Taichung"],
    KR: ["Séoul", "Busan", "Incheon", "Daegu"],
    TH: ["Bangkok", "Chiang Mai"],
    PH: ["Manille", "Cebu"],
    ID: ["Jakarta", "Bali", "Yogyakarta"],
    VN: ["Hanoï", "Hô Chi Minh-Ville"],
    AU: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adélaïde"],
    NZ: ["Wellington", "Auckland", "Christchurch"],
    CA: ["Montréal", "Toronto", "Vancouver", "Québec"],
    MX: ["Mexico", "Guadalajara", "Monterrey", "Oaxaca"],
    CU: ["La Havane", "Santiago de Cuba"],
    BR: ["Rio de Janeiro", "São Paulo", "Salvador", "Recife"],
    AR: ["Buenos Aires", "Córdoba", "Rosario"],
    CL: ["Santiago", "Valparaíso"],
    CO: ["Bogotá", "Medellín", "Cali"],
    PE: ["Lima", "Cuzco"],
};

const hash = (text: string) => {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
};

// A city of `country` for this member, or null when the table has none.
export const cityFor = (personId: string, country: string): string | null => {
    const cities = CITIES[country];
    if (!cities || cities.length === 0) return null;
    return cities[hash(`${personId}:${country}`) % cities.length] ?? null;
};

const names = new Intl.DisplayNames(["fr"], { type: "region" });
export const countryName = (alpha2: string) => {
    try {
        return names.of(alpha2) ?? alpha2;
    } catch {
        return alpha2;
    }
};
