export function isAllowedCollegeEmail(
  email: string,
  allowedDomains: readonly string[],
): boolean {
  const domain = email.trim().toLowerCase().split('@').pop();
  return Boolean(domain && allowedDomains.some(
    (allowedDomain) => allowedDomain.toLowerCase() === domain,
  ));
}
