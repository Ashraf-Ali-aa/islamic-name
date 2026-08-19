# Islamic Names

Find Islamic baby names by the qualities people actually weigh up — how easy a
name is to say, how long it is, whether it is classical or contemporary, whether
its meaning points to devotion or to the world.

Pick a spot on a plane whose two axes you choose. The nearest name appears in
English and Arabic with its meaning; related names light up on the plane as
connected points, and spelling variants sit behind a horizontal swipe.

Static site: TanStack Start, fully prerendered, deployed to GitHub Pages. No
server, no database, no accounts.

## How it works

### The plane

Five axes, any two of which form the plane:

| Axis | Low | High |
|---|---|---|
| Pronounceability | Takes practice | Easy to say |
| Length | Short | Long |
| Era | Classical | Contemporary |
| Meaning | Devotional | Worldly |
| Sound | Soft | Strong |

Meaning category (devotion, virtue, nature, light…) is the *colour* of each
point, which buys a third dimension without a third axis.

There is deliberately **no popularity axis**. A language model cannot know
naming frequency, and asking it for one produces a confident fabrication. Real
prominence data from Wikidata exists in the pipeline, but it only orders the
review queue — it never reaches the UI, where it would be misread as a
statistic about babies rather than about documented historical figures.

Points are placed by **percentile rank**, not raw score. Raw scores cluster
badly — most classical names sit at era ≈ 0.05 — which leaves four-fifths of the
plane empty. Ranking preserves order and spreads the points; the cost is that
on-screen distance no longer reads as difference in score. Sorting and
similarity still use the raw values.

### Similarity

Blended, and mostly explainable:

- **shared triliteral root** (weight 0.50) — Muhammad, Ahmad, Hamid and Mahmoud
  all sit on ح-م-د. A parent recognises that instantly, and an embedding of
  their English glosses would miss it entirely, because the glosses differ.
- **same meaning category** (0.15)
- **distance in the 5-axis space** (0.20)
- **embedding cosine** (0.15) — a tiebreak, and optional

Because the first three carry 85%, the app works well with no embedding
provider configured at all.

### Verification

Meanings are drafted by a model and are **not publishable until a human has
checked them** against Lane's *Arabic-English Lexicon* and Hans Wehr. The
pipeline enforces this: `npm run data:build` ships only entries with
`verified: true`. `ALLOW_UNVERIFIED=1` exists for local UI work and is
**refused when `CI=true`**, so a draft cannot reach production. When a bundle
does contain drafts, the app shows a banner on every screen and stops claiming
its entries are checked.

Names are flagged, not excluded. Where a name is one of the divine names, the
entry says so and points at the correct `Abd al-` form. Where scholars differ,
the entry says they differ and does not take a side.

## Data pipeline

Every step writes a committed JSON file, so enrichment is reviewed as an
ordinary diff and the site build is deterministic, offline, and needs no API key.

```
npm run data:roster      # Wikidata SPARQL  → data/roster.json      (CC0)
npm run data:etymology   # Wiktionary       → data/etymology.json   (CC BY-SA)
npm run data:enrich      # Claude           → data/candidates.json  (DRAFTS)
npm run data:embed       # Voyage, optional → data/embeddings.json
npm run data:build       # validate + merge → src/data/names.json
npm run data:queue       # what to review next
```

`data:enrich` needs `ANTHROPIC_API_KEY` (or an `ant auth login` profile).
`data:embed` needs `VOYAGE_API_KEY` and is safe to skip — Anthropic has no
embeddings endpoint, which is why this step uses a different provider.

### Why not scrape

Baby-name sites copy each other, so finding the same meaning on five sites means
finding one source five times. Their meaning text is also authored prose, which
is the part that would actually be copied. Wikidata is CC0 and structured;
Wiktionary is CC BY-SA and carries real etymologies and root letters. Both are
attributed in the site footer.

Getting from "Arabic given names on Wikidata" to a usable roster took four
filters, each added because of something the data actually did:

- `P1705@ar` alone misses Yusuf, Maryam, Fatima, Omar, Layla and Bilal — those
  items tag the native label `mul` and store the *Latin* transliteration.
- Broadening to `P407 = Arabic` fixes that but admits Jessica, Maria and Eva,
  which claim Arabic among many languages. Writing system doesn't separate them
  either — all of them carry Arabic script.
- So the second opinion is whether Wiktionary has a real Arabic *lemma*.
- That still admits transliteration stubs: مارسيل has a genuine Arabic section
  whose entire definition is `# [[Marcel]]`. An Arabic word glosses to a
  meaning; a transliterated foreign name glosses to the foreign name.

Current yield: 1,192 raw → **623 qualifying Arabic names**.

### The review queue is stratified, not ranked

Wikidata prominence tracks documented historical figures, who are overwhelmingly
men. The top 150 names by raw prominence is **130 boys to 20 girls**. The queue
therefore takes equal shares of each gender, ranked within each, so the two
planes are equally populated.

```
npm run data:queue 150
```

Work it top-down: check the meaning against a lexicon, fix what's wrong, then
set `verified: true` and list your sources in `sources.verifiedAgainst`.

## Development

```
npm install
npm run dev                       # localhost:3000
ALLOW_UNVERIFIED=1 npm run data:build   # build with drafts, for UI work
npm run build && npx vite preview
```

`scripts/seed-draft.ts` holds a small hand-written stand-in for the enrichment
step so the UI is testable before spending API budget. Delete it once the real
enrichment has run.

## Deployment

Pushing to `main` builds and publishes to GitHub Pages. The workflow derives
`BASE_PATH` from the repository name, so a fork or rename doesn't break every
asset URL, and writes a `404.html` fallback since Pages has no SPA rewrite.

Every name gets a prerendered page at `/name/<slug>` with its meaning and Arabic
in the HTML — the list view's links are what the prerenderer crawls to find
them, so breaking those links silently breaks the site's search visibility.

## Attribution

Roster and Arabic forms from [Wikidata](https://www.wikidata.org) (CC0). Roots
and vowelled forms from [Wiktionary](https://en.wiktionary.org) (CC BY-SA 4.0).
Noto Naskh Arabic under the SIL Open Font License 1.1.

This is a reference, not a ruling.
