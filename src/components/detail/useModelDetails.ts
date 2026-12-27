/**
 * Loads the extended details (gallery images, full description, CivitAI link)
 * for the open model, on demand.
 *
 * Only CivitasBay and HuggingFace models have a details fetcher; for any other
 * source the hook stays at `null` and never reports loading. Details reset
 * whenever the model id, source or url changes, and a reply that arrives after
 * that change is dropped: it belongs to another model.
 */
import { useEffect, useState } from 'react';
import { Model } from '../../types';
import { fetchCivitasBayDetails, CivitasBayDetails } from '../../services/api/fetchers/image-platforms/civitas-bay-details';
import { fetchHuggingFaceDetails } from '../../services/api/fetchers/huggingface-details';
import { hasSource } from '../../utils/sourceHelpers';
import { isHostedBuild } from '../../utils/hosted';

export function useModelDetails(model: Model | null) {
  const [modelDetails, setModelDetails] = useState<CivitasBayDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  useEffect(() => {
    // Reset details when model changes
    setModelDetails(null);
    setLoadingDetails(false);
    if (!model) return;

    let current = true;

    const loadDetails = async () => {
      setLoadingDetails(true);
      try {
        if (hasSource(model, 'CivitasBay') && model.url) {
          const details = await fetchCivitasBayDetails(model.url);
          if (current) setModelDetails(details);
        } else if (hasSource(model, 'HuggingFace')) {
          const details = await fetchHuggingFaceDetails(model.id);
          // Adapt to shared interface
          if (current && details) {
            setModelDetails({
              images: details.images,
              fullDescription: details.description
            });
          }
        }
      } catch (err) {
        console.error('[DetailPanel] Failed to fetch details:', err);
      } finally {
        if (current) setLoadingDetails(false);
      }
    };

    // The hosted offline build shows only what the record already holds.
    if (!isHostedBuild() && (hasSource(model, 'CivitasBay') || hasSource(model, 'HuggingFace'))) {
      loadDetails();
    }
    return () => { current = false; };
  }, [model?.id, model?.source, model?.url]);

  return { modelDetails, loadingDetails };
}
