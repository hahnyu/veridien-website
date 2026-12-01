import { useEffect, useId, useRef, useState, type KeyboardEvent, type ToggleEvent } from "react";

// The list's own measurements, matched by .select-list and .select-option in app.css, so the list can
// be placed before it is shown.
const ROW = 40;
const PAD = 6;
const GAP = 6;
const EDGE = 8;
const TALLEST = 320;

type Props = {
  name: string;
  label: string;
  options: readonly string[];
  placeholder?: string;
};

/**
 * A dropdown the page draws itself, so its list opens in the page's colours on every browser. A native
 * select's list belongs to the system and cannot be styled. The list is a popover: it stands above the
 * dialog, a click outside or Escape closes it alone, and the button named as its target toggles it.
 * The answer is sent by a hidden input, like any other field.
 */
export function Select({ name, label, options, placeholder = "Choose one" }: Props) {
  const id = useId();
  const listId = `${id}list`;
  const labelId = `${id}label`;
  const optionId = (index: number) => `${id}option${index}`;
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const spaceHandled = useRef(false);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // The first choice is the empty one, so an answer can be taken back.
  const choices = ["", ...options];
  const last = choices.length - 1;

  /** Under the button, or above it where there is more room, and never off the screen. */
  function place() {
    const button = trigger.current;
    const menu = list.current;
    if (!button || !menu) return;
    const box = button.getBoundingClientRect();
    const height = Math.min(choices.length * ROW + 2 * PAD, TALLEST);
    const below = innerHeight - box.bottom - GAP - EDGE;
    const above = box.top - GAP - EDGE;
    const up = below < height && above > below;
    menu.style.minWidth = `${box.width}px`;
    menu.style.maxHeight = `${Math.max(Math.min(height, up ? above : below), ROW + 2 * PAD)}px`;
    menu.style.left = `${Math.max(EDGE, box.left)}px`;
    menu.style.top = up ? "auto" : `${box.bottom + GAP}px`;
    menu.style.bottom = up ? `${innerHeight - box.top + GAP}px` : "auto";
  }

  function beforeToggle(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== "open") return;
    place();
    setActive(Math.max(choices.indexOf(value), 0));
  }

  function toggled(event: ToggleEvent<HTMLDivElement>) {
    const menu = event.currentTarget;
    const isOpen = event.newState === "open";
    setOpen(isOpen);
    // A list wider than its button can reach past the right edge: pull it back in.
    if (isOpen) {
      const over = menu.getBoundingClientRect().right - (innerWidth - EDGE);
      if (over > 0) menu.style.left = `${Math.max(EDGE, parseFloat(menu.style.left) - over)}px`;
    }
  }

  function choose(index: number) {
    setValue(choices[index]);
    list.current?.hidePopover();
  }

  // While it is open the list follows its button: a phone's keyboard folding away resizes the window,
  // and the panel can scroll under it.
  useEffect(() => {
    if (!open) return;
    const follow = (event: Event) => {
      if (event.target !== list.current) place();
    };
    addEventListener("resize", follow);
    addEventListener("scroll", follow, true);
    return () => {
      removeEventListener("resize", follow);
      removeEventListener("scroll", follow, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  // Focus stays on the button throughout, so the keys are handled here. Enter and Space on a closed
  // list are left alone: they click the button, which opens the list.
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const menu = list.current;
    if (!menu) return;
    // Asked of the list itself: the open state arrives a moment after the list shows, and a held
    // arrow key gets here first.
    if (!menu.matches(":popover-open")) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        menu.showPopover();
      }
      return;
    }
    if (event.key === "ArrowDown") setActive((index) => Math.min(index + 1, last));
    else if (event.key === "ArrowUp") setActive((index) => Math.max(index - 1, 0));
    else if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(last);
    else if (event.key === "Enter" || event.key === " ") {
      spaceHandled.current = event.key === " ";
      choose(active);
    } else if (event.key === "Tab") {
      menu.hidePopover();
      return;
    } else if (event.key.length === 1) {
      // A letter jumps to the next choice that starts with it.
      const letter = event.key.toLowerCase();
      const from = choices.findIndex((choice, index) => index > active && choice.toLowerCase().startsWith(letter));
      const found = from > 0 ? from : choices.findIndex((choice) => choice.toLowerCase().startsWith(letter));
      if (found > 0) setActive(found);
      return;
    } else return;
    event.preventDefault();
  }

  // Some browsers click a button when Space is released, even if the press was handled.
  function keyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === " " && spaceHandled.current) event.preventDefault();
    spaceHandled.current = false;
  }

  return (
    <div className="field">
      <span id={labelId}>{label}</span>
      <input type="hidden" name={name} value={value} />
      <button
        ref={trigger}
        className="select-trigger"
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        aria-activedescendant={open ? optionId(active) : undefined}
        popoverTarget={listId}
        onKeyDown={keyDown}
        onKeyUp={keyUp}
      >
        <span>{value || placeholder}</span>
      </button>
      <div
        ref={list}
        id={listId}
        className="select-list"
        popover="auto"
        role="listbox"
        aria-labelledby={labelId}
        onBeforeToggle={beforeToggle}
        onToggle={toggled}
        // A press on the list must not take focus from the button, where the keys are handled.
        onMouseDown={(event) => event.preventDefault()}
      >
        {choices.map((choice, index) => (
          <div
            key={choice}
            id={optionId(index)}
            className="select-option"
            role="option"
            aria-selected={choice === value}
            data-active={index === active ? "" : undefined}
            onClick={() => choose(index)}
            onPointerMove={() => setActive(index)}
          >
            <span>{choice || placeholder}</span>
            {choice === value && (
              <svg viewBox="0 0 14 14" aria-hidden="true">
                <path d="m2.5 7.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
