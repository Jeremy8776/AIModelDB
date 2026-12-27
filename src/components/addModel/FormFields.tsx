/** The form controls that "Add model" repeats: a card, a labelled text box and a tick box. */
import React, { ReactNode, useId } from 'react';

export const FIELD_CLASS = 'w-full rounded-lg border border-border bg-bg-input text-text px-2 py-1.5 text-sm';

export function FormCard({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="rounded-xl border p-4 border-border bg-bg-card">
            <h4 className="mb-3 font-medium">{title}</h4>
            {children}
        </div>
    );
}

interface FieldProps {
    label: string;
    required?: boolean;
    className?: string;
    /** Gets the id that ties the label to the control. */
    children: (id: string) => ReactNode;
}

export function Field({ label, required, className, children }: FieldProps) {
    const id = useId();
    return (
        <div className={className}>
            <label htmlFor={id} className="block text-xs mb-1">
                {label} {required && <span className="text-rose-500">*</span>}
            </label>
            {children(id)}
        </div>
    );
}

type TextFieldProps = Omit<FieldProps, 'children'>
    & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'className' | 'id'>
    & { onChange: (value: string) => void };

export function TextField({ label, required, className, onChange, ...input }: TextFieldProps) {
    return (
        <Field label={label} required={required} className={className}>
            {id => <input {...input} id={id} required={required} onChange={e => onChange(e.target.value)} className={FIELD_CLASS} />}
        </Field>
    );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <label className="flex items-center text-xs">
            <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mr-2 accent-accent" />
            {label}
        </label>
    );
}
