import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { ComprobarParticipacionPageRoutingModule } from './comprobar-participacion-routing.module';

import { ComprobarParticipacionPage } from './comprobar-participacion.page';
import { AppSheetHeaderComponent } from '../shared/app-sheet-header/app-sheet-header.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    ComprobarParticipacionPageRoutingModule,
    AppSheetHeaderComponent,
  ],
  declarations: [ComprobarParticipacionPage],
})
export class ComprobarParticipacionPageModule {}
