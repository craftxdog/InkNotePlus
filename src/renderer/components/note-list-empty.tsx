import { FileText, Files, SearchX, SquarePen, Trash2 } from 'lucide-react';
import { useWorkspace } from '../state/workspace-context';
import { EmptyState } from './empty-state';

/** An empty note list, told apart by why it is empty. */
export function NoteListEmpty({ onOpenNote }: { onOpenNote: () => void }) {
  const query = useWorkspace((state) => state.searchQuery);
  const search = useWorkspace((state) => state.setSearchQuery);
  const tagFilter = useWorkspace((state) => state.tagFilter);
  const setTagFilter = useWorkspace((state) => state.setTagFilter);
  const navigation = useWorkspace((state) => state.navigation);
  const create = useWorkspace((state) => state.createNote);
  if (query || tagFilter.length)
    return (
      <EmptyState
        icon={SearchX}
        title="Sin resultados"
        actions={
          <button
            type="button"
            className="button"
            onClick={() => {
              if (tagFilter.length) void setTagFilter([]);
              if (query) void search('');
            }}
          >
            Quitar el filtro
          </button>
        }
      >
        {query
          ? `Ninguna nota coincide con «${query}».`
          : 'Ninguna nota tiene todas esas etiquetas.'}
      </EmptyState>
    );
  if (navigation.type === 'trash')
    return (
      <EmptyState icon={Trash2} title="La papelera está vacía">
        Aquí aparecen las notas que eliminas, por si quieres recuperarlas.
      </EmptyState>
    );
  if (navigation.type === 'templates')
    return (
      <EmptyState icon={Files} title="Aún no tienes plantillas propias">
        Personaliza una de las incluidas, o usa una nota como plantilla desde su
        menú.
      </EmptyState>
    );
  return (
    <EmptyState
      icon={FileText}
      title="No hay notas en esta vista"
      actions={
        <button
          type="button"
          className="button"
          onClick={() => void create().then(onOpenNote)}
        >
          <SquarePen size={15} aria-hidden="true" />
          Crear una nota
        </button>
      }
    />
  );
}
