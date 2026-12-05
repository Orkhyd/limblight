import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PLEX_HUB_PATH } from "../../src/web/plexAuth";
import {
    type ApiArchive,
    type ApiMe,
    pullLetterboxd,
    useArchive,
    useMe,
} from "./api";
import { ArchiveContext } from "./archiveContext";
import { LiveLayer } from "./components/LiveLayer";
import { type LivePing, PingButton, PingToasts } from "./components/Ping";
import { Failure, Loading, Nav, TooltipProvider } from "./components/ui";
import { formatDate } from "./format";
import { Diary } from "./pages/Diary";
import { Duels } from "./pages/Duels";
import { EditReviewPage } from "./pages/EditReview";
import { EncodesPage } from "./pages/Encodes";
import { EventPage } from "./pages/Event";
import { Feed } from "./pages/Feed";
import { FilmPage } from "./pages/FilmPage";
import { Inbox } from "./pages/Inbox";
import { Login } from "./pages/Login";
import { ProfilePage } from "./pages/Profile";
import { RequestsPage } from "./pages/Requests";
import { Sagas } from "./pages/Sagas";
import { SallePage } from "./pages/Salle";
import { SessionDetail } from "./pages/SessionDetail";
import { Sessions } from "./pages/Sessions";
import { Settings } from "./pages/Settings";
import { ShowPage } from "./pages/ShowPage";
import { ShowsPage } from "./pages/Shows";
import { Stats } from "./pages/Stats";
import { Tags } from "./pages/Tags";
import { TracksPage } from "./pages/Tracks";
import { isUpdating, subscribeUpdating } from "./resilient";
import { type Route, useRoute } from "./router";

const ArchivePage = ({
    archive,
    route,
    viewerId,
    admin,
    dev,
    onChanged,
    onInboxRead,
    refreshing,
    tools,
}: {
    archive: ApiArchive;
    route: Route;
    viewerId: string | null;
    admin: boolean;
    dev: boolean;
    onChanged: () => void;
    onInboxRead: () => void;
    refreshing: boolean;
    tools: ApiMe["tools"];
}) => {
    switch (route.page) {
        case "session":
            return (
                <SessionDetail
                    archive={archive}
                    id={route.id}
                    viewerId={viewerId}
                    admin={admin}
                    onChanged={onChanged}
                    refreshing={refreshing}
                />
            );
        case "film":
            return (
                <FilmPage
                    archive={archive}
                    tmdbId={route.tmdbId}
                    viewerId={viewerId}
                    onChanged={onChanged}
                />
            );
        case "stats":
            return <Stats archive={archive} />;
        case "salle":
            return <SallePage archive={archive} tools={tools} />;
        case "diary":
            return <Diary onChanged={onChanged} />;
        case "settings":
            return <Settings />;
        case "tags":
            return <Tags archive={archive} tag={route.tag} />;
        case "sagas":
            return (
                <Sagas
                    archive={archive}
                    saga={route.saga}
                    viewerId={viewerId}
                    onChanged={onChanged}
                />
            );
        case "feed":
            return <Feed archive={archive} />;
        case "inbox":
            return <Inbox archive={archive} onRead={onInboxRead} />;
        case "duels":
            // the medals: on dev only for now (2026-10-30)
            return <Duels archive={archive} medals={dev} />;
        case "event":
            return (
                <EventPage
                    archive={archive}
                    admin={admin}
                    viewerId={viewerId}
                />
            );
        default:
            return (
                <Sessions
                    archive={archive}
                    viewerId={viewerId}
                    onChanged={onChanged}
                />
            );
    }
};

// Letterboxd: pull the member's feed when the site opens and whenever its
// tab comes back into view (the bot also pulls every 15 min by itself).
// The server ignores a pull within 2 min of the last; this only avoids
// asking twice in a row. When it brought anything in, the archive
// refetches.
const PULL_GAP_MS = 60 * 1000;
// Module-level, not per mount: StrictMode mounts the hook twice in dev,
// which would otherwise pull twice on opening.
let lastPull = 0;
const useLetterboxdPull = (signedIn: boolean, onChanged: () => void) => {
    // Through a ref: the callback is a new function every render, and the
    // listener (with its throttle) must not be torn down and re-made each time.
    const onChangedRef = useRef(onChanged);
    onChangedRef.current = onChanged;
    useEffect(() => {
        if (!signedIn) return;
        const pull = () => {
            if (document.visibilityState !== "visible") return;
            if (Date.now() - lastPull < PULL_GAP_MS) return;
            lastPull = Date.now();
            pullLetterboxd()
                .then((r) => {
                    const n = r.result;
                    if (n && n.presences + n.solos + n.ratings > 0)
                        onChangedRef.current();
                })
                .catch(() => {
                    // a failed pull is retried on the next visit/focus
                });
        };
        pull();
        document.addEventListener("visibilitychange", pull);
        return () => document.removeEventListener("visibilitychange", pull);
    }, [signedIn]);
};

// Only mounted once /api/auth/me said yes, so the archive request never
// goes out for someone who isn't signed in.
const Archive = ({
    route,
    viewerId,
    admin,
    dev,
    onInboxChanged,
    tools,
}: {
    route: Route;
    viewerId: string | null;
    admin: boolean;
    dev: boolean;
    onInboxChanged: () => void;
    tools: ApiMe["tools"];
}) => {
    // Bumped after an edit (e.g. "Passer en Ensemble") to refetch.
    const [version, setVersion] = useState(0);
    const archive = useArchive(version);
    useLetterboxdPull(viewerId !== null, () => setVersion((v) => v + 1));
    if (archive.state === "loading") return <Loading label="Archive" />;
    if (archive.state === "error") return <Failure message={archive.message} />;
    return (
        <>
            {archive.refreshing && (
                <div className="refreshing mono" role="status">
                    Mise à jour…
                </div>
            )}
            <ArchiveContext.Provider value={archive.data}>
                <ArchivePage
                    archive={archive.data}
                    route={route}
                    viewerId={viewerId}
                    admin={admin}
                    dev={dev}
                    onChanged={() => {
                        setVersion((v) => v + 1);
                        onInboxChanged();
                    }}
                    onInboxRead={onInboxChanged}
                    refreshing={archive.refreshing === true}
                    tools={tools}
                    key={
                        route.page === "session"
                            ? route.id
                            : route.page === "film"
                              ? `film-${route.tmdbId}`
                              : route.page
                    }
                />
            </ArchiveContext.Provider>
            <footer
                className="footer mono muted"
                style={{ padding: "18px var(--gutter)" }}
            >
                <span>Limblight — archive des séances</span>
                <span>
                    Mis à jour le {formatDate(archive.data.generatedAt)}
                </span>
                <a
                    href={PLEX_HUB_PATH}
                    title="Les demandes, pour qui n'est pas sur le Discord"
                >
                    Plex →
                </a>
                {tools && (
                    <>
                        <a
                            href={tools.limbRum}
                            target="_blank"
                            rel="noreferrer"
                            title="Les salles de projection"
                        >
                            limb-rum ↗
                        </a>
                        <a
                            href={tools.cLimb}
                            target="_blank"
                            rel="noreferrer"
                            title="L'éditeur de clips"
                        >
                            c-limb ↗
                        </a>
                    </>
                )}
            </footer>
        </>
    );
};

// Unread inbox items, for the nav's badge: rechecked on every page
// change, when the tab comes back, and every couple of minutes.
const UNREAD_POLL_MS = 2 * 60 * 1000;
const useUnread = (signedIn: boolean, route: Route) => {
    const [unread, setUnread] = useState(0);
    const [bump, setBump] = useState(0);
    // biome-ignore lint/correctness/useExhaustiveDependencies: route and bump are the recheck triggers
    useEffect(() => {
        if (!signedIn) return;
        let alive = true;
        const check = () => {
            if (document.visibilityState !== "visible") return;
            fetch("/api/me/inbox")
                .then((r) => (r.ok ? r.json() : null))
                .then((d: { unread?: number } | null) => {
                    if (alive && d) setUnread(d.unread ?? 0);
                })
                .catch(() => {
                    // keep the last count
                });
        };
        check();
        const id = setInterval(check, UNREAD_POLL_MS);
        document.addEventListener("visibilitychange", check);
        return () => {
            alive = false;
            clearInterval(id);
            document.removeEventListener("visibilitychange", check);
        };
    }, [signedIn, route, bump]);
    return { unread, recheck: () => setBump((b) => b + 1) };
};

// While the server restarts after a deploy (requests are being retried).
const UpdatingBanner = () =>
    useSyncExternalStore(subscribeUpdating, isUpdating) ? (
        <div className="updating mono" role="status">
            Mise à jour du site… ça revient dans un instant
        </div>
    ) : null;

export const App = () => {
    const route = useRoute();
    // Bumped when my name changes on my profile, for the nav.
    const [meVersion, setMeVersion] = useState(0);
    const me = useMe(meVersion);
    const guest = me.state === "ready" && me.data.guest === true;
    const signedInUser =
        me.state === "ready" && me.data.user !== null && !guest;
    const inbox = useUnread(signedInUser, route);
    const dev = me.state === "ready" && me.data.dev === true;
    const [pings, setPings] = useState<ReadonlyArray<LivePing>>([]);
    // The tab says it too, for telling the two apart among open tabs.
    useEffect(() => {
        if (dev) document.title = "[Dév] Limblight";
    }, [dev]);

    if (me.state === "loading") return <Loading label="Connexion" />;
    if (me.state === "error") return <Failure message={me.message} />;
    // Plex guests have their own hub; the archive isn't theirs.
    if (guest) {
        location.replace(PLEX_HUB_PATH);
        return <Loading label="Connexion" />;
    }
    const signedIn = !me.data.authEnabled || me.data.user !== null;

    return (
        <TooltipProvider>
            {me.data.user && (
                <>
                    <LiveLayer
                        meId={me.data.user.id}
                        onPing={(p) => {
                            setPings((ps) => [...ps, p]);
                            inbox.recheck();
                        }}
                    />
                    <PingButton meId={me.data.user.id} route={route} />
                    <PingToasts
                        pings={pings}
                        onDismiss={(id) =>
                            setPings((ps) => ps.filter((p) => p.id !== id))
                        }
                    />
                </>
            )}
            <UpdatingBanner />
            <Nav
                route={route}
                user={me.data.user}
                unread={inbox.unread}
                dev={dev}
            />
            {!signedIn ? (
                <Login me={me.data} />
            ) : route.page === "requests" ? (
                <RequestsPage admin={me.data.admin === true} />
            ) : route.page === "encodes" ? (
                <EncodesPage />
            ) : route.page === "edit" ? (
                <EditReviewPage key={route.tmdbId} tmdbId={route.tmdbId} />
            ) : route.page === "tracks" ? (
                <TracksPage key={route.tmdbId} tmdbId={route.tmdbId} />
            ) : route.page === "profile" ? (
                <ProfilePage
                    key={route.id}
                    id={route.id}
                    dev={dev}
                    onNameChanged={() => setMeVersion((v) => v + 1)}
                />
            ) : route.page === "shows" ? (
                <ShowsPage viewerId={me.data.user?.id ?? null} />
            ) : route.page === "show" ? (
                <ShowPage
                    key={route.tmdbId}
                    tmdbId={route.tmdbId}
                    viewerId={me.data.user?.id ?? null}
                />
            ) : (
                <Archive
                    route={route}
                    viewerId={me.data.user?.id ?? null}
                    admin={me.data.admin === true}
                    dev={dev}
                    onInboxChanged={inbox.recheck}
                    tools={me.data.tools}
                />
            )}
        </TooltipProvider>
    );
};
