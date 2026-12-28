/**
 * Loads the extended details (gallery images, full description, CivitAI link)
 * for the open model, on demand.
 *
 * Only CivitasBay and HuggingFace models have a details fetcher; for any other
 * source, or a HuggingFace model without a known repository, the hook stays at
 * `null`, sends nothing and never reports loading. Details reset
 * whenever the model id, source, url or Hugging Face repository changes, and a reply that arrives after
 * that change is dropped: it belongs to another model.
 */
import { useEffect, useState } from 'react';
import { Model } from '../../types';
import { fetchCivitasBayDetails, CivitasBayDetails } from '../../services/api/fetchers/image-platforms/civitas-bay-details';
import { fetchHuggingFaceDetails } from '../../services/api/fetchers/huggingface-details';
import { hasSource } from '../../utils/sourceHelpers';
import { huggingFaceRepoId } from '../../utils/sourceLinks';
import { isHostedBuild } from '../../utils/hosted';

export function useModelDetails(model: Model | null) {
  const [modelDetails, setModelDetails] = useState<CivitasBayDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const hubId = model && hasSource(model, 'HuggingFace') ? huggingFaceRepoId(model) : null;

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
        } else if (hubId) {
          const details = await fetchHuggingFaceDetails(hubId);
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
    if (!isHostedBuild() && (hasSource(model, 'CivitasBay') || hubId)) {
      loadDetails();
    }
    return () => { current = false; };
  }, [model?.id, model?.source, model?.url, hubId]);

  return { modelDetails, loadingDetails };
}
