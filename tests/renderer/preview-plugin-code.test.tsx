// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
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
