import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { getspecialties, getMedicalSystems, getFilterMetadata } from '../services/api';
import type { Specialty, MedicalSystem, FilterMetadata } from '../services/api';

/**
 * Until /metadata/filters loads, or if it fails (old backend: 404), there are no
 * availability options: the old backend ignores `availability`, so the FilterModal
 * hides that section instead of offering options that do nothing.
 */
const EMPTY_FILTER_METADATA: FilterMetadata = { availability: [], availabilityGroups: [] };


export type SearchSuggestion = { label: string; type: 'specialty' | 'medicalSystem'; id: string };

interface MetadataContextType {
  specialties: Specialty[];
  medicalSystems: MedicalSystem[];
  randomSuggestions: SearchSuggestion[];
  filterMetadata: FilterMetadata;
}

const MetadataContext = createContext<MetadataContextType>({
  specialties: [],
  medicalSystems: [],
  randomSuggestions: [],
  filterMetadata: EMPTY_FILTER_METADATA,
});

export const MetadataProvider = ({ children }: { children: React.ReactNode }) => {
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [medicalSystems, setMedicalSystems] = useState<MedicalSystem[]>([]);
  const [randomSuggestions, setRandomSuggestions] = useState<SearchSuggestion[]>([]);
  const [filterMetadata, setFilterMetadata] = useState<FilterMetadata>(EMPTY_FILTER_METADATA);
  const picked = useRef(false);

  useEffect(() => {
    Promise.all([getspecialties(), getMedicalSystems()])
      .then(([specRes, sysRes]) => {
        setSpecialties(specRes.data);
        setMedicalSystems(sysRes.data);
        if (!picked.current && specRes.data.length && sysRes.data.length) {
          picked.current = true;
          const randSpec = specRes.data[Math.floor(Math.random() * specRes.data.length)];
          const randSys = sysRes.data[Math.floor(Math.random() * sysRes.data.length)];
          setRandomSuggestions([
            { label: randSpec.name, type: 'specialty', id: randSpec.id },
            { label: randSys.name, type: 'medicalSystem', id: randSys.id },
          ]);
        }
      })
      .catch(() => { });

    // Separate so a failure here doesn't block specialties / medical systems.
    getFilterMetadata()
      .then(res => {
        const data = res?.data;
        if (Array.isArray(data?.availability) && data.availability.length) {
          setFilterMetadata({
            availability: data.availability,
            availabilityGroups: Array.isArray(data.availabilityGroups) ? data.availabilityGroups : [],
          });
        }
      })
      .catch(() => { });
  }, []);

  return (
    <MetadataContext.Provider value={{ specialties, medicalSystems, randomSuggestions, filterMetadata }}>
      {children}
    </MetadataContext.Provider>
  );
};

export const useMetadata = () => useContext(MetadataContext);
