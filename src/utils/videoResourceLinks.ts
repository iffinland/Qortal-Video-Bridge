const decodePathPart = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const toUrl = (value: string) => {
  try {
    return new URL(value);
  } catch {
    try {
      return new URL(value, 'http://localhost');
    } catch {
      return null;
    }
  }
};

export interface ParsedVideoResource {
  identifier: string;
  name: string;
  service: 'VIDEO';
}

export const parseVideoResourceLink = (
  value: string
): ParsedVideoResource | null => {
  const input = value.trim();

  if (!input) {
    return null;
  }

  const qdnMatch = input.match(/qortal:\/\/VIDEO\/([^"'<>\s]+)\/([^"'<>\s]+)/i);
  if (qdnMatch) {
    return {
      service: 'VIDEO',
      name: decodePathPart(qdnMatch[1]),
      identifier: decodePathPart(qdnMatch[2]),
    };
  }

  const qTubeMatch = input.match(
    /qortal:\/\/APP\/Q-Tube\/video\/([^"'<>\s]+)\/([^"'<>\s]+)/i
  );
  if (qTubeMatch) {
    return {
      service: 'VIDEO',
      name: decodePathPart(qTubeMatch[1]),
      identifier: decodePathPart(qTubeMatch[2]).replace(/_metadata$/, ''),
    };
  }

  const url = toUrl(input);
  if (!url) {
    return null;
  }

  const parts = url.pathname.split('/').filter(Boolean).map(decodePathPart);
  const arbitraryIndex = parts.findIndex(
    (part) => part.toLowerCase() === 'arbitrary'
  );
  const service = parts[arbitraryIndex + 1];
  const name = parts[arbitraryIndex + 2];
  const identifier = parts[arbitraryIndex + 3];

  if (
    arbitraryIndex >= 0 &&
    service?.toUpperCase() === 'VIDEO' &&
    name &&
    identifier
  ) {
    return {
      service: 'VIDEO',
      name,
      identifier,
    };
  }

  return null;
};
