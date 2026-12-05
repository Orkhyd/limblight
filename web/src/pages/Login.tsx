import type { ApiMe } from "../api";

// Set by the callback when a login attempt didn't go through
// (ApiServer's fail()), read once from the query string.
const REASONS: Record<string, string> = {
    not_member:
        "Ce compte Discord ne fait pas partie du serveur. L'archive est réservée à ses membres.",
    access_denied: "Connexion annulée côté Discord.",
    state: "La connexion a expiré en route. Réessaie.",
    discord: "Discord n'a pas répondu. Réessaie dans un instant.",
    not_configured:
        "La connexion Discord n'est pas encore configurée sur le bot.",
};

export const Login = ({ me }: { me: ApiMe }) => {
    const params = new URLSearchParams(location.search);
    const reason = me.error ?? params.get("auth_error");
    const notConfigured = me.configured === false;
    const loginHref = `/api/auth/login?return=${encodeURIComponent(location.hash || "#/")}`;

    return (
        <main className="page login">
            <section className="hero">
                <h1 className="hero__word">
                    Réservé
                    <span className="hero__count">[membres]</span>
                </h1>
                <div className="hero__sub">
                    <p className="hero__lede">
                        Limblight, l'archive des séances du serveur. On vérifie
                        juste que <em>tu en es.</em>
                    </p>
                    <p className="mono muted">
                        Ce que le site voit
                        <br />
                        <span style={{ color: "var(--ink)" }}>
                            Ton identifiant Discord
                        </span>
                    </p>
                    <p className="mono muted">
                        Ce qu'il ne voit pas
                        <br />
                        <span style={{ color: "var(--ink)" }}>
                            Tes messages, tes serveurs
                        </span>
                    </p>
                </div>

                <div className="login__action">
                    {notConfigured ? (
                        <p className="login__error mono">
                            {REASONS.not_configured}
                        </p>
                    ) : (
                        <a className="discord-button" href={loginHref}>
                            <svg
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                                width="22"
                                height="22"
                            >
                                <path
                                    fill="currentColor"
                                    d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.7.1 18.2a19.9 19.9 0 0 0 6 3l1.3-2.1c-.7-.3-1.4-.6-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.9-9.8-3.6-13.8ZM8 15.5c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.7 8 10.7s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"
                                />
                            </svg>
                            Se connecter avec Discord
                            <span aria-hidden className="discord-button__arrow">
                                →
                            </span>
                        </a>
                    )}
                    {reason && !notConfigured && (
                        <p className="login__error mono" role="alert">
                            {REASONS[reason] ?? "La connexion a échoué."}
                        </p>
                    )}
                </div>
            </section>
        </main>
    );
};
