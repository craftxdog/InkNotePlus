import {
  BookOpen,
  Notebook,
  Inbox,
  BriefcaseBusiness,
  Rocket,
  Code2,
  Terminal,
  Folder,
  FileText,
  Book,
  GraduationCap,
  Lightbulb,
  FlaskConical,
  Bug,
  Heart,
  Star,
  House,
  Globe,
  Cloud,
  Database,
  Calendar,
  CircleCheck,
  Coffee,
  Music,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { NotebookIconName } from '../../shared/notebook-icons';
import { filterIconNames } from './notebook-icon-search';
import { useWorkspace } from '../state/workspace-context';
import { Modal } from './modal';

// Each extra icon is its own chunk, so the catalog never loads at startup.
const DynamicIcon = lazy(() =>
  import('lucide-react/dynamic').then((module) => ({
    default: module.DynamicIcon,
  })),
);

const icons = {
  'book-open': [BookOpen, 'Libro abierto'],
  notebook: [Notebook, 'Notebook'],
  inbox: [Inbox, 'Bandeja'],
  briefcase: [BriefcaseBusiness, 'Trabajo'],
  rocket: [Rocket, 'Proyecto'],
  code: [Code2, 'Código'],
  terminal: [Terminal, 'Terminal'],
  folder: [Folder, 'Carpeta'],
  'file-text': [FileText, 'Documento'],
  book: [Book, 'Libro'],
  'graduation-cap': [GraduationCap, 'Aprendizaje'],
  lightbulb: [Lightbulb, 'Idea'],
  flask: [FlaskConical, 'Investigación'],
  bug: [Bug, 'Error'],
  heart: [Heart, 'Personal'],
  star: [Star, 'Favorito'],
  home: [House, 'Casa'],
  globe: [Globe, 'Web'],
  cloud: [Cloud, 'Nube'],
  database: [Database, 'Datos'],
  calendar: [Calendar, 'Calendario'],
  check: [CircleCheck, 'Tareas'],
  coffee: [Coffee, 'Café'],
  music: [Music, 'Música'],
} as const;

export function NotebookIcon({
  name = 'book-open',
  size = 18,
}: {
  name?: NotebookIconName;
  size?: number;
}) {
  if (Object.hasOwn(icons, name)) {
    const Icon = icons[name as keyof typeof icons][0];
    return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
  }
  const fallback = (
    <BookOpen size={size} strokeWidth={1.6} aria-hidden="true" />
  );
  return (
    <Suspense fallback={fallback}>
      <DynamicIcon
        name={name as never}
        size={size}
        strokeWidth={1.6}
        aria-hidden="true"
        fallback={() => fallback}
      />
    </Suspense>
  );
}
const featuredCategory = 'featured';
const categoryLabels: Readonly<Record<string, string>> = {
  accessibility: 'Accesibilidad',
  account: 'Cuenta',
  ai: 'IA',
  animals: 'Animales',
  arrows: 'Flechas',
  buildings: 'Edificios',
  charts: 'Gráficos',
  communication: 'Comunicación',
  connectivity: 'Conectividad',
  cursors: 'Cursores',
  design: 'Diseño',
  development: 'Desarrollo',
  devices: 'Dispositivos',
  education: 'Educación',
  emoji: 'Emoji',
  files: 'Archivos',
  finance: 'Finanzas',
  'food-beverage': 'Comida y bebida',
  gaming: 'Juegos',
  home: 'Hogar',
  layout: 'Diseño de página',
  'letters-digits': 'Letras y números',
  logistics: 'Logística',
  mail: 'Correo',
  math: 'Matemáticas',
  medical: 'Medicina',
  multimedia: 'Multimedia',
  nature: 'Naturaleza',
  navigation: 'Navegación',
  notifications: 'Notificaciones',
  people: 'Personas',
  photography: 'Fotografía',
  science: 'Ciencia',
  security: 'Seguridad',
  shapes: 'Formas',
  shopping: 'Compras',
  social: 'Social',
  sports: 'Deportes',
  sustainability: 'Sostenibilidad',
  text: 'Texto',
  time: 'Tiempo',
  tools: 'Herramientas',
  transportation: 'Transporte',
  travel: 'Viajes',
  weather: 'Clima',
};

export function NotebookIconPicker({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const book = useWorkspace((state) =>
    state.library.notebooks.find((value) => value.id === id),
  );
  const update = useWorkspace((state) => state.setNotebookIcon);
  const error = useWorkspace((state) => state.noteList.errorCode);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(featuredCategory);
  const [catalog, setCatalog] = useState<readonly string[]>([]);
  const [categories, setCategories] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let active = true;
    void import('lucide-react/dynamic').then(({ iconNames }) => {
      if (active) setCatalog(iconNames);
    });
    // Lucide's own categories (lucide.dev, ISC), loaded only with the picker.
    void import('./lucide-categories.json').then((module) => {
      if (active) setCategories(module.default);
    });
    return () => {
      active = false;
    };
  }, []);
  if (!book) return null;
  const featured = Object.keys(icons);
  const tabs = [
    [featuredCategory, 'Destacados'] as const,
    ...Object.keys(categories)
      .map((id) => [id, categoryLabels[id] ?? id] as const)
      .sort((a, b) => a[1].localeCompare(b[1], 'es')),
  ];
  const names = query.trim()
    ? filterIconNames([...new Set([...featured, ...catalog])], query)
    : category === featuredCategory
      ? featured
      : (categories[category] ?? []);
  return (
    <Modal title={`Icono de ${book.name}`} onClose={onClose}>
      <div className="dialog-form">
        <input
          autoFocus
          type="search"
          aria-label="Buscar iconos"
          placeholder="Buscar entre todos los iconos"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {!query.trim() && (
          <div
            className="notebook-icon-categories"
            role="tablist"
            aria-label="Categorías de iconos"
          >
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={category === id}
                onClick={() => setCategory(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div
          className="notebook-icon-picker"
          role="group"
          aria-label="Iconos de notebook"
        >
          {names.map((name) => {
            const label = Object.hasOwn(icons, name)
              ? icons[name as keyof typeof icons][1]
              : name;
            return (
              <button
                key={name}
                className="icon-button"
                type="button"
                aria-label={`Usar icono ${label}`}
                title={label}
                aria-pressed={book.icon === name}
                onClick={() => void update(id, name)}
              >
                <NotebookIcon name={name} size={24} />
              </button>
            );
          })}
          {!names.length && <p>No se encontraron iconos.</p>}
        </div>
        {error && <p role="alert">No se pudo guardar el icono.</p>}
      </div>
    </Modal>
  );
}
