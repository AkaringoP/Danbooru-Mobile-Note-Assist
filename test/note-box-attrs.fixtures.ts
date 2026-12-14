/**
 * Note bodies in the shapes live embedded notes take (Task 6.5), their
 * text replaced. `example` is a live note of that shape (0: made up for
 * a case live notes have too few of). The expected values were checked
 * in Chromium against Danbooru's own reading of the box (notes.js
 * `permitted_style_values` after `normalize_sizes`), the HTML parser
 * and the computed font size of the text.
 */

import type {
  BoxPatch,
  BoxSettings,
  WholeNoteStyle,
} from '../src/utils/note-box-attrs';

export const SET_PATCH: BoxPatch = {backgroundColor: '#123456', level: 3};

export const RESET_PATCH: BoxPatch = {
  backgroundColor: null,
  borderRadius: null,
  rotate: null,
  justifyContent: null,
  alignItems: null,
  level: 0,
};

export const WHOLE_FONT_SIZE = '140%';

export interface CorpusFixture {
  name: string;
  example: number;
  body: string;
  element: {tagName: string; hasContent: boolean} | null;
  settings: BoxSettings;
  whole: WholeNoteStyle;
  // The body after each change; `null`: it comes back unchanged.
  /** After `SET_PATCH`. */
  set: string | null;
  /** After `RESET_PATCH`. */
  reset: string | null;
  /** After setting the whole-note font size to `WHOLE_FONT_SIZE`. */
  fontSize: string | null;
  wholeAfter: WholeNoteStyle;
}

export const CORPUS_FIXTURES: CorpusFixture[] = [
  {
    name: 'plain text',
    example: 4561217,
    body: 'Plain text',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: 'Plain text<div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize: '<div style="font-size: 140%">Plain text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'bold text',
    example: 4082252,
    body: '<b>Text</b>',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<b>Text</b><div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize: '<div style="font-size: 140%"><b>Text</b></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'legacy font tag',
    example: 4090382,
    body: '<font size=5>Text</font>',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 171.4,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<font size=5>Text</font><div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize: '<div style="font-size: 140%"><font>Text</font></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'heading, small and tail text',
    example: 3845140,
    body: '<h4>Title</h4><small>Sub</small>Tail',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<h4>Title</h4><small>Sub</small>Tail<div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize:
      '<div style="font-size: 140%"><h4>Title</h4><small>Sub</small>Tail</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'unclosed styled p',
    example: 1641870,
    body: '<p style="background-color: #fff; font-family: print; font-size: 14px; margin: 0; padding: 2px;">Text',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<p style="background-color: #fff; font-family: print; font-size: 14px; margin: 0; padding: 2px;">Text<div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize:
      '<div style="font-size: 140%"><p style="background-color: #fff; font-family: print; margin: 0; padding: 2px">Text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'div with an unrelated class',
    example: 1599286,
    body: '<div class="bg" style="background: #fff;">Text</div>',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="bg" style="background: #fff;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize:
      '<div class="bg" style="background: #fff; font-size: 140%">Text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'text div + empty element at the end',
    example: 4553345,
    body: '<div style="font-size: 30px;">Text</div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: '30px',
      fontPercent: 214.3,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 30px;">Text</div><div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456"></div>',
    reset: '<div style="font-size: 30px;">Text</div>',
    fontSize:
      '<div style="font-size: 140%">Text</div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'text div + the same element twice',
    example: 4564154,
    body: '<div style="font-size: 38px; font-family: comic;"> Text </div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: '38px',
      fontPercent: 271.4,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 38px; font-family: comic;"> Text </div><div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456"></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    reset:
      '<div style="font-size: 38px; font-family: comic;"> Text </div><div class="note-box-attributes" style=""></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    fontSize:
      '<div style="font-size: 140%; font-family: comic"> Text </div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'rotated box',
    example: 4563441,
    body: '<div style="font-size: 16px; font-family:comic; font-weight: bold; font-style: italic;"> Text </div><div class="note-box-attributes" style="border-radius: 25px; transform: rotate(-15deg); background-color: lightgray;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': 'lightgray',
        'border-radius': '25px',
        transform: 'rotate(-15deg)',
      },
      level: 0,
    },
    whole: {
      fontSize: '16px',
      fontPercent: 114.3,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 16px; font-family:comic; font-weight: bold; font-style: italic;"> Text </div><div class="note-box-attributes level-3" style="border-radius: 25px; transform: rotate(-15deg); background-color: #123456"></div>',
    reset:
      '<div style="font-size: 16px; font-family:comic; font-weight: bold; font-style: italic;"> Text </div>',
    fontSize:
      '<div style="font-size: 140%; font-family: comic; font-weight: bold; font-style: italic"> Text </div><div class="note-box-attributes" style="border-radius: 25px; transform: rotate(-15deg); background-color: lightgray;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'span text + element',
    example: 4328895,
    body: '<span style="font-size: 120%;">Text</span><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 120,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<span style="font-size: 120%;">Text</span><div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456"></div>',
    reset: '<span style="font-size: 120%;">Text</span>',
    fontSize:
      '<div style="font-size: 140%"><span>Text</span></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'flex div with p and br',
    example: 4483518,
    body: '<div style="display: flex; justify-content: center; align-items: center; font-size: 1.3em; text-align: center; font-family: comic; color: #e50955; text-shadow: none; transform: scaleX(1); white-space: normal; margin: 0; padding: 0;"><p style="font-weight: 100; margin: 0 0 1em; padding: 0;"><br><b>Text</b></p><br></div><div class="note-box-attributes" style="transform: rotate(0deg); background-color: #FFFFFF; border-radius: 20%;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': '#FFFFFF',
        'border-radius': '20%',
        transform: 'rotate(0deg)',
      },
      level: 0,
    },
    whole: {
      fontSize: '1.3em',
      fontPercent: 130,
      textAlign: 'center',
      whiteSpace: 'normal',
      flip: null,
    },
    set: '<div style="display: flex; justify-content: center; align-items: center; font-size: 1.3em; text-align: center; font-family: comic; color: #e50955; text-shadow: none; transform: scaleX(1); white-space: normal; margin: 0; padding: 0;"><p style="font-weight: 100; margin: 0 0 1em; padding: 0;"><br><b>Text</b></p><br></div><div class="note-box-attributes level-3" style="transform: rotate(0deg); background-color: #123456; border-radius: 20%"></div>',
    reset:
      '<div style="display: flex; justify-content: center; align-items: center; font-size: 1.3em; text-align: center; font-family: comic; color: #e50955; text-shadow: none; transform: scaleX(1); white-space: normal; margin: 0; padding: 0;"><p style="font-weight: 100; margin: 0 0 1em; padding: 0;"><br><b>Text</b></p><br></div>',
    fontSize:
      '<div style="display: flex; justify-content: center; align-items: center; font-size: 140%; text-align: center; font-family: comic; color: #e50955; text-shadow: none; transform: scaleX(1); white-space: normal; margin: 0; padding: 0"><p style="font-weight: 100; margin: 0 0 1em; padding: 0;"><br><b>Text</b></p><br></div><div class="note-box-attributes" style="transform: rotate(0deg); background-color: #FFFFFF; border-radius: 20%;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: 'center',
      whiteSpace: 'normal',
      flip: null,
    },
  },
  {
    name: 'element first, CRLF text after',
    example: 4532495,
    body: '<div class="note-box-attributes" style="background-color: white; border-radius: 1em;"></div><span style="color: black; font-family: comic; font-size: 1.25em;">Line one\r\nline two</span>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '1em'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 125,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456; border-radius: 1em"></div><span style="color: black; font-family: comic; font-size: 1.25em;">Line one\r\nline two</span>',
    reset:
      '<span style="color: black; font-family: comic; font-size: 1.25em;">Line one\r\nline two</span>',
    fontSize:
      '<div class="note-box-attributes" style="background-color: white; border-radius: 1em;"></div><div style="font-size: 140%"><span style="color: black; font-family: comic">Line one\r\nline two</span></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'cover: unclosed element only',
    example: 4538281,
    body: '<div class="note-box-attributes" style="border-radius: 25px; background-color: white;">',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456">',
    reset: '<div class="note-box-attributes" style="">',
    fontSize:
      '<div style="font-size: 140%"></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;">',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'cover: empty element only',
    example: 4558202,
    body: '<div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456"></div>',
    reset: '<div class="note-box-attributes" style=""></div>',
    fontSize:
      '<div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div><div style="font-size: 140%"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'cover: level and elliptical corners',
    example: 4558204,
    body: '<div class="note-box-attributes level-1" style="border-radius: 0% 0% 30% 0% / 0% 0% 100% 0%; transform: rotate(-9deg); background-color: #fcfcfd;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': '#fcfcfd',
        'border-radius': '0% 0% 30% 0% / 0% 0% 100% 0%',
        transform: 'rotate(-9deg)',
      },
      level: 1,
    },
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="border-radius: 0% 0% 30% 0% / 0% 0% 100% 0%; transform: rotate(-9deg); background-color: #123456"></div>',
    reset: '<div class="note-box-attributes" style=""></div>',
    fontSize:
      '<div class="note-box-attributes level-1" style="border-radius: 0% 0% 30% 0% / 0% 0% 100% 0%; transform: rotate(-9deg); background-color: #fcfcfd;"></div><div style="font-size: 140%"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'element wraps text, quoted font-family',
    example: 4557749,
    body: '<div class="note-box-attributes" style="background-color: black; color: white; font-family:\'print\'; font-size: 175%; border-radius: 50%;">Text</div>',
    element: {tagName: 'div', hasContent: true},
    settings: {
      values: {'background-color': 'black', 'border-radius': '50%'},
      level: 0,
    },
    whole: {
      fontSize: '175%',
      fontPercent: 175,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456; color: white; font-family: \'print\'; font-size: 175%; border-radius: 50%">Text</div>',
    reset:
      '<div class="note-box-attributes" style="color: white; font-family: \'print\'; font-size: 175%">Text</div>',
    fontSize:
      '<div class="note-box-attributes" style="background-color: black; color: white; font-family: \'print\'; font-size: 140%; border-radius: 50%">Text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'element wraps text, per-corner em radius, unbalanced span',
    example: 4564177,
    body: '<div class="note-box-attributes" style="border-radius:0em 0em 0em 0em; background-color: #e7ebec;"><span style="color: black;"><small>Text</span></div>',
    element: {tagName: 'div', hasContent: true},
    settings: {
      values: {
        'background-color': '#e7ebec',
        'border-radius': '0em 0em 0em 0em',
      },
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 83.3,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="border-radius: 0em 0em 0em 0em; background-color: #123456"><span style="color: black;"><small>Text</span></div>',
    reset: '<div><span style="color: black;"><small>Text</span></div>',
    fontSize:
      '<div class="note-box-attributes" style="border-radius: 0em 0em 0em 0em; background-color: #e7ebec; font-size: 168%"><span style="color: black;"><small>Text</span></div>',
    wholeAfter: {
      fontSize: '168%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'element left open inside the text div',
    example: 4475610,
    body: '<div style=" font-family: comic; font-size: 15px;">Text<div class="note-box-attributes" style="border-radius: 25px; background-color:white;">',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: '15px',
      fontPercent: 107.1,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style=" font-family: comic; font-size: 15px;">Text<div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456">',
    reset: '<div style=" font-family: comic; font-size: 15px;">Text',
    fontSize:
      '<div style="font-family: comic; font-size: 140%">Text<div class="note-box-attributes" style="border-radius: 25px; background-color:white;">',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'stray close tag before the element',
    example: 4555274,
    body: '<div style="font-size: 42px; font-style: italic; font-weight: bold; font-variant: small-caps"> Text </div></div><div class="note-box-attributes" style="border-radius: 25px; transform: rotate(0deg); background-color: #f5f4f0;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': '#f5f4f0',
        'border-radius': '25px',
        transform: 'rotate(0deg)',
      },
      level: 0,
    },
    whole: {
      fontSize: '42px',
      fontPercent: 300,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 42px; font-style: italic; font-weight: bold; font-variant: small-caps"> Text </div></div><div class="note-box-attributes level-3" style="border-radius: 25px; transform: rotate(0deg); background-color: #123456"></div>',
    reset:
      '<div style="font-size: 42px; font-style: italic; font-weight: bold; font-variant: small-caps"> Text </div></div>',
    fontSize:
      '<div style="font-size: 140%; font-style: italic; font-weight: bold; font-variant: small-caps"> Text </div></div><div class="note-box-attributes" style="border-radius: 25px; transform: rotate(0deg); background-color: #f5f4f0;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'span element',
    example: 4497209,
    body: '<span class="note-box-attributes" style="background-color: white;"></span><span style="font-family: hand; font-size: 1.5em;">Text</span>',
    element: {tagName: 'span', hasContent: false},
    settings: {values: {'background-color': 'white'}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 150,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<span class="note-box-attributes level-3" style="background-color: #123456"></span><span style="font-family: hand; font-size: 1.5em;">Text</span>',
    reset: '<span style="font-family: hand; font-size: 1.5em;">Text</span>',
    fontSize:
      '<span class="note-box-attributes" style="background-color: white;"></span><div style="font-size: 140%"><span style="font-family: hand">Text</span></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'p element wrapping text',
    example: 0,
    body: '<p class="note-box-attributes" style="background-color: white;">Text</p>',
    element: {tagName: 'p', hasContent: true},
    settings: {values: {'background-color': 'white'}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<p class="note-box-attributes level-3" style="background-color: #123456">Text</p>',
    reset: '<p>Text</p>',
    fontSize:
      '<div style="font-size: 140%"><p class="note-box-attributes" style="background-color: white;">Text</p></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'element without a style',
    example: 4328728,
    body: '<div class="note-box-attributes"></div><div style="color: #6f6a66; padding:4px; margin:-4px; font-size: 100%; font-family:print">Text</div>',
    element: {tagName: 'div', hasContent: false},
    settings: {values: {}, level: 0},
    whole: {
      fontSize: '100%',
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456"></div><div style="color: #6f6a66; padding:4px; margin:-4px; font-size: 100%; font-family:print">Text</div>',
    reset: null,
    fontSize:
      '<div class="note-box-attributes"></div><div style="color: #6f6a66; padding: 4px; margin: -4px; font-size: 140%; font-family: print">Text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'level-5, rotate and CRLF text',
    example: 4558209,
    body: '<div style="color: white; font-size: 1.5em; font-family: comic; white-space: nowrap;">Line one\r\nline two</div><div class="note-box-attributes level-5" style="transform: rotate(-7deg); background-color: #fcfcfd; border-radius: 1em;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': '#fcfcfd',
        'border-radius': '1em',
        transform: 'rotate(-7deg)',
      },
      level: 5,
    },
    whole: {
      fontSize: '1.5em',
      fontPercent: 150,
      textAlign: null,
      whiteSpace: 'nowrap',
      flip: null,
    },
    set: '<div style="color: white; font-size: 1.5em; font-family: comic; white-space: nowrap;">Line one\r\nline two</div><div class="note-box-attributes level-3" style="transform: rotate(-7deg); background-color: #123456; border-radius: 1em"></div>',
    reset:
      '<div style="color: white; font-size: 1.5em; font-family: comic; white-space: nowrap;">Line one\r\nline two</div>',
    fontSize:
      '<div style="color: white; font-size: 140%; font-family: comic; white-space: nowrap">Line one\r\nline two</div><div class="note-box-attributes level-5" style="transform: rotate(-7deg); background-color: #fcfcfd; border-radius: 1em;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: 'nowrap',
      flip: null,
    },
  },
  {
    name: 'justify-content flex-start',
    example: 4524218,
    body: '<div style="font-size: 13px; text-align: left; font-family: print;">Text</div><div class="note-box-attributes" style="background-color: #d0cccb; justify-content: flex-start;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': '#d0cccb', 'justify-content': 'flex-start'},
      level: 0,
    },
    whole: {
      fontSize: '13px',
      fontPercent: 92.9,
      textAlign: 'left',
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 13px; text-align: left; font-family: print;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456; justify-content: flex-start"></div>',
    reset:
      '<div style="font-size: 13px; text-align: left; font-family: print;">Text</div>',
    fontSize:
      '<div style="font-size: 140%; text-align: left; font-family: print">Text</div><div class="note-box-attributes" style="background-color: #d0cccb; justify-content: flex-start;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: 'left',
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'justify-content and align-items',
    example: 0,
    body: '<div style="font-size: 13px;">Text</div><div class="note-box-attributes" style="background-color: white; justify-content: flex-end; align-items: flex-start;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': 'white',
        'justify-content': 'flex-end',
        'align-items': 'flex-start',
      },
      level: 0,
    },
    whole: {
      fontSize: '13px',
      fontPercent: 92.9,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 13px;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456; justify-content: flex-end; align-items: flex-start"></div>',
    reset: '<div style="font-size: 13px;">Text</div>',
    fontSize:
      '<div style="font-size: 140%">Text</div><div class="note-box-attributes" style="background-color: white; justify-content: flex-end; align-items: flex-start;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'Quick Fancy Embedded Notes output',
    example: 4403019,
    body: '<div class="note-box-attributes" style="background-color: #c3c0c5; border-radius: 13%;"></div><div style="color: #000000; font-size: 2.5em; font-family: hand; text-shadow: #FFFFFF -0.08em -0.04em, #FFFFFF -0.08em 0em, #FFFFFF -0.08em 0.04em, #FFFFFF -0.06em -0.06em, #FFFFFF -0.06em 0.06em, #FFFFFF -0.04em -0.08em, #FFFFFF -0.04em 0.08em, #FFFFFF 0em -0.08em, #FFFFFF 0em 0.08em, #FFFFFF 0.04em -0.08em, #FFFFFF 0.04em 0.08em, #FFFFFF 0.06em -0.06em, #FFFFFF 0.06em 0.06em, #FFFFFF 0.08em -0.04em, #FFFFFF 0.08em 0em, #FFFFFF 0.08em 0.04em;">Text</div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': '#c3c0c5', 'border-radius': '13%'},
      level: 0,
    },
    whole: {
      fontSize: '2.5em',
      fontPercent: 250,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456; border-radius: 13%"></div><div style="color: #000000; font-size: 2.5em; font-family: hand; text-shadow: #FFFFFF -0.08em -0.04em, #FFFFFF -0.08em 0em, #FFFFFF -0.08em 0.04em, #FFFFFF -0.06em -0.06em, #FFFFFF -0.06em 0.06em, #FFFFFF -0.04em -0.08em, #FFFFFF -0.04em 0.08em, #FFFFFF 0em -0.08em, #FFFFFF 0em 0.08em, #FFFFFF 0.04em -0.08em, #FFFFFF 0.04em 0.08em, #FFFFFF 0.06em -0.06em, #FFFFFF 0.06em 0.06em, #FFFFFF 0.08em -0.04em, #FFFFFF 0.08em 0em, #FFFFFF 0.08em 0.04em;">Text</div>',
    reset:
      '<div style="color: #000000; font-size: 2.5em; font-family: hand; text-shadow: #FFFFFF -0.08em -0.04em, #FFFFFF -0.08em 0em, #FFFFFF -0.08em 0.04em, #FFFFFF -0.06em -0.06em, #FFFFFF -0.06em 0.06em, #FFFFFF -0.04em -0.08em, #FFFFFF -0.04em 0.08em, #FFFFFF 0em -0.08em, #FFFFFF 0em 0.08em, #FFFFFF 0.04em -0.08em, #FFFFFF 0.04em 0.08em, #FFFFFF 0.06em -0.06em, #FFFFFF 0.06em 0.06em, #FFFFFF 0.08em -0.04em, #FFFFFF 0.08em 0em, #FFFFFF 0.08em 0.04em;">Text</div>',
    fontSize:
      '<div class="note-box-attributes" style="background-color: #c3c0c5; border-radius: 13%;"></div><div style="color: #000000; font-size: 140%; font-family: hand; text-shadow: #FFFFFF -0.08em -0.04em, #FFFFFF -0.08em 0em, #FFFFFF -0.08em 0.04em, #FFFFFF -0.06em -0.06em, #FFFFFF -0.06em 0.06em, #FFFFFF -0.04em -0.08em, #FFFFFF -0.04em 0.08em, #FFFFFF 0em -0.08em, #FFFFFF 0em 0.08em, #FFFFFF 0.04em -0.08em, #FFFFFF 0.04em 0.08em, #FFFFFF 0.06em -0.06em, #FFFFFF 0.06em 0.06em, #FFFFFF 0.08em -0.04em, #FFFFFF 0.08em 0em, #FFFFFF 0.08em 0.04em">Text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'Quick Fancy Embedded Notes, absolute offset',
    example: 4491477,
    body: '<div class="note-box-attributes" style="position: relative; border-radius: 4px 4px 32px 32px; background: #000; transform: rotate(-5deg)"></div><div style="position:absolute;top:-1px;right:-1px;bottom:-1px;left:-1px;background: linear-gradient(230deg, #cbd7ef, #fff);z-index: -1;"></div><p style="color:#5fbce1;font-size:80%;font-weight:bold;position:absolute;top: 2.5em;left: -1.5em;">Text</p>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'border-radius': '4px 4px 32px 32px',
        transform: 'rotate(-5deg)',
      },
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 80,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="position: relative; border-radius: 4px 4px 32px 32px; transform: rotate(-5deg); background-color: #123456"></div><div style="position:absolute;top:-1px;right:-1px;bottom:-1px;left:-1px;background: linear-gradient(230deg, #cbd7ef, #fff);z-index: -1;"></div><p style="color:#5fbce1;font-size:80%;font-weight:bold;position:absolute;top: 2.5em;left: -1.5em;">Text</p>',
    reset:
      '<div class="note-box-attributes" style="position: relative; background: #000"></div><div style="position:absolute;top:-1px;right:-1px;bottom:-1px;left:-1px;background: linear-gradient(230deg, #cbd7ef, #fff);z-index: -1;"></div><p style="color:#5fbce1;font-size:80%;font-weight:bold;position:absolute;top: 2.5em;left: -1.5em;">Text</p>',
    fontSize:
      '<div class="note-box-attributes" style="position: relative; border-radius: 4px 4px 32px 32px; background: #000; transform: rotate(-5deg)"></div><div style="font-size: 140%"><div style="position:absolute;top:-1px;right:-1px;bottom:-1px;left:-1px;background: linear-gradient(230deg, #cbd7ef, #fff);z-index: -1;"></div><p style="color: #5fbce1; font-weight: bold; position: absolute; top: 2.5em; left: -1.5em">Text</p></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'TranslatorAssist empty style',
    example: 4316415,
    body: '<div style="font-size: 16px; font-family: comic;">Text</div><div class="note-box-attributes" style=""></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {values: {}, level: 0},
    whole: {
      fontSize: '16px',
      fontPercent: 114.3,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 16px; font-family: comic;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize:
      '<div style="font-size: 140%; font-family: comic">Text</div><div class="note-box-attributes" style=""></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'CSS comment template',
    example: 4458597,
    body: '<div class="note-box-attributes" style="\r\n/* █ NOTE SETTINGS █ */\r\nbackground-color: rgb(245, 244, 240);\r\ntransform: rotate(0deg);\r\n/* █ FONT SETTINGS █ */\r\nfont-family: print;\r\nfont-size: 2.5rem; \r\ncolor: rgb(57, 57, 57);\r\n/* █ ROUNDED BORDERS █ */\r\nborder-radius: 0 0 0 1em;\r\n">Text</div>',
    element: {tagName: 'div', hasContent: true},
    settings: {
      values: {
        'background-color': 'rgb(245, 244, 240)',
        'border-radius': '0 0 0 1em',
        transform: 'rotate(0deg)',
      },
      level: 0,
    },
    whole: {
      fontSize: '2.5rem',
      fontPercent: null,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456; transform: rotate(0deg); font-family: print; font-size: 2.5rem; color: rgb(57, 57, 57); border-radius: 0 0 0 1em">Text</div>',
    reset:
      '<div class="note-box-attributes" style="font-family: print; font-size: 2.5rem; color: rgb(57, 57, 57)">Text</div>',
    fontSize:
      '<div class="note-box-attributes" style="background-color: rgb(245, 244, 240); transform: rotate(0deg); font-family: print; font-size: 140%; color: rgb(57, 57, 57); border-radius: 0 0 0 1em">Text</div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'cut-off close tag at the end',
    example: 4491472,
    body: '<div class="note-box-attributes" style="background-color: #dab9ed; border-radius: 4px;"></div><strong style="color: red;">Text</strong',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': '#dab9ed', 'border-radius': '4px'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456; border-radius: 4px"></div><strong style="color: red;">Text</strong',
    reset: '<strong style="color: red;">Text</strong',
    fontSize:
      '<div class="note-box-attributes" style="background-color: #dab9ed; border-radius: 4px;"></div><div style="font-size: 140%"><strong style="color: red;">Text</div></strong',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'cut-off close tag inside the element',
    example: 4409501,
    body: '<div class="note-box-attributes" style="background-color: white;"> <span style="font-family:childlike; font-size: 300%">Text</span',
    element: {tagName: 'div', hasContent: true},
    settings: {values: {'background-color': 'white'}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 300,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456"> <span style="font-family:childlike; font-size: 300%">Text</span',
    reset:
      '<div> <span style="font-family:childlike; font-size: 300%">Text</span',
    fontSize:
      '<div class="note-box-attributes" style="background-color: white; font-size: 140%"> <span style="font-family: childlike">Text</span',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'later element with other settings',
    example: 0,
    body: '<div style="font-size: 20px;">Text</div><div class="note-box-attributes" style="background-color: white;"></div><div class="note-box-attributes" style="background-color: black; border-radius: 50%;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {values: {'background-color': 'white'}, level: 0},
    whole: {
      fontSize: '20px',
      fontPercent: 142.9,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 20px;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456"></div><div class="note-box-attributes" style="background-color: black; border-radius: 50%;"></div>',
    reset:
      '<div style="font-size: 20px;">Text</div><div class="note-box-attributes" style=""></div><div class="note-box-attributes" style="background-color: black; border-radius: 50%;"></div>',
    fontSize:
      '<div style="font-size: 140%">Text</div><div class="note-box-attributes" style="background-color: white;"></div><div class="note-box-attributes" style="background-color: black; border-radius: 50%;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'text before a div left open',
    example: 0,
    body: 'Text <div style="color: red;">more',
    element: null,
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: 'Text <div style="color: red;">more<div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: null,
    fontSize: '<div style="font-size: 140%">Text <div style="color: red;">more',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'existing whole-note wrapper',
    example: 0,
    body: '<div style="font-size: 140%; text-align: center;">Text</div><div class="note-box-attributes" style="background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {values: {'background-color': 'white'}, level: 0},
    whole: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: 'center',
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 140%; text-align: center;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456"></div>',
    reset: '<div style="font-size: 140%; text-align: center;">Text</div>',
    fontSize: null,
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: 'center',
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'background shorthand after the color',
    example: 3469650,
    body: '<div class="note-box-attributes" style="background-color:white; background: radial-gradient(at 60% bottom,red,yellow,green);"></div><span style="font-size:30px; font-family:\'comic\'; color:#ED7578">Text</span>',
    element: {tagName: 'div', hasContent: false},
    settings: {values: {}, level: 0},
    whole: {
      fontSize: null,
      fontPercent: 214.3,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456"></div><span style="font-size:30px; font-family:\'comic\'; color:#ED7578">Text</span>',
    reset:
      '<div class="note-box-attributes" style="background: radial-gradient(at 60% bottom,red,yellow,green)"></div><span style="font-size:30px; font-family:\'comic\'; color:#ED7578">Text</span>',
    fontSize:
      '<div class="note-box-attributes" style="background-color:white; background: radial-gradient(at 60% bottom,red,yellow,green);"></div><div style="font-size: 140%"><span style="font-family: \'comic\'; color: #ED7578">Text</span></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'transparent background',
    example: 4317618,
    body: '<div class="note-box-attributes level-3" style="background-color: #f6e5db;background-color:transparent;transform:rotate(6deg);"><span style="font-weight:bold;font-size:24px;">Text</span></div>',
    element: {tagName: 'div', hasContent: true},
    settings: {values: {transform: 'rotate(6deg)'}, level: 3},
    whole: {
      fontSize: null,
      fontPercent: 171.4,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="background-color: #123456; transform: rotate(6deg)"><span style="font-weight:bold;font-size:24px;">Text</span></div>',
    reset:
      '<div><span style="font-weight:bold;font-size:24px;">Text</span></div>',
    fontSize:
      '<div class="note-box-attributes level-3" style="background-color: #f6e5db; background-color: transparent; transform: rotate(6deg); font-size: 140%"><span style="font-weight: bold">Text</span></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'align-items folded into place-items',
    example: 3834919,
    body: '<div style="font-size: 500%;">n</div><div class="note-box-attributes" style="\n  background-color: #A73324;\n  transform: rotate(0deg);\n  border-radius: 0% 0% 0% 50%;\n  align-items: flex-start;\n  justify-items: flex-start;\n"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': '#A73324',
        'border-radius': '0% 0% 0% 50%',
        transform: 'rotate(0deg)',
      },
      level: 0,
    },
    whole: {
      fontSize: '500%',
      fontPercent: 500,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 500%;">n</div><div class="note-box-attributes level-3" style="background-color: #123456; transform: rotate(0deg); border-radius: 0% 0% 0% 50%; align-items: flex-start; justify-items: flex-start"></div>',
    reset:
      '<div style="font-size: 500%;">n</div><div class="note-box-attributes" style="justify-items: flex-start"></div>',
    fontSize:
      '<div style="font-size: 140%">n</div><div class="note-box-attributes" style="\n  background-color: #A73324;\n  transform: rotate(0deg);\n  border-radius: 0% 0% 0% 50%;\n  align-items: flex-start;\n  justify-items: flex-start;\n"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'corner longhand after the radius',
    example: 3979865,
    body: '<span style="font-family:comic;font-size:large;">Text</span><div class="note-box-attributes" style="background-color:#8e8e8e;border-radius:40%;border-bottom-left-radius:60%;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': '#8e8e8e',
        'border-radius': '40% 40% 40% 60%',
      },
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 128.6,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<span style="font-family:comic;font-size:large;">Text</span><div class="note-box-attributes level-3" style="background-color: #123456; border-radius: 40%; border-bottom-left-radius: 60%"></div>',
    reset: '<span style="font-family:comic;font-size:large;">Text</span>',
    fontSize:
      '<div style="font-size: 140%"><span style="font-family: comic">Text</span></div><div class="note-box-attributes" style="background-color:#8e8e8e;border-radius:40%;border-bottom-left-radius:60%;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'transform with a stray comma',
    example: 4426335,
    body: '<div style="font-size: 0.6rem;">Text</div><div class="note-box-attributes" style=" background-color: #ffffff;  transform: rotate(-2deg),">',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': '#ffffff', transform: 'rotate(-2deg),'},
      level: 0,
    },
    whole: {
      fontSize: '0.6rem',
      fontPercent: null,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 0.6rem;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456; transform: rotate(-2deg),">',
    reset: '<div style="font-size: 0.6rem;">Text</div>',
    fontSize:
      '<div style="font-size: 140%">Text</div><div class="note-box-attributes" style=" background-color: #ffffff;  transform: rotate(-2deg),">',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'empty rotate()',
    example: 4108503,
    body: '<div style="font-size:185%;">Text</div><div class="note-box-attributes" style="background-color:White; transform:rotate(); border-radius: 0 0 0 0 / 0 0 0 0;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {
        'background-color': 'White',
        'border-radius': '0 0 0 0 / 0 0 0 0',
        transform: 'rotate()',
      },
      level: 0,
    },
    whole: {
      fontSize: '185%',
      fontPercent: 185,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size:185%;">Text</div><div class="note-box-attributes level-3" style="background-color: #123456; transform: rotate(); border-radius: 0 0 0 0 / 0 0 0 0"></div>',
    reset: '<div style="font-size:185%;">Text</div>',
    fontSize:
      '<div style="font-size: 140%">Text</div><div class="note-box-attributes" style="background-color:White; transform:rotate(); border-radius: 0 0 0 0 / 0 0 0 0;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'nested big left open',
    example: 4560712,
    body: '<div class="note-box-attributes" style="border-radius:0em 0em 0em 0em; background-color: white"><span style="color: black;"><big><big>Text</span></div>',
    element: {tagName: 'div', hasContent: true},
    settings: {
      values: {'background-color': 'white', 'border-radius': '0em 0em 0em 0em'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 144,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div class="note-box-attributes level-3" style="border-radius: 0em 0em 0em 0em; background-color: #123456"><span style="color: black;"><big><big>Text</span></div>',
    reset: '<div><span style="color: black;"><big><big>Text</span></div>',
    fontSize:
      '<div class="note-box-attributes" style="border-radius: 0em 0em 0em 0em; background-color: white; font-size: 97.22%"><span style="color: black;"><big><big>Text</span></div>',
    wholeAfter: {
      fontSize: '97.22%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'px span holding all the text',
    example: 4328895,
    body: '<span style="font-size: 20px; font-family: comic;">Text</span><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 142.9,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<span style="font-size: 20px; font-family: comic;">Text</span><div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456"></div>',
    reset: '<span style="font-size: 20px; font-family: comic;">Text</span>',
    fontSize:
      '<div style="font-size: 140%"><span style="font-family: comic">Text</span></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
  {
    name: 'parts with their own sizes',
    example: 4540290,
    body: '<div style="font-size: 24px;">Text</div><div style="font-size: 15px;">more</div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    element: {tagName: 'div', hasContent: false},
    settings: {
      values: {'background-color': 'white', 'border-radius': '25px'},
      level: 0,
    },
    whole: {
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
    set: '<div style="font-size: 24px;">Text</div><div style="font-size: 15px;">more</div><div class="note-box-attributes level-3" style="border-radius: 25px; background-color: #123456"></div>',
    reset:
      '<div style="font-size: 24px;">Text</div><div style="font-size: 15px;">more</div>',
    fontSize:
      '<div style="font-size: 140%"><div style="font-size: 24px;">Text</div><div style="font-size: 15px;">more</div></div><div class="note-box-attributes" style="border-radius: 25px; background-color: white;"></div>',
    wholeAfter: {
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      whiteSpace: null,
      flip: null,
    },
  },
];
