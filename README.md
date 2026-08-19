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
badly — most names sit in a narrow band on every axis — which leaves four-fifths of the
plane empty. Ranking preserves order and spreads the points; the cost is that
on-screen distance no longer reads as difference in score. Sorting and
similarity still use the raw values.

### Similarity

Blended, and mostly explainable:

- **shared triliteral root** (weight 0.50) — Muhammad, Ahmad, Hamid and Mahmoud
  all sit on ح-م-د. A parent recognises that instantly, and an embedding of
  their English glosses would miss it entirely, because the glosses differ.
- **same meaning category** (0.15)
- **distance in the axis space** (0.20)
- **embedding cosine** (0.15) — a tiebreak, and optional

Because the first three carry 85%, the app works well with no embedding
provider configured at all.

### Verification

`verified: true` is set by a human reading the entry against Lane's
*Arabic-English Lexicon* and Hans Wehr, one entry at a time, and by nothing
else. Separately, every entry is checked mechanically against Lane — see
[Checking against a lexicon](#checking-against-a-lexicon) — which is a real
check and a narrower claim, and the two are never conflated in the UI.

`npm run data:build` ships an entry only if it is **verified** or
**attributed** — carrying the named sources its meaning was quoted from, which
the card prints. A model draft with neither is refused. `ALLOW_UNVERIFIED=1`
lifts that for local UI work and is **refused when `CI=true`**, so it cannot
reach production. While the bundle contains anything unverified the app shows a
banner on every screen and stops claiming its entries are checked.

Names are flagged, not excluded. Where a name is one of the divine names, the
entry says so and points at the correct `Abd al-` form. Where scholars differ,
the entry says they differ and does not take a side.

## Data pipeline

Every step writes a committed JSON file, so enrichment is reviewed as an
ordinary diff and the site build is deterministic, offline, and needs no API key.

```
npm run data:scrape      # five name sites  → data/scraped.json     (attributed)
npm run data:lexicon     # Lane's TEI XML   → data/lexicon.json     (Perseus, PD)
npm run data:scraped     # score, filter, check against Lane
                         #                  → data/scraped-candidates.json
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

### The scraped corpus

The bulk of the shipped names come from five name sites, crawled by
`npm run data:scrape`:

| Source | What it gives | Rows |
| --- | --- | --- |
| muslimnames.com | Latin, **Arabic**, meaning, gender | 14,564 |
| muslimname.info | Latin, meaning, gender | 3,582 |
| searchtruth.com | Latin, meaning, gender | 3,311 |
| humanappeal.org.uk | one article, meanings by section | 59 |
| earabiclearning.com | one article, girls' names | 81 |

21,597 rows dedupe to 13,958 distinct names, of which 3,515 are attested by more
than one site. Only names an **Arabic form** could be found for are shippable,
which in practice means muslimnames.com had to be one of the sources.

The crawler only ever requests those five hosts — the URL list is computed up
front from known path patterns and no link on any page is followed, so an ad or
an outbound link cannot pull the crawl elsewhere. Pages are cached to
`data/.scrape-cache/` (gitignored) so re-parsing costs no traffic.

**What this data is not.** Baby-name sites copy each other, so agreement across
five of them can be one source counted five times. Their meanings carry no
citation, and some are plainly wrong — the corpus has Hira glossed as حيرة
(confusion) where the cave is حراء. Nothing here has been near a lexicon.

**What makes it publishable anyway.** Every entry carries the sites its meaning
came from, and the card prints them. That is a weaker claim than the site
otherwise makes, and an honest one. `data:build` will ship an entry that is
`verified` **or** attributed, and nothing else — a model draft with no
attribution is still refused.

### Checking against a lexicon

> The XML is not committed (80MB). Fetch it once with:
> ```
> mkdir -p data/.lane-cache && cd data/.lane-cache
> curl -s https://api.github.com/repos/laneslexicon/lexicon_xml/contents \
>   | grep -o 'https://raw[^"]*\.xml' | xargs -n1 -P4 curl -sSLO
> ```


Every candidate is looked up in Edward Lane's *An Arabic-English Lexicon*
(London, 1863–1893), the standard scholarly lexicon of classical Arabic. The
source is the Perseus Digital Library TEI XML as corrected by the
[Lane's Lexicon project](https://laneslexicon.github.io) — 80MB of
Buckwalter-encoded ASCII, parsed by `npm run data:lexicon` into an index of
26,155 Arabic headwords with Lane's own definitions.

`npm run data:scraped` then runs the check, and every name lands in one of three
states, which the card renders differently:

| State | Count | What the page shows |
| --- | --- | --- |
| **Agrees** | 210 | Lane's definition, cited, under his headword. Gains Lane's root. Marked as checked. |
| **Differs** | 505 | Both readings, side by side, saying they differ. No winner declared. |
| **Absent** | 1,085 | Unchanged: quoted from name sites, labelled unchecked. |

Agreement means Lane's definition shares content vocabulary with the sites'.
Two independent sources agreeing on **both** the spelling and the sense is
strong evidence the entry is right, and it is what earns
`verifiedAgainst: ["Lane's Arabic-English Lexicon"]`.

A disagreement is reported, never resolved. The scraped Arabic is sometimes
wrong, so a mismatch can equally mean the name sites mis-transliterated as that
Lane contradicts them — and nothing in this pipeline can tell which. For the
same reason a differing entry gets no root: a homograph match would attach the
wrong one.

`verified: true` still means a human read the entry against Lane and Hans Wehr.
Nothing automated sets it. What the check establishes is narrower and labelled
as such: the meaning has been checked against a lexicon, and here is what the
lexicon says.

### Roots

Root carries 0.5 of the similarity blend — it is the strongest signal in the
design, and it was `null` for every scraped name. It now comes from two places:

- **210 stated by Lane.** Where his entry corroborates the meaning, his root
  comes with it.
- **1,114 derived from the spelling.** Not affix-stripping: a blind stemmer
  returns three letters for any word, including names that have no Arabic root.
  Instead each candidate root is checked against the **4,310 roots Lane
  attests**, and is only proposed if the letters the name adds to it are letters
  Arabic morphology is allowed to add.

Measured against the names whose root Lane states outright: **97% of the derived
roots are the one Lane gives**, with the extractor abstaining on 15%. It abstains
because some cases have no answer — أميرة is أ م ر with the alif inside the root,
أيمن is ي م ن with the alif a prefix, and the two are surface-identical. A
missing root is a gap; a wrong one is a false claim. Derived roots render with a
dashed chip and a trailing `?` so the two kinds are never confused.

**476 names still have no root, and that is the correct answer.** Ibrahim,
Maryam and Yusuf are Hebrew; Arabic grammarians class such names as أعجمي,
outside the root system entirely. Manufacturing three letters for them would be
a claim about morphology that is simply untrue.

Two bugs surfaced while doing this, both of which had been silently costing
whole classes of name:

- Lane files geminate roots under their two distinct letters — ح ب for ح ب ب —
  so every geminate root was being dropped as an alphabet article. That was the
  root of Habiba, Bilal, Hubb and several hundred others.
- muslimnames.com publishes **لتي** as the Arabic for Lina, Noor, Hamza and 39
  other unrelated names. The Arabic is now checked against the Latin spelling,
  Wikidata's form is preferred where it has one (76 names), and the rest are
  dropped rather than shown with the wrong Arabic.

### Why the axes are sparse

A scraped row is a spelling, an Arabic form and a gloss. From that,
`scripts/lib/heuristics.ts` derives `pronounceability`, `syllableWeight` and
`sound` (functions of the spelling) and `tone` (a weighted mean over the
vocabulary the gloss uses).

There was a fifth axis, **era** (classical vs contemporary). It was removed:
whether a name is attested among the first generations or coined last decade is
a historical fact about the name, not a property of its letters or its gloss, so
nothing in this corpus could score it and it only ever drew an empty plane. An
axis the data cannot support is worse than one axis fewer. `tone` follows the
same rule but survives, because most glosses can be read — the ones that cannot
carry no tone score rather than a default.

So `axes` is a sparse map. A name is simply absent from any plane using an axis
it has no score for, the axis picker labels how many names each axis covers, and
an axis nothing is scored on is not offered. The alternative — defaulting the
unscored to 0.5 — draws a hard line of hundreds of points across the plane and
asserts they share a property they merely share our ignorance of.

This is a floor, not a ceiling: `npm run data:enrich` overwrites heuristic
scores with model scores wherever it runs.

### Why heuristic scores are legitimate here

The plane plots **percentile rank**, not raw score (see `src/lib/layout.ts`), so
only the ordering these functions produce is ever visible. A function of the
spelling can rank names by how many unfamiliar graphemes they carry; it cannot
tell you true difficulty, and it does not claim to. Checked against the frozen
rubric anchors, the ordering holds: Sara 0.96 > Yusuf 0.92 > Khadija 0.78.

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
