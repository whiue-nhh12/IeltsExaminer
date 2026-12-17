const levels = {
  a1: "a about after again all also am an and any are as at be because been before big but by can come could day did do down each even first for from get go good have he her here him his how i if in into is it just know like little long look made make many may me more most much must my new no not now of off old on one only or other our out over people place put said same say see she so some take than that the their them then there these they thing think this time to too up use very want was way we well were what when where which who will with work world would year you your",
  a2: "achieve across activity advice agree allow already although among appear area available avoid belong benefit both break build carry center certain choice class clear close collect common complete continue cost create customer decide describe design develop difference difficult discover education effect end energy enough environment example experience explain feel final follow form free friend future general group happen health history holiday hope however idea improve include increase information interest keep kind learn leave let life local low market mean mind money move music natural nature near necessary never offer often perhaps plan possible present problem product provide public reason result return right road role room rule seem service simple social something start stay study system teach together total travel try turn under understand until value while without yet",
  b1: "ability abroad accept account achieve actually advantage advice afford aim amount ancient approach argue article audience author average base behavior believe budget career challenge chance citizen climate coach communicate community compare competition concept condition consider control culture decision degree depend despite detail digital discuss economy effective effort employee encourage establish event evidence exercise expectation expert factor feature focus force foreign former goal growth habit identify imagine independent individual industry influence instruction interview introduce issue knowledge language leader legal level limit major manage method modern national notice observe opportunity order organize particular perform personal policy popular practice pressure prevent private process profession protect quality quick rather reach realize recent reduce relationship research resource responsibility result risk science scientist security serious several shape skill source specific standard structure suggest support surface technology traditional treatment",
  b2: "abandon abstract access accurate acknowledge acquire adjust alter analysis apparent appropriate assessment assumption authority aware brief capable capacity category circumstance civil colleague commission commit comprehensive concentrate conduct consequence consistent construct consume contribute convert convince coordinate crucial demonstrate deny derive dimension distinguish domestic dominate element emerge emphasis enable encounter enhance ensure equivalent estimate essential establish evaluate eventual expand explicit expose framework function generate guideline hypothesis illustrate implication implicit initial insight integrate interpretation justify maintain mechanism obtain objective outcome participate perceive perspective phenomenon principle priority proportion pursue range rational recover region rely relevant resolve respond retain reveal route significant strategy sufficient technique temporary theory transfer transform trend unique valid vary visible welfare widespread",
  c1: "abundant accelerate accommodate adjacent advocate aggregate allocate ambiguous analogy anticipate apparent arbitrary articulate coherent coincide commence compatible compile complementary conceivably concede consecutive constitute constrain contemporary contradict conventional convey correlate credible cumulative deduce deficit deliberate denote diminish discrete empirical encompass enforce entail erode exacerbate facilitate fluctuate forthcoming fundamental hierarchy holistic incentive inevitable infer inherent inhibit initiate innovate integral intermediate intrinsic invoke isolate manipulate mediate mandatory marginal mature mitigate mutual negate nonetheless notion offset paradigm parameter persist preliminary prevalent profound projection reconcile refine reinforce reluctant render respective restore restrict retrieve robust scenario subsequent subordinate substantial subtle supplement susceptible tentative thereby uniform validate whereby",
};

const wordSets = Object.fromEntries(
  Object.entries(levels).map(([level, words]) => [level, new Set(words.split(/\s+/))])
) as Record<keyof typeof levels, Set<string>>;

export function analyze(
  text: string,
  secs: number,
  pauseGapsMs: number[] = [],
  hasWordTimestamps?: boolean
) {
  const lower = text.toLowerCase();
  const fillerPattern = /\b(?:um|uh|erm|er|you know)\b/g;
  const fillerWords = lower.match(fillerPattern) || [];
  const rawWords = lower.match(/\b[a-z']+\b/g) || [];
  const lexicalWords = lower.replace(fillerPattern, " ").match(/\b[a-z']+\b/g) || [];

  const hasTimingMetrics = hasWordTimestamps ?? pauseGapsMs.length > 0;
  let pauseCount: number | null = hasTimingMetrics ? 0 : null;
  let longPauseCount: number | null = hasTimingMetrics ? 0 : null;
  let longPauseSec = 0;

  if (hasTimingMetrics) {
    let pauses = 0;
    let longPauses = 0;
    for (const milliseconds of pauseGapsMs) {
      const gap = milliseconds / 1000;
      if (gap > 0.3) {
        pauses++;
        if (gap > 1) {
          longPauses++;
          longPauseSec += gap;
        }
      }
    }
    pauseCount = pauses;
    longPauseCount = longPauses;
  }

  const repeatedSet = new Set<string>();
  for (let i = 1; i < lexicalWords.length; i++) {
    if (lexicalWords[i] === lexicalWords[i - 1]) {
      repeatedSet.add(lexicalWords[i]);
    }
  }
  for (let i = 3; i < lexicalWords.length; i++) {
    const prevPair = `${lexicalWords[i - 3]} ${lexicalWords[i - 2]}`;
    const currPair = `${lexicalWords[i - 1]} ${lexicalWords[i]}`;
    if (prevPair === currPair) {
      repeatedSet.add(currPair);
    }
  }
  const repeatedWords = Array.from(repeatedSet);

  const distinctWords = new Set(lexicalWords);
  const cefrEstimate = { a1: 0, a2: 0, b1: 0, b2: 0, c1: 0, unclassified: 0 };
  for (const word of distinctWords) {
    const level = (Object.keys(wordSets) as Array<keyof typeof levels>).find((key) =>
      wordSets[key].has(word)
    );
    if (level) cefrEstimate[level]++;
    else cefrEstimate.unclassified++;
  }

  const classified =
    Object.values(cefrEstimate).reduce((sum, count) => sum + count, 0) - cefrEstimate.unclassified;
  const duration = Math.max(1, secs);
  const articulationDuration = Math.max(1, duration - longPauseSec);
  const wordCount = lexicalWords.length;

  return {
    wordCount,
    spokenWordCount: rawWords.length,
    wpm: Math.round((wordCount / duration) * 60),
    articulationRate: Math.round((wordCount / articulationDuration) * 60),
    hasTimingMetrics,
    pauseCount,
    longPauseCount,
    longPauseDurationSec: hasTimingMetrics ? Number(longPauseSec.toFixed(2)) : null,
    fillerWords,
    repeatedWords,
    lexicalDiversity: wordCount ? Number((distinctWords.size / wordCount).toFixed(2)) : 0,
    cefrEstimate,
    cefrCoverage: distinctWords.size ? Number((classified / distinctWords.size).toFixed(2)) : 0,
    totalDurationSec: duration,
  };
}
