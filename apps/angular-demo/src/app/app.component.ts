import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'demo-root',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="shell">
      <aside class="sidebar">
        <a class="brand" routerLink="/overview" aria-label="Runtime Inspector demo home">
          <span class="brand-mark">◈</span>
          <span><strong>Runtime Inspector</strong><small>DEMO LAB · ANGULAR</small></span>
        </a>

        <div class="nav-caption">WORKSPACE</div>
        <nav class="nav-list" aria-label="Demo navigation">
          <a routerLink="/overview" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"><span>▦</span> Overview</a>
          <a routerLink="/diagnostics" routerLinkActive="active"><span>⌁</span> Diagnostics</a>
          <a routerLink="/guide" routerLinkActive="active"><span>⌘</span> Integration guide</a>
        </nav>

        <div class="sidebar-bottom">
          <div class="privacy-mini"><span class="pulse-dot"></span><div><b>Local demo mode</b><small>Telemetry stays on this machine</small></div></div>
          <div class="sidebar-version">ng-runtime-inspector · v0.3.0</div>
        </div>
      </aside>

      <main class="main-shell">
        <header class="topbar">
          <div class="breadcrumb">DEVELOPER TOOLING <span>/</span> <strong>DEMO WORKSPACE</strong></div>
          <div class="topbar-right"><span class="env-pill">DEVELOPMENT</span><span class="connected-pill"><i></i> Agent configured</span></div>
        </header>
        <div class="page-content"><router-outlet /></div>
        <footer class="footer"><span>Built to exercise the ng-runtime-inspector Angular agent.</span><span>Mock API · No external service required</span></footer>
      </main>
    </div>
  `,
  styleUrl: './app.component.css',
})
export class AppComponent {}
