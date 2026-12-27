/**
 * The model shown in the detail panel, read from the live list.
 *
 * `uiState.open` is a copy from the moment the row was clicked, so it only says
 * which model is open. A model that left the list (deleted, merged, restored
 * snapshot) closes the panel.
 */
import { useEffect, useMemo } from 'react';
import type { Model } from '../../types';
import type { UIState } from '../../hooks/useUIState';

type OpenState = Pick<UIState, 'open' | 'setOpen' | 'setTriggerElement'>;

export function useOpenModel(models: Model[], { open, setOpen, setTriggerElement }: OpenState): Model | null {
    const openId = open?.id;
    const live = useMemo(
        () => (openId === undefined ? null : models.find(model => model.id === openId) ?? null),
        [models, openId],
    );

    useEffect(() => {
        if (openId === undefined || live) return;
        setOpen(null);
        setTriggerElement(null);
    }, [openId, live, setOpen, setTriggerElement]);

    return live;
}
