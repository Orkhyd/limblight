import { href } from "./router";

// What's new, newest first. Add an entry (with a new id) whenever a
// deploy brings something members will notice: the list page shows it
// open on their next visit, then collapsed once they've moved on.
export interface ChangelogEntry {
    readonly id: string;
    readonly date: string;
    readonly items: ReadonlyArray<{
        readonly text: string;
        readonly href?: string;
    }>;
}

export const CHANGELOG: ReadonlyArray<ChangelogEntry> = [
    {
        id: "2026-11-09-mentions",
        date: "2026-11-09",
        items: [
            {
                text: "Cite un flim dans un commentaire, une réponse ou une tagline : tape { et le début du titre, choisis-le dans la liste. Ça devient un lien vers sa dernière séance, comme {Election (1999)}",
            },
        ],
    },
    {
        id: "2026-11-09",
        date: "2026-11-09",
        items: [
            {
                text: "Pareil pour les séries : demande une saison en français, la VF s'ajoute à chaque épisode, toute la saison ou rien",
                href: href.requests,
            },
            {
                text: "Les flims qui ne sont pas sur TMDB (nos montages maison, comme SCOOBY DOOMSDAY) ont leur fiche toute seule quand on les regarde, avec l'affiche Plex et les captures pour ton personnage préféré",
            },
        ],
    },
    {
        id: "2026-11-04",
        date: "2026-11-04",
        items: [
            {
                text: "Demande un flim en français alors qu'il est déjà sur le serveur : la VF s'ajoute toute seule à côté de la VO, dans le même fichier",
                href: href.requests,
            },
        ],
    },
    {
        id: "2026-11-02",
        date: "2026-11-02",
        items: [
            {
                text: "Profils : tes pays en bulles (taille = flims vus, couleur = ta note), ta ville 📍 sous ton nom, et les flims où tu vas contre l'avis du groupe",
            },
            {
                text: "Arrange ton profil : le crayon en haut à droite pour déplacer les blocs et masquer ce que tu veux",
            },
        ],
    },
    {
        id: "2026-10-30",
        date: "2026-10-30",
        items: [
            {
                text: "Profils (clique sur ton avatar en haut) : tes 5 flims et tes 5 séries, ta phrase à trous, ton idole et « toi en deux mots »",
            },
            {
                text: "Affinités : ton âme sœur cinéphile en %, et si c'est réciproque",
            },
            {
                text: "Personnages préférés avec un visage (casting, images du flim, PLEXOROULETTE™), affichés comme un casting sous le synopsis",
            },
            {
                text: "Qui est là : vois qui est sur la même page, vos curseurs, et checkez-vous",
            },
        ],
    },
    {
        id: "2026-10-26-c",
        date: "2026-10-26",
        items: [
            {
                text: "Séries : suis-les épisode par épisode, Plex coche tes épisodes tout seul, et le Journal garde tout ce que tu as vu",
                href: href.shows,
            },
            {
                text: "Limblight s'installe comme une appli (écran d'accueil), et le menu ne se chevauche plus sur mobile",
            },
            {
                text: "« J'étais là » sur une vieille séance demande si c'était avec eux ou de ton côté : ceux vus à part apparaissent sous « Vu à part »",
            },
            {
                text: "Un flim vu plusieurs fois : un x2, x3… électrique à côté de ton nom sur la séance",
            },
            {
                text: "Les sagas d'un flim s'affichent sur sa ligne de l'archive, chacune dans sa couleur",
                href: href.sessions,
            },
            {
                text: "Un lien Limblight partagé sur Discord affiche maintenant un vrai aperçu",
            },
        ],
    },
    {
        id: "2026-10-26-b",
        date: "2026-10-26",
        items: [
            {
                text: "Un flim absent de TMDB ? « Mauvais flim ? » ou « + Ajouter un film » → « Créer une fiche » : titre, année, affiche, pays…",
            },
        ],
    },
    {
        id: "2026-10-26",
        date: "2026-10-26",
        items: [
            {
                text: "Sagas : crée-les depuis une collection TMDB (flims et ordre officiels), suis ce qu'il reste à voir",
                href: "#/sagas",
            },
            {
                text: "Tags & sagas sur la page d'un flim : tape, choisis dans la liste",
            },
            {
                text: "Réagis (icant, ❓, greg) et réponds aux commentaires",
            },
            {
                text: "Inbox : qui a réagi ou répondu à tes commentaires",
                href: "#/inbox",
            },
            {
                text: "Fil : les derniers commentaires du serveur",
                href: "#/fil",
            },
            {
                text: "Tes avis sur tes flims solo peuvent apparaître dans le Fil (ta séance reste privée)",
            },
            {
                text: "Stats : la carte du monde de nos flims, par pays d'origine",
                href: "#/stats",
            },
        ],
    },
    {
        id: "2026-10-25-d",
        date: "2026-10-25",
        items: [
            {
                text: "Import Letterboxd : tes notes sont reprises, et les flims marqués « vus » sans entrée de diary sont proposés",
                href: "#/diary",
            },
            {
                text: "Pas encore sur Letterboxd ? Exporte ton historique Limblight dans un fichier importable (Réglages)",
                href: "#/reglages",
            },
            {
                text: "Synchronise ton Letterboxd : chaque flim de ton diary arrive ici tout seul, avec ta note",
                href: "#/reglages",
            },
            {
                text: "« + Ajouter un flim » : ajoute un flim vu en solo à la main",
            },
            { text: "Nouveau logo" },
        ],
    },
    {
        id: "2026-10-25",
        date: "2026-10-25",
        items: [
            {
                text: "Demandes d'avis après les flims : active-les en un clic (soirées Ensemble et/ou flims solo)",
                href: href.settings,
            },
            {
                text: "Donne ton avis sur la page d'un flim : note, commentaire, personnage préféré",
            },
            { text: "Ajoute des tags à un flim depuis sa page" },
            {
                text: "Importe ton diary Letterboxd pour te taguer sur les séances",
                href: href.diary,
            },
            { text: "« J'étais là » sur chaque séance de l'Ensemble" },
            {
                text: "« Mauvais flim ? » et « Changer l'affiche » sous l'affiche d'une séance",
            },
            {
                text: "Le Mur : tes flims en couleur, les autres en gris (ou tout en couleur)",
            },
            { text: "Échap sur un flim ramène à la liste, pile sur ce flim" },
        ],
    },
];
