// One reaction as shown: the server's custom ones are images
// (web/public/emoji/<name>.png), anything else is a plain character.
const CUSTOM = new Set(["icant", "greg"]);

export const Emoji = ({ name }: { name: string }) =>
    CUSTOM.has(name) ? (
        <img
            className="emoji-img"
            src={`/emoji/${name}.png`}
            alt={`:${name}:`}
            title={`:${name}:`}
            width={20}
            height={20}
        />
    ) : (
        <span aria-hidden>{name}</span>
    );
