/**
 * The AI server addresses the user has approved.
 *
 * The list belongs to the main process. This hook asks for an approval, asks for a removal and
 * shows the answer; it never stores a list. `approve` opens a system dialog, so call it only
 * after a deliberate click, never while typing or on load. The web build has no such list:
 * there `supported` is false and nothing needs approval.
 */
import { useCallback, useEffect, useState } from 'react';
import { needsApproval } from './addresses';

export type CustomOrigins = ReturnType<typeof useCustomOrigins>;

export interface ApprovalAnswer {
  approved: boolean;
  /** Why it could not be asked or saved. Not set when the user chose Deny. */
  error?: string;
}

export function useCustomOrigins() {
  const supported = !!window.electronAPI?.approveCustomOrigin;
  // null: not known yet
  const [origins, setOrigins] = useState<string[] | null>(null);

  const reload = useCallback(async () => {
    try {
      setOrigins(await window.electronAPI?.listCustomOrigins?.() ?? null);
    } catch (error) {
      console.error('Could not read the approved addresses:', error);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const approve = useCallback(async (address: string): Promise<ApprovalAnswer> => {
    if (!window.electronAPI?.approveCustomOrigin) return { approved: true };
    try {
      const { approved, error } = await window.electronAPI.approveCustomOrigin(address);
      await reload();
      return { approved, error };
    } catch (error) {
      return { approved: false, error: error instanceof Error ? error.message : String(error) };
    }
  }, [reload]);

  const remove = useCallback(async (origin: string) => {
    try {
      const left = await window.electronAPI?.removeCustomOrigin?.(origin);
      if (left) setOrigins(left);
    } catch (error) {
      console.error('Could not remove the approved address:', error);
      await reload();
    }
  }, [reload]);

  const isBlocked = (address: string) => supported && origins !== null && needsApproval(address, origins);

  return { supported, origins: origins ?? [], isBlocked, approve, remove };
}
