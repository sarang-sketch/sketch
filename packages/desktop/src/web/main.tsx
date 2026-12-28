import React from 'react'
import { createRoot } from 'react-dom/client'
import { AppStateProvider } from '../state/AppState'
import { ConfirmProvider } from '../components/ConfirmDialog'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { ColorThemeController } from '../styles/colorTheme'
import '../styles/global.css'
import { initialProject } from './project'
import { readDraft } from './draft'
import { Studio } from './Studio'

const saved = readDraft()
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AppStateProvider initial={initialProject(saved.project)}>
        <ColorThemeController />
        <ConfirmProvider><Studio initial={saved} /></ConfirmProvider>
      </AppStateProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
