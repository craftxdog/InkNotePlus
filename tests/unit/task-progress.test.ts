import { expect, it } from 'vitest';
import { countTasks } from '../../src/shared/task-progress';

it('counts tasks in lists, quotes, nested quotes and numbered lists', () => {
  expect(
    countTasks(
      [
        '- [ ] a',
        '  * [x] b',
        '> - [X] en una cita',
        '> > + [ ] en otra',
        '1. [x] numerada',
        '> [!NOTE]',
        '- [ ]pegada',
        'texto [x] suelto',
      ].join('\n'),
    ),
  ).toEqual({ total: 5, completed: 3 });
});

it('ignores examples inside code, also in a quote', () => {
  expect(
    countTasks(
      '```md\n- [x] ejemplo\n```\n> ~~~\n> - [ ] otro\n> ~~~\n- [x] real',
    ),
  ).toEqual({ total: 1, completed: 1 });
  expect(countTasks('sin tareas')).toEqual({ total: 0, completed: 0 });
});
