/**
 * 机翻占位 · 待校
 * 境界体系命名空间（`powerSystem`）英文译文由机器翻译生成，尚未人工校对；如见生硬 / 歧义，以 zh-CN 为准。
 * key 须与 zh-CN 的 powerSystem.ts 全等：由本文件 `satisfies ZhCNResources['powerSystem']` 约束，缺 key / 多 key 会在 typecheck 报错。
 */
import type { ZhCNResources } from '../zh-CN'

const powerSystem = {
  summary: {
    title: 'System structure',
    mainTypeLabel: 'Main type',
    unknownMainType: 'Unknown',
    pluginCount: '{{count}} extra mechanics',
    realmCount: '{{count}} realms',
    topRealms: 'First 3 realms',
    noRealms: 'No realms yet',
    emptyTitle: 'System structure not configured',
    emptyDesc: 'Pick a main type, add mechanics and realms, then save to build the structure',
    start: 'Start configuring',
    edit: 'Edit system structure'
  },
  mainType: {
    linear: {
      name: 'Linear ascent',
      desc: 'A single main sequence rises level by level'
    },
    qualitative: {
      name: 'Major-tier transformation',
      desc: 'The main sequence is split into major tiers, with smaller stages inside each'
    },
    branch: {
      name: 'Route branches',
      desc: 'The main sequence splits into multiple routes that continue on their own'
    },
    quota: {
      name: 'Quota / fruit positions',
      desc: 'Realms are limited slots or fruit positions, each held by one person'
    },
    trigger: {
      name: 'Conditional breakthrough',
      desc: 'Beyond the main sequence, a condition is required to leap or awaken'
    },
    multitrack: {
      name: 'Parallel tracks',
      desc: 'Several cultivation tracks run in parallel, each with its own realm sequence'
    }
  },
  plugin: {
    resource_cost: {
      name: 'Resource cost',
      desc: 'Advancement costs materials, spirit stones or effort; record it per realm'
    },
    unique_quota: {
      name: 'Unique quota',
      desc: 'A realm is an exclusive slot held by one person; check it per realm'
    },
    condition_gate: {
      name: 'Condition gate',
      desc: 'Advancement has hard prerequisites such as bloodline, status or a token'
    },
    devour_fusion: {
      name: 'Devour / fusion',
      desc: 'Advance by devouring other beings or fusing materials'
    },
    random_task: {
      name: 'Random task',
      desc: 'Advancement requires completing a random event or trial'
    },
    cycle_reset: {
      name: 'Cycle reset',
      desc: 'Realms fall back or restart on a cycle and must be rebuilt'
    },
    multitrack_extra: {
      name: 'Multi-track expansion',
      desc: 'Allow one system to maintain several parallel tracks'
    }
  },
  realmType: {
    sequence: 'Main sequence',
    branch: 'Branch',
    quota: 'Quota',
    parallel: 'Parallel track'
  },
  dialog: {
    title: 'System structure',
    stepOf: '{{index}} · {{title}}',
    steps: {
      main: 'Main type and mechanics',
      realms: 'Realm list',
      preview: 'Preview and description'
    },
    mainTitle: 'Main type (single choice)',
    mainHint: 'The main type sets the overall shape; changing it does not clear existing realms.',
    mainRequired: 'Select a main type first',
    pluginsTitle: 'Extra mechanics (multiple)',
    pluginsHint: 'Extra mechanics stack on top of the main type to add costs, gates or tasks.',
    realmsTitle: 'Realm list',
    realmsHint:
      'One realm per row; a new row is attached under the last row by default. Use indent / outdent to change the level.',
    addRealm: 'Add realm',
    realmsEmptyTitle: 'No realms yet',
    realmsEmptyDesc: 'Click “Add realm” to create the first one',
    unnamedRealm: 'Unnamed realm',
    realmTools: 'Realm actions',
    nameLabel: 'Name',
    namePlaceholder: 'e.g. Azure Cloud Realm',
    typeLabel: 'Type',
    parentLabel: 'Parent realm',
    parentRoot: 'None (root)',
    orderLabel: 'Order',
    requirementsLabel: 'Breakthrough condition',
    requirementsPlaceholder: 'e.g. collect three spirit seals',
    costLabel: 'Cost',
    costPlaceholder: 'e.g. consume a century of lifespan',
    uniqueSlotLabel: 'Unique slot',
    uniqueSlotDisabled: 'The current main type and mechanics do not allow unique slots',
    indent: 'Indent (attach under the row above)',
    outdent: 'Outdent (move up one level)',
    moveUp: 'Move up',
    moveDown: 'Move down',
    deleteRealm: 'Delete realm',
    save: 'Save system structure',
    back: 'Back',
    next: 'Next',
    previewTitle: 'Derived skeleton',
    previewHint:
      'Parent links are derived live from parent, order and realm type; no relations are written.',
    previewEmptyTitle: 'No realms to derive',
    previewEmptyDesc: 'Add realms in the previous step to see the skeleton',
    previewRoot: 'Root',
    childOf: 'Parent: {{parent}}',
    descriptionTitle: 'Generated description',
    descriptionMainType: 'Main type: {{name}}',
    descriptionPlugins: 'Extra mechanics: {{plugins}}',
    descriptionPluginsNone: 'None',
    descriptionRealms:
      '{{count}} realms: {{roots}} root, {{branches}} branch, {{quotas}} quota, {{parallels}} parallel; {{uniqueSlots}} unique slots, max depth {{maxDepth}}.',
    depthLabel: 'Depth distribution',
    depthLine: 'Depth distribution: {{distribution}}',
    depthItem: 'Depth {{depth}}: {{count}}',
    listSeparator: ', ',
    insert: 'Insert into body',
    inserted: 'Description inserted into the body draft',
    insertUnavailable: 'The body editor is not ready, so nothing can be inserted',
    insertHeading: '{{name}} · Power system',
    insertSkeletonTitle: 'Derived skeleton',
    insertRoot: '{{name}} (root · {{type}})',
    insertChild: '{{parent}} → {{name}} ({{type}})',
    saveFailed: 'Save failed, please try again',
    saved: 'System structure saved',
    validationTitle: 'Fix the following issues first',
    discardTitle: 'Discard system structure changes?',
    discardMessage: 'The current changes are not saved and will be lost after closing.',
    discardConfirm: 'Discard changes'
  },
  issue: {
    inputInvalid: 'The submission is incomplete; check it and try again',
    mainTypeInvalid: 'Select a main type',
    pluginInvalid: 'An extra mechanic is invalid',
    pluginDuplicate: 'An extra mechanic is duplicated',
    realmsInvalid: 'The realm list format is invalid',
    tooManyRealms: 'More than 500 realms',
    realmNameEmpty: 'Realm name cannot be empty',
    realmNameTooLong: 'Realm name exceeds 120 characters',
    realmNameDuplicate: 'Realm names must be unique within a system',
    realmTypeInvalid: 'Realm type is invalid',
    sortOrderInvalid: 'Order must be a non-negative integer',
    parentIndexInvalid: 'Parent realm selection is invalid',
    parentCycle: 'Parent links cannot form a cycle',
    requirementsTooLong: 'Breakthrough condition exceeds 2000 characters',
    costTooLong: 'Cost exceeds 1000 characters',
    uniqueSlotInvalid: 'The current configuration does not allow unique slots',
    uniqueSlotConflict: 'Only one unique slot is allowed under the same parent and order',
    entityNotFound: 'The entry does not exist or was deleted',
    entityTypeMismatch: 'This entry is not a power system'
  }
} satisfies ZhCNResources['powerSystem']

export default powerSystem
