/**
 * Finds the record in a list that an incoming model would merge into. It uses
 * the merge's own index (utils/modelMatch), so "already stored" means the same
 * here as in the merge.
 */
import { Model } from '../../types';
import { ModelMatchIndex } from '../../utils/modelMatch';

export type ModelMatcher = (model: Model) => Model | undefined;

/** `matchByName: false` keeps only the exact rules (id, repo, url). */
export function createModelMatcher(list: Model[], options: { matchByName?: boolean } = {}): ModelMatcher {
    if (list.length === 0) return () => undefined;
    const matchByName = options.matchByName ?? true;
    const index = new ModelMatchIndex(list);
    return model => {
        const position = index.find(list, model, matchByName);
        return position === -1 ? undefined : list[position];
    };
}
