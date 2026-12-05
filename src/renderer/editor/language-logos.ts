import {
  siC,
  siClojure,
  siCplusplus,
  siCss,
  siDart,
  siDocker,
  siDotnet,
  siElixir,
  siErlang,
  siGnubash,
  siGo,
  siGraphql,
  siHaskell,
  siHtml5,
  siJavascript,
  siJson,
  siJulia,
  siKotlin,
  siLua,
  siMarkdown,
  siMermaid,
  siMysql,
  siNginx,
  siNixos,
  siOcaml,
  siOpenjdk,
  siPerl,
  siPhp,
  siPostgresql,
  siPython,
  siR,
  siReact,
  siRuby,
  siRust,
  siSass,
  siScala,
  siSqlite,
  siSvelte,
  siSwift,
  siTerraform,
  siToml,
  siTypescript,
  siVuedotjs,
  siYaml,
  siZig,
  type SimpleIcon,
} from 'simple-icons';

// Inkdrop v6 shows each code block's language logo. Lucide has no brand
// marks, so the logos come from Simple Icons (CC0); languages without one keep
// the family icon.
const logos: Record<string, SimpleIcon> = {
  javascript: siJavascript,
  typescript: siTypescript,
  jsx: siReact,
  tsx: siReact,
  python: siPython,
  rust: siRust,
  go: siGo,
  ruby: siRuby,
  php: siPhp,
  swift: siSwift,
  kotlin: siKotlin,
  dart: siDart,
  c: siC,
  'c++': siCplusplus,
  'c#': siDotnet,
  java: siOpenjdk,
  html: siHtml5,
  css: siCss,
  sass: siSass,
  scss: siSass,
  vue: siVuedotjs,
  svelte: siSvelte,
  shell: siGnubash,
  markdown: siMarkdown,
  json: siJson,
  yaml: siYaml,
  toml: siToml,
  graphql: siGraphql,
  dockerfile: siDocker,
  lua: siLua,
  r: siR,
  scala: siScala,
  elixir: siElixir,
  erlang: siErlang,
  haskell: siHaskell,
  zig: siZig,
  perl: siPerl,
  mermaid: siMermaid,
  sqlite: siSqlite,
  postgresql: siPostgresql,
  pgsql: siPostgresql,
  mysql: siMysql,
  nix: siNixos,
  clojure: siClojure,
  ocaml: siOcaml,
  julia: siJulia,
  terraform: siTerraform,
  hcl: siTerraform,
  nginx: siNginx,
};

const aliases: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  py: 'python',
  rs: 'rust',
  golang: 'go',
  rb: 'ruby',
  kt: 'kotlin',
  cpp: 'c++',
  cc: 'c++',
  hpp: 'c++',
  cs: 'c#',
  csharp: 'c#',
  htm: 'html',
  bash: 'shell',
  sh: 'shell',
  zsh: 'shell',
  md: 'markdown',
  mdx: 'markdown',
  yml: 'yaml',
  gql: 'graphql',
  docker: 'dockerfile',
  ex: 'elixir',
  exs: 'elixir',
  hs: 'haskell',
  pl: 'perl',
  jl: 'julia',
  tf: 'terraform',
  postgres: 'postgresql',
};

export interface LanguageLogo {
  id: string;
  title: string;
  path: string;
  // Near-black brand colors would vanish on dark themes; those use the text color.
  color: string;
}

function key(name: string | undefined) {
  const lower = name?.trim().toLowerCase() ?? '';
  return aliases[lower] ?? lower;
}

function readable(hex: string) {
  const value = Number.parseInt(hex, 16);
  const luminance =
    (0.2126 * ((value >> 16) & 255) +
      0.7152 * ((value >> 8) & 255) +
      0.0722 * (value & 255)) /
    255;
  return luminance < 0.25 ? 'currentColor' : `#${hex}`;
}

export function languageLogo(
  name: string | undefined,
  resolved?: string,
): LanguageLogo | null {
  for (const candidate of [key(name), key(resolved)]) {
    const icon = logos[candidate];
    if (icon)
      return {
        id: candidate,
        title: icon.title,
        path: icon.path,
        color: readable(icon.hex),
      };
  }
  return null;
}
