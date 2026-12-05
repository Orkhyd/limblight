import {
    createContext,
    type ReactNode,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { PLEX_HUB_PATH } from "../../../src/web/plexAuth";
import type { ApiPerson } from "../api";
import type { Route } from "../router";
import { href } from "../router";
import { WitchHat } from "./WitchHat";

const LINKS = [
    { page: "sessions", label: "Séances", to: href.sessions },
    { page: "stats", label: "Stats", to: href.stats },
    // "short": in the phone's tab bar, where the label must fit
    {
        page: "sagas",
        label: "Sagas & tags",
        short: "Sagas",
        to: href.sagas(),
    },
    { page: "duels", label: "Duels", to: href.duels },
    { page: "shows", label: "Séries", to: href.shows },
    { page: "salle", label: "Salle", to: href.salle },
    { page: "feed", label: "Fil", to: href.feed },
    { page: "requests", label: "Demandes", to: href.requests },
    { page: "event", label: "Événement", to: href.event },
] as const;

type NavLink = (typeof LINKS)[number];

// On a phone the eight links don't fit across the top: four go in a tab
// bar at the bottom (under the thumb), the rest in its "Plus" sheet with
// the account's links.
const DOCK_PAGES: ReadonlyArray<NavLink["page"]> = [
    "sessions",
    "stats",
    "shows",
    "requests",
];
const DOCK = LINKS.filter((l) => DOCK_PAGES.includes(l.page));
const MORE = LINKS.filter((l) => !DOCK_PAGES.includes(l.page));

const Clock = () => {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(id);
    }, []);
    return (
        <span>
            {now.toLocaleTimeString("fr-FR", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
            })}
        </span>
    );
};

export const Nav = ({
    route,
    user,
    unread = 0,
    dev = false,
    hub = "archive",
}: {
    route: Route;
    user: ApiPerson | null;
    unread?: number;
    dev?: boolean;
    // The Plex hub (web/src/pages/PlexHub.tsx): its own brand, no links
    // into the archive.
    hub?: "archive" | "plex";
}) => {
    // Tags and Sagas share a tab, and so do Demandes and Encodages
    // (PageTabs, below the nav).
    const current =
        route.page === "session"
            ? "sessions"
            : route.page === "show"
              ? "shows"
              : route.page === "tags"
                ? "sagas"
                : route.page === "edit" ||
                    route.page === "tracks" ||
                    route.page === "encodes"
                  ? "requests"
                  : route.page;
    const ref = useRef<HTMLElement>(null);
    // The scrim and every sticky bar park at --header-h, so it has to be
    // the nav's real height: on a phone it wraps to two rows, plus the
    // status bar's inset once installed, and a fixed guess let the
    // filter bar slide up under the links.
    useLayoutEffect(() => {
        const nav = ref.current;
        if (!nav) return;
        const root = document.documentElement;
        const observer = new ResizeObserver(() =>
            root.style.setProperty("--header-h", `${nav.offsetHeight}px`),
        );
        observer.observe(nav);
        return () => {
            observer.disconnect();
            root.style.removeProperty("--header-h");
        };
    }, []);
    // The phone's "Plus" sheet: closed by any navigation (a link inside it
    // included) and by Escape.
    const [moreOpen, setMoreOpen] = useState(false);
    // biome-ignore lint/correctness/useExhaustiveDependencies: route is the trigger
    useEffect(() => setMoreOpen(false), [route]);
    useEffect(() => {
        if (!moreOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMoreOpen(false);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [moreOpen]);
    const inMore = MORE.find((l) => l.page === current);
    return (
        <>
            <div className="nav-scrim" aria-hidden />
            {hub === "archive" && (
                <>
                    <nav className="dock mono" aria-label="Pages">
                        {DOCK.map((link, i) => (
                            <a
                                key={link.page}
                                className="dock__item"
                                href={link.to}
                                aria-current={
                                    current === link.page ? "page" : undefined
                                }
                            >
                                <span className="dock__num">0{i + 1}</span>
                                {link.label}
                            </a>
                        ))}
                        <button
                            type="button"
                            className="dock__item"
                            aria-expanded={moreOpen}
                            aria-controls="dock-more"
                            data-current={inMore ? "page" : undefined}
                            onClick={() => setMoreOpen((o) => !o)}
                        >
                            <span className="dock__num">
                                {moreOpen ? "×" : "+"}
                            </span>
                            {inMore && !moreOpen
                                ? "short" in inMore
                                    ? inMore.short
                                    : inMore.label
                                : "Plus"}
                        </button>
                    </nav>
                    {moreOpen && (
                        <>
                            <div
                                className="dock-scrim"
                                aria-hidden
                                onClick={() => setMoreOpen(false)}
                            />
                            <div
                                id="dock-more"
                                className="dock-sheet mono"
                                role="dialog"
                                aria-label="Plus de pages"
                            >
                                <div className="dock-sheet__grid">
                                    {MORE.map((link, i) => (
                                        <a
                                            key={link.page}
                                            // Same tile as its neighbours --
                                            // same grid, same touch target --
                                            // with the nav pill's two marks
                                            // laid over it: the witch's hat
                                            // badge and its "26".
                                            className={
                                                link.page === "event"
                                                    ? "dock-sheet__tile dock-sheet__tile--event"
                                                    : "dock-sheet__tile"
                                            }
                                            href={link.to}
                                            aria-current={
                                                current === link.page
                                                    ? "page"
                                                    : undefined
                                            }
                                        >
                                            <span className="dock__num">
                                                0{DOCK.length + i + 1}
                                            </span>
                                            {link.label}
                                            {link.page === "event" && (
                                                <>
                                                    <WitchHat className="dock-sheet__hat" />
                                                    <span className="dock-sheet__year">
                                                        26
                                                    </span>
                                                </>
                                            )}
                                        </a>
                                    ))}
                                </div>
                                {user && (
                                    <form
                                        method="post"
                                        action="/api/auth/logout"
                                        className="dock-sheet__account"
                                    >
                                        <a
                                            className="dock-sheet__btn"
                                            href={href.diary}
                                        >
                                            Diary
                                        </a>
                                        <a
                                            className="dock-sheet__btn"
                                            href={href.settings}
                                        >
                                            Réglages
                                        </a>
                                        <button
                                            type="submit"
                                            className="dock-sheet__btn"
                                        >
                                            Sortir
                                        </button>
                                    </form>
                                )}
                            </div>
                        </>
                    )}
                </>
            )}
            <nav className="nav mono" ref={ref}>
                <a
                    className="nav__brand"
                    href={hub === "plex" ? PLEX_HUB_PATH : href.sessions}
                >
                    <span className="nav__dot" aria-hidden />
                    {hub === "plex"
                        ? "Limblight / Plex"
                        : "Limblight / Archive"}
                    {dev && <span className="nav__dev">Dév</span>}
                </a>
                <div className="nav__links">
                    {(hub === "plex" ? [] : LINKS).map((link, i) =>
                        // The seasonal event wears a pill instead of a plain
                        // link: INBOX's geometry, the edition's year in
                        // place of the ordinal, and the witch's hat perched
                        // on its top-left corner, a few flakes drifting
                        // around it (styles.css, ".nav__event").
                        link.page === "event" ? (
                            <a
                                key={link.page}
                                className="nav__link nav__event"
                                href={link.to}
                                aria-current={
                                    current === link.page ? "page" : undefined
                                }
                            >
                                <WitchHat className="nav__hat" />
                                <span className="nav__event-label">
                                    {link.label}
                                </span>
                                <span className="nav__event-year">26</span>
                                {/* Six flakes, placed and timed in CSS
                                    (".nav__flake:nth-child(n)"). */}
                                <span className="nav__snow" aria-hidden>
                                    <i className="nav__flake" />
                                    <i className="nav__flake" />
                                    <i className="nav__flake" />
                                    <i className="nav__flake" />
                                    <i className="nav__flake" />
                                    <i className="nav__flake" />
                                </span>
                            </a>
                        ) : (
                            <a
                                key={link.page}
                                className="nav__link"
                                href={link.to}
                                aria-current={
                                    current === link.page ? "page" : undefined
                                }
                            >
                                <sup>0{i + 1}</sup>
                                {link.label}
                            </a>
                        ),
                    )}
                </div>
                <div className="nav__meta">
                    {/* The brand is hidden on a phone; the badge isn't. */}
                    {dev && (
                        <span className="nav__dev nav__dev--phone">Dév</span>
                    )}
                    {user && hub === "plex" ? (
                        <form
                            method="post"
                            action="/api/auth/logout"
                            className="nav__user"
                        >
                            <span className="nav__me">
                                <Avatar person={user} />
                                <span>{user.name}</span>
                            </span>
                            <button
                                type="submit"
                                className="nav__logout"
                                title="Se déconnecter"
                            >
                                Sortir
                            </button>
                        </form>
                    ) : user ? (
                        // A real form POST rather than fetch: the server's
                        // redirect then just navigates, no client logic needed.
                        <form
                            method="post"
                            action="/api/auth/logout"
                            className="nav__user"
                        >
                            <a
                                className="nav__me"
                                href={href.profile(user.id)}
                                title="Mon profil"
                            >
                                <Avatar person={user} />
                                <span>{user.name}</span>
                            </a>
                            <a
                                className="nav__logout nav__inbox"
                                href={href.inbox}
                                aria-current={
                                    route.page === "inbox" ? "page" : undefined
                                }
                                title="Pings, réactions et réponses à tes commentaires"
                            >
                                Inbox
                                {unread > 0 && (
                                    <span className="nav__badge">
                                        {unread > 99 ? "99+" : unread}
                                        <span className="sr-only">
                                            {" "}
                                            non lus
                                        </span>
                                    </span>
                                )}
                            </a>
                            <a
                                className="nav__logout nav__desk"
                                href={href.diary}
                                title="Importer mon diary Letterboxd"
                            >
                                Diary
                            </a>
                            <a
                                className="nav__logout nav__desk"
                                href={href.settings}
                                title="Demandes d'avis après les flims"
                            >
                                Réglages
                            </a>
                            <button
                                type="submit"
                                className="nav__logout nav__desk"
                                title="Se déconnecter"
                            >
                                Sortir
                            </button>
                        </form>
                    ) : (
                        <>
                            Strasbourg <Clock />
                        </>
                    )}
                </div>
            </nav>
        </>
    );
};

// Someone without a picture, or whose picture won't load: a silhouette
// in the accent's colours (the Plex hub's amber there), not a broken image.
const DefaultAvatar = ({
    className,
    name,
}: {
    className: string;
    name: string;
}) => (
    <span className={`${className} avatar--default`} title={name}>
        <svg viewBox="0 1 24 24" aria-hidden="true">
            <circle cx="12" cy="9" r="4" />
            <path d="M4 21c.8-4.2 4-6.5 8-6.5s7.2 2.3 8 6.5z" />
        </svg>
    </span>
);

export const Avatar = ({
    person,
    large = false,
}: {
    person: ApiPerson | undefined;
    large?: boolean;
}) => {
    const className = large ? "avatar avatar--lg" : "avatar";
    const name = person?.name ?? "?";
    const url = person?.avatarUrl ?? null;
    // the url that failed, so a new one gets its own try
    const [failed, setFailed] = useState<string | null>(null);
    return url !== null && failed !== url ? (
        <img
            className={className}
            src={url}
            alt=""
            title={name}
            loading="lazy"
            onError={() => setFailed(url)}
        />
    ) : (
        <DefaultAvatar className={className} name={name} />
    );
};

export const Avatars = ({
    ids,
    people,
    max = 4,
}: {
    ids: ReadonlyArray<string>;
    people: Readonly<Record<string, ApiPerson>>;
    max?: number;
}) => (
    <div className="avatars">
        <span className="sr-only">
            {ids.map((id) => people[id]?.name ?? id).join(", ")}
        </span>
        {ids.slice(0, max).map((id) => (
            <Avatar key={id} person={people[id]} />
        ))}
        {ids.length > max && (
            <span className="avatars__more">+{ids.length - max}</span>
        )}
    </div>
);

export const Segmented = <V extends string>({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: ReadonlyArray<readonly [V, string]>;
    value: V;
    onChange: (value: V) => void;
}) => (
    <fieldset className="seg" aria-label={label}>
        {options.map(([option, text]) => (
            <button
                key={option}
                type="button"
                aria-pressed={value === option}
                onClick={() => onChange(option)}
            >
                {text}
            </button>
        ))}
    </fieldset>
);

// Two pages that share a tab of the nav (Sagas and Tags, Demandes and
// Encodages): links, so each keeps its own address.
export const PageTabs = ({
    label,
    tabs,
    current,
}: {
    label: string;
    tabs: ReadonlyArray<{
        readonly key: string;
        readonly label: string;
        readonly to: string;
    }>;
    current: string;
}) => (
    <nav className="page-tabs mono" aria-label={label}>
        {tabs.map((tab) => (
            <a
                key={tab.key}
                href={tab.to}
                aria-current={tab.key === current ? "page" : undefined}
            >
                {tab.label}
            </a>
        ))}
    </nav>
);

export const SagaTabs = ({ current }: { current: "sagas" | "tags" }) => (
    <PageTabs
        label="Sagas et tags"
        current={current}
        tabs={[
            { key: "sagas", label: "Sagas", to: href.sagas() },
            { key: "tags", label: "Tags", to: href.tags() },
        ]}
    />
);

export const RequestTabs = ({
    current,
}: {
    current: "requests" | "encodes";
}) => (
    <PageTabs
        label="Demandes et encodages"
        current={current}
        tabs={[
            { key: "requests", label: "Demandes", to: href.requests },
            { key: "encodes", label: "Encodages", to: href.encodes },
        ]}
    />
);

export const SectionHead = ({
    index,
    title,
    aside,
}: {
    index: string;
    title: ReactNode;
    aside?: ReactNode;
}) => (
    <header className="section-head">
        <span className="mono muted">§ {index}</span>
        <h2>{title}</h2>
        {aside && <span className="mono muted">{aside}</span>}
    </header>
);

export const Loading = ({ label }: { label: string }) => (
    <div className="state">
        <div>
            <p className="state__title">{label}</p>
            <p className="mono muted">Bobine en chargement</p>
            <div className="loader" />
        </div>
    </div>
);

export const Failure = ({ message }: { message: string }) => (
    <div className="state">
        <div>
            <p className="state__title">Projection interrompue.</p>
            <p className="mono muted">L'API du bot ne répond pas ({message})</p>
        </div>
    </div>
);

// One shared tooltip for every chart on the page: marks call show() with
// their content on hover, and it follows the pointer from there.
interface Tip {
    readonly show: (
        content: ReactNode,
        e: { clientX: number; clientY: number },
    ) => void;
    readonly hide: () => void;
}

const TipContext = createContext<Tip>({ show: () => {}, hide: () => {} });
export const useTip = () => useContext(TipContext);

export const TooltipProvider = ({ children }: { children: ReactNode }) => {
    const [tip, setTip] = useState<{
        content: ReactNode;
        x: number;
        y: number;
    } | null>(null);
    const api: Tip = {
        show: (content, e) => setTip({ content, x: e.clientX, y: e.clientY }),
        hide: () => setTip(null),
    };
    return (
        <TipContext.Provider value={api}>
            {children}
            {tip && (
                <div
                    className="tooltip"
                    style={{ left: tip.x, top: tip.y }}
                    role="status"
                >
                    {tip.content}
                </div>
            )}
        </TipContext.Provider>
    );
};
