/**
 * Empty State Component
 * 
 * The welcome page of an empty database. The main button needs no setup; choosing sources and
 * importing a file come second.
 * 
 * @module EmptyState
 */

import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Database, Download, Upload, RefreshCw, Sparkles } from 'lucide-react';

interface EmptyStateProps {
    /** Starts the first sync at once, with the sources that are on. Omit in the hosted build. */
    onGetData?: () => void;
    /** Omit to hide the data sources card (the hosted offline build has no sources). */
    onSetupSources?: () => void;
    onImport: () => void;
}

export function EmptyState({ onGetData, onSetupSources, onImport }: EmptyStateProps) {
    const { t } = useTranslation();

    return (
        <div className="flex flex-col items-center justify-center py-16 px-4">
            {/* Animated Database Icon */}
            <div
                className="relative mb-8"
                style={{
                    animation: 'float 3s ease-in-out infinite',
                }}
            >
                {/* Glow effect */}
                <div
                    className="absolute inset-0 blur-3xl opacity-30 rounded-full"
                    style={{
                        background: `radial-gradient(circle, var(--accent) 0%, transparent 70%)`,
                        transform: 'scale(2)',
                    }}
                />

                {/* Icon container */}
                <div
                    className="relative w-24 h-24 rounded-2xl flex items-center justify-center"
                    style={{
                        background: `linear-gradient(135deg, var(--accentGlow) 0%, transparent 100%)`,
                        border: '1px solid var(--accent)',
                    }}
                >
                    <Database
                        size={48}
                        style={{ color: 'var(--accent)' }}
                        strokeWidth={1.5}
                    />
                    <Sparkles
                        size={16}
                        className="absolute -top-2 -end-2"
                        style={{ color: 'var(--accent)' }}
                    />
                </div>
            </div>

            {/* Title */}
            <h2 className="text-2xl font-bold mb-2">
                {t('emptyState.title')}
            </h2>

            {/* Subtitle */}
            <p
                className="text-center max-w-md mb-8"
                style={{ color: 'var(--textSecondary)' }}
            >
                {t('emptyState.subtitle')}
            </p>

            {onGetData && (
                <div className="mb-8 flex flex-col items-center gap-2">
                    <button
                        type="button"
                        onClick={onGetData}
                        className="inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-3 font-semibold text-white hover:bg-accent-dark"
                    >
                        <Download size={18} aria-hidden="true" />
                        {t('emptyState.getData', { defaultValue: 'Get the data (no keys needed)' })}
                    </button>
                    <p className="text-sm text-text-secondary">{t('emptyState.getDataDesc', { defaultValue: 'The first sync takes a few minutes. You can use the app while it runs.' })}</p>
                </div>
            )}

            {/* Quick Action Cards */}
            <div className={onSetupSources ? "grid grid-cols-1 md:grid-cols-2 gap-4 max-w-xl w-full" : "grid grid-cols-1 gap-4 max-w-xs w-full"}>
                {/* Setup Sources Card */}
                {onSetupSources && (
                <button
                    onClick={onSetupSources}
                    className="group relative overflow-hidden rounded-xl p-5 text-start transition-all duration-300 hover:scale-[1.02]"
                    style={{
                        backgroundColor: 'var(--bgCard)',
                        border: '1px solid var(--border)',
                    }}
                >
                    <div
                        className="absolute inset-0 opacity-0 group-hover:opacity-20 transition-opacity duration-300"
                        style={{
                            backgroundColor: 'var(--accent)',
                        }}
                    />
                    <div className="relative">
                        <div
                            className="w-10 h-10 rounded-lg flex items-center justify-center mb-3"
                            style={{ backgroundColor: 'var(--accentGlow)' }}
                        >
                            <RefreshCw size={20} style={{ color: 'var(--accent)' }} />
                        </div>
                        <h3 className="font-semibold mb-1">{t('emptyState.setupSources')}</h3>
                        <p className="text-sm" style={{ color: 'var(--textSecondary)' }}>
                            {t('emptyState.setupSourcesDesc')}
                        </p>
                    </div>
                </button>
                )}

                {/* Import Card */}
                <button
                    onClick={onImport}
                    className="group relative overflow-hidden rounded-xl p-5 text-start transition-all duration-300 hover:scale-[1.02]"
                    style={{
                        backgroundColor: 'var(--bgCard)',
                        border: '1px solid var(--border)',
                    }}
                >
                    <div
                        className="absolute inset-0 opacity-0 group-hover:opacity-20 transition-opacity duration-300"
                        style={{
                            backgroundColor: 'var(--accent)',
                        }}
                    />
                    <div className="relative">
                        <div
                            className="w-10 h-10 rounded-lg flex items-center justify-center mb-3"
                            style={{ backgroundColor: 'var(--accentGlow)' }}
                        >
                            <Upload size={20} style={{ color: 'var(--accent)' }} />
                        </div>
                        <h3 className="font-semibold mb-1">{t('emptyState.importFile')}</h3>
                        <p className="text-sm" style={{ color: 'var(--textSecondary)' }}>
                            {t('emptyState.importFileDesc')}
                        </p>
                    </div>
                </button>
            </div>

            {/* Keyboard hint */}
            <p
                className="mt-8 text-xs"
                style={{ color: 'var(--textSubtle)' }}
            >
                <Trans
                    i18nKey="emptyState.shortcutHint"
                    components={{
                        kbd: (
                            <kbd
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono mx-1"
                                style={{
                                    backgroundColor: 'var(--bgCard)',
                                    border: '1px solid var(--border)'
                                }}
                            />
                        ),
                    }}
                />
            </p>

            {/* CSS for float animation */}
            <style>{`
                @keyframes float {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-10px); }
                }
            `}</style>
        </div>
    );
}
