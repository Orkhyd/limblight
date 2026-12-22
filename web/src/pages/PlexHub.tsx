import { PLEX_LIVE_ROUTE } from "../../../src/web/live";
import { PLEX_HUB_PATH } from "../../../src/web/plexAuth";
import { type ApiMe, useMe } from "../api";
import { LiveLayer } from "../components/LiveLayer";
import { Failure, Loading, Nav, TooltipProvider } from "../components/ui";
import { useRoute } from "../router";
import { RequestsPage } from "./Requests";

// The hub at /plex, for people with access to the Plex server who aren't
// on the Discord (docs/features/website.md): its own home, then the
// Demandes once signed in with Plex. Nothing else of the archive is
// reachable from here.

// Set by the server when a Plex sign-in didn't go through.
const REASONS: Record<string, string> = {
    plex_no_access:
        "Ce compte Plex n'a pas accès au serveur. Demande à Marius de te le partager.",
    access_denied: "Connexion annulée côté Plex.",
    state: "La connexion a expiré en route. Réessaie.",
    plex: "Plex n'a pas répondu. Réessaie dans un instant.",
    not_configured: "La connexion n'est pas encore configurée sur le bot.",
};

const STEPS = [
    ["Connecte-toi", "avec ton compte Plex, celui qui a accès au serveur."],
    ["Demande", "un flim, ou une saison d'une série, en français si tu veux."],
    ["Suis", "le téléchargement en direct, jusqu'à ce que ce soit sur Plex."],
] as const;

export const PlexChevron = () => (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">
        <path fill="currentColor" d="M5.5 2h6.2l6.8 10-6.8 10H5.5l6.8-10z" />
    </svg>
);

const Welcome = ({ me }: { me: ApiMe }) => {
    const reason =
        me.error === "plex_no_access"
            ? me.error
            : new URLSearchParams(location.search).get("auth_error");
    return (
        <main className="page login">
            <section className="hero">
                <h1 className="hero__word">
                    Demandes
                    <span className="hero__count">[Plex]</span>
                </h1>
                <div className="hero__sub">
                    <p className="hero__lede">
                        Un flim, une série qui manque sur le serveur ?{" "}
                        <em>Demande-le ici.</em>
                    </p>
                    <p className="mono muted">
                        Ce que le site voit
                        <br />
                        <span style={{ color: "var(--ink)" }}>
                            Ton nom et ton avatar Plex
                        </span>
                    </p>
                    <p className="mono muted">
                        Ce qu'il ne voit pas
                        <br />
                        <span style={{ color: "var(--ink)" }}>
                            Ton mot de passe, ton historique
                        </span>
                    </p>
                </div>

                <ol className="plex-steps">
                    {STEPS.map(([verb, rest], i) => (
                        <li key={verb}>
                            <span className="mono muted">0{i + 1}</span>
                            <p>
                                <strong>{verb}</strong> {rest}
                            </p>
                        </li>
                    ))}
                </ol>

                <div className="login__action">
                    {me.configured === false ? (
                        <p className="login__error mono">
                            {REASONS.not_configured}
                        </p>
                    ) : (
                        <a
                            className="discord-button"
                            href="/api/auth/plex/login"
                        >
                            <PlexChevron />
                            Se connecter avec Plex
                            <span aria-hidden className="discord-button__arrow">
                                →
                            </span>
                        </a>
                    )}
                    {reason && me.configured !== false && (
                        <p className="login__error mono" role="alert">
                            {REASONS[reason] ?? "La connexion a échoué."}
                        </p>
                    )}
                </div>
            </section>
        </main>
    );
};

export const PlexHub = () => {
    const route = useRoute();
    const me = useMe();
    if (me.state === "loading") return <Loading label="Connexion" />;
    if (me.state === "error") return <Failure message={me.message} />;
    const user = me.data.user;
    // A member who wanders in can ask from here too; the archive's link
    // back is in the footer.
    const signedIn = !me.data.authEnabled || user !== null;
    return (
        <TooltipProvider>
            {user && <LiveLayer meId={user.id} route={PLEX_LIVE_ROUTE} />}
            <Nav
                route={route}
                user={user}
                dev={me.data.dev === true}
                hub="plex"
            />
            {signedIn ? <RequestsPage /> : <Welcome me={me.data} />}
            <footer
                className="footer mono muted"
                style={{ padding: "18px var(--gutter)" }}
            >
                <span>Limblight — demandes Plex</span>
                {user !== null && me.data.guest !== true && (
                    <a href="/#/">← L'archive</a>
                )}
            </footer>
        </TooltipProvider>
    );
};

export const inPlexHub = () =>
    location.pathname === PLEX_HUB_PATH ||
    location.pathname.startsWith(`${PLEX_HUB_PATH}/`);
