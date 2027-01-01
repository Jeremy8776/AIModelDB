/**
 * "Scroll to top", shared by the three tables. Put it last in the table: it then stays at the
 * bottom of the window and in the middle of the table, whatever stands beside the table.
 */
import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const SHOW_FROM = 500;

/** @param aboveBar While the selection bar is at the same place (FloatingToolbar). */
export function ScrollToTop({ aboveBar }: { aboveBar: boolean }) {
    const { t } = useTranslation();
    const [isShown, setIsShown] = useState(false);

    useEffect(() => {
        const root = document.getElementById('root');
        if (!root) return;
        const update = () => setIsShown(root.scrollTop > SHOW_FROM);
        update();
        root.addEventListener('scroll', update, { passive: true });
        return () => root.removeEventListener('scroll', update);
    }, []);

    if (!isShown) return null;
    const label = t('table.scrollToTop', { defaultValue: 'Scroll to top' });
    return (
        <div className={`pointer-events-none sticky z-30 flex h-0 justify-center ${aboveBar ? 'bottom-36' : 'bottom-20'}`}>
            <button
                type="button"
                onClick={() => document.getElementById('root')?.scrollTo({ top: 0, behavior: 'smooth' })}
                className="pointer-events-auto h-11 rounded-full border border-border bg-accent p-3 text-white shadow-lg hover:opacity-90"
                title={label}
                aria-label={label}
            >
                <ArrowUp size={20} />
            </button>
        </div>
    );
}
