import { Routes } from '@angular/router';
import { OverviewPage } from './pages/overview.page';
import { DiagnosticsPage } from './pages/diagnostics.page';
import { GuidePage } from './pages/guide.page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'overview' },
  { path: 'overview', component: OverviewPage, title: 'Overview · Runtime Inspector Demo' },
  { path: 'diagnostics', component: DiagnosticsPage, title: 'Diagnostics · Runtime Inspector Demo' },
  { path: 'guide', component: GuidePage, title: 'Integration guide · Runtime Inspector Demo' },
  { path: '**', redirectTo: 'overview' },
];
