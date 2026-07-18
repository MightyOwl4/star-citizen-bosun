/**
 * Ship-scanner base signatures (canonical vocabulary:
 * shared/vocab/scan-signatures.json — curated community data; the wiki
 * API's materials.signature is a commodity signal class, not this).
 */
import vocab from '../../../shared/vocab/scan-signatures.json';
import { baseMaterialName } from '@/lib/elementCodes';

const SIGNATURES: Record<string, number> = vocab.signatures;

export function scanSignatureFor(name: string): number | null {
  return SIGNATURES[baseMaterialName(name)] ?? null;
}

/**
 * Vocabulary first (authoritative for ship ores, where the synced
 * value is a shared 4700 class); fall back to the synced signature —
 * correct for gems/orphan ores, whose class values match Strata.
 */
export function resolveScanSignature(m: {
  name: string;
  signature: number | null;
}): number | null {
  return scanSignatureFor(m.name) ?? m.signature;
}
