/** The toast. */
export const TOAST_STYLES = `
    /* Toast (v5.3). Dark on every site theme, like the note popover.
       The width is capped in on-screen px (the toast is counter-scaled,
       so 100vw is the screen at any zoom): a long message wraps with a
       margin on both sides instead of running edge to edge. The border
       and shadow are its only edge on Danbooru's dark background.
       It takes taps while it is up (a tap closes it), so it stacks
       below the floating button and its menu: a long toast reaches the
       button's corner and must not take the button's taps. */
    #dmna-toast {
      visibility: hidden; box-sizing: border-box;
      min-width: 160px; max-width: min(380px, calc(100vw - 32px));
      background-color: rgba(30, 30, 30, 0.97); color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 22px; padding: 10px 20px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
      text-align: center; text-wrap: balance;
      position: absolute; left: 0; top: 0; z-index: 10998;
      font-size: 14px; line-height: 1.4; opacity: 0;
      transition: opacity 0.3s ease-in, visibility 0.3s ease-in;
      pointer-events: none; transform-origin: 0 0;
      will-change: transform, opacity;
    }
    #dmna-toast.show {
      visibility: visible; opacity: 1;
      pointer-events: auto; cursor: pointer;
      transition: opacity 0.15s ease-out, visibility 0s;
    }
    /* Level accents: the whole border takes the level's color, so the
       severity reads without the text. A left-only accent turned into
       a crescent on the rounded shape. */
    #dmna-toast.dmna-toast-success {
      border-color: rgba(46, 204, 113, 0.9);
    }
    #dmna-toast.dmna-toast-warning {
      border-color: rgba(240, 180, 50, 0.9);
    }
    #dmna-toast.dmna-toast-error {
      border-color: rgba(235, 90, 90, 0.95);
      background-color: rgba(60, 28, 28, 0.97);
    }
    /* Two-button variant (v4.1, restore-draft prompt). The has-actions
       modifier reshapes the alarm-pill into a left-aligned card so the
       button row reads naturally beneath the message, and re-enables
       pointer events so the buttons are tappable. */
    .dmna-toast-actions { display: none; }
    #dmna-toast.has-actions {
      border-radius: 14px; text-align: left; padding: 14px 16px;
      cursor: default; min-width: 240px;
      max-width: min(340px, calc(100vw - 32px));
    }
    #dmna-toast.has-actions .dmna-toast-msg {
      margin-bottom: 12px; text-align: left;
      white-space: pre-line;
    }
    #dmna-toast.has-actions .dmna-toast-actions {
      display: flex; gap: 8px; justify-content: flex-end;
    }
    #dmna-toast .dmna-toast-btn {
      background: rgba(255, 255, 255, 0.12); color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.18);
      min-height: 40px; padding: 0 16px; border-radius: 6px;
      font-size: 14px; font-family: inherit;
      cursor: pointer; touch-action: manipulation;
      box-shadow: none;
    }
    #dmna-toast .dmna-toast-btn:hover, #dmna-toast .dmna-toast-btn:focus {
      background: rgba(255, 255, 255, 0.2);
    }
    #dmna-toast .dmna-toast-btn:focus-visible {
      outline: 2px solid #4a9eff; outline-offset: 2px;
    }
    #dmna-toast .dmna-toast-btn.is-primary {
      background: rgba(46, 204, 113, 0.55);
      border-color: rgba(46, 204, 113, 0.7);
    }
    #dmna-toast .dmna-toast-btn.is-primary:hover,
    #dmna-toast .dmna-toast-btn.is-primary:focus {
      background: rgba(46, 204, 113, 0.75);
    }
`;
