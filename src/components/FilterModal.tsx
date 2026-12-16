import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, ScrollView } from 'react-native';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import FilterIcon from '../assets/icons/filter-black-icon.svg';
import CloseIcon from '../assets/icons/close-icon.svg';
import { useMetadata } from '../context/MetadataContext';

const FILTER_SECTIONS = [
  { key: 'specialties', label: 'Specialties' },
  { key: 'availability', label: 'Availability' },
  { key: 'type', label: 'Type of Practices' },
];

const EMPTY = { specialties: [], availability: [], type: [] } as Record<string, string[]>;

/** value = what is stored / sent (names for specialties & type, backend keys for availability). */
type Option = { value: string; label: string; description?: string };
type OptionGroup = { key: string; label?: string; options: Option[] };

const GROUP_HINT = 'Pick from different groups to narrow down, e.g. Tomorrow + Evening.';

type Props = {
  applied: Record<string, string[]>;
  onApply: (opts: Record<string, string[]>) => void;
  /** Only render chips (no filter button). Use alongside a separate FilterModal with triggerOnly */
  chipsOnly?: boolean;
  /** Only render the filter button (no chips). Modal still works. */
  triggerOnly?: boolean;
};

export default function FilterModal({ applied, onApply, chipsOnly, triggerOnly }: Props) {
  const [visible, setVisible] = useState(false);
  const [activeSection, setActiveSection] = useState('specialties');
  const [selected, setSelected] = useState<Record<string, string[]>>(EMPTY);
  const { specialties, medicalSystems, filterMetadata } = useMetadata();

  const availabilityOptions: Option[] = filterMetadata.availability.map(o => ({
    value: o.key,
    label: o.label,
    description: o.description,
  }));
  // Availability only exists when the backend sends options (GET /metadata/filters).
  // The old backend ignores `availability`, so the section is hidden there.
  const sections = FILTER_SECTIONS.filter(sec => sec.key !== 'availability' || availabilityOptions.length > 0);

  const options: Record<string, Option[]> = {
    specialties: specialties.map(sp => ({ value: sp.name, label: sp.name })),
    availability: availabilityOptions,
    type: medicalSystems.map(ms => ({ value: ms.name, label: ms.name })),
  };

  /** Availability options grouped by availabilityGroups, in the backend's order. */
  const groupsFor = (section: string): OptionGroup[] => {
    if (section !== 'availability') return [{ key: 'all', options: options[section] }];
    const groups: OptionGroup[] = filterMetadata.availabilityGroups.map(g => ({
      key: g.key,
      label: g.label,
      options: filterMetadata.availability
        .filter(o => o.group === g.key)
        .map(o => ({ value: o.key, label: o.label, description: o.description })),
    }));
    const known = new Set(filterMetadata.availabilityGroups.map(g => g.key));
    const ungrouped = filterMetadata.availability
      .filter(o => !o.group || !known.has(o.group))
      .map(o => ({ value: o.key, label: o.label, description: o.description }));
    if (ungrouped.length) groups.push({ key: '_other', options: ungrouped });
    return groups.filter(g => g.options.length > 0);
  };

  /** Chip text: the label, not the backend key. */
  const labelFor = (section: string, value: string) =>
    options[section]?.find(o => o.value === value)?.label ?? value;

  const sel = (key: string) => selected[key] ?? [];

  const open = () => {
    setSelected({ ...EMPTY, ...applied });
    if (!sections.some(sec => sec.key === activeSection)) setActiveSection('specialties');
    setVisible(true);
  };
  const close = () => setVisible(false);
  const apply = () => { onApply(selected); close(); };
  const clear = () => setSelected({ ...EMPTY });

  const removeApplied = (section: string, opt: string) => {
    onApply({ ...applied, [section]: (applied[section] ?? []).filter(o => o !== opt) });
  };

  const toggle = (opt: string) =>
    setSelected(prev => {
      const cur = prev[activeSection] ?? [];
      return {
        ...prev,
        [activeSection]: cur.includes(opt) ? cur.filter(o => o !== opt) : [...cur, opt],
      };
    });

  const allApplied = Object.entries(applied).flatMap(([section, opts]) =>
    (opts ?? []).map(opt => ({ section, opt, label: labelFor(section, opt) })),
  );

  const activeGroups = groupsFor(activeSection);
  const showGroupHeaders = activeSection === 'availability' && activeGroups.length > 1;

  const modal = (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.overlay} onPress={close}>
        <Pressable style={styles.sheet} onPress={e => e.stopPropagation()}>
          <View style={styles.header}>
            <Text allowFontScaling={false} style={styles.title}>Filter</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={close} activeOpacity={0.7}>
              <CloseIcon width={SIZE(20)} height={SIZE(20)} />
            </TouchableOpacity>
          </View>
          <View style={styles.divider} />
          <View style={styles.body}>
            <View style={styles.left}>
              {sections.map(sec => (
                <TouchableOpacity
                  key={sec.key}
                  style={[styles.tab, activeSection === sec.key && styles.tabActive]}
                  activeOpacity={0.7}
                  onPress={() => setActiveSection(sec.key)}
                >
                  <Text allowFontScaling={false} style={[styles.tabText, activeSection === sec.key && styles.tabTextActive]}>
                    {sec.label}
                  </Text>
                  {sel(sec.key).length > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{sel(sec.key).length}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.verticalDivider} />
            <ScrollView style={styles.right} showsVerticalScrollIndicator={false}>
              {showGroupHeaders ? (
                <Text allowFontScaling={false} style={styles.groupHint}>{GROUP_HINT}</Text>
              ) : null}
              {activeGroups.map(group => (
                <View key={group.key}>
                  {showGroupHeaders && group.label ? (
                    <Text allowFontScaling={false} style={styles.groupHeader}>{group.label}</Text>
                  ) : null}
                  {group.options.map((opt, i) => {
                    const isSelected = sel(activeSection).includes(opt.value);
                    return (
                      <React.Fragment key={opt.value}>
                        <TouchableOpacity style={styles.option} activeOpacity={0.7} onPress={() => toggle(opt.value)}>
                          <View style={styles.optionTextWrap}>
                            <Text allowFontScaling={false} style={[styles.optionText, isSelected && styles.optionTextActive]}>{opt.label}</Text>
                            {opt.description ? (
                              <Text allowFontScaling={false} style={styles.optionDescription}>{opt.description}</Text>
                            ) : null}
                          </View>
                          <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
                            {isSelected && <Text style={styles.checkmark}>✓</Text>}
                          </View>
                        </TouchableOpacity>
                        {i < group.options.length - 1 && <View style={styles.divider} />}
                      </React.Fragment>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </View>
          <View style={styles.divider} />
          <View style={styles.footer}>
            <TouchableOpacity style={styles.clearBtn} activeOpacity={0.7} onPress={clear}>
              <Text allowFontScaling={false} style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.applyBtn} activeOpacity={0.7} onPress={apply}>
              <Text allowFontScaling={false} style={styles.applyText}>Apply</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );

  if (triggerOnly) {
    return (
      <>
        <TouchableOpacity style={styles.filterBtn} activeOpacity={0.7} onPress={open}>
          <FilterIcon width={SIZE(12)} height={SIZE(12)} />
          <Text allowFontScaling={false} style={styles.filterText}>Filter</Text>
        </TouchableOpacity>
        {modal}
      </>
    );
  }

  if (chipsOnly) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {allApplied.map(({ section, opt, label }) => (
          <TouchableOpacity key={`${section}-${opt}`} style={styles.chip} activeOpacity={0.7} onPress={() => removeApplied(section, opt)}>
            <Text allowFontScaling={false} style={styles.chipText}>{label}</Text>
            <Text style={styles.chipClose}>✕</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    );
  }

  return (
    <>
      <View style={styles.row}>
        <TouchableOpacity style={styles.filterBtn} activeOpacity={0.7} onPress={open}>
          <FilterIcon width={SIZE(12)} height={SIZE(12)} />
          <Text allowFontScaling={false} style={styles.filterText}>Filter</Text>
        </TouchableOpacity>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {allApplied.map(({ section, opt, label }) => (
            <TouchableOpacity key={`${section}-${opt}`} style={styles.chip} activeOpacity={0.7} onPress={() => removeApplied(section, opt)}>
              <Text allowFontScaling={false} style={styles.chipText}>{label}</Text>
              <Text style={styles.chipClose}>✕</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {modal}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8)
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    backgroundColor: colors.filterBg,
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(8),
    borderRadius: 46,
  },
  filterText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(12),
    color: colors.dark
  },
  chipsRow: {
    flexDirection: 'row',
    gap: SIZE(8),
    alignItems: 'center'
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    backgroundColor: colors.primaryLight,
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(6),
    borderRadius: SIZE(46),
  },
  chipText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(12),
    color: colors.primary
  },
  chipClose: {
    fontSize: SIZE(10),
    color: colors.primary
  },
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center'
  },
  sheet: {
    width: '95%',
    height: '90%',
    backgroundColor: colors.white,
    borderRadius: SIZE(20),
    padding: SIZE(20)
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SIZE(16)
  },
  title: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(18),
    color: colors.textPrimary
  },
  closeBtn: {
    padding: SIZE(6),
    borderRadius: SIZE(16),
    backgroundColor: colors.modalCloseBg,
    alignItems: 'center',
    justifyContent: 'center'
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginHorizontal: -SIZE(20)
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    marginHorizontal: -SIZE(20)
  },
  left: {
    width: '40%'
  },
  verticalDivider: {
    width: 1,
    backgroundColor: colors.border
  },
  right: {
    flex: 1,
    paddingHorizontal: SIZE(14),
    paddingTop: SIZE(4)
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SIZE(14),
    paddingHorizontal: SIZE(14)
  },
  tabActive: {
    backgroundColor: colors.filterTabActiveBg,
    borderLeftWidth: SIZE(2),
    borderLeftColor: colors.primary
  },
  tabText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.subText,
    flex: 1
  },
  tabTextActive: {
    fontFamily: 'Manrope-SemiBold',
    color: colors.primary
  },
  badge: {
    backgroundColor: colors.primary,
    borderRadius: SIZE(10),
    minWidth: SIZE(18),
    height: SIZE(18),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SIZE(4)
  },
  badgeText: {
    color: colors.white,
    fontSize: SIZE(10),
    fontFamily: 'Manrope-SemiBold'
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SIZE(14)
  },
  optionTextWrap: {
    flex: 1,
    paddingRight: SIZE(8)
  },
  optionText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.subText,
  },
  optionDescription: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    marginTop: SIZE(2)
  },
  groupHint: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    paddingTop: SIZE(10)
  },
  groupHeader: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(12),
    color: colors.textPrimary,
    paddingTop: SIZE(14),
    paddingBottom: SIZE(2)
  },
  optionTextActive: {
    fontFamily: 'Manrope-SemiBold',
    color: colors.textPrimary
  },
  checkbox: {
    width: SIZE(18),
    height: SIZE(18),
    borderRadius: SIZE(4),
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  checkboxSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  checkmark: {
    color: colors.white,
    fontSize: SIZE(11),
    lineHeight: SIZE(13)
  },
  footer: {
    flexDirection: 'row',
    gap: SIZE(12),
    paddingTop: SIZE(14)
  },
  clearBtn: {
    width: '38%',
    paddingVertical: SIZE(12),
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center'
  },
  clearText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.textPrimary
  },
  applyBtn: {
    width: '58%',
    paddingVertical: SIZE(12),
    borderRadius: SIZE(10),
    backgroundColor: colors.primary,
    alignItems: 'center'
  },
  applyText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.white
  },
});
