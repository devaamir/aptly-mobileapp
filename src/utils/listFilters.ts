import type { ListFilters } from '../services/api';
import type { MedicalSystem, Specialty } from '../types/api.types';

/**
 * Filter state as kept by FilterModal: section key → selected values.
 * specialties / type hold names; availability holds backend keys (from /metadata/filters).
 */
export type AppliedFilters = Record<string, string[]>;

export const EMPTY_FILTERS: AppliedFilters = {
  specialties: [],
  availability: [],
  type: [],
};

/**
 * Multi-value params plus their single-value equivalents.
 *
 * The production backend only knows `specialtyId` / `medicalSystemId` and silently
 * drops unknown params, so sending only `specialtyIds` would return an UNFILTERED list.
 * The new backend merges the single param into the list (deduped), so sending both
 * is safe on either backend.
 */
export function withLegacyIds(
  specialtyIds: string[],
  medicalSystemIds: string[],
): Pick<ListFilters, 'specialtyId' | 'specialtyIds' | 'medicalSystemId' | 'medicalSystemIds'> {
  return {
    ...(specialtyIds.length ? { specialtyId: specialtyIds[0], specialtyIds } : {}),
    ...(medicalSystemIds.length ? { medicalSystemId: medicalSystemIds[0], medicalSystemIds } : {}),
  };
}

/**
 * Turn the FilterModal selection (names) into /doctors & /clinics query params (ids).
 * Every selected value is sent; the backend matches any of them.
 */
export function toListFilters(
  applied: AppliedFilters,
  specialties: Specialty[],
  medicalSystems: MedicalSystem[],
): Pick<
  ListFilters,
  'specialtyId' | 'specialtyIds' | 'medicalSystemId' | 'medicalSystemIds' | 'availability'
> {
  const specialtyIds = specialties
    .filter(s => applied.specialties?.includes(s.name))
    .map(s => s.id);
  const medicalSystemIds = medicalSystems
    .filter(s => applied.type?.includes(s.name))
    .map(s => s.id);
  const availability = applied.availability ?? [];

  return {
    ...withLegacyIds(specialtyIds, medicalSystemIds),
    ...(availability.length ? { availability } : {}),
  };
}
