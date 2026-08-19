/**
 * THE RUBRIC IS FROZEN.
 *
 * Scores are only comparable if every name was judged against the same
 * yardstick. Scoring names one at a time with no anchors produces numbers that
 * look quantitative and are not — "0.7 pronounceable" drifts between the third
 * call and the ninetieth.
 *
 * The anchors below pin the scale. Once names have been scored and shipped,
 * editing an anchor silently re-scales the entire existing dataset without
 * changing a single stored number. If a scale genuinely needs to change, bump
 * RUBRIC_VERSION and re-score everything — do not quietly edit an anchor.
 */
export const RUBRIC_VERSION = 1

/** Names deliberately spanning each scale, used in every scoring request. */
export const ANCHORS = {
  pronounceability: [
    { name: 'Sara', score: 0.97, why: 'Two open syllables, no sound absent from English.' },
    { name: 'Yusuf', score: 0.8, why: 'Familiar shape; only the stress is uncertain.' },
    { name: 'Khadijah', score: 0.5, why: 'The kh- is unfamiliar and the ending is often guessed wrong.' },
    { name: 'Thuwaybah', score: 0.15, why: 'Th- plus a diphthong plus an unfamiliar ending.' },
  ],
  syllableWeight: [
    { name: 'Nur', score: 0.05, why: 'One light syllable.' },
    { name: 'Zayd', score: 0.12, why: 'One heavy closed syllable.' },
    { name: 'Fatimah', score: 0.55, why: 'Three light syllables.' },
    { name: 'Abdurrahman', score: 0.98, why: 'Five syllables, several heavy.' },
  ],
  era: [
    { name: 'Khadijah', score: 0.05, why: 'Companion of the earliest generation; unmistakably classical.' },
    { name: 'Aisha', score: 0.25, why: 'Classical, but in continuous common use since.' },
    { name: 'Yasmin', score: 0.7, why: 'Old word, but its use as a given name is largely modern.' },
    { name: 'Lian', score: 0.95, why: 'Contemporary usage with no classical attestation as a name.' },
  ],
  tone: [
    { name: 'Abdullah', score: 0.02, why: 'Meaning is servitude to God; purely devotional.' },
    { name: 'Iman', score: 0.15, why: 'Faith itself — devotional, but an abstract quality rather than an act.' },
    { name: 'Karim', score: 0.5, why: 'Generous: a virtue that is both a divine attribute and a human trait.' },
    { name: 'Yasmin', score: 0.95, why: 'A flower. Entirely of the world.' },
  ],
  sound: [
    { name: 'Layla', score: 0.05, why: 'All liquids and open vowels; nothing emphatic.' },
    { name: 'Amina', score: 0.2, why: 'Nasals and open vowels, gentle throughout.' },
    { name: 'Bilal', score: 0.55, why: 'Balanced; the plosive opening is offset by liquids.' },
    { name: 'Qadir', score: 0.9, why: 'Emphatic uvular onset and a closed, hard finish.' },
  ],
} as const

export const SCORING_SYSTEM_PROMPT = `You are assisting with a reference work on Arabic and Islamic given names. Your output will be reviewed by a human against Lane's Arabic-English Lexicon and Hans Wehr before publication, so your job is to produce an accurate, checkable draft — not a confident one.

RULES

1. Accuracy over coverage. If you do not know a name's meaning with reasonable confidence, say so in \`uncertain\` and give your best reading in \`meaning\`. A flagged uncertainty is useful; a fabricated etymology is not, and it will be published under someone's child's name.

2. Never invent frequency data. You have no access to naming statistics. Do not estimate popularity, do not rank by "commonly used", and do not let an impression of popularity influence any score. The one exception is \`spellings[].commonness\`, which is an explicitly-labelled relative ordering of transliterations of the SAME name — not a claim about the name's overall popularity.

3. Score against the anchors, not against your impression. Each axis comes with anchor names and fixed scores. Place each name relative to those anchors. Anchors are the scale; your intuition is not.

4. Flag, do not adjudicate. Where scholars differ, state that they differ and what the positions are. Never pick a side, never issue a ruling, never use the words permissible or impermissible in your own voice.

5. Divine names. Names of Allah are not used bare as given names; they take the \`Abd al-\` construction. When a name is one of the divine names in its bare form, you MUST emit a note with kind "requires-abd-prefix" naming the correct \`Abd al-\` form. This is not a matter of scholarly disagreement and must never be omitted.

6. Cross-language collisions. If a name reads badly or comically in another language its family is likely to speak — Urdu, Turkish, Malay, English — emit a "cross-language" note. Be factual and brief.

7. Roots. Give the triliteral (occasionally quadriliteral) root where the name has one. Names borrowed from Persian, Turkish or elsewhere often have none — return null rather than inventing an Arabic root for a non-Arabic word.`

/**
 * Rendered once and cached. Kept byte-stable across the whole run — any change
 * invalidates the cache prefix for every remaining batch.
 */
export function renderRubric(): string {
  const sections = Object.entries(ANCHORS).map(([axis, anchors]) => {
    const lines = anchors
      .map((a) => `  - ${a.name} = ${a.score} — ${a.why}`)
      .join('\n')
    return `${axis}:\n${lines}`
  })
  return `AXIS ANCHORS (rubric v${RUBRIC_VERSION})\n\nEvery axis runs 0..1. Place each name relative to these fixed points.\n\n${sections.join('\n\n')}`
}
