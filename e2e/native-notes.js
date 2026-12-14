/*
 * Danbooru's own note drawing, for the mock page: the part of
 * app/javascript/src/javascripts/notes.js (danbooru/danbooru e10765a,
 * 2026-12-11) that draws the page's notes on load — Note.load_all,
 * Note.Box (place_note, copy_style_attributes, permitted_style_values,
 * get_min_max_position, get_bounding_box, scale_all), the drawing half
 * of Note.Body.display_text and Note#normalize_sizes. Ported line by
 * line from jQuery to the DOM; editing, dragging, the note-body popups
 * (resize, bound_position) and translation mode are left out. The e2e
 * compares the userscript's Embed preview with what this draws.
 *
 * Copyright (c) 2013~2026, Danbooru Project. All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 *
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
 * "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
 * LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
 * A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
 * HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
 * SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
 * LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
 * DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
 * THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
 * (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
(() => {
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  const meta = name =>
    document.querySelector(`meta[name="${name}"]`)?.getAttribute('content');
  // jQuery's .css(name, value): '' takes the declaration out.
  const css = (el, name, value) => el.style.setProperty(name, value);
  const cssOf = (el, name) => getComputedStyle(el).getPropertyValue(name);
  // jQuery's .width() / .height() of a content-box element.
  const width = el => parseFloat(getComputedStyle(el).width);
  const height = el => parseFloat(getComputedStyle(el).height);

  class Note {
    static NORMALIZE_ATTRIBUTES = [
      'letter-spacing',
      'line-height',
      'margin-left',
      'margin-right',
      'margin-top',
      'margin-bottom',
      'padding-left',
      'padding-right',
      'padding-top',
      'padding-bottom',
    ];
    static COPY_ATTRIBUTES = [
      'background-color',
      'border-radius',
      'transform',
      'justify-content',
      'align-items',
    ];
    static BOX_LEVEL_CLASSES = Array.from(
      {length: 5},
      (_, i) => 'level-' + (i + 1),
    );
    static RESIZE_HANDLES = ['se', 'nw'];
    static MIN_NOTE_SIZE = 10;
    static notes = new Set();
    static errors = [];

    static Box = class {
      constructor(note) {
        this.note = note;
        this.note_box = document.createElement('div');
        this.note_box.className = 'note-box';

        if (note.embed) {
          this.note.note_container
            .querySelector(':scope > .embedded-notes')
            .append(this.note_box);
          this.note_box.classList.add('embedded');
          this.inner_border = document.createElement('div');
          this.inner_border.className = 'note-box-inner-border';
          this.note_box.append(this.inner_border);
        } else {
          this.note.note_container.append(this.note_box);
        }

        if (this.note.is_new()) {
          this.note_box.classList.add('unsaved');
        }

        for (const handle of Note.RESIZE_HANDLES) {
          this.note_box.insertAdjacentHTML(
            'beforeend',
            `<div class="note-resize-handle note-resize-handle-${handle}" data-handle="${handle}"></div>`,
          );
        }
      }

      place_note(x, y, w, h, was_nudged = false) {
        if (this.note.embed && this.note.has_rotation && !was_nudged) {
          const position = this.get_min_max_position();
          x = position.norm_left / this.note.scale_factor;
          y = position.norm_top / this.note.scale_factor;
        }

        this.note.w = Math.round(
          clamp(w, Note.MIN_NOTE_SIZE, this.note.post_width),
        );
        this.note.h = Math.round(
          clamp(h, Note.MIN_NOTE_SIZE, this.note.post_height),
        );
        this.note.x = Math.round(
          clamp(x, 0, this.note.post_width - this.note.w),
        );
        this.note.y = Math.round(
          clamp(y, 0, this.note.post_height - this.note.h),
        );

        css(
          this.note_box,
          'top',
          (100 * this.note.y) / this.note.post_height + '%',
        );
        css(
          this.note_box,
          'left',
          (100 * this.note.x) / this.note.post_width + '%',
        );
        css(
          this.note_box,
          'width',
          (100 * this.note.w) / this.note.post_width + '%',
        );
        css(
          this.note_box,
          'height',
          (100 * this.note.h) / this.note.post_height + '%',
        );
      }

      copy_style_attributes() {
        const note_box = this.note_box;
        const attribute_child = note_box.querySelector('.note-box-attributes');
        let has_rotation = false;

        Note.COPY_ATTRIBUTES.forEach(attribute => {
          const attribute_value = this.permitted_style_values(
            attribute,
            attribute_child,
          );
          css(note_box, attribute, attribute_value);

          if (
            attribute === 'transform' &&
            attribute_value.startsWith('rotate')
          ) {
            has_rotation = true;
          }
        });

        if (has_rotation) {
          const current_left = Math.round(parseFloat(cssOf(note_box, 'left')));
          const current_top = Math.round(parseFloat(cssOf(note_box, 'top')));
          const position = this.get_min_max_position();

          if (
            current_left !== position.norm_left ||
            current_top !== position.norm_top
          ) {
            css(note_box, 'top', position.percent_top);
            css(note_box, 'left', position.percent_left);
            note_box.classList.add('out-of-bounds');
          } else {
            note_box.classList.remove('out-of-bounds');
          }

          this.note.has_rotation = true;
        } else {
          this.note.has_rotation = false;
        }

        note_box.classList.remove(...Note.BOX_LEVEL_CLASSES);
        const level_class = (attribute_child?.getAttribute('class') || '')
          .split(/\s+/)
          .filter(klass => Note.BOX_LEVEL_CLASSES.includes(klass))[0];
        if (level_class) {
          note_box.classList.add(level_class);
        }
      }

      permitted_style_values(attribute, attribute_child) {
        if (!attribute_child) {
          return '';
        }

        const found_attribute = attribute_child
          .getAttribute('style')
          .split(';')
          .filter(val => val.match(RegExp(`(^| )${attribute}:`)));
        if (found_attribute.length === 0) {
          return '';
        }

        const [, value] = found_attribute[0]
          .trim()
          .split(':')
          .map(val => val.trim());
        if (attribute === 'background-color') {
          const color_code = cssOf(attribute_child, 'background-color');
          return color_code.startsWith('rgba') ? '' : value;
        }

        if (attribute === 'transform') {
          const rotate_match = value.match(/rotate\([^)]+\)/);
          return rotate_match ? rotate_match[0] : '';
        }

        return value;
      }

      get_min_max_position() {
        const note_box = this.note_box;
        const computed_style = window.getComputedStyle(note_box);

        let current_top = parseFloat(computed_style.top);
        let current_left = parseFloat(computed_style.left);
        const current_height = height(note_box);
        const current_width = width(note_box);

        const image_height = this.note.image_height;
        const image_width = this.note.image_width;
        const box_data = this.get_bounding_box(current_height, current_width);

        if (
          box_data.max_x - box_data.min_x <= image_width &&
          box_data.max_y - box_data.min_y <= image_height
        ) {
          current_top = Math.min(
            Math.max(current_top, -box_data.min_y, 0),
            image_height - box_data.max_y - 2,
            image_height - box_data.min_y - box_data.max_y - 2,
            image_height,
          );
          current_left = Math.min(
            Math.max(current_left, -box_data.min_x, 0),
            image_width - box_data.max_x - 2,
            image_width - box_data.min_x - box_data.max_x - 2,
            image_width,
          );
        } else {
          Note.errors.push('Box too large to be rotated!');
          css(note_box, 'transform', 'none');
        }

        return {
          norm_top: Math.round(current_top),
          norm_left: Math.round(current_left),
          percent_top: 100 * (current_top / image_height) + '%',
          percent_left: 100 * (current_left / image_width) + '%',
        };
      }

      get_bounding_box(h = null, w = null) {
        const note_box = this.note_box;
        h = h || height(note_box);
        w = w || width(note_box);
        const old_coord = [
          [0, 0],
          [w, 0],
          [0, h],
          [w, h],
        ];
        const computed_style = window.getComputedStyle(note_box);
        const match = computed_style.transform.match(
          /matrix\(([-e0-9.]+), ([-e0-9.]+)/,
        );

        if (!match) {
          return {min_x: 0, min_y: 0, max_x: w, max_y: h};
        }

        const costheta = Math.round(match[1] * 1000) / 1000;
        const sintheta = Math.round(match[2] * 1000) / 1000;
        const trans_x = w / 2;
        const trans_y = h / 2;
        let min_x = Infinity;
        let max_x = 0;
        let min_y = Infinity;
        let max_y = 0;

        old_coord.forEach(coord => {
          const temp_x = coord[0] - trans_x;
          const temp_y = coord[1] - trans_y;
          const rotated_x = temp_x * costheta - temp_y * sintheta;
          const rotated_y = temp_x * sintheta + temp_y * costheta;
          const new_x = rotated_x + trans_x;
          const new_y = rotated_y + trans_y;
          min_x = Math.min(min_x, new_x);
          max_x = Math.max(max_x, new_x);
          min_y = Math.min(min_y, new_y);
          max_y = Math.max(max_y, new_y);
        });

        return {min_x, min_y, max_x, max_y};
      }

      static scale_all() {
        const container = document.querySelector('.note-container');
        if (!container) {
          return;
        }
        const large_width = parseFloat(container.dataset.largeWidth);
        const ratio = width(container) / large_width;
        const font_percentage = ratio * 100;
        css(container, '--note-font-size', font_percentage + '%');
      }
    };

    static Body = class {
      constructor(note) {
        this.note = note;
        this.note_body = document.createElement('div');
        this.note_body.className = 'note-body';
        this.note.note_container.append(this.note_body);
      }

      display_text(text) {
        this.set_text(text);

        if (this.note.embed) {
          const note_inner_box = this.note.box.inner_border;
          css(note_inner_box, 'font-size', this.note.base_font_size + 'px');
          this.note.normalize_sizes(
            [...note_inner_box.children],
            this.note.base_font_size,
          );
          css(note_inner_box, 'font-size', '');
          this.note.box.copy_style_attributes();
        }
      }

      set_text(text) {
        text = text ?? '';
        text = text.replace(/\n/g, '<br>');

        if (this.note.embed) {
          this.note.box.inner_border.innerHTML = text;
          this.note_body.innerHTML = '<em>Click to edit</em>';
        } else if (text) {
          this.note_body.innerHTML = text;
        } else {
          this.note_body.innerHTML = '<em>Click to edit</em>';
        }
      }
    };

    constructor({x, y, w, h, id = null, sanitized_body = null} = {}) {
      this.note_container = document.querySelector('.note-container');
      this.id = id;
      this.embed = meta('post-has-embedded-notes') === 'true';
      this.has_rotation = false;
      this.x = x;
      this.y = y;
      this.w = w;
      this.h = h;

      this.box = new Note.Box(this);
      this.body = new Note.Body(this);

      this.box.place_note(x, y, w, h);
      this.body.display_text(sanitized_body);

      Note.notes.add(this);
    }

    is_new() {
      return this.id === null;
    }

    get scale_factor() {
      return width(this.note_container) / this.post_width;
    }

    get post_width() {
      return parseInt(this.note_container.getAttribute('data-width'));
    }

    get post_height() {
      return parseInt(this.note_container.getAttribute('data-height'));
    }

    get image_width() {
      return parseInt(width(this.note_container));
    }

    get image_height() {
      return parseInt(height(this.note_container));
    }

    get base_font_size() {
      return parseFloat(cssOf(this.note_container.parentElement, 'font-size'));
    }

    normalize_sizes(note_elements, parent_font_size) {
      if (note_elements.length === 0) {
        return;
      }

      note_elements.forEach(element => {
        const computed_styles = window.getComputedStyle(element);
        const font_size = parseFloat(computed_styles.fontSize);

        Note.NORMALIZE_ATTRIBUTES.forEach(attribute => {
          const original_size =
            parseFloat(computed_styles.getPropertyValue(attribute)) || 0;
          const relative_em = original_size / font_size;
          css(element, attribute, relative_em + 'em');
        });

        const font_percentage = 100 * (font_size / parent_font_size);
        css(element, 'font-size', font_percentage + '%');
        element.setAttribute('size', '');

        this.normalize_sizes([...element.children], font_size);
      });
    }

    static load_all() {
      document.querySelectorAll('#notes article').forEach(article => {
        const data = name => {
          const v = article.getAttribute(`data-${name}`);
          return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
        };
        new Note({
          id: data('id'),
          x: data('x'),
          y: data('y'),
          w: data('width'),
          h: data('height'),
          sanitized_body: article.innerHTML,
        });
      });
    }

    static initialize_all() {
      Note.load_all();
      Note.Box.scale_all();
      window.addEventListener('resize', Note.Box.scale_all);
    }
  }

  window.__nativeNote = Note;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Note.initialize_all());
  } else {
    Note.initialize_all();
  }
})();
