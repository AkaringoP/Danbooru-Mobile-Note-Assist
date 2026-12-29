/** Unit tests for src/confirm/close-tags.ts (Task 7.67). */

import {closeTagsToSend} from '../src/confirm/close-tags';
import {classifyChanges, summarizeChanges} from '../src/confirm/classify';
import {notes} from '../src/state/notes-store';
import {Note, NoteId, asServerNoteId, asTempNoteId} from '../src/types';

const GEOMETRY = {x: 0, y: 0, w: 100, h: 100};
const BOX = '<div class="note-box-attributes" style="color:red"></div>';

function add(id: NoteId, server: string, now: string, over: object = {}): Note {
  const note: Note = {
    initialState: {...GEOMETRY, text: server},
    confirmedState: {...GEOMETRY, text: now},
    current: {...GEOMETRY, text: now},
    isDeleted: false,
    isServerNote: !id.startsWith('temp-'),
    everConfirmed: true,
    domElement: null,
    ...over,
  };
  notes.set(id, note);
  return note;
}

describe('closeTagsToSend', () => {
  beforeEach(() => notes.clear());
  afterEach(() => notes.clear());

  it('closes the tags of new and edited notes, in both states', () => {
    const fresh = add(asTempNoteId('temp-1'), '', '<b>new');
    const edited = add(asServerNoteId('2'), 'old', '<i>typed');
    expect(closeTagsToSend()).toEqual(['temp-1', '2']);
    expect(fresh.current.text).toBe('<b>new</b>');
    expect(fresh.confirmedState.text).toBe('<b>new</b>');
    expect(edited.current.text).toBe('<i>typed</i>');
    expect(edited.initialState.text).toBe('old');
  });

  it('leaves notes whose text does not go out as new text', () => {
    const moved = add(asServerNoteId('1'), '<b>old', '<b>old');
    moved.current.x = 5;
    add(asServerNoteId('2'), '<b>same', '<b>same');
    add(asServerNoteId('3'), 'old', '<b>gone', {isDeleted: true});
    add(asTempNoteId('temp-4'), '', '<b>never kept', {everConfirmed: false});
    add(asServerNoteId('5'), 'old', '<b>fine</b>');
    expect(closeTagsToSend()).toEqual([]);
    expect(moved.current.text).toBe('<b>old');
  });

  it('leaves a note the closing tags would make too long', () => {
    const text = '<b>' + 'x'.repeat(4997);
    const note = add(asServerNoteId('1'), 'old', text);
    expect(closeTagsToSend()).toEqual([]);
    expect(note.current.text).toBe(text);
  });

  it('keeps an old note that only got a box counted as that', () => {
    add(asServerNoteId('1'), '<b>old', `<b>old${BOX}`);
    const closed = closeTagsToSend();
    expect(summarizeChanges(classifyChanges(), closed.length)).toMatchObject({
      textEdited: 0,
      boxAdded: 1,
      tagsClosed: 1,
    });
  });
});
