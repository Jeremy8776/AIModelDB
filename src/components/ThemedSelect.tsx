/**
 * The app's dropdown, used in place of a native <select>.
 *
 * Accessibility: a select-only combobox. The focus stays on the button and
 * `aria-activedescendant` names the highlighted option, so nothing inside the
 * menu takes the focus. Escape closes only the menu: the key is marked as used,
 * and a dialog around it stays open (see useDialog).
 */
import React from "react";
import { useTranslation } from "react-i18next";

type BasicOption = string | { value: string; label?: string };

interface ThemedSelectProps {
  value: string;
  onChange: (v: string) => void;
  options: readonly BasicOption[];
  placeholder?: string;
  disabled?: boolean;
  buttonClassName?: string;
  menuClassName?: string;
  ariaLabel?: string;
}

export function ThemedSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  buttonClassName,
  menuClassName,
  ariaLabel
}: ThemedSelectProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const menuId = React.useId();
  const optionId = (index: number) => `${menuId}-${index}`;

  const normalized = React.useMemo(() => {
    return options.map(opt =>
      typeof opt === 'string' ? { value: opt, label: opt } : { value: opt.value, label: opt.label || opt.value }
    );
  }, [options]);

  const selectedIndex = normalized.findIndex(o => o.value === value);
  const selected = normalized[selectedIndex];

  // Close when clicking outside
  React.useEffect(() => {
    if (!isOpen) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [isOpen]);

  React.useEffect(() => {
    if (isOpen) document.getElementById(`${menuId}-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, activeIndex, menuId]);

  const open = () => {
    setActiveIndex(Math.max(0, selectedIndex));
    setIsOpen(true);
  };

  const choose = (index: number) => {
    const option = normalized[index];
    setIsOpen(false);
    if (option) onChange(option.value);
  };

  /** What a key does while the menu is open, or undefined when it does nothing here. */
  const menuAction = (key: string): (() => void) | undefined => {
    const last = normalized.length - 1;
    switch (key) {
      case 'Escape': return () => setIsOpen(false);
      case 'Enter':
      case ' ': return () => choose(activeIndex);
      case 'ArrowDown': return () => setActiveIndex(i => Math.min(last, i + 1));
      case 'ArrowUp': return () => setActiveIndex(i => Math.max(0, i - 1));
      case 'Home': return () => setActiveIndex(0);
      case 'End': return () => setActiveIndex(last);
    }
    if (key.length !== 1) return undefined;
    // A letter jumps to the next option that starts with it, like a native select.
    const order = [...normalized.keys()].map(i => (activeIndex + 1 + i) % normalized.length);
    const match = order.find(i => normalized[i].label.toLowerCase().startsWith(key.toLowerCase()));
    return () => { if (match !== undefined) setActiveIndex(match); };
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isOpen) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; // Enter and Space click the button
      e.preventDefault();
      open();
      return;
    }
    const action = menuAction(e.key);
    if (!action) return;
    e.preventDefault();
    action();
  };

  return (
    <div
      className="relative themed-select"
      ref={rootRef}
      // Tab moves on to another control. A click on nothing focusable is handled above.
      onBlur={e => { if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget as Node)) setIsOpen(false); }}
    >
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-activedescendant={isOpen ? optionId(activeIndex) : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`themed-select-button w-full rounded-xl border px-3 py-2 text-sm flex items-center justify-between focus:outline-none focus:ring-2 ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${buttonClassName || ''}`}
        onClick={() => (isOpen ? setIsOpen(false) : open())}
        onKeyDown={handleKeyDown}
      >
        <span className="themed-select-text">
          {selected?.label || placeholder || t('common.select', { defaultValue: 'Select' })}
        </span>
        <svg aria-hidden="true" className="themed-select-icon w-4 h-4 opacity-70" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 10.939l3.71-3.71a.75.75 0 111.06 1.061l-4.24 4.24a.75.75 0 01-1.06 0L5.25 8.29a.75.75 0 01-.02-1.08z" clipRule="evenodd" /></svg>
      </button>
      {isOpen && (
        // z-[35]: above the entity tabs (z-30), which come later in the page and would paint
        // over an equal layer, and below the sticky toolbar (z-40).
        <div
          id={menuId}
          role="listbox"
          aria-label={ariaLabel}
          className={`themed-select-menu absolute start-0 end-0 mt-1 max-h-64 overflow-auto rounded-xl border shadow-lg z-[35] ${menuClassName || ''}`}
        >
          {normalized.map((opt, index) => (
            <div
              key={opt.value}
              id={optionId(index)}
              role="option"
              aria-selected={index === selectedIndex}
              className={`themed-select-item w-full cursor-pointer text-start px-3 py-2 text-sm ${index === selectedIndex ? 'themed-select-item-selected' : ''} ${index === activeIndex ? 'themed-select-item-active' : ''}`}
              onMouseDown={e => e.preventDefault()} // keep the focus on the button
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(index)}
            >
              {opt.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
