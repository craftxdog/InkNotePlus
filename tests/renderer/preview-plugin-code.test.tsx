// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { useContext } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { MarkdownPreview } from '../../src/renderer/editor/markdown-preview';
import { pluginMarkdown } from '../../src/renderer/plugins/markdown-renderer';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';

const codes = pluginMarkdown.markdownRenderer.remarkCodeComponents;
afterEach(() => {
  cleanup();
  codes.chart = null;
  codes.inline_math = null;
});

function Plugin({
  lang,
  className,
  children,
}: {
  lang?: string;
  className?: string;
  children?: string[];
}) {
  return (
    <output data-lang={lang} data-class={className}>
      plugin:{children?.[0]}
    </output>
  );
}

it('renders code blocks and inline math with components plugins register, as in Inkdrop', () => {
  const { api } = createApi();
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <MarkdownPreview body={'Texto $a+b$.\n\n```chart\nbar 1 2\n```\n'} />
    </WorkspaceProvider>,
  );
  expect(screen.queryByText(/plugin:/)).toBeNull();
  act(() => {
    codes.chart = Plugin;
    codes.inline_math = Plugin;
  });
  expect(screen.getByText('plugin:bar 1 2').dataset.lang).toBe('chart');
  expect(screen.getByText('plugin:a+b').dataset.class).toMatch(/inline/);
  act(() => {
    codes.chart = null;
  });
  expect(screen.queryByText('plugin:bar 1 2')).toBeNull();
  expect(screen.getByText('bar 1 2')).toBeTruthy();
});

it("keeps the preview working when a plugin component fails, and offers Inkdrop's renderer context", () => {
  const { api } = createApi();
  const context = pluginMarkdown.markdownRenderer.Context;
  function Reads() {
    const { printMode } = useContext(context);
    return <output>print:{String(printMode)}</output>;
  }
  function Broken(): never {
    throw new Error('plugin roto');
  }
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <MarkdownPreview body={'```chart\nbar\n```\n\nTexto $a$ final.\n'} />
    </WorkspaceProvider>,
  );
  act(() => {
    codes.chart = Broken;
    codes.inline_math = Reads;
  });
  expect(screen.getByText('print:false')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toMatch(/chart/);
  expect(screen.getByText(/final/)).toBeTruthy();
  error.mockRestore();
});

it('shows an embed for a URL alone in its paragraph and leaves other links', () => {
  const { embeddings } = pluginMarkdown.markdownRenderer;
  const url = 'https://video.example/1';
  render(
    <WorkspaceProvider store={createWorkspaceStore(createApi().api)}>
      <MarkdownPreview
        body={`${url}\n\nMira ${url} aquí\n\n[texto](${url})\n`}
      />
    </WorkspaceProvider>,
  );
  act(() =>
    embeddings.register({
      id: 'embed:test',
      test: (value) => value.startsWith('https://video.example/'),
      getComponent: () => Embed,
    }),
  );
  expect(screen.getAllByText(`embed:${url}`)).toHaveLength(1);
  expect(screen.getAllByRole('link')).toHaveLength(2);
  act(() => embeddings.unregister('embed:test'));
  expect(screen.getAllByRole('link')).toHaveLength(3);
});
function Embed({ href }: { href?: string }) {
  return <output>embed:{href}</output>;
}
