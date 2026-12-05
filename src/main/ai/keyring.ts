interface Secret {
  get(): string | null;
  set(value: string): void;
  clear(): void;
  persisted(): boolean;
}

const builtInVariables: Readonly<Record<string, string>> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
};

// Like Inkdrop: ANTHROPIC_API_KEY, or <PROVIDER_NAME>_API_KEY for an
// OpenAI-compatible provider.
export function environmentVariable(provider: string) {
  if (builtInVariables[provider]) return builtInVariables[provider];
  const id = provider.replace(/^compatible:/, '');
  return `${id.toUpperCase().replaceAll(/[^A-Z0-9]/g, '_')}_API_KEY`;
}

// One keychain secret holding a key per provider. Older versions stored a
// single raw key; it stays with the provider that was selected then.
export function createAiKeyring(
  secret: Secret,
  environment: Readonly<Record<string, string | undefined>>,
  legacyProvider: () => string,
) {
  const read = (): Record<string, string> => {
    const raw = secret.get();
    if (!raw) return {};
    try {
      const value: unknown = JSON.parse(raw);
      if (value && typeof value === 'object' && !Array.isArray(value))
        return Object.fromEntries(
          Object.entries(value).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        );
    } catch {
      // A raw key from an older version.
    }
    return { [legacyProvider()]: raw };
  };
  const write = (keys: Record<string, string>) =>
    Object.keys(keys).length
      ? secret.set(JSON.stringify(keys))
      : secret.clear();
  const fromEnvironment = (provider: string) =>
    !read()[provider] && !!environment[environmentVariable(provider)]?.trim();
  return {
    get(provider: string) {
      return (
        read()[provider] ??
        (environment[environmentVariable(provider)]?.trim() || null)
      );
    },
    set(provider: string, key: string) {
      write({ ...read(), [provider]: key });
    },
    clear(provider: string) {
      const { [provider]: _removed, ...rest } = read();
      write(rest);
    },
    fromEnvironment,
    persisted: () => secret.persisted(),
  };
}
