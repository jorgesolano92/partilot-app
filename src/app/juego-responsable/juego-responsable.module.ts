import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { JuegoResponsablePageRoutingModule } from './juego-responsable-routing.module';
import { JuegoResponsablePage } from './juego-responsable.page';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [CommonModule, IonicModule, JuegoResponsablePageRoutingModule, AppSheetHeaderComponent],
  declarations: [JuegoResponsablePage],
})
export class JuegoResponsablePageModule {}
