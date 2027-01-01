import { useDialog } from '../hooks/useDialog';
import { useEffect, useState } from 'react';
import { X, Settings, Database, Shield, Server, Palette, Info, History, Bot } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useUpdate } from '../context/UpdateContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

// Import section components
import { DataSourcesSection } from './settings/DataSourcesSection';
import { APIConfigSection } from './settings/APIConfigSection';
import { ValidationSection } from './settings/ValidationSection';
import { DisplaySection } from './settings/DisplaySection';
import { SecuritySection } from './settings/SecuritySection';
import { SystemSection } from './settings/SystemSection';
import { HistorySection } from './settings/HistorySection';
import { AgentAccessSection } from './settings/AgentAccessSection';
import { Model } from '../types';
import { isHostedBuild } from '../utils/hosted';

// Tabs that only configure network features. The hosted offline build hides them.
const ONLINE_ONLY_TABS = new Set(['data-sources', 'api-config', 'validation', 'agent-access']);

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSync: () => void;
  onCancelSync?: () => void;
  isSyncing: boolean;
  /** Open on this page instead of the last one. */
  initialTab?: string;
  addConsoleLog: (msg: string) => void;
  currentModels: Model[];
  onRestore: (models: Model[]) => void;
}

export function SettingsModal({ isOpen, onClose, onSync, onCancelSync, isSyncing, initialTab, addConsoleLog, currentModels, onRestore }: SettingsModalProps) {
  const { t } = useTranslation();
  const dialogProps = useDialog(undefined, onClose);
  const { updateAvailable } = useUpdate();
  const hosted = isHostedBuild();
  const [activeTab, setActiveTab] = useState(hosted ? 'display' : 'data-sources');
  /** The provider a data source sent the user to. A click on a tab clears it. */
  const [focusProvider, setFocusProvider] = useState<string>();

  const openTab = (tab: string, provider?: string) => {
    setActiveTab(tab);
    setFocusProvider(provider);
  };

  useEffect(() => {
    if (isOpen && initialTab) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  // Lock body scroll when modal is open
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const bgModal = 'border-border';
  const bgTab = 'bg-transparent border-transparent text-text-secondary';
  const bgActiveTab = 'bg-bg-card border-border text-text';

  const tabs = [
    { id: 'data-sources', label: t('settings.tabs.dataSources'), icon: Database },
    { id: 'history', label: t('settings.tabs.history'), icon: History },
    { id: 'api-config', label: t('settings.tabs.apiConfig'), icon: Server },
    { id: 'validation', label: t('settings.tabs.validation'), icon: Shield },
    { id: 'display', label: t('settings.tabs.display'), icon: Palette },
    { id: 'agent-access', label: t('settings.tabs.agentAccess'), icon: Bot },
    { id: 'security', label: t('settings.tabs.security'), icon: Shield },
    { id: 'system', label: t('settings.tabs.system'), icon: Settings, hasNotification: updateAvailable },
  ].filter(tab => !hosted || !ONLINE_ONLY_TABS.has(tab.id));

  const dataSources = (
    <DataSourcesSection onSync={onSync} onCancelSync={onCancelSync} isSyncing={isSyncing} addConsoleLog={addConsoleLog} onOpenApiConfig={provider => openTab('api-config', provider)} />
  );

  const renderActiveSection = () => {
    switch (hosted && ONLINE_ONLY_TABS.has(activeTab) ? 'display' : activeTab) {
      case 'data-sources':
        return dataSources;
      case 'history':
        return <HistorySection currentModels={currentModels} onRestore={onRestore} addConsoleLog={addConsoleLog} />;
      case 'api-config':
        return <APIConfigSection key={focusProvider} focusProvider={focusProvider} />;
      case 'validation':
        return <ValidationSection />;
      case 'display':
        return <DisplaySection />;
      case 'agent-access':
        return <AgentAccessSection />;
      case 'security':
        return <SecuritySection />;
      case 'system':
        return <SystemSection />;
      default:
        return hosted ? <DisplaySection /> : dataSources;
    }
  };

  return (
    <div {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4" onClick={onClose}>
      <div
        className={`settings-modal-container w-full max-w-5xl max-h-[90vh] overflow-hidden rounded-2xl border ${bgModal} bg-bg`}
        onClick={(e) => e.stopPropagation()}
      >

        {/* Header */}
        <div className="settings-modal-header flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2 text-text">
            <Settings size={20} />
            <h2 className="text-lg font-semibold">{t('settings.title')}</h2>
          </div>
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-1 hover:bg-bg-input transition-colors text-text"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex h-[calc(90vh-80px)]">
          {/* Sidebar */}
          <div className="settings-modal-sidebar w-64 border-e border-border p-4 overflow-y-auto">
            <nav className="space-y-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => openTab(tab.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors relative ${isActive
                      ? `${bgActiveTab} shadow-sm`
                      : `${bgTab} hover:bg-bg-card`
                      }`}
                  >
                    <Icon size={16} className={isActive ? 'text-accent' : 'text-text-subtle'} />
                    {tab.label}
                    {tab.hasNotification && (
                      <span className="absolute end-2 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {renderActiveSection()}
          </div>
        </div>
      </div>
    </div>
  );
}