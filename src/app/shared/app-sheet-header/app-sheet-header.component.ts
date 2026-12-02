import { CommonModule, Location } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { IonicModule, MenuController } from '@ionic/angular';

@Component({
  selector: 'app-sheet-header',
  standalone: true,
  imports: [CommonModule, IonicModule, RouterModule],
  template: `
    <ion-header class="ion-no-border app-sheet-header">
      <ion-toolbar class="app-sheet-toolbar">
        <div class="app-sheet-header-row">
          <button
            *ngIf="showBack"
            type="button"
            class="app-back-circle-btn"
            (click)="volver()"
            aria-label="Volver">
            <span class="material-symbols-rounded" aria-hidden="true">chevron_left</span>
          </button>
          <img src="/assets/logo_menu.svg" alt="PARTILOT" class="logo-image">
          <div class="app-header-actions">
            <button
              type="button"
              class="app-header-icon-btn"
              routerLink="/tabs/notificaciones"
              aria-label="Notificaciones">
              <span class="material-symbols-rounded" aria-hidden="true">notifications</span>
            </button>
            <button
              type="button"
              class="app-header-icon-btn"
              (click)="abrirMenu()"
              aria-label="Abrir menú">
              <span class="material-symbols-rounded" aria-hidden="true">menu</span>
            </button>
          </div>
        </div>
      </ion-toolbar>
    </ion-header>
  `,
})
export class AppSheetHeaderComponent {
  @Input() showBack = false;
  @Input() customBack = false;
  @Input() defaultBackHref = '/tabs/tab3';
  @Output() backClick = new EventEmitter<void>();

  constructor(
    private location: Location,
    private router: Router,
    private menuCtrl: MenuController
  ) {}

  abrirMenu(): void {
    void this.menuCtrl.open('main-menu');
  }

  volver(): void {
    if (this.customBack) {
      this.backClick.emit();
      return;
    }
    if (window.history.length > 1) {
      this.location.back();
      return;
    }
    void this.router.navigateByUrl(this.defaultBackHref);
  }
}
