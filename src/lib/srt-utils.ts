export interface SrtCue {
  id: string;
  index: number;
  start: number; // in seconds
  end: number;   // in seconds
  text: string;
}

export const timeToSeconds = (time: string): number => {
  if (!time) return 0;
  // Normalize comma and period
  const cleaned = time.trim().replace('.', ',');
  const parts = cleaned.split(':');

  if (parts.length === 3) {
    const hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    const secondsParts = (parts[2] || '').split(',');
    const seconds = parseInt(secondsParts[0], 10) || 0;
    const msStr = (secondsParts[1] || '0').padEnd(3, '0').slice(0, 3);
    const milliseconds = parseInt(msStr, 10) || 0;
    return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
  } else if (parts.length === 2) {
    const minutes = parseInt(parts[0], 10) || 0;
    const secondsParts = (parts[1] || '').split(',');
    const seconds = parseInt(secondsParts[0], 10) || 0;
    const msStr = (secondsParts[1] || '0').padEnd(3, '0').slice(0, 3);
    const milliseconds = parseInt(msStr, 10) || 0;
    return minutes * 60 + seconds + milliseconds / 1000;
  }
  return 0;
};

export const secondsToTime = (totalSeconds: number): string => {
  if (isNaN(totalSeconds) || totalSeconds < 0) totalSeconds = 0;
  const totalMs = Math.max(0, Math.round(totalSeconds * 1000));
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor((totalMs % 3600000) / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;

  const pad = (num: number, size = 2) => num.toString().padStart(size, '0');

  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(ms, 3)}`;
};

export const parseSrt = (srtContent: string): SrtCue[] => {
  if (!srtContent || !srtContent.trim()) return [];

  // Strip UTF-8 BOM / zero-width chars and normalize CRLF/CR to LF
  const normalized = srtContent
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const cues: SrtCue[] = [];
  const rawBlocks = normalized.trim().split(/\n\s*\n/);
  const timeRangeRegex =
    /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/;

  for (let bIndex = 0; bIndex < rawBlocks.length; bIndex++) {
    const block = rawBlocks[bIndex].trim();
    if (!block || /^WEBVTT\b/i.test(block)) continue;

    const lines = block.split('\n');
    // Support blocks that accidentally omit blank lines between cues
    const timeLineIndices: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (timeRangeRegex.test(lines[i])) {
        timeLineIndices.push(i);
      }
    }

    if (timeLineIndices.length === 0) continue;

    for (let t = 0; t < timeLineIndices.length; t++) {
      const timeLineIndex = timeLineIndices[t];
      const nextTimeLineIndex = t + 1 < timeLineIndices.length ? timeLineIndices[t + 1] : lines.length;

      let index = cues.length + 1;
      if (timeLineIndex > 0) {
        const prevLine = lines[timeLineIndex - 1].trim();
        const potentialIndex = parseInt(prevLine, 10);
        if (!isNaN(potentialIndex) && /^\d+$/.test(prevLine)) {
          index = potentialIndex;
        }
      }

      // If there's another cue following in the same block with an index line right above it, exclude that index line from text
      let textEndLine = nextTimeLineIndex;
      if (t + 1 < timeLineIndices.length && textEndLine - 1 > timeLineIndex) {
        const maybeNextIndex = lines[textEndLine - 1].trim();
        if (/^\d+$/.test(maybeNextIndex)) {
          textEndLine -= 1;
        }
      }

      const timeMatch = lines[timeLineIndex].match(timeRangeRegex);
      if (timeMatch) {
        const start = timeToSeconds(timeMatch[1]);
        const end = timeToSeconds(timeMatch[2]);
        const text = lines.slice(timeLineIndex + 1, textEndLine).join('\n').trimEnd();

        cues.push({
          id: `cue-${index}-${bIndex}-${t}-${Math.random().toString(36).substring(2, 7)}`,
          index,
          start,
          end,
          text
        });
      }
    }
  }

  return cues;
};

export const compileSrt = (cues: SrtCue[]): string => {
  return cues
    .filter(cue => cue && typeof cue.start === 'number' && typeof cue.end === 'number')
    .map((cue, i) => {
      const start = secondsToTime(cue.start);
      const end = secondsToTime(cue.end);
      const text = (cue.text || '').trim();
      return `${i + 1}\n${start} --> ${end}\n${text}`;
    })
    .join('\n\n');
};

export const shiftSrtTime = (cue: SrtCue, shiftInSeconds: number): SrtCue => {
  const originalDuration = Math.max(0, cue.end - cue.start);
  const newStart = Math.max(0, cue.start + shiftInSeconds);
  const minDur = Math.min(0.1, originalDuration);
  const newEnd = Math.max(newStart + minDur, cue.end + shiftInSeconds);
  return {
    ...cue,
    start: newStart,
    end: newEnd,
  };
};

export const shiftAllCues = (cues: SrtCue[], shiftInSeconds: number): SrtCue[] => {
  return cues.map(cue => shiftSrtTime(cue, shiftInSeconds));
};

export interface SplitSrtOptions {
  maxCharsPerCue?: number;
  maxDurationSeconds?: number;
}

const packWordsByMaxChars = (words: string[], maxChars: number): string[][] => {
  if (words.length === 0) return [];
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const word of words) {
    const nextLen = current.length === 0 ? word.length : currentLen + 1 + word.length;
    if (current.length > 0 && nextLen > maxChars) {
      chunks.push(current);
      current = [word];
      currentLen = word.length;
    } else {
      current.push(word);
      currentLen = nextLen;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
};

const subdivideWordsBalanced = (words: string[], groupCount: number): string[][] => {
  if (groupCount <= 1 || words.length <= 1) return [words];
  const groups = Math.min(groupCount, words.length);
  const totalWeight = words.reduce((sum, w) => sum + Math.max(1, w.length), 0);
  const targetWeight = totalWeight / groups;

  const result: string[][] = [];
  let current: string[] = [];
  let currentWeight = 0;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const w = Math.max(1, word.length);
    const remainingWords = words.length - i;
    const remainingGroupsNeeded = groups - result.length;

    if (
      current.length > 0 &&
      remainingGroupsNeeded > 1 &&
      remainingWords >= remainingGroupsNeeded &&
      currentWeight + w * 0.5 > targetWeight
    ) {
      result.push(current);
      current = [word];
      currentWeight = w;
    } else {
      current.push(word);
      currentWeight += w;
    }
  }
  if (current.length > 0) result.push(current);
  return result;
};

/**
 * Splits SRT cues by max characters per cue (without breaking words) and/or
 * max duration per cue (seconds), keeping exact proportional sync across each cue.
 */
export const splitSrtCues = (srtContent: string, options: SplitSrtOptions): string => {
  const maxChars = options.maxCharsPerCue && options.maxCharsPerCue > 0 ? Math.floor(options.maxCharsPerCue) : 0;
  const maxDur = options.maxDurationSeconds && options.maxDurationSeconds > 0 ? options.maxDurationSeconds : 0;

  if (!maxChars && !maxDur) return srtContent;

  const originalCues = parseSrt(srtContent);
  if (originalCues.length === 0) return srtContent;

  const newCues: SrtCue[] = [];

  for (const cue of originalCues) {
    const words = cue.text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (words.length === 0) {
      newCues.push(cue);
      continue;
    }

    const cueDuration = Math.max(0.05, cue.end - cue.start);

    // 1. Word-aware max character split
    let wordGroups: string[][] = maxChars > 0 ? packWordsByMaxChars(words, maxChars) : [words];

    // 2. Enforce max duration per cue (still word-aware)
    if (maxDur > 0) {
      const totalCharsAll = wordGroups.reduce(
        (sum, g) => sum + Math.max(1, g.join(" ").length),
        0
      );
      const durationBoundedGroups: string[][] = [];
      for (const group of wordGroups) {
        const groupChars = Math.max(1, group.join(" ").length);
        const estimatedDur = (cueDuration * groupChars) / totalCharsAll;
        if (estimatedDur > maxDur + 0.001 && group.length > 1) {
          const neededParts = Math.ceil(estimatedDur / maxDur);
          durationBoundedGroups.push(...subdivideWordsBalanced(group, neededParts));
        } else {
          durationBoundedGroups.push(group);
        }
      }
      wordGroups = durationBoundedGroups;
    }

    if (wordGroups.length <= 1) {
      newCues.push({
        ...cue,
        text: wordGroups[0].join(" "),
      });
      continue;
    }

    // 3. Assign exact gapless timestamps weighted by character count (zero drift)
    const weights = wordGroups.map((g) => Math.max(1, g.join(" ").length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let cursor = cue.start;

    for (let i = 0; i < wordGroups.length; i++) {
      const isLast = i === wordGroups.length - 1;
      const segDur = (cueDuration * weights[i]) / totalWeight;
      const segStart = cursor;
      const segEnd = isLast ? cue.end : cursor + segDur;
      cursor = segEnd;

      newCues.push({
        id: `cue-split-${newCues.length + 1}-${Math.random().toString(36).substring(2, 7)}`,
        index: newCues.length + 1,
        start: segStart,
        end: Math.max(segStart + 0.02, segEnd),
        text: wordGroups[i].join(" "),
      });
    }
  }

  return compileSrt(newCues);
};

export const redistributeSrt = (srtContent: string, maxWordsPerCue: number): string => {
  const originalCues = parseSrt(srtContent);
  if (originalCues.length === 0) return srtContent;

  const newCues: SrtCue[] = [];

  originalCues.forEach((cue) => {
    const words = cue.text.split(/\s+/).filter(Boolean);
    if (words.length <= maxWordsPerCue) {
      newCues.push(cue);
    } else {
      const cueDuration = Math.max(0.1, cue.end - cue.start);
      const timePerWord = cueDuration / words.length;
      let currentWordIndex = 0;
      let cueStartTime = cue.start;

      while (currentWordIndex < words.length) {
        const chunk = words.slice(currentWordIndex, currentWordIndex + maxWordsPerCue);
        const chunkText = chunk.join(' ');
        const chunkDuration = chunk.length * timePerWord;

        newCues.push({
          id: `cue-redist-${newCues.length + 1}-${Math.random().toString(36).substring(2, 7)}`,
          index: newCues.length + 1,
          start: cueStartTime,
          end: cueStartTime + chunkDuration,
          text: chunkText,
        });

        cueStartTime += chunkDuration;
        currentWordIndex += maxWordsPerCue;
      }
    }
  });

  return compileSrt(newCues);
};

export interface SrtValidationResult {
  valid: boolean;
  errors: string[];
  cueCount: number;
  totalDurationSeconds: number;
}

export const validateSrt = (srtContent: string): SrtValidationResult => {
  if (!srtContent || !srtContent.trim()) {
    return {
      valid: false,
      errors: ["SRT content is empty."],
      cueCount: 0,
      totalDurationSeconds: 0,
    };
  }

  const cues = parseSrt(srtContent);
  const errors: string[] = [];

  if (cues.length === 0) {
    errors.push("No valid subtitle cues found. Standard format is: 1 \\n 00:00:00,000 --> 00:00:05,000 \\n Subtitle text");
  }

  let maxEnd = 0;
  cues.forEach((cue, i) => {
    if (cue.end < cue.start) {
      errors.push(`Cue #${i + 1}: End time (${secondsToTime(cue.end)}) is earlier than start time (${secondsToTime(cue.start)}).`);
    }
    if (!cue.text.trim()) {
      errors.push(`Cue #${i + 1}: Subtitle text is empty.`);
    }
    if (cue.end > maxEnd) maxEnd = cue.end;
  });

  return {
    valid: errors.length === 0,
    errors,
    cueCount: cues.length,
    totalDurationSeconds: maxEnd,
  };
};

export const cleanWatermarks = (srtContent: string): string => {
  if (!srtContent) return srtContent;

  const cleanedRaw = srtContent
    .replace(/^\uFEFF/, "")
    .replace(/Transcribed by TurboScribe\.ai\. Go Unlimited to remove this message/gi, "made by SayWith")
    .replace(/Transcribed by TurboScribe\.ai/gi, "made by SayWith")
    .replace(/TurboScribe\.ai/gi, "SayWith")
    // Strip UniScribe watermark in both full parenthesized form and variants
    .replace(
      /\(\s*Transcribed\s+by\s+UniScribe\s*(?:\(\s*https?:\/\/(?:www\.)?uniscribe\.co\/?\s*\))?\.?\s*(?:Upgrade\s+to\s+remove\s+this\s+message\.?)?\s*\)/gi,
      ""
    )
    .replace(
      /Transcribed\s+by\s+UniScribe\s*(?:\(\s*https?:\/\/(?:www\.)?uniscribe\.co\/?\s*\))?\.?\s*(?:Upgrade\s+to\s+remove\s+this\s+message\.?)?/gi,
      ""
    )
    .replace(/[ \t]+(\r?\n)/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  // If stripping a watermark left an empty subtitle cue block, remove empty cues and re-index cleanly
  const parsed = parseSrt(cleanedRaw);
  if (parsed.length > 0 && parsed.some((cue) => !cue.text.trim())) {
    const nonEmpty = parsed.filter((cue) => cue.text.trim().length > 0);
    return compileSrt(nonEmpty);
  }

  return cleanedRaw;
};
