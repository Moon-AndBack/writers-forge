/**
 * 机翻占位 · 待校
 * 设定档案命名空间（`dossier`）英文译文由机器翻译生成，尚未人工校对；如见生硬 / 歧义，以 zh-CN 为准。
 * key 须与 zh-CN 的 dossier.ts 全等：由本文件 `satisfies ZhCNResources['dossier']` 与 en/index.ts 的聚合 `satisfies` 双重约束，缺 key / 多 key 会在 typecheck 报错。
 */
import type { ZhCNResources } from '../zh-CN'

const dossier = {
  gridAria: '{{module}} cards',
  unnamed: 'Untitled',
  subTypeUncategorized: 'Uncategorized',
  subTypeRequired: 'Please select a category',
  emptyTitle: 'No {{module}} yet',
  emptyDesc: 'Click the plus at the top-left of the title bar to create the first one',
  filter: {
    all: 'All',
    allSubtypes: 'All categories',
    subtypeAria: 'Filter by category',
    searchPlaceholder: 'Search name or alias',
    searchAria: 'Search entity names or aliases',
    search: 'Search',
    emptyTitle: 'No matching results',
    emptyDesc: 'Try a different keyword or subtype',
    matchCount: '{{count}} matches',
    noMatch: 'No matches',
    applyOnSwitch: 'Takes effect after switching to “{{module}}”'
  },
  createAction: 'New {{module}}',
  createDialog: {
    title: 'New {{module}}',
    nameLabel: 'Name',
    namePlaceholder: 'Enter a name',
    subTypeLabel: 'Subtype',
    subTypePlaceholder: 'Select or add a subtype',
    addSubType: 'Add category',
    addSubTypePlaceholder: 'Enter a new category name',
    deleteSubType: 'Delete category',
    deleteSubTypeTitle: 'Delete category',
    deleteSubTypeMessage:
      'Delete the custom category “{{name}}”? It cannot be deleted while entries still belong to it.',
    deleteSubTypeDisabled: 'Preset categories cannot be deleted',
    deleteSubTypeInUse: 'This category still has {{count}} entries and cannot be deleted',
    deleteSubTypeFailed: 'Failed to delete the category. Please try again.',
    deleteSubTypeLockedEditHint:
      'The entry being edited belongs to this category. Move it to another category first.'
  },
  cardEmptyDesc: 'No summary',
  firstAppearance: 'First appearance',
  lastAppearance: 'Last appearance',
  firstAppearanceNone: 'Not yet appeared',
  lastAppearanceNone: 'Not yet appeared',
  editAction: 'Edit',
  relationsAction: 'Relations',
  editDialog: {
    title: 'Edit {{module}}',
    nameLabel: 'Name',
    namePlaceholder: 'Enter a name',
    subTypeLabel: 'Category',
    aliasesLabel: 'Aliases',
    aliasesPlaceholder: 'Enter an alias',
    addAlias: 'Add alias'
  },
  characterProfile: {
    genderLabel: 'Gender',
    genderUnset: 'Not set',
    genderMale: 'Male',
    genderFemale: 'Female',
    genderCustom: 'Custom',
    genderCustomLabel: 'Custom gender',
    genderCustomPlaceholder: 'Enter gender'
  },
  relationsDialog: {
    title: 'Relations'
  },
  orgChart: {
    viewLabel: 'View',
    viewCards: 'Cards',
    viewTree: 'Chart',
    canvasLabel: 'Faction organization chart',
    zoomLabel: 'Canvas zoom',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Fit to canvas',
    zoomPercent: '{{percent}}%',
    memberCount: '{{count}} members',
    collapse: 'Collapse {{count}} children',
    expand: 'Expand {{count}} children',
    reversed: 'Relation direction is reversed',
    emptyTitle: 'No hierarchy to show yet',
    emptyDesc:
      'Add superior / subordinate relations to factions and the organization chart will be built automatically',
    unlinkedTitle: 'Unlinked factions',
    unlinkedHint: 'Factions with no hierarchy, belonging or peer relations; click to view details',
    legendPeer: 'Peer · dashed',
    edgeSuperior: 'Superior',
    edgeSubordinate: 'Subordinate',
    edgeBelonging: 'Belongs to',
    edgePeer: 'Peer',
    orphans: 'Not in the hierarchy',
    orphanHint: 'Factions with no superior and no subordinates',
    conflicts: {
      title: 'Data issues ({{count}})',
      hint: 'The following faction hierarchy relations conflict and were resolved in a renderable direction. They do not block the chart; fix them in Relations.',
      direction: 'Direction conflict',
      cycle: 'Cycle',
      line: '{{kind}}: {{names}}',
      multiParentLine: 'Multiple parents: {{child}} (extra parents {{parents}})',
      refs: 'Relation #{{ids}}'
    }
  },
  characterGraph: {
    viewLabel: 'Character view',
    viewCards: 'Cards',
    viewGraph: 'Graph',
    canvasLabel: 'Character relationship graph',
    zoomLabel: 'Canvas zoom',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Fit to canvas',
    zoomPercent: '{{percent}}%',
    hint: 'Drag nodes to rearrange; scroll or use the controls at the bottom-right to zoom. Arrows mark directed relations (including siblings with known seniority); lines without arrows mark symmetric ones. When seniority is unknown, siblings read brother / sister from the source and get no arrow.',
    counts: '{{characters}} characters · {{relations}} relations',
    relationCount: '{{count}} relations',
    typeLabel: 'Characters',
    unlinkedTitle: 'Unlinked characters',
    unlinkedHint: 'Characters without relationships; click to view details',
    resetLayout: 'Reset layout',
    emptyNoRelationsTitle: 'No relationships yet',
    emptyNoRelationsDesc:
      'Switch back to Cards view and add relations from a character card’s Relations dialog. The graph will build automatically.',
    duplicateWarning:
      '{{count}} character pairs have multiple relations; the graph shows only one per pair',
    legend: {
      arrow: 'Arrow = directed (including siblings with known seniority)',
      line: 'Line without arrow = symmetric (also siblings with unknown seniority)',
      groups: 'Relation group counts'
    },
    group: {
      kin: 'Kin',
      mentorship: 'Mentorship',
      rank: 'Rank',
      friendly: 'Friendly',
      hostile: 'Hostile',
      other: 'Other'
    }
  },
  dialog: {
    unsavedSwitch: {
      title: 'Unsaved changes',
      message:
        'This entry has unsaved changes. Choose “Save” to persist them first, or “Discard” to continue without them.',
      discard: 'Discard'
    }
  },
  detail: {
    emptyTitle: 'No {{module}} selected',
    emptyDesc: 'Pick a card on the left to view its details',
    emptyValue: 'None',
    noSubtypeFields: 'No subtype-specific fields to fill in',
    nameLabel: 'Name',
    namePlaceholder: 'Enter a name',
    subTypeLabel: 'Subtype',
    subTypePlaceholder: 'Select or add a subtype',
    characterAge: {
      timeline: 'Timeline',
      birthYearLabel: 'Birth year',
      birthYearPlaceholder: 'e.g. 111 or -20',
      birthYear: 'Birth year: {{year}}',
      unsetHint:
        'Each timeline stores its own birth year. Enter a birth year, then click Save at the bottom.',
      incompleteHint:
        'Birth year is empty or invalid: these inputs are not applied yet; an existing birth year for this timeline is kept until valid.',
      birthYearInvalid: 'Birth year must be an integer',
      clearAnchor: 'Clear this timeline birth year'
    },
    aliasesLabel: 'Aliases',
    aliasesPlaceholder: 'Enter an alias',
    addAlias: 'Add alias',
    bodyPlaceholder: 'Write the full entry…',
    tagsLabel: 'Tags',
    tagsPlaceholder: 'Press Enter or comma to add a tag',
    relationsEmpty: 'No relations yet',
    addRelation: 'Add relation',
    relation: {
      moduleLabel: 'Module',
      modulePlaceholder: 'Select a module',
      categoryLabel: 'Category',
      categoryPlaceholder: 'Select a category',
      categoryAll: 'All',
      targetLabel: 'Entry',
      targetSearchPlaceholder: 'Type a name or alias to search entries',
      alreadyRelated: 'Already linked',
      typeLabel: 'Relation type',
      typePlaceholder: 'Select a relation type',
      typeName: {
        superior: 'Superior',
        subordinate: 'Subordinate',
        peer: 'Peer',
        belongs_to: 'Belongs to',
        parent_of: 'Parent',
        child_of: 'Child',
        mentor_of: 'Mentor',
        apprentice_of: 'Apprentice',
        leader_of: 'Leader',
        reports_to: 'Subordinate',
        sibling_of: 'Sibling',
        spouse_of: 'Spouse',
        friend_of: 'Friend',
        ally_of: 'Ally',
        fellow_disciple_of: 'Fellow disciple',
        enemy_of: 'Enemy',
        rival_of: 'Rival',
        lover_of: 'Lover'
      },
      peerLabel: {
        out: {
          superior: 'Subordinate',
          subordinate: 'Superior',
          parent_of: 'Child',
          child_of: 'Parent',
          mentor_of: 'Apprentice',
          apprentice_of: 'Mentor',
          leader_of: 'Subordinate',
          reports_to: 'Leader',
          sibling_of: 'Sibling',
          spouse_of: 'Spouse',
          friend_of: 'Friend',
          ally_of: 'Ally',
          fellow_disciple_of: 'Fellow disciple',
          enemy_of: 'Enemy',
          rival_of: 'Rival',
          lover_of: 'Lover'
        },
        in: {
          superior: 'Superior',
          subordinate: 'Subordinate',
          parent_of: 'Parent',
          child_of: 'Child',
          mentor_of: 'Mentor',
          apprentice_of: 'Apprentice',
          leader_of: 'Leader',
          reports_to: 'Subordinate'
        }
      },
      kin: {
        father: 'Father',
        mother: 'Mother',
        son: 'Son',
        daughter: 'Daughter',
        elderBrother: 'Older brother',
        youngerBrother: 'Younger brother',
        elderSister: 'Older sister',
        youngerSister: 'Younger sister',
        brother: 'Brother',
        sister: 'Sister',
        sibling: 'Sibling',
        edgeDirected: '{{from}} → {{to}}',
        edgeSymmetric: '{{elder}} ↔ {{younger}}'
      },
      hierarchyHint:
        'Choosing “Superior” means this entry is the other entry’s superior (the other card shows “Superior <this entry>”, this card shows “Subordinate <other entry>”).',
      reverseHint: 'Saved as: item belongs to character',
      custom: 'Custom relation',
      noteLabel: 'Remark',
      notePlaceholder: 'Remark (optional)',
      edit: 'Edit relation',
      collapse: 'Collapse editor',
      incomingTitle: 'Referenced by',
      incomingEmpty: 'No incoming relations',
      incomingHint:
        'These relations are created by the other entry: you can change the type or remark, or remove them; the linked entry is read-only.',
      incomingTypeHint:
        'The type is recorded as “other → this entry”: “Superior” means the other entry is this entry’s superior (shown as “Superior <other>”); character relations read the same way (e.g. “Parent <other>” or “Child <other>”); “Belongs to” means the other entry belongs to this entry (the chip shows just the other entry’s name, with no prefix).',
      removeMessage: 'Remove the relation with “{{name}}”? This cannot be undone.',
      removePill: 'Remove the relation with “{{name}}”'
    },
    removeRelation: 'Remove relation',
    delete: 'Delete',
    deleteTitle: 'Delete {{module}}',
    deleteMessage:
      'Delete “{{name}}”? Its aliases, tags and relations will be removed as well. This cannot be undone.',
    worldviewFields: {
      epoch: 'Epoch Name',
      scale: 'Scale',
      population: 'Population',
      climate: 'Climate',
      area: 'Area',
      terrain: 'Terrain',
      language: 'Language',
      customs: 'Customs',
      religion: 'Religion',
      lifespan: 'Lifespan',
      body_size: 'Body Size',
      reproduction: 'Reproduction',
      habits: 'Habits',
      currency: 'Currency',
      tax_rate: 'Tax Rate',
      trade_routes: 'Trade Routes',
      resources: 'Resources'
    },
    itemFields: {
      attack: 'Attack',
      durability: 'Durability',
      weight: 'Weight',
      material: 'Material',
      tier: 'Tier',
      practice: 'Cultivation Method',
      cost: 'Cost',
      requirement: 'Cultivation Requirement',
      effect: 'Effect',
      side_effect: 'Side Effect',
      difficulty: 'Crafting Difficulty',
      shelf_life: 'Shelf Life',
      talent_type: 'Talent Type',
      awaken_condition: 'Awakening Condition',
      growth: 'Growth',
      limitation: 'Limitation',
      buff: 'Buff',
      slot: 'Slot',
      set_bonus: 'Set Bonus',
      usage: 'Usage',
      origin: 'Origin',
      reserve: 'Reserve'
    },
    factionFields: {
      gate: 'Mountain Gate',
      disciples: 'Disciples',
      heritage: 'Technique Heritage',
      precepts: 'Precepts',
      generation: 'Generation',
      family_rules: 'Family Rules',
      bloodline: 'Bloodline',
      ancestral_teaching: 'Ancestral Teachings',
      territory: 'Territory',
      law: 'Laws',
      army: 'Army',
      capital: 'Capital',
      business: 'Business Scope',
      funds: 'Funds',
      branches: 'Branches',
      reputation: 'Reputation',
      form: 'Organization Form',
      members: 'Members',
      goal: 'Goal',
      freedom: 'Freedom'
    },
    customFields: {
      title: 'Custom fields',
      empty: 'No custom fields yet — use the button below to add one',
      hint: 'Up to 64 entries; key ≤64 chars, value ≤2000 chars; use “Save” at the bottom of the right pane',
      key: 'Field name',
      keyPlaceholder: 'e.g. tier',
      value: 'Field value',
      valuePlaceholder: 'e.g. superior',
      add: 'Add field',
      remove: 'Remove field'
    }
  }
} satisfies ZhCNResources['dossier']

export default dossier
