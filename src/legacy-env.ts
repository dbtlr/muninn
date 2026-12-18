const LEGACY_PREFIX = 'ARTIFACTS_';
const CURRENT_PREFIX = 'MUNINN_';

// The names under the old prefix, sorted.
export function legacyEnvNames(env: Readonly<Record<string, unknown>>): string[] {
  return Object.keys(env)
    .filter((name) => name.toUpperCase().startsWith(LEGACY_PREFIX))
    .toSorted();
}

// The name that replaces a legacy one.
export function currentEnvName(legacyName: string): string {
  return `${CURRENT_PREFIX}${legacyName.slice(LEGACY_PREFIX.length).toUpperCase()}`;
}

// Ignoring ARTIFACTS_OWNER_PASSWORD could silently disable login. Reject
// every variable under the old prefix before startup. Report only names
// because values may be secrets. Match case-insensitively on all platforms
// for consistency with Windows.
export function assertNoLegacyEnv(env: Readonly<Record<string, unknown>> = process.env): void {
  const legacy = legacyEnvNames(env);
  if (legacy.length === 0) {
    return;
  }
  const renames = legacy.map(
    (name) => `${name} is no longer read; rename it to ${currentEnvName(name)}`,
  );
  throw new Error(`Artifacts is now Muninn.\n${renames.join('\n')}`);
}
