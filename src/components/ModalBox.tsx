import React, { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

// Open boxes, topmost last: only that one answers the keyboard.
const openBoxes: HTMLElement[] = [];

interface ModalBoxProps extends React.HTMLAttributes<HTMLDivElement> {
  onClose: () => void;
}

/**
 * The box of a modal dialog, with its keyboard behaviour: focus moves in and
 * stays in, Escape closes it, and closing gives focus back.
 */
const ModalBox: React.FC<ModalBoxProps> = ({ onClose, className = "", children, ...rest }) => {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Read before the box appears: a field in it may take focus by itself.
  const opener = useRef(document.activeElement as HTMLElement | null);

  useEffect(() => {
    const el = box.current!;
    const from = opener.current;
    openBoxes.push(el);
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (openBoxes[openBoxes.length - 1] !== el) return;
      if (e.key === "Escape") {
        e.stopPropagation(); // a menu underneath stays open
        close.current();
      } else if (e.key === "Tab") {
        // Not what a closed tab inside the box hides: it can't take focus.
        const all = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((c) => !c.closest(".hidden"));
        const at = all.indexOf(document.activeElement as HTMLElement);
        if (!all.length) e.preventDefault();
        else if (e.shiftKey ? at <= 0 : at === all.length - 1 || !el.contains(document.activeElement)) {
          e.preventDefault();
          all[e.shiftKey ? all.length - 1 : 0].focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      openBoxes.splice(openBoxes.indexOf(el), 1);
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div role="dialog" aria-modal="true" {...rest} ref={box} tabIndex={-1} className={`outline-none ${className}`}>
      {children}
    </div>
  );
};

export default ModalBox;
