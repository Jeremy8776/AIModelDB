/**
 * The one licence table, keyed by SPDX id. Model licences with no SPDX id (Llama, Gemma,
 * OpenRAIL...) use the name their publisher uses.
 *
 * A licence that is not here is "unknown": it is kept by name but no commercial claim is made
 * for it. Never add a row from memory of the name alone; the flags are what users act on.
 */

import type { LicenseInfo } from '../../../types';

export type LicenseType = LicenseInfo['type'];

export interface LicenseRow {
    type: LicenseType;
    commercial: boolean;
    attribution: boolean;
    shareAlike?: boolean;
    copyleft?: boolean;
    notes?: string;
    aliases?: string[];
}

const permissive = (aliases: string[] = [], attribution = true): LicenseRow =>
    ({ type: 'OSI', commercial: true, attribution, aliases });
const copyleft = (aliases: string[] = []): LicenseRow =>
    ({ type: 'Copyleft', commercial: true, attribution: true, copyleft: true, aliases });
const nonCommercial = (aliases: string[] = [], extra: Partial<LicenseRow> = {}): LicenseRow =>
    ({ type: 'Non-Commercial', commercial: false, attribution: true, aliases, ...extra });
const custom = (aliases: string[], notes: string, extra: Partial<LicenseRow> = {}): LicenseRow =>
    ({ type: 'Custom', commercial: true, attribution: true, notes, aliases, ...extra });

const RAIL = 'Commercial use allowed, with a list of forbidden uses that passes on to derivatives.';
const llama = (version: string): LicenseRow => custom(
    [`llama${version}`, `llama-${version}`, `llama-${version}-community`, `llama-${version}-community-agreement`, `llama-${version}-custom`, `meta-llama-${version}-community`],
    'Commercial use allowed below 700 million monthly users, with an acceptable use policy.',
);

export const LICENSE_TABLE: Record<string, LicenseRow> = {
    // Permissive
    'MIT': permissive(['expat', 'mit-expat']),
    'MIT-0': permissive(['mit-no-attribution'], false),
    'Apache-2.0': permissive(['apache', 'apache-2', 'apache2', 'apache2.0', 'apache-software', 'apache-software-2.0', 'asl-2.0']),
    'BSD-2-Clause': permissive(['bsd-2', 'bsd-2-clause-simplified', 'simplified-bsd', 'freebsd']),
    'BSD-3-Clause': permissive(['bsd-3', 'bsd-3-clause-new-or-revised', 'new-bsd', 'modified-bsd']),
    'BSD-3-Clause-Clear': permissive(),
    // The family name alone. Every BSD variant allows commercial use.
    'BSD': permissive(),
    'ISC': permissive(['isc-license-iscl']),
    'Zlib': permissive(['zlib/libpng']),
    'BSL-1.0': permissive(['boost', 'boost-software-1.0']),
    '0BSD': permissive(['bsd-zero-clause'], false),
    'Unlicense': permissive([], false),
    'PostgreSQL': permissive(),
    'NCSA': permissive(['university-of-illinois/ncsa-open-source']),
    'Artistic-2.0': permissive(),
    'AFL-3.0': permissive(['academic-free-3.0']),
    'ECL-2.0': permissive(),
    'MS-PL': permissive(['microsoft-public']),
    'Python-2.0': permissive(['python-software-foundation', 'psf-2.0']),
    'MulanPSL-2.0': permissive(['mulan-psl-2']),

    // Copyleft
    'GPL-2.0': copyleft(['gplv2', 'gpl-2', 'gnu-gpl-2', 'gnu-gplv2', 'gnu-general-public-2.0', 'gnu-general-public-2', 'gnu-general-public-2-gplv2']),
    'GPL-3.0': copyleft(['gplv3', 'gpl-3', 'gnu-gpl-3', 'gnu-gplv3', 'gnu-general-public-3.0', 'gnu-general-public-3', 'gnu-general-public-3-gplv3']),
    'GPL': copyleft(['gnu-general-public', 'gnu-general-public-gpl', 'gnu-gpl']),
    'LGPL-2.1': copyleft(['lgplv2.1', 'gnu-lesser-general-public-2.1']),
    'LGPL-3.0': copyleft(['lgplv3', 'lgpl-3', 'gnu-lesser-general-public-3.0', 'gnu-lesser-general-public-3', 'gnu-lesser-general-public-3-lgplv3']),
    'LGPL': copyleft(['gnu-lesser-general-public']),
    'AGPL-3.0': copyleft(['agplv3', 'agpl-3', 'gnu-affero-general-public-3.0', 'gnu-affero-general-public-3', 'gnu-agplv3', 'gnu-affero-general-public-3-agplv3']),
    'AGPL': copyleft(['gnu-affero-general-public']),
    'MPL-2.0': copyleft(['mpl', 'mozilla-public-2.0', 'mozilla-public-2.0-mpl-2.0']),
    'EPL-2.0': copyleft(['eclipse-public-2.0']),
    'EUPL-1.2': copyleft(['european-union-public-1.2']),
    'OSL-3.0': copyleft(['open-software-3.0']),

    // Creative Commons. Not OSI licences, so the type is Custom where commercial use is allowed.
    'CC0-1.0': { type: 'Custom', commercial: true, attribution: false, aliases: ['cc0', 'creative-commons-zero-1.0-universal', 'cc0-1.0-universal'] },
    'CC-BY-4.0': { type: 'Custom', commercial: true, attribution: true, aliases: ['cc-by', 'creative-commons-attribution-4.0-international', 'attribution-4.0-international'] },
    'CC-BY-3.0': { type: 'Custom', commercial: true, attribution: true },
    'CC-BY-SA-4.0': { ...copyleft(['cc-by-sa', 'creative-commons-attribution-share-alike-4.0-international', 'creative-commons-attribution-sharealike-4.0-international', 'attribution-sharealike-4.0-international']), shareAlike: true },
    'CC-BY-SA-3.0': { ...copyleft(), shareAlike: true },
    'CC-BY-ND-4.0': { type: 'Custom', commercial: true, attribution: true, notes: 'No derivatives may be shared.', aliases: ['cc-by-nd', 'attribution-noderivatives-4.0-international'] },
    'CC-BY-NC-4.0': nonCommercial(['cc-by-nc', 'attribution-noncommercial-4.0-international']),
    'CC-BY-NC-3.0': nonCommercial(),
    'CC-BY-NC-2.0': nonCommercial(),
    'CC-BY-NC-SA-4.0': nonCommercial(['cc-by-nc-sa', 'attribution-noncommercial-sharealike-4.0-international'], { shareAlike: true }),
    'CC-BY-NC-SA-3.0': nonCommercial([], { shareAlike: true }),
    'CC-BY-NC-ND-4.0': nonCommercial(['cc-by-nc-nd', 'attribution-noncommercial-noderivatives-4.0-international']),
    'CC-BY-NC-ND-3.0': nonCommercial(),
    'CDLA-Permissive-2.0': { type: 'Custom', commercial: true, attribution: true },
    'CDLA-Permissive-1.0': { type: 'Custom', commercial: true, attribution: true },

    'OpenMDW-1.1': { type: 'Custom', commercial: true, attribution: true, aliases: ['openmdw-1.1'] },
    'WTFPL': { type: 'Custom', commercial: true, attribution: false },

    // npm's word for "no licence is granted". Not the same as "Unlicense".
    'UNLICENSED': { type: 'Proprietary', commercial: false, attribution: false, notes: 'No licence is granted.' },

    // Model licences
    'OpenRAIL': custom(['openrail-m'], RAIL),
    'CreativeML Open RAIL-M': custom(['creativeml-openrail-m'], RAIL),
    'CreativeML Open RAIL++-M': custom(['openrail++', 'openrail++-m', 'creativeml-openrail++-m'], RAIL),
    'BigScience OpenRAIL-M': custom(['bigscience-openrail-m', 'bigscience-bloom-rail-1.0'], RAIL),
    'BigCode OpenRAIL-M': custom(['bigcode-openrail-m'], RAIL),
    'LLaMA 2 Custom License': llama('2'),
    'Llama 3 Community License': llama('3'),
    'Llama 3.1 Community License': llama('3.1'),
    'Llama 3.2 Community License': llama('3.2'),
    'Llama 3.3 Community License': llama('3.3'),
    'Llama 4 Community License': llama('4'),
    'Gemma': custom(['gemma-terms-of-use'], 'Commercial use allowed, with a prohibited use policy.'),
    // Named licences on Hugging Face, each read from its own text on 01/01/2027.
    'Qwen Community License 1.0': custom(['qwen-community-1.0'], 'Commercial use allowed. Offering the model as a service, or an AI work assistant, needs a separate licence.'),
    'Tongyi Qianwen License': custom(['qwen', 'tongyi-qianwen'], 'Commercial use allowed below 100 million monthly users.'),
    'Qwen Research License': nonCommercial(['qwen-research'], { notes: 'Research and evaluation only.' }),
    'Mistral 5 Ecosystem Open-Weight License': custom(['mistral-5-ecosystem-open-weight'], 'Commercial use allowed. Offering the model as a service, or more than US$1 billion yearly revenue, needs a separate licence.'),
    'LFM Open License 1.0': custom(['lfm1.0'], 'Commercial use allowed below US$10 million yearly revenue.'),
    'NVIDIA Open Model License': custom(['nvidia-open-model'], 'Commercial use allowed.'),
    'NVIDIA Nemotron Open Model License': custom(['nvidia-nemotron-open-model'], 'Commercial use allowed.'),
    'Tencent Hy License 1.0': custom(['tencent-hy'], 'Commercial use allowed. Offering the model as a service needs a separate licence above US$50 million yearly revenue or 100 million monthly users.'),
    'DeepSeek Model License': custom(['deepseek'], RAIL),
    'MiniMax H3 Community License': custom(['minimax-h3-community', 'minimax-h3-community-agreement'],
        'Not licensed for use in the EU, the UK, South Korea or the USA. Elsewhere, commercial use needs permission above US$20 million yearly revenue.', { commercial: false }),
    'Apple AMLR': nonCommercial(['apple-amlr', 'apple-machine-learning-research'], { notes: 'Research use only.' }),
};
