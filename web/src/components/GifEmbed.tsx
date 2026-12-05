import { useState } from "react";
import { gifProxyPath } from "../richText";

// A GIF in a member's text (see parseGif), shown in place, not a link.
// The image comes through the site's own /api/gif, which fetches it and
// keeps it: the browser never calls the GIF's host. Spans, not divs: it
// lands inside a <p>. If the image fails to load
// (deleted, blocked), the link as typed shows instead.
export const GifEmbed = ({ src, url }: { src: string; url: string }) => {
    const [failed, setFailed] = useState(false);
    if (failed || import.meta.env.MODE === "demo") return <>{url}</>;
    return (
        <span className="gif">
            <img
                src={gifProxyPath(src)}
                alt="GIF"
                loading="lazy"
                onError={() => setFailed(true)}
            />
        </span>
    );
};
