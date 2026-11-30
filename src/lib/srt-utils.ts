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

  // Normalize Windows CRLF and Mac CR to standard LF
  const normalized = srtContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const cues: SrtCue[] = [];
  const blocks = normalized.trim().split(/\n\s*\n/);

  for (let bIndex = 0; bIndex < blocks.length; bIndex++) {
    const block = blocks[bIndex].trim();
    if (!block) continue;
    const lines = block.split('\n');
    if (lines.length < 1) continue;

    let index = bIndex + 1;
    let timeLineIndex = 0;
    const potentialIndex = parseInt(lines[0].trim(), 10);
    const isIndexNumeric = !isNaN(potentialIndex) && !lines[0].includes('-->');

    if (isIndexNumeric) {
      index = potentialIndex;
      timeLineIndex = 1;
    } else {
      index = cues.length + 1;
      timeLineIndex = 0;
    }

    if (lines.length <= timeLineIndex) continue;

    // Support both 00:00:00,000 and 00:00,000 formats
    const timeMatch = lines[timeLineIndex].match(/(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/);

    if (timeMatch) {
      const start = timeToSeconds(timeMatch[1]);
      const end = timeToSeconds(timeMatch[2]);
      const text = lines.slice(timeLineIndex + 1).join('\n');

      cues.push({
        id: `cue-${index}-${bIndex}-${Math.random().toString(36).substring(2, 7)}`,
        index,
        start,
        end,
        text
      });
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
  return {
    ...cue,
    start: Math.max(0, cue.start + shiftInSeconds),
    end: Math.max(0, cue.end + shiftInSeconds),
  };
};

export const shiftAllCues = (cues: SrtCue[], shiftInSeconds: number): SrtCue[] => {
  return cues.map(cue => shiftSrtTime(cue, shiftInSeconds));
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
  return srtContent
    .replace(/Transcribed by TurboScribe\.ai\. Go Unlimited to remove this message/gi, "made by SayWith")
    .replace(/Transcribed by TurboScribe\.ai/gi, "made by SayWith")
    .replace(/TurboScribe\.ai/gi, "SayWith");
};
