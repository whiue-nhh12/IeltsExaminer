type RubricInput = {
  part: number;
  question: string;
  durationSec: number;
  transcript?: string;
  metrics: unknown;
  azure: unknown;
};

const descriptorSummary = [
  "Use these paraphrased IELTS Speaking band-descriptor anchors. Judge the whole response rather than matching one phrase.",
  "Fluency and Coherence: band 5 responses often need frequent pauses or repetition and develop ideas unevenly; band 6 sustain speech with some hesitation and generally link ideas; band 7 develop answers at length with clear progression and flexible linking, though occasional repetition or self-correction remains; band 8 are fluent and coherent with rare hesitation.",
  "Lexical Resource: band 5 relies on a limited range and may choose words imprecisely; band 6 has enough range to discuss topics and attempts paraphrase; band 7 uses a flexible range including some less common items and collocations with occasional imprecision; band 8 uses a broad range precisely and naturally.",
  "Grammar: band 5 relies heavily on simple forms with frequent errors; band 6 uses simple and complex forms with some error-free sentences; band 7 uses varied complex forms with frequent accurate sentences and few systematic errors; band 8 uses a wide range flexibly with a high proportion of accurate sentences.",
  "Pronunciation: assess intelligibility, word and sentence stress, rhythm, intonation, and sound production together. Band 5 issues can sometimes make understanding harder; band 6 is generally understandable despite recurring weaknesses; band 7 is clear throughout most of the response with effective use of phonological features; band 8 is easy to understand with only occasional lapses. Do not penalize accent identity.",
].join("\n");

export function buildRubricPrompt({ part, question, durationSec, transcript, metrics, azure }: RubricInput) {
  const hasTranscriptOnly = Boolean(transcript && transcript.trim());
  const intro = hasTranscriptOnly
    ? "You are an IELTS Speaking practice examiner. Evaluate the candidate response below using the verbatim transcript, deterministic fluency metrics, and OpenPronounce IPA/prosody pronunciation evidence."
    : "You are an IELTS Speaking practice examiner. Evaluate the attached candidate audio using the descriptors below and the supplied evidence.";

  return [
    intro,
    descriptorSummary,
    "Return one JSON object matching the supplied schema. Include a verbatim English transcript with fillers such as um and uh. Give each criterion a band from 0 to 9 in half-band increments, with strengths and specific improvements in Vietnamese. Annotate only errors actually present. Vocabulary upgrades must preserve intended meaning. The sample answer should preserve the candidate's ideas and sound natural, conversational, and achievable at approximately Band 7.5 (avoid overly academic or unnatural Band 8.5+ wording). In `sampleCollocations`, list 4 to 6 practical Band 7.0-7.5 collocations, idioms, phrasal verbs, or topic vocabulary actually used in `sampleAnswer`, each with a concise Vietnamese meaning (`meaningVi`) and the exact sentence/clause from `sampleAnswer` (`exampleFromSample`). Never promise an official score.",
    "For Vietnamese learners, watch for final consonants and clusters, including plural and past-tense endings, the sounds in think and ship, word stress, linking, rhythm, and intonation. Mention an issue only when the recording or pronunciation evidence supports it; do not infer errors from nationality.",
    "Part " + part + " question: " + question,
    "Speaking duration: " + durationSec + " seconds.",
    ...(hasTranscriptOnly ? ["Candidate verbatim transcript: " + transcript!.trim()] : []),
    "Deterministic metrics (an empty or zero value may mean unavailable): " + JSON.stringify(metrics),
    "Pronunciation & IPA evidence (from local OpenPronounce), if present: " + JSON.stringify(azure),
    part === 2 && durationSec < 60
      ? "The Part 2 response is under 60 seconds. Apply a conservative Fluency and Coherence ceiling of 6.0 and explain the limited development."
      : "For Part 1, briefly answer and extend the point; for Part 3, develop the reasoning and examples.",
  ].join("\n\n");
}
