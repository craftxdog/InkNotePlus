// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '../../src/renderer/components/app-error-boundary';

afterEach(cleanup);

function Broken(): never {
  throw new Error('plugin exploded');
}

describe('AppErrorBoundary', () => {
  it('shows a recovery screen instead of a blank window when the app crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <AppErrorBoundary
        pluginsEnabled
        onReload={() => {}}
        onDisablePlugins={() => {}}
      >
        <Broken />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'InkNote encontró un error',
    );
    expect(screen.getByText('plugin exploded')).toBeTruthy();
  });

  it('reloads, or turns plugins off, from the recovery screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReload = vi.fn();
    const onDisablePlugins = vi.fn();
    render(
      <AppErrorBoundary
        pluginsEnabled
        onReload={onReload}
        onDisablePlugins={onDisablePlugins}
      >
        <Broken />
      </AppErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Recargar' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Desactivar los plugins' }),
    );
    expect(onReload).toHaveBeenCalledOnce();
    expect(onDisablePlugins).toHaveBeenCalledOnce();
  });

  it('offers to turn plugins off only when some are active', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <AppErrorBoundary
        pluginsEnabled={false}
        onReload={() => {}}
        onDisablePlugins={() => {}}
      >
        <Broken />
      </AppErrorBoundary>,
    );
    expect(
      screen.queryByRole('button', { name: 'Desactivar los plugins' }),
    ).toBeNull();
  });

  it('renders its children when nothing fails', () => {
    render(
      <AppErrorBoundary
        pluginsEnabled
        onReload={() => {}}
        onDisablePlugins={() => {}}
      >
        <p>todo bien</p>
      </AppErrorBoundary>,
    );
    expect(screen.getByText('todo bien')).toBeTruthy();
  });
});
