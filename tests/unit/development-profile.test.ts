import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { separateDevelopmentProfile } from '../../src/main/development-profile';

function fakeApp(isPackaged: boolean, switches: string[] = []) {
  return {
    isPackaged,
    commandLine: { hasSwitch: (name: string) => switches.includes(name) },
    getPath: vi.fn(() => '/data'),
    setPath: vi.fn(),
    setName: vi.fn(),
  };
}

it('gives pnpm start its own profile, next to the installed one', () => {
  const app = fakeApp(false);
  expect(separateDevelopmentProfile(app as never)).toBe(true);
  expect(app.setPath).toHaveBeenCalledExactlyOnceWith(
    'userData',
    path.join('/data', 'inknote-dev'),
  );
  expect(app.setName).toHaveBeenCalledWith('InkNote Dev');
});

it('leaves the installed app and an explicit profile alone', () => {
  for (const app of [fakeApp(true), fakeApp(false, ['user-data-dir'])]) {
    expect(separateDevelopmentProfile(app as never)).toBe(false);
    expect(app.setPath).not.toHaveBeenCalled();
  }
});
