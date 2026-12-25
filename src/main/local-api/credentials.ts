// The saved password exists, but the system keychain cannot decrypt it now.
export class KeychainUnavailableError extends Error {
  constructor() {
    super(
      'InkNote no pudo leer su contraseña del llavero del sistema. Desbloquea el equipo, permite el acceso al llavero si lo pide y reinicia InkNote.',
    );
    this.name = 'KeychainUnavailableError';
  }
}

export function createApiCredentials(options: {
  read: () => string | null;
  write: (value: string | null) => void;
  encryption: {
    isAvailable: () => boolean;
    encrypt: (text: string) => string;
    decrypt: (text: string) => string;
  };
  generate: () => string;
}) {
  let session: string | null = null;

  function store(password: string) {
    if (options.encryption.isAvailable())
      options.write(options.encryption.encrypt(password));
    // Clients keep using the saved password, so a temporary one would lock
    // them out. macOS can refuse the keychain while the computer sleeps.
    else if (options.read()) throw new KeychainUnavailableError();
    // Without a system keychain the password lasts only for this session.
    session = password;
    return password;
  }

  return {
    password() {
      if (session) return session;
      const stored = options.read();
      if (stored) {
        if (!options.encryption.isAvailable())
          throw new KeychainUnavailableError();
        try {
          session = options.encryption.decrypt(stored);
          return session;
        } catch {
          return store(options.generate());
        }
      }
      return store(options.generate());
    },
    regenerate: () => store(options.generate()),
    persisted: () => options.encryption.isAvailable(),
  };
}
