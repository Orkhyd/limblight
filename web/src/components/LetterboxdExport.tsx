// Réglages → a file to start a Letterboxd account from Limblight: every
// session you were at, with your ratings and comments, in the format
// Letterboxd's importer reads.
export const LetterboxdExport = () => (
    <div className="setting setting--stack">
        <div>
            <h2 className="setting__title">Exporter vers Letterboxd</h2>
            <p className="setting__body">
                Pour commencer un compte Letterboxd avec tout ton historique :
                chaque séance où tu étais (Ensemble et solos), datée, avec ta
                note et ton commentaire. Sur Letterboxd : Settings → Import &
                Export → Import your data, puis choisis ce fichier.
            </p>
            <p className="mono warn-text">
                Pour un compte Letterboxd vierge : sur un compte qui a déjà ces
                flims dans son diary, ils seraient ajoutés une deuxième fois.
            </p>
            <div className="lb-form">
                <a
                    className="action action--primary"
                    href="/api/me/letterboxd-export"
                    download
                >
                    Télécharger le fichier
                </a>
            </div>
        </div>
    </div>
);
