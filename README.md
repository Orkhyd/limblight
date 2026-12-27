# Limblight

The web portal of Limblight, a movie-night friend group's archive: every film watched together, ratings, comments, duels, taste maps and profiles. Live demo: https://limblight-demo.orkhyd.com

What it does and how it works with the Discord bot: https://limblight-demo.orkhyd.com/about/

## How the demo works

The demo runs entirely in your browser. The portal's API is answered in the page from pseudonymised fixture data bundled with the site (`web/demo-api`), so there is no account, no server and nothing is uploaded. What you change stays on your device, and the Reset button in the banner wipes it.

Only the web portal is published here, plus the few shared type and helper modules it imports from `src/`.

## Build the demo

Needs [Bun](https://bun.sh/).

```
sh web/demo-build.sh     # static site in web/dist-demo/
```

Serve `web/dist-demo/` with any static server. Set `DEMO_BASE` to build for a sub-path.

## Credits

- This product uses the TMDB API but is not endorsed or certified by TMDB. Film posters and portraits are loaded from TMDB.
- Fonts are self-hosted under the SIL Open Font License; the license files sit next to them in `web/public/fonts`.
- Trailers are plain links that open YouTube in a new tab; nothing from YouTube is loaded by the demo.

## License

MIT, see `LICENSE`. The fonts keep their own licenses.
