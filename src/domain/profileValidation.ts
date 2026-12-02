export function isValidOptionalHttpUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateProfileLinks(links: {
  github: string;
  linkedin: string;
  projectProof: string;
}): string | null {
  if (!isValidOptionalHttpUrl(links.github)) {
    return 'Enter a valid HTTP or HTTPS GitHub URL.';
  }
  if (!isValidOptionalHttpUrl(links.linkedin)) {
    return 'Enter a valid HTTP or HTTPS LinkedIn URL.';
  }
  if (!isValidOptionalHttpUrl(links.projectProof)) {
    return 'Enter a valid HTTP or HTTPS project proof URL.';
  }
  return null;
}
