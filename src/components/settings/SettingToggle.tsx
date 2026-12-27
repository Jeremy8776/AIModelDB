/** One on/off setting: title, explanation and the house checkbox. A click anywhere on the row switches it. */
import { ReactNode } from 'react';
import { RoundCheckbox } from '../RoundCheckbox';

interface SettingToggleProps {
  title: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function SettingToggle({ title, description, checked, onChange }: SettingToggleProps) {
  return (
    <div className="flex items-center justify-between gap-4 cursor-pointer" onClick={() => onChange(!checked)}>
      <div>
        <div className="font-medium">{title}</div>
        {description && <div className="text-sm text-text-secondary">{description}</div>}
      </div>
      <RoundCheckbox checked={checked} onChange={onChange} size="lg" ariaLabel={title} className="shrink-0" />
    </div>
  );
}
