<p align="center">
  <a href="https://limblight-demo.orkhyd.com"><img src="web/readme/banner.png" width="820" alt="Limblight: a cinema audience seen from behind, facing the logo on the screen"></a>
</p>

<h3 align="center">Every film a group of friends has watched together</h3>

<p align="center">
  <a href="https://limblight-demo.orkhyd.com"><b>Try the live demo</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#build-the-demo">Build it</a>
</p>

A Discord bot notices movie night, records who was there and asks what they thought. Limblight is the website that goes with it: the archive, the ratings and comments, and everything that can be drawn from them. The interface is in French, where a film is a “flim”.

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/readme/seance-nuit.webp">
  <img src="web/readme/seance-rose.webp" alt="The page of one film night: poster, date, director and server rating">
</picture>
<br><b>Film nights</b><br>Who was there, what each person thought, and the server’s rating.
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/readme/sagas-nuit.webp">
  <img src="web/readme/sagas-rose.webp" alt="Nine sagas, each with its posters and a progress bar">
</picture>
<br><b>Sagas</b><br>Every film of a series in order, with the unseen ones in grey.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/readme/stats-nuit.webp">
  <img src="web/readme/stats-rose.webp" alt="Total film nights, hours and films, above a calendar of the year">
</picture>
<br><b>Statistics</b><br>A square for each day, then years, genres, directors and a taste map.
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/readme/duels-nuit.webp">
  <img src="web/readme/duels-rose.webp" alt="Two taglines facing each other with their votes">
</picture>
<br><b>Duels</b><br>Two members each hide a film behind a tagline. The most voted one gets watched.
</td>
</tr>
</table>

There are also member profiles, episode tracking for series, film requests, and a seasonal event page. The site has two themes, Nuit and Rose Néon. The pictures above follow your GitHub theme.

## How it works

1. **On Discord**, friends join a voice channel and start a film on Plex. The bot matches the two and records the film night.
2. **After the credits**, it messages each viewer for a rating, a comment and a favourite character.
3. **On Limblight**, the night joins the archive, with its poster and credits from TMDB.

This repo holds the website, built with React, TypeScript and Vite, plus the few shared modules it imports from `src/`. The bot itself is private.

The [demo](https://limblight-demo.orkhyd.com) is the same website without the bot. Its API is answered inside the page from the sample data in `web/demo-api`, so there is no account and no server. The members are made up and the history is scrambled. What you change stays in your browser, and the Reset button in the banner wipes it.

## Build the demo

You need [Bun](https://bun.sh/).

```sh
sh web/demo-build.sh     # static site in web/dist-demo/
```

Serve `web/dist-demo/` with any static server. Set `DEMO_BASE` to build for a sub-path.

## Credits and license

- This product uses the TMDB API but is not endorsed or certified by TMDB. Film posters and portraits come from TMDB.
- Fonts are self-hosted. Their license files are in [`web/public/fonts`](web/public/fonts).
- Trailers are plain links to YouTube. The demo loads nothing from it.

The code is under the [MIT license](LICENSE). The fonts keep their own licenses.
