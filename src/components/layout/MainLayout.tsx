/**
 * Main Layout Component
 * 
 * Primary layout component that handles the positioning of the sidebar,
 * main content area, detail panel, and floating toolbar.
 * 
 * Uses composition (slots) to remain agnostic of content.
 * 
 * @module MainLayout
 */

import React from 'react';

/**
 * Props for the MainLayout component
 */
export interface MainLayoutProps {
    sidebar: React.ReactNode;
    content: React.ReactNode;
    detailPanel?: React.ReactNode;
    toolbar?: React.ReactNode;
    className?: string;
}

/**
 * Main layout component composing filters, table, and detail panel.
 * 
 * Features:
 * - Three-column layout (filters, table, detail panel)
 * - In a window under 1024 px the filters stand above the table, and the detail panel lies
 *   over the table, so a click on a row always shows its details
 * - Slot-based composition
 * 
 * @param props - MainLayout component props
 * @returns JSX.Element
 */
export function MainLayout({
    sidebar,
    content,
    detailPanel,
    toolbar,
    className = ""
}: MainLayoutProps) {
    return (
        <main className={`w-full px-4 pb-[max(1rem,var(--console-h))] min-h-[calc(100vh-120px)] ${className}`}>
            <div className="flex flex-col lg:flex-row gap-5">
                {/* Left Filters Panel */}
                <div className="flex-shrink-0">
                    {sidebar}
                </div>

                {/* Main Content Area */}
                <div className={`flex-1 min-w-0 transition-all duration-500 ease-out ps-0 relative ${detailPanel ? 'lg:w-3/5' : 'w-full'}`}>
                    {content}
                    {toolbar}
                </div>

                {/* Detail Panel */}
                {detailPanel && (
                    <div className="min-w-0 max-lg:fixed max-lg:bottom-0 max-lg:end-0 max-lg:top-[calc(var(--titlebar-h)_+_4rem)] max-lg:z-[46] max-lg:w-[min(36rem,100%)] max-lg:overflow-y-auto max-lg:border-s max-lg:border-border max-lg:bg-bg max-lg:p-3 max-lg:shadow-2xl lg:sticky lg:top-[calc(var(--titlebar-h)_+_4rem)] lg:w-2/5 lg:self-start">
                        {detailPanel}
                    </div>
                )}
            </div>
        </main>
    );
}
