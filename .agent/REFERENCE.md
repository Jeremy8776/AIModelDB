# AI Model DB - Technical Reference

> **Version**: 0.11.1, with the unreleased changes  
> **Last Updated**: 01/01/2027  
> **License**: MIT

A desktop app with a local database of AI models, MCP servers and agent skills that your own agents can query over MCP.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Technology Stack](#technology-stack)
3. [Project Structure](#project-structure)
4. [Core Concepts](#core-concepts)
   - [Model Schema](#model-schema)
   - [Data Sources](#data-sources)
   - [API Providers](#api-providers)
5. [Services](#services)
   - [Sync Service](#sync-service)
   - [Validation Service](#validation-service)
   - [Storage Service](#storage-service)
6. [Context Providers](#context-providers)
7. [Custom Hooks](#custom-hooks)
8. [Components](#components)
9. [Internationalization](#internationalization)
10. [Theming System](#theming-system)
11. [Electron Integration](#electron-integration)
12. [Utilities](#utilities)
13. [Testing](#testing)
14. [Build & Deployment](#build--deployment)
15. [Configuration](#configuration)

---

## Architecture Overview

AI Model DB follows a **layered architecture** with clear separation of concerns:

```
┌─────────────────────────────────────────────────────────────────┐
│                         Electron Shell                          │
│  (main.js, preload.js, splash.html)                            │
├─────────────────────────────────────────────────────────────────┤
│                        React Application                        │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                    Context Providers                       │ │
│  │  (Settings, Theme, Modal, Update)                         │ │
│  ├───────────────────────────────────────────────────────────┤ │
│  │                      Components                            │ │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────────────┐  │ │
│  │  │ Layout  │ │  Table  │ │ Modals  │ │ Detail/Settings │  │ │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────────────┘  │ │
│  ├───────────────────────────────────────────────────────────┤ │
│  │                     Custom Hooks                           │ │
│  │  (useDashboardController, useSyncOperations, etc.)        │ │
│  ├───────────────────────────────────────────────────────────┤ │
│  │                       Services                             │ │
│  │  ┌──────────┐ ┌────────────┐ ┌─────────┐ ┌─────────────┐  │ │
│  │  │ SyncSvc  │ │ Validation │ │ Storage │ │ API/Fetchers│  │ │
│  │  └──────────┘ └────────────┘ └─────────┘ └─────────────┘  │ │
│  ├───────────────────────────────────────────────────────────┤ │
│  │                      Utilities                             │ │
│  │  (format, currency, NSFW, merge, filter, etc.)            │ │
│  └───────────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────────────┤
│                IndexedDB / localStorage / IPC                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## Technology Stack

| Category | Technology | Version | Purpose |
|----------|------------|---------|---------|
| **Desktop Framework** | Electron | ^45.8.3 | Cross-platform desktop app |
| **UI Framework** | React | ^19.3.1 | Component-based UI |
| **Language** | TypeScript | ^5.4.0 | Type safety |
| **Build Tool** | Vite | ^8.3.4 | Fast development & bundling |
| **Styling** | TailwindCSS | ^3.4.1 | Utility-first CSS |
| **State Management** | React Context | - | Global state |
| **Internationalization** | i18next | ^26.4.6 | Multi-language support |
| **Schema Validation** | Zod | ^4.6.7 | Runtime type validation |
| **Installer** | electron-builder | 26.18.1 | Cross-platform packaging |
| **Auto-Update** | electron-updater | ^6.6.2 | In-app updates |
| **Unit Testing** | Vitest | ^4.1.0 | Fast test runner |
| **E2E Testing** | Playwright | ^1.64.1 | Browser automation |

---

## Project Structure

```
ai-model-db/
├── electron/                    # Electron main process
│   ├── main.js                  # Main process entry
│   ├── preload.js               # Preload scripts (IPC bridge)
│   ├── ipc-proxy.js             # Proxied requests, cancel, image and import fetches
│   ├── security.js              # Allowed hosts and addresses
│   ├── custom-origins.js        # AI addresses the user approved
│   ├── updates.js               # Update checks; update-verify.js checks the signature
│   ├── json-store.js            # Safe reads and writes of small JSON files
│   ├── secrets.js               # Encrypts keys with the key store of the system (async calls)
│   ├── app-log.js               # app.log on this computer, without keys. Never sent
│   ├── crash-guard.js           # Reloads a page that crashed, and asks after three crashes
│   ├── window-state.js          # Size and place of the window
│   ├── background.js            # Tray, start at sign-in
│   ├── translate.js             # Google Translate, only when the switch is on
│   ├── mcp/                     # Local MCP server (Agent Access)
│   ├── splash.html              # Loading splash screen
│   └── entitlements.mac.plist   # macOS entitlements
├── src/
│   ├── AIModelDB.tsx            # Root dashboard component
│   ├── App.tsx                  # React app wrapper
│   ├── main.tsx                 # React entry point
│   ├── index.css                # Global styles & CSS variables
│   ├── components/              # React components
│   │   ├── layout/              # Layout components (MainLayout, etc.)
│   │   ├── app/                 # What the open tab shows: content, filters, toolbar, details
│   │   ├── table/               # The table all three tabs share
│   │   ├── detail/              # The detail panel frame and its parts
│   │   ├── settings/            # Settings tabs (api-config/, data-sources/, display/)
│   │   ├── onboarding/          # Setup wizard steps
│   │   ├── views/               # Rows and details of MCP servers and skills, and the empty and loading states
│   │   ├── toasts/              # Toast notifications
│   │   └── *.tsx                # Modal and shared components
│   ├── constants/               # Domains, AI providers and their models
│   ├── context/                 # React Context providers
│   ├── hooks/                   # Custom React hooks
│   ├── services/                # Business logic services
│   │   ├── api/                 # API integration layer
│   │   │   ├── fetchers/        # Fetchers: image-platforms/, mcp/, providers/, registries/, skills/
│   │   │   ├── filtering/       # Completeness and NSFW checks
│   │   │   ├── providers/       # LLM provider adapters
│   │   │   ├── translation/     # Translation services
│   │   │   └── utils/           # Shared licence, domain, date and HTTP helpers
│   │   ├── mcp/                 # Agent tools that run in the app
│   │   ├── sources/             # The list of data sources
│   │   ├── sync/                # Sync orchestration
│   │   └── storage/             # IndexedDB storage
│   ├── types/                   # TypeScript type definitions
│   ├── utils/                   # Utility functions
│   ├── i18n/                    # Internationalization
│   │   └── locales/             # Translation files (10 languages)
│   └── data/                    # Static data (themes, etc.)
├── mcp-bridge/                  # A small stdio program that passes MCP messages to the app
├── e2e/                         # End-to-end tests
├── build/                       # Build assets (icons, installer)
├── public/                      # Static assets
└── docs/                        # Documentation
```

---

## Core Concepts

### Model Schema

The central data type is `Model`, representing an AI model with comprehensive metadata:

```typescript
type Model = {
  // Identity
  id: string;                    // Unique identifier
  name: string;                  // Display name
  description?: string | null;   // Model description
  provider?: string | null;      // Provider/organization name
  
  // Classification
  domain: Domain;                // LLM, ImageGen, Audio, etc.
  source: string;                // Data source identifier
  tags?: string[];               // Searchable tags
  
  // Links
  url?: string | null;           // Model page URL
  repo?: string | null;          // Repository URL
  
  // Technical Specs
  parameters?: string | null;    // Parameter count (e.g., "7B")
  context_window?: string | null;// Context length
  
  // Legal & Licensing
  license: LicenseInfo;          // License details
  indemnity?: IndemnityLevel;    // Indemnity status
  usage_restrictions?: string[]; // Usage restrictions
  
  // Availability
  hosting: Hosting;              // Hosting options
  pricing?: Pricing[];           // Pricing information
  
  // Metadata
  updated_at?: string | null;    // Last update timestamp
  release_date?: string | null;  // Release date
  downloads?: number | null;     // Download count
  
  // Performance
  benchmarks?: BenchmarkEntry[]; // Benchmark results
  analytics?: Analytics;         // Analytics data
  
  // User Data
  isFavorite?: boolean;          // User favorite flag
  isNSFWFlagged?: boolean;       // Manual NSFW flag
  flaggedImageUrls?: string[];   // Flagged image URLs
  images?: string[];             // Gallery images
};
```

#### Domains

Available model domains (categories):

```typescript
const DOMAINS = [
  "LLM",              // Large Language Models
  "Multimodal",       // General models that also take image, audio or video (GPT-4o, Claude, Gemini)
  "VLM",              // Dedicated vision-language models (LLaVA, Pixtral, Qwen-VL)
  "Vision",           // Legacy label on old records. No filter offers it; new ones use VLM
  "ImageGen",         // Image Generation
  "VideoGen",         // Video Generation
  "Audio",            // Audio Processing
  "ASR",              // Automatic Speech Recognition
  "TTS",              // Text-to-Speech
  "3D",               // 3D Generation
  "World/Sim",        // World/Simulation Models
  "Decision",         // RL and robot policies, tabular and time-series predictors, guard classifiers
  "Embedding",        // Text, image and audio embeddings, and rerankers
  "Classifier",       // Labels, boxes or masks for an input: text, token and image classifiers, detectors, segmentation
  "LoRA",             // LoRA Adapters
  "FineTune",         // Fine-tuned Models
  "BackgroundRemoval",// Background Removal
  "Upscaler",         // Image Upscalers
  "Other"             // Uncategorized
] as const;
```

#### License Types

```typescript
type LicenseInfo = {
  name: string;                          // License name
  url?: string | null;                   // License URL
  type: "OSI" | "Copyleft" | "Non-Commercial" | "Custom" | "Proprietary";
  commercial_use: boolean;               // Read it through commercialUseOf(): an unknown licence gives null
  attribution_required: boolean;         // Attribution required
  share_alike: boolean;                  // Share-alike required
  copyleft: boolean;                     // Copyleft license
  notes?: string | null;                 // Additional notes
};
```

---

### Data Sources

AI Model DB has three lists: Models, MCP servers and Skills. Every source is described once in
`src/services/sources/entitySources.ts`. `status: 'available'` makes it run, and `'planned'`
only shows it in Settings.

**Models**

| Source | ID | Notes |
|--------|-----|-------|
| **Hugging Face** | `huggingface` | The most downloaded models, up to 10,000 |
| **OpenRouter** | `openrouter` | Prices, context and modalities |
| **models.dev** | `modelsdev` | One open list of 741 models with the makers' own prices. It fills blanks and never replaces a fact. No key |
| **Artificial Analysis** | `artificialanalysis` | Benchmarks and prices, V2 API. Needs a free API key; a sync skips it without one |
| **Civitai** | `civitai` | Off until the user switches it on. Public REST API, no key. Not available in some countries, and the sync reports that |
| **OpenModelDB** | `openmodeldb` | Upscaler models |
| **Ollama Library** | `ollamaLibrary` | Local LLMs, with maker, licence, context size and parameters |
| **ONNX Model Zoo, NVIDIA NIM** | `onnx-model-zoo`, `nvidia-ngc` | No key |
| **Provider catalogues** | `openai`, `anthropic`, `google-gemini`, `mistral`, `cohere`, `groq` and others | Most use the key from Settings > API Config |

**MCP servers**

| Source | ID | Notes |
|--------|-----|-------|
| **Official MCP Registry** | `mcp-registry` | The main vendors, changes since the last sync (three days on a first one), and up to 1,000 new servers a sync (5 for each publisher). The search box can look in the whole registry (`registry-pull.ts`) |
| **npm, PyPI, crates.io** | `packages`, `pypi`, `crates` | PyPI gives the MCP servers among its 15,000 most downloaded packages |
| **Glama** | `glama` | Needs a free API key |
| **GitHub Topics, Reference Servers, Awesome MCP Lists** | `github`, `reference-servers`, `awesome-mcp` | No key. GitHub Topics reads the most starred repositories with ten stars or more, and a token raises the limits |
| **Apify** | `apify` | Servers with at least five users |

**Skills**: Claude Plugins Marketplace, Anthropic Skills, Cowork Plugins, GitHub Topics, Awesome
CursorRules, Cline Rules, System Prompt Repos and Goose Extensions. Awesome ChatGPT Prompts and AgentSkills.to
are off until the user switches them on.

MCP and Skills sources run four at a time (`src/services/sync/runEntitySources.ts`), and their records are
merged in the fixed order of `mcpSourceJobs.ts` and `skillSourceJobs.ts`. `npm run check:sources` reads every
source that needs no key from the real servers, see [RELEASING.md](../docs/RELEASING.md).

Each model source has a **Fetcher** implementing the `Fetcher` interface:

```typescript
interface Fetcher {
  id: string;                                    // Unique source ID
  name: string;                                  // Display name
  isEnabled: (options: SyncOptions) => boolean;  // Check if enabled
  fetch: (                                       // Fetch function
    options: SyncOptions, 
    callbacks?: SyncCallbacks
  ) => Promise<SyncResult>;
}
```

---

### API Providers

LLM providers for validation, AI discovery and the AI safety check. No provider is on by default.
The built-in providers, their models, prices and limits are in `src/constants/apiProviders.ts`.

| Provider | ID | Protocol | Features |
|----------|-----|----------|----------|
| **OpenAI** | `openai` | OpenAI | GPT models |
| **Anthropic** | `anthropic` | Anthropic | Claude models |
| **Google** | `google` | Google | Gemini models |
| **DeepSeek** | `deepseek` | OpenAI | DeepSeek models |
| **Perplexity** | `perplexity` | OpenAI | Web search |
| **OpenRouter** | `openrouter` | OpenAI | Multi-provider |
| **Cohere** | `cohere` | Cohere | Command models |
| **Ollama** | `ollama` | Ollama | Local models, no key |
| **Custom** | made from its name | Chosen by the user | Any compatible server |

```typescript
type ProviderCfg = {
  name?: string;               // Display name
  enabled: boolean;            // Provider enabled
  apiKey?: string;             // API key (encrypted)
  baseUrl?: string;            // Custom base URL
  model?: string;              // Default model
  webSearch?: boolean;         // Web search capability
  protocol?: 'openai' | 'anthropic' | 'google' | 'ollama';
  headers?: Record<string, string>;  // Custom headers (values encrypted)
};
```

The desktop app connects only to known hosts. For any other address it shows a system prompt first
(`electron/custom-origins.js`). Settings > API Config lists the approved addresses.

---

## Services

### Sync Service

**Location**: `src/services/syncService.ts`, `src/services/sync/`

The sync service orchestrates data fetching from all enabled sources:

```
┌─────────────────────────────────────────────────────────────┐
│                    SyncOrchestrator                         │
├─────────────────────────────────────────────────────────────┤
│  1. Build the list of enabled sources (modelSources.ts)     │
│  2. Fetch them in parallel. Each result passes the source   │
│     gate (deleted models, NSFW keywords) before it is stored│
│  3. Merge the same model from several sources               │
│  4. DiscoveryService (AI, off by default)                   │
│  5. SafetyService (AI, off by default, asks first)          │
│  6. TranslationService (CJK translation)                    │
│  7. Return the result with the errors of each source        │
└─────────────────────────────────────────────────────────────┘
```

**Key Functions**:

```typescript
// Main sync entry point
syncAllSources(
  options: SyncOptions,
  callbacks?: SyncCallbacks
): Promise<SyncResult>

// Sync with auto-refresh support
syncWithLiveOptions(
  options: SyncOptions & {
    autoRefresh?: { enabled: boolean; interval: number; unit: string };
  },
  callbacks?: SyncCallbacks
): Promise<SyncResult>
```

**Sync Types**:

```typescript
interface SyncOptions {
  dataSources: Record<string, boolean>;  // Enabled sources
  apiConfig: ApiDir;                     // API configuration
  artificialAnalysisApiKey?: string;     // AA API key
  // ... additional options
}

interface SyncResult {
  complete: Model[];       // Successfully fetched models
  flagged: Model[];        // Models flagged by safety checks
  sourceErrors?: SourceError[]; // Sources that failed, or returned only part of their list
  cancelled?: boolean;     // The user cancelled; `complete` holds what had arrived
}

interface SyncProgress {
  current: number;         // Completed sources
  total: number;           // Total sources
  source?: string;         // Current source name
  found?: number;          // Models found
  statusMessage?: string;  // Status message
}
```

---

### Validation Service

**Location**: `src/services/validation*.ts`, `src/hooks/useModelValidation.ts`

Uses an LLM provider to fill blank metadata:

| File | Purpose |
|------|---------|
| `validationTargets.ts` | Picks the records with missing fields |
| `validationPlan.ts` | Splits them into batches that fit the reply limit, and estimates the cost |
| `validation.ts` | Builds the prompt and parses the reply |
| `validationRun.ts` | Runs the batches, with cancel and a summary |
| `validationApply.ts` | Applies an answer to the current record |

**Validation Flow**:

1. The user picks filters and a limit, and starts the run. It never starts on its own
2. A snapshot is saved to History. If that fails, the app asks before it goes on
3. Each batch goes to the first usable provider. Ollama needs no key
4. Answers fill blank fields only. Existing values and hand edits stay
5. The summary shows how many records changed and how many got no usable answer

---

### Storage Service

**Location**: `src/services/storage/`

Records are in IndexedDB. Small values, such as settings, are in localStorage.

| Database | Contents |
|----------|----------|
| `aiModelDB` | Models |
| `aiModelDBEntities` | MCP servers and skills |
| `aiModelDBHistory` | Snapshots of the three lists: up to 5 automatic ones of the models, 2 each of MCP servers and skills, and every one the user makes |

See [localStorage Keys](#localstorage-keys) for the rest.

---

## Context Providers

### SettingsContext

**Location**: `src/context/SettingsContext.tsx`

Manages user preferences and application configuration:

```typescript
interface Settings {
  // API Configuration
  apiConfig: ApiDir;                    // LLM provider configs
  
  // Sync Settings
  minDownloadsBypass: number;           // Min downloads threshold
  autoRefresh: {
    enabled: boolean;
    interval: number;
    unit: 'minutes' | 'hours' | 'days';
  };
  systemPrompt: string;                 // Custom system prompt
  incrementalSync: boolean;             // Only fetch what changed since the last sync
  aiSafetyCheck?: boolean;              // AI check of new models after a sync. Off by default
  aiDiscoveryEnabled?: boolean;         // AI discovery during a sync. Off by default
  preferredModelProvider: string | null;
  
  // Display Preferences
  currency: CurrencyCode;               // Display currency
  language: LanguageCode;               // UI language
  defaultPageSize: number | null;       // Rows per page at start. 0 or null: show all
  showConsoleButton: boolean;
  showImportToast: boolean;
  
  // Data Sources
  dataSources: Record<string, boolean>; // Enabled model sources
  mcpSources: Record<string, boolean>;
  skillSources: Record<string, boolean>;
  ignoredModels: string[];              // Deleted models a sync must not add again
  ignoredMcpServers?: string[];
  ignoredSkills?: string[];
  
  // NSFW Filtering
  enableNSFWFiltering: boolean;         // Master toggle
  logNSFWAttempts: boolean;             // Logging
  customNSFWKeywords: string[];         // Custom keywords
}
```

### ThemeContext

**Location**: `src/context/ThemeContext.tsx`

Manages theming with CSS variable injection:

- **Default Theme**: Pure black, modern aesthetic
- **Light** and **Same as the system**, which is light or dark with the operating system
- **Sketch Theme**: Hand-drawn, notebook style
- **Retro Terminal**: Green phosphor CRT effect
- **Custom Themes**: User-uploaded CSS

### UpdateContext

**Location**: `src/context/UpdateContext.tsx`

Manages auto-update functionality:

- Check for updates on launch. A failed check in the background stays quiet
- Download progress tracking
- Install after the signature check (Windows and Linux). On macOS it links to the download page

### ModalContext

**Location**: `src/context/ModalContext.tsx`

Centralized modal state management.

---

## Custom Hooks

| Hook | Purpose |
|------|---------|
| `useDashboardController` | Main dashboard state orchestration |
| `useSyncOperations` | Sync execution and progress |
| `useModelPersistence` | Load and save models (IndexedDB) |
| `useMCPServers`, `useSkills` | The MCP servers and Skills lists |
| `useGlobalSync` | Sync All, and cancel |
| `useBackup` | Snapshot before a sync or validation, or ask |
| `useDialog` | Focus, Escape and names for dialogs |
| `useModelValidation` | Validation UI state |
| `useModelFiltering` | Filter logic |
| `useListState` | One tab: search, filters, sort, pages, selection and the open record |
| `useRecordList`, `usePagedList` | The sorted list and its pages |
| `useRecordSelection` | Selection, export, and bulk delete with undo. All tabs use it |
| `useMcpListState`, `useSkillListState`, `useModelSelection` | The same for one tab, with its own filters and texts |
| `useRowNavigation` | Arrow keys in the table. It follows the record, not the row number |
| `useModelMerge` | Model merge logic |
| `useModelCRUD` | Add/edit/delete models |
| `useSyncHistory` | Sync snapshot management |
| `useKeyboardShortcuts` | Keyboard navigation |
| `useOnlineStatus` | Network status detection |
| `useNSFWScan` | NSFW detection |
| `useUIState` | UI state (detail panel, etc.) |
| `useModalState` | Modal visibility state |
| `useConsoleLogging` | Console output |

---

## Components

### Layout Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `MainLayout` | `layout/` | Main app layout with sidebar |
| `TitleBar` | `TitleBar.tsx` | Custom window title bar |
| `FiltersSidebar` | `layout/` | Filter panel |
| `TerminalConsole` | `TerminalConsole.tsx` | Debug console |

### Modal Components

| Component | Purpose |
|-----------|---------|
| `SettingsModal` | User preferences |
| `OnboardingWizard` | Sources, keys and AI settings. The welcome page can start a sync without it |
| `ImportModal` | Import data files |
| `ExportModal` | Export with filters |
| `AddModelModal` | Add model manually |
| `SimpleValidationModal` | Set up and run a validation |
| `ValidationResultsModal` | Validation results |
| `ModelComparison` | One table for 2 to 6 models. The rows come from `utils/compareModels.ts` |
| `KeyboardShortcutsModal` | Keyboard shortcuts help |
| `FlaggedModelsModal` | View flagged models |

### Table Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `EntityTable` | `table/` | The table of all three tabs: virtual rows, header that stays, selection, keyboard, grid roles for screen readers |
| `EntityTableHeader` | `table/` | Sortable header, with the box that selects the page |
| `EntityRow` | `table/` | The frame of a row. `ModelRow`, `MCPRow` and `SkillsRow` fill its cells |
| `ModelTable`, `MCPTable`, `SkillsTable` | `table/`, `views/` | The columns of each tab |
| `EntityView` | `views/` | Error, loading, empty and "no matches", the same on all tabs |
| `FloatingToolbar` | `layout/` | Actions for the selected rows. It is not there without a selection |
| `EntityTabs`, `EntityPanel` | `layout/` | The three tabs and their panel |
| `entityGrid.ts` | `table/` | The column layout all tables share |

### Detail Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `DetailShell` | `detail/` | The frame all three detail panels share: title, buttons, scroll area |
| `parts.tsx` | `detail/` | Section, fact, link row and tag list |
| `DetailPanel` | `DetailPanel.tsx` | Details of a model |
| `MCPDetailPanel`, `SkillsDetailPanel` | `views/` | Details of an MCP server and of a skill |
| `GalleryImage` | `detail/` | Image gallery |
| `MetaSection`, `LicenseSection`, `PricingSection` | `detail/` | Parts of the panel |

---

## Internationalization

**Location**: `src/i18n/`

Supports 10 languages using i18next:

| Language | Code | File |
|----------|------|------|
| English | `en` | `locales/en.json` |
| Chinese (Simplified) | `zh` | `locales/zh.json` |
| Japanese | `ja` | `locales/ja.json` |
| Korean | `ko` | `locales/ko.json` |
| Spanish | `es` | `locales/es.json` |
| French | `fr` | `locales/fr.json` |
| German | `de` | `locales/de.json` |
| Portuguese | `pt` | `locales/pt.json` |
| Russian | `ru` | `locales/ru.json` |
| Arabic | `ar` | `locales/ar.json` |

**Usage**:

```tsx
import { useTranslation } from 'react-i18next';

function MyComponent() {
  const { t } = useTranslation();
  return <h1>{t('settings.title')}</h1>;
}
```

- Code outside React hooks (class components, crash screens, formatters) uses `safeText` from `src/i18n/safeText.ts`.
- A text with `count` has the plural forms of its language (`_one`, `_few`, `_other` and so on).
- `src/i18n/locales.test.ts` fails when a key, a placeholder or a plural form is missing in any file.
- Arabic runs right to left. Use logical classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`).

---

## Theming System

**Location**: `src/context/ThemeContext.tsx`, `src/data/themes/`

Theming uses CSS custom properties (variables):

```css
:root {
  --bg: #000000;
  --bgCard: #0a0a0a;
  --text: #ffffff;
  --accent: #8b5cf6;
  --border: #27272a;
  /* ... */
}
```

`ThemeContext` works out the rest from these: `--textSecondary`, `--bgInput`, `--onAccent` and others. Light or dark follows from the
background colour, and sets `data-theme` on the page. The `dark:` classes of Tailwind read `data-theme`, not the setting of the system.

Use the Tailwind names (`bg-bg-card`, `text-text-secondary`, `border-border`). They also work with an opacity, such as `bg-accent/10`.
`src/themeClasses.test.js` fails when a class with a theme colour gives no CSS.

**Custom Theme Upload**:

1. User uploads `.css` file
2. CSS is validated and sanitized
3. Custom properties are injected into `:root`
4. The style is saved as a preset in localStorage

---

## Electron Integration

### Main Process (`electron/main.js`)

Responsibilities:
- Window management (frameless, custom title bar)
- Auto-update handling
- IPC handlers for:
  - Proxy requests (CORS bypass)
  - Image fetching
  - Translation (Google Translate)
  - File system access

### Preload Script (`electron/preload.js`)

Exposes safe APIs to renderer:

```javascript
window.electronAPI = {
  // App and window
  getAppVersion, getPlatform, openExternal, minimize, maximize, close,

  // Requests that go through the main process
  proxyRequest, proxyCancel, proxyImage, proxyImportUrl, translateText,

  // AI addresses the user approved
  listCustomOrigins, approveCustomOrigin, removeCustomOrigin,

  // Key storage
  encryptString, decryptString,

  // Updates. onUpdateStatus returns an unsubscribe function
  checkForUpdates, downloadUpdate, installUpdate, onUpdateStatus,

  // Local MCP server (Agent Access)
  mcp: { getStatus, setEnabled, connectAgent /* and others */ },
};
```

See `electron/preload.js` for the exact list.

### Problems and crashes

- `app-log.js` writes errors and sync progress to `app.log` in the log folder of the system. Keys and tokens are removed first. Two files of about
  1 MB are kept, and nothing is sent.
- `crash-guard.js` loads the page again after a crash. After three crashes in a short time it asks.
- **Report a problem** (`src/components/ProblemActions.tsx`) opens a GitHub form with the app version and the system filled in.
- `updates.js` looks for a new version after the start, and then once a day.

### Installer

Windows installs for the current user, without administrator rights. An install for all users stays as it is (`build/installer.nsh`).
macOS gets an ad-hoc signature (`identity: "-"`), and `release.yml` checks it.

### Splash Screen (`electron/splash.html`)

Loading screen shown while app initializes:
- Animated logo
- Version display
- Loading indicator

---

## Utilities

**Location**: `src/utils/`

| Utility | Purpose |
|---------|---------|
| `format.ts` | Number/date formatting |
| `currency.ts` | Currency conversion & formatting |
| `filterLogic.ts` | Model filtering algorithms |
| `mergeLogic.ts` | Smart model merging |
| `nsfw.ts` | NSFW content detection |
| `nsfw-keywords.ts` | NSFW keyword database |
| `typeGuards.ts` | Runtime type checking |
| `importParse.ts`, `importNormalization.ts`, `importNative.ts` | Read import files and the app's own exports |
| `priceFormat.ts`, `priceUnits.ts` | Read and show prices with their unit |
| `entityMerge.ts` | Merge MCP servers and skills |
| `electron.ts` | Electron environment detection |
| `logger.ts` | Console logging service |
| `migration.ts` | Data migration utilities |

### NSFW Filtering

Multi-layer NSFW detection:

1. **Keyword Matching**: 400+ explicit keywords by category
2. **Regex Patterns**: Complex pattern matching
3. **Safe Patterns**: Whitelisted general-purpose models
4. **Source rules**: Descriptions from image platforms are checked too
5. **AI safety check**: Optional, off by default, new models only

---

## Testing

### Unit Tests (Vitest)

**Location**: `src/**/*.test.ts`

```bash
# Run all tests
npm run test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

**Covered modules**:
- `format.ts` - Number/date formatting
- `currency.ts` - Currency conversion
- `mergeLogic.ts` - Model merging
- `filterLogic.ts` - Filter logic
- `typeGuards.ts` - Type guards
- `nsfw.ts` - NSFW detection
- `rateLimiter.ts` - Rate limiting

### E2E Tests (Playwright)

**Location**: `e2e/`

```bash
# Run E2E tests. They need Playwright's own browser (npx playwright install chromium),
# or an installed one: set E2E_CHANNEL to chrome or msedge
npm run e2e

# Interactive UI mode
npm run e2e:ui

# Headed mode (visible browser)
npm run e2e:headed
```

---

## Build & Deployment

### Development

```bash
# Install dependencies
npm install

# Run in development (web)
npm run dev

# Run in development (Electron)
npm run electron:dev
```

### Production Build

```bash
# Build web assets
npm run build

# Build Windows installer
npm run electron:build:win

# Build macOS DMG
npm run electron:build:mac

# Build Linux AppImage
npm run electron:build:linux

# Build all platforms
npm run electron:build
```

### CI/CD (GitHub Actions)

**Location**: `.github/workflows/release.yml`

Pipeline:
1. Type check, lint and unit tests. Nothing is built if one fails
2. Builds for Windows, Linux and macOS on version tags
3. Signs and attests the installers, then publishes one GitHub release

`.github/workflows/ci.yml` runs type check, lint, unit tests, dependency audit, build and end-to-end
tests on every pull request. See `docs/RELEASING.md`.

### Artifacts

| Platform | Artifact | Name |
|----------|----------|------|
| Windows | NSIS Installer | `AI-Model-DB-Setup.exe` |
| macOS | DMG | `AI-Model-DB.dmg` |
| Linux | AppImage | `AI-Model-DB.AppImage` |

No `.deb` package is built.

---

## Configuration

### Environment Variables

| Variable | Purpose |
|----------|---------|
| `VITE_FORCE_PROD` | Force production mode |
| `NODE_ENV` | Environment (development/production) |

### Build Configuration

**electron-builder** (`package.json` > `build`):

```json
{
  "appId": "com.aimodeldb",
  "productName": "AI Model DB",
  "directories": { "output": "release" },
  "publish": {
    "provider": "github",
    "owner": "Jeremy8776",
    "repo": "AIModelDB"
  }
}
```

### ESLint Configuration

**Location**: `eslint.config.mjs`

ESLint v9 flat config with:
- TypeScript parser
- React Hooks plugin
- Custom rules for code style

---

## Appendix: Quick Reference

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `J` / `↓` | Next row |
| `K` / `↑` | Previous row |
| `Enter` | Open details |
| `Escape` | Close the top dialog, then the detail panel. In a field: leave the field |
| `X` / `Space` | Toggle selection |
| `/` / `Ctrl+F` | Focus search |
| `R` | Sync |
| `Ctrl+,` | Open settings |
| `?` | Show shortcuts |

Shortcuts do nothing while you type in a field or a dialog is open (`src/hooks/shortcutGuard.ts`).

### localStorage Keys

| Key | Description |
|-----|-------------|
| `aiModelDB_settings` | User settings |
| `aiModelDB_apiConfig` | AI provider settings. The desktop app encrypts the keys |
| `aiModelDB_customColors`, `aiModelDB_customCss`, `aiModelDB_savedPresets`, `aiModelDB_activePresetId` | Theme and presets |
| `aiModelDB_language` | UI language |
| `aiModelDB_activeEntity` | The open tab |
| `aiModelDB_lastSync`, `aiModelDB_syncCursors`, `aiModelDB_pypiLastName` | Where each source stopped |
| `aiModelDB_agentReview`, `aiModelDB_agentValidations` | Agent changes that wait for review |

Older versions kept models, MCP servers and skills here as well. They move to IndexedDB at the first start.

### API Endpoints

| Provider | Base URL |
|----------|----------|
| OpenAI | `https://api.openai.com/v1` |
| Anthropic | `https://api.anthropic.com/v1` |
| Google | `https://generativelanguage.googleapis.com/v1beta` |
| DeepSeek | `https://api.deepseek.com/v1` |
| Perplexity | `https://api.perplexity.ai` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Cohere | `https://api.cohere.com/v1` |

---

*This reference describes AI Model DB 0.11.1 and the unreleased changes after it.*
